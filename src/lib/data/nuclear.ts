/**
 * Satisfactory 1.0 nuclear data, verified against satisfactory.wiki.gg.
 * All rates are per minute at 100% clock. Nuclear plants scale linearly with clock.
 */
import type { Fuel } from '#lib/domain.ts';

export const REACTOR_MW = 2500;
export const REACTOR_WATER = 240; // m³/min
export const WATER_EXTRACTOR = { rate: 120, mw: 20 };
export const MAX_CLOCK = 250;
/** 48 slots x 500 stack size for both waste types. */
export const DEFAULT_CONTAINER_CAPACITY = 24000;

export interface FuelSpec {
	rod: string;
	rodsPerMin: number;
	waste: string | null;
	wastePerMin: number;
	/** The fuel tier that can burn this fuel's waste. */
	nextTier: Fuel | null;
	label: string;
}

export const FUEL_SPECS: Record<Fuel, FuelSpec> = {
	uranium: {
		label: 'Uranium',
		rod: 'Uranium Fuel Rod',
		rodsPerMin: 0.2,
		waste: 'Uranium Waste',
		wastePerMin: 10,
		nextTier: 'plutonium'
	},
	plutonium: {
		label: 'Plutonium',
		rod: 'Plutonium Fuel Rod',
		rodsPerMin: 0.1,
		waste: 'Plutonium Waste',
		wastePerMin: 1,
		nextTier: 'ficsonium'
	},
	ficsonium: {
		label: 'Ficsonium',
		rod: 'Ficsonium Fuel Rod',
		rodsPerMin: 1,
		waste: null,
		wastePerMin: 0,
		nextTier: null
	}
};

export interface Machine {
	name: string;
	mw: number;
}

export interface Recipe {
	id: string;
	name: string;
	machine: string;
	/** Average power for variable-power machines. */
	mw: number;
	seconds: number;
	inputs: Record<string, number>;
	outputs: Record<string, number>;
}

const r = (x: Omit<Recipe, 'id'> & { id?: string }): Recipe => ({ id: x.id ?? x.name, ...x });

export const RECIPES: Recipe[] = [
	r({
		id: 'uranium-fuel-rod',
		name: 'Uranium Fuel Rod',
		machine: 'Manufacturer',
		mw: 55,
		seconds: 150,
		inputs: {
			'Encased Uranium Cell': 50,
			'Encased Industrial Beam': 3,
			'Electromagnetic Control Rod': 5
		},
		outputs: { 'Uranium Fuel Rod': 1 }
	}),
	r({
		id: 'uranium-fuel-unit',
		name: 'Alt: Uranium Fuel Unit',
		machine: 'Manufacturer',
		mw: 55,
		seconds: 300,
		inputs: {
			'Encased Uranium Cell': 100,
			'Electromagnetic Control Rod': 10,
			'Crystal Oscillator': 3,
			Rotor: 10
		},
		outputs: { 'Uranium Fuel Rod': 3 }
	}),
	r({
		id: 'encased-uranium-cell',
		name: 'Encased Uranium Cell',
		machine: 'Blender',
		mw: 75,
		seconds: 12,
		inputs: { Uranium: 10, Concrete: 3, 'Sulfuric Acid': 8 },
		outputs: { 'Encased Uranium Cell': 5, 'Sulfuric Acid': 2 }
	}),
	r({
		id: 'non-fissile-uranium',
		name: 'Non-Fissile Uranium',
		machine: 'Blender',
		mw: 75,
		seconds: 24,
		inputs: { 'Uranium Waste': 15, Silica: 10, 'Nitric Acid': 6, 'Sulfuric Acid': 6 },
		outputs: { 'Non-Fissile Uranium': 20, Water: 6 }
	}),
	r({
		id: 'plutonium-pellet',
		name: 'Plutonium Pellet',
		machine: 'Particle Accelerator',
		mw: 500,
		seconds: 60,
		inputs: { 'Non-Fissile Uranium': 100, 'Uranium Waste': 25 },
		outputs: { 'Plutonium Pellet': 30 }
	}),
	r({
		id: 'encased-plutonium-cell',
		name: 'Encased Plutonium Cell',
		machine: 'Assembler',
		mw: 15,
		seconds: 12,
		inputs: { 'Plutonium Pellet': 2, Concrete: 4 },
		outputs: { 'Encased Plutonium Cell': 1 }
	}),
	r({
		id: 'plutonium-fuel-rod',
		name: 'Plutonium Fuel Rod',
		machine: 'Manufacturer',
		mw: 55,
		seconds: 240,
		inputs: {
			'Encased Plutonium Cell': 30,
			'Steel Beam': 18,
			'Electromagnetic Control Rod': 6,
			'Heat Sink': 10
		},
		outputs: { 'Plutonium Fuel Rod': 1 }
	}),
	r({
		id: 'ficsonium',
		name: 'Ficsonium',
		machine: 'Particle Accelerator',
		mw: 1000,
		seconds: 6,
		inputs: { 'Plutonium Waste': 1, 'Singularity Cell': 1, 'Dark Matter Residue': 20 },
		outputs: { Ficsonium: 1 }
	}),
	r({
		id: 'ficsonium-fuel-rod',
		name: 'Ficsonium Fuel Rod',
		machine: 'Quantum Encoder',
		mw: 1000,
		seconds: 24,
		inputs: {
			Ficsonium: 2,
			'Electromagnetic Control Rod': 2,
			'Ficsite Trigon': 40,
			'Excited Photonic Matter': 20
		},
		outputs: { 'Ficsonium Fuel Rod': 1, 'Dark Matter Residue': 20 }
	})
];

export const RECIPE_BY_ID = Object.fromEntries(RECIPES.map((x) => [x.id, x]));

/** Fuel rod recipe options per fuel type. */
export const ROD_RECIPES: Record<Fuel, { id: string; label: string }[]> = {
	uranium: [
		{ id: 'standard', label: 'Uranium Fuel Rod' },
		{ id: 'uranium-fuel-unit', label: 'Alt: Uranium Fuel Unit' }
	],
	plutonium: [{ id: 'standard', label: 'Plutonium Fuel Rod' }],
	ficsonium: [{ id: 'standard', label: 'Ficsonium Fuel Rod' }]
};

/** Which recipe produces an item inside the nuclear chain; everything else is an external input. */
export function chainRecipes(fuel: Fuel, rodRecipe: string): Record<string, Recipe> {
	const map: Record<string, Recipe> = {};
	if (fuel === 'uranium') {
		map['Uranium Fuel Rod'] =
			RECIPE_BY_ID[rodRecipe === 'uranium-fuel-unit' ? 'uranium-fuel-unit' : 'uranium-fuel-rod'];
		map['Encased Uranium Cell'] = RECIPE_BY_ID['encased-uranium-cell'];
	}
	if (fuel === 'plutonium') {
		map['Plutonium Fuel Rod'] = RECIPE_BY_ID['plutonium-fuel-rod'];
		map['Encased Plutonium Cell'] = RECIPE_BY_ID['encased-plutonium-cell'];
		map['Plutonium Pellet'] = RECIPE_BY_ID['plutonium-pellet'];
		map['Non-Fissile Uranium'] = RECIPE_BY_ID['non-fissile-uranium'];
	}
	if (fuel === 'ficsonium') {
		map['Ficsonium Fuel Rod'] = RECIPE_BY_ID['ficsonium-fuel-rod'];
		map['Ficsonium'] = RECIPE_BY_ID['ficsonium'];
	}
	return map;
}
