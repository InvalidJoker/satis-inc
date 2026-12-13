import { fail, redirect } from '@sveltejs/kit';
import { db } from '#lib/server/db/index.ts';
import { factory } from '#lib/server/db/schema.ts';
import { loadWorld, oneOf, str } from '#lib/server/repo.ts';
import { FACTORY_STATUSES } from '#lib/domain.ts';
import type { Actions, PageServerLoad } from './$types';

export const load: PageServerLoad = async () => loadWorld();

export const actions: Actions = {
	create: async ({ request }) => {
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
	}
};
