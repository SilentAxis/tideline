// SPDX-License-Identifier: AGPL-3.0-or-later
import { currentKeyGen, listPasskeys } from '$lib/server/accounts';
import { json, requireUser } from '$lib/server/http';

export const GET = (event) => {
	const user = requireUser(event);
	const gen = currentKeyGen(user.id);
	return json({
		passkeys: listPasskeys(user.id).map((p) => ({ id: p.id, name: p.name, createdAt: p.createdAt, lastUsed: p.lastUsed, unlocks: !!p.wrappedKey && p.keyGen === gen }))
	});
};
