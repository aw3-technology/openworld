import { readFileSync } from 'node:fs';
import { expect, test } from 'vitest';
import type { Details, Features, Place, Point, Road } from '../src/geo/types.ts';
import { cornersOf, shortName } from '../src/modules/street.ts';
import { readMission } from '../src/play/mission.ts';
import { Streets } from '../src/play/streets.ts';
import { TOUR_JOBS } from '../src/play/tours.ts';

const street = (name: string, ...points: Point[]): Road => ({ kind: 'street', name, width: 8, points });

test('signs go up once where two streets meet', () => {
  const found = cornersOf([
    street('Pine Street', [-50, 0], [0, 0], [50, 0]),
    street('Mason Street', [0, -50], [0, 0]),
    street('Mason Street', [0, 0], [0, 50]),
    // The other half of a wide street, close enough to share a sign.
    street('Pine Street', [-50, 12], [0, 12]),
    street('Mason Street', [0, 12], [0, 60]),
  ]);
  expect(found).toHaveLength(1);
  expect(found[0].streets.map((s) => s.name)).toEqual(['Pine Street', 'Mason Street']);
});

test('street names are shortened the way signs do it', () => {
  expect(shortName('Grant Avenue')).toBe('GRANT AVE');
  expect(shortName('The Embarcadero')).toBe('EMBARCADERO');
});

test('every tour finds all its stops and reads as a mission', () => {
  const load = <T>(file: string): T => JSON.parse(readFileSync(new URL(`../world/places/downtown-san-francisco/${file}.json`, import.meta.url), 'utf8'));
  const features = load<Features>('features');
  const town = { place: load<Place>('place'), features, details: load<Details>('details'), streets: new Streets(features.roads), ground: () => 0, afloat: () => false, here: [0, 0] as Point };
  expect(TOUR_JOBS.map((job) => readMission(job.make(town))?.steps.length)).toEqual([12, 8]);
});
