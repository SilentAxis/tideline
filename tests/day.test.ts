// SPDX-License-Identifier: AGPL-3.0-or-later
import { describe, expect, it } from 'vitest';
import { addDays, bandsFor, countEntries, formatHour, isValidDay } from '$lib/day';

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
	it('counts only hours with writing', () => {
		expect(countEntries({ v: 1, slots: { '7': { text: 'hi' }, '8': { text: '  ' } } })).toBe(1);
	});
});
