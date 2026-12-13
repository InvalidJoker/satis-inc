# Satis Inc

Satisfactory world manager. SvelteKit 3 (Svelte 5 runes), TypeScript, Drizzle + SQLite (`better-sqlite3`), Svelte Flow.

## Commands

- `pnpm dev` - dev server (http://localhost:5173)
- `pnpm check` - must report 0 errors and 0 warnings
- `pnpm build` then `pnpm start` - production (`PORT`, default 3000)
- `pnpm db:generate` - migration after changing `src/lib/server/db/schema.ts` (applied on startup)

## Conventions

- No `$lib` alias: import with `#lib/...` including the extension (`#lib/data/items.ts`).
- `Handle` comes from `@sveltejs/kit/hooks`, `SubmitFunction` from `$app/forms`.
- drizzle-orm 0.45 has no `node-sqlite` driver; use `better-sqlite3`.
- Shared enums go in `src/lib/domain.ts`; client code never imports `src/lib/server`.
- Mutations are form actions. UI tokens and shared classes are in `src/app.css`.
- Keep comments short.

## Entities

Factories, power plants and nuclear plants are entities (`src/lib/entities.ts`), loaded with their inputs, outputs and power by `src/lib/server/entities.ts` in the root layout. The graph, the map and the shared inspector (`Inspector.svelte`, opened with `inspect(id)`) all use them. Supply lines and extractor links point to any entity id without foreign keys; call `unlinkEntity` when deleting one. `/world` lists and creates them; each kind keeps its editor page (`/factories/[id]`, `/power/[id]`, `/nuclear`). There is one nuclear plant (created on first visit): uranium reactors are set, plutonium and ficsonium reactors follow from the waste modes (`computePlant`). Ctrl/⌘K search is `Search.svelte`. Train supply lines can name a train line (`connection.line_id`). Train cargo per stop (`train_cargo`) is picked from the station's factory outputs or inputs; `train-calc.ts` checks it against the line's cars. Drone ports (`/drones`, placed on the map) each have one drone flying to one destination port; drone supply lines name the home port (`connection.drone_id`). Both columns were added with ADD COLUMN, so they have no ON DELETE: unlink before deleting.

## Live updates

SSE on `/live` (`src/lib/server/live.ts`). `src/hooks.server.ts` broadcasts after every successful non-GET request; clients call `invalidateAll()`. Edit forms with local drafts must only reset when their own record changes.

## Game data

- Nuclear: `src/lib/data/nuclear.ts` (verify against satisfactory.wiki.gg before changing).
- Calculations are pure functions: `nuclear-calc.ts`, `power-calc.ts`, `factory-calc.ts`, `production/solver.ts`, `production/plan.ts`.
- Alternates: unlocked ones are ticked on `/settings` (`unlocked_recipe`); `pickRecipes` uses, per item, the one needing the fewest raw resources. Plants don't pick recipes.
- Recipes: `src/lib/data/game/recipes.json` (greeny/SatisfactoryTools, via `scripts/trim-game-data.py`). Nodes: `nodes.json` (rockfactory/satisfactory-logistics). Never use SCIM (satisfactory-calculator.com) data or tiles.
- Icons load from satisfactory.wiki.gg at runtime; the world map is proxied by `/map/world.webp`. Never bundle them. Map coordinates are Unreal cm (`src/lib/map.ts`).

## Planned

- Issue tracking for factory build work
- Live game data via the Ficsit Remote Monitoring mod
