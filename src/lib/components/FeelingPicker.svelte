<!-- SPDX-License-Identifier: AGPL-3.0-or-later -->
<script lang="ts">
	import type { Feeling } from '$lib/day';
	import { feelingKey, searchWords } from '$lib/wheel';
	import FeelingChip from './FeelingChip.svelte';
	import Wheel from './Wheel.svelte';

	interface Props {
		title: string;
		selected: Feeling[];
		onchange: (next: Feeling[]) => void;
		onclose: () => void;
	}
	let { title, selected, onchange, onclose }: Props = $props();

	let dialog: HTMLDialogElement;
	let query = $state('');
	let hover = $state<string[] | null>(null);
	const results = $derived(searchWords(query));

	$effect(() => {
		dialog.showModal();
		return () => dialog.open && dialog.close();
	});

	function toggle(f: Feeling) {
		const k = feelingKey(f);
		onchange(selected.some((s) => feelingKey(s) === k) ? selected.filter((s) => feelingKey(s) !== k) : [...selected, f]);
	}
</script>

<dialog bind:this={dialog} onclose={onclose} aria-labelledby="picker-title">
	<div class="inner">
		<div class="row spread">
			<h2 id="picker-title">{title}</h2>
			<button class="btn primary small" type="button" onclick={() => dialog.close()}>Done</button>
		</div>

		<label class="field" for="feel-search"
			>Find a word
			<input id="feel-search" bind:value={query} placeholder="For example: nervous" autocomplete="off" />
		</label>
		{#if query}
			<div class="results">
				{#each results as f (feelingKey(f))}
					{@const on = selected.some((s) => feelingKey(s) === feelingKey(f))}
					<button type="button" class="result" aria-pressed={on} onclick={() => toggle(f)}>
						<b>{f.word}</b> <span class="muted small">{f.path.slice(0, -1).join(' › ')}</span>
					</button>
				{:else}
					<p class="muted small">No word on the wheel matches “{query}”.</p>
				{/each}
			</div>
		{/if}

		<Wheel {selected} ontoggle={toggle} onhover={(p) => (hover = p)} />
		<p class="crumb" aria-live="polite">
			{#if hover}{hover.join(' › ')}{:else}Start in the middle, then move outwards for a more exact word.{/if}
		</p>

		<div class="chips">
			{#each selected as f (feelingKey(f))}
				<FeelingChip feeling={f} onremove={() => toggle(f)} />
			{:else}
				<span class="muted small">Nothing picked yet. Mixed feelings are normal, so pick as many as fit.</span>
			{/each}
		</div>
	</div>
</dialog>

<style>
	dialog {
		border: 1px solid var(--line);
		border-radius: 18px;
		background: var(--surface);
		color: var(--fg);
		padding: 0;
		width: min(560px, calc(100vw - 16px));
		max-height: calc(100dvh - 16px);
	}
	dialog::backdrop {
		background: rgb(10 15 25 / 0.45);
	}
	.inner {
		padding: 16px;
		display: grid;
		gap: 12px;
	}
	h2 {
		font-size: 1.1rem;
	}
	.results {
		display: grid;
		gap: 4px;
		max-height: 180px;
		overflow: auto;
	}
	.result {
		text-align: left;
		border: 1px solid var(--line);
		background: var(--surface-2);
		border-radius: 8px;
		padding: 6px 10px;
		cursor: pointer;
	}
	.result[aria-pressed='true'] {
		border-color: var(--accent);
		background: var(--accent-soft);
	}
	.crumb {
		text-align: center;
		font-size: 0.85rem;
		font-weight: 600;
		color: var(--muted);
		min-height: 1.4em;
	}
	.chips {
		display: flex;
		flex-wrap: wrap;
		gap: 6px;
	}
</style>
