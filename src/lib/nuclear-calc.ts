import type { Fuel } from '#lib/domain.ts';
import {
	FUEL_SPECS,
	REACTOR_MW,
	REACTOR_WATER,
	WATER_EXTRACTOR,
	chainRecipes,
	type Recipe
} from '#lib/data/nuclear.ts';

export interface PlantInput {
	id: string;
	name: string;
	fuel: Fuel;
	reactors: number;
	clock: number;
	fuelRecipe: string;
	wasteTargetId: string | null;
	containers: number;
	containerCapacity: number;
	reservations: { id: string; label: string; rate: number }[];
}

export interface ChainStep {
	recipe: Recipe;
	machines: number;
	powerMw: number;
}

export interface Chain {
	steps: ChainStep[];
	inputs: Record<string, number>;
	byproducts: Record<string, number>;
	powerMw: number;
}

/** Expand a target rate through the nuclear-specific recipes; anything else is an external input. */
export function solveChain(fuel: Fuel, rodRecipe: string, item: string, rate: number): Chain {
	const recipes = chainRecipes(fuel, rodRecipe);
	const steps = new Map<string, ChainStep>();
	const gross: Record<string, number> = {};
	const produced: Record<string, number> = {};

	const expand = (it: string, perMin: number) => {
		const rec = recipes[it];
		if (!rec) {
			gross[it] = (gross[it] ?? 0) + perMin;
			return;
		}
		const craftsPerMin = perMin / rec.outputs[it];
		const machines = craftsPerMin / (60 / rec.seconds);
		const step = steps.get(rec.id) ?? { recipe: rec, machines: 0, powerMw: 0 };
		step.machines += machines;
		step.powerMw = step.machines * rec.mw;
		steps.set(rec.id, step);
		for (const [out, amt] of Object.entries(rec.outputs)) {
			if (out !== it) produced[out] = (produced[out] ?? 0) + craftsPerMin * amt;
		}
		for (const [inp, amt] of Object.entries(rec.inputs)) expand(inp, craftsPerMin * amt);
	};
	expand(item, rate);

	// Net byproducts against external inputs (e.g. sulfuric acid, dark matter residue).
	const inputs: Record<string, number> = {};
	const byproducts: Record<string, number> = {};
	for (const [it, need] of Object.entries(gross)) {
		const net = need - (produced[it] ?? 0);
		if (net > 1e-9) inputs[it] = net;
	}
	for (const [it, made] of Object.entries(produced)) {
		const net = made - (gross[it] ?? 0);
		if (net > 1e-9) byproducts[it] = net;
	}

	const list = [...steps.values()];
	return {
		steps: list,
		inputs,
		byproducts,
		powerMw: list.reduce((s, x) => s + x.powerMw, 0)
	};
}

export interface PlantResult {
	plant: PlantInput;
	factor: number;
	powerMw: number;
	rodsPerMin: number;
	water: number;
	extractors: number;
	shards: number;
	chain: Chain;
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
	/** For plutonium/ficsonium plants: waste they need from the previous tier. */
	feed: {
		item: string;
		demand: number;
		supplied: number;
		suppliers: { id: string; name: string; rate: number }[];
	} | null;
	/** Next-tier reactors this plant's unreserved waste could run at 100%. */
	nextTierPotential: { fuel: Fuel; reactors: number } | null;
}

/** Waste of the previous tier needed per minute by one next-tier reactor at 100%. */
export function feedPerReactor(
	fuel: Fuel,
	rodRecipe = 'standard'
): { item: string; rate: number } | null {
	const prev = (Object.keys(FUEL_SPECS) as Fuel[]).find((f) => FUEL_SPECS[f].nextTier === fuel);
	if (!prev) return null;
	const wasteItem = FUEL_SPECS[prev].waste!;
	const spec = FUEL_SPECS[fuel];
	const chain = solveChain(fuel, rodRecipe, spec.rod, spec.rodsPerMin);
	return { item: wasteItem, rate: chain.inputs[wasteItem] ?? 0 };
}

export function computePlants(plants: PlantInput[]): Map<string, PlantResult> {
	const results = new Map<string, PlantResult>();

	for (const p of plants) {
		const spec = FUEL_SPECS[p.fuel];
		const factor = Math.max(0, p.clock) / 100;
		const reactors = Math.max(0, p.reactors);
		const rodsPerMin = reactors * spec.rodsPerMin * factor;
		const water = reactors * REACTOR_WATER * factor;
		const extractors = Math.ceil(water / WATER_EXTRACTOR.rate - 1e-9);
		const chain = solveChain(p.fuel, p.fuelRecipe, spec.rod, rodsPerMin);
		const powerMw = reactors * REACTOR_MW * factor;
		const consumptionMw = chain.powerMw + extractors * WATER_EXTRACTOR.mw;
		const produced = reactors * spec.wastePerMin * factor;
		const reserved = p.reservations.reduce((s, x) => s + x.rate, 0);

		results.set(p.id, {
			plant: p,
			factor,
			powerMw,
			rodsPerMin,
			water,
			extractors,
			shards: reactors * Math.ceil(Math.max(0, p.clock - 100) / 50 - 1e-9),
			chain,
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
			nextTierPotential: null
		});
	}

	// Waste recycling: each plant feeds its target until the target's demand is met.
	for (const target of results.values()) {
		const prevTier = (Object.keys(FUEL_SPECS) as Fuel[]).find(
			(f) => FUEL_SPECS[f].nextTier === target.plant.fuel
		);
		if (!prevTier) continue;
		const item = FUEL_SPECS[prevTier].waste!;
		const demand = target.chain.inputs[item] ?? 0;
		let remaining = demand;
		const suppliers: { id: string; name: string; rate: number }[] = [];
		const sources = [...results.values()]
			.filter((s) => s.plant.wasteTargetId === target.plant.id && s.plant.fuel === prevTier)
			.sort((a, b) => a.plant.name.localeCompare(b.plant.name));
		for (const s of sources) {
			const w = s.waste!;
			const available = Math.max(0, w.produced - w.reserved - w.recycled);
			const give = Math.min(available, remaining);
			w.recycled += give;
			remaining -= give;
			suppliers.push({ id: s.plant.id, name: s.plant.name, rate: give });
		}
		target.feed = { item, demand, supplied: demand - remaining, suppliers };
	}

	for (const r of results.values()) {
		if (!r.waste) continue;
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

	return results;
}
