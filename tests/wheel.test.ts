// SPDX-License-Identifier: AGPL-3.0-or-later
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const wheel = JSON.parse(readFileSync('data/wheel.json', 'utf8'));

describe('default word list', () => {
	it('has 6 cores and 108 words, released as CC0', () => {
		expect(wheel.license).toBe('CC0-1.0');
		expect(wheel.core.map((c: { id: string }) => c.id)).toEqual(['happy', 'sad', 'anger', 'fear', 'surprise', 'disgust']);
		const words = wheel.core.flatMap((c: { word: string; groups: { word: string; words: string[] }[] }) => [c.word, ...c.groups.flatMap((g) => [g.word, ...g.words])]);
		expect(words).toHaveLength(108);
		expect(new Set(words.map((w: string) => w.toLowerCase())).size).toBe(108);
	});
});
