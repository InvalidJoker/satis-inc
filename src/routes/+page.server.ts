import { loadNuclear, loadWorld } from '#lib/server/repo.ts';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = async () => {
	const [world, plant] = await Promise.all([loadWorld(), loadNuclear()]);
	return { ...world, plant };
};
