<!-- SPDX-License-Identifier: AGPL-3.0-or-later -->
<script lang="ts">
	import { onMount } from 'svelte';
	import { goto } from '$app/navigation';
	import { api } from '$lib/client/api';
	import { vault } from '$lib/client/vault.svelte';
	import { localDay } from '$lib/day';

	let error = $state('');

	onMount(async () => {
		try {
			const s = await api<{ setupNeeded: boolean; signedIn: boolean }>('/api/status');
			if (s.setupNeeded) return goto('/setup', { replaceState: true });
			if (vault.unlocked) return goto(`/day/${localDay()}`, { replaceState: true });
			return goto('/login', { replaceState: true });
		} catch {
			error = 'Can’t reach the Tideline server. Check you’re on your home network or VPN, then reload.';
		}
	});
</script>

<main class="page narrow">
	{#if error}<p class="error">{error}</p>{:else}<p class="muted">Opening Tideline…</p>{/if}
</main>
