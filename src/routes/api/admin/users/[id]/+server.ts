// SPDX-License-Identifier: AGPL-3.0-or-later
import { Conflict, setDisabled } from '$lib/server/accounts';
import { body, fail, json, requireAdmin } from '$lib/server/http';

export const PATCH = async (event) => {
	const admin = requireAdmin(event);
	const id = Number(event.params.id);
	if (!Number.isInteger(id) || id < 1) fail(400, 'Unknown member.');
	const o = await body(event.request);
	if (typeof o.disabled !== 'boolean') fail(400, 'disabled must be true or false.');
	try {
		setDisabled(admin.id, id, o.disabled);
	} catch (e) {
		if (e instanceof Conflict) fail(409, e.message);
		throw e;
	}
	return json({ ok: true });
};
