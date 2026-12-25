import { readFileSync } from 'node:fs';
import { expect, test } from 'vitest';
import { closeFans, fitStreets } from '../scripts/fit-streets.ts';
import { bays, lanesFor, layout, OffStreet } from '../src/geo/street.ts';
import type { Details, Features, Place, Point, Road, StreetTrees, Terrain } from '../src/geo/types.ts';
import type { Site } from '../src/modules/layer.ts';
import { Parked } from '../src/modules/parked.ts';
import { buildKerbs } from '../src/scene/build.ts';
import { flows } from '../src/sim/flow.ts';

const load = <T>(id: string, name: string): T => JSON.parse(readFileSync(`world/places/${id}/${name}.json`, 'utf8'));
const street = (more: Partial<Road>): Road => ({ kind: 'street', width: 12, points: [[0, 0], [100, 0]], lanes: [1, 1], ...more });

test('parked cars have their own strip, and traffic shares what is left', () => {
  const l = layout(street({ park: [[1, 10, 90, 2.2], [-1, 10, 90, 2.2]] }));
  expect(l.lanes.map((x) => [+x.at.toFixed(2), x.way])).toEqual([[-1.9, -1], [1.9, 1]]);
  expect(l.lines).toEqual([{ at: 0, look: 'middle' }]);
  // Parking on one side only pushes the middle line over.
  expect(layout(street({ park: [[1, 10, 90, 2.2]] })).middle).toBeCloseTo(-1.1);
  expect(lanesFor(street({ oneway: true, lanes: [3, 0], width: 9 }), 1)).toEqual([-3, 0, 3]);
});

test('cars park facing the way traffic goes, on both kinds of street', () => {
  const park: Road['park'] = [[1, 10, 90, 2.2], [-1, 10, 90, 2.2]];
  const heads = (r: Road) => bays(r).map(({ a, b }) => Math.sign(b[0] - a[0]));
  expect(heads(street({ park }))).toEqual([1, -1]);
  expect(heads(street({ park, oneway: true, lanes: [1, 0] }))).toEqual([1, 1]);
});

test('things in the road move to the kerb, or go if they are well out', () => {
  const off = new OffStreet([street({})]);
  expect(off.clear([50, 5.5], 0.5, 2)).toEqual([50, expect.closeTo(6.52)]);
  expect(off.clear([50, 1], 0.5, 2)).toBeNull();
  expect(off.clear([50, 9], 0.5, 2)).toEqual([50, 9]);
});

for (const id of ['downtown-san-francisco', 'mission', 'west-portal']) test(`the streets of ${id} are clear`, () => {
  const [place, f, terrain, details, planted] = [load<Place>(id, 'place'), load<Features>(id, 'features'), load<Terrain>(id, 'terrain'), load<Details>(id, 'details'), load<StreetTrees>(id, 'trees')];
  const streets = new OffStreet(f.roads);
  const all: Point[] = [...planted.trees.map(([e, n]): Point => [e, n]), ...f.trees];
  const stood = all.map((p) => streets.clear(p, 0.55, 2.4)).filter((p) => p !== null);
  expect(stood.filter((p) => streets.has(p, 0.4))).toHaveLength(0);

  const lanes = flows(f.roads, details.props.signal ?? []);
  const { hydrant = [], shelter = [], station = [], signal = [], stop = [] } = details.props;
  const clear = [...[...hydrant, ...shelter, ...station, ...signal, ...stop].map(([e, n]): Point => [e, n]), ...details.routes.flatMap((r) => r.stops), ...f.roads.filter((r) => r.kind === 'crossing').flatMap((r) => r.points)];
  const parked = new Parked({ ground: () => 0 } as unknown as Site);
  for (const _ of parked.fill(buildKerbs(place, f, terrain, details.props).parking, clear, lanes));
  const cars = parked.all();
  // Every bit of every lane, in squares, to find the traffic beside each car.
  const near = new Map<string, [Point, Point][]>();
  for (const l of lanes) for (let i = 1; i < l.points.length; i++) {
    const [a, b] = [l.points[i - 1], l.points[i]];
    const steps = Math.ceil((l.lengths[i] - l.lengths[i - 1]) / 8) || 1;
    const seen = new Set<string>();
    for (let k = 0; k <= steps; k++) seen.add(`${Math.floor((a[0] + ((b[0] - a[0]) * k) / steps) / 12)},${Math.floor((a[1] + ((b[1] - a[1]) * k) / steps) / 12)}`);
    for (const key of seen) near.set(key, [...(near.get(key) ?? []), [a, b]]);
  }
  let [wrong, hit, nosed] = [0, 0, 0];
  for (const { spot } of cars) {
    let best = { d: Infinity, angle: 0 };
    const [x, y] = [Math.floor(spot.east / 12), Math.floor(spot.north / 12)];
    for (let i = x - 1; i <= x + 1; i++) for (let j = y - 1; j <= y + 1; j++) for (const [a, b] of near.get(`${i},${j}`) ?? []) {
      const [dx, dy] = [b[0] - a[0], b[1] - a[1]];
      const t = Math.max(0, Math.min(1, ((spot.east - a[0]) * dx + (spot.north - a[1]) * dy) / (dx * dx + dy * dy || 1)));
      const d = Math.hypot(a[0] + dx * t - spot.east, a[1] + dy * t - spot.north);
      if (d < best.d) best = { d, angle: Math.atan2(dy, dx) };
    }
    const with_ = Math.cos(best.angle - spot.turn!);
    if (Math.abs(with_) < 0.6) nosed++;
    else if (with_ < 0 && best.d < 6) wrong++;
    if (best.d < 1.6) hit++;
  }
  console.log({ id, trees: all.length, leftOff: all.length - stood.length, moved: stood.length - all.filter((p) => !streets.has(p, 0.55)).length, cars: cars.length, nosed, wrong, hit });
  expect(all.length - stood.length).toBeLessThan(all.length * 0.06);
  // The way is checked at both ends and the middle of a car, so one on a tight bend can sit a touch closer.
  expect(hit).toBeLessThan(3);
  // A handful sit where two streets meet at a slant, nearer to the other street's traffic than their own.
  expect(wrong).toBeLessThan(cars.length * 0.01);
}, 120_000);

test('a street against a wall moves to the middle of the gap, and its corners stay put', () => {
  const wall = (from: number, to: number) => ({ id: '', height: 9, rings: [[[0, from], [100, from], [100, to], [0, to]]] });
  const f = { buildings: [wall(3.6, 14), wall(-18, -8)], roads: [street({ width: 6, oneway: true, lanes: [1, 0], walk: [3, 3] }), street({ points: [[0, -60], [0, 0], [0, 60]] })] } as unknown as Features;
  expect(fitStreets(f)).toBe(1);
  const [r] = f.roads;
  expect(r.points[0]).toEqual([0, 0]);
  expect(r.points.at(-1)![1]).toBeLessThan(-0.8);
  expect(Math.min(...r.walk!)).toBeGreaterThan(1.5);
});

test('no ground shows between lanes that fan out at a toll plaza', () => {
  const roads = [0, 4.4, 8.8, 13.2].map((n) => street({ kind: 'major', oneway: true, lanes: [1, 0], width: 3.6, points: [[0, 6], [40, n], [80, n]] }));
  const f = { buildings: [], roads } as unknown as Features;
  expect(closeFans(f)).toBe(4);
  for (const r of f.roads) expect(r.width).toBeGreaterThanOrEqual(4.4);
});
