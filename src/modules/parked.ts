import * as THREE from 'three';
import { square } from '../geo/geometry.ts';
import type { Point } from '../geo/types.ts';
import { moverMaterial, shared } from '../scene/shapes.ts';
import { hash, type Lane } from '../sim/movers.ts';
import { anyParked, carGeometry, type CarKind, carSize, farCar, livery, midCar, PARKED_KINDS } from './cars.ts';
import type { Layer, Moment, Site } from './layer.ts';
import { Scatter, type Spot } from './scatter.ts';

const PAINT = ['#f1f2f3', '#24282e', '#8b939c', '#c8ccd0', '#33527f', '#8f2c27', '#4b5a4f', '#d9d2c3', '#1d3a4a', '#b9a88a', '#6f7f8c', '#274a3b', '#a8431f', '#5c6670'].map((c) => new THREE.Color(c));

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

  constructor(site: Site) {
    this.site = site;
  }
  /**
   * Fills the kerbs, pausing now and then so the page can draw. Kerbs come as seven numbers each: from and to,
   * the way traffic runs, then the way out of the street and how far cars stick out.
   */
  *fill(kerbs: Float32Array, keepClear: Point[], lanes: Lane[] = []): Generator<void, this> {
    const { site } = this;
    const spots = new Map<CarKind, Spot[]>(PARKED_KINDS.map((k) => [k, []]));
    const clear = new Map<string, Point[]>();
    for (const p of keepClear) {
      const key = `${Math.floor(p[0] / 20)},${Math.floor(p[1] / 20)}`;
      clear.set(key, [...(clear.get(key) ?? []), p]);
    }
    // Where moving cars go, so nobody parks in their way.
    const moving = new Set<number>();
    for (const l of lanes) {
      yield;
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
        for (let i = -2; i <= 2; i++) for (let j = -2; j <= 2; j++) if ((u + i - x) ** 2 + (v + j - y) ** 2 < 3.4 && moving.has(square(u + i, v + j))) return true;
        return false;
      });
    const blocked = (e: number, n: number) => {
      const [x, y] = [Math.floor(e / 20), Math.floor(n / 20)];
      for (let i = x - 1; i <= x + 1; i++) for (let j = y - 1; j <= y + 1; j++) if (clear.get(`${i},${j}`)?.some((p) => Math.hypot(p[0] - e, p[1] - n) < 5)) return true;
      return false;
    };
    for (let i = 0; i < kerbs.length; i += 7) {
      if (i % 140 === 0) yield;
      const [ax, ay, bx, by, nx, ny, deep] = kerbs.subarray(i, i + 7);
      const len = Math.hypot(bx - ax, by - ay);
      // Some streets are parked nose to the kerb instead of along it.
      const nosed = deep > 3;
      const count = Math.floor((len + 0.3) / (nosed ? 2.7 : 6.1)) || (len > 4.8 ? 1 : 0);
      const back = nosed ? 2.55 : 1.12;
      const [ux, uy] = [(bx - ax) / len, (by - ay) / len];
      for (let k = 0; k < count; k++) {
        const d = ((k + 0.5) * len) / count;
        const seed = i * 1.31 + d;
        if (hash(seed) > 0.68) continue;
        const [e, n] = [ax + ux * d - nx * back, ay + uy * d - ny * back];
        if (blocked(e, n) || inLane(e, n, nosed ? [nx * 0.8, ny * 0.8] : [ux, uy])) continue;
        // Facing the way traffic runs on that side.
        const turn = (nosed ? Math.atan2(ny, nx) : Math.atan2(uy, ux)) + (hash(seed + 3) - 0.5) * 0.05;
        // One that fits the space.
        const room = nosed ? 5.2 : len / count - 0.35;
        const kind = [1, 5, 7, 9].map((s) => PARKED_KINDS[anyParked(hash(seed + s))]).find((c) => carSize(c)[0] * 2 < room) ?? 'compact';
        const own = livery(kind);
        const spot: Spot = { east: e, north: n, up: site.ground(e, n) + 0.2, turn, tint: own ? new THREE.Color(own) : PAINT[Math.floor(hash(seed + 2) * PAINT.length)] };
        spots.get(kind)!.push(spot);
        this.index({ kind, spot });
      }
    }
    for (const kind of PARKED_KINDS) {
      yield;
      const list = spots.get(kind)!;
      // Nobody's in them, so their lights are off.
      const material = moverMaterial({ value: 0 }, undefined, undefined, undefined, undefined, 0);
      const pools = ([[carGeometry, 0, 14, 6], [midCar, 14, 55, 30], [farCar, 55, 300, 70]] as const).map(([shape, from, range, max], detail) => {
        const geometry = shared(`${kind} ${detail}`, () => shape(kind));
        geometry.setAttribute('coat', new THREE.InstancedBufferAttribute(new Float32Array(max * 4).fill(1), 4));
        geometry.setAttribute('stride', new THREE.InstancedBufferAttribute(new Float32Array(max), 1));
        return new Scatter(list, [{ geometry, material }], { from, range, max, step: range < 20 ? 2 : 8 });
      });
      this.pools.set(kind, pools);
      this.object.add(...pools.map((p) => p.object));
    }
    return this;
  }

  /** Every parked car. */
  all(): ParkedCar[] {
    return [...this.grid.values()].flat();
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
    const car = this.nearest(east, north, 3.2);
    if (!car) return false;
    const [long, wide] = carSize(car.kind as CarKind);
    const [de, dn] = [east - car.spot.east, north - car.spot.north];
    const t = car.spot.turn ?? 0;
    return Math.abs(de * Math.cos(t) + dn * Math.sin(t)) < long && Math.abs(dn * Math.cos(t) - de * Math.sin(t)) < wide;
  }
  update(now: Moment) {
    for (const p of this.pools.values()) for (const q of p) q.update(now);
  }
}
