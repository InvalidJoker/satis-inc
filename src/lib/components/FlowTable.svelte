<script lang="ts">
	import ItemLabel from './ItemLabel.svelte';
	import { fmt } from '#lib/data/items.ts';
	import { isLiquid } from '#lib/data/game/index.ts';
	import type { Flow } from '#lib/production/plan.ts';

	let { flows }: { flows: Flow[] } = $props();
	const rate = (item: string, n: number) => `${fmt(n)}${isLiquid(item) ? ' m³' : ''}/min`;
</script>

<div class="panel">
	<header>
		<h2>Belts and pipes</h2>
		<span class="muted">smallest tier that fits each flow</span>
	</header>
	<div class="table-wrap">
		<table>
			<thead>
				<tr><th>Flow</th><th>Item</th><th class="r">Rate</th><th>Transport</th></tr>
			</thead>
			<tbody>
				{#each flows as f, i (i)}
					<tr>
						<td>{f.label}</td>
						<td><ItemLabel item={f.item} /></td>
						<td class="r num">{rate(f.item, f.rate)}</td>
						<td class="nowrap">
							<span class="badge {f.kind === 'pipe' ? 'pipe' : 'planned'}">{f.kind} {f.tier}</span>
							{#if f.lines > 1}<span class="warn"> × {f.lines} lines</span>{/if}
						</td>
					</tr>
				{/each}
			</tbody>
		</table>
	</div>
</div>

<style>
	.nowrap {
		white-space: nowrap;
	}
	.table-wrap {
		overflow-x: auto;
	}
	:global(.badge.pipe) {
		color: var(--fluid);
	}
</style>
