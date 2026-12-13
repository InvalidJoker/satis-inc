import { asc } from 'drizzle-orm';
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

export async function loadPlants() {
	const [plants, reservations] = await Promise.all([
		db.select().from(t.nuclearPlant).orderBy(asc(t.nuclearPlant.name)),
		db.select().from(t.wasteReservation)
	]);
	return plants.map((p) => ({
		...p,
		createdAt: p.createdAt.getTime(),
		reservations: reservations.filter((r) => r.plantId === p.id)
	}));
}

export type Plant = Awaited<ReturnType<typeof loadPlants>>[number];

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
