// SPDX-License-Identifier: AGPL-3.0-or-later
import { goto } from '$app/navigation';
import { localDay } from '$lib/day';
import { me } from './auth';
import { vault } from './vault.svelte';

/** After any successful unlock: load the profile, open the vault and go to the page asked for. */
export async function openVault(key: CryptoKey, next?: string | null): Promise<void> {
	const m = await me();
	if (!m) throw new Error('Your sign-in expired. Please sign in again.');
	vault.open(m.user, key, m.settings, () => goto('/login?locked=1'));
	await goto(safeNext(next) || `/day/${localDay()}`);
}

/** Only allow same-site paths as a "next" destination. */
export function safeNext(next?: string | null): string | null {
	if (!next || !next.startsWith('/') || next.startsWith('//')) return null;
	return next;
}

/** For pages that need the journal key: send people to unlock first. */
export function requireUnlocked(path: string): boolean {
	if (vault.unlocked && vault.key) return true;
	goto(`/login?next=${encodeURIComponent(path)}`);
	return false;
}
