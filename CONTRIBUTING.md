# Build a place

Pick somewhere you know. Streets, buildings, trees and hills come in together.

## 1. Import it

```sh
npm run import -- --id trafalgar-square --name "Trafalgar Square" \
  --region "London, United Kingdom" --at 51.5080,-0.1281 \
  --radius 400 --timezone Europe/London --by "Your name"
npm run dev
```

Then open `http://localhost:5173/place/trafalgar-square`. Start with a radius of 300 to 500 metres. The most allowed is 2500.

Use `--spawn east,north` (metres from the centre) and `--heading` (degrees clockwise from north) to choose where people arrive and what they see first.

## 2. Make it right

If a height, name or shape is wrong in real life, fix it on [OpenStreetMap](https://www.openstreetmap.org) and import again. That improves every map, not only this one.

For how a building looks here, add a `fixes.json` to the place's folder. It is applied on every import:

```json
{
  "way/123456": { "color": "#cfcabb", "facade": "windows" }
}
```

`facade` is `windows`, `glass` or `bands`. `spire` is how many metres at the top taper to a point. Use `null` in place of the braces to leave a building out. Click a building in the world and follow its link to find its number.

Say what's there by adding your place to `world/about.json`: a sentence or two, and the names of a few buildings worth seeing, spelled as they are on OpenStreetMap. It gives the place its own page for search engines and shared links. For a picture on shared links, add a 1200 by 630 JPEG at `public/shots/places/<id>.jpg`.

A landmark can have a page of its own too, at `openworld.one/see/<id>`. Add it to `world/landmarks.json`, with a picture at `public/shots/see/<id>.jpg` and a 640-pixel-wide copy ending in `.webp`.

## 3. Send it in

Open a pull request with the new folder in `world/places`. Automatic checks confirm that it loads and stays under 5 MB.

Only use sources that allow it. Don't copy from Google Maps, Google Earth or Street View, whose terms forbid it. By contributing you agree to license code under AGPL-3.0-or-later and world data under ODbL 1.0.
