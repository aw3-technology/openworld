import { expect, test } from 'vitest';
import { graded } from '../src/geo/grade.ts';
import { groundAt, splitOnTerrain } from '../src/geo/terrain.ts';
import type { Point, Road, Terrain } from '../src/geo/types.ts';

// A hillside that rises 40 cm for every metre east, with a street running north along it.
const size = 21;
const hill: Terrain = { step: 16, size, heights: Array.from({ length: size * size }, (_, i) => Math.round((i % size) * 16 * 0.4 * 10)) };
const road: Road = { kind: 'street', width: 8, points: [[3, -120], [3, 120]] };
const land = graded(hill, { roads: [road] });

test('a road along a hillside is level from side to side', () => {
  const lean = (t: Terrain, n: number) => Math.abs(groundAt(t, 7, n) - groundAt(t, -1, n));
  expect(lean(hill, 0)).toBeCloseTo(3.2, 1);
  for (const n of [-80, -33, 0, 21, 77]) expect(lean(land, n)).toBeLessThan(0.35);
});

test('the hill is left alone away from the road, with no steps between', () => {
  expect(groundAt(land, 60, 0)).toBeCloseTo(groundAt(hill, 60, 0), 1);
  let was = groundAt(land, -70, 5);
  for (let e = -70; e < 80; e += 0.25) {
    const now = groundAt(land, e, 5);
    expect(Math.abs(now - was)).toBeLessThan(0.45);
    was = now;
  }
});

test('pieces cut on the graded ground cover the same area and lie on it', () => {
  const whole: Point[] = [[-30, -30], [40, -25], [10, 45]];
  const area = (a: Point, b: Point, c: Point) => ((b[0] - a[0]) * (c[1] - a[1]) - (c[0] - a[0]) * (b[1] - a[1])) / 2;
  let sum = 0;
  splitOnTerrain(land, whole, (a, b, c) => {
    sum += Math.abs(area(a, b, c));
    const mid: Point = [(a[0] + b[0] + c[0]) / 3, (a[1] + b[1] + c[1]) / 3];
    expect(Math.abs(groundAt(land, ...mid) - (groundAt(land, ...a) + groundAt(land, ...b) + groundAt(land, ...c)) / 3)).toBeLessThan(0.04);
  });
  expect(sum).toBeCloseTo(Math.abs(area(whole[0], whole[1], whole[2])), 1);
});

test('two streets side by side at different heights both end up level', () => {
  // A hillside climbing steadily to the east, with streets running north 15 m apart.
  const size = 21;
  const heights = Array.from({ length: size * size }, (_, i) => Math.round((i % size) * 16 * 0.4 * 10));
  const street = (id: string, e: number) => ({ id, kind: 'street', width: 7, points: [[e, -90], [e, 90]] });
  const land = graded({ step: 16, size, heights } as never, { roads: [street('a', -7.5), street('b', 7.5)] } as never);
  for (const e of [-7.5, 7.5]) for (const n of [-40, 0, 40]) {
    expect(Math.abs(groundAt(land, e + 3.5, n) - groundAt(land, e - 3.5, n)) / 7, `${e},${n}`).toBeLessThan(0.12);
  }
  // The drop between them is still there.
  expect(groundAt(land, 7.5, 0) - groundAt(land, -7.5, 0)).toBeGreaterThan(2.5);
});
