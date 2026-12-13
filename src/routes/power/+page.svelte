<script lang="ts">
	import { enhance } from '$app/forms';
	import { POWER_KINDS, type PowerKind } from '#lib/domain.ts';
	import { fmt } from '#lib/data/items.ts';
	import { isLiquid, itemName } from '#lib/data/game/index.ts';
	import { GENERATORS, KIND_LABELS } from '#lib/data/power.ts';
	import { computePlants } from '#lib/nuclear-calc.ts';
	import { computePowerPlant } from '#lib/power-calc.ts';
	import ItemIcon from '#lib/components/ItemIcon.svelte';
	import ItemLabel from '#lib/components/ItemLabel.svelte';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();

	let nuclear = $derived([...computePlants(data.nuclear).values()]);
	let plants = $derived(data.power.map(computePowerPlant));
	let byKind = $derived(
		Object.fromEntries(
			POWER_KINDS.map((k) => [k, plants.filter((r) => r.plant.kind === k)])
		) as Record<PowerKind, typeof plants>
	);

	const sum = <T,>(rows: T[], f: (r: T) => number) => rows.reduce((t, r) => t + f(r), 0);
	let sources = $derived([
		{
			label: 'Nuclear',
			color: 'var(--nuke)',
			href: '/nuclear',
			mw: sum(nuclear, (r) => r.powerMw),
			use: sum(nuclear, (r) => r.consumptionMw),
			count: sum(nuclear, (r) => r.plant.reactors),
			unit: 'reactors'
		},
		...POWER_KINDS.map((k) => ({
			label: KIND_LABELS[k],
			color: k === 'fuel' ? 'var(--orange)' : k === 'coal' ? 'var(--muted)' : 'var(--good)',
			href: `#${k}`,
			mw: sum(byKind[k], (r) => r.powerMw),
			use: sum(byKind[k], (r) => r.consumptionMw),
			count: sum(byKind[k], (r) => r.plant.generators),
			unit: 'generators'
		}))
	]);
	let total = $derived(sum(sources, (s) => s.mw));

	/** Total fuel and water use per kind, by item. */
	function consumption(rows: typeof plants) {
		const m = new Map<string, number>();
		for (const r of rows) {
			m.set(r.fuel, (m.get(r.fuel) ?? 0) + r.fuelRate);
			if (r.water > 0) m.set('Desc_Water_C', (m.get('Desc_Water_C') ?? 0) + r.water);
		}
		return [...m.entries()];
	}

	let kind = $state<PowerKind>('fuel');
	const rate = (item: string, n: number) => `${fmt(n)}${isLiquid(item) ? ' m³' : ''}/min`;
</script>

<svelte:head><title>Power · Satis Inc</title></svelte:head>

<div class="page-head">
	<div class="grow">
		<div class="kicker">Power division</div>
		<h1>Power plants</h1>
	</div>
</div>

<div class="grid cols-4" style="margin-bottom: 1rem">
	{#each sources as s (s.label)}
		<a class="stat" href={s.href} style="border-left-color: {s.color}">
			<div class="label">{s.label}</div>
			<div class="value">{fmt(s.mw, 0)} MW</div>
			<div class="sub">
				{s.count}
				{s.unit}{#if s.use > 0}
					· chain uses {fmt(s.use, 0)} MW{/if}
			</div>
		</a>
	{/each}
</div>

{#if total > 0}
	<div class="mix" title="Power mix">
		{#each sources as s (s.label)}
			{#if s.mw > 0}<span
					style:flex={s.mw}
					style:background={s.color}
					title="{s.label}: {fmt(s.mw, 0)} MW"
				></span>{/if}
		{/each}
	</div>
{/if}

<div class="grid" style="grid-template-columns: 1fr 340px; align-items: start">
	<div class="stack">
		{#each POWER_KINDS as k (k)}
			{@const rows = byKind[k]}
			<div class="panel" id={k}>
				<header>
					<h2>{KIND_LABELS[k]}</h2>
					<span class="muted">{GENERATORS[k].name} · {GENERATORS[k].mw} MW each</span>
				</header>
				{#if rows.length}
					<table>
						<thead>
							<tr>
								<th>Plant</th>
								<th>Fuel</th>
								<th class="r">Generators</th>
								<th class="r">Output</th>
								<th class="r">Fuel use</th>
								{#if k === 'coal'}<th class="r">Water</th>{/if}
								{#if k === 'fuel'}<th class="r">Net</th>{/if}
								<th></th>
							</tr>
						</thead>
						<tbody>
							{#each rows as r (r.plant.id)}
								<tr>
									<td>
										{#if k === 'fuel'}<a href="/power/{r.plant.id}">{r.plant.name}</a>{:else}{r
												.plant.name}{/if}
										{#if r.plant.location}<div class="muted small">{r.plant.location}</div>{/if}
									</td>
									<td><ItemLabel item={r.fuel} /></td>
									<td class="r num">
										{r.plant.generators}{#if r.plant.clock !== 100}<span class="muted">
												@ {fmt(r.plant.clock, 1)}%
											</span>{/if}
									</td>
									<td class="r num">{fmt(r.powerMw, 0)} MW</td>
									<td class="r num orange">{rate(r.fuel, r.fuelRate)}</td>
									{#if k === 'coal'}<td class="r num">
											{fmt(r.water, 0)} m³/min
											<div class="muted small">{r.waterExtractors} extractors</div>
										</td>{/if}
									{#if k === 'fuel'}<td class="r num" class:bad={r.netMw < 0}>
											{fmt(r.netMw, 0)} MW
										</td>{/if}
									<td class="r">
										{#if k === 'fuel'}
											<a class="btn ghost" href="/power/{r.plant.id}">Plan</a>
										{:else}
											<a class="btn ghost" href="/power/{r.plant.id}">Edit</a>
										{/if}
									</td>
								</tr>
							{/each}
						</tbody>
					</table>
					<div class="body totals">
						<span class="muted">Total use:</span>
						{#each consumption(rows) as [item, amount] (item)}
							<span class="pill"><ItemIcon {item} size={18} /> {rate(item, amount)}</span>
						{/each}
					</div>
				{:else}
					<div class="body muted">No {KIND_LABELS[k].toLowerCase()} plants yet.</div>
				{/if}
			</div>
		{/each}
	</div>

	<div class="stack">
		<div class="panel">
			<header><h2>New power plant</h2></header>
			<form method="POST" action="?/create" use:enhance class="body stack">
				{#if form?.error}<div class="alert bad">{form.error}</div>{/if}
				<label>
					Type
					<select name="kind" bind:value={kind}>
						{#each POWER_KINDS as k (k)}<option value={k}>{KIND_LABELS[k]}</option>{/each}
					</select>
				</label>
				<label>Name <input name="name" required placeholder="e.g. Turbofuel plant A" /></label>
				<label>
					Fuel
					{#key kind}
						<select name="fuel">
							{#each GENERATORS[kind].fuels as f (f.item)}
								<option value={f.item}>{itemName(f.item)}</option>
							{/each}
						</select>
					{/key}
				</label>
				<div class="form-row">
					<label class="narrow">
						Generators <input name="generators" type="number" min="0" value="10" />
					</label>
					<label>Location <input name="location" /></label>
				</div>
				<button class="btn">Create</button>
				{#if kind === 'fuel'}
					<div class="muted small">
						Fuel plants open in the planner with the full refinery chain.
					</div>
				{:else}
					<div class="muted small">{KIND_LABELS[kind]} plants only track fuel and water use.</div>
				{/if}
			</form>
		</div>
		<a class="panel nuclear-link" href="/nuclear">
			<header>
				<h2>Nuclear</h2>
				<span class="muted">→</span>
			</header>
			<div class="body muted small">
				Reactors, fuel rod chains, waste recycling and emergency planning.
			</div>
		</a>
	</div>
</div>

<style>
	.small {
		font-size: 0.82rem;
	}
	a.stat {
		color: inherit;
		text-decoration: none;
	}
	.mix {
		display: flex;
		height: 10px;
		margin-bottom: 1rem;
		border: 1px solid var(--line);
	}
	.totals {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: 0.6rem;
	}
	.pill {
		display: inline-flex;
		align-items: center;
		gap: 0.3rem;
		background: var(--panel-2);
		padding: 0.15rem 0.5rem;
		font-family: var(--font-mono);
		font-size: 0.85rem;
	}
	.nuclear-link {
		color: inherit;
		text-decoration: none;
		border-left: 3px solid var(--nuke);
	}
</style>
