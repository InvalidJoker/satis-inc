<script lang="ts" module>
	import type { BalanceState, ItemBalance } from '#lib/factory-calc.ts';

	export interface FactoryNodeData extends Record<string, unknown> {
		name: string;
		status: string;
		location: string;
		powerMw: number;
		balance: ItemBalance[];
		state: BalanceState;
		focused: boolean;
	}
</script>

<script lang="ts">
	import { Handle, Position, type NodeProps } from '@xyflow/svelte';
	import { fmtRate } from '#lib/data/items.ts';
	import { itemState } from '#lib/factory-calc.ts';

	let { id, data, selected }: NodeProps & { data: FactoryNodeData } = $props();

	let outs = $derived(data.balance.filter((b) => b.produced > 0));
	let ins = $derived(data.balance.filter((b) => b.needed > 0));
</script>

<div class="node {data.state}" class:selected class:focused={data.focused}>
	<Handle type="target" position={Position.Left} />
	<div class="head">
		<span class="dot {data.status}"></span>
		<strong>{data.name}</strong>
		<a class="open nodrag" href="/factories/{id}" title="Open factory">↗</a>
	</div>
	{#if data.location}<div class="loc">{data.location}</div>{/if}
	<div class="cols">
		<div>
			<div class="label">In</div>
			{#each ins as b (b.item)}
				<div
					class="it"
					class:bad={itemState(b) === 'deficit'}
					title="received {b.received} / needed {b.needed}"
				>
					{b.item} <span>{fmtRate(b.item, b.needed)}</span>
				</div>
			{:else}<div class="it muted">-</div>{/each}
		</div>
		<div>
			<div class="label">Out</div>
			{#each outs as b (b.item)}
				<div
					class="it"
					class:warn={b.shipped > b.produced + 1e-6}
					title="shipped {b.shipped} / produced {b.produced}"
				>
					{b.item} <span>{fmtRate(b.item, b.produced)}</span>
				</div>
			{:else}<div class="it muted">-</div>{/each}
		</div>
	</div>
	{#if data.powerMw}<div class="power">⚡ {data.powerMw} MW</div>{/if}
	<Handle type="source" position={Position.Right} />
</div>

<style>
	.node {
		min-width: 240px;
		max-width: 320px;
		background: var(--panel);
		border: 1px solid var(--line);
		border-top: 3px solid var(--orange);
		color: var(--text);
		font-size: 12px;
		box-shadow: 0 6px 18px rgba(0, 0, 0, 0.45);
	}
	.node.deficit {
		border-top-color: var(--bad);
	}
	.node.overbooked {
		border-top-color: var(--warn);
	}
	.node.selected,
	.node.focused {
		outline: 2px solid var(--orange);
		outline-offset: 2px;
	}
	.head {
		display: flex;
		align-items: center;
		gap: 6px;
		padding: 6px 8px 2px;
		font-family: var(--font-head);
		text-transform: uppercase;
		letter-spacing: 0.06em;
		font-size: 15px;
	}
	.head strong {
		flex: 1;
	}
	.open {
		color: var(--muted);
		font-size: 14px;
	}
	.open:hover {
		color: var(--orange);
		text-decoration: none;
	}
	.loc {
		padding: 0 8px 4px;
		color: var(--muted);
		font-size: 11px;
	}
	.dot {
		width: 8px;
		height: 8px;
		border-radius: 50%;
		background: var(--muted);
	}
	.dot.online {
		background: var(--good);
	}
	.dot.building {
		background: var(--warn);
	}
	.dot.offline {
		background: var(--bad);
	}
	.cols {
		display: grid;
		grid-template-columns: 1fr 1fr;
		border-top: 1px solid var(--line);
	}
	.cols > div {
		padding: 4px 8px 6px;
	}
	.cols > div + div {
		border-left: 1px solid var(--line);
	}
	.label {
		font-family: var(--font-head);
		text-transform: uppercase;
		letter-spacing: 0.12em;
		color: var(--orange);
		font-size: 10px;
	}
	.it {
		line-height: 1.45;
	}
	.it span {
		color: var(--muted);
		font-family: var(--font-mono);
		font-size: 10px;
	}
	.it.bad,
	.it.bad span {
		color: var(--bad);
	}
	.it.warn,
	.it.warn span {
		color: var(--warn);
	}
	.power {
		border-top: 1px solid var(--line);
		padding: 3px 8px;
		color: var(--muted);
		font-family: var(--font-mono);
		font-size: 10px;
	}
	:global(.svelte-flow .svelte-flow__handle) {
		width: 12px;
		height: 12px;
		background: var(--orange);
		border: 2px solid #1b1307;
		border-radius: 2px;
	}
</style>
