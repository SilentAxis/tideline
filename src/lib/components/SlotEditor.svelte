<!-- SPDX-License-Identifier: AGPL-3.0-or-later -->
<script lang="ts">
	import { hasContent, type Feeling, type SlotEntry, type Tone } from '$lib/day';
	import { feelingKey } from '$lib/wheel';
	import FeelingChip from './FeelingChip.svelte';
	import FeelingPicker from './FeelingPicker.svelte';

	interface Props {
		hour: number;
		label: string;
		entry: SlotEntry | undefined;
		/** This is the hour it is right now (today only). */
		current: boolean;
		/** This is the hour being worked on: boxed, with every field showing. */
		highlighted: boolean;
		future: boolean;
		forceOpen?: boolean;
		onactivate: () => void;
		onchange: (patch: Partial<SlotEntry>) => void;
		onflush: () => void;
	}
	let { hour, label, entry, current, highlighted, future, forceOpen = false, onactivate, onchange, onflush }: Props = $props();

	const TONES: { id: Tone; label: string }[] = [
		{ id: 'pleasant', label: 'Pleasant' },
		{ id: 'neutral', label: 'Neutral' },
		{ id: 'unpleasant', label: 'Unpleasant' }
	];

	let opened = $state(false);
	let details = $state(false);
	let picking = $state(false);

	const open = $derived(!future && (opened || forceOpen || current || hasContent(entry)));
	const showDetails = $derived(details || highlighted);

	// Collapse back to the summary once another hour becomes the one being worked on.
	$effect(() => {
		if (!highlighted) details = false;
	});
	const feelings = $derived(entry?.feelings ?? []);

	export function focus() {
		opened = true;
		queueMicrotask(() => document.getElementById(`slot-${hour}`)?.focus());
	}

	function setTone(t: Tone) {
		onchange({ tone: entry?.tone === t ? undefined : t });
		onflush();
	}
</script>

<div class="slot" class:active={highlighted} class:isnow={current} onfocusin={onactivate}>
	<label class="t" class:current for="slot-{hour}">{label}{#if current}<span class="nowtag">Now</span>{/if}</label>
	<div class="body">
		{#if open}
			<textarea
				id="slot-{hour}"
				rows="2"
				value={entry?.text ?? ''}
				aria-label="Describe your experience at {label}"
				placeholder={current ? 'What’s happening, and how does it feel?' : 'Describe your experience'}
				oninput={(e) => onchange({ text: e.currentTarget.value })}
				onblur={onflush}
			></textarea>

			{#if showDetails}
				<div class="details">
					<div class="q">Was this pleasant, unpleasant or neutral?</div>
					<div class="seg" role="group" aria-label="Pleasant, neutral or unpleasant">
						{#each TONES as t (t.id)}
							<button type="button" aria-pressed={entry?.tone === t.id} onclick={() => setTone(t.id)}>{t.label}</button>
						{/each}
					</div>

					<div class="q">Emotions</div>
					<div class="chips">
						{#each feelings as f (feelingKey(f))}
							<FeelingChip feeling={f} onremove={() => (onchange({ feelings: feelings.filter((x) => feelingKey(x) !== feelingKey(f)) }), onflush())} />
						{/each}
						<button type="button" class="btn small" onclick={() => (picking = true)}>+ Feeling</button>
					</div>

					<div class="q row spread">
						<label for="int-{hour}">Intensity of emotions</label>
						{#if entry?.intensity !== undefined}
							<span class="pct">{entry.intensity}%</span>
						{/if}
					</div>
					{#if entry?.intensity !== undefined}
						<input
							id="int-{hour}"
							type="range"
							min="0"
							max="100"
							step="5"
							value={entry.intensity}
							oninput={(e) => onchange({ intensity: Number(e.currentTarget.value) })}
							onchange={onflush}
						/>
						<div class="ticks" aria-hidden="true"><span>0%</span><span>50%</span><span>100%</span></div>
						<button type="button" class="link clear" onclick={() => (onchange({ intensity: undefined }), onflush())}>Clear intensity</button>
					{:else}
						<button id="int-{hour}" type="button" class="btn small rate" onclick={() => (onchange({ intensity: 50 }), onflush())}>Rate intensity</button>
					{/if}

					<label class="q" for="body-{hour}">Body sensations</label>
					<input
						id="body-{hour}"
						class="bodyin"
						value={entry?.body ?? ''}
						placeholder="For example: tight shoulders, quick breath"
						oninput={(e) => onchange({ body: e.currentTarget.value })}
						onblur={onflush}
					/>

					<details class="prompts">
						<summary>Need a prompt?</summary>
						<dl>
							<dt>Recognize</dt>
							<dd>Name what’s here. What am I feeling right now?</dd>
							<dt>Allow</dt>
							<dd>Let it be here for a moment, without fixing it.</dd>
							<dt>Investigate</dt>
							<dd>Where do I notice it in my body? What is my breathing doing?</dd>
							<dt>Nurture</dt>
							<dd>What would I say to a friend who felt this way?</dd>
							<dt>Listen</dt>
							<dd>What might this feeling be telling me I need?</dd>
						</dl>
						<p class="credit">The RAIN steps were developed by Michele McDonald and are widely taught by Tara Brach.</p>
					</details>
				</div>
			{:else}
				<div class="summary">
					{#each feelings as f (feelingKey(f))}<FeelingChip feeling={f} />{/each}
					{#if entry?.tone}<span class="tag">{TONES.find((t) => t.id === entry?.tone)?.label}</span>{/if}
					{#if entry?.intensity !== undefined}<span class="tag">{entry.intensity}%</span>{/if}
					{#if entry?.body}<span class="tag bodytag">Body: {entry.body}</span>{/if}
					<button type="button" class="link" onclick={() => ((details = true), onactivate())}>{feelings.length || entry?.tone ? 'Edit feelings' : 'Add feelings'}</button>
				</div>
			{/if}
		{:else if future}
			<span class="muted small">Later</span>
		{:else}
			<button type="button" class="write" onclick={focus}>+ Write</button>
		{/if}
	</div>
</div>

{#if picking}
	<FeelingPicker
		title="{label} · What are you feeling?"
		selected={feelings}
		onchange={(next: Feeling[]) => onchange({ feelings: next })}
		onclose={() => ((picking = false), onflush())}
	/>
{/if}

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
	.details {
		display: grid;
		gap: 8px;
	}
	.q {
		font-size: 0.8rem;
		font-weight: 650;
		color: var(--muted);
		margin-top: 4px;
	}
	.pct {
		font-variant-numeric: tabular-nums;
		color: var(--fg);
		font-weight: 700;
	}
	.chips,
	.summary {
		display: flex;
		flex-wrap: wrap;
		gap: 6px;
		align-items: center;
	}
	input[type='range'] {
		width: 100%;
		accent-color: var(--accent);
	}
	/* Three labels under the slider's start, middle and end. */
	.ticks {
		display: grid;
		grid-template-columns: 1fr 1fr 1fr;
		font-size: 0.72rem;
		color: var(--muted);
		font-variant-numeric: tabular-nums;
		margin-top: -4px;
	}
	.ticks span:nth-child(2) {
		text-align: center;
	}
	.ticks span:nth-child(3) {
		text-align: right;
	}
	.clear {
		justify-self: end;
	}
	.rate {
		justify-self: start;
	}
	.bodyin {
		font-family: var(--f-write);
		font-size: 0.95rem;
		color: var(--fg);
		background: var(--surface-2);
		border: 1px solid var(--line);
		border-radius: 9px;
		padding: 8px 10px;
		width: 100%;
	}
	.tag {
		font-size: 0.75rem;
		color: var(--muted);
	}
	.bodytag {
		font-style: italic;
		font-family: var(--f-write);
	}
	.link {
		background: none;
		border: none;
		color: var(--accent);
		font-size: 0.8rem;
		font-weight: 700;
		cursor: pointer;
		padding: 2px 0;
	}
	.prompts summary {
		cursor: pointer;
		color: var(--accent);
		font-size: 0.82rem;
		font-weight: 700;
	}
	.prompts dl {
		margin: 8px 0 0;
		display: grid;
		grid-template-columns: auto 1fr;
		gap: 4px 12px;
		font-size: 0.85rem;
	}
	.prompts dt {
		font-weight: 700;
	}
	.prompts dd {
		margin: 0;
		color: var(--muted);
	}
	.credit {
		margin-top: 6px;
		font-size: 0.72rem;
		color: var(--muted);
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
