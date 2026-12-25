import { contains } from '../src/geo/geometry.ts';
import { readFileSync } from 'node:fs';
import { expect, test } from 'vitest';
import type { Point, Road } from '../src/geo/types.ts';
import { groundAt } from '../src/geo/terrain.ts';
import { JOBS } from '../src/play/jobs.ts';
import { fromLink, readMission, Run, toLink, type Mission } from '../src/play/mission.ts';
import { lengthOf, Streets } from '../src/play/streets.ts';
import { turns } from '../src/play/directions.ts';

const mission: Mission = {
  v: 1, place: 'x', title: 'Café crawl ☕', steps: [
    { do: 'go', text: 'First', at: [100, 0], by: 'walk', within: 60 },
    { do: 'choose', text: 'Tea?', options: [{ label: 'Yes', reply: 'Lovely' }, { label: 'No', reply: 'Fine' }] },
    { do: 'go', text: 'Last', at: [0, 0] },
  ],
};

test('a mission survives being turned into a link', () => {
  expect(fromLink(toLink(mission))).toEqual(mission);
});

test('links that aren’t missions are refused', () => {
  expect(fromLink('nonsense')).toBeNull();
  expect(readMission({ ...mission, steps: [] })).toBeNull();
  expect(readMission({ ...mission, steps: [{ do: 'go', text: 'x', at: [NaN, 0] }] })).toBeNull();
  expect(readMission({ ...mission, steps: [{ do: 'run', text: 'x', at: [0, 0] }] })).toBeNull();
  expect(readMission({ ...mission, title: 'x'.repeat(500) })).toBeNull();
});

test('steps need the right place, the right way of travelling, and enough time', () => {
  const run = new Run(mission);
  run.update({ at: [100, 0], way: 'drive', speed: 0 }, 1);
  expect(run.index).toBe(0);
  run.update({ at: [100, 0], way: 'walk', speed: 0 }, 1);
  expect(run.index).toBe(1);
  expect(run.choose(5)).toBeNull();
  expect(run.choose(0)).toBe('Lovely');
  run.update({ at: [0, 0], way: 'fly', speed: 0 }, 1);
  expect(run.state).toBe('finished');
  const late = new Run(mission);
  late.update({ at: [0, 0], way: 'walk', speed: 0 }, 61);
  expect(late.state).toBe('failed');
});

test('routes follow streets', () => {
  const road = (...points: Point[]): Road => ({ kind: 'street', width: 8, points });
  const s = new Streets([road([0, 0], [100, 0]), road([100, 0], [100, 100]), road([5000, 5000], [6000, 5000])]);
  expect(lengthOf(s.route([0, 0], [100, 100]))).toBeCloseTo(200);
  expect(s.route([0, 0], [6000, 5000])).toHaveLength(2);
});

test('cars keep to streets, one-way signs and the way they’re pointing', () => {
  const road = (kind: Road['kind'], oneway: boolean, name: string, ...points: Point[]): Road => ({ kind, width: 8, oneway, name, points });
  // A square block with a path cutting across it, and a one-way street along the bottom.
  const s = new Streets([
    road('street', true, 'Bottom', [100, 0], [0, 0]), road('street', false, 'Left', [0, 0], [0, 100]),
    road('street', false, 'Top', [0, 100], [100, 100]), road('street', false, 'Right', [100, 100], [100, 0]),
    road('path', false, 'Cut', [0, 0], [100, 100]),
  ]);
  expect(lengthOf(s.route([0, 0], [100, 100], 'walk'))).toBeCloseTo(141.4, 0);
  expect(s.way([0, 2], [100, 3], 'drive').names).not.toContain('Bottom');
  expect(s.way([98, 0], [0, 2], 'drive').names).toContain('Bottom');
  // Pointing south on the left side, it's quicker to turn round, but not worth it for a longer way.
  expect(s.way([0, 50], [50, 100], 'drive', 0).line[1][1]).toBeGreaterThanOrEqual(50);
});

test('directions say where to turn', () => {
  const line: Point[] = [[0, 0], [0, 100], [100, 100], [200, 104], [200, 300]];
  const all = turns({ line, names: ['First Street', 'Second Street', 'Second Street', 'Third Street'], sides: [0, 0, 0, 0], found: true });
  expect(all.map((t) => t.text)).toEqual(['Turn right onto Second Street', 'Turn left onto Third Street', 'Arrive']);
  expect(all[0].at).toBeCloseTo(100);
});

test('every job can be made in San Francisco, and is a valid mission', () => {
  const read = (n: string) => JSON.parse(readFileSync(new URL(`../world/places/downtown-san-francisco/${n}.json`, import.meta.url), 'utf8'));
  const [place, features, details, terrain] = ['place', 'features', 'details', 'terrain'].map(read);
  const town = { place, features, details, streets: new Streets(features.roads), afloat: (e: number, n: number) => !features.land.some((r: [number, number][]) => contains(r, e, n)), ground: (e: number, n: number) => groundAt(terrain, e, n), here: [-400, -100] as Point };
  for (const job of JOBS) {
    const m = job.make(town);
    expect(m, job.name).not.toBeNull();
    expect(readMission(m), job.name).not.toBeNull();
  }
});
