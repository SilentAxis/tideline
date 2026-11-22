// SPDX-License-Identifier: AGPL-3.0-or-later
import { toB64 } from '$lib/crypto/encoding';
import { isValidDay } from '$lib/day';
import { Conflict, getDay, putDay } from '$lib/server/accounts';
import { b64, body, fail, intIn, json, requireUser } from '$lib/server/http';

function day(params: { day: string }): string {
	if (!isValidDay(params.day)) fail(400, 'Dates look like 2026-11-21.');
	return params.day;
}

export const GET = (event) => {
	const user = requireUser(event);
	const d = getDay(user.id, day(event.params));
	return json(d ? { blob: toB64(d.blob), version: d.version, updatedAt: d.updatedAt, keyGen: d.keyGen } : { blob: null, version: 0 });
};

export const PUT = async (event) => {
	const user = requireUser(event);
	const d = day(event.params);
	const o = await body(event.request);
	try {
		return json(putDay(user.id, d, b64(o, 'blob', 28, 1_000_000), intIn(o, 'version', 0, Number.MAX_SAFE_INTEGER)));
	} catch (e) {
		if (e instanceof Conflict) fail(409, e.message);
		throw e;
	}
};
