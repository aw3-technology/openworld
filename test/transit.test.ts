import { expect, test } from 'vitest';
import type { Route } from '../src/geo/types.ts';
import { makeLine, SERVICE, transitPose } from '../src/sim/transit.ts';

const route: Route = { kind: 'cable', name: 'Test', ref: '1', points: [[0, 0], [300, 0], [300, 400]], stops: [[150, 3], [300, 200]] };

test('a line halts at its stops and moves smoothly between them', () => {
  const line = makeLine(route, 0)!;
  expect(line.halts).toHaveLength(4);
  expect(line.halts[1]).toBeCloseTo(150, 0);
  let halted = 0;
  let last = transitPose(line, 0, 0)!;
  for (let t = 0.1; t < line.trip - 0.2; t += 0.1) {
    const p = transitPose(line, 0, t)!;
    expect(p.along).toBeGreaterThanOrEqual(last.along - 1e-6);
    expect(p.along - last.along).toBeLessThan(SERVICE.cable.speed * 0.15);
    if (p.halted) halted += 0.1;
    last = p;
  }
  expect(halted).toBeGreaterThan(SERVICE.cable.dwell * 3);
  expect(last.along).toBeCloseTo(line.halts.at(-1)!, 0);
});

test('two visitors see the same vehicle in the same place', () => {
  const line = makeLine(route, 4)!;
  expect(transitPose(line, 0, 1234.5)).toEqual(transitPose(line, 0, 1234.5));
});
