# Universe Timeline

A universe that writes its own history. Civilizations settle its galaxies, trade, believe, fight, fall apart and return, and every event knows what caused it. Go back to any year, change one thing, and see what becomes of the rest.

[![Live demo](https://img.shields.io/badge/live%20demo-mrhakan.github.io%2Funiverse--timeline-22c55e?style=for-the-badge&logo=githubpages&logoColor=white)](https://mrhakan.github.io/universe-timeline/)
![TypeScript](https://img.shields.io/badge/typescript-3178C6?style=for-the-badge&logo=typescript&logoColor=white)
![three.js](https://img.shields.io/badge/three.js-000000?style=for-the-badge&logo=threedotjs&logoColor=white)
[![License: GPL-3.0](https://img.shields.io/badge/license-GPL--3.0-blue?style=for-the-badge)](LICENSE)

![The galaxy in the year 2790, with its history hanging beneath it](docs/galaxy.webp)

English and Türkçe. Runs entirely in the browser: no account, no server.

## What you can do

**See all of history at once.** Every star is a tile, and its past hangs beneath it, year by year, in the colour of whoever ruled it. The top of the body is the map of the present. Drag along the bands at the bottom and the map drops to that year.

**Ask why.** Choose any event and trace its causes. The thread runs through the galaxy from place to place and year to year. Below, a prophet in 2242 leads to a schism in 2443, two holy wars, and 17 systems changing hands in 2783.

![A chain of causes drawn as a thread through the body of history](docs/causes.webp)

**Ask what if.** Go back to any year, choose a civilization or a star, and intervene: grant a golden age, end a ruler, stir a rebellion, make a star flare. History splits there. Both timelines are kept, and you can compare them at any year.

![Two timelines side by side after one ruler died early](docs/whatif.webp)

**Read it as a wall chart.** Each band is a civilization, and its width is its share of all power, in the spirit of the wall charts of world history from the 1930s. Names stretch to fill the band they are printed on. Download it as an image.

![The wall chart, with events written into the bands](docs/chart.webp)

**Share it.** A history is a seed plus a list of what you did to it, so a link holds all of it. Whoever opens the link sees the same galaxy, down to the last ruler.

**Fall into it.** Scroll towards a star and you end up inside its system. There are worlds of lava, rock, sand, water, forest, ice and gas, each with its own size, colours, moons and rings. How far their people have come shows on the ground and above it: an outpost is a few huts and a satellite, a developed world has cities and docks, and the greatest are a single city from pole to pole with a ring around it. Every people builds in its own way, with one of twelve kinds of architecture and its own satellites, stations and ships. Wars, ruins, plagues of machines and great works can all be seen from orbit.

![A city world inside a ring habitat](docs/planet.webp)

![A star system with its settled worlds](docs/system.webp)

**Stand back from it.** Scroll away and the galaxy becomes one of thirteen: spirals, barred spirals, rings, ellipticals and irregular clouds. Each lives its own history in the same years. Enter any of them, and change it too.

![Thirteen galaxies in the year 2790](docs/universe.webp)

**Get to know them.** Freighters run between trading partners, fleets face each other along a front, and every capital flies its flag. Each civilization has a people with its own habits, each ruler a record and sometimes a name earned by it, each war a course you can follow year by year, and each faith something it teaches.

There are also views for faith, wealth and unrest, a chronicle you can filter and copy as text, dossiers for every civilization and star, a camera that follows events, and saving to a file.

### Keys

| Key | |
| --- | --- |
| Space | Play or pause |
| ← → | Ten years back or forward, with Shift one year |
| 1 – 4 | 1, 5, 25 or 100 years a second |
| M | Map or core |
| U | Universe, and back |
| Enter | Enter the system of the chosen star |
| Esc | Close, or one step back out |
| F | Follow events |

## How the simulation works

- **States wear out.** A new state starts with a full measure of shared purpose, which size, comfort and time wear down. When it runs low, rulers die without accepted heirs, provinces break away, and great powers shatter into heirs that all claim the whole. This keeps history moving: over a thousand years the galaxy never freezes into one empire.
- **People remember.** A conquered world keeps feeling that it belongs to its old state for decades. If that state is gone, it may return under the same name.
- **Everything has a cause.** Wars, collapses, golden ages and faiths carry links to the events that brought them about.
- **The dice do not depend on order.** Each chance is a function of the seed, the moment and who it concerns, not of a shared sequence. Changing one thing does not reshuffle the luck of everything else, so when two timelines differ, they differ because of causes.
- **A universe is one seed.** The other galaxies use the same seed with a number behind it, such as `SOL-2200~3`, so each can be linked to by itself. They are only simulated while you look at the universe.
- **Details never change the story.** Planets, cities, peoples, flags and reigns are worked out from the recorded history and feed nothing back. A test pins the published histories, so shared links keep telling the same story.
- **It is exact.** The simulation uses only arithmetic that every browser rounds the same way, so a seed always gives the same history. Any past moment can be rebuilt in about a millisecond.

Version 2 replaced the simulation, so a seed from version 1 now tells a different story. Files saved by version 1 can still be opened: the galaxy is rebuilt from their seed and settings.

## Run it locally

Needs Node.js 22 or newer.

```bash
git clone https://github.com/MrHakan/universe-timeline.git
cd universe-timeline
npm install
npm run dev
```

## Tests

```bash
npm test          # the simulation, timelines, links and texts
npm run build     # type-check and build into dist/
```

The simulation tests run whole millennia and check, among other things, that every century has several powers and enough going on, that rewinding gives exactly the recorded state, and that every event can be told in both languages. `tests/browser.mjs` then uses the built site in a real browser:

```bash
npm i --no-save playwright && npx playwright install chromium
node tests/browser.mjs
```

GitHub Actions runs all of it before each deployment to Pages.

## Project structure

| Path | Purpose |
| --- | --- |
| `src/sim/` | Galaxy, names, the simulation (`engine.ts`), and recorded timelines with rewinding and branching (`timeline.ts`), and the other galaxies (`universe.ts`, `cosmos.ts`) |
| `src/lore/` | Details read from a finished history: flags, peoples, planets, reigns, wars |
| `src/text/` | Events, eras and interface in English and Turkish |
| `src/view/` | The 3D body and map, star systems and planets (`system.ts`, `planet-shader.ts`), models of cities and craft (`cities.ts`, `craft.ts`), the universe, printed names and camera |
| `src/chart/` | The power strip and the wall chart |
| `src/ui/` | Page, panels and state |
| `tests/` | Simulation, text and browser tests |

## License

GPL-3.0. See [LICENSE](LICENSE). The typefaces, [Anybody](https://github.com/Etcetera-Type-Co/Anybody) and [Alegreya Sans](https://github.com/huertatipografica/Alegreya-Sans), are under the SIL Open Font License.
