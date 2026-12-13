import { loadPlants, loadWorld } from '#lib/server/repo.ts';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = async () => {
	const [world, plants] = await Promise.all([loadWorld(), loadPlants()]);
	return { ...world, plants };
};
