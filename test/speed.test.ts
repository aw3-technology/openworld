import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { brotliCompressSync, constants } from 'node:zlib';
import type { BufferGeometry } from 'three';
import { expect, test } from 'vitest';
import { farFigure, figureGeometry, FIGURES } from '../src/modules/figures.ts';
import { fineTransit } from '../src/modules/coaches.ts';
import { type CarKind, CARS, carGeometry, farCar, midCar } from '../src/modules/cars.ts';
import { ALL, shapeOf } from '../src/modules/towers.ts';
import { transitShapes } from '../src/modules/transitcenter.ts';
import { BY_HAND } from '../src/modules/tower-ids.ts';
import { buildHouses, compact } from '../src/scene/build.ts';

/** There can be hundreds of these on screen, so a few extra triangles each add up fast. */
const triangles = (g: BufferGeometry) => (g.index ?? g.getAttribute('position')).count / 3;

test('people stay cheap to draw', () => {
  for (const f of FIGURES) {
    expect(triangles(farFigure(f))).toBeLessThan(260);
    expect(triangles(figureGeometry(f, 0.05))).toBeLessThan(4000);
  }
}, 60_000);

test('cars stay cheap to draw', () => {
  for (const kind of Object.keys(CARS) as CarKind[]) {
    expect(triangles(farCar(kind)), kind).toBeLessThan(1200);
    // Two dozen of these at most are drawn at once, and only a handful of the finest.
    expect(triangles(midCar(kind)), kind).toBeLessThan(5500);
    expect(triangles(carGeometry(kind)), kind).toBeLessThan(16_000);
  }
});

test('towers stay cheap to draw, and cheaper from afar', () => {
  let whole = 0;
  for (const t of ALL) {
    const { always, near, far } = shapeOf(t, true);
    expect(always.triangles + near.triangles, `${t} close by`).toBeLessThan(60_000);
    expect(always.triangles + far.triangles, `${t} from afar`).toBeLessThan(9000);
    whole += always.triangles + far.triangles;
  }
  expect(whole, 'the skyline from another district').toBeLessThan(50_000);
}, 30_000);

test('the transit centre stays cheap to draw', () => {
  const { always, near, far } = transitShapes();
  expect(always.triangles + near.triangles).toBeLessThan(40_000);
  expect(always.triangles + far.triangles).toBeLessThan(16_000);
});

test('every hand-made tower stands in for buildings that are on the map', () => {
  const { buildings } = JSON.parse(readFileSync('world/places/downtown-san-francisco/features.json', 'utf8'));
  const known = new Set(buildings.map((b: { id: string }) => b.id.split('#')[0]));
  for (const id of BY_HAND) expect(known.has(id), id).toBe(true);
});

test('buses and cable cars stay cheap to draw', () => {
  // Only a few of these fine ones are drawn at once, close by.
  for (const kind of ['bus', 'tram', 'streetcar', 'cable'] as const) expect(triangles(fineTransit(kind)!), kind).toBeLessThan(18_000);
});

test('no district is too much to download', () => {
  for (const id of readdirSync('world/places')) {
    const folder = `world/places/${id}`;
    if (!existsSync(`${folder}/features.json`)) continue;
    const size = readdirSync(folder).filter((f) => f.endsWith('.json')).reduce((sum, f) => sum + brotliCompressSync(readFileSync(`${folder}/${f}`), { params: { [constants.BROTLI_PARAM_QUALITY]: 4 } }).length, 0);
    expect(size / 1e6, `${id}, in megabytes`).toBeLessThan(3);
  }
}, 120_000);

test('sharing corners changes nothing you can see', () => {
  // Two halves of a wall, then a corner that only looks the same.
  const position = Float32Array.from([0, 0, 0, 1, 0, 0, 1, 1, 0, 0, 0, 0, 1, 1, 0, 0, 1, 0, 0, 1, 0]);
  const kind = Uint8Array.from([1, 1, 1, 1, 1, 1, 2]);
  const s = compact({ position: { array: position.slice(), size: 3, normalized: false }, kind: { array: kind.slice(), size: 1, normalized: false } });
  expect(s.position.array.length / 3).toBe(5);
  const back = [...s.index.array].flatMap((i) => [...s.position.array.slice(i * 3, i * 3 + 3), s.kind.array[i]]);
  expect(back).toEqual([...kind].flatMap((k, i) => [...position.slice(i * 3, i * 3 + 3), k]));
});

test('a district built in parts has every building once', () => {
  const load = (f: string) => JSON.parse(readFileSync(`world/places/golden-gate/${f}.json`, 'utf8'));
  const [place, features, terrain] = [load('place'), load('features'), load('terrain')];
  const seen = ([0, 1] as const).flatMap((half) => buildHouses(place, features, terrain, half).buildings.flatMap((b) => b.owners.map((o) => o.index)));
  expect(seen.sort((a, b) => a - b)).toEqual(features.buildings.map((_: unknown, i: number) => i));
}, 60_000);
