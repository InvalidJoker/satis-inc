/** Recipe choice from unlocked alternates. */
import {
	RAW,
	RECIPES,
	RECIPE_BY_ID,
	defaultRecipe,
	type GameRecipe
} from '#lib/data/game/index.ts';

const WATER = 'Desc_Water_C';
/** Raw units per item; water counts as free. */
const weight = (item: string) => (item === WATER ? 0 : 1);

/** Standard recipe plus unlocked alternates whose main output is the item. */
function candidates(item: string, unlocked: Set<string>): GameRecipe[] {
	const def = defaultRecipe(item);
	const alts = RECIPES.filter((r) => r.alt && r.out[0][0] === item && unlocked.has(r.id));
	return [...(def ? [def] : []), ...alts.filter((r) => r !== def)];
}

/**
 * For each item, the recipe that needs the fewest raw resources per item, among the standard
 * recipe and unlocked alternates. Returns only items where an alternate wins.
 */
export function pickRecipes(unlocked: Iterable<string>): Record<string, string> {
	const set = new Set(unlocked);
	const items = new Set(RECIPES.map((r) => r.out[0][0]));
	const cost = new Map<string, number>();
	const costOf = (item: string) => (RAW.has(item) ? weight(item) : (cost.get(item) ?? Infinity));
	const recipeCost = (r: GameRecipe) =>
		r.in.reduce((t, [i, n]) => t + costOf(i) * n, 0) / r.out[0][1];
	const pick = new Map<string, GameRecipe>();

	// Relax until stable; loops through packaging or alternates converge or stay infinite.
	for (let round = 0; round < 50; round++) {
		let changed = false;
		for (const item of items) {
			if (RAW.has(item)) continue;
			let best: GameRecipe | undefined;
			let bestCost = Infinity;
			for (const r of candidates(item, set)) {
				const c = recipeCost(r);
				// Ties keep the standard recipe (it comes first).
				if (c < bestCost - 1e-9) [best, bestCost] = [r, c];
			}
			if (best && bestCost < (cost.get(item) ?? Infinity) - 1e-9) {
				cost.set(item, bestCost);
				pick.set(item, best);
				changed = true;
			}
		}
		if (!changed) break;
	}

	const out: Record<string, string> = {};
	for (const [item, r] of pick) if (r.alt) out[item] = r.id;
	return out;
}

/** Items the chains for these targets use, with the picked recipes. */
export function neededItems(targets: string[], picks: Record<string, string>): Set<string> {
	const seen = new Set<string>();
	const queue = [...targets];
	while (queue.length) {
		const item = queue.pop()!;
		if (seen.has(item) || RAW.has(item)) continue;
		seen.add(item);
		const r = RECIPE_BY_ID.get(picks[item]) ?? defaultRecipe(item);
		for (const [i] of r?.in ?? []) queue.push(i);
	}
	return seen;
}
