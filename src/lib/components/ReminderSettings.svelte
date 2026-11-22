<!-- SPDX-License-Identifier: AGPL-3.0-or-later -->
<script lang="ts">
	import { onMount } from 'svelte';
	import { api } from '$lib/client/api';
	import { vault } from '$lib/client/vault.svelte';
	import { formatTime, parseTimeValue, timeValue } from '$lib/day';

	type Via = '' | 'email' | 'imessage' | 'both';
	interface Item {
		key: number;
		label: string;
		minute: number;
		days: number;
		enabled: boolean;
	}
	interface Saved {
		timezone: string;
		via: Via;
		email: string;
		imessage: string;
		skipRecent: boolean;
		items: Omit<Item, 'key'>[];
	}

	const DAY_NAMES = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
	const DAY_LETTERS = ['S', 'M', 'T', 'W', 'T', 'F', 'S'];
	const WEEKDAYS = 0b0111110;
	const EVERY_DAY = 127;
	/** A suggested set around a working day. Every part can be changed. */
	const WORKDAY: Omit<Item, 'key'>[] = [
		{ label: 'Before work', minute: 7 * 60 + 30, days: WEEKDAYS, enabled: true },
		{ label: 'Before lunch', minute: 11 * 60 + 45, days: WEEKDAYS, enabled: true },
		{ label: 'After lunch', minute: 13 * 60 + 15, days: WEEKDAYS, enabled: true },
		{ label: 'After work', minute: 17 * 60 + 30, days: WEEKDAYS, enabled: true },
		{ label: 'Before bed', minute: 21 * 60 + 30, days: EVERY_DAY, enabled: true }
	];

	const deviceZone = Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
	let loaded = $state(false);
	let channels = $state({ email: false, imessage: false });
	let via = $state<Via>('');
	let email = $state('');
	let imessage = $state('');
	let skipRecent = $state(true);
	let savedZone = $state('');
	let items = $state<Item[]>([]);
	let nextKey = 1;
	let busy = $state(false);
	let msg = $state('');
	let error = $state('');
	let testMsg = $state('');

	const anyChannel = $derived(channels.email || channels.imessage);
	const needsEmail = $derived(via === 'email' || via === 'both');
	const needsIm = $derived(via === 'imessage' || via === 'both');
	const VIA_LABEL: Record<Via, string> = { '': 'Off', email: 'Email', imessage: 'iMessage', both: 'Both' };
	const choices = $derived(
		(['', 'email', 'imessage', 'both'] as Via[]).filter(
			(v) => v === '' || (v === 'email' && channels.email) || (v === 'imessage' && channels.imessage) || (v === 'both' && channels.email && channels.imessage)
		)
	);

	function take(r: Saved) {
		via = r.via;
		email = r.email;
		imessage = r.imessage;
		skipRecent = r.skipRecent;
		savedZone = r.timezone;
		items = r.items.map((i) => ({ ...i, key: nextKey++ }));
	}

	onMount(async () => {
		try {
			const r = await api<{ reminders: Saved; channels: { email: boolean; imessage: boolean } }>('/api/reminders');
			channels = r.channels;
			take(r.reminders);
		} catch (e) {
			error = (e as Error).message;
		} finally {
			loaded = true;
		}
	});

	function addOne() {
		items.push({ key: nextKey++, label: 'Check in', minute: 12 * 60, days: EVERY_DAY, enabled: true });
	}

	function addWorkday() {
		const have = new Set(items.map((i) => i.label.toLowerCase()));
		for (const w of WORKDAY) if (!have.has(w.label.toLowerCase())) items.push({ ...w, key: nextKey++ });
		items.sort((a, b) => a.minute - b.minute);
		if (!via && choices.length > 1) via = choices[1];
	}

	function toggleDay(i: Item, d: number) {
		const next = i.days ^ (1 << d);
		if (next) i.days = next;
	}

	async function save(e: SubmitEvent) {
		e.preventDefault();
		busy = true;
		msg = error = testMsg = '';
		try {
			const r = await api<{ reminders: Saved }>('/api/reminders', 'PUT', {
				timezone: deviceZone,
				via,
				email,
				imessage,
				skipRecent,
				items: items.map(({ label, minute, days, enabled }) => ({ label, minute, days, enabled }))
			});
			take(r.reminders);
			vault.touch();
			const on = items.filter((i) => i.enabled).length;
			msg = !via ? 'Saved. Reminders are off.' : `Saved. ${on} ${on === 1 ? 'reminder' : 'reminders'} on, by ${VIA_LABEL[via].toLowerCase()}.`;
		} catch (err) {
			error = (err as Error).message;
		} finally {
			busy = false;
		}
	}

	async function test() {
		testMsg = error = '';
		try {
			const r = await api<{ sentTo: string[] }>('/api/reminders/test', 'POST', {});
			testMsg = `Sent a test by ${r.sentTo.join(' and ')}. It can take a minute to arrive.`;
		} catch (err) {
			error = (err as Error).message;
		}
	}

	const daysText = (d: number) => (d === EVERY_DAY ? 'Every day' : d === WEEKDAYS ? 'Weekdays' : d === 0b1000001 ? 'Weekends' : DAY_NAMES.filter((_, i) => d & (1 << i)).join(', '));
</script>

<section class="card" aria-labelledby="rem-h" id="reminders">
	<h2 id="rem-h">Reminders</h2>
	<p class="muted small">A gentle nudge to check in at the times you choose. Reminders only say it’s time to check in. Nothing you write is ever in them.</p>

	{#if !loaded}
		<p class="muted small">Loading…</p>
	{:else if !anyChannel}
		<div class="notice small">
			Reminders need email or iMessage (BlueBubbles) set up on the server.
			{#if vault.user?.role === 'admin'}
				Set <code>SMTP_URL</code> and <code>MAIL_FROM</code>, or <code>BLUEBUBBLES_URL</code> and <code>BLUEBUBBLES_PASSWORD</code>, then restart Tideline. See docs/DEPLOY.md.
			{:else}
				Ask whoever runs Tideline to turn them on.
			{/if}
		</div>
	{:else}
		<form class="inner" onsubmit={save}>
			<fieldset class="via">
				<legend class="field">Send reminders by</legend>
				<div class="seg" role="group">
					{#each choices as v (v)}
						<button type="button" aria-pressed={via === v} onclick={() => (via = v)}>{VIA_LABEL[v]}</button>
					{/each}
				</div>
			</fieldset>
			{#if needsEmail}
				<label class="field" for="rem-email">Email address<input id="rem-email" type="email" bind:value={email} autocomplete="email" required /></label>
			{/if}
			{#if needsIm}
				<label class="field" for="rem-im"
					>iMessage to
					<input id="rem-im" bind:value={imessage} inputmode="tel" placeholder="+1 555 555 0123, or an Apple ID email" required />
					<span class="hint">A phone number with + and the country code, or the email you use for iMessage.</span>
				</label>
			{/if}

			<div class="list-head">
				<h3>Times</h3>
				<span class="muted small">In {deviceZone}{savedZone && savedZone !== deviceZone ? ` (was ${savedZone})` : ''}</span>
			</div>
			{#if items.length}
				<ul class="items">
					{#each items as it (it.key)}
						<li class:off={!it.enabled}>
							<div class="line">
								<input class="on" type="checkbox" bind:checked={it.enabled} aria-label="{it.label} on" />
								<input class="name" bind:value={it.label} maxlength="40" aria-label="Name" />
								<input
									class="time"
									type="time"
									value={timeValue(it.minute)}
									aria-label="{it.label} time"
									onchange={(e) => {
										const t = parseTimeValue(e.currentTarget.value);
										if (t !== null) it.minute = t;
									}}
								/>
							</div>
							<div class="line">
								<div class="days" role="group" aria-label="{it.label} days">
									{#each DAY_LETTERS as l, d (d)}
										<button type="button" aria-pressed={!!(it.days & (1 << d))} aria-label={DAY_NAMES[d]} title={DAY_NAMES[d]} onclick={() => toggleDay(it, d)}>{l}</button>
									{/each}
								</div>
								<span class="muted small grow">{daysText(it.days)} at {formatTime(it.minute, vault.settings.clock)}</span>
								<button type="button" class="link" onclick={() => (items = items.filter((x) => x.key !== it.key))}>Remove</button>
							</div>
						</li>
					{/each}
				</ul>
			{:else}
				<p class="muted small">No reminder times yet.</p>
			{/if}
			<div class="row">
				{#if WORKDAY.some((w) => !items.some((i) => i.label.toLowerCase() === w.label.toLowerCase()))}
					<button type="button" class="btn small" onclick={addWorkday}>Add the workday set</button>
				{/if}
				<button type="button" class="btn small" onclick={addOne} disabled={items.length >= 12}>Add a time</button>
			</div>
			<p class="muted small">The workday set: before work, before lunch, after lunch, after work (weekdays), and before bed (every day). Change any time to fit your day.</p>

			<label class="check"><input type="checkbox" bind:checked={skipRecent} /> Skip a reminder if I wrote in the last 30 minutes</label>

			{#if error}<p class="error" role="alert">{error}</p>{/if}
			{#if msg}<p class="notice" role="status">{msg}</p>{/if}
			{#if testMsg}<p class="notice" role="status">{testMsg}</p>{/if}
			<div class="row">
				<button class="btn primary" disabled={busy}>{busy ? 'Saving…' : 'Save reminders'}</button>
				{#if savedZone && via}<button type="button" class="btn" onclick={test}>Send a test</button>{/if}
			</div>
		</form>
	{/if}
</section>

<style>
	h2 {
		font-size: 1.1rem;
	}
	h3 {
		font-size: 0.95rem;
	}
	.inner {
		display: grid;
		gap: 12px;
	}
	.via {
		border: none;
		padding: 0;
		margin: 0;
		display: grid;
		gap: 6px;
	}
	.list-head {
		display: flex;
		justify-content: space-between;
		align-items: baseline;
		gap: 8px;
		flex-wrap: wrap;
		margin-top: 4px;
	}
	.items {
		list-style: none;
		margin: 0;
		padding: 0;
		display: grid;
	}
	.items li {
		display: grid;
		gap: 6px;
		padding: 10px 0;
		border-top: 1px solid var(--line);
	}
	.items li.off .name,
	.items li.off .time,
	.items li.off .days {
		opacity: 0.5;
	}
	.line {
		display: flex;
		align-items: center;
		gap: 8px;
		flex-wrap: wrap;
	}
	.name {
		flex: 1;
		min-width: 120px;
	}
	.name,
	.time {
		font: inherit;
		color: var(--fg);
		background: var(--surface-2);
		border: 1px solid var(--line);
		border-radius: 8px;
		padding: 6px 8px;
	}
	.time {
		font-variant-numeric: tabular-nums;
	}
	.on {
		width: 18px;
		height: 18px;
		accent-color: var(--accent);
	}
	.days {
		display: flex;
		gap: 3px;
	}
	.days button {
		width: 30px;
		height: 30px;
		border-radius: 50%;
		border: 1px solid var(--line);
		background: var(--surface);
		color: var(--muted);
		font-size: 0.75rem;
		font-weight: 700;
		cursor: pointer;
	}
	.days button[aria-pressed='true'] {
		background: var(--accent);
		border-color: var(--accent);
		color: var(--accent-ink, #fff);
	}
	.grow {
		flex: 1;
	}
	.check {
		display: flex;
		gap: 8px;
		align-items: center;
		font-size: 0.9rem;
	}
	.check input {
		accent-color: var(--accent);
	}
	.link {
		background: none;
		border: none;
		color: var(--muted);
		font-size: 0.8rem;
		font-weight: 600;
		cursor: pointer;
		padding: 2px 0;
	}
	code {
		font-size: 0.85em;
	}
</style>
