<script lang="ts">
	import { enhance } from '$app/forms';
	import { FUELS } from '#lib/domain.ts';
	import { fmt, fmtRate } from '#lib/data/items.ts';
	import {
		DEFAULT_CONTAINER_CAPACITY,
		FUEL_SPECS,
		MAX_CLOCK,
		REACTOR_MW,
		ROD_RECIPES,
		WATER_EXTRACTOR
	} from '#lib/data/nuclear.ts';
	import { computePlants } from '#lib/nuclear-calc.ts';
	import type { SubmitFunction } from '$app/forms';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();

	// Local draft so all numbers update live while editing; saved with the form.
	// Re-synced whenever the server data for this plant changes (after save or navigation).
	// Only reset the draft when this plant's saved values change, so live updates
	// from other browsers about other plants don't wipe unsaved edits.
	const fromData = () => ({ ...data.plant });
	const snapshot = () => JSON.stringify({ ...data.plant, reservations: undefined });
	let draft = $state(fromData());
	let synced = snapshot();
	$effect.pre(() => {
		const next = snapshot();
		if (next !== synced) {
			synced = next;
			draft = fromData();
		}
	});

	let spec = $derived(FUEL_SPECS[draft.fuel]);
	let all = $derived(computePlants(data.plants.map((p) => (p.id === draft.id ? { ...draft } : p))));
	let r = $derived(all.get(draft.id)!);
	let targets = $derived(data.plants.filter((p) => p.fuel === spec.nextTier && p.id !== draft.id));
	let dirty = $derived(
		(
			[
				'name',
				'fuel',
				'reactors',
				'clock',
				'fuelRecipe',
				'wasteTargetId',
				'containers',
				'containerCapacity',
				'location',
				'notes'
			] as const
		).some((k) => String(draft[k] ?? '') !== String(data.plant[k] ?? ''))
	);

	const keep: SubmitFunction =
		() =>
		async ({ update }) =>
			update({ reset: false });
	const confirmDelete: SubmitFunction = ({ cancel }) => {
		if (!confirm(`Delete plant "${data.plant.name}"?`)) cancel();
	};

	function hours(h: number | null): string {
		if (h === null) return 'never';
		if (h < 1) return `${fmt(h * 60, 0)} min`;
		if (h < 48) return `${fmt(h, 1)} h`;
		return `${fmt(h / 24, 1)} days`;
	}
</script>

<svelte:head><title>{data.plant.name} · Nuclear · Satis Inc</title></svelte:head>

<div class="page-head">
	<div class="grow">
		<div class="kicker">
			<a href="/nuclear">Nuclear</a> / {draft.location || 'Unassigned location'}
		</div>
		<h1>{data.plant.name}</h1>
	</div>
	<span class="badge {draft.fuel}">{spec.label}</span>
	<form method="POST" action="?/delete" use:enhance={confirmDelete}>
		<button class="btn danger">Delete</button>
	</form>
</div>

{#if form?.error}<div class="alert bad" style="margin-bottom: 1rem">{form.error}</div>{/if}

<div class="grid cols-4" style="margin-bottom: 1rem">
	<div class="stat" style="border-left-color: var(--nuke)">
		<div class="label">Gross output</div>
		<div class="value">{fmt(r.powerMw, 0)} MW</div>
		<div class="sub">{draft.reactors} × {fmt(REACTOR_MW * r.factor, 0)} MW</div>
	</div>
	<div class="stat">
		<div class="label">Chain consumption</div>
		<div class="value">{fmt(r.consumptionMw, 0)} MW</div>
		<div class="sub">Average, incl. {r.extractors} water extractors</div>
	</div>
	<div class="stat" style="border-left-color: var(--good)">
		<div class="label">Net output</div>
		<div class="value" class:bad={r.netMw < 0}>{fmt(r.netMw, 0)} MW</div>
	</div>
	<div class="stat" style="border-left-color: var(--fluid)">
		<div class="label">Fuel and water</div>
		<div class="value">{fmt(r.rodsPerMin, 3)}/min</div>
		<div class="sub">{spec.rod} · {fmt(r.water, 0)} m³/min water</div>
	</div>
</div>

<div class="grid cols-2" style="align-items: start">
	<div class="stack">
		<form class="panel" method="POST" action="?/update" use:enhance={keep}>
			<header>
				<h2>Plant setup</h2>
				{#if dirty}<span class="warn" style="font-size: 0.85rem">Unsaved changes</span>
				{:else if form?.saved}<span class="good" style="font-size: 0.85rem">Saved</span>{/if}
			</header>
			<div class="body stack">
				<div class="form-row">
					<label>Name <input name="name" bind:value={draft.name} required /></label>
					<label>Location <input name="location" bind:value={draft.location} /></label>
				</div>
				<div class="form-row">
					<label>
						Fuel
						<select
							name="fuel"
							bind:value={draft.fuel}
							onchange={() => {
								draft.fuelRecipe = 'standard';
								draft.wasteTargetId = null;
							}}
						>
							{#each FUELS as f (f)}<option value={f}>{FUEL_SPECS[f].label}</option>{/each}
						</select>
					</label>
					<label>
						Rod recipe
						<select name="fuelRecipe" bind:value={draft.fuelRecipe}>
							{#each ROD_RECIPES[draft.fuel] as rec (rec.id)}<option value={rec.id}>
									{rec.label}
								</option>{/each}
						</select>
					</label>
				</div>
				<div class="form-row">
					<label class="narrow">
						Reactors <input name="reactors" type="number" min="0" bind:value={draft.reactors} />
					</label>
					<label>
						Clock speed {fmt(draft.clock, 1)}%
						<input
							name="clock"
							type="range"
							min="1"
							max={MAX_CLOCK}
							step="0.5"
							bind:value={draft.clock}
						/>
					</label>
					<label class="narrow">
						Clock % <input
							type="number"
							min="1"
							max={MAX_CLOCK}
							step="any"
							bind:value={draft.clock}
						/>
					</label>
				</div>
				{#if r.shards > 0}
					<div class="muted" style="font-size: 0.85rem">
						Needs {r.shards} power shards in total ({r.shards / Math.max(1, draft.reactors)} per reactor).
					</div>
				{/if}
				{#if spec.waste}
					<label>
						Send leftover {spec.waste} to
						<select name="wasteTargetId" bind:value={draft.wasteTargetId}>
							<option value={null}>Nowhere (store it)</option>
							{#each targets as t (t.id)}<option value={t.id}>{t.name}</option>{/each}
						</select>
					</label>
					{#if targets.length === 0}
						<div class="muted" style="font-size: 0.85rem">
							Plan a {FUEL_SPECS[spec.nextTier!].label.toLowerCase()} plant to recycle this waste into
							power.
						</div>
					{/if}
					<div class="form-row">
						<label class="narrow">
							Containers <input
								name="containers"
								type="number"
								min="0"
								bind:value={draft.containers}
							/>
						</label>
						<label>
							Capacity per container
							<input
								name="containerCapacity"
								type="number"
								min="1"
								bind:value={draft.containerCapacity}
							/>
						</label>
					</div>
					<div class="muted" style="font-size: 0.8rem">
						Default {fmt(DEFAULT_CONTAINER_CAPACITY, 0)} = industrial storage container, 48 slots × 500.
					</div>
				{:else}
					<input type="hidden" name="containers" value={draft.containers} />
					<input type="hidden" name="containerCapacity" value={draft.containerCapacity} />
				{/if}
				<label>Notes <textarea name="notes" rows="3" bind:value={draft.notes}></textarea></label>
				<div><button class="btn">Save plant</button></div>
			</div>
		</form>

		<div class="panel">
			<header>
				<h2>Fuel production chain</h2>
				<span class="muted">at {fmt(r.rodsPerMin, 3)} rods/min</span>
			</header>
			<table>
				<thead>
					<tr><th>Recipe</th><th>Machine</th><th class="r">Count</th><th class="r">Power</th></tr>
				</thead>
				<tbody>
					{#each r.chain.steps as s (s.recipe.id)}
						<tr>
							<td>{s.recipe.name}</td>
							<td class="muted">{s.recipe.machine}</td>
							<td class="r num" title="{fmt(s.machines, 3)} at 100%">
								{Math.ceil(s.machines - 1e-9)} <span class="muted">({fmt(s.machines, 2)})</span>
							</td>
							<td class="r num">{fmt(s.powerMw, 0)} MW</td>
						</tr>
					{/each}
					<tr>
						<td>Water</td>
						<td class="muted">Water Extractor</td>
						<td class="r num">
							{r.extractors} <span class="muted">({fmt(r.water / WATER_EXTRACTOR.rate, 2)})</span>
						</td>
						<td class="r num">{fmt(r.extractors * WATER_EXTRACTOR.mw, 0)} MW</td>
					</tr>
				</tbody>
			</table>
			<div class="body grid cols-2" style="gap: 1rem">
				<div>
					<h3>Required inputs</h3>
					<table>
						<tbody>
							{#each Object.entries(r.chain.inputs) as [item, rate] (item)}
								<tr><td>{item}</td><td class="r num">{fmtRate(item, rate)}</td></tr>
							{/each}
						</tbody>
					</table>
				</div>
				<div>
					<h3>Byproducts</h3>
					<table>
						<tbody>
							{#each Object.entries(r.chain.byproducts) as [item, rate] (item)}
								<tr><td>{item}</td><td class="r num">{fmtRate(item, rate)}</td></tr>
							{:else}
								<tr><td class="muted">None</td></tr>
							{/each}
						</tbody>
					</table>
				</div>
			</div>
		</div>
	</div>

	<div class="stack">
		{#if r.feed}
			{@const pct = r.feed.demand ? r.feed.supplied / r.feed.demand : 1}
			<div class="panel">
				<header>
					<h2>Waste feed</h2>
					<span class="muted">{r.feed.item}</span>
				</header>
				<div class="body stack">
					<div class="row">
						<span>Needed</span><span class="spacer"></span>
						<span class="num">{fmt(r.feed.supplied)} / {fmt(r.feed.demand)} per min</span>
					</div>
					<div class="bar">
						<span
							style:width="{Math.min(100, pct * 100)}%"
							style:background={pct < 0.999 ? 'var(--bad)' : 'var(--good)'}
						></span>
					</div>
					{#each r.feed.suppliers as s (s.id)}
						<div class="row">
							<a href="/nuclear/{s.id}">{s.name}</a><span class="spacer"></span><span class="num">
								{fmt(s.rate)}/min
							</span>
						</div>
					{:else}
						<div class="muted">
							No plant sends its waste here yet. Pick this plant as the waste target on a {FUEL_SPECS[
								FUELS[FUELS.indexOf(draft.fuel) - 1]
							].label.toLowerCase()} plant.
						</div>
					{/each}
					{#if pct < 0.999}
						<div class="alert bad">
							Short by {fmt(r.feed.demand - r.feed.supplied)}
							{r.feed.item}/min. Reactors would only run at about {fmt(pct * 100, 0)}% fuel supply.
						</div>
					{/if}
				</div>
			</div>
		{/if}

		{#if r.waste}
			{@const w = r.waste}
			<div class="panel">
				<header>
					<h2>Waste management</h2>
					<span class="muted">{w.item}</span>
				</header>
				<div class="hazard"></div>
				<div class="body stack">
					<div class="waste-split">
						{#each [{ k: 'Reserved', v: w.reserved, c: 'var(--fluid)' }, { k: 'Recycled to power', v: w.recycled, c: 'var(--good)' }, { k: 'To storage', v: w.stored, c: 'var(--warn)' }] as seg (seg.k)}
							{#if w.produced > 0 && seg.v > 0}
								<span style:flex={seg.v} style:background={seg.c} title="{seg.k}: {fmt(seg.v)}/min"
								></span>
							{/if}
						{/each}
					</div>
					<table>
						<tbody>
							<tr><td>Produced</td><td class="r num">{fmt(w.produced)}/min</td></tr>
							<tr>
								<td>
									<i class="sw" style="background: var(--fluid)"></i>Reserved for later items
								</td><td class="r num">{fmt(w.reserved)}/min</td>
							</tr>
							<tr>
								<td><i class="sw" style="background: var(--good)"></i>Recycled to power</td><td
									class="r num"
								>
									{fmt(w.recycled)}/min
								</td>
							</tr>
							<tr>
								<td><i class="sw" style="background: var(--warn)"></i>Sent to storage</td><td
									class="r num"
								>
									{fmt(w.stored)}/min · {fmt(w.stored * 60, 0)}/h
								</td>
							</tr>
						</tbody>
					</table>
					{#if r.overReserved}
						<div class="alert bad">Reservations exceed the waste this plant produces.</div>
					{/if}
					{#if w.stored > 0}
						<div class="alert" class:bad={r.storage.capacity === 0}>
							{#if r.storage.capacity === 0}
								No storage planned. Waste cannot be sunk; reactors stop once the output backs up.
							{:else}
								{fmt(r.storage.capacity, 0)} capacity fills in
								<strong>{hours(r.storage.hoursToFull)}</strong>.
							{/if}
						</div>
					{:else if w.produced > 0}
						<div class="alert good">All waste is used. Nothing goes to storage.</div>
					{/if}
					{#if r.nextTierPotential}
						<div class="muted" style="font-size: 0.88rem">
							Unreserved waste ({fmt(w.produced - w.reserved)}/min) can run
							<strong class="orange">{fmt(r.nextTierPotential.reactors, 2)}</strong>
							{FUEL_SPECS[r.nextTierPotential.fuel].label.toLowerCase()} reactors at 100% (≈ {fmt(
								r.nextTierPotential.reactors * REACTOR_MW,
								0
							)} MW gross).
						</div>
					{/if}
				</div>
			</div>

			<div class="panel">
				<header>
					<h2>Reserved waste</h2>
					<span class="muted">for later items</span>
				</header>
				<div class="body stack">
					{#each data.plant.reservations as res (res.id)}
						<div class="row">
							<span>{res.label}</span><span class="spacer"></span>
							<span class="num">{fmt(res.rate)}/min</span>
							<form method="POST" action="?/removeReservation" use:enhance>
								<input type="hidden" name="id" value={res.id} />
								<button class="icon-btn" title="Remove">✕</button>
							</form>
						</div>
					{:else}
						<div class="muted">
							Hold back waste for other production, before recycling and storage.
						</div>
					{/each}
					<form class="form-row" method="POST" action="?/addReservation" use:enhance>
						<label>
							Purpose <input name="label" required placeholder="e.g. Ficsonium line B" />
						</label>
						<label class="narrow">
							Per min <input name="rate" type="number" step="any" min="0" required />
						</label>
						<button class="btn ghost">Reserve</button>
					</form>
				</div>
			</div>
		{:else}
			<div class="panel">
				<header><h2>Waste management</h2></header>
				<div class="body"><div class="alert good">{spec.rod} produces no waste.</div></div>
			</div>
		{/if}
	</div>
</div>

<style>
	.waste-split {
		display: flex;
		height: 14px;
		background: #1a1b1e;
		border: 1px solid var(--line);
	}
	.sw {
		display: inline-block;
		width: 10px;
		height: 10px;
		margin-right: 6px;
	}
</style>
