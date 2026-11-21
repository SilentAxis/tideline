// SPDX-License-Identifier: AGPL-3.0-or-later
import { Conflict, setupAdmin } from '$lib/server/accounts';
import { body, clientIp, fail, isSecure, json, newUserInput, str } from '$lib/server/http';
import { allow } from '$lib/server/ratelimit';
import { createSession, setSessionCookie } from '$lib/server/sessions';

export const POST = async (event) => {
	if (!allow(`setup:${clientIp(event)}`, 10, 15 * 60_000)) fail(429, 'Too many tries. Wait 15 minutes and try again.');
	const o = await body(event.request);
	const code = str(o, 'setupCode', { min: 4, max: 64 });
	const input = newUserInput(o);
	try {
		const id = await setupAdmin(code, input);
		setSessionCookie(event.cookies, createSession(id, event.request.headers.get('user-agent') || ''), isSecure(event));
		return json({ ok: true, userId: id });
	} catch (e) {
		if (e instanceof Conflict) fail(409, e.message);
		throw e;
	}
};
