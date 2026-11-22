// SPDX-License-Identifier: AGPL-3.0-or-later
import { deletePasskey } from '$lib/server/accounts';
import { fail, json, requireUser } from '$lib/server/http';

export const DELETE = (event) => {
	const user = requireUser(event);
	if (!deletePasskey(user.id, event.params.id)) fail(404, 'That passkey isn’t on your account.');
	return json({ ok: true });
};
