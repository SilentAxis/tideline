<!-- SPDX-License-Identifier: AGPL-3.0-or-later -->
<script lang="ts">
	import type { Feeling } from '$lib/day';
	import { coreOf } from '$lib/wheel';

	let { feeling, onremove }: { feeling: Feeling; onremove?: () => void } = $props();
	const core = $derived(coreOf(feeling));
</script>

<span class="chip" title={feeling.path.join(' › ')}>
	<span class="dot" style:background="var(--{core ?? 'line'})"></span>{feeling.word}
	{#if onremove}<button type="button" aria-label="Remove {feeling.word}" onclick={onremove}>×</button>{/if}
</span>
