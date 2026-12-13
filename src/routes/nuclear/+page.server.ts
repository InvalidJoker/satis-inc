import { fail } from '@sveltejs/kit';
import { eq } from 'drizzle-orm';
import { db } from '#lib/server/db/index.ts';
import { nuclearPlant } from '#lib/server/db/schema.ts';
import { loadNuclear, num, oneOf, str } from '#lib/server/repo.ts';
import { PLUTONIUM_WASTE, URANIUM_WASTE } from '#lib/domain.ts';
import { MAX_CLOCK } from '#lib/data/nuclear.ts';
import { sanitizeSettings } from '#lib/server/plant-settings.ts';
import type { Actions, PageServerLoad } from './$types';

/** There is one nuclear plant; it is created on first visit. */
export const load: PageServerLoad = async () => {
	let plant = await loadNuclear();
	if (!plant) {
		await db.insert(nuclearPlant).values({ name: 'Nuclear plant' });
		plant = (await loadNuclear())!;
	}
	return { plant };
};

export const actions: Actions = {
	update: async ({ request }) => {
		const fd = await request.formData();
		const name = str(fd, 'name');
		if (!name) return fail(400, { error: 'Name is required' });
		await db
			.update(nuclearPlant)
			.set({
				name,
				uraniumWaste: oneOf(str(fd, 'uraniumWaste'), URANIUM_WASTE, 'plutonium'),
				plutoniumWaste: oneOf(str(fd, 'plutoniumWaste'), PLUTONIUM_WASTE, 'ficsonium'),
				settings: sanitizeSettings(str(fd, 'settings')),
				reactors: Math.max(0, Math.round(num(fd, 'reactors'))),
				clock: Math.min(MAX_CLOCK, Math.max(1, num(fd, 'clock', 100))),
				containers: Math.max(0, Math.round(num(fd, 'containers'))),
				containerCapacity: Math.max(1, Math.round(num(fd, 'containerCapacity', 24000))),
				location: str(fd, 'location'),
				notes: str(fd, 'notes')
			})
			.where(eq(nuclearPlant.id, str(fd, 'id')));
		return { saved: true };
	}
};
