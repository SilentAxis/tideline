// SPDX-License-Identifier: AGPL-3.0-or-later
import { updateSettings } from '$lib/server/accounts';
import { body, fail, intIn, json, requireUser } from '$lib/server/http';

export const PUT = async (event) => {
	const user = requireUser(event);
	const o = await body(event.request);
	if (o.clock !== '12' && o.clock !== '24') fail(400, 'clock must be "12" or "24".');
	const s = updateSettings(user.id, {
		hourStart: intIn(o, 'hourStart', 0, 23),
		hourEnd: intIn(o, 'hourEnd', 0, 23),
		clock: o.clock,
		lockMinutes: intIn(o, 'lockMinutes', 1, 120)
	});
	return json({ settings: s });
};
