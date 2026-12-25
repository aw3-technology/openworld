import { readFileSync } from 'node:fs';
import { expect, test } from 'vitest';
import { contains } from '../src/geo/geometry.ts';
import { groundAt } from '../src/geo/terrain.ts';
import type { Details, Features, Point, Terrain } from '../src/geo/types.ts';
import { Skater } from '../src/play/skater.ts';
import { Run } from '../src/play/mission.ts';
import { levelQuay, PLAZAS, Spots, UN_PLAZA } from '../src/play/spots.ts';

const load = (f: string) => JSON.parse(readFileSync(`world/places/civic-center/${f}.json`, 'utf8'));
const details: Details = load('details');
const spots = new Spots('civic-center', details);

/** Rides straight, and jumps after `wait` seconds. Returns what was landed and how it ended. */
function ride(from: Point, heading: number, speed: number, wait: number, seconds: number, fps = 60, hold = (_: number) => false) {
  const s = new Skater();
  const landed: string[] = [];
  s.onTrick = (name) => landed.push(name);
  let at = from;
  let popped = false;
  let high = 0;
  for (let t = 0; t < seconds; t += 1 / fps) {
    if (!popped && t >= wait) (s.pop('kickflip'), (popped = true));
    const slide = s.along(speed, 1 / fps);
    if (slide) ({ at, heading, speed } = slide);
    else at = [at[0] + (Math.sin(heading) * speed) / fps, at[1] + (Math.cos(heading) * speed) / fps];
    s.update(1 / fps, at, heading, speed, hold(t), spots);
    high = Math.max(high, s.hop);
  }
  return { s, landed, at, high };
}
const rail = UN_PLAZA.rails[1];
const way = Math.atan2(rail.b[0] - rail.a[0], rail.b[1] - rail.a[1]);
const before = (d: number, side = 0.2): Point => [rail.a[0] - Math.sin(way) * d + Math.cos(way) * side, rail.a[1] - Math.cos(way) * d - Math.sin(way) * side];

test('a kickflip onto a rail turns into a grind, at any frame rate', () => {
  for (const fps of [20, 30, 60, 144]) {
    const { s, landed } = ride(before(3), way, 5, 0.05, 4, fps);
    expect(landed, `${fps} frames a second`).toEqual(['Kickflip', '50-50 grind']);
    expect(s.hop).toBe(0);
    expect(s.busy).toBe(false);
  }
});

test('coming in at an angle makes it a boardslide, and straight across does nothing', () => {
  const start = before(1.6, 1.9);
  const to: Point = [rail.a[0] + Math.sin(way) * 1.2, rail.a[1] + Math.cos(way) * 1.2];
  expect(ride(start, Math.atan2(to[0] - start[0], to[1] - start[1]), 5, 0, 4).landed).toEqual(['Kickflip', 'Boardslide']);
  const over: Point = [(rail.a[0] + rail.b[0]) / 2 - Math.cos(way) * 2, (rail.a[1] + rail.b[1]) / 2 + Math.sin(way) * 2];
  expect(ride(over, way + Math.PI / 2, 4, 0, 3).landed).toEqual(['Kickflip']);
});

test('coming off mid-trick counts for nothing, and you get back on', () => {
  const s = new Skater();
  let landed = 0;
  s.onTrick = () => landed++;
  s.pop('kickflip');
  for (let i = 0; i < 10; i++) s.update(1 / 60, [0, 0], 0, 5, false, null);
  s.bail(true);
  for (let i = 0; i < 40; i++) s.update(1 / 60, [0, 0], 0, 0, false, null);
  s.pop('ollie');
  expect([s.airborne, s.down, landed]).toEqual([false, 1, 0]);
  for (let i = 0; i < 120; i++) s.update(1 / 60, [0, 0], 0, 0, false, null);
  expect([s.fallen, s.down, s.loose]).toEqual([false, 0, [0, 0, 0]]);
  s.pop('ollie');
  expect(s.airborne).toBe(true);
});

test('you can land on a block, roll along it and drop off', () => {
  const pad = UN_PLAZA.boxes.find((b) => b.wide === 1)!;
  const from: Point = [pad.at[0] - pad.along[0] * 4.2, pad.at[1] - pad.along[1] * 4.2];
  const heading = Math.atan2(...pad.along);
  expect(ride(from, heading, 4, 0, 0.9).s.hop).toBeCloseTo(pad.h);
  const { s, landed } = ride(from, heading, 4, 0, 3);
  expect(s.hop).toBe(0);
  expect(landed).toEqual(['Kickflip']);
});

test('rolling off the side of a block just drops you, with no grind', () => {
  const pad = UN_PLAZA.boxes.find((b) => b.wide === 1)!;
  const s = new Skater();
  const landed: string[] = [];
  s.onTrick = (name) => landed.push(name);
  s.reset(pad.h);
  const heading = Math.atan2(...pad.along) - 0.5;
  let [e, n] = pad.at;
  for (let i = 0; i < 90; i++) {
    [e, n] = [e + Math.sin(heading) / 20, n + Math.cos(heading) / 20];
    s.update(1 / 60, [e, n], heading, 3, false, spots);
    expect(s.grinding).toBe(false);
  }
  expect(s.hop).toBe(0);
  expect(landed).toEqual([]);
});

test('a manual lasts while you hold it, and not for ever', () => {
  const flat: Point = [0, 0];
  expect(ride(flat, 0, 4, 99, 3, 60, (t) => t < 2).landed).toEqual(['Manual']);
  // Holding on past your balance throws you off, once, until you let go.
  const s = new Skater();
  let [bails, landed] = [0, 0];
  s.onBail = () => bails++;
  s.onTrick = () => landed++;
  for (let i = 0; i < 720; i++) s.update(1 / 60, flat, 0, 4, true, null);
  expect([bails, landed]).toEqual([1, 0]);
  expect(s.fallen).toBe(false);
});

test('skate spots are on open ground, clear of trees, benches and paths', () => {
  for (const [id, plaza] of Object.entries(PLAZAS)) {
    const read = (f: string) => JSON.parse(readFileSync(`world/places/${id}/${f}.json`, 'utf8'));
    const f: Features = read('features');
    const close = ([e, n]: number[]) => Math.hypot(e - plaza.middle[0], n - plaza.middle[1]) < 80;
    const { bench = [], bin = [] } = (read('details') as Details).props;
    const things = [...f.trees, ...read('trees').trees, ...bench, ...bin].filter(close) as number[][];
    const buildings = f.buildings.filter((b) => b.rings[0].some(close));
    const all = new Spots(id, null);
    const land: Terrain = read('terrain');
    levelQuay(id, land);
    for (const b of plaza.boxes) {
      const heights = [-1, 0, 1].flatMap((x) => [-1, 0, 1].map((y) => groundAt(land, b.at[0] + b.along[0] * b.long * x - b.along[1] * b.wide * y, b.at[1] + b.along[1] * b.long * x + b.along[0] * b.wide * y)));
      expect(Math.max(...heights) - Math.min(...heights), `${plaza.name}, level at ${b.at}`).toBeLessThan(0.3);
      for (const t of things) {
        const [x, y] = [t[0] - b.at[0], t[1] - b.at[1]];
        const [u, v] = [Math.abs(x * b.along[0] + y * b.along[1]) - b.long, Math.abs(-x * b.along[1] + y * b.along[0]) - b.wide];
        expect(Math.hypot(Math.max(0, u), Math.max(0, v)), `${plaza.name}, ${b.at}`).toBeGreaterThan(1);
      }
      for (const [x, y] of [[-1, -1], [-1, 1], [1, -1], [1, 1], [0, 0]]) {
        const p: Point = [b.at[0] + b.along[0] * b.long * x - b.along[1] * b.wide * y, b.at[1] + b.along[1] * b.long * x + b.along[0] * b.wide * y];
        expect(buildings.some((h) => contains(h.rings[0], ...p)), plaza.name).toBe(false);
        expect(f.land.some((r) => contains(r, ...p)), `${plaza.name}, on land`).toBe(true);
      }
    }
    for (const r of f.roads) for (let i = 1; i < r.points.length; i++) {
      const [a, b] = [r.points[i - 1], r.points[i]];
      if (!close(a) && !close(b)) continue;
      for (let t = 0; t <= 1; t += 0.01) expect(all.top(a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t), r.name ?? r.kind).toBe(0);
    }
  }
});

test('a skate mission moves on as you land what it asks for', () => {
  const run = new Run({ v: 1, place: 'x', title: 'Skate', steps: [{ do: 'skate', text: 'Kickflip', land: ['Kickflip'] }, { do: 'skate', text: 'Score', points: 500 }] });
  expect(run.skated('Ollie')).toBe(false);
  expect(run.skated(900)).toBe(false);
  expect(run.skated('Kickflip')).toBe(true);
  expect(run.skated(499)).toBe(false);
  expect(run.skated(500)).toBe(true);
  expect(run.state).toBe('finished');
});
