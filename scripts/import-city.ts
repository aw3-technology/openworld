/**
 * Builds a whole city as overlapping districts, listed in world/cities.
 *
 *   npm run city -- --city san-francisco --keep ./downloads [--only marina,mission]
 *
 * Each district is an ordinary place. Downloads are kept, so running it again only
 * fetches what's missing.
 */
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { parseArgs } from 'node:util';
import { toLocal } from '../src/geo/geometry.ts';

const { values: a } = parseArgs({ options: { city: { type: 'string' }, keep: { type: 'string', default: './downloads' }, only: { type: 'string' } } });
if (!a.city) throw new Error('Needs --city, a file name in world/cities.');
interface District { id: string; name: string; at: [number, number]; radius: number; spawn: [number, number]; heading: number; /** Hills with hardly a tree on them. */ open?: boolean }
const city: { name: string; region: string; timezone: string; by: string; districts: District[] } = JSON.parse(readFileSync(new URL(`../world/cities/${a.city}.json`, import.meta.url), 'utf8'));
mkdirSync(a.keep, { recursive: true });
const only = a.only?.split(',');
const script = (name: string) => new URL(name, import.meta.url).pathname;
const failed: string[] = [];

for (const d of city.districts) {
  if (only && !only.includes(d.id)) continue;
  console.log(`\n${d.name}`);
  const run = (name: string, args: string[], kept: string) => {
    const file = `${a.keep}/${d.id}-${kept}.json`;
    const r = spawnSync(process.execPath, ['--max-old-space-size=6000', script(name), ...args, existsSync(file) ? '--from' : '--save', file], { stdio: 'inherit' });
    if (r.status) throw new Error(name);
  };
  try {
    const spawn = toLocal(d.at, ...d.spawn).map(Math.round).join();
    run('import-place.ts', ['--id', d.id, '--name', d.name, '--region', city.region, '--city', city.name, '--at', d.at.join(), '--radius', `${d.radius}`, '--timezone', city.timezone, `--spawn=${spawn}`, '--heading', `${d.heading}`, '--by', city.by], 'map');
    if (spawnSync(process.execPath, [script('import-cover.ts'), '--id', d.id, ...(d.open ? ['--open'] : [])], { stdio: 'inherit' }).status) throw new Error('import-cover.ts');
    run('import-details.ts', ['--id', d.id], 'details');
    if (a.city === 'san-francisco') run('import-sf-trees.ts', ['--id', d.id], 'trees');
    if (a.city === 'san-francisco') {
      // The city's records cover every district, so one download serves them all.
      const r = spawnSync(process.execPath, ['--max-old-space-size=6000', script('import-sf-records.ts'), '--id', d.id, '--keep', a.keep!], { stdio: 'inherit' });
      if (r.status) throw new Error('import-sf-records.ts');
      const s = spawnSync(process.execPath, ['--max-old-space-size=6000', script('import-sf-streets.ts'), '--id', d.id, '--keep', a.keep!], { stdio: 'inherit' });
      if (s.status) throw new Error('import-sf-streets.ts');
    }
  } catch (e) {
    failed.push(d.id);
    console.error(`${d.id} stopped at ${(e as Error).message}. Run this again to retry it.`);
  }
}
writeFileSync(`${a.keep}/failed.json`, JSON.stringify(failed));
if (failed.length) process.exit(1);
