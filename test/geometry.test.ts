import { expect, test } from 'vitest';
import { circle, clipLine, contains, joinWays, landFromCoast, signedArea, toLatLon, toLocal } from '../src/geo/geometry.ts';
import type { Point } from '../src/geo/types.ts';

const area = (rings: Point[][]) => rings.reduce((s, r) => s + Math.abs(signedArea(r)), 0);
const disc = Math.PI * 100 * 100;

test('local coordinates match the published length of a degree', () => {
  // WGS 84 at 45 degrees north: 111,131.7 m of latitude, 78,846.8 m of longitude.
  const [e45, n45] = toLocal([45, 0], 46, 1);
  expect(n45 / 111131.7).toBeCloseTo(1, 4);
  expect(e45 / 78846.8).toBeCloseTo(1, 4);
  const [e, n] = toLocal([60, 10], 60.001, 10.001);
  expect(n).toBeCloseTo(111.41, 1);
  expect(e).toBeCloseTo(55.8, 1);
  const [lat, lon] = toLatLon([60, 10], [e, n]);
  expect([lat, lon]).toEqual([expect.closeTo(60.001, 8), expect.closeTo(10.001, 8)]);
});

test('clips a line crossing the circle, and drops one that misses', () => {
  const [piece] = clipLine([[-500, 0], [500, 0]], 100);
  expect(piece[0][0]).toBeCloseTo(-100);
  expect(piece.at(-1)![0]).toBeCloseTo(100);
  expect(clipLine([[-500, 200], [500, 200]], 100)).toEqual([]);
});

test('joins ways given out of order', () => {
  expect(joinWays([[[1, 0], [2, 0]], [[0, 0], [1, 0]]])).toEqual([[[0, 0], [1, 0], [2, 0]]]);
});

test('land is on the left of a coastline', () => {
  const [land] = landFromCoast([[[0, -500], [0, 500]]], 100);
  expect(contains(land, -50, 0)).toBe(true);
  expect(contains(land, 50, 0)).toBe(false);
  expect(area([land])).toBeCloseTo(disc / 2, -2);
});

test('two facing coasts leave a channel between them', () => {
  const land = landFromCoast([[[-20, -500], [-20, 500]], [[20, 500], [20, -500]]], 100);
  const on = (x: number, y: number) => land.some((r) => contains(r, x, y));
  expect([on(-60, 0), on(0, 0), on(60, 0)]).toEqual([true, false, true]);
});

test('no coastline means the whole circle is land; an island is only itself', () => {
  expect(landFromCoast([], 100)).toEqual([circle(100)]);
  const island: Point[] = [[0, 0], [10, 0], [10, 10], [0, 10], [0, 0]];
  expect(area(landFromCoast([island], 100))).toBeCloseTo(100);
});
