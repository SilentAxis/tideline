// SPDX-License-Identifier: AGPL-3.0-or-later
// Server-side hashing of the auth keys that browsers send.
// The browser already stretched the password with Argon2id; scrypt here means a stolen
// database still needs real work per guess, and a stolen hash can't be replayed as a login.

import { createHash, createHmac, randomBytes, scrypt as scryptCb, timingSafeEqual } from 'node:crypto';
import { getDb } from './db';

const SCRYPT = { N: 1 << 15, r: 8, p: 1, maxmem: 64 * 1024 * 1024 };

function scrypt(secret: Uint8Array, salt: Uint8Array): Promise<Buffer> {
	return new Promise((res, rej) =>
		scryptCb(secret, salt, 32, SCRYPT, (err, key) => (err ? rej(err) : res(key)))
	);
}

export async function hashSecret(secret: Uint8Array): Promise<{ hash: Uint8Array; salt: Uint8Array }> {
	const salt = new Uint8Array(randomBytes(16));
	return { hash: new Uint8Array(await scrypt(secret, salt)), salt };
}

export async function verifySecret(secret: Uint8Array, hash: Uint8Array, salt: Uint8Array): Promise<boolean> {
	const got = await scrypt(secret, salt);
	return got.length === hash.length && timingSafeEqual(got, hash);
}

/** Burn the same time as a real check, so unknown usernames don't answer faster. */
export async function dummyVerify(): Promise<void> {
	await scrypt(new Uint8Array(32), new Uint8Array(16));
}

export function sha256(data: Uint8Array | string): Uint8Array {
	return new Uint8Array(createHash('sha256').update(data).digest());
}

export function token(bytes = 32): string {
	return randomBytes(bytes).toString('base64url');
}

/** A per-install secret, kept in the database, used to make fake salts for unknown usernames. */
function serverSecret(): Uint8Array {
	const db = getDb();
	const row = db.prepare("SELECT value FROM meta WHERE key = 'server_secret'").get() as { value: Uint8Array } | undefined;
	if (row) return row.value;
	const v = new Uint8Array(randomBytes(32));
	db.prepare("INSERT OR IGNORE INTO meta (key, value) VALUES ('server_secret', ?)").run(v);
	return (db.prepare("SELECT value FROM meta WHERE key = 'server_secret'").get() as { value: Uint8Array }).value;
}

export function fakeSalt(username: string): Uint8Array {
	return new Uint8Array(createHmac('sha256', serverSecret()).update(`salt:${username.toLowerCase()}`).digest()).slice(0, 16);
}
