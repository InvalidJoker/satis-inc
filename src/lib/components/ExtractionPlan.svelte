<script lang="ts">
	import ItemLabel from './ItemLabel.svelte';
	import { fmt } from '#lib/data/items.ts';
	import { isLiquid } from '#lib/data/game/index.ts';
	import type { ChainSettings, Extraction } from '#lib/production/plan.ts';

	let {
		extraction,
		miner,
		minerClock,
		onchange,
		note = ''
	}: {
		extraction: Extraction[];
		miner: ChainSettings['miner'];
		minerClock: number;
		onchange: (miner: ChainSettings['miner'], clock: number) => void;
		note?: string;
	} = $props();

	const rate = (item: string, n: number) => `${fmt(n)}${isLiquid(item) ? ' m³' : ''}/min`;
</script>

<div class="panel">
	<header>
		<h2>Resource extraction</h2>
		<select
			class="compact"
			value={miner}
			onchange={(e) => onchange(e.currentTarget.value as ChainSettings['miner'], minerClock)}
		>
			<option value="miner-mk1">Miner Mk.1</option>
			<option value="miner-mk2">Miner Mk.2</option>
			<option value="miner-mk3">Miner Mk.3</option>
		</select>
		<label class="inline">
			Clock
			<input
				class="compact"
				type="number"
				min="1"
				max="250"
				value={minerClock}
				onchange={(e) => onchange(miner, Number(e.currentTarget.value) || 100)}
				style="width: 70px"
			/>%
		</label>
	</header>
	<table>
		<thead>
			<tr>
				<th>Resource</th>
				<th class="r">Needed</th>
				<th>Extractor</th>
				<th class="r">Impure</th>
				<th class="r">Normal</th>
				<th class="r">Pure</th>
				<th class="r">Power</th>
				<th></th>
			</tr>
		</thead>
		<tbody>
			{#each extraction as e (e.item)}
				<tr>
					<td><ItemLabel item={e.item} /></td>
					<td class="r num">{rate(e.item, e.rate)}</td>
					<td class="muted">{e.extractor}</td>
					<td class="r num" title="{fmt(e.perNode.impure)}/min each">{e.nodes.impure}</td>
					<td class="r num" title="{fmt(e.perNode.normal)}/min each">{e.nodes.normal}</td>
					<td class="r num" title="{fmt(e.perNode.pure)}/min each">{e.nodes.pure}</td>
					<td class="r num">{fmt(e.powerMw, 0)} MW</td>
					<td>
						{#if e.item !== 'Desc_Water_C'}<a href="/map?resource={e.item}" class="small">
								Map ↗
							</a>{/if}
					</td>
				</tr>
			{:else}
				<tr><td colspan="8" class="muted">Nothing to extract.</td></tr>
			{/each}
		</tbody>
	</table>
	<div class="body muted small">
		Each purity column shows how many nodes of that purity alone cover the demand. Power assumes
		normal nodes.
		{note}
	</div>
</div>

<style>
	.small {
		font-size: 0.82rem;
	}
	.compact {
		padding: 0.2rem 0.4rem;
		font-size: 0.85rem;
	}
	label.inline {
		flex-direction: row;
		align-items: center;
		gap: 0.4rem;
	}
</style>
