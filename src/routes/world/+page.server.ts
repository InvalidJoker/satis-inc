import { fail, redirect } from '@sveltejs/kit';
import { FACTORY_STATUSES, FUELS, POWER_KINDS } from '#lib/domain.ts';
import { fuelFor } from '#lib/data/power.ts';
import { db } from '#lib/server/db/index.ts';
import { factory, nuclearPlant, powerPlant } from '#lib/server/db/schema.ts';
import { num, oneOf, str } from '#lib/server/repo.ts';
import type { Actions } from './$types';

export const actions: Actions = {
	factory: async ({ request }) => {
		const fd = await request.formData();
		const name = str(fd, 'name');
		if (!name) return fail(400, { error: 'Name is required' });
		const count = (await db.select({ id: factory.id }).from(factory)).length;
		const [row] = await db
			.insert(factory)
			.values({
				name,
				location: str(fd, 'location'),
				status: oneOf(str(fd, 'status'), FACTORY_STATUSES, 'planned'),
				posX: (count % 4) * 440,
				posY: Math.floor(count / 4) * 300
			})
			.returning({ id: factory.id });
		redirect(303, `/factories/${row.id}`);
	},

	power: async ({ request }) => {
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
		redirect(303, `/power/${row.id}`);
	},

	nuclear: async ({ request }) => {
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
