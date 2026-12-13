<script lang="ts">
	import '@xyflow/svelte/dist/style.css';
	import {
		Background,
		BackgroundVariant,
		Controls,
		MarkerType,
		MiniMap,
		SvelteFlow,
		type Connection,
		type Edge,
		type Node
	} from '@xyflow/svelte';
	import { deserialize } from '$app/forms';
	import { invalidateAll } from '$app/navigation';
	import { page } from '$app/state';
	import EntityNode, { type EntityNodeData } from '#lib/components/EntityNode.svelte';
	import { inspect } from '#lib/inspector.svelte.ts';
	import { TRANSPORTS, type Transport } from '#lib/domain.ts';
	import { fmt, fmtRate } from '#lib/data/items.ts';
	import { factoryBalance, factoryState } from '#lib/factory-calc.ts';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();

	const nodeTypes = { entity: EntityNode };
	const focus = page.url.searchParams.get('focus');

	const transportColor: Record<Transport, string> = {
		belt: '#f99d3b',
		pipe: '#4fb7d9',
		train: '#c9ccd1',
		truck: '#f3c93c',
		drone: '#c47cf0'
	};

	function buildNodes(): Node<EntityNodeData>[] {
		// Unplaced plants go in a column right of everything else.
		const placed = data.entities.filter((e) => e.pos);
		const right = Math.max(0, ...placed.map((e) => e.pos!.x)) + 420;
		let y = 0;
		return data.entities.map((e) => {
			const balance = factoryBalance(e, data.connections);
			return {
				id: e.id,
				type: 'entity',
				position: e.pos ?? {
					x: right,
					y: (y += 120 + 18 * Math.max(e.inputs.length, e.outputs.length))
				},
				data: {
					kind: e.kind,
					name: e.name,
					status: e.status,
					summary: e.summary,
					powerMw: e.powerMw,
					usesMw: e.usesMw,
					balance,
					state: factoryState(balance),
					focused: e.id === focus
				}
			};
		});
	}

	/** One visual edge per factory pair; the label lists every item on it. */
	function buildEdges(): Edge[] {
		const groups = new Map<string, typeof data.connections>();
		for (const c of data.connections) {
			const key = `${c.sourceId}->${c.targetId}`;
			groups.set(key, [...(groups.get(key) ?? []), c]);
		}
		return [...groups.entries()].map(([key, list]) => {
			const transports = new Set(list.map((c) => c.transport));
			const color = transports.size === 1 ? transportColor[list[0].transport] : '#f99d3b';
			return {
				id: key,
				source: list[0].sourceId,
				target: list[0].targetId,
				animated: true,
				label: list.map((c) => `${c.item} ${fmtRate(c.item, c.rate)}`).join(' · '),
				style: `stroke: ${color}; stroke-width: 2.5px;`,
				markerEnd: { type: MarkerType.ArrowClosed, color },
				data: { ids: list.map((c) => c.id) }
			};
		});
	}

	let nodes = $state.raw<Node<EntityNodeData>[]>(buildNodes());
	let edges = $state.raw<Edge[]>(buildEdges());

	$effect(() => {
		// Rebuild when server data changes (after invalidateAll).
		data.entities;
		data.connections;
		nodes = buildNodes();
		edges = buildEdges();
	});

	let byId = $derived(new Map(data.entities.map((e) => [e.id, e])));

	async function act(name: string, fields: Record<string, string | string[]>, refresh = true) {
		const fd = new FormData();
		for (const [k, v] of Object.entries(fields)) {
			for (const x of Array.isArray(v) ? v : [v]) fd.append(k, x);
		}
		const res = await fetch(`?/${name}`, {
			method: 'POST',
			body: fd,
			headers: { 'x-sveltekit-action': 'true' }
		});
		const result = deserialize(await res.text());
		if (result.type === 'failure') {
			error = String(result.data?.error ?? 'Request failed');
			return false;
		}
		error = '';
		if (refresh) await invalidateAll();
		return true;
	}

	/* New connection dialog */
	let pending = $state<{ source: string; target: string } | null>(null);
	let form = $state({
		item: '',
		rate: '',
		transport: 'belt' as Transport,
		lineId: '',
		droneId: ''
	});
	let error = $state('');

	function onbeforeconnect(c: Connection): false {
		if (c.source === c.target) return false;
		const src = byId.get(c.source);
		const first = src?.outputs[0];
		const shipped = data.connections
			.filter((x) => x.sourceId === c.source && x.item === first?.item)
			.reduce((s, x) => s + x.rate, 0);
		form = {
			item: first?.item ?? '',
			rate: first ? String(Math.max(0, first.rate - shipped)) : '',
			transport: 'belt',
			lineId: '',
			droneId: ''
		};
		pending = { source: c.source, target: c.target };
		return false;
	}

	async function submitConnection(e: SubmitEvent) {
		e.preventDefault();
		if (!pending) return;
		const ok = await act('connect', {
			source: pending.source,
			target: pending.target,
			item: form.item,
			rate: form.rate,
			transport: form.transport,
			lineId: form.lineId,
			droneId: form.droneId
		});
		if (ok) pending = null;
	}

	/* Selected edge panel */
	let selectedEdge = $state<string | null>(null);
	let edgeConnections = $derived.by(() => {
		const e = edges.find((x) => x.id === selectedEdge);
		if (!e) return [];
		const ids = (e.data?.ids as string[]) ?? [];
		return data.connections.filter((c) => ids.includes(c.id));
	});
</script>

<svelte:head><title>Logistics graph · Satis Inc</title></svelte:head>

<div class="flow-wrap">
	{#if data.entities.length === 0}
		<div class="empty">
			Nothing here yet. Add factories or plants in the <a href="/world">world list</a> first, then link
			them here.
		</div>
	{:else}
		<SvelteFlow
			bind:nodes
			bind:edges
			{nodeTypes}
			class="dark"
			fitView
			fitViewOptions={focus ? { nodes: [{ id: focus }], maxZoom: 1.1 } : { padding: 0.2 }}
			deleteKey={null}
			minZoom={0.2}
			{onbeforeconnect}
			onnodedragstop={({ targetNode }) => {
				if (targetNode)
					act(
						'move',
						{
							id: targetNode.id,
							kind: byId.get(targetNode.id)?.kind ?? 'factory',
							x: String(targetNode.position.x),
							y: String(targetNode.position.y)
						},
						false
					);
			}}
			onnodeclick={({ node }) => ((selectedEdge = null), inspect(node.id))}
			onedgeclick={({ edge }) => ((selectedEdge = edge.id), inspect(null))}
			onpaneclick={() => ((selectedEdge = null), inspect(null))}
		>
			<Background
				variant={BackgroundVariant.Lines}
				gap={32}
				bgColor="#16171a"
				patternColor="#22242a"
			/>
			<Controls />
			<MiniMap nodeColor="#f99d3b" maskColor="rgba(10,10,12,0.7)" bgColor="#1c1e22" />
		</SvelteFlow>
	{/if}

	<div class="hint">
		<strong>Logistics graph</strong>
		<span class="legend">
			{#each TRANSPORTS as t (t)}
				<span><i style:background={transportColor[t]}></i>{t}</span>
			{/each}
		</span>
		<span class="tip">
			Click a node for details. Drag from an orange handle to another node to add a supply line.
		</span>
	</div>

	{#if selectedEdge && edgeConnections.length}
		{@const first = edgeConnections[0]}
		<aside class="side panel">
			<header>
				<h2>Supply line</h2>
				<button class="icon-btn" onclick={() => (selectedEdge = null)}>✕</button>
			</header>
			<div class="body stack">
				<div>
					<strong>{byId.get(first.sourceId)?.name}</strong>
					<span class="orange">→</span>
					<strong>{byId.get(first.targetId)?.name}</strong>
				</div>
				<table>
					<tbody>
						{#each edgeConnections as c (c.id)}
							<tr>
								<td>
									{c.item}
									<div class="muted" style="font-size: 0.8rem">{c.transport}</div>
									{#if c.transport === 'train'}
										<select
											class="line-select"
											value={c.lineId ?? ''}
											onchange={(e) => act('setLine', { id: c.id, lineId: e.currentTarget.value })}
										>
											<option value="">No train line</option>
											{#each data.lines as l (l.id)}<option value={l.id}>{l.name}</option>{/each}
										</select>
									{:else if c.transport === 'drone'}
										<select
											class="line-select"
											value={c.droneId ?? ''}
											onchange={(e) =>
												act('setDrone', { id: c.id, droneId: e.currentTarget.value })}
										>
											<option value="">No drone</option>
											{#each data.ports as p (p.id)}<option value={p.id}>{p.name}</option>{/each}
										</select>
									{/if}
								</td>
								<td class="r num">{fmtRate(c.item, c.rate)}</td>
								<td style="width: 1%">
									<button
										class="icon-btn"
										title="Remove"
										onclick={() => act('disconnect', { id: c.id })}
									>
										✕
									</button>
								</td>
							</tr>
						{/each}
					</tbody>
				</table>
				<button
					class="btn danger small"
					onclick={async () => {
						await act('disconnect', { id: edgeConnections.map((c) => c.id) });
						selectedEdge = null;
					}}
				>
					Remove all
				</button>
			</div>
		</aside>
	{/if}
</div>

{#if pending}
	{@const src = byId.get(pending.source)}
	{@const dst = byId.get(pending.target)}
	<div class="modal-bg" role="presentation" onclick={() => (pending = null)}>
		<form
			class="panel modal"
			onsubmit={submitConnection}
			onclick={(e) => e.stopPropagation()}
			role="presentation"
		>
			<header><h2>New supply line</h2></header>
			<div class="body stack">
				<div>
					<strong>{src?.name}</strong> <span class="orange">→</span> <strong>{dst?.name}</strong>
				</div>
				<label>
					Item
					<input bind:value={form.item} list="edge-items" required />
					<datalist id="edge-items">
						{#each src?.outputs ?? [] as o (o.item)}<option value={o.item}>
								{fmtRate(o.item, o.rate)} produced
							</option>{/each}
						{#each dst?.inputs ?? [] as i (i.item)}<option value={i.item}>
								{fmtRate(i.item, i.rate)} needed
							</option>{/each}
					</datalist>
				</label>
				<div class="form-row">
					<label>
						Per min <input type="number" step="any" min="0" bind:value={form.rate} required />
					</label>
					<label>
						Via
						<select bind:value={form.transport}>
							{#each TRANSPORTS as t (t)}<option value={t}>{t}</option>{/each}
						</select>
					</label>
				</div>
				{#if form.transport === 'train'}
					<label>
						Train line
						<select bind:value={form.lineId}>
							<option value="">None yet</option>
							{#each data.lines as l (l.id)}<option value={l.id}>{l.name}</option>{/each}
						</select>
					</label>
				{:else if form.transport === 'drone'}
					<label>
						Drone (home port)
						<select bind:value={form.droneId}>
							<option value="">None yet</option>
							{#each data.ports as p (p.id)}<option value={p.id}>{p.name}</option>{/each}
						</select>
					</label>
				{/if}
				{#if error}<div class="alert bad">{error}</div>{/if}
				<div class="row">
					<button class="btn">Create</button>
					<button type="button" class="btn ghost" onclick={() => (pending = null)}>Cancel</button>
				</div>
			</div>
		</form>
	</div>
{/if}

<style>
	.flow-wrap {
		height: 100%;
		position: relative;
	}
	.hint {
		position: absolute;
		left: 12px;
		top: 10px;
		z-index: 5;
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: 0.3rem 1rem;
		max-width: calc(100% - 360px);
		font-size: 0.8rem;
		color: var(--muted);
		background: rgba(22, 23, 26, 0.85);
		padding: 0.35rem 0.7rem;
		border: 1px solid var(--line);
		border-left: 3px solid var(--orange);
		pointer-events: none;
	}
	.hint strong {
		font-family: var(--font-head);
		text-transform: uppercase;
		letter-spacing: 0.08em;
		color: var(--text);
		font-size: 0.95rem;
	}
	.side {
		position: absolute;
		right: 12px;
		top: 12px;
		width: 320px;
		z-index: 10;
	}
	.line-select {
		margin-top: 0.3rem;
		font-size: 0.8rem;
		padding: 0.15rem 0.3rem;
	}
	.legend {
		display: flex;
		gap: 1rem;
		font-size: 0.8rem;
		text-transform: uppercase;
		font-family: var(--font-head);
		letter-spacing: 0.08em;
		color: var(--muted);
	}
	.legend i {
		display: inline-block;
		width: 14px;
		height: 3px;
		margin-right: 5px;
		vertical-align: middle;
	}
	.modal-bg {
		position: fixed;
		inset: 0;
		background: rgba(0, 0, 0, 0.6);
		display: grid;
		place-items: center;
		z-index: 50;
	}
	.modal {
		width: 420px;
	}
	.flow-wrap :global(.svelte-flow) {
		--xy-edge-label-background-color: #24262b;
		--xy-edge-label-color: #e9e7e2;
		--xy-controls-button-background-color: #2d3036;
		--xy-controls-button-color: #e9e7e2;
		--xy-controls-button-border-color: #44484f;
		--xy-node-border-radius: 0;
	}
	.flow-wrap :global(.svelte-flow__edge-label) {
		font-family: var(--font-mono);
		font-size: 11px;
		border: 1px solid #44484f;
		padding: 2px 6px;
	}
	.flow-wrap :global(.svelte-flow__node-entity) {
		padding: 0;
		border: none;
		background: none;
	}
</style>
