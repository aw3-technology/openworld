import { expect, test } from 'vitest';
import { Combo, motion, TRICKS, type TrickId } from '../src/play/tricks.ts';

const ids = Object.keys(TRICKS) as TrickId[];
const TURN = Math.PI * 2;

test('every trick starts and ends with the board under your feet', () => {
  for (const id of ids) {
    for (const t of [0, 1]) {
      const m = motion(id, t);
      expect(Math.abs(Math.sin(m.flip / 2)), id).toBeCloseTo(0);
      // The board looks the same either way round.
      expect(Math.abs(Math.sin(m.shove)), id).toBeCloseTo(0);
      expect(Math.abs(Math.sin(m.spin / 2)), id).toBeCloseTo(0);
      expect(m.clear, id).toBeCloseTo(0);
      expect(m.tuck, id).toBeCloseTo(0);
    }
    expect(motion(id, 1).nose, id).toBe(0);
  }
});

test('feet keep out of the way of a turning board', () => {
  // The deck is 10 cm from middle to edge, so that's how high the edge comes when it's on its side.
  for (const id of ids) for (let t = 0; t <= 1; t += 0.01) {
    const m = motion(id, t);
    if (TRICKS[id].flip) expect(m.clear, `${id} at ${t}`).toBeGreaterThanOrEqual(Math.abs(Math.sin(m.flip)) * 0.1 - 0.012);
  }
});

test('a kickflip rolls towards your heels and a heelflip towards your toes', () => {
  expect(motion('kickflip', 0.4).flip).toBeLessThan(0);
  expect(motion('heelflip', 0.4).flip).toBeGreaterThan(0);
  expect(motion('tre', 1).shove).toBeCloseTo(-TURN);
});

test('tricks in a row are worth more, and the same one again less', () => {
  const c = new Combo();
  c.add('Ollie', 50);
  c.add('Kickflip', 150);
  expect(c.points).toBe(400);
  expect(c.update(1, false)).toBe(0);
  expect(c.update(5, true)).toBe(0);
  expect(c.update(2, false)).toBe(400);
  expect(c.names).toEqual([]);
  c.add('Ollie', 50);
  c.add('Ollie', 50);
  expect(c.points).toBe(150);
});
