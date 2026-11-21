<!-- SPDX-License-Identifier: AGPL-3.0-or-later -->
<script lang="ts">
	import { onMount } from 'svelte';
	import { replaceState } from '$app/navigation';
	import { api } from '$lib/client/api';
	import { prepareAccount } from '$lib/client/auth';
	import { openVault } from '$lib/client/session';
	import AccountForm from '$lib/components/AccountForm.svelte';
	import Brand from '$lib/components/Brand.svelte';
	import RecoveryCodeStep from '$lib/components/RecoveryCodeStep.svelte';

	let token = '';
	let phase = $state<'checking' | 'invalid' | 'form' | 'code'>('checking');
	let busy = $state(false);
	let error = $state('');
	let prepared: Awaited<ReturnType<typeof prepareAccount>> | null = null;
	let form: { displayName: string; username: string } | null = null;
	let code = $state('');

	onMount(async () => {
		// The invite token travels in the #fragment, so it never shows up in server or proxy logs.
		token = location.hash.slice(1);
		replaceState('/join', {});
		if (!token) return (phase = 'invalid');
		try {
			const r = await api<{ valid: boolean }>('/api/invites/check', 'POST', { token });
			phase = r.valid ? 'form' : 'invalid';
		} catch {
			phase = 'invalid';
		}
	});

	async function start(v: { displayName: string; username: string; password: string }) {
		busy = true;
		error = '';
		try {
			prepared = await prepareAccount(v.password);
			form = v;
			code = prepared.recoveryCode;
			phase = 'code';
		} catch (e) {
			error = (e as Error).message;
		} finally {
			busy = false;
		}
	}

	async function finish() {
		if (!prepared || !form) return;
		busy = true;
		error = '';
		try {
			await api('/api/join', 'POST', { token, displayName: form.displayName, username: form.username, ...prepared.material });
			await openVault(prepared.journalKey);
		} catch (e) {
			error = (e as Error).message;
			busy = false;
		}
	}
</script>

<main class="page narrow">
	<Brand />
	{#if phase === 'checking'}
		<p class="muted">Checking your invite…</p>
	{:else if phase === 'invalid'}
		<div class="card">
			<h1>This invite doesn’t work</h1>
			<p>It may have expired or already been used. Ask your admin for a new invite link.</p>
			<a class="btn" href="/login">Go to sign in</a>
		</div>
	{:else if phase === 'form'}
		<div class="card" style="gap:8px">
			<h1>Join Tideline</h1>
			<p class="muted">Your journal is encrypted on this device. Only you can read it. Not the admin, and not the server.</p>
		</div>
		<AccountForm submitLabel="Create my account" {busy} {error} onsubmit={start} />
		{#if busy}<p class="muted small">Creating your keys on this device. This takes a few seconds.</p>{/if}
	{:else}
		<RecoveryCodeStep {code} confirmLabel="I saved it. Create my account" {busy} {error} onconfirm={finish} />
	{/if}
</main>
