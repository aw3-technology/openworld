import { expect, test } from 'vitest';
import { carLanes, poseAt } from '../src/sim/movers.ts';
import { subsolarPoint, sunFrom } from '../src/sim/sun.ts';
import { validatePlace } from '../src/geo/validate.ts';
import type { Features, Place } from '../src/geo/types.ts';

test('the sun follows the seasons', () => {
  expect(subsolarPoint(new Date('2026-06-21T12:00Z')).lat).toBeCloseTo(23.43, 1);
  expect(subsolarPoint(new Date('2026-12-21T12:00Z')).lat).toBeCloseTo(-23.43, 1);
  expect(Math.abs(subsolarPoint(new Date('2026-03-20T14:46Z')).lat)).toBeLessThan(0.05);
});

test('San Francisco is lit at noon, dark at midnight, and sunrise is in the east', () => {
  const at = (iso: string) => sunFrom(37.79, -122.39, new Date(iso));
  expect(at('2026-12-23T20:10Z').altitude).toBeCloseTo(90 - 37.79 - 23.43, 0);
  expect(at('2026-12-24T08:00Z').altitude).toBeLessThan(-50);
  // NOAA gives sunrise at 7:22 AM Pacific.
  const rise = at('2026-12-23T15:22Z');
  expect(Math.abs(rise.altitude)).toBeLessThan(1.5);
  expect(rise.east).toBeGreaterThan(0.8);
});

test('traffic is the same for everyone at the same moment, and keeps right', () => {
  const road = { kind: 'street' as const, width: 8, points: [[0, 0], [0, 100]] as [number, number][] };
  const [north] = carLanes([road]);
  expect(poseAt(north, 0, 1000, 1)).toEqual(poseAt(north, 0, 1000, 1));
  expect(poseAt(north, 0, 1000, 1)!.east).toBeCloseTo(1.35);
});

test('broken places are refused with a reason', () => {
  const place: Place = {
    id: 'here', name: 'Here', region: 'There', center: [0, 0], radius: 100, timezone: 'Mars/Base', spawn: [0, 0],
    heading: 0, builders: ['me'], license: 'ODbL-1.0', sources: ['me'],
  };
  const f: Features = { land: [[[0, 0], [1, 0], [1, 1]]], areas: [], roads: [], trees: [], buildings: [{ id: 'x', height: 2, base: 3, rings: [[[0, 0], [1, 0], [1, 1]]] }] };
  const problems = validatePlace('here', place, f, { step: 100, size: 3, heights: Array(9).fill(0) });
  expect(problems).toHaveLength(2);
  expect(problems.join()).toMatch(/Mars.*impossible height/);
});
