// SPDX-License-Identifier: AGPL-3.0-or-later
// The unlocked journal key lives only in this tab's memory. Locking forgets it.

import { DEFAULT_SETTINGS, type UserSettings } from '$lib/day';

export interface ClientUser {
	id: number;
	username: string;
	displayName: string;
	role: 'admin' | 'member';
}

class Vault {
	user = $state<ClientUser | null>(null);
	settings = $state<UserSettings>({ ...DEFAULT_SETTINGS });
	key: CryptoKey | null = null;
	unlocked = $state(false);

	#timer: ReturnType<typeof setTimeout> | null = null;
	#hiddenAt = 0;
	#onLock: (() => void) | null = null;
	/** Pages with unsaved work register a flush, so a manual lock saves first. */
	flushers = new Set<() => Promise<void>>();

	open(user: ClientUser, key: CryptoKey, settings: UserSettings, onLock: () => void) {
		this.user = user;
		this.key = key;
		this.settings = settings;
		this.unlocked = true;
		this.#onLock = onLock;
		this.touch();
	}

	lock() {
		this.key = null;
		this.unlocked = false;
		if (this.#timer) clearTimeout(this.#timer);
		this.#timer = null;
		const cb = this.#onLock;
		this.#onLock = null;
		cb?.();
	}

	/** Save anything pending, then lock. */
	async lockNow() {
		for (const f of this.flushers) {
			try {
				await f();
			} catch {
				/* locking matters more than a failed save */
			}
		}
		this.lock();
	}

	/** Call on user activity. Locks after `lockMinutes` without any. */
	touch() {
		if (!this.unlocked) return;
		if (this.#timer) clearTimeout(this.#timer);
		this.#timer = setTimeout(() => void this.lockNow(), this.settings.lockMinutes * 60_000);
	}

	/** Phones pause timers in the background, so also check the clock when the tab comes back. */
	visibility(hidden: boolean) {
		if (hidden) this.#hiddenAt = Date.now();
		else if (this.unlocked && this.#hiddenAt && Date.now() - this.#hiddenAt > this.settings.lockMinutes * 60_000) void this.lockNow();
		else this.touch();
	}

	forget() {
		this.lock();
		this.user = null;
	}
}

export const vault = new Vault();
