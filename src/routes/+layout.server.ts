import { loadPlants, loadWorld } from '#lib/server/repo.ts';
import { computePlants } from '#lib/nuclear-calc.ts';
import type { LayoutServerLoad } from './$types';

export const load: LayoutServerLoad = async () => {
	const [world, plants] = await Promise.all([loadWorld(), loadPlants()]);
	const results = computePlants(plants);
	let generated = 0;
	let nuclearUse = 0;
	for (const r of results.values()) {
		generated += r.powerMw;
		nuclearUse += r.consumptionMw;
	}
	const factoryUse = world.factories.reduce((s, f) => s + f.powerMw, 0);
	return {
		power: { generated, consumed: factoryUse + nuclearUse },
		counts: { factories: world.factories.length, plants: plants.length }
	};
};
