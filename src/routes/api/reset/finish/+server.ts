// SPDX-License-Identifier: AGPL-3.0-or-later
import { completeReset } from '$lib/server/accounts';
import { body, clientIp, fail, isSecure, json, passwordInput, recoveryInput, str } from '$lib/server/http';
import { allow } from '$lib/server/ratelimit';
import { createSession, setSessionCookie } from '$lib/server/sessions';

export const POST = async (event) => {
	if (!allow(`reset:${clientIp(event)}`, 10, 15 * 60_000)) fail(429, 'Too many tries. Wait 15 minutes and try again.');
	const o = await body(event.request);
	const user = await completeReset(str(o, 'token', { max: 64 }), passwordInput(o), recoveryInput(o));
	if (!user) fail(410, 'This reset link has expired or was already used. Ask your admin for a new one.');
	setSessionCookie(event.cookies, createSession(user.id, event.request.headers.get('user-agent') || ''), isSecure(event));
	return json({ user });
};
