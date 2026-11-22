// SPDX-License-Identifier: AGPL-3.0-or-later
import { b64, body, fail, json, requireUser, str } from '$lib/server/http';
import { finishRegistration } from '$lib/server/webauthn';

export const POST = async (event) => {
	const user = requireUser(event);
	const o = await body(event.request);
	const wrapped = o.wrappedKey === null || o.wrappedKey === undefined ? null : b64(o, 'wrappedKey', 60, 60);
	if (!o.response || typeof o.response !== 'object') fail(400, 'Missing response.');
	const ok = await finishRegistration(event, user, str(o, 'challengeId', { max: 64 }), o.response, str(o, 'name', { min: 1, max: 60 }), wrapped);
	if (!ok) fail(400, 'That passkey couldn’t be checked. Try adding it again.');
	return json({ ok: true });
};
