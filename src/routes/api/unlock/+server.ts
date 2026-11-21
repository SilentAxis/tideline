// SPDX-License-Identifier: AGPL-3.0-or-later
import { toB64 } from '$lib/crypto/encoding';
import { unlock } from '$lib/server/accounts';
import { b64, body, fail, json, requireUser } from '$lib/server/http';
import { allow } from '$lib/server/ratelimit';

export const POST = async (event) => {
	const user = requireUser(event);
	if (!allow(`unlock:${user.id}`, 10, 15 * 60_000)) fail(429, 'Too many tries. Wait 15 minutes and try again.');
	const o = await body(event.request);
	const wrapped = await unlock(user.id, b64(o, 'authKey', 32, 32));
	if (!wrapped) fail(401, 'That password isn’t right.');
	return json({ wrappedKeyPassword: toB64(wrapped) });
};
