// SPDX-License-Identifier: AGPL-3.0-or-later
import { toB64 } from '$lib/crypto/encoding';
import { currentKeyGen } from '$lib/server/accounts';
import { body, clientIp, fail, isSecure, json, str } from '$lib/server/http';
import { allow } from '$lib/server/ratelimit';
import { createSession, setSessionCookie } from '$lib/server/sessions';
import { finishAuthentication } from '$lib/server/webauthn';

// A passkey with user verification counts as two factors (the device plus a fingerprint, face or PIN).
export const POST = async (event) => {
	if (!allow(`pk-login:${clientIp(event)}`, 30, 15 * 60_000)) fail(429, 'Too many tries. Wait 15 minutes and try again.');
	const o = await body(event.request);
	if (!o.response || typeof o.response !== 'object') fail(400, 'Missing response.');
	const r = await finishAuthentication(event, str(o, 'challengeId', { max: 64 }), o.response as { id?: unknown });
	if (!r) fail(401, 'That passkey didn’t work here. Try again, or use your password.');
	if (event.locals.user && event.locals.user.id !== r.user.id) fail(403, 'That passkey belongs to someone else.');
	if (!event.locals.user) setSessionCookie(event.cookies, createSession(r.user.id, event.request.headers.get('user-agent') || ''), isSecure(event));
	const unlocks = r.passkey.wrappedKey && r.passkey.keyGen === currentKeyGen(r.user.id);
	return json({ user: r.user, wrappedKey: unlocks ? toB64(r.passkey.wrappedKey!) : null });
};
