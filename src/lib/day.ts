// SPDX-License-Identifier: AGPL-3.0-or-later
// Day-page shapes and time helpers. Shared by the browser and tests.

export type Clock = '12' | '24';
export type Tone = 'pleasant' | 'neutral' | 'unpleasant';

/** A feeling picked on the wheel. `path` runs from the core feeling outwards, e.g. ["Fear", "Anxious", "Nervous"]. */
export interface Feeling {
	word: string;
	path: string[];
}

/** One check-in: the same fields as a mindful emotions journal row. */
export interface SlotEntry {
	/** Describe your experience. */
	text: string;
	/** Was this pleasant, unpleasant or neutral? */
	tone?: Tone;
	/** Emotions, from the wheel. */
	feelings?: Feeling[];
	/** Intensity of the emotions, 0 to 100 (%). */
	intensity?: number;
	/** Body sensations. */
	body?: string;
	updatedAt?: string;
}

export function hasContent(s: SlotEntry | undefined): boolean {
	return !!s && (!!s.text.trim() || !!s.feelings?.length || !!s.body?.trim() || !!s.tone || s.intensity !== undefined);
}

/** A check-in at a particular minute. An hour can hold several. */
export interface Entry extends SlotEntry {
	/** Random id, stable across edits, used to merge saves from two devices. */
	id: string;
	/** Minutes after midnight, 0 to 1439. */
	time: number;
}

/** Everything one person wrote on one day. Encrypted as a single blob. */
export interface DayDoc {
	v: 2;
	entries: Entry[];
}

/** Version 1 pages held at most one entry per hour. */
export interface DayDocV1 {
	v: 1;
	slots: Record<string, SlotEntry>;
}

/** Read a decrypted page of any version as the current shape. */
export function normalizeDay(raw: DayDoc | DayDocV1 | null | undefined): DayDoc {
	if (!raw) return emptyDay();
	if (raw.v === 2) return { v: 2, entries: (raw.entries ?? []).filter((e) => e && typeof e.id === 'string').map((e) => ({ ...e, time: clampTime(e.time) })) };
	const entries: Entry[] = Object.entries(raw.slots ?? {}).map(([h, s]) => ({ ...s, id: `h${clampHour(Number(h))}`, time: clampHour(Number(h)) * 60 }));
	return { v: 2, entries: sortEntries(entries) };
}

export function clampTime(t: number): number {
	return Math.min(1439, Math.max(0, Math.trunc(Number.isFinite(t) ? t : 0)));
}

export function sortEntries<T extends Entry>(list: T[]): T[] {
	return list.sort((a, b) => a.time - b.time || a.id.localeCompare(b.id));
}

export function hourOf(e: Entry): number {
	return Math.floor(e.time / 60);
}

/** The entries in one hour, earliest first. */
export function entriesIn(doc: DayDoc, hour: number): Entry[] {
	return sortEntries(doc.entries.filter((e) => hourOf(e) === hour));
}

/** "2:05 PM" or "14:05". */
export function formatTime(t: number, clock: Clock): string {
	const h = Math.floor(t / 60);
	const m = String(t % 60).padStart(2, '0');
	if (clock === '24') return `${String(h).padStart(2, '0')}:${m}`;
	return `${h % 12 || 12}:${m} ${h < 12 ? 'AM' : 'PM'}`;
}

/** "HH:MM" for an <input type="time">, and back. */
export function timeValue(t: number): string {
	return `${String(Math.floor(t / 60)).padStart(2, '0')}:${String(t % 60).padStart(2, '0')}`;
}
export function parseTimeValue(v: string): number | null {
	const m = /^(\d{1,2}):(\d{2})/.exec(v);
	if (!m) return null;
	const h = Number(m[1]);
	const min = Number(m[2]);
	return h < 24 && min < 60 ? h * 60 + min : null;
}

export function newEntryId(): string {
	const b = crypto.getRandomValues(new Uint8Array(9));
	return btoa(String.fromCharCode(...b)).replace(/\+/g, '-').replace(/\//g, '_');
}

export interface UserSettings {
	hourStart: number;
	hourEnd: number;
	clock: Clock;
	lockMinutes: number;
}

export const DEFAULT_SETTINGS: UserSettings = { hourStart: 6, hourEnd: 23, clock: '12', lockMinutes: 5 };

export function emptyDay(): DayDoc {
	return { v: 2, entries: [] };
}

export function formatHour(h: number, clock: Clock): string {
	if (clock === '24') return `${String(h).padStart(2, '0')}:00`;
	return `${h % 12 || 12} ${h < 12 ? 'AM' : 'PM'}`;
}

export const BANDS = [
	{ name: 'Overnight', from: 0, to: 5 },
	{ name: 'Morning', from: 6, to: 11 },
	{ name: 'Afternoon', from: 12, to: 17 },
	{ name: 'Evening', from: 18, to: 23 }
] as const;

export interface Band {
	name: string;
	hours: number[];
}

/** The bands to show for a person's hour range, with empty bands left out. */
export function bandsFor(hourStart: number, hourEnd: number): Band[] {
	const start = clampHour(Math.min(hourStart, hourEnd));
	const end = clampHour(Math.max(hourStart, hourEnd));
	const out: Band[] = [];
	for (const b of BANDS) {
		const hours: number[] = [];
		for (let h = Math.max(b.from, start); h <= Math.min(b.to, end); h++) hours.push(h);
		if (hours.length) out.push({ name: b.name, hours });
	}
	return out;
}

export function clampHour(h: number): number {
	return Math.min(23, Math.max(0, Math.trunc(Number.isFinite(h) ? h : 0)));
}

export function isValidDay(day: string): boolean {
	if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) return false;
	const d = new Date(`${day}T00:00:00Z`);
	return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === day;
}

/** Local calendar date on this device, YYYY-MM-DD. */
export function localDay(d = new Date()): string {
	const y = d.getFullYear();
	const m = String(d.getMonth() + 1).padStart(2, '0');
	const dd = String(d.getDate()).padStart(2, '0');
	return `${y}-${m}-${dd}`;
}

export function addDays(day: string, n: number): string {
	const d = new Date(`${day}T12:00:00Z`);
	d.setUTCDate(d.getUTCDate() + n);
	return d.toISOString().slice(0, 10);
}

export function longDate(day: string): string {
	const d = new Date(`${day}T12:00:00Z`);
	return d.toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric', timeZone: 'UTC' });
}

export function countEntries(doc: DayDoc): number {
	return doc.entries.filter(hasContent).length;
}

/** The Sunday that starts the week containing `day` (weeks run Sunday to Saturday, like a paper sheet). */
export function weekStart(day: string): string {
	const d = new Date(`${day}T12:00:00Z`);
	return addDays(day, -d.getUTCDay());
}

export function bandOf(hour: number): string {
	return BANDS.find((b) => hour >= b.from && hour <= b.to)!.name;
}

export function shortDate(day: string): string {
	return new Date(`${day}T12:00:00Z`).toLocaleDateString(undefined, { month: 'short', day: 'numeric', timeZone: 'UTC' });
}

export function weekday(day: string): string {
	return new Date(`${day}T12:00:00Z`).toLocaleDateString(undefined, { weekday: 'short', timeZone: 'UTC' });
}
