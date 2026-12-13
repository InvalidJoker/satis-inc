import { fail } from '@sveltejs/kit';
import { eq, inArray } from 'drizzle-orm';
import { db } from '#lib/server/db/index.ts';
import { connection, factory, nuclearPlant, powerPlant } from '#lib/server/db/schema.ts';
import { num, oneOf, str } from '#lib/server/repo.ts';
import { ENTITY_KINDS, TRANSPORTS } from '#lib/domain.ts';
import type { Actions } from './$types';

const TABLES = { factory, power: powerPlant, nuclear: nuclearPlant };

export const actions: Actions = {
	move: async ({ request }) => {
		const fd = await request.formData();
		const table = TABLES[oneOf(str(fd, 'kind'), ENTITY_KINDS, 'factory')];
		await db
			.update(table)
			.set({ posX: num(fd, 'x'), posY: num(fd, 'y') })
			.where(eq(table.id, str(fd, 'id')));
	},

	connect: async ({ request }) => {
		const fd = await request.formData();
		const sourceId = str(fd, 'source');
		const targetId = str(fd, 'target');
		const item = str(fd, 'item');
		const rate = num(fd, 'rate');
		if (!sourceId || !targetId || sourceId === targetId)
			return fail(400, { error: 'Pick two different nodes' });
		if (!item || rate <= 0) return fail(400, { error: 'Item and a positive rate are required' });
		await db.insert(connection).values({
			sourceId,
			targetId,
			item,
			rate,
			transport: oneOf(str(fd, 'transport'), TRANSPORTS, 'belt')
		});
	},

	disconnect: async ({ request }) => {
		const fd = await request.formData();
		const ids = fd.getAll('id').filter((x): x is string => typeof x === 'string');
		if (ids.length) await db.delete(connection).where(inArray(connection.id, ids));
	}
};
