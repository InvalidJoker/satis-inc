<script lang="ts">
	import { enhance, type SubmitFunction } from '$app/forms';
	import { PLUTONIUM_WASTE, URANIUM_WASTE } from '#lib/domain.ts';
	import { fmt } from '#lib/data/items.ts';
	import { SLOOP_SLOTS, itemName, isLiquid, recipesFor } from '#lib/data/game/index.ts';
	import {
		BACKUP_GENERATORS,
		DEFAULT_CONTAINER_CAPACITY,
		FUEL_SPECS,
		MAX_CLOCK,
		REACTOR_MW,
		type BackupType
	} from '#lib/data/nuclear.ts';
	import { computePlant, parseSettings, type PlantSettings } from '#lib/nuclear-calc.ts';
	import BuildPlan from '#lib/components/BuildPlan.svelte';
	import ExtractionPlan from '#lib/components/ExtractionPlan.svelte';
	import FlowTable from '#lib/components/FlowTable.svelte';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();

	// Only reset the draft when this plant changes.
	const fromData = () => ({ ...data.plant, s: parseSettings(data.plant.settings) });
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

	type Tab = 'cycle' | 'build' | 'extraction' | 'emergency' | 'logistics';
	let tab = $state<Tab>('cycle');

	let settingsJson = $derived(JSON.stringify(draft.s));
	let r = $derived(computePlant({ ...draft, settings: settingsJson }, data.recipes));
	let burnsPlutonium = $derived(draft.uraniumWaste === 'plutonium');
	const fields = [
		'name',
		'reactors',
		'clock',
		'uraniumWaste',
		'plutoniumWaste',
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
	const U_WASTE_LABEL = {
		plutonium: 'Burn as plutonium',
		sink: 'Plutonium rods into the AWESOME Sink',
		store: 'Store it'
	} as const;
	const PU_WASTE_LABEL = { ficsonium: 'Burn as ficsonium', store: 'Store it' } as const;
	/** Where a tier's waste goes. */
	function destination(fuel: string): string {
		if (fuel === 'uranium') {
			return { plutonium: 'plutonium reactors', sink: 'AWESOME Sink', store: 'storage' }[
				draft.uraniumWaste
			];
		}
		return draft.plutoniumWaste === 'ficsonium' ? 'ficsonium reactors' : 'storage';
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
		['cycle', 'Fuel cycle'],
		['build', 'Build plan'],
		['extraction', 'Extraction'],
		['emergency', 'Emergency'],
		['logistics', 'Logistics']
	];
	let worst = $derived<'ok' | 'warn' | 'bad'>(
		[...r.overflows.map((o) => o.status), r.backup.status].reduce(
			(w, st) => (st === 'bad' || w === 'bad' ? 'bad' : st === 'warn' ? 'warn' : w),
			'ok'
		)
	);
	/** Generators of the selected type still needed to cover the facility load. */
	let missing = $derived(
		Math.ceil(
			Math.max(0, r.backup.loadMw - r.backup.backupMw) / BACKUP_GENERATORS[newBackup].mw - 1e-9
		)
	);
</script>

<svelte:head><title>{data.plant.name} · Nuclear · Satis Inc</title></svelte:head>

<form id="plant" method="POST" action="?/update" use:enhance={keep}></form>
<input type="hidden" name="id" value={data.plant.id} form="plant" />
<input type="hidden" name="settings" value={settingsJson} form="plant" />

<div class="page-head">
	<div class="grow">
		<div class="kicker">
			Nuclear / {draft.location || 'Unassigned location'}
		</div>
		<h1>{data.plant.name}</h1>
	</div>
	{#if dirty}<span class="warn small">Unsaved changes</span>
	{:else if form?.saved}<span class="good small">Saved</span>{/if}
	<button class="btn" form="plant">Save plant</button>
</div>

{#if form?.error}<div class="alert bad" style="margin-bottom: 1rem">{form.error}</div>{/if}

<div class="grid cols-4" style="margin-bottom: 1rem">
	<div class="stat" style="border-left-color: var(--nuke)">
		<div class="label">Gross output</div>
		<div class="value">{fmt(r.powerMw, 0)} MW</div>
		<div class="sub">{r.reactors} reactors × up to {fmt(REACTOR_MW * r.factor, 0)} MW</div>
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
		<div class="sub">
			{r.overflows.filter((o) => o.status !== 'ok').length} overflow risks · backup
			{fmt(r.backup.loadMw ? (r.backup.backupMw / r.backup.loadMw) * 100 : 100, 0)}%
		</div>
	</div>
</div>

<div class="grid" style="grid-template-columns: 340px 1fr; align-items: start">
	<div class="panel">
		<header><h2>Plant setup</h2></header>
		<div class="body stack">
			<label>Name <input name="name" form="plant" bind:value={draft.name} required /></label>
			<label>Location <input name="location" form="plant" bind:value={draft.location} /></label>
			<div class="form-row">
				<label class="narrow">
					Uranium reactors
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
				Same clock for every reactor. {fmt(r.water, 0)} m³/min water
				{#if r.shards > 0}· {r.shards} power shards{/if}
			</div>
			<label>
				Uranium waste
				<select name="uraniumWaste" form="plant" bind:value={draft.uraniumWaste}>
					{#each URANIUM_WASTE as m (m)}<option value={m}>{U_WASTE_LABEL[m]}</option>{/each}
				</select>
			</label>
			{#if burnsPlutonium}
				<label>
					Plutonium waste
					<select name="plutoniumWaste" form="plant" bind:value={draft.plutoniumWaste}>
						{#each PLUTONIUM_WASTE as m (m)}<option value={m}>{PU_WASTE_LABEL[m]}</option>{/each}
					</select>
				</label>
			{:else}
				<input type="hidden" name="plutoniumWaste" form="plant" value={draft.plutoniumWaste} />
			{/if}
			<div class="muted small">
				Nuclear waste can't be sunk. Plutonium rods are the only sinkable nuclear item; plutonium
				waste can only become ficsonium or be stored.
			</div>
			{#if r.stored}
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

		{#if tab === 'cycle'}
			<div class="panel">
				<header>
					<h2>Fuel cycle</h2>
					<span class="muted">all reactors at {fmt(draft.clock, 1)}%</span>
				</header>
				<div class="hazard"></div>
				<div class="table-wrap">
					<table>
						<thead>
							<tr>
								<th>Fuel</th>
								<th class="r">Reactors</th>
								<th class="r">Rods made</th>
								<th class="r">Power</th>
								<th>Waste</th>
							</tr>
						</thead>
						<tbody>
							{#each r.tiers as t (t.fuel)}
								{@const spec = FUEL_SPECS[t.fuel]}
								<tr class:off={t.rods <= 1e-9}>
									<td><span class="badge {t.fuel}">{spec.label}</span></td>
									<td class="r num">
										{t.built}
										{#if Math.abs(t.reactors - t.built) > 1e-6}
											<div class="muted small">{fmt(t.reactors, 2)} fueled</div>
										{/if}
									</td>
									<td class="r num">{fmt(t.rods, 3)}/min</td>
									<td class="r num">{fmt(t.powerMw, 0)} MW</td>
									<td>
										{#if spec.waste && t.waste > 1e-9}
											<span class="num">{fmt(t.waste)}/min</span> → {destination(t.fuel)}
										{:else}
											<span class="muted">-</span>
										{/if}
									</td>
								</tr>
							{/each}
						</tbody>
					</table>
				</div>
				<div class="body stack">
					{#if r.sunk.rods > 1e-9}
						<div class="alert">
							{fmt(r.sunk.rods, 3)} plutonium rods/min into the AWESOME Sink:
							<strong class="num">{fmt(r.sunk.points, 0)}</strong> points/min.
						</div>
					{/if}
					{#if r.stored}
						<div class="alert" class:bad={r.storage.capacity === 0}>
							{fmt(r.stored.rate)}/min {itemName(r.stored.item)} goes to storage.
							{#if r.storage.capacity === 0}
								No containers planned; the reactors stop once the output backs up.
							{:else}
								{fmt(r.storage.capacity, 0)} capacity fills in
								<strong>
									{duration(r.storage.hoursToFull === null ? null : r.storage.hoursToFull * 60)}
								</strong>.
							{/if}
						</div>
					{:else if r.reactors > 0}
						<div class="alert good">All waste is processed. Nothing goes to storage.</div>
					{/if}
					{#if r.tiers.some((t) => t.built - t.reactors > 1e-6)}
						<div class="muted small">
							Waste only fuels part of the last reactor in a tier; it runs below full output.
						</div>
					{/if}
				</div>
			</div>
		{:else if tab === 'build'}
			<BuildPlan chain={r.chain} externalLabel="from reactors" onsloops={setSloops} />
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
					<header>
						<h2>Overflow risks</h2>
						<span class="muted">what stops the plant when it can't get out</span>
					</header>
					<div class="body stack">
						{#each r.overflows as o (o.item)}
							<div class="scenario {o.status}">
								<div class="row">
									<span class={statusClass[o.status]}>{statusIcon[o.status]}</span>
									<strong>{itemName(o.item)}</strong>
									<span class="muted num">{rate(o.item, o.rate)} → {o.destination}</span>
									<span class="spacer"></span>
									<span class="num {statusClass[o.status]}">
										{o.minutes > 0 ? `stops in ${duration(o.minutes)}` : 'stops at once'}
									</span>
								</div>
								<div class="muted small">{o.detail}</div>
							</div>
						{:else}
							<div class="muted">Nothing leaves the plant.</div>
						{/each}
						<div class="form-row">
							<label>
								Waste per reactor slot
								<input
									type="number"
									min="0"
									value={draft.s.internalWaste}
									onchange={(e) => setNum('internalWaste', Number(e.currentTarget.value))}
								/>
							</label>
							<label>
								Risk below (min)
								<input
									type="number"
									min="1"
									value={draft.s.targetMinutes}
									onchange={(e) => setNum('targetMinutes', Number(e.currentTarget.value))}
								/>
							</label>
						</div>
						<div class="muted small">
							The reactor waste slot size is not on the wiki; 500 assumes one stack.
						</div>
					</div>
				</div>

				<div class="panel">
					<header>
						<h2>Backup power</h2>
						<span class="muted">nuclear facility only, cut off from the world grid</span>
					</header>
					<div class="body stack">
						<div class="row">
							<span>Facility load</span><span class="spacer"></span>
							<strong class="num">{fmt(r.backup.loadMw, 0)} MW</strong>
						</div>
						<div class="muted small">
							{fmt(r.chain.powerMw, 0)} MW factories · {fmt(r.extractionMw, 0)} MW mining ·
							{r.extractors} water extractors
						</div>
						<div class="bar">
							<span
								style:width="{Math.min(
									100,
									r.backup.loadMw ? (r.backup.backupMw / r.backup.loadMw) * 100 : 100
								)}%"
								style:background="var(--{statusClass[r.backup.status]})"
							></span>
						</div>
						<div class="scenario {r.backup.status}">
							<div class="row">
								<span class={statusClass[r.backup.status]}>{statusIcon[r.backup.status]}</span>
								<strong>Backup {fmt(r.backup.backupMw, 0)} MW</strong>
								<span class="spacer"></span>
								<span class="num {statusClass[r.backup.status]}">
									{r.backup.minutes === null
										? 'covers the load'
										: `storage lasts ${duration(r.backup.minutes)}`}
								</span>
							</div>
							<div class="muted small">
								{#if r.backup.minutes === null}
									The reactors keep running and power the world again once reconnected.
								{:else}
									Short by {fmt(r.backup.loadMw - r.backup.backupMw, 0)} MW. {fmt(
										r.backup.storageMwh,
										0
									)} MWh of power storage covers the gap; then the fuel chain stops.
								{/if}
							</div>
						</div>
						<div class="scenario {r.backup.backupMw >= r.backup.blackStartMw ? 'ok' : 'bad'}">
							<div class="row"><strong>Black start</strong></div>
							<div class="muted small">
								{r.extractors} water extractors need {fmt(r.backup.blackStartMw, 0)} MW before the first
								reactor produces power.
							</div>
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
										backup: [...draft.s.backup, { type: newBackup, count: Math.max(1, missing) }]
									})}
							>
								Add {Math.max(1, missing)}
							</button>
						</div>
						{#if missing > 0}
							<div class="muted small">
								{missing} × {BACKUP_GENERATORS[newBackup].label} would cover the rest of the load.
							</div>
						{/if}
						<label>
							Power storages (100 MWh each)
							<input
								type="number"
								min="0"
								value={draft.s.powerStorages}
								onchange={(e) => setNum('powerStorages', Number(e.currentTarget.value))}
							/>
						</label>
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
	tr.off {
		opacity: 0.45;
	}
</style>
