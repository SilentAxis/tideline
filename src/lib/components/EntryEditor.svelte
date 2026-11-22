<!-- SPDX-License-Identifier: AGPL-3.0-or-later -->
<script lang="ts">
	import { parseTimeValue, timeValue, type Entry, type Feeling, type SlotEntry, type Tone, hasContent } from '$lib/day';
	import { feelingKey } from '$lib/wheel';
	import FeelingChip from './FeelingChip.svelte';
	import FeelingPicker from './FeelingPicker.svelte';

	interface Props {
		entry: Entry;
		/** "2:05 PM", in the person's clock format. */
		label: string;
		/** The entry being worked on: every field showing. */
		highlighted: boolean;
		/** Show the time line above the text (when the hour holds more than one entry, or on request). */
		showTime: boolean;
		placeholder: string;
		onactivate: () => void;
		onchange: (patch: Partial<Entry>) => void;
		onflush: () => void;
		onremove: () => void;
	}
	let { entry, label, highlighted, showTime, placeholder, onactivate, onchange, onflush, onremove }: Props = $props();

	const TONES: { id: Tone; label: string }[] = [
		{ id: 'pleasant', label: 'Pleasant' },
		{ id: 'neutral', label: 'Neutral' },
		{ id: 'unpleasant', label: 'Unpleasant' }
	];

	let details = $state(false);
	let picking = $state(false);
	const showDetails = $derived(details || highlighted);

	// Collapse back to the summary once another entry becomes the one being worked on.
	$effect(() => {
		if (!highlighted) details = false;
	});
	const feelings = $derived(entry.feelings ?? []);

	function setTone(t: Tone) {
		onchange({ tone: entry.tone === t ? undefined : t });
		onflush();
	}

	function setTime(v: string) {
		const t = parseTimeValue(v);
		if (t !== null && t !== entry.time) {
			onchange({ time: t });
			onflush();
		}
	}

	function remove() {
		if (hasContent(entry as SlotEntry) && !confirm(`Remove the ${label} entry? This can’t be undone.`)) return;
		onremove();
	}
</script>

<div class="entry" class:active={highlighted} onfocusin={onactivate}>
	{#if showTime || highlighted}
		<div class="when">
			<label class="sr" for="time-{entry.id}">Time of this entry</label>
			<input id="time-{entry.id}" type="time" class="time" value={timeValue(entry.time)} onchange={(e) => setTime(e.currentTarget.value)} />
			<button type="button" class="link rm" onclick={remove}>Remove</button>
		</div>
	{/if}
	<textarea
		id="entry-{entry.id}"
		rows="2"
		value={entry.text ?? ''}
		aria-label="Describe your experience at {label}"
		{placeholder}
		oninput={(e) => onchange({ text: e.currentTarget.value })}
		onblur={onflush}
	></textarea>

	{#if showDetails}
		<div class="details">
			<div class="q">Was this pleasant, unpleasant or neutral?</div>
			<div class="seg" role="group" aria-label="Pleasant, neutral or unpleasant">
				{#each TONES as t (t.id)}
					<button type="button" aria-pressed={entry.tone === t.id} onclick={() => setTone(t.id)}>{t.label}</button>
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
				<label for="int-{entry.id}">Intensity of emotions</label>
				{#if entry.intensity !== undefined}
					<span class="pct">{entry.intensity}%</span>
				{/if}
			</div>
			{#if entry.intensity !== undefined}
				<input
					id="int-{entry.id}"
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
				<button id="int-{entry.id}" type="button" class="btn small rate" onclick={() => (onchange({ intensity: 50 }), onflush())}>Rate intensity</button>
			{/if}

			<label class="q" for="body-{entry.id}">Body sensations</label>
			<input
				id="body-{entry.id}"
				class="bodyin"
				value={entry.body ?? ''}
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
			{#if entry.tone}<span class="tag">{TONES.find((t) => t.id === entry.tone)?.label}</span>{/if}
			{#if entry.intensity !== undefined}<span class="tag">{entry.intensity}%</span>{/if}
			{#if entry.body}<span class="tag bodytag">Body: {entry.body}</span>{/if}
			<button type="button" class="link" onclick={() => ((details = true), onactivate())}>{feelings.length || entry.tone ? 'Edit feelings' : 'Add feelings'}</button>
		</div>
	{/if}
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
	.entry {
		display: grid;
		gap: 8px;
		min-width: 0;
	}
	.entry + :global(.entry) {
		border-top: 1px dashed var(--line);
		padding-top: 10px;
	}
	.when {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 8px;
	}
	.time {
		font: inherit;
		font-size: 0.8rem;
		font-weight: 650;
		font-variant-numeric: tabular-nums;
		color: var(--fg);
		background: var(--surface-2);
		border: 1px solid var(--line);
		border-radius: 8px;
		padding: 3px 6px;
	}
	.rm {
		color: var(--muted) !important;
		font-weight: 600 !important;
	}
	.sr {
		position: absolute;
		width: 1px;
		height: 1px;
		overflow: hidden;
		clip-path: inset(50%);
		white-space: nowrap;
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
</style>
