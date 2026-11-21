<!-- SPDX-License-Identifier: AGPL-3.0-or-later -->
<script lang="ts">
	import { onMount } from 'svelte';
	import { loadRange } from '$lib/client/days';
	import { requireUnlocked } from '$lib/client/session';
	import { vault } from '$lib/client/vault.svelte';
	import AppHeader from '$lib/components/AppHeader.svelte';
	import StackedColumns from '$lib/components/StackedColumns.svelte';
	import { addDays, localDay, shortDate, weekStart } from '$lib/day';
	import { avgIntensity, pleasantShare, pleasantShareOf, topWords, weeklyStats, type DayData } from '$lib/trends';
	import { coreName } from '$lib/wheel';

	const RANGES = [
		{ weeks: 4, label: '4 weeks' },
		{ weeks: 8, label: '8 weeks' },
		{ weeks: 26, label: '6 months' }
	];
	let weeks = $state(8);
	let all = $state<DayData[]>([]);
	let loading = $state(true);
	let error = $state('');
	let lockedCount = $state(0);

	const thisWeek = weekStart(localDay());
	const first = $derived(addDays(thisWeek, -7 * (weeks - 1)));
	const stats = $derived(weeklyStats(all, first, weeks));
	const current = $derived(stats[stats.length - 1]);
	const nowPleasant = $derived(current ? pleasantShare(current) : null);
	const avgPleasant = $derived(pleasantShareOf(stats));
	const nowIntensity = $derived(current ? avgIntensity([current]) : null);
	const avgInt = $derived(avgIntensity(stats));
	const monthDays = $derived(all.filter((d) => d.day >= addDays(localDay(), -30)));
	const top = $derived(topWords(monthDays, 6));
	const anything = $derived(stats.some((w) => w.entries > 0));

	const toneRows = $derived(stats.map((w) => ({ label: shortDate(w.week), values: [w.tone.pleasant, w.tone.neutral, w.tone.unpleasant] })));
	const ORDER = ['happy', 'fear', 'anger', 'sad', 'surprise', 'disgust'] as const;
	const coreRows = $derived(stats.map((w) => ({ label: shortDate(w.week), values: ORDER.map((c) => w.core[c]) })));

	function diff(now: number | null, avg: number | null): string {
		if (now === null || avg === null) return '';
		const d = now - avg;
		if (Math.abs(d) < 1) return `about the same as your ${weeks}-week average`;
		return `${d > 0 ? 'up' : 'down'} ${Math.abs(d)} pts vs your ${weeks}-week average`;
	}

	onMount(async () => {
		if (!requireUnlocked('/trends')) return;
		try {
			// Load the longest range once; shorter ranges are a slice of it.
			const r = await loadRange((g) => vault.keyFor(g), vault.user!.id, addDays(thisWeek, -7 * 25), addDays(thisWeek, 6));
			all = r.days;
			lockedCount = r.locked;
		} catch (e) {
			error = (e as Error).name === 'OperationError' ? 'A page couldn’t be decrypted with your key.' : (e as Error).message;
		} finally {
			loading = false;
		}
	});
</script>

<main class="page">
	<AppHeader />
	<div class="row spread">
		<div>
			<h1>My trends</h1>
			<p class="muted small">Worked out on this device. Only you see this.</p>
		</div>
		<div class="seg" role="group" aria-label="Time range">
			{#each RANGES as r (r.weeks)}<button aria-pressed={weeks === r.weeks} onclick={() => (weeks = r.weeks)}>{r.label}</button>{/each}
		</div>
	</div>

	{#if lockedCount}
		<div class="warning small">{lockedCount} older {lockedCount === 1 ? 'page is' : 'pages are'} locked and left out. <a href="/settings#older-pages">Unlock older pages</a></div>
	{/if}
	{#if loading}
		<p class="muted">Decrypting your pages…</p>
	{:else if error}
		<p class="error">{error}</p>
	{:else if !anything}
		<div class="card">
			<h2>Nothing to show yet</h2>
			<p class="muted">Trends appear once you’ve marked some entries pleasant, neutral or unpleasant, or picked feelings on the wheel.</p>
			<a class="btn" href="/day/{localDay()}">Go to today</a>
		</div>
	{:else}
		<div class="tiles">
			<div class="tile">
				<span>Pleasant this week</span>
				<b>{nowPleasant === null ? '–' : `${nowPleasant}%`}</b>
				<em>{nowPleasant === null ? 'No entries rated yet this week' : diff(nowPleasant, avgPleasant)}</em>
			</div>
			<div class="tile">
				<span>Average intensity this week</span>
				<b>{nowIntensity === null ? '–' : `${nowIntensity}%`}</b>
				<em>{nowIntensity === null ? 'No intensity rated yet this week' : diff(nowIntensity, avgInt)}</em>
			</div>
		</div>

		<div class="card">
			<StackedColumns
				title="How my weeks felt"
				percent
				series={[
					{ name: 'Pleasant', color: 'var(--ch-pleasant)' },
					{ name: 'Neutral', color: 'var(--ch-neutral)' },
					{ name: 'Unpleasant', color: 'var(--ch-unpleasant)' }
				]}
				rows={toneRows}
			/>
		</div>
		<div class="card">
			<StackedColumns title="Core feelings per week" series={ORDER.map((c) => ({ name: coreName(c), color: `var(--ch-${c})` }))} rows={coreRows} />
		</div>

		<div class="card">
			<h2>Words I used most in the last 30 days</h2>
			<div class="chips">
				{#each top as t (t.word)}
					<span class="chip"><span class="dot" style:background="var(--{t.core ?? 'line'})"></span>{t.word} ×{t.count}</span>
				{:else}
					<span class="muted small">No feelings picked in the last 30 days.</span>
				{/each}
			</div>
		</div>
		<p class="muted small">Every word you pick counts toward its core feeling, so “Nervous” counts as Fear.</p>
	{/if}
</main>

<style>
	h1 {
		font-size: 1.5rem;
	}
	h2 {
		font-size: 1rem;
	}
	.tiles {
		display: grid;
		grid-template-columns: repeat(auto-fit, minmax(200px, 1fr));
		gap: 12px;
	}
	.tile {
		background: var(--surface);
		border: 1px solid var(--line);
		border-radius: var(--r);
		padding: 14px 16px;
		display: grid;
		gap: 2px;
	}
	.tile span {
		font-size: 0.8rem;
		color: var(--muted);
		font-weight: 600;
	}
	.tile b {
		font-size: 1.9rem;
		font-weight: 750;
		font-variant-numeric: tabular-nums;
		line-height: 1.15;
	}
	.tile em {
		font-style: normal;
		font-size: 0.78rem;
		color: var(--muted);
	}
	.chips {
		display: flex;
		flex-wrap: wrap;
		gap: 6px;
	}
	.seg {
		min-width: 250px;
	}
</style>
