import { contains } from '../src/geo/geometry.ts';
import { readFileSync } from 'node:fs';
import { expect, test } from 'vitest';
import type { Point, Road } from '../src/geo/types.ts';
import { groundAt } from '../src/geo/terrain.ts';
import { JOBS } from '../src/play/jobs.ts';
import { fromLink, readMission, Run, toLink, type Mission } from '../src/play/mission.ts';
import { lengthOf, Streets } from '../src/play/streets.ts';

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
  const s = new Streets([road([0, 0], [100, 0]), road([100, 0], [100, 100]), road([500, 500], [600, 500])]);
  expect(lengthOf(s.route([0, 0], [100, 100]))).toBeCloseTo(200);
  expect(s.route([0, 0], [600, 500])).toHaveLength(2);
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
