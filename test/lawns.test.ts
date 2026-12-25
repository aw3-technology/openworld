import { readFileSync } from 'node:fs';
import { expect, test } from 'vitest';
import type { Features, Place } from '../src/geo/types.ts';
import { FIGURES, figureGeometry, reclined } from '../src/modules/figures.ts';
import type { Site } from '../src/modules/layer.ts';
import { blankets, lazing, RESTING } from '../src/modules/lawns.ts';

const flat = { ground: () => 0, floor: () => 0, pavement: () => false, built: () => false } as unknown as Site;

test('blankets go on the grass at Dolores Park, never on a path or on each other', () => {
  const f = JSON.parse(readFileSync('world/places/mission/features.json', 'utf8')) as Features;
  const place = { center: [37.7599, -122.4148], radius: 3000, ...JSON.parse(readFileSync('world/places/mission/place.json', 'utf8')) } as Place;
  const all = blankets(place, f, flat, () => true);
  const dolores = all.filter((b) => b.lawn === 'Dolores Park');
  expect(dolores.length).toBeGreaterThan(50);
  // Millions of pairs, so they're compared here and only what's wrong is handed to expect.
  const wrong: string[] = [];
  for (const [i, b] of all.entries()) {
    for (const c of all.slice(i + 1)) if (!(Math.hypot(b.at[0] - c.at[0], b.at[1] - c.at[1]) > 4)) wrong.push(`${b.at} is on ${c.at}`);
    for (const r of f.roads) for (const p of r.points) if (!(Math.hypot(p[0] - b.at[0], p[1] - b.at[1]) > r.width / 2)) wrong.push(`${b.at} is on ${r.name ?? 'a path'}`);
  }
  expect(wrong).toEqual([]);
}, 60_000);

test('nobody picnics in the rain, at night or in the cold', () => {
  expect(lazing(13, 20, 1, 0.9)).toBe(0);
  expect(lazing(2, 20, 0, 0)).toBe(0);
  expect(lazing(13, 6, 0, 0)).toBe(0);
  expect(lazing(13, 20, 0, 0)).toBe(1);
  expect(lazing(13, 13, 0, 0.8)).toBeLessThan(0.4);
});

test('people on a blanket lie on it, not in it', () => {
  for (const [f, how] of RESTING) {
    const g = reclined(figureGeometry(FIGURES[f], 0.05), how);
    g.computeBoundingBox();
    expect(g.boundingBox!.min.y, `${f} ${how}`).toBeGreaterThan(-0.12);
    expect(g.boundingBox!.max.y, `${f} ${how}`).toBeLessThan(how === 'lying' ? 0.5 : 1.15);
  }
}, 60_000);
