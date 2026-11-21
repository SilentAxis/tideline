// SPDX-License-Identifier: AGPL-3.0-or-later
import { revokeInvite } from '$lib/server/accounts';
import { fail, json, requireAdmin } from '$lib/server/http';

export const DELETE = (event) => {
	requireAdmin(event);
	const id = Number(event.params.id);
	if (!Number.isInteger(id) || id < 1) fail(400, 'Unknown invite.');
	revokeInvite(id);
	return json({ ok: true });
};
