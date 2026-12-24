# OpenWorld

An open-source replica of Earth, built by the people in it. It starts blank and fills in as places are built.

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
| `npm run world` | Checks every place and prepares it for the site |
| `npm test` | Runs the tests |
| `npm run build` | Checks everything and builds for production |

To add somewhere to the world, see [CONTRIBUTING.md](CONTRIBUTING.md).

## How it works

- **Places.** Each built part of Earth is a folder in `world/places`: a circle up to a kilometre in radius, stored as plain JSON. Everything outside a place is blank.
- **Real time.** The sun is computed from the clock and the place's coordinates. Weather comes from Open-Meteo.
- **Shared without a server.** Traffic and people are a pure function of world time, so everyone sees the same car on the same corner at the same moment. They are simulated, not live data.

| Path | Contents |
| --- | --- |
| `src/geo` | Place format, geometry and the checks every place must pass |
| `src/sim` | Sun, weather, traffic and people |
| `src/scene` | The globe, clouds, places and you |
| `scripts` | The importer and the world builder |
| `world/places` | The world |

## Not built yet

- Seeing other visitors
- Hills, bridges and building interiors. Ground is flat for now, so steep neighbourhoods look wrong.
- Moving between neighbouring places without returning to the globe

## Where it's going

1. Uploading cities people have already made, checking them and fitting them together by their real coordinates.
1. Hills, from open elevation data. San Francisco needs them most.
1. Seeing and talking to other visitors.
1. More of San Francisco, with neighbouring places joined together.
1. An SDK: the place format, importer and checks as a package others can build on, once the format has settled.

## Licences

- Code: [AGPL-3.0-or-later](LICENSE)
- World data in `world/`: [ODbL 1.0](https://opendatacommons.org/licenses/odbl/1-0/), © OpenStreetMap contributors
- Coastlines: Natural Earth, public domain
- Weather: [Open-Meteo](https://open-meteo.com/), CC BY 4.0. Its free service is for non-commercial use.
- The OpenWorld name and logo are not covered by these licences
