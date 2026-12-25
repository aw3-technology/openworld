import { readFileSync } from 'node:fs';
import { expect, test } from 'vitest';
import type { Building } from '../src/geo/types.ts';

const read = (path: string) => readFileSync(new URL(path, import.meta.url), 'utf8');
const source = read('../src/modules/southbeach.ts');
const { buildings } = JSON.parse(read('../world/places/downtown-san-francisco/features.json')) as { buildings: Building[] };
const drawn = [...new Set([...source.matchAll(/'(way\/\d+)'/g)].map((m) => m[1]))];

test('every South Beach building drawn by hand is still on the map', () => {
  const known = new Set(buildings.map((b) => b.id.split('#')[0]));
  expect(drawn.length).toBe(10);
  expect(drawn.filter((id) => !known.has(id))).toEqual([]);
});

test('each one stands inside the patch it was given, so none goes missing near the edge of a district', () => {
  const sights = [...source.matchAll(/at: \[(-?[\d.]+), (-?[\d.]+)\], size: (\d+)/g)].map((m) => m.slice(1).map(Number));
  for (const id of drawn) {
    const ring = buildings.find((b) => b.id.split('#')[0] === id)!.rings[0];
    expect(sights.some(([e, n, size]) => ring.every((p) => Math.hypot(p[0] - e, p[1] - n) <= size)), id).toBe(true);
  }
});
