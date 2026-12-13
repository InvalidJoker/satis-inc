<script lang="ts">
	import ItemLabel from './ItemLabel.svelte';
	import { fmt } from '#lib/data/items.ts';
	import { SLOOP_SLOTS, isLiquid, itemName, recipesFor } from '#lib/data/game/index.ts';
	import type { Solution } from '#lib/production/solver.ts';

	let {
		chain,
		externalLabel = 'external',
		onrecipe,
		onsloops
	}: {
		chain: Solution;
		externalLabel?: string;
		onrecipe: (item: string, recipeId: string) => void;
		onsloops: (recipeId: string, n: number) => void;
	} = $props();

	const rate = (item: string, n: number) => `${fmt(n)}${isLiquid(item) ? ' m³' : ''}/min`;

	let buildings = $derived.by(() => {
		const m = new Map<string, number>();
		for (const st of chain.steps) m.set(st.machineName, (m.get(st.machineName) ?? 0) + st.build);
		return [...m.entries()].sort((a, b) => b[1] - a[1]);
	});
	let total = $derived(buildings.reduce((t, [, n]) => t + n, 0));
</script>

<div class="panel">
	<header>
		<h2>Factories to build</h2>
		<span class="muted">full chain from raw resources, standalone</span>
	</header>
	{#if chain.unresolved.length}
		<div class="alert">
			No recipe for {chain.unresolved.map(itemName).join(', ')}. Gather these by hand or bring them
			in.
		</div>
	{/if}
	<div class="table-wrap">
		<table>
			<thead>
				<tr>
					<th>Recipe</th>
					<th>Machines</th>
					<th>Somersloops</th>
					<th>Inputs</th>
					<th class="r">Output</th>
					<th class="r">Power</th>
				</tr>
			</thead>
			<tbody>
				{#each chain.steps as st (st.recipe.id)}
					{@const main = st.outputs[0][0]}
					{@const options = recipesFor(main)}
					{@const slots = SLOOP_SLOTS[st.recipe.machine] ?? 0}
					<tr>
						<td>
							{#if options.length > 1}
								<select
									class="compact"
									value={st.recipe.id}
									onchange={(e) => onrecipe(main, e.currentTarget.value)}
								>
									{#each options as o (o.id)}<option value={o.id}>{o.name}</option>{/each}
								</select>
							{:else}
								{st.recipe.name}
							{/if}
							<div class="muted small">tier {st.depth}</div>
						</td>
						<td class="nowrap">
							<strong class="num">{st.build}×</strong>
							{st.machineName}
							<div class="muted small num">@ {fmt(st.clock, 2)}% ({fmt(st.machines, 2)})</div>
						</td>
						<td>
							{#if slots > 0}
								<select
									class="compact"
									value={st.sloops}
									onchange={(e) => onsloops(st.recipe.id, Number(e.currentTarget.value))}
								>
									{#each Array.from({ length: slots + 1 }, (_, i) => i) as n (n)}
										<option value={n}>
											{n} / {slots}{n ? ` · ×${fmt(1 + n / slots, 2)}` : ''}
										</option>
									{/each}
								</select>
							{:else}<span class="muted">-</span>{/if}
						</td>
						<td class="small">
							{#each st.inputs as [item, amount] (item)}
								<div>
									<ItemLabel {item} size={18} /> <span class="muted num">{rate(item, amount)}</span>
								</div>
							{/each}
						</td>
						<td class="r small">
							{#each st.outputs as [item, amount] (item)}
								<div>
									<ItemLabel {item} size={18} />
									<span class="num orange">{rate(item, amount)}</span>
								</div>
							{/each}
						</td>
						<td class="r num">{fmt(st.powerMw, 1)} MW</td>
					</tr>
				{/each}
			</tbody>
		</table>
	</div>
</div>

<div class="grid cols-3">
	<div class="panel">
		<header>
			<h2>Buildings</h2>
			<span class="muted">{total}</span>
		</header>
		<table>
			<tbody>
				{#each buildings as [name, n] (name)}
					<tr><td>{name}</td><td class="r num">{n}</td></tr>
				{/each}
			</tbody>
		</table>
	</div>
	<div class="panel">
		<header><h2>Raw resources</h2></header>
		<table>
			<tbody>
				{#each Object.entries(chain.raw) as [item, amount] (item)}
					<tr><td><ItemLabel {item} /></td><td class="r num">{rate(item, amount)}</td></tr>
				{/each}
				{#each Object.entries(chain.external) as [item, amount] (item)}
					<tr>
						<td><ItemLabel {item} /> <span class="muted small">({externalLabel})</span></td>
						<td class="r num">{rate(item, amount)}</td>
					</tr>
				{/each}
			</tbody>
		</table>
	</div>
	<div class="panel">
		<header><h2>Surplus byproducts</h2></header>
		<table>
			<tbody>
				{#each Object.entries(chain.surplus) as [item, amount] (item)}
					<tr><td><ItemLabel {item} /></td><td class="r num">{rate(item, amount)}</td></tr>
				{:else}
					<tr><td class="muted">None</td></tr>
				{/each}
			</tbody>
		</table>
	</div>
</div>

<style>
	.small {
		font-size: 0.82rem;
	}
	.nowrap {
		white-space: nowrap;
	}
	.table-wrap {
		overflow-x: auto;
	}
	select.compact {
		padding: 0.2rem 0.4rem;
		font-size: 0.85rem;
	}
</style>
