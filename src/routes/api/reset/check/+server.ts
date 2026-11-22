// SPDX-License-Identifier: AGPL-3.0-or-later
import { resetInfo } from '$lib/server/accounts';
import { body, clientIp, fail, json, str } from '$lib/server/http';
import { allow } from '$lib/server/ratelimit';

export const POST = async (event) => {
	if (!allow(`reset-check:${clientIp(event)}`, 30, 15 * 60_000)) fail(429, 'Too many tries. Wait 15 minutes and try again.');
	const o = await body(event.request);
	const info = resetInfo(str(o, 'token', { max: 64 }));
	return json(info ? { valid: true, ...info } : { valid: false });
};
