import { expect, test } from 'vitest';
import type { Features } from '../src/geo/types.ts';
import { pavements } from '../src/scene/build.ts';
import { spread } from '../src/scene/lamplight.ts';

const at = ({ data, size }: ReturnType<typeof spread>, e: number, n: number) => {
  const k = (Math.round(n / 4 + size / 2 - 0.5) * size + Math.round(e / 4 + size / 2 - 0.5)) * 2;
  return [data[k], data[k + 1]];
};

test('a lamp is brightest under its arm, fades away, and remembers how high it stands', () => {
  const lit = spread([{ p: [100, -40], turn: 0 }], 400, () => 30);
  const [near] = at(lit, 101.5, -40);
  const [mid, height] = at(lit, 112, -40);
  expect(near).toBeGreaterThan(mid);
  expect(mid).toBeGreaterThan(0);
  expect(height / mid).toBeCloseTo(30, 3);
  expect(at(lit, 140, -40)[0]).toBe(0);
  // North on the map is not south.
  expect(at(lit, 100, 40)[0]).toBe(0);
});

test('lamps at the very edge of a district stay inside the picture', () => {
  const lit = spread([{ p: [399, 399], turn: 0 }, { p: [-399, -399], turn: Math.PI }], 400, () => 0);
  expect(lit.data.every(Number.isFinite)).toBe(true);
});

test('a pavement narrows to a kerb where the ground is too steep to stand on', () => {
  const f = { roads: [{ kind: 'street', width: 8, points: [[0, 0], [60, 0]], walk: [3, 3] }], buildings: [], areas: [], land: [] } as unknown as Features;
  const land = { has: () => true } as unknown as Parameters<typeof pavements>[2];
  const steep = (e: number, n: number) => (n > 4 && e > 30 ? (n - 4) * 2 : 0);
  const kerbs = pavements(f, () => false, land, steep).filter((k) => k.n[1] > 0);
  expect(kerbs.map((k) => k.deep).sort()).toEqual([0.35, 3]);
  // Between them they still cover the whole street.
  expect(kerbs.reduce((s, k) => s + Math.abs(k.b[0] - k.a[0]), 0)).toBeGreaterThan(59);
  expect(pavements(f, () => false, land).every((k) => k.deep === 3)).toBe(true);
});
