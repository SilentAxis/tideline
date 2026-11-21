// SPDX-License-Identifier: AGPL-3.0-or-later
import { Conflict, createReset } from '$lib/server/accounts';
import { fail, json, requireAdmin } from '$lib/server/http';

export const POST = (event) => {
	const admin = requireAdmin(event);
	const id = Number(event.params.id);
	if (!Number.isInteger(id) || id < 1) fail(400, 'Unknown member.');
	try {
		const r = createReset(admin.id, id);
		return json({ url: `${event.url.origin}/reset#${r.token}`, expiresAt: r.expiresAt });
	} catch (e) {
		if (e instanceof Conflict) fail(409, e.message);
		throw e;
	}
};
