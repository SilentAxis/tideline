// SPDX-License-Identifier: AGPL-3.0-or-later
// Accounts, invites, sign-in, recovery, settings and day pages.
// The server never sees passwords, recovery codes, journal keys or journal text.

import { timingSafeEqual } from 'node:crypto';
import type { KdfParams } from '$lib/crypto/keys';
import type { Clock, UserSettings } from '$lib/day';
import { config } from './config';
import { bytes, getDb, now, tx } from './db';
import { dummyVerify, fakeSalt, hashSecret, sha256, token, verifySecret } from './secrets';
import type { SessionUser } from './sessions';

export interface PasswordInput {
	kdfSalt: Uint8Array;
	kdfParams: KdfParams;
	authKey: Uint8Array;
	wrappedKeyPassword: Uint8Array;
}

export interface RecoveryInput {
	recoveryAuth: Uint8Array;
	wrappedKeyRecovery: Uint8Array;
}

export interface NewUserInput extends PasswordInput, RecoveryInput {
	username: string;
	displayName: string;
}

export class Conflict extends Error {}

const DEFAULT_KDF_FOR_UNKNOWN: KdfParams = { alg: 'argon2id', memoryKiB: 65536, iterations: 3, parallelism: 1 };

// ---------- First-run setup ----------

let generatedSetupCode = '';

export function userCount(): number {
	return Number((getDb().prepare('SELECT COUNT(*) AS n FROM users').get() as { n: number }).n);
}

/** The code needed to create the first admin. Empty once anyone has an account. */
export function currentSetupCode(): string {
	if (userCount() > 0) return '';
	if (config.setupCode) return config.setupCode;
	if (!generatedSetupCode) generatedSetupCode = token(9).toUpperCase().replace(/[^A-Z0-9]/g, 'X').match(/.{4}/g)!.join('-');
	return generatedSetupCode;
}

function sameText(a: string, b: string): boolean {
	const x = sha256(a.trim().toUpperCase());
	const y = sha256(b.trim().toUpperCase());
	return timingSafeEqual(x, y);
}

async function insertUser(input: NewUserInput, role: 'admin' | 'member'): Promise<number> {
	const auth = await hashSecret(input.authKey);
	const rec = await hashSecret(input.recoveryAuth);
	const ts = now();
	try {
		const r = getDb()
			.prepare(
				`INSERT INTO users (username, display_name, role, kdf_salt, kdf_params, auth_hash, auth_salt, wrapped_key_password,
				 recovery_hash, recovery_salt, wrapped_key_recovery, created_at, updated_at)
				 VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
			)
			.run(
				input.username,
				input.displayName,
				role,
				input.kdfSalt,
				JSON.stringify(input.kdfParams),
				auth.hash,
				auth.salt,
				input.wrappedKeyPassword,
				rec.hash,
				rec.salt,
				input.wrappedKeyRecovery,
				ts,
				ts
			);
		return Number(r.lastInsertRowid);
	} catch (e) {
		if (String(e).includes('UNIQUE')) throw new Conflict('That username is taken. Try another one.');
		throw e;
	}
}

export async function setupAdmin(code: string, input: NewUserInput): Promise<number> {
	const expected = currentSetupCode();
	if (!expected || !sameText(code, expected)) throw new Conflict('That setup code isn’t right, or setup is already done.');
	// Hash outside the transaction (it's slow), then check again inside it.
	const id = await insertUser(input, 'admin');
	if (userCount() !== 1) {
		getDb().prepare('DELETE FROM users WHERE id = ?').run(id);
		throw new Conflict('Setup is already done.');
	}
	generatedSetupCode = '';
	return id;
}

// ---------- Invites ----------

export function createInvite(adminId: number): { token: string; expiresAt: string } {
	const t = token(24);
	const expiresAt = new Date(Date.now() + config.inviteHours * 3600_000).toISOString();
	getDb().prepare('INSERT INTO invites (token_hash, created_by, created_at, expires_at) VALUES (?, ?, ?, ?)').run(sha256(t), adminId, now(), expiresAt);
	return { token: t, expiresAt };
}

export function listInvites(): { id: number; createdAt: string; expiresAt: string; createdBy: string }[] {
	return (
		getDb()
			.prepare(
				`SELECT i.rowid AS id, i.created_at, i.expires_at, u.display_name FROM invites i JOIN users u ON u.id = i.created_by
				 WHERE i.used_at IS NULL AND i.expires_at > ? ORDER BY i.created_at DESC`
			)
			.all(now()) as { id: number; created_at: string; expires_at: string; display_name: string }[]
	).map((r) => ({ id: Number(r.id), createdAt: r.created_at, expiresAt: r.expires_at, createdBy: r.display_name }));
}

export function revokeInvite(id: number): void {
	getDb().prepare('DELETE FROM invites WHERE rowid = ? AND used_at IS NULL').run(id);
}

export function inviteValid(t: string): boolean {
	const row = getDb().prepare('SELECT expires_at, used_at FROM invites WHERE token_hash = ?').get(sha256(t)) as
		| { expires_at: string; used_at: string | null }
		| undefined;
	return !!row && !row.used_at && row.expires_at > now();
}

export async function joinWithInvite(t: string, input: NewUserInput): Promise<number> {
	if (!inviteValid(t)) throw new Conflict('This invite link has expired or was already used. Ask your admin for a new one.');
	const id = await insertUser(input, 'member');
	const claimed = getDb()
		.prepare('UPDATE invites SET used_at = ?, used_by = ? WHERE token_hash = ? AND used_at IS NULL AND expires_at > ?')
		.run(now(), id, sha256(t), now());
	if (Number(claimed.changes) !== 1) {
		getDb().prepare('DELETE FROM users WHERE id = ?').run(id);
		throw new Conflict('This invite link was just used by someone else.');
	}
	return id;
}

// ---------- Sign-in ----------

interface UserRow {
	id: number;
	username: string;
	display_name: string;
	role: 'admin' | 'member';
	disabled: number;
	kdf_salt: Uint8Array;
	kdf_params: string;
	auth_hash: Uint8Array;
	auth_salt: Uint8Array;
	wrapped_key_password: Uint8Array;
	recovery_hash: Uint8Array;
	recovery_salt: Uint8Array;
	wrapped_key_recovery: Uint8Array;
	hour_start: number;
	hour_end: number;
	clock: Clock;
	lock_minutes: number;
}

function byUsername(username: string): UserRow | undefined {
	return getDb().prepare('SELECT * FROM users WHERE username = ?').get(username) as UserRow | undefined;
}

function byId(id: number): UserRow {
	const r = getDb().prepare('SELECT * FROM users WHERE id = ?').get(id) as UserRow | undefined;
	if (!r) throw new Error('No such user');
	return r;
}

function toSessionUser(r: UserRow): SessionUser {
	return { id: r.id, username: r.username, displayName: r.display_name, role: r.role };
}

/** Salt and settings for deriving keys. Unknown usernames get a stable fake, so they look the same. */
export function prelogin(username: string): { kdfSalt: Uint8Array; kdfParams: KdfParams } {
	const r = byUsername(username);
	if (r) return { kdfSalt: bytes(r.kdf_salt), kdfParams: JSON.parse(r.kdf_params) };
	return { kdfSalt: fakeSalt(username), kdfParams: DEFAULT_KDF_FOR_UNKNOWN };
}

export async function login(username: string, authKey: Uint8Array): Promise<{ user: SessionUser; wrappedKeyPassword: Uint8Array } | null> {
	const r = byUsername(username);
	if (!r) {
		await dummyVerify();
		return null;
	}
	const ok = await verifySecret(authKey, bytes(r.auth_hash), bytes(r.auth_salt));
	if (!ok || r.disabled) return null;
	return { user: toSessionUser(r), wrappedKeyPassword: bytes(r.wrapped_key_password) };
}

/** For unlocking with a session already in place: check the password again, then hand back the wrapped key. */
export async function unlock(userId: number, authKey: Uint8Array): Promise<Uint8Array | null> {
	const r = byId(userId);
	const ok = await verifySecret(authKey, bytes(r.auth_hash), bytes(r.auth_salt));
	return ok ? bytes(r.wrapped_key_password) : null;
}

export function keyParams(userId: number): { kdfSalt: Uint8Array; kdfParams: KdfParams } {
	const r = byId(userId);
	return { kdfSalt: bytes(r.kdf_salt), kdfParams: JSON.parse(r.kdf_params) };
}

export async function changePassword(userId: number, currentAuth: Uint8Array, next: PasswordInput): Promise<boolean> {
	if (!(await unlock(userId, currentAuth))) return false;
	await writePassword(userId, next);
	return true;
}

async function writePassword(userId: number, next: PasswordInput) {
	const auth = await hashSecret(next.authKey);
	getDb()
		.prepare('UPDATE users SET kdf_salt = ?, kdf_params = ?, auth_hash = ?, auth_salt = ?, wrapped_key_password = ?, updated_at = ? WHERE id = ?')
		.run(next.kdfSalt, JSON.stringify(next.kdfParams), auth.hash, auth.salt, next.wrappedKeyPassword, now(), userId);
}

async function writeRecovery(userId: number, rec: RecoveryInput) {
	const h = await hashSecret(rec.recoveryAuth);
	getDb()
		.prepare('UPDATE users SET recovery_hash = ?, recovery_salt = ?, wrapped_key_recovery = ?, updated_at = ? WHERE id = ?')
		.run(h.hash, h.salt, rec.wrappedKeyRecovery, now(), userId);
}

export async function replaceRecovery(userId: number, currentAuth: Uint8Array, rec: RecoveryInput): Promise<boolean> {
	if (!(await unlock(userId, currentAuth))) return false;
	await writeRecovery(userId, rec);
	return true;
}

// ---------- Recovery with the recovery code ----------

const tickets = new Map<string, { userId: number; expires: number }>();

export async function recoveryStart(username: string, recoveryAuth: Uint8Array): Promise<{ ticket: string; wrappedKeyRecovery: Uint8Array } | null> {
	const r = byUsername(username);
	if (!r) {
		await dummyVerify();
		return null;
	}
	const ok = await verifySecret(recoveryAuth, bytes(r.recovery_hash), bytes(r.recovery_salt));
	if (!ok || r.disabled) return null;
	const ticket = token(24);
	tickets.set(ticket, { userId: r.id, expires: Date.now() + 10 * 60_000 });
	return { ticket, wrappedKeyRecovery: bytes(r.wrapped_key_recovery) };
}

/** Sets a new password and a new recovery code (the old code has been typed in, so it's retired). */
export async function recoveryFinish(ticket: string, pw: PasswordInput, rec: RecoveryInput): Promise<SessionUser | null> {
	const t = tickets.get(ticket);
	tickets.delete(ticket);
	if (!t || t.expires < Date.now()) return null;
	await writePassword(t.userId, pw);
	await writeRecovery(t.userId, rec);
	return toSessionUser(byId(t.userId));
}

// ---------- Settings ----------

export function getSettings(userId: number): UserSettings {
	const r = byId(userId);
	return { hourStart: r.hour_start, hourEnd: r.hour_end, clock: r.clock, lockMinutes: r.lock_minutes };
}

export function updateSettings(userId: number, s: UserSettings): UserSettings {
	const start = Math.min(s.hourStart, s.hourEnd);
	const end = Math.max(s.hourStart, s.hourEnd);
	getDb()
		.prepare('UPDATE users SET hour_start = ?, hour_end = ?, clock = ?, lock_minutes = ?, updated_at = ? WHERE id = ?')
		.run(start, end, s.clock, s.lockMinutes, now(), userId);
	return getSettings(userId);
}

// ---------- Day pages (ciphertext only) ----------

export function getDay(userId: number, day: string): { blob: Uint8Array; version: number; updatedAt: string } | null {
	const r = getDb().prepare('SELECT blob, version, updated_at FROM days WHERE user_id = ? AND day = ?').get(userId, day) as
		| { blob: Uint8Array; version: number; updated_at: string }
		| undefined;
	return r ? { blob: bytes(r.blob), version: Number(r.version), updatedAt: r.updated_at } : null;
}

/** Saves a day only if nobody else saved it since `expectedVersion` (0 = new). */
export function putDay(userId: number, day: string, blob: Uint8Array, expectedVersion: number): { version: number } {
	return tx(() => {
		const db = getDb();
		const cur = db.prepare('SELECT version FROM days WHERE user_id = ? AND day = ?').get(userId, day) as { version: number } | undefined;
		const curVersion = cur ? Number(cur.version) : 0;
		if (curVersion !== expectedVersion) throw new Conflict('This page was changed on another device.');
		const next = curVersion + 1;
		db.prepare(
			`INSERT INTO days (user_id, day, blob, version, updated_at) VALUES (?, ?, ?, ?, ?)
			 ON CONFLICT (user_id, day) DO UPDATE SET blob = excluded.blob, version = excluded.version, updated_at = excluded.updated_at`
		).run(userId, day, blob, next, now());
		return { version: next };
	});
}

// ---------- Admin ----------

export function listUsers() {
	return (
		getDb().prepare('SELECT id, username, display_name, role, disabled, created_at FROM users ORDER BY created_at').all() as {
			id: number;
			username: string;
			display_name: string;
			role: string;
			disabled: number;
			created_at: string;
		}[]
	).map((r) => ({
		id: Number(r.id),
		username: r.username,
		displayName: r.display_name,
		role: r.role,
		disabled: !!r.disabled,
		createdAt: r.created_at
	}));
}

export function setDisabled(adminId: number, userId: number, disabled: boolean): void {
	if (adminId === userId) throw new Conflict('You can’t disable your own account.');
	getDb().prepare('UPDATE users SET disabled = ?, updated_at = ? WHERE id = ?').run(disabled ? 1 : 0, now(), userId);
	if (disabled) getDb().prepare('DELETE FROM sessions WHERE user_id = ?').run(userId);
}

/** Ciphertext for every saved day in [from, to], oldest first. */
export function listDays(userId: number, from: string, to: string): { day: string; blob: Uint8Array; version: number }[] {
	return (
		getDb().prepare('SELECT day, blob, version FROM days WHERE user_id = ? AND day >= ? AND day <= ? ORDER BY day').all(userId, from, to) as {
			day: string;
			blob: Uint8Array;
			version: number;
		}[]
	).map((r) => ({ day: r.day, blob: bytes(r.blob), version: Number(r.version) }));
}
