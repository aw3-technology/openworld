/**
 * Adds the businesses and public buildings that the map draws as a whole building, such as
 * theatres, churches, hotels and restaurants. Those in part of a building come from import-details.ts.
 *
 *   npm run places -- --id mission,marina [--save places.json | --from places.json]
 *
 * It writes places.json for each district it's given, or for all of them. One download covers them all.
 */
import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { parseArgs } from 'node:util';
import { contains } from '../src/geo/geometry.ts';
import type { Building, Features, Place, Point, Shop } from '../src/geo/types.ts';

const { values: a } = parseArgs({ options: { id: { type: 'string' }, from: { type: 'string' }, save: { type: 'string' } } });
const root = new URL('../world/places/', import.meta.url);
const ids = a.id?.split(',') ?? readdirSync(root, { withFileTypes: true }).filter((d) => d.isDirectory() && existsSync(new URL(`${d.name}/features.json`, root))).map((d) => d.name);
const read = <T>(id: string, name: string): T => JSON.parse(readFileSync(new URL(`${id}/${name}`, root), 'utf8'));

interface Element { type: 'way' | 'relation'; id: number; tags?: Record<string, string> }

async function download(): Promise<Element[]> {
  const places = ids.map((id) => read<Place>(id, 'place.json'));
  const reach = (p: Place) => p.radius / 111_000;
  const wide = (p: Place) => reach(p) / Math.cos((p.center[0] * Math.PI) / 180);
  const box = [Math.min(...places.map((p) => p.center[0] - reach(p))), Math.min(...places.map((p) => p.center[1] - wide(p))), Math.max(...places.map((p) => p.center[0] + reach(p))), Math.max(...places.map((p) => p.center[1] + wide(p)))].map((n) => n.toFixed(5));
  const what = '[building][name][~"^(amenity|shop|tourism|leisure)$"~"."]';
  const data = `[out:json][timeout:120][bbox:${box}];(way${what};rel${what};);out tags;`;
  for (const host of ['https://overpass-api.de', 'https://overpass.private.coffee', 'https://overpass-api.de']) {
    const res = await fetch(`${host}/api/interpreter`, { method: 'POST', headers: { 'User-Agent': 'openworld-importer/0.1' }, body: new URLSearchParams({ data }), signal: AbortSignal.timeout(130_000) }).catch(() => null);
    if (res?.ok) return ((await res.json()) as { elements: Element[] }).elements;
    console.warn(`${host} didn’t answer. Trying another.`);
  }
  throw new Error('No map server answered. Try again in a few minutes.');
}
const elements: Element[] = a.from ? JSON.parse(readFileSync(a.from, 'utf8')).elements : await download();
if (a.save) writeFileSync(a.save, JSON.stringify({ elements }));

// Shelters, clinics for vulnerable people and nurseries are left out on purpose.
const STAYS = /^(hotel|motel|hostel|museum|gallery|aquarium)$/;
const PUBLIC = /^(place_of_worship|restaurant|cafe|bar|pub|fast_food|ice_cream|nightclub|bank|theatre|cinema|music_venue|library|school|college|university|community_centre|fire_station|police|post_office|pharmacy|hospital|dentist|veterinary|fuel|parking|arts_centre|conference_centre|events_venue|courthouse|townhall|marketplace|car_wash)$/;
const PLAY = /^(sports_centre|fitness_centre|bowling_alley|stadium|ice_rink|dance)$/;
function kindOf(t: Record<string, string>): { kind: string; sells?: string } | null {
  if (STAYS.test(t.tourism ?? '')) return { kind: t.tourism };
  if (PUBLIC.test(t.amenity ?? '')) return { kind: t.amenity, sells: t.amenity === 'place_of_worship' ? t.religion : t.cuisine };
  if (t.shop && !/^(vacant|no)$/.test(t.shop)) return { kind: 'shop', sells: t.shop === 'yes' ? undefined : t.shop };
  if (PLAY.test(t.leisure ?? '')) return { kind: t.leisure };
  return null;
}
/** Fits a name on a sign: its first part if it has several, or as many whole words as there's room for. */
const short = (name: string) => {
  const s = name.trim();
  if (s.length <= 40) return s;
  const first = s.split(/ [-–—|] |[(,;:]/)[0].trim();
  if (first.length > 5 && first.length <= 40) return first;
  return s.slice(0, 41).replace(/\s+\S*$/, '').replace(/(\s+(the|of|at|and|for|in|a|&|-))+$/i, '');
};
// Buildings made by hand carry their own signs.
const modules = new URL('../src/modules/', import.meta.url);
const byHand = new Set(readdirSync(modules).flatMap((f) => readFileSync(new URL(f, modules), 'utf8').match(/(way|relation)\/\d+/g) ?? []));
const plain = (s: string) => s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace(/^the /, '').replace(/[^a-z0-9]/g, '');
const street = (s: string) => plain(s.replace(/\b(St|Ave|Blvd|Rd|Dr)\.?$/i, (m) => ({ st: 'Street', ave: 'Avenue', blvd: 'Boulevard', rd: 'Road', dr: 'Drive' })[m.toLowerCase().replace('.', '')]!));

for (const id of ids) {
  const features = read<Features>(id, 'features.json');
  const byId = new Map<string, Building[]>();
  for (const b of features.buildings) byId.set(b.id, [...(byId.get(b.id) ?? []), b]);
  // Streets and buildings by the 40 m square they're in.
  const cell = (x: number, y: number) => `${Math.floor(x / 40)},${Math.floor(y / 40)}`;
  const roads = new Map<string, { a: Point; b: Point; width: number; name?: string }[]>();
  for (const r of features.roads) if (r.kind === 'major' || r.kind === 'street') for (let i = 1; i < r.points.length; i++) {
    const [p, q] = [r.points[i - 1], r.points[i]];
    const steps = Math.ceil(Math.hypot(q[0] - p[0], q[1] - p[1]) / 30) || 1;
    const seen = new Set(Array.from({ length: steps + 1 }, (_, k) => cell(p[0] + ((q[0] - p[0]) * k) / steps, p[1] + ((q[1] - p[1]) * k) / steps)));
    for (const key of seen) roads.set(key, [...(roads.get(key) ?? []), { a: p, b: q, width: r.width, name: r.name }]);
  }
  const blocks = new Map<string, Building[]>();
  for (const b of features.buildings) if (b.base < 3) {
    const [xs, ys] = [0, 1].map((k) => b.rings[0].map((p) => Math.floor(p[k] / 40)));
    for (let x = Math.min(...xs); x <= Math.max(...xs); x++) for (let y = Math.min(...ys); y <= Math.max(...ys); y++) blocks.set(`${x},${y}`, [...(blocks.get(`${x},${y}`) ?? []), b]);
  }
  /** The wall most likely to be the front: near a street, on the street in its address, and wide. */
  function front(b: Building, address?: string) {
    const ring = b.rings[0];
    let best: { score: number; at: Point; out: Point; room: number } | null = null;
    ring.forEach((p, i) => {
      const q = ring[(i + 1) % ring.length];
      const long = Math.hypot(q[0] - p[0], q[1] - p[1]);
      if (long < 2.5) return;
      const at: Point = [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2];
      let out: Point = [(q[1] - p[1]) / long, -(q[0] - p[0]) / long];
      if (contains(ring, at[0] + out[0] * 0.2, at[1] + out[1] * 0.2)) out = [-out[0], -out[1]];
      const ahead: Point = [at[0] + out[0] * 2, at[1] + out[1] * 2];
      let near = 60;
      for (let x = -1; x <= 1; x++) for (let y = -1; y <= 1; y++) for (const s of roads.get(cell(ahead[0] + x * 40, ahead[1] + y * 40)) ?? []) {
        const v = [s.b[0] - s.a[0], s.b[1] - s.a[1]];
        const t = Math.max(0, Math.min(1, ((ahead[0] - s.a[0]) * v[0] + (ahead[1] - s.a[1]) * v[1]) / (v[0] ** 2 + v[1] ** 2 || 1)));
        const [dx, dy] = [s.a[0] + v[0] * t - ahead[0], s.a[1] + v[1] * t - ahead[1]];
        const d = Math.hypot(dx, dy);
        // The street has to be in front of the wall, not round the side.
        if (d > 1 && (dx * out[0] + dy * out[1]) / d < 0.5) continue;
        near = Math.min(near, d - s.width / 2 - (address && s.name && street(s.name) === street(address) ? 25 : 0));
      }
      const shut = (blocks.get(cell(...ahead)) ?? []).some((o) => o !== b && contains(o.rings[0], ...ahead));
      const score = near - Math.min(long, 14) * 0.6 + (shut ? 40 : 0);
      if (!best || score < best.score) best = { score, at, out, room: long };
    });
    return best as { score: number; at: Point; out: Point; room: number } | null;
  }

  const places: Shop[] = [];
  for (const e of elements) {
    const t = e.tags!;
    const key = `${e.type}/${e.id}`;
    const kind = kindOf(t);
    // Towers are drawn in several pieces. The sign goes on the widest one that reaches the ground.
    const b = byId.get(key)?.filter((x) => x.base < 3).sort((x, y) => y.rings[0].length - x.rings[0].length)[0];
    if (!kind || !b) continue;
    const f = front(b, t['addr:street']);
    if (!f) continue;
    const { sells } = kind;
    places.push({
      name: short(t['name:en'] ?? t.name),
      kind: kind.kind,
      ...(sells && { sells: sells.split(/[;,]/)[0].trim().slice(0, 24) }),
      at: f.at.map((v) => Math.round(v * 10) / 10) as Point,
      turn: Math.round(((Math.atan2(...f.out) * 180) / Math.PI + 360) % 360),
      width: Math.round(Math.min(14, f.room) * 10) / 10,
      building: key,
      height: Math.round((b.height - b.base) * 10) / 10,
      ...(byHand.has(key) && { signed: true }),
    });
  }
  places.sort((p, q) => (p.building! < q.building! ? -1 : 1));
  writeFileSync(new URL(`${id}/places.json`, root), `[\n${places.map((p) => JSON.stringify(p)).join(',\n')}\n]\n`);
  console.log(`${id}: ${places.length} places`);
}
