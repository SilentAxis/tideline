// SPDX-License-Identifier: AGPL-3.0-or-later
import { unlock } from '$lib/server/accounts';
import { b64, body, fail, json, requireUser } from '$lib/server/http';
import { allow } from '$lib/server/ratelimit';
import { registrationOptions } from '$lib/server/webauthn';

// Adding a passkey needs the password, so a stolen sign-in cookie can't add one.
export const POST = async (event) => {
	const user = requireUser(event);
	if (!allow(`pk-reg:${user.id}`, 10, 15 * 60_000)) fail(429, 'Too many tries. Wait 15 minutes and try again.');
	const o = await body(event.request);
	if (!(await unlock(user.id, b64(o, 'authKey', 32, 32)))) fail(401, 'That password isn’t right.');
	return json(await registrationOptions(event, user));
};
