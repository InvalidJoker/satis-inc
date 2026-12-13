/** Satisfactory 1.0 nuclear data (satisfactory.wiki.gg). Per minute at 100% clock. */
import type { Fuel } from '#lib/domain.ts';

export const REACTOR_MW = 2500;
export const REACTOR_WATER = 240; // m³/min
export const WATER_EXTRACTOR = { rate: 120, mw: 20 };
export const MAX_CLOCK = 250;
/** 48 slots x 500 stack size for both waste types. */
export const DEFAULT_CONTAINER_CAPACITY = 24000;

export interface FuelSpec {
	label: string;
	rod: string; // item class
	rodName: string;
	rodsPerMin: number;
	waste: string | null; // item class
	wasteName: string | null;
	wastePerMin: number;
}

export const FUEL_SPECS: Record<Fuel, FuelSpec> = {
	uranium: {
		label: 'Uranium',
		rod: 'Desc_NuclearFuelRod_C',
		rodName: 'Uranium Fuel Rod',
		rodsPerMin: 0.2,
		waste: 'Desc_NuclearWaste_C',
		wasteName: 'Uranium Waste',
		wastePerMin: 10
	},
	plutonium: {
		label: 'Plutonium',
		rod: 'Desc_PlutoniumFuelRod_C',
		rodName: 'Plutonium Fuel Rod',
		rodsPerMin: 0.1,
		waste: 'Desc_PlutoniumWaste_C',
		wasteName: 'Plutonium Waste',
		wastePerMin: 1
	},
	ficsonium: {
		label: 'Ficsonium',
		rod: 'Desc_FicsoniumFuelRod_C',
		rodName: 'Ficsonium Fuel Rod',
		rodsPerMin: 1,
		waste: null,
		wasteName: null,
		wastePerMin: 0
	}
};

/** AWESOME Sink points per Plutonium Fuel Rod, the only sinkable nuclear item. */
export const PLUTONIUM_ROD_SINK_POINTS = 153184;

/* Emergency and backup power */

export const POWER_STORAGE = { mwh: 100, chargeMw: 100 };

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

/** Smallest belt or pipe tier for the rate; parallel top-tier lines above it. */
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
