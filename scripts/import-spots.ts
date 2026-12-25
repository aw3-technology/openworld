/**
 * Adds a city's outdoor places, such as parks, viewpoints, hilltops, beaches and public toilets, so the map can find them.
 *
 *   npm run spots -- --city san-francisco [--save raw.json | --from raw.json]
 *
 * It writes world/cities/<city>-spots.json from one OpenStreetMap download that covers every district.
 */
import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { parseArgs } from 'node:util';
import { toLocal } from '../src/geo/geometry.ts';
import type { Place } from '../src/geo/types.ts';

const { values: a } = parseArgs({ options: { city: { type: 'string', default: 'san-francisco' }, from: { type: 'string' }, save: { type: 'string' } } });
const world = new URL('../world/', import.meta.url);
const { name: city } = JSON.parse(readFileSync(new URL(`cities/${a.city}.json`, world), 'utf8')) as { name: string };
const places = readdirSync(new URL('places/', world)).map((d) => new URL(`places/${d}/place.json`, world)).filter((f) => existsSync(f)).map((f) => JSON.parse(readFileSync(f, 'utf8')) as Place).filter((p) => p.city === city);

interface Element { type: string; id: number; lat?: number; lon?: number; center?: { lat: number; lon: number }; tags?: Record<string, string> }
async function download(): Promise<Element[]> {
  const reach = (p: Place) => p.radius / 111_000;
  const wide = (p: Place) => reach(p) / Math.cos((p.center[0] * Math.PI) / 180);
  const box = [Math.min(...places.map((p) => p.center[0] - reach(p))), Math.min(...places.map((p) => p.center[1] - wide(p))), Math.max(...places.map((p) => p.center[0] + reach(p))), Math.max(...places.map((p) => p.center[1] + wide(p)))].map((n) => n.toFixed(5));
  const data = `[out:json][timeout:120][bbox:${box}];(nwr[leisure~"^(park|garden|playground|dog_park|nature_reserve)$"][name];nwr[tourism=viewpoint];nwr[natural~"^(peak|beach)$"][name];nwr[amenity~"^(toilets|drinking_water)$"];);out center tags;`;
  for (const host of ['https://overpass-api.de', 'https://overpass.private.coffee', 'https://overpass-api.de']) {
    const res = await fetch(`${host}/api/interpreter`, { method: 'POST', headers: { 'User-Agent': 'openworld-importer/0.1' }, body: new URLSearchParams({ data }), signal: AbortSignal.timeout(130_000) }).catch(() => null);
    if (res?.ok) return ((await res.json()) as { elements: Element[] }).elements;
    console.warn(`${host} didn’t answer. Trying another.`);
  }
  throw new Error('No map server answered. Try again in a few minutes.');
}
const elements: Element[] = a.from ? JSON.parse(readFileSync(a.from, 'utf8')).elements : await download();
if (a.save) writeFileSync(a.save, JSON.stringify({ elements }));

const spots: { name: string; kind: string; at: [lat: number, lon: number] }[] = [];
for (const { tags: t = {}, ...x } of elements) {
  const [lat, lon] = [x.lat ?? x.center?.lat, x.lon ?? x.center?.lon];
  if (lat === undefined || lon === undefined || /^(private|no|customers)$/.test(t.access ?? '')) continue;
  const kind = t.tourism === 'viewpoint' ? 'viewpoint' : /^(peak|beach)$/.test(t.natural ?? '') ? t.natural : t.leisure ?? t.amenity;
  // “Men” on its own is a door, not a place.
  const name = (kind === 'toilets' && /^(wo)?men/i.test(t.name ?? '') ? '' : t.name?.trim()) || { viewpoint: 'Viewpoint', toilets: 'Public toilet', drinking_water: 'Drinking water' }[kind];
  if (!name || name.length > 80) continue;
  // Only where somebody has built the ground.
  if (!places.some((p) => Math.hypot(...toLocal(p.center, lat, lon)) < p.radius - 40)) continue;
  // One park is often drawn in several pieces.
  const near = (s: (typeof spots)[number]) => s.name === name && s.kind === kind && Math.hypot(...toLocal(s.at, lat, lon)) < (t.name ? 600 : 15);
  if (spots.some(near)) continue;
  spots.push({ name, kind, at: [Number(lat.toFixed(5)), Number(lon.toFixed(5))] });
}
spots.sort((p, q) => p.kind.localeCompare(q.kind) || p.name.localeCompare(q.name) || p.at[0] - q.at[0]);
if (spots.length < 20) throw new Error(`Only ${spots.length} places came back, so nothing was changed.`);
writeFileSync(new URL(`cities/${a.city}-spots.json`, world), `[\n${spots.map((s) => JSON.stringify(s)).join(',\n')}\n]\n`);
console.log(`${city}: ${spots.length} outdoor places.`);
