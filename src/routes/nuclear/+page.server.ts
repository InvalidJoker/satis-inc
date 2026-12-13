import { fail, redirect } from '@sveltejs/kit';
import { db } from '#lib/server/db/index.ts';
import { nuclearPlant } from '#lib/server/db/schema.ts';
import { loadPlants, num, oneOf, str } from '#lib/server/repo.ts';
import { FUELS } from '#lib/domain.ts';
import type { Actions, PageServerLoad } from './$types';

export const load: PageServerLoad = async () => ({ plants: await loadPlants() });

export const actions: Actions = {
	create: async ({ request }) => {
		const fd = await request.formData();
		const name = str(fd, 'name');
		if (!name) return fail(400, { error: 'Name is required' });
		const [row] = await db
			.insert(nuclearPlant)
			.values({
				name,
				fuel: oneOf(str(fd, 'fuel'), FUELS, 'uranium'),
				reactors: Math.max(1, Math.round(num(fd, 'reactors', 1))),
				location: str(fd, 'location')
			})
			.returning({ id: nuclearPlant.id });
		redirect(303, `/nuclear/${row.id}`);
	}
};
