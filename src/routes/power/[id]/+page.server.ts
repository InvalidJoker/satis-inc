import { error, fail, redirect } from '@sveltejs/kit';
import { eq } from 'drizzle-orm';
import { fuelFor, GENERATOR_MAX_CLOCK } from '#lib/data/power.ts';
import { db } from '#lib/server/db/index.ts';
import { powerPlant } from '#lib/server/db/schema.ts';
import { sanitizeChain } from '#lib/server/plant-settings.ts';
import { num, str } from '#lib/server/repo.ts';
import type { Actions, PageServerLoad } from './$types';
import { unlinkEntity } from '#lib/server/entities.ts';

export const load: PageServerLoad = async ({ params }) => {
	const [plant] = await db.select().from(powerPlant).where(eq(powerPlant.id, params.id));
	if (!plant) error(404, 'Power plant not found');
	return { plant: { ...plant, createdAt: plant.createdAt.getTime() } };
};

export const actions: Actions = {
	update: async ({ request, params }) => {
		const fd = await request.formData();
		const name = str(fd, 'name');
		if (!name) return fail(400, { error: 'Name is required' });
		const [plant] = await db.select().from(powerPlant).where(eq(powerPlant.id, params.id));
		if (!plant) error(404, 'Power plant not found');
		await db
			.update(powerPlant)
			.set({
				name,
				fuel: fuelFor(plant.kind, str(fd, 'fuel')).item,
				generators: Math.max(0, Math.round(num(fd, 'generators', 1))),
				clock: Math.min(GENERATOR_MAX_CLOCK, Math.max(1, num(fd, 'clock', 100))),
				location: str(fd, 'location'),
				notes: str(fd, 'notes'),
				settings: sanitizeChain(str(fd, 'settings'))
			})
			.where(eq(powerPlant.id, params.id));
		return { saved: true };
	},

	delete: async ({ params }) => {
		await db.delete(powerPlant).where(eq(powerPlant.id, params.id));
		await unlinkEntity(params.id);
		redirect(303, '/world?kind=power');
	},

	remove: async ({ params }) => {
		await db.delete(powerPlant).where(eq(powerPlant.id, params.id));
		await unlinkEntity(params.id);
	}
};
