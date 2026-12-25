import { readFileSync } from 'node:fs';
import { expect, test } from 'vitest';
import type { Building, Shop } from '../src/geo/types.ts';
import { underBay } from '../src/modules/signs.ts';

const read = (path: string) => readFileSync(new URL(path, import.meta.url), 'utf8');

test('every North Beach building drawn by hand is still on the map', () => {
  const { buildings } = JSON.parse(read('../world/places/downtown-san-francisco/features.json')) as { buildings: { id: string }[] };
  const known = new Set(buildings.map((b) => b.id));
  const drawn = [...read('../src/modules/northbeach.ts').matchAll(/new House\(t, '([^']+)'\)/g)].map((m) => m[1]);
  expect(drawn.length).toBeGreaterThan(15);
  expect(drawn.filter((id) => !known.has(id))).toEqual([]);
});

test('a shop under a bay window moves its name to the awning', () => {
  const { buildings } = JSON.parse(read('../world/places/downtown-san-francisco/features.json')) as { buildings: Building[] };
  const { shops } = JSON.parse(read('../world/places/downtown-san-francisco/details.json')) as { shops: Shop[] };
  const flat = { ground: () => 0 };
  const count = shops.filter((s) => underBay(s, 0.15, buildings, flat)).length;
  expect(underBay(shops.find((s) => s.name === 'Victoria Pastry Company')!, 0.15, buildings, flat)).toBe(true);
  // Most shops keep a board on the wall.
  expect(count).toBeLessThan(shops.length / 2);
});
