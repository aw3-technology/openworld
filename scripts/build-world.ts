/** Checks every place in world/places and publishes them, with an index, to public/world. */
import { createHash } from 'node:crypto';
import { cpSync, mkdirSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import type { Place } from '../src/geo/types.ts';
import { validatePlace } from '../src/geo/validate.ts';
import { buildAbout } from './build-about.ts';
import { buildBeyond, order } from './build-beyond.ts';

const from = new URL('../world/places/', import.meta.url);
const to = new URL('../public/world/', import.meta.url);
const places: Place[] = [];
let failed = false;

for (const entry of readdirSync(from, { withFileTypes: true })) {
  if (!entry.isDirectory()) continue;
  const dir = new URL(`${entry.name}/`, from);
  try {
    const place = JSON.parse(readFileSync(new URL('place.json', dir), 'utf8'));
    const file = new URL('features.json', dir);
    const problems = validatePlace(
      entry.name,
      place,
      JSON.parse(readFileSync(file, 'utf8')),
      JSON.parse(readFileSync(new URL('terrain.json', dir), 'utf8')),
    );
    if (statSync(file).size > 12_000_000) problems.push('features.json must be under 12 MB');
    for (const p of problems) console.error(`${entry.name}: ${p}`);
    if (problems.length) failed = true;
    else {
      const all = createHash('sha256');
      for (const f of readdirSync(dir).sort()) if (f.endsWith('.json')) all.update(f).update(readFileSync(new URL(f, dir)));
      places.push({ ...place, made: all.digest('hex').slice(0, 12) });
    }
  } catch (e) {
    console.error(`${entry.name}: ${(e as Error).message}`);
    failed = true;
  }
}
if (failed) process.exit(1);

rmSync(to, { recursive: true, force: true });
mkdirSync(to, { recursive: true });
cpSync(from, new URL('places/', to), { recursive: true });
const root = new URL('../world/', import.meta.url);
const cities = readdirSync(new URL('cities/', root)).filter((f) => f.endsWith('.json') && !/-(around|spots)\.json$/.test(f)).map((f) => f.slice(0, -5));
const ordered = order(places, root, cities);
writeFileSync(new URL('index.json', to), JSON.stringify(ordered));
writeFileSync(new URL('about.json', to), JSON.stringify(buildAbout(ordered, root)));
for (const id of cities) await buildBeyond(id, places, root, to);
console.log(`World ready: ${places.length} ${places.length === 1 ? 'place' : 'places'}.`);
