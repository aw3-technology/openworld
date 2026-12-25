import { readFileSync } from 'node:fs';
import * as THREE from 'three';
import { expect, test } from 'vitest';
import type { Features, Place } from '../src/geo/types.ts';
import { flight, HILLTOPS } from '../src/modules/hilltops.ts';
import { box, type Made, type Tools } from '../src/modules/landmarks.ts';
import { openGround } from '../src/modules/sights.ts';
import { piece } from '../src/scene/shapes.ts';

const read = <T>(file: string) => JSON.parse(readFileSync(new URL(`../world/places/marina/${file}.json`, import.meta.url), 'utf8')) as T;
const site = { ground: (e: number, n: number) => 40 + e * 0.02 + n * 0.1, night: { value: 0 } } as unknown as Tools['site'];

test('a stretched cube is the same as a box made the long way', () => {
  const [quick, slow] = [box(2, 3, 4, 5, 6, 7, '#a5583f', 0.4), piece(new THREE.BoxGeometry(2, 3, 4).translate(5, 6, 7), { color: '#a5583f', shine: 0.4 })];
  for (const name of ['position', 'normal', 'color', 'part', 'glow']) {
    const [a, b] = [quick, slow].map((g) => [...g.getAttribute(name).array]);
    expect(a.length).toBe(b.length);
    a.forEach((v, i) => expect(v).toBeCloseTo(b[i], 5));
  }
});

test('steps climb with the hill', () => {
  const steps = flight(site, [0, 0], [0, 20], 5);
  const middles = steps.map((g) => { g.computeBoundingBox(); return g.boundingBox!.getCenter(new THREE.Vector3()); });
  expect(steps.length).toBeGreaterThan(40);
  middles.slice(1).forEach((m, i) => expect(m.y).toBeGreaterThan(middles[i].y));
});

test('the hilltop parks are built from their real courts and playgrounds', () => {
  const features = read<Features>('features');
  for (const sight of HILLTOPS) {
    const { object } = sight.make({ site, features, stone: new THREE.MeshBasicMaterial() } as unknown as Tools) as Made;
    let corners = 0;
    object.traverse((o) => {
      const at = (o as THREE.Mesh).geometry?.getAttribute('position');
      if (!at) return;
      corners += at.count;
      expect([...at.array].every(Number.isFinite)).toBe(true);
    });
    // Courts alone come to several thousand.
    expect(corners).toBeGreaterThan(8000);
  }
});

test('grass keeps off the steps and courts but not the lawns', () => {
  const free = openGround(read<Place>('place'), 'bare');
  expect(free(-323, -630)).toBe(false);
  expect(free(-1112, -330)).toBe(false);
  expect(free(-400, -620)).toBe(true);
});
