<!-- SPDX-License-Identifier: AGPL-3.0-or-later -->
<script lang="ts">
	import { onDestroy, onMount, tick, untrack } from 'svelte';
	import { page } from '$app/state';
	import { ApiError } from '$lib/client/api';
	import { LockedPage, loadDay, saveDay } from '$lib/client/days';
	import { requireUnlocked } from '$lib/client/session';
	import { vault } from '$lib/client/vault.svelte';
	import AppHeader from '$lib/components/AppHeader.svelte';
	import HourRow from '$lib/components/HourRow.svelte';
	import { CORE_IDS, coreName, coreOf } from '$lib/wheel';
	import { addDays, bandsFor, countEntries, emptyDay, entriesIn, formatHour, hasContent, hourOf, isValidDay, localDay, longDate, newEntryId, weekStart, type DayDoc, type Entry } from '$lib/day';

	const date = $derived(page.params.date ?? '');
	const today = localDay();
	const nowHour = new Date().getHours();
	const nowMinutes = () => {
		const d = new Date();
		return d.getHours() * 60 + d.getMinutes();
	};
	const isToday = $derived(date === today);
	const isFuture = $derived(date > today);

	let doc = $state<DayDoc>(emptyDay());
	let version = 0;
	let loadedFor = '';
	let loading = $state(true);
	let loadError = $state('');
	let locked = $state(false);
	let status = $state<'' | 'pending' | 'saving' | 'saved' | 'error'>('');
	let saveError = $state('');
	let savedAt = $state('');
	/** The entry being worked on: its hour gets the box and its fields all show. */
	let activeId = $state<string | null>(null);
	/** Entries made with "+ Write" in the current hour, whose time follows the clock until something is written. */
	const floating = new Set<string>();
	/** Ids of entries changed or removed since the last save. */
	const dirty = new Set<string>();
	let timer: ReturnType<typeof setTimeout> | null = null;
	let saving: Promise<void> | null = null;

	// Show the person's hour range, widened to include any hour that already has writing.
	const bands = $derived.by(() => {
		const hours = doc.entries.map(hourOf);
		const start = Math.min(vault.settings.hourStart, ...hours);
		const end = Math.max(vault.settings.hourEnd, ...hours);
		return bandsFor(start, end);
	});
	const entries = $derived(countEntries(doc));
	const mood = $derived.by(() => {
		const counts = Object.fromEntries(CORE_IDS.map((c) => [c, 0])) as Record<string, number>;
		for (const s of doc.entries) for (const f of s.feelings ?? []) {
			const c = coreOf(f);
			if (c) counts[c]++;
		}
		return CORE_IDS.filter((c) => counts[c]).map((c) => ({ id: c, n: counts[c] }));
	});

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
		locked = false;
		status = '';
		dirty.clear();
		activeId = null;
		floating.clear();
		if (!isValidDay(d)) {
			loadError = 'That isn’t a real date.';
			loading = false;
			return;
		}
		try {
			const r = await loadDay((g) => vault.keyFor(g), vault.user!.id, d);
			if (d !== date) return;
			doc = r.doc;
			version = r.version;
			loadedFor = d;
			const anchor = /^#(?:h(\d{1,2})|e([\w-]+))$/.exec(location.hash);
			if (anchor) {
				const target = anchor[2] ? doc.entries.find((e) => e.id === anchor[2]) : entriesIn(doc, Number(anchor[1]))[0];
				activeId = target?.id ?? null;
				await tick();
				document.getElementById(target ? `entry-${target.id}` : `hour-${anchor[1]}`)?.scrollIntoView({ block: 'center' });
			} else if (d === today) {
				// Open today on the current hour, ready to write.
				const here = entriesIn(doc, nowHour);
				const id = here.length ? here[here.length - 1].id : add(nowHour);
				activeId = id;
				await tick();
				document.getElementById(`entry-${id}`)?.focus({ preventScroll: false });
			}
		} catch (e) {
			locked = e instanceof LockedPage;
			loadError =
				(e as Error).name === 'OperationError'
					? 'This page couldn’t be decrypted with your key.'
					: (e as Error).message || 'Couldn’t load this page.';
		} finally {
			loading = false;
		}
	}

	/** Add an empty entry to an hour and return its id. Empty entries aren't saved. */
	function add(h: number): string {
		const here = entriesIn(doc, h);
		let time: number;
		if (isToday && h === nowHour) {
			time = nowMinutes();
		} else if (here.length) {
			// Just after the last one, on the next five minutes, staying in this hour.
			time = Math.min(h * 60 + 59, Math.floor(here[here.length - 1].time / 5) * 5 + 5);
		} else {
			time = h * 60;
		}
		const id = newEntryId();
		doc.entries.push({ id, time, text: '' });
		if (isToday && h === nowHour) floating.add(id);
		return id;
	}

	async function addAndFocus(h: number) {
		const id = add(h);
		activeId = id;
		await tick();
		document.getElementById(`entry-${id}`)?.focus();
	}

	function edit(id: string, patch: Partial<Entry>) {
		const i = doc.entries.findIndex((e) => e.id === id);
		if (i < 0) return;
		const prev = doc.entries[i];
		if ('time' in patch) floating.delete(id);
		const next: Entry = { ...prev, ...patch, updatedAt: new Date().toISOString() };
		// The first words written into a fresh "now" entry stamp it with the time they were written.
		if (floating.has(id) && !hasContent(prev) && hasContent(next)) {
			const t = nowMinutes();
			if (isToday && localDay() === date && Math.floor(t / 60) === hourOf(prev)) next.time = t;
			floating.delete(id);
		}
		for (const f of ['tone', 'intensity', 'feelings', 'body'] as const) if (next[f] === undefined) delete next[f];
		doc.entries[i] = next;
		markDirty(id);
	}

	function remove(id: string) {
		doc.entries = doc.entries.filter((e) => e.id !== id);
		floating.delete(id);
		if (activeId === id) activeId = null;
		markDirty(id);
		void flush();
	}

	function markDirty(id: string) {
		dirty.add(id);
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
		return { v: 2, entries: d.entries.filter(hasContent) };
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
				// Saved on another device meanwhile: keep their entries, put ours on top, save again.
				const latest = await loadDay((g) => vault.keyFor(g), user.id, day);
				const mine = new Map(snapshot.entries.map((e) => [e.id, e]));
				const merged = latest.doc.entries.filter((e) => !dirty.has(e.id));
				for (const id of dirty) {
					const e = mine.get(id);
					if (e) merged.push(e);
				}
				// Keep this device's empty, not-yet-written entries on screen.
				const blanks = ($state.snapshot(doc) as DayDoc).entries.filter((e) => !hasContent(e) && !merged.some((m) => m.id === e.id));
				doc = { v: 2, entries: [...merged, ...blanks] };
				version = latest.version;
				return doSave(false);
			}
			status = 'error';
			saveError = (e as Error).message;
		}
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
				· <a href="/week/{weekStart(date)}">Week</a>
				{#if !isToday} · <a href="/day/{today}">Back to today</a>{/if}
			</span>
		</div>
		{#if date < today}
			<a class="navbtn" href="/day/{addDays(date, 1)}" aria-label="Next day">›</a>
		{:else}
			<span class="navbtn off" aria-hidden="true">›</span>
		{/if}
	</div>

	{#if mood.length}
		<div class="mood" role="img" aria-label="Today’s feelings: {mood.map((m) => `${coreName(m.id)} ${m.n}`).join(', ')}">
			{#each mood as m (m.id)}<span style:flex={m.n} style:background="var(--{m.id})" title="{coreName(m.id)} ×{m.n}"></span>{/each}
		</div>
	{/if}

	<div class="status" class:err={status === 'error'} role="status" aria-live="polite">
		{statusText}
		{#if status === 'error'}<button class="btn small" onclick={() => flush()}>Try again</button>{/if}
	</div>

	{#if loading}
		<p class="muted">Decrypting your page…</p>
	{:else if locked}
		<div class="warning">
			<p>{loadError}</p>
			<p><a href="/settings#older-pages">Unlock older pages with your old recovery code</a></p>
		</div>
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
					<HourRow
						hour={h}
						label={formatHour(h, vault.settings.clock)}
						clock={vault.settings.clock}
						entries={entriesIn(doc, h)}
						current={isToday && h === nowHour}
						{activeId}
						future={isFuture}
						onactivate={(id) => (activeId = id)}
						onadd={() => void addAndFocus(h)}
						onchange={edit}
						onremove={remove}
						onflush={() => void flush()}
					/>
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
	.mood {
		display: flex;
		height: 8px;
		border-radius: 4px;
		overflow: hidden;
		gap: 2px;
	}
</style>
