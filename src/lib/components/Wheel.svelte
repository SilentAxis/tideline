<!-- SPDX-License-Identifier: AGPL-3.0-or-later -->
<script lang="ts">
	import type { Feeling } from '$lib/day';
	import { feelingKey, WHEEL } from '$lib/wheel';

	interface Props {
		selected: Feeling[];
		ontoggle: (f: Feeling) => void;
		onhover?: (path: string[] | null) => void;
	}
	let { selected, ontoggle, onhover }: Props = $props();

	const R = [44, 98, 168, 258];
	const leaves = WHEEL.reduce((n, c) => n + c.groups.reduce((m, g) => m + g.words.length, 0), 0);
	const STEP = 360 / leaves;

	interface Wedge {
		key: string;
		level: 0 | 1 | 2;
		core: string;
		word: string;
		path: string[];
		d: string;
		tx: number;
		ty: number;
		rot: number;
	}

	const pt = (r: number, a: number) => {
		const t = (a * Math.PI) / 180;
		return [r * Math.cos(t), r * Math.sin(t)];
	};
	const norm = (a: number) => ((((a + 180) % 360) + 360) % 360) - 180;
	function sector(r0: number, r1: number, a0: number, a1: number): string {
		const [x0, y0] = pt(r1, a0),
			[x1, y1] = pt(r1, a1),
			[x2, y2] = pt(r0, a1),
			[x3, y3] = pt(r0, a0);
		const big = a1 - a0 > 180 ? 1 : 0;
		return `M${x0},${y0}A${r1},${r1} 0 ${big} 1 ${x1},${y1}L${x2},${y2}A${r0},${r0} 0 ${big} 0 ${x3},${y3}Z`;
	}
	function wedge(level: 0 | 1 | 2, a0: number, a1: number, core: string, path: string[]): Wedge {
		const m = norm((a0 + a1) / 2);
		const [tx, ty] = pt((R[level] + R[level + 1]) / 2, m);
		const rot = level === 0 ? (m > 0 && m < 180 ? m - 90 : m + 90) : m > -90 && m <= 90 ? m : m + 180;
		return { key: path.join(' › '), level, core, word: path[path.length - 1], path, d: sector(R[level], R[level + 1], a0, a1), tx, ty, rot };
	}

	// Lay out clockwise from 12 o'clock.
	const wedges: Wedge[] = [];
	let a = -90;
	for (const c of WHEEL) {
		const c0 = a;
		for (const g of c.groups) {
			const g0 = a;
			for (const w of g.words) {
				wedges.push(wedge(2, a, a + STEP, c.id, [c.word, g.word, w]));
				a += STEP;
			}
			wedges.push(wedge(1, g0, a, c.id, [c.word, g.word]));
		}
		wedges.push(wedge(0, c0, a, c.id, [c.word]));
	}

	const picked = $derived(new Set(selected.map(feelingKey)));
	const mix = [100, 62, 32];

	function key(e: KeyboardEvent, w: Wedge) {
		if (e.key === 'Enter' || e.key === ' ') {
			e.preventDefault();
			ontoggle({ word: w.word, path: w.path });
		}
	}
</script>

<svg class="wheel" viewBox="-262 -262 524 524" role="group" aria-label="Feelings wheel. Core feelings in the middle, more exact words outwards.">
	{#each wedges as w (w.key)}
		<g
			class="lv{w.level}"
			class:sel={picked.has(w.key)}
			role="button"
			tabindex="0"
			aria-pressed={picked.has(w.key)}
			aria-label={w.path.join(', ')}
			onclick={() => ontoggle({ word: w.word, path: w.path })}
			onkeydown={(e) => key(e, w)}
			onpointerenter={() => onhover?.(w.path)}
			onpointerleave={() => onhover?.(null)}
			onfocus={() => onhover?.(w.path)}
		>
			<path d={w.d} style:fill="color-mix(in oklab, var(--{w.core}) {mix[w.level]}%, var(--surface))" />
			<text x={w.tx} y={w.ty} transform="rotate({w.rot} {w.tx} {w.ty})">{w.level === 0 ? w.word.toUpperCase() : w.word}</text>
		</g>
	{/each}
	<circle r={R[0] - 1} class="hub" />
	<text class="hubtext" x="0" y="0">{selected.length ? `${selected.length} picked` : 'Pick'}</text>
</svg>

<style>
	.wheel {
		width: 100%;
		max-width: 460px;
		height: auto;
		display: block;
		margin: 0 auto;
		touch-action: manipulation;
		user-select: none;
	}
	path {
		stroke: var(--surface);
		stroke-width: 1;
		cursor: pointer;
	}
	g:hover path,
	g:focus-visible path {
		filter: brightness(1.08) saturate(1.15);
	}
	g:focus-visible {
		outline: none;
	}
	g:focus-visible path {
		stroke: var(--accent);
		stroke-width: 2.5;
	}
	g.sel path {
		stroke: var(--fg);
		stroke-width: 2.4;
	}
	text {
		pointer-events: none;
		fill: var(--fg);
		text-anchor: middle;
		dominant-baseline: central;
		font-family: var(--f-ui);
	}
	.lv0 text {
		fill: var(--core-ink);
		font-weight: 800;
		font-size: 11px;
		letter-spacing: 0.06em;
	}
	.lv1 text {
		font-size: 8.8px;
		font-weight: 700;
	}
	.lv2 text {
		font-size: 8.2px;
		font-weight: 500;
	}
	g.sel text {
		font-weight: 800;
	}
	.hub {
		fill: var(--surface-2);
		stroke: var(--line);
	}
	.hubtext {
		font-size: 10px;
		font-weight: 700;
		fill: var(--muted);
	}
</style>
