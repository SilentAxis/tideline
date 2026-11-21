// SPDX-License-Identifier: AGPL-3.0-or-later
// Sign-in sessions. The cookie holds a random token; the database keeps only its SHA-256.

import type { Cookies } from '@sveltejs/kit';
import { config } from './config';
import { getDb, now } from './db';
import { sha256, token } from './secrets';

export const COOKIE = 'tl_session';

export interface SessionUser {
	id: number;
	username: string;
	displayName: string;
	role: 'admin' | 'member';
}

function expiry(): string {
	return new Date(Date.now() + config.sessionIdleDays * 86400_000).toISOString();
}

export function createSession(userId: number, userAgent: string): string {
	const t = token(32);
	const ts = now();
	getDb()
		.prepare('INSERT INTO sessions (id_hash, user_id, created_at, last_seen, expires_at, user_agent) VALUES (?, ?, ?, ?, ?, ?)')
		.run(sha256(t), userId, ts, ts, expiry(), userAgent.slice(0, 200));
	return t;
}

export function sessionUser(t: string | undefined): SessionUser | null {
	if (!t || t.length > 100) return null;
	const db = getDb();
	const row = db
		.prepare(
			`SELECT s.id_hash, s.expires_at, s.last_seen, u.id, u.username, u.display_name, u.role, u.disabled
			 FROM sessions s JOIN users u ON u.id = s.user_id WHERE s.id_hash = ?`
		)
		.get(sha256(t)) as
		| { id_hash: Uint8Array; expires_at: string; last_seen: string; id: number; username: string; display_name: string; role: 'admin' | 'member'; disabled: number }
		| undefined;
	if (!row) return null;
	if (row.disabled || row.expires_at < now()) {
		db.prepare('DELETE FROM sessions WHERE id_hash = ?').run(row.id_hash);
		return null;
	}
	// Slide the expiry forward, at most once a minute.
	if (Date.now() - Date.parse(row.last_seen) > 60_000) {
		db.prepare('UPDATE sessions SET last_seen = ?, expires_at = ? WHERE id_hash = ?').run(now(), expiry(), row.id_hash);
	}
	return { id: row.id, username: row.username, displayName: row.display_name, role: row.role };
}

export function destroySession(t: string | undefined): void {
	if (t) getDb().prepare('DELETE FROM sessions WHERE id_hash = ?').run(sha256(t));
}

export function destroyAllSessions(userId: number, except?: string): void {
	if (except) getDb().prepare('DELETE FROM sessions WHERE user_id = ? AND id_hash != ?').run(userId, sha256(except));
	else getDb().prepare('DELETE FROM sessions WHERE user_id = ?').run(userId);
}

export function setSessionCookie(cookies: Cookies, t: string, secure: boolean): void {
	cookies.set(COOKIE, t, {
		path: '/',
		httpOnly: true,
		sameSite: 'strict',
		secure,
		maxAge: config.sessionIdleDays * 86400
	});
}

export function clearSessionCookie(cookies: Cookies): void {
	cookies.delete(COOKIE, { path: '/' });
}
