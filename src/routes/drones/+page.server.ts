import { fail } from '@sveltejs/kit';
import { eq } from 'drizzle-orm';
import { DRONE_FUELS, PORT_FLOWS } from '#lib/domain.ts';
import { db } from '#lib/server/db/index.ts';
import { connection, dronePort } from '#lib/server/db/schema.ts';
import { oneOf, str } from '#lib/server/repo.ts';
import type { Actions } from './$types';

export const actions: Actions = {
	update: async ({ request }) => {
		const fd = await request.formData();
		const id = str(fd, 'id');
		const name = str(fd, 'name');
		if (!name) return fail(400, { error: 'Port name is required' });
		const target = str(fd, 'targetId');
		await db
			.update(dronePort)
			.set({
				name,
				entityId: str(fd, 'entityId') || null,
				flow: oneOf(str(fd, 'flow'), PORT_FLOWS, 'both'),
				targetId: target && target !== id ? target : null,
				fuel: oneOf(str(fd, 'fuel'), DRONE_FUELS, 'battery'),
				notes: str(fd, 'notes')
			})
			.where(eq(dronePort.id, id));
	},

	delete: async ({ request }) => {
		const id = str(await request.formData(), 'id');
		// connection.drone_id has no ON DELETE (SQLite ADD COLUMN), so unlink first.
		await db.update(connection).set({ droneId: null }).where(eq(connection.droneId, id));
		await db.update(dronePort).set({ targetId: null }).where(eq(dronePort.targetId, id));
		await db.delete(dronePort).where(eq(dronePort.id, id));
	}
};
