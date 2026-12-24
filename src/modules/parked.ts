import * as THREE from 'three';
import { square } from '../geo/geometry.ts';
import type { Point } from '../geo/types.ts';
import { moverMaterial } from '../scene/shapes.ts';
import { hash, type Lane } from '../sim/movers.ts';
import { modelOf } from './garage.ts';
import { type CarKind, farCar } from './vehicles.ts';
import type { Layer, Moment, Site } from './layer.ts';
import { Scatter, type Spot } from './scatter.ts';

const KINDS = ['sedan', 'suv', 'hatch', 'pickup', 'classic', 'sports', 'van'];
const SHARE = [0.27, 0.27, 0.2, 0.1, 0.03, 0.05, 0.08];
const PAINT = ['#f1f2f3', '#24282e', '#8b939c', '#c8ccd0', '#33527f', '#8f2c27', '#4b5a4f', '#d9d2c3', '#1d3a4a'].map((c) => new THREE.Color(c));

export interface ParkedCar {
  kind: string;
  spot: Spot;
}

/** Cars along the kerb. You can take one, and it stays wherever you leave it. */
export class Parked implements Layer {
  object = new THREE.Group();
  private pools = new Map<string, Scatter[]>();
  private grid = new Map<string, ParkedCar[]>();
  private site: Site;

  /** Kerbs come as six numbers each: from, to, and the way out of the street. */
  constructor(kerbs: Float32Array, keepClear: Point[], site: Site, lanes: Lane[] = []) {
    this.site = site;
    const spots = new Map<string, Spot[]>(KINDS.map((k) => [k, []]));
    const clear = new Map<string, Point[]>();
    for (const p of keepClear) {
      const key = `${Math.floor(p[0] / 20)},${Math.floor(p[1] / 20)}`;
      clear.set(key, [...(clear.get(key) ?? []), p]);
    }
    // Where moving cars go, so nobody parks in their way.
    const moving = new Set<number>();
    for (const l of lanes) {
      for (let i = 1; i < l.points.length; i++) {
        const [a, b] = [l.points[i - 1], l.points[i]];
        const steps = Math.ceil((l.lengths[i] - l.lengths[i - 1]) / 0.8) || 1;
        for (let k = 0; k <= steps; k++) moving.add(square(a[0] + ((b[0] - a[0]) * k) / steps + 0.5, a[1] + ((b[1] - a[1]) * k) / steps + 0.5));
      }
    }
    const inLane = (e: number, n: number, along: Point) =>
      [-1.8, 0, 1.8].some((d) => {
        const [x, y] = [e + along[0] * d, n + along[1] * d];
        const [u, v] = [Math.round(x), Math.round(y)];
        for (let i = -2; i <= 2; i++) for (let j = -2; j <= 2; j++) if ((u + i - x) ** 2 + (v + j - y) ** 2 < 3.06 && moving.has(square(u + i, v + j))) return true;
        return false;
      });
    const blocked = (e: number, n: number) => {
      const [x, y] = [Math.floor(e / 20), Math.floor(n / 20)];
      for (let i = x - 1; i <= x + 1; i++) for (let j = y - 1; j <= y + 1; j++) if (clear.get(`${i},${j}`)?.some((p) => Math.hypot(p[0] - e, p[1] - n) < 7.5)) return true;
      return false;
    };
    for (let i = 0; i < kerbs.length; i += 6) {
      const [ax, ay, bx, by, nx, ny] = kerbs.subarray(i, i + 6);
      const len = Math.hypot(bx - ax, by - ay);
      for (let d = 9; d < len - 9; d += 6.3) {
        const seed = i * 1.31 + d;
        if (hash(seed) > 0.62) continue;
        const [e, n] = [ax + ((bx - ax) * d) / len - nx * 1.12, ay + ((by - ay) * d) / len - ny * 1.12];
        if (blocked(e, n) || inLane(e, n, [(bx - ax) / len, (by - ay) / len])) continue;
        // Park facing the way traffic runs on that side.
        const turn = Math.atan2(nx, -ny) + (hash(seed + 3) - 0.5) * 0.05;
        let r = hash(seed + 1);
        const kind = KINDS[Math.max(0, SHARE.findIndex((s) => (r -= s) < 0))];
        const spot: Spot = { east: e, north: n, up: site.ground(e, n) + 0.2, turn, tint: PAINT[Math.floor(hash(seed + 2) * PAINT.length)] };
        spots.get(kind)!.push(spot);
        this.index({ kind, spot });
      }
    }
    for (const [kind, list] of spots) {
      const max = 90;
      // Nobody's in them, so their lights are off.
      const material = moverMaterial({ value: 0 });
      const pools = [{ geometry: modelOf(kind).shape(), from: 0, range: 55 }, { geometry: farCar(kind as CarKind), from: 55, range: 300 }].map(({ geometry, from, range }) => {
        geometry.setAttribute('coat', new THREE.InstancedBufferAttribute(new Float32Array(max * 4).fill(1), 4));
        geometry.setAttribute('stride', new THREE.InstancedBufferAttribute(new Float32Array(max), 1));
        return new Scatter(list, [{ geometry, material }], { from, range, max, step: 8 });
      });
      this.pools.set(kind, pools);
      this.object.add(...pools.map((p) => p.object));
    }
  }

  private index(car: ParkedCar) {
    const key = `${Math.floor(car.spot.east / 10)},${Math.floor(car.spot.north / 10)}`;
    this.grid.set(key, [...(this.grid.get(key) ?? []), car]);
  }
  nearest(east: number, north: number, within: number): ParkedCar | null {
    let best: { car: ParkedCar; d: number } | null = null;
    const [x, y] = [Math.floor(east / 10), Math.floor(north / 10)];
    for (let i = x - 1; i <= x + 1; i++) {
      for (let j = y - 1; j <= y + 1; j++) {
        for (const car of this.grid.get(`${i},${j}`) ?? []) {
          const d = Math.hypot(car.spot.east - east, car.spot.north - north);
          if (!car.spot.gone && d < within && d < (best?.d ?? Infinity)) best = { car, d };
        }
      }
    }
    return best?.car ?? null;
  }
  take(car: ParkedCar) {
    car.spot.gone = true;
    for (const p of this.pools.get(car.kind)!) p.refresh();
  }
  /** Leaves a car standing where it is. Kinds that never park just drive off. */
  leave(kind: string, east: number, north: number, turn: number, tint: THREE.Color) {
    const pools = this.pools.get(kind);
    if (!pools) return;
    const spot: Spot = { east, north, up: this.site.ground(east, north) + 0.2, turn, tint };
    this.index({ kind, spot });
    for (const p of pools) p.add(spot);
  }
  /** Whether a spot is inside a parked car. */
  hits(east: number, north: number): boolean {
    const car = this.nearest(east, north, 2.6);
    if (!car) return false;
    const [de, dn] = [east - car.spot.east, north - car.spot.north];
    const t = car.spot.turn ?? 0;
    return Math.abs(de * Math.cos(t) + dn * Math.sin(t)) < 2.35 && Math.abs(dn * Math.cos(t) - de * Math.sin(t)) < 0.95;
  }
  update(now: Moment) {
    for (const p of this.pools.values()) for (const q of p) q.update(now);
  }
}
