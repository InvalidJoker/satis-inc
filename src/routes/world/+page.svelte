<script lang="ts">
	import { enhance } from '$app/forms';
	import { goto } from '$app/navigation';
	import { page } from '$app/state';
	import { Factory, MapPin, Radiation, Zap } from '@lucide/svelte';
	import {
		ENTITY_KINDS,
		FACTORY_STATUSES,
		FUELS,
		POWER_KINDS,
		type EntityKind
	} from '#lib/domain.ts';
	import { itemName } from '#lib/data/game/index.ts';
	import { fmt } from '#lib/data/items.ts';
	import { FUEL_SPECS } from '#lib/data/nuclear.ts';
	import { GENERATORS, KIND_LABELS } from '#lib/data/power.ts';
	import { KIND_LABEL } from '#lib/entities.ts';
	import { factoryBalance, factoryState } from '#lib/factory-calc.ts';
	import { inspect, inspector } from '#lib/inspector.svelte.ts';
	import ItemIcon from '#lib/components/ItemIcon.svelte';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();

	const ICON = { factory: Factory, power: Zap, nuclear: Radiation };
	const PLURAL = { factory: 'Factories', power: 'Power plants', nuclear: 'Nuclear plants' };

	// Filters live in the URL so links like /world?kind=nuclear work.
	let kind = $derived(page.url.searchParams.get('kind') as EntityKind | null);
	let problems = $derived(page.url.searchParams.has('problems'));
	let query = $state('');

	function setParam(key: string, value: string | null) {
		const url = new URL(page.url.href);
		if (value === null) url.searchParams.delete(key);
		else url.searchParams.set(key, value);
		goto(url, { replace: true, reset: false });
	}

	let rows = $derived(
		data.entities.map((e) => ({ e, state: factoryState(factoryBalance(e, data.connections)) }))
	);
	let shown = $derived(
		rows.filter(({ e, state }) => {
			if (kind && e.kind !== kind) return false;
			if (problems && state === 'ok') return false;
			const q = query.trim().toLowerCase();
			if (!q) return true;
			return [
				e.name,
				e.summary,
				e.location,
				...e.inputs.map((p) => p.item),
				...e.outputs.map((p) => p.item)
			]
				.join(' ')
				.toLowerCase()
				.includes(q);
		})
	);
	let problemCount = $derived(rows.filter((r) => r.state !== 'ok').length);
	const count = (k: EntityKind) => data.entities.filter((e) => e.kind === k).length;

	let create = $state<EntityKind>('factory');
	let powerKind = $state<(typeof POWER_KINDS)[number]>('fuel');
</script>

<svelte:head><title>World · Satis Inc</title></svelte:head>

<div class="page-head">
	<div class="grow">
		<div class="kicker">Everything you run</div>
		<h1>World</h1>
	</div>
	<input placeholder="Search name, location or item" bind:value={query} style="width: 280px" />
</div>

<div class="chips">
	<button class="chip" class:on={!kind} onclick={() => setParam('kind', null)}>
		All <span>{data.entities.length}</span>
	</button>
	{#each ENTITY_KINDS as k (k)}
		{@const Icon = ICON[k]}
		<button class="chip" class:on={kind === k} onclick={() => setParam('kind', k)}>
			<Icon size={14} />
			{PLURAL[k]} <span>{count(k)}</span>
		</button>
	{/each}
	<span class="spacer"></span>
	<button
		class="chip"
		class:on={problems}
		class:bad={problemCount > 0}
		onclick={() => setParam('problems', problems ? null : '1')}
	>
		Problems <span>{problemCount}</span>
	</button>
</div>

<div class="grid" style="grid-template-columns: minmax(0, 1fr) 320px; align-items: start">
	<div class="panel list">
		{#if shown.length === 0}
			<div class="empty">Nothing matches. Create something on the right.</div>
		{:else}
			<table>
				<thead>
					<tr>
						<th>Name</th>
						<th>Inputs</th>
						<th>Outputs</th>
						<th class="r">Power</th>
						<th>Supply</th>
						<th></th>
					</tr>
				</thead>
				<tbody>
					{#each shown as { e, state } (e.id)}
						{@const Icon = ICON[e.kind]}
						<tr class:sel={inspector.id === e.id} onclick={() => inspect(e.id)}>
							<td>
								<div class="name">
									<Icon size={16} class="kind {e.kind}" />
									<strong>{e.name}</strong>
									{#if e.status}<span class="badge {e.status}">{e.status}</span>{/if}
								</div>
								<div class="muted small">{e.summary || KIND_LABEL[e.kind]}</div>
							</td>
							<td>
								<div class="icons">
									{#each e.inputs as p (p.item)}<ItemIcon item={p.item} size={20} />{:else}<span
											class="muted"
										>
											-
										</span>{/each}
								</div>
							</td>
							<td>
								<div class="icons">
									{#each e.outputs as p (p.item)}<ItemIcon item={p.item} size={20} />{:else}<span
											class="muted"
										>
											-
										</span>{/each}
								</div>
							</td>
							<td class="r num">
								{#if e.powerMw}<div class="good">+{fmt(e.powerMw, 0)} MW</div>{/if}
								{#if e.usesMw}<div class="muted">-{fmt(e.usesMw, 1)} MW</div>{/if}
							</td>
							<td>
								{#if state === 'deficit'}<span class="bad">▼ Deficit</span>
								{:else if state === 'overbooked'}<span class="warn">▲ Overbooked</span>
								{:else}<span class="good">● OK</span>{/if}
							</td>
							<td class="r">
								{#if e.map}<span title="On the map"><MapPin size={14} class="muted" /></span>{/if}
							</td>
						</tr>
					{/each}
				</tbody>
			</table>
		{/if}
	</div>

	<div class="panel">
		<header><h2>New</h2></header>
		<div class="body stack">
			<div class="tabs">
				{#each ENTITY_KINDS as k (k)}
					<button class="chip" class:on={create === k} onclick={() => (create = k)}>
						{KIND_LABEL[k]}
					</button>
				{/each}
			</div>
			{#if form?.error}<div class="alert bad">{form.error}</div>{/if}

			{#if create === 'factory'}
				<form method="POST" action="?/factory" use:enhance class="stack">
					<label>Name <input name="name" required placeholder="e.g. Steel works north" /></label>
					<label>Location <input name="location" placeholder="e.g. Grass Fields" /></label>
					<label>
						Status
						<select name="status">
							{#each FACTORY_STATUSES as s (s)}<option value={s}>{s}</option>{/each}
						</select>
					</label>
					<button class="btn">Create factory</button>
				</form>
			{:else if create === 'power'}
				<form method="POST" action="?/power" use:enhance class="stack">
					<label>
						Type
						<select name="kind" bind:value={powerKind}>
							{#each POWER_KINDS as k (k)}<option value={k}>{KIND_LABELS[k]}</option>{/each}
						</select>
					</label>
					<label>Name <input name="name" required placeholder="e.g. Turbofuel plant A" /></label>
					<label>
						Fuel
						{#key powerKind}
							<select name="fuel">
								{#each GENERATORS[powerKind].fuels as f (f.item)}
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
					<button class="btn">Create power plant</button>
				</form>
			{:else}
				<form method="POST" action="?/nuclear" use:enhance class="stack">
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
					<button class="btn">Create nuclear plant</button>
				</form>
			{/if}
		</div>
	</div>
</div>

<style>
	.list {
		overflow-x: auto;
	}
	.chips,
	.tabs {
		display: flex;
		flex-wrap: wrap;
		gap: 0.4rem;
		margin-bottom: 1rem;
	}
	.tabs {
		margin: 0;
	}
	.chip {
		display: inline-flex;
		align-items: center;
		gap: 0.35rem;
		padding: 0.3rem 0.7rem;
		background: var(--panel);
		border: 1px solid var(--line);
		color: var(--muted);
		font-family: var(--font-head);
		text-transform: uppercase;
		letter-spacing: 0.06em;
		font-size: 0.85rem;
		cursor: pointer;
	}
	.chip span {
		font-family: var(--font-mono);
		font-size: 0.75rem;
	}
	.chip.on {
		border-color: var(--orange);
		color: var(--orange);
		background: var(--orange-glow);
	}
	.chip.bad span {
		color: var(--bad);
	}
	.spacer {
		flex: 1;
	}
	tbody tr {
		cursor: pointer;
	}
	tbody tr:hover,
	tr.sel {
		background: var(--panel-2);
	}
	.name {
		display: flex;
		align-items: center;
		gap: 0.4rem;
	}
	.name :global(.kind) {
		color: var(--orange);
		flex-shrink: 0;
	}
	.name :global(.kind.power) {
		color: var(--fluid);
	}
	.name :global(.kind.nuclear) {
		color: var(--nuke);
	}
	.icons {
		display: flex;
		flex-wrap: wrap;
		gap: 2px;
		min-width: 70px;
		max-width: 160px;
	}
	td.num {
		white-space: nowrap;
	}
	.small {
		font-size: 0.8rem;
	}
	.good {
		color: var(--good);
	}
	.bad {
		color: var(--bad);
	}
	.warn {
		color: var(--warn);
	}
</style>
