// SPDX-License-Identifier: AGPL-3.0-or-later
import { toB64 } from '$lib/crypto/encoding';
import { prelogin } from '$lib/server/accounts';
import { body, clientIp, fail, json, str, USERNAME } from '$lib/server/http';
import { allow } from '$lib/server/ratelimit';

export const POST = async (event) => {
	if (!allow(`pre:${clientIp(event)}`, 60, 15 * 60_000)) fail(429, 'Too many tries. Wait 15 minutes and try again.');
	const o = await body(event.request);
	const username = str(o, 'username', { max: 32 });
	if (!USERNAME.test(username)) fail(400, 'Usernames use letters, numbers, dots, dashes or underscores.');
	const p = prelogin(username.toLowerCase());
	return json({ kdfSalt: toB64(p.kdfSalt), kdfParams: p.kdfParams });
};
