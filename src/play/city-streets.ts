import { toLatLon, toLocal } from '../geo/geometry.ts';
import type { Beyond, Point, Road } from '../geo/types.ts';
import type { Spot } from './finding.ts';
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

/** Shops, parks and everything else worth looking for, from spots.json. Metres from the middle of the city. */
export type CityList = [name: string, kind: string, sells: string, east: number, north: number][];
const lists = new Map<string, Promise<CityList | null>>();
/** The city's places, measured from the middle of the district you're in. */
export async function citySpots(city: string, center: [number, number], here: [number, number]): Promise<Spot[] | null> {
  const id = city.toLowerCase().replace(/[^a-z0-9]+/g, '-');
  let all = lists.get(id);
  if (!all) {
    all = fetch(`/world/cities/${id}/spots.json`).then((r) => (r.ok ? (r.json() as Promise<CityList>) : null)).catch(() => null);
    lists.set(id, all);
    void all.then((r) => r || lists.delete(id));
  }
  const list = await all;
  return list && list.map(([name, kind, sells, e, n]) => ({ name, kind, sells, at: toLocal(here, ...toLatLon(center, [e, n])) }));
}

/** The height of the ground anywhere in the city, evened out between points 50 metres apart. */
export function cityGround(map: Pick<Beyond, 'center' | 'west' | 'south' | 'step' | 'wide' | 'high'>, numbers: ArrayLike<number>, here: [number, number]): (e: number, n: number) => number {
  const [e0, n0] = toLocal(map.center, ...here);
  return (e, n) => {
    const x = Math.min(map.wide - 1.001, Math.max(0, (e + e0 - map.west) / map.step));
    const y = Math.min(map.high - 1.001, Math.max(0, (n + n0 - map.south) / map.step));
    const [i, j] = [Math.floor(x), Math.floor(y)];
    const at = (a: number, b: number) => numbers[(j + b) * map.wide + i + a] / 10;
    const [u, v] = [x - i, y - j];
    return (at(0, 0) * (1 - u) + at(1, 0) * u) * (1 - v) + (at(0, 1) * (1 - u) + at(1, 1) * u) * v;
  };
}
