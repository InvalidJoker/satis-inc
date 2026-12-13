/**
 * Fuel, coal and biomass generators, Satisfactory 1.0.
 * Energy values (MJ per item or m³) and generator outputs come from greeny/SatisfactoryTools
 * data1.0.json (MIT). Rates match satisfactory.wiki.gg (e.g. Fuel Generator: 20 m³/min Fuel).
 */
import type { PowerKind } from '#lib/domain.ts';

export interface PowerFuel {
	item: string;
	/** MJ per item, or per m³ for liquids */
	energy: number;
	liquid: boolean;
}

export interface Generator {
	kind: PowerKind;
	name: string;
	mw: number;
	/** Water per generator at 100% (m³/min) */
	water: number;
	fuels: PowerFuel[];
}

export const GENERATORS: Record<PowerKind, Generator> = {
	fuel: {
		kind: 'fuel',
		name: 'Fuel Generator',
		mw: 250,
		water: 0,
		fuels: [
			{ item: 'Desc_LiquidFuel_C', energy: 750, liquid: true },
			{ item: 'Desc_LiquidTurboFuel_C', energy: 2000, liquid: true },
			{ item: 'Desc_RocketFuel_C', energy: 3600, liquid: true },
			{ item: 'Desc_IonizedFuel_C', energy: 5000, liquid: true },
			{ item: 'Desc_LiquidBiofuel_C', energy: 750, liquid: true }
		]
	},
	coal: {
		kind: 'coal',
		name: 'Coal-Powered Generator',
		mw: 75,
		// 45 m³/min per the wiki.
		water: 45,
		fuels: [
			{ item: 'Desc_Coal_C', energy: 300, liquid: false },
			{ item: 'Desc_CompactedCoal_C', energy: 630, liquid: false },
			{ item: 'Desc_PetroleumCoke_C', energy: 180, liquid: false }
		]
	},
	biomass: {
		kind: 'biomass',
		name: 'Biomass Burner',
		mw: 30,
		water: 0,
		fuels: [
			{ item: 'Desc_Leaves_C', energy: 15, liquid: false },
			{ item: 'Desc_Wood_C', energy: 100, liquid: false },
			{ item: 'Desc_Mycelia_C', energy: 20, liquid: false },
			{ item: 'Desc_GenericBiomass_C', energy: 180, liquid: false },
			{ item: 'Desc_Biofuel_C', energy: 450, liquid: false },
			{ item: 'Desc_PackagedBiofuel_C', energy: 750, liquid: false }
		]
	}
};

export const KIND_LABELS: Record<PowerKind, string> = {
	fuel: 'Oil and fuel',
	coal: 'Coal',
	biomass: 'Biomass'
};

/** Generators can be overclocked to 250% with power shards; output and fuel scale linearly. */
export const GENERATOR_MAX_CLOCK = 250;

export const fuelFor = (kind: PowerKind, item: string): PowerFuel =>
	GENERATORS[kind].fuels.find((f) => f.item === item) ?? GENERATORS[kind].fuels[0];

/** Fuel use per generator at 100% (items or m³ per minute). */
export const fuelPerMinute = (kind: PowerKind, item: string) =>
	(GENERATORS[kind].mw * 60) / fuelFor(kind, item).energy;
