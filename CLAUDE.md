# Satis Inc

Satisfactory world manager: factory planner, logistics graph and nuclear power plant planner. SvelteKit 3 (Svelte 5 runes), TypeScript, Drizzle + SQLite (`better-sqlite3`), Svelte Flow (`@xyflow/svelte` 2), live sync over WebSocket (`ws`).

## Commands

- `pnpm dev` - dev server (http://localhost:5173), includes the live WebSocket
- `pnpm check` - svelte-check; must report 0 errors and 0 warnings
- `pnpm format` - prettier
- `pnpm build` then `pnpm start` - production (`server.js`, port from `PORT`, default 3000)
- `pnpm db:generate` - generate a migration after changing `src/lib/server/db/schema.ts`

## Conventions

- pnpm only. Add dependencies with `pnpm add`, never by editing `package.json`.
- Drizzle migrations are always generated with drizzle-kit, never hand-written. They are applied on startup in `src/lib/server/db/index.ts`.
- SvelteKit 3 has no `$lib` alias: import with `#lib/...` and include the file extension (`#lib/data/items.ts`, `#lib/server/db/index.ts`).
- SvelteKit 3 type locations: `Handle` comes from `@sveltejs/kit/hooks`, `SubmitFunction` from `$app/forms`.
- Use the `better-sqlite3` driver. drizzle-orm 0.45 has no `node-sqlite` driver, even though the `sv` scaffold uses it.
- Shared enums live in `src/lib/domain.ts` so client code never imports from `src/lib/server`.
- Mutations are SvelteKit form actions. The graph page calls them with `fetch` + `deserialize`.
- UI: Satisfactory-style dark theme with FICSIT orange. Tokens and shared classes (`.panel`, `.btn`, `.stat`, `.badge`, `.alert`) are in `src/app.css`.

## Live updates

- `live-server.js` (plain JS) owns the `WebSocketServer` on `/ws`. It is attached by the Vite plugin in `vite.config.ts` (dev and preview) and by `server.js` (production). The hub is stored on `globalThis[Symbol.for('satis-inc.live')]`.
- `src/hooks.server.ts` broadcasts `{ type: 'changed' }` after every successful non-GET request. Clients (`src/lib/live.svelte.ts`) then call `invalidateAll()`. New mutations need no extra wiring.
- Edit forms that keep local drafts must only reset the draft when their own record changes (see `src/routes/nuclear/[id]/+page.svelte`).

## Game data

- Nuclear recipes and constants are in `src/lib/data/nuclear.ts` (Satisfactory 1.0, checked against satisfactory.wiki.gg). Verify against the wiki before changing values.
- Calculations are pure functions: `src/lib/nuclear-calc.ts` (fuel chains, waste routing, emergency, radiation), `src/lib/power-calc.ts` (fuel, coal, biomass), `src/lib/factory-calc.ts` (item balances).
- `src/lib/production/solver.ts` resolves a full chain from raw resources for any target; `src/lib/production/plan.ts` adds extraction and belt/pipe sizing. Recipe and Somersloop choices are stored as JSON `settings` on the plant.
- Recipes, items and generators: `src/lib/data/game/recipes.json`, trimmed from greeny/SatisfactoryTools by `scripts/trim-game-data.py` (MIT). Resource nodes: `src/lib/data/game/nodes.json` from rockfactory/satisfactory-logistics (MIT). Do not use SCIM (satisfactory-calculator.com) data or map tiles: reuse is not allowed.
- Generators and fuel energy values: `src/lib/data/power.ts`. Extractors: `src/lib/data/extraction.ts`.
- Item icons load at runtime from `https://satisfactory.wiki.gg/images/thumb/<Name>.png/64px-<Name>.png` (`ItemIcon.svelte`), with a colored-dot fallback. Do not bundle them.
- Map coordinates are Unreal world units (cm); `src/lib/map.ts` converts to Leaflet `CRS.Simple`. The background is the wiki's `World_map_v1.2.webp` loaded at runtime (`WIKI_MAP_URL`, default bounds fit it); a user upload in `uploads/` (gitignored) replaces it.

## Planned

- Issue tracking for factory build work
- Server link: live data (trains, extractors, power) from a running game via the Ficsit Remote Monitoring mod. The official dedicated server API only exposes session state, not world data.
