// SPDX-License-Identifier: AGPL-3.0-or-later
import { json } from '$lib/server/http';
import { clearSessionCookie, destroySession } from '$lib/server/sessions';

export const POST = ({ locals, cookies }) => {
	destroySession(locals.sessionToken);
	clearSessionCookie(cookies);
	return json({ ok: true });
};
