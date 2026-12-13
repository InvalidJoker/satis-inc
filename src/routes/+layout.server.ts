import { loadPlants, loadPowerPlants, loadWorld } from '#lib/server/repo.ts';
import { computePowerPlant } from '#lib/power-calc.ts';
import { computePlants } from '#lib/nuclear-calc.ts';
import type { LayoutServerLoad } from './$types';

export const load: LayoutServerLoad = async () => {
	const [world, plants, power] = await Promise.all([loadWorld(), loadPlants(), loadPowerPlants()]);
	const results = computePlants(plants);
	let generated = 0;
	let plantUse = 0;
	for (const r of results.values()) {
		generated += r.powerMw;
		plantUse += r.consumptionMw;
	}
	for (const p of power) {
		const r = computePowerPlant(p);
		generated += r.powerMw;
		plantUse += r.consumptionMw;
	}
	const factoryUse = world.factories.reduce((s, f) => s + f.powerMw, 0);
	return {
		power: { generated, consumed: factoryUse + plantUse },
		counts: { factories: world.factories.length, plants: plants.length }
	};
};
