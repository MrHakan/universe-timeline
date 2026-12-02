# Universe Timeline Simulator

A self-running galactic civilization simulator in the browser: generate a seeded spiral galaxy, then watch empires expand, trade, ally, rebel and go to war, with a few observer interventions.

[![Live demo](https://img.shields.io/badge/live%20demo-mrhakan.github.io%2Funiverse--timeline-22c55e?style=for-the-badge&logo=githubpages&logoColor=white)](https://mrhakan.github.io/universe-timeline/)
![JavaScript](https://img.shields.io/badge/javascript-vanilla-F7DF1E?style=for-the-badge&logo=javascript&logoColor=black)
[![License: GPL-3.0](https://img.shields.io/badge/license-GPL--3.0-blue?style=for-the-badge)](LICENSE)

![Universe Timeline Simulator running in year 2251](docs/screenshot.webp)

## Features

**Universe generation**

- Seed-based spiral galaxy: 100, 180 or 260 star systems and 6, 10 or 14 starting civilizations
- Four temperaments (Calm, Balanced, Volatile, Chaos) that tune how aggressive history becomes
- The same seed and settings always produce the same universe

**Core simulation** (month by month)

- Colonization, population and economic growth, technological progress
- Diplomacy with relationship drift, alliances, trade routes, border friction and wars
- System conquest, capital relocation, rebellions and breakaway states, faction collapse
- Market crashes, epidemics and stellar disasters
- Historical eras such as the Age of Expansion, Age of Rivalry and Age of War

**Deep civilization layer** (`expansion.js`)

- Leaders with traits and succession, ideologies and state faiths
- A galactic senate with recorded resolutions, federations and espionage operations
- Megastructures (Dyson Swarm, Gate Nexus, Ring Habitat, Grand Archive, ...)
- Precursor sites and artifacts, and a late-game crisis
- Timeline replay of long-term history

**Observer console**

- Map overlays: political, economy, population and diplomacy; pan, zoom and click systems
- Live history log with filters, faction / war / alliance ledgers and statistics
- Speed controls (1x, 4x, 16x, 64x)
- Interventions: Prosperity, Technology gift, Forced peace, Diplomatic tension, Rebellion, Disaster
- Save/load in the browser (`localStorage`) and JSON export/import of the full simulation state

## Run locally

No build step and no dependencies.

```bash
git clone https://github.com/MrHakan/universe-timeline.git
cd universe-timeline
python3 -m http.server 8000
```

Open <http://localhost:8000>. Opening `index.html` directly also works.

## Tests

The simulation engine runs headless in Node.js (18+):

```bash
node tests/smoke.mjs       # 100-year run: wars, alliances, trade routes, save/restore
node tests/expansion.mjs   # 250-year run: senate, espionage, leaders, artifacts, crisis
```

CI runs both, plus a syntax check, before every GitHub Pages deployment (`.github/workflows/pages.yml`).

## Project structure

| File | Purpose |
| --- | --- |
| `engine-core.js` | Universe generation and the monthly simulation (`UTEngine`) |
| `balance.js` | Seeded balance tuning on top of the core engine |
| `expansion.js` | Deep civilization layer (leaders, senate, espionage, megastructures, crisis) |
| `app.js` | Canvas galaxy renderer and main UI |
| `expansion-ui.js`, `expansion.css` | Panels for the deep civilization layer |
| `engine.js` | Bootstrap stub; the engine itself lives in `engine-core.js` |
| `tests/` | Headless Node.js simulation tests |

## License

GPL-3.0. See [LICENSE](LICENSE).
