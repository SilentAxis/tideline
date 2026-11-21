<!-- SPDX-License-Identifier: AGPL-3.0-or-later -->
<!-- Stacked column chart: thin columns, 2px gaps, rounded tops, hover/tap tooltip, legend and a table view. -->
<script lang="ts">
	interface Series {
		name: string;
		color: string;
	}
	interface Row {
		label: string;
		values: number[];
	}
	interface Props {
		title: string;
		series: Series[];
		rows: Row[];
		percent?: boolean;
	}
	let { title, series, rows, percent = false }: Props = $props();

	const W = 360,
		H = 150,
		L = 30,
		B = 20,
		T = 8;
	const slot = $derived((W - L) / Math.max(1, rows.length));
	const bw = $derived(Math.min(22, slot * 0.55));
	const totals = $derived(rows.map((r) => r.values.reduce((a, b) => a + b, 0)));
	const max = $derived(percent ? 100 : Math.max(10, Math.ceil(Math.max(0, ...totals) / 10) * 10));
	const ticks = $derived(percent ? [0, 50, 100] : [0, max / 2, max]);
	const y = (v: number) => T + (H - T - B) * (1 - v / max);
	const labelEvery = $derived(rows.length > 12 ? 4 : rows.length > 6 ? 2 : 1);

	interface Seg {
		color: string;
		x: number;
		top: number;
		h: number;
		last: boolean;
	}
	const cols = $derived(
		rows.map((r, i) => {
			const tot = totals[i];
			const cx = L + slot * i + slot / 2;
			const x = cx - bw / 2;
			const segs: Seg[] = [];
			if (tot > 0) {
				let acc = 0;
				const parts = r.values.map((v, j) => ({ v: percent ? (v / tot) * 100 : v, j })).filter((p) => p.v > 0);
				parts.forEach((p, k) => {
					const y0 = y(acc);
					const y1 = y(acc + p.v);
					acc += p.v;
					const h = Math.max(0, y0 - y1 - (k > 0 ? 2 : 0));
					segs.push({ color: series[p.j].color, x, top: y1, h, last: k === parts.length - 1 });
				});
			}
			return { cx, segs, empty: tot === 0 };
		})
	);

	function topPath(s: Seg): string {
		const r = Math.min(4, s.h);
		const bot = s.top + s.h;
		return `M${s.x},${bot}V${s.top + r}Q${s.x},${s.top} ${s.x + r},${s.top}H${s.x + bw - r}Q${s.x + bw},${s.top} ${s.x + bw},${s.top + r}V${bot}Z`;
	}

	let active = $state<number | null>(null);
	let box: HTMLElement;
	let tipLeft = $state(0);
	let tipEl = $state<HTMLDivElement | null>(null);

	function show(i: number) {
		active = i;
		queueMicrotask(() => {
			if (!box || !tipEl) return;
			const svg = box.querySelector('svg')!.getBoundingClientRect();
			const host = box.getBoundingClientRect();
			const px = (cols[i].cx / W) * svg.width + (svg.left - host.left);
			tipLeft = Math.min(Math.max(0, px - tipEl.offsetWidth / 2), host.width - tipEl.offsetWidth);
		});
	}
	const fmt = (i: number, j: number) => (percent ? (totals[i] ? `${Math.round((rows[i].values[j] / totals[i]) * 100)}%` : '–') : String(rows[i].values[j]));
</script>

<figure class="chart" bind:this={box}>
	<figcaption>{title}</figcaption>
	<div class="legend">
		{#each series as s (s.name)}<span><i style:background={s.color}></i>{s.name}</span>{/each}
	</div>
	<svg viewBox="0 0 {W} {H}" role="img" aria-label={title} onpointerleave={() => (active = null)}>
		{#each ticks as t (t)}
			<line x1={L} x2={W} y1={y(t)} y2={y(t)} class="grid" />
			<text x={L - 6} y={y(t)} text-anchor="end" dominant-baseline="central">{t}{percent ? '%' : ''}</text>
		{/each}
		{#each cols as c, i (i)}
			<g class="col" class:dim={active !== null && active !== i}>
				{#each c.segs as s, k (k)}
					{#if s.last}<path d={topPath(s)} style:fill={s.color} />{:else}<rect x={s.x} y={s.top} width={bw} height={s.h} style:fill={s.color} />{/if}
				{/each}
				<rect
					class="hit"
					x={L + slot * i}
					y={T}
					width={slot}
					height={H - T}
					role="button"
					tabindex="-1"
					aria-label="{rows[i].label}"
					onpointerenter={() => show(i)}
					onclick={() => show(i)}
					onkeydown={() => show(i)}
				/>
			</g>
			{#if i % labelEvery === 0}<text x={c.cx} y={H - 5} text-anchor="middle">{rows[i].label}</text>{/if}
		{/each}
	</svg>
	{#if active !== null}
		<div class="tip" bind:this={tipEl} style:left="{tipLeft}px">
			<b>Week of {rows[active].label}</b>
			{#if cols[active].empty}<span>Nothing recorded.</span>{/if}
			{#each series as s, j (s.name)}
				{#if !cols[active].empty}<div><span><i style:background={s.color}></i>{s.name}</span><span>{fmt(active, j)}</span></div>{/if}
			{/each}
		</div>
	{/if}
	<details>
		<summary>Show as table</summary>
		<div class="tw">
			<table>
				<thead><tr><th>Week of</th>{#each series as s (s.name)}<th>{s.name}</th>{/each}</tr></thead>
				<tbody>
					{#each rows as r, i (i)}
						<tr><td>{r.label}</td>{#each series as s, j (s.name)}<td>{r.values[j]}</td>{/each}</tr>
					{/each}
				</tbody>
			</table>
		</div>
	</details>
</figure>

<style>
	.chart {
		position: relative;
		margin: 0;
		display: grid;
		gap: 6px;
	}
	figcaption {
		font-weight: 700;
		font-size: 0.95rem;
	}
	svg {
		width: 100%;
		height: auto;
		display: block;
		overflow: visible;
	}
	text {
		fill: var(--muted);
		font-size: 10px;
		font-family: var(--f-ui);
		font-variant-numeric: tabular-nums;
	}
	.grid {
		stroke: var(--grid);
		stroke-width: 1;
	}
	.hit {
		fill: transparent;
		cursor: pointer;
		outline: none;
	}
	.col {
		transition: opacity 0.12s;
	}
	.col.dim {
		opacity: 0.35;
	}
	.legend {
		display: flex;
		flex-wrap: wrap;
		gap: 4px 12px;
		font-size: 0.75rem;
		color: var(--muted);
	}
	.legend span {
		display: inline-flex;
		align-items: center;
		gap: 5px;
	}
	.legend i,
	.tip i {
		width: 9px;
		height: 9px;
		border-radius: 2px;
		display: inline-block;
	}
	.tip {
		position: absolute;
		top: 40px;
		pointer-events: none;
		background: var(--surface);
		border: 1px solid var(--line);
		border-radius: 8px;
		padding: 8px 10px;
		font-size: 0.75rem;
		box-shadow: 0 6px 18px -8px rgb(0 0 0 / 0.35);
		display: grid;
		gap: 3px;
		min-width: 140px;
		z-index: 2;
	}
	.tip div {
		display: flex;
		justify-content: space-between;
		gap: 12px;
		font-variant-numeric: tabular-nums;
	}
	.tip i {
		margin-right: 5px;
	}
	details {
		font-size: 0.78rem;
		color: var(--muted);
	}
	summary {
		cursor: pointer;
	}
	.tw {
		overflow-x: auto;
	}
	table {
		border-collapse: collapse;
		width: 100%;
		margin-top: 4px;
		font-variant-numeric: tabular-nums;
	}
	th,
	td {
		border-bottom: 1px solid var(--line);
		padding: 3px 5px;
		text-align: right;
		white-space: nowrap;
	}
	th:first-child,
	td:first-child {
		text-align: left;
	}
</style>
