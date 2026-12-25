import { readFileSync } from 'node:fs';
import { expect, test } from 'vitest';
import type { Details } from '../src/geo/types.ts';
import type { Site } from '../src/modules/layer.ts';
import { eager, lineUp } from '../src/modules/queues.ts';

const paved = { ground: () => 0, floor: () => 0, pavement: () => true, built: () => false } as unknown as Site;
const details = JSON.parse(readFileSync('world/places/mission/details.json', 'utf8')) as Details;

test('there is a long line at Tartine, and nobody stands on anyone else', () => {
  const all = lineUp(details, paved, () => true, () => false);
  const tartine = details.shops.find((s) => s.name === 'Tartine Bakery')!;
  expect(all.filter((w) => w.line === 'bakery' && Math.hypot(w.at[0] - tartine.at[0], w.at[1] - tartine.at[1]) < 9).length).toBeGreaterThan(6);
  let closest = Infinity;
  for (const [i, a] of all.entries()) for (const b of all.slice(i + 1)) closest = Math.min(closest, Math.hypot(a.at[0] - b.at[0], a.at[1] - b.at[1]));
  expect(closest).toBeGreaterThanOrEqual(0.6);
}, 60_000);

test('nobody waits where there is no pavement, or where something stands already', () => {
  expect(lineUp(details, { ...paved, pavement: () => false } as unknown as Site, () => true, () => false)).toHaveLength(0);
  expect(lineUp(details, paved, () => true, () => true)).toHaveLength(0);
});

test('lines come and go with the day', () => {
  expect(eager('bakery', 9, 0)).toBe(1);
  expect(eager('bakery', 20, 0)).toBe(0);
  expect(eager('ice cream', 9, 0)).toBe(0);
  expect(eager('food', 12.5, 0)).toBe(1);
  expect(eager('bus', 8, 0)).toBe(1);
  expect(eager('coffee', 8, 1)).toBeLessThan(eager('coffee', 8, 0));
  for (const line of ['bakery', 'coffee', 'ice cream', 'food', 'bus'] as const) expect(eager(line, 3, 0), line).toBe(0);
});
