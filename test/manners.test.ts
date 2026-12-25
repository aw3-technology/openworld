import { expect, test } from 'vitest';
import { Manners, type Passer, type You } from '../src/sim/manners.ts';

const walker = (key: number, east: number, north: number, angle: number, along = 5): Passer => ({ key, pose: { east, north, angle, scale: 1, along } });
/** Plays out a few seconds, and gives the closest any two came, and how fast anyone was moved sideways. */
function play(at: (t: number) => { people: Passer[]; you: You | null }, open = (_e: number, _n: number) => true) {
  const m = new Manners();
  const dt = 1 / 60;
  let [closest, jump] = [Infinity, 0];
  let before = new Map<number, number>();
  let last: Passer[] = [];
  for (let t = 0; t < 12; t += dt) {
    const { people, you } = at(t);
    const base = people.map((p) => p.pose.north);
    m.step(people, you, dt, open);
    const spots = [...people.map((p) => [p.pose.east, p.pose.north, p.key]), ...(you ? [[you.east, you.north, -1]] : [])];
    for (const [i, a] of spots.entries()) for (const b of spots.slice(i + 1)) if (a[2] !== b[2]) closest = Math.min(closest, Math.hypot(a[0] - b[0], a[1] - b[1]));
    const now = new Map(people.map((p, i) => [i, p.pose.north - base[i]]));
    for (const [i, v] of now) jump = Math.max(jump, Math.abs(v - (before.get(i) ?? 0)));
    before = now;
    last = people;
  }
  return { closest, jump, last };
}

test('two people walking straight at each other both step aside, then go back to their line', () => {
  const { closest, jump, last } = play((t) => ({ people: [walker(1, -8 + t * 1.3, 0, 0), walker(2, 8 - t * 1.3, 0, Math.PI)], you: null }));
  expect(closest).toBeGreaterThan(0.6);
  expect(jump).toBeLessThan(0.03);
  expect(Math.abs(last[0].pose.north)).toBeLessThan(0.02);
});

test('people go round you, standing or running at them', () => {
  expect(play((t) => ({ people: [walker(1, -8 + t * 1.3, 0.05, 0)], you: { east: 0, north: 0, speed: 0 } })).closest).toBeGreaterThan(0.6);
  expect(play((t) => ({ people: [walker(1, -8 + t * 1.3, 0, 0)], you: { east: 20 - t * 5, north: 0, speed: 5 } })).closest).toBeGreaterThan(0.55);
});

test('a pair moves over together, and whoever has stopped stays put', () => {
  const { closest, last } = play((t) => ({ people: [walker(1, -8 + t * 1.3, 0.33, 0), walker(1, -8 + t * 1.3, -0.33, 0), walker(2, 0, 0, 1, 0)], you: null }));
  expect(closest).toBeGreaterThan(0.5);
  expect(last[0].pose.north - last[1].pose.north).toBeCloseTo(0.66);
  expect(last[2].pose.north).toBe(0);
});

test('nobody steps off the pavement to let you by', () => {
  // The road starts just to their right.
  const open = (_e: number, n: number) => n > -0.5;
  const { closest } = play((t) => {
    return { people: [walker(1, -8 + t * 1.3, 0, 0)], you: { east: 0, north: 0, speed: 0 } };
  }, open);
  expect(closest).toBeGreaterThan(0.6);
});
