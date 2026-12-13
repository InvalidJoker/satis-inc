import { eq, or } from 'drizzle-orm';
import { itemName } from '#lib/data/game/index.ts';
import { GENERATORS } from '#lib/data/power.ts';
import { ports, type Entity } from '#lib/entities.ts';
import { computePlants } from '#lib/nuclear-calc.ts';
import { computePowerPlant } from '#lib/power-calc.ts';
import { db } from './db';
import { claimFactory, connection } from './db/schema';
import { loadPlants, loadPowerPlants, loadWorld } from './repo';

const xy = (x: number | null, y: number | null) => (x === null || y === null ? null : { x, y });
const named = (raw: Record<string, number>) =>
	Object.entries(raw).map(([item, rate]) => ({ item: itemName(item), rate }));

/** Factories and plants with their inputs, outputs and power, plus all supply lines. */
export async function loadEntities() {
	const [world, plants, power] = await Promise.all([loadWorld(), loadPlants(), loadPowerPlants()]);
	const nuclear = computePlants(plants);

	const entities: Entity[] = [
		...world.factories.map((f): Entity => ({
			kind: 'factory',
			id: f.id,
			name: f.name,
			status: f.status,
			summary: f.location,
			location: f.location,
			inputs: f.inputs.map((i) => ({ item: i.item, rate: i.rate })),
			outputs: f.outputs.map((o) => ({ item: o.item, rate: o.rate })),
			powerMw: 0,
			usesMw: f.powerMw,
			pos: { x: f.posX, y: f.posY },
			map: xy(f.mapX, f.mapY),
			href: `/factories/${f.id}`
		})),
		...power.map((p): Entity => {
			const r = computePowerPlant(p);
			const inputs = r.chain ? named(r.chain.raw) : [{ item: itemName(r.fuel), rate: r.fuelRate }];
			return {
				kind: 'power',
				id: p.id,
				name: p.name,
				status: null,
				summary: `${p.generators} × ${GENERATORS[p.kind].name}`,
				location: p.location,
				inputs: ports([...inputs, { item: 'Water', rate: r.water }]),
				outputs: [],
				powerMw: r.powerMw,
				usesMw: r.consumptionMw,
				pos: xy(p.posX, p.posY),
				map: xy(p.mapX, p.mapY),
				href: `/power/${p.id}`
			};
		}),
		...plants.map((p): Entity => {
			const r = nuclear.get(p.id)!;
			const waste = r.waste ? r.waste.produced - r.waste.recycled : 0;
			return {
				kind: 'nuclear',
				id: p.id,
				name: p.name,
				status: null,
				summary: `${p.reactors} × ${p.fuel} reactor`,
				location: p.location,
				inputs: ports([...named(r.chain.raw), { item: 'Water', rate: r.water }]),
				outputs: r.waste ? ports([{ item: itemName(r.waste.item), rate: waste }]) : [],
				powerMw: r.powerMw,
				usesMw: r.consumptionMw,
				pos: xy(p.posX, p.posY),
				map: xy(p.mapX, p.mapY),
				href: `/nuclear/${p.id}`
			};
		})
	];
	return { entities, connections: world.connections };
}

/** Remove supply lines and extractor links of a deleted entity. */
export async function unlinkEntity(id: string) {
	await db.delete(connection).where(or(eq(connection.sourceId, id), eq(connection.targetId, id)));
	await db.delete(claimFactory).where(eq(claimFactory.factoryId, id));
}
