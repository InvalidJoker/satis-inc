import {
	MACHINES,
	RAW,
	RECIPE_BY_ID,
	SLOOP_SLOTS,
	defaultRecipe,
	type GameRecipe
} from '#lib/data/game/index.ts';

export interface SolveOptions {
	/** item -> recipe id overrides (alternates). */
	recipes?: Record<string, string>;
	/** recipe id -> somersloops per machine. */
	sloops?: Record<string, number>;
	/** Items treated as supplied from outside the chain (e.g. waste from another plant). */
	external?: Set<string>;
}

export interface Step {
	recipe: GameRecipe;
	machineName: string;
	/** Crafts per minute */
	crafts: number;
	/** Fractional machines at 100% clock */
	machines: number;
	/** Whole machines to build */
	build: number;
	/** Clock speed to set on each built machine, in % */
	clock: number;
	sloops: number;
	/** Output multiplier from somersloops */
	amp: number;
	powerMw: number;
	inputs: [string, number][];
	outputs: [string, number][];
	/** Longest distance from raw resources, for ordering build lists. */
	depth: number;
}

export interface Solution {
	steps: Step[];
	raw: Record<string, number>;
	external: Record<string, number>;
	surplus: Record<string, number>;
	unresolved: string[];
	powerMw: number;
	sloopsUsed: number;
}

const EPS = 1e-9;

export function solve(targets: Record<string, number>, opts: SolveOptions = {}): Solution {
	const external = opts.external ?? new Set<string>();
	const crafts = new Map<string, number>();
	const unresolved = new Set<string>();

	const recipeFor = (item: string): GameRecipe | undefined => {
		const override = opts.recipes?.[item];
		const r = override ? RECIPE_BY_ID.get(override) : undefined;
		return r && r.out.some(([i]) => i === item) ? r : defaultRecipe(item);
	};
	const amp = (r: GameRecipe) => {
		const slots = SLOOP_SLOTS[r.machine] ?? 0;
		const s = Math.min(slots, Math.max(0, opts.sloops?.[r.id] ?? 0));
		return { s, mult: slots ? 1 + s / slots : 1, slots };
	};
	const outAmount = (r: GameRecipe, item: string) => r.out.find(([i]) => i === item)?.[1] ?? 0;

	const balance = () => {
		const net = new Map<string, number>();
		const add = (k: string, v: number) => net.set(k, (net.get(k) ?? 0) + v);
		for (const [item, rate] of Object.entries(targets)) add(item, rate);
		for (const [id, c] of crafts) {
			const r = RECIPE_BY_ID.get(id)!;
			const { mult } = amp(r);
			for (const [i, a] of r.in) add(i, c * a);
			for (const [i, a] of r.out) add(i, -c * a * mult);
		}
		return net;
	};

	// Fixed-point iteration: grow recipes for unmet demand, shrink them when byproducts cover it.
	for (let iter = 0; iter < 500; iter++) {
		const net = balance();
		let changed = false;
		for (const [item, n] of net) {
			if (RAW.has(item) || external.has(item)) continue;
			const r = recipeFor(item);
			if (!r) {
				if (n > EPS) unresolved.add(item);
				continue;
			}
			const per = outAmount(r, item) * amp(r).mult;
			const current = crafts.get(r.id) ?? 0;
			if (n > EPS) {
				crafts.set(r.id, current + n / per);
				changed = true;
			} else if (n < -EPS && current > EPS && r.out[0][0] === item) {
				crafts.set(r.id, Math.max(0, current + n / per));
				changed = true;
			}
		}
		if (!changed) break;
	}

	const net = balance();
	const raw: Record<string, number> = {};
	const ext: Record<string, number> = {};
	const surplus: Record<string, number> = {};
	for (const [item, n] of net) {
		if (n > 1e-6) {
			if (RAW.has(item)) raw[item] = n;
			else if (external.has(item)) ext[item] = n;
		} else if (n < -1e-6) surplus[item] = -n;
	}

	// Depth: how many recipe steps an item is away from raw resources.
	const producer = new Map<string, GameRecipe>();
	for (const id of crafts.keys()) {
		const r = RECIPE_BY_ID.get(id)!;
		producer.set(r.out[0][0], r);
	}
	const depthMemo = new Map<string, number>();
	const depthOf = (item: string, seen = new Set<string>()): number => {
		if (depthMemo.has(item)) return depthMemo.get(item)!;
		const r = producer.get(item);
		if (!r || seen.has(item)) return 0;
		seen.add(item);
		const d = 1 + Math.max(0, ...r.in.map(([i]) => depthOf(i, seen)));
		depthMemo.set(item, d);
		return d;
	};

	let sloopsUsed = 0;
	const steps: Step[] = [];
	for (const [id, c] of crafts) {
		if (c < 1e-7) continue;
		const r = RECIPE_BY_ID.get(id)!;
		const { s, mult, slots } = amp(r);
		const machines = c / (60 / r.time);
		const build = Math.max(1, Math.ceil(machines - 1e-6));
		const powerMult = slots ? (1 + s / slots) ** 2 : 1;
		sloopsUsed += s * build;
		steps.push({
			recipe: r,
			machineName: MACHINES[r.machine]?.name ?? r.machine,
			crafts: c,
			machines,
			build,
			clock: (machines / build) * 100,
			sloops: s,
			amp: mult,
			// Power scales with clock^1.321929 per machine (underclocked machines use less).
			powerMw: build * r.mw * (machines / build) ** 1.321929 * powerMult,
			inputs: r.in.map(([i, a]) => [i, c * a]),
			outputs: r.out.map(([i, a]) => [i, c * a * mult]),
			depth: depthOf(r.out[0][0])
		});
	}
	steps.sort((a, b) => a.depth - b.depth || a.recipe.name.localeCompare(b.recipe.name));

	return {
		steps,
		raw,
		external: ext,
		surplus,
		unresolved: [...unresolved],
		powerMw: steps.reduce((s, x) => s + x.powerMw, 0),
		sloopsUsed
	};
}
