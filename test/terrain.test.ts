import { expect, test } from 'vitest';
import { groundAt, slopeAt, splitOnTerrain } from '../src/geo/terrain.ts';
import type { Point } from '../src/geo/types.ts';

const hill = { step: 10, size: 5, heights: Array.from({ length: 25 }, (_, i) => ((i * 37) % 11) * 10) };
const slope = { step: 10, size: 5, heights: Array.from({ length: 25 }, (_, i) => (i % 5) * 50) };

test('ground heights match the grid and rise evenly between points', () => {
  expect(groundAt(hill, -20, -20)).toBeCloseTo(0, 1);
  expect(groundAt(slope, 5, 0)).toBeCloseTo(12.5, 5);
  expect(slopeAt(slope, 0, 0)[0]).toBeLessThan(0);
});

test('splitting on the terrain keeps the area and leaves every piece flat', () => {
  const area = (a: Point, b: Point, c: Point) => ((b[0] - a[0]) * (c[1] - a[1]) - (c[0] - a[0]) * (b[1] - a[1])) / 2;
  const whole: [Point, Point, Point] = [[-17, -13], [18, -6], [-4, 19]];
  let sum = 0;
  splitOnTerrain(hill, whole, (a, b, c) => {
    sum += area(a, b, c);
    expect(area(a, b, c)).toBeGreaterThan(0);
    const mid: Point = [(a[0] + b[0] + c[0]) / 3, (a[1] + b[1] + c[1]) / 3];
    const mean = (groundAt(hill, ...a) + groundAt(hill, ...b) + groundAt(hill, ...c)) / 3;
    expect(groundAt(hill, ...mid)).toBeCloseTo(mean, 4);
  });
  expect(sum).toBeCloseTo(area(...whole), 4);
});
