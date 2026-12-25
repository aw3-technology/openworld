import { expect, test } from 'vitest';
import { lane, type Pose } from '../src/sim/movers.ts';
import { depth, Posts, row } from '../src/sim/posts.ts';
import { aside, Queue } from '../src/sim/queue.ts';

const you = { east: 100, north: 0, facing: Math.PI / 2, long: 2.3, wide: 0.9 };

test('an outline meets round things at its edges and corners', () => {
  // Facing east, so it's long from west to east.
  expect(depth(you, [102.6, 0, 0.5])).toBeCloseTo(0.2);
  expect(depth(you, [100, 1.6, 0.5])).toBeCloseTo(-0.2);
  expect(depth(you, [100, 0, 0.5])).toBeGreaterThan(1);
  const posts = new Posts();
  posts.add([100, 1.2, 0.5]);
  expect(posts.depth(you)).toBeCloseTo(0.2);
  expect(posts.depth({ ...you, north: -40 })).toBeLessThan(0);
  // A bench is in the way on the ground, but not once you've jumped.
  const bench = new Posts();
  bench.add([100, 1.2, 0.5, 0.45]);
  expect(bench.depth(you)).toBeCloseTo(0.2);
  expect(bench.depth(you, 0.4)).toBe(-Infinity);
});

test('a bus is solid along its whole length', () => {
  const bus = row(0, 0, 0, 6, 1.3);
  for (let x = -6; x <= 6; x += 0.5) expect(Math.max(...bus.map((r) => depth({ east: x, north: 0, facing: 0, long: 0.2, wide: 0.2 }, r))), `${x}`).toBeGreaterThan(0);
});

test('traffic queues behind you, then catches up with its timetable', () => {
  const road = lane([[0, 0], [600, 0]], 0, 8, 34, 1)!;
  const queue = new Queue();
  const run = (from: number, to: number, where: typeof you) => {
    let cars: { pose: Pose; id: number }[] = [];
    for (let t = from; t < to; t += 1 / 30) {
      queue.tick();
      cars = [0, 1].map((id) => ({ id, pose: { east: t * 8 - id * 12, north: 0, angle: 0, scale: 1, along: t * 8 - id * 12 } }));
      queue.hold(road, cars, where, t, 1 / 30);
    }
    return cars.sort((a, b) => a.id - b.id).map((c) => c.pose.east);
  };
  const [first, second] = run(2, 20, you);
  // Bumper to bumper without touching.
  expect(first).toBeGreaterThan(90);
  expect(first).toBeLessThan(100 - 2.3 - 2.3);
  expect(second).toBeLessThan(first - 4.8);
  expect(queue.impatient).toBeGreaterThan(0);
  const [later] = run(20, 73, { ...you, north: 60 });
  expect(later).toBeGreaterThan(570);
});

test('people step aside, to the side they are on', () => {
  const car = { ...you, speed: 8 };
  expect(aside({ east: 104, north: 0.4 }, car)).toBeLessThan(0);
  expect(aside({ east: 104, north: -0.4 }, car)).toBeGreaterThan(0);
  expect(aside({ east: 104, north: 4 }, car)).toBe(0);
  expect(aside({ east: 80, north: 0 }, car)).toBe(0);
});

test('someone coming the other way goes round you, rather than both waiting for ever', () => {
  const road = lane([[0, 0], [600, 0]], 0, 8, 34, 1)!;
  const queue = new Queue();
  const facing = { ...you, facing: -Math.PI / 2 };
  let widest = 0;
  let last: Pose | null = null;
  for (let t = 2; t < 40; t += 1 / 30) {
    queue.tick();
    const cars = [{ id: 0, pose: { east: t * 8, north: 0, angle: 0, scale: 1, along: t * 8 } as Pose }];
    queue.hold(road, cars, facing, t, 1 / 30);
    last = cars[0].pose;
    // Never through you: alongside, they're well over to one side.
    if (Math.abs(last.east - 100) < 3) expect(Math.abs(last.north), `at ${last.east}`).toBeGreaterThan(1.8);
    widest = Math.max(widest, Math.abs(last.north));
  }
  expect(last!.east).toBeGreaterThan(140);
  expect(widest).toBeLessThan(3);
  expect(Math.abs(last!.north)).toBeLessThan(0.1);
});
