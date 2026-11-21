// SPDX-License-Identifier: AGPL-3.0-or-later
// Loading and saving day pages. Pages are encrypted here, before anything is sent.

import { dayAad, decryptJson, encryptJson } from '$lib/crypto/keys';
import { emptyDay, type DayDoc } from '$lib/day';
import { api } from './api';

export interface LoadedDay {
	doc: DayDoc;
	version: number;
}

export async function loadDay(key: CryptoKey, userId: number, day: string): Promise<LoadedDay> {
	const res = await api<{ blob: string | null; version: number }>(`/api/days/${day}`);
	if (!res.blob) return { doc: emptyDay(), version: 0 };
	const doc = await decryptJson<DayDoc>(key, res.blob, dayAad(userId, day));
	return { doc, version: res.version };
}

export async function saveDay(key: CryptoKey, userId: number, day: string, doc: DayDoc, version: number): Promise<number> {
	const blob = await encryptJson(key, doc, dayAad(userId, day));
	const res = await api<{ version: number }>(`/api/days/${day}`, 'PUT', { blob, version });
	return res.version;
}

/** Load and decrypt every saved day in a date range. */
export async function loadRange(key: CryptoKey, userId: number, from: string, to: string): Promise<{ day: string; doc: DayDoc }[]> {
	const res = await api<{ days: { day: string; blob: string }[] }>(`/api/days?from=${from}&to=${to}`);
	return Promise.all(res.days.map(async (d) => ({ day: d.day, doc: await decryptJson<DayDoc>(key, d.blob, dayAad(userId, d.day)) })));
}
