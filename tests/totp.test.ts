// SPDX-License-Identifier: AGPL-3.0-or-later
import { describe, expect, it } from 'vitest';
import { base32, hotp, otpauthUri, stepAt, verifyTotp } from '$lib/server/totp';

// RFC 6238 appendix B, SHA-1 secret "12345678901234567890". The RFC lists 8 digits; apps use the last 6.
const SECRET = new TextEncoder().encode('12345678901234567890');
const VECTORS: [number, string][] = [
	[59, '287082'],
	[1111111109, '081804'],
	[1111111111, '050471'],
	[1234567890, '005924'],
	[2000000000, '279037'],
	[20000000000, '353130']
];

describe('TOTP', () => {
	it('matches the RFC 6238 test vectors', () => {
		for (const [t, code] of VECTORS) expect(hotp(SECRET, Math.floor(t / 30))).toBe(code);
	});

	it('accepts one step of drift and refuses reuse', () => {
		const now = 1234567890_000;
		const code = hotp(SECRET, stepAt(now));
		const step = verifyTotp(SECRET, code, 0, now);
		expect(step).toBe(stepAt(now));
		expect(verifyTotp(SECRET, code, step!, now)).toBeNull();
		expect(verifyTotp(SECRET, hotp(SECRET, stepAt(now) - 1), 0, now)).toBe(stepAt(now) - 1);
		expect(verifyTotp(SECRET, hotp(SECRET, stepAt(now) - 3), 0, now)).toBeNull();
		expect(verifyTotp(SECRET, '12345', 0, now)).toBeNull();
	});

	it('encodes secrets the way authenticator apps expect', () => {
		expect(base32(SECRET)).toBe('GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ');
		expect(otpauthUri(SECRET, 'alex')).toContain('otpauth://totp/Tideline%3Aalex?secret=GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ');
	});
});
