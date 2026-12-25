import { expect, test } from 'vitest';
import { figureGeometry, FIGURES, seated } from '../src/modules/figures.ts';
import { BODY, HEAD, LID, RIDING, SEATED } from '../src/modules/joints.ts';
import { ROLES } from '../src/modules/roles.ts';
import { roadTop } from '../src/modules/fronts.ts';
import { keepOff } from '../src/sim/movers.ts';

const everyone = [...FIGURES, ...Object.values(ROLES).map((r) => r.figure)];

test('everyone stands on the ground, at a height people are', () => {
  for (const f of everyone) for (const cell of [0.021, 0.05]) {
    const g = figureGeometry(f, cell);
    g.computeBoundingBox();
    expect(Math.abs(g.boundingBox!.min.y), JSON.stringify(f)).toBeLessThan(0.03);
    expect(g.boundingBox!.max.y).toBeLessThan(2.05);
    if (f.with !== 'wheelchair') expect(g.boundingBox!.max.y).toBeGreaterThan(1.72);
    for (const v of g.getAttribute('position').array) if (Number.isNaN(v)) throw new Error('a corner is nowhere');
    for (const v of g.getAttribute('normal').array) if (Number.isNaN(v)) throw new Error('a corner faces nowhere');
  }
}, 60_000);

test('heads turn and eyes blink, sitting or standing, and nobody bobs in their seat', () => {
  const joints = (g: ReturnType<typeof seated>) => new Set(Array.from({ length: g.getAttribute('part').count }, (_, i) => Math.round(g.getAttribute('part').getZ(i) * 100) / 100));
  const up = figureGeometry(FIGURES[0], 0.021);
  expect([...joints(up)]).toEqual(expect.arrayContaining([HEAD, LID, BODY]));
  const down = joints(seated(up));
  expect([...down].sort()).toEqual([RIDING, HEAD + SEATED, LID + SEATED].map((v) => Math.round(v * 100) / 100).sort());
}, 60_000);

test('a path that strays into the road is moved over the kerb, and one that crosses it is left alone', () => {
  const path = (points: [number, number][]) => ({ kind: 'path', width: 2, points }) as unknown as Parameters<typeof keepOff>[0][number];
  const astray = (_e: number, n: number) => n > 0;
  const kerb = (e: number, _n: number, angle: number): [number, number] | null => (Math.abs(Math.cos(angle)) > 0.85 ? [e, -1] : null);
  const [beside, across] = keepOff([path([[0, 0.5], [20, 0.5]]), path([[0, -5], [0, 5]])], astray, kerb);
  expect(beside.points.every(([, n]) => n === -1)).toBe(true);
  expect(across.points).toEqual([[0, -5], [0, 5]]);
});

test('people stand on the road as it is drawn, not under it', () => {
  const road = (kind: string, points: [number, number][]) => ({ kind, width: 10, points });
  const top = roadTop({ roads: [road('street', [[0, 0], [100, 0]]), road('major', [[50, -50], [50, 50]]), road('path', [[0, 20], [100, 20]])] } as unknown as Parameters<typeof roadTop>[0]);
  expect(top(10, 0)).toBe(0.2);
  expect(top(50, 2)).toBe(0.25);
  expect(top(10, 6)).toBe(0);
  expect(top(10, 20)).toBe(0);
});
