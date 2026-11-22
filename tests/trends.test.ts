// SPDX-License-Identifier: AGPL-3.0-or-later
import { describe, expect, it } from 'vitest';
import { normalizeDay, weekStart, type DayDoc, type DayDocV1 } from '$lib/day';
import { avgIntensity, pleasantShare, pleasantShareOf, topWords, weeklyStats } from '$lib/trends';
import { coreOf, searchWords, WORDS } from '$lib/wheel';

const nervous = { word: 'Nervous', path: ['Fear', 'Anxious', 'Nervous'] };
const calm = { word: 'Calm', path: ['Happy', 'Content', 'Calm'] };

// Tests describe pages hour by hour, the version 1 way, which also checks the conversion.
const doc = (slots: DayDocV1['slots']): DayDoc => normalizeDay({ v: 1, slots });

describe('wheel', () => {
	it('finds the core feeling for any word', () => {
		expect(coreOf(nervous)).toBe('fear');
		expect(coreOf({ word: 'Sad', path: ['Sad'] })).toBe('sad');
		expect(WORDS).toHaveLength(108);
	});
	it('searches with prefix matches first', () => {
		const r = searchWords('ner');
		expect(r[0].word).toBe('Nervous');
		expect(searchWords('')).toEqual([]);
	});
});

describe('weeks', () => {
	it('start on Sunday', () => {
		expect(weekStart('2026-11-21')).toBe('2026-11-15'); // Saturday
		expect(weekStart('2026-11-15')).toBe('2026-11-15'); // Sunday
		expect(weekStart('2026-11-16')).toBe('2026-11-15'); // Monday
	});
});

describe('weekly stats', () => {
	const days = [
		{ day: '2026-11-16', doc: doc({ '9': { text: 'a', tone: 'unpleasant', feelings: [nervous], intensity: 70 }, '12': { text: 'b', tone: 'pleasant', feelings: [calm], intensity: 30 } }) },
		{ day: '2026-11-21', doc: doc({ '8': { text: 'c', tone: 'pleasant', feelings: [calm, nervous] } }) },
		{ day: '2026-11-09', doc: doc({ '8': { text: 'd', tone: 'neutral' } }) },
		{ day: '2026-10-01', doc: doc({ '8': { text: 'outside the range', tone: 'pleasant' } }) }
	];
	const stats = weeklyStats(days, '2026-11-08', 2);

	it('groups entries by week and leaves out other weeks', () => {
		expect(stats.map((w) => w.week)).toEqual(['2026-11-08', '2026-11-15']);
		expect(stats[0].tone).toEqual({ pleasant: 0, neutral: 1, unpleasant: 0 });
		expect(stats[1].tone).toEqual({ pleasant: 2, neutral: 0, unpleasant: 1 });
		expect(stats[1].core.fear).toBe(2);
		expect(stats[1].core.happy).toBe(2);
	});
	it('works out pleasant share and average intensity', () => {
		expect(pleasantShare(stats[1])).toBe(67);
		expect(pleasantShareOf(stats)).toBe(50);
		expect(avgIntensity(stats)).toBe(50);
		expect(avgIntensity([stats[0]])).toBeNull();
	});
	it('ranks the most-used words', () => {
		const top = topWords(days, 2);
		expect(top.map((t) => [t.word, t.count])).toEqual([
			['Calm', 2],
			['Nervous', 2]
		]);
	});
});
