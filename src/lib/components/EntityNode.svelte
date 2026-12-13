<script lang="ts" module>
	import type { EntityKind } from '#lib/domain.ts';
	import type { BalanceState, ItemBalance } from '#lib/factory-calc.ts';

	export interface EntityNodeData extends Record<string, unknown> {
		kind: EntityKind;
		name: string;
		status: string | null;
		summary: string;
		powerMw: number;
		usesMw: number;
		balance: ItemBalance[];
		state: BalanceState;
		focused: boolean;
	}
</script>

<script lang="ts">
	import { Handle, Position, type NodeProps } from '@xyflow/svelte';
	import { Factory, Radiation, Zap } from '@lucide/svelte';
	import { fmt, fmtRate } from '#lib/data/items.ts';
	import { KIND_LABEL } from '#lib/entities.ts';
	import { itemState } from '#lib/factory-calc.ts';

	let { data, selected }: NodeProps & { data: EntityNodeData } = $props();

	const ICON = { factory: Factory, power: Zap, nuclear: Radiation };
	let Icon = $derived(ICON[data.kind]);

	let outs = $derived(data.balance.filter((b) => b.produced > 0));
	let ins = $derived(data.balance.filter((b) => b.needed > 0));
</script>

<div class="node {data.state} {data.kind}" class:selected class:focused={data.focused}>
	<Handle type="target" position={Position.Left} />
	<div class="head">
		<Icon size={15} class="kind" />
		<strong>{data.name}</strong>
		{#if data.status}<span class="dot {data.status}" title={data.status}></span>{/if}
	</div>
	<div class="loc">{KIND_LABEL[data.kind]}{data.summary ? ` · ${data.summary}` : ''}</div>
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
	{#if data.powerMw || data.usesMw}
		<div class="power">
			{#if data.powerMw}<span class="gen">+{fmt(data.powerMw, 0)} MW</span>{/if}
			{#if data.usesMw}<span>-{fmt(data.usesMw, 1)} MW</span>{/if}
		</div>
	{/if}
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
	.node.power {
		border-top-color: var(--fluid);
	}
	.node.nuclear {
		border-top-color: var(--nuke);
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
	.head :global(.kind) {
		color: var(--orange);
		flex-shrink: 0;
	}
	.gen {
		color: var(--good);
		margin-right: 8px;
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
