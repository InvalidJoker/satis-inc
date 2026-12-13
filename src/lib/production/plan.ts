/** Shared planning helpers for production chains: extraction estimates and belt/pipe sizing. */
import { isLiquid } from '#lib/data/game/index.ts';
import { EXTRACTOR_BY_ID } from '#lib/data/extraction.ts';
import { WATER_EXTRACTOR, transportFor } from '#lib/data/nuclear.ts';
import type { Solution } from '#lib/production/solver.ts';

export interface ChainSettings {
	/** item -> recipe id */
	recipes: Record<string, string>;
	/** recipe id -> somersloops per machine */
	sloops: Record<string, number>;
	/** Miner used for raw ore estimates */
	miner: 'miner-mk1' | 'miner-mk2' | 'miner-mk3';
	minerClock: number;
}

export const DEFAULT_CHAIN: ChainSettings = {
	recipes: {},
	sloops: {},
	miner: 'miner-mk3',
	minerClock: 100
};

type Purities = Record<'impure' | 'normal' | 'pure', number>;

export interface Extraction {
	item: string;
	rate: number;
	extractor: string;
	perNode: Purities;
	nodes: Purities;
	powerMw: number;
}

export interface Flow {
	label: string;
	item: string;
	rate: number;
	kind: 'belt' | 'pipe';
	tier: string;
	lines: number;
}

export const flow = (label: string, item: string, rate: number): Flow => ({
	label,
	item,
	rate,
	...transportFor(rate, isLiquid(item))
});

/** Raw inputs and every step's main output, with the belt or pipe tier they need. */
export function chainFlows(chain: Solution): Flow[] {
	const flows: Flow[] = [];
	for (const [item, rate] of Object.entries(chain.raw))
		if (rate > 1e-9) flows.push(flow('Raw input', item, rate));
	for (const st of chain.steps) {
		const [main, rate] = st.outputs[0];
		if (rate > 1e-9) flows.push(flow(`${st.recipe.name} output`, main, rate));
	}
	return flows;
}

/** How many nodes of each purity cover the raw demand, and the extraction power. */
export function extractionFor(raw: Record<string, number>, s: ChainSettings): Extraction[] {
	const miner = EXTRACTOR_BY_ID.get(s.miner)!;
	const oil = EXTRACTOR_BY_ID.get('oil-extractor')!;
	const well = EXTRACTOR_BY_ID.get('well-extractor')!;
	return Object.entries(raw).map(([item, rate]) => {
		if (item === 'Desc_Water_C') {
			const n = Math.ceil(rate / WATER_EXTRACTOR.rate - 1e-6);
			return {
				item,
				rate,
				extractor: 'Water Extractor',
				perNode: { impure: 120, normal: 120, pure: 120 },
				nodes: { impure: n, normal: n, pure: n },
				powerMw: n * WATER_EXTRACTOR.mw
			};
		}
		const e = item === 'Desc_LiquidOil_C' ? oil : isLiquid(item) ? well : miner;
		const clock = e.overclock ? s.minerClock / 100 : 1;
		const perNode = {
			impure: e.rate.impure * clock,
			normal: e.rate.normal * clock,
			pure: e.rate.pure * clock
		};
		const nodes = {
			impure: Math.ceil(rate / perNode.impure - 1e-6),
			normal: Math.ceil(rate / perNode.normal - 1e-6),
			pure: Math.ceil(rate / perNode.pure - 1e-6)
		};
		// Power estimate assumes normal nodes.
		const powerMw = nodes.normal * e.mw * (e.overclock ? clock ** 1.321928 : 1);
		return { item, rate, extractor: e.name, perNode, nodes, powerMw };
	});
}
