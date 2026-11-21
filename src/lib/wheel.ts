// SPDX-License-Identifier: AGPL-3.0-or-later
// The feelings wheel: the default CC0 word list from data/wheel.json, plus lookups.

import data from '../../data/wheel.json';
import type { Feeling } from './day';

export type CoreId = 'happy' | 'sad' | 'anger' | 'fear' | 'surprise' | 'disgust';

export interface WheelGroup {
	word: string;
	words: string[];
}
export interface WheelCore {
	id: CoreId;
	word: string;
	groups: WheelGroup[];
}

export const WHEEL: WheelCore[] = data.core as WheelCore[];
export const CORE_IDS: CoreId[] = WHEEL.map((c) => c.id);

/** Every word on the wheel with its path from the core outwards. */
export const WORDS: Feeling[] = WHEEL.flatMap((c) => [
	{ word: c.word, path: [c.word] },
	...c.groups.flatMap((g) => [{ word: g.word, path: [c.word, g.word] }, ...g.words.map((w) => ({ word: w, path: [c.word, g.word, w] }))])
]);

const coreByWord = new Map(WHEEL.map((c) => [c.word, c.id]));

/** Which core feeling a picked feeling belongs to. */
export function coreOf(f: Feeling): CoreId | null {
	return coreByWord.get(f.path[0]) ?? null;
}

export function coreName(id: CoreId): string {
	return WHEEL.find((c) => c.id === id)!.word;
}

export function feelingKey(f: Feeling): string {
	return f.path.join(' › ');
}

export function searchWords(q: string, limit = 12): Feeling[] {
	const s = q.trim().toLowerCase();
	if (!s) return [];
	const starts = WORDS.filter((w) => w.word.toLowerCase().startsWith(s));
	const contains = WORDS.filter((w) => !w.word.toLowerCase().startsWith(s) && w.word.toLowerCase().includes(s));
	return [...starts, ...contains].slice(0, limit);
}
