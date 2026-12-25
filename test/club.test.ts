import { describe, expect, it } from 'vitest';
import { CLUB, layOutClub } from '../src/modules/club.ts';
import { HallWalk, OPEN_SKY, type Spot } from '../src/scene/hall.ts';

layOutClub({ put() {}, glass: [], boards: { add() {} } });

/** Everywhere you can get to on one floor without using the stairs or the lift. */
function reach(level: number, [x0, z0]: Spot) {
  const walk = new HallWalk(CLUB);
  walk.level = level;
  walk.open = 1;
  const step = 0.2;
  const seen = new Set<string>();
  const spots: Spot[] = [];
  const queue: Spot[] = [[0, 0]];
  while (queue.length) {
    const [i, j] = queue.pop()!;
    if (seen.has(`${i},${j}`)) continue;
    seen.add(`${i},${j}`);
    const at: Spot = [x0 + i * step, z0 + j * step];
    spots.push(at);
    if (spots.length > 60_000) break;
    if (CLUB.ramps.some(({ area }) => at[0] > area[0] && at[0] < area[2] && at[1] > area[1] && at[1] < area[3])) continue;
    for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) if (walk.canGo(at, [at[0] + dx * step, at[1] + dz * step])) queue.push([i + dx, j + dz]);
  }
  return { spots, near: ([x, z]: Spot, r: number) => spots.some((s) => Math.hypot(s[0] - x, s[1] - z) < r) };
}
/** Rooms are measured back from the front wall. */
const from = (x: number, z: number): Spot => [x, z - 18.5];

describe('the Officers’ Club', () => {
  const inside = (d: (typeof CLUB.doors)[number]): Spot => [d.at[0] + d.inward[0] * 2.72, d.at[1] + d.inward[1] * 2.72];
  const floors = [reach(0, inside(CLUB.doors[0])), reach(1, from(17.5, 32.2))];

  it.each([['Moraga Hall', 0, 4], ['the Mesa Room', 24, 3.7], ['the Heritage Gallery', 21.5, 14.6], ['Hardie Courtyard', 1, 18], ['Colibrí', -16.8, 7.8], ['the patio', -16, 23], ['the Trust’s office', -26.8, 28.6], ['the events office', -20.6, 28.6], ['the archaeologists', -14.4, 28.6], ['a classroom', -8, 28.6], ['the other classroom', 1.2, 28.6]] as const)('has a way through to %s', (_, x, z) => {
    expect(floors[0].near(from(x, z), 0.5)).toBe(true);
  });
  it('has a way out onto the terrace from the ballroom', () => {
    expect(floors[1].near(from(0, 30), 0.5)).toBe(true);
    expect(floors[1].near(from(0, 23), 0.5)).toBe(true);
  });
  it('joins the floors by stairs and lift', () => {
    const lift: Spot = [CLUB.lift.area[2] - 1, (CLUB.lift.door[0] + CLUB.lift.door[1]) / 2];
    for (const f of floors) expect(f.near(lift, 0.4)).toBe(true);
    const [x0, z0, x1, z1] = CLUB.ramps[0].area;
    expect(floors[0].near([x0, (z0 + z1) / 2], 0.4)).toBe(true);
    expect(floors[1].near([x1, (z0 + z1) / 2], 0.4)).toBe(true);
  });
  it('lets you in at both front doors', () => {
    for (const d of CLUB.doors) expect(floors[0].near(inside(d), 0.3)).toBe(true);
  });
  it('puts everyone where you can talk to them', () => {
    expect(CLUB.people.filter((p) => !floors[p.level].near(p.at, 2.3)).map((p) => `${p.role} on ${p.level} at ${p.at}`)).toEqual([]);
  });
  it('is open to the sky in the courtyard, on the patio and on the terrace, and nowhere else', () => {
    const open = (level: number, x: number, z: number) => CLUB.ceiling(level, ...from(x, z)) >= OPEN_SKY;
    expect([open(0, 0, 18), open(0, -16, 22), open(1, 0, 23)]).toEqual([true, true, true]);
    expect([open(0, 0, 5), open(0, 9, 4), open(0, 7, 18), open(0, 20, 18), open(0, -16, 7), open(0, 0, 26), open(1, 0, 30)]).toEqual(Array(7).fill(false));
  });
  it('keeps you inside its walls', () => {
    expect(floors[0].spots.filter(([x, z]) => Math.abs(x) > 28.3 || z < -20 || z > 18.6).slice(0, 3)).toEqual([]);
    expect(floors[1].spots.filter(([x, z]) => x < -8.5 || x > 18.5 || z < 3 || z > 21.4).slice(0, 3)).toEqual([]);
  });
});
