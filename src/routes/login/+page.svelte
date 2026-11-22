<!-- SPDX-License-Identifier: AGPL-3.0-or-later -->
<script lang="ts">
	import { onMount } from 'svelte';
	import { page } from '$app/state';
	import { ApiError } from '$lib/client/api';
	import { finishPassword, me, passkeySignIn, preparePassword, signOut, unlockWithPassword, type Me, type PendingSignIn } from '$lib/client/auth';
	import { openVault } from '$lib/client/session';
	import { vault } from '$lib/client/vault.svelte';
	import { passkeysSupported } from '$lib/client/webauthn';
	import Brand from '$lib/components/Brand.svelte';

	let session = $state<Me | null>(null);
	let ready = $state(false);
	let username = $state('');
	let password = $state('');
	let code = $state('');
	let pending = $state<PendingSignIn | null>(null);
	let busy = $state(false);
	let error = $state('');
	let notice = $state('');
	let canPasskey = $state(false);
	const next = page.url.searchParams.get('next');
	const locked = page.url.searchParams.has('locked');

	onMount(async () => {
		canPasskey = passkeysSupported();
		try {
			session = await me();
		} catch {
			error = 'Can’t reach the Tideline server. Check you’re on your home network or VPN.';
		}
		ready = true;
	});

	function explain(err: unknown): string {
		if ((err as Error).name === 'OperationError') return 'Couldn’t unlock your journal with that password.';
		if ((err as Error).name === 'NotAllowedError') return 'The passkey request was cancelled or timed out.';
		return (err as Error).message || 'Something went wrong. Try again.';
	}

	async function submit(e: SubmitEvent) {
		e.preventDefault();
		busy = true;
		error = '';
		try {
			let key: CryptoKey;
			if (session) key = await unlockWithPassword(session, password);
			else {
				pending ??= await preparePassword(username.trim().toLowerCase(), password);
				key = await finishPassword(pending, code || undefined);
			}
			password = code = '';
			pending = null;
			await openVault(key, next);
		} catch (err) {
			if (err instanceof ApiError && (err.code === 'code-needed' || err.code === 'code-wrong')) {
				error = err.code === 'code-wrong' ? err.message : '';
				code = '';
				queueMicrotask(() => document.getElementById('code')?.focus());
			} else {
				pending = null;
				error = explain(err);
			}
			busy = false;
		}
	}

	async function withPasskey() {
		busy = true;
		error = notice = '';
		try {
			const key = await passkeySignIn();
			if (key) return await openVault(key, next);
			// Signed in, but this passkey can't unlock the journal here. Ask for the password.
			session = await me();
			notice = 'Your passkey signed you in, but it can’t unlock your journal on this device. Enter your password to finish.';
		} catch (err) {
			error = explain(err);
		}
		busy = false;
	}

	async function switchUser() {
		await signOut();
		vault.forget();
		session = null;
		pending = null;
	}
</script>

<main class="page narrow">
	<Brand />
	{#if ready}
		<form class="card" onsubmit={submit}>
			{#if session}
				<h1>Unlock your journal</h1>
				<p class="muted">
					{locked ? 'Tideline locked itself to keep your journal private.' : 'Unlock to open your journal.'} Signed in as <b>{session.user.displayName}</b>.
				</p>
			{:else}
				<h1>Sign in</h1>
			{/if}

			{#if canPasskey && !pending && (!session || session.passkeys > 0)}
				<button class="btn primary" type="button" onclick={withPasskey} disabled={busy}>
					<svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true"
						><circle cx="6" cy="5" r="3" stroke="currentColor" stroke-width="1.6" fill="none" /><path
							d="M1.5 14c0-2.6 2-4.5 4.5-4.5 1 0 1.8.2 2.5.7M11.5 8.5v6M11.5 11h2.5M11.5 13h1.8"
							stroke="currentColor"
							stroke-width="1.6"
							fill="none"
							stroke-linecap="round"
						/></svg
					>
					{session ? 'Unlock with passkey' : 'Sign in with passkey'}
				</button>
				<div class="or">or use your password</div>
			{/if}
			{#if notice}<p class="notice" role="status">{notice}</p>{/if}

			{#if pending}
				<p>Enter the 6-digit code from your authenticator app.</p>
				<label class="field" for="code"
					>Code
					<input id="code" bind:value={code} inputmode="numeric" autocomplete="one-time-code" maxlength="8" required />
				</label>
			{:else}
				{#if !session}
					<label class="field" for="username"
						>Username
						<input id="username" bind:value={username} autocomplete="username webauthn" autocapitalize="none" spellcheck="false" required />
					</label>
				{/if}
				<label class="field" for="password"
					>Password
					<input id="password" type="password" bind:value={password} autocomplete="current-password" required />
				</label>
			{/if}
			{#if error}<p class="error" role="alert">{error}</p>{/if}
			<button class="btn" class:primary={!canPasskey || !!pending || (!!session && session.passkeys === 0)} type="submit" disabled={busy}>
				{busy ? 'Working…' : pending ? 'Continue' : session ? 'Unlock with password' : 'Sign in with password'}
			</button>
			<div class="row spread small">
				{#if pending}
					<button class="btn small" type="button" onclick={() => ((pending = null), (error = ''))}>Back</button>
				{:else}
					<a href="/recover">Forgot your password?</a>
				{/if}
				{#if session}<button class="btn small" type="button" onclick={switchUser}>Sign out</button>{/if}
			</div>
		</form>
		<p class="muted small">Your password and passkeys unlock your journal on this device. Neither is sent to the server.</p>
	{/if}
</main>

<style>
	.or {
		display: flex;
		align-items: center;
		gap: 10px;
		color: var(--muted);
		font-size: 0.82rem;
	}
	.or::before,
	.or::after {
		content: '';
		flex: 1;
		height: 1px;
		background: var(--line);
	}
</style>
