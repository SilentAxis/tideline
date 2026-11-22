// SPDX-License-Identifier: AGPL-3.0-or-later
// Reminder scheduling against a throwaway database, with fake senders.
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { fromB64 } from '$lib/crypto/encoding';
import { newAccount } from '$lib/crypto/keys';
import { FAST_KDF } from './helpers';

const dir = mkdtempSync(join(tmpdir(), 'tideline-remind-'));
process.env.DATA_DIR = dir;
process.env.SETUP_CODE = 'TEST-CODE';
process.env.ORIGIN = 'https://journal.example.com';
process.env.SMTP_URL = 'smtp://user:pw@mail.example.com:587';
process.env.MAIL_FROM = 'Tideline <tideline@example.com>';
process.env.BLUEBUBBLES_URL = 'http://bb.example.com:1234';
process.env.BLUEBUBBLES_PASSWORD = 'pw';

const accounts = await import('$lib/server/accounts');
const r = await import('$lib/server/reminders');
const { closeDb, getDb } = await import('$lib/server/db');

const sent: { via: string; to: string; text: string }[] = [];
r.useSenders({
	async email(to, m) {
		sent.push({ via: 'email', to, text: m.text });
	},
	async imessage(to, m) {
		sent.push({ via: 'imessage', to, text: m.text });
	}
});

let uid = 0;
const WEEKDAYS = 0b0111110;
const EVERY_DAY = 127;

beforeAll(async () => {
	const a = await newAccount('a long admin password', FAST_KDF);
	const m = a.material;
	uid = await accounts.setupAdmin('TEST-CODE', {
		username: 'sam',
		displayName: 'Sam',
		kdfSalt: fromB64(m.kdfSalt),
		kdfParams: m.kdfParams,
		authKey: fromB64(m.authKey),
		wrappedKeyPassword: fromB64(m.wrappedKeyPassword),
		recoveryAuth: fromB64(m.recoveryAuth),
		wrappedKeyRecovery: fromB64(m.wrappedKeyRecovery)
	});
});
beforeEach(() => {
	sent.length = 0;
});
afterAll(() => {
	closeDb();
	rmSync(dir, { recursive: true, force: true });
});

function save(items: { label: string; minute: number; days: number }[], extra: Partial<import('$lib/server/reminders').ReminderSettings> = {}) {
	return r.saveReminders(uid, {
		timezone: 'America/Toronto',
		via: 'both',
		email: 'sam@example.com',
		imessage: '+15555550123',
		skipRecent: true,
		items: items.map((i) => ({ ...i, enabled: true })),
		...extra
	});
}

// Monday 2026-11-23, 7:30 AM in Toronto (EST, UTC-5) is 12:30 UTC.
const MON_0730 = new Date('2026-11-23T12:30:00Z');

describe('reminders', () => {
	it('reads local time in the person’s time zone', () => {
		expect(r.localParts(MON_0730, 'America/Toronto')).toEqual({ day: '2026-11-23', weekday: 1, minute: 450 });
		expect(r.localParts(MON_0730, 'Asia/Tokyo').day).toBe('2026-11-23');
	});

	it('sends once at the time, on both channels, with nothing from the journal', async () => {
		save([{ label: 'Before work', minute: 450, days: WEEKDAYS }]);
		expect(await r.runDue(new Date(MON_0730.getTime() - 60_000))).toBe(0);
		expect(await r.runDue(MON_0730)).toBe(1);
		expect(sent.map((s) => [s.via, s.to])).toEqual([
			['email', 'sam@example.com'],
			['imessage', '+15555550123']
		]);
		expect(sent[0].text).toContain('Before work');
		expect(sent[0].text).toContain('https://journal.example.com/');
		expect(await r.runDue(new Date(MON_0730.getTime() + 60_000))).toBe(0);
	});

	it('catches up if the server was down a few minutes, but not much later', async () => {
		save([{ label: 'Before lunch', minute: 705, days: WEEKDAYS }]); // 11:45
		expect(await r.runDue(new Date('2026-11-23T16:55:00Z'))).toBe(1); // 11:55, 10 minutes late
		save([{ label: 'After lunch', minute: 795, days: WEEKDAYS }]); // 13:15
		expect(await r.runDue(new Date('2026-11-23T19:00:00Z'))).toBe(0); // 14:00, too late
	});

	it('respects the days picked', async () => {
		save([{ label: 'After work', minute: 1050, days: WEEKDAYS }]); // 17:30
		expect(await r.runDue(new Date('2026-11-21T22:30:00Z'))).toBe(0); // Saturday
		save([{ label: 'Before bed', minute: 1290, days: EVERY_DAY }]); // 21:30
		expect(await r.runDue(new Date('2026-11-22T02:30:00Z'))).toBe(1); // Saturday 21:30 local
	});

	it('skips a reminder if a page was saved in the last half hour', async () => {
		save([{ label: 'Before work', minute: 450, days: EVERY_DAY }]);
		const at = new Date('2026-11-24T12:30:00Z');
		getDb()
			.prepare('INSERT INTO days (user_id, day, blob, version, updated_at) VALUES (?, ?, ?, 1, ?)')
			.run(uid, '2026-11-24', new Uint8Array([1, 2, 3]), new Date(at.getTime() - 10 * 60_000).toISOString());
		expect(await r.runDue(at)).toBe(0);
		expect(sent).toHaveLength(0);
	});

	it('doesn’t resend after an unrelated save the same day', async () => {
		save([{ label: 'Before work', minute: 450, days: EVERY_DAY }], { skipRecent: false });
		const at = new Date('2026-11-25T12:31:00Z');
		expect(await r.runDue(at)).toBe(1);
		save([{ label: 'Before work', minute: 450, days: EVERY_DAY }, { label: 'Before bed', minute: 1290, days: EVERY_DAY }], { skipRecent: false });
		expect(await r.runDue(new Date(at.getTime() + 60_000))).toBe(0);
	});

	it('sends nothing for a disabled account or with reminders off', async () => {
		save([{ label: 'Before work', minute: 450, days: EVERY_DAY }], { via: '' });
		expect(await r.runDue(new Date('2026-11-26T12:30:00Z'))).toBe(0);
	});

	it('only uses the channels picked', async () => {
		save([{ label: 'Before work', minute: 450, days: EVERY_DAY }], { via: 'imessage', skipRecent: false });
		expect(await r.runDue(new Date('2026-11-27T12:30:00Z'))).toBe(1);
		expect(sent.map((s) => s.via)).toEqual(['imessage']);
	});

	it('checks addresses and time zones', () => {
		expect(r.validTimezone('America/Toronto')).toBe(true);
		expect(r.validTimezone('Mars/Base')).toBe(false);
		expect(r.IMESSAGE_RE.test('+15555550123')).toBe(true);
		expect(r.IMESSAGE_RE.test('sam@icloud.com')).toBe(true);
		expect(r.IMESSAGE_RE.test('5555550123')).toBe(false);
		expect(r.EMAIL_RE.test('a@b')).toBe(false);
	});
});
