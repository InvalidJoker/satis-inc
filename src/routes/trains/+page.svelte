<script lang="ts">
	import { enhance } from '$app/forms';
	import type { SubmitFunction } from '$app/forms';
	import { fmt, fmtRate } from '#lib/data/items.ts';
	import { inspect } from '#lib/inspector.svelte.ts';
	import { FLOW_LABEL, TRAIN_FLOWS } from '#lib/domain.ts';
	import ItemLabel from '#lib/components/ItemLabel.svelte';
	import { FREIGHT_CAR_SLOTS, computeLine } from '#lib/train-calc.ts';
	import { buildGraph } from '#lib/rail.ts';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();

	let stationById = $derived(new Map(data.stations.map((s) => [s.id, s])));
	let factoryName = $derived(new Map(data.factories.map((f) => [f.id, f.name])));
	let entityNames = $derived(new Map(data.entities.map((e) => [e.id, e.name])));
	const entityName = (id: string) => entityNames.get(id) ?? 'Unknown';
	const carried = (lineId: string) => data.connections.filter((c) => c.lineId === lineId);

	let entityById = $derived(new Map(data.entities.map((e) => [e.id, e])));
	let graph = $derived(
		buildGraph(
			data.tracks.map((t) => t.points),
			data.stations
		)
	);
	let results = $derived(
		new Map(data.lines.map((l) => [l.id, computeLine(l, stationById, graph)]))
	);

	/** Items the station's factory makes (pick-up) or needs (delivery), with what is left. */
	function choices(stationId: string) {
		const st = stationById.get(stationId);
		const e = st?.factoryId ? entityById.get(st.factoryId) : undefined;
		if (!st || !e) return [];
		const used = new Map<string, number>();
		for (const l of data.lines)
			for (const stop of l.stops)
				if (stop.stationId === stationId)
					for (const c of stop.cargo) used.set(c.item, (used.get(c.item) ?? 0) + c.rate);
		return (st.flow === 'out' ? e.outputs : e.inputs).map((p) => ({
			item: p.item,
			total: p.rate,
			used: used.get(p.item) ?? 0,
			left: Math.max(0, p.rate - (used.get(p.item) ?? 0))
		}));
	}
	let picks = $state<Record<string, string>>({});
	/** Edit forms keep their values instead of resetting to the old ones. */
	const keep: SubmitFunction =
		() =>
		({ update }) =>
			update({ reset: false });

	let linesAt = $derived.by(() => {
		const m = new Map<string, { name: string; color: string }[]>();
		for (const l of data.lines) {
			for (const s of l.stops)
				m.set(s.stationId, [...(m.get(s.stationId) ?? []), { name: l.name, color: l.color }]);
		}
		return m;
	});
</script>

<svelte:head><title>Trains · Satis Inc</title></svelte:head>

<div class="page-head">
	<div class="grow">
		<div class="kicker">Logistics</div>
		<h1>Trains</h1>
	</div>
	<a class="btn ghost" href="/map">Open map</a>
</div>

{#if form?.error}<div class="alert bad" style="margin-bottom: 1rem">{form.error}</div>{/if}

<div class="grid" style="grid-template-columns: 1fr 380px; align-items: start">
	<div class="stack">
		{#each data.lines as line (line.id)}
			{@const res = results.get(line.id)!}
			<div class="panel" id={line.id}>
				<header style:border-top="3px solid {line.color}">
					<h2>{line.name}</h2>
					<span class="muted">
						{line.stops.length} stops · {line.trains} trains · ≈ {fmt(results.get(line.id)!.km, 1)} km
						round trip
					</span>
				</header>
				<div class="body stack">
					<form method="POST" action="?/updateLine" use:enhance={keep} class="form-row">
						<input type="hidden" name="id" value={line.id} />
						<label>Name <input name="name" value={line.name} required /></label>
						<label class="narrow">
							Color <input name="color" type="color" value={line.color} />
						</label>
						<label class="narrow">
							Trains <input name="trains" type="number" min="0" value={line.trains} />
						</label>
						<label class="narrow">
							Freight cars
							<input name="freightCars" type="number" min="0" value={line.freightCars} />
						</label>
						<label class="narrow">
							Fluid cars <input name="fluidCars" type="number" min="0" value={line.fluidCars} />
						</label>
						<label class="narrow">
							Round trip min
							<input
								name="tripMinutes"
								type="number"
								min="0"
								step="any"
								value={line.tripMinutes ?? ''}
								placeholder="≈ {fmt(results.get(line.id)!.estimate, 1)}"
							/>
						</label>
						<label>Notes <input name="notes" value={line.notes} /></label>
						<button class="btn ghost">Save</button>
						<button
							class="btn ghost danger"
							formaction="?/deleteLine"
							onclick={(e) => {
								if (!confirm(`Delete line "${line.name}"?`)) e.preventDefault();
							}}
						>
							Delete
						</button>
					</form>

					<ol class="stops">
						{#each line.stops as stop, i (stop.id)}
							{@const st = stationById.get(stop.stationId)}
							{@const opts = choices(stop.stationId)}
							<li>
								<span class="pin" style:background={line.color}>{i + 1}</span>
								<div class="grow">
									<strong>{st?.name ?? 'Unknown station'}</strong>
									{#if st?.factoryId}<span class="muted small">
											· {st.flow === 'in' ? 'to' : 'from'}
											{factoryName.get(st.factoryId)}
										</span>{/if}
									{#each stop.cargo as c (c.id)}
										<div class="cargo">
											<span class="muted small">{st?.flow === 'out' ? 'load' : 'unload'}</span>
											<ItemLabel item={c.item} size={16} />
											<span class="spacer"></span>
											<form method="POST" action="?/updateCargo" use:enhance={keep} class="row">
												<input type="hidden" name="id" value={c.id} />
												<input
													class="rate"
													name="rate"
													type="number"
													min="0"
													step="any"
													value={c.rate}
													onchange={(e) => e.currentTarget.form?.requestSubmit()}
												/>
												<span class="muted small">/min</span>
												<button class="icon-btn" formaction="?/removeCargo" title="Remove">
													✕
												</button>
											</form>
										</div>
									{/each}
									{#if opts.some((o) => o.used > o.total + 1e-6)}
										<div class="bad small">
											More cargo than the factory {st?.flow === 'out' ? 'makes' : 'needs'}.
										</div>
									{/if}
									{#if opts.length}
										{@const sel = opts.find((o) => o.item === picks[stop.id]) ?? opts[0]}
										<form method="POST" action="?/addCargo" use:enhance class="cargo">
											<input type="hidden" name="stopId" value={stop.id} />
											<select name="item" bind:value={picks[stop.id]}>
												{#each opts as o (o.item)}
													<option value={o.item}>
														{o.item} · {fmtRate(o.item, o.left)} of {fmtRate(o.item, o.total)} left
													</option>
												{/each}
											</select>
											{#key sel.item}
												<input
													class="rate"
													name="rate"
													type="number"
													min="0"
													step="any"
													value={Number(sel.left.toFixed(3))}
												/>
											{/key}
											<button class="icon-btn" title="Add cargo">＋</button>
										</form>
									{:else if st && !st.factoryId}
										<div class="muted small">Link the station to a factory to pick cargo.</div>
									{:else if st?.factoryId}
										<div class="muted small">
											{factoryName.get(st.factoryId)} has no planned {st.flow === 'out'
												? 'outputs'
												: 'inputs'}.
										</div>
									{/if}
								</div>
								<form method="POST" action="?/moveStop" use:enhance class="row">
									<input type="hidden" name="id" value={stop.id} />
									<button class="icon-btn" name="dir" value="up" title="Move up" disabled={i === 0}>
										▲
									</button>
									<button
										class="icon-btn"
										name="dir"
										value="down"
										title="Move down"
										disabled={i === line.stops.length - 1}
									>
										▼
									</button>
									<button class="icon-btn" formaction="?/removeStop" title="Remove stop">✕</button>
								</form>
							</li>
						{:else}
							<li class="muted">No stops yet.</li>
						{/each}
					</ol>

					{#if res.items.length}
						<div class="capacity">
							<div class="row small">
								<span>
									Round trip {fmt(res.trip, 1)} min
									{line.tripMinutes === null
										? res.offTrack
											? `(estimate at 120 km/h + 27 s per stop; ${res.offTrack} legs off the drawn tracks counted as straight lines)`
											: '(estimate along drawn tracks at 120 km/h + 27 s per stop)'
										: '(measured)'}
								</span>
							</div>
							<table>
								<thead>
									<tr>
										<th>Item</th><th class="r">Loaded</th><th class="r">Unloaded</th><th class="r">
											Per train
										</th>
									</tr>
								</thead>
								<tbody>
									{#each res.items as f (f.item)}
										<tr>
											<td><ItemLabel item={f.item} size={16} /></td>
											<td class="r num">{fmtRate(f.item, f.loaded)}</td>
											<td class="r num" class:bad={Math.abs(f.loaded - f.unloaded) > 1e-6}>
												{fmtRate(f.item, f.unloaded)}
											</td>
											<td class="r num">{f.space} {f.liquid ? 'fluid cars' : 'slots'}</td>
										</tr>
									{/each}
								</tbody>
							</table>
							<div class="row small">
								<span>Freight slots</span><span class="spacer"></span>
								<span class="num" class:bad={!res.slotsOk}>
									{res.slots} / {line.freightCars * FREIGHT_CAR_SLOTS}
								</span>
							</div>
							<div class="bar">
								<span
									style:width="{Math.min(
										100,
										line.freightCars
											? (res.slots / (line.freightCars * FREIGHT_CAR_SLOTS)) * 100
											: res.slots
												? 100
												: 0
									)}%"
									style:background={res.slotsOk ? 'var(--good)' : 'var(--bad)'}
								></span>
							</div>
							{#if res.fluidCars || line.fluidCars}
								<div class="row small">
									<span>Fluid cars</span><span class="spacer"></span>
									<span class="num" class:bad={!res.fluidOk}>
										{res.fluidCars} / {line.fluidCars}
									</span>
								</div>
							{/if}
							{#if !res.slotsOk || !res.fluidOk}
								<div class="alert bad">
									Too much cargo: needs {Math.ceil(res.slots / FREIGHT_CAR_SLOTS)} freight cars{res.fluidCars
										? ` and ${res.fluidCars} fluid cars`
										: ''} per train, or more trains.
								</div>
							{:else}
								<div class="alert good">The trains can carry this cargo.</div>
							{/if}
							{#if !res.balanced}
								<div class="alert">Loaded and unloaded amounts differ for some items.</div>
							{/if}
						</div>
					{/if}

					{#if carried(line.id).length}
						<h3>Carries</h3>
						<ul class="carries">
							{#each carried(line.id) as c (c.id)}
								<li>
									<button class="ent" onclick={() => inspect(c.sourceId)}>
										{entityName(c.sourceId)}
									</button>
									→
									<button class="ent" onclick={() => inspect(c.targetId)}>
										{entityName(c.targetId)}
									</button>
									<span class="spacer"></span>
									<ItemLabel item={c.item} size={16} />
									<span class="num">{fmtRate(c.item, c.rate)}</span>
								</li>
							{/each}
						</ul>
					{/if}

					{#if data.stations.length}
						<form method="POST" action="?/addStop" use:enhance class="form-row">
							<input type="hidden" name="lineId" value={line.id} />
							<label>
								Add stop
								<select name="stationId" required>
									{#each data.stations as s (s.id)}<option value={s.id}>{s.name}</option>{/each}
								</select>
							</label>
							<button class="btn ghost">Add stop</button>
						</form>
					{/if}
				</div>
			</div>
		{:else}
			<div class="panel">
				<div class="body muted">
					No train lines yet. Add stations on the map, then create a line.
				</div>
			</div>
		{/each}

		<div class="panel">
			<header><h2>New line</h2></header>
			<form method="POST" action="?/addLine" use:enhance class="body form-row">
				<label>Name <input name="name" required placeholder="e.g. Steel loop" /></label>
				<label class="narrow">Color <input name="color" type="color" value="#4fb7d9" /></label>
				<label class="narrow">Trains <input name="trains" type="number" min="0" value="1" /></label>
				<button class="btn">Create line</button>
			</form>
		</div>
	</div>

	<div class="stack">
		<div class="panel">
			<header>
				<h2>Stations</h2>
				<span class="muted">{data.stations.length}</span>
			</header>
			<div class="body stack">
				{#each data.stations as s (s.id)}
					<form method="POST" action="?/updateStation" use:enhance={keep} class="station stack">
						<input type="hidden" name="id" value={s.id} />
						<div class="row">
							<input name="name" value={s.name} required class="grow" />
							<button class="icon-btn" title="Save">✓</button>
							<button
								class="icon-btn"
								formaction="?/deleteStation"
								title="Delete station"
								onclick={(e) => {
									if (!confirm(`Delete station "${s.name}"? It is removed from every line.`))
										e.preventDefault();
								}}
							>
								✕
							</button>
						</div>
						<div class="form-row">
							<select name="factoryId" value={s.factoryId ?? ''}>
								<option value="">No factory</option>
								{#each data.factories as f (f.id)}<option value={f.id}>{f.name}</option>{/each}
							</select>
							<select name="flow" value={s.flow}>
								{#each TRAIN_FLOWS as f (f)}<option value={f}>{FLOW_LABEL[f]}</option>{/each}
							</select>
						</div>
						<input type="hidden" name="notes" value={s.notes} />
						<div class="row small">
							{#each linesAt.get(s.id) ?? [] as l, i (i)}<span
									class="tag"
									style:border-color={l.color}
								>
									{l.name}
								</span>{/each}
							<span class="spacer"></span>
							<span class="muted num">{fmt(s.x / 100, 0)}, {fmt(s.y / 100, 0)} m</span>
						</div>
					</form>
				{:else}
					<div class="muted">
						Use "Add station" on the <a href="/map">map</a> to place stations.
					</div>
				{/each}
			</div>
		</div>
	</div>
</div>

<style>
	.carries {
		margin-bottom: 0.6rem;
	}
	.carries .ent {
		background: none;
		border: 0;
		padding: 0;
		color: var(--orange);
		font: inherit;
		cursor: pointer;
	}
	.carries .ent:hover {
		text-decoration: underline;
	}
	.stops {
		list-style: none;
		margin: 0;
		padding: 0;
		display: grid;
		gap: 0.5rem;
	}
	.stops li {
		display: flex;
		align-items: flex-start;
		gap: 0.7rem;
		background: var(--panel-2);
		padding: 0.5rem 0.6rem;
	}
	.pin {
		display: grid;
		place-items: center;
		min-width: 24px;
		height: 24px;
		border-radius: 50%;
		color: #111;
		font-weight: 700;
		font-family: var(--font-mono);
		font-size: 0.8rem;
	}
	.cargo {
		display: flex;
		gap: 0.3rem;
		margin-top: 0.3rem;
	}
	.cargo input {
		flex: 1;
		padding: 0.25rem 0.4rem;
		font-size: 0.85rem;
	}
	.station {
		border-left: 3px solid var(--fluid);
		padding-left: 0.6rem;
	}
	.tag {
		border: 1px solid;
		padding: 0 0.35rem;
		font-size: 0.75rem;
	}
	.grow {
		flex: 1;
		min-width: 0;
	}
</style>
