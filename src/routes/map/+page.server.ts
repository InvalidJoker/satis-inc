import { fail } from '@sveltejs/kit';
import { eq } from 'drizzle-orm';
import { ENTITY_KINDS, FACTORY_STATUSES, PORT_FLOWS, TRAIN_FLOWS } from '#lib/domain.ts';
import { EXTRACTOR_BY_ID } from '#lib/data/extraction.ts';
import { NODES } from '#lib/data/game/index.ts';
import { db } from '#lib/server/db/index.ts';
import {
	claimFactory,
	factory,
	nodeClaim,
	nuclearPlant,
	powerPlant,
	trainStation,
	dronePort
} from '#lib/server/db/schema.ts';
import { loadMapData, num, oneOf, str } from '#lib/server/repo.ts';
import type { Actions, PageServerLoad } from './$types';

const nodeIds = new Set(NODES.map((n) => n.id));

/** Replace the factories a claim feeds. */
async function setFeeds(claimId: string, fd: FormData) {
	const ids = [...new Set(fd.getAll('factoryId').map(String).filter(Boolean))];
	await db.delete(claimFactory).where(eq(claimFactory.claimId, claimId));
	if (ids.length)
		await db.insert(claimFactory).values(ids.map((factoryId) => ({ claimId, factoryId })));
}

export const load: PageServerLoad = async () => {
	const { lines } = await loadMapData();
	return { lines };
};

const TABLES = { factory, power: powerPlant, nuclear: nuclearPlant };

/** A number, or null for an empty or invalid value. */
const coord = (fd: FormData, key: string) => {
	const v = str(fd, key);
	const n = Number(v);
	return v !== '' && Number.isFinite(n) ? n : null;
};

export const actions: Actions = {
	claim: async ({ request }) => {
		const fd = await request.formData();
		const nodeId = str(fd, 'nodeId');
		const extractor = str(fd, 'extractor');
		if (!nodeIds.has(nodeId) || !EXTRACTOR_BY_ID.has(extractor))
			return fail(400, { error: 'Unknown node or extractor' });
		const [claim] = await db
			.insert(nodeClaim)
			.values({
				nodeId,
				extractor,
				clock: Math.min(250, Math.max(1, num(fd, 'clock', 100))),
				status: oneOf(str(fd, 'status'), FACTORY_STATUSES, 'planned'),
				note: str(fd, 'note')
			})
			.returning({ id: nodeClaim.id });
		await setFeeds(claim.id, fd);
	},

	updateClaim: async ({ request }) => {
		const fd = await request.formData();
		await db
			.update(nodeClaim)
			.set({
				clock: Math.min(250, Math.max(1, num(fd, 'clock', 100))),
				status: oneOf(str(fd, 'status'), FACTORY_STATUSES, 'planned'),
				note: str(fd, 'note')
			})
			.where(eq(nodeClaim.id, str(fd, 'id')));
		await setFeeds(str(fd, 'id'), fd);
	},

	unclaim: async ({ request }) => {
		const fd = await request.formData();
		await db.delete(nodeClaim).where(eq(nodeClaim.id, str(fd, 'id')));
	},

	place: async ({ request }) => {
		const fd = await request.formData();
		const table = TABLES[oneOf(str(fd, 'kind'), ENTITY_KINDS, 'factory')];
		await db
			.update(table)
			.set({ mapX: coord(fd, 'x'), mapY: coord(fd, 'y') })
			.where(eq(table.id, str(fd, 'id')));
	},

	addStation: async ({ request }) => {
		const fd = await request.formData();
		const name = str(fd, 'name');
		const x = coord(fd, 'x');
		const y = coord(fd, 'y');
		if (!name || x === null || y === null)
			return fail(400, { error: 'Station needs a name and a position' });
		await db.insert(trainStation).values({
			name,
			x,
			y,
			factoryId: str(fd, 'factoryId') || null,
			flow: oneOf(str(fd, 'flow'), TRAIN_FLOWS, 'in')
		});
	},

	moveStation: async ({ request }) => {
		const fd = await request.formData();
		const x = coord(fd, 'x');
		const y = coord(fd, 'y');
		if (x === null || y === null) return fail(400, { error: 'Invalid position' });
		await db
			.update(trainStation)
			.set({ x, y })
			.where(eq(trainStation.id, str(fd, 'id')));
	},

	addPort: async ({ request }) => {
		const fd = await request.formData();
		const name = str(fd, 'name');
		const x = coord(fd, 'x');
		const y = coord(fd, 'y');
		if (!name || x === null || y === null)
			return fail(400, { error: 'Drone port needs a name and a position' });
		await db.insert(dronePort).values({
			name,
			x,
			y,
			entityId: str(fd, 'entityId') || null,
			flow: oneOf(str(fd, 'flow'), PORT_FLOWS, 'both')
		});
	},

	movePort: async ({ request }) => {
		const fd = await request.formData();
		const x = coord(fd, 'x');
		const y = coord(fd, 'y');
		if (x === null || y === null) return fail(400, { error: 'Invalid position' });
		await db
			.update(dronePort)
			.set({ x, y })
			.where(eq(dronePort.id, str(fd, 'id')));
	}
};
