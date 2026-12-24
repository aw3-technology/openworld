/**
 * Adds what the land is covered with (grass, scrub, trees, bare ground) to a place.
 *
 *   npm run cover -- --id golden-gate [--id mission …]     or  --all
 *
 * From ESA WorldCover 2021, which reads it off satellite pictures in ten-metre squares.
 */
import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { parseArgs } from 'node:util';
import { fromUrl } from 'geotiff';
import { toLatLon } from '../src/geo/geometry.ts';
import { COVER_STEP, packCover } from '../src/geo/cover.ts';
import type { Cover, Place } from '../src/geo/types.ts';

const { values: a } = parseArgs({ options: { id: { type: 'string', multiple: true }, all: { type: 'boolean' } } });
const root = new URL('../world/places/', import.meta.url);
const ids = a.all ? readdirSync(root).filter((d) => existsSync(new URL(`${d}/place.json`, root))) : a.id ?? [];
if (!ids.length) throw new Error('Needs --id, or --all.');

/** WorldCover's classes, as the ones used here: built, grass, scrub, trees, bare, marsh. */
const CLASS: Record<number, number> = { 10: 4, 20: 3, 30: 2, 40: 2, 50: 1, 60: 5, 70: 5, 90: 6, 95: 4, 100: 2 };
const sheets = new Map<string, ReturnType<typeof fromUrl>>();

for (const id of ids) {
  const place: Place = JSON.parse(readFileSync(new URL(`${id}/place.json`, root), 'utf8'));
  const half = Math.ceil(place.radius / COVER_STEP) + 1;
  const size = half * 2 + 1;
  const at = (i: number, j: number) => toLatLon(place.center, [(i - half) * COVER_STEP, (j - half) * COVER_STEP]);
  const [south, west] = at(0, 0);
  const [north, east] = at(size - 1, size - 1);
  const [lat, lon] = [Math.floor(south / 3) * 3, Math.floor(west / 3) * 3];
  if (Math.floor(north / 3) * 3 !== lat || Math.floor(east / 3) * 3 !== lon) console.warn(`${id} crosses into another sheet, so part of it will be blank.`);
  const name = `${lat < 0 ? 'S' : 'N'}${String(Math.abs(lat)).padStart(2, '0')}${lon < 0 ? 'W' : 'E'}${String(Math.abs(lon)).padStart(3, '0')}`;
  const url = `https://esa-worldcover.s3.eu-central-1.amazonaws.com/v200/2021/map/ESA_WorldCover_10m_2021_v200_${name}_Map.tif`;
  if (!sheets.has(name)) sheets.set(name, fromUrl(url));
  const image = await (await sheets.get(name)!).getImage();
  const per = image.getWidth() / 3;
  const x = (l: number) => Math.floor((l - lon) * per);
  const y = (l: number) => Math.floor((lat + 3 - l) * per);
  const window = [x(west), y(north), x(east) + 1, y(south) + 1];
  const wide = window[2] - window[0];
  const [band] = (await image.readRasters({ window })) as unknown as [Uint8Array];
  const cells = new Uint8Array(size * size);
  for (let j = 0; j < size; j++) for (let i = 0; i < size; i++) {
    const [la, lo] = at(i, j);
    cells[j * size + i] = CLASS[band[(y(la) - window[1]) * wide + x(lo) - window[0]]] ?? 0;
  }
  const cover: Cover = { source: 'ESA WorldCover 2021, CC BY 4.0', size, cells: packCover(cells) };
  writeFileSync(new URL(`${id}/cover.json`, root), JSON.stringify(cover));
  const share = (k: number) => `${Math.round((cells.reduce((s, v) => s + (v === k ? 1 : 0), 0) / cells.length) * 100)}%`;
  console.log(`${id}: ${share(1)} built, ${share(2)} grass, ${share(3)} scrub, ${share(4)} trees, ${share(5)} bare.`);
}
