import { expect, test } from 'vitest';
import { aroundPole, direction, litPart, moonAt, siderealTime, type Vec } from '../src/sim/heavens.ts';
import { swell } from '../src/sim/sea.ts';
import { sunFrom } from '../src/sim/sun.ts';

const SF: [number, number] = [37.79, -122.4];
const sunAt = (time: Date): Vec => {
  const s = sunFrom(...SF, time);
  return [s.east, s.up, -s.north];
};
const moonFrom = (time: Date) => {
  const { ra, dec } = moonAt(time);
  return direction(ra, dec, SF[0], siderealTime(SF[1], time));
};

test('the moon is full and new when eclipses prove it was', () => {
  expect(litPart(sunAt(new Date('2025-03-14T06:59Z')), moonFrom(new Date('2025-03-14T06:59Z')))).toBeGreaterThan(0.995);
  expect(litPart(sunAt(new Date('2024-04-08T18:18Z')), moonFrom(new Date('2024-04-08T18:18Z')))).toBeLessThan(0.005);
});

test('the pole star stands over north at the height of your latitude', () => {
  const [east, up, south] = direction((2.53 * Math.PI) / 12, (89.26 * Math.PI) / 180, SF[0], 1);
  expect((Math.asin(up) * 180) / Math.PI).toBeCloseTo(SF[0], -0.5);
  expect(south).toBeLessThan(-0.75);
  expect(Math.abs(east)).toBeLessThan(0.02);
});

test('a chosen full moon sits opposite the sun, and a first quarter trails it to the east', () => {
  const noon = sunAt(new Date('2026-03-20T20:10Z'));
  expect(litPart(noon, aroundPole(noon, Math.PI, SF[0]))).toBeGreaterThan(0.98);
  expect(aroundPole(noon, Math.PI / 2, SF[0])[0]).toBeGreaterThan(0.9);
});

test('waves never pass the height asked for', () => {
  for (let i = 0; i < 500; i++) expect(Math.abs(swell(i * 3.7, i * 1.9, i * 0.4, 2))).toBeLessThanOrEqual(1);
});
