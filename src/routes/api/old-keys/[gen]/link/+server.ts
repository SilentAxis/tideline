// SPDX-License-Identifier: AGPL-3.0-or-later
import { Conflict, oldKeyLink } from '$lib/server/accounts';
import { b64, body, fail, json, requireUser } from '$lib/server/http';

export const POST = async (event) => {
	const user = requireUser(event);
	const gen = Number(event.params.gen);
	if (!Number.isInteger(gen) || gen < 1) fail(400, 'Unknown key.');
	const o = await body(event.request);
	try {
		oldKeyLink(user.id, gen, b64(o, 'wrappedKey', 60, 60));
	} catch (e) {
		if (e instanceof Conflict) fail(409, e.message);
		throw e;
	}
	return json({ ok: true });
};
