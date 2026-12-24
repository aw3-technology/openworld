import { expect, test } from 'vitest';
import type { Point, Road } from '../src/geo/types.ts';
import { arc, DROP, joinKerbs, limitLines, PAVEMENT_Y, rampsAt, redKerbs, roundCorners, Slopes, type Kerb } from '../src/scene/kerb.ts';

// The block north-east of a junction: kerbs along its south and west sides.
const south: Kerb = { a: [5, 5], b: [60, 5], n: [0, 1], width: 10 };
const west: Kerb = { a: [5, 60], b: [5, 5], n: [1, 0], width: 10 };
const far = (a: Point, b: Point) => Math.hypot(a[0] - b[0], a[1] - b[1]);

test('kerbs that carry straight on become one, and bends stay bends', () => {
  const pieces = [0, 20, 40].map((x): Kerb => ({ a: [x, 5], b: [x + 20, 5], n: [0, 1], width: 10 }));
  expect(joinKerbs(pieces)).toEqual([{ a: [0, 5], b: [60, 5], n: [expect.closeTo(0), 1], width: 10 }]);
  expect(joinKerbs([south, { a: [60, 5], b: [60, 40], n: [-1, 0], width: 10 }])).toHaveLength(2);
});

test('a corner is cut back and rounded', () => {
  const { kerbs, corners } = roundCorners([south, west]);
  expect(corners).toHaveLength(1);
  expect(kerbs[0].a).toEqual([8, 5]);
  expect(kerbs[1].b).toEqual([5, 8]);
  for (const p of arc(corners[0])) expect(far(p, corners[0].middle)).toBeCloseTo(3);
  expect(arc(corners[0])[0].map((v) => +v.toFixed(6))).toEqual([8, 5]);
});

test('a kerb that stops short grows to the corner, but not over a drive', () => {
  const short: Kerb = { ...south, a: [10.5, 5] };
  expect(roundCorners([short, west]).corners).toHaveLength(1);
  expect(roundCorners([short, west], ([e]) => e > 8.5 && e < 10).corners).toHaveLength(0);
});

test('kerbs across the street from each other are not a corner', () => {
  expect(roundCorners([south, { a: [-5, 5], b: [-5, 60], n: [-1, 0], width: 10 }]).corners).toHaveLength(0);
});

test('a crossing gets one ramp at each kerb, sloping up from the street', () => {
  const across: Kerb = { a: [5, -5], b: [60, -5], n: [0, -1], width: 10 };
  const crossing: Road = { kind: 'crossing', width: 3.4, points: [[20, -4], [20, 0], [20, 4]] };
  const ramps = rampsAt([crossing], [south, across], []);
  expect(ramps.map((r) => r.at[1]).sort()).toEqual([-5, 5]);
  const s = new Slopes(ramps);
  expect(s.height([20, 5])).toBeCloseTo(PAVEMENT_Y - DROP);
  expect(s.height([20, 5.75])).toBeCloseTo(PAVEMENT_Y - DROP / 2);
  expect(s.height([20, 6.6])).toBe(PAVEMENT_Y);
  expect(s.height([22, 5])).toBe(PAVEMENT_Y);
});

test('kerbs are red beside a hydrant and nowhere else', () => {
  const red = redKerbs([south, west], [[30, 5.6]], []);
  expect([...red.keys()]).toEqual([south]);
  expect(red.get(south)![0]).toMatchObject({ from: 22.7, to: 27.3 });
});

test('drivers stop before the crossing, in their own half of the street', () => {
  const street: Road = { kind: 'street', width: 10, points: [[-50, 0], [0, 0]] };
  const crossing: Road = { kind: 'crossing', width: 3.4, points: [[-10, -5], [-10, 5]] };
  const lines = limitLines([street, crossing], [[0, 0]]);
  expect(lines).toHaveLength(1);
  // Heading east, that's the south side, a little west of the crossing.
  for (const [e, n] of lines[0]) {
    expect(e).toBeCloseTo(-13);
    expect(n).toBeLessThan(0);
  }
  expect(limitLines([street, crossing], [])).toHaveLength(0);
});
