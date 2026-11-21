// SPDX-License-Identifier: AGPL-3.0-or-later
import { Conflict, joinWithInvite } from '$lib/server/accounts';
import { body, clientIp, fail, isSecure, json, newUserInput, str } from '$lib/server/http';
import { allow } from '$lib/server/ratelimit';
import { createSession, setSessionCookie } from '$lib/server/sessions';

export const POST = async (event) => {
	if (!allow(`join:${clientIp(event)}`, 10, 15 * 60_000)) fail(429, 'Too many tries. Wait 15 minutes and try again.');
	const o = await body(event.request);
	try {
		const id = await joinWithInvite(str(o, 'token', { max: 64 }), newUserInput(o));
		setSessionCookie(event.cookies, createSession(id, event.request.headers.get('user-agent') || ''), isSecure(event));
		return json({ ok: true, userId: id });
	} catch (e) {
		if (e instanceof Conflict) fail(409, e.message);
		throw e;
	}
};
