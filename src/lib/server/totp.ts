// SPDX-License-Identifier: AGPL-3.0-or-later
// Authenticator-app codes: TOTP (RFC 6238) over HOTP (RFC 4226), HMAC-SHA1, 6 digits, 30 seconds.
// These are the settings every authenticator app supports. Tested against the RFC test vectors.

import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto';

const STEP_SECONDS = 30;
const DIGITS = 6;

export function hotp(secret: Uint8Array, counter: number): string {
	const msg = Buffer.alloc(8);
	msg.writeBigUInt64BE(BigInt(counter));
	const mac = createHmac('sha1', secret).update(msg).digest();
	const offset = mac[mac.length - 1] & 0x0f;
	const bin = ((mac[offset] & 0x7f) << 24) | (mac[offset + 1] << 16) | (mac[offset + 2] << 8) | mac[offset + 3];
	return String(bin % 10 ** DIGITS).padStart(DIGITS, '0');
}

export function stepAt(ms = Date.now()): number {
	return Math.floor(ms / 1000 / STEP_SECONDS);
}

/**
 * Checks a code, allowing one step of clock drift either way. Returns the step it matched,
 * or null. Steps at or before `lastStep` are refused, so a code can't be used twice.
 */
export function verifyTotp(secret: Uint8Array, code: string, lastStep: number, now = Date.now()): number | null {
	const clean = code.replace(/\s/g, '');
	if (!/^\d{6}$/.test(clean)) return null;
	const cur = stepAt(now);
	for (const s of [cur, cur - 1, cur + 1]) {
		if (s <= lastStep) continue;
		const want = Buffer.from(hotp(secret, s));
		if (timingSafeEqual(want, Buffer.from(clean))) return s;
	}
	return null;
}

export function newTotpSecret(): Uint8Array {
	return new Uint8Array(randomBytes(20));
}

const B32 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';

/** RFC 4648 base32 without padding, as authenticator apps expect. */
export function base32(bytes: Uint8Array): string {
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
	if (bits > 0) out += B32[(val << (5 - bits)) & 31];
	return out;
}

export function otpauthUri(secret: Uint8Array, account: string, issuer = 'Tideline'): string {
	const label = encodeURIComponent(`${issuer}:${account}`);
	return `otpauth://totp/${label}?secret=${base32(secret)}&issuer=${encodeURIComponent(issuer)}&algorithm=SHA1&digits=6&period=30`;
}

/** Secrets shown during setup, waiting for the first code before they're saved. */
const pending = new Map<number, { secret: Uint8Array; expires: number }>();

export function startPending(userId: number): Uint8Array {
	const secret = newTotpSecret();
	pending.set(userId, { secret, expires: Date.now() + 10 * 60_000 });
	return secret;
}

export function takePending(userId: number): Uint8Array | null {
	const p = pending.get(userId);
	return p && p.expires > Date.now() ? p.secret : null;
}

export function clearPending(userId: number): void {
	pending.delete(userId);
}
