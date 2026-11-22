// SPDX-License-Identifier: AGPL-3.0-or-later
// Small helpers for JSON endpoints: parsing, validation and errors that read well.

import { error, json } from '@sveltejs/kit';
import { fromB64 } from '$lib/crypto/encoding';
import type { KdfParams } from '$lib/crypto/keys';
import type { RequestEvent } from '@sveltejs/kit';
import type { NewUserInput, PasswordInput, RecoveryInput } from './accounts';
import { config } from './config';
import type { SessionUser } from './sessions';

export { json };

export function fail(status: number, message: string, code?: string): never {
	error(status, code ? { message, code } : { message });
}

export async function body(request: Request): Promise<Record<string, unknown>> {
	const type = request.headers.get('content-type') || '';
	if (!type.startsWith('application/json')) fail(415, 'Send the request as JSON.');
	const text = await request.text();
	if (text.length > 1_500_000) fail(413, 'That request is too large.');
	try {
		const v = JSON.parse(text);
		if (v && typeof v === 'object' && !Array.isArray(v)) return v;
	} catch {
		/* fall through */
	}
	fail(400, 'The request body isn’t valid JSON.');
}

export function str(o: Record<string, unknown>, key: string, opts: { min?: number; max?: number; pattern?: RegExp } = {}): string {
	const v = o[key];
	if (typeof v !== 'string') fail(400, `Missing ${key}.`);
	const s = v.trim();
	if (opts.min !== undefined && s.length < opts.min) fail(400, `${key} is too short.`);
	if (opts.max !== undefined && s.length > opts.max) fail(400, `${key} is too long.`);
	if (opts.pattern && !opts.pattern.test(s)) fail(400, `${key} has characters that aren’t allowed.`);
	return s;
}

/** A base64url field decoded to bytes, with a length check (bytes). */
export function b64(o: Record<string, unknown>, key: string, min: number, max: number): Uint8Array {
	const v = o[key];
	if (typeof v !== 'string') fail(400, `Missing ${key}.`);
	let bytes: Uint8Array;
	try {
		bytes = fromB64(v);
	} catch {
		fail(400, `${key} isn’t valid base64url.`);
	}
	if (bytes.length < min || bytes.length > max) fail(400, `${key} has the wrong length.`);
	return bytes;
}

export function intIn(o: Record<string, unknown>, key: string, min: number, max: number): number {
	const v = o[key];
	if (typeof v !== 'number' || !Number.isInteger(v) || v < min || v > max) fail(400, `${key} must be a whole number from ${min} to ${max}.`);
	return v;
}

export function kdfParams(o: Record<string, unknown>): KdfParams {
	const p = o.kdfParams as Record<string, unknown> | undefined;
	if (!p || typeof p !== 'object') fail(400, 'Missing kdfParams.');
	if (p.alg !== 'argon2id') fail(400, 'Unsupported key derivation.');
	return {
		alg: 'argon2id',
		memoryKiB: intIn(p, 'memoryKiB', 19456, 1048576),
		iterations: intIn(p, 'iterations', 2, 20),
		parallelism: intIn(p, 'parallelism', 1, 8)
	};
}

export const USERNAME = /^[a-z0-9][a-z0-9._-]{1,31}$/i;

// ---------- Shared request pieces ----------


export function requireUser(event: RequestEvent): SessionUser {
	if (!event.locals.user) fail(401, 'Please sign in again.');
	return event.locals.user;
}

export function requireAdmin(event: RequestEvent): SessionUser {
	const u = requireUser(event);
	if (u.role !== 'admin') fail(403, 'Only the admin can do that.');
	return u;
}

export function clientIp(event: RequestEvent): string {
	if (config.trustProxy) {
		// The proxy appends the address it saw. Earlier entries come from the client and can be made up,
		// so only the last one is trustworthy for rate limiting.
		const fwd = event.request.headers.get('x-forwarded-for');
		const last = fwd?.split(',').pop()?.trim();
		if (last) return last;
	}
	try {
		return event.getClientAddress();
	} catch {
		return 'unknown';
	}
}

export function isSecure(event: RequestEvent): boolean {
	return event.url.protocol === 'https:';
}

const WRAPPED_KEY = 12 + 32 + 16;

export function passwordInput(o: Record<string, unknown>): PasswordInput {
	return {
		kdfSalt: b64(o, 'kdfSalt', 16, 16),
		kdfParams: kdfParams(o),
		authKey: b64(o, 'authKey', 32, 32),
		wrappedKeyPassword: b64(o, 'wrappedKeyPassword', WRAPPED_KEY, WRAPPED_KEY)
	};
}

export function recoveryInput(o: Record<string, unknown>): RecoveryInput {
	return {
		recoveryAuth: b64(o, 'recoveryAuth', 32, 32),
		wrappedKeyRecovery: b64(o, 'wrappedKeyRecovery', WRAPPED_KEY, WRAPPED_KEY)
	};
}

export function newUserInput(o: Record<string, unknown>): NewUserInput {
	return {
		username: str(o, 'username', { pattern: USERNAME }).toLowerCase(),
		displayName: str(o, 'displayName', { min: 1, max: 40 }),
		...passwordInput(o),
		...recoveryInput(o)
	};
}
