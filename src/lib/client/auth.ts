// SPDX-License-Identifier: AGPL-3.0-or-later
// Account flows. Each one derives or unwraps keys on the device and sends the server only
// auth keys, salts and wrapped (encrypted) journal keys.

import { fromB64, toB64 } from '$lib/crypto/encoding';
import {
	DEFAULT_KDF,
	deriveRecoveryKeys,
	derivePasswordKeys,
	newAccount,
	parseRecoveryCode,
	passwordMaterial,
	recoveryMaterial,
	unwrapJournalKey,
	wrapJournalKey,
	derivePasskeyWrapKey,
	type KdfParams
} from '$lib/crypto/keys';
import type { UserSettings } from '$lib/day';
import { api, ApiError } from './api';
import { createPasskey, usePasskey } from './webauthn';
import type { ClientUser } from './vault.svelte';

export const MIN_PASSWORD = 10;

export function passwordProblem(pw: string, username = ''): string | null {
	if (pw.length < MIN_PASSWORD) return `Use at least ${MIN_PASSWORD} characters. A few unrelated words works well.`;
	if (username && pw.toLowerCase().includes(username.toLowerCase())) return 'Don’t include your username in your password.';
	if (/^(.)\1+$/.test(pw)) return 'Use more than one repeated character.';
	return null;
}

/** Step 1 of creating an account: everything is made on the device first, including the recovery code. */
export async function prepareAccount(password: string, params: KdfParams = DEFAULT_KDF) {
	return newAccount(password, params);
}

export interface Me {
	user: ClientUser;
	settings: UserSettings;
	kdfSalt: string;
	kdfParams: KdfParams;
	keyGen: number;
	totpEnabled: boolean;
	passkeys: number;
	lockedGens: number[];
}

export async function me(): Promise<Me | null> {
	try {
		return await api<Me>('/api/me');
	} catch (e) {
		if (e instanceof ApiError && e.status === 401) return null;
		throw e;
	}
}

/** Keys derived from a password, kept for a moment so an authenticator code can follow without re-deriving. */
export interface PendingSignIn {
	username: string;
	authKey: string;
	wrapKey: CryptoKey;
}

/** Password sign-in, step 1. Derives keys on the device; the server may then ask for a code. */
export async function preparePassword(username: string, password: string): Promise<PendingSignIn> {
	const pre = await api<{ kdfSalt: string; kdfParams: KdfParams }>('/api/prelogin', 'POST', { username });
	const pk = await derivePasswordKeys(password, fromB64(pre.kdfSalt), pre.kdfParams);
	return { username, authKey: toB64(pk.authKey), wrapKey: pk.wrapKey };
}

/** Password sign-in, step 2. Throws ApiError with code "code-needed" when an authenticator code is required. */
export async function finishPassword(p: PendingSignIn, code?: string): Promise<CryptoKey> {
	const res = await api<{ wrappedKeyPassword: string }>('/api/login', 'POST', { username: p.username, authKey: p.authKey, code });
	return unwrapJournalKey(fromB64(res.wrappedKeyPassword), p.wrapKey);
}

/** Full password sign-in without an authenticator code (tests and accounts without one). */
export async function signIn(username: string, password: string): Promise<CryptoKey> {
	return finishPassword(await preparePassword(username, password));
}

/** The auth key for a password, to confirm sensitive changes. */
export async function authKeyFor(m: Me, password: string): Promise<string> {
	const pk = await derivePasswordKeys(password, fromB64(m.kdfSalt), m.kdfParams);
	return toB64(pk.authKey);
}

// ---------- Passkeys ----------

/**
 * Sign in or unlock with a passkey. Returns the journal key when this passkey can unlock it,
 * or null when it only signed you in (the browser or passkey doesn't support PRF).
 */
export async function passkeySignIn(): Promise<CryptoKey | null> {
	const { challengeId, options } = await api<{ challengeId: string; options: Record<string, unknown> }>('/api/passkeys/login/options', 'POST', {});
	const r = await usePasskey(options);
	const res = await api<{ wrappedKey: string | null }>('/api/passkeys/login/verify', 'POST', { challengeId, response: r.response });
	if (!res.wrappedKey || !r.prf) return null;
	return unwrapJournalKey(fromB64(res.wrappedKey), await derivePasskeyWrapKey(r.prf));
}

/** Add a passkey. Returns whether it can unlock the journal (not just sign in). */
export async function addPasskey(m: Me, password: string, name: string, journalKey: CryptoKey): Promise<boolean> {
	const authKey = await authKeyFor(m, password);
	const { challengeId, options } = await api<{ challengeId: string; options: Record<string, unknown> }>('/api/passkeys/register/options', 'POST', { authKey });
	const created = await createPasskey(options);
	let prf = created.prf;
	if (!prf) {
		// Many authenticators only give the PRF output when the passkey is used, so use it once right away.
		// The challenge here is only for the PRF; nothing is sent to the server from this step.
		try {
			const local = { challenge: toB64(crypto.getRandomValues(new Uint8Array(32))), rpId: (options.rp as { id?: string })?.id };
			prf = (await usePasskey(local, [created.response.id as string])).prf;
		} catch {
			prf = null;
		}
	}
	const wrappedKey = prf ? toB64(await wrapJournalKey(journalKey, await derivePasskeyWrapKey(prf))) : null;
	await api('/api/passkeys/register/verify', 'POST', { challengeId, response: created.response, name, wrappedKey });
	return !!wrappedKey;
}

// ---------- Authenticator app ----------

export async function totpStart(m: Me, password: string): Promise<{ secret: string; uri: string }> {
	return api('/api/totp/setup', 'POST', { authKey: await authKeyFor(m, password) });
}

export async function totpEnable(code: string): Promise<void> {
	await api('/api/totp/enable', 'POST', { code });
}

export async function totpDisable(m: Me, password: string): Promise<void> {
	await api('/api/totp/disable', 'POST', { authKey: await authKeyFor(m, password) });
}

// ---------- Admin reset and older pages ----------

/** Finish an admin reset: a brand-new journal key, password and recovery code. Returns the key and code. */
export async function finishReset(token: string, password: string): Promise<{ journalKey: CryptoKey; code: string }> {
	const acct = await newAccount(password);
	await api('/api/reset/finish', 'POST', { token, ...acct.material });
	return { journalKey: acct.journalKey, code: acct.recoveryCode };
}

/** Unlock pages from before a reset with the recovery code from that time. */
export async function unlockOlderPages(gen: number, code: string, currentKey: CryptoKey): Promise<CryptoKey> {
	const rk = await deriveRecoveryKeys(parseRecoveryCode(code));
	const res = await api<{ wrappedKeyRecovery: string }>(`/api/old-keys/${gen}/start`, 'POST', { recoveryAuth: toB64(rk.authKey) });
	const oldKey = await unwrapJournalKey(fromB64(res.wrappedKeyRecovery), rk.wrapKey);
	await api(`/api/old-keys/${gen}/link`, 'POST', { wrappedKey: toB64(await wrapJournalKey(oldKey, currentKey)) });
	return oldKey;
}

/** Unlock with a session already in place (after auto-lock or a reload). */
export async function unlockWithPassword(m: Me, password: string): Promise<CryptoKey> {
	const pk = await derivePasswordKeys(password, fromB64(m.kdfSalt), m.kdfParams);
	const res = await api<{ wrappedKeyPassword: string }>('/api/unlock', 'POST', { authKey: toB64(pk.authKey) });
	return unwrapJournalKey(fromB64(res.wrappedKeyPassword), pk.wrapKey);
}

export async function signOut(): Promise<void> {
	await api('/api/logout', 'POST', {});
}

export async function changePassword(m: Me, current: string, next: string, journalKey: CryptoKey): Promise<void> {
	const cur = await derivePasswordKeys(current, fromB64(m.kdfSalt), m.kdfParams);
	const material = await passwordMaterial(next, journalKey);
	await api('/api/password', 'POST', { currentAuthKey: toB64(cur.authKey), ...material });
}

/** Makes a new recovery code; the old one stops working. Returns the code to show once. */
export async function newRecoveryCode(m: Me, password: string, journalKey: CryptoKey): Promise<string> {
	const cur = await derivePasswordKeys(password, fromB64(m.kdfSalt), m.kdfParams);
	const rec = await recoveryMaterial(journalKey);
	await api('/api/recovery-code', 'POST', { currentAuthKey: toB64(cur.authKey), ...rec.material });
	return rec.code;
}

/** Recovery step 1: prove the code, get the journal key back. */
export async function recoverStart(username: string, code: string): Promise<{ ticket: string; journalKey: CryptoKey }> {
	const rk = await deriveRecoveryKeys(parseRecoveryCode(code));
	const res = await api<{ ticket: string; wrappedKeyRecovery: string }>('/api/recover/start', 'POST', {
		username,
		recoveryAuth: toB64(rk.authKey)
	});
	return { ticket: res.ticket, journalKey: await unwrapJournalKey(fromB64(res.wrappedKeyRecovery), rk.wrapKey) };
}

/** Recovery step 2: new password and a fresh recovery code. Returns the new code to show once. */
export async function recoverFinish(ticket: string, journalKey: CryptoKey, newPassword: string): Promise<string> {
	const pw = await passwordMaterial(newPassword, journalKey);
	const rec = await recoveryMaterial(journalKey);
	await api('/api/recover/finish', 'POST', { ticket, ...pw, ...rec.material });
	return rec.code;
}
