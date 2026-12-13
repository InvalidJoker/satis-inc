# Satis Inc

Satisfactory world manager built with SvelteKit 3, Drizzle (SQLite) and Svelte Flow.

- **Factories**: plan factories, their inputs and outputs, power draw and calculator share links.
- **Logistics graph**: link factories with supply lines (item, rate, transport) and spot under-supplied inputs.
- **Nuclear**: standalone planner for uranium, plutonium and ficsonium plants: every factory to build (recipe and Somersloop choices), extraction, emergency scenarios and backup power, belt and pipe sizing, radiation, waste recycling and storage.
- **Power**: fuel generator plants with the full refinery chain (Fuel, Turbofuel, Rocket Fuel, Ionized Fuel, Liquid Biofuel), plus fuel and water use for coal and biomass.
- **World map**: resource nodes with usage per resource, planned extractors, factories and train stations on your own map image.
- **Trains**: stations and lines with ordered stops and cargo.
- **Live sync**: every open browser updates automatically over a WebSocket (`/ws`).

## Development

```bash
pnpm install
pnpm dev
```

For production: `pnpm build`, then `pnpm start` (uses `PORT`, default 3000).

The database (`DATABASE_URL` in `.env`) is migrated on startup. After changing `src/lib/server/db/schema.ts`, run `pnpm db:generate`.

Nuclear game data lives in `src/lib/data/nuclear.ts` (Satisfactory 1.0, checked against satisfactory.wiki.gg).

## Map image

The map loads the world map from the Satisfactory wiki at runtime. You can upload your own image on the map page instead; it is stored in `uploads/` and never committed.

## Credits

- Recipes, items and generator data: [greeny/SatisfactoryTools](https://github.com/greeny/SatisfactoryTools) `data1.0.json` (MIT, see `src/lib/data/game/LICENSE-recipes.txt`).
- Resource nodes: [rockfactory/satisfactory-logistics](https://github.com/rockfactory/satisfactory-logistics) (MIT, see `src/lib/data/game/LICENSE-nodes.txt`).
- Item icons and the world map are loaded at runtime from the [Satisfactory wiki](https://satisfactory.wiki.gg) and are not bundled. Satisfactory and its assets belong to Coffee Stain Studios.
