// SPDX-License-Identifier: AGPL-3.0-or-later
import { recoveryFinish } from '$lib/server/accounts';
import { body, fail, isSecure, json, passwordInput, recoveryInput, str } from '$lib/server/http';
import { createSession, destroyAllSessions, setSessionCookie } from '$lib/server/sessions';

export const POST = async (event) => {
	const o = await body(event.request);
	const user = await recoveryFinish(str(o, 'ticket', { max: 64 }), passwordInput(o), recoveryInput(o));
	if (!user) fail(410, 'Recovery took too long. Start again with your recovery code.');
	destroyAllSessions(user.id);
	setSessionCookie(event.cookies, createSession(user.id, event.request.headers.get('user-agent') || ''), isSecure(event));
	return json({ user });
};
