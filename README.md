# OpenWorld

OpenWorld is an open-source 3D replica of Earth that runs in your browser, built by the people in it. Walk, drive, sail or fly through it, with real sun, weather and time. It starts blank and fills in as places are built.

[![The Transamerica Pyramid and downtown San Francisco in OpenWorld](public/shots/places/downtown-san-francisco.jpg)](https://openworld.one/place/downtown-san-francisco)

Live at [openworld.one](https://openworld.one). The first city is San Francisco.

## Run it

Needs Node 24 or later.

```sh
npm install
npm run dev
```

| Command | What it does |
| --- | --- |
| `npm run dev` | Checks the world, then serves the site locally |
| `npm run import -- …` | Builds a place from OpenStreetMap |
| `npm run details -- --id …` | Adds street furniture, shops and transit to a place |
| `npm run places -- --id …` | Adds theatres, churches, hotels and shops that have a building to themselves |
| `npm run spots -- --city …` | Adds a city’s parks, viewpoints, hilltops, beaches and public toilets to the map’s search |
| `npm run trees -- --id …` | San Francisco only: adds every city street tree with its species |
| `npm run records -- --id …` | San Francisco only: adds measured heights, build years, uses and landmarks |
| `npm run streets -- --id …` | San Francisco only: adds measured widths, lanes, kerbside parking and pavements |
| `npm run world` | Checks every place and prepares it for the site |
| `npm test` | Runs the tests |
| `npm run build` | Checks everything and builds for production |

To add somewhere to the world, see [CONTRIBUTING.md](CONTRIBUTING.md). Full documentation is at [openworld.one/docs](https://openworld.one/docs).

## How it works

- **Places.** Each built part of Earth is a folder in `world/places`: a circle up to 2.5 kilometres in radius, stored as plain JSON. Everything outside a place is blank.
- **Real ground.** Hills come from open elevation data, sampled when a place is imported. Roads, paths and buildings are laid over them.
- **Guessed surfaces.** Open maps rarely say what a wall is made of, so facades, windows, bay windows and rooftop machinery are generated.
- **Guessed interiors.** Every building can be entered. Its footprint, height and ground-floor shop are real. The rooms, stairs and lift are generated.
- **Real time.** The sun is computed from the clock and the place's coordinates, and so are the moon and stars. Weather comes from Open-Meteo.
- **Shared without a server.** Traffic and simulated people are a pure function of world time, so everyone sees the same car on the same corner at the same moment. They are simulated, not live data. Real visitors, chat and what people build go through a small API to Postgres. `npm run dev` runs its own copy in `.data`, so there's nothing to set up.

| Path | Contents |
| --- | --- |
| `src/geo` | Place format, geometry and the checks every place must pass |
| `src/sim` | Sun, weather, traffic and people |
| `src/scene` | The globe, clouds, places, interiors and you |
| `src/modules` | Things a city is made of: vehicles, people, animals, trees, shops, transit |
| `src/net` | The client for everything shared between people |
| `server`, `api`, `db` | The server for visitors, chat, missions and building, and its tables |
| `src/play` | Missions, jobs and routes. No drawing in here |
| `src/ui` | The map, phone and mission editor |
| `scripts` | The importer and the world builder |
| `world/places` | The world |

## Not built yet

- Most bridges. The Bay Bridge is placed by hand in `extras.json`: its towers and route are real, its road heights are estimates.
- Moving between neighbouring places without returning to the globe

## Where it's going

1. Uploading cities people have already made, checking them and fitting them together by their real coordinates.
1. More of San Francisco, with neighbouring places joined together.
1. An SDK: the place format, importer and checks as a package others can build on, once the format has settled.

## Licences

- Code: [AGPL-3.0-or-later](LICENSE)
- World data in `world/`, and the harbor's docks in `src/modules/south-beach.json`: [ODbL 1.0](https://opendatacommons.org/licenses/odbl/1-0/), © OpenStreetMap contributors
- Coastlines: Natural Earth, public domain
- Elevation: [Mapterhorn](https://mapterhorn.com/attribution), see `world/LICENSE.md`
- Land cover: [ESA WorldCover 2021](https://esa-worldcover.org/en), CC BY 4.0. © ESA WorldCover project 2021 / Contains modified Copernicus Sentinel data (2021) processed by ESA WorldCover consortium
- San Francisco building heights, years and uses: [Building Footprints](https://data.sf.gov/d/ynuv-fyni) and [Assessor Secured Property Tax Rolls](https://data.sf.gov/d/wv5m-vpq2), PDDL. Landmarks: [Article 10 Landmarks](https://data.sf.gov/d/rzic-39gi), City and County of San Francisco
- San Francisco street trees: [Street Tree Inventory](https://data.sf.gov/d/tkzw-k3nq), San Francisco Public Works, PDDL
- Surfaces and some props: [Poly Haven](https://polyhaven.com), CC0
- Weather: [Open-Meteo](https://open-meteo.com/), CC BY 4.0. Its free service is for non-commercial use.
- The OpenWorld name and logo are not covered by these licences
