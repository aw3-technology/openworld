import { expect, test } from 'vitest';
import * as THREE from 'three';
import type { Features, Place } from '../src/geo/types.ts';
import type { Site } from '../src/modules/layer.ts';
import { Landmarks } from '../src/modules/landmarks.ts';
import { sightsIn } from '../src/modules/sights.ts';

const place = { id: 'nowhere', city: 'San Francisco', center: [37.7955, -122.3937], radius: 2400, spawn: [0, 0] } as unknown as Place;

test('every sight says where it stands, so that the hidden ones can wait', () => {
  const known = sightsIn(place).flatMap((m) => m.spot ?? []);
  expect(known.length).toBeGreaterThan(20);
  for (const { at, size } of known) expect(Math.hypot(...at) + size).toBeLessThanOrEqual(place.radius);
});

test('landmarks left for later are built on the next call, once each', () => {
  const marks = new Landmarks();
  const asked: string[] = [];
  const make = (name: string) => Object.assign(() => (asked.push(name), { object: new THREE.Group(), instead: [name] }), { spot: { at: [name === 'far' ? 900 : 10, 0] as [number, number], size: 5 } });
  Object.assign(marks, { makes: [make('near'), make('far')] });
  const build = (later?: (at: [number, number]) => boolean) => [...marks.build(place, {} as Features, { night: { value: 0 } } as unknown as Site, {} as never, () => [], [], later)];
  build((at) => at[0] > 400);
  expect(marks.instead).toEqual(['near']);
  build();
  expect(marks.instead).toEqual(['near', 'far']);
  expect(asked).toEqual(['near', 'far']);
});
