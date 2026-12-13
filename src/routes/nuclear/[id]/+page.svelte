<script lang="ts">
	import { enhance, type SubmitFunction } from '$app/forms';
	import { FUELS } from '#lib/domain.ts';
	import { fmt } from '#lib/data/items.ts';
	import { SLOOP_SLOTS, itemName, isLiquid, recipesFor } from '#lib/data/game/index.ts';
	import {
		BACKUP_GENERATORS,
		DEFAULT_CONTAINER_CAPACITY,
		FUEL_SPECS,
		MAX_CLOCK,
		REACTOR_MW,
		prevTier,
		type BackupType
	} from '#lib/data/nuclear.ts';
	import { computePlants, parseSettings, type PlantSettings } from '#lib/nuclear-calc.ts';
	import BuildPlan from '#lib/components/BuildPlan.svelte';
	import ExtractionPlan from '#lib/components/ExtractionPlan.svelte';
	import FlowTable from '#lib/components/FlowTable.svelte';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();

	// Only reset the draft when this plant's saved values change, so live updates
	// about other plants don't wipe unsaved edits.
	const fromData = () => ({ ...data.plant, s: parseSettings(data.plant.settings) });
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

	type Tab = 'build' | 'extraction' | 'emergency' | 'logistics' | 'radiation' | 'waste';
	let tab = $state<Tab>('build');

	let settingsJson = $derived(JSON.stringify(draft.s));
	let spec = $derived(FUEL_SPECS[draft.fuel]);
	let all = $derived(
		computePlants(
			data.plants.map((p) => (p.id === draft.id ? { ...draft, settings: settingsJson } : p))
		)
	);
	let r = $derived(all.get(draft.id)!);
	let targets = $derived(data.plants.filter((p) => p.fuel === spec.nextTier && p.id !== draft.id));
	const fields = [
		'name',
		'fuel',
		'reactors',
		'clock',
		'wasteTargetId',
		'containers',
		'containerCapacity',
		'location',
		'notes'
	] as const;
	let dirty = $derived(
		fields.some((k) => String(draft[k] ?? '') !== String(data.plant[k] ?? '')) ||
			settingsJson !== JSON.stringify(parseSettings(data.plant.settings))
	);

	let buildings = $derived.by(() => {
		const m = new Map<string, number>();
		for (const st of r.chain.steps) m.set(st.machineName, (m.get(st.machineName) ?? 0) + st.build);
		return [...m.entries()].sort((a, b) => b[1] - a[1]);
	});
	let buildingTotal = $derived(buildings.reduce((t, [, n]) => t + n, 0));

	const keep: SubmitFunction =
		() =>
		async ({ update }) =>
			update({ reset: false });
	const confirmDelete: SubmitFunction = ({ cancel }) => {
		if (!confirm(`Delete plant "${data.plant.name}"?`)) cancel();
	};

	function setRecipe(item: string, id: string) {
		draft.s = { ...draft.s, recipes: { ...draft.s.recipes, [item]: id } };
	}
	function setSloops(recipeId: string, n: number) {
		draft.s = { ...draft.s, sloops: { ...draft.s.sloops, [recipeId]: n } };
	}
	function setNum<K extends keyof PlantSettings>(key: K, value: number) {
		draft.s = { ...draft.s, [key]: Number.isFinite(value) ? value : 0 };
	}
	let newBackup = $state<BackupType>('fuel');

	function duration(min: number | null): string {
		if (min === null) return 'indefinitely';
		if (min < 1) return `${fmt(min * 60, 0)} s`;
		if (min < 120) return `${fmt(min, 0)} min`;
		if (min < 60 * 48) return `${fmt(min / 60, 1)} h`;
		return `${fmt(min / 60 / 24, 1)} days`;
	}
	const rate = (item: string, n: number) => `${fmt(n)}${isLiquid(item) ? ' m³' : ''}/min`;
	const statusIcon = { ok: '●', warn: '▲', bad: '■' } as const;
	const statusClass = { ok: 'good', warn: 'warn', bad: 'bad' } as const;
	const tabs: [Tab, string][] = [
		['build', 'Build plan'],
		['extraction', 'Extraction'],
		['emergency', 'Emergency'],
		['logistics', 'Logistics'],
		['radiation', 'Radiation'],
		['waste', 'Waste']
	];
	let worst = $derived<'ok' | 'warn' | 'bad'>(
		r.emergency.scenarios.some((x) => x.status === 'bad')
			? 'bad'
			: r.emergency.scenarios.some((x) => x.status === 'warn' && x.id !== 'trip')
				? 'warn'
				: 'ok'
	);
</script>

<svelte:head><title>{data.plant.name} · Nuclear · Satis Inc</title></svelte:head>

<form id="plant" method="POST" action="?/update" use:enhance={keep}></form>
<input type="hidden" name="settings" value={settingsJson} form="plant" />

<div class="page-head">
	<div class="grow">
		<div class="kicker">
			<a href="/nuclear">Nuclear</a> / {draft.location || 'Unassigned location'}
		</div>
		<h1>{data.plant.name}</h1>
	</div>
	<span class="badge {draft.fuel}">{spec.label}</span>
	{#if dirty}<span class="warn small">Unsaved changes</span>
	{:else if form?.saved}<span class="good small">Saved</span>{/if}
	<button class="btn" form="plant">Save plant</button>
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
		<div class="label">Supply chain draw</div>
		<div class="value">{fmt(r.consumptionMw, 0)} MW</div>
		<div class="sub">
			{fmt(r.chain.powerMw, 0)} factories · {fmt(r.extractionMw, 0)} mining · {r.extractors} water extractors
		</div>
	</div>
	<div class="stat" style="border-left-color: var(--good)">
		<div class="label">Net output</div>
		<div class="value" class:bad={r.netMw < 0}>{fmt(r.netMw, 0)} MW</div>
		<div class="sub">{buildingTotal} production buildings · {r.chain.sloopsUsed} somersloops</div>
	</div>
	<div class="stat" style="border-left-color: var(--{statusClass[worst]})">
		<div class="label">Emergency readiness</div>
		<div class="value {statusClass[worst]}">
			{worst === 'ok' ? 'Ready' : worst === 'warn' ? 'Limited' : 'At risk'}
		</div>
		<div class="sub">Target autonomy {duration(draft.s.targetMinutes)}</div>
	</div>
</div>

<div class="grid" style="grid-template-columns: 340px 1fr; align-items: start">
	<div class="panel">
		<header><h2>Plant setup</h2></header>
		<div class="body stack">
			<label>Name <input name="name" form="plant" bind:value={draft.name} required /></label>
			<label>Location <input name="location" form="plant" bind:value={draft.location} /></label>
			<label>
				Fuel
				<select
					name="fuel"
					form="plant"
					bind:value={draft.fuel}
					onchange={() => {
						draft.wasteTargetId = null;
					}}
				>
					{#each FUELS as f (f)}<option value={f}>{FUEL_SPECS[f].label}</option>{/each}
				</select>
			</label>
			<div class="form-row">
				<label class="narrow">
					Reactors
					<input name="reactors" form="plant" type="number" min="0" bind:value={draft.reactors} />
				</label>
				<label class="narrow">
					Clock %
					<input
						name="clock"
						form="plant"
						type="number"
						min="1"
						max={MAX_CLOCK}
						step="any"
						bind:value={draft.clock}
					/>
				</label>
			</div>
			<input type="range" min="1" max={MAX_CLOCK} step="0.5" bind:value={draft.clock} />
			<div class="muted small">
				{fmt(r.rodsPerMin, 3)}
				{spec.rodName}/min · {fmt(r.water, 0)} m³/min water
				{#if r.shards > 0}· {r.shards} power shards{/if}
			</div>
			{#if spec.waste}
				<label>
					Send leftover {spec.wasteName} to
					<select name="wasteTargetId" form="plant" bind:value={draft.wasteTargetId}>
						<option value={null}>Nowhere (store it)</option>
						{#each targets as t (t.id)}<option value={t.id}>{t.name}</option>{/each}
					</select>
				</label>
				<div class="form-row">
					<label class="narrow">
						Waste containers
						<input
							name="containers"
							form="plant"
							type="number"
							min="0"
							bind:value={draft.containers}
						/>
					</label>
					<label>
						Per container
						<input
							name="containerCapacity"
							form="plant"
							type="number"
							min="1"
							bind:value={draft.containerCapacity}
						/>
					</label>
				</div>
				<div class="muted small">
					Default {fmt(DEFAULT_CONTAINER_CAPACITY, 0)} = industrial container, 48 × 500.
				</div>
			{:else}
				<input type="hidden" name="containers" form="plant" value={draft.containers} />
				<input
					type="hidden"
					name="containerCapacity"
					form="plant"
					value={draft.containerCapacity}
				/>
			{/if}
			<label>
				Notes <textarea name="notes" form="plant" rows="3" bind:value={draft.notes}></textarea>
			</label>
		</div>
	</div>

	<div class="stack" style="min-width: 0">
		<nav class="tabs">
			{#each tabs as [id, label] (id)}
				<button type="button" class:active={tab === id} onclick={() => (tab = id)}>{label}</button>
			{/each}
		</nav>

		{#if tab === 'build'}
			<BuildPlan
				chain={r.chain}
				externalLabel="waste feed"
				onrecipe={setRecipe}
				onsloops={setSloops}
			/>
		{:else if tab === 'extraction'}
			<ExtractionPlan
				extraction={r.extraction}
				miner={draft.s.miner}
				minerClock={draft.s.minerClock}
				onchange={(miner, minerClock) => (draft.s = { ...draft.s, miner, minerClock })}
				note="Reactor cooling water ({fmt(
					r.water,
					0
				)} m³/min, {r.extractors} extractors) is counted separately."
			/>
		{:else if tab === 'emergency'}
			<div class="grid cols-2" style="align-items: start">
				<div class="panel">
					<header><h2>Scenarios</h2></header>
					<div class="body stack">
						{#each r.emergency.scenarios as sc (sc.id)}
							<div class="scenario {sc.status}">
								<div class="row">
									<span class={statusClass[sc.status]}>{statusIcon[sc.status]}</span>
									<strong>{sc.title}</strong>
									<span class="spacer"></span>
									{#if sc.id !== 'blackstart' && sc.id !== 'trip'}
										<span class="num {statusClass[sc.status]}">{duration(sc.minutes)}</span>
									{/if}
								</div>
								<div class="muted small">{sc.detail}</div>
							</div>
						{/each}
					</div>
				</div>

				<div class="panel">
					<header><h2>Buffers and backup</h2></header>
					<div class="body stack">
						<label>
							Target autonomy (min)
							<input
								type="number"
								min="1"
								value={draft.s.targetMinutes}
								onchange={(e) => setNum('targetMinutes', Number(e.currentTarget.value))}
							/>
						</label>
						<div class="form-row">
							<label>
								Reserve rod containers
								<input
									type="number"
									min="0"
									value={draft.s.rodContainers}
									onchange={(e) => setNum('rodContainers', Number(e.currentTarget.value))}
								/>
							</label>
							<label>
								Industrial fluid buffers
								<input
									type="number"
									min="0"
									value={draft.s.waterBuffers}
									onchange={(e) => setNum('waterBuffers', Number(e.currentTarget.value))}
								/>
							</label>
						</div>
						<label>
							Power storages (100 MWh each)
							<input
								type="number"
								min="0"
								value={draft.s.powerStorages}
								onchange={(e) => setNum('powerStorages', Number(e.currentTarget.value))}
							/>
						</label>
						<div class="form-row">
							<label>
								Rods per reactor slot
								<input
									type="number"
									min="0"
									value={draft.s.internalFuel}
									onchange={(e) => setNum('internalFuel', Number(e.currentTarget.value))}
								/>
							</label>
							<label>
								Waste per reactor slot
								<input
									type="number"
									min="0"
									value={draft.s.internalWaste}
									onchange={(e) => setNum('internalWaste', Number(e.currentTarget.value))}
								/>
							</label>
						</div>
						<div class="muted small">
							Reactor slot sizes are not on the wiki; defaults assume one stack (50 rods, 500
							waste).
						</div>

						<h3>Backup generators</h3>
						{#each draft.s.backup as b, i (i)}
							<div class="row">
								<span>{BACKUP_GENERATORS[b.type].label}</span>
								<span class="spacer"></span>
								<input
									type="number"
									min="0"
									value={b.count}
									style="width: 70px"
									onchange={(e) => {
										const backup = [...draft.s.backup];
										backup[i] = { ...b, count: Math.max(0, Number(e.currentTarget.value)) };
										draft.s = { ...draft.s, backup };
									}}
								/>
								<span class="num muted">{fmt(BACKUP_GENERATORS[b.type].mw * b.count, 0)} MW</span>
								<button
									type="button"
									class="icon-btn"
									title="Remove"
									onclick={() =>
										(draft.s = { ...draft.s, backup: draft.s.backup.filter((_, j) => j !== i) })}
								>
									✕
								</button>
							</div>
						{/each}
						<div class="form-row">
							<label>
								Add generator
								<select bind:value={newBackup}>
									{#each Object.entries(BACKUP_GENERATORS) as [id, g] (id)}
										<option value={id}>{g.label} · {g.mw} MW</option>
									{/each}
								</select>
							</label>
							<button
								type="button"
								class="btn ghost"
								onclick={() =>
									(draft.s = {
										...draft.s,
										backup: [...draft.s.backup, { type: newBackup, count: 1 }]
									})}
							>
								Add
							</button>
						</div>
						<div class="muted small">
							Backup {fmt(r.emergency.backupMw, 0)} MW · storage {fmt(r.emergency.storageMwh, 0)} MWh
							· black start needs {fmt(r.emergency.blackStartMw, 0)} MW
						</div>
						{#if draft.s.backup.some((b) => BACKUP_GENERATORS[b.type].fuel.length)}
							{@const fuels = draft.s.backup.flatMap((b) =>
								BACKUP_GENERATORS[b.type].fuel.map((f) => ({ ...f, rate: f.rate * b.count }))
							)}
							<div class="muted small">
								Backup fuel at full load: {fuels
									.map((f) => `${f.item} ${fmt(f.rate)}/min`)
									.join(', ')}
							</div>
						{/if}
					</div>
				</div>
			</div>
		{:else if tab === 'logistics'}
			<FlowTable flows={r.logistics} />
		{:else if tab === 'radiation'}
			<div class="panel">
				<header>
					<h2>Radiation sources</h2>
					<span class="muted">point-source estimate, walls do not shield</span>
				</header>
				<div class="table-wrap">
					<table>
						<thead>
							<tr>
								<th>Source</th>
								<th class="r">Items</th>
								<th class="r">Activity</th>
								<th class="r">Harmless beyond</th>
								<th class="r">Max damage within</th>
								<th class="r">Iodine filter at 10 m</th>
							</tr>
						</thead>
						<tbody>
							{#each r.radiation as src, i (i)}
								<tr>
									<td>
										{src.label}
										<div class="muted small">{itemName(src.item)}</div>
									</td>
									<td class="r num">{fmt(src.count, 0)}</td>
									<td class="r num">{fmt(src.activity, 0)}</td>
									<td class="r num warn">{fmt(src.safeMetres, 0)} m</td>
									<td class="r num bad">{src.capMetres ? `${fmt(src.capMetres, 1)} m` : '-'}</td>
									<td class="r num">
										{src.filterSecondsAt10m === null
											? 'not needed'
											: `≈ ${duration(src.filterSecondsAt10m / 60)}`}
									</td>
								</tr>
							{/each}
						</tbody>
					</table>
				</div>
				<div class="body muted small">
					Intensity = items × decay × e^(−d/80) / (4πd²), from the wiki. Below 0.2 there is no
					damage; damage caps at 45. Filter times are an estimate (12 s at the cap, proportionally
					longer below it).
				</div>
			</div>
		{:else if tab === 'waste'}
			<div class="grid cols-2" style="align-items: start">
				{#if r.feed}
					{@const pct = r.feed.demand ? r.feed.supplied / r.feed.demand : 1}
					<div class="panel">
						<header>
							<h2>Waste feed</h2>
							<span class="muted">{itemName(r.feed.item)}</span>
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
									<a href="/nuclear/{s.id}">{s.name}</a><span class="spacer"></span>
									<span class="num">{fmt(s.rate)}/min</span>
								</div>
							{:else}
								<div class="muted">
									No plant sends its waste here yet. Pick this plant as the waste target on a
									{FUEL_SPECS[prevTier(draft.fuel)!].label.toLowerCase()} plant.
								</div>
							{/each}
							{#if pct < 0.999}
								<div class="alert bad">
									Short by {fmt(r.feed.demand - r.feed.supplied)}/min. Reactors would only get about
									{fmt(pct * 100, 0)}% of their fuel.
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
							<span class="muted">{itemName(w.item)}</span>
						</header>
						<div class="hazard"></div>
						<div class="body stack">
							<div class="waste-split">
								{#each [{ k: 'Reserved', v: w.reserved, c: 'var(--fluid)' }, { k: 'Recycled to power', v: w.recycled, c: 'var(--good)' }, { k: 'To storage', v: w.stored, c: 'var(--warn)' }] as seg (seg.k)}
									{#if w.produced > 0 && seg.v > 0}
										<span
											style:flex={seg.v}
											style:background={seg.c}
											title="{seg.k}: {fmt(seg.v)}/min"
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
										</td>
										<td class="r num">{fmt(w.reserved)}/min</td>
									</tr>
									<tr>
										<td><i class="sw" style="background: var(--good)"></i>Recycled to power</td>
										<td class="r num">{fmt(w.recycled)}/min</td>
									</tr>
									<tr>
										<td><i class="sw" style="background: var(--warn)"></i>Sent to storage</td>
										<td class="r num">{fmt(w.stored)}/min · {fmt(w.stored * 60, 0)}/h</td>
									</tr>
								</tbody>
							</table>
							{#if r.overReserved}
								<div class="alert bad">Reservations exceed the waste this plant produces.</div>
							{/if}
							{#if w.stored > 0}
								<div class="alert" class:bad={r.storage.capacity === 0}>
									{#if r.storage.capacity === 0}
										No storage planned. Waste can't be sunk; reactors stop once the output backs up.
									{:else}
										{fmt(r.storage.capacity, 0)} capacity fills in
										<strong>
											{duration(r.storage.hoursToFull === null ? null : r.storage.hoursToFull * 60)}
										</strong>.
									{/if}
								</div>
							{:else if w.produced > 0}
								<div class="alert good">All waste is used. Nothing goes to storage.</div>
							{/if}
							{#if r.nextTierPotential}
								<div class="muted small">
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
						<div class="body"><div class="alert good">{spec.rodName}s produce no waste.</div></div>
					</div>
				{/if}
			</div>
		{/if}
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
	.tabs {
		display: flex;
		gap: 2px;
		border-bottom: 2px solid var(--orange);
		flex-wrap: wrap;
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
	.scenario {
		border-left: 3px solid var(--good);
		padding: 0.4rem 0.7rem;
		background: var(--panel-2);
	}
	.scenario.warn {
		border-left-color: var(--warn);
	}
	.scenario.bad {
		border-left-color: var(--bad);
	}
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
