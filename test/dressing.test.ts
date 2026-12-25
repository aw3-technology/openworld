import { readFileSync } from 'node:fs';
import { expect, test } from 'vitest';
import { dress, TALL } from '../src/modules/dressing.ts';
import { Shell } from '../src/modules/shell.ts';
import { BY_HAND } from '../src/modules/tower-ids.ts';
import type { Building } from '../src/geo/types.ts';

const { buildings } = JSON.parse(readFileSync('world/places/downtown-san-francisco/features.json', 'utf8')) as { buildings: Building[] };
const standing = (b: Building) => ({ building: b, bottom: b.ground ?? 0, top: (b.ground ?? 0) + b.height });

test('dressing the towers stays cheap', () => {
  let [all, most] = [0, 0];
  buildings.forEach((b, i) => {
    if (b.height < TALL || b.base > 0 || b.spire || BY_HAND.has(b.id.split('#')[0])) return;
    const s = new Shell();
    dress(s, standing(b), i, () => true);
    all += s.triangles;
    most = Math.max(most, s.triangles);
  });
  expect(most).toBeLessThan(16_000);
  // Everything downtown at once, though only the nearest blocks are ever drawn.
  expect(all).toBeLessThan(900_000);
});

test('what stands out from a wall stays close to it, and inside its height', () => {
  const i = buildings.findIndex((b) => b.name === '333 Market');
  const s = new Shell();
  const it = standing(buildings[i]);
  dress(s, it, i);
  const g = s.build();
  g.computeBoundingBox();
  const { min, max } = g.boundingBox!;
  const [xs, ys] = [it.building.rings[0].map((p) => p[0]), it.building.rings[0].map((p) => -p[1])];
  expect(min.x).toBeGreaterThan(Math.min(...xs) - 2);
  expect(max.x).toBeLessThan(Math.max(...xs) + 2);
  expect(min.z).toBeGreaterThan(Math.min(...ys) - 2);
  expect(max.z).toBeLessThan(Math.max(...ys) + 2);
  expect(min.y).toBeGreaterThan(it.bottom);
  expect(max.y).toBeLessThan(it.top + 0.2);
});
