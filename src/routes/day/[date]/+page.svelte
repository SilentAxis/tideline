<!-- SPDX-License-Identifier: AGPL-3.0-or-later -->
<script lang="ts">
	import { onDestroy, onMount, tick, untrack } from 'svelte';
	import { page } from '$app/state';
	import { ApiError } from '$lib/client/api';
	import { loadDay, saveDay } from '$lib/client/days';
	import { requireUnlocked } from '$lib/client/session';
	import { vault } from '$lib/client/vault.svelte';
	import AppHeader from '$lib/components/AppHeader.svelte';
	import { addDays, bandsFor, countEntries, emptyDay, formatHour, isValidDay, localDay, longDate, type DayDoc } from '$lib/day';

	const date = $derived(page.params.date ?? '');
	const today = localDay();
	const nowHour = new Date().getHours();
	const isToday = $derived(date === today);
	const isFuture = $derived(date > today);

	let doc = $state<DayDoc>(emptyDay());
	let version = 0;
	let loadedFor = '';
	let loading = $state(true);
	let loadError = $state('');
	let status = $state<'' | 'pending' | 'saving' | 'saved' | 'error'>('');
	let saveError = $state('');
	let savedAt = $state('');
	let expanded = $state<Record<number, boolean>>({});
	const dirty = new Set<string>();
	let timer: ReturnType<typeof setTimeout> | null = null;
	let saving: Promise<void> | null = null;

	// Show the person's hour range, widened to include any hour that already has writing.
	const bands = $derived.by(() => {
		const hours = Object.keys(doc.slots).map(Number);
		const start = Math.min(vault.settings.hourStart, ...hours);
		const end = Math.max(vault.settings.hourEnd, ...hours);
		return bandsFor(start, end);
	});
	const entries = $derived(countEntries(doc));

	$effect(() => {
		const d = date;
		untrack(() => {
			if (!requireUnlocked(page.url.pathname)) return;
			void load(d);
		});
	});

	async function load(d: string) {
		await flush();
		loading = true;
		loadError = '';
		status = '';
		dirty.clear();
		expanded = {};
		if (!isValidDay(d)) {
			loadError = 'That isn’t a real date.';
			loading = false;
			return;
		}
		try {
			const r = await loadDay(vault.key!, vault.user!.id, d);
			if (d !== date) return;
			doc = r.doc;
			version = r.version;
			loadedFor = d;
			if (d === today) {
				await tick();
				document.getElementById(`slot-${nowHour}`)?.focus({ preventScroll: false });
			}
		} catch (e) {
			loadError =
				(e as Error).name === 'OperationError'
					? 'This page couldn’t be decrypted with your key.'
					: (e as Error).message || 'Couldn’t load this page.';
		} finally {
			loading = false;
		}
	}

	function edit(h: number, text: string) {
		const k = String(h);
		doc.slots[k] = { ...(doc.slots[k] ?? { text: '' }), text, updatedAt: new Date().toISOString() };
		dirty.add(k);
		status = 'pending';
		if (timer) clearTimeout(timer);
		timer = setTimeout(() => void flush(), 800);
	}

	async function flush(): Promise<void> {
		if (timer) clearTimeout(timer);
		timer = null;
		if (saving) await saving;
		if (!dirty.size || !loadedFor) return;
		saving = doSave(true);
		try {
			await saving;
		} finally {
			saving = null;
		}
	}

	function cleaned(d: DayDoc): DayDoc {
		const out: DayDoc = { v: 1, slots: {} };
		for (const [k, s] of Object.entries(d.slots)) if (s.text.trim() || s.feelings?.length || s.body?.trim()) out.slots[k] = s;
		return out;
	}

	async function doSave(retry: boolean): Promise<void> {
		const key = vault.key;
		const user = vault.user;
		if (!key || !user) return;
		const day = loadedFor;
		const snapshot = cleaned($state.snapshot(doc) as DayDoc);
		const sent = new Set(dirty);
		dirty.clear();
		status = 'saving';
		try {
			version = await saveDay(key, user.id, day, snapshot, version);
			status = dirty.size ? 'pending' : 'saved';
			savedAt = new Date().toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
			saveError = '';
		} catch (e) {
			sent.forEach((k) => dirty.add(k));
			if (e instanceof ApiError && e.status === 409 && retry) {
				// Saved on another device meanwhile: keep their hours, put ours on top, save again.
				const latest = await loadDay(key, user.id, day);
				for (const k of dirty) {
					if (snapshot.slots[k]) latest.doc.slots[k] = snapshot.slots[k];
					else delete latest.doc.slots[k];
				}
				doc = latest.doc;
				version = latest.version;
				return doSave(false);
			}
			status = 'error';
			saveError = (e as Error).message;
		}
	}

	async function openSlot(h: number) {
		expanded[h] = true;
		await tick();
		document.getElementById(`slot-${h}`)?.focus();
	}

	function beforeUnload(e: BeforeUnloadEvent) {
		if (dirty.size || saving) e.preventDefault();
	}

	onMount(() => {
		vault.flushers.add(flush);
	});
	onDestroy(() => {
		vault.flushers.delete(flush);
		void flush();
	});

	const statusText = $derived(
		status === 'pending'
			? 'Unsaved changes'
			: status === 'saving'
				? 'Encrypting and saving…'
				: status === 'saved'
					? `Encrypted · saved ${savedAt}`
					: status === 'error'
						? `Not saved: ${saveError}`
						: ''
	);
</script>

<svelte:window onbeforeunload={beforeUnload} />

<main class="page">
	<AppHeader />

	<div class="daybar">
		<a class="navbtn" href="/day/{addDays(date, -1)}" aria-label="Previous day">‹</a>
		<div class="date">
			<h1>{isValidDay(date) ? longDate(date) : 'Unknown date'}</h1>
			<span class="muted small">
				{entries} {entries === 1 ? 'entry' : 'entries'}
				{#if !isToday} · <a href="/day/{today}">Back to today</a>{/if}
			</span>
		</div>
		{#if date < today}
			<a class="navbtn" href="/day/{addDays(date, 1)}" aria-label="Next day">›</a>
		{:else}
			<span class="navbtn off" aria-hidden="true">›</span>
		{/if}
	</div>

	<div class="status" class:err={status === 'error'} role="status" aria-live="polite">
		{statusText}
		{#if status === 'error'}<button class="btn small" onclick={() => flush()}>Try again</button>{/if}
	</div>

	{#if loading}
		<p class="muted">Decrypting your page…</p>
	{:else if loadError}
		<p class="error">{loadError}</p>
	{:else}
		{#if isFuture}<div class="notice">This day hasn’t happened yet. You can write on it once it arrives.</div>{/if}
		{#each bands as band (band.name)}
			<section class="band" aria-label={band.name}>
				<div class="band-head">
					<h2>{band.name}</h2>
					<span>{formatHour(band.hours[0], vault.settings.clock)} – {formatHour(band.hours[band.hours.length - 1], vault.settings.clock)}</span>
				</div>
				{#each band.hours as h (h)}
					{@const entry = doc.slots[String(h)]}
					{@const current = isToday && h === nowHour}
					{@const open = !isFuture && (expanded[h] || !!entry?.text || current)}
					<div class="slot" class:now={current}>
						<label class="t" for="slot-{h}">{formatHour(h, vault.settings.clock)}</label>
						{#if open}
							<textarea
								id="slot-{h}"
								rows="2"
								value={entry?.text ?? ''}
								placeholder={current ? 'What’s happening, and how does it feel?' : ''}
								oninput={(e) => edit(h, e.currentTarget.value)}
								onblur={() => flush()}
							></textarea>
						{:else if isFuture}
							<span class="muted small">Later</span>
						{:else}
							<button class="write" onclick={() => openSlot(h)}>+ Write</button>
						{/if}
					</div>
				{/each}
			</section>
		{/each}
	{/if}
</main>

<style>
	.daybar {
		display: grid;
		grid-template-columns: auto minmax(0, 1fr) auto;
		align-items: center;
		gap: 10px;
	}
	.date {
		text-align: center;
		display: grid;
		gap: 2px;
	}
	.date h1 {
		font-size: 1.3rem;
	}
	.navbtn {
		width: 40px;
		height: 40px;
		border-radius: 50%;
		border: 1px solid var(--line);
		background: var(--surface);
		display: grid;
		place-items: center;
		font-size: 1.3rem;
		text-decoration: none;
		color: var(--fg);
	}
	.navbtn.off {
		opacity: 0.3;
	}
	.status {
		min-height: 1.5em;
		font-size: 0.82rem;
		font-weight: 600;
		color: var(--ok);
		display: flex;
		gap: 10px;
		align-items: center;
		justify-content: center;
	}
	.status.err {
		color: var(--danger);
	}
	.band {
		display: grid;
	}
	.band-head {
		display: flex;
		justify-content: space-between;
		align-items: baseline;
		padding: 8px 0 6px;
		border-bottom: 2px solid var(--fg);
	}
	.band-head h2 {
		font-size: 1.05rem;
	}
	.band-head span {
		font-size: 0.8rem;
		color: var(--muted);
		font-variant-numeric: tabular-nums;
	}
	.slot {
		display: grid;
		grid-template-columns: 60px minmax(0, 1fr);
		gap: 12px;
		align-items: start;
		padding: 8px 0;
		border-bottom: 1px solid var(--line);
	}
	.slot.now {
		background: var(--surface);
		border: 1px solid var(--accent);
		border-radius: var(--r);
		padding: 10px;
		margin: 6px 0;
	}
	.t {
		font-size: 0.8rem;
		font-weight: 650;
		color: var(--muted);
		padding-top: 6px;
		font-variant-numeric: tabular-nums;
	}
	.slot.now .t {
		color: var(--accent);
	}
	textarea {
		width: 100%;
		min-height: 3.2em;
		font-family: var(--f-write);
		font-size: 1.02rem;
		line-height: 1.5;
		background: var(--surface-2);
		border: 1px solid var(--line);
		border-radius: 9px;
		padding: 8px 10px;
		resize: vertical;
		field-sizing: content;
	}
	.write {
		justify-self: start;
		background: none;
		border: none;
		color: var(--muted);
		font-size: 0.85rem;
		padding: 6px 0;
		cursor: pointer;
	}
	.write:hover {
		color: var(--accent);
	}
</style>
