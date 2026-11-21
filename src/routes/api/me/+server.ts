// SPDX-License-Identifier: AGPL-3.0-or-later
import { toB64 } from '$lib/crypto/encoding';
import { getSettings, keyParams, profile } from '$lib/server/accounts';
import { json, requireUser } from '$lib/server/http';

export const GET = (event) => {
	const user = requireUser(event);
	const k = keyParams(user.id);
	return json({ user, settings: getSettings(user.id), kdfSalt: toB64(k.kdfSalt), kdfParams: k.kdfParams, ...profile(user.id) });
};
