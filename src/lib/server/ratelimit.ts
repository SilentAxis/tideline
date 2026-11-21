// SPDX-License-Identifier: AGPL-3.0-or-later
// In-memory rate limiting for sign-in and recovery. Enough for a single self-hosted container.

const buckets = new Map<string, number[]>();

/** Returns true if allowed. Records the attempt. */
export function allow(key: string, max: number, windowMs: number): boolean {
	const t = Date.now();
	const hits = (buckets.get(key) || []).filter((x) => t - x < windowMs);
	if (hits.length >= max) {
		buckets.set(key, hits);
		return false;
	}
	hits.push(t);
	buckets.set(key, hits);
	if (buckets.size > 10_000) sweep(windowMs);
	return true;
}

export function reset(key: string): void {
	buckets.delete(key);
}

function sweep(windowMs: number) {
	const t = Date.now();
	for (const [k, v] of buckets) if (!v.some((x) => t - x < windowMs)) buckets.delete(k);
}

/** Tests only. */
export function clearAll(): void {
	buckets.clear();
}
