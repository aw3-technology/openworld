import * as THREE from 'three';
import { expect, test } from 'vitest';
import { figureGeometry, FIGURES, seated } from '../src/modules/figures.ts';
import { BODY, HEAD, LID, RIDING, SEATED } from '../src/modules/joints.ts';
import { ROLES } from '../src/modules/roles.ts';
import { roadTop } from '../src/modules/fronts.ts';
import { walkers } from '../src/sim/walkers.ts';
import { casting, crowdOf, whoIs } from '../src/modules/crowd.ts';
import { wingMaterial } from '../src/modules/fauna.ts';
import { evenly } from '../src/modules/joints.ts';
import { cross, crossings } from '../src/sim/flow.ts';
import { lane, type Pose } from '../src/sim/movers.ts';
import { keepOff } from '../src/sim/movers.ts';

const everyone = [...FIGURES, ...Object.values(ROLES).map((r) => r.figure)];

test('everyone stands on the ground, at a height people are', () => {
  for (const f of everyone) for (const cell of [0.021, 0.05]) {
    const g = figureGeometry(f, cell);
    g.computeBoundingBox();
    expect(Math.abs(g.boundingBox!.min.y), JSON.stringify(f)).toBeLessThan(0.03);
    expect(g.boundingBox!.max.y).toBeLessThan(f.with === 'umbrella' ? 2.25 : 2.05);
    if (f.with !== 'wheelchair') expect(g.boundingBox!.max.y).toBeGreaterThan(1.72);
    for (const v of g.getAttribute('position').array) if (Number.isNaN(v)) throw new Error('a corner is nowhere');
    for (const v of g.getAttribute('normal').array) if (Number.isNaN(v)) throw new Error('a corner faces nowhere');
  }
}, 180_000);

test('heads turn and eyes blink, sitting or standing, and nobody bobs in their seat', () => {
  const joints = (g: ReturnType<typeof seated>) => new Set(Array.from({ length: g.getAttribute('part').count }, (_, i) => Math.round(g.getAttribute('part').getZ(i) * 100) / 100));
  const up = figureGeometry(FIGURES[0], 0.021);
  expect([...joints(up)]).toEqual(expect.arrayContaining([HEAD, LID, BODY]));
  const down = joints(seated(up));
  expect([...down].sort()).toEqual([RIDING, HEAD + SEATED, LID + SEATED].map((v) => Math.round(v * 100) / 100).sort());
}, 180_000);

test('a path that strays into the road is moved over the kerb, and one that crosses it is left alone', () => {
  const path = (points: [number, number][]) => ({ kind: 'path', width: 2, points }) as unknown as Parameters<typeof keepOff>[0][number];
  const astray = (_e: number, n: number) => n > 0;
  const kerb = (e: number, _n: number, angle: number): [number, number] | null => (Math.abs(Math.cos(angle)) > 0.85 ? [e, -1] : null);
  const [beside, across] = keepOff([path([[0, 0.5], [20, 0.5]]), path([[0, -5], [0, 5]])], astray, kerb);
  expect(beside.points.every(([, n]) => n === -1)).toBe(true);
  expect(across.points).toEqual([[0, -5], [0, 5]]);
});

test('people stand on the road as it is drawn, not under it', () => {
  const road = (kind: string, points: [number, number][]) => ({ kind, width: 10, points });
  const top = roadTop({ roads: [road('street', [[0, 0], [100, 0]]), road('major', [[50, -50], [50, 50]]), road('path', [[0, 20], [100, 20]])] } as unknown as Parameters<typeof roadTop>[0]);
  expect(top(10, 0)).toBe(0.2);
  expect(top(50, 2)).toBe(0.25);
  expect(top(10, 6)).toBe(0);
  expect(top(10, 20)).toBe(0);
});

test('people wait on the pavement, cross in whole steps and never share a spot', () => {
  const roads = [{ kind: 'crossing', width: 3, points: [[0, 0], [14, 0]] }] as unknown as Parameters<typeof crossings>[0];
  const { lit } = crossings(roads, [[7, 5, 0]], (e) => e < -1 || e > 15);
  expect(lit).toHaveLength(1);
  let before: Map<number, Pose> | null = null;
  let waited = 0;
  for (let t = 0; t < 180; t += 0.05) {
    const now = new Map<number, Pose>();
    cross(lit[0], t, 1, (p, id) => now.set(id, p));
    expect(now.size).toBe(6);
    const all = [...now.values()];
    all.forEach((a, i) => all.slice(i + 1).forEach((b) => expect(Math.hypot(a.east - b.east, a.north - b.north)).toBeGreaterThan(0.6)));
    for (const [id, p] of now) {
      const was = before?.get(id);
      // Nobody jumps, not even as the lights change.
      if (was) expect(Math.hypot(p.east - was.east, p.north - was.north)).toBeLessThan(0.08);
      if (was) expect(Math.cos(p.angle - was.angle)).toBeGreaterThan(0.98);
      if (p.along !== 0) continue;
      waited++;
      expect(p.east < -1 || p.east > 15, `${p.east}`).toBe(true);
    }
    before = now;
  }
  expect(waited).toBeGreaterThan(1000);
  expect(Math.cos(evenly(20) * 20 * 4.2)).toBeCloseTo(1);
});

test('birds still beat their wings, which hang on the walking code', () => {
  const lib = THREE.ShaderLib.standard;
  const shader = { vertexShader: lib.vertexShader, fragmentShader: lib.fragmentShader, uniforms: {} };
  wingMaterial().onBeforeCompile(shader as never, null as never);
  expect(shader.vertexShader).toContain('abs(transformed.z) * sin(stride)');
});

test('umbrellas go up in the rain, and each district has its own crowd', () => {
  const count = (place: string, wet: number, is: (f: (typeof FIGURES)[number]) => boolean) => {
    const crowd = crowdOf(place);
    return Array.from({ length: 1000 }, (_, i) => FIGURES[whoIs(crowd, i / 1000, wet)]).filter(is).length;
  };
  const sheltered = (f: (typeof FIGURES)[number]) => f.with === 'umbrella';
  expect(count('mission', 0, sheltered)).toBe(0);
  expect(count('mission', 1, sheltered)).toBeGreaterThan(400);
  // Only the umbrella changes: they're still the same person.
  const crowd = crowdOf('mission');
  for (let i = 0; i < 1000; i++) {
    const [dry, wet] = [0, 1].map((w) => FIGURES[whoIs(crowd, i / 1000, w)]);
    expect([wet.hair, wet.top, wet.hairColor]).toEqual([dry.hair, dry.top, dry.hairColor]);
  }
  const suits = (f: (typeof FIGURES)[number]) => f.top === 'suit';
  expect(count('downtown-san-francisco', 0, suits)).toBeGreaterThan(count('mission', 0, suits) * 4);
});

test('walkers never jump, slow down on hills, stop now and then, and bring children along', () => {
  const l = { ...lane([[0, 0], [300, 0], [300, 200]], 0, 1.3, 22, 77)!, count: 40 };
  // Flat, then a steep hill to the north.
  const all = walkers(l, casting(crowdOf('mission')), { height: (_, n) => Math.max(0, n) * 0.2, stands: () => true });
  let before = new Map<number, Pose>();
  let [stops, pairs, flat, flats, hill, hills] = [0, 0, 0, 0, 0, 0];
  let [furthest, alone] = [0, 0];
  for (let t = 0; t < 250; t += 0.05) {
    const now = new Map<number, Pose>();
    all(1_700_000_000 + t, 1, (p, id) => now.set(id, p));
    for (const [id, p] of now) {
      if (id >= 500) pairs++;
      if (FIGURES[p.who!].child && id < 500) alone++;
      if (p.along <= 0) stops++;
      const was = before.get(id);
      if (!was || was.scale < 1 || p.scale < 1) continue;
      const moved = Math.hypot(p.east - was.east, p.north - was.north);
      furthest = Math.max(furthest, moved);
      if (p.along > 3 && p.north > 20) { hill += moved; hills++; }
      if (p.along > 3 && p.east < 280) { flat += moved; flats++; }
    }
    before = now;
  }
  expect(furthest).toBeLessThan(0.14);
  expect(alone).toBe(0);
  expect(stops).toBeGreaterThan(1000);
  expect(pairs).toBeGreaterThan(1000);
  expect(hill / hills).toBeLessThan((flat / flats) * 0.75);
});

test('clothes follow the weather', () => {
  const share = (warmth: 'cold' | 'hot', top: string) => { const c = crowdOf('marina', warmth); return c.filter((i) => FIGURES[i].top === top).length / c.length; };
  expect(share('cold', 'tank')).toBe(0);
  expect(share('cold', 'coat')).toBeGreaterThan(share('hot', 'coat') * 3);
});
