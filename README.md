# Satis Inc

Satisfactory world manager: factories, logistics graph, power and nuclear planners, world map and trains. Open browsers stay in sync live.

```bash
pnpm install
pnpm data   # downloads game data (needs python3)
pnpm dev
```

Production: `pnpm build`, then `pnpm start` (`PORT`, default 3000).

## Credits

- Recipes and items: [greeny/SatisfactoryTools](https://github.com/greeny/SatisfactoryTools) (MIT), [`data/data1.0.json`](https://github.com/greeny/SatisfactoryTools/blob/master/data/data1.0.json)
- Resource nodes: [rockfactory/satisfactory-logistics](https://github.com/rockfactory/satisfactory-logistics) (MIT), [`src/recipes/WorldResourceNodes.json`](https://github.com/rockfactory/satisfactory-logistics/blob/main/src/recipes/WorldResourceNodes.json)
- Icons and world map load at runtime from the [Satisfactory wiki](https://satisfactory.wiki.gg). Satisfactory belongs to Coffee Stain Studios.

Game data is not committed. `pnpm data` runs `scripts/game-data.py`, which downloads both files from pinned commits and trims them into `src/lib/data/game/`.
