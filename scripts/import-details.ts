/**
 * Adds street furniture, shops and public transport to a place that's already imported.
 *
 *   npm run details -- --id downtown-san-francisco
 *
 * It replaces the place's details.json.
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { parseArgs } from 'node:util';
import { clipLine, contains, toLocal } from '../src/geo/geometry.ts';
import type { Details, Features, Place, Point, PropKind, Route, RouteKind } from '../src/geo/types.ts';

const { values: a } = parseArgs({ options: { id: { type: 'string' }, from: { type: 'string' }, save: { type: 'string' } } });
if (!a.id) throw new Error('Needs --id, the folder name of an imported place.');
const dir = new URL(`../world/places/${a.id}/`, import.meta.url);
const read = <T>(name: string): T => JSON.parse(readFileSync(new URL(name, dir), 'utf8'));
const place = read<Place>('place.json');
const features = read<Features>('features.json');

interface Element {
  type: 'node' | 'way' | 'relation';
  id: number;
  lat?: number;
  lon?: number;
  tags?: Record<string, string>;
  geometry?: ({ lat: number; lon: number } | null)[];
  members?: { type: string; ref: number; role: string; lat?: number; lon?: number; geometry?: ({ lat: number; lon: number } | null)[] }[];
}

async function download(): Promise<Element[]> {
  const dLat = place.radius / 111_000;
  const dLon = dLat / Math.cos((place.center[0] * Math.PI) / 180);
  const [lat, lon] = place.center;
  const box = [lat - dLat, lon - dLon, lat + dLat, lon + dLon].map((n) => n.toFixed(6));
  const data = `[out:json][timeout:170][bbox:${box}];(node[highway~"^(traffic_signals|stop|bus_stop)$"];node[amenity];node[shop];node[emergency=fire_hydrant];node[railway=subway_entrance];way[railway];rel[route~"^(tram|light_rail|bus|ferry)$"];way[route=ferry];);out geom;`;
  for (const host of ['https://overpass-api.de', 'https://overpass.private.coffee', 'https://overpass-api.de']) {
    const res = await fetch(`${host}/api/interpreter`, { method: 'POST', headers: { 'User-Agent': 'openworld-importer/0.1' }, body: new URLSearchParams({ data }), signal: AbortSignal.timeout(180_000) }).catch(() => null);
    if (res?.ok) return ((await res.json()) as { elements: Element[] }).elements;
    console.warn(`${host} didn’t answer. Trying another.`);
  }
  throw new Error('No map server answered. Try again in a few minutes.');
}
const elements: Element[] = a.from ? JSON.parse(readFileSync(a.from, 'utf8')).elements : await download();
if (a.save) writeFileSync(a.save, JSON.stringify({ elements }));

const round = (p: Point): Point => [Math.round(p[0] * 10) / 10, Math.round(p[1] * 10) / 10];
const local = (g: { lat?: number; lon?: number }) => toLocal(place.center, g.lat!, g.lon!);
const inside = (p: Point) => Math.hypot(...p) < place.radius - 5;
const onLand = (p: Point) => features.land.some((r) => contains(r, ...p));

/** The nearest spot on a street, with the way it runs and how wide it is. */
const streets = features.roads.filter((r) => r.kind === 'major' || r.kind === 'street');
const grid = new Map<string, { a: Point; b: Point; width: number; oneway: boolean }[]>();
for (const r of streets) {
  for (let i = 1; i < r.points.length; i++) {
    const [p, q] = [r.points[i - 1], r.points[i]];
    const steps = Math.ceil(Math.hypot(q[0] - p[0], q[1] - p[1]) / 25) || 1;
    const seen = new Set<string>();
    for (let k = 0; k <= steps; k++) seen.add([0, 1].map((c) => Math.floor((p[c] + ((q[c] - p[c]) * k) / steps) / 25)).join());
    for (const key of seen) grid.set(key, [...(grid.get(key) ?? []), { a: p, b: q, width: r.width, oneway: !!r.oneway }]);
  }
}
function nearStreet(p: Point) {
  let best: { d: number; at: Point; way: Point; width: number; oneway: boolean } | null = null;
  const [x, y] = p.map((v) => Math.floor(v / 25));
  for (let i = x - 1; i <= x + 1; i++) {
    for (let j = y - 1; j <= y + 1; j++) {
      for (const s of grid.get(`${i},${j}`) ?? []) {
        const v = [s.b[0] - s.a[0], s.b[1] - s.a[1]];
        const len = Math.hypot(v[0], v[1]) || 1;
        const t = Math.max(0, Math.min(1, ((p[0] - s.a[0]) * v[0] + (p[1] - s.a[1]) * v[1]) / len ** 2));
        const at: Point = [s.a[0] + v[0] * t, s.a[1] + v[1] * t];
        const d = Math.hypot(at[0] - p[0], at[1] - p[1]);
        if (!best || d < best.d) best = { d, at, way: [v[0] / len, v[1] / len], width: s.width, oneway: s.oneway };
      }
    }
  }
  return best;
}
/** Degrees clockwise from north. */
const bearing = (e: number, n: number) => Math.round(((Math.atan2(e, n) * 180) / Math.PI + 360) % 360);

const props: Details['props'] = {};
/** Things on the kerb face the road, and are moved off it if the map put them in it. */
function put(kind: PropKind, p: Point, given?: string) {
  const s = nearStreet(p);
  let turn = Number.isFinite(Number(given)) && given ? Number(given) : 0;
  if (s && s.d < 20) {
    const side = Math.sign((p[0] - s.at[0]) * s.way[1] - (p[1] - s.at[1]) * s.way[0]) || 1;
    const out: Point = [s.way[1] * side, -s.way[0] * side];
    const least = s.width / 2 + 0.75;
    if (s.d < least) p = [s.at[0] + out[0] * least, s.at[1] + out[1] * least];
    if (!given || !turn) turn = bearing(-out[0], -out[1]);
  }
  if (inside(p) && onLand(p)) (props[kind] ??= []).push([...round(p), turn]);
}

const shops: Details['shops'] = [];
const walls = new Map<string, { a: Point; b: Point; out: Point }[]>();
for (const b of features.buildings) {
  if (b.base > 3) continue;
  const ring = b.rings[0];
  ring.forEach((p, i) => {
    const q = ring[(i + 1) % ring.length];
    const len = Math.hypot(q[0] - p[0], q[1] - p[1]);
    if (len < 2.5) return;
    let out: Point = [(q[1] - p[1]) / len, -(q[0] - p[0]) / len];
    const m: Point = [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2];
    if (contains(ring, m[0] + out[0] * 0.2, m[1] + out[1] * 0.2)) out = [-out[0], -out[1]];
    const steps = Math.ceil(len / 20);
    const seen = new Set<string>();
    for (let k = 0; k <= steps; k++) seen.add([0, 1].map((c) => Math.floor((p[c] + ((q[c] - p[c]) * k) / steps) / 20)).join());
    for (const key of seen) walls.set(key, [...(walls.get(key) ?? []), { a: p, b: q, out }]);
  });
}
/** Hangs a shop's sign on the wall it most likely faces the street from. */
function sign(p: Point, name: string, kind: string, sells?: string) {
  let best: { score: number; at: Point; out: Point; room: number } | null = null;
  const [x, y] = p.map((v) => Math.floor(v / 20));
  for (let i = x - 1; i <= x + 1; i++) {
    for (let j = y - 1; j <= y + 1; j++) {
      for (const w of walls.get(`${i},${j}`) ?? []) {
        const v = [w.b[0] - w.a[0], w.b[1] - w.a[1]];
        const len = Math.hypot(v[0], v[1]);
        const edge = Math.min(0.5, 1.6 / len);
        const t = Math.max(edge, Math.min(1 - edge, ((p[0] - w.a[0]) * v[0] + (p[1] - w.a[1]) * v[1]) / len ** 2));
        const at: Point = [w.a[0] + v[0] * t, w.a[1] + v[1] * t];
        const front: Point = [at[0] + w.out[0] * 3, at[1] + w.out[1] * 3];
        const s = nearStreet(front);
        const score = Math.hypot(at[0] - p[0], at[1] - p[1]) + Math.min(20, s ? Math.max(0, s.d - s.width / 2) : 20) * 0.6;
        if (!best || score < best.score) best = { score, at, out: w.out, room: Math.min(5, 2 * Math.min(t, 1 - t) * len) };
      }
    }
  }
  if (best && best.score < 22 && !shops.some((o) => Math.hypot(o.at[0] - best.at[0], o.at[1] - best.at[1]) < 3)) {
    shops.push({ name: name.slice(0, 40), kind, at: round(best.at), turn: bearing(...best.out), width: Math.round(best.room * 10) / 10, ...(sells && { sells }) });
  }
}

const tunnels = new Set(elements.filter((e) => e.type === 'way' && (e.tags?.tunnel === 'yes' || Number(e.tags?.layer) < 0)).map((e) => e.id));
const routes: Route[] = [];
const names = new Set<string>();
function route(kind: RouteKind, name: string, ref: string, color: string | undefined, line: Point[], stops: Point[]) {
  // Keep the stretches this place can carry: on land for wheels, on water for boats.
  const pieces: Point[][] = [];
  for (const clip of clipLine(line, place.radius - 25)) {
    let run: Point[] = [];
    for (const p of clip) {
      if (kind === 'ferry' || onLand(p)) run.push(p);
      else {
        pieces.push(run);
        run = [];
      }
    }
    pieces.push(run);
  }
  const length = (l: Point[]) => l.reduce((s, p, i) => (i ? s + Math.hypot(p[0] - l[i - 1][0], p[1] - l[i - 1][1]) : 0), 0);
  for (const points of pieces) {
    if (points.length < 2 || length(points) < 350) continue;
    const near = stops.filter((s) => inside(s) && points.some((p, i) => i && Math.hypot((p[0] + points[i - 1][0]) / 2 - s[0], (p[1] + points[i - 1][1]) / 2 - s[1]) < 15 + Math.hypot(p[0] - points[i - 1][0], p[1] - points[i - 1][1]) / 2));
    routes.push({ kind, name, ref, ...(color && /^#[0-9a-f]{6}$/i.test(color) && { color }), points: points.map(round), stops: near.map(round) });
  }
}

for (const e of elements) {
  const t = e.tags ?? {};
  if (e.type === 'node') {
    const p = local(e);
    if (!inside(p)) continue;
    const kind: PropKind | undefined =
      t.emergency === 'fire_hydrant' ? 'hydrant'
      : t.highway === 'stop' ? 'stop'
      : t.highway === 'bus_stop' ? 'shelter'
      : t.railway === 'subway_entrance' ? 'station'
      : ({ bench: 'bench', waste_basket: 'bin', post_box: 'postbox', bicycle_parking: 'rack' } as Record<string, PropKind>)[t.amenity];
    if (kind) put(kind, p, t.direction);
    else if (t.highway === 'traffic_signals') {
      const s = nearStreet(p);
      if (s && s.d < 6) (props.signal ??= []).push([...round(p), bearing(...s.way)]);
    } else if (t.name && (t.shop || /^(restaurant|cafe|bar|pub|fast_food|bank|pharmacy|cinema|theatre|ice_cream)$/.test(t.amenity ?? ''))) sign(p, t.name, t.shop ? 'shop' : t.amenity, (t.shop && t.shop !== 'yes' ? t.shop : t.cuisine)?.split(/[;,]/)[0].trim().slice(0, 24));
  } else if (e.type === 'relation' && t.route) {
    const name = t.name ?? '';
    if (names.has(name) || /owl|express|BART/i.test(name)) continue;
    const kind: RouteKind | null = /cable car/i.test(name) ? 'cable' : /streetcar/i.test(name) ? 'streetcar' : t.route === 'bus' ? 'bus' : t.route === 'ferry' ? null : 'tram';
    // One bus company's local routes are plenty.
    if (!kind || (kind === 'bus' && !/^Muni /.test(name))) continue;
    names.add(name);
    let line: Point[] = [];
    const flush = () => {
      route(kind, name.replace(/^Muni (Metro |Streetcar |Powell|California)?/, (_m, k) => (/Powell|California/.test(k ?? '') ? k : '')).split(':')[0], t.ref ?? '', t.colour, line, stops);
      line = [];
    };
    const stops = (e.members ?? []).filter((m) => m.type === 'node' && m.role.startsWith('stop')).map(local);
    for (const m of e.members ?? []) {
      if (m.type !== 'way' || m.role !== '' || !m.geometry) continue;
      if (tunnels.has(m.ref)) {
        flush();
        continue;
      }
      let g = m.geometry.filter((x) => x !== null).map(local);
      if (g.length < 2) continue;
      const gap = (p: Point, q: Point) => Math.hypot(p[0] - q[0], p[1] - q[1]);
      if (line.length) {
        const end = line.at(-1)!;
        if (gap(end, g.at(-1)!) < gap(end, g[0])) g = g.reverse();
        // The first piece may have been the wrong way round.
        else if (gap(line[0], g[0]) < 2 && gap(end, g[0]) > 2) line.reverse();
        if (gap(line.at(-1)!, g[0]) > 60) flush();
      }
      line.push(...(line.length ? g.slice(1) : g));
    }
    flush();
  } else if (e.type === 'way' && t.route === 'ferry') {
    const line = (e.geometry ?? []).filter((x) => x !== null).map(local);
    route('ferry', t.name ?? 'Ferry', '', undefined, line, [line[0], line.at(-1)!]);
  }
}

const details: Details = { props, shops, routes };
writeFileSync(new URL('details.json', dir), JSON.stringify(details) + '\n');
console.log(`Added ${Object.entries(props).map(([k, l]) => `${l!.length} ${k}`).join(', ')}, ${shops.length} shop signs and ${routes.length} routes:`);
const tally = new Map<string, number>();
for (const r of routes) tally.set(r.kind, (tally.get(r.kind) ?? 0) + 1);
console.log([...tally].map(([k, n]) => `${n} ${k}`).join(', '), '|', routes.filter((r) => r.kind !== 'bus').map((r) => `${r.name} (${r.stops.length} stops)`).join('; '));
