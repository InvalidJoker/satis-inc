<script lang="ts">
	import { deserialize } from '$app/forms';
	import { invalidateAll } from '$app/navigation';
	import { page } from '$app/state';
	import { Factory, Network, Radiation, SquarePen, MapPin, X, Zap } from '@lucide/svelte';
	import { NODES, itemName } from '#lib/data/game/index.ts';
	import { extractionRate } from '#lib/data/extraction.ts';
	import { fmt, fmtRate } from '#lib/data/items.ts';
	import { KIND_LABEL, type Entity } from '#lib/entities.ts';
	import { factoryBalance, itemState } from '#lib/factory-calc.ts';
	import { inspect, inspector } from '#lib/inspector.svelte.ts';
	import ItemLabel from './ItemLabel.svelte';
	import type { LayoutData } from '../../routes/$types';

	let data = $derived(page.data as LayoutData);

	const ICON = { factory: Factory, power: Zap, nuclear: Radiation };
	const NODE_BY_ID = new Map(NODES.map((n) => [n.id, n]));

	let byId = $derived(new Map(data.entities.map((e) => [e.id, e])));
	let e = $derived(inspector.id ? byId.get(inspector.id) : undefined);
	let balance = $derived(e ? factoryBalance(e, data.connections) : []);
	let incoming = $derived(e ? data.connections.filter((c) => c.targetId === e.id) : []);
	let outgoing = $derived(e ? data.connections.filter((c) => c.sourceId === e.id) : []);
	let claims = $derived(e ? data.claims.filter((c) => c.factoryIds.includes(e.id)) : []);
	let stations = $derived(e ? data.stations.filter((s) => s.factoryId === e.id) : []);

	const name = (id: string) => byId.get(id)?.name ?? 'Unknown';
	/** Train line or drone carrying a supply line. */
	const via = (c: { lineId: string | null; droneId: string | null }) =>
		c.lineId
			? data.lines.find((l) => l.id === c.lineId)?.name
			: c.droneId
				? `drone ${data.ports.find((p) => p.id === c.droneId)?.name ?? ''}`
				: null;

	async function unplace(ent: Entity) {
		const body = new FormData();
		for (const [k, v] of Object.entries({ id: ent.id, kind: ent.kind, x: '', y: '' }))
			body.set(k, v);
		const res = await fetch('/map?/place', {
			method: 'POST',
			body,
			headers: { 'x-sveltekit-action': 'true' }
		});
		deserialize(await res.text());
		await invalidateAll();
	}
</script>

<svelte:window onkeydown={(ev) => ev.key === 'Escape' && inspect(null)} />

{#if e}
	{@const Icon = ICON[e.kind]}
	<aside class="inspector panel">
		<header>
			<Icon size={20} class="kind-ico" />
			<div class="title">
				<h2>{e.name}</h2>
				<div class="muted small">{KIND_LABEL[e.kind]}{e.summary ? ` · ${e.summary}` : ''}</div>
			</div>
			{#if e.status}<span class="badge {e.status}">{e.status}</span>{/if}
			<button class="icon-btn" title="Close" onclick={() => inspect(null)}><X size={16} /></button>
		</header>
		<div class="body stack">
			<div class="actions">
				<a class="btn ghost small" href={e.href}><SquarePen size={14} /> Edit</a>
				<a class="btn ghost small" href="/graph?focus={e.id}"><Network size={14} /> Graph</a>
				{#if e.map}
					<a class="btn ghost small" href="/map?focus={e.id}"><MapPin size={14} /> Map</a>
					<button class="btn ghost small" onclick={() => e && unplace(e)}>Remove from map</button>
				{:else}
					<a class="btn ghost small" href="/map"><MapPin size={14} /> Place on map</a>
				{/if}
			</div>

			{#if e.powerMw || e.usesMw}
				<div class="power">
					{#if e.powerMw}<div>
							<span class="muted">Generates</span>
							<strong class="num good">{fmt(e.powerMw, 0)} MW</strong>
						</div>{/if}
					{#if e.usesMw}<div>
							<span class="muted">Uses</span> <strong class="num">{fmt(e.usesMw, 1)} MW</strong>
						</div>{/if}
				</div>
			{/if}

			{#if balance.some((b) => b.needed > 0)}
				<section>
					<h3>Inputs</h3>
					{#each balance.filter((b) => b.needed > 0) as b (b.item)}
						{@const s = itemState(b)}
						<div class="line">
							<ItemLabel item={b.item} size={18} />
							<span class="spacer"></span>
							<span class="num" class:bad={s === 'deficit'} class:muted={s === 'extracted'}>
								{s === 'extracted'
									? 'extracted'
									: `${fmt(b.received)} / ${fmtRate(b.item, b.needed)}`}
							</span>
						</div>
					{/each}
				</section>
			{/if}

			{#if balance.some((b) => b.produced > 0)}
				<section>
					<h3>Outputs</h3>
					{#each balance.filter((b) => b.produced > 0) as b (b.item)}
						<div class="line">
							<ItemLabel item={b.item} size={18} />
							<span class="spacer"></span>
							<span class="num" class:warn={b.shipped > b.produced + 1e-6}>
								{fmt(b.shipped)} / {fmtRate(b.item, b.produced)} shipped
							</span>
						</div>
					{/each}
				</section>
			{/if}

			{#if incoming.length || outgoing.length}
				<section>
					<h3>Supply lines</h3>
					{#each incoming as c (c.id)}
						<button class="line link-row" onclick={() => inspect(c.sourceId)}>
							<span class="muted">from</span> <strong>{name(c.sourceId)}</strong>
							<span class="spacer"></span>
							<span class="num">
								{c.item}
								{fmtRate(c.item, c.rate)}{#if via(c)}<span class="via">
										via {via(c)}
									</span>{/if}
							</span>
						</button>
					{/each}
					{#each outgoing as c (c.id)}
						<button class="line link-row" onclick={() => inspect(c.targetId)}>
							<span class="muted">to</span> <strong>{name(c.targetId)}</strong>
							<span class="spacer"></span>
							<span class="num">
								{c.item}
								{fmtRate(c.item, c.rate)}{#if via(c)}<span class="via">
										via {via(c)}
									</span>{/if}
							</span>
						</button>
					{/each}
				</section>
			{/if}

			{#if claims.length}
				<section>
					<h3>Extractors</h3>
					{#each claims as c (c.id)}
						{@const n = NODE_BY_ID.get(c.nodeId)}
						<a class="line link-row" href="/map?node={c.nodeId}">
							{#if n}<ItemLabel item={itemName(n.r)} size={18} />{/if}
							<span class="muted">{n?.p} · {c.status}</span>
							<span class="spacer"></span>
							<span class="num">
								{n ? fmt(extractionRate(c.extractor, n.p, c.clock)) : '-'}/min
							</span>
						</a>
					{/each}
				</section>
			{/if}

			{#if stations.length}
				<section>
					<h3>Train stations</h3>
					{#each stations as s (s.id)}
						<a class="line link-row" href="/trains">{s.name}</a>
					{/each}
				</section>
			{/if}

			{#if e.location && e.kind !== 'factory'}<div class="muted small">{e.location}</div>{/if}
		</div>
	</aside>
{/if}

<style>
	.inspector {
		position: fixed;
		top: 12px;
		right: 12px;
		max-height: calc(100vh - 24px);
		width: 360px;
		z-index: 1100;
		display: flex;
		flex-direction: column;
		box-shadow: 0 10px 30px rgba(0, 0, 0, 0.55);
	}
	header {
		display: flex;
		align-items: center;
		gap: 0.6rem;
	}
	header :global(.kind-ico) {
		color: var(--orange);
		flex-shrink: 0;
	}
	.title {
		flex: 1;
		min-width: 0;
	}
	.title h2 {
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}
	.body {
		overflow-y: auto;
		flex: 1;
	}
	.actions {
		display: flex;
		gap: 0.4rem;
		flex-wrap: wrap;
	}
	.actions .btn {
		display: inline-flex;
		align-items: center;
		gap: 0.3rem;
	}
	.power {
		display: flex;
		gap: 1.2rem;
	}
	section h3 {
		margin: 0 0 0.3rem;
	}
	.line {
		display: flex;
		align-items: center;
		gap: 0.4rem;
		padding: 0.25rem 0;
		font-size: 0.88rem;
		border-bottom: 1px solid var(--panel-2);
	}
	.link-row {
		width: 100%;
		background: none;
		border: 0;
		border-bottom: 1px solid var(--panel-2);
		color: var(--text);
		font: inherit;
		font-size: 0.88rem;
		text-align: left;
		cursor: pointer;
	}
	.link-row:hover {
		background: var(--panel-2);
		text-decoration: none;
	}
	.spacer {
		flex: 1;
	}
	.num {
		font-family: var(--font-mono);
		font-size: 0.8rem;
	}
	.via {
		display: block;
		color: var(--muted);
		font-size: 0.72rem;
		text-align: right;
	}
	.bad {
		color: var(--bad);
	}
	.warn {
		color: var(--warn);
	}
	.good {
		color: var(--good);
	}
	.small {
		font-size: 0.8rem;
	}
</style>
