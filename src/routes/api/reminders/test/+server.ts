// SPDX-License-Identifier: AGPL-3.0-or-later
import { fail, json, requireUser } from '$lib/server/http';
import { allow } from '$lib/server/ratelimit';
import { deliver, getReminders } from '$lib/server/reminders';

/** Send a test reminder to the saved addresses. */
export const POST = async (event) => {
	const user = requireUser(event);
	if (!allow(`remind-test:${user.id}`, 3, 10 * 60_000)) fail(429, 'That’s a few tests already. Wait 10 minutes and try again.');
	const s = getReminders(user.id);
	if (!s.via) fail(400, 'Choose where reminders go and save first.');
	try {
		const used = await deliver(s, 'Test reminder');
		if (!used.length) fail(400, 'None of the places you picked are set up on this server.');
		return json({ sentTo: used });
	} catch (e) {
		if ((e as { status?: number }).status) throw e;
		console.error(`Test reminder for user ${user.id} failed: ${(e as Error).message}`);
		fail(502, `The reminder couldn’t be sent (${(e as Error).message}). Ask whoever runs Tideline to check the server log.`);
	}
};
