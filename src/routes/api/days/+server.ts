// SPDX-License-Identifier: AGPL-3.0-or-later
import { toB64 } from '$lib/crypto/encoding';
import { isValidDay } from '$lib/day';
import { listDays } from '$lib/server/accounts';
import { fail, json, requireUser } from '$lib/server/http';

const MAX_DAYS = 400;

export const GET = (event) => {
	const user = requireUser(event);
	const from = event.url.searchParams.get('from') ?? '';
	const to = event.url.searchParams.get('to') ?? '';
	if (!isValidDay(from) || !isValidDay(to) || from > to) fail(400, 'Give from and to as dates like 2026-11-21, with from first.');
	if ((Date.parse(to) - Date.parse(from)) / 86400_000 > MAX_DAYS) fail(400, `Ask for at most ${MAX_DAYS} days at a time.`);
	return json({ days: listDays(user.id, from, to).map((d) => ({ day: d.day, blob: toB64(d.blob), version: d.version, keyGen: d.keyGen })) });
};
