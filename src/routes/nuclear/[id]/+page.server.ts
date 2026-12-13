import { error, fail, redirect } from '@sveltejs/kit';
import { eq } from 'drizzle-orm';
import { db } from '#lib/server/db/index.ts';
import { nuclearPlant, wasteReservation } from '#lib/server/db/schema.ts';
import { loadPlants, num, oneOf, str } from '#lib/server/repo.ts';
import { FUELS } from '#lib/domain.ts';
import { FUEL_SPECS, MAX_CLOCK } from '#lib/data/nuclear.ts';
import { sanitizeSettings } from '#lib/server/plant-settings.ts';
import type { Actions, PageServerLoad } from './$types';
import { unlinkEntity } from '#lib/server/entities.ts';

export const load: PageServerLoad = async ({ params }) => {
	const plants = await loadPlants();
	const plant = plants.find((p) => p.id === params.id);
	if (!plant) error(404, 'Plant not found');
	return { plants, plant };
};

export const actions: Actions = {
	update: async ({ request, params }) => {
		const fd = await request.formData();
		const name = str(fd, 'name');
		if (!name) return fail(400, { error: 'Name is required' });
		const fuel = oneOf(str(fd, 'fuel'), FUELS, 'uranium');

		// Waste may only go to a plant of the next fuel tier.
		let wasteTargetId: string | null = str(fd, 'wasteTargetId') || null;
		const next = FUEL_SPECS[fuel].nextTier;
		if (wasteTargetId) {
			const [target] = await db
				.select()
				.from(nuclearPlant)
				.where(eq(nuclearPlant.id, wasteTargetId));
			if (!target || target.fuel !== next || target.id === params.id) wasteTargetId = null;
		}

		await db
			.update(nuclearPlant)
			.set({
				name,
				fuel,
				wasteTargetId,
				settings: sanitizeSettings(str(fd, 'settings')),
				reactors: Math.max(0, Math.round(num(fd, 'reactors', 1))),
				clock: Math.min(MAX_CLOCK, Math.max(1, num(fd, 'clock', 100))),
				containers: Math.max(0, Math.round(num(fd, 'containers'))),
				containerCapacity: Math.max(1, Math.round(num(fd, 'containerCapacity', 24000))),
				location: str(fd, 'location'),
				notes: str(fd, 'notes')
			})
			.where(eq(nuclearPlant.id, params.id));
		return { saved: true };
	},

	delete: async ({ params }) => {
		await db
			.update(nuclearPlant)
			.set({ wasteTargetId: null })
			.where(eq(nuclearPlant.wasteTargetId, params.id));
		await db.delete(nuclearPlant).where(eq(nuclearPlant.id, params.id));
		await unlinkEntity(params.id);
		redirect(303, '/world?kind=nuclear');
	},

	addReservation: async ({ request, params }) => {
		const fd = await request.formData();
		const label = str(fd, 'label');
		const rate = num(fd, 'rate');
		if (!label || rate <= 0)
			return fail(400, { error: 'Purpose and a positive rate are required' });
		await db.insert(wasteReservation).values({ plantId: params.id, label, rate });
	},

	removeReservation: async ({ request }) => {
		const fd = await request.formData();
		await db.delete(wasteReservation).where(eq(wasteReservation.id, str(fd, 'id')));
	}
};
