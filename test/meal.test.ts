import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { away, contains } from '../src/geo/geometry.ts';
import { HILLSTONE, hillstonePatio, hillstoneRoom } from '../src/modules/hillstone.ts';
import { walkLanes } from '../src/sim/movers.ts';
import { BITES, COURSES, Meal, MENU, served, type Seat } from '../src/modules/meal.ts';
import { person, ROLES } from '../src/modules/roles.ts';
import * as THREE from 'three';

const far = (a: number[], b: number[]) => Math.hypot(a[0] - b[0], a[1] - b[1]);
const seats = hillstoneRoom.seats!;
/** The front door, in the corner of the front patio. */
const DOOR = [-673.9, 1365.35];

describe('eating at Hillstone', () => {
  it('has free seats that nobody is in', () => {
    expect(seats.length).toBeGreaterThan(20);
    for (const s of seats) for (const p of hillstoneRoom.people) expect(far(s.at, p.at), `${p.role} at ${p.at}`).toBeGreaterThan(0.55);
  });
  it('puts every plate within reach, in front of you, and clear of the others', () => {
    for (const s of seats) {
      s.spots.slice(0, 3).forEach((p, i) => {
        expect(far(p, s.at)).toBeLessThan(1.15);
        expect((p[0] - s.at[0]) * Math.cos(s.turn) + (p[1] - s.at[1]) * Math.sin(s.turn)).toBeGreaterThan(0.3);
        for (const q of s.spots.slice(0, i)) expect(far(p, q)).toBeGreaterThan(0.27);
      });
    }
  });
  it('never walks a server through someone', () => {
    for (const { server: [a, b] } of seats) {
      for (const p of hillstoneRoom.people) for (let t = 0; t <= 1; t += 0.1) {
        expect(far([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t], p.at), `${p.role} at ${p.at}`).toBeGreaterThan(0.5);
      }
    }
  });
  it('makes every dish, and leaves less of it after each bite', () => {
    expect(MENU.map((d) => d.id)).toEqual(expect.arrayContaining(['dip', 'artichoke', 'chicken']));
    for (const d of MENU) {
      expect(COURSES).toContain(d.course);
      const left = Array.from({ length: BITES + 1 }, (_, b) => served(d, b).getAttribute('position').count);
      expect(left[BITES], d.name).toBeLessThan(left[0]);
      for (let b = 1; b <= BITES; b++) expect(left[b]).toBeLessThanOrEqual(left[b - 1]);
      const box = new THREE.Box3().setFromBufferAttribute(served(d).getAttribute('position') as THREE.BufferAttribute);
      expect(box.min.y, d.name).toBeGreaterThan(-0.001);
      expect(Math.max(box.max.x, -box.min.x, box.max.z, -box.min.z), d.name).toBeLessThan(0.16);
    }
  });
  it('brings what you ordered, and lets you finish it', () => {
    const g = new THREE.BufferGeometry();
    g.setAttribute('stride', new THREE.BufferAttribute(new Float32Array(1), 1));
    const meal = new Meal(seats[0] as Seat, new THREE.Material(), new THREE.Mesh(g));
    meal.order(MENU.filter((d) => d.id === 'dip' || d.id === 'red'));
    expect(meal.waiting).toBe(true);
    for (let t = 0; t < 20; t += 0.1) meal.update(0.1);
    expect(meal.waiting).toBe(false);
    expect(meal.plates).toHaveLength(2);
    let bites = 0;
    while (meal.bite()) bites++;
    expect(bites).toBe(BITES * 2);
    expect(meal.left).toBe(false);
  });
  it('has Steven Taylor in a booth, with a seat free across from him', () => {
    const him = hillstoneRoom.people.find((p) => p.role === 'steven')!;
    expect(person(1, ROLES.steven).name).toBe('Steven Taylor');
    expect(ROLES.steven.lines).toEqual(['They call me Mr. Burlingame, but Hillstone restaurant is my favorite. I love the French Dip Sandwiches.']);
    expect(Math.min(...seats.map((s) => far(s.at, him.at)))).toBeLessThan(1.9);
  });
});

describe('the patios at Hillstone', () => {
  const { seats: out, people, blocks } = hillstonePatio;
  const features = JSON.parse(readFileSync(new URL('../world/places/downtown-san-francisco/features.json', import.meta.url), 'utf8'));
  const walls = features.buildings.find((b: { id: string }) => b.id === HILLSTONE).rings[0];
  it('has free chairs, with plates in reach and a clear way for the server', () => {
    expect(out.length).toBeGreaterThan(15);
    expect(people.length).toBeGreaterThan(8);
    for (const s of out) {
      for (const p of people) expect(far(s.at, p.at)).toBeGreaterThan(0.55);
      for (const [i, p] of s.spots.entries()) {
        expect(far(p, s.at)).toBeLessThan(1.15);
        for (const q of s.spots.slice(0, i)) expect(far(p, q)).toBeGreaterThan(0.27);
      }
      const [a, b] = s.server;
      for (let t = 0; t <= 1; t += 0.1) {
        const at: [number, number] = [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
        expect(contains(walls, ...at)).toBe(false);
        for (const w of blocks) expect(away(w, ...at), `${s.at} from ${at}`).toBeGreaterThan(0.1);
        for (const p of people) expect(far(p.at, at)).toBeGreaterThan(0.5);
      }
    }
  });
  it('can be walked into from the path, right up to every chair and the front door', () => {
    const [w, s, size, n] = [-705, 1335, 0.25, 280];
    const at = (i: number): [number, number] => [w + (i % n) * size, s + Math.floor(i / n) * size];
    const open = (i: number) => !contains(walls, ...at(i)) && !blocks.some((b) => away(b, ...at(i)) < 0.15);
    const seen = new Set([0]);
    const queue = [0];
    for (let i = queue.pop(); i !== undefined; i = queue.pop()) {
      for (const j of [i % n ? i - 1 : i, i % n < n - 1 ? i + 1 : i, i - n, i + n]) if (j >= 0 && j < n * n && !seen.has(j) && open(j)) seen.add(j), queue.push(j);
    }
    const near = (p: number[], by: number) => [...seen].some((i) => far(at(i), p) < by);
    for (const c of out) expect(near(c.at, 0.9), `${c.at}`).toBe(true);
    expect(near(DOOR, 1), 'the door').toBe(true);
  });
  it('keeps passers-by out of the walls and hedges', () => {
    const hits = new Set<string>();
    for (const l of walkLanes(features.roads)) {
      if (far(l.middle, [-670, 1370]) > l.reach + 40) continue;
      for (let i = 1; i < l.points.length; i++) for (let t = 0; t <= 1; t += 0.01) {
        const [[ax, ay], [bx, by]] = [l.points[i - 1], l.points[i]];
        const p: [number, number] = [ax + (bx - ax) * t, ay + (by - ay) * t];
        if (blocks.some((w) => away(w, ...p) < 0.2)) hits.add(p.map((v) => v.toFixed(0)).join());
      }
    }
    expect([...hits]).toEqual([]);
  });
});
