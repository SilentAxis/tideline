// SPDX-License-Identifier: AGPL-3.0-or-later
import { toB64 } from '$lib/crypto/encoding';
import { oldKeyStart } from '$lib/server/accounts';
import { b64, body, fail, json, requireUser } from '$lib/server/http';
import { allow } from '$lib/server/ratelimit';

export const POST = async (event) => {
	const user = requireUser(event);
	if (!allow(`oldkey:${user.id}`, 5, 60 * 60_000)) fail(429, 'Too many tries. Wait an hour and try again.');
	const gen = Number(event.params.gen);
	if (!Number.isInteger(gen) || gen < 1) fail(400, 'Unknown key.');
	const o = await body(event.request);
	const wrapped = await oldKeyStart(user.id, gen, b64(o, 'recoveryAuth', 32, 32));
	if (!wrapped) fail(401, 'That recovery code doesn’t match your older pages.');
	return json({ wrappedKeyRecovery: toB64(wrapped) });
};
