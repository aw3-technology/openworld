import * as THREE from 'three';
import { hash } from '../sim/movers.ts';
import { cargoShip } from './craft.ts';
import { buildModel, modelOf } from './garage.ts';
import type { Layer, Moment } from './layer.ts';

interface Loop {
  object: THREE.Object3D;
  turn(seconds: number): void;
  middle: [number, number];
  /** Half-widths of the loop, and the way it leans. */
  size: [number, number];
  lean: number;
  speed: number;
  start: number;
  /** Null floats. */
  up: number | null;
  half: number;
  flies: boolean;
}

/** Boats on the water and aircraft overhead, each on its own round, the same for everyone. */
export class Traffic implements Layer {
  object = new THREE.Group();
  private loops: Loop[] = [];
  private waterAt: (e: number, n: number) => number;

  constructor(radius: number, afloat: (e: number, n: number) => boolean, waterAt: (e: number, n: number) => number, night: { value: number }, few: boolean) {
    this.waterAt = waterAt;
    const colors: Record<string, string[]> = { sailboat: ['#f4f5f4', '#1d3a5f', '#7d1f22', '#f4f5f4'], yacht: ['#f4f6f7', '#1c2836'], speedboat: ['#f1f1ee', '#c4302b', '#2c5f8a'], kayak: ['#f08a24', '#e4c22b', '#3a9a5a'], ship: ['#8a2f28'], blimp: ['#dfeef8'], helicopter: ['#1f4e86'], airliner: ['#2456a6'], seaplane: ['#e7b12c'], quadcopter: ['#e9ebec'] };
    const made = new Map<string, ReturnType<typeof buildModel>>();
    const make = (id: string, k: number) => {
      const color = new THREE.Color(colors[id][k % colors[id].length]);
      const key = id + color.getHexString();
      let m = made.get(key);
      if (!m) made.set(key, (m = buildModel(id === 'ship' ? { shape: cargoShip } : modelOf(id), night, { value: new THREE.Vector4(color.r, color.g, color.b, 0) })));
      return { object: k ? m.mesh.clone() : m.mesh, turn: m.turn };
    };
    const put = (id: string, k: number, loop: Omit<Loop, 'object' | 'turn' | 'half' | 'flies'>) => {
      const m = make(id, k);
      this.object.add(m.object);
      this.loops.push({ ...loop, ...m, half: id === 'ship' ? 80 : modelOf(id).size[0] * 0.8, flies: loop.up !== null });
    };
    // Look for open water wide enough for each boat's round.
    const fleet: [string, number, number, number, number][] = [['ship', 1, 520, 90, 5], ['yacht', 3, 260, 70, 5], ['sailboat', 11, 170, 60, 3.4], ['speedboat', 4, 210, 50, 12], ['kayak', 5, 32, 12, 1.4]];
    let seed = 3;
    for (const [id, count, long, wide, speed] of fleet) {
      for (let k = 0; k < (few ? Math.ceil(count / 2) : count); k++) {
        for (let tries = 0; tries < 160; tries++) {
          seed++;
          const [r, a] = [Math.sqrt(hash(seed)) * radius * 0.94, hash(seed + 0.3) * Math.PI * 2];
          const middle: [number, number] = [Math.cos(a) * r, Math.sin(a) * r];
          const lean = hash(seed + 0.6) * Math.PI;
          const clear = Array.from({ length: 28 }, (_, i) => (i / 28) * Math.PI * 2).every((t) => {
            const [x, y] = [Math.cos(t) * long * 1.1, Math.sin(t) * (wide + 14)];
            return afloat(middle[0] + x * Math.cos(lean) - y * Math.sin(lean), middle[1] + x * Math.sin(lean) + y * Math.cos(lean));
          });
          if (!clear || this.loops.some((l) => Math.hypot(l.middle[0] - middle[0], l.middle[1] - middle[1]) < 90)) continue;
          put(id, k, { middle, size: [long, wide], lean, speed, start: hash(seed + 0.9) * 1e4, up: null });
          break;
        }
      }
    }
    put('blimp', 0, { middle: [radius * 0.1, radius * 0.15], size: [radius * 0.5, radius * 0.35], lean: 0.4, speed: 9, start: 0, up: 330 });
    put('helicopter', 0, { middle: [radius * 0.25, 0], size: [radius * 0.6, radius * 0.42], lean: 1.2, speed: 36, start: 900, up: 235 });
    put('seaplane', 0, { middle: [radius * 0.45, radius * 0.4], size: [radius * 0.5, radius * 0.3], lean: 2.2, speed: 44, start: 400, up: 290 });
    put('airliner', 0, { middle: [0, -radius * 0.6], size: [radius * 2.6, radius * 0.7], lean: 0.15, speed: 110, start: 0, up: 1150 });
    put('airliner', 1, { middle: [radius * 0.4, radius * 0.3], size: [radius * 2.8, radius * 0.9], lean: -0.5, speed: 120, start: 9000, up: 1500 });
  }

  update({ seconds, focus, weather }: Moment) {
    for (const l of this.loops) {
      const round = Math.PI * (l.size[0] + l.size[1]);
      const at = (d: number): [number, number] => {
        const t = ((((l.start + seconds * l.speed + d) % round) + round) % round / round) * Math.PI * 2;
        const [x, y] = [Math.cos(t) * l.size[0], Math.sin(t) * l.size[1]];
        return [l.middle[0] + x * Math.cos(l.lean) - y * Math.sin(l.lean), l.middle[1] + x * Math.sin(l.lean) + y * Math.cos(l.lean)];
      };
      const [e, n] = at(0);
      const far = Math.hypot(e - focus.x, n + focus.z);
      // Small aircraft stay down in a storm.
      l.object.visible = far < (l.half < 4 ? 900 : 4200) && !(l.flies && weather?.storm && l.half < 40 && l.up! < 1000);
      if (!l.object.visible) continue;
      const [e2, n2] = at(Math.max(3, l.half * 0.5));
      const [e3, n3] = at(Math.max(6, l.half));
      const angle = Math.atan2(n2 - n, e2 - e);
      const bend = Math.atan2(n3 - n2, e3 - e2) - angle;
      const turning = Math.atan2(Math.sin(bend), Math.cos(bend)) / Math.max(3, l.half * 0.5);
      if (l.flies) {
        l.object.position.set(e, l.up! + Math.sin(seconds * 0.4 + l.start) * 1.2, -n);
        l.object.rotation.set(THREE.MathUtils.clamp(-turning * l.speed * l.speed * 0.1, -0.5, 0.5), angle, 0, 'YXZ');
      } else {
        const [c, s] = [Math.cos(angle), Math.sin(angle)];
        const wave = (a: number, b: number) => this.waterAt(e + c * a - s * b, n + s * a + c * b);
        const wide = Math.max(0.5, l.half * 0.28);
        l.object.position.set(e, (wave(l.half, 0) + wave(-l.half, 0) + wave(0, 0)) / 3, -n);
        l.object.rotation.set(-Math.atan2(wave(0, -wide) - wave(0, wide), wide * 2) * 0.6, angle, Math.atan2(wave(l.half, 0) - wave(-l.half, 0), l.half * 2), 'YXZ');
      }
      l.turn(performance.now() / 1000);
    }
  }
}
