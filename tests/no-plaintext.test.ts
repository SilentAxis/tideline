// SPDX-License-Identifier: AGPL-3.0-or-later
// The core promise: nothing readable leaves the device. Every request body the client
// sends is captured here and searched for the password, the recovery code and journal text.
import { describe, expect, it } from 'vitest';
import { setFetcher } from '$lib/client/api';
import { saveDay } from '$lib/client/days';
import { newAccount } from '$lib/crypto/keys';
import { FAST_KDF } from './helpers';

describe('what the server receives', () => {
	it('never includes the password, recovery code or journal text', async () => {
		const sent: string[] = [];
		setFetcher(async (_url, init) => {
			sent.push(String(init?.body ?? ''));
			return new Response(JSON.stringify({ version: 1 }), { status: 200, headers: { 'content-type': 'application/json' } });
		});

		const password = 'my very secret passphrase';
		const secretText = 'I felt anxious before the presentation';
		const acct = await newAccount(password, FAST_KDF);
		sent.push(JSON.stringify(acct.material)); // what account creation would upload

		await saveDay(acct.journalKey, 1, '2026-11-21', { v: 2, entries: [{ id: 'a1', time: 845, text: secretText, feelings: [{ word: 'Nervous', path: ['Fear', 'Anxious', 'Nervous'] }] }] }, 0);

		const all = sent.join('\n');
		expect(all).not.toContain(password);
		expect(all).not.toContain(acct.recoveryCode);
		expect(all).not.toContain(acct.recoveryCode.replace(/-/g, ''));
		expect(all).not.toContain('anxious');
		expect(all).not.toContain('Nervous');
		expect(JSON.parse(sent[sent.length - 1])).toEqual({ blob: expect.any(String), version: 0 });
	});
});
