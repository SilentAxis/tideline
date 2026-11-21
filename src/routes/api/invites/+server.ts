// SPDX-License-Identifier: AGPL-3.0-or-later
import { createInvite, listInvites } from '$lib/server/accounts';
import { json, requireAdmin } from '$lib/server/http';

export const GET = (event) => {
	requireAdmin(event);
	return json({ invites: listInvites() });
};

export const POST = (event) => {
	const admin = requireAdmin(event);
	const inv = createInvite(admin.id);
	return json({ url: `${event.url.origin}/join#${inv.token}`, expiresAt: inv.expiresAt });
};
