<!-- SPDX-License-Identifier: AGPL-3.0-or-later -->
<script lang="ts">
	import { onMount } from 'svelte';
	import { goto } from '$app/navigation';
	import { api } from '$lib/client/api';
	import { requireUnlocked } from '$lib/client/session';
	import { vault } from '$lib/client/vault.svelte';
	import AppHeader from '$lib/components/AppHeader.svelte';

	interface Member {
		id: number;
		username: string;
		displayName: string;
		role: string;
		disabled: boolean;
		createdAt: string;
	}
	interface Invite {
		id: number;
		createdAt: string;
		expiresAt: string;
		createdBy: string;
	}

	let members = $state<Member[]>([]);
	let invites = $state<Invite[]>([]);
	let newInvite = $state<{ url: string; expiresAt: string } | null>(null);
	let copyMsg = $state('');
	let error = $state('');
	let resetFor = $state<Member | null>(null);
	let resetLink = $state<{ name: string; url: string; expiresAt: string } | null>(null);
	let resetCopy = $state('');

	async function doReset() {
		if (!resetFor) return;
		error = resetCopy = '';
		try {
			const r = await api<{ url: string; expiresAt: string }>(`/api/admin/users/${resetFor.id}/reset`, 'POST', {});
			resetLink = { name: resetFor.displayName, ...r };
			resetFor = null;
		} catch (e) {
			error = (e as Error).message;
		}
	}

	async function copyReset() {
		if (!resetLink) return;
		try {
			await navigator.clipboard.writeText(resetLink.url);
			resetCopy = 'Copied.';
		} catch {
			resetCopy = 'Select the link and copy it.';
		}
	}

	const when = (iso: string) => new Date(iso).toLocaleString([], { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });

	async function refresh() {
		try {
			members = (await api<{ users: Member[] }>('/api/admin/users')).users;
			invites = (await api<{ invites: Invite[] }>('/api/invites')).invites;
		} catch (e) {
			error = (e as Error).message;
		}
	}

	onMount(() => {
		if (!requireUnlocked('/admin')) return;
		if (vault.user?.role !== 'admin') return goto('/settings');
		void refresh();
	});

	async function invite() {
		error = copyMsg = '';
		try {
			newInvite = await api<{ url: string; expiresAt: string }>('/api/invites', 'POST', {});
			await refresh();
		} catch (e) {
			error = (e as Error).message;
		}
	}

	async function copy() {
		if (!newInvite) return;
		try {
			await navigator.clipboard.writeText(newInvite.url);
			copyMsg = 'Copied.';
		} catch {
			copyMsg = 'Select the link and copy it.';
		}
	}

	async function revoke(id: number) {
		await api(`/api/invites/${id}`, 'DELETE');
		await refresh();
	}

	async function toggle(m: Member) {
		error = '';
		try {
			await api(`/api/admin/users/${m.id}`, 'PATCH', { disabled: !m.disabled });
			await refresh();
		} catch (e) {
			error = (e as Error).message;
		}
	}
</script>

<main class="page">
	<AppHeader />
	<h1>Admin</h1>
	<div class="notice">You manage accounts here. You can’t read anyone’s journal, and nobody can read yours.</div>
	{#if error}<p class="error" role="alert">{error}</p>{/if}

	<section class="card">
		<div class="row spread">
			<h2>Invite someone</h2>
			<button class="btn primary small" onclick={invite}>Create invite link</button>
		</div>
		{#if newInvite}
			<p>Send this link to one person. It works once and expires {when(newInvite.expiresAt)}.</p>
			<div class="code small">{newInvite.url}</div>
			<div class="row">
				<button class="btn small" onclick={copy}>Copy link</button>
				{#if copyMsg}<span class="muted small">{copyMsg}</span>{/if}
			</div>
			<p class="muted small">This link is shown once. If you lose it, create a new one.</p>
		{/if}
		{#if invites.length}
			<h3 class="small muted">Waiting to be used</h3>
			<ul class="list">
				{#each invites as i (i.id)}
					<li><span>Created {when(i.createdAt)} by {i.createdBy} · expires {when(i.expiresAt)}</span><button class="btn small" onclick={() => revoke(i.id)}>Cancel</button></li>
				{/each}
			</ul>
		{/if}
	</section>

	<section class="card">
		<h2>Members</h2>
		<ul class="list">
			{#each members as m (m.id)}
				<li>
					<span>
						<b>{m.displayName}</b> <span class="muted">@{m.username}</span>
						{#if m.role === 'admin'}<span class="pill">Admin</span>{/if}
						{#if m.disabled}<span class="pill off">Disabled</span>{/if}
						<br /><span class="muted small">Joined {when(m.createdAt)}</span>
					</span>
					{#if m.id !== vault.user?.id}
						<span class="row">
							{#if !m.disabled}<button class="btn small" onclick={() => ((resetFor = m), (resetLink = null))}>Reset password</button>{/if}
							<button class="btn small" onclick={() => toggle(m)}>{m.disabled ? 'Enable' : 'Disable'}</button>
						</span>
					{/if}
				</li>
			{/each}
		</ul>
		<p class="muted small">Disabling signs the person out everywhere and keeps their journal untouched.</p>

		{#if resetFor}
			<div class="warning reset" role="alertdialog" aria-labelledby="reset-h">
				<b id="reset-h">Reset {resetFor.displayName}’s password?</b>
				<p>Only do this if {resetFor.displayName} has lost their password, every passkey and their recovery code. If they still have their recovery code, they can reset it themselves from “Forgot your password?”.</p>
				<p>
					{resetFor.displayName} gets a one-time link to choose a new password. <b>Pages written before the reset stay locked</b>, and you can’t unlock them.
					They come back only if {resetFor.displayName} finds their old recovery code. Their passkeys and authenticator app are removed too.
				</p>
				<div class="row">
					<button class="btn small primary" onclick={doReset}>Create reset link</button>
					<button class="btn small" onclick={() => (resetFor = null)}>Cancel</button>
				</div>
			</div>
		{/if}
		{#if resetLink}
			<div class="notice reset">
				<p>Give this link to <b>{resetLink.name}</b> in person or by message. It works once and expires {when(resetLink.expiresAt)}.</p>
				<div class="code small">{resetLink.url}</div>
				<div class="row">
					<button class="btn small" onclick={copyReset}>Copy link</button>
					{#if resetCopy}<span class="muted small">{resetCopy}</span>{/if}
				</div>
			</div>
		{/if}
	</section>
</main>

<style>
	h1 {
		font-size: 1.5rem;
	}
	h2 {
		font-size: 1.1rem;
	}
	.list {
		list-style: none;
		margin: 0;
		padding: 0;
		display: grid;
	}
	.list li {
		display: flex;
		justify-content: space-between;
		align-items: center;
		gap: 10px;
		padding: 10px 0;
		border-top: 1px solid var(--line);
	}
	.pill {
		font-size: 0.72rem;
		font-weight: 700;
		padding: 2px 8px;
		border-radius: 999px;
		background: var(--accent-soft);
		margin-left: 6px;
	}
	.reset {
		display: grid;
		gap: 8px;
	}
	.pill.off {
		background: var(--warn-soft);
		color: var(--warn);
	}
</style>
