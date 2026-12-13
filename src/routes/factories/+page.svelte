<script lang="ts">
	import { enhance } from '$app/forms';
	import { FACTORY_STATUSES } from '#lib/domain.ts';
	import { fmt, fmtRate } from '#lib/data/items.ts';
	import { factoryBalance, factoryState } from '#lib/factory-calc.ts';
	import ItemLabel from '#lib/components/ItemLabel.svelte';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();
	let filter = $state('');

	let rows = $derived(
		data.factories
			.filter((f) => {
				const q = filter.toLowerCase();
				if (!q) return true;
				return (
					f.name.toLowerCase().includes(q) ||
					f.location.toLowerCase().includes(q) ||
					f.outputs.some((o) => o.item.toLowerCase().includes(q))
				);
			})
			.map((f) => ({ f, state: factoryState(factoryBalance(f, data.connections)) }))
	);
</script>

<div class="page-head">
	<div class="grow">
		<div class="kicker">World planner</div>
		<h1>Factories</h1>
	</div>
	<input placeholder="Search name, location or item" bind:value={filter} style="width: 280px" />
</div>

<div class="grid" style="grid-template-columns: 1fr 320px; align-items: start">
	<div class="panel">
		<header>
			<h2>Registered factories</h2>
			<span class="muted">{data.factories.length}</span>
		</header>
		{#if rows.length === 0}
			<div class="empty">No factories yet. Register your first one on the right.</div>
		{:else}
			<table>
				<thead>
					<tr>
						<th>Name</th>
						<th>Status</th>
						<th>Produces</th>
						<th class="r">Power</th>
						<th>Supply</th>
					</tr>
				</thead>
				<tbody>
					{#each rows as { f, state } (f.id)}
						<tr>
							<td>
								<a href="/factories/{f.id}"><strong>{f.name}</strong></a>
								{#if f.location}<div class="muted" style="font-size: 0.82rem">
										{f.location}
									</div>{/if}
							</td>
							<td><span class="badge {f.status}">{f.status}</span></td>
							<td>
								{#each f.outputs as o (o.id)}
									<div>
										<ItemLabel item={o.item} size={18} />
										<span class="muted num">{fmtRate(o.item, o.rate)}</span>
									</div>
								{:else}
									<span class="muted">-</span>
								{/each}
							</td>
							<td class="r num">{fmt(f.powerMw, 1)} MW</td>
							<td>
								{#if state === 'deficit'}<span class="bad">▼ Deficit</span>
								{:else if state === 'overbooked'}<span class="warn">▲ Overbooked</span>
								{:else}<span class="good">● OK</span>{/if}
							</td>
						</tr>
					{/each}
				</tbody>
			</table>
		{/if}
	</div>

	<form class="panel" method="POST" action="?/create" use:enhance>
		<header><h2>New factory</h2></header>
		<div class="body stack">
			<label>Name <input name="name" required placeholder="e.g. Steel works north" /></label>
			<label>
				Location <input name="location" placeholder="e.g. Grass Fields, rocky desert" />
			</label>
			<label>
				Status
				<select name="status">
					{#each FACTORY_STATUSES as s (s)}<option value={s}>{s}</option>{/each}
				</select>
			</label>
			{#if form?.error}<div class="alert bad">{form.error}</div>{/if}
			<button class="btn">Register factory</button>
		</div>
	</form>
</div>
