// SPDX-License-Identifier: AGPL-3.0-or-later
// End-to-end check against a running server. Skipped unless E2E_URL is set, e.g.
//   E2E_URL=http://127.0.0.1:3999 E2E_SETUP_CODE=... npx vitest run tests/e2e.test.ts
import { describe, expect, it } from 'vitest';
import { api, setFetcher } from '$lib/client/api';
import { signIn, unlockWithPassword, me } from '$lib/client/auth';
import { loadDay, saveDay } from '$lib/client/days';
import { newAccount, DEFAULT_KDF } from '$lib/crypto/keys';

const BASE = process.env.E2E_URL;
let cookie = '';

function useBase() {
	setFetcher(async (path, init) => {
		const headers = new Headers(init?.headers);
		headers.set('origin', BASE!);
		if (cookie) headers.set('cookie', cookie);
		const res = await fetch(`${BASE}${path}`, { ...init, headers });
		const set = res.headers.get('set-cookie');
		if (set) cookie = set.split(';')[0];
		return res;
	});
}

describe.skipIf(!BASE)('running server', () => {
	it('serves the app with strict security headers', async () => {
		const res = await fetch(`${BASE}/login`);
		expect(res.status).toBe(200);
		const csp = res.headers.get('content-security-policy') || '';
		expect(csp).toContain("default-src 'self'");
		expect(csp).toContain("frame-ancestors 'none'");
		expect(res.headers.get('x-frame-options')).toBe('DENY');
		expect(res.headers.get('referrer-policy')).toBe('no-referrer');
	});

	it('rejects API writes from another site', async () => {
		const res = await fetch(`${BASE}/api/login`, {
			method: 'POST',
			headers: { origin: 'https://evil.example', 'content-type': 'application/json' },
			body: '{}'
		});
		expect(res.status).toBe(403);
	});

	it('sets up, signs in, writes an encrypted page and reads it back', async () => {
		useBase();
		expect((await api<{ setupNeeded: boolean }>('/api/status')).setupNeeded).toBe(true);
		const password = 'end to end test password';
		const acct = await newAccount(password, DEFAULT_KDF);
		await api('/api/setup', 'POST', { setupCode: process.env.E2E_SETUP_CODE, displayName: 'Alex', username: 'alex', ...acct.material });

		cookie = '';
		const key = await signIn('alex', password);
		const m = (await me())!;
		expect(m.user.role).toBe('admin');
		expect(m.settings).toEqual({ hourStart: 6, hourEnd: 23, clock: '12', lockMinutes: 5 });

		const v = await saveDay(key, m.user.id, '2026-11-21', { v: 2, entries: [{ id: 'e1', time: 845, text: 'Nervous before the talk' }] }, 0);
		expect(v).toBe(1);
		const raw = await api<{ blob: string }>('/api/days/2026-11-21');
		expect(raw.blob).not.toContain('Nervous');

		const again = await unlockWithPassword(m, password);
		const day = await loadDay(() => again, m.user.id, '2026-11-21');
		expect(day.doc.entries[0].text).toBe('Nervous before the talk');

		await expect(saveDay(key, m.user.id, '2026-11-21', { v: 2, entries: [] }, 0)).rejects.toThrow(/another device/);
		await expect(unlockWithPassword(m, 'wrong password entirely')).rejects.toThrow(/isn’t right/);
	});

	it('saves reminder times and sends a test when the server has a channel', async () => {
		const r = await api<{ channels: { email: boolean; imessage: boolean } }>('/api/reminders');
		if (!r.channels.imessage) return;
		await expect(api('/api/reminders', 'PUT', { timezone: 'Mars/Base', via: '', items: [] })).rejects.toThrow(/time zone/);
		await expect(api('/api/reminders', 'PUT', { timezone: 'America/Toronto', via: 'imessage', imessage: '5555550123', items: [] })).rejects.toThrow(/country code/);
		const saved = await api<{ reminders: { items: { label: string }[]; imessage: string } }>('/api/reminders', 'PUT', {
			timezone: 'America/Toronto',
			via: 'imessage',
			imessage: '+1 (555) 555-0123',
			skipRecent: true,
			items: [
				{ label: 'Before work', minute: 450, days: 62, enabled: true },
				{ label: 'Before bed', minute: 1290, days: 127, enabled: true }
			]
		});
		expect(saved.reminders.imessage).toBe('+15555550123');
		expect(saved.reminders.items.map((i) => i.label)).toEqual(['Before work', 'Before bed']);
		expect((await api<{ sentTo: string[] }>('/api/reminders/test', 'POST', {})).sentTo).toEqual(['iMessage']);
	});

	it('invites a member who then can’t see admin pages', async () => {
		const inv = await api<{ url: string }>('/api/invites', 'POST', {});
		const token = inv.url.split('#')[1];
		expect((await api<{ valid: boolean }>('/api/invites/check', 'POST', { token })).valid).toBe(true);
		const acct = await newAccount('jordan test password', DEFAULT_KDF);
		cookie = '';
		await api('/api/join', 'POST', { token, displayName: 'Jordan', username: 'jordan', ...acct.material });
		await expect(api('/api/admin/users')).rejects.toThrow(/Only the admin/);
		await expect(api('/api/join', 'POST', { token, displayName: 'X', username: 'xx', ...acct.material })).rejects.toThrow(/expired or was already used/);
	});
});
