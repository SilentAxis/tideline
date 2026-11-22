// SPDX-License-Identifier: AGPL-3.0-or-later
// Optional check-in reminders by email or iMessage (through BlueBubbles).
//
// The server can't read journals, so reminders know only what they need: a label the person
// chose ("Before work"), a time, which days, their time zone and where to send. The message
// itself is generic and never contains anything written in Tideline.

import { randomBytes } from 'node:crypto';
import { config } from './config';
import { getDb } from './db';

export type Via = '' | 'email' | 'imessage' | 'both';

export interface Reminder {
	id?: number;
	label: string;
	/** Minutes after midnight in the person's time zone. */
	minute: number;
	/** Bit 0 is Sunday, bit 6 is Saturday. */
	days: number;
	enabled: boolean;
}

export interface ReminderSettings {
	timezone: string;
	via: Via;
	email: string;
	imessage: string;
	/** Don't remind if a page was saved in the last 30 minutes. */
	skipRecent: boolean;
	items: Reminder[];
}

export const MAX_REMINDERS = 12;
/** A reminder still goes out if the server was briefly down at its time, up to this late. */
const GRACE_MINUTES = 15;
const RECENT_MINUTES = 30;

export const EMAIL_RE = /^[^\s@<>()",;:]+@[^\s@<>()",;:]+\.[^\s@<>()",;:]+$/;
/** A phone number in international form, or an Apple ID email. */
export const IMESSAGE_RE = /^(\+[1-9]\d{6,14}|[^\s@<>()",;:]+@[^\s@<>()",;:]+\.[^\s@<>()",;:]+)$/;

export function validTimezone(tz: string): boolean {
	if (!tz || tz.length > 64) return false;
	try {
		new Intl.DateTimeFormat('en-US', { timeZone: tz });
		return true;
	} catch {
		return false;
	}
}

export function channels(): { email: boolean; imessage: boolean } {
	return { email: !!(config.smtpUrl && config.mailFrom), imessage: !!(config.blueBubblesUrl && config.blueBubblesPassword) };
}

export function getReminders(userId: number): ReminderSettings {
	const db = getDb();
	const u = db.prepare('SELECT timezone, remind_via, remind_email, remind_imessage, remind_skip_recent FROM users WHERE id = ?').get(userId) as {
		timezone: string;
		remind_via: Via;
		remind_email: string;
		remind_imessage: string;
		remind_skip_recent: number;
	};
	const items = db.prepare('SELECT id, label, minute, days, enabled FROM reminders WHERE user_id = ? ORDER BY minute, id').all(userId) as {
		id: number;
		label: string;
		minute: number;
		days: number;
		enabled: number;
	}[];
	return {
		timezone: u.timezone,
		via: u.remind_via,
		email: u.remind_email,
		imessage: u.remind_imessage,
		skipRecent: !!u.remind_skip_recent,
		items: items.map((r) => ({ id: Number(r.id), label: r.label, minute: Number(r.minute), days: Number(r.days), enabled: !!r.enabled }))
	};
}

/** Replace a person's reminders. Inputs are validated by the API route. */
export function saveReminders(userId: number, s: ReminderSettings): ReminderSettings {
	const db = getDb();
	db.exec('BEGIN IMMEDIATE');
	try {
		db.prepare('UPDATE users SET timezone = ?, remind_via = ?, remind_email = ?, remind_imessage = ?, remind_skip_recent = ? WHERE id = ?').run(
			s.timezone,
			s.via,
			s.email,
			s.imessage,
			s.skipRecent ? 1 : 0,
			userId
		);
		// Keep last_sent for reminders that didn't move, so saving doesn't send one twice in a day.
		const old = new Map(
			(db.prepare('SELECT minute, days, last_sent FROM reminders WHERE user_id = ?').all(userId) as { minute: number; days: number; last_sent: string }[]).map(
				(r) => [`${r.minute}/${r.days}`, r.last_sent]
			)
		);
		db.prepare('DELETE FROM reminders WHERE user_id = ?').run(userId);
		const ins = db.prepare('INSERT INTO reminders (user_id, label, minute, days, enabled, last_sent) VALUES (?, ?, ?, ?, ?, ?)');
		for (const r of s.items) ins.run(userId, r.label, r.minute, r.days, r.enabled ? 1 : 0, old.get(`${r.minute}/${r.days}`) ?? '');
		db.exec('COMMIT');
	} catch (e) {
		db.exec('ROLLBACK');
		throw e;
	}
	return getReminders(userId);
}

/** The date, weekday and minute of the day for a moment in a time zone. */
export function localParts(at: Date, timezone: string): { day: string; weekday: number; minute: number } {
	const f = new Intl.DateTimeFormat('en-US', {
		timeZone: timezone || 'UTC',
		year: 'numeric',
		month: '2-digit',
		day: '2-digit',
		weekday: 'short',
		hour: '2-digit',
		minute: '2-digit',
		hourCycle: 'h23'
	});
	const p = Object.fromEntries(f.formatToParts(at).map((x) => [x.type, x.value]));
	const weekday = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].indexOf(p.weekday);
	return { day: `${p.year}-${p.month}-${p.day}`, weekday, minute: Number(p.hour) * 60 + Number(p.minute) };
}

export interface Message {
	subject: string;
	text: string;
}

export function messageFor(label: string): Message {
	const link = config.origin ? `\n${config.origin}/` : '';
	return {
		subject: `Tideline: ${label}`,
		text: `${label}: a minute to check in with how you're feeling?${link}`
	};
}

export interface Senders {
	email(to: string, m: Message): Promise<void>;
	imessage(to: string, m: Message): Promise<void>;
}

let transport: { sendMail(o: object): Promise<unknown> } | null = null;

export const realSenders: Senders = {
	async email(to, m) {
		if (!transport) {
			const nodemailer = await import('nodemailer');
			transport = nodemailer.createTransport(config.smtpUrl);
		}
		await transport.sendMail({ from: config.mailFrom, to, subject: m.subject, text: m.text });
	},
	async imessage(to, m) {
		const url = `${config.blueBubblesUrl}/api/v1/message/text?password=${encodeURIComponent(config.blueBubblesPassword)}`;
		const res = await fetch(url, {
			method: 'POST',
			headers: { 'content-type': 'application/json' },
			body: JSON.stringify({
				chatGuid: `iMessage;-;${to}`,
				tempGuid: `tideline-${randomBytes(8).toString('hex')}`,
				message: m.text,
				method: config.blueBubblesMethod
			}),
			signal: AbortSignal.timeout(20_000)
		});
		if (!res.ok) throw new Error(`BlueBubbles answered ${res.status}`);
	}
};

let senders: Senders = realSenders;

/** Tests only. */
export function useSenders(s: Senders): void {
	senders = s;
}

/** Send one reminder message to a person on every channel they picked that the server has. */
export async function deliver(s: Pick<ReminderSettings, 'via' | 'email' | 'imessage'>, label: string): Promise<string[]> {
	const on = channels();
	const m = messageFor(label);
	const jobs: Promise<void>[] = [];
	const used: string[] = [];
	if ((s.via === 'email' || s.via === 'both') && on.email && s.email) {
		jobs.push(senders.email(s.email, m));
		used.push('email');
	}
	if ((s.via === 'imessage' || s.via === 'both') && on.imessage && s.imessage) {
		jobs.push(senders.imessage(s.imessage, m));
		used.push('iMessage');
	}
	const results = await Promise.allSettled(jobs);
	const failed = results.flatMap((r, i) => (r.status === 'rejected' ? [`${used[i]}: ${(r.reason as Error)?.message ?? 'failed'}`] : []));
	if (failed.length) throw new Error(failed.join('; '));
	return used;
}

interface DueRow {
	id: number;
	user_id: number;
	label: string;
	minute: number;
	days: number;
	last_sent: string;
	timezone: string;
	remind_via: Via;
	remind_email: string;
	remind_imessage: string;
	remind_skip_recent: number;
}

/** Look for reminders that are due and send them. Runs every minute. Returns how many went out. */
export async function runDue(at = new Date()): Promise<number> {
	const db = getDb();
	const rows = db
		.prepare(
			`SELECT r.id, r.user_id, r.label, r.minute, r.days, r.last_sent,
			        u.timezone, u.remind_via, u.remind_email, u.remind_imessage, u.remind_skip_recent
			   FROM reminders r JOIN users u ON u.id = r.user_id
			  WHERE r.enabled = 1 AND u.disabled = 0 AND u.remind_via != ''`
		)
		.all() as unknown as DueRow[];
	let sent = 0;
	for (const r of rows) {
		const local = localParts(at, r.timezone);
		if (!(Number(r.days) & (1 << local.weekday))) continue;
		const late = local.minute - Number(r.minute);
		if (late < 0 || late > GRACE_MINUTES) continue;
		if (r.last_sent === local.day) continue;
		// Claim it first, so a slow send or a restart can't send it twice.
		const claimed = db.prepare('UPDATE reminders SET last_sent = ? WHERE id = ? AND last_sent = ?').run(local.day, r.id, r.last_sent);
		if (!Number(claimed.changes)) continue;
		if (r.remind_skip_recent) {
			const since = new Date(at.getTime() - RECENT_MINUTES * 60_000).toISOString();
			if (db.prepare('SELECT 1 FROM days WHERE user_id = ? AND updated_at >= ? LIMIT 1').get(r.user_id, since)) continue;
		}
		try {
			await deliver({ via: r.remind_via, email: r.remind_email, imessage: r.remind_imessage }, r.label);
			sent++;
		} catch (e) {
			// No addresses or labels in the log, only which account and what went wrong.
			console.error(`Reminder for user ${r.user_id} wasn't sent: ${(e as Error).message}`);
		}
	}
	return sent;
}

let timer: ReturnType<typeof setInterval> | null = null;

export function startReminders(): void {
	if (timer || !config.remindersOn) return;
	const on = channels();
	if (!on.email && !on.imessage) return;
	console.log(`  Reminders on: ${[on.email && 'email', on.imessage && 'iMessage'].filter(Boolean).join(' and ')}.`);
	timer = setInterval(() => void runDue().catch((e) => console.error('Reminder check failed:', (e as Error).message)), 60_000);
	timer.unref();
}
