import { RAW_RESOURCES } from '#lib/data/items.ts';

interface Item {
	item: string;
	rate: number;
}
interface FactoryLike {
	id: string;
	inputs: Item[];
	outputs: Item[];
}
interface ConnectionLike {
	sourceId: string;
	targetId: string;
	item: string;
	rate: number;
}

export interface ItemBalance {
	item: string;
	/** Planned consumption (factory input) */
	needed: number;
	/** Supplied through incoming connections */
	received: number;
	/** Planned production (factory output) */
	produced: number;
	/** Sent out through outgoing connections */
	shipped: number;
}

export type BalanceState = 'ok' | 'deficit' | 'overbooked' | 'idle' | 'extracted';

export function itemState(b: ItemBalance): BalanceState {
	if (b.needed > 0 && b.received === 0 && RAW_RESOURCES.has(b.item)) return 'extracted';
	if (b.needed > 0 && b.received + 1e-6 < b.needed && !RAW_RESOURCES.has(b.item)) return 'deficit';
	if (b.shipped > b.produced + 1e-6) return 'overbooked';
	if (b.produced > 0 && b.shipped + 1e-6 < b.produced) return 'idle';
	return 'ok';
}

/** Per-item balance of one factory against its graph connections. */
export function factoryBalance(f: FactoryLike, connections: ConnectionLike[]): ItemBalance[] {
	const map = new Map<string, ItemBalance>();
	const get = (item: string) => {
		let b = map.get(item);
		if (!b) map.set(item, (b = { item, needed: 0, received: 0, produced: 0, shipped: 0 }));
		return b;
	};
	for (const i of f.inputs) get(i.item).needed += i.rate;
	for (const o of f.outputs) get(o.item).produced += o.rate;
	for (const c of connections) {
		if (c.targetId === f.id) get(c.item).received += c.rate;
		if (c.sourceId === f.id) get(c.item).shipped += c.rate;
	}
	return [...map.values()].sort((a, b) => a.item.localeCompare(b.item));
}

export function factoryState(balances: ItemBalance[]): BalanceState {
	const states = balances.map(itemState);
	if (states.includes('deficit')) return 'deficit';
	if (states.includes('overbooked')) return 'overbooked';
	return 'ok';
}

/** Recognize known Satisfactory calculator sites for link badges. */
export function calculatorName(url: string): string {
	try {
		const host = new URL(url).hostname.replace(/^www\./, '');
		if (host.includes('satisfactorytools')) return 'Satisfactory Tools';
		if (host.includes('satisfactory-calculator')) return 'SC Interactive';
		if (host.includes('satisfactory-planner') || host.includes('satisfactoryplanner'))
			return 'Satisfactory Planner';
		return host;
	} catch {
		return 'Link';
	}
}
