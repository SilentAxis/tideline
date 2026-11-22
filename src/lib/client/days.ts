// SPDX-License-Identifier: AGPL-3.0-or-later
// Loading and saving day pages. Pages are encrypted here, before anything is sent.

import { dayAad, decryptJson, encryptJson } from '$lib/crypto/keys';
import { emptyDay, normalizeDay, type DayDoc, type DayDocV1 } from '$lib/day';
import { api } from './api';

export interface LoadedDay {
	doc: DayDoc;
	version: number;
}

/** A page written before an admin reset, whose older key hasn't been unlocked again. */
export class LockedPage extends Error {
	constructor(public gen: number) {
		super('This page was written before your password was reset. It stays locked until you use your old recovery code.');
	}
}

type KeyFor = (gen: number) => CryptoKey | null;

export async function loadDay(keyFor: KeyFor, userId: number, day: string): Promise<LoadedDay> {
	const res = await api<{ blob: string | null; version: number; keyGen?: number }>(`/api/days/${day}`);
	if (!res.blob) return { doc: emptyDay(), version: 0 };
	const key = keyFor(res.keyGen ?? 1);
	if (!key) throw new LockedPage(res.keyGen ?? 1);
	const doc = normalizeDay(await decryptJson<DayDoc | DayDocV1>(key, res.blob, dayAad(userId, day)));
	return { doc, version: res.version };
}

export async function saveDay(key: CryptoKey, userId: number, day: string, doc: DayDoc, version: number): Promise<number> {
	const blob = await encryptJson(key, doc, dayAad(userId, day));
	const res = await api<{ version: number }>(`/api/days/${day}`, 'PUT', { blob, version });
	return res.version;
}

/** Load and decrypt every saved day in a date range. Locked older pages are counted, not returned. */
export async function loadRange(keyFor: KeyFor, userId: number, from: string, to: string): Promise<{ days: { day: string; doc: DayDoc }[]; locked: number }> {
	const res = await api<{ days: { day: string; blob: string; keyGen?: number }[] }>(`/api/days?from=${from}&to=${to}`);
	const open = res.days.filter((d) => keyFor(d.keyGen ?? 1));
	const days = await Promise.all(
		open.map(async (d) => ({ day: d.day, doc: normalizeDay(await decryptJson<DayDoc | DayDocV1>(keyFor(d.keyGen ?? 1)!, d.blob, dayAad(userId, d.day))) }))
	);
	return { days, locked: res.days.length - open.length };
}
