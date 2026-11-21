// SPDX-License-Identifier: AGPL-3.0-or-later
import { goto } from '$app/navigation';
import { localDay } from '$lib/day';
import { fromB64 } from '$lib/crypto/encoding';
import { unwrapJournalKey } from '$lib/crypto/keys';
import { api } from './api';
import { me } from './auth';
import { vault } from './vault.svelte';

/** After any successful unlock: load the profile, open the vault and go to the page asked for. */
export async function openVault(key: CryptoKey, next?: string | null): Promise<void> {
	const m = await me();
	if (!m) throw new Error('Your sign-in expired. Please sign in again.');
	vault.open(m.user, key, m.keyGen, m.settings, () => goto('/login?locked=1'));
	await loadOlderKeys();
	await goto(safeNext(next) || `/day/${localDay()}`);
}

/** Unwrap the chain of older journal keys that were unlocked again after admin resets. */
export async function loadOlderKeys(): Promise<void> {
	const res = await api<{ keys: { gen: number; wrappedKey: string; wrappedByGen: number }[] }>('/api/keyring');
	let progress = true;
	const todo = [...res.keys];
	while (progress && todo.length) {
		progress = false;
		for (const k of [...todo]) {
			const by = vault.keyFor(k.wrappedByGen);
			if (!by) continue;
			try {
				vault.oldKeys.set(k.gen, await unwrapJournalKey(fromB64(k.wrappedKey), by));
			} catch {
				/* a damaged entry just stays locked */
			}
			todo.splice(todo.indexOf(k), 1);
			progress = true;
		}
	}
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

/**
 * Reads a one-time token from the address's #fragment, then removes it from the address bar and history.
 * Uses the browser's own history API: SvelteKit's replaceState throws if called before its router has
 * started, which is exactly when a page opened from a link runs this.
 */
export function takeFragmentToken(): string {
	const t = location.hash.slice(1);
	if (t) {
		try {
			history.replaceState(history.state, '', location.pathname + location.search);
		} catch {
			/* leaving the token in the address bar is harmless here */
		}
	}
	return t;
}
