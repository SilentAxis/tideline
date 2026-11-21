// SPDX-License-Identifier: AGPL-3.0-or-later
import { setTotp } from '$lib/server/accounts';
import { body, fail, json, requireUser, str } from '$lib/server/http';
import { allow } from '$lib/server/ratelimit';
import { clearPending, takePending, verifyTotp } from '$lib/server/totp';

export const POST = async (event) => {
	const user = requireUser(event);
	if (!allow(`totp-enable:${user.id}`, 10, 15 * 60_000)) fail(429, 'Too many tries. Wait 15 minutes and try again.');
	const o = await body(event.request);
	const secret = takePending(user.id);
	if (!secret) fail(410, 'Setup took too long. Start again.');
	const step = verifyTotp(secret, str(o, 'code', { max: 12 }), 0);
	if (step === null) fail(400, 'That code didn’t work. Check the time on your phone and try the newest code.');
	setTotp(user.id, secret, step);
	clearPending(user.id);
	return json({ ok: true });
};
