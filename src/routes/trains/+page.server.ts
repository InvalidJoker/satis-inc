import { fail } from '@sveltejs/kit';
import { and, eq, gt, lt, sql } from 'drizzle-orm';
import { db } from '#lib/server/db/index.ts';
import {
	connection,
	trainCargo,
	trainLine,
	trainStation,
	trainStop
} from '#lib/server/db/schema.ts';
import { loadMapData, loadWorld, num, oneOf, str } from '#lib/server/repo.ts';
import { TRAIN_FLOWS } from '#lib/domain.ts';
import type { Actions, PageServerLoad } from './$types';

export const load: PageServerLoad = async () => {
	const [world, map] = await Promise.all([loadWorld(), loadMapData()]);
	return {
		...map,
		factories: world.factories.map((f) => ({ id: f.id, name: f.name }))
	};
};

const color = (v: string) => (/^#[0-9a-f]{6}$/i.test(v) ? v : '#f99d3b');

export const actions: Actions = {
	addLine: async ({ request }) => {
		const fd = await request.formData();
		const name = str(fd, 'name');
		if (!name) return fail(400, { error: 'Line name is required' });
		await db.insert(trainLine).values({
			name,
			color: color(str(fd, 'color')),
			trains: Math.max(0, Math.round(num(fd, 'trains', 1)))
		});
	},

	updateLine: async ({ request }) => {
		const fd = await request.formData();
		const name = str(fd, 'name');
		if (!name) return fail(400, { error: 'Line name is required' });
		await db
			.update(trainLine)
			.set({
				name,
				color: color(str(fd, 'color')),
				trains: Math.max(0, Math.round(num(fd, 'trains', 1))),
				freightCars: Math.max(0, Math.round(num(fd, 'freightCars', 1))),
				fluidCars: Math.max(0, Math.round(num(fd, 'fluidCars'))),
				tripMinutes: num(fd, 'tripMinutes') > 0 ? num(fd, 'tripMinutes') : null,
				notes: str(fd, 'notes')
			})
			.where(eq(trainLine.id, str(fd, 'id')));
	},

	deleteLine: async ({ request }) => {
		const fd = await request.formData();
		const id = str(fd, 'id');
		// The column has no ON DELETE (SQLite ADD COLUMN), so unlink supply lines first.
		await db.update(connection).set({ lineId: null }).where(eq(connection.lineId, id));
		await db.delete(trainLine).where(eq(trainLine.id, id));
	},

	addStop: async ({ request }) => {
		const fd = await request.formData();
		const lineId = str(fd, 'lineId');
		const stationId = str(fd, 'stationId');
		if (!lineId || !stationId) return fail(400, { error: 'Pick a station' });
		const [{ max }] = await db
			.select({ max: sql<number>`coalesce(max(${trainStop.position}), -1)` })
			.from(trainStop)
			.where(eq(trainStop.lineId, lineId));
		await db.insert(trainStop).values({ lineId, stationId, position: max + 1 });
	},

	addCargo: async ({ request }) => {
		const fd = await request.formData();
		const item = str(fd, 'item');
		const rate = num(fd, 'rate');
		if (!item || rate <= 0) return fail(400, { error: 'Pick an item and a positive rate' });
		await db.insert(trainCargo).values({ stopId: str(fd, 'stopId'), item, rate });
	},

	updateCargo: async ({ request }) => {
		const fd = await request.formData();
		const rate = num(fd, 'rate');
		if (rate <= 0) return fail(400, { error: 'Rate must be positive' });
		await db
			.update(trainCargo)
			.set({ rate })
			.where(eq(trainCargo.id, str(fd, 'id')));
	},

	removeCargo: async ({ request }) => {
		const fd = await request.formData();
		await db.delete(trainCargo).where(eq(trainCargo.id, str(fd, 'id')));
	},

	moveStop: async ({ request }) => {
		const fd = await request.formData();
		const [stop] = await db
			.select()
			.from(trainStop)
			.where(eq(trainStop.id, str(fd, 'id')));
		if (!stop) return;
		const up = str(fd, 'dir') === 'up';
		const [other] = await db
			.select()
			.from(trainStop)
			.where(
				and(
					eq(trainStop.lineId, stop.lineId),
					up ? lt(trainStop.position, stop.position) : gt(trainStop.position, stop.position)
				)
			)
			.orderBy(up ? sql`${trainStop.position} desc` : trainStop.position)
			.limit(1);
		if (!other) return;
		db.transaction((tx) => {
			tx.update(trainStop).set({ position: other.position }).where(eq(trainStop.id, stop.id)).run();
			tx.update(trainStop).set({ position: stop.position }).where(eq(trainStop.id, other.id)).run();
		});
	},

	removeStop: async ({ request }) => {
		const fd = await request.formData();
		await db.delete(trainStop).where(eq(trainStop.id, str(fd, 'id')));
	},

	updateStation: async ({ request }) => {
		const fd = await request.formData();
		const name = str(fd, 'name');
		if (!name) return fail(400, { error: 'Station name is required' });
		await db
			.update(trainStation)
			.set({
				name,
				factoryId: str(fd, 'factoryId') || null,
				flow: oneOf(str(fd, 'flow'), TRAIN_FLOWS, 'in'),
				notes: str(fd, 'notes')
			})
			.where(eq(trainStation.id, str(fd, 'id')));
	},

	deleteStation: async ({ request }) => {
		const fd = await request.formData();
		await db.delete(trainStation).where(eq(trainStation.id, str(fd, 'id')));
	}
};
