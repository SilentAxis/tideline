// SPDX-License-Identifier: AGPL-3.0-or-later
// Exercises the server's account and storage logic against a throwaway database.
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { fromB64 } from '$lib/crypto/encoding';
import { derivePasswordKeys, deriveRecoveryKeys, newAccount, parseRecoveryCode, passwordMaterial, recoveryMaterial } from '$lib/crypto/keys';
import { FAST_KDF } from './helpers';

const dir = mkdtempSync(join(tmpdir(), 'tideline-test-'));
process.env.DATA_DIR = dir;
process.env.SETUP_CODE = 'TEST-CODE';

const accounts = await import('$lib/server/accounts');
const sessions = await import('$lib/server/sessions');
const { closeDb, getDb } = await import('$lib/server/db');
const totp = await import('$lib/server/totp');

async function input(username: string, password: string) {
	const a = await newAccount(password, FAST_KDF);
	const m = a.material;
	return {
		account: a,
		input: {
			username,
			displayName: username,
			kdfSalt: fromB64(m.kdfSalt),
			kdfParams: m.kdfParams,
			authKey: fromB64(m.authKey),
			wrappedKeyPassword: fromB64(m.wrappedKeyPassword),
			recoveryAuth: fromB64(m.recoveryAuth),
			wrappedKeyRecovery: fromB64(m.wrappedKeyRecovery)
		}
	};
}

afterAll(() => {
	closeDb();
	rmSync(dir, { recursive: true, force: true });
});

let adminId = 0;

describe('first-run setup', () => {
	beforeAll(() => getDb());

	it('needs the setup code', async () => {
		const { input: i } = await input('alex', 'a long admin password');
		await expect(accounts.setupAdmin('WRONG', i)).rejects.toThrow(/setup code/);
		adminId = await accounts.setupAdmin('test-code', i);
		expect(adminId).toBeGreaterThan(0);
	});

	it('only works once', async () => {
		const { input: i } = await input('mallory', 'a long other password');
		await expect(accounts.setupAdmin('TEST-CODE', i)).rejects.toThrow();
		expect(accounts.currentSetupCode()).toBe('');
	});
});

describe('sign-in', () => {
	it('accepts the right auth key and rejects others', async () => {
		const pre = accounts.prelogin('alex');
		const good = await derivePasswordKeys('a long admin password', pre.kdfSalt, pre.kdfParams);
		const ok = await accounts.login('ALEX', good.authKey);
		expect(ok.ok && ok.user.role).toBe('admin');
		const bad = await derivePasswordKeys('not the password', pre.kdfSalt, pre.kdfParams);
		expect(await accounts.login('alex', bad.authKey)).toEqual({ ok: false, reason: 'bad' });
	});

	it('gives unknown usernames a stable, believable salt', () => {
		const a = accounts.prelogin('nobody');
		const b = accounts.prelogin('nobody');
		expect(a.kdfSalt).toEqual(b.kdfSalt);
		expect(a.kdfSalt).toHaveLength(16);
		expect(accounts.prelogin('somebody').kdfSalt).not.toEqual(a.kdfSalt);
	});

	it('creates and ends sessions', () => {
		const t = sessions.createSession(adminId, 'test');
		expect(sessions.sessionUser(t)?.id).toBe(adminId);
		sessions.destroySession(t);
		expect(sessions.sessionUser(t)).toBeNull();
	});
});

describe('invites', () => {
	it('work once', async () => {
		const inv = accounts.createInvite(adminId);
		expect(accounts.inviteValid(inv.token)).toBe(true);
		const { input: i } = await input('jordan', 'jordan long password');
		const id = await accounts.joinWithInvite(inv.token, i);
		expect(id).toBeGreaterThan(adminId);
		const { input: j } = await input('riley', 'riley long password');
		await expect(accounts.joinWithInvite(inv.token, j)).rejects.toThrow(/expired or was already used/);
	});

	it('refuse a taken username', async () => {
		const inv = accounts.createInvite(adminId);
		const { input: i } = await input('Jordan', 'another long password');
		await expect(accounts.joinWithInvite(inv.token, i)).rejects.toThrow(/taken/);
		expect(accounts.inviteValid(inv.token)).toBe(true);
	});
});

describe('day pages', () => {
	it('save with version checks', () => {
		const blob = new Uint8Array(40).fill(7);
		expect(accounts.putDay(adminId, '2026-11-21', blob, 0).version).toBe(1);
		expect(accounts.putDay(adminId, '2026-11-21', blob, 1).version).toBe(2);
		expect(() => accounts.putDay(adminId, '2026-11-21', blob, 1)).toThrow(accounts.Conflict);
		expect(accounts.getDay(adminId, '2026-11-21')?.version).toBe(2);
		expect(accounts.getDay(adminId, '2026-11-22')).toBeNull();
	});

	it('list a date range for one person only', () => {
		const blob = new Uint8Array(40).fill(1);
		accounts.putDay(adminId, '2026-11-15', blob, 0);
		accounts.putDay(adminId, '2026-11-30', blob, 0);
		const jordan = accounts.listUsers().find((u) => u.username === 'jordan')!;
		accounts.putDay(jordan.id, '2026-11-20', blob, 0);
		expect(accounts.listDays(adminId, '2026-11-15', '2026-11-28').map((d) => d.day)).toEqual(['2026-11-15', '2026-11-21']);
	});
});

describe('recovery', () => {
	it('lets someone set a new password with their recovery code and retires the old code', async () => {
		const inv = accounts.createInvite(adminId);
		const { account, input: i } = await input('sam', 'sam original password');
		await accounts.joinWithInvite(inv.token, i);

		const rk = await deriveRecoveryKeys(parseRecoveryCode(account.recoveryCode));
		const start = await accounts.recoveryStart('sam', rk.authKey);
		expect(start).not.toBeNull();

		const pw = await passwordMaterial('sam brand new password', account.journalKey, FAST_KDF);
		const rec = await recoveryMaterial(account.journalKey);
		const user = await accounts.recoveryFinish(
			start!.ticket,
			{ kdfSalt: fromB64(pw.kdfSalt), kdfParams: pw.kdfParams, authKey: fromB64(pw.authKey), wrappedKeyPassword: fromB64(pw.wrappedKeyPassword) },
			{ recoveryAuth: fromB64(rec.material.recoveryAuth), wrappedKeyRecovery: fromB64(rec.material.wrappedKeyRecovery) }
		);
		expect(user?.username).toBe('sam');
		expect(await accounts.recoveryStart('sam', rk.authKey)).toBeNull();
		expect(await accounts.recoveryFinish(start!.ticket, {} as never, {} as never)).toBeNull();

		const pre = accounts.prelogin('sam');
		const k = await derivePasswordKeys('sam brand new password', pre.kdfSalt, pre.kdfParams);
		expect((await accounts.login('sam', k.authKey)).ok).toBe(true);
	});
});

describe('admin', () => {
	it('can disable members but not themselves', () => {
		const jordan = accounts.listUsers().find((u) => u.username === 'jordan')!;
		const t = sessions.createSession(jordan.id, 'test');
		accounts.setDisabled(adminId, jordan.id, true);
		expect(sessions.sessionUser(t)).toBeNull();
		expect(() => accounts.setDisabled(adminId, adminId, true)).toThrow(/your own/);
	});
});

describe('authenticator app', () => {
	it('is needed at password sign-in once turned on', async () => {
		const pre = accounts.prelogin('alex');
		const k = await derivePasswordKeys('a long admin password', pre.kdfSalt, pre.kdfParams);
		const secret = totp.newTotpSecret();
		accounts.setTotp(adminId, secret);
		expect(await accounts.login('alex', k.authKey)).toEqual({ ok: false, reason: 'code-needed' });
		expect(await accounts.login('alex', k.authKey, '000000')).toEqual({ ok: false, reason: 'code-wrong' });
		const code = totp.hotp(secret, totp.stepAt());
		expect((await accounts.login('alex', k.authKey, code)).ok).toBe(true);
		expect(await accounts.login('alex', k.authKey, code)).toEqual({ ok: false, reason: 'code-wrong' });
		expect(accounts.profile(adminId).totpEnabled).toBe(true);
		accounts.setTotp(adminId, null);
	});
});

describe('admin reset', () => {
	it('gives a new key, keeps old pages locked, and lets the old recovery code unlock them', async () => {
		const inv = accounts.createInvite(adminId);
		const { account: before, input: i } = await input('casey', 'casey first password');
		const id = await accounts.joinWithInvite(inv.token, i);
		accounts.putDay(id, '2026-11-01', new Uint8Array(40).fill(3), 0);
		accounts.addPasskey({ id: 'pk-casey', userId: id, publicKey: new Uint8Array(65), counter: 0, transports: [], name: 'Phone', wrappedKey: new Uint8Array(60) });
		const t = sessions.createSession(id, 'test');

		expect(() => accounts.createReset(id, id)).toThrow(/your own recovery code/);
		const reset = accounts.createReset(adminId, id);
		expect(accounts.resetInfo(reset.token)?.username).toBe('casey');

		const after = await newAccount('casey new password', FAST_KDF);
		const m = after.material;
		const user = await accounts.completeReset(
			reset.token,
			{ kdfSalt: fromB64(m.kdfSalt), kdfParams: m.kdfParams, authKey: fromB64(m.authKey), wrappedKeyPassword: fromB64(m.wrappedKeyPassword) },
			{ recoveryAuth: fromB64(m.recoveryAuth), wrappedKeyRecovery: fromB64(m.wrappedKeyRecovery) }
		);
		expect(user?.username).toBe('casey');
		expect(accounts.resetInfo(reset.token)).toBeNull();
		expect(sessions.sessionUser(t)).toBeNull();
		expect(accounts.listPasskeys(id)).toHaveLength(0);
		expect(accounts.profile(id)).toMatchObject({ keyGen: 2, lockedGens: [1] });
		expect(accounts.getDay(id, '2026-11-01')?.keyGen).toBe(1);

		accounts.putDay(id, '2026-11-02', new Uint8Array(40).fill(4), 0);
		expect(accounts.getDay(id, '2026-11-02')?.keyGen).toBe(2);

		const newRk = await deriveRecoveryKeys(parseRecoveryCode(after.recoveryCode));
		expect(await accounts.oldKeyStart(id, 1, newRk.authKey)).toBeNull();
		const oldRk = await deriveRecoveryKeys(parseRecoveryCode(before.recoveryCode));
		const wrapped = await accounts.oldKeyStart(id, 1, oldRk.authKey);
		expect(wrapped).not.toBeNull();
		expect(() => accounts.oldKeyLink(id, 2, new Uint8Array(60))).toThrow(/older/);
		accounts.oldKeyLink(id, 1, new Uint8Array(60).fill(9));
		expect(accounts.keyring(id)).toEqual([{ gen: 1, wrappedKey: new Uint8Array(60).fill(9), wrappedByGen: 2 }]);
		expect(accounts.profile(id).lockedGens).toEqual([]);
	});
});
