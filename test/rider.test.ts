import * as THREE from 'three';
import { expect, test } from 'vitest';
import { whole } from '../src/modules/cycles.ts';
import { GARAGE } from '../src/modules/garage.ts';
import { Rider } from '../src/modules/rider.ts';

const wrist = (s: number) => new THREE.Vector3(0.072, 0.88, 0.217 * s);
const ankle = (s: number) => new THREE.Vector3(-0.01, 0.075, 0.085 * s);

test('every rider reaches the bars and the pegs', () => {
  for (const m of GARAGE) {
    if (!m.rider) continue;
    const { grip, foot, left, crank, yaw } = m.rider;
    const r = new Rider();
    // Helmets need a figure to sit on; the bones don't.
    r.sit({ ...m.rider, helmet: undefined }, {});
    for (const s of [1, -1]) {
      const at = s > 0 ? 3 : 9;
      if (grip) {
        const hand = wrist(s).applyMatrix4(r.bones.value[at + 4]);
        expect(hand.distanceTo(new THREE.Vector3(grip[0], grip[1], grip[2] * s)), `${m.name}, hand`).toBeLessThan(0.075);
      }
      if (crank || yaw) continue;
      const to = s < 0 && left ? left : [foot[0], foot[1], foot[2] * s];
      expect(ankle(s).applyMatrix4(r.bones.value[at + 1]).distanceTo(new THREE.Vector3(...to)), `${m.name}, foot`).toBeLessThan(0.05);
    }
  }
});

test('legs and arms keep their length through a turn of the pedals', () => {
  const r = new Rider();
  const pose = GARAGE.find((m) => m.id === 'city')!.rider!;
  for (let turn = 0; turn < 6.3; turn += 0.4) {
    r.sit(pose, { turn, steer: 0.3, speed: 8, roll: 0.3 });
    for (const b of r.bones.value) expect(b.determinant()).toBeCloseTo(1, 3);
  }
});

test('nothing with wheels sinks into the road or costs too much to draw', () => {
  for (const m of GARAGE) {
    if (!m.machine) continue;
    const g = whole(m.machine());
    g.computeBoundingBox();
    expect(g.boundingBox!.min.y, m.name).toBeGreaterThan(-0.015);
    expect(g.getAttribute('position').count / 3, m.name).toBeLessThan(75_000);
  }
});
