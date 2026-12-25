import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { toLocal } from '../src/geo/geometry.ts';
import type { Point } from '../src/geo/types.ts';

/**
 * The city surveys from an older reference (NAD 83), so its kerbs and trees land 1.5 m east and 0.6 m south
 * of OpenStreetMap. Measured across 100,000 pairs of kerbs, and the same in every part of the city.
 */
const DRIFT: Point = [1.54, -0.64];
/** A spot from the city's own data, lined up with the map. */
export function onMap(center: [number, number], lat: number, lon: number): Point {
  const [e, n] = toLocal(center, lat, lon);
  return [e - DRIFT[0], n - DRIFT[1]];
}

/** A whole dataset from data.sf.gov, a page at a time, kept on disk. */
export async function dataset<T>(keep: string, id: string, query: Record<string, string>, most = 50_000): Promise<T[]> {
  const file = `${keep}/sf-${id}.json`;
  if (existsSync(file)) return JSON.parse(readFileSync(file, 'utf8'));
  const all: T[] = [];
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
    if (page.length < most) break;
  }
  if (!all.length) throw new Error(`The city’s data service has nothing in ${id}. Check whether it has moved.`);
  writeFileSync(file, JSON.stringify(all));
  return all;
}
