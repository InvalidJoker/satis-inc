<script lang="ts">
	import { enhance } from '$app/forms';
	import { FACTORY_STATUSES, TRANSPORTS } from '#lib/domain.ts';
	import { fmt, fmtRate } from '#lib/data/items.ts';
	import { calculatorName, factoryBalance, itemState } from '#lib/factory-calc.ts';
	import type { SubmitFunction } from '$app/forms';
	import ItemLabel from '#lib/components/ItemLabel.svelte';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();

	let f = $derived(data.factory);
	let others = $derived(data.factories.filter((x) => x.id !== f.id));
	let byId = $derived(new Map(data.factories.map((x) => [x.id, x])));
	let balance = $derived(factoryBalance(f, data.connections));
	let outgoing = $derived(data.connections.filter((c) => c.sourceId === f.id));
	let incoming = $derived(data.connections.filter((c) => c.targetId === f.id));

	let connDirection = $state<'out' | 'in'>('out');

	const keep: SubmitFunction =
		() =>
		async ({ update }) =>
			update({ reset: false });
	const confirmDelete: SubmitFunction = ({ cancel }) => {
		if (!confirm(`Delete factory "${f.name}" and all its supply lines?`)) cancel();
	};

	const stateLabel = {
		ok: ['● Balanced', 'good'],
		deficit: ['▼ Under-supplied', 'bad'],
		overbooked: ['▲ Over-shipped', 'warn'],
		idle: ['○ Unshipped surplus', 'muted'],
		extracted: ['⛏ Extracted on site', 'muted']
	} as const;
</script>

<svelte:head><title>{f.name} · Satis Inc</title></svelte:head>

<div class="page-head">
	<div class="grow">
		<div class="kicker">
			<a href="/world?kind=factory">Factories</a> / {f.location || 'Unassigned location'}
		</div>
		<h1>{f.name}</h1>
	</div>
	<span class="badge {f.status}">{f.status}</span>
	<a class="btn ghost" href="/graph?focus={f.id}">Show in graph</a>
	<form method="POST" action="?/delete" use:enhance={confirmDelete}>
		<button class="btn danger">Delete</button>
	</form>
</div>

{#if form?.error}<div class="alert bad" style="margin-bottom: 1rem">{form.error}</div>{/if}

<div class="grid cols-2" style="align-items: start">
	<div class="stack">
		<form class="panel" method="POST" action="?/update" use:enhance={keep}>
			<header>
				<h2>Factory details</h2>
				{#if form?.saved}<span class="good" style="font-size: 0.85rem">Saved</span>{/if}
			</header>
			<div class="body stack">
				<div class="form-row">
					<label>Name <input name="name" value={f.name} required /></label>
					<label class="narrow">
						Status
						<select name="status" value={f.status}>
							{#each FACTORY_STATUSES as s (s)}<option value={s}>{s}</option>{/each}
						</select>
					</label>
				</div>
				<div class="form-row">
					<label>Location <input name="location" value={f.location} /></label>
					<label class="narrow">
						Power MW <input name="powerMw" type="number" step="any" min="0" value={f.powerMw} />
					</label>
				</div>
				<label>Notes <textarea name="notes" rows="3">{f.notes}</textarea></label>
				<div><button class="btn">Save</button></div>
			</div>
		</form>

		<div class="panel">
			<header><h2>Calculator links</h2></header>
			<div class="body stack">
				{#each f.links as l (l.id)}
					<div class="row link-item">
						<span class="badge planned">{calculatorName(l.url)}</span>
						<a href={l.url} target="_blank" rel="noopener noreferrer" class="grow-link">
							{l.label || l.url}
						</a>
						<form method="POST" action="?/removeLink" use:enhance>
							<input type="hidden" name="id" value={l.id} />
							<button class="icon-btn" title="Remove link">✕</button>
						</form>
					</div>
				{:else}
					<div class="muted">
						Paste a share link from a Satisfactory calculator for this factory.
					</div>
				{/each}
				<form class="form-row" method="POST" action="?/addLink" use:enhance>
					<label>
						Link <input
							name="url"
							type="url"
							required
							placeholder="https://www.satisfactorytools.com/..."
						/>
					</label>
					<label class="narrow">Label <input name="label" placeholder="Optional" /></label>
					<button class="btn ghost">Add</button>
				</form>
			</div>
		</div>

		<div class="panel">
			<header><h2>Item balance</h2></header>
			{#if balance.length === 0}
				<div class="empty">Add inputs and outputs to see the balance.</div>
			{:else}
				<table>
					<thead>
						<tr>
							<th>Item</th>
							<th class="r">Needed</th>
							<th class="r">Received</th>
							<th class="r">Produced</th>
							<th class="r">Shipped</th>
							<th>State</th>
						</tr>
					</thead>
					<tbody>
						{#each balance as b (b.item)}
							{@const s = stateLabel[itemState(b)]}
							<tr>
								<td><ItemLabel item={b.item} /></td>
								<td class="r num">{b.needed ? fmt(b.needed) : '-'}</td>
								<td class="r num">{b.received ? fmt(b.received) : '-'}</td>
								<td class="r num">{b.produced ? fmt(b.produced) : '-'}</td>
								<td class="r num">{b.shipped ? fmt(b.shipped) : '-'}</td>
								<td class={s[1]} style="font-size: 0.85rem">{s[0]}</td>
							</tr>
						{/each}
					</tbody>
				</table>
			{/if}
		</div>
	</div>

	<div class="stack">
		{#each [{ dir: 'out', title: 'Produces (outputs)', list: f.outputs }, { dir: 'in', title: 'Consumes (inputs)', list: f.inputs }] as group (group.dir)}
			<div class="panel">
				<header>
					<h2>{group.title}</h2>
					<span class="muted">{group.list.length}</span>
				</header>
				<div class="body stack">
					{#if group.list.length}
						<table>
							<tbody>
								{#each group.list as it (it.id)}
									<tr>
										<td><ItemLabel item={it.item} /></td>
										<td class="r num">{fmtRate(it.item, it.rate)}</td>
										<td style="width: 1%">
											<form method="POST" action="?/removeItem" use:enhance>
												<input type="hidden" name="id" value={it.id} />
												<button class="icon-btn" title="Remove">✕</button>
											</form>
										</td>
									</tr>
								{/each}
							</tbody>
						</table>
					{/if}
					<form class="form-row" method="POST" action="?/addItem" use:enhance>
						<input type="hidden" name="direction" value={group.dir} />
						<label>Item <input name="item" list="items" required /></label>
						<label class="narrow">
							Per min <input name="rate" type="number" step="any" min="0" required />
						</label>
						<button class="btn ghost">Add</button>
					</form>
				</div>
			</div>
		{/each}

		<div class="panel">
			<header><h2>Supply lines</h2></header>
			<div class="body stack">
				{#if outgoing.length + incoming.length === 0}
					<div class="muted">
						No supply lines yet. Connect this factory to others here or in the graph.
					</div>
				{:else}
					<table>
						<thead>
							<tr>
								<th></th><th>Factory</th><th>Item</th><th class="r">Rate</th><th>Via</th><th></th>
							</tr>
						</thead>
						<tbody>
							{#each [...outgoing.map( (c) => ({ c, out: true }) ), ...incoming.map( (c) => ({ c, out: false }) )] as { c, out } (c.id)}
								{@const other = byId.get(out ? c.targetId : c.sourceId)}
								<tr>
									<td class={out ? 'orange' : 'good'} title={out ? 'Supplies to' : 'Receives from'}>
										{out ? '→' : '←'}
									</td>
									<td><a href="/factories/{other?.id}">{other?.name ?? '?'}</a></td>
									<td><ItemLabel item={c.item} /></td>
									<td class="r num">{fmtRate(c.item, c.rate)}</td>
									<td class="muted">{c.transport}</td>
									<td style="width: 1%">
										<form method="POST" action="?/removeConnection" use:enhance>
											<input type="hidden" name="id" value={c.id} />
											<button class="icon-btn" title="Remove">✕</button>
										</form>
									</td>
								</tr>
							{/each}
						</tbody>
					</table>
				{/if}

				{#if others.length}
					<form class="stack" method="POST" action="?/addConnection" use:enhance>
						<div class="form-row">
							<label class="narrow">
								Direction
								<select name="direction" bind:value={connDirection}>
									<option value="out">Supply to</option>
									<option value="in">Receive from</option>
								</select>
							</label>
							<label>
								Factory
								<select name="other" required>
									{#each others as o (o.id)}<option value={o.id}>{o.name}</option>{/each}
								</select>
							</label>
						</div>
						<div class="form-row">
							<label>
								Item
								<input
									name="item"
									list={connDirection === 'out' ? 'own-outputs' : 'own-inputs'}
									required
								/>
							</label>
							<label class="narrow">
								Per min <input name="rate" type="number" step="any" min="0" required />
							</label>
							<label class="narrow">
								Via
								<select name="transport">
									{#each TRANSPORTS as t (t)}<option value={t}>{t}</option>{/each}
								</select>
							</label>
							<button class="btn ghost">Connect</button>
						</div>
					</form>
					<datalist id="own-outputs">
						{#each f.outputs as o (o.id)}<option value={o.item}></option>{/each}
					</datalist>
					<datalist id="own-inputs">
						{#each f.inputs as o (o.id)}<option value={o.item}></option>{/each}
					</datalist>
				{:else}
					<div class="muted">Register another factory to create supply lines.</div>
				{/if}
			</div>
		</div>
	</div>
</div>

<style>
	.link-item {
		flex-wrap: nowrap;
	}
	.grow-link {
		flex: 1;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}
</style>
