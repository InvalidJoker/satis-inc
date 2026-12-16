import type { EntityKind, FactoryStatus } from '#lib/domain.ts';

export interface Port {
	item: string;
	rate: number;
}

/** A factory or plant, as shown on the graph, the map and in the inspector. */
export interface Entity {
	kind: EntityKind;
	id: string;
	name: string;
	/** Factories only. */
	status: FactoryStatus | null;
	/** Short description, e.g. "8 × Coal Generator"; a factory's location. */
	summary: string;
	location: string;
	inputs: Port[];
	outputs: Port[];
	/** Power generated. */
	powerMw: number;
	/** Power used. */
	usesMw: number;
	pos: { x: number; y: number } | null;
	map: { x: number; y: number } | null;
	/** Outline drawn on the map, Unreal units; empty when not drawn. */
	footprint: [number, number][];
	href: string;
}

export const KIND_LABEL: Record<EntityKind, string> = {
	factory: 'Factory',
	power: 'Power plant',
	nuclear: 'Nuclear plant'
};

/** Sum ports with the same item. */
export function ports(list: Port[]): Port[] {
	const m = new Map<string, number>();
	for (const p of list) if (p.rate > 1e-9) m.set(p.item, (m.get(p.item) ?? 0) + p.rate);
	return [...m]
		.map(([item, rate]) => ({ item, rate }))
		.sort((a, b) => a.item.localeCompare(b.item));
}
