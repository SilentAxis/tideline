// SPDX-License-Identifier: AGPL-3.0-or-later
import { body, fail, json, requireUser } from '$lib/server/http';
import { channels, EMAIL_RE, getReminders, IMESSAGE_RE, MAX_REMINDERS, saveReminders, validTimezone, type Reminder, type Via } from '$lib/server/reminders';

export const GET = async (event) => {
	const user = requireUser(event);
	return json({ reminders: getReminders(user.id), channels: channels() });
};

export const PUT = async (event) => {
	const user = requireUser(event);
	const o = await body(event.request);
	const via = o.via as Via;
	if (!['', 'email', 'imessage', 'both'].includes(via)) fail(400, 'Choose where reminders go.');
	const timezone = typeof o.timezone === 'string' ? o.timezone : '';
	if (!validTimezone(timezone)) fail(400, 'This device didn’t report a time zone Tideline knows.');
	const email = typeof o.email === 'string' ? o.email.trim() : '';
	const imessage = typeof o.imessage === 'string' ? o.imessage.replace(/[\s()-]/g, '') : '';
	if (email && (email.length > 254 || !EMAIL_RE.test(email))) fail(400, 'That email address doesn’t look right.');
	if (imessage && (imessage.length > 254 || !IMESSAGE_RE.test(imessage))) fail(400, 'For iMessage, use a phone number starting with + and the country code, or an Apple ID email.');
	if ((via === 'email' || via === 'both') && !email) fail(400, 'Add the email address reminders go to.');
	if ((via === 'imessage' || via === 'both') && !imessage) fail(400, 'Add the phone number or Apple ID reminders go to.');
	const on = channels();
	if ((via === 'email' || via === 'both') && !on.email) fail(400, 'Email reminders aren’t set up on this server.');
	if ((via === 'imessage' || via === 'both') && !on.imessage) fail(400, 'iMessage reminders aren’t set up on this server.');

	if (!Array.isArray(o.items) || o.items.length > MAX_REMINDERS) fail(400, `Up to ${MAX_REMINDERS} reminders.`);
	const items: Reminder[] = o.items.map((raw: unknown, i: number) => {
		const r = (raw ?? {}) as Record<string, unknown>;
		const label = typeof r.label === 'string' ? r.label.trim().replace(/\s+/g, ' ') : '';
		if (!label || label.length > 40) fail(400, `Reminder ${i + 1} needs a short name (up to 40 characters).`);
		const minute = Number(r.minute);
		if (!Number.isInteger(minute) || minute < 0 || minute > 1439) fail(400, `Reminder ${i + 1} needs a time.`);
		const days = Number(r.days);
		if (!Number.isInteger(days) || days < 1 || days > 127) fail(400, `Pick at least one day for “${label}”.`);
		return { label, minute, days, enabled: r.enabled !== false };
	});
	return json({ reminders: saveReminders(user.id, { timezone, via, email, imessage, skipRecent: o.skipRecent !== false, items }), channels: on });
};
