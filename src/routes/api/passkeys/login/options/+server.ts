// SPDX-License-Identifier: AGPL-3.0-or-later
import { clientIp, fail, json } from '$lib/server/http';
import { allow } from '$lib/server/ratelimit';
import { authenticationOptions } from '$lib/server/webauthn';

export const POST = async (event) => {
	if (!allow(`pk-opt:${clientIp(event)}`, 60, 15 * 60_000)) fail(429, 'Too many tries. Wait 15 minutes and try again.');
	return json(await authenticationOptions(event, event.locals.user));
};
