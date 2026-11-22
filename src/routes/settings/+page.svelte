<!-- SPDX-License-Identifier: AGPL-3.0-or-later -->
<script lang="ts">
	import { onMount } from 'svelte';
	import { goto } from '$app/navigation';
	import { api } from '$lib/client/api';
	import { changePassword, me, newRecoveryCode, passwordProblem, signOut, type Me } from '$lib/client/auth';
	import { requireUnlocked } from '$lib/client/session';
	import { vault } from '$lib/client/vault.svelte';
	import AppHeader from '$lib/components/AppHeader.svelte';
	import RecoveryCodeStep from '$lib/components/RecoveryCodeStep.svelte';
	import ReminderSettings from '$lib/components/ReminderSettings.svelte';
	import SecuritySettings from '$lib/components/SecuritySettings.svelte';
	import { formatHour, type Clock, type UserSettings } from '$lib/day';

	const HOURS = Array.from({ length: 24 }, (_, h) => h);
	const LOCKS = [1, 2, 5, 10, 15, 30, 60];

	let m: Me | null = null;
	let s = $state<UserSettings>({ ...vault.settings });
	let savedMsg = $state('');
	let settingsError = $state('');

	let pwCurrent = $state('');
	let pwNew = $state('');
	let pwNew2 = $state('');
	let pwBusy = $state(false);
	let pwMsg = $state('');
	let pwError = $state('');

	let rcPassword = $state('');
	let rcBusy = $state(false);
	let rcError = $state('');
	let rcCode = $state('');

	let sourceUrl = $state('');

	onMount(async () => {
		if (!requireUnlocked('/settings')) return;
		m = await me();
		try {
			sourceUrl = (await api<{ sourceUrl: string }>('/api/status')).sourceUrl;
		} catch {
			/* optional */
		}
	});

	async function saveSettings(e: SubmitEvent) {
		e.preventDefault();
		savedMsg = settingsError = '';
		try {
			const r = await api<{ settings: UserSettings }>('/api/settings', 'PUT', s);
			vault.settings = r.settings;
			s = { ...r.settings };
			vault.touch();
			savedMsg = 'Saved.';
		} catch (err) {
			settingsError = (err as Error).message;
		}
	}

	async function savePassword(e: SubmitEvent) {
		e.preventDefault();
		pwMsg = pwError = '';
		pwError = passwordProblem(pwNew, vault.user?.username) || (pwNew !== pwNew2 ? 'The two new passwords don’t match.' : '');
		if (pwError || !m || !vault.key) return;
		pwBusy = true;
		try {
			await changePassword(m, pwCurrent, pwNew, vault.key);
			m = await me();
			pwCurrent = pwNew = pwNew2 = '';
			pwMsg = 'Password changed. Other devices have been signed out.';
		} catch (err) {
			pwError = (err as Error).message;
		} finally {
			pwBusy = false;
		}
	}

	async function makeCode(e: SubmitEvent) {
		e.preventDefault();
		rcError = '';
		if (!m || !vault.key) return;
		rcBusy = true;
		try {
			rcCode = await newRecoveryCode(m, rcPassword, vault.key);
			rcPassword = '';
		} catch (err) {
			rcError = (err as Error).message;
		} finally {
			rcBusy = false;
		}
	}

	async function doSignOut() {
		await vault.lockNow();
		await signOut();
		vault.forget();
		goto('/login');
	}

	const label = (h: number, c: Clock) => formatHour(h, c);
</script>

<main class="page">
	<AppHeader />
	<h1>Settings</h1>

	<form class="card" onsubmit={saveSettings}>
		<h2>Day page</h2>
		<fieldset class="clock">
			<legend class="field">Time format</legend>
			<label><input type="radio" name="clock" value="12" bind:group={s.clock} /> 1 PM</label>
			<label><input type="radio" name="clock" value="24" bind:group={s.clock} /> 13:00</label>
		</fieldset>
		<div class="row">
			<label class="field grow" for="hStart"
				>First hour
				<select id="hStart" bind:value={s.hourStart}>
					{#each HOURS as h}<option value={h}>{label(h, s.clock)}</option>{/each}
				</select>
			</label>
			<label class="field grow" for="hEnd"
				>Last hour
				<select id="hEnd" bind:value={s.hourEnd}>
					{#each HOURS as h}<option value={h}>{label(h, s.clock)}</option>{/each}
				</select>
			</label>
		</div>
		<p class="muted small">Hours before 6 AM appear as an Overnight group. Hours that already have writing always show.</p>
		<label class="field" for="lock"
			>Lock after
			<select id="lock" bind:value={s.lockMinutes}>
				{#each LOCKS as n}<option value={n}>{n} {n === 1 ? 'minute' : 'minutes'} away</option>{/each}
			</select>
		</label>
		{#if settingsError}<p class="error">{settingsError}</p>{/if}
		<div class="row">
			<button class="btn primary">Save</button>
			{#if savedMsg}<span class="muted small" role="status">{savedMsg}</span>{/if}
		</div>
	</form>

	<ReminderSettings />

	<SecuritySettings />

	<form class="card" onsubmit={savePassword}>
		<h2>Change password</h2>
		<label class="field" for="pwc">Current password<input id="pwc" type="password" bind:value={pwCurrent} autocomplete="current-password" required /></label>
		<label class="field" for="pwn">New password<input id="pwn" type="password" bind:value={pwNew} autocomplete="new-password" required /></label>
		<label class="field" for="pwn2">Type it again<input id="pwn2" type="password" bind:value={pwNew2} autocomplete="new-password" required /></label>
		{#if pwError}<p class="error" role="alert">{pwError}</p>{/if}
		{#if pwMsg}<p class="notice" role="status">{pwMsg}</p>{/if}
		<button class="btn primary" disabled={pwBusy}>{pwBusy ? 'Changing…' : 'Change password'}</button>
	</form>

	{#if rcCode}
		<RecoveryCodeStep code={rcCode} confirmLabel="I saved my new code" onconfirm={() => (rcCode = '')} />
	{:else}
		<form class="card" onsubmit={makeCode}>
			<h2>Recovery code</h2>
			<p class="muted">Make a new code if yours is lost or someone else may have seen it. Your old code stops working right away.</p>
			<label class="field" for="rcp">Your password<input id="rcp" type="password" bind:value={rcPassword} autocomplete="current-password" required /></label>
			{#if rcError}<p class="error" role="alert">{rcError}</p>{/if}
			<button class="btn" disabled={rcBusy}>{rcBusy ? 'Making…' : 'Make a new recovery code'}</button>
		</form>
	{/if}

	<div class="card">
		<h2>Coming next</h2>
		<p class="muted small">Opt-in sharing of your weekly stats and encrypted backups arrive in a later release.</p>
	</div>

	<div class="row spread">
		<button class="btn danger" onclick={doSignOut}>Sign out of this device</button>
		<p class="muted small">
			Tideline is free software under the AGPL-3.0.
			{#if sourceUrl}<a href={sourceUrl} rel="noreferrer">Source code</a>{/if}
		</p>
	</div>
</main>

<style>
	h1 {
		font-size: 1.5rem;
	}
	h2 {
		font-size: 1.1rem;
	}
	.grow {
		flex: 1;
		min-width: 140px;
	}
	.clock {
		border: none;
		padding: 0;
		margin: 0;
		display: flex;
		gap: 18px;
		flex-wrap: wrap;
	}
	.clock legend {
		margin-bottom: 6px;
		width: 100%;
	}
	.clock label {
		display: flex;
		gap: 6px;
		align-items: center;
	}
</style>
