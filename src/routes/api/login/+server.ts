// SPDX-License-Identifier: AGPL-3.0-or-later
import { toB64 } from '$lib/crypto/encoding';
import { login } from '$lib/server/accounts';
import { b64, body, clientIp, fail, isSecure, json, str } from '$lib/server/http';
import { allow, reset } from '$lib/server/ratelimit';
import { createSession, setSessionCookie } from '$lib/server/sessions';

export const POST = async (event) => {
	const o = await body(event.request);
	const username = str(o, 'username', { max: 32 }).toLowerCase();
	const ipKey = `login-ip:${clientIp(event)}`;
	const userKey = `login-user:${username}`;
	if (!allow(ipKey, 30, 15 * 60_000) || !allow(userKey, 10, 15 * 60_000)) {
		fail(429, 'Too many sign-in attempts. Wait 15 minutes and try again.');
	}
	const code = typeof o.code === 'string' ? o.code.slice(0, 12) : undefined;
	const res = await login(username, b64(o, 'authKey', 32, 32), code);
	if (!res.ok) {
		if (res.reason === 'code-needed') fail(401, 'Enter the 6-digit code from your authenticator app.', 'code-needed');
		if (res.reason === 'code-wrong') fail(401, 'That code didn’t work. Check the time on your phone and try the newest code.', 'code-wrong');
		fail(401, 'That username and password don’t match.');
	}
	reset(userKey);
	setSessionCookie(event.cookies, createSession(res.user.id, event.request.headers.get('user-agent') || ''), isSecure(event));
	return json({ user: res.user, wrappedKeyPassword: toB64(res.wrappedKeyPassword) });
};
