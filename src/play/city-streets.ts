import { toLatLon, toLocal } from '../geo/geometry.ts';
import type { Point, Road } from '../geo/types.ts';
import { Streets } from './streets.ts';

/** A whole city's streets, from roads.json. */
export interface CityRoads {
  center: [number, number];
  names: string[];
  /** For each: 1 if major plus 2 if one-way, which name, then its points in tenths of a metre, each measured from the last. */
  roads: number[][];
}

/** The city's streets, measured from the middle of the district you're in. */
export function unpack({ center, names, roads }: CityRoads, here: [number, number]): Road[] {
  return roads.map(([look, name, ...steps]) => {
    const points: Point[] = [];
    let [e, n] = [0, 0];
    for (let i = 0; i < steps.length; i += 2) {
      e += steps[i];
      n += steps[i + 1];
      points.push(toLocal(here, ...toLatLon(center, [e / 10, n / 10])));
    }
    return { kind: look & 1 ? 'major' : 'street', name: names[name], width: 8, oneway: !!(look & 2), points };
  });
}

const loaded = new Map<string, Promise<CityRoads | null>>();
/** Every street in the city, as lines. Loads the first time something needs them. */
export async function cityRoads(city: string, here: [number, number]): Promise<Road[] | null> {
  const id = city.toLowerCase().replace(/[^a-z0-9]+/g, '-');
  let all = loaded.get(id);
  if (!all) {
    all = fetch(`/world/cities/${id}/roads.json`).then((r) => (r.ok ? (r.json() as Promise<CityRoads>) : null)).catch(() => null);
    loaded.set(id, all);
    void all.then((r) => r || loaded.delete(id));
  }
  const roads = await all;
  return roads && unpack(roads, here);
}
/** The same, joined up for finding the way. */
export async function cityStreets(city: string, here: [number, number]): Promise<Streets | null> {
  const roads = await cityRoads(city, here);
  return roads && new Streets(roads, 1.2);
}
