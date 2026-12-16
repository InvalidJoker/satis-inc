<script lang="ts">
	import 'leaflet/dist/leaflet.css';
	import type * as Leaflet from 'leaflet';
	import { onMount } from 'svelte';
	import { enhance, deserialize } from '$app/forms';
	import { invalidateAll } from '$app/navigation';
	import { page } from '$app/state';
	import { FACTORY_STATUSES, FLOW_LABEL, PORT_FLOWS, TRAIN_FLOWS } from '#lib/domain.ts';
	import { fmt } from '#lib/data/items.ts';
	import { NODES, RESOURCE_COLORS, itemName, type ResourceNode } from '#lib/data/game/index.ts';
	import {
		EXTRACTOR_BY_ID,
		GEOTHERMAL_MW,
		extractionRate,
		extractorPower,
		extractorsFor
	} from '#lib/data/extraction.ts';
	import { MAP_BOUNDS, MAP_SCALE, fromLatLng, toLatLng } from '#lib/map.ts';
	import {
		PLATFORM_WIDTH_M,
		buildGraph,
		joinEnds,
		lineLegs,
		trackWidthCm,
		pathLength,
		polygonArea,
		project,
		simplify,
		type Pt
	} from '#lib/rail.ts';
	import { imageTileLayer } from '#lib/map-tiles.ts';
	import ItemIcon from '#lib/components/ItemIcon.svelte';
	import { KIND_LABEL } from '#lib/entities.ts';
	import { kindSvg } from '#lib/entity-icons.ts';
	import { inspect, inspector } from '#lib/inspector.svelte.ts';
	import ItemLabel from '#lib/components/ItemLabel.svelte';
	import {
		Check,
		Drone,
		Gem,
		Layers,
		MapPin,
		MousePointer2,
		Pentagon,
		Redo2,
		Spline,
		TrainFront,
		Undo2,
		X
	} from '@lucide/svelte';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();

	/* Filters and layers */
	const resources = [...new Set(NODES.map((n) => n.r))].sort((a, b) =>
		itemName(a).localeCompare(itemName(b))
	);
	const initial = page.url.searchParams.get('resource');
	let shown = $state<Record<string, boolean>>(
		Object.fromEntries(resources.map((r) => [r, !initial || r === initial]))
	);
	let purity = $state({ impure: true, normal: true, pure: true });
	let layers = $state({
		nodes: true,
		entities: true,
		stations: true,
		tracks: true,
		lines: true,
		footprints: true,
		ports: true,
		drones: true
	});
	let onlyFree = $state(false);

	/* Selection and modes */
	type Selected = { kind: 'node' | 'station' | 'port' | 'track'; id: string } | null;
	let selected = $state<Selected>(null);
	let mode = $state<
		| 'select'
		| 'place'
		| 'addStation'
		| 'moveStation'
		| 'addPort'
		| 'movePort'
		| 'drawTrack'
		| 'drawOutline'
	>('select');
	/** Points of the track or outline being drawn. */
	let draft = $state<Pt[]>([]);
	/** Entity whose outline is being drawn. */
	let outlineId = $state('');
	let drawing = $derived(mode === 'drawTrack' || mode === 'drawOutline');
	let pendingPort = $state<{ x: number; y: number } | null>(null);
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

	/** Extraction per resource vs. all nodes at Mk.3 250%. */
	let usage = $derived.by(() => {
		const rows = new Map<
			string,
			{ nodes: number; claimed: number; rate: number; online: number; max: number }
		>();
		for (const n of NODES) {
			if (n.t === 'frackingCore') continue;
			const row = rows.get(n.r) ?? { nodes: 0, claimed: 0, rate: 0, online: 0, max: 0 };
			row.nodes++;
			// Geysers count MW instead of items.
			if (n.t === 'geyser') {
				const mw = GEOTHERMAL_MW[n.p];
				row.max += mw;
				for (const c of claimsByNode.get(n.id) ?? []) {
					row.rate += mw;
					if (c.status === 'online') row.online += mw;
				}
				if (claimsByNode.has(n.id)) row.claimed++;
				rows.set(n.r, row);
				continue;
			}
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
	let zoom = $state(0);

	/** Screen pixels for a length in world cm at the current zoom. */
	const px = (cm: number) => (cm / MAP_SCALE) * 2 ** zoom;
	/** World cm for a length in screen pixels. */
	const cmOf = (pixels: number) => (pixels * MAP_SCALE) / 2 ** zoom;
	let trackPx = $derived(Math.max(2, px(data.settings.trackWidth * PLATFORM_WIDTH_M * 100)));

	const bounds = (b = MAP_BOUNDS) =>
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
			// One canvas for all vectors; a second one on top would swallow node clicks.
			renderer = L.canvas({ padding: 0.5 });
			const m = L.map(el, {
				renderer,
				crs: L.CRS.Simple,
				minZoom: -4,
				maxZoom: 4,
				zoomSnap: 0.5,
				zoomDelta: 0.5,
				wheelPxPerZoomLevel: 120,
				attributionControl: false,
				zoomControl: false
			});
			L.control.zoom({ position: 'bottomright' }).addTo(m);
			// Fit to the resource nodes, not the ocean.
			m.fitBounds(landBounds(), {
				paddingTopLeft: [64, 8],
				paddingBottomRight: [8, 8]
			});
			for (const k of [
				'grid',
				'footprints',
				'nodes',
				'claims',
				'tracks',
				'lines',
				'drones',
				'stations',
				'ports',
				'entities',
				'draft',
				'handles'
			]) {
				groups[k] = L.layerGroup().addTo(m);
			}
			zoom = m.getZoom();
			m.on('zoomend', () => (zoom = m.getZoom()));
			m.on('mousedown', (e: Leaflet.LeafletMouseEvent) => strokeStart(e));
			m.on('mousemove', (e: Leaflet.LeafletMouseEvent) => strokeMove(e));
			m.on('mouseup', () => strokeEnd());
			m.on('click', (e: Leaflet.LeafletMouseEvent) =>
				onMapClick(fromLatLng(e.latlng.lat, e.latlng.lng))
			);
			// Throttle to one update per frame.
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
			// Deep links from the inspector: ?focus=<entity> or ?node=<node>.
			const focusId = page.url.searchParams.get('focus');
			const nodeId = page.url.searchParams.get('node');
			const e = data.entities.find((x) => x.id === focusId);
			const n = nodeId ? NODE_BY_ID.get(nodeId) : undefined;
			if (e?.map) {
				m.setView(toLatLng(e.map.x, e.map.y), 1);
				inspect(e.id);
			} else if (n) {
				m.setView(toLatLng(n.x, n.y), 1);
				selected = { kind: 'node', id: n.id };
				inspect(null);
			}
		});
		return () => {
			disposed = true;
			map?.remove();
		};
	});

	function onMapClick(pos: { x: number; y: number }) {
		if (skipClick) {
			skipClick = false;
		} else if (drawing) {
			addPoint([pos.x, pos.y]);
		} else if (mode === 'place' && placeId) {
			place(placeId, pos);
			inspect(placeId);
			placeId = '';
			mode = 'select';
		} else if (mode === 'addStation') {
			pending = pos;
		} else if (mode === 'addPort') {
			pendingPort = pos;
		} else if (mode === 'movePort' && selected?.kind === 'port') {
			post('movePort', { id: selected.id, x: pos.x, y: pos.y });
			mode = 'select';
		} else if (mode === 'moveStation' && selected?.kind === 'station') {
			post('moveStation', { id: selected.id, x: pos.x, y: pos.y });
			mode = 'select';
		} else if (mode === 'select') {
			selected = null;
			inspect(null);
		}
	}

	/* Drawing tracks and outlines */

	/**
	 * Snap to the nearest station or track point, else onto the nearest track; outlines snap to
	 * their first point. Reach covers half the drawn track width, so tracks that touch on screen join.
	 * `own` is a track being edited: it never snaps to itself.
	 */
	function snap(p: Pt, own?: string): Pt {
		const reach = cmOf(12);
		const d = (q: Pt) => Math.hypot(p[0] - q[0], p[1] - q[1]);
		if (mode === 'drawOutline') return draft.length > 2 && d(draft[0]) <= reach ? draft[0] : p;
		const tol = reach + (data.settings.trackWidth * PLATFORM_WIDTH_M * 100) / 2;
		const others = data.tracks.filter((t) => t.id !== own);
		const pts: Pt[] = [
			...data.stations.map((s) => [s.x, s.y] as Pt),
			...others.flatMap((t) => t.points)
		];
		let best: { pt: Pt; d: number } | null = null;
		for (const q of pts) if (d(q) <= tol && (!best || d(q) < best.d)) best = { pt: q, d: d(q) };
		if (best) return best.pt;
		for (const t of others)
			for (let i = 1; i < t.points.length; i++) {
				const pr = project(p, t.points[i - 1], t.points[i]);
				if (pr.d <= tol && (!best || pr.d < best.d)) best = pr;
			}
		return best ? [Math.round(best.pt[0]), Math.round(best.pt[1])] : p;
	}

	function addPoint(raw: Pt) {
		const p = snap(raw);
		const last = draft.at(-1);
		// Clicking the last point again (or a double click) finishes; the first point closes an outline.
		if (last && Math.hypot(p[0] - last[0], p[1] - last[1]) <= cmOf(6)) return finishDraft();
		const first = draft[0];
		if (mode === 'drawOutline' && draft.length > 2 && p[0] === first[0] && p[1] === first[1])
			return finishDraft();
		draft = [...draft, p];
	}

	function stopDrawing() {
		draft = [];
		outlineId = '';
		mode = 'select';
	}

	async function finishDraft() {
		const pts = draft.map(([x, y]) => [Math.round(x), Math.round(y)]);
		if (mode === 'drawTrack' && pts.length > 1) {
			await post('addTrack', { points: JSON.stringify(pts) });
		} else if (mode === 'drawOutline' && outlineId && pts.length > 2) {
			const id = outlineId;
			await post('footprint', { id, kind: kindOf(id), points: JSON.stringify(pts) });
			inspect(id);
		} else return;
		stopDrawing();
	}

	function onKey(e: KeyboardEvent) {
		if (!drawing || (e.target as HTMLElement).closest('input, select, textarea')) return;
		if (e.key === ' ') panning = true;
		else if (e.key === 'Escape') stopDrawing();
		else if (e.key === 'Enter') finishDraft();
		else if (e.key === 'Backspace') draft = draft.slice(0, -1);
		else return;
		e.preventDefault();
	}

	/* Freehand: drag to draw a track; a stroke that starts a track saves it on release. */
	let stroke: Pt[] | null = null;
	let strokeBase: Pt[] | null = null;
	let skipClick = false;
	let panning = $state(false);

	function strokeStart(e: Leaflet.LeafletMouseEvent) {
		if (mode !== 'drawTrack' || panning || e.originalEvent.button !== 0) return;
		const p = fromLatLng(e.latlng.lat, e.latlng.lng);
		stroke = [[p.x, p.y]];
	}
	function strokeMove(e: Leaflet.LeafletMouseEvent) {
		if (!stroke) return;
		const p = fromLatLng(e.latlng.lat, e.latlng.lng);
		const last = stroke.at(-1)!;
		if (Math.hypot(p.x - last[0], p.y - last[1]) < cmOf(4)) return;
		stroke.push([p.x, p.y]);
		// Show it as it is drawn.
		draft = [...(strokeBase ??= draft), ...stroke];
	}
	function strokeEnd() {
		const s = stroke;
		const base = strokeBase ?? draft;
		stroke = null;
		strokeBase = null;
		// A plain click is handled by the click event.
		if (!s || s.length < 3) return;
		skipClick = true;
		const pts = simplify(s, cmOf(2));
		pts[0] = base.at(-1) ?? snap(pts[0]);
		pts[pts.length - 1] = snap(pts[pts.length - 1]);
		draft = [...base.slice(0, -1), ...pts];
		if (!base.length) finishDraft();
	}

	// While drawing tracks the mouse draws; hold Space to pan. Double click finishes instead of zooming.
	$effect(() => {
		if (!map) return;
		if (drawing) map.doubleClickZoom.disable();
		else map.doubleClickZoom.enable();
		if (mode === 'drawTrack' && !panning) map.dragging.disable();
		else map.dragging.enable();
	});

	/** Clicks on map objects add a point while drawing; true when handled. */
	function drawClick(e: Leaflet.LeafletMouseEvent) {
		L.DomEvent.stop(e);
		if (!drawing) return false;
		onMapClick(fromLatLng(e.latlng.lat, e.latlng.lng));
		return true;
	}

	async function send(action: string, values: Record<string, string | number>) {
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

	/* Undo and redo for map edits: tracks, outlines and positions */

	type Change = { key: string; value: string | null };
	type Step = { before: Change[]; after: Change[] };
	const UNDOABLE = new Set([
		'place',
		'moveStation',
		'movePort',
		'addTrack',
		'updateTrack',
		'moveVertex',
		'deleteTrack',
		'footprint'
	]);
	let undoStack = $state<Step[]>([]);
	let redoStack = $state<Step[]>([]);

	/** What undo can restore, by key: t: track, e: entity, s: station, p: port. */
	function capture() {
		const m = new Map<string, string>();
		for (const t of data.tracks) m.set(`t:${t.id}`, JSON.stringify(t.points));
		for (const e of data.entities)
			m.set(`e:${e.id}`, JSON.stringify({ kind: e.kind, map: e.map, footprint: e.footprint }));
		for (const st of data.stations) m.set(`s:${st.id}`, JSON.stringify({ x: st.x, y: st.y }));
		for (const p of data.ports) m.set(`p:${p.id}`, JSON.stringify({ x: p.x, y: p.y }));
		return m;
	}

	/** Post a form action; map edits are recorded for undo. */
	async function post(action: string, values: Record<string, string | number>) {
		if (!UNDOABLE.has(action)) return send(action, values);
		const before = capture();
		await send(action, values);
		const after = capture();
		const step: Step = { before: [], after: [] };
		for (const key of new Set([...before.keys(), ...after.keys()])) {
			const [b, a] = [before.get(key) ?? null, after.get(key) ?? null];
			// Only tracks are created and deleted here.
			if (b === a || (!key.startsWith('t:') && (b === null || a === null))) continue;
			step.before.push({ key, value: b });
			step.after.push({ key, value: a });
		}
		if (step.before.length) ((undoStack = [...undoStack.slice(-99), step]), (redoStack = []));
	}

	async function undo() {
		const step = undoStack.at(-1);
		if (!step) return;
		undoStack = undoStack.slice(0, -1);
		await send('restore', { changes: JSON.stringify(step.before) });
		redoStack = [...redoStack, step];
	}
	async function redo() {
		const step = redoStack.at(-1);
		if (!step) return;
		redoStack = redoStack.slice(0, -1);
		await send('restore', { changes: JSON.stringify(step.after) });
		undoStack = [...undoStack, step];
	}

	// World map, or a grid if it fails to load.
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
			const { xMin, xMax, yMin, yMax } = MAP_BOUNDS;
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
		const layer = imageTileLayer(L, map, '/map/world.webp', MAP_BOUNDS, b, () => {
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
					if (drawClick(e)) return;
					if (mode === 'select') ((selected = { kind: 'node', id: n.id }), inspect(null));
				})
				.addTo(g);
		}
	});

	// Factories and plants.
	$effect(() => {
		if (!map) return;
		const g = groups.entities;
		g.clearLayers();
		if (!layers.entities) return;
		for (const e of data.entities) {
			if (!e.map) continue;
			const pos = toLatLng(e.map.x, e.map.y);
			const icon = L.divIcon({
				className: '',
				html: `<div class="map-entity ${e.kind} ${e.status ?? ''} ${inspector.id === e.id ? 'sel' : ''}"><span>${kindSvg(e.kind)}</span><b>${escapeHtml(e.name)}</b></div>`,
				iconSize: [0, 0]
			});
			L.marker(pos, { icon, draggable: mode === 'select' })
				.on('click', (ev) => {
					if (drawClick(ev)) return;
					selected = null;
					inspect(e.id);
				})
				.on('dragend', (ev) => {
					const ll = (ev.target as Leaflet.Marker).getLatLng();
					place(e.id, fromLatLng(ll.lat, ll.lng));
				})
				.addTo(g);
			// Lines to the nodes it extracts from.
			for (const c of data.claims) {
				if (!c.factoryIds.includes(e.id)) continue;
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

	// Drawn tracks; a selected track shows draggable points.
	/** Tracks as drawn and routed: ends within a track width join (also saved on each edit). */
	let tracks = $derived(joinEnds(data.tracks, trackWidthCm(data.settings)));
	let graph = $derived(
		buildGraph(
			tracks.map((t) => t.points),
			data.stations
		)
	);
	$effect(() => {
		if (!map) return;
		groups.tracks.clearLayers();
		trackLayers.clear();
		if (!layers.tracks) return;
		for (const t of tracks) {
			const sel = selected?.kind === 'track' && selected.id === t.id;
			const line = L.polyline(
				t.points.map(([x, y]) => toLatLng(x, y)),
				// Opaque with round ends, so joined tracks overlap without a seam.
				{
					color: sel ? '#d8dbe0' : '#7d828b',
					weight: trackPx,
					opacity: 1,
					lineCap: 'round',
					lineJoin: 'round'
				}
			)
				.bindTooltip(`Track · ${fmt(pathLength(t.points) / 100_000, 2)} km`, { sticky: true })
				.on('click', (e) => {
					if (drawClick(e)) return;
					if (mode === 'select') ((selected = { kind: 'track', id: t.id }), inspect(null));
				})
				.addTo(groups.tracks);
			trackLayers.set(t.id, line);
		}
	});
	let selTrack = $derived(
		selected?.kind === 'track' ? data.tracks.find((t) => t.id === selected!.id) : undefined
	);
	/* Editing points of the selected track or outline */

	const trackLayers = new Map<string, Leaflet.Polyline>();
	const outlineLayers = new Map<string, Leaflet.Polygon>();
	let selOutline = $derived(
		layers.footprints
			? data.entities.find((e) => e.id === inspector.id && e.footprint.length > 2)
			: undefined
	);
	/** The shape whose points can be dragged. */
	let editing = $derived.by(() => {
		if (mode !== 'select') return null;
		if (selTrack) return { kind: 'track' as const, id: selTrack.id, points: selTrack.points };
		if (selOutline)
			return { kind: 'outline' as const, id: selOutline.id, points: selOutline.footprint };
		return null;
	});
	const same = (a: Pt, b: Pt) => Math.hypot(a[0] - b[0], a[1] - b[1]) <= 1;
	const ll = (pts: Pt[]) => pts.map(([x, y]) => toLatLng(x, y));

	/** Redraw while dragging: the shape, and for tracks every track sharing the moved point. */
	function preview(pts: Pt[], move?: { from: Pt; to: Pt }) {
		if (editing?.kind === 'outline') return outlineLayers.get(editing.id)?.setLatLngs(ll(pts));
		for (const t of tracks) {
			const line = trackLayers.get(t.id);
			if (t.id === editing?.id) line?.setLatLngs(ll(pts));
			else if (move && t.points.some((q) => same(q, move.from)))
				line?.setLatLngs(ll(t.points.map((q) => (same(q, move.from) ? move.to : q))));
		}
	}

	$effect(() => {
		if (!map) return;
		groups.handles.clearLayers();
		const shape = editing;
		if (!shape) return;
		const { points } = shape;
		const closed = shape.kind === 'outline';
		const min = closed ? 3 : 2;
		const pos = (m: Leaflet.Marker): Pt => {
			const p = fromLatLng(m.getLatLng().lat, m.getLatLng().lng);
			return [Math.round(p.x), Math.round(p.y)];
		};
		const save = (pts: Pt[]) =>
			shape.kind === 'track'
				? post('updateTrack', { id: shape.id, points: JSON.stringify(pts) })
				: post('footprint', { id: shape.id, kind: kindOf(shape.id), points: JSON.stringify(pts) });
		const handle = (at: Pt, cls: string) =>
			L.marker(toLatLng(at[0], at[1]), {
				icon: L.divIcon({
					className: '',
					html: `<div class="map-handle ${cls}"></div>`,
					iconSize: [0, 0]
				}),
				draggable: true
			}).on('click', (e) => L.DomEvent.stop(e));

		points.forEach((p, i) => {
			const moved = (m: Leaflet.Marker) => points.map((q, j) => (j === i ? pos(m) : q));
			handle(p, '')
				.on('drag', (e) => preview(moved(e.target), { from: p, to: pos(e.target) }))
				.on('dragend', (e) => {
					if (shape.kind === 'outline') return save(moved(e.target));
					const [x, y] = snap(pos(e.target), shape.id);
					post('moveVertex', { fromX: p[0], fromY: p[1], x, y });
				})
				.on('contextmenu', (e) => {
					L.DomEvent.stop(e);
					if (points.length > min) save(points.filter((_, j) => j !== i));
				})
				.addTo(groups.handles);
		});
		// Drag a midpoint to insert a point there.
		const segs = closed ? points.length : points.length - 1;
		for (let i = 0; i < segs; i++) {
			const a = points[i];
			const b = points[(i + 1) % points.length];
			const inserted = (m: Leaflet.Marker) => [
				...points.slice(0, i + 1),
				pos(m),
				...points.slice(i + 1)
			];
			handle([(a[0] + b[0]) / 2, (a[1] + b[1]) / 2], 'mid')
				.on('drag', (e) => preview(inserted(e.target)))
				.on('dragend', (e) => {
					const pts = inserted(e.target);
					if (shape.kind === 'track') pts[i + 1] = snap(pts[i + 1], shape.id);
					save(pts);
				})
				.addTo(groups.handles);
		}
	});

	// Factory and plant outlines.
	const KIND_COLOR = { factory: '#f99d3b', power: '#4fb7d9', nuclear: '#8be04e' };
	$effect(() => {
		if (!map) return;
		groups.footprints.clearLayers();
		outlineLayers.clear();
		if (!layers.footprints) return;
		for (const e of data.entities) {
			if (e.footprint.length < 3) continue;
			const sel = inspector.id === e.id;
			const shape = L.polygon(
				e.footprint.map(([x, y]) => toLatLng(x, y)),
				{
					color: sel ? '#fff' : KIND_COLOR[e.kind],
					weight: sel ? 3 : 2,
					fillColor: KIND_COLOR[e.kind],
					fillOpacity: 0.22,
					dashArray: e.status === 'planned' ? '6 4' : undefined
				}
			)
				.bindTooltip(`${e.name} · ${fmt(polygonArea(e.footprint) / 10_000, 0)} m²`, {
					sticky: true
				})
				.on('click', (ev) => {
					if (drawClick(ev)) return;
					if (mode === 'select') ((selected = null), inspect(e.id));
				})
				.addTo(groups.footprints);
			outlineLayers.set(e.id, shape);
		}
	});

	// What is being drawn, with a rubber band to the cursor.
	$effect(() => {
		if (!map) return;
		const g = groups.draft;
		g.clearLayers();
		if (!drawing || !draft.length) return;
		const pts = draft.map(([x, y]) => toLatLng(x, y));
		const tail = cursor ? [...pts, toLatLng(cursor.x, cursor.y)] : pts;
		const style = { color: '#fff', weight: 2, interactive: false };
		if (mode === 'drawTrack') {
			L.polyline(pts, { ...style, color: '#d8dbe0', weight: trackPx, opacity: 0.8 }).addTo(g);
			L.polyline(tail.slice(-2), { ...style, dashArray: '6 6' }).addTo(g);
		} else {
			L.polygon(tail, { ...style, fillColor: '#fff', fillOpacity: 0.15, dashArray: '6 6' }).addTo(
				g
			);
		}
		for (const p of pts)
			L.circleMarker(p, { ...style, radius: 4, fillColor: '#f99d3b', fillOpacity: 1 }).addTo(g);
	});

	// Train stations and lines.
	let stationById = $derived(new Map(data.stations.map((s) => [s.id, s])));
	$effect(() => {
		if (!map) return;
		groups.stations.clearLayers();
		groups.lines.clearLayers();
		if (layers.lines) {
			const weight = Math.max(3, trackPx / 3);
			for (const line of data.lines) {
				const legs = lineLegs(
					graph,
					line.stops.map((s) => s.stationId),
					stationById
				);
				for (const leg of legs)
					L.polyline(
						leg.pts.map(([x, y]) => toLatLng(x, y)),
						{
							color: line.color,
							weight,
							opacity: 0.9,
							// Not on drawn tracks: straight and dashed.
							dashArray: leg.onTrack ? undefined : '8 8'
						}
					)
						.bindTooltip(line.name, { sticky: true })
						.on('click', (e) => void drawClick(e))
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
					if (drawClick(e)) return;
					if (mode === 'select') ((selected = { kind: 'station', id: s.id }), inspect(null));
				})
				.addTo(groups.stations);
		}
	});

	// Drone ports and the routes their drones fly.
	const DRONE_COLOR = '#c47cf0';
	let portById = $derived(new Map(data.ports.map((p) => [p.id, p])));
	$effect(() => {
		if (!map) return;
		groups.ports.clearLayers();
		groups.drones.clearLayers();
		if (layers.drones) {
			for (const p of data.ports) {
				const t = p.targetId ? portById.get(p.targetId) : undefined;
				if (!t) continue;
				L.polyline([toLatLng(p.x, p.y), toLatLng(t.x, t.y)], {
					color: DRONE_COLOR,
					weight: 3,
					opacity: 0.9,
					dashArray: '8 6'
				})
					.bindTooltip(`${p.name} → ${t.name}`, { sticky: true })
					.addTo(groups.drones);
			}
		}
		if (!layers.ports) return;
		for (const p of data.ports) {
			const sel = selected?.kind === 'port' && selected.id === p.id;
			const icon = L.divIcon({
				className: '',
				html: `<div class="map-port ${sel ? 'sel' : ''}"><span>✈</span><b>${escapeHtml(p.name)}</b></div>`,
				iconSize: [0, 0]
			});
			L.marker(toLatLng(p.x, p.y), { icon })
				.on('click', (e) => {
					if (drawClick(e)) return;
					if (mode === 'select') ((selected = { kind: 'port', id: p.id }), inspect(null));
				})
				.addTo(groups.ports);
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
	let selStation = $derived(
		selected?.kind === 'station' ? data.stations.find((s) => s.id === selected!.id) : undefined
	);
	let selPort = $derived(
		selected?.kind === 'port' ? data.ports.find((p) => p.id === selected!.id) : undefined
	);
	let factories = $derived(data.entities.filter((e) => e.kind === 'factory'));
	let entityName = $derived(new Map(data.entities.map((e) => [e.id, e.name])));
	const kindOf = (id: string) => data.entities.find((e) => e.id === id)?.kind ?? 'factory';
	const place = (id: string, p: { x: number | string; y: number | string }) =>
		post('place', { id, kind: kindOf(id), x: p.x, y: p.y });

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
	let unplaced = $derived(data.entities.filter((e) => !e.map));

	/* Tools */
	type Tool = 'select' | 'drawTrack' | 'addStation' | 'addPort' | 'place' | 'drawOutline';
	const TOOLS: { id: Tool; label: string; icon: typeof MousePointer2; key: string }[] = [
		{ id: 'select', label: 'Select and move', icon: MousePointer2, key: 'v' },
		{ id: 'drawTrack', label: 'Draw track', icon: Spline, key: 't' },
		{ id: 'addStation', label: 'Add train station', icon: TrainFront, key: 's' },
		{ id: 'addPort', label: 'Add drone port', icon: Drone, key: 'd' },
		{ id: 'place', label: 'Place factory or plant', icon: MapPin, key: 'p' },
		{ id: 'drawOutline', label: 'Draw outline', icon: Pentagon, key: 'o' }
	];
	/** Entity list shown for the place and outline tools. */
	let picker = $state<'place' | 'drawOutline' | null>(null);
	/** Open side panel. */
	let panel = $state<'layers' | 'resources' | null>(null);

	function setTool(t: Tool) {
		draft = [];
		outlineId = '';
		placeId = '';
		pending = null;
		pendingPort = null;
		picker = null;
		if (t !== 'select') selected = null;
		if (t === 'place' || t === 'drawOutline') {
			picker = t;
			mode = 'select';
		} else mode = t;
	}
	function pick(id: string) {
		if (picker === 'place') ((placeId = id), (mode = 'place'));
		else ((outlineId = id), (mode = 'drawOutline'));
		picker = null;
	}
	const activeTool = (t: Tool) =>
		t === 'place' || t === 'drawOutline'
			? picker === t || mode === t
			: t === 'select'
				? mode === 'select' && !picker
				: mode === t;

	// Shortcuts for the tools, outside of inputs.
	function onToolKey(e: KeyboardEvent) {
		if ((e.target as HTMLElement).closest('input, select, textarea')) return;
		const z = e.key.toLowerCase() === 'z';
		if ((e.metaKey || e.ctrlKey) && (z || e.key.toLowerCase() === 'y')) {
			e.preventDefault();
			if (drawing && draft.length && z && !e.shiftKey) draft = draft.slice(0, -1);
			else if (z && !e.shiftKey) undo();
			else redo();
			return;
		}
		if (e.metaKey || e.ctrlKey || e.altKey) return;
		if (drawing && draft.length) return;
		const t = TOOLS.find((x) => x.key === e.key.toLowerCase());
		if (t) setTool(t.id);
		else if (e.key === 'Escape' && (mode !== 'select' || picker)) setTool('select');
	}

	// Remembered per browser.
	onMount(() => {
		const v = localStorage.getItem('satis-inc.map-panel');
		panel = v === 'layers' || v === 'resources' ? v : null;
	});
	function togglePanel(p: 'layers' | 'resources') {
		panel = panel === p ? null : p;
		localStorage.setItem('satis-inc.map-panel', panel ?? '');
	}
	const allResources = (on: boolean) => (shown = Object.fromEntries(resources.map((r) => [r, on])));
</script>

<svelte:head><title>Map · Satis Inc</title></svelte:head>
<svelte:window
	onkeydown={(e) => (onKey(e), e.defaultPrevented || onToolKey(e))}
	onkeyup={(e) => e.key === ' ' && (panning = false)}
/>

<div class="map-page">
	<div class="map-wrap">
		<div class="map" bind:this={el} class:crosshair={mode !== 'select'}></div>

		<div class="rail" role="toolbar" aria-label="Map tools">
			{#each TOOLS as t (t.id)}
				<button
					class:on={activeTool(t.id)}
					title="{t.label} ({t.key.toUpperCase()})"
					aria-label={t.label}
					onclick={() => setTool(t.id)}
				>
					<t.icon size={18} />
				</button>
			{/each}
			<hr />
			<button title="Undo (⌘Z)" aria-label="Undo" disabled={!undoStack.length} onclick={undo}>
				<Undo2 size={18} />
			</button>
			<button title="Redo (⇧⌘Z)" aria-label="Redo" disabled={!redoStack.length} onclick={redo}>
				<Redo2 size={18} />
			</button>
			<hr />
			<button
				class:on={panel === 'layers'}
				title="Layers"
				aria-label="Layers"
				onclick={() => togglePanel('layers')}
			>
				<Layers size={18} />
			</button>
			<button
				class:on={panel === 'resources'}
				title="Resources"
				aria-label="Resources"
				onclick={() => togglePanel('resources')}
			>
				<Gem size={18} />
			</button>
		</div>

		{#if picker}
			<div class="side panel">
				<header>
					<h2>{picker === 'place' ? 'Place on map' : 'Draw outline'}</h2>
					<button class="icon-btn" title="Close" onclick={() => setTool('select')}>
						<X size={16} />
					</button>
				</header>
				<div class="body stack scroll">
					<div class="muted small">
						{picker === 'place'
							? 'Pick one, then click the map.'
							: 'Pick one, then click its corners on the map.'}
					</div>
					{#each ['factory', 'power', 'nuclear'] as const as k (k)}
						{@const list = data.entities.filter((e) => e.kind === k)}
						{#if list.length}
							<div class="picks">
								<h3>{KIND_LABEL[k]}</h3>
								{#each list as e (e.id)}
									<button class="pick" onclick={() => pick(e.id)}>
										<span class="grow">{e.name}</span>
										{#if picker === 'place'}
											<span class="muted small">{e.map ? 'move' : 'not placed'}</span>
										{:else if e.footprint.length}
											<span class="muted small">redraw</span>
										{/if}
									</button>
								{/each}
							</div>
						{/if}
					{:else}
						<div class="muted">No factories or plants yet.</div>
					{/each}
				</div>
			</div>
		{:else if panel === 'layers'}
			<div class="side panel">
				<header>
					<h2>Layers</h2>
					<button class="icon-btn" title="Close" onclick={() => togglePanel('layers')}>
						<X size={16} />
					</button>
				</header>
				<div class="body stack">
					<div class="checks">
						<label>
							<input type="checkbox" bind:checked={layers.entities} /> Factories and plants
						</label>
						<label><input type="checkbox" bind:checked={layers.footprints} /> Outlines</label>
						<label><input type="checkbox" bind:checked={layers.tracks} /> Tracks</label>
						<label><input type="checkbox" bind:checked={layers.lines} /> Train lines</label>
						<label><input type="checkbox" bind:checked={layers.stations} /> Train stations</label>
						<label><input type="checkbox" bind:checked={layers.ports} /> Drone ports</label>
						<label><input type="checkbox" bind:checked={layers.drones} /> Drone routes</label>
						<label><input type="checkbox" bind:checked={layers.nodes} /> Resource nodes</label>
					</div>
					{#if unplaced.length}
						<div class="muted small">
							{unplaced.length} factories and plants not on the map yet.
							<button class="link" onclick={() => setTool('place')}>Place</button>
						</div>
					{/if}
				</div>
			</div>
		{:else if panel === 'resources'}
			<div class="side panel">
				<header>
					<h2>Resources</h2>
					<span class="muted small">{NODES.length} nodes</span>
					<button class="icon-btn" title="Close" onclick={() => togglePanel('resources')}>
						<X size={16} />
					</button>
				</header>
				<div class="body stack scroll">
					<div class="checks row">
						<label><input type="checkbox" bind:checked={purity.impure} /> Impure</label>
						<label><input type="checkbox" bind:checked={purity.normal} /> Normal</label>
						<label><input type="checkbox" bind:checked={purity.pure} /> Pure</label>
					</div>
					<div class="checks row">
						<label><input type="checkbox" bind:checked={onlyFree} /> Only unused nodes</label>
						<span class="spacer"></span>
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
											title="Show only this"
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
										{fmt(u.rate, 0)}{r === 'Desc_GeothermalEnergy_C' ? ' MW' : ''}
									</td>
								</tr>
							{/each}
						</tbody>
					</table>
					<div class="muted small">
						Used = nodes with a planned extractor. Hover a rate for the maximum with the best
						extractor at 250%.
					</div>
				</div>
			</div>
		{/if}

		{#if editing?.kind === 'outline'}
			<div class="hint">
				<span>
					Drag a corner to move it, drag a small point to add one, right-click a corner to remove
					it.
				</span>
				<button class="btn small ghost" onclick={() => inspect(null)}>Done</button>
			</div>
		{/if}
		{#if mode !== 'select'}
			{@const outlined = data.entities.find((e) => e.id === outlineId)}
			{@const placing = data.entities.find((e) => e.id === placeId)}
			<div class="hint">
				<span>
					{#if mode === 'drawTrack'}
						Drag to draw, or click points. Ends snap to stations and tracks. Space pans.
					{:else if mode === 'drawOutline'}
						Outline of <strong>{outlined?.name}</strong>: click the corners, then the first one.
					{:else if mode === 'place'}
						Click where <strong>{placing?.name}</strong> goes.
					{:else if mode === 'addStation'}
						Click where the station goes.
					{:else if mode === 'addPort'}
						Click where the drone port goes.
					{:else}
						Click the new position.
					{/if}
				</span>
				{#if drawing && draft.length > 1}
					<span class="num orange">
						{mode === 'drawTrack'
							? `${fmt(pathLength(draft) / 100_000, 2)} km`
							: `${fmt(polygonArea(draft) / 10_000, 0)} m²`}
					</span>
				{/if}
				{#if drawing}
					<button
						class="btn small"
						disabled={draft.length < (mode === 'drawTrack' ? 2 : 3)}
						title="Enter"
						onclick={finishDraft}
					>
						<Check size={14} /> Finish
					</button>
					<button
						class="btn small ghost"
						disabled={!draft.length}
						title="Backspace"
						onclick={() => (draft = draft.slice(0, -1))}
					>
						<Undo2 size={14} />
					</button>
					{#if outlined?.footprint.length}
						<button
							class="btn small danger"
							onclick={async () => {
								await post('footprint', { id: outlined.id, kind: outlined.kind, points: '' });
								setTool('select');
							}}
						>
							Remove outline
						</button>
					{/if}
				{/if}
				<button class="btn small ghost" title="Esc" onclick={() => setTool('select')}>
					Cancel
				</button>
			</div>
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
							{#each factories as f (f.id)}<option value={f.id}>{f.name}</option>{/each}
						</select>
					</label>
					<label>
						Direction
						<select name="flow">
							{#each TRAIN_FLOWS as f (f)}<option value={f}>{FLOW_LABEL[f]}</option>{/each}
						</select>
					</label>
					<div class="row">
						<button class="btn">Add station</button>
						<button type="button" class="btn ghost" onclick={() => (pending = null)}>Cancel</button>
					</div>
				</div>
			</form>
		{/if}

		{#if pendingPort}
			<form
				class="float panel"
				method="POST"
				action="?/addPort"
				use:enhance={() =>
					async ({ update }) => {
						pendingPort = null;
						mode = 'select';
						await update();
					}}
			>
				<header><h2>New drone port</h2></header>
				<div class="body stack">
					<input type="hidden" name="x" value={pendingPort.x} />
					<input type="hidden" name="y" value={pendingPort.y} />
					<label>Name <input name="name" required placeholder="e.g. Motor plant drones" /></label>
					<label>
						Serves
						<select name="entityId">
							<option value="">Nothing</option>
							{#each data.entities as e (e.id)}<option value={e.id}>{e.name}</option>{/each}
						</select>
					</label>
					<label>
						Direction
						<select name="flow" value="both">
							{#each PORT_FLOWS as f (f)}<option value={f}>{FLOW_LABEL[f]}</option>{/each}
						</select>
					</label>
					<div class="row">
						<button class="btn">Add drone port</button>
						<button type="button" class="btn ghost" onclick={() => (pendingPort = null)}>
							Cancel
						</button>
					</div>
				</div>
			</form>
		{/if}

		{#snippet feeds(ids: string[])}
			<fieldset class="checks feeds">
				<legend>Feeds</legend>
				{#each data.entities as f (f.id)}
					<label>
						<input type="checkbox" name="factoryId" value={f.id} checked={ids.includes(f.id)} />
						{f.name}
					</label>
				{:else}
					<span class="muted small">No factories or plants yet.</span>
				{/each}
			</fieldset>
		{/snippet}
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
						<form
							method="POST"
							action="?/updateClaim"
							use:enhance={() =>
								({ update }) =>
									update({ reset: false })}
							class="claim stack"
						>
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
							{@render feeds(c.factoryIds)}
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
							{@render feeds([])}
							<input type="hidden" name="status" value="planned" />
							<button class="btn">Claim node</button>
						</form>
					{/if}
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
							{FLOW_LABEL[selStation.flow].replace(/ it$/, '')}
							<a href="/factories/{selStation.factoryId}">
								{entityName.get(selStation.factoryId)}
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
		{:else if selTrack}
			<div class="float panel">
				<header>
					<h2>Track</h2>
					<button class="icon-btn" onclick={() => (selected = null)} title="Close">✕</button>
				</header>
				<div class="body stack">
					<div class="num">
						{fmt(pathLength(selTrack.points) / 100_000, 2)} km · {selTrack.points.length} points
					</div>
					<div class="muted small">
						Drag a point to move it (joined tracks move with it), drag a small point to add one,
						right-click a point to remove it.
					</div>
					<div class="row">
						<button
							class="btn ghost danger"
							onclick={() => {
								post('deleteTrack', { id: selTrack!.id });
								selected = null;
							}}
						>
							Delete track
						</button>
					</div>
				</div>
			</div>
		{:else if selPort}
			{@const target = selPort.targetId ? portById.get(selPort.targetId) : undefined}
			<div class="float panel">
				<header>
					<h2>{selPort.name}</h2>
					<button class="icon-btn" onclick={() => (selected = null)} title="Close">✕</button>
				</header>
				<div class="body stack">
					{#if selPort.entityId}
						<div>
							{FLOW_LABEL[selPort.flow].replace(/ it$/, '')}
							<button class="link" onclick={() => inspect(selPort.entityId)}>
								{entityName.get(selPort.entityId)}
							</button>
						</div>
					{/if}
					<div>
						{#if target}Drone flies to <strong>{target.name}</strong>
						{:else}<span class="muted">No destination yet.</span>{/if}
					</div>
					<div class="row">
						<a class="btn ghost" href="/drones">Edit in drones</a>
						<button class="btn ghost" onclick={() => (mode = 'movePort')}>Move</button>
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
		left: 64px;
		z-index: 1000;
		width: 320px;
		max-height: calc(100% - 24px);
		display: flex;
		flex-direction: column;
		box-shadow: 0 8px 30px rgba(0, 0, 0, 0.5);
	}
	.rail {
		position: absolute;
		top: 12px;
		left: 12px;
		z-index: 1001;
		display: flex;
		flex-direction: column;
		gap: 2px;
		padding: 4px;
		background: var(--panel);
		border: 1px solid var(--line);
		box-shadow: 0 8px 30px rgba(0, 0, 0, 0.5);
	}
	.rail button {
		display: grid;
		place-items: center;
		width: 34px;
		height: 34px;
		background: none;
		border: none;
		color: var(--text);
		cursor: pointer;
	}
	.rail button:hover {
		background: var(--panel-3);
	}
	.rail button:disabled {
		opacity: 0.35;
		cursor: default;
		background: none;
	}
	.rail button.on {
		background: var(--orange);
		color: #1b1307;
	}
	.rail hr {
		width: 100%;
		border: 0;
		border-top: 1px solid var(--line);
		margin: 2px 0;
	}
	.hint {
		position: absolute;
		bottom: 16px;
		left: 50%;
		transform: translateX(-50%);
		z-index: 1000;
		display: flex;
		align-items: center;
		gap: 0.6rem;
		max-width: calc(100% - 140px);
		padding: 0.5rem 0.6rem 0.5rem 1rem;
		background: var(--panel);
		border: 1px solid var(--line);
		border-left: 3px solid var(--orange);
		box-shadow: 0 8px 30px rgba(0, 0, 0, 0.5);
		font-size: 0.9rem;
	}
	.hint .btn:disabled {
		opacity: 0.4;
		cursor: default;
	}
	.picks {
		display: grid;
		gap: 2px;
	}
	.picks h3 {
		margin-bottom: 0.2rem;
	}
	.pick {
		display: flex;
		align-items: center;
		gap: 0.5rem;
		background: var(--panel-2);
		border: none;
		border-left: 3px solid transparent;
		color: var(--text);
		padding: 0.45rem 0.6rem;
		font: inherit;
		text-align: left;
		cursor: pointer;
	}
	.pick:hover {
		border-left-color: var(--orange);
		background: var(--panel-3);
	}
	.pick .grow {
		flex: 1;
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
	.feeds {
		border: 0;
		padding: 0;
		margin: 0;
	}
	.feeds legend {
		padding: 0 0 0.25rem;
		font-family: var(--font-head);
		text-transform: uppercase;
		letter-spacing: 0.08em;
		font-size: 0.78rem;
		color: var(--muted);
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
	.map-wrap :global(.map-entity),
	.map-wrap :global(.map-station),
	.map-wrap :global(.map-port) {
		position: absolute;
		transform: translate(-50%, -50%);
		display: flex;
		align-items: center;
		gap: 4px;
		white-space: nowrap;
		pointer-events: auto;
	}
	.map-wrap :global(.map-entity span) {
		display: grid;
		place-items: center;
		width: 22px;
		height: 22px;
		background: var(--orange);
		color: #1b1307;
		border: 2px solid #1b1307;
		font-size: 13px;
	}
	.map-wrap :global(.map-entity.power span) {
		background: var(--fluid);
	}
	.map-wrap :global(.map-entity.nuclear span) {
		background: var(--nuke);
	}
	.map-wrap :global(.map-entity.planned span) {
		background: var(--panel-3);
		color: var(--orange);
		border-color: var(--orange);
	}
	.map-wrap :global(.map-entity.building span) {
		background: var(--warn);
	}
	.map-wrap :global(.map-entity.offline span) {
		background: var(--bad);
	}
	.map-wrap :global(.map-entity.sel span),
	.map-wrap :global(.map-station.sel span),
	.map-wrap :global(.map-port.sel span) {
		outline: 3px solid #fff;
	}
	.map-wrap :global(.map-entity b),
	.map-wrap :global(.map-station b),
	.map-wrap :global(.map-port b) {
		font-family: var(--font-head);
		font-size: 12px;
		text-transform: uppercase;
		letter-spacing: 0.05em;
		color: var(--text);
		text-shadow:
			0 0 3px #000,
			0 0 3px #000;
	}
	.map-wrap :global(.map-handle) {
		position: absolute;
		transform: translate(-50%, -50%);
		width: 12px;
		height: 12px;
		background: var(--orange);
		border: 2px solid #1b1307;
		cursor: move;
		pointer-events: auto;
	}
	.map-wrap :global(.map-handle.mid) {
		width: 9px;
		height: 9px;
		background: #d8dbe0;
		border-width: 1px;
		opacity: 0.85;
		cursor: copy;
	}
	.map-wrap :global(.map-port span) {
		display: grid;
		place-items: center;
		width: 20px;
		height: 20px;
		background: var(--drone);
		color: #160d22;
		border: 2px solid #160d22;
		font-size: 12px;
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
