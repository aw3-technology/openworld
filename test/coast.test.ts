import { expect, test } from 'vitest';
import { coast } from '../src/scene/coast.ts';
import type { Kerb } from '../src/scene/kerb.ts';
import { roadside } from '../src/scene/roadside.ts';
import type { Solids } from '../src/scene/solids.ts';
import type { Point, Ring } from '../src/geo/types.ts';

const hill = (ground: (e: number, n: number) => number) => ({ ground, canStand: () => true }) as unknown as Solids;
const kerb = (more: Partial<Kerb> = {}): Kerb => ({ a: [0, 0], b: [60, 0], n: [0, 1], width: 8, deep: 2, ...more });
const nowhere = () => false;

test('an island gets rock that spreads out to sea, whichever way round it was drawn', () => {
  const ring: Ring = [[-40, -40], [40, -40], [40, 40], [-40, 40]];
  for (const r of [ring, [...ring].reverse()]) {
    const [g] = coast(r, hill(() => 6), nowhere, []);
    const p = g.getAttribute('position');
    let far = 0;
    let deepest = Infinity;
    for (let i = 0; i < p.count; i++) {
      expect(Number.isFinite(p.getX(i) + p.getY(i) + p.getZ(i))).toBe(true);
      far = Math.max(far, Math.abs(p.getX(i)));
      deepest = Math.min(deepest, p.getY(i));
    }
    expect(far).toBeGreaterThan(44);
    expect(far).toBeLessThan(75);
    expect(deepest).toBeLessThan(0);
  }
});

test('a shore beside streets stays a plain wall', () => {
  const ring: Ring = [[-40, -40], [40, -40], [40, 40], [-40, 40]];
  const [g] = coast(ring, hill(() => 3), () => true, []);
  const p = g.getAttribute('position');
  for (let i = 0; i < p.count; i++) expect(Math.abs(p.getX(i))).toBeLessThanOrEqual(40);
});

test('level ground needs nothing, a bank above needs a wall and a drop needs a railing', () => {
  expect(roadside([kerb()], hill(() => 0), nowhere).lines).toEqual([]);
  for (const slope of [1, -1]) {
    const { shapes, lines } = roadside([kerb()], hill((_, n) => Math.max(0, n - 2) * slope), nowhere);
    expect(shapes.length).toBeGreaterThan(2);
    // It stands behind the pavement, never on it.
    for (const [, from, , to] of lines) for (const n of [from, to]) expect(n).toBeGreaterThan(2);
  }
});

test('a freeway has one barrier between its two sides, clear of both', () => {
  const road = (p: Point) => p[1] < 0 || p[1] > 4;
  const { lines } = roadside([kerb({ fast: true, deep: 0.35 }), kerb({ a: [60, 4], b: [0, 4], n: [0, -1], fast: true, deep: 0.35 })], hill(() => 0), road);
  expect(lines.length).toBeGreaterThan(0);
  for (const [, from, , to] of lines) for (const n of [from, to]) expect(Math.abs(n - 2)).toBeLessThan(0.5);
  const long = lines.reduce((s, [a, b, c, d]) => s + Math.hypot(c - a, d - b), 0);
  expect(long).toBeLessThan(75);
});

test('nothing is put where another street or a building is', () => {
  expect(roadside([kerb()], hill((_, n) => n * 2), (p) => p[1] > 3).lines).toEqual([]);
});

test('a wall opens where a path comes through', () => {
  const { lines } = roadside([kerb()], hill((_, n) => Math.max(0, n - 2)), nowhere, (p, slack) => Math.abs(p[0] - 30) < 1 + slack);
  expect(lines.length).toBeGreaterThan(1);
  for (const [a, , b] of lines) expect(Math.min(a, b) < 30 && Math.max(a, b) > 30).toBe(false);
});
