<!-- SPDX-License-Identifier: AGPL-3.0-or-later -->
<script lang="ts">
	import '../app.css';
	import { vault } from '$lib/client/vault.svelte';

	let { children } = $props();

	const touch = () => vault.touch();
</script>

<svelte:window onpointerdown={touch} onkeydown={touch} onscroll={touch} />
<svelte:document onvisibilitychange={() => vault.visibility(document.hidden)} />

{@render children()}
