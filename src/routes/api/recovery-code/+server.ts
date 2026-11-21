// SPDX-License-Identifier: AGPL-3.0-or-later
import { replaceRecovery } from '$lib/server/accounts';
import { b64, body, fail, json, recoveryInput, requireUser } from '$lib/server/http';
import { allow } from '$lib/server/ratelimit';

export const POST = async (event) => {
	const user = requireUser(event);
	if (!allow(`rc:${user.id}`, 10, 15 * 60_000)) fail(429, 'Too many tries. Wait 15 minutes and try again.');
	const o = await body(event.request);
	const ok = await replaceRecovery(user.id, b64(o, 'currentAuthKey', 32, 32), recoveryInput(o));
	if (!ok) fail(401, 'Your password isn’t right.');
	return json({ ok: true });
};
