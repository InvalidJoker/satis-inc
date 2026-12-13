<script lang="ts">
	import { fmt, fmtRate } from '#lib/data/items.ts';
	import { FUEL_SPECS } from '#lib/data/nuclear.ts';
	import { itemName } from '#lib/data/game/index.ts';
	import { factoryBalance, itemState } from '#lib/factory-calc.ts';
	import { computePlants } from '#lib/nuclear-calc.ts';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();

	let deficits = $derived(
		data.factories.flatMap((f) =>
			factoryBalance(f, data.connections)
				.filter((b) => itemState(b) === 'deficit')
				.map((b) => ({ f, item: b.item, missing: b.needed - b.received, needed: b.needed }))
		)
	);
	let overbooked = $derived(
		data.factories.flatMap((f) =>
			factoryBalance(f, data.connections)
				.filter((b) => itemState(b) === 'overbooked')
				.map((b) => ({ f, item: b.item, over: b.shipped - b.produced }))
		)
	);

	/** World-wide planned production and consumption per item. */
	let totals = $derived.by(() => {
		const m = new Map<string, { produced: number; consumed: number }>();
		for (const f of data.factories) {
			for (const o of f.outputs) {
				const t = m.get(o.item) ?? { produced: 0, consumed: 0 };
				t.produced += o.rate;
				m.set(o.item, t);
			}
			for (const i of f.inputs) {
				const t = m.get(i.item) ?? { produced: 0, consumed: 0 };
				t.consumed += i.rate;
				m.set(i.item, t);
			}
		}
		return [...m.entries()].sort((a, b) => a[0].localeCompare(b[0]));
	});

	let nuclear = $derived([...computePlants(data.plants).values()]);
	let nuclearMw = $derived(nuclear.reduce((s, r) => s + r.netMw, 0));
	let reactors = $derived(nuclear.reduce((s, r) => s + r.plant.reactors, 0));
	let online = $derived(data.factories.filter((f) => f.status === 'online').length);
</script>

<div class="page-head">
	<div class="grow">
		<div class="kicker">FICSIT world status</div>
		<h1>Overview</h1>
	</div>
	<a class="btn ghost" href="/graph">Open graph</a>
	<a class="btn" href="/world">Manage everything</a>
</div>

<div class="grid cols-4" style="margin-bottom: 1rem">
	<div class="stat">
		<div class="label">Factories</div>
		<div class="value">{data.factories.length}</div>
		<div class="sub">{online} online</div>
	</div>
	<div class="stat">
		<div class="label">Supply lines</div>
		<div class="value">{data.connections.length}</div>
		<div class="sub">{deficits.length} under-supplied inputs</div>
	</div>
	<div class="stat" style="border-left-color: var(--nuke)">
		<div class="label">Nuclear net output</div>
		<div class="value">{fmt(nuclearMw, 0)} MW</div>
		<div class="sub">{reactors} reactors in {data.plants.length} plants</div>
	</div>
	<div class="stat" style="border-left-color: {deficits.length ? 'var(--bad)' : 'var(--good)'}">
		<div class="label">Logistics</div>
		<div class="value" class:bad={deficits.length > 0} class:good={deficits.length === 0}>
			{deficits.length ? 'Attention' : 'Nominal'}
		</div>
		<div class="sub">{overbooked.length} over-shipped outputs</div>
	</div>
</div>

<div class="grid cols-2" style="align-items: start">
	<div class="panel">
		<header><h2>Supply alerts</h2></header>
		<div class="body stack">
			{#each deficits as d (d.f.id + d.item)}
				<div class="alert bad">
					<a href="/factories/{d.f.id}"><strong>{d.f.name}</strong></a> is missing
					<span class="num">{fmtRate(d.item, d.missing)}</span> of {d.item}
					<span class="muted">(needs {fmtRate(d.item, d.needed)})</span>
				</div>
			{/each}
			{#each overbooked as o (o.f.id + o.item)}
				<div class="alert">
					<a href="/factories/{o.f.id}"><strong>{o.f.name}</strong></a> ships
					<span class="num">{fmtRate(o.item, o.over)}</span> more {o.item} than it produces
				</div>
			{/each}
			{#each nuclear.filter((r) => r.feed && r.feed.supplied + 1e-6 < r.feed.demand) as r (r.plant.id)}
				<div class="alert bad">
					<a href="/nuclear/{r.plant.id}"><strong>{r.plant.name}</strong></a> lacks
					<span class="num">{fmt(r.feed!.demand - r.feed!.supplied)}/min</span> of {itemName(
						r.feed!.item
					)}
				</div>
			{/each}
			{#if deficits.length === 0 && overbooked.length === 0}
				<div class="alert good">All planned factory inputs are covered by supply lines.</div>
			{/if}
		</div>
	</div>

	<div class="panel">
		<header>
			<h2>World item totals</h2>
			<span class="muted">planned, per minute</span>
		</header>
		{#if totals.length === 0}
			<div class="empty">No production planned yet.</div>
		{:else}
			<table>
				<thead>
					<tr>
						<th>Item</th><th class="r">Produced</th><th class="r">Consumed</th><th class="r">
							Net
						</th>
					</tr>
				</thead>
				<tbody>
					{#each totals as [item, t] (item)}
						{@const net = t.produced - t.consumed}
						<tr>
							<td>{item}</td>
							<td class="r num">{t.produced ? fmt(t.produced) : '-'}</td>
							<td class="r num">{t.consumed ? fmt(t.consumed) : '-'}</td>
							<td class="r num" class:good={net > 1e-6} class:bad={net < -1e-6}>{fmt(net)}</td>
						</tr>
					{/each}
				</tbody>
			</table>
		{/if}
	</div>

	<div class="panel">
		<header>
			<h2>Nuclear plants</h2>
			<a href="/world?kind=nuclear" class="btn ghost small">Open</a>
		</header>
		{#if nuclear.length === 0}
			<div class="empty">No nuclear plants planned.</div>
		{:else}
			<table>
				<tbody>
					{#each nuclear as r (r.plant.id)}
						<tr>
							<td><a href="/nuclear/{r.plant.id}">{r.plant.name}</a></td>
							<td><span class="badge {r.plant.fuel}">{FUEL_SPECS[r.plant.fuel].label}</span></td>
							<td class="r num">{r.plant.reactors} × {fmt(r.plant.clock, 1)}%</td>
							<td class="r num">{fmt(r.netMw, 0)} MW</td>
						</tr>
					{/each}
				</tbody>
			</table>
		{/if}
	</div>
</div>
