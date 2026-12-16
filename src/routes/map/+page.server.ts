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
	dronePort,
	railTrack
} from '#lib/server/db/schema.ts';
import { loadMapData, mapSettings, num, oneOf, str } from '#lib/server/repo.ts';
import { joinEnds, parsePoints, trackWidthCm, type Pt } from '#lib/rail.ts';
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
	const { lines, tracks } = await loadMapData();
	return { lines, tracks, settings: mapSettings() };
};

const TABLES = { factory, power: powerPlant, nuclear: nuclearPlant };

/** A number, or null for an empty or invalid value. */
const coord = (fd: FormData, key: string) => {
	const v = str(fd, key);
	const n = Number(v);
	return v !== '' && Number.isFinite(n) ? n : null;
};

/** Points from a JSON form field, rounded to whole cm. */
const points = (fd: FormData) =>
	parsePoints(str(fd, 'points')).map(([x, y]) => [Math.round(x), Math.round(y)] as Pt);

/** Vertices of other tracks this close move along with a dragged one. */
const SAME_CM = 1;

/** Save joins between track ends that lie within a track width of each other. */
async function rejoin() {
	const rows = (await db.select().from(railTrack)).map((r) => ({
		...r,
		points: parsePoints(r.points)
	}));
	const joined = joinEnds(rows, trackWidthCm(mapSettings()));
	for (const [i, t] of joined.entries())
		if (JSON.stringify(t.points) !== JSON.stringify(rows[i].points))
			await db
				.update(railTrack)
				.set({ points: JSON.stringify(t.points) })
				.where(eq(railTrack.id, t.id));
}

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
	},

	addTrack: async ({ request }) => {
		const pts = points(await request.formData());
		if (pts.length < 2) return fail(400, { error: 'A track needs at least two points' });
		await db.insert(railTrack).values({ points: JSON.stringify(pts) });
		await rejoin();
	},

	updateTrack: async ({ request }) => {
		const fd = await request.formData();
		const pts = points(fd);
		if (pts.length < 2) return fail(400, { error: 'A track needs at least two points' });
		await db
			.update(railTrack)
			.set({ points: JSON.stringify(pts) })
			.where(eq(railTrack.id, str(fd, 'id')));
		await rejoin();
	},

	/** Move a vertex in every track that shares it, so joins stay joined. */
	moveVertex: async ({ request }) => {
		const fd = await request.formData();
		const from: Pt = [num(fd, 'fromX'), num(fd, 'fromY')];
		const to: Pt = [Math.round(num(fd, 'x')), Math.round(num(fd, 'y'))];
		for (const t of await db.select().from(railTrack)) {
			const pts = parsePoints(t.points);
			let moved = false;
			const next = pts.map((p) => {
				if (Math.hypot(p[0] - from[0], p[1] - from[1]) > SAME_CM) return p;
				moved = true;
				return to;
			});
			if (moved)
				await db
					.update(railTrack)
					.set({ points: JSON.stringify(next) })
					.where(eq(railTrack.id, t.id));
		}
		await rejoin();
	},

	deleteTrack: async ({ request }) => {
		const fd = await request.formData();
		await db.delete(railTrack).where(eq(railTrack.id, str(fd, 'id')));
	},

	/** Set or clear (no points) an entity's outline; places it at the centre if not placed. */
	footprint: async ({ request }) => {
		const fd = await request.formData();
		const table = TABLES[oneOf(str(fd, 'kind'), ENTITY_KINDS, 'factory')];
		const id = str(fd, 'id');
		const pts = points(fd);
		if (pts.length && pts.length < 3) return fail(400, { error: 'An outline needs three points' });
		const [row] = await db.select({ mapX: table.mapX }).from(table).where(eq(table.id, id));
		if (!row) return fail(404, { error: 'Not found' });
		const centre =
			pts.length && row.mapX === null
				? {
						mapX: pts.reduce((t, p) => t + p[0], 0) / pts.length,
						mapY: pts.reduce((t, p) => t + p[1], 0) / pts.length
					}
				: {};
		await db
			.update(table)
			.set({ footprint: pts.length ? JSON.stringify(pts) : null, ...centre })
			.where(eq(table.id, id));
	},

	/** Put back tracks, outlines and positions captured by the map's undo history. */
	restore: async ({ request }) => {
		let changes: { key: string; value: string | null }[];
		try {
			changes = JSON.parse(str(await request.formData(), 'changes'));
			if (!Array.isArray(changes)) throw new Error();
		} catch {
			return fail(400, { error: 'Invalid changes' });
		}
		for (const { key, value } of changes) {
			const [type, id] = [key.slice(0, 1), key.slice(2)];
			if (type === 't') {
				const pts = parsePoints(value);
				if (pts.length < 2) await db.delete(railTrack).where(eq(railTrack.id, id));
				else
					await db
						.insert(railTrack)
						.values({ id, points: JSON.stringify(pts) })
						.onConflictDoUpdate({ target: railTrack.id, set: { points: JSON.stringify(pts) } });
				continue;
			}
			if (value === null) continue;
			const v = JSON.parse(value);
			if (type === 'e') {
				const table = TABLES[oneOf(String(v.kind), ENTITY_KINDS, 'factory')];
				const pts = parsePoints(JSON.stringify(v.footprint));
				await db
					.update(table)
					.set({
						mapX: v.map?.x ?? null,
						mapY: v.map?.y ?? null,
						footprint: pts.length > 2 ? JSON.stringify(pts) : null
					})
					.where(eq(table.id, id));
			} else if (type === 's' || type === 'p') {
				const table = type === 's' ? trainStation : dronePort;
				if (Number.isFinite(v.x) && Number.isFinite(v.y))
					await db.update(table).set({ x: v.x, y: v.y }).where(eq(table.id, id));
			}
		}
	}
};
