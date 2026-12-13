import { loadEntities } from '#lib/server/entities.ts';
import { loadMapData } from '#lib/server/repo.ts';
import type { LayoutServerLoad } from './$types';

export const load: LayoutServerLoad = async () => {
	const [{ entities, connections, recipes }, map] = await Promise.all([
		loadEntities(),
		loadMapData()
	]);
	return {
		entities,
		/** item -> alternate recipe id picked from unlocked alternates. */
		recipes,
		connections,
		claims: map.claims,
		stations: map.stations,
		ports: map.ports,
		lines: map.lines.map((l) => ({ id: l.id, name: l.name, color: l.color })),
		power: {
			generated: entities.reduce((s, e) => s + e.powerMw, 0),
			consumed: entities.reduce((s, e) => s + e.usesMw, 0)
		},
		counts: {
			factories: entities.filter((e) => e.kind === 'factory').length,
			plants: entities.filter((e) => e.kind === 'nuclear').length
		}
	};
};
