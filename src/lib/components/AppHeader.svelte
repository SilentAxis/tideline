<!-- SPDX-License-Identifier: AGPL-3.0-or-later -->
<script lang="ts">
	import { page } from '$app/state';
	import { vault } from '$lib/client/vault.svelte';
	import { localDay, weekStart } from '$lib/day';
	import Brand from './Brand.svelte';

	const path = $derived(page.url.pathname);
</script>

<header>
	<a class="home" href="/day/{localDay()}" aria-label="Today's page"><Brand /></a>
	<nav aria-label="Main">
		<a href="/day/{localDay()}" aria-current={path.startsWith('/day') ? 'page' : undefined}>Today</a>
		<a href="/week/{weekStart(localDay())}" aria-current={path.startsWith('/week') ? 'page' : undefined}>Week</a>
		<a href="/trends" aria-current={path === '/trends' ? 'page' : undefined}>Trends</a>
		<a href="/settings" aria-current={path === '/settings' ? 'page' : undefined}>Settings</a>
		{#if vault.user?.role === 'admin'}
			<a href="/admin" aria-current={path === '/admin' ? 'page' : undefined}>Admin</a>
		{/if}
		<button class="btn small" onclick={() => vault.lockNow()}>
			<svg width="12" height="12" viewBox="0 0 12 12" aria-hidden="true"
				><rect x="2" y="5" width="8" height="6" rx="1.5" fill="currentColor" /><path
					d="M4 5V3.6a2 2 0 0 1 4 0V5"
					stroke="currentColor"
					stroke-width="1.4"
					fill="none"
				/></svg
			>
			Lock
		</button>
	</nav>
</header>

<style>
	header {
		display: flex;
		justify-content: space-between;
		align-items: center;
		gap: 12px;
		flex-wrap: wrap;
	}
	.home {
		color: var(--fg);
		text-decoration: none;
	}
	nav {
		display: flex;
		align-items: center;
		gap: 14px;
		flex-wrap: wrap;
		font-weight: 600;
		font-size: 0.92rem;
	}
	nav a {
		color: var(--muted);
		text-decoration: none;
	}
	nav a[aria-current='page'] {
		color: var(--fg);
		text-decoration: underline;
		text-underline-offset: 4px;
	}
</style>
