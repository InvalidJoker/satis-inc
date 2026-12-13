import { RECIPE_BY_ID, SLOOP_SLOTS } from '#lib/data/game/index.ts';
import { BACKUP_GENERATORS, type BackupType } from '#lib/data/nuclear.ts';
import { DEFAULT_SETTINGS, type PlantSettings } from '#lib/nuclear-calc.ts';
import { DEFAULT_CHAIN, type ChainSettings } from '#lib/production/plan.ts';

const int = (v: unknown, min: number, max: number, fallback: number) => {
	const n = Math.round(Number(v));
	return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : fallback;
};

function parse(json: string): Partial<PlantSettings> {
	try {
		const v = JSON.parse(json || '{}');
		return v && typeof v === 'object' ? v : {};
	} catch {
		return {};
	}
}

/** Recipe, somersloop and miner choices for a production chain. */
function chainFrom(raw: Partial<ChainSettings>): ChainSettings {
	const recipes: Record<string, string> = {};
	for (const [item, id] of Object.entries(raw.recipes ?? {})) {
		const r = RECIPE_BY_ID.get(String(id));
		if (r && r.out.some(([i]) => i === item)) recipes[item] = r.id;
	}
	const sloops: Record<string, number> = {};
	for (const [id, n] of Object.entries(raw.sloops ?? {})) {
		const r = RECIPE_BY_ID.get(id);
		const slots = r ? (SLOOP_SLOTS[r.machine] ?? 0) : 0;
		const v = int(n, 0, slots, 0);
		if (v > 0) sloops[id] = v;
	}
	const d = DEFAULT_CHAIN;
	return {
		recipes,
		sloops,
		miner: (['miner-mk1', 'miner-mk2', 'miner-mk3'] as const).includes(raw.miner as never)
			? (raw.miner as ChainSettings['miner'])
			: d.miner,
		minerClock: int(raw.minerClock, 1, 250, d.minerClock)
	};
}

/** Parse and clamp chain settings JSON from a form (fuel power plants). */
export function sanitizeChain(json: string): string {
	return JSON.stringify(chainFrom(parse(json)));
}

/** Parse and clamp nuclear plant settings JSON from a form; unknown keys and ids are dropped. */
export function sanitizeSettings(json: string): string {
	const raw = parse(json);
	const backup = (Array.isArray(raw.backup) ? raw.backup : [])
		.filter((b) => b && b.type in BACKUP_GENERATORS)
		.map((b) => ({ type: b.type as BackupType, count: int(b.count, 0, 1000, 0) }))
		.filter((b) => b.count > 0);
	const d = DEFAULT_SETTINGS;
	const settings: PlantSettings = {
		...chainFrom(raw),
		backup,
		internalFuel: int(raw.internalFuel, 0, 10000, d.internalFuel),
		internalWaste: int(raw.internalWaste, 0, 100000, d.internalWaste),
		rodContainers: int(raw.rodContainers, 0, 1000, d.rodContainers),
		waterBuffers: int(raw.waterBuffers, 0, 1000, d.waterBuffers),
		powerStorages: int(raw.powerStorages, 0, 10000, d.powerStorages),
		targetMinutes: int(raw.targetMinutes, 1, 100000, d.targetMinutes)
	};
	return JSON.stringify(settings);
}
