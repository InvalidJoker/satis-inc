import { error, fail, redirect } from '@sveltejs/kit';
import { eq } from 'drizzle-orm';
import { db } from '#lib/server/db/index.ts';
import { connection, factory, factoryItem, factoryLink } from '#lib/server/db/schema.ts';
import { loadWorld, num, oneOf, str } from '#lib/server/repo.ts';
import { FACTORY_STATUSES, TRANSPORTS } from '#lib/domain.ts';
import type { Actions, PageServerLoad } from './$types';
import { unlinkEntity } from '#lib/server/entities.ts';

export const load: PageServerLoad = async ({ params }) => {
	const world = await loadWorld();
	const current = world.factories.find((f) => f.id === params.id);
	if (!current) error(404, 'Factory not found');
	return { ...world, factory: current };
};

export const actions: Actions = {
	update: async ({ request, params }) => {
		const fd = await request.formData();
		const name = str(fd, 'name');
		if (!name) return fail(400, { error: 'Name is required' });
		await db
			.update(factory)
			.set({
				name,
				location: str(fd, 'location'),
				status: oneOf(str(fd, 'status'), FACTORY_STATUSES, 'planned'),
				powerMw: Math.max(0, num(fd, 'powerMw')),
				notes: str(fd, 'notes')
			})
			.where(eq(factory.id, params.id));
		return { saved: true };
	},

	delete: async ({ params }) => {
		await db.delete(factory).where(eq(factory.id, params.id));
		await unlinkEntity(params.id);
		redirect(303, '/world?kind=factory');
	},

	addLink: async ({ request, params }) => {
		const fd = await request.formData();
		const url = str(fd, 'url');
		try {
			const u = new URL(url);
			if (!['http:', 'https:'].includes(u.protocol)) throw new Error();
		} catch {
			return fail(400, { error: 'Enter a valid http(s) link' });
		}
		await db.insert(factoryLink).values({ factoryId: params.id, url, label: str(fd, 'label') });
	},

	removeLink: async ({ request }) => {
		const fd = await request.formData();
		await db.delete(factoryLink).where(eq(factoryLink.id, str(fd, 'id')));
	},

	addItem: async ({ request, params }) => {
		const fd = await request.formData();
		const item = str(fd, 'item');
		const rate = num(fd, 'rate');
		if (!item || rate <= 0) return fail(400, { error: 'Item and a positive rate are required' });
		await db.insert(factoryItem).values({
			factoryId: params.id,
			direction: oneOf(str(fd, 'direction'), ['in', 'out'] as const, 'out'),
			item,
			rate
		});
	},

	removeItem: async ({ request }) => {
		const fd = await request.formData();
		await db.delete(factoryItem).where(eq(factoryItem.id, str(fd, 'id')));
	},

	addConnection: async ({ request, params }) => {
		const fd = await request.formData();
		const other = str(fd, 'other');
		const item = str(fd, 'item');
		const rate = num(fd, 'rate');
		if (!other || other === params.id) return fail(400, { error: 'Pick another factory' });
		if (!item || rate <= 0) return fail(400, { error: 'Item and a positive rate are required' });
		const outgoing = str(fd, 'direction') !== 'in';
		await db.insert(connection).values({
			sourceId: outgoing ? params.id : other,
			targetId: outgoing ? other : params.id,
			item,
			rate,
			transport: oneOf(str(fd, 'transport'), TRANSPORTS, 'belt')
		});
	},

	removeConnection: async ({ request }) => {
		const fd = await request.formData();
		await db.delete(connection).where(eq(connection.id, str(fd, 'id')));
	}
};
