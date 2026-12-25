/**
 * San Francisco only: streets as they really are. How wide each block is from kerb to kerb, its
 * lanes, where cars may park, and how wide the pavements are.
 *
 *   npm run streets -- --id downtown-san-francisco [--keep ./downloads]
 *
 * Kerbs, kerb rules and pavement widths are the city's own, public domain (PDDL). Lanes, one-way
 * streets and bike lanes come from OpenStreetMap. It replaces the streets in the place's
 * features.json, so run it after importing a place. Running it again changes nothing more.
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { parseArgs } from 'node:util';
import { clipLine, toLocal } from '../src/geo/geometry.ts';
import { BIKE, parkedDepth } from '../src/geo/street.ts';
import type { Features, Place, Point, Road, RoadKind } from '../src/geo/types.ts';
import { closeFans, fitStreets, offRoofs } from './fit-streets.ts';
import { dataset, onMap } from './sf-data.ts';

const { values: a } = parseArgs({ options: { id: { type: 'string' }, keep: { type: 'string', default: './downloads' } } });
if (!a.id) throw new Error('Needs --id, the folder name of an imported place.');
const dir = new URL(`../world/places/${a.id}/`, import.meta.url);
const place: Place = JSON.parse(readFileSync(new URL('place.json', dir), 'utf8'));
const file = new URL('features.json', dir);
const features: Features = JSON.parse(readFileSync(file, 'utf8'));
mkdirSync(a.keep, { recursive: true });

type Line = { type: string; coordinates: [number, number][] | [number, number][][] };
type Tags = Record<string, string>;
interface Way { id: number; tags: Tags; geometry: { lat: number; lon: number }[] }

const KINDS: Record<string, [RoadKind, lanes: number]> = {
  motorway: ['major', 3], trunk: ['major', 3], primary: ['major', 3], secondary: ['major', 2],
  motorway_link: ['major', 1], trunk_link: ['major', 1], primary_link: ['major', 1], secondary_link: ['major', 1], tertiary_link: ['street', 1],
  tertiary: ['street', 2], residential: ['street', 2], unclassified: ['street', 2], living_street: ['street', 1],
};
async function streets(): Promise<Way[]> {
  const kept = `${a.keep}/sf-streets.json`;
  if (existsSync(kept)) return JSON.parse(readFileSync(kept, 'utf8')).elements;
  const query = `[out:json][timeout:170][bbox:37.69,-122.56,37.87,-122.34];way[highway~"^(${Object.keys(KINDS).join('|')})$"];out geom;`;
  for (const host of ['https://overpass-api.de', 'https://overpass.private.coffee', 'https://overpass-api.de']) {
    const res = await fetch(`${host}/api/interpreter`, { method: 'POST', body: new URLSearchParams({ data: query }), headers: { 'User-Agent': 'openworld-importer/0.1' }, signal: AbortSignal.timeout(180_000) }).catch(() => null);
    if (!res?.ok) continue;
    const text = await res.text();
    if (!JSON.parse(text).elements?.length) continue;
    writeFileSync(kept, text);
    return JSON.parse(text).elements;
  }
  throw new Error('OpenStreetMap’s servers are busy. Try again in a few minutes.');
}

const sub = (p: Point, q: Point): Point => [p[0] - q[0], p[1] - q[1]];
const gap = (p: Point, q: Point) => Math.hypot(p[0] - q[0], p[1] - q[1]);
const round = (p: Point): Point => [Math.round(p[0] * 10) / 10, Math.round(p[1] * 10) / 10];
const tenth = (v: number) => Math.round(v * 10) / 10;
const middle = (list: number[]) => [...list].sort((x, y) => x - y)[list.length >> 1];
const within = (p: Point, more = 60) => Math.hypot(...p) < place.radius + more;
const linesOf = (g?: Line): Point[][] => {
  if (!g?.coordinates?.length) return [];
  const all = (g.type === 'LineString' ? [g.coordinates] : g.coordinates) as [number, number][][];
  return all.map((l) => l.map(([lon, lat]) => onMap(place.center, lat, lon)));
};

/** Straight pieces filed by where they are. */
interface Piece<T> { a: Point; b: Point; it: T }
class Pieces<T> {
  private cells = new Map<string, Piece<T>[]>();
  put(p: Point, q: Point, it: T) {
    const n = Math.ceil(gap(p, q) / 8) || 1;
    const seen = new Set<string>();
    for (let k = 0; k <= n; k++) seen.add(`${Math.floor((p[0] + ((q[0] - p[0]) * k) / n) / 20)},${Math.floor((p[1] + ((q[1] - p[1]) * k) / n) / 20)}`);
    const piece = { a: p, b: q, it };
    for (const key of seen) {
      const cell = this.cells.get(key);
      if (cell) cell.push(piece);
      else this.cells.set(key, [piece]);
    }
  }
  near(p: Point): Set<Piece<T>> {
    const [x, y] = [Math.floor(p[0] / 20), Math.floor(p[1] / 20)];
    const out = new Set<Piece<T>>();
    for (let i = x - 1; i <= x + 1; i++) for (let j = y - 1; j <= y + 1; j++) for (const s of this.cells.get(`${i},${j}`) ?? []) out.add(s);
    return out;
  }
  /** How far it is to the first piece this way, crossing it squarely. */
  ahead(p: Point, d: Point, ok: (s: Piece<T>) => boolean, most = 20): number | null {
    let best: number | null = null;
    for (const s of new Set([...this.near(p), ...this.near([p[0] + d[0] * 14, p[1] + d[1] * 14])])) {
      const e = sub(s.b, s.a);
      const cross = d[0] * e[1] - d[1] * e[0];
      if (Math.abs(cross) < Math.hypot(...e) * 0.6 || !ok(s)) continue;
      const o = sub(s.a, p);
      const [t, u] = [(o[0] * e[1] - o[1] * e[0]) / cross, (o[0] * d[1] - o[1] * d[0]) / cross];
      if (t > 0.6 && t < most && u >= 0 && u <= 1 && (best === null || t < best)) best = t;
    }
    return best;
  }
}

const kerbs = new Pieces<string>();
for (const k of await dataset<{ layer: string; the_geom?: Line }>(a.keep, 'emxt-b6yg', { $select: 'layer,the_geom' }, 2000)) {
  for (const l of linesOf(k.the_geom)) {
    if (!l.some((p) => within(p))) continue;
    let last = l[0];
    l.forEach((p, i) => {
      if (!i || (gap(p, last) < 0.5 && i < l.length - 1)) return;
      if (within(p)) kerbs.put(last, p, k.layer);
      last = p;
    });
  }
}

// Streets, cut into blocks wherever two of them meet.
interface Block { points: Point[]; road: Road; tags: Tags; off: number; measured: boolean; bays: [side: -1 | 1, from: number, to: number, deep: number][] }
const ways = (await streets()).filter(({ tags: t, geometry }) => geometry && KINDS[t.highway] && t.tunnel !== 'yes' && t.indoor !== 'yes' && !Number(t.layer) && t.bridge !== 'yes' && t.area !== 'yes');
const key = (p: Point) => p.join();
const lines = ways.flatMap((w) => {
  const line = w.geometry.map((g) => toLocal(place.center, g.lat, g.lon));
  if (!line.some((p) => within(p, 400))) return [];
  if (w.tags.oneway === '-1') line.reverse();
  return clipLine(line, place.radius).map((points) => ({ tags: w.tags, points: points.map(round).filter((p, i, all) => !i || key(p) !== key(all[i - 1])) })).filter((l) => l.points.length > 1);
});
const uses = new Map<string, number>();
for (const { points } of lines) for (const p of points) uses.set(key(p), (uses.get(key(p)) ?? 0) + 1);
const blocks: Block[] = lines.flatMap(({ tags, points }) => {
  const oneway = tags.oneway === 'yes' || tags.oneway === '-1' || tags.junction === 'roundabout' || (tags.highway === 'motorway' && tags.oneway !== 'no');
  const out: Block[] = [];
  let start = 0;
  for (let i = 1; i < points.length; i++) {
    if (i < points.length - 1 && uses.get(key(points[i]))! < 2) continue;
    out.push({ points: points.slice(start, i + 1), tags, off: 0, measured: false, bays: [], road: { kind: KINDS[tags.highway][0], ...(tags.name && { name: tags.name }), width: 0, ...(oneway && { oneway }), points: [] } });
    start = i;
  }
  return out;
});
const lengthOf = (l: Point[]) => l.slice(1).reduce((s, p, i) => s + gap(p, l[i]), 0);
const middles = new Pieces<Block>();
for (const b of blocks) for (let i = 1; i < b.points.length; i++) middles.put(b.points[i - 1], b.points[i], b);

/** Calls back every few metres along a line, away from its ends. */
function along(points: Point[], each: (p: Point, right: Point, s: number) => void, step = 4) {
  const total = lengthOf(points);
  const shy = Math.min(9, total * 0.3);
  let run = 0;
  for (let i = 1; i < points.length; i++) {
    const [p, q] = [points[i - 1], points[i]];
    const len = gap(p, q);
    const d: Point = [(q[0] - p[0]) / len, (q[1] - p[1]) / len];
    for (let s = Math.ceil(run / step) * step; s < run + len; s += step) if (s >= shy && s <= total - shy) each([p[0] + d[0] * (s - run), p[1] + d[1] * (s - run)], [d[1], -d[0]], s);
    run += len;
  }
}

// From the middle of each street to the kerb on either side.
for (const b of blocks) {
  const found: { left: number; right: number; shared: [boolean, boolean] }[] = [];
  along(b.points, (p, right) => {
    const side = (d: Point) => {
      // Small islands at junctions of a two-way street aren't its edge.
      const kerb = kerbs.ahead(p, d, (s) => !!b.road.oneway || s.it !== 'ISLANDS', 24);
      // Another street alongside, with nothing but paint between them.
      const other = middles.ahead(p, d, (s) => s.it !== b && Math.abs((s.b[0] - s.a[0]) * d[0] + (s.b[1] - s.a[1]) * d[1]) < gap(s.a, s.b) * 0.35, 24);
      return other !== null && (kerb === null || other < kerb) ? { far: other / 2, shared: true } : kerb === null ? null : { far: kerb, shared: false };
    };
    const [l, r] = [side([-right[0], -right[1]]), side(right)];
    if (l && r) found.push({ left: l.far, right: r.far, shared: [l.shared, r.shared] });
  });
  if (found.length < 2) continue;
  const width = middle(found.map((f) => f.left + f.right));
  const typical = found.filter((f) => Math.abs(f.left + f.right - width) < 1.2);
  const [left, right] = [middle(typical.map((f) => f.left)), middle(typical.map((f) => f.right))];
  // Anything else is a plaza, a car park, or a street the kerbs were never drawn for.
  if (left + right < 3 || left + right > 34 || typical.length < found.length * 0.35) continue;
  b.measured = true;
  b.road.width = tenth(left + right);
  b.off = (right - left) / 2;
}

/** The block a kerb belongs to, how far along it lies, and on which side. */
function blockAt(p: Point, d: Point, name: string, most = 26): { b: Block; s: number; side: -1 | 1; off: number } | null {
  let best: { b: Block; s: number; side: -1 | 1; off: number; score: number } | null = null;
  for (const { a: from, b: to, it } of middles.near(p)) {
    const e = sub(to, from);
    const len = Math.hypot(...e);
    const o = sub(p, from);
    const t = (o[0] * e[0] + o[1] * e[1]) / len;
    const right = (o[0] * e[1] - o[1] * e[0]) / len;
    if (t < -1 || t > len + 1 || Math.abs(right) > most || Math.abs(d[0] * e[0] + d[1] * e[1]) < 0.85 * len * Math.hypot(...d)) continue;
    const half = it.road.width ? it.road.width / 2 : 6;
    const score = Math.abs(Math.abs(right - it.off) - half) + (name && sameName(it.road.name, name) ? 0 : 6);
    if (best && best.score <= score) continue;
    const i = it.points.indexOf(from);
    best = { b: it, s: lengthOf(it.points.slice(0, i + 1)) + t, side: right > it.off ? 1 : -1, off: right, score };
  }
  return best;
}
const plainName = (s: string) => s.toLowerCase().replace(/\b(street|st|avenue|ave|av|boulevard|blvd|drive|dr|road|rd|way|lane|ln|court|ct|terrace|ter|place|pl|the)\b/g, '').replace(/\b0+(\d)/g, '$1').replace(/[^a-z0-9]/g, '');
function sameName(x: string | undefined, y: string) {
  return !!x && plainName(x) === plainName(y);
}

// Where cars may stand.
interface Zone { street_name?: string; cz_primary_curb_policy?: string; length_ft?: string; num_spaces?: string; shape?: Line }
const known = new Map<Block, Set<number>>();
const strays: number[] = [];
for (const z of await dataset<Zone>(a.keep, 'atn5-adnf', { $select: 'street_name,cz_primary_curb_policy,length_ft,num_spaces,shape' })) {
  const line = linesOf(z.shape)[0];
  if (!line || line.length < 2 || !within(line[0], 0)) continue;
  const [p, q] = [line[0], line.at(-1)!];
  const at = blockAt([(p[0] + q[0]) / 2, (p[1] + q[1]) / 2], sub(q, p), z.street_name ?? '');
  if (!at) continue;
  known.set(at.b, (known.get(at.b) ?? new Set()).add(at.side));
  if (at.b.measured) strays.push(Math.abs(Math.abs(at.off - at.b.off) - at.b.road.width / 2));
  if (/no parking|driveway|transit|bike/i.test(z.cz_primary_curb_policy ?? 'no parking')) continue;
  const long = gap(p, q);
  const spaces = Number(z.num_spaces) || 0;
  if (!spaces && long < 5) continue;
  // Cars nose to the kerb take less than half the length each.
  const nosed = spaces > 2 && long / spaces < 4;
  at.b.bays.push([at.side, at.s - long / 2, at.s + long / 2, nosed ? 4.9 : 2.2]);
}

// Pavement widths.
const paths = new Map<Block, { sides: string; wide: number }>();
for (const w of await dataset<{ street?: string; sidewalk_f?: string; side?: string; shape?: Line }>(a.keep, '4g86-grxu', { $select: 'street,sidewalk_f,side,shape' })) {
  const wide = Number(w.sidewalk_f) * 0.3048;
  if (!(wide > 0)) continue;
  for (const l of linesOf(w.shape)) for (let i = 1; i < l.length; i++) {
    const m: Point = [(l[i - 1][0] + l[i][0]) / 2, (l[i - 1][1] + l[i][1]) / 2];
    if (!within(m)) continue;
    // Drawn down the middle of the street, so find the street rather than the kerb.
    for (const { a: from, b: to, it } of middles.near(m)) {
      const [e, d, o] = [sub(to, from), sub(l[i], l[i - 1]), sub(m, from)];
      const len = Math.hypot(...e);
      const t = (o[0] * e[0] + o[1] * e[1]) / len;
      if (t < 0 || t > len || Math.abs(o[0] * e[1] - o[1] * e[0]) / len > (it.road.oneway ? 11 : 4) || Math.abs(d[0] * e[0] + d[1] * e[1]) < 0.95 * len * Math.hypot(...d)) continue;
      paths.set(it, { sides: (w.side ?? 'Both').toUpperCase(), wide: Math.min(9, wide) });
    }
  }
}

const HIGHWAY = /^(motorway|trunk)(_link)?$/;
const has = (v?: string) => !!v && !/^(no|none|separate|no_parking|no_stopping|fire_lane)$/.test(v);
for (const b of blocks) {
  const { road: r, tags: t } = b;
  const total = lengthOf(b.points);
  const fast = /^motorway/.test(t.highway) || (HIGHWAY.test(t.highway) && !b.measured);
  // Neighbouring zones with the same rules become one.
  const park: NonNullable<Road['park']> = [];
  for (const side of [-1, 1] as const) {
    if (fast) break;
    const list = b.bays.filter((x) => x[0] === side).map((x) => [Math.max(1, x[1]), Math.min(total - 1, x[2]), x[3]]).filter(([from, to]) => to - from > 4).sort((x, y) => x[0] - y[0]);
    for (const [from, to, deep] of list) {
      const last = park.at(-1);
      if (last && last[0] === side && last[3] === deep && from - last[2] < 1.2) last[2] = Math.max(last[2], tenth(to));
      else if (!last || last[0] !== side || from >= last[2]) park.push([side, tenth(from), tenth(to), deep]);
      else if (to - last[2] > 4) park.push([side, last[2], tenth(to), deep]);
    }
    // Where the city says nothing, go by the map, and otherwise by what most quiet streets have.
    if (known.get(b)?.has(side) || total < 26) continue;
    const name = side < 0 ? 'left' : 'right';
    const tag = t[`parking:${name}`] ?? t['parking:both'] ?? t[`parking:lane:${name}`] ?? t['parking:lane:both'];
    const nosed = /perpendicular|diagonal/.test(`${t[`parking:${name}:orientation`] ?? t['parking:both:orientation'] ?? ''} ${tag ?? ''}`);
    if (tag ? has(tag) : t.highway === 'residential' && a.id !== 'marin-headlands' && a.id !== 'rodeo-beach' && b.measured && r.width >= (r.oneway ? 6 : 8)) park.push([side, 9, tenth(total - 9), nosed ? 4.9 : 2.2]);
  }
  // The lane count, from the map where it's known.
  const n = Number(t.lanes) || 0;
  let turn = Number(t['lanes:both_ways']) > 0;
  let ahead = Number(t['lanes:forward']) || (r.oneway ? n || KINDS[t.highway][1] : 0);
  let back = r.oneway ? 0 : Number(t['lanes:backward']) || 0;
  if (!r.oneway) {
    const both = Math.max(0, n - (turn ? 1 : 0));
    if (!ahead && !back) [ahead, back] = [Math.ceil(both / 2), Math.floor(both / 2)];
    else if (!ahead) ahead = both - back;
    else if (!back) back = both - ahead;
    [ahead, back] = [Math.max(1, ahead), Math.max(1, back)];
  }
  const cycle = (side: 'left' | 'right') => (/^(lane|track|exclusive)$/.test(t[`cycleway:${side}`] ?? t['cycleway:both'] ?? (side === 'right' || !r.oneway ? t.cycleway : '') ?? '') ? 1 : 0);
  let bike: [number, number] = [cycle('left'), cycle('right')];
  r.park = park;
  const depth = () => parkedDepth(r).reduce((s, v) => s + v, 0);
  // Somebody may have measured it for the map instead.
  const said = parseFloat(t.width ?? '');
  if (!b.measured && said >= 2.5 && said < 40) r.width = tenth(said);
  else if (!b.measured) r.width = tenth(Math.min(30, (ahead + back + (turn ? 1 : 0)) * (fast ? 3.6 : 3.2) + depth() + (bike[0] + bike[1]) * BIKE + (fast ? 1.5 : 0)));
  const free = () => r.width - depth() - (bike[0] + bike[1]) * BIKE;
  // Cars standing nose to the kerb need room behind them.
  if (free() < (r.oneway ? 2.9 : 4.2)) for (const x of park) x[3] = 2.2;
  if (free() < (ahead + back) * 2.6) bike = [0, 0];
  // Some counts include lanes that are for parking most of the day.
  while (free() < (ahead + back + (turn ? 1 : 0)) * 2.65 && (turn || ahead > 1 || back > 1)) {
    if (turn) turn = false;
    else if (ahead >= back) ahead--;
    else back--;
  }
  // Too narrow for cars on both sides: keep the side with more room to stand.
  const least = r.oneway ? 2.7 : 3.4;
  if (free() < least && park.length) {
    const long = (side: number) => park.reduce((s, x) => s + (x[0] === side ? x[2] - x[1] : 0), 0);
    const keep = long(-1) > long(1) ? -1 : 1;
    r.park = park.filter((x) => x[0] === keep);
    if (free() < least) r.park = [];
  }
  r.lanes = [ahead, back];
  if (turn) r.turn = true;
  if (bike[0] || bike[1]) r.bike = bike;
  if (!r.park.length) delete r.park;
  if (t.lane_markings === 'no' || (/^(residential|living_street|unclassified)$/.test(t.highway) && ahead + back <= 2 && !turn && !bike[0] && !bike[1] && t.lane_markings !== 'yes' && !n)) r.plain = true;
  const paved = paths.get(b);
  const usual = fast || HIGHWAY.test(t.highway) ? 0 : paved?.wide ?? 3;
  const walks = (['left', 'right'] as const).map((side) => {
    const tag = t[`sidewalk:${side}`] ?? t['sidewalk:both'] ?? (/^(left|right)$/.test(t.sidewalk ?? '') ? (t.sidewalk === side ? 'yes' : 'no') : t.sidewalk);
    return tag === 'no' || tag === 'none' ? 0 : tenth(usual || (tag ? 3 : 0));
  });
  r.walk = walks as [number, number];
}

// Streets are drawn down the middle of the road, which isn't always where the map has them.
// Corners belong to several streets at once, so each goes to the spot that suits them all best.
const pull = new Map<string, [number, number, number, number, number]>();
const crooked = (b: Block) => b.points.length > 8 && lengthOf(b.points) > 1.3 * gap(b.points[0], b.points.at(-1)!);
for (const b of blocks) {
  const off = b.measured && !crooked(b) ? Math.max(-3, Math.min(3, b.off)) : 0;
  for (let i = 1; i < b.points.length; i++) {
    const e = sub(b.points[i], b.points[i - 1]);
    const len = Math.hypot(...e);
    const [x, y] = [e[1] / len, -e[0] / len];
    for (const p of [b.points[i - 1], b.points[i]]) {
      const m = pull.get(key(p)) ?? [0.15, 0, 0.15, 0, 0];
      pull.set(key(p), [m[0] + x * x, m[1] + x * y, m[2] + y * y, m[3] + x * off, m[4] + y * off]);
    }
  }
}
const moved = (p: Point): Point => {
  const m = pull.get(key(p));
  if (!m) return p;
  const det = m[0] * m[2] - m[1] ** 2;
  const by: Point = [(m[2] * m[3] - m[1] * m[4]) / det, (m[0] * m[4] - m[1] * m[3]) / det];
  const far = Math.hypot(...by);
  const most = Math.min(1, 3 / (far || 1));
  const q: Point = round([p[0] + by[0] * most, p[1] + by[1] * most]);
  return Math.hypot(...q) <= place.radius ? q : p;
};
for (const b of blocks) {
  b.road.points = b.points.map(moved);
  if (crooked(b)) b.road.width = Math.min(b.road.width, 6);
}

// Blocks alike in every way go back to being one street.
const same = (p: Road, q: Road) => p.kind === q.kind && p.name === q.name && !!p.oneway === !!q.oneway && !!p.turn === !!q.turn && !!p.plain === !!q.plain && Math.abs(p.width - q.width) < 0.35
  && [p.lanes, p.bike, p.walk].every((v, i) => String(v) === String([q.lanes, q.bike, q.walk][i])) && String(parkedDepth(p)) === String(parkedDepth(q));
const joined: Road[] = [];
let before: Block | null = null;
for (const b of blocks) {
  const last = joined.at(-1);
  if (last && before && before.tags === b.tags && key(last.points.at(-1)!) === key(b.road.points[0]) && same(last, b.road)) {
    const run = lengthOf(last.points);
    const more = (b.road.park ?? []).map(([s, from, to, d]): [-1 | 1, number, number, number] => [s, tenth(from + run), tenth(to + run), d]);
    if (more.length) last.park = [...(last.park ?? []), ...more];
    last.points.push(...b.road.points.slice(1));
  } else joined.push(b.road);
  before = b;
}

const rest = features.roads.filter((r) => r.kind !== 'major' && r.kind !== 'street').map((r) => ({ ...r, points: r.points.map(moved) }));
features.roads = [...joined, ...rest];
const fitted = fitStreets(features);
closeFans(features);
offRoofs(features);
const body = Object.entries(features).map(([k, list]) => `"${k}":[\n${(list as unknown[]).map((f) => JSON.stringify(f)).join(',\n')}\n]`).join(',\n');
writeFileSync(file, `{\n${body}\n}\n`);
place.sources = [...place.sources.filter((s) => !/kerb/i.test(s)), 'Kerbs, kerb rules and sidewalk widths from the City and County of San Francisco (PDDL)'];
writeFileSync(new URL('place.json', dir), JSON.stringify(place, null, 2) + '\n');
const spaces = joined.reduce((s, r) => s + (r.park ?? []).reduce((v, [, from, to, d]) => v + (to - from) / (d > 3 ? 2.7 : 6.2), 0), 0);
console.log(`${a.id}: ${blocks.length} blocks, ${blocks.filter((b) => b.measured).length} measured, room for ${Math.round(spaces)} parked cars. Kerb rules lie ${strays.length ? middle(strays).toFixed(1) : '?'} m from the kerb. ${fitted} streets moved off a wall.`);
