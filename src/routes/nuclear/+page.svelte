<script lang="ts">
	import { enhance } from '$app/forms';
	import { FUELS, type Fuel } from '#lib/domain.ts';
	import { fmt } from '#lib/data/items.ts';
	import { FUEL_SPECS } from '#lib/data/nuclear.ts';
	import { itemName } from '#lib/data/game/index.ts';
	import { computePlants } from '#lib/nuclear-calc.ts';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();

	let results = $derived(computePlants(data.plants));
	let list = $derived([...results.values()]);
	let byTier = $derived(
		Object.fromEntries(FUELS.map((f) => [f, list.filter((r) => r.plant.fuel === f)])) as Record<
			Fuel,
			typeof list
		>
	);

	let totals = $derived({
		gross: list.reduce((s, r) => s + r.powerMw, 0),
		use: list.reduce((s, r) => s + r.consumptionMw, 0),
		net: list.reduce((s, r) => s + r.netMw, 0),
		reactors: list.reduce((s, r) => s + r.plant.reactors, 0)
	});

	let waste = $derived(
		(['uranium', 'plutonium'] as const).map((fuel) => {
			const rs = byTier[fuel];
			const sum = (k: 'produced' | 'reserved' | 'recycled' | 'stored') =>
				rs.reduce((s, r) => s + (r.waste?.[k] ?? 0), 0);
			return {
				item: FUEL_SPECS[fuel].waste!,
				produced: sum('produced'),
				reserved: sum('reserved'),
				recycled: sum('recycled'),
				stored: sum('stored')
			};
		})
	);
</script>

<svelte:head><title>Nuclear · Satis Inc</title></svelte:head>

<div class="page-head">
	<div class="grow">
		<div class="kicker">Power division</div>
		<h1>Nuclear power plants</h1>
	</div>
</div>

<div class="grid cols-4" style="margin-bottom: 1rem">
	<div class="stat" style="border-left-color: var(--nuke)">
		<div class="label">Gross output</div>
		<div class="value">{fmt(totals.gross, 0)} MW</div>
		<div class="sub">{totals.reactors} reactors</div>
	</div>
	<div class="stat">
		<div class="label">Fuel chain use</div>
		<div class="value">{fmt(totals.use, 0)} MW</div>
		<div class="sub">Machines and water extractors</div>
	</div>
	<div class="stat" style="border-left-color: var(--good)">
		<div class="label">Net output</div>
		<div class="value">{fmt(totals.net, 0)} MW</div>
	</div>
	{#each waste as w (w.item)}
		<div class="stat" style="border-left-color: var(--warn)">
			<div class="label">{itemName(w.item)}</div>
			<div class="value">{fmt(w.stored)}/min</div>
			<div class="sub">
				to storage · {fmt(w.recycled)} recycled · {fmt(w.reserved)} reserved of {fmt(w.produced)}
			</div>
		</div>
	{/each}
</div>

<div class="grid" style="grid-template-columns: 1fr 300px; align-items: start">
	<div class="panel">
		<header>
			<h2>Fuel cycle</h2>
			<span class="muted">waste flows to the next tier</span>
		</header>
		<div class="body cycle">
			{#each FUELS as fuel, i (fuel)}
				<div class="tier">
					<div class="tier-head">
						<span class="badge {fuel}">{FUEL_SPECS[fuel].label}</span>
						{#if i < FUELS.length - 1}<span class="muted arrow">waste ⟶</span>{/if}
					</div>
					{#each byTier[fuel] as r (r.plant.id)}
						<a class="plant-card" href="/nuclear/{r.plant.id}">
							<strong>{r.plant.name}</strong>
							<div class="row muted" style="font-size: 0.82rem">
								<span>{r.plant.reactors} × {fmt(r.plant.clock, 1)}%</span>
								<span class="spacer"></span>
								<span class="num">{fmt(r.netMw, 0)} MW</span>
							</div>
							{#if r.feed}
								{@const pct = r.feed.demand ? r.feed.supplied / r.feed.demand : 1}
								<div class="bar" title="Waste feed">
									<span style:width="{Math.min(100, pct * 100)}%" class:low={pct < 0.999}></span>
								</div>
								<div class="muted" style="font-size: 0.78rem">
									Feed {fmt(r.feed.supplied)} / {fmt(r.feed.demand)}
									{itemName(r.feed.item)}/min
								</div>
							{/if}
							{#if r.waste}
								<div style="font-size: 0.78rem">
									{#if r.waste.recycled > 0}
										<span class="good">♻ {fmt(r.waste.recycled)}/min</span>
									{/if}
									{#if r.waste.stored > 0}
										<span class="warn">▣ {fmt(r.waste.stored)}/min stored</span>
									{/if}
								</div>
							{/if}
						</a>
					{:else}
						<div class="muted" style="font-size: 0.85rem; padding: 0.5rem 0">No {fuel} plants</div>
					{/each}
				</div>
			{/each}
		</div>
	</div>

	<form class="panel" method="POST" action="?/create" use:enhance>
		<header><h2>New plant</h2></header>
		<div class="body stack">
			<label>Name <input name="name" required placeholder="e.g. Reactor row A" /></label>
			<label>Location <input name="location" placeholder="e.g. Swamp lake" /></label>
			<div class="form-row">
				<label>
					Fuel
					<select name="fuel">
						{#each FUELS as f (f)}<option value={f}>{FUEL_SPECS[f].label}</option>{/each}
					</select>
				</label>
				<label class="narrow">
					Reactors <input name="reactors" type="number" min="1" value="4" />
				</label>
			</div>
			{#if form?.error}<div class="alert bad">{form.error}</div>{/if}
			<button class="btn">Plan plant</button>
		</div>
	</form>
</div>

<style>
	.cycle {
		display: grid;
		grid-template-columns: repeat(3, 1fr);
		gap: 1rem;
	}
	.tier {
		display: flex;
		flex-direction: column;
		gap: 0.6rem;
	}
	.tier-head {
		display: flex;
		align-items: center;
		justify-content: space-between;
		padding-bottom: 0.4rem;
		border-bottom: 1px dashed var(--line);
	}
	.arrow {
		font-family: var(--font-head);
		text-transform: uppercase;
		letter-spacing: 0.1em;
		font-size: 0.75rem;
	}
	.plant-card {
		display: flex;
		flex-direction: column;
		gap: 0.3rem;
		padding: 0.6rem 0.7rem;
		background: var(--panel-2);
		border: 1px solid var(--line);
		border-left: 3px solid var(--nuke);
		color: var(--text);
		text-decoration: none;
	}
	.plant-card:hover {
		border-color: var(--orange);
		text-decoration: none;
	}
	.bar span.low {
		background: var(--bad);
	}
</style>
