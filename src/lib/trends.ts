// SPDX-License-Identifier: AGPL-3.0-or-later
// Trend calculations. These run on the device, over decrypted pages, and never leave it.

import { addDays, hasContent, weekStart, type DayDoc, type Tone } from './day';
import { CORE_IDS, coreOf, type CoreId } from './wheel';

export interface DayData {
	day: string;
	doc: DayDoc;
}

export interface WeekStats {
	week: string;
	entries: number;
	tone: Record<Tone, number>;
	core: Record<CoreId, number>;
	intensitySum: number;
	intensityCount: number;
}

const TONES: Tone[] = ['pleasant', 'neutral', 'unpleasant'];

function emptyWeek(week: string): WeekStats {
	return {
		week,
		entries: 0,
		tone: { pleasant: 0, neutral: 0, unpleasant: 0 },
		core: Object.fromEntries(CORE_IDS.map((c) => [c, 0])) as Record<CoreId, number>,
		intensitySum: 0,
		intensityCount: 0
	};
}

/** One row per week from `firstWeek` for `weeks` weeks, oldest first, including empty weeks. */
export function weeklyStats(days: DayData[], firstWeek: string, weeks: number): WeekStats[] {
	const out = Array.from({ length: weeks }, (_, i) => emptyWeek(addDays(firstWeek, i * 7)));
	const index = new Map(out.map((w, i) => [w.week, i]));
	for (const { day, doc } of days) {
		const i = index.get(weekStart(day));
		if (i === undefined) continue;
		const w = out[i];
		for (const slot of Object.values(doc.slots)) {
			if (!hasContent(slot)) continue;
			w.entries++;
			if (slot.tone && TONES.includes(slot.tone)) w.tone[slot.tone]++;
			for (const f of slot.feelings ?? []) {
				const c = coreOf(f);
				if (c) w.core[c]++;
			}
			if (typeof slot.intensity === 'number') {
				w.intensitySum += slot.intensity;
				w.intensityCount++;
			}
		}
	}
	return out;
}

export function pleasantShare(w: WeekStats): number | null {
	const total = w.tone.pleasant + w.tone.neutral + w.tone.unpleasant;
	return total ? Math.round((w.tone.pleasant / total) * 100) : null;
}

export function avgIntensity(weeks: WeekStats[]): number | null {
	const n = weeks.reduce((a, w) => a + w.intensityCount, 0);
	return n ? Math.round(weeks.reduce((a, w) => a + w.intensitySum, 0) / n) : null;
}

/** Pleasant share across several weeks, weighting each entry equally. */
export function pleasantShareOf(weeks: WeekStats[]): number | null {
	const t = weeks.reduce((a, w) => a + w.tone.pleasant + w.tone.neutral + w.tone.unpleasant, 0);
	return t ? Math.round((weeks.reduce((a, w) => a + w.tone.pleasant, 0) / t) * 100) : null;
}

export function topWords(days: DayData[], limit = 5): { word: string; core: CoreId | null; count: number }[] {
	const counts = new Map<string, { word: string; core: CoreId | null; count: number }>();
	for (const { doc } of days)
		for (const slot of Object.values(doc.slots))
			for (const f of slot.feelings ?? []) {
				const k = f.path.join('/');
				const cur = counts.get(k) ?? { word: f.word, core: coreOf(f), count: 0 };
				cur.count++;
				counts.set(k, cur);
			}
	return [...counts.values()].sort((a, b) => b.count - a.count || a.word.localeCompare(b.word)).slice(0, limit);
}
