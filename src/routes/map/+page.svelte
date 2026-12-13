<script lang="ts">
	import 'leaflet/dist/leaflet.css';
	import type * as Leaflet from 'leaflet';
	import { onMount } from 'svelte';
	import { enhance, deserialize } from '$app/forms';
	import { invalidateAll } from '$app/navigation';
	import { page } from '$app/state';
	import { FACTORY_STATUSES } from '#lib/domain.ts';
	import { fmt } from '#lib/data/items.ts';
	import { NODES, RESOURCE_COLORS, itemName, type ResourceNode } from '#lib/data/game/index.ts';
	import {
		EXTRACTOR_BY_ID,
		GEOTHERMAL_MW,
		extractionRate,
		extractorPower,
		extractorsFor
	} from '#lib/data/extraction.ts';
	import { WIKI_MAP_URL, fromLatLng, toLatLng } from '#lib/map.ts';
	import { imageTileLayer } from '#lib/map-tiles.ts';
	import ItemIcon from '#lib/components/ItemIcon.svelte';
	import ItemLabel from '#lib/components/ItemLabel.svelte';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();

	/* Filters and layers */
	const resources = [...new Set(NODES.map((n) => n.r))].sort((a, b) =>
		itemName(a).localeCompare(itemName(b))
	);
	const initial = page.url.searchParams.get('resource');
	let shown = $state<Record<string, boolean>>(
		Object.fromEntries(resources.map((r) => [r, !initial || r === initial]))
	);
	let purity = $state({ impure: true, normal: true, pure: true });
	let layers = $state({ nodes: true, factories: true, stations: true, lines: true });
	let onlyFree = $state(false);

	/* Selection and modes */
	type Selected =
		| { kind: 'node'; id: string }
		| { kind: 'factory'; id: string }
		| { kind: 'station'; id: string }
		| null;
	let selected = $state<Selected>(null);
	let mode = $state<'select' | 'placeFactory' | 'addStation' | 'moveStation'>('select');
	let placeId = $state('');
	let pending = $state<{ x: number; y: number } | null>(null);
	let cursor = $state<{ x: number; y: number } | null>(null);

	let claimsByNode = $derived.by(() => {
		const m = new Map<string, typeof data.claims>();
		for (const c of data.claims) m.set(c.nodeId, [...(m.get(c.nodeId) ?? []), c]);
		return m;
	});
	const NODE_BY_ID = new Map(NODES.map((n) => [n.id, n]));

	const claimRate = (c: (typeof data.claims)[number]) => {
		const n = NODE_BY_ID.get(c.nodeId);
		return n ? extractionRate(c.extractor, n.p, c.clock) : 0;
	};

	/** Usage per resource: planned/built extraction vs. what all nodes could give with Mk.3 at 250%. */
	let usage = $derived.by(() => {
		const rows = new Map<
			string,
			{ nodes: number; claimed: number; rate: number; online: number; max: number }
		>();
		for (const n of NODES) {
			if (n.t === 'geyser' || n.t === 'frackingCore') continue;
			const row = rows.get(n.r) ?? { nodes: 0, claimed: 0, rate: 0, online: 0, max: 0 };
			row.nodes++;
			const best = extractorsFor(n.t, n.r)
				.filter((e) => e.rate[n.p] > 0)
				.at(-1);
			if (best) row.max += extractionRate(best.id, n.p, best.overclock ? 250 : 100);
			const claims = claimsByNode.get(n.id) ?? [];
			if (claims.length) row.claimed++;
			for (const c of claims) {
				const r = claimRate(c);
				row.rate += r;
				if (c.status === 'online') row.online += r;
			}
			rows.set(n.r, row);
		}
		return [...rows.entries()].sort((a, b) => itemName(a[0]).localeCompare(itemName(b[0])));
	});

	/* Leaflet */
	let el: HTMLDivElement;
	let L: typeof Leaflet;
	let map: Leaflet.Map | undefined = $state();
	let groups: Record<string, Leaflet.LayerGroup> = {};
	let imageLayer: Leaflet.GridLayer | null = null;
	let renderer: Leaflet.Canvas;

	const bounds = (b = data.map.bounds) =>
		[toLatLng(b.xMin, b.yMin), toLatLng(b.xMax, b.yMax)] as [[number, number], [number, number]];

	const landBounds = () => {
		const xs = NODES.map((n) => n.x);
		const ys = NODES.map((n) => n.y);
		return [
			toLatLng(Math.min(...xs), Math.min(...ys)),
			toLatLng(Math.max(...xs), Math.max(...ys))
		] as [[number, number], [number, number]];
	};

	onMount(() => {
		let disposed = false;
		import('leaflet').then((mod) => {
			if (disposed) return;
			L = mod.default ?? mod;
			renderer = L.canvas({ padding: 0.5 });
			const m = L.map(el, {
				crs: L.CRS.Simple,
				minZoom: -4,
				maxZoom: 4,
				zoomSnap: 0.5,
				zoomDelta: 0.5,
				wheelPxPerZoomLevel: 120,
				attributionControl: false,
				zoomControl: false,
				preferCanvas: true
			});
			L.control.zoom({ position: 'bottomright' }).addTo(m);
			// Start on the land (all resource nodes), not the whole square image with its ocean.
			m.fitBounds(landBounds(), {
				paddingTopLeft: [toolsOpen ? 344 : 8, 8],
				paddingBottomRight: [8, 8]
			});
			for (const k of ['grid', 'nodes', 'claims', 'lines', 'stations', 'factories']) {
				groups[k] = L.layerGroup().addTo(m);
			}
			m.on('click', (e: Leaflet.LeafletMouseEvent) =>
				onMapClick(fromLatLng(e.latlng.lat, e.latlng.lng))
			);
			// Update the coordinate readout at most once per frame.
			let pendingMove: Leaflet.LatLng | null = null;
			m.on('mousemove', (e: Leaflet.LeafletMouseEvent) => {
				if (!pendingMove)
					requestAnimationFrame(() => {
						if (pendingMove) cursor = fromLatLng(pendingMove.lat, pendingMove.lng);
						pendingMove = null;
					});
				pendingMove = e.latlng;
			});
			map = m;
		});
		return () => {
			disposed = true;
			map?.remove();
		};
	});

	function onMapClick(pos: { x: number; y: number }) {
		if (mode === 'placeFactory' && placeId) {
			post('placeFactory', { id: placeId, x: pos.x, y: pos.y });
			selected = { kind: 'factory', id: placeId };
			mode = 'select';
		} else if (mode === 'addStation') {
			pending = pos;
		} else if (mode === 'moveStation' && selected?.kind === 'station') {
			post('moveStation', { id: selected.id, x: pos.x, y: pos.y });
			mode = 'select';
		} else if (mode === 'select') {
			selected = null;
		}
	}

	async function post(action: string, values: Record<string, string | number>) {
		const body = new FormData();
		for (const [k, v] of Object.entries(values)) body.set(k, String(v));
		const res = await fetch(`?/${action}`, {
			method: 'POST',
			body,
			headers: { 'x-sveltekit-action': 'true' }
		});
		const result = deserialize(await res.text());
		if (result.type === 'failure') alert(String(result.data?.error ?? 'Failed'));
		await invalidateAll();
	}

	// Background: uploaded image, else the wiki's world map, else a plain grid.
	$effect(() => {
		if (!map) return;
		const b = bounds();
		imageLayer?.remove();
		imageLayer = null;
		groups.grid.clearLayers();
		const drawGrid = () => {
			L.rectangle(b, {
				color: '#44484f',
				weight: 1,
				fillColor: '#1c1e22',
				fillOpacity: 1,
				interactive: false
			}).addTo(groups.grid);
			const step = 50000;
			const { xMin, xMax, yMin, yMax } = data.map.bounds;
			for (let x = Math.ceil(xMin / step) * step; x <= xMax; x += step) {
				L.polyline([toLatLng(x, yMin), toLatLng(x, yMax)], {
					color: '#2d3036',
					weight: 1,
					interactive: false
				}).addTo(groups.grid);
			}
			for (let y = Math.ceil(yMin / step) * step; y <= yMax; y += step) {
				L.polyline([toLatLng(xMin, y), toLatLng(xMax, y)], {
					color: '#2d3036',
					weight: 1,
					interactive: false
				}).addTo(groups.grid);
			}
		};
		const url = data.map.image ? `/map/image/${data.map.image}` : WIKI_MAP_URL;
		const layer = imageTileLayer(L, map, url, data.map.bounds, b, () => {
			layer.remove();
			drawGrid();
		}).addTo(map);
		imageLayer = layer;
	});

	// Resource nodes.
	$effect(() => {
		if (!map) return;
		const g = groups.nodes;
		g.clearLayers();
		if (!layers.nodes) return;
		const sel = selected?.kind === 'node' ? selected.id : null;
		for (const n of NODES) {
			if (!shown[n.r] || !purity[n.p]) continue;
			const claimed = claimsByNode.has(n.id);
			if (onlyFree && claimed) continue;
			const color = RESOURCE_COLORS[n.r] ?? '#ccc';
			const radius =
				n.t === 'frackingSatellite' ? 4 : n.p === 'pure' ? 8 : n.p === 'normal' ? 6.5 : 5;
			L.circleMarker(toLatLng(n.x, n.y), {
				renderer,
				radius: n.id === sel ? radius + 4 : radius,
				color: n.id === sel ? '#fff' : claimed ? '#f99d3b' : '#111',
				weight: n.id === sel ? 3 : claimed ? 2.5 : 1,
				fillColor: color,
				fillOpacity: claimed ? 1 : 0.85,
				dashArray: n.t === 'geyser' ? '2 2' : undefined
			})
				.bindTooltip(`${itemName(n.r)} · ${n.p}${n.t !== 'node' ? ` · ${typeLabel(n.t)}` : ''}`, {
					direction: 'top'
				})
				.on('click', (e) => {
					L.DomEvent.stop(e);
					if (mode === 'select') selected = { kind: 'node', id: n.id };
				})
				.addTo(g);
		}
	});

	// Factories.
	$effect(() => {
		if (!map) return;
		const g = groups.factories;
		g.clearLayers();
		if (!layers.factories) return;
		for (const f of data.factories) {
			if (f.mapX === null || f.mapY === null) continue;
			const pos = toLatLng(f.mapX, f.mapY);
			const icon = L.divIcon({
				className: '',
				html: `<div class="map-factory ${f.status} ${selected?.kind === 'factory' && selected.id === f.id ? 'sel' : ''}"><span>▣</span><b>${escapeHtml(f.name)}</b></div>`,
				iconSize: [0, 0]
			});
			L.marker(pos, { icon, draggable: mode === 'select' })
				.on('click', (e) => {
					L.DomEvent.stop(e);
					selected = { kind: 'factory', id: f.id };
				})
				.on('dragend', (e) => {
					const ll = (e.target as Leaflet.Marker).getLatLng();
					const p = fromLatLng(ll.lat, ll.lng);
					post('placeFactory', { id: f.id, x: p.x, y: p.y });
				})
				.addTo(g);
			// Lines from the factory to the nodes it extracts from.
			for (const c of data.claims) {
				if (c.factoryId !== f.id) continue;
				const n = NODE_BY_ID.get(c.nodeId);
				if (n)
					L.polyline([pos, toLatLng(n.x, n.y)], {
						color: '#f99d3b',
						weight: 1.5,
						opacity: 0.6,
						dashArray: '4 4',
						interactive: false
					}).addTo(g);
			}
		}
	});

	// Train stations and lines.
	let stationById = $derived(new Map(data.stations.map((s) => [s.id, s])));
	$effect(() => {
		if (!map) return;
		groups.stations.clearLayers();
		groups.lines.clearLayers();
		if (layers.lines) {
			for (const line of data.lines) {
				const pts = line.stops
					.map((s) => stationById.get(s.stationId))
					.filter((s) => !!s)
					.map((s) => toLatLng(s.x, s.y));
				if (pts.length < 2) continue;
				L.polyline([...pts, pts[0]], { color: line.color, weight: 4, opacity: 0.85 })
					.bindTooltip(line.name, { sticky: true })
					.addTo(groups.lines);
			}
		}
		if (!layers.stations) return;
		for (const s of data.stations) {
			const sel = selected?.kind === 'station' && selected.id === s.id;
			const icon = L.divIcon({
				className: '',
				html: `<div class="map-station ${sel ? 'sel' : ''}"><span>⛟</span><b>${escapeHtml(s.name)}</b></div>`,
				iconSize: [0, 0]
			});
			L.marker(toLatLng(s.x, s.y), { icon })
				.on('click', (e) => {
					L.DomEvent.stop(e);
					if (mode === 'select') selected = { kind: 'station', id: s.id };
				})
				.addTo(groups.stations);
		}
	});

	function escapeHtml(s: string) {
		return s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
	}
	const typeLabel = (t: ResourceNode['t']) =>
		({
			node: 'node',
			deposit: 'deposit',
			frackingSatellite: 'well satellite',
			frackingCore: 'well core',
			geyser: 'geyser'
		})[t];

	let selNode = $derived(selected?.kind === 'node' ? NODE_BY_ID.get(selected.id) : undefined);
	let selFactory = $derived(
		selected?.kind === 'factory' ? data.factories.find((f) => f.id === selected!.id) : undefined
	);
	let selStation = $derived(
		selected?.kind === 'station' ? data.stations.find((s) => s.id === selected!.id) : undefined
	);
	let factoryName = $derived(new Map(data.factories.map((f) => [f.id, f.name])));

	let claimChoice = $state('');
	let claimClock = $state(100);
	let claimOptions = $derived(
		selNode ? extractorsFor(selNode.t, selNode.r).filter((o) => o.rate[selNode!.p] > 0) : []
	);
	// Best extractor unless the user picked another valid one.
	let claimExtractor = $derived(
		claimOptions.some((o) => o.id === claimChoice) ? claimChoice : (claimOptions.at(-1)?.id ?? '')
	);

	function focus(x: number, y: number) {
		map?.setView(toLatLng(x, y), Math.max(map.getZoom(), 0));
	}
	let unplaced = $derived(data.factories.filter((f) => f.mapX === null));
	let showCalibrate = $state(false);

	// Toolbar visibility is remembered per browser.
	let toolsOpen = $state(true);
	onMount(() => {
		toolsOpen = localStorage.getItem('satis-inc.map-tools') !== 'hidden';
	});
	function setTools(open: boolean) {
		toolsOpen = open;
		localStorage.setItem('satis-inc.map-tools', open ? 'shown' : 'hidden');
	}
	const allResources = (on: boolean) => (shown = Object.fromEntries(resources.map((r) => [r, on])));
</script>

<svelte:head><title>Map · Satis Inc</title></svelte:head>

<div class="map-page">
	<div class="map-wrap">
		<div class="map" bind:this={el} class:crosshair={mode !== 'select'}></div>
		{#if toolsOpen}
			<div class="side panel">
				<header>
					<h2>World map</h2>
					<span class="muted">{NODES.length} nodes</span>
					<button class="icon-btn" title="Hide toolbar" onclick={() => setTools(false)}>◀</button>
				</header>
				<div class="body stack scroll">
					<div class="modes">
						<button
							class="btn ghost"
							class:on={mode === 'select'}
							onclick={() => ((mode = 'select'), (pending = null))}
						>
							Select
						</button>
						<button
							class="btn ghost"
							class:on={mode === 'addStation'}
							onclick={() => ((mode = 'addStation'), (selected = null))}
						>
							Add station
						</button>
					</div>
					<label>
						Place factory
						<select
							bind:value={placeId}
							onchange={() => {
								mode = placeId ? 'placeFactory' : 'select';
							}}
						>
							<option value="">Choose a factory, then click the map</option>
							{#each data.factories as f (f.id)}
								<option value={f.id}>{f.name}{f.mapX === null ? '' : ' (move)'}</option>
							{/each}
						</select>
					</label>
					{#if mode !== 'select'}
						<div class="alert">
							{mode === 'placeFactory'
								? 'Click the map to place the factory.'
								: mode === 'addStation'
									? 'Click the map where the station goes.'
									: 'Click the new station position.'}
						</div>
					{/if}
					{#if unplaced.length}
						<div class="muted small">{unplaced.length} factories not on the map yet.</div>
					{/if}

					<h3>Layers</h3>
					<div class="checks">
						<label><input type="checkbox" bind:checked={layers.nodes} /> Resource nodes</label>
						<label><input type="checkbox" bind:checked={layers.factories} /> Factories</label>
						<label><input type="checkbox" bind:checked={layers.stations} /> Train stations</label>
						<label><input type="checkbox" bind:checked={layers.lines} /> Train lines</label>
						<label><input type="checkbox" bind:checked={onlyFree} /> Only unused nodes</label>
					</div>

					<h3>Purity</h3>
					<div class="checks row">
						<label><input type="checkbox" bind:checked={purity.impure} /> Impure</label>
						<label><input type="checkbox" bind:checked={purity.normal} /> Normal</label>
						<label><input type="checkbox" bind:checked={purity.pure} /> Pure</label>
					</div>

					<div class="row">
						<h3 class="grow">Resources</h3>
						<button class="link" onclick={() => allResources(true)}>all</button>
						<button class="link" onclick={() => allResources(false)}>none</button>
					</div>
					<table class="usage">
						<thead>
							<tr><th></th><th>Resource</th><th class="r">Used</th><th class="r">/min</th></tr>
						</thead>
						<tbody>
							{#each usage as [r, u] (r)}
								<tr class:off={!shown[r]}>
									<td><input type="checkbox" bind:checked={shown[r]} /></td>
									<td>
										<ItemIcon item={r} size={20} />
										<button
											class="link"
											onclick={() =>
												(shown = Object.fromEntries(resources.map((x) => [x, x === r])))}
										>
											{itemName(r)}
										</button>
									</td>
									<td class="r num">{u.claimed}/{u.nodes}</td>
									<td
										class="r num"
										title="Planned {fmt(u.rate, 0)} · online {fmt(u.online, 0)} · max {fmt(
											u.max,
											0
										)}"
									>
										{fmt(u.rate, 0)}
									</td>
								</tr>
							{/each}
						</tbody>
					</table>
					<div class="muted small">
						Used = nodes with a planned extractor. Hover a rate for the maximum with the best
						extractor at 250%.
					</div>

					<h3>Map image</h3>
					{#if form?.error}<div class="alert bad">{form.error}</div>{/if}
					<form
						method="POST"
						action="?/uploadImage"
						enctype="multipart/form-data"
						use:enhance
						class="stack"
					>
						<input type="file" name="image" accept="image/png,image/jpeg,image/webp" required />
						<button class="btn ghost">
							{data.map.image ? 'Replace image' : 'Upload own image'}
						</button>
					</form>
					{#if data.map.image}
						<form method="POST" action="?/removeImage" use:enhance>
							<button class="btn ghost danger">Remove image</button>
						</form>
					{/if}
					<div class="muted small">
						By default the map loads the world map from the Satisfactory wiki. An uploaded image
						replaces it and is stored locally in <code>uploads/</code>.
					</div>
					<button class="link" onclick={() => (showCalibrate = !showCalibrate)}>
						{showCalibrate ? 'Hide' : 'Calibrate'} image bounds
					</button>
					{#if showCalibrate}
						<form method="POST" action="?/bounds" use:enhance class="stack">
							<div class="form-row">
								<label>
									X min <input name="xMin" type="number" step="any" value={data.map.bounds.xMin} />
								</label>
								<label>
									X max <input name="xMax" type="number" step="any" value={data.map.bounds.xMax} />
								</label>
							</div>
							<div class="form-row">
								<label>
									Y min <input name="yMin" type="number" step="any" value={data.map.bounds.yMin} />
								</label>
								<label>
									Y max <input name="yMax" type="number" step="any" value={data.map.bounds.yMax} />
								</label>
							</div>
							<div class="row">
								<button class="btn ghost">Save bounds</button>
								<button class="btn ghost" name="reset" value="1">Reset</button>
							</div>
							<div class="muted small">
								World coordinates (cm) of the image's left, right, top and bottom edges.
							</div>
						</form>
					{/if}
				</div>
			</div>
		{:else}
			<button class="tools-toggle" title="Show toolbar" onclick={() => setTools(true)}>
				☰ Map tools
			</button>
		{/if}
		{#if cursor}
			<div class="coords num">X {fmt(cursor.x / 100, 0)} m · Y {fmt(cursor.y / 100, 0)} m</div>
		{/if}

		{#if pending}
			<form
				class="float panel"
				method="POST"
				action="?/addStation"
				use:enhance={() =>
					async ({ update }) => {
						pending = null;
						mode = 'select';
						await update();
					}}
			>
				<header><h2>New train station</h2></header>
				<div class="body stack">
					<input type="hidden" name="x" value={pending.x} />
					<input type="hidden" name="y" value={pending.y} />
					<label>Name <input name="name" required placeholder="e.g. Iron works north" /></label>
					<label>
						Serves factory
						<select name="factoryId">
							<option value="">None</option>
							{#each data.factories as f (f.id)}<option value={f.id}>{f.name}</option>{/each}
						</select>
					</label>
					<div class="row">
						<button class="btn">Add station</button>
						<button type="button" class="btn ghost" onclick={() => (pending = null)}>Cancel</button>
					</div>
				</div>
			</form>
		{/if}

		{#if selNode}
			{@const claims = claimsByNode.get(selNode.id) ?? []}
			{@const options = extractorsFor(selNode.t, selNode.r)}
			<div class="float panel">
				<header>
					<h2 class="row"><ItemIcon item={selNode.r} size={26} /> {itemName(selNode.r)}</h2>
					<span
						class="badge {selNode.p === 'pure'
							? 'online'
							: selNode.p === 'normal'
								? 'building'
								: 'offline'}"
					>
						{selNode.p}
					</span>
					<button class="icon-btn" onclick={() => (selected = null)} title="Close">✕</button>
				</header>
				<div class="body stack">
					<div class="muted small">
						{typeLabel(selNode.t)} · X {fmt(selNode.x / 100, 0)} m · Y {fmt(selNode.y / 100, 0)} m · Z
						{fmt(selNode.z / 100, 0)} m
					</div>
					{#if selNode.t === 'geyser'}
						<div>
							Geothermal generator: about <strong>{GEOTHERMAL_MW[selNode.p]} MW</strong> average.
						</div>
					{/if}

					{#each claims as c (c.id)}
						<form method="POST" action="?/updateClaim" use:enhance class="claim stack">
							<input type="hidden" name="id" value={c.id} />
							<div class="row">
								<strong>{EXTRACTOR_BY_ID.get(c.extractor)?.name}</strong>
								<span class="spacer"></span>
								<span class="num orange">{fmt(claimRate(c))}/min</span>
								<span class="num muted">{fmt(extractorPower(c.extractor, c.clock), 1)} MW</span>
							</div>
							<div class="form-row">
								<label class="narrow">
									Clock % <input
										name="clock"
										type="number"
										min="1"
										max="250"
										step="any"
										value={c.clock}
									/>
								</label>
								<label>
									Status
									<select name="status" value={c.status}>
										{#each FACTORY_STATUSES as s (s)}<option value={s}>{s}</option>{/each}
									</select>
								</label>
							</div>
							<label>
								Feeds factory
								<select name="factoryId" value={c.factoryId ?? ''}>
									<option value="">None</option>
									{#each data.factories as f (f.id)}<option value={f.id}>{f.name}</option>{/each}
								</select>
							</label>
							<label>Note <input name="note" value={c.note} /></label>
							<div class="row">
								<button class="btn ghost">Save</button>
								<button class="btn ghost danger" formaction="?/unclaim">Remove</button>
							</div>
						</form>
					{/each}

					{#if options.some((o) => o.rate[selNode.p] > 0) && !(selNode.t !== 'frackingSatellite' && claims.length)}
						<form method="POST" action="?/claim" use:enhance class="stack">
							<input type="hidden" name="nodeId" value={selNode.id} />
							<h3>{claims.length ? 'Add extractor' : 'Plan extractor'}</h3>
							<div class="form-row">
								<label>
									Extractor
									<select
										name="extractor"
										value={claimExtractor}
										onchange={(e) => (claimChoice = e.currentTarget.value)}
									>
										{#each claimOptions as o (o.id)}<option value={o.id}>{o.name}</option>{/each}
									</select>
								</label>
								<label class="narrow">
									Clock % <input
										name="clock"
										type="number"
										min="1"
										max="250"
										step="any"
										bind:value={claimClock}
									/>
								</label>
							</div>
							<div class="muted small">
								{fmt(extractionRate(claimExtractor, selNode.p, claimClock))}/min · {fmt(
									extractorPower(claimExtractor, claimClock),
									1
								)} MW
							</div>
							<label>
								Feeds factory
								<select name="factoryId">
									<option value="">None</option>
									{#each data.factories as f (f.id)}<option value={f.id}>{f.name}</option>{/each}
								</select>
							</label>
							<input type="hidden" name="status" value="planned" />
							<button class="btn">Claim node</button>
						</form>
					{/if}
				</div>
			</div>
		{:else if selFactory}
			{@const claims = data.claims.filter((c) => c.factoryId === selFactory.id)}
			<div class="float panel">
				<header>
					<h2>{selFactory.name}</h2>
					<span class="badge {selFactory.status}">{selFactory.status}</span>
					<button class="icon-btn" onclick={() => (selected = null)} title="Close">✕</button>
				</header>
				<div class="body stack">
					{#if selFactory.mapX !== null && selFactory.mapY !== null}
						<div class="muted small">
							X {fmt(selFactory.mapX / 100, 0)} m · Y {fmt(selFactory.mapY / 100, 0)} m · drag the marker
							to move it
						</div>
					{/if}
					{#if selFactory.outputs.length}
						<div>
							{#each selFactory.outputs as o (o.item)}<div class="row small">
									<ItemLabel item={o.item} size={18} /><span class="spacer"></span><span
										class="num orange"
									>
										{fmt(o.rate)}/min
									</span>
								</div>{/each}
						</div>
					{/if}
					<h3>Extraction</h3>
					{#each claims as c (c.id)}
						{@const n = NODE_BY_ID.get(c.nodeId)}
						<div class="row small">
							{#if n}<ItemIcon item={n.r} size={18} />{/if}
							<button
								class="link"
								onclick={() => ((selected = { kind: 'node', id: c.nodeId }), n && focus(n.x, n.y))}
							>
								{n ? itemName(n.r) : c.nodeId}
							</button>
							<span class="muted">{n?.p}</span><span class="spacer"></span>
							<span class="num">{fmt(claimRate(c))}/min</span>
						</div>
					{:else}
						<div class="muted small">No nodes assigned. Click a node and pick this factory.</div>
					{/each}
					<div class="row">
						<a class="btn ghost" href="/factories/{selFactory.id}">Open factory</a>
						<button
							class="btn ghost danger"
							onclick={() => (
								post('placeFactory', { id: selFactory.id, x: '', y: '' }),
								(selected = null)
							)}
						>
							Remove from map
						</button>
					</div>
				</div>
			</div>
		{:else if selStation}
			{@const lines = data.lines.filter((l) => l.stops.some((s) => s.stationId === selStation.id))}
			<div class="float panel">
				<header>
					<h2>{selStation.name}</h2>
					<button class="icon-btn" onclick={() => (selected = null)} title="Close">✕</button>
				</header>
				<div class="body stack">
					{#if selStation.factoryId}<div>
							Serves <a href="/factories/{selStation.factoryId}">
								{factoryName.get(selStation.factoryId)}
							</a>
						</div>{/if}
					<h3>Lines</h3>
					{#each lines as l (l.id)}
						<div class="row small">
							<i class="dot" style:background={l.color}></i><a href="/trains#{l.id}">{l.name}</a>
						</div>
					{:else}
						<div class="muted small">Not on any line yet.</div>
					{/each}
					<div class="row">
						<a class="btn ghost" href="/trains">Edit in trains</a>
						<button class="btn ghost" onclick={() => (mode = 'moveStation')}>Move</button>
					</div>
				</div>
			</div>
		{/if}
	</div>
</div>

<style>
	.map-page {
		display: flex;
		height: 100%;
	}
	.side {
		position: absolute;
		top: 12px;
		left: 12px;
		z-index: 1000;
		width: 320px;
		max-height: calc(100% - 24px);
		display: flex;
		flex-direction: column;
		box-shadow: 0 8px 30px rgba(0, 0, 0, 0.5);
	}
	.tools-toggle {
		position: absolute;
		top: 12px;
		left: 12px;
		z-index: 1000;
		background: var(--panel);
		color: var(--text);
		border: 1px solid var(--line);
		border-left: 3px solid var(--orange);
		padding: 0.45rem 0.8rem;
		font-family: var(--font-head);
		text-transform: uppercase;
		letter-spacing: 0.08em;
		cursor: pointer;
		box-shadow: 0 4px 16px rgba(0, 0, 0, 0.5);
	}
	.tools-toggle:hover {
		border-left-color: var(--orange);
		color: var(--orange);
	}
	.scroll {
		overflow-y: auto;
		min-height: 0;
	}
	.map-wrap {
		position: relative;
		flex: 1;
		min-height: 0;
	}
	.map {
		position: absolute;
		inset: 0;
		background: var(--bg);
	}
	.map.crosshair :global(.leaflet-container),
	.map.crosshair {
		cursor: crosshair;
	}
	.modes {
		display: flex;
		gap: 0.4rem;
	}
	.modes .on {
		background: var(--orange);
		color: #1b1307;
	}
	.checks {
		display: grid;
		gap: 0.25rem;
	}
	.checks.row {
		display: flex;
		gap: 0.8rem;
	}
	.checks label {
		flex-direction: row;
		align-items: center;
		gap: 0.4rem;
		text-transform: none;
		letter-spacing: 0;
		font-size: 0.9rem;
		color: var(--text);
	}
	.usage td,
	.usage th {
		padding: 0.2rem 0.3rem;
		font-size: 0.85rem;
	}
	.usage tr.off {
		opacity: 0.45;
	}
	.dot {
		display: inline-block;
		width: 10px;
		height: 10px;
		border-radius: 50%;
		margin-right: 6px;
		border: 1px solid #000;
	}
	.link {
		background: none;
		border: none;
		color: var(--orange);
		cursor: pointer;
		padding: 0;
		font: inherit;
		text-align: left;
	}
	.small {
		font-size: 0.82rem;
	}
	.float {
		position: absolute;
		top: 12px;
		right: 12px;
		width: 340px;
		max-height: calc(100% - 24px);
		overflow-y: auto;
		z-index: 1000;
		box-shadow: 0 8px 30px rgba(0, 0, 0, 0.5);
	}
	.claim {
		border-left: 3px solid var(--orange);
		padding-left: 0.6rem;
	}
	.coords {
		position: absolute;
		bottom: 8px;
		left: 8px;
		z-index: 1000;
		background: rgba(22, 23, 26, 0.85);
		padding: 0.2rem 0.5rem;
		font-size: 0.8rem;
		color: var(--muted);
	}
	.map-wrap :global(.leaflet-container) {
		background: var(--bg);
		font-family: var(--font);
	}
	.map-wrap :global(.leaflet-tooltip) {
		background: var(--panel);
		color: var(--text);
		border: 1px solid var(--line);
	}
	.map-wrap :global(.leaflet-bar a) {
		background: var(--panel);
		color: var(--text);
		border-color: var(--line);
	}
	.map-wrap :global(.map-factory),
	.map-wrap :global(.map-station) {
		position: absolute;
		transform: translate(-50%, -50%);
		display: flex;
		align-items: center;
		gap: 4px;
		white-space: nowrap;
		pointer-events: auto;
	}
	.map-wrap :global(.map-factory span) {
		display: grid;
		place-items: center;
		width: 22px;
		height: 22px;
		background: var(--orange);
		color: #1b1307;
		border: 2px solid #1b1307;
		font-size: 13px;
	}
	.map-wrap :global(.map-factory.planned span) {
		background: var(--panel-3);
		color: var(--orange);
		border-color: var(--orange);
	}
	.map-wrap :global(.map-factory.building span) {
		background: var(--warn);
	}
	.map-wrap :global(.map-factory.offline span) {
		background: var(--bad);
	}
	.map-wrap :global(.map-factory.sel span),
	.map-wrap :global(.map-station.sel span) {
		outline: 3px solid #fff;
	}
	.map-wrap :global(.map-factory b),
	.map-wrap :global(.map-station b) {
		font-family: var(--font-head);
		font-size: 12px;
		text-transform: uppercase;
		letter-spacing: 0.05em;
		color: var(--text);
		text-shadow:
			0 0 3px #000,
			0 0 3px #000;
	}
	.map-wrap :global(.map-station span) {
		display: grid;
		place-items: center;
		width: 20px;
		height: 20px;
		background: var(--fluid);
		color: #0d1b22;
		border-radius: 50%;
		border: 2px solid #0d1b22;
		font-size: 12px;
	}
</style>
