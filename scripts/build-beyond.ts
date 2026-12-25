/**
 * Draws a whole city small enough to see at once: the streets as one picture, every
 * building as a box, and the hills around it. Each district shows it past its own edge.
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { gzipSync } from 'node:zlib';
import sharp, { type OverlayOptions } from 'sharp';
import { BARE, COVER_STEP, GRASS, LandCover, MAP_COVER, MARSH, SCRUB, WOOD } from '../src/geo/cover.ts';
import { signedArea, toLocal } from '../src/geo/geometry.ts';
import { groundAt } from '../src/geo/terrain.ts';
import { withPlaces } from '../src/geo/venues.ts';
import { cityRoads } from './build-roads.ts';
import { addRecords } from '../src/geo/records.ts';
import type { Beyond, Bridge, Cover, Features, Details, Place, Point, Shop, Terrain } from '../src/geo/types.ts';
import type { CityList } from '../src/play/city-streets.ts';
import { BY_HAND } from '../src/modules/tower-ids.ts';
import { colorOf } from '../src/scene/look.ts';

interface CityFile {
  name: string;
  start: string;
  /** Measured in metres from the centre of `around`. */
  bridges?: Bridge[];
  /** Where to stand for each famous spot, and what to face, by latitude and longitude. */
  sights?: { name: string; at: Point; face: Point; up?: number }[];
  around: { center: [number, number] };
}
const TILE = 700;
const STEP = 50;
/** Metres to a pixel of the ground picture. */
const PIXEL = 8;

export async function buildBeyond(id: string, places: Place[], from: URL, to: URL) {
  const dir = new URL('cities/', from);
  const city: CityFile = JSON.parse(readFileSync(new URL(`${id}.json`, dir), 'utf8'));
  const hills = new URL(`${id}-around.json`, dir);
  const mine = places.filter((p) => p.city === city.name);
  if (!mine.length || !existsSync(hills)) return;
  const around: { step: number; west: number; south: number; wide: number; high: number; heights: number[] } = JSON.parse(readFileSync(hills, 'utf8'));
  const { center } = city.around;
  const shift = mine.map((p) => toLocal(center, ...p.center));
  const west = Math.floor(Math.min(...mine.map((p, i) => shift[i][0] - p.radius)) / STEP) * STEP;
  const south = Math.floor(Math.min(...mine.map((p, i) => shift[i][1] - p.radius)) / STEP) * STEP;
  const wide = Math.ceil((Math.max(...mine.map((p, i) => shift[i][0] + p.radius)) - west) / STEP) + 1;
  const high = Math.ceil((Math.max(...mine.map((p, i) => shift[i][1] + p.radius)) - south) / STEP) + 1;
  const [w, h] = [Math.round(((wide - 1) * STEP) / PIXEL), Math.round(((high - 1) * STEP) / PIXEL)];

  const read = <T>(p: Place, name: string): T => JSON.parse(readFileSync(new URL(`places/${p.id}/${name}.json`, from), 'utf8'));
  const layers: OverlayOptions[] = [];
  const sheets: OverlayOptions[] = [];
  const lamps: OverlayOptions[] = [];
  const terrains: Terrain[] = [];
  const seen = new Set<string>();
  const tiles = new Map<string, { size: number; data: number[] }[]>();
  for (const [k, p] of mine.entries()) {
    const f = read<Features>(p, 'features');
    const records = new URL(`places/${p.id}/records.json`, from);
    if (existsSync(records)) addRecords(f.buildings, JSON.parse(readFileSync(records, 'utf8')));
    terrains.push(read<Terrain>(p, 'terrain'));
    const [de, dn] = shift[k];
    // One picture for each district, laid over the last.
    const side = Math.ceil((p.radius * 2) / PIXEL);
    const path = (ring: Point[], close: boolean) => `M${ring.map(([e, n]) => `${((e + p.radius) / PIXEL).toFixed(1)} ${((p.radius - n) / PIXEL).toFixed(1)}`).join('L')}${close ? 'Z' : ''}`;
    const roads = (kinds: string[], color: string, least: number, thin = 1) => {
      const byWidth = new Map<number, string>();
      for (const r of f.roads) if (kinds.includes(r.kind)) {
        const width = (Math.max(least, Math.round(r.width / 2) * 2) * thin) / PIXEL;
        byWidth.set(width, (byWidth.get(width) ?? '') + path(r.points, false));
      }
      return [...byWidth].map(([width, d]) => `<path d="${d}" stroke="${color}" stroke-width="${width}" fill="none" stroke-linecap="round"/>`).join('');
    };
    const roofs = f.buildings.map((b) => path(b.rings[0], true)).join('');
    const spot = { left: Math.round((de - p.radius - west) / PIXEL), top: Math.round((south + (high - 1) * STEP - (dn + p.radius)) / PIXEL) };
    const frame = (inside: string) => sharp(Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${side}" height="${side}"><clipPath id="c"><circle cx="${side / 2}" cy="${side / 2}" r="${side / 2}"/></clipPath><g clip-path="url(#c)">${inside}</g></svg>`), { unlimited: true }).png().toBuffer();
    const areas = (colors: Record<string, string>) => Object.entries(colors).map(([kind, fill]) => `<path d="${f.areas.filter((x) => x.kind === kind).map((x) => path(x.ring, true)).join('')}" fill="${fill}"/>`).join('');
    const land = f.land.map((r) => path(r, true)).join('');
    // Woods, grass and sand go between the bare land and the streets.
    const cover = existsSync(new URL(`places/${p.id}/cover.json`, from)) ? new LandCover(read<Cover>(p, 'cover')) : null;
    const wilds = async (colors: Record<number, [number, number, number] | undefined>) => {
      if (!cover) return '';
      const { size, cells } = cover;
      const data = Buffer.alloc(size * size * 4);
      cells.forEach((v, i) => {
        const tint = colors[v];
        if (tint) data.set([...tint, 255], ((size - 1 - Math.floor(i / size)) * size + (i % size)) * 4);
      });
      const across = (size * COVER_STEP) / PIXEL;
      const png = await sharp(data, { raw: { width: size, height: size, channels: 4 } }).png().toBuffer();
      return `<clipPath id="l"><path d="${land}"/></clipPath><image clip-path="url(#l)" x="${side / 2 - across / 2}" y="${side / 2 - across / 2}" width="${across}" height="${across}" href="data:image/png;base64,${png.toString('base64')}"/>`;
    };
    const [woods, sketch] = await Promise.all([wilds({ [GRASS]: [98, 112, 62], [SCRUB]: [82, 90, 54], [WOOD]: [52, 66, 38], [BARE]: [176, 158, 122], [MARSH]: [92, 106, 74] }), wilds(MAP_COVER)]);
    layers.push({ ...spot, input: await frame(`
      <path d="${land}" fill="#928d84"/>
      ${woods}${areas({ plaza: '#a59e91', green: '#56693c', water: '#41708f' })}
      ${roads(['path'], '#a19b8d', 3)}${roads(['street'], '#55534f', 9)}${roads(['major'], '#4a4946', 12)}
      <path d="${roofs}" fill="#8f8c86"/>`) });
    // Street lamps after dark: a dot every 26 metres, and a soft glow between them.
    const lit = (kind: string, wide: number, glow: string) => {
      const d = f.roads.filter((r) => r.kind === kind).map((r) => path(r.points, false)).join('');
      return `<path d="${d}" stroke="${glow}" stroke-width="${wide}" fill="none"/><path d="${d}" stroke="#ffffff" stroke-width="${wide * 0.62}" stroke-dasharray="0 ${26 / PIXEL}" stroke-linecap="round" fill="none"/>`;
    };
    lamps.push({ ...spot, input: await frame(`<rect width="100%" height="100%" fill="#000000"/>${lit('street', 2, '#4c4c4c')}${lit('major', 2.8, '#6e6e6e')}<path d="${roofs}" fill="#000000"/>`) });
    // The same streets in the colours of a map.
    sheets.push({ ...spot, input: await frame(`<rect width="100%" height="100%" fill="#9cc6ea"/><path d="${land}" fill="#eef0ee"/>${sketch}${areas({ plaza: '#e2dfd6', green: '#b9d8a4', water: '#8fbfe6' })}<path d="${roofs}" fill="#d9dcde"/>${roads(['street'], '#ffffff', 9)}${roads(['major'], '#ffe08a', 14)}`) });

    f.buildings.forEach((b, i) => {
      if (seen.has(b.id)) return;
      seen.add(b.id);
      // The towers made by hand stand in every district already.
      if (BY_HAND.has(b.id)) return;
      const ring = b.rings[0];
      const area = Math.abs(signedArea(ring));
      if (area < 28 || b.height - b.base < 2.6) return;
      let [long, angle] = [0, 0];
      ring.forEach((a, j) => {
        const c = ring[(j + 1) % ring.length];
        const len = Math.hypot(c[0] - a[0], c[1] - a[1]);
        if (len > long) [long, angle] = [len, Math.atan2(c[1] - a[1], c[0] - a[0])];
      });
      const [cos, sin] = [Math.cos(angle), Math.sin(angle)];
      const [us, vs] = [ring.map(([e, n]) => e * cos + n * sin), ring.map(([e, n]) => n * cos - e * sin)];
      const [u0, u1, v0, v1] = [Math.min(...us), Math.max(...us), Math.min(...vs), Math.max(...vs)];
      const fit = Math.sqrt(Math.min(1, area / ((u1 - u0) * (v1 - v0))));
      const [u, v] = [(u0 + u1) / 2, (v0 + v1) / 2];
      const [e, n] = [u * cos - v * sin + de, u * sin + v * cos + dn];
      const hex = parseInt(colorOf(b, i).slice(1), 16);
      const paint = ((hex >> 19) & 31) << 11 | ((hex >> 10) & 63) << 5 | ((hex >> 3) & 31);
      const ground = b.ground ?? 0;
      const key = `${Math.floor(e / TILE)},${Math.floor(n / TILE)}`;
      if (!tiles.has(key)) tiles.set(key, []);
      tiles.get(key)!.push({ size: Math.sqrt(area) * (b.height - b.base) ** 1.4, data: [e * 2, n * 2, (u1 - u0) * fit * 10, (v1 - v0) * fit * 10, angle * 10000, (ground + (b.base > 0 ? b.base : -1.5)) * 10, (ground + b.height) * 10, paint > 32767 ? paint - 65536 : paint] });
    });
  }

  // Ground heights, from whichever district reaches furthest past each point.
  const heights: number[] = [];
  const owner = (e: number, n: number) => {
    let [best, room] = [-1, 0];
    mine.forEach((p, k) => {
      const r = p.radius - Math.hypot(e - shift[k][0], n - shift[k][1]);
      if (r > room) [best, room] = [k, r];
    });
    return best;
  };
  for (let j = 0; j < high; j++) {
    for (let i = 0; i < wide; i++) {
      const [e, n] = [west + i * STEP, south + j * STEP];
      const k = owner(e, n);
      heights.push(k < 0 ? -1 : Math.round(groundAt(terrains[k], e - shift[k][0], n - shift[k][1]) * 10));
    }
  }
  // Everywhere the map can look for, each from the district that reaches furthest past it.
  const listed: CityList = [];
  for (const [k, p] of mine.entries()) {
    const has = (name: string) => existsSync(new URL(`places/${p.id}/${name}.json`, from));
    if (!has('details')) continue;
    for (const s of withPlaces(read<Details>(p, 'details').shops, has('places') ? read<Shop[]>(p, 'places') : [])) {
      const [e, n] = [s.at[0] + shift[k][0], s.at[1] + shift[k][1]];
      if (owner(e, n) === k) listed.push([s.name, s.kind, s.sells ?? '', Math.round(e), Math.round(n)]);
    }
  }
  const outdoors = new URL(`${id}-spots.json`, dir);
  if (existsSync(outdoors)) for (const s of JSON.parse(readFileSync(outdoors, 'utf8')) as { name: string; kind: string; at: Point }[]) {
    const [e, n] = toLocal(center, ...s.at);
    listed.push([s.name, s.kind, '', Math.round(e), Math.round(n)]);
  }
  const outer = around.heights.map((h2, i) => {
    const [e, n] = [around.west + (i % around.wide) * around.step, around.south + Math.floor(i / around.wide) * around.step];
    return owner(e, n) >= 0 ? -1 : h2;
  });

  const list = [...tiles].map(([key, all]) => {
    const [x, y] = key.split(',').map(Number);
    all.sort((a, b) => b.size - a.size);
    return { middle: [(x + 0.5) * TILE, (y + 0.5) * TILE] as Point, all };
  });
  let at = 0;
  const meta: Beyond = {
    center,
    west, south, step: STEP, wide, high,
    around: { step: around.step, west: around.west, south: around.south, wide: around.wide, high: around.high },
    bridges: city.bridges ?? [],
    pixel: PIXEL,
    // Only the ones someone has built the ground for.
    sights: (city.sights ?? []).map((s) => ({ ...s, at: toLocal(center, ...s.at).map(Math.round) as Point, face: toLocal(center, ...s.face).map(Math.round) as Point }))
      .filter((s) => mine.some((p, i) => Math.hypot(s.at[0] - shift[i][0], s.at[1] - shift[i][1]) < p.radius - 40)),
    tiles: list.map(({ middle, all }) => ({ middle, from: (at += all.length) - all.length, count: all.length })),
  };
  const out = new URL(`cities/${id}/`, to);
  mkdirSync(out, { recursive: true });
  const body = Int16Array.from([...heights, ...outer].concat(list.flatMap((t) => t.all.flatMap((b) => b.data.map(Math.round)))));
  writeFileSync(new URL('roads.json', out), JSON.stringify(cityRoads(center, mine, (p) => read<Features>(p, 'features'), city.bridges ?? [])));
  writeFileSync(new URL('spots.json', out), JSON.stringify(listed));
  writeFileSync(new URL('beyond.json', out), JSON.stringify(meta));
  writeFileSync(new URL('beyond.bin', out), gzipSync(Buffer.from(body.buffer), { level: 9 }));
  await sharp({ create: { width: w, height: h, channels: 4, background: '#00000000' }, limitInputPixels: false }).composite(layers).webp({ quality: 82, alphaQuality: 90 }).toFile(new URL('ground.webp', out).pathname);
  await sharp({ create: { width: w, height: h, channels: 3, background: '#000000' }, limitInputPixels: false }).composite(lamps).webp({ quality: 45 }).toFile(new URL('lamps.webp', out).pathname);
  await sharp({ create: { width: w, height: h, channels: 4, background: '#9cc6ea' }, limitInputPixels: false }).composite(sheets).webp({ quality: 88 }).toFile(new URL('map.webp', out).pathname);
  console.log(`${city.name} from afar: ${at} buildings, a ${w} by ${h} picture.`);
}

/** District order: where visitors start comes first. */
export function order(places: Place[], from: URL, cities: string[]): Place[] {
  const rank = new Map<string, number>();
  for (const id of cities) {
    const c: CityFile & { districts: { id: string }[] } = JSON.parse(readFileSync(new URL(`cities/${id}.json`, from), 'utf8'));
    [c.start, ...c.districts.map((d) => d.id)].forEach((d, i) => rank.set(d, i));
  }
  return [...places].sort((a, b) => (rank.get(a.id) ?? 1e6) - (rank.get(b.id) ?? 1e6));
}
