/**
 * Adds what the land is covered with (grass, scrub, trees, bare ground) to a place.
 *
 *   npm run cover -- --id golden-gate [--id mission …]     or  --all
 *   --open is for hills with hardly a tree on them, which satellites take for woods
 *
 * From ESA WorldCover 2021, which reads it off satellite pictures in ten-metre squares.
 */
import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { parseArgs } from 'node:util';
import { fromUrl } from 'geotiff';
import { toLatLon } from '../src/geo/geometry.ts';
import { COVER_STEP, packCover } from '../src/geo/cover.ts';
import type { Cover, Features, Place, Point } from '../src/geo/types.ts';

const { values: a } = parseArgs({ options: { id: { type: 'string', multiple: true }, all: { type: 'boolean' }, open: { type: 'boolean' } } });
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
  if (a.open) {
    // Dark scrub looks like woodland from space. Trees are kept where people planted them, round buildings and by the bay.
    const { buildings, roads }: Features = JSON.parse(readFileSync(new URL(`${id}/features.json`, root), 'utf8'));
    const near = (points: Point[], reach: number) => {
      const s = new Set<number>();
      const r = Math.ceil(reach / COVER_STEP);
      for (const [e, n] of points) for (let j = -r; j <= r; j++) for (let i = -r; i <= r; i++) if (Math.hypot(i, j) <= r) s.add((Math.round(n / COVER_STEP) + half + j) * size + Math.round(e / COVER_STEP) + half + i);
      return s;
    };
    const homes = buildings.map((b) => b.rings[0][0]);
    const [planted, lived] = [near(homes.filter((_, i) => i % 2), 40), near([...homes, ...roads.filter((r) => r.kind === 'major').flatMap((r) => r.points)], 30)];
    for (let j = 0; j < size; j++) for (let i = 0; i < size; i++) {
      const k = j * size + i;
      const [la, lo] = at(i, j);
      const town = la > 37.8465 && lo > -122.4985;
      if (cells[k] === 4 && !town && !planted.has(k)) cells[k] = (Math.floor(i / 3) * 7 + Math.floor(j / 3) * 13) % 5 ? 3 : 2;
      if (cells[k] === 1 && !town && !lived.has(k)) cells[k] = 2;
    }
  }
  const cover: Cover = { source: 'ESA WorldCover 2021, CC BY 4.0', size, cells: packCover(cells) };
  writeFileSync(new URL(`${id}/cover.json`, root), JSON.stringify(cover));
  const share = (k: number) => `${Math.round((cells.reduce((s, v) => s + (v === k ? 1 : 0), 0) / cells.length) * 100)}%`;
  console.log(`${id}: ${share(1)} built, ${share(2)} grass, ${share(3)} scrub, ${share(4)} trees, ${share(5)} bare.`);
}
