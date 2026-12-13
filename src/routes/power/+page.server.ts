import { fail, redirect } from '@sveltejs/kit';
import { POWER_KINDS } from '#lib/domain.ts';
import { fuelFor } from '#lib/data/power.ts';
import { db } from '#lib/server/db/index.ts';
import { powerPlant } from '#lib/server/db/schema.ts';
import { loadPlants, loadPowerPlants, num, oneOf, str } from '#lib/server/repo.ts';
import type { Actions, PageServerLoad } from './$types';

export const load: PageServerLoad = async () => {
	const [plants, power] = await Promise.all([loadPlants(), loadPowerPlants()]);
	return { nuclear: plants, power };
};

export const actions: Actions = {
	create: async ({ request }) => {
		const fd = await request.formData();
		const name = str(fd, 'name');
		if (!name) return fail(400, { error: 'Name is required' });
		const kind = oneOf(str(fd, 'kind'), POWER_KINDS, 'fuel');
		const [row] = await db
			.insert(powerPlant)
			.values({
				name,
				kind,
				fuel: fuelFor(kind, str(fd, 'fuel')).item,
				generators: Math.max(0, Math.round(num(fd, 'generators', 1))),
				location: str(fd, 'location')
			})
			.returning({ id: powerPlant.id });
		// Fuel plants open in the planner; coal and biomass stay on the overview.
		if (kind === 'fuel') redirect(303, `/power/${row.id}`);
		return { created: true };
	}
};
