import { readFileSync } from 'node:fs';
import { expect, test } from 'vitest';

const read = (path: string) => readFileSync(new URL(path, import.meta.url), 'utf8');

test('every North Beach building drawn by hand is still on the map', () => {
  const { buildings } = JSON.parse(read('../world/places/downtown-san-francisco/features.json')) as { buildings: { id: string }[] };
  const known = new Set(buildings.map((b) => b.id));
  const drawn = [...read('../src/modules/northbeach.ts').matchAll(/new House\(t, '([^']+)'\)/g)].map((m) => m[1]);
  expect(drawn.length).toBeGreaterThan(15);
  expect(drawn.filter((id) => !known.has(id))).toEqual([]);
});
