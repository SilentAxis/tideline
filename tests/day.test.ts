// SPDX-License-Identifier: AGPL-3.0-or-later
import { describe, expect, it } from 'vitest';
import { addDays, bandsFor, countEntries, entriesIn, formatHour, formatTime, normalizeDay, parseTimeValue, timeValue, isValidDay } from '$lib/day';

describe('formatHour', () => {
	it('uses AM/PM', () => {
		expect(formatHour(0, '12')).toBe('12 AM');
		expect(formatHour(6, '12')).toBe('6 AM');
		expect(formatHour(12, '12')).toBe('12 PM');
		expect(formatHour(23, '12')).toBe('11 PM');
	});
	it('uses 24-hour', () => {
		expect(formatHour(0, '24')).toBe('00:00');
		expect(formatHour(14, '24')).toBe('14:00');
	});
});

describe('bandsFor', () => {
	it('defaults to Morning, Afternoon and Evening for 6 AM to 11 PM', () => {
		const b = bandsFor(6, 23);
		expect(b.map((x) => x.name)).toEqual(['Morning', 'Afternoon', 'Evening']);
		expect(b.flatMap((x) => x.hours)).toHaveLength(18);
	});
	it('adds Overnight for early hours and handles 0 to 23', () => {
		const b = bandsFor(0, 23);
		expect(b[0]).toEqual({ name: 'Overnight', hours: [0, 1, 2, 3, 4, 5] });
		expect(b.flatMap((x) => x.hours)).toHaveLength(24);
	});
	it('drops empty bands and swaps a reversed range', () => {
		expect(bandsFor(14, 9).map((x) => x.name)).toEqual(['Morning', 'Afternoon']);
	});
});

describe('dates', () => {
	it('validates real dates', () => {
		expect(isValidDay('2026-11-21')).toBe(true);
		expect(isValidDay('2026-02-30')).toBe(false);
		expect(isValidDay('../etc')).toBe(false);
	});
	it('steps across months and years', () => {
		expect(addDays('2026-12-31', 1)).toBe('2027-01-01');
		expect(addDays('2026-03-01', -1)).toBe('2026-02-28');
	});
	it('counts only entries with writing', () => {
		expect(countEntries(normalizeDay({ v: 1, slots: { '7': { text: 'hi' }, '8': { text: '  ' } } }))).toBe(1);
		expect(countEntries({ v: 2, entries: [{ id: 'a', time: 600, text: 'x' }, { id: 'b', time: 601, text: '' }, { id: 'c', time: 605, text: 'y' }] })).toBe(2);
	});
});

describe('timed entries', () => {
	it('turns a version 1 page into entries on the hour, with stable ids', () => {
		const d = normalizeDay({ v: 1, slots: { '14': { text: 'later' }, '7': { text: 'early', tone: 'pleasant' } } });
		expect(d.v).toBe(2);
		expect(d.entries.map((e) => [e.id, e.time, e.text])).toEqual([
			['h7', 420, 'early'],
			['h14', 840, 'later']
		]);
		expect(d.entries[0].tone).toBe('pleasant');
	});
	it('groups several entries in one hour, earliest first', () => {
		const d = { v: 2 as const, entries: [{ id: 'b', time: 14 * 60 + 40, text: 'calmer' }, { id: 'a', time: 14 * 60 + 5, text: 'angry' }, { id: 'c', time: 15 * 60, text: 'next' }] };
		expect(entriesIn(d, 14).map((e) => e.id)).toEqual(['a', 'b']);
		expect(entriesIn(d, 15).map((e) => e.id)).toEqual(['c']);
	});
	it('formats and parses minutes', () => {
		expect(formatTime(14 * 60 + 5, '12')).toBe('2:05 PM');
		expect(formatTime(5, '12')).toBe('12:05 AM');
		expect(formatTime(14 * 60 + 5, '24')).toBe('14:05');
		expect(timeValue(9 * 60 + 7)).toBe('09:07');
		expect(parseTimeValue('23:59')).toBe(1439);
		expect(parseTimeValue('24:00')).toBeNull();
		expect(parseTimeValue('nope')).toBeNull();
	});
	it('clamps bad times from a damaged page', () => {
		expect(normalizeDay({ v: 2, entries: [{ id: 'x', time: 5000, text: 'a' }] }).entries[0].time).toBe(1439);
	});
});
