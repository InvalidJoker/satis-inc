import type { Fuel, PlutoniumWaste, UraniumWaste } from '#lib/domain.ts';
import { isLiquid } from '#lib/data/game/index.ts';
import {
	BACKUP_GENERATORS,
	FUEL_SPECS,
	PLUTONIUM_ROD_SINK_POINTS,
	POWER_STORAGE,
	REACTOR_MW,
	REACTOR_WATER,
	WATER_EXTRACTOR,
	transportFor,
	type BackupType
} from '#lib/data/nuclear.ts';
import { solve, type Solution } from '#lib/production/solver.ts';
import {
	chainFlows,
	extractionFor,
	type ChainSettings,
	type Extraction,
	type Flow
} from '#lib/production/plan.ts';

export type { Extraction, Flow };

/* Plant settings, stored as JSON on the plant */

export interface PlantSettings extends ChainSettings {
	/** Waste one reactor holds before it stops (not on the wiki; adjustable). */
	internalWaste: number;
	/** Power storages on the nuclear facility's own circuit. */
	powerStorages: number;
	/** Generators that power the nuclear facility alone when it is cut off. */
	backup: { type: BackupType; count: number }[];
	/** Minutes a waste or byproduct backup may take before it counts as a risk. */
	targetMinutes: number;
}

export const DEFAULT_SETTINGS: PlantSettings = {
	sloops: {},
	internalWaste: 500,
	powerStorages: 0,
	backup: [],
	targetMinutes: 60,
	miner: 'miner-mk3',
	minerClock: 100
};

export function parseSettings(json: string | null | undefined): PlantSettings {
	try {
		return { ...DEFAULT_SETTINGS, ...(json ? JSON.parse(json) : {}) };
	} catch {
		return { ...DEFAULT_SETTINGS };
	}
}

export interface PlantInput {
	id: string;
	name: string;
	/** Uranium reactors. */
	reactors: number;
	clock: number;
	uraniumWaste: UraniumWaste;
	plutoniumWaste: PlutoniumWaste;
	containers: number;
	containerCapacity: number;
	settings: string;
}

export type Status = 'ok' | 'warn' | 'bad';

/** Something leaving the plant that stops it when it can't get out. */
export interface Overflow {
	item: string;
	rate: number;
	destination: string;
	/** Minutes until reactors or the chain stop once it backs up; 0 when there is no buffer. */
	minutes: number;
	detail: string;
	status: Status;
}

/** Backup power for the nuclear facility alone, cut off from the world grid. */
export interface Backup {
	/** Facility load: fuel chain, miners and water extractors. */
	loadMw: number;
	backupMw: number;
	storageMwh: number;
	/** Minutes power storage covers the gap; null when backup covers the load. */
	minutes: number | null;
	blackStartMw: number;
	status: Status;
}

/** One fuel tier of the plant. */
export interface Tier {
	fuel: Fuel;
	/** Reactors needed, fractional when waste only covers part of one. */
	reactors: number;
	/** Reactors to build. */
	built: number;
	/** Rods made per minute (burned, or sunk for plutonium in sink mode). */
	rods: number;
	/** Rods burned per minute. */
	burned: number;
	powerMw: number;
	/** Waste out of the reactors per minute. */
	waste: number;
}

export interface PlantResult {
	plant: PlantInput;
	settings: PlantSettings;
	factor: number;
	tiers: Tier[];
	/** Reactors to build over all tiers. */
	reactors: number;
	powerMw: number;
	water: number;
	extractors: number;
	shards: number;
	chain: Solution;
	extraction: Extraction[];
	extractionMw: number;
	consumptionMw: number;
	netMw: number;
	/** Plutonium rods per minute into the AWESOME Sink. */
	sunk: { rods: number; points: number };
	/** Waste that ends up in storage, at most one kind. */
	stored: { item: string; rate: number } | null;
	storage: { capacity: number; hoursToFull: number | null };
	overflows: Overflow[];
	backup: Backup;
	logistics: Flow[];
}

const U_WASTE = FUEL_SPECS.uranium.waste!;
const PU_WASTE = FUEL_SPECS.plutonium.waste!;

function chainFor(
	rods: Partial<Record<Fuel, number>>,
	s: PlantSettings,
	recipes: Record<string, string>
): Solution {
	const targets: Record<string, number> = {};
	for (const [fuel, n] of Object.entries(rods) as [Fuel, number][]) {
		if (n > 1e-12) targets[FUEL_SPECS[fuel].rod] = n;
	}
	return solve(targets, {
		recipes,
		sloops: s.sloops,
		external: new Set([U_WASTE, PU_WASTE])
	});
}

/** Waste of the previous tier used per rod of this fuel. */
function wastePerRod(
	fuel: 'plutonium' | 'ficsonium',
	s: PlantSettings,
	recipes: Record<string, string>
): number {
	const item = fuel === 'plutonium' ? U_WASTE : PU_WASTE;
	return chainFor({ [fuel]: 1 }, s, recipes).external[item] ?? 0;
}

const statusFor = (minutes: number | null, target: number): Status =>
	minutes === null ? 'ok' : minutes >= target ? 'ok' : minutes >= target / 4 ? 'warn' : 'bad';

const fmtN = (n: number) => n.toLocaleString('en-US', { maximumFractionDigits: 0 });

/**
 * The whole fuel cycle: uranium reactors, their waste to plutonium (burned or sunk),
 * plutonium waste to ficsonium, and whatever is left to storage.
 */
export function computePlant(p: PlantInput, recipes: Record<string, string> = {}): PlantResult {
	const s = parseSettings(p.settings);
	const factor = Math.max(0, p.clock) / 100;
	const tier = (fuel: Fuel, reactors: number, rods: number, burned: number): Tier => ({
		fuel,
		reactors,
		built: Math.ceil(reactors - 1e-6),
		rods,
		burned,
		powerMw: reactors * REACTOR_MW * factor,
		waste: reactors * FUEL_SPECS[fuel].wastePerMin * factor
	});

	const uReactors = Math.max(0, p.reactors);
	const uRods = uReactors * FUEL_SPECS.uranium.rodsPerMin * factor;
	const uranium = tier('uranium', uReactors, uRods, uRods);

	// Uranium waste becomes plutonium rods unless it is stored.
	const perPu = wastePerRod('plutonium', s, recipes);
	const puRods = p.uraniumWaste !== 'store' && perPu > 0 ? uranium.waste / perPu : 0;
	const puBurned = p.uraniumWaste === 'plutonium' ? puRods : 0;
	const puRate = FUEL_SPECS.plutonium.rodsPerMin * factor;
	const plutonium = tier('plutonium', puRate ? puBurned / puRate : 0, puRods, puBurned);

	// Plutonium waste becomes ficsonium rods unless it is stored.
	const perF = wastePerRod('ficsonium', s, recipes);
	const fRods = p.plutoniumWaste === 'ficsonium' && perF > 0 ? plutonium.waste / perF : 0;
	const fRate = FUEL_SPECS.ficsonium.rodsPerMin * factor;
	const ficsonium = tier('ficsonium', fRate ? fRods / fRate : 0, fRods, fRods);

	const tiers = [uranium, plutonium, ficsonium];
	const reactors = tiers.reduce((t, x) => t + x.built, 0);
	const running = tiers.reduce((t, x) => t + x.reactors, 0);
	const water = running * REACTOR_WATER * factor;
	const extractors = Math.ceil(water / WATER_EXTRACTOR.rate - 1e-9);
	const chain = chainFor({ uranium: uRods, plutonium: puRods, ficsonium: fRods }, s, recipes);
	const extraction = extractionFor(chain.raw, s);
	const extractionMw = extraction.reduce((t, e) => t + e.powerMw, 0);
	const powerMw = tiers.reduce((t, x) => t + x.powerMw, 0);
	const consumptionMw = chain.powerMw + extractionMw + extractors * WATER_EXTRACTOR.mw;

	const stored =
		p.uraniumWaste === 'store' && uranium.waste > 1e-9
			? { item: U_WASTE, rate: uranium.waste }
			: p.plutoniumWaste === 'store' && plutonium.waste > 1e-9
				? { item: PU_WASTE, rate: plutonium.waste }
				: null;
	const capacity = p.containers * p.containerCapacity;

	const r: PlantResult = {
		plant: p,
		settings: s,
		factor,
		tiers,
		reactors,
		powerMw,
		water,
		extractors,
		shards: reactors * Math.ceil(Math.max(0, p.clock - 100) / 50 - 1e-9),
		chain,
		extraction,
		extractionMw,
		consumptionMw,
		netMw: powerMw - consumptionMw,
		sunk: {
			rods: puRods - puBurned,
			points: (puRods - puBurned) * PLUTONIUM_ROD_SINK_POINTS
		},
		stored,
		storage: {
			capacity,
			hoursToFull: stored && capacity > 0 ? capacity / (stored.rate * 60) : null
		},
		overflows: [],
		backup: { loadMw: 0, backupMw: 0, storageMwh: 0, minutes: null, blackStartMw: 0, status: 'ok' },
		logistics: []
	};
	r.overflows = overflowsFor(r);
	r.backup = backupFor(r);
	r.logistics = logisticsFor(r);
	return r;
}

const active = (r: PlantResult) => r.tiers.filter((t) => t.built > 0);

function overflowsFor(r: PlantResult): Overflow[] {
	const s = r.settings;
	const target = s.targetMinutes;
	const list: Overflow[] = [];
	const [uranium, plutonium] = r.tiers;

	// Reactor waste: a full waste slot stops the reactor.
	const waste = (t: Tier, destination: string) => {
		const spec = FUEL_SPECS[t.fuel];
		if (!spec.waste || t.waste <= 1e-9) return;
		const stored = r.stored?.item === spec.waste;
		const capacity = t.built * s.internalWaste + (stored ? r.storage.capacity : 0);
		const minutes = capacity / t.waste;
		list.push({
			item: spec.waste,
			rate: t.waste,
			destination,
			minutes,
			detail: stored
				? `Storage and the reactors' waste slots fill up; then the ${spec.label.toLowerCase()} reactors stop.`
				: `If ${destination} stops, waste fills the reactors' waste slots (${fmtN(s.internalWaste)} each) and the ${spec.label.toLowerCase()} reactors stop.`,
			status: statusFor(minutes, target)
		});
	};
	const uDest = {
		plutonium: 'plutonium processing',
		sink: 'plutonium processing',
		store: 'storage'
	};
	waste(uranium, uDest[r.plant.uraniumWaste]);
	waste(plutonium, r.plant.plutoniumWaste === 'ficsonium' ? 'ficsonium processing' : 'storage');

	// Sunk rods: if the sink stops, the plutonium chain backs up, then uranium waste.
	if (r.sunk.rods > 1e-9) {
		const minutes = (uranium.built * s.internalWaste) / uranium.waste;
		list.push({
			item: FUEL_SPECS.plutonium.rod,
			rate: r.sunk.rods,
			destination: 'AWESOME Sink',
			minutes,
			detail:
				'If the sink stops, plutonium rods back up, the plutonium chain stops taking uranium waste and the uranium reactors stop.',
			status: statusFor(minutes, target)
		});
	}

	// Chain byproducts nothing in the chain uses.
	for (const [item, rate] of Object.entries(r.chain.surplus)) {
		if (rate <= 1e-9) continue;
		list.push({
			item,
			rate,
			destination: 'nothing',
			minutes: 0,
			detail:
				'A byproduct the chain does not use. Use it elsewhere, package it or store it, or the machine making it stops.',
			status: 'bad'
		});
	}
	return list;
}

function backupFor(r: PlantResult): Backup {
	const s = r.settings;
	const storageMwh = s.powerStorages * POWER_STORAGE.mwh;
	const backupMw = s.backup.reduce((t, b) => t + (BACKUP_GENERATORS[b.type]?.mw ?? 0) * b.count, 0);
	const loadMw = r.consumptionMw;
	const deficit = Math.max(0, loadMw - backupMw);
	const minutes = deficit <= 0 ? null : (storageMwh * 60) / deficit;
	return {
		loadMw,
		backupMw,
		storageMwh,
		minutes,
		blackStartMw: r.extractors * WATER_EXTRACTOR.mw,
		status: deficit <= 0 ? 'ok' : statusFor(minutes ?? 0, s.targetMinutes)
	};
}

function logisticsFor(r: PlantResult): Flow[] {
	const flows: Flow[] = [];
	const add = (label: string, item: string, rate: number) => {
		if (rate <= 1e-9) return;
		flows.push({ label, item, rate, ...transportFor(rate, isLiquid(item)) });
	};
	for (const t of r.tiers) {
		const spec = FUEL_SPECS[t.fuel];
		add(`${spec.label} rods to reactors`, spec.rod, t.burned);
		if (spec.waste) add(`${spec.wasteName} out of reactors`, spec.waste, t.waste);
	}
	add('Plutonium rods to the AWESOME Sink', FUEL_SPECS.plutonium.rod, r.sunk.rods);
	if (r.stored) add('Waste to storage', r.stored.item, r.stored.rate);
	add('Reactor cooling water', 'Desc_Water_C', r.water);
	return [...flows, ...chainFlows(r.chain)];
}
