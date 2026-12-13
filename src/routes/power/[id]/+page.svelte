<script lang="ts">
	import { enhance, type SubmitFunction } from '$app/forms';
	import { fmt } from '#lib/data/items.ts';
	import { isLiquid, itemName } from '#lib/data/game/index.ts';
	import { GENERATORS, GENERATOR_MAX_CLOCK, KIND_LABELS, fuelPerMinute } from '#lib/data/power.ts';
	import { computePowerPlant, parseChain } from '#lib/power-calc.ts';
	import BuildPlan from '#lib/components/BuildPlan.svelte';
	import ExtractionPlan from '#lib/components/ExtractionPlan.svelte';
	import FlowTable from '#lib/components/FlowTable.svelte';
	import ItemIcon from '#lib/components/ItemIcon.svelte';
	import ItemLabel from '#lib/components/ItemLabel.svelte';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();

	// Only reset the draft when this plant's saved values change.
	const fromData = () => ({ ...data.plant, s: parseChain(data.plant.settings) });
	const snapshot = () => JSON.stringify(data.plant);
	let draft = $state(fromData());
	let synced = snapshot();
	$effect.pre(() => {
		const next = snapshot();
		if (next !== synced) {
			synced = next;
			draft = fromData();
		}
	});

	let settingsJson = $derived(JSON.stringify(draft.s));
	let r = $derived(computePowerPlant({ ...draft, settings: settingsJson }));
	let gen = $derived(GENERATORS[draft.kind]);
	let dirty = $derived(
		(['name', 'fuel', 'generators', 'clock', 'location', 'notes'] as const).some(
			(k) => String(draft[k]) !== String(data.plant[k])
		) || settingsJson !== JSON.stringify(parseChain(data.plant.settings))
	);

	let tab = $state<'build' | 'extraction' | 'logistics'>('build');
	const tabs = [
		['build', 'Build plan'],
		['extraction', 'Extraction'],
		['logistics', 'Logistics']
	] as const;

	const keep: SubmitFunction =
		() =>
		async ({ update }) =>
			update({ reset: false });
	const confirmDelete: SubmitFunction = ({ cancel }) => {
		if (!confirm(`Delete plant "${data.plant.name}"?`)) cancel();
	};
	const rate = (item: string, n: number) => `${fmt(n)}${isLiquid(item) ? ' m³' : ''}/min`;
</script>

<svelte:head><title>{data.plant.name} · Power · Satis Inc</title></svelte:head>

<form id="plant" method="POST" action="?/update" use:enhance={keep}></form>
<input type="hidden" name="settings" value={settingsJson} form="plant" />

<div class="page-head">
	<div class="grow">
		<div class="kicker"><a href="/power">Power</a> / {KIND_LABELS[draft.kind]}</div>
		<h1>{data.plant.name}</h1>
	</div>
	{#if dirty}<span class="warn small">Unsaved changes</span>
	{:else if form?.saved}<span class="good small">Saved</span>{/if}
	<button class="btn" form="plant">Save plant</button>
	<form method="POST" action="?/delete" use:enhance={confirmDelete}>
		<button class="btn danger">Delete</button>
	</form>
</div>

{#if form?.error}<div class="alert bad" style="margin-bottom: 1rem">{form.error}</div>{/if}

<div class="grid cols-4" style="margin-bottom: 1rem">
	<div class="stat" style="border-left-color: var(--orange)">
		<div class="label">Output</div>
		<div class="value">{fmt(r.powerMw, 0)} MW</div>
		<div class="sub">{draft.generators} × {fmt(gen.mw * (draft.clock / 100), 1)} MW</div>
	</div>
	<div class="stat">
		<div class="label">Fuel use</div>
		<div class="value row"><ItemIcon item={r.fuel} size={28} /> {rate(r.fuel, r.fuelRate)}</div>
		<div class="sub">
			{fmt(fuelPerMinute(draft.kind, r.fuel) * (draft.clock / 100), 2)} per generator
		</div>
	</div>
	{#if draft.kind === 'fuel'}
		<div class="stat">
			<div class="label">Supply chain draw</div>
			<div class="value">{fmt(r.consumptionMw, 0)} MW</div>
			<div class="sub">refineries, blenders and extractors</div>
		</div>
		<div class="stat" style="border-left-color: var(--good)">
			<div class="label">Net output</div>
			<div class="value" class:bad={r.netMw < 0}>{fmt(r.netMw, 0)} MW</div>
			<div class="sub">
				{r.chain?.steps.reduce((t, s) => t + s.build, 0) ?? 0} production buildings
			</div>
		</div>
	{:else}
		<div class="stat" style="border-left-color: var(--fluid)">
			<div class="label">Water</div>
			<div class="value">{fmt(r.water, 0)} m³/min</div>
			<div class="sub">{r.waterExtractors} water extractors · {fmt(r.consumptionMw, 0)} MW</div>
		</div>
		<div class="stat" style="border-left-color: var(--good)">
			<div class="label">Net output</div>
			<div class="value">{fmt(r.netMw, 0)} MW</div>
			<div class="sub">{fmt(r.fuelRate * 60, 0)} fuel per hour</div>
		</div>
	{/if}
</div>

<div class="grid" style="grid-template-columns: 340px 1fr; align-items: start">
	<div class="panel">
		<header><h2>Plant setup</h2></header>
		<div class="body stack">
			<label>Name <input name="name" form="plant" bind:value={draft.name} required /></label>
			<label>Location <input name="location" form="plant" bind:value={draft.location} /></label>
			<label>
				Fuel
				<select name="fuel" form="plant" bind:value={draft.fuel}>
					{#each gen.fuels as f (f.item)}
						<option value={f.item}>
							{itemName(f.item)} · {fmt(fuelPerMinute(draft.kind, f.item), 2)}/min
						</option>
					{/each}
				</select>
			</label>
			<div class="form-row">
				<label class="narrow">
					Generators
					<input
						name="generators"
						form="plant"
						type="number"
						min="0"
						bind:value={draft.generators}
					/>
				</label>
				<label class="narrow">
					Clock %
					<input
						name="clock"
						form="plant"
						type="number"
						min="1"
						max={GENERATOR_MAX_CLOCK}
						step="any"
						bind:value={draft.clock}
					/>
				</label>
			</div>
			<input type="range" min="1" max={GENERATOR_MAX_CLOCK} step="0.5" bind:value={draft.clock} />
			{#if r.shards > 0}<div class="muted small">{r.shards} power shards</div>{/if}
			<label>
				Notes <textarea name="notes" form="plant" rows="3" bind:value={draft.notes}></textarea>
			</label>
		</div>
	</div>

	<div class="stack" style="min-width: 0">
		{#if r.chain}
			<nav class="tabs">
				{#each tabs as [id, label] (id)}
					<button type="button" class:active={tab === id} onclick={() => (tab = id)}>
						{label}
					</button>
				{/each}
			</nav>
			{#if tab === 'build'}
				<BuildPlan
					chain={r.chain}
					onrecipe={(item, id) =>
						(draft.s = { ...draft.s, recipes: { ...draft.s.recipes, [item]: id } })}
					onsloops={(id, n) => (draft.s = { ...draft.s, sloops: { ...draft.s.sloops, [id]: n } })}
				/>
			{:else if tab === 'extraction'}
				<ExtractionPlan
					extraction={r.extraction}
					miner={draft.s.miner}
					minerClock={draft.s.minerClock}
					onchange={(miner, minerClock) => (draft.s = { ...draft.s, miner, minerClock })}
				/>
			{:else}
				<FlowTable flows={r.logistics} />
			{/if}
		{:else}
			<div class="panel">
				<header><h2>Consumption</h2></header>
				<table>
					<thead>
						<tr>
							<th>Input</th><th class="r">Per generator</th><th class="r">Total</th><th class="r">
								Per hour
							</th>
						</tr>
					</thead>
					<tbody>
						<tr>
							<td><ItemLabel item={r.fuel} /></td>
							<td class="r num">
								{rate(r.fuel, fuelPerMinute(draft.kind, r.fuel) * (draft.clock / 100))}
							</td>
							<td class="r num orange">{rate(r.fuel, r.fuelRate)}</td>
							<td class="r num">{fmt(r.fuelRate * 60, 0)}</td>
						</tr>
						{#if r.water > 0}
							<tr>
								<td><ItemLabel item="Desc_Water_C" /></td>
								<td class="r num">{fmt(gen.water * (draft.clock / 100))} m³/min</td>
								<td class="r num orange">{fmt(r.water)} m³/min</td>
								<td class="r num">{fmt(r.water * 60, 0)} m³</td>
							</tr>
						{/if}
					</tbody>
				</table>
			</div>
			<FlowTable flows={r.logistics} />
		{/if}
	</div>
</div>

<style>
	.small {
		font-size: 0.82rem;
	}
	.value.row {
		display: flex;
		align-items: center;
		gap: 0.4rem;
	}
	.tabs {
		display: flex;
		gap: 2px;
		border-bottom: 2px solid var(--orange);
	}
	.tabs button {
		background: var(--panel-2);
		border: 1px solid var(--line);
		border-bottom: none;
		color: var(--muted);
		padding: 0.5rem 1rem;
		font-family: var(--font-head);
		text-transform: uppercase;
		letter-spacing: 0.08em;
		cursor: pointer;
		clip-path: polygon(0 0, calc(100% - 8px) 0, 100% 8px, 100% 100%, 0 100%);
	}
	.tabs button.active {
		background: var(--orange);
		color: #1b1307;
	}
</style>
