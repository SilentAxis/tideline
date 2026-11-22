<!-- SPDX-License-Identifier: AGPL-3.0-or-later -->
<script lang="ts">
	import { formatTime, type Clock, type Entry } from '$lib/day';
	import EntryEditor from './EntryEditor.svelte';

	interface Props {
		hour: number;
		label: string;
		clock: Clock;
		/** This hour's entries, earliest first. */
		entries: Entry[];
		/** This is the hour it is right now (today only). */
		current: boolean;
		/** The entry being worked on, if it's in this hour. */
		activeId: string | null;
		future: boolean;
		onactivate: (id: string) => void;
		onadd: () => void;
		onchange: (id: string, patch: Partial<Entry>) => void;
		onremove: (id: string) => void;
		onflush: () => void;
	}
	let { hour, label, clock, entries, current, activeId, future, onactivate, onadd, onchange, onremove, onflush }: Props = $props();

	const highlighted = $derived(!!activeId && entries.some((e) => e.id === activeId));
</script>

<div class="slot" class:active={highlighted} class:isnow={current} id="hour-{hour}">
	<div class="t" class:current>{label}{#if current}<span class="nowtag">Now</span>{/if}</div>
	<div class="body">
		{#if future}
			<span class="muted small">Later</span>
		{:else}
			{#each entries as e, i (e.id)}
				<EntryEditor
					entry={e}
					label={formatTime(e.time, clock)}
					highlighted={e.id === activeId}
					showTime={entries.length > 1}
					placeholder={current && i === entries.length - 1 ? 'What’s happening, and how does it feel?' : 'Describe your experience'}
					onactivate={() => onactivate(e.id)}
					onchange={(patch) => onchange(e.id, patch)}
					{onflush}
					onremove={() => onremove(e.id)}
				/>
			{/each}
			{#if entries.length}
				<button type="button" class="write more" onclick={onadd}>+ Another entry{current ? ' now' : ` in this hour`}</button>
			{:else}
				<button type="button" class="write" onclick={onadd}>+ Write</button>
			{/if}
		{/if}
	</div>
</div>

<style>
	.slot {
		display: grid;
		grid-template-columns: 60px minmax(0, 1fr);
		gap: 12px;
		align-items: start;
		padding: 8px 0;
		border-bottom: 1px solid var(--line);
	}
	.slot {
		transition:
			background-color 0.15s,
			border-color 0.15s;
		border: 1px solid transparent;
		border-bottom-color: var(--line);
		border-radius: 0;
		padding: 8px 10px;
	}
	.slot.active {
		background: var(--surface);
		border-color: var(--accent);
		border-radius: var(--r);
		margin: 6px 0;
	}
	/* The hour it is right now: a green band across the whole row. */
	.slot.isnow {
		background: var(--now-bg);
		border-color: var(--now-line);
		border-left: 6px solid var(--now-line);
		border-radius: var(--r);
		margin: 6px 0;
	}
	.slot.isnow.active {
		border-color: var(--accent);
		border-left-color: var(--now-line);
	}
	.t.current {
		color: var(--now-ink) !important;
	}
	.nowtag {
		display: block;
		margin-top: 2px;
		font-size: 0.65rem;
		text-transform: uppercase;
		letter-spacing: 0.08em;
		font-weight: 800;
	}
	.t {
		font-size: 0.8rem;
		font-weight: 650;
		color: var(--muted);
		padding-top: 6px;
		font-variant-numeric: tabular-nums;
	}
	.t.current,
	.slot.active .t {
		color: var(--accent);
	}
	.body {
		display: grid;
		gap: 8px;
		min-width: 0;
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
	.more {
		font-size: 0.8rem;
		padding: 2px 0;
	}
</style>
