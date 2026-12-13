/** Extraction buildings, Satisfactory 1.0 (satisfactory.wiki.gg). Rates per minute at 100% clock. */
import type { NodeType, Purity } from '#lib/data/game/index.ts';

export interface Extractor {
	id: string;
	name: string;
	mw: number;
	/** Rate at 100% by purity */
	rate: Record<Purity, number>;
	nodeTypes: NodeType[];
	solid: boolean;
	/** Can be overclocked up to 250% */
	overclock: boolean;
}

export const EXTRACTORS: Extractor[] = [
	{
		id: 'miner-mk1',
		name: 'Miner Mk.1',
		mw: 5,
		rate: { impure: 30, normal: 60, pure: 120 },
		nodeTypes: ['node', 'deposit'],
		solid: true,
		overclock: true
	},
	{
		id: 'miner-mk2',
		name: 'Miner Mk.2',
		mw: 15,
		rate: { impure: 60, normal: 120, pure: 240 },
		nodeTypes: ['node', 'deposit'],
		solid: true,
		overclock: true
	},
	{
		id: 'miner-mk3',
		name: 'Miner Mk.3',
		mw: 45,
		rate: { impure: 120, normal: 240, pure: 480 },
		nodeTypes: ['node', 'deposit'],
		solid: true,
		overclock: true
	},
	{
		id: 'oil-extractor',
		name: 'Oil Extractor',
		mw: 40,
		rate: { impure: 60, normal: 120, pure: 240 },
		nodeTypes: ['node'],
		solid: false,
		overclock: true
	},
	{
		id: 'well-extractor',
		name: 'Resource Well Extractor',
		mw: 0,
		rate: { impure: 30, normal: 60, pure: 120 },
		nodeTypes: ['frackingSatellite'],
		solid: false,
		overclock: false
	},
	{
		id: 'well-pressurizer',
		name: 'Resource Well Pressurizer',
		mw: 150,
		rate: { impure: 0, normal: 0, pure: 0 },
		nodeTypes: ['frackingCore'],
		solid: false,
		overclock: true
	},
	{
		id: 'geothermal',
		name: 'Geothermal Generator',
		mw: 0,
		rate: { impure: 0, normal: 0, pure: 0 },
		nodeTypes: ['geyser'],
		solid: false,
		overclock: false
	}
];

export const EXTRACTOR_BY_ID = new Map(EXTRACTORS.map((e) => [e.id, e]));

/** Average geothermal output by purity (MW). */
export const GEOTHERMAL_MW: Record<Purity, number> = { impure: 100, normal: 200, pure: 400 };

export function extractorsFor(nodeType: NodeType, resource: string): Extractor[] {
	if (nodeType === 'node' && resource === 'Desc_LiquidOil_C')
		return [EXTRACTOR_BY_ID.get('oil-extractor')!];
	return EXTRACTORS.filter((e) => e.nodeTypes.includes(nodeType) && e.id !== 'oil-extractor');
}

/** Extraction rate for an extractor on a node at a clock speed (%). */
export function extractionRate(extractorId: string, purity: Purity, clock: number): number {
	const e = EXTRACTOR_BY_ID.get(extractorId);
	if (!e) return 0;
	const c = e.overclock ? clock / 100 : 1;
	return e.rate[purity] * c;
}

/** Power draw (MW) of an extractor at a clock speed, using the 1.321928 exponent. */
export function extractorPower(extractorId: string, clock: number): number {
	const e = EXTRACTOR_BY_ID.get(extractorId);
	if (!e) return 0;
	return e.mw * (e.overclock ? (clock / 100) ** 1.321928 : 1);
}
