# Satis Inc

Satisfactory world manager built with SvelteKit 3, Drizzle (SQLite) and Svelte Flow.

- **Factories**: plan factories, their inputs and outputs, power draw and calculator share links.
- **Logistics graph**: link factories with supply lines (item, rate, transport) and spot under-supplied inputs.
- **Nuclear**: plan uranium, plutonium and ficsonium plants with fuel chains, waste recycling, reserved waste and storage fill times.

- **Live sync**: every open browser updates automatically over a WebSocket (`/ws`).

## Development

```bash
pnpm install
pnpm dev
```

For production: `pnpm build`, then `pnpm start` (uses `PORT`, default 3000).

The database (`DATABASE_URL` in `.env`) is migrated on startup. After changing `src/lib/server/db/schema.ts`, run `pnpm db:generate`.

Nuclear game data lives in `src/lib/data/nuclear.ts` (Satisfactory 1.0, checked against satisfactory.wiki.gg).
