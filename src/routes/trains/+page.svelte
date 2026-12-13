<script lang="ts">
	import { enhance } from '$app/forms';
	import { fmt, fmtRate } from '#lib/data/items.ts';
	import { inspect } from '#lib/inspector.svelte.ts';
	import ItemLabel from '#lib/components/ItemLabel.svelte';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();

	let stationById = $derived(new Map(data.stations.map((s) => [s.id, s])));
	let factoryName = $derived(new Map(data.factories.map((f) => [f.id, f.name])));
	let entityNames = $derived(new Map(data.entities.map((e) => [e.id, e.name])));
	const entityName = (id: string) => entityNames.get(id) ?? 'Unknown';
	const carried = (lineId: string) => data.connections.filter((c) => c.lineId === lineId);

	/** Straight-line round trip through all stops, in km. */
	function roundTrip(stops: { stationId: string }[]) {
		const pts = stops.map((s) => stationById.get(s.stationId)).filter((s) => !!s);
		if (pts.length < 2) return 0;
		let d = 0;
		for (let i = 0; i < pts.length; i++) {
			const a = pts[i];
			const b = pts[(i + 1) % pts.length];
			d += Math.hypot(a.x - b.x, a.y - b.y);
		}
		return d / 100_000;
	}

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
			<div class="panel" id={line.id}>
				<header style:border-top="3px solid {line.color}">
					<h2>{line.name}</h2>
					<span class="muted">
						{line.stops.length} stops · {line.trains} trains · ≈ {fmt(roundTrip(line.stops), 1)} km round
						trip
					</span>
				</header>
				<div class="body stack">
					<form method="POST" action="?/updateLine" use:enhance class="form-row">
						<input type="hidden" name="id" value={line.id} />
						<label>Name <input name="name" value={line.name} required /></label>
						<label class="narrow">
							Color <input name="color" type="color" value={line.color} />
						</label>
						<label class="narrow">
							Trains <input name="trains" type="number" min="0" value={line.trains} />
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
							<li>
								<span class="pin" style:background={line.color}>{i + 1}</span>
								<div class="grow">
									<strong>{st?.name ?? 'Unknown station'}</strong>
									{#if st?.factoryId}<span class="muted small">
											· {factoryName.get(st.factoryId)}
										</span>{/if}
									<form method="POST" action="?/updateStop" use:enhance class="cargo">
										<input type="hidden" name="id" value={stop.id} />
										<input
											name="cargo"
											value={stop.cargo}
											placeholder="Cargo, e.g. load Steel Beam 120/min, unload Coal"
										/>
										<button class="icon-btn" title="Save cargo">✓</button>
									</form>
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
							<label>Cargo <input name="cargo" placeholder="optional" /></label>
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
					<form method="POST" action="?/updateStation" use:enhance class="station stack">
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
						<select name="factoryId" value={s.factoryId ?? ''}>
							<option value="">No factory</option>
							{#each data.factories as f (f.id)}<option value={f.id}>{f.name}</option>{/each}
						</select>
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
	.small {
		font-size: 0.82rem;
	}
	.carries {
		list-style: none;
		margin: 0 0 0.6rem;
		padding: 0;
	}
	.carries li {
		display: flex;
		align-items: center;
		gap: 0.4rem;
		padding: 0.2rem 0;
		font-size: 0.88rem;
		border-bottom: 1px solid var(--panel-2);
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
	.carries .spacer {
		flex: 1;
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
