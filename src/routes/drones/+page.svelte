<script lang="ts">
	import { enhance } from '$app/forms';
	import { fmt, fmtRate } from '#lib/data/items.ts';
	import { DRONE_FUELS, FLOW_LABEL, PORT_FLOWS } from '#lib/domain.ts';
	import { DRONE_FUEL, DRONE_DOCK_SECONDS } from '#lib/data/drones.ts';
	import { itemName } from '#lib/data/game/index.ts';
	import { DRONE_SLOTS, droneRoute } from '#lib/drone-calc.ts';
	import { inspect } from '#lib/inspector.svelte.ts';
	import ItemLabel from '#lib/components/ItemLabel.svelte';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();

	let entityNames = $derived(new Map(data.entities.map((e) => [e.id, e.name])));
	const entityName = (id: string) => entityNames.get(id) ?? 'Unknown';
	let portName = $derived(new Map(data.ports.map((p) => [p.id, p.name])));
	let routes = $derived(
		data.ports.map((p) => ({ port: p, r: droneRoute(p, data.ports, data.connections) }))
	);
</script>

<svelte:head><title>Drones · Satis Inc</title></svelte:head>

<div class="page-head">
	<div class="grow">
		<div class="kicker">Logistics</div>
		<h1>Drones</h1>
	</div>
	<a class="btn ghost" href="/map">Add ports on the map</a>
</div>

{#if form?.error}<div class="alert bad" style="margin-bottom: 1rem">{form.error}</div>{/if}

<p class="muted intro">
	Each port has one drone that flies to one destination port and carries {DRONE_SLOTS} slots each way.
	Round trips count {DRONE_DOCK_SECONDS} s for each take-off and landing plus straight-line flight at
	the fuel's speed. Fuel use per trip is not on the wiki for 1.0, so it is not calculated.
</p>

<div class="ports">
	{#each routes as { port: p, r } (p.id)}
		{@const incoming = data.ports.filter((o) => o.targetId === p.id)}
		<div class="panel">
			<header>
				<h2>{p.name}</h2>
				<span class="muted">
					{#if r.roundTrip !== null}
						{fmt(r.metres / 1000, 2)} km · {fmt(r.roundTrip, 1)} min round trip
					{:else}no destination{/if}
				</span>
			</header>
			<div class="body stack">
				<form method="POST" action="?/update" use:enhance class="stack">
					<input type="hidden" name="id" value={p.id} />
					<div class="form-row">
						<label>Name <input name="name" value={p.name} required /></label>
						<label>
							Fuel
							<select name="fuel" value={p.fuel}>
								{#each DRONE_FUELS as f (f)}
									<option value={f}>
										{itemName(DRONE_FUEL[f].item)} · {DRONE_FUEL[f].speed} m/s
									</option>
								{/each}
							</select>
						</label>
					</div>
					<div class="form-row">
						<label>
							Flies to
							<select name="targetId" value={p.targetId ?? ''}>
								<option value="">Nowhere yet</option>
								{#each data.ports.filter((o) => o.id !== p.id) as o (o.id)}
									<option value={o.id}>{o.name}</option>
								{/each}
							</select>
						</label>
						<label>
							Serves
							<select name="entityId" value={p.entityId ?? ''}>
								<option value="">Nothing</option>
								{#each data.entities as e (e.id)}<option value={e.id}>{e.name}</option>{/each}
							</select>
						</label>
					</div>
					<div class="form-row">
						<label>
							Direction
							<select name="flow" value={p.flow}>
								{#each PORT_FLOWS as f (f)}<option value={f}>{FLOW_LABEL[f]}</option>{/each}
							</select>
						</label>
						<label>Notes <input name="notes" value={p.notes} /></label>
					</div>
					<div class="row">
						<button class="btn">Save</button>
						<span class="spacer"></span>
						<button
							class="btn danger"
							formaction="?/delete"
							onclick={(e) => {
								if (!confirm(`Delete drone port "${p.name}"?`)) e.preventDefault();
							}}
						>
							Delete
						</button>
					</div>
				</form>

				{#if r.roundTrip !== null}
					{#each [['out', `To ${portName.get(p.targetId!)}`, r.slotsOut], ['back', 'Back home', r.slotsBack]] as const as [dir, label, used] (dir)}
						<div>
							<div class="row small">
								<span>{label}</span><span class="spacer"></span>
								<span class="num" class:bad={used > DRONE_SLOTS}>{used} / {DRONE_SLOTS} slots</span>
							</div>
							<div class="bar">
								<span
									style:width="{Math.min(100, (used / DRONE_SLOTS) * 100)}%"
									style:background={used > DRONE_SLOTS ? 'var(--bad)' : 'var(--good)'}
								></span>
							</div>
						</div>
					{/each}
					{#if r.slotsOut > DRONE_SLOTS || r.slotsBack > DRONE_SLOTS}
						<div class="alert bad">
							More than one drone can carry. Split the supply lines over more ports or use a faster
							fuel.
						</div>
					{/if}
				{/if}

				{#if r.carried.length}
					<h3>Carries</h3>
					<ul class="carries">
						{#each r.carried as c (c.conn.id)}
							<li>
								<button class="ent" onclick={() => inspect(c.conn.sourceId)}>
									{entityName(c.conn.sourceId)}
								</button>
								→
								<button class="ent" onclick={() => inspect(c.conn.targetId)}>
									{entityName(c.conn.targetId)}
								</button>
								<span class="spacer"></span>
								<ItemLabel item={c.conn.item} size={16} />
								<span class="num">{fmtRate(c.conn.item, c.conn.rate)}</span>
								<span class="muted num">{fmt(c.slots, 1)} slots</span>
							</li>
						{/each}
					</ul>
				{:else}
					<div class="muted small">
						No supply lines yet. Pick this drone for a drone supply line on the graph.
					</div>
				{/if}
				{#if incoming.length}
					<div class="muted small">
						Destination of {incoming.map((o) => o.name).join(', ')}.
					</div>
				{/if}
			</div>
		</div>
	{:else}
		<div class="panel">
			<div class="empty">No drone ports yet. Add them on the map.</div>
		</div>
	{/each}
</div>

<style>
	.intro {
		max-width: 75ch;
		margin: 0 0 1rem;
	}
	.ports {
		display: grid;
		grid-template-columns: repeat(auto-fill, minmax(380px, 1fr));
		gap: 1rem;
		align-items: start;
	}
	.small {
		font-size: 0.82rem;
	}
	h3 {
		margin: 0.3rem 0 0;
	}
	.carries {
		list-style: none;
		margin: 0;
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
	.carries .spacer {
		flex: 1;
	}
	.ent {
		background: none;
		border: 0;
		padding: 0;
		color: var(--orange);
		font: inherit;
		cursor: pointer;
	}
	.ent:hover {
		text-decoration: underline;
	}
</style>
