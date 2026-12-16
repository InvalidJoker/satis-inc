/** Drawn rail network: parsing, lengths and routing between stations. Units are Unreal cm. */

export type Pt = [number, number];

/** Platform width (satisfactory.wiki.gg: Train Station, Freight Platform: 34 m × 16 m). */
export const PLATFORM_WIDTH_M = 34;
/** Track width (satisfactory.wiki.gg: Railway: 6 m). */
export const TRACK_WIDTH_M = 6;

/** Map settings stored under the `map` app setting. */
export interface MapSettings {
	/** Width of drawn tracks, in platform widths. */
	trackWidth: number;
}
export const MAP_SETTINGS: MapSettings = { trackWidth: 1 };

/** Track ends this close count as joined. */
const JOIN_CM = 500;
/** Stations this close to a track are on it. */
export const STATION_REACH_CM = 10_000;

/** Parse a JSON point list, dropping anything that is not [x, y]. */
export function parsePoints(json: string | null | undefined): Pt[] {
	if (!json) return [];
	try {
		const v = JSON.parse(json);
		if (!Array.isArray(v)) return [];
		return v
			.filter((p) => Array.isArray(p) && Number.isFinite(p[0]) && Number.isFinite(p[1]))
			.map((p) => [p[0], p[1]] as Pt);
	} catch {
		return [];
	}
}

const dist = (a: Pt, b: Pt) => Math.hypot(a[0] - b[0], a[1] - b[1]);

export function pathLength(pts: Pt[]): number {
	let d = 0;
	for (let i = 1; i < pts.length; i++) d += dist(pts[i - 1], pts[i]);
	return d;
}

/** Polygon area in cm² (shoelace). */
export function polygonArea(pts: Pt[]): number {
	let a = 0;
	for (let i = 0; i < pts.length; i++) {
		const [x1, y1] = pts[i];
		const [x2, y2] = pts[(i + 1) % pts.length];
		a += x1 * y2 - x2 * y1;
	}
	return Math.abs(a) / 2;
}

/** Closest point on segment ab to p, with its position t along it (0..1). */
export function project(p: Pt, a: Pt, b: Pt): { pt: Pt; t: number; d: number } {
	const dx = b[0] - a[0];
	const dy = b[1] - a[1];
	const len2 = dx * dx + dy * dy;
	const t = len2 ? Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / len2)) : 0;
	const pt: Pt = [a[0] + t * dx, a[1] + t * dy];
	return { pt, t, d: dist(p, pt) };
}

interface Graph {
	pts: Pt[];
	adj: Map<number, { to: number; w: number }[]>;
	/** Station id -> graph node. */
	stations: Map<string, number>;
}

/** Build the network; vertices joined where tracks meet or a track end touches another track. */
export function buildGraph(
	tracks: Pt[][],
	stations: { id: string; x: number; y: number }[]
): Graph {
	const pts: Pt[] = [];
	const adj = new Map<number, { to: number; w: number }[]>();
	const node = (p: Pt) => {
		const i = pts.findIndex((q) => dist(p, q) <= JOIN_CM);
		if (i >= 0) return i;
		pts.push(p);
		adj.set(pts.length - 1, []);
		return pts.length - 1;
	};
	const edge = (a: number, b: number) => {
		if (a === b) return;
		const w = dist(pts[a], pts[b]);
		adj.get(a)!.push({ to: b, w });
		adj.get(b)!.push({ to: a, w });
	};
	// Each segment, with its points split where other vertices touch it.
	const segs: [Pt, Pt][] = tracks.flatMap((t) => t.slice(1).map((p, i) => [t[i], p] as [Pt, Pt]));
	const all = tracks.flat();
	const stationPts = new Map<string, { pt: Pt; on: Pt }>();
	for (const s of stations) {
		let best: { pt: Pt; d: number } | null = null;
		for (const [a, b] of segs) {
			const pr = project([s.x, s.y], a, b);
			if (!best || pr.d < best.d) best = pr;
		}
		if (best && best.d <= STATION_REACH_CM) stationPts.set(s.id, { pt: [s.x, s.y], on: best.pt });
	}
	const extra = [...all, ...[...stationPts.values()].map((v) => v.on)];
	for (const [a, b] of segs) {
		const cuts = extra
			.map((p) => project(p, a, b))
			.filter((pr) => pr.d <= JOIN_CM && pr.t > 0 && pr.t < 1)
			.sort((x, y) => x.t - y.t)
			.map((pr) => pr.pt);
		const chain = [a, ...cuts, b].map(node);
		for (let i = 1; i < chain.length; i++) edge(chain[i - 1], chain[i]);
	}
	const ids = new Map<string, number>();
	for (const [id, v] of stationPts) {
		const s = node(v.pt);
		edge(s, node(v.on));
		ids.set(id, s);
	}
	return { pts, adj, stations: ids };
}

/** Shortest path along tracks between two stations, or null if not connected. */
export function route(g: Graph, from: string, to: string): { cm: number; pts: Pt[] } | null {
	const a = g.stations.get(from);
	const b = g.stations.get(to);
	if (a === undefined || b === undefined) return null;
	const d = new Map<number, number>([[a, 0]]);
	const prev = new Map<number, number>();
	const done = new Set<number>();
	while (true) {
		let u = -1;
		for (const [k, v] of d) if (!done.has(k) && (u < 0 || v < d.get(u)!)) u = k;
		if (u < 0) return null;
		if (u === b) break;
		done.add(u);
		for (const { to: v, w } of g.adj.get(u) ?? []) {
			const nd = d.get(u)! + w;
			if (nd < (d.get(v) ?? Infinity)) (d.set(v, nd), prev.set(v, u));
		}
	}
	const path: Pt[] = [];
	for (let u: number | undefined = b; u !== undefined; u = prev.get(u)) path.unshift(g.pts[u]);
	return { cm: d.get(b)!, pts: path };
}

/** One leg of a line's loop: along tracks if connected, else a straight line. */
export interface Leg {
	pts: Pt[];
	cm: number;
	onTrack: boolean;
}

export function lineLegs(
	g: Graph,
	stops: string[],
	stations: Map<string, { x: number; y: number }>
): Leg[] {
	const ids = stops.filter((id) => stations.has(id));
	if (ids.length < 2) return [];
	return ids.map((id, i) => {
		const next = ids[(i + 1) % ids.length];
		const r = route(g, id, next);
		if (r) return { pts: r.pts, cm: r.cm, onTrack: true };
		const a = stations.get(id)!;
		const b = stations.get(next)!;
		const pts: Pt[] = [
			[a.x, a.y],
			[b.x, b.y]
		];
		return { pts, cm: pathLength(pts), onTrack: false };
	});
}

/** Drop points closer than `tol` to the line through their neighbours (Ramer-Douglas-Peucker). */
export function simplify(pts: Pt[], tol: number): Pt[] {
	if (pts.length < 3) return pts;
	let worst = 0;
	let at = 0;
	for (let i = 1; i < pts.length - 1; i++) {
		const d = project(pts[i], pts[0], pts[pts.length - 1]).d;
		if (d > worst) ((worst = d), (at = i));
	}
	if (worst <= tol) return [pts[0], pts[pts.length - 1]];
	return [...simplify(pts.slice(0, at + 1), tol).slice(0, -1), ...simplify(pts.slice(at), tol)];
}

/** Drawn track width in cm. */
export const trackWidthCm = (s: MapSettings) => s.trackWidth * PLATFORM_WIDTH_M * 100;

/**
 * Join track ends to nearby tracks: to another track's end if one is within `tol`, else to its
 * nearest point or onto it. Returns tracks with changed points only where something moved.
 */
export function joinEnds<T extends { id: string; points: Pt[] }>(tracks: T[], tol: number): T[] {
	const out = tracks.map((t) => ({ ...t, points: [...t.points] }));
	for (const t of out) {
		if (t.points.length < 2) continue;
		for (const end of [0, t.points.length - 1]) {
			const p = t.points[end];
			const others = out.filter((o) => o !== t && o.points.length > 1);
			const d = (q: Pt) => dist(p, q);
			const pick = (pts: Pt[]) =>
				pts.filter((q) => d(q) <= tol).sort((a, b) => d(a) - d(b))[0] as Pt | undefined;
			let to =
				pick(others.flatMap((o) => [o.points[0], o.points[o.points.length - 1]])) ??
				pick(others.flatMap((o) => o.points));
			if (!to) {
				let best: { pt: Pt; d: number } | null = null;
				for (const o of others)
					for (let i = 1; i < o.points.length; i++) {
						const pr = project(p, o.points[i - 1], o.points[i]);
						if (pr.d <= tol && (!best || pr.d < best.d)) best = pr;
					}
				if (best) to = [Math.round(best.pt[0]), Math.round(best.pt[1])];
			}
			if (to && d(to) > 0) t.points[end] = to;
		}
	}
	return out;
}
