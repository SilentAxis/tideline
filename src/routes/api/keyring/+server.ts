// SPDX-License-Identifier: AGPL-3.0-or-later
import { toB64 } from '$lib/crypto/encoding';
import { keyring } from '$lib/server/accounts';
import { json, requireUser } from '$lib/server/http';

export const GET = (event) => {
	const user = requireUser(event);
	return json({ keys: keyring(user.id).map((k) => ({ gen: k.gen, wrappedKey: toB64(k.wrappedKey), wrappedByGen: k.wrappedByGen })) });
};
