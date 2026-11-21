<!-- SPDX-License-Identifier: AGPL-3.0-or-later -->
<script lang="ts">
	import { passwordProblem, recoverFinish, recoverStart } from '$lib/client/auth';
	import { openVault } from '$lib/client/session';
	import Brand from '$lib/components/Brand.svelte';
	import RecoveryCodeStep from '$lib/components/RecoveryCodeStep.svelte';

	let step = $state<'code' | 'password' | 'newcode'>('code');
	let username = $state('');
	let codeInput = $state('');
	let pw = $state('');
	let pw2 = $state('');
	let busy = $state(false);
	let error = $state('');
	let ticket = '';
	let key: CryptoKey | null = null;
	let newCode = $state('');

	async function checkCode(e: SubmitEvent) {
		e.preventDefault();
		busy = true;
		error = '';
		try {
			const r = await recoverStart(username.trim().toLowerCase(), codeInput);
			ticket = r.ticket;
			key = r.journalKey;
			codeInput = '';
			step = 'password';
		} catch (err) {
			error = (err as Error).message;
		} finally {
			busy = false;
		}
	}

	async function setPassword(e: SubmitEvent) {
		e.preventDefault();
		error = passwordProblem(pw, username) || (pw !== pw2 ? 'The two passwords don’t match.' : '');
		if (error || !key) return;
		busy = true;
		try {
			newCode = await recoverFinish(ticket, key, pw);
			pw = pw2 = '';
			step = 'newcode';
		} catch (err) {
			error = (err as Error).message;
		} finally {
			busy = false;
		}
	}
</script>

<main class="page narrow">
	<Brand />
	{#if step === 'code'}
		<form class="card" onsubmit={checkCode}>
			<h1>Use your recovery code</h1>
			<p class="muted">Enter the code you saved when you set up your account. You’ll choose a new password next.</p>
			<label class="field" for="username"
				>Username
				<input id="username" bind:value={username} autocomplete="username" autocapitalize="none" spellcheck="false" required />
			</label>
			<label class="field" for="rc"
				>Recovery code
				<input id="rc" bind:value={codeInput} autocomplete="off" autocapitalize="characters" spellcheck="false" placeholder="XXXX-XXXX-XXXX-XXXX-XXXX-XXXX-XXXX-XXXX" required />
			</label>
			{#if error}<p class="error" role="alert">{error}</p>{/if}
			<button class="btn primary" disabled={busy}>{busy ? 'Checking…' : 'Continue'}</button>
			<p class="muted small">Lost the code too? Your admin can reset your password, but pages written before the reset stay locked until you find the code.</p>
			<a class="small" href="/login">Back to sign in</a>
		</form>
	{:else if step === 'password'}
		<form class="card" onsubmit={setPassword}>
			<h1>Choose a new password</h1>
			<label class="field" for="pw"
				>New password
				<input id="pw" type="password" bind:value={pw} autocomplete="new-password" required />
				<span class="hint">At least 10 characters.</span>
			</label>
			<label class="field" for="pw2"
				>Type it again
				<input id="pw2" type="password" bind:value={pw2} autocomplete="new-password" required />
			</label>
			{#if error}<p class="error" role="alert">{error}</p>{/if}
			<button class="btn primary" disabled={busy}>{busy ? 'Saving…' : 'Save new password'}</button>
		</form>
	{:else}
		<div class="notice">Your password is changed. Your old recovery code no longer works. Here’s your new one.</div>
		<RecoveryCodeStep code={newCode} confirmLabel="I saved it. Open my journal" {busy} {error} onconfirm={() => key && openVault(key)} />
	{/if}
</main>
