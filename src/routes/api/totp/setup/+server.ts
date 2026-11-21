// SPDX-License-Identifier: AGPL-3.0-or-later
import { unlock } from '$lib/server/accounts';
import { b64, body, fail, json, requireUser } from '$lib/server/http';
import { allow } from '$lib/server/ratelimit';
import { base32, otpauthUri, startPending } from '$lib/server/totp';

export const POST = async (event) => {
	const user = requireUser(event);
	if (!allow(`totp-setup:${user.id}`, 10, 15 * 60_000)) fail(429, 'Too many tries. Wait 15 minutes and try again.');
	const o = await body(event.request);
	if (!(await unlock(user.id, b64(o, 'authKey', 32, 32)))) fail(401, 'That password isn’t right.');
	const secret = startPending(user.id);
	return json({ secret: base32(secret), uri: otpauthUri(secret, user.username) });
};
