<!-- SPDX-License-Identifier: AGPL-3.0-or-later -->
<script lang="ts">
	interface Props {
		code: string;
		confirmLabel: string;
		busy?: boolean;
		error?: string;
		onconfirm: () => void;
	}
	let { code, confirmLabel, busy = false, error = '', onconfirm }: Props = $props();

	const groups = $derived(code.split('-'));
	const ASK = [3, 7]; // 1-based group numbers to check
	let answers = $state(['', '']);
	let copied = $state('');

	const norm = (s: string) => s.toUpperCase().replace(/[^0-9A-Z]/g, '').replace(/O/g, '0').replace(/[IL]/g, '1');

	function check(i: number): 'empty' | 'whole' | 'short' | 'ok' | 'wrong' {
		const v = norm(answers[i]);
		if (!v) return 'empty';
		if (v.length > 4) return 'whole';
		if (v.length < 4) return 'short';
		return v === groups[ASK[i] - 1] ? 'ok' : 'wrong';
	}
	const states = $derived([check(0), check(1)]);
	const ok = $derived(states.every((s) => s === 'ok'));

	async function copy() {
		try {
			await navigator.clipboard.writeText(code);
			copied = 'Copied. Paste it somewhere safe, then clear your clipboard.';
		} catch {
			copied = 'Couldn’t copy automatically. Select the code and copy it.';
		}
	}
</script>

<div class="card">
	<h2>Save your recovery code</h2>
	<p>
		If you ever forget your password, this code is the only way to unlock your old pages. Nobody else can do it for you, not
		even the admin. Write it down or print it, and keep it somewhere safe.
	</p>
	<ol class="groups" aria-label="Recovery code, in 8 groups">
		{#each groups as g, i (i)}
			<li class:asked={ASK.includes(i + 1)}><span class="n">{i + 1}</span><span class="g">{g}</span></li>
		{/each}
	</ol>
	<div class="row">
		<button class="btn small" type="button" onclick={copy}>Copy whole code</button>
		{#if copied}<span class="muted small">{copied}</span>{/if}
	</div>

	<p class="muted small">To check you saved it, type the 4 characters of two groups, from your saved copy.</p>
	<div class="row">
		{#each ASK as n, i (n)}
			<label class="field check" for="g{n}"
				>Group {n}
				<input
					id="g{n}"
					bind:value={answers[i]}
					autocomplete="off"
					autocapitalize="characters"
					spellcheck="false"
					aria-invalid={states[i] === 'wrong' || states[i] === 'whole'}
					aria-describedby="g{n}-msg"
				/>
				<span id="g{n}-msg" class="hint" class:good={states[i] === 'ok'} class:bad={states[i] === 'wrong' || states[i] === 'whole'}>
					{#if states[i] === 'ok'}✓ Matches
					{:else if states[i] === 'wrong'}That isn’t group {n}. Count the blocks from the left.
					{:else if states[i] === 'whole'}That’s more than one group. Type just the 4 characters of group {n}.
					{:else if states[i] === 'short'}Group {n} has 4 characters.
					{:else}&nbsp;{/if}
				</span>
			</label>
		{/each}
	</div>
	{#if error}<p class="error" role="alert">{error}</p>{/if}
	<button class="btn primary" type="button" disabled={!ok || busy} onclick={onconfirm}>{busy ? 'Saving…' : confirmLabel}</button>
	{#if !ok}<p class="muted small">This button turns on once both groups match.</p>{/if}
</div>

<style>
	.groups {
		list-style: none;
		margin: 0;
		padding: 12px;
		display: grid;
		grid-template-columns: repeat(4, minmax(0, 1fr));
		gap: 8px;
		background: var(--surface-2);
		border: 1px dashed var(--line);
		border-radius: 10px;
	}
	.groups li {
		display: grid;
		justify-items: center;
		gap: 2px;
		padding: 6px 4px;
		border-radius: 8px;
	}
	.groups li.asked {
		background: var(--accent-soft);
	}
	.n {
		font-size: 0.7rem;
		color: var(--muted);
		font-weight: 700;
	}
	.g {
		font-family: ui-monospace, 'SFMono-Regular', Menlo, Consolas, monospace;
		font-size: 1.1rem;
		font-weight: 700;
		letter-spacing: 0.06em;
		user-select: all;
	}
	.check {
		flex: 1;
		min-width: 140px;
	}
	.check input {
		font-family: ui-monospace, 'SFMono-Regular', Menlo, Consolas, monospace;
		letter-spacing: 0.08em;
		text-transform: uppercase;
	}
	.hint.good {
		color: var(--ok);
		font-weight: 600;
	}
	.hint.bad {
		color: var(--danger);
		font-weight: 600;
	}
</style>
