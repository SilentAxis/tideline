<!-- SPDX-License-Identifier: AGPL-3.0-or-later -->
<script lang="ts">
	import { onMount } from 'svelte';
	import { replaceState } from '$app/navigation';
	import { api } from '$lib/client/api';
	import { finishReset, passwordProblem } from '$lib/client/auth';
	import { openVault } from '$lib/client/session';
	import Brand from '$lib/components/Brand.svelte';
	import RecoveryCodeStep from '$lib/components/RecoveryCodeStep.svelte';

	let token = '';
	let phase = $state<'checking' | 'invalid' | 'form' | 'code'>('checking');
	let who = $state<{ username: string; displayName: string } | null>(null);
	let pw = $state('');
	let pw2 = $state('');
	let busy = $state(false);
	let error = $state('');
	let code = $state('');
	let key: CryptoKey | null = null;

	onMount(async () => {
		// The reset token travels in the #fragment, so it never reaches server or proxy logs.
		token = location.hash.slice(1);
		replaceState('/reset', {});
		if (!token) return (phase = 'invalid');
		try {
			const r = await api<{ valid: boolean; username?: string; displayName?: string }>('/api/reset/check', 'POST', { token });
			if (r.valid) {
				who = { username: r.username!, displayName: r.displayName! };
				phase = 'form';
			} else phase = 'invalid';
		} catch {
			phase = 'invalid';
		}
	});

	async function submit(e: SubmitEvent) {
		e.preventDefault();
		error = passwordProblem(pw, who?.username) || (pw !== pw2 ? 'The two passwords don’t match.' : '');
		if (error) return;
		busy = true;
		try {
			const r = await finishReset(token, pw);
			pw = pw2 = '';
			key = r.journalKey;
			code = r.code;
			phase = 'code';
		} catch (err) {
			error = (err as Error).message;
		} finally {
			busy = false;
		}
	}
</script>

<main class="page narrow">
	<Brand />
	{#if phase === 'checking'}
		<p class="muted">Checking your reset link…</p>
	{:else if phase === 'invalid'}
		<div class="card">
			<h1>This reset link doesn’t work</h1>
			<p>It may have expired or already been used. Ask your admin for a new one.</p>
			<a class="btn" href="/login">Go to sign in</a>
		</div>
	{:else if phase === 'form'}
		<form class="card" onsubmit={submit}>
			<h1>Choose a new password</h1>
			<p>Hi {who?.displayName}. Your admin reset your password.</p>
			<div class="warning small">
				Pages you wrote before today stay locked, because only your old password or recovery code could open them. If you find your old recovery code later, you can unlock them in Settings.
			</div>
			<label class="field" for="pw"
				>New password
				<input id="pw" type="password" bind:value={pw} autocomplete="new-password" required />
				<span class="hint">At least 10 characters.</span>
			</label>
			<label class="field" for="pw2">Type it again<input id="pw2" type="password" bind:value={pw2} autocomplete="new-password" required /></label>
			{#if error}<p class="error" role="alert">{error}</p>{/if}
			<button class="btn primary" disabled={busy}>{busy ? 'Creating your new keys…' : 'Save new password'}</button>
		</form>
	{:else}
		<div class="notice">Your new password is saved. Here’s your new recovery code. Keep your old one too, if you find it: it unlocks your older pages.</div>
		<RecoveryCodeStep {code} confirmLabel="I saved it. Open my journal" onconfirm={() => key && openVault(key)} />
	{/if}
</main>
