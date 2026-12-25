/** Joins every district's streets into one map of the city, for finding the way from any part of it to any other. */
import { readFileSync, writeFileSync } from 'node:fs';
import { toLatLon, toLocal } from '../src/geo/geometry.ts';
import type { Bridge, Features, Place, Point } from '../src/geo/types.ts';
import type { CityRoads } from '../src/play/city-streets.ts';

/** How far a point may move when a bend is straightened, in metres. */
const SLACK = 0.8;

function straighten(line: Point[]): Point[] {
  if (line.length < 3) return line;
  const [a, b] = [line[0], line.at(-1)!];
  const long = Math.hypot(b[0] - a[0], b[1] - a[1]);
  let [most, at] = [0, 0];
  for (let i = 1; i < line.length - 1; i++) {
    const [e, n] = [line[i][0] - a[0], line[i][1] - a[1]];
    const off = long < 0.01 ? Math.hypot(e, n) : Math.abs(e * (b[1] - a[1]) - n * (b[0] - a[0])) / long;
    if (off > most) [most, at] = [off, i];
  }
  return most <= SLACK ? [a, b] : [...straighten(line.slice(0, at + 1)).slice(0, -1), ...straighten(line.slice(at))];
}

export function cityRoads(center: [number, number], places: Place[], features: (p: Place) => Pick<Features, 'roads'>, bridges: Bridge[]): CityRoads {
  const shift = places.map((p) => toLocal(center, ...p.center));
  /** Districts overlap, so each stretch belongs to the one that reaches furthest past it. */
  const owner = (p: Point) => {
    let [best, room] = [-1, -Infinity];
    places.forEach((d, k) => {
      const r = d.radius - Math.hypot(p[0] - shift[k][0], p[1] - shift[k][1]);
      if (r > room) [best, room] = [k, r];
    });
    return best;
  };
  type Piece = { major: boolean; name: string; oneway: boolean; points: Point[] };
  const pieces: Piece[] = [];
  places.forEach((p, k) => {
    for (const r of features(p).roads) {
      if (r.kind !== 'major' && r.kind !== 'street') continue;
      const line = r.points.map((q) => toLocal(center, ...toLatLon(p.center, q)));
      let run: Point[] = [];
      const end = () => {
        if (run.length > 1) pieces.push({ major: r.kind === 'major', name: r.name ?? '', oneway: !!r.oneway, points: run });
        run = [];
      };
      for (let i = 1; i < line.length; i++) {
        const [a, b] = [line[i - 1], line[i]];
        if (owner([(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]) !== k) end();
        else run.length ? run.push(b) : (run = [a, b]);
      }
      end();
    }
  });
  // Bridges meet the street nearest to each end.
  const key = (p: Point) => `${Math.round(p[0])},${Math.round(p[1])}`;
  const up = new Map<string, string>();
  const root = (k: string): string => {
    while (up.get(k) !== k) up.set(k, up.get(up.get(k)!)!), (k = up.get(k)!);
    return k;
  };
  for (const { points } of pieces) points.forEach((p, i) => {
    if (!up.has(key(p))) up.set(key(p), key(p));
    if (i) up.set(root(key(p)), root(key(points[i - 1])));
  });
  const sizes = new Map<string, number>();
  for (const k of up.keys()) sizes.set(root(k), (sizes.get(root(k)) ?? 0) + 1);
  // Not a scrap of freeway that joins nothing.
  const ends = pieces.flatMap((p) => p.points).filter((p) => sizes.get(root(key(p)))! > 50);
  for (const b of bridges) {
    const line = b.points.map(([e, n]): Point => [e, n]);
    const near = (p: Point) => ends.reduce((best, q) => (Math.hypot(q[0] - p[0], q[1] - p[1]) < Math.hypot(best[0] - p[0], best[1] - p[1]) ? q : best));
    for (const [p, put] of [[line[0], (q: Point) => line.unshift(q)], [line.at(-1)!, (q: Point) => line.push(q)]] as const) {
      const q = near(p);
      if (Math.hypot(q[0] - p[0], q[1] - p[1]) < 700) put(q);
    }
    pieces.push({ major: true, name: b.name, oneway: false, points: line });
  }
  // Corners stay exactly where they are; only the bends between them are straightened.
  const uses = new Map<string, number>();
  for (const p of pieces) p.points.forEach((q, i) => uses.set(key(q), (uses.get(key(q)) ?? 0) + (i && i < p.points.length - 1 ? 1 : 2)));
  const names = [...new Set(pieces.map((p) => p.name))];
  const roads = pieces.map((p) => {
    const kept: Point[] = [];
    let from = 0;
    for (let i = 1; i < p.points.length; i++) {
      if (uses.get(key(p.points[i]))! < 2 && i < p.points.length - 1) continue;
      kept.push(...straighten(p.points.slice(from, i + 1)).slice(from ? 1 : 0));
      from = i;
    }
    const out = [(p.major ? 1 : 0) + (p.oneway ? 2 : 0), names.indexOf(p.name)];
    let [e, n] = [0, 0];
    for (const q of kept) {
      const [x, y] = [Math.round(q[0] * 10), Math.round(q[1] * 10)];
      out.push(x - e, y - n);
      [e, n] = [x, y];
    }
    return out;
  });
  return { center, names, roads };
}

if (import.meta.main) {
  const root = new URL('../world/', import.meta.url);
  const read = (path: string) => JSON.parse(readFileSync(new URL(path, root), 'utf8'));
  const { readdirSync } = await import('node:fs');
  const places: Place[] = readdirSync(new URL('places/', root), { withFileTypes: true }).filter((d) => d.isDirectory()).map((d) => read(`places/${d.name}/place.json`));
  for (const file of readdirSync(new URL('cities/', root)).filter((f) => f.endsWith('.json') && !f.endsWith('-around.json'))) {
    const city = read(`cities/${file}`);
    const made = cityRoads(city.around.center, places.filter((p) => p.city === city.name), (p) => read(`places/${p.id}/features.json`), city.bridges ?? []);
    writeFileSync(new URL(`../public/world/cities/${file.slice(0, -5)}/roads.json`, import.meta.url), JSON.stringify(made));
    console.log(`${city.name}: ${made.roads.length} stretches of street.`);
  }
}
