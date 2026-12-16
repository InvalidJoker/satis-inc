import { eq, or } from 'drizzle-orm';
import { itemName } from '#lib/data/game/index.ts';
import { GENERATORS } from '#lib/data/power.ts';
import { ports, type Entity } from '#lib/entities.ts';
import { computePlant } from '#lib/nuclear-calc.ts';
import { computePowerPlant } from '#lib/power-calc.ts';
import { parsePoints } from '#lib/rail.ts';
import { db } from './db';
import { claimFactory, connection } from './db/schema';
import { pickRecipes } from '#lib/production/recipes.ts';
import { loadNuclear, loadPowerPlants, loadUnlocked, loadWorld } from './repo';

const xy = (x: number | null, y: number | null) => (x === null || y === null ? null : { x, y });
const named = (raw: Record<string, number>) =>
	Object.entries(raw).map(([item, rate]) => ({ item: itemName(item), rate }));

/** Factories and plants with their inputs, outputs and power, plus all supply lines. */
export async function loadEntities() {
	const [world, plant, power, unlocked] = await Promise.all([
		loadWorld(),
		loadNuclear(),
		loadPowerPlants(),
		loadUnlocked()
	]);
	const recipes = pickRecipes(unlocked);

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
			footprint: parsePoints(f.footprint),
			href: `/factories/${f.id}`
		})),
		...power.map((p): Entity => {
			const r = computePowerPlant(p, recipes);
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
				footprint: parsePoints(p.footprint),
				href: `/power/${p.id}`
			};
		}),
		...[plant]
			.filter((p) => p !== null)
			.map((p): Entity => {
				const r = computePlant(p, recipes);
				const built = r.tiers.filter((t) => t.built > 0);
				return {
					kind: 'nuclear',
					id: p.id,
					name: p.name,
					status: null,
					summary: built.length
						? `${built.map((t) => `${t.built} ${t.fuel}`).join(' · ')} reactors`
						: 'No reactors',
					location: p.location,
					inputs: ports([...named(r.chain.raw), { item: 'Water', rate: r.water }]),
					outputs: r.stored ? [{ item: itemName(r.stored.item), rate: r.stored.rate }] : [],
					powerMw: r.powerMw,
					usesMw: r.consumptionMw,
					pos: xy(p.posX, p.posY),
					map: xy(p.mapX, p.mapY),
					footprint: parsePoints(p.footprint),
					href: '/nuclear'
				};
			})
	];
	return { entities, connections: world.connections, recipes };
}

/** Remove supply lines and extractor links of a deleted entity. */
export async function unlinkEntity(id: string) {
	await db.delete(connection).where(or(eq(connection.sourceId, id), eq(connection.targetId, id)));
	await db.delete(claimFactory).where(eq(claimFactory.factoryId, id));
}
