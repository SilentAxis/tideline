<!-- SPDX-License-Identifier: AGPL-3.0-or-later -->
<script lang="ts">
	import { api } from '$lib/client/api';
	import { prepareAccount } from '$lib/client/auth';
	import { openVault } from '$lib/client/session';
	import AccountForm from '$lib/components/AccountForm.svelte';
	import Brand from '$lib/components/Brand.svelte';
	import RecoveryCodeStep from '$lib/components/RecoveryCodeStep.svelte';

	let step = $state<'form' | 'code'>('form');
	let busy = $state(false);
	let error = $state('');
	let prepared: Awaited<ReturnType<typeof prepareAccount>> | null = null;
	let form: { setupCode: string; displayName: string; username: string } | null = null;
	let code = $state('');

	async function start(v: { setupCode: string; displayName: string; username: string; password: string }) {
		busy = true;
		error = '';
		try {
			prepared = await prepareAccount(v.password);
			form = v;
			code = prepared.recoveryCode;
			step = 'code';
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
			await api('/api/setup', 'POST', { setupCode: form.setupCode, displayName: form.displayName, username: form.username, ...prepared.material });
			await openVault(prepared.journalKey);
		} catch (e) {
			error = (e as Error).message;
			busy = false;
		}
	}
</script>

<main class="page narrow">
	<Brand />
	{#if step === 'form'}
		<div class="card" style="gap:8px">
			<h1>Set up Tideline</h1>
			<p class="muted">You’re creating the first account. It becomes the admin, who can invite the rest of the family. The admin can’t read anyone’s journal.</p>
		</div>
		<AccountForm submitLabel="Create admin account" showSetupCode {busy} {error} onsubmit={start} />
		{#if busy}<p class="muted small">Creating your keys on this device. This takes a few seconds.</p>{/if}
	{:else}
		<RecoveryCodeStep {code} confirmLabel="I saved it. Create my account" {busy} {error} onconfirm={finish} />
	{/if}
</main>
