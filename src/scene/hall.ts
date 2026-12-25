import * as THREE from 'three';
import type { Building, Point } from '../geo/types.ts';
import { seated } from '../modules/figures.ts';
import { withCoat, type Someone } from '../modules/folk.ts';
import { ROLES } from '../modules/roles.ts';
import { hash } from '../sim/movers.ts';
import { body, materials, type Interior, type RoomKind } from './interior.ts';
import { merge, piece } from './shapes.ts';

/** What the rest of the game needs from the inside of a building, however it was made. */
export type Indoors = Pick<Interior, 'object' | 'name' | 'height' | 'door' | 'inward' | 'storey' | 'storeys' | 'building' | 'canGo' | 'blocked' | 'update' | 'nearest' | 'call' | 'riding' | 'inCabin' | 'atDoor' | 'kindAt' | 'floorName' | 'dispose'> & Partial<Pick<Interior, 'seatNear' | 'dine'>> & { core: { lift: boolean } | null };

/** Metres across the building's own plan. */
export type Spot = [x: number, z: number];
export type Rect = [x0: number, z0: number, x1: number, z1: number];
export interface Ramp { low: number; area: Rect; up: 1 | -1 }
export interface Lift { area: Rect; door: [z0: number, z1: number] }
/** A big building laid out by hand: several floors, holes between them, stairs, a lift and more than one way in. */
export interface HallPlan {
  ids: string[];
  name: string;
  origin: Point;
  along: Point;
  /** Half its length and half its depth. */
  half: Spot;
  /** Height of each floor above the ground. */
  levels: number[];
  floors: string[];
  doors: { at: Spot; inward: Spot }[];
  /** Stops you and the camera. One list for each floor. */
  walls: Rect[][];
  /** Stops only you: furniture, railings and the edges of openings. */
  things: Rect[][];
  ramps: Ramp[];
  /** Opens towards +x. */
  lift: Lift;
  ceiling(level: number, x: number, z: number): number;
  people: { level: number; role: string; at: Spot; turn: number; sit?: boolean; up?: number; says?: string[] }[];
  kindAt(level: number, x: number, z: number): RoomKind;
  build(): THREE.Object3D;
}

const ROOM = 0.32;
const STEP = 2.4;
const hits = ([x0, z0, x1, z1]: Rect, x: number, z: number, room: number) => x > x0 - room && x < x1 + room && z > z0 - room && z < z1 + room;
const depth = ([x0, z0, x1, z1]: Rect, x: number, z: number) => Math.min(x - x0, x1 - x, z - z0, z1 - z);

/** Finds your way about a hall laid out by hand. Knows nothing about drawing. */
/** A ceiling this high means there isn't one. */
export const OPEN_SKY = 40;

export class HallWalk {
  level = 0;
  ramp: Ramp | null = null;
  /** Height underfoot, above the ground floor. */
  up = 0;
  open = 0;
  readonly plan: HallPlan;
  constructor(plan: HallPlan) {
    this.plan = plan;
  }

  local([e, n]: Point): Spot {
    const { origin: [oe, on], along: [c, s] } = this.plan;
    return [(e - oe) * c + (n - on) * s, (e - oe) * s - (n - on) * c];
  }
  world([x, z]: Spot): Point {
    const { origin: [oe, on], along: [c, s] } = this.plan;
    return [oe + x * c + z * s, on + x * s - z * c];
  }
  /** How far up a ramp a point is: 0 at the foot, 1 at the top. */
  private climb({ area: [x0, , x1], up }: Ramp, x: number) {
    const t = (x - x0) / (x1 - x0);
    return up > 0 ? t : 1 - t;
  }
  get inLift() {
    return this.liftAt;
  }
  private liftAt = false;

  canGo(from: Spot, to: Spot): boolean {
    const { walls, things, ramps, lift } = this.plan;
    const [x, z] = to;
    if (this.ramp) {
      const [, z0, , z1] = this.ramp.area;
      return z > z0 + 0.2 && z < z1 - 0.2;
    }
    for (const r of ramps) {
      if (this.level !== r.low && this.level !== r.low + 1) continue;
      const [x0, z0, x1, z1] = r.area;
      if (x < x0 || x > x1 || z < z0 - 0.25 || z > z1 + 0.25) continue;
      const was = this.climb(r, from[0]);
      return z > z0 + 0.2 && z < z1 - 0.2 && (this.level === r.low ? was < 0 : was > 1);
    }
    if (this.open < 0.6 && hits([lift.area[2] - 0.05, lift.door[0], lift.area[2] + 0.1, lift.door[1]], x, z, 0.2)) return false;
    // Anything you're already up against only stops you going further in.
    return [walls[this.level], things[this.level]].every((list) => list.every((r) => !hits(r, x, z, ROOM) || (hits(r, ...from, ROOM) && depth(r, x, z) < depth(r, ...from))));
  }

  moved([x, z]: Spot) {
    const { ramps, levels, lift } = this.plan;
    this.ramp ??= ramps.find((r) => (r.low === this.level || r.low + 1 === this.level) && hits(r.area, x, z, 0)) ?? null;
    if (this.ramp) {
      const t = this.climb(this.ramp, x);
      const { low } = this.ramp;
      this.up = levels[low] + (levels[low + 1] - levels[low]) * THREE.MathUtils.clamp(t, 0, 1);
      if (t <= 0 || t >= 1) [this.level, this.ramp] = [t <= 0 ? low : low + 1, null];
    } else this.up = levels[this.level];
    this.liftAt = !this.ramp && hits(lift.area, x, z, 0);
  }
}

export class Hall implements Indoors {
  object = new THREE.Group();
  readonly name: string;
  readonly building: Building;
  readonly core = { lift: true };
  readonly storeys: number;
  door: Point;
  inward: Point;
  private plan: HallPlan;
  private walk: HallWalk;
  private base: number;
  private here: Spot = [0, 0];
  private people: (Someone & { level: number })[] = [];
  private cabin = new THREE.Group();
  private gates: THREE.Mesh[] = [];
  private lift: { from: number; to: number; t: number } | null = null;
  private own: THREE.BufferGeometry[] = [];

  constructor(plan: HallPlan, building: Building, from: Point, ground: number) {
    this.plan = plan;
    this.building = building;
    this.name = plan.name;
    this.storeys = plan.levels.length;
    this.walk = new HallWalk(plan);
    this.base = ground + 0.14;
    [this.door, this.inward] = this.nearestDoor(this.walk.local(from));
    const { origin, along } = plan;
    this.object.position.set(origin[0], this.base, -origin[1]);
    this.object.rotation.y = Math.atan2(along[1], along[0]);
    this.object.add(plan.build());
    this.addPeople();
    this.addLift();
  }

  private nearestDoor([x, z]: Spot): [Point, Point] {
    const d = [...this.plan.doors].sort((a, b) => Math.hypot(a.at[0] - x, a.at[1] - z) - Math.hypot(b.at[0] - x, b.at[1] - z))[0];
    const at = this.walk.world(d.at);
    // A good few steps in, so there's room for the camera behind you.
    const [e, n] = this.walk.world([d.at[0] + d.inward[0] * STEP, d.at[1] + d.inward[1] * STEP]);
    return [at, [e - at[0], n - at[1]]];
  }

  private addPeople() {
    const groups = new Map<string, HallPlan['people']>();
    this.plan.people.forEach((p, i) => {
      const role = p.says ? { ...ROLES[p.role], lines: p.says } : ROLES[p.role];
      this.people.push({ role, seed: 400 + i * 5.3, at: this.walk.world(p.at), place: this.name, level: p.level });
      // Kept in small crowds, so the ones behind you aren't drawn.
      const key = `${p.role},${!!p.sit},${p.level},${Math.floor(p.at[0] / 50)}`;
      groups.set(key, [...(groups.get(key) ?? []), p]);
    });
    const o = new THREE.Object3D();
    for (const [key, list] of groups) {
      const [who, sit] = key.split(',');
      const g = withCoat(sit === 'true' ? seated(body(who)) : body(who).clone(), list.length);
      const mesh = new THREE.InstancedMesh(g, materials().things, list.length);
      list.forEach((p, i) => {
        o.position.set(p.at[0], this.plan.levels[p.level] + 0.01 + (p.up ?? 0), p.at[1]);
        o.rotation.y = p.turn;
        o.updateMatrix();
        mesh.setMatrixAt(i, o.matrix);
        // Staff wear their uniform. Everyone else wears their own clothes.
        const c = new THREE.Color(/chef|waiter|host|clerk/.test(who) ? ROLES[who].coat : ['#8c4a3e', '#3f6b5c', '#2f4b73', '#d9d3c4', '#26282c', '#c99a3b', '#7d5a86', '#6f7f8a'][Math.floor(hash(p.at[0] * 3.7 + p.at[1]) * 8)]);
        g.getAttribute('coat').setXYZW(i, c.r, c.g, c.b, hash(p.at[0] * 3.1 + p.at[1] * 1.7));
      });
      mesh.receiveShadow = true;
      this.own.push(g);
      this.object.add(mesh);
    }
  }

  private addLift() {
    const { area: [x0, z0, x1, z1], door: [d0, d1] } = this.plan.lift;
    const [w, d, x, z] = [x1 - x0, z1 - z0, (x0 + x1) / 2, (z0 + z1) / 2];
    const box = (bw: number, h: number, bd: number, bx: number, y: number, bz: number, color: string, shine: number, glow?: string) => piece(new THREE.BoxGeometry(bw, h, bd).translate(bx, y, bz), { color, shine, glow });
    const shell = merge([box(w, 0.04, d, x, 0.02, z, '#4b4f55', 0.4), box(w, 0.04, d, x, 2.5, z, '#eeeeea', 0.1), box(0.04, 2.5, d, x0 + 0.06, 1.25, z, '#c9ced2', 0.9), box(w, 2.5, 0.04, x, 1.25, z0 + 0.06, '#a8794c', 0.5), box(w, 2.5, 0.04, x, 1.25, z1 - 0.06, '#a8794c', 0.5), box(0.8, 0.02, 0.8, x, 2.47, z, '#fff6e4', 0, '#fff0d0')]);
    const gate = merge([box(0.05, 2.25, (d1 - d0) / 2, 0, 1.13, 0, '#c4c9cd', 0.85)]);
    this.own.push(shell, gate);
    this.cabin.add(new THREE.Mesh(shell, materials().things));
    for (let i = 0; i < 2; i++) {
      const m = new THREE.Mesh(gate, materials().things);
      m.position.x = x1 + 0.03;
      this.gates.push(m);
      this.cabin.add(m);
    }
    this.object.add(this.cabin);
  }

  get height() {
    return this.base + this.walk.up;
  }
  get storey() {
    return this.walk.level;
  }
  get riding() {
    return this.lift !== null;
  }
  get inCabin() {
    return this.walk.inLift;
  }
  get atDoor() {
    return this.storey === 0 && !this.walk.ramp && Math.hypot(...this.walk.local(this.door).map((v, i) => v - this.here[i])) < 3.6;
  }
  floorName(k: number) {
    return this.plan.floors[k];
  }
  kindAt(k: number): RoomKind {
    return this.plan.kindAt(k, ...this.here);
  }
  nearest(reach = 2.4): Someone | null {
    if (this.walk.ramp) return null;
    const at = this.walk.world(this.here);
    return this.people.filter((p) => p.level === this.storey).map((p) => ({ p, d: Math.hypot(p.at[0] - at[0], p.at[1] - at[1]) })).filter((x) => x.d < reach).sort((a, b) => a.d - b.d)[0]?.p ?? null;
  }
  call(to: number) {
    if (this.inCabin && to !== this.storey) this.lift = { from: this.storey, to, t: 0 };
  }
  canGo(from: Point, to: Point): boolean {
    return !this.lift && this.walk.canGo(this.walk.local(from), this.walk.local(to));
  }
  /** Whether there's a roof overhead, or a courtyard open to the sky. */
  roofed(e: number, n: number): boolean {
    return this.inCabin || this.plan.ceiling(this.storey, ...this.walk.local([e, n])) < OPEN_SKY;
  }
  /** Something the camera shouldn't pass through. */
  blocked(e: number, n: number, height: number): boolean {
    const [x, z] = this.walk.local([e, n]);
    const up = height - this.base;
    const { walls, lift, ceiling, levels } = this.plan;
    if (this.inCabin) return !hits(lift.area, x, z, -0.12) || up > this.walk.up + 2.4;
    if (this.walk.ramp) return up > this.walk.up + 3 || !hits(this.walk.ramp.area, x, z, 1);
    return up > ceiling(this.storey, x, z) - 0.2 || up < levels[this.storey] + 0.2 || walls[this.storey].some((r) => hits(r, x, z, 0.12));
  }

  update(e: number, n: number, dt: number) {
    this.here = this.walk.local([e, n]);
    const { levels, lift } = this.plan;
    if (this.lift) {
      const { from, to } = this.lift;
      if (this.walk.open < 0.02) this.lift.t += dt / (1.6 + Math.abs(to - from) * 1.2);
      const t = Math.min(1, this.lift.t);
      this.walk.up = levels[from] + (levels[to] - levels[from]) * t * t * (3 - 2 * t);
      if (t >= 1) [this.walk.level, this.lift] = [to, null];
    } else this.walk.moved(this.here);
    const [x1, [d0, d1]] = [lift.area[2], lift.door];
    const near = !this.walk.ramp && Math.hypot(this.here[0] - x1, this.here[1] - (d0 + d1) / 2) < 2.6;
    this.walk.open += THREE.MathUtils.clamp((near && !this.lift ? 1 : 0) - this.walk.open, -dt * 1.8, dt * 1.8);
    this.cabin.position.y = this.walk.up - (this.walk.ramp ? this.walk.up - levels[this.walk.ramp.low] : 0);
    const half = (d1 - d0) / 4;
    this.gates.forEach((g, i) => (g.position.z = (d0 + d1) / 2 + (i ? 1 : -1) * half * (1 + this.walk.open * 1.9)));
    // You can leave by any of the doors.
    [this.door, this.inward] = this.nearestDoor(this.here);
  }

  dispose() {
    for (const g of this.own) g.dispose();
    this.object.traverse((o) => o instanceof THREE.Mesh && o.userData.own && (o.geometry as THREE.BufferGeometry).dispose());
    this.object.removeFromParent();
  }
}
