import { describe, expect, it } from 'vitest';
import { FERRY, layOut } from '../src/modules/ferry.ts';
import { HallWalk, type Spot } from '../src/scene/hall.ts';

layOut({ put() {}, glass: [], bricks: [], boards: { add() {} } });

/** Everywhere you can get to on one floor without using the stairs or the lift. */
function reach(level: number, [x0, z0]: Spot) {
  const walk = new HallWalk(FERRY);
  walk.level = level;
  walk.open = 1;
  const step = 0.2;
  const seen = new Set<string>();
  const spots: Spot[] = [];
  const queue: Spot[] = [[0, 0]];
  const onRamp = ([x, z]: Spot) => FERRY.ramps.some(({ low, area }) => (low === level || low + 1 === level) && x > area[0] && x < area[2] && z > area[1] && z < area[3]);
  while (queue.length) {
    const [i, j] = queue.pop()!;
    const at: Spot = [x0 + i * step, z0 + j * step];
    const key = `${i},${j}`;
    if (seen.has(key)) continue;
    seen.add(key);
    spots.push(at);
    if (onRamp(at)) continue;
    for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const to: Spot = [at[0] + dx * step, at[1] + dz * step];
      if (walk.canGo(at, to)) queue.push([i + dx, j + dz]);
    }
  }
  return { spots, near: ([x, z]: Spot, r: number) => spots.some((s) => Math.hypot(s[0] - x, s[1] - z) < r) };
}

describe('the Ferry Building', () => {
  const inside = (d: (typeof FERRY.doors)[number]): Spot => [d.at[0] + d.inward[0] * 3.12, d.at[1] + d.inward[1] * 3.12];
  const floors = [reach(0, inside(FERRY.doors[1])), reach(1, [16.8, 16.7]), reach(2, [-3.4, -1.9])];
  const lift: Spot = [FERRY.lift.area[2] - 1, (FERRY.lift.door[0] + FERRY.lift.door[1]) / 2];

  it('lets you in by every door and through to all the others', () => {
    for (const d of FERRY.doors) expect(floors[0].near(inside(d), 0.3), `door at ${d.at}`).toBe(true);
  });
  it('joins the floors by stairs and lift', () => {
    for (const [k, f] of floors.entries()) expect(f.near(lift, 0.4), `lift on ${k}`).toBe(true);
    for (const { low, area, up } of FERRY.ramps) {
      const z = (area[1] + area[3]) / 2;
      const [foot, head] = up > 0 ? [area[0], area[2]] : [area[2], area[0]];
      expect(floors[low].near([foot, z], 0.4), `foot from ${low}`).toBe(true);
      expect(floors[low + 1].near([head, z], 0.4), `head to ${low + 1}`).toBe(true);
    }
  });
  it('puts everyone where you can talk to them', () => {
    // The offices at the south end are closed, and you can't climb over an audience.
    const apart = ({ level, at: [x, z] }: (typeof FERRY.people)[number]) => (level === 1 && x > 67.4) || (level === 2 && x > 24 && x < 37 && z < -8);
    const lost = FERRY.people.filter((p) => !apart(p) && !floors[p.level].near(p.at, 2.3)).map((p) => `${p.role} on ${p.level} at ${p.at}`);
    expect(lost).toEqual([]);
  });
  it('keeps you inside, and out of the holes in the floor', () => {
    for (const f of floors) expect(f.spots.every(([x, z]) => Math.abs(x) < 100.6 && z > -23.6 && z < 32.6)).toBe(true);
    expect(floors[1].spots.some(([x, z]) => Math.abs(x) > 23 && Math.abs(x) < 65 && z > 3.2 && z < 12.8)).toBe(false);
    expect(floors[2].spots.some(([x, z]) => x > -73 && z > 1.8 && z < 14.2 && Math.abs(Math.abs(x) - 20) > 1.5)).toBe(false);
  });
  it('carries you up the stairs', () => {
    const walk = new HallWalk(FERRY);
    let at: Spot = [4, 16.7];
    for (let i = 0; i < 80; i++) {
      const to: Spot = [at[0] + 0.16, at[1]];
      if (!walk.canGo(at, to)) break;
      walk.moved((at = to));
    }
    expect(walk.level).toBe(1);
    expect(walk.up).toBe(FERRY.levels[1]);
  });
});
