/** Fuel, coal and biomass plants: consumption, and for fuel plants the full production chain. */
import type { PowerKind } from '#lib/domain.ts';
import { RAW, isLiquid } from '#lib/data/game/index.ts';
import { WATER_EXTRACTOR } from '#lib/data/nuclear.ts';
import { GENERATORS, fuelFor, fuelPerMinute } from '#lib/data/power.ts';
import {
	DEFAULT_CHAIN,
	chainFlows,
	extractionFor,
	flow,
	type ChainSettings,
	type Extraction,
	type Flow
} from '#lib/production/plan.ts';
import { solve, type Solution } from '#lib/production/solver.ts';

export interface PowerPlantInput {
	id: string;
	name: string;
	kind: PowerKind;
	fuel: string;
	generators: number;
	clock: number;
	settings: string;
	location?: string;
}

export interface PowerResult {
	plant: PowerPlantInput;
	settings: ChainSettings;
	generator: string;
	powerMw: number;
	fuel: string;
	fuelRate: number;
	liquid: boolean;
	water: number;
	waterExtractors: number;
	shards: number;
	/** Fuel plants only: everything needed to make the fuel. */
	chain: Solution | null;
	extraction: Extraction[];
	/** Power used by the fuel chain, miners and water extractors. */
	consumptionMw: number;
	netMw: number;
	logistics: Flow[];
}

export function parseChain(json: string | null | undefined): ChainSettings {
	try {
		return { ...DEFAULT_CHAIN, ...(json ? JSON.parse(json) : {}) };
	} catch {
		return { ...DEFAULT_CHAIN };
	}
}

export function computePowerPlant(p: PowerPlantInput): PowerResult {
	const settings = parseChain(p.settings);
	const gen = GENERATORS[p.kind];
	const fuel = fuelFor(p.kind, p.fuel);
	const n = Math.max(0, p.generators);
	const factor = Math.max(0, p.clock) / 100;
	const fuelRate = n * fuelPerMinute(p.kind, fuel.item) * factor;
	const water = n * gen.water * factor;
	const waterExtractors = Math.ceil(water / WATER_EXTRACTOR.rate - 1e-9);
	const powerMw = n * gen.mw * factor;

	// Fuel plants plan the refinery chain from crude oil (or biomass); raw fuels are only consumed.
	const chain =
		p.kind === 'fuel' && !RAW.has(fuel.item) ? solve({ [fuel.item]: fuelRate }, settings) : null;
	const extraction = chain ? extractionFor(chain.raw, settings) : [];
	const consumptionMw =
		(chain?.powerMw ?? 0) +
		extraction.reduce((t, e) => t + e.powerMw, 0) +
		waterExtractors * WATER_EXTRACTOR.mw;

	const logistics: Flow[] = [];
	if (fuelRate > 0) logistics.push(flow('Fuel to generators', fuel.item, fuelRate));
	if (water > 0) logistics.push(flow('Generator water', 'Desc_Water_C', water));
	if (chain) logistics.push(...chainFlows(chain));

	return {
		plant: p,
		settings,
		generator: gen.name,
		powerMw,
		fuel: fuel.item,
		fuelRate,
		liquid: isLiquid(fuel.item) || fuel.liquid,
		water,
		waterExtractors,
		shards: n * Math.ceil(Math.max(0, p.clock - 100) / 50 - 1e-9),
		chain,
		extraction,
		consumptionMw,
		netMw: powerMw - consumptionMw,
		logistics
	};
}
