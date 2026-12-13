import { ITEMS, itemId } from '#lib/data/game/index.ts';
import { DRONE_SLOTS, distanceM, roundTripMin } from '#lib/data/drones.ts';
import type { DroneFuel } from '#lib/domain.ts';

interface Port {
	id: string;
	x: number;
	y: number;
	entityId: string | null;
	targetId: string | null;
	fuel: DroneFuel;
}
interface Conn {
	id: string;
	sourceId: string;
	targetId: string;
	item: string;
	rate: number;
	droneId: string | null;
}

export interface Carried {
	conn: Conn;
	/** 'out' flies home port -> destination, 'back' the other way. */
	dir: 'out' | 'back';
	/** Inventory slots this needs per trip. */
	slots: number;
}

export interface DroneRoute {
	metres: number;
	/** Minutes per round trip; null without a destination. */
	roundTrip: number | null;
	carried: Carried[];
	slotsOut: number;
	slotsBack: number;
}

/** Route, round trip and slot use of the drone at this home port. */
export function droneRoute(port: Port, ports: Port[], connections: Conn[]): DroneRoute {
	const target = ports.find((p) => p.id === port.targetId);
	const metres = target ? distanceM(port, target) : 0;
	const roundTrip = target ? roundTripMin(metres, port.fuel) : null;
	const carried = connections
		.filter((c) => c.droneId === port.id)
		.map((c): Carried => {
			const stack = ITEMS[itemId(c.item)]?.stack ?? 100;
			const dir = target && c.sourceId === target.entityId ? 'back' : 'out';
			return { conn: c, dir, slots: roundTrip === null ? 0 : (c.rate * roundTrip) / stack };
		});
	const sum = (d: 'out' | 'back') =>
		carried.filter((c) => c.dir === d).reduce((t, c) => t + Math.ceil(c.slots - 1e-9), 0);
	return { metres, roundTrip, carried, slotsOut: sum('out'), slotsBack: sum('back') };
}

export { DRONE_SLOTS };
