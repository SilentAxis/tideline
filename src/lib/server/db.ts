// SPDX-License-Identifier: AGPL-3.0-or-later
// SQLite through Node's built-in driver: no native add-ons to audit or rebuild.
// The database only ever holds ciphertext for journal content.

import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { config } from './config';

const MIGRATIONS: string[] = [
	// 1: initial schema
	`
	CREATE TABLE users (
		id INTEGER PRIMARY KEY,
		username TEXT NOT NULL UNIQUE COLLATE NOCASE,
		display_name TEXT NOT NULL,
		role TEXT NOT NULL CHECK (role IN ('admin', 'member')),
		disabled INTEGER NOT NULL DEFAULT 0,
		kdf_salt BLOB NOT NULL,
		kdf_params TEXT NOT NULL,
		auth_hash BLOB NOT NULL,
		auth_salt BLOB NOT NULL,
		wrapped_key_password BLOB NOT NULL,
		recovery_hash BLOB NOT NULL,
		recovery_salt BLOB NOT NULL,
		wrapped_key_recovery BLOB NOT NULL,
		hour_start INTEGER NOT NULL DEFAULT 6,
		hour_end INTEGER NOT NULL DEFAULT 23,
		clock TEXT NOT NULL DEFAULT '12' CHECK (clock IN ('12', '24')),
		lock_minutes INTEGER NOT NULL DEFAULT 5,
		created_at TEXT NOT NULL,
		updated_at TEXT NOT NULL
	);
	CREATE TABLE sessions (
		id_hash BLOB PRIMARY KEY,
		user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
		created_at TEXT NOT NULL,
		last_seen TEXT NOT NULL,
		expires_at TEXT NOT NULL,
		user_agent TEXT NOT NULL DEFAULT ''
	);
	CREATE INDEX sessions_user ON sessions(user_id);
	CREATE TABLE invites (
		token_hash BLOB PRIMARY KEY,
		created_by INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
		created_at TEXT NOT NULL,
		expires_at TEXT NOT NULL,
		used_at TEXT,
		used_by INTEGER REFERENCES users(id) ON DELETE SET NULL
	);
	CREATE TABLE days (
		user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
		day TEXT NOT NULL,
		blob BLOB NOT NULL,
		version INTEGER NOT NULL,
		updated_at TEXT NOT NULL,
		PRIMARY KEY (user_id, day)
	);
	CREATE TABLE meta (
		key TEXT PRIMARY KEY,
		value BLOB NOT NULL
	);
	`,
	// 2: passkeys, authenticator codes, admin resets with key generations
	`
	ALTER TABLE users ADD COLUMN key_gen INTEGER NOT NULL DEFAULT 1;
	ALTER TABLE users ADD COLUMN webauthn_id BLOB;
	ALTER TABLE users ADD COLUMN totp_secret BLOB;
	ALTER TABLE users ADD COLUMN totp_last_step INTEGER NOT NULL DEFAULT 0;
	ALTER TABLE days ADD COLUMN key_gen INTEGER NOT NULL DEFAULT 1;
	CREATE TABLE passkeys (
		id TEXT PRIMARY KEY,
		user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
		public_key BLOB NOT NULL,
		counter INTEGER NOT NULL DEFAULT 0,
		transports TEXT NOT NULL DEFAULT '[]',
		name TEXT NOT NULL,
		wrapped_key BLOB,
		key_gen INTEGER NOT NULL,
		created_at TEXT NOT NULL,
		last_used TEXT
	);
	CREATE INDEX passkeys_user ON passkeys(user_id);
	-- Journal keys from before an admin reset. Each can be unlocked again with its recovery code,
	-- after which it's stored wrapped by a newer journal key (wrapped_by_gen).
	CREATE TABLE old_keys (
		user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
		gen INTEGER NOT NULL,
		recovery_hash BLOB NOT NULL,
		recovery_salt BLOB NOT NULL,
		wrapped_key_recovery BLOB NOT NULL,
		wrapped_key BLOB,
		wrapped_by_gen INTEGER,
		created_at TEXT NOT NULL,
		PRIMARY KEY (user_id, gen)
	);
	CREATE TABLE resets (
		token_hash BLOB PRIMARY KEY,
		user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
		created_by INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
		created_at TEXT NOT NULL,
		expires_at TEXT NOT NULL,
		used_at TEXT
	);
	`,
	// 3: reminders. Only times, a label and where to send: never anything from a journal.
	`
	ALTER TABLE users ADD COLUMN timezone TEXT NOT NULL DEFAULT '';
	ALTER TABLE users ADD COLUMN remind_via TEXT NOT NULL DEFAULT '' CHECK (remind_via IN ('', 'email', 'imessage', 'both'));
	ALTER TABLE users ADD COLUMN remind_email TEXT NOT NULL DEFAULT '';
	ALTER TABLE users ADD COLUMN remind_imessage TEXT NOT NULL DEFAULT '';
	ALTER TABLE users ADD COLUMN remind_skip_recent INTEGER NOT NULL DEFAULT 1;
	CREATE TABLE reminders (
		id INTEGER PRIMARY KEY,
		user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
		label TEXT NOT NULL,
		minute INTEGER NOT NULL CHECK (minute BETWEEN 0 AND 1439),
		days INTEGER NOT NULL CHECK (days BETWEEN 1 AND 127),
		enabled INTEGER NOT NULL DEFAULT 1,
		last_sent TEXT NOT NULL DEFAULT ''
	);
	CREATE INDEX reminders_user ON reminders(user_id);
	`
];

let db: DatabaseSync | null = null;

export function getDb(): DatabaseSync {
	if (db) return db;
	mkdirSync(config.dataDir, { recursive: true, mode: 0o700 });
	const d = new DatabaseSync(join(config.dataDir, 'tideline.db'));
	d.exec('PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON; PRAGMA busy_timeout = 5000;');
	migrate(d);
	db = d;
	return d;
}

/** Tests only: close and forget the open database. */
export function closeDb(): void {
	db?.close();
	db = null;
}

function migrate(d: DatabaseSync) {
	const current = Number((d.prepare('PRAGMA user_version').get() as { user_version: number }).user_version);
	for (let v = current; v < MIGRATIONS.length; v++) {
		d.exec('BEGIN');
		try {
			d.exec(MIGRATIONS[v]);
			d.exec(`PRAGMA user_version = ${v + 1}`);
			d.exec('COMMIT');
		} catch (e) {
			d.exec('ROLLBACK');
			throw e;
		}
	}
}

export function tx<T>(fn: () => T): T {
	const d = getDb();
	d.exec('BEGIN IMMEDIATE');
	try {
		const r = fn();
		d.exec('COMMIT');
		return r;
	} catch (e) {
		d.exec('ROLLBACK');
		throw e;
	}
}

export function now(): string {
	return new Date().toISOString();
}

/** SQLite hands BLOBs back as Uint8Array; normalise so callers can rely on it. */
export function bytes(v: unknown): Uint8Array {
	if (v instanceof Uint8Array) return v;
	throw new Error('Expected a BLOB');
}
