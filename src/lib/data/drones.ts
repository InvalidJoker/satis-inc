/** Drone data from satisfactory.wiki.gg/wiki/Drone (1.0). */
import type { DroneFuel } from '#lib/domain.ts';

/** Inventory slots per drone, each way. */
export const DRONE_SLOTS = 9;
/** Take-off and landing take this many seconds each. */
export const DRONE_DOCK_SECONDS = 51;

export const DRONE_FUEL: Record<DroneFuel, { item: string; speed: number }> = {
	battery: { item: 'Desc_Battery_C', speed: 75 },
	fuel: { item: 'Desc_Fuel_C', speed: 50 },
	turbofuel: { item: 'Desc_TurboFuel_C', speed: 60 },
	rocket: { item: 'Desc_PackagedRocketFuel_C', speed: 75 },
	ionized: { item: 'Desc_PackagedIonizedFuel_C', speed: 100 },
	uranium: { item: 'Desc_NuclearFuelRod_C', speed: 90 },
	plutonium: { item: 'Desc_PlutoniumFuelRod_C', speed: 100 }
};

/** Straight-line distance in metres between two map points (Unreal cm). */
export const distanceM = (a: { x: number; y: number }, b: { x: number; y: number }) =>
	Math.hypot(a.x - b.x, a.y - b.y) / 100;

/** Round trip in minutes: take-off and landing at both ends plus flight both ways. */
export function roundTripMin(metres: number, fuel: DroneFuel): number {
	const leg = 2 * DRONE_DOCK_SECONDS + metres / DRONE_FUEL[fuel].speed;
	return (2 * leg) / 60;
}
