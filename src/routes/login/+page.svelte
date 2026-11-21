<!-- SPDX-License-Identifier: AGPL-3.0-or-later -->
<script lang="ts">
	import { onMount } from 'svelte';
	import { page } from '$app/state';
	import { me, signIn, signOut, unlockWithPassword, type Me } from '$lib/client/auth';
	import { openVault } from '$lib/client/session';
	import { vault } from '$lib/client/vault.svelte';
	import Brand from '$lib/components/Brand.svelte';

	let session = $state<Me | null>(null);
	let ready = $state(false);
	let username = $state('');
	let password = $state('');
	let busy = $state(false);
	let error = $state('');
	const next = page.url.searchParams.get('next');
	const locked = page.url.searchParams.has('locked');

	onMount(async () => {
		try {
			session = await me();
		} catch {
			error = 'Can’t reach the Tideline server. Check you’re on your home network or VPN.';
		}
		ready = true;
	});

	async function submit(e: SubmitEvent) {
		e.preventDefault();
		busy = true;
		error = '';
		try {
			const key = session ? await unlockWithPassword(session, password) : await signIn(username.trim().toLowerCase(), password);
			password = '';
			await openVault(key, next);
		} catch (err) {
			error = (err as Error).message || 'Couldn’t unlock. Check your password and try again.';
			if ((err as Error).name === 'OperationError') error = 'Couldn’t unlock your journal with that password.';
			busy = false;
		}
	}

	async function switchUser() {
		await signOut();
		vault.forget();
		session = null;
	}
</script>

<main class="page narrow">
	<Brand />
	{#if ready}
		<form class="card" onsubmit={submit}>
			{#if session}
				<h1>Unlock your journal</h1>
				<p class="muted">{locked ? 'Tideline locked itself to keep your journal private.' : 'Enter your password to open your journal.'} Signed in as <b>{session.user.displayName}</b>.</p>
			{:else}
				<h1>Sign in</h1>
				<label class="field" for="username"
					>Username
					<input id="username" bind:value={username} autocomplete="username" autocapitalize="none" spellcheck="false" required />
				</label>
			{/if}
			<label class="field" for="password"
				>Password
				<input id="password" type="password" bind:value={password} autocomplete="current-password" required />
			</label>
			{#if error}<p class="error" role="alert">{error}</p>{/if}
			<button class="btn primary" type="submit" disabled={busy}>{busy ? 'Unlocking…' : session ? 'Unlock' : 'Sign in'}</button>
			<div class="row spread small">
				<a href="/recover">Forgot your password?</a>
				{#if session}<button class="btn small" type="button" onclick={switchUser}>Sign out</button>{/if}
			</div>
		</form>
		<p class="muted small">Your password unlocks your journal on this device. It’s never sent to the server.</p>
	{/if}
</main>
