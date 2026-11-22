<!-- SPDX-License-Identifier: AGPL-3.0-or-later -->
<script lang="ts">
	import '../app.css';
	import { beforeNavigate } from '$app/navigation';
	import { updated } from '$app/state';
	import { vault } from '$lib/client/vault.svelte';

	let { children } = $props();

	const touch = () => vault.touch();
	let reloading = $state(false);

	/** Save anything unsaved, then load the new version at `href`. The journal locks, since keys live only in this tab. */
	async function reloadTo(href: string) {
		if (reloading) return;
		reloading = true;
		for (const f of vault.flushers) {
			try {
				await f();
			} catch {
				/* the page shows its own save errors; don't lose the update over one */
			}
		}
		location.href = href;
	}

	// A newer Tideline was deployed: switch to it on the next move between pages.
	beforeNavigate(({ to, willUnload, cancel }) => {
		if (!updated.current || willUnload || !to?.url || to.url.origin !== location.origin) return;
		cancel();
		void reloadTo(to.url.href);
	});
</script>

<svelte:window onpointerdown={touch} onkeydown={touch} onscroll={touch} />
<svelte:document onvisibilitychange={() => vault.visibility(document.hidden)} />

{#if updated.current}
	<div class="update" role="status">
		<span>A new version of Tideline is ready.{vault.key ? ' Your writing is saved first, then you unlock again.' : ''}</span>
		<button class="btn small primary" disabled={reloading} onclick={() => reloadTo(location.href)}>{reloading ? 'Updating…' : 'Update now'}</button>
	</div>
{/if}

{@render children()}

<style>
	.update {
		position: sticky;
		top: 0;
		z-index: 50;
		display: flex;
		flex-wrap: wrap;
		gap: 8px 12px;
		align-items: center;
		justify-content: center;
		padding: 8px 16px;
		background: var(--accent-soft);
		border-bottom: 1px solid var(--line);
		font-size: 0.85rem;
	}
</style>
