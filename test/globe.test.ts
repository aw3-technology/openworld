import { expect, test } from 'vitest';
import { shortWay } from '../src/scene/globe.ts';

test('the globe never unwinds more than half a turn', () => {
  for (const [from, to] of [[0, 0], [350, -10], [-190, 170], [1450, 10], [-725, -5]]) expect(shortWay(from)).toBeCloseTo(to);
});
