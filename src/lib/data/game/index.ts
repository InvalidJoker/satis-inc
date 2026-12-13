/**
 * Satisfactory 1.0 game data.
 * - recipes.json: trimmed from greeny/SatisfactoryTools data1.0.json (MIT, see LICENSE-recipes.txt)
 * - nodes.json: from rockfactory/satisfactory-logistics WorldResourceNodes.json (MIT, see LICENSE-nodes.txt)
 * Regenerate with scripts/trim-game-data.py.
 */
import data from './recipes.json';
import nodeData from './nodes.json';

export interface GameItem {
	name: string;
	stack: number;
	liquid: boolean;
	/** Radioactive decay per item (radiation units). */
	decay: number;
	sink: number;
}

export interface GameRecipe {
	id: string;
	name: string;
	alt: boolean;
	/** Seconds per craft at 100% */
	time: number;
	machine: string;
	/** Average MW at 100% clock (variable-power recipes use the midpoint). */
	mw: number;
	in: [string, number][];
	out: [string, number][];
}

export type Purity = 'impure' | 'normal' | 'pure';
export type NodeType = 'node' | 'frackingSatellite' | 'frackingCore' | 'geyser' | 'deposit';

export interface ResourceNode {
	id: string;
	/** Resource item class, e.g. Desc_OreIron_C */
	r: string;
	p: Purity;
	t: NodeType;
	x: number;
	y: number;
	z: number;
}

export const ITEMS = data.items as Record<string, GameItem>;
export const MACHINES = data.machines as Record<string, { name: string; mw: number }>;
export const RECIPES = data.recipes as GameRecipe[];
export const RAW = new Set<string>(data.resources);
export const NODES = nodeData as ResourceNode[];

export const RECIPE_BY_ID = new Map(RECIPES.map((r) => [r.id, r]));

// Node resources that are not items.
const EXTRA_NAMES: Record<string, string> = { Desc_GeothermalEnergy_C: 'Geyser' };

const byName = new Map([
	...Object.entries(ITEMS).map(([id, it]) => [it.name, id] as const),
	...Object.entries(EXTRA_NAMES).map(([id, name]) => [name, id] as const)
]);
export const itemId = (name: string): string => byName.get(name) ?? name;
export const itemName = (id: string): string => ITEMS[id]?.name ?? EXTRA_NAMES[id] ?? id;
export const isLiquid = (id: string): boolean => ITEMS[id]?.liquid ?? false;

/** Recipes able to produce an item (standard first, then alternates). */
export function recipesFor(item: string): GameRecipe[] {
	return RECIPES.filter((r) => r.out.some(([i]) => i === item)).sort(
		(a, b) => Number(a.alt) - Number(b.alt) || a.name.localeCompare(b.name)
	);
}

const DEFAULT_SKIP = /^(Unpackage|Residual|Packaged)\b/;

/**
 * The recipe used unless a plan overrides it: a standard recipe named after the item, then any
 * standard recipe, then an alternate (some 1.0 items such as Turbofuel only have alternates),
 * and only then packaging recipes, which would otherwise loop.
 */
export function defaultRecipe(item: string): GameRecipe | undefined {
	const candidates = RECIPES.filter((r) => r.out[0][0] === item);
	const named = (r: GameRecipe) => r.name === itemName(item);
	const plain = (r: GameRecipe) => !DEFAULT_SKIP.test(r.name);
	return (
		candidates.find((r) => !r.alt && plain(r) && named(r)) ??
		candidates.find((r) => !r.alt && plain(r)) ??
		candidates.find((r) => plain(r) && named(r)) ??
		candidates.find(plain) ??
		candidates[0] ??
		recipesFor(item)[0]
	);
}

/** Somersloop slots per production building. */
export const SLOOP_SLOTS: Record<string, number> = {
	Desc_SmelterMk1_C: 1,
	Desc_ConstructorMk1_C: 1,
	Desc_AssemblerMk1_C: 2,
	Desc_FoundryMk1_C: 2,
	Desc_OilRefinery_C: 2,
	Desc_Packager_C: 0,
	Desc_ManufacturerMk1_C: 4,
	Desc_Blender_C: 4,
	Desc_HadronCollider_C: 4,
	Desc_Converter_C: 2,
	Desc_QuantumEncoder_C: 4
};

export const RESOURCE_COLORS: Record<string, string> = {
	Desc_OreIron_C: '#b9a593',
	Desc_OreCopper_C: '#e0804a',
	Desc_Stone_C: '#d8d2c0',
	Desc_Coal_C: '#5a5a5a',
	Desc_OreGold_C: '#e8c34a',
	Desc_RawQuartz_C: '#f2a0c8',
	Desc_Sulfur_C: '#e6e04a',
	Desc_OreBauxite_C: '#c46a3c',
	Desc_OreUranium_C: '#8be04e',
	Desc_SAM_C: '#a06ae8',
	Desc_LiquidOil_C: '#2a2a2a',
	Desc_Water_C: '#4fb7d9',
	Desc_NitrogenGas_C: '#9aa8b8',
	Desc_GeothermalEnergy_C: '#ff7a4a'
};
