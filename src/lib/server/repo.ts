import { asc, eq } from 'drizzle-orm';
import { MAP_SETTINGS, parsePoints, type MapSettings } from '#lib/rail.ts';
import { db } from './db';
import * as t from './db/schema';

export async function loadWorld() {
	const [factories, links, items, connections] = await Promise.all([
		db.select().from(t.factory).orderBy(asc(t.factory.name)),
		db.select().from(t.factoryLink),
		db.select().from(t.factoryItem).orderBy(asc(t.factoryItem.item)),
		db.select().from(t.connection)
	]);
	return {
		factories: factories.map((f) => ({
			...f,
			createdAt: f.createdAt.getTime(),
			links: links.filter((l) => l.factoryId === f.id),
			inputs: items.filter((i) => i.factoryId === f.id && i.direction === 'in'),
			outputs: items.filter((i) => i.factoryId === f.id && i.direction === 'out')
		})),
		connections
	};
}

export type World = Awaited<ReturnType<typeof loadWorld>>;
export type WorldFactory = World['factories'][number];

/** The one nuclear plant (the oldest row), or null before it is set up. */
export async function loadNuclear() {
	const [p] = await db
		.select()
		.from(t.nuclearPlant)
		.orderBy(asc(t.nuclearPlant.createdAt))
		.limit(1);
	return p ? { ...p, createdAt: p.createdAt.getTime() } : null;
}

export type Plant = NonNullable<Awaited<ReturnType<typeof loadNuclear>>>;

/* Form helpers */

export function str(fd: FormData, key: string, fallback = ''): string {
	const v = fd.get(key);
	return typeof v === 'string' ? v.trim() : fallback;
}

export function num(fd: FormData, key: string, fallback = 0): number {
	const n = Number(str(fd, key));
	return Number.isFinite(n) && str(fd, key) !== '' ? n : fallback;
}

export function oneOf<T extends string>(value: string, options: readonly T[], fallback: T): T {
	return (options as readonly string[]).includes(value) ? (value as T) : fallback;
}

/* App settings (key/value JSON) */

export function getSetting<T>(key: string, fallback: T): T {
	const row = db.select().from(t.appSetting).where(eq(t.appSetting.key, key)).get();
	if (!row) return fallback;
	try {
		return { ...fallback, ...JSON.parse(row.value) } as T;
	} catch {
		return fallback;
	}
}

export function setSetting(key: string, value: unknown) {
	const json = JSON.stringify(value);
	db.insert(t.appSetting)
		.values({ key, value: json })
		.onConflictDoUpdate({ target: t.appSetting.key, set: { value: json } })
		.run();
}

/* Map and trains */

export const mapSettings = () => getSetting<MapSettings>('map', MAP_SETTINGS);

export async function loadMapData() {
	const [claims, feeds, stations, lines, stops, ports, cargo, tracks] = await Promise.all([
		db.select().from(t.nodeClaim),
		db.select().from(t.claimFactory),
		db.select().from(t.trainStation).orderBy(asc(t.trainStation.name)),
		db.select().from(t.trainLine).orderBy(asc(t.trainLine.name)),
		db.select().from(t.trainStop).orderBy(asc(t.trainStop.position)),
		db.select().from(t.dronePort).orderBy(asc(t.dronePort.name)),
		db.select().from(t.trainCargo).orderBy(asc(t.trainCargo.item)),
		db.select().from(t.railTrack).orderBy(asc(t.railTrack.createdAt))
	]);
	return {
		claims: claims.map((c) => ({
			...c,
			createdAt: c.createdAt.getTime(),
			factoryIds: feeds.filter((f) => f.claimId === c.id).map((f) => f.factoryId)
		})),
		stations: stations.map((s) => ({ ...s, createdAt: s.createdAt.getTime() })),
		ports: ports.map((p) => ({ ...p, createdAt: p.createdAt.getTime() })),
		tracks: tracks
			.map((r) => ({ id: r.id, points: parsePoints(r.points) }))
			.filter((r) => r.points.length > 1),
		lines: lines.map((l) => ({
			...l,
			createdAt: l.createdAt.getTime(),
			stops: stops
				.filter((s) => s.lineId === l.id)
				.map((s) => ({ ...s, cargo: cargo.filter((c) => c.stopId === s.id) }))
		}))
	};
}

/* Fuel, coal and biomass power */

export async function loadPowerPlants() {
	const rows = await db.select().from(t.powerPlant).orderBy(asc(t.powerPlant.name));
	return rows.map((p) => ({ ...p, createdAt: p.createdAt.getTime() }));
}

/** Unlocked alternate recipe ids. */
export async function loadUnlocked(): Promise<string[]> {
	return (await db.select().from(t.unlockedRecipe)).map((r) => r.recipeId);
}
