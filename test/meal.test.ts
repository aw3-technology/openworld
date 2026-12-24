import { describe, expect, it } from 'vitest';
import { hillstoneRoom } from '../src/modules/hillstone.ts';
import { BITES, COURSES, Meal, MENU, served, type Seat } from '../src/modules/meal.ts';
import { person, ROLES } from '../src/modules/roles.ts';
import * as THREE from 'three';

const far = (a: number[], b: number[]) => Math.hypot(a[0] - b[0], a[1] - b[1]);
const seats = hillstoneRoom.seats!;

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
