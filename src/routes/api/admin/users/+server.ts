// SPDX-License-Identifier: AGPL-3.0-or-later
import { listUsers } from '$lib/server/accounts';
import { json, requireAdmin } from '$lib/server/http';

export const GET = (event) => {
	requireAdmin(event);
	return json({ users: listUsers() });
};
