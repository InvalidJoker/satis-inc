/** Train line timing and capacity (satisfactory.wiki.gg: Freight Car, Freight Platform, Electric Locomotive). */
import { ITEMS, isLiquid, itemId } from '#lib/data/game/index.ts';

export const FREIGHT_CAR_SLOTS = 32;
export const FLUID_CAR_M3 = 2400;
/** Loading or unloading at a platform. */
export const DOCK_SECONDS = 27.08;
export const TOP_SPEED_KMH = 120;

interface Station {
	id: string;
	x: number;
	y: number;
	flow: 'in' | 'out';
}
interface Line {
	trains: number;
	freightCars: number;
	fluidCars: number;
	tripMinutes: number | null;
	stops: { stationId: string; cargo: { item: string; rate: number }[] }[];
}

export interface ItemFlow {
	item: string;
	liquid: boolean;
	loaded: number;
	unloaded: number;
	/** Per train per trip: slots for solids, cars for fluids. */
	space: number;
}

export interface LineResult {
	/** Straight-line loop through all stops, km. */
	km: number;
	/** Estimate: straight line at top speed plus docking at each stop. */
	estimate: number;
	/** Round trip used for capacity, minutes. */
	trip: number;
	items: ItemFlow[];
	slots: number;
	fluidCars: number;
	slotsOk: boolean;
	fluidOk: boolean;
	balanced: boolean;
}

export function computeLine(line: Line, stations: Map<string, Station>): LineResult {
	const pts = line.stops.map((s) => stations.get(s.stationId)).filter((s) => !!s);
	let km = 0;
	if (pts.length > 1) {
		for (let i = 0; i < pts.length; i++) {
			const a = pts[i];
			const b = pts[(i + 1) % pts.length];
			km += Math.hypot(a.x - b.x, a.y - b.y) / 100_000;
		}
	}
	const estimate = (km / TOP_SPEED_KMH) * 60 + (line.stops.length * DOCK_SECONDS) / 60;
	const trip = line.tripMinutes ?? estimate;

	const byItem = new Map<string, ItemFlow>();
	for (const stop of line.stops) {
		const flow = stations.get(stop.stationId)?.flow ?? 'in';
		for (const c of stop.cargo) {
			const f = byItem.get(c.item) ?? {
				item: c.item,
				liquid: isLiquid(itemId(c.item)),
				loaded: 0,
				unloaded: 0,
				space: 0
			};
			if (flow === 'out') f.loaded += c.rate;
			else f.unloaded += c.rate;
			byItem.set(c.item, f);
		}
	}
	const trains = Math.max(1, line.trains);
	const items = [...byItem.values()];
	for (const f of items) {
		// Everything loaded in one loop is on board at once (worst case).
		const perTrip = (Math.max(f.loaded, f.unloaded) * trip) / trains;
		f.space = f.liquid
			? Math.ceil(perTrip / FLUID_CAR_M3 - 1e-9)
			: Math.ceil(perTrip / (ITEMS[itemId(f.item)]?.stack ?? 100) - 1e-9);
	}
	const slots = items.filter((f) => !f.liquid).reduce((t, f) => t + f.space, 0);
	const fluidCars = items.filter((f) => f.liquid).reduce((t, f) => t + f.space, 0);
	return {
		km,
		estimate,
		trip,
		items,
		slots,
		fluidCars,
		slotsOk: slots <= line.freightCars * FREIGHT_CAR_SLOTS,
		fluidOk: fluidCars <= line.fluidCars,
		balanced: items.every((f) => Math.abs(f.loaded - f.unloaded) < 1e-6)
	};
}
