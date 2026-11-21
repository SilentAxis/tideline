<!-- SPDX-License-Identifier: AGPL-3.0-or-later -->
<script lang="ts">
	import { untrack } from 'svelte';
	import { goto } from '$app/navigation';
	import { page } from '$app/state';
	import { loadRange } from '$lib/client/days';
	import { requireUnlocked } from '$lib/client/session';
	import { vault } from '$lib/client/vault.svelte';
	import AppHeader from '$lib/components/AppHeader.svelte';
	import FeelingChip from '$lib/components/FeelingChip.svelte';
	import {
		addDays,
		bandsFor,
		emptyDay,
		formatHour,
		hasContent,
		isValidDay,
		localDay,
		shortDate,
		weekday,
		weekStart,
		type DayDoc,
		type SlotEntry,
		type Tone
	} from '$lib/day';
	import { CORE_IDS, coreName, coreOf, feelingKey } from '$lib/wheel';

	const param = $derived(page.params.date ?? '');
	let docs = $state<Record<string, DayDoc>>({});
	let loading = $state(true);
	let error = $state('');
	let lockedCount = $state(0);
	let view = $state<'sheet' | 'journal'>('sheet');
	let filter = $state<'all' | Tone>('all');

	const start = $derived(isValidDay(param) ? weekStart(param) : '');
	const days = $derived(start ? Array.from({ length: 7 }, (_, i) => addDays(start, i)) : []);
	const today = localDay();
	const bands = $derived(bandsFor(vault.settings.hourStart, vault.settings.hourEnd).map((b) => ({ ...b, hours: allHours(b.name) })));

	function allHours(name: string): number[] {
		return { Overnight: [0, 1, 2, 3, 4, 5], Morning: [6, 7, 8, 9, 10, 11], Afternoon: [12, 13, 14, 15, 16, 17], Evening: [18, 19, 20, 21, 22, 23] }[name] ?? [];
	}

	$effect(() => {
		const p = param;
		untrack(() => {
			if (!requireUnlocked(page.url.pathname)) return;
			if (!isValidDay(p)) {
				error = 'That isn’t a real date.';
				loading = false;
				return;
			}
			if (weekStart(p) !== p) return void goto(`/week/${weekStart(p)}`, { replaceState: true });
			void load(p);
		});
	});

	async function load(s: string) {
		loading = true;
		error = '';
		try {
			const r = await loadRange((g) => vault.keyFor(g), vault.user!.id, s, addDays(s, 6));
			docs = Object.fromEntries(r.days.map((d) => [d.day, d.doc]));
			lockedCount = r.locked;
		} catch (e) {
			error = (e as Error).name === 'OperationError' ? 'A page couldn’t be decrypted with your key.' : (e as Error).message;
		} finally {
			loading = false;
		}
	}

	interface Cell {
		cores: string[];
		word: string | null;
		hour: number | null;
	}
	function cell(day: string, hours: number[]): Cell {
		const doc = docs[day] ?? emptyDay();
		const cores = new Set<string>();
		let best: { word: string; score: number } | null = null;
		let first: number | null = null;
		for (const h of hours) {
			const s = doc.slots[String(h)];
			if (!hasContent(s)) continue;
			first ??= h;
			for (const f of s!.feelings ?? []) {
				const c = coreOf(f);
				if (c) cores.add(c);
				const score = (s!.intensity ?? 0) + f.path.length;
				if (!best || score > best.score) best = { word: f.word, score };
			}
		}
		return { cores: CORE_IDS.filter((c) => cores.has(c)), word: best?.word ?? (first !== null ? 'Written' : null), hour: first };
	}

	const rows = $derived(
		days.flatMap((d) =>
			Object.entries(docs[d]?.slots ?? {})
				.filter(([, s]) => hasContent(s))
				.map(([h, s]) => ({ day: d, hour: Number(h), s: s as SlotEntry }))
				.sort((a, b) => a.hour - b.hour)
		)
	);
	const shown = $derived(filter === 'all' ? rows : rows.filter((r) => r.s.tone === filter));
	const TONE_LABEL: Record<Tone, string> = { pleasant: 'Pleasant', neutral: 'Neutral', unpleasant: 'Unpleasant' };
</script>

<main class="page">
	<AppHeader />
	<div class="weekbar">
		<a class="navbtn" href="/week/{addDays(start, -7)}" aria-label="Previous week">‹</a>
		<div class="title">
			<h1>Week of {start ? shortDate(start) : '…'}</h1>
			<span class="muted small">Sunday to Saturday{#if start && weekStart(today) !== start} · <a href="/week/{weekStart(today)}">This week</a>{/if}</span>
		</div>
		{#if start && start < weekStart(today)}
			<a class="navbtn" href="/week/{addDays(start, 7)}" aria-label="Next week">›</a>
		{:else}
			<span class="navbtn off" aria-hidden="true">›</span>
		{/if}
	</div>

	<div class="seg" role="group" aria-label="View">
		<button aria-pressed={view === 'sheet'} onclick={() => (view = 'sheet')}>Week sheet</button>
		<button aria-pressed={view === 'journal'} onclick={() => (view = 'journal')}>Emotions journal</button>
	</div>

	{#if lockedCount}
		<div class="warning small">{lockedCount} {lockedCount === 1 ? 'page' : 'pages'} from before your password reset {lockedCount === 1 ? 'is' : 'are'} locked. <a href="/settings#older-pages">Unlock older pages</a></div>
	{/if}
	{#if loading}
		<p class="muted">Decrypting your week…</p>
	{:else if error}
		<p class="error">{error}</p>
	{:else if view === 'sheet'}
		<div class="scroll">
			<table class="sheet">
				<thead>
					<tr><th></th>{#each bands as b (b.name)}<th scope="col">{b.name}</th>{/each}</tr>
				</thead>
				<tbody>
					{#each days as d (d)}
						<tr class:today={d === today}>
							<th scope="row"><a href="/day/{d}">{weekday(d)}<small>{shortDate(d)}</small></a></th>
							{#each bands as b (b.name)}
								{@const c = cell(d, b.hours)}
								<td>
									{#if c.word}
										<a class="cell" href="/day/{d}#h{c.hour}">
											<span class="dots">{#each c.cores as k (k)}<i style:background="var(--{k})" title={coreName(k as never)}></i>{/each}</span>
											<span>{c.word}</span>
										</a>
									{/if}
								</td>
							{/each}
						</tr>
					{/each}
				</tbody>
			</table>
		</div>
		<div class="legend">{#each CORE_IDS as k (k)}<span><i style:background="var(--{k})"></i>{coreName(k)}</span>{/each}</div>
	{:else}
		<div class="seg" role="group" aria-label="Show">
			<button aria-pressed={filter === 'all'} onclick={() => (filter = 'all')}>All</button>
			{#each ['pleasant', 'neutral', 'unpleasant'] as const as t (t)}
				<button aria-pressed={filter === t} onclick={() => (filter = t)}>{TONE_LABEL[t]}</button>
			{/each}
		</div>
		{#each shown as r (`${r.day}-${r.hour}`)}
			<article class="jrow">
				<div class="row spread">
					<a href="/day/{r.day}#h{r.hour}"><b>{weekday(r.day)} {shortDate(r.day)} · {formatHour(r.hour, vault.settings.clock)}</b></a>
					{#if r.s.tone}<span class="pill">{TONE_LABEL[r.s.tone]}</span>{/if}
				</div>
				<dl>
					<dt>Experience</dt>
					<dd class="exp">{r.s.text || '–'}</dd>
					<dt>Emotions</dt>
					<dd class="chips">{#each r.s.feelings ?? [] as f (feelingKey(f))}<FeelingChip feeling={f} />{:else}–{/each}</dd>
					<dt>Intensity</dt>
					<dd>
						{#if r.s.intensity !== undefined}<span class="meter"><i><b style:width="{r.s.intensity}%"></b></i>{r.s.intensity}%</span>{:else}–{/if}
					</dd>
					<dt>Body</dt>
					<dd>{r.s.body || '–'}</dd>
				</dl>
			</article>
		{:else}
			<p class="muted">{rows.length ? 'No entries of that kind this week.' : 'Nothing written this week yet.'}</p>
		{/each}
	{/if}
</main>

<style>
	.weekbar {
		display: grid;
		grid-template-columns: auto minmax(0, 1fr) auto;
		gap: 10px;
		align-items: center;
	}
	.title {
		text-align: center;
		display: grid;
	}
	.title h1 {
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
	.scroll {
		overflow-x: auto;
	}
	.sheet {
		width: 100%;
		border-collapse: collapse;
		table-layout: fixed;
		background: var(--surface);
		font-size: 0.85rem;
	}
	.sheet th,
	.sheet td {
		border: 1px solid var(--line);
		padding: 6px;
		vertical-align: top;
		text-align: left;
	}
	.sheet thead th {
		font-size: 0.72rem;
		text-transform: uppercase;
		letter-spacing: 0.06em;
		color: var(--muted);
		background: var(--surface-2);
	}
	.sheet tbody th {
		width: 64px;
	}
	.sheet tbody th a {
		color: var(--fg);
		text-decoration: none;
		font-weight: 700;
		display: grid;
	}
	.sheet small {
		font-weight: 500;
		color: var(--muted);
		font-size: 0.72rem;
	}
	tr.today th,
	tr.today td {
		background: var(--accent-soft);
	}
	.cell {
		display: grid;
		gap: 3px;
		color: var(--fg);
		text-decoration: none;
		min-height: 2.2em;
		overflow-wrap: anywhere;
	}
	.dots {
		display: flex;
		gap: 3px;
		flex-wrap: wrap;
	}
	.dots i,
	.legend i {
		width: 10px;
		height: 10px;
		border-radius: 50%;
		display: block;
	}
	.legend {
		display: flex;
		flex-wrap: wrap;
		gap: 6px 14px;
		font-size: 0.8rem;
		color: var(--muted);
	}
	.legend span {
		display: inline-flex;
		gap: 5px;
		align-items: center;
	}
	.jrow {
		background: var(--surface);
		border: 1px solid var(--line);
		border-radius: var(--r);
		padding: 12px 14px;
		display: grid;
		gap: 8px;
	}
	.jrow a {
		color: var(--fg);
		text-decoration: none;
	}
	dl {
		margin: 0;
		display: grid;
		grid-template-columns: 92px minmax(0, 1fr);
		gap: 6px 12px;
		font-size: 0.9rem;
	}
	dt {
		color: var(--muted);
		font-size: 0.72rem;
		text-transform: uppercase;
		letter-spacing: 0.05em;
		font-weight: 700;
		padding-top: 3px;
	}
	dd {
		margin: 0;
		min-width: 0;
		overflow-wrap: anywhere;
	}
	.exp {
		font-family: var(--f-write);
		white-space: pre-wrap;
	}
	.chips {
		display: flex;
		flex-wrap: wrap;
		gap: 5px;
	}
	.pill {
		font-size: 0.75rem;
		font-weight: 700;
		padding: 2px 9px;
		border-radius: 999px;
		background: var(--surface-2);
		border: 1px solid var(--line);
	}
	.meter {
		display: inline-flex;
		align-items: center;
		gap: 8px;
		font-variant-numeric: tabular-nums;
	}
	.meter i {
		width: 80px;
		height: 6px;
		border-radius: 3px;
		background: var(--line);
		position: relative;
		overflow: hidden;
		display: block;
	}
	.meter b {
		position: absolute;
		inset: 0 auto 0 0;
		background: var(--accent);
	}
</style>
