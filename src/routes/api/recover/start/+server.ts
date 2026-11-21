// SPDX-License-Identifier: AGPL-3.0-or-later
import { toB64 } from '$lib/crypto/encoding';
import { recoveryStart } from '$lib/server/accounts';
import { b64, body, clientIp, fail, json, str } from '$lib/server/http';
import { allow } from '$lib/server/ratelimit';

export const POST = async (event) => {
	const o = await body(event.request);
	const username = str(o, 'username', { max: 32 }).toLowerCase();
	if (!allow(`rec-ip:${clientIp(event)}`, 20, 60 * 60_000) || !allow(`rec-user:${username}`, 5, 60 * 60_000)) {
		fail(429, 'Too many recovery attempts. Wait an hour and try again.');
	}
	const r = await recoveryStart(username, b64(o, 'recoveryAuth', 32, 32));
	if (!r) fail(401, 'That username and recovery code don’t match.');
	return json({ ticket: r.ticket, wrappedKeyRecovery: toB64(r.wrappedKeyRecovery) });
};
