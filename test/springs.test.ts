import { expect, test } from 'vitest';
import { type Corners, Springs } from '../src/sim/springs.ts';

const car = { long: 1.4, wide: 0.8, bounce: 1.8 };
/** Drives over a profile at a steady speed and says how high it got off the ground. */
function drive(height: (x: number) => number, speed: number, metres: number, fps = 60) {
  const s = new Springs();
  const at = (x: number): Corners => [height(x + 1.4), height(x + 1.4), height(x - 1.4), height(x - 1.4)];
  s.rest(at(0), car);
  let [most, air, thud] = [0, 0, 0];
  for (let x = 0; x < metres; x += speed / fps) {
    s.update(at(x), car, 0, 0, 1 / fps);
    most = Math.max(most, s.y - height(x));
    air = Math.max(air, s.air);
    thud = Math.max(thud, s.thud);
  }
  return { most, air, thud, off: Math.abs(s.y - height(metres)), pitch: s.pitch, roll: s.roll };
}

test('it sits still on the flat and follows a steady slope', () => {
  const flat = drive(() => 5, 20, 200);
  expect(flat.most).toBeLessThan(0.01);
  const hill = drive((x) => x * 0.2, 15, 200);
  expect(hill.air).toBe(0);
  expect(hill.pitch).toBeCloseTo(Math.atan(0.2), 1);
});

test('it flies over a crest when fast, not when slow, and lands', () => {
  const crest = (x: number) => (x < 60 ? x * 0.22 : 13.2);
  const fast = drive(crest, 30, 260);
  expect(fast.most).toBeGreaterThan(1);
  expect(fast.air).toBeGreaterThan(0.6);
  expect(fast.thud).toBeGreaterThan(2);
  expect(fast.off).toBeLessThan(0.05);
  expect(drive(crest, 5, 260).air).toBeLessThan(0.1);
  // The same at a poor frame rate.
  expect(Math.abs(drive(crest, 30, 260, 20).most - fast.most)).toBeLessThan(0.6);
});

test('it dives under braking and leans out of a turn', () => {
  const s = new Springs();
  const flat: Corners = [0, 0, 0, 0];
  s.rest(flat, car);
  for (let i = 0; i < 90; i++) s.update(flat, car, -9, 8, 1 / 60);
  expect(s.pitch).toBeLessThan(-0.01);
  expect(s.pitch).toBeGreaterThan(-0.12);
  expect(s.roll).toBeLessThan(-0.01);
  expect(s.roll).toBeGreaterThan(-0.12);
});
