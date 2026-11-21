// SPDX-License-Identifier: AGPL-3.0-or-later
import { describe, expect, it } from 'vitest';
import { fromB64, randomBytes, toB64 } from '$lib/crypto/encoding';
import {
	dayAad,
	decryptJson,
	deriveRecoveryKeys,
	derivePasswordKeys,
	encryptJson,
	formatRecoveryCode,
	newAccount,
	parseRecoveryCode,
	unwrapJournalKey
} from '$lib/crypto/keys';
import { FAST_KDF } from './helpers';

describe('base64url', () => {
	it('round-trips every byte value', () => {
		const b = new Uint8Array(256).map((_, i) => i);
		expect(fromB64(toB64(b))).toEqual(b);
	});
	it('rejects invalid input', () => {
		expect(() => fromB64('a+b/')).toThrow();
	});
});

describe('recovery codes', () => {
	it('format as 8 groups of 4 and parse back', () => {
		const b = randomBytes(20);
		const code = formatRecoveryCode(b);
		expect(code).toMatch(/^([0-9A-HJKMNP-TV-Z]{4}-){7}[0-9A-HJKMNP-TV-Z]{4}$/);
		expect(parseRecoveryCode(code)).toEqual(b);
	});
	it('forgive lowercase, spaces and look-alike letters', () => {
		const b = randomBytes(20);
		const code = formatRecoveryCode(b);
		const messy = code.toLowerCase().replace(/-/g, ' ').replace(/0/g, 'o').replace(/1/g, 'l');
		expect(parseRecoveryCode(messy)).toEqual(b);
	});
	it('reject codes of the wrong length', () => {
		expect(() => parseRecoveryCode('ABCD-EFGH')).toThrow(/32/);
	});
});

describe('accounts', () => {
	it('unlock the journal key with the right password only', async () => {
		const acct = await newAccount('correct horse battery staple', FAST_KDF);
		const salt = fromB64(acct.material.kdfSalt);
		const good = await derivePasswordKeys('correct horse battery staple', salt, FAST_KDF);
		expect(toB64(good.authKey)).toBe(acct.material.authKey);
		const key = await unwrapJournalKey(fromB64(acct.material.wrappedKeyPassword), good.wrapKey);
		const aad = dayAad(1, '2026-11-21');
		const ct = await encryptJson(acct.journalKey, { hello: 'world' }, aad);
		expect(await decryptJson(key, ct, aad)).toEqual({ hello: 'world' });

		const bad = await derivePasswordKeys('wrong password here', salt, FAST_KDF);
		await expect(unwrapJournalKey(fromB64(acct.material.wrappedKeyPassword), bad.wrapKey)).rejects.toThrow();
	});

	it('unlock the same journal key with the recovery code', async () => {
		const acct = await newAccount('another long password', FAST_KDF);
		const rk = await deriveRecoveryKeys(parseRecoveryCode(acct.recoveryCode));
		expect(toB64(rk.authKey)).toBe(acct.material.recoveryAuth);
		const key = await unwrapJournalKey(fromB64(acct.material.wrappedKeyRecovery), rk.wrapKey);
		const aad = dayAad(7, '2026-01-01');
		const ct = await encryptJson(acct.journalKey, [1, 2, 3], aad);
		expect(await decryptJson(key, ct, aad)).toEqual([1, 2, 3]);
	});

	it('keep the auth key unrelated to the wrapping key', async () => {
		const acct = await newAccount('yet another passphrase', FAST_KDF);
		expect(acct.material.authKey).not.toBe(acct.material.recoveryAuth);
		expect(fromB64(acct.material.authKey)).toHaveLength(32);
	});
});

describe('day pages', () => {
	it('can’t be moved to another person or another date', async () => {
		const { journalKey } = await newAccount('a long test password', FAST_KDF);
		const ct = await encryptJson(journalKey, { v: 1, slots: {} }, dayAad(1, '2026-11-21'));
		await expect(decryptJson(journalKey, ct, dayAad(2, '2026-11-21'))).rejects.toThrow();
		await expect(decryptJson(journalKey, ct, dayAad(1, '2026-11-22'))).rejects.toThrow();
	});
	it('use a fresh nonce every time', async () => {
		const { journalKey } = await newAccount('a long test password', FAST_KDF);
		const aad = dayAad(1, '2026-11-21');
		const a = await encryptJson(journalKey, 'same', aad);
		const b = await encryptJson(journalKey, 'same', aad);
		expect(a).not.toBe(b);
	});
});
