// SPDX-License-Identifier: AGPL-3.0-or-later
import { changePassword } from '$lib/server/accounts';
import { b64, body, fail, json, passwordInput, requireUser } from '$lib/server/http';
import { allow } from '$lib/server/ratelimit';
import { destroyAllSessions } from '$lib/server/sessions';

export const POST = async (event) => {
	const user = requireUser(event);
	if (!allow(`pw:${user.id}`, 10, 15 * 60_000)) fail(429, 'Too many tries. Wait 15 minutes and try again.');
	const o = await body(event.request);
	const ok = await changePassword(user.id, b64(o, 'currentAuthKey', 32, 32), passwordInput(o));
	if (!ok) fail(401, 'Your current password isn’t right.');
	destroyAllSessions(user.id, event.locals.sessionToken);
	return json({ ok: true });
};
