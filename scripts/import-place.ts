/**
 * Builds a place from OpenStreetMap.
 *
 *   npm run import -- --id ferry-building --name "Ferry Building" \
 *     --region "San Francisco, United States" --at 37.7946,-122.3950 \
 *     --radius 450 --timezone America/Los_Angeles --by "Your name"
 *
 * Importing again replaces features.json. To keep corrections, put them in the
 * place's fixes.json, keyed by building: { "way/123": { "color": "#cfcabb" } }
 * Things the map can't describe, like suspension bridges, go in extras.json.
 * Use null instead of a correction to leave a building out.
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { parseArgs } from 'node:util';
import sharp from 'sharp';
import { clipLine, contains, joinWays, landFromCoast, signedArea, toLatLon, toLocal } from '../src/geo/geometry.ts';
import { cut, groundAt } from '../src/geo/terrain.ts';
import type { Area, AreaKind, Building, Features, Place, Point, Ring, Road, RoadKind, Terrain } from '../src/geo/types.ts';

const { values: a } = parseArgs({
  options: {
    id: { type: 'string' },
    name: { type: 'string' },
    region: { type: 'string' },
    /** The city this is one district of, if it is. */
    city: { type: 'string' },
    at: { type: 'string' },
    radius: { type: 'string', default: '400' },
    timezone: { type: 'string' },
    spawn: { type: 'string' },
    heading: { type: 'string', default: '0' },
    by: { type: 'string', default: 'OpenWorld contributors' },
    /** Use a saved Overpass response instead of downloading. */
    from: { type: 'string' },
    /** Keep the Overpass response here, to import again without downloading. */
    save: { type: 'string' },
  },
});
if (!a.id || !a.name || !a.region || !a.at || !a.timezone) {
  console.error('Needs --id, --name, --region, --at lat,lon and --timezone. See the top of scripts/import-place.ts.');
  process.exit(1);
}
const center = a.at.split(',').map(Number) as [number, number];
const radius = Number(a.radius);

type Geo = { lat: number; lon: number };
interface Element {
  type: 'node' | 'way' | 'relation';
  id: number;
  lat?: number;
  lon?: number;
  tags?: Record<string, string>;
  geometry?: Geo[];
  members?: { type: string; role: string; geometry?: Geo[] }[];
}

const HOSTS = ['https://overpass-api.de', 'https://overpass.private.coffee'];

async function ask(what: string): Promise<Element[]> {
  // A box is far cheaper for the server than a circle. Extras are trimmed below.
  const dLat = radius / 111_000;
  const dLon = dLat / Math.cos((center[0] * Math.PI) / 180);
  const box = [center[0] - dLat, center[1] - dLon, center[0] + dLat, center[1] + dLon].map((n) => n.toFixed(6));
  const data = `[out:json][timeout:170][bbox:${box}];(${what});out geom;`;
  for (let attempt = 0; attempt < 6; attempt++) {
    const host = HOSTS[attempt % HOSTS.length];
    if (attempt) await new Promise((r) => setTimeout(r, 4000 * attempt));
    try {
      const res = await fetch(`${host}/api/interpreter`, {
        method: 'POST',
        headers: { 'User-Agent': 'openworld-importer/0.1' },
        body: new URLSearchParams({ data }),
        signal: AbortSignal.timeout(180_000),
      });
      if (res.ok) return ((await res.json()) as { elements: Element[] }).elements;
      console.warn(`${host} answered ${res.status}. Trying again.`);
    } catch (e) {
      console.warn(`${host} failed: ${(e as Error).message}. Trying again.`);
    }
  }
  throw new Error('No map server answered. They may be busy, so try again in a few minutes.');
}

async function download(): Promise<Element[]> {
  const parts = [
    'way[building];rel[building];',
    'way["building:part"];rel["building:part"];',
    'way[highway];way[railway~"^(tram|light_rail)$"];',
    'way[natural=coastline];wr[natural=water];wr[man_made=pier];way[place=square];node[natural=tree];' +
      'wr[leisure~"^(park|garden|pitch)$"];wr[landuse~"^(grass|recreation_ground|forest)$"];',
  ];
  const seen = new Map<string, Element>();
  for (const [i, part] of parts.entries()) {
    console.log(`Downloading map data, ${i + 1} of ${parts.length}`);
    for (const e of await ask(part)) seen.set(`${e.type}/${e.id}`, e);
  }
  return [...seen.values()];
}

/** Joins islands to the shore with a cut of no width, so one ring can describe a lake with an island in it. */
function keyhole([outer, ...holes]: Ring[]): Ring {
  let ring = outer;
  for (const hole of holes) {
    if (hole.length < 3) continue;
    let [best, from, to] = [Infinity, 0, 0];
    ring.forEach((p, i) => hole.forEach((q, j) => {
      const d = Math.hypot(p[0] - q[0], p[1] - q[1]);
      if (d < best) [best, from, to] = [d, i, j];
    }));
    const turned = Math.sign(signedArea(hole)) === Math.sign(signedArea(ring)) ? [...hole].reverse() : hole;
    const start = turned.indexOf(hole[to]);
    ring = [...ring.slice(0, from + 1), ...turned.slice(start), ...turned.slice(0, start + 1), ...ring.slice(from)];
  }
  return ring;
}

const elements: Element[] = a.from ? JSON.parse(readFileSync(a.from, 'utf8')).elements : await download();
if (a.save) writeFileSync(a.save, JSON.stringify({ elements }));

/** Samples open elevation tiles (Mapterhorn, terrarium encoding) onto the place's grid. */
async function readTerrain(): Promise<Terrain> {
  const step = 16;
  const size = 2 * Math.ceil(radius / step) + 3;
  const px = 512;
  // The finest level doesn't exist everywhere, so step back until it does.
  for (let z = 15; z >= 10; z--) {
    const n = 2 ** z;
    const tiles = new Map<string, Promise<{ data: Buffer; ch: number } | null>>();
    const tile = (x: number, y: number) => {
      const key = `${z}/${x}/${y}`;
      if (!tiles.has(key)) {
        tiles.set(key, (async () => {
          const res = await fetch(`https://tiles.mapterhorn.com/${key}.webp`, { headers: { 'User-Agent': 'openworld-importer/0.1' } });
          if (res.status === 404) return null;
          if (!res.ok) throw new Error(`The elevation server answered ${res.status}. Try again in a few minutes.`);
          const { data, info } = await sharp(await res.arrayBuffer()).raw().toBuffer({ resolveWithObject: true });
          return { data, ch: info.channels };
        })());
      }
      return tiles.get(key)!;
    };
    const heights: number[] = [];
    let missing = false;
    for (let j = 0; j < size && !missing; j++) {
      for (let i = 0; i < size; i++) {
        const [lat, lon] = toLatLon(center, [(i - (size - 1) / 2) * step, (j - (size - 1) / 2) * step]);
        const r = (lat * Math.PI) / 180;
        const x = ((lon + 180) / 360) * n;
        const y = ((1 - Math.asinh(Math.tan(r)) / Math.PI) / 2) * n;
        const t = await tile(Math.floor(x), Math.floor(y));
        if (!t) {
          missing = true;
          break;
        }
        const k = (Math.floor((y % 1) * px) * px + Math.floor((x % 1) * px)) * t.ch;
        const h = t.data[k] * 256 + t.data[k + 1] + t.data[k + 2] / 256 - 32768;
        heights.push(Math.max(0, Math.round(h * 10)));
      }
    }
    if (!missing) return { step, size, heights };
  }
  throw new Error('No elevation data was found here.');
}
console.log('Reading the hills');
const terrain = await readTerrain();

const round = (p: Point): Point => [Math.round(p[0] * 10) / 10, Math.round(p[1] * 10) / 10];
const line = (g: Geo[]) => g.filter(Boolean).map((p) => toLocal(center, p.lat, p.lon));
const open = (l: Point[]): Ring => l.slice(0, -1).map(round);
const isClosed = (l: Point[]) => l.length > 3 && Math.hypot(l[0][0] - l.at(-1)![0], l[0][1] - l.at(-1)![1]) < 0.05;

/** Every polygon in an element, as [outer, ...holes]. */
function polygons(e: Element): Ring[][] {
  if (e.type === 'way') {
    const l = line(e.geometry ?? []);
    return isClosed(l) ? [[open(l)]] : [];
  }
  const rings = (role: string) =>
    joinWays(
      (e.members ?? []).filter((m) => m.geometry && (m.role || 'outer') === role).map((m) => line(m.geometry!)),
      true,
    )
      .filter(isClosed)
      .map(open);
  const inner = rings('inner');
  return rings('outer').map((o) => [o, ...inner.filter((h) => contains(o, h[0][0], h[0][1]))]);
}

/** Trims an outline to the place's circle. */
const trim = (r: Ring): Ring => {
  let out: Point[] = r;
  for (let k = 0; k < 64; k++) {
    const [x, y] = [Math.cos((k / 64) * Math.PI * 2), Math.sin((k / 64) * Math.PI * 2)];
    out = cut(out, (p) => radius - p[0] * x - p[1] * y);
  }
  return out.map(round);
};
const middle = (r: Ring): Point => [r.reduce((s, p) => s + p[0], 0) / r.length, r.reduce((s, p) => s + p[1], 0) / r.length];
const within = (r: Ring) => Math.hypot(...middle(r)) < radius;
const metres = (v?: string) => {
  const m = v?.match(/^([\d.]+)\s*(m|ft|')?/);
  if (!m) return undefined;
  const n = Number(m[1]) * (m[2] === 'ft' || m[2] === "'" ? 0.3048 : 1);
  return Number.isFinite(n) ? n : undefined;
};

const buildings: (Building & { part: boolean })[] = [];
const roads: Road[] = [];
const areas: Area[] = [];
const coast: Point[][] = [];
const piers: Ring[] = [];
const trees: Point[] = [];

const ROADS: Record<string, [RoadKind, number]> = {
  motorway: ['major', 14], trunk: ['major', 14], primary: ['major', 14], secondary: ['major', 12],
  motorway_link: ['major', 7], trunk_link: ['major', 7], primary_link: ['major', 7], secondary_link: ['major', 7],
  tertiary: ['street', 10], residential: ['street', 9], unclassified: ['street', 8], living_street: ['street', 7],
  service: ['service', 4.5],
  pedestrian: ['path', 5], footway: ['path', 2.6], path: ['path', 2.2], steps: ['path', 2.4], cycleway: ['path', 2.6],
};

for (const e of elements) {
  const t = e.tags ?? {};
  if (e.type === 'node') {
    const p = toLocal(center, e.lat!, e.lon!);
    if (t.natural === 'tree' && Math.hypot(...p) < radius) trees.push(round(p));
  } else if (t.natural === 'coastline') {
    coast.push(line(e.geometry ?? []));
  } else if (t.building || t['building:part']) {
    if (t.building === 'no' || (t['building:part'] === 'no' && !t.building) || t.location === 'underground' || Number(t.layer) < 0) continue;
    // Bridge towers and masts are thin steel rather than buildings, and have hand-made models.
    if (t['bridge:support'] || t.man_made === 'communications_tower' || (t['building:part'] && t['building:material'] === 'steel' && polygons(e).every(([r]) => r && Math.abs(signedArea(r)) < 14))) continue;
    const known = metres(t.height) ?? (Number(t['building:levels']) * 3.5 || undefined);
    const base = metres(t.min_height) ?? (Number(t['building:min_level']) * 3.5 || 0);
    const color = t['building:colour'];
    const pointed = /^(pyramidal|cone|spire)$/.test(t['roof:shape'] ?? '');
    polygons(e).forEach((rings, i) => {
      if (!within(rings[0])) return;
      // Sheds, kiosks and huts are rarely more than one floor.
      const height = Math.max(known ?? (t.building === 'roof' ? 5 : Math.abs(signedArea(rings[0])) < 60 ? 3.5 : 9), base + 0.5);
      const spire = pointed ? metres(t['roof:height']) ?? Math.min(6, (height - base) / 2) : 0;
      buildings.push({
        id: `${e.type}/${e.id}${i ? `#${i}` : ''}`,
        ...(t.name && { name: t.name }),
        height: Math.round(height * 10) / 10,
        base: t.building === 'roof' && !base ? height - 0.6 : base,
        ...(known === undefined && { estimated: true }),
        ...(spire && { spire: Math.min(spire, height - base) }),
        ...(color && /^#[0-9a-f]{6}$/i.test(color) && { color }),
        rings,
        part: !t.building,
      });
    });
  } else if (t.highway || t.railway) {
    const spec: [RoadKind, number] | undefined = t.railway
      ? ['rail', 2.6]
      : t.footway === 'crossing' ? ['crossing', 3.4] : ROADS[t.highway];
    // Bridges and tunnels need real elevation, which places don't have yet.
    if (!spec || t.tunnel === 'yes' || t.indoor === 'yes' || Number(t.layer) || t.bridge === 'yes') continue;
    const l = line(e.geometry ?? []);
    if (t.area === 'yes' && isClosed(l)) {
      areas.push({ kind: 'plaza', ring: open(l) });
      continue;
    }
    const width = Number(t.lanes) && spec[0] !== 'path' && spec[0] !== 'crossing' ? Number(t.lanes) * 3.3 : spec[1];
    for (const points of clipLine(l, radius)) {
      roads.push({
        kind: spec[0],
        ...(t.name && { name: t.name }),
        width: metres(t.width) ?? width,
        ...(t.oneway === 'yes' && { oneway: true }),
        points: points.map(round),
      });
    }
  } else if (t.man_made === 'pier') {
    const polys = polygons(e);
    piers.push(...polys.map((p) => p[0]).filter(within));
  } else {
    const kind: AreaKind = t.natural === 'water' ? 'water' : t.place === 'square' ? 'plaza' : 'green';
    for (const rings of polygons(e)) if (within(rings[0])) areas.push({ kind, ring: keyhole(rings) });
  }
}

// An outline is dropped when its detailed parts cover most of it, as OpenStreetMap intends.
const parts = buildings.filter((b) => b.part);
const level = (b: Building) => {
  const h = b.rings[0].map((p) => groundAt(terrain, ...p));
  return Math.round((h.reduce((s, v) => s + v, 0) / h.length) * 10) / 10;
};
const kept = buildings.filter((b) => {
  if (b.part) return true;
  b.ground = level(b);
  const own = Math.abs(signedArea(b.rings[0]));
  const inside = parts.filter((p) => contains(b.rings[0], ...middle(p.rings[0])));
  for (const p of inside) {
    p.ground = b.ground;
    if (b.name) p.name ??= b.name;
  }
  const ground = inside.filter((p) => p.base < 4).reduce((s, p) => s + Math.abs(signedArea(p.rings[0])), 0);
  return ground < own * 0.6;
});

for (const b of kept) b.ground ??= level(b);

for (const area of areas) area.ring = trim(area.ring);
const land = [...landFromCoast(coast, radius).map((r) => r.map(round)), ...piers];

function pickSpawn(): Point {
  const free = (p: Point) =>
    land.some((r) => contains(r, ...p)) && !kept.some((b) => b.base < 2 && contains(b.rings[0], ...p));
  const spots = roads.filter((r) => r.kind === 'path').flatMap((r) => r.points).filter(free);
  return spots.sort((p, q) => Math.hypot(...p) - Math.hypot(...q))[0] ?? [0, 0];
}

const dir = new URL(`../world/places/${a.id}/`, import.meta.url);
const fixesFile = new URL('fixes.json', dir);
if (existsSync(fixesFile)) {
  const fixes: Record<string, Partial<Building> | null> = JSON.parse(readFileSync(fixesFile, 'utf8'));
  for (const [id, fix] of Object.entries(fixes)) {
    const b = kept.find((k) => k.id === id);
    if (!b) console.warn(`fixes.json mentions ${id}, which is no longer on the map.`);
    else if (fix === null) kept.splice(kept.indexOf(b), 1);
    else {
      Object.assign(b, fix);
      if (fix.height !== undefined) delete b.estimated;
    }
  }
}

const place: Place = {
  id: a.id,
  name: a.name,
  region: a.region,
  ...(a.city && { city: a.city }),
  center,
  radius,
  timezone: a.timezone,
  spawn: a.spawn ? (a.spawn.split(',').map(Number) as Point) : pickSpawn(),
  heading: Number(a.heading),
  builders: [a.by!],
  license: 'ODbL-1.0',
  sources: [
    '© OpenStreetMap contributors',
    'Elevation from Mapterhorn (mapterhorn.com/attribution)',
    'Land cover from ESA WorldCover 2021, CC BY 4.0: © ESA WorldCover project 2021 / Contains modified Copernicus Sentinel data (2021) processed by ESA WorldCover consortium',
    // The Copernicus licence asks for this wording wherever its heights may be used.
    'Contains elevation produced using Copernicus WorldDEM-30 © DLR e.V. 2010-2014 and © Airbus Defence and Space GmbH 2014-2018 provided under COPERNICUS by the European Union and ESA; all rights reserved. The organisations in charge of the Copernicus programme by law or by delegation do not incur any liability for any use of the Copernicus WorldDEM-30.',
  ],
};
const features: Features = {
  land,
  areas: areas.filter((x) => x.ring.length > 2),
  roads,
  buildings: kept.map(({ part: _, ...b }) => b),
  trees,
  // Things the map can't describe yet, written by hand.
  ...(existsSync(new URL('extras.json', dir)) && JSON.parse(readFileSync(new URL('extras.json', dir), 'utf8'))),
};

if (existsSync(dir)) console.warn(`Replacing the existing place "${a.id}".`);
mkdirSync(dir, { recursive: true });
writeFileSync(new URL('place.json', dir), JSON.stringify(place, null, 2) + '\n');
writeFileSync(new URL('terrain.json', dir), JSON.stringify(terrain) + '\n');
// One feature per line keeps changes readable in review.
const body = Object.entries(features)
  .map(([k, list]) => `"${k}":[\n${(list as unknown[]).map((f) => JSON.stringify(f)).join(',\n')}\n]`)
  .join(',\n');
writeFileSync(new URL('features.json', dir), `{\n${body}\n}\n`);
console.log(
  `Built ${a.id}: ${features.buildings.length} buildings, ${roads.length} roads and paths, ${areas.length} areas, ${trees.length} trees.`,
);
