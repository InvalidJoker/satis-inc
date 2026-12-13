import type { Fuel } from '#lib/domain.ts';
import { ITEMS, isLiquid } from '#lib/data/game/index.ts';
import {
	BACKUP_GENERATORS,
	FILTER_SECONDS_AT_CAP,
	FLUID_BUFFER,
	FUEL_SPECS,
	INDUSTRIAL_CONTAINER_SLOTS,
	POWER_STORAGE,
	RAD_CAP,
	RAD_SAFE,
	REACTOR_MW,
	REACTOR_WATER,
	WATER_EXTRACTOR,
	prevTier,
	radiationAt,
	radiationDistance,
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
	/** Rods one reactor holds internally (not on the wiki; adjustable). */
	internalFuel: number;
	/** Waste one reactor holds before it stops (not on the wiki; adjustable). */
	internalWaste: number;
	/** Industrial storage containers full of fuel rods kept as reserve. */
	rodContainers: number;
	/** Industrial fluid buffers on the reactor water line. */
	waterBuffers: number;
	powerStorages: number;
	backup: { type: BackupType; count: number }[];
	/** Target autonomy in minutes for emergency checks. */
	targetMinutes: number;
}

export const DEFAULT_SETTINGS: PlantSettings = {
	recipes: {},
	sloops: {},
	internalFuel: 50,
	internalWaste: 500,
	rodContainers: 0,
	waterBuffers: 0,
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
	fuel: Fuel;
	reactors: number;
	clock: number;
	wasteTargetId: string | null;
	containers: number;
	containerCapacity: number;
	settings: string;
	reservations: { id: string; label: string; rate: number }[];
}

export type Status = 'ok' | 'warn' | 'bad';

export interface Scenario {
	id: string;
	title: string;
	detail: string;
	minutes: number | null;
	status: Status;
}

export interface RadSource {
	label: string;
	item: string;
	count: number;
	activity: number;
	safeMetres: number;
	capMetres: number;
	filterSecondsAt10m: number | null;
}

export interface PlantResult {
	plant: PlantInput;
	settings: PlantSettings;
	factor: number;
	powerMw: number;
	rodsPerMin: number;
	water: number;
	extractors: number;
	shards: number;
	chain: Solution;
	extraction: Extraction[];
	extractionMw: number;
	consumptionMw: number;
	netMw: number;
	waste: {
		item: string;
		produced: number;
		reserved: number;
		recycled: number;
		stored: number;
	} | null;
	overReserved: boolean;
	storage: { capacity: number; hoursToFull: number | null };
	feed: {
		item: string;
		demand: number;
		supplied: number;
		suppliers: { id: string; name: string; rate: number }[];
	} | null;
	nextTierPotential: { fuel: Fuel; reactors: number } | null;
	emergency: { scenarios: Scenario[]; backupMw: number; storageMwh: number; blackStartMw: number };
	logistics: Flow[];
	radiation: RadSource[];
}

function solveFor(fuel: Fuel, rodsPerMin: number, s: PlantSettings): Solution {
	const prev = prevTier(fuel);
	const external = new Set<string>(prev ? [FUEL_SPECS[prev].waste!] : []);
	return solve(
		{ [FUEL_SPECS[fuel].rod]: rodsPerMin },
		{ recipes: s.recipes, sloops: s.sloops, external }
	);
}

/** Waste of the previous tier needed per minute by one reactor of this fuel at 100%. */
export function feedPerReactor(
	fuel: Fuel,
	settings = DEFAULT_SETTINGS
): { item: string; rate: number } | null {
	const prev = prevTier(fuel);
	if (!prev) return null;
	const item = FUEL_SPECS[prev].waste!;
	const chain = solveFor(fuel, FUEL_SPECS[fuel].rodsPerMin, settings);
	return { item, rate: chain.external[item] ?? 0 };
}

const statusFor = (minutes: number | null, target: number): Status =>
	minutes === null ? 'ok' : minutes >= target ? 'ok' : minutes >= target / 4 ? 'warn' : 'bad';

const fmtN = (n: number) => n.toLocaleString('en-US', { maximumFractionDigits: 0 });

export function computePlants(plants: PlantInput[]): Map<string, PlantResult> {
	const results = new Map<string, PlantResult>();

	for (const p of plants) {
		const s = parseSettings(p.settings);
		const spec = FUEL_SPECS[p.fuel];
		const factor = Math.max(0, p.clock) / 100;
		const reactors = Math.max(0, p.reactors);
		const rodsPerMin = reactors * spec.rodsPerMin * factor;
		const water = reactors * REACTOR_WATER * factor;
		const extractors = Math.ceil(water / WATER_EXTRACTOR.rate - 1e-9);
		const chain = solveFor(p.fuel, rodsPerMin, s);
		const extraction = extractionFor(chain.raw, s);
		const extractionMw = extraction.reduce((t, e) => t + e.powerMw, 0);
		const powerMw = reactors * REACTOR_MW * factor;
		const consumptionMw = chain.powerMw + extractionMw + extractors * WATER_EXTRACTOR.mw;
		const produced = reactors * spec.wastePerMin * factor;
		const reserved = p.reservations.reduce((t, x) => t + x.rate, 0);

		results.set(p.id, {
			plant: p,
			settings: s,
			factor,
			powerMw,
			rodsPerMin,
			water,
			extractors,
			shards: reactors * Math.ceil(Math.max(0, p.clock - 100) / 50 - 1e-9),
			chain,
			extraction,
			extractionMw,
			consumptionMw,
			netMw: powerMw - consumptionMw,
			waste: spec.waste
				? {
						item: spec.waste,
						produced,
						reserved: Math.min(reserved, produced),
						recycled: 0,
						stored: 0
					}
				: null,
			overReserved: reserved > produced + 1e-9,
			storage: { capacity: p.containers * p.containerCapacity, hoursToFull: null },
			feed: null,
			nextTierPotential: null,
			emergency: { scenarios: [], backupMw: 0, storageMwh: 0, blackStartMw: 0 },
			logistics: [],
			radiation: []
		});
	}

	// Waste recycling: each plant feeds its target until the target's demand is met.
	for (const target of results.values()) {
		const prev = prevTier(target.plant.fuel);
		if (!prev) continue;
		const item = FUEL_SPECS[prev].waste!;
		const demand = target.chain.external[item] ?? 0;
		let remaining = demand;
		const suppliers: { id: string; name: string; rate: number }[] = [];
		const sources = [...results.values()]
			.filter((src) => src.plant.wasteTargetId === target.plant.id && src.plant.fuel === prev)
			.sort((a, b) => a.plant.name.localeCompare(b.plant.name));
		for (const src of sources) {
			const w = src.waste!;
			const give = Math.min(Math.max(0, w.produced - w.reserved - w.recycled), remaining);
			w.recycled += give;
			remaining -= give;
			suppliers.push({ id: src.plant.id, name: src.plant.name, rate: give });
		}
		target.feed = { item, demand, supplied: demand - remaining, suppliers };
	}

	for (const r of results.values()) {
		if (r.waste) {
			r.waste.stored = Math.max(0, r.waste.produced - r.waste.reserved - r.waste.recycled);
			if (r.waste.stored > 1e-9 && r.storage.capacity > 0) {
				r.storage.hoursToFull = r.storage.capacity / (r.waste.stored * 60);
			}
			const next = FUEL_SPECS[r.plant.fuel].nextTier;
			const per = next ? feedPerReactor(next) : null;
			if (next && per && per.rate > 0) {
				r.nextTierPotential = {
					fuel: next,
					reactors: (r.waste.produced - r.waste.reserved) / per.rate
				};
			}
		}
		r.emergency = emergencyFor(r);
		r.logistics = logisticsFor(r);
		r.radiation = radiationFor(r);
	}

	return results;
}

function emergencyFor(r: PlantResult): PlantResult['emergency'] {
	const s = r.settings;
	const spec = FUEL_SPECS[r.plant.fuel];
	const reactors = Math.max(0, r.plant.reactors);
	const target = s.targetMinutes;
	const scenarios: Scenario[] = [];

	// Fuel production stops: internal slots plus reserve containers.
	const rodStack = ITEMS[spec.rod]?.stack ?? 50;
	const rodsBuffered =
		reactors * s.internalFuel + s.rodContainers * INDUSTRIAL_CONTAINER_SLOTS * rodStack;
	const fuelMinutes = r.rodsPerMin > 0 ? rodsBuffered / r.rodsPerMin : null;
	scenarios.push({
		id: 'fuel',
		title: 'Fuel production stops',
		detail: `${fmtN(rodsBuffered)} ${spec.rodName}s buffered (${s.internalFuel} per reactor + ${s.rodContainers} reserve containers).`,
		minutes: fuelMinutes,
		status: statusFor(fuelMinutes, target)
	});

	// Water extraction fails: only buffers keep the reactors running.
	const bufferM3 = s.waterBuffers * FLUID_BUFFER.industrial;
	const waterMinutes = r.water > 0 ? bufferM3 / r.water : null;
	scenarios.push({
		id: 'water',
		title: 'Water extraction fails',
		detail: `${s.waterBuffers} industrial fluid buffers hold ${fmtN(bufferM3)} m³. Reactors shut down when water runs out.`,
		minutes: waterMinutes,
		status: r.water > 0 && s.waterBuffers === 0 ? 'bad' : statusFor(waterMinutes, target)
	});

	// Waste handling stops: everything goes to storage and the reactors' own waste slots.
	if (r.waste && r.waste.produced > 0) {
		const capacity = r.storage.capacity + reactors * s.internalWaste;
		const minutes = capacity / r.waste.produced;
		scenarios.push({
			id: 'waste',
			title: 'Waste handling stops',
			detail: `Recycling and reservations stop; ${fmtN(capacity)} waste fits in storage and reactor slots. A full waste slot stops the reactor.`,
			minutes,
			status: statusFor(minutes, target)
		});
	}

	// Grid loss: the fuel chain, miners and water extractors need power to keep running.
	const storageMwh = s.powerStorages * POWER_STORAGE.mwh;
	const backupMw = s.backup.reduce((t, b) => t + (BACKUP_GENERATORS[b.type]?.mw ?? 0) * b.count, 0);
	const support = r.consumptionMw;
	const deficit = Math.max(0, support - backupMw);
	const gridMinutes = support <= 0 || deficit <= 0 ? null : (storageMwh * 60) / deficit;
	scenarios.push({
		id: 'grid',
		title: 'Plant cut off from the grid',
		detail:
			deficit <= 0
				? `Backup generators (${fmtN(backupMw)} MW) cover the support load of ${fmtN(support)} MW indefinitely.`
				: `Support load ${fmtN(support)} MW, backup ${fmtN(backupMw)} MW. ${fmtN(storageMwh)} MWh of power storage covers the gap.`,
		minutes: gridMinutes,
		status: deficit <= 0 ? 'ok' : statusFor(gridMinutes ?? 0, target)
	});

	// Black start: water extractors must run before reactors can start.
	const blackStartMw = r.extractors * WATER_EXTRACTOR.mw;
	scenarios.push({
		id: 'blackstart',
		title: 'Black start',
		detail: `Restarting needs ${fmtN(blackStartMw)} MW for ${r.extractors} water extractors before the first reactor produces power.`,
		minutes: null,
		status: backupMw >= blackStartMw ? 'ok' : storageMwh > 0 ? 'warn' : 'bad'
	});

	if (reactors > 1) {
		const perReactor = REACTOR_MW * r.factor;
		scenarios.push({
			id: 'trip',
			title: 'One reactor trips',
			detail: `Output drops by ${fmtN(perReactor)} MW to ${fmtN(r.powerMw - perReactor)} MW. Keep that much headroom on the grid.`,
			minutes: null,
			status: 'warn'
		});
	}

	return { scenarios, backupMw, storageMwh, blackStartMw };
}

function logisticsFor(r: PlantResult): Flow[] {
	const flows: Flow[] = [];
	const add = (label: string, item: string, rate: number) => {
		if (rate <= 1e-9) return;
		flows.push({ label, item, rate, ...transportFor(rate, isLiquid(item)) });
	};
	const spec = FUEL_SPECS[r.plant.fuel];
	add('Fuel rods to reactors', spec.rod, r.rodsPerMin);
	add('Reactor cooling water', 'Desc_Water_C', r.water);
	if (r.waste) add('Waste out of reactors', r.waste.item, r.waste.produced);
	if (r.feed) add('Waste feed from other plants', r.feed.item, r.feed.demand);
	return [...flows, ...chainFlows(r.chain)];
}

function radiationFor(r: PlantResult): RadSource[] {
	const s = r.settings;
	const spec = FUEL_SPECS[r.plant.fuel];
	const reactors = Math.max(0, r.plant.reactors);
	const list: { label: string; item: string; count: number }[] = [
		{ label: 'Fuel inside reactors', item: spec.rod, count: reactors * s.internalFuel }
	];
	if (spec.waste) {
		list.push({
			label: 'Waste inside reactors',
			item: spec.waste,
			count: reactors * s.internalWaste
		});
	}
	if (s.rodContainers > 0) {
		list.push({
			label: 'Reserve fuel rod containers',
			item: spec.rod,
			count: s.rodContainers * INDUSTRIAL_CONTAINER_SLOTS * (ITEMS[spec.rod]?.stack ?? 50)
		});
	}
	if (spec.waste && r.storage.capacity > 0) {
		list.push({ label: 'Waste storage when full', item: spec.waste, count: r.storage.capacity });
	}
	for (const st of r.chain.steps) {
		const [main] = st.outputs[0];
		if ((ITEMS[main]?.decay ?? 0) > 0) {
			list.push({
				label: `${st.recipe.name} output (1 stack)`,
				item: main,
				count: ITEMS[main].stack
			});
		}
	}
	return list
		.filter((x) => x.count > 0)
		.map((x) => {
			const activity = x.count * (ITEMS[x.item]?.decay ?? 0);
			const at10 = radiationAt(activity, 10);
			return {
				...x,
				activity,
				safeMetres: radiationDistance(activity, RAD_SAFE),
				capMetres: radiationDistance(activity, RAD_CAP),
				// Estimate: filters last proportionally longer below the cap.
				filterSecondsAt10m:
					at10 < RAD_SAFE ? null : FILTER_SECONDS_AT_CAP * Math.max(1, RAD_CAP / at10)
			};
		});
}
