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
	type KdfParams
} from '$lib/crypto/keys';
import type { UserSettings } from '$lib/day';
import { api, ApiError } from './api';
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
}

export async function me(): Promise<Me | null> {
	try {
		return await api<Me>('/api/me');
	} catch (e) {
		if (e instanceof ApiError && e.status === 401) return null;
		throw e;
	}
}

/** Full sign-in: returns the unlocked journal key. */
export async function signIn(username: string, password: string): Promise<CryptoKey> {
	const pre = await api<{ kdfSalt: string; kdfParams: KdfParams }>('/api/prelogin', 'POST', { username });
	const pk = await derivePasswordKeys(password, fromB64(pre.kdfSalt), pre.kdfParams);
	const res = await api<{ wrappedKeyPassword: string }>('/api/login', 'POST', { username, authKey: toB64(pk.authKey) });
	return unwrapJournalKey(fromB64(res.wrappedKeyPassword), pk.wrapKey);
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
