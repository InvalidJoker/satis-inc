/**
 * Satisfactory 1.0 nuclear and support data, verified against satisfactory.wiki.gg.
 * Rates are per minute at 100% clock. Nuclear plants scale linearly with clock.
 */
import type { Fuel } from '#lib/domain.ts';

export const REACTOR_MW = 2500;
export const REACTOR_WATER = 240; // m³/min
export const WATER_EXTRACTOR = { rate: 120, mw: 20 };
export const MAX_CLOCK = 250;
/** 48 slots x 500 stack size for both waste types. */
export const DEFAULT_CONTAINER_CAPACITY = 24000;
export const INDUSTRIAL_CONTAINER_SLOTS = 48;

export interface FuelSpec {
	label: string;
	rod: string; // item class
	rodName: string;
	rodsPerMin: number;
	waste: string | null; // item class
	wasteName: string | null;
	wastePerMin: number;
	nextTier: Fuel | null;
}

export const FUEL_SPECS: Record<Fuel, FuelSpec> = {
	uranium: {
		label: 'Uranium',
		rod: 'Desc_NuclearFuelRod_C',
		rodName: 'Uranium Fuel Rod',
		rodsPerMin: 0.2,
		waste: 'Desc_NuclearWaste_C',
		wasteName: 'Uranium Waste',
		wastePerMin: 10,
		nextTier: 'plutonium'
	},
	plutonium: {
		label: 'Plutonium',
		rod: 'Desc_PlutoniumFuelRod_C',
		rodName: 'Plutonium Fuel Rod',
		rodsPerMin: 0.1,
		waste: 'Desc_PlutoniumWaste_C',
		wasteName: 'Plutonium Waste',
		wastePerMin: 1,
		nextTier: 'ficsonium'
	},
	ficsonium: {
		label: 'Ficsonium',
		rod: 'Desc_FicsoniumFuelRod_C',
		rodName: 'Ficsonium Fuel Rod',
		rodsPerMin: 1,
		waste: null,
		wasteName: null,
		wastePerMin: 0,
		nextTier: null
	}
};

/** Previous tier whose waste this fuel consumes. */
export function prevTier(fuel: Fuel): Fuel | null {
	return (Object.keys(FUEL_SPECS) as Fuel[]).find((f) => FUEL_SPECS[f].nextTier === fuel) ?? null;
}

/* Emergency and backup power */

export const POWER_STORAGE = { mwh: 100, chargeMw: 100 };
export const FLUID_BUFFER = { normal: 400, industrial: 2400 };

export interface BackupSpec {
	label: string;
	mw: number;
	/** What it burns, per minute per generator. */
	fuel: { item: string; rate: number }[];
}

export const BACKUP_GENERATORS = {
	coal: {
		label: 'Coal Generator (coal)',
		mw: 75,
		fuel: [
			{ item: 'Coal', rate: 15 },
			{ item: 'Water', rate: 45 }
		]
	},
	fuel: { label: 'Fuel Generator (fuel)', mw: 250, fuel: [{ item: 'Fuel', rate: 20 }] },
	turbofuel: {
		label: 'Fuel Generator (turbofuel)',
		mw: 250,
		fuel: [{ item: 'Turbofuel', rate: 7.5 }]
	},
	rocket: {
		label: 'Fuel Generator (rocket fuel)',
		mw: 250,
		fuel: [{ item: 'Rocket Fuel', rate: 4.1667 }]
	},
	ionized: {
		label: 'Fuel Generator (ionized fuel)',
		mw: 250,
		fuel: [{ item: 'Ionized Fuel', rate: 3 }]
	},
	biomass: { label: 'Biomass Burner', mw: 30, fuel: [] },
	geoImpure: { label: 'Geothermal (impure, avg)', mw: 100, fuel: [] },
	geoNormal: { label: 'Geothermal (normal, avg)', mw: 200, fuel: [] },
	geoPure: { label: 'Geothermal (pure, avg)', mw: 400, fuel: [] }
} satisfies Record<string, BackupSpec>;

export type BackupType = keyof typeof BACKUP_GENERATORS;

/* Logistics */

export const BELTS = [
	{ name: 'Mk.1', rate: 60 },
	{ name: 'Mk.2', rate: 120 },
	{ name: 'Mk.3', rate: 270 },
	{ name: 'Mk.4', rate: 480 },
	{ name: 'Mk.5', rate: 780 },
	{ name: 'Mk.6', rate: 1200 }
];
export const PIPES = [
	{ name: 'Mk.1', rate: 300 },
	{ name: 'Mk.2', rate: 600 }
];

/** Smallest belt or pipe tier that carries the rate; above the top tier, parallel lines of it. */
export function transportFor(
	rate: number,
	liquid: boolean
): { kind: 'belt' | 'pipe'; tier: string; lines: number } {
	const tiers = liquid ? PIPES : BELTS;
	const kind = liquid ? 'pipe' : 'belt';
	const fit = tiers.find((t) => t.rate >= rate - 1e-6);
	if (fit) return { kind, tier: fit.name, lines: 1 };
	const top = tiers[tiers.length - 1];
	return { kind, tier: top.name, lines: Math.ceil(rate / top.rate - 1e-6) };
}

/* Radiation (satisfactory.wiki.gg/wiki/Radiation) */

/** Intensity below this deals no damage. */
export const RAD_SAFE = 0.2;
/** Damage is capped at this intensity. */
export const RAD_CAP = 45;
/** An iodine filter lasts this many seconds at capped intensity. */
export const FILTER_SECONDS_AT_CAP = 12;

/** Intensity at distance x metres from a point source of the given activity (count x decay). */
export function radiationAt(activity: number, metres: number): number {
	const x = Math.max(0.5, metres);
	return (activity * Math.exp(-x / 80)) / (4 * Math.PI * x * x);
}

/** Distance in metres where intensity drops to the threshold. */
export function radiationDistance(activity: number, threshold: number): number {
	if (activity <= 0 || radiationAt(activity, 0.5) <= threshold) return 0;
	let lo = 0.5;
	let hi = 5000;
	for (let i = 0; i < 60; i++) {
		const mid = (lo + hi) / 2;
		if (radiationAt(activity, mid) > threshold) lo = mid;
		else hi = mid;
	}
	return hi;
}
