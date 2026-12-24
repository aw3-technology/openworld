/**
 * San Francisco only: what the city has on record about each building. Its measured height,
 * the year it was built, what it's used for, and whether it's an official landmark.
 *
 *   npm run records -- --id downtown-san-francisco [--keep ./downloads]
 *
 * It writes the place's records.json and leaves features.json alone. The downloads cover the
 * whole city, so they're kept and shared by every district.
 *
 * Property values, sales and exemptions are public too, but nobody needs them to draw a house,
 * so they're never downloaded.
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { parseArgs } from 'node:util';
import { contains, signedArea, toLocal } from '../src/geo/geometry.ts';
import { USES, type Records, type Use } from '../src/geo/records.ts';
import type { Features, Place, Point, Ring } from '../src/geo/types.ts';

const { values: a } = parseArgs({ options: { id: { type: 'string' }, keep: { type: 'string', default: './downloads' } } });
if (!a.id) throw new Error('Needs --id, the folder name of an imported place.');
const dir = new URL(`../world/places/${a.id}/`, import.meta.url);
const place: Place = JSON.parse(readFileSync(new URL('place.json', dir), 'utf8'));
const features: Features = JSON.parse(readFileSync(new URL('features.json', dir), 'utf8'));
mkdirSync(a.keep, { recursive: true });

/** A whole dataset, a page at a time, kept on disk. */
async function dataset<T>(id: string, query: Record<string, string>): Promise<T[]> {
  const file = `${a.keep}/sf-${id}.json`;
  if (existsSync(file)) return JSON.parse(readFileSync(file, 'utf8'));
  const all: T[] = [];
  const most = 50_000;
  for (;;) {
    const url = new URL(`https://data.sf.gov/resource/${id}.json`);
    for (const [k, v] of Object.entries({ ...query, $order: ':id', $limit: `${most}`, $offset: `${all.length}` })) url.searchParams.set(k, v);
    let page: T[] | null = null;
    for (let attempt = 1; !page; attempt++) {
      try {
        const res = await fetch(url, { headers: { 'User-Agent': 'openworld-importer/0.1' }, signal: AbortSignal.timeout(180_000) });
        if (!res.ok) throw new Error(`answered ${res.status}`);
        page = (await res.json()) as T[];
      } catch (e) {
        if (attempt > 4) throw new Error(`The city’s data service failed: ${(e as Error).message}`);
        await new Promise((r) => setTimeout(r, 4000 * attempt));
      }
    }
    all.push(...page);
    console.log(`${id}: ${all.length} rows`);
    if (page.length < most) break;
  }
  if (!all.length) throw new Error(`The city’s data service has nothing in ${id}. Check whether it has moved.`);
  writeFileSync(file, JSON.stringify(all));
  return all;
}

type Shape = { coordinates: [number, number][][][] };
interface Print { mblr?: string; hgt_mediancm?: string; shape?: Shape }
interface Lot { parcel_number: string; use_code?: string; year_property_built?: string; number_of_stories?: string; number_of_units?: string; the_geom?: { coordinates: [number, number] } }
interface Listed { the_geom?: Shape; landmarkno?: string; name?: string; yearbuilt?: string; style?: string; archbuild?: string }

const prints = await dataset<Print>('ynuv-fyni', { $select: 'mblr,hgt_mediancm,shape' });
const lots = await dataset<Lot>('wv5m-vpq2', {
  $select: 'parcel_number,use_code,year_property_built,number_of_stories,number_of_units,the_geom',
  $where: 'closed_roll_year = 2025',
});
const listed = await dataset<Listed>('rzic-39gi', { $select: 'the_geom,landmarkno,name,yearbuilt,style,archbuild' });

/** Things filed by where they are, to find what's at a spot. */
class Grid<T> {
  private cells = new Map<string, T[]>();
  private size = 40;
  add(ring: Ring, thing: T) {
    const xs = ring.map((p) => Math.floor(p[0] / this.size));
    const ys = ring.map((p) => Math.floor(p[1] / this.size));
    for (let x = Math.min(...xs); x <= Math.max(...xs); x++) for (let y = Math.min(...ys); y <= Math.max(...ys); y++) {
      const key = `${x},${y}`;
      const cell = this.cells.get(key);
      if (cell) cell.push(thing);
      else this.cells.set(key, [thing]);
    }
  }
  at([e, n]: Point): T[] {
    return this.cells.get(`${Math.floor(e / this.size)},${Math.floor(n / this.size)}`) ?? [];
  }
}
const ringsOf = (s?: Shape): Ring[] => (s?.coordinates ?? []).map((poly) => poly[0].map(([lon, lat]) => toLocal(place.center, lat, lon)));
const near = (r: Ring) => r.some((p) => Math.hypot(...p) < place.radius + 80);

interface Known { ring: Ring; height: number; lot: string }
const measured = new Grid<Known>();
for (const p of prints) for (const ring of ringsOf(p.shape)) if (near(ring)) measured.add(ring, { ring, height: Number(p.hgt_mediancm) / 100 || 0, lot: (p.mblr ?? '').replace(/^SF/, '') });
const marks = new Grid<{ ring: Ring; mark: Listed }>();
for (const mark of listed) for (const ring of ringsOf(mark.the_geom)) if (near(ring)) marks.add(ring, { ring, mark });

const usable = (l: Lot) => Number(l.year_property_built) >= 1776 && Number(l.year_property_built) <= new Date().getFullYear();
const byLot = new Map(lots.map((l) => [l.parcel_number, l]));
/** Flats sold one by one each have a lot of their own, all at the same spot. */
const spots = new Grid<{ at: Point; lot: Lot }>();
for (const lot of lots) {
  if (!lot.the_geom) continue;
  const [lon, lat] = lot.the_geom.coordinates;
  const at = toLocal(place.center, lat, lon);
  if (Math.hypot(...at) < place.radius + 80) spots.add([at], { at, lot });
}

/** Points spread evenly inside an outline. */
function inside(rings: Ring[]): Point[] {
  const [xs, ys] = [0, 1].map((k) => rings[0].map((p) => p[k]));
  const [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
  const step = Math.max(0.7, Math.sqrt(((x1 - x0) * (y1 - y0)) / 120));
  const out: Point[] = [];
  for (let x = x0 + step / 2; x < x1; x += step) for (let y = y0 + step / 2; y < y1; y += step) {
    if (contains(rings[0], x, y) && !rings.slice(1).some((h) => contains(h, x, y))) out.push([x, y]);
  }
  return out;
}
const most = <T,>(counts: Map<T, number>): [T, number] | undefined => [...counts].sort((p, q) => q[1] - p[1])[0];
const count = <T,>(m: Map<T, number>, k: T, by = 1) => m.set(k, (m.get(k) ?? 0) + by);

const out: Records = {
  source: 'Building Footprints and Assessor Secured Property Tax Rolls (PDDL), and Article 10 Landmarks, City and County of San Francisco',
  buildings: {},
  landmarks: {},
};
let [heights, years] = [0, 0];
for (const b of features.buildings) {
  const points = inside(b.rings);
  if (!points.length) continue;
  const over = new Map<Known, number>();
  const official = new Map<Listed, number>();
  for (const p of points) {
    const k = measured.at(p).find((m) => contains(m.ring, ...p));
    if (k) count(over, k);
    const m = marks.at(p).find((x) => contains(x.ring, ...p));
    if (m) count(official, m.mark);
  }
  const covered = [...over.values()].reduce((s, n) => s + n, 0);
  const main = most(over)?.[0];
  let lot = main && byLot.get(main.lot);
  if (!lot || !usable(lot)) {
    const here = spots.at(points[Math.floor(points.length / 2)]).filter((s) => contains(b.rings[0], ...s.at) && usable(s.lot));
    const year = most(here.reduce((m, s) => count(m, s.lot.year_property_built), new Map<string | undefined, number>()));
    lot = here.find((s) => s.lot.year_property_built === year?.[0])?.lot;
  }
  const year = lot && usable(lot) ? Number(lot.year_property_built) : 0;
  // The heights were measured in 2010, so they say nothing about anything newer.
  // With no year to go by, the outline has to be the same one, or it may have been rebuilt.
  const alike = main ? Math.abs(signedArea(main.ring)) / Math.max(1, Math.abs(signedArea(b.rings[0]))) : 0;
  const same = covered > points.length * 0.6 && (year ? year < 2009 : alike > 0.75 && alike < 1.33);
  const tall = [...over].filter(([k]) => k.height >= 2.4);
  const share = tall.reduce((s, [, n]) => s + n, 0);
  const height = same && share > points.length * 0.5 ? Math.round((tall.reduce((s, [k, n]) => s + k.height * n, 0) / share) * 10) / 10 : 0;
  const use = lot?.use_code && lot.use_code in USES ? (lot.use_code as Use) : '';
  if (height || year || use) out.buildings[b.id] = [height, year, use, Math.min(60, Number(lot?.number_of_stories) || 0), Math.min(2000, Number(lot?.number_of_units) || 0)];
  if (height && b.estimated) heights++;
  if (year) years++;
  const mark = most(official);
  if (mark && mark[1] > points.length * 0.6 && mark[0].name && Number(mark[0].landmarkno) && b.base <= 0) {
    const { name, landmarkno, yearbuilt, style, archbuild } = mark[0];
    const real = (v?: string) => (v && !/^(n\/?a|unknown|none|various)\.?$|\?/i.test(v.trim()) ? v.replace(/\s+/g, ' ').trim() : undefined);
    out.landmarks[b.id] = { name: name.replace(/\s+/g, ' ').trim(), number: Number(landmarkno) || 0, year: Number(yearbuilt) || undefined, style: real(style), by: real(archbuild) };
  }
}
// Some landmarks are street lamps or whole blocks, drawn over everything around them.
const shared = new Map<number, number>();
for (const l of Object.values(out.landmarks)) count(shared, l.number);
for (const [id, l] of Object.entries(out.landmarks)) if (shared.get(l.number)! > 12) delete out.landmarks[id];
const rows = (o: object) => Object.entries(o).map(([k, v]) => `${JSON.stringify(k)}:${JSON.stringify(v)}`).join(',\n');
writeFileSync(new URL('records.json', dir), `{\n"source":${JSON.stringify(out.source)},\n"buildings":{\n${rows(out.buildings)}\n},\n"landmarks":{\n${rows(out.landmarks)}\n}\n}\n`);
const guessed = features.buildings.filter((b) => b.estimated).length;
console.log(`${a.id}: ${years} of ${features.buildings.length} buildings have a year, ${heights} of ${guessed} guessed heights are now measured, and ${Object.keys(out.landmarks).length} are official landmarks.`);
