import { fail } from '@sveltejs/kit';
import { eq } from 'drizzle-orm';
import { FACTORY_STATUSES } from '#lib/domain.ts';
import { EXTRACTOR_BY_ID } from '#lib/data/extraction.ts';
import { NODES } from '#lib/data/game/index.ts';
import { DEFAULT_MAP, type MapSettings } from '#lib/map.ts';
import { db } from '#lib/server/db/index.ts';
import { factory, nodeClaim, trainStation } from '#lib/server/db/schema.ts';
import { deleteMapImage, saveMapImage } from '#lib/server/map-image.ts';
import {
	getSetting,
	loadMapData,
	loadWorld,
	num,
	oneOf,
	setSetting,
	str
} from '#lib/server/repo.ts';
import type { Actions, PageServerLoad } from './$types';

const nodeIds = new Set(NODES.map((n) => n.id));

export const load: PageServerLoad = async () => {
	const [world, map] = await Promise.all([loadWorld(), loadMapData()]);
	return {
		map: getSetting<MapSettings>('map', DEFAULT_MAP),
		factories: world.factories.map((f) => ({
			id: f.id,
			name: f.name,
			status: f.status,
			mapX: f.mapX,
			mapY: f.mapY,
			outputs: f.outputs.map((o) => ({ item: o.item, rate: o.rate }))
		})),
		...map
	};
};

const coord = (fd: FormData, key: string) => {
	const n = Number(str(fd, key));
	return Number.isFinite(n) ? n : null;
};

export const actions: Actions = {
	uploadImage: async ({ request }) => {
		const file = (await request.formData()).get('image');
		if (!(file instanceof File) || file.size === 0)
			return fail(400, { error: 'Choose an image file' });
		if (file.size > 80 * 1024 * 1024) return fail(400, { error: 'Image is larger than 80 MB' });
		const current = getSetting<MapSettings>('map', DEFAULT_MAP);
		let name: string;
		try {
			name = await saveMapImage(file);
		} catch (e) {
			return fail(400, { error: e instanceof Error ? e.message : 'Upload failed' });
		}
		await deleteMapImage(current.image);
		setSetting('map', { ...current, image: name });
	},

	removeImage: async () => {
		const current = getSetting<MapSettings>('map', DEFAULT_MAP);
		await deleteMapImage(current.image);
		setSetting('map', { ...current, image: null });
	},

	bounds: async ({ request }) => {
		const fd = await request.formData();
		const current = getSetting<MapSettings>('map', DEFAULT_MAP);
		const b = {
			xMin: num(fd, 'xMin', DEFAULT_MAP.bounds.xMin),
			xMax: num(fd, 'xMax', DEFAULT_MAP.bounds.xMax),
			yMin: num(fd, 'yMin', DEFAULT_MAP.bounds.yMin),
			yMax: num(fd, 'yMax', DEFAULT_MAP.bounds.yMax)
		};
		if (b.xMax <= b.xMin || b.yMax <= b.yMin)
			return fail(400, { error: 'Max must be larger than min' });
		setSetting('map', { ...current, bounds: str(fd, 'reset') ? DEFAULT_MAP.bounds : b });
	},

	claim: async ({ request }) => {
		const fd = await request.formData();
		const nodeId = str(fd, 'nodeId');
		const extractor = str(fd, 'extractor');
		if (!nodeIds.has(nodeId) || !EXTRACTOR_BY_ID.has(extractor))
			return fail(400, { error: 'Unknown node or extractor' });
		await db.insert(nodeClaim).values({
			nodeId,
			extractor,
			clock: Math.min(250, Math.max(1, num(fd, 'clock', 100))),
			status: oneOf(str(fd, 'status'), FACTORY_STATUSES, 'planned'),
			factoryId: str(fd, 'factoryId') || null,
			note: str(fd, 'note')
		});
	},

	updateClaim: async ({ request }) => {
		const fd = await request.formData();
		await db
			.update(nodeClaim)
			.set({
				clock: Math.min(250, Math.max(1, num(fd, 'clock', 100))),
				status: oneOf(str(fd, 'status'), FACTORY_STATUSES, 'planned'),
				factoryId: str(fd, 'factoryId') || null,
				note: str(fd, 'note')
			})
			.where(eq(nodeClaim.id, str(fd, 'id')));
	},

	unclaim: async ({ request }) => {
		const fd = await request.formData();
		await db.delete(nodeClaim).where(eq(nodeClaim.id, str(fd, 'id')));
	},

	placeFactory: async ({ request }) => {
		const fd = await request.formData();
		const x = coord(fd, 'x');
		const y = coord(fd, 'y');
		await db
			.update(factory)
			.set({ mapX: x, mapY: y })
			.where(eq(factory.id, str(fd, 'id')));
	},

	addStation: async ({ request }) => {
		const fd = await request.formData();
		const name = str(fd, 'name');
		const x = coord(fd, 'x');
		const y = coord(fd, 'y');
		if (!name || x === null || y === null)
			return fail(400, { error: 'Station needs a name and a position' });
		await db.insert(trainStation).values({ name, x, y, factoryId: str(fd, 'factoryId') || null });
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
	}
};
