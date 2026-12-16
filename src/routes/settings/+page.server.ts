import { eq } from 'drizzle-orm';
import { RAW, RECIPES, RECIPE_BY_ID, defaultRecipe } from '#lib/data/game/index.ts';
import { FUEL_SPECS } from '#lib/data/nuclear.ts';
import { fuelFor } from '#lib/data/power.ts';
import { computePlant } from '#lib/nuclear-calc.ts';
import { neededItems, pickRecipes } from '#lib/production/recipes.ts';
import { db } from '#lib/server/db/index.ts';
import { unlockedRecipe } from '#lib/server/db/schema.ts';
import {
	loadNuclear,
	loadPowerPlants,
	loadUnlocked,
	mapSettings,
	num,
	setSetting,
	str
} from '#lib/server/repo.ts';
import type { Actions, PageServerLoad } from './$types';

export const load: PageServerLoad = async () => {
	const [plant, power, unlocked] = await Promise.all([
		loadNuclear(),
		loadPowerPlants(),
		loadUnlocked()
	]);

	// What the current plans produce: fuel rods in use and fuel plant fuels.
	const targets: string[] = [];
	if (plant) {
		for (const t of computePlant(plant).tiers) if (t.rods > 0) targets.push(FUEL_SPECS[t.fuel].rod);
	}
	for (const p of power) {
		const item = fuelFor(p.kind, p.fuel).item;
		if (p.kind === 'fuel' && !RAW.has(item)) targets.push(item);
	}

	const needed = neededItems(targets, pickRecipes(unlocked));
	const groups = [...needed]
		.map((item) => ({
			item,
			standard: defaultRecipe(item)?.name ?? null,
			alternates: RECIPES.filter((r) => r.alt && r.out[0][0] === item && r !== defaultRecipe(item))
		}))
		.filter((g) => g.alternates.length)
		.sort((a, b) => a.item.localeCompare(b.item));
	return { groups, unlocked, map: mapSettings() };
};

export const actions: Actions = {
	map: async ({ request }) => {
		const fd = await request.formData();
		setSetting('map', {
			...mapSettings(),
			trackWidth: Math.min(10, Math.max(0.1, num(fd, 'trackWidth', 1)))
		});
	},

	toggle: async ({ request }) => {
		const fd = await request.formData();
		const id = str(fd, 'id');
		if (!RECIPE_BY_ID.has(id)) return;
		if (fd.get('on')) {
			await db.insert(unlockedRecipe).values({ recipeId: id }).onConflictDoNothing();
		} else {
			await db.delete(unlockedRecipe).where(eq(unlockedRecipe.recipeId, id));
		}
	}
};
