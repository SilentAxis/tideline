// SPDX-License-Identifier: AGPL-3.0-or-later
//
// Tideline key handling. Everything here runs on the user's device.
//
//   password --Argon2id(salt)--> master key --HKDF--> auth key  (sent to server, proves identity)
//                                           \-HKDF--> wrap key  (never leaves the device)
//   recovery code (160 random bits) --HKDF--> recovery auth key (sent to server)
//                                    \-HKDF--> recovery wrap key (never leaves the device)
//   journal key (random AES-256) is stored on the server only wrapped (AES-GCM) by a wrap key.
//   Each day's page is AES-256-GCM encrypted with the journal key, bound to user id and date.
//
// See docs/THREAT_MODEL.md.

import { argon2id } from 'hash-wasm';
import { buf, concat, fromB64, randomBytes, toB64, utf8 } from './encoding';

export interface KdfParams {
	alg: 'argon2id';
	memoryKiB: number;
	iterations: number;
	parallelism: number;
}

/** Defaults: 64 MiB, 3 passes. About 0.5–1.5 s on a phone. */
export const DEFAULT_KDF: KdfParams = { alg: 'argon2id', memoryKiB: 65536, iterations: 3, parallelism: 1 };

const HKDF_SALT = utf8('tideline-hkdf-v1');
const INFO = {
	auth: 'tideline-auth-v1',
	wrap: 'tideline-wrap-v1',
	recAuth: 'tideline-recovery-auth-v1',
	recWrap: 'tideline-recovery-wrap-v1'
} as const;
const DEK_AAD = utf8('tideline:journal-key:v1');

const subtle = () => globalThis.crypto.subtle;

async function hkdf(ikm: Uint8Array, info: string): Promise<Uint8Array> {
	const k = await subtle().importKey('raw', buf(ikm), 'HKDF', false, ['deriveBits']);
	const bits = await subtle().deriveBits(
		{ name: 'HKDF', hash: 'SHA-256', salt: buf(HKDF_SALT), info: buf(utf8(info)) },
		k,
		256
	);
	return new Uint8Array(bits);
}

async function aesKey(raw: Uint8Array, extractable = false): Promise<CryptoKey> {
	return subtle().importKey('raw', buf(raw), { name: 'AES-GCM' }, extractable, ['encrypt', 'decrypt']);
}

/** AES-256-GCM. Output is iv (12 bytes) || ciphertext+tag. */
export async function seal(key: CryptoKey, plaintext: Uint8Array, aad: Uint8Array): Promise<Uint8Array> {
	const iv = randomBytes(12);
	const ct = await subtle().encrypt({ name: 'AES-GCM', iv: buf(iv), additionalData: buf(aad) }, key, buf(plaintext));
	return concat(iv, new Uint8Array(ct));
}

export async function open(key: CryptoKey, sealed: Uint8Array, aad: Uint8Array): Promise<Uint8Array> {
	if (sealed.length < 12 + 16) throw new Error('Ciphertext too short');
	const pt = await subtle().decrypt(
		{ name: 'AES-GCM', iv: buf(sealed.slice(0, 12)), additionalData: buf(aad) },
		key,
		buf(sealed.slice(12))
	);
	return new Uint8Array(pt);
}

export interface PasswordKeys {
	authKey: Uint8Array;
	wrapKey: CryptoKey;
}

export async function derivePasswordKeys(password: string, salt: Uint8Array, p: KdfParams): Promise<PasswordKeys> {
	if (p.alg !== 'argon2id') throw new Error('Unsupported key derivation');
	const master = (await argon2id({
		password: password.normalize('NFKC'),
		salt,
		parallelism: p.parallelism,
		iterations: p.iterations,
		memorySize: p.memoryKiB,
		hashLength: 32,
		outputType: 'binary'
	})) as Uint8Array;
	const authKey = await hkdf(master, INFO.auth);
	const wrapKey = await aesKey(await hkdf(master, INFO.wrap));
	master.fill(0);
	return { authKey, wrapKey };
}

// ---------- Recovery codes ----------
// 20 random bytes -> 32 Crockford base32 characters, shown as 8 groups of 4.
const B32 = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';

export function formatRecoveryCode(bytes: Uint8Array): string {
	if (bytes.length !== 20) throw new Error('Recovery code must be 20 bytes');
	let bits = 0,
		val = 0,
		out = '';
	for (const b of bytes) {
		val = (val << 8) | b;
		bits += 8;
		while (bits >= 5) {
			out += B32[(val >>> (bits - 5)) & 31];
			bits -= 5;
		}
	}
	return out.match(/.{4}/g)!.join('-');
}

export function parseRecoveryCode(input: string): Uint8Array {
	const clean = input
		.toUpperCase()
		.replace(/[^0-9A-Z]/g, '')
		.replace(/O/g, '0')
		.replace(/[IL]/g, '1');
	if (clean.length !== 32) throw new Error('A recovery code has 32 letters and numbers.');
	const out = new Uint8Array(20);
	let bits = 0,
		val = 0,
		o = 0;
	for (const ch of clean) {
		const v = B32.indexOf(ch);
		if (v < 0) throw new Error(`"${ch}" can't appear in a recovery code.`);
		val = (val << 5) | v;
		bits += 5;
		if (bits >= 8) {
			out[o++] = (val >>> (bits - 8)) & 255;
			bits -= 8;
		}
	}
	return out;
}

export interface RecoveryKeys {
	authKey: Uint8Array;
	wrapKey: CryptoKey;
}

export async function deriveRecoveryKeys(codeBytes: Uint8Array): Promise<RecoveryKeys> {
	return {
		authKey: await hkdf(codeBytes, INFO.recAuth),
		wrapKey: await aesKey(await hkdf(codeBytes, INFO.recWrap))
	};
}

// ---------- Journal key ----------

export async function generateJournalKey(): Promise<CryptoKey> {
	return subtle().generateKey({ name: 'AES-GCM', length: 256 }, true, ['encrypt', 'decrypt']);
}

export async function wrapJournalKey(journalKey: CryptoKey, wrapKey: CryptoKey): Promise<Uint8Array> {
	const raw = new Uint8Array(await subtle().exportKey('raw', journalKey));
	try {
		return await seal(wrapKey, raw, DEK_AAD);
	} finally {
		raw.fill(0);
	}
}

export async function unwrapJournalKey(wrapped: Uint8Array, wrapKey: CryptoKey): Promise<CryptoKey> {
	const raw = await open(wrapKey, wrapped, DEK_AAD);
	try {
		return await aesKey(raw, true);
	} finally {
		raw.fill(0);
	}
}

// ---------- Account material ----------

/** What the server receives when an account is created or a password changes. All base64url. */
export interface PasswordMaterial {
	kdfSalt: string;
	kdfParams: KdfParams;
	authKey: string;
	wrappedKeyPassword: string;
}

export interface RecoveryMaterial {
	recoveryAuth: string;
	wrappedKeyRecovery: string;
}

export async function passwordMaterial(
	password: string,
	journalKey: CryptoKey,
	params: KdfParams = DEFAULT_KDF
): Promise<PasswordMaterial> {
	const salt = randomBytes(16);
	const pk = await derivePasswordKeys(password, salt, params);
	return {
		kdfSalt: toB64(salt),
		kdfParams: params,
		authKey: toB64(pk.authKey),
		wrappedKeyPassword: toB64(await wrapJournalKey(journalKey, pk.wrapKey))
	};
}

export async function recoveryMaterial(journalKey: CryptoKey): Promise<{ code: string; material: RecoveryMaterial }> {
	const bytes = randomBytes(20);
	const rk = await deriveRecoveryKeys(bytes);
	const material = {
		recoveryAuth: toB64(rk.authKey),
		wrappedKeyRecovery: toB64(await wrapJournalKey(journalKey, rk.wrapKey))
	};
	const code = formatRecoveryCode(bytes);
	bytes.fill(0);
	return { code, material };
}

export async function newAccount(password: string, params: KdfParams = DEFAULT_KDF) {
	const journalKey = await generateJournalKey();
	const pw = await passwordMaterial(password, journalKey, params);
	const rec = await recoveryMaterial(journalKey);
	return { journalKey, recoveryCode: rec.code, material: { ...pw, ...rec.material } };
}

// ---------- Day pages ----------

export function dayAad(userId: number, day: string): Uint8Array {
	return utf8(`tideline:day:v1:${userId}:${day}`);
}

export async function encryptJson(key: CryptoKey, value: unknown, aad: Uint8Array): Promise<string> {
	return toB64(await seal(key, utf8(JSON.stringify(value)), aad));
}

export async function decryptJson<T>(key: CryptoKey, b64: string, aad: Uint8Array): Promise<T> {
	const pt = await open(key, fromB64(b64), aad);
	return JSON.parse(new TextDecoder().decode(pt)) as T;
}

// ---------- Passkeys (WebAuthn PRF) ----------

/** The same PRF input for every passkey. Each passkey still gives its own secret output. */
export async function prfSalt(): Promise<Uint8Array> {
	return new Uint8Array(await subtle().digest('SHA-256', buf(utf8('tideline-prf-salt-v1'))));
}

/** Turns a passkey's PRF output into the key that wraps the journal key for that passkey. */
export async function derivePasskeyWrapKey(prfOutput: Uint8Array): Promise<CryptoKey> {
	return aesKey(await hkdf(prfOutput, 'tideline-passkey-wrap-v1'));
}
