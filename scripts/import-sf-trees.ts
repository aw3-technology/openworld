/**
 * San Francisco only: every street tree the city looks after, with its real species.
 * Public domain (PDDL), from San Francisco Public Works.
 *
 *   npm run trees -- --id downtown-san-francisco [--from saved.json]
 *
 * It replaces the place's trees.json. Trees in parks still come from OpenStreetMap.
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { parseArgs } from 'node:util';
import { contains } from '../src/geo/geometry.ts';
import type { Features, Place, StreetTrees } from '../src/geo/types.ts';
import { onMap } from './sf-data.ts';

const { values: a } = parseArgs({ options: { id: { type: 'string' }, from: { type: 'string' }, save: { type: 'string' } } });
if (!a.id) throw new Error('Needs --id, the folder name of an imported place.');
const dir = new URL(`../world/places/${a.id}/`, import.meta.url);
const place: Place = JSON.parse(readFileSync(new URL('place.json', dir), 'utf8'));
const features: Features = JSON.parse(readFileSync(new URL('features.json', dir), 'utf8'));

type Row = { species?: string; latitude?: string; longitude?: string; mapdbh?: string };
async function download(): Promise<Row[]> {
  const dLat = place.radius / 111_000;
  const dLon = dLat / Math.cos((place.center[0] * Math.PI) / 180);
  const url = new URL('https://data.sf.gov/resource/tkzw-k3nq.json');
  const between = (name: string, middle: number, by: number) => `${name} between ${(middle - by).toFixed(5)} and ${(middle + by).toFixed(5)}`;
  url.searchParams.set('$select', 'species,latitude,longitude,mapdbh');
  url.searchParams.set('$where', `${between('latitude', place.center[0], dLat)} and ${between('longitude', place.center[1], dLon)}`);
  url.searchParams.set('$limit', '80000');
  const res = await fetch(url, { signal: AbortSignal.timeout(120_000) });
  if (!res.ok) throw new Error(`The city’s data service answered ${res.status}.`);
  return res.json() as Promise<Row[]>;
}
const rows: Row[] = a.from ? JSON.parse(readFileSync(a.from, 'utf8')) : await download();
if (!rows.length) console.warn('The city’s data service found no trees here. Check whether it has changed.');
if (a.save && rows.length) writeFileSync(a.save, JSON.stringify(rows));

const species: string[] = [];
const trees: StreetTrees['trees'] = [];
const taken = new Set<string>();
for (const r of rows) {
  const name = (r.species ?? '').split('::')[0].trim();
  if (/^(planting site|stump|paved over|private shrub|shrub|potential)/i.test(name) || !r.latitude || !r.longitude) continue;
  const [e, n] = onMap(place.center, Number(r.latitude), Number(r.longitude)).map((v) => Math.round(v * 10) / 10);
  if (Math.hypot(e, n) > place.radius - 5 || !features.land.some((l) => contains(l, e, n))) continue;
  const spot = `${Math.round(e / 1.5)},${Math.round(n / 1.5)}`;
  if (taken.has(spot)) continue;
  taken.add(spot);
  let k = species.indexOf(name);
  if (k < 0) k = species.push(name) - 1;
  trees.push([e, n, k, Math.min(60, Number(r.mapdbh) || 0)]);
}
writeFileSync(new URL('trees.json', dir), JSON.stringify({ source: 'San Francisco Street Tree Inventory, San Francisco Public Works (PDDL)', species, trees } satisfies StreetTrees));
console.log(`${trees.length} trees of ${species.length} kinds.`);
