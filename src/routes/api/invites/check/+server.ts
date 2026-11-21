// SPDX-License-Identifier: AGPL-3.0-or-later
import { inviteValid } from '$lib/server/accounts';
import { body, clientIp, fail, json, str } from '$lib/server/http';
import { allow } from '$lib/server/ratelimit';

export const POST = async (event) => {
	if (!allow(`inv:${clientIp(event)}`, 30, 15 * 60_000)) fail(429, 'Too many tries. Wait 15 minutes and try again.');
	const o = await body(event.request);
	return json({ valid: inviteValid(str(o, 'token', { max: 64 })) });
};
