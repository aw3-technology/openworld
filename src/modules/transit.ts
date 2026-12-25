import type { Outline } from '../sim/posts.ts';
import * as THREE from 'three';
import type { Route, RouteKind } from '../geo/types.ts';
import { moverMaterial, send } from '../scene/shapes.ts';
import { makeLine, SERVICE, transitPose, type Line, type TransitPose } from '../sim/transit.ts';
import type { Layer, Moment, Site } from './layer.ts';
import { fineTransit } from './coaches.ts';
import { transitGeometry } from './vehicles.ts';

const KINDS: RouteKind[] = ['cable', 'streetcar', 'tram', 'bus', 'ferry'];
const RANGE: Record<RouteKind, number> = { cable: 900, streetcar: 1100, tram: 1200, bus: 900, ferry: 3500 };
/** How near one has to be to get the close-up version, and how many can at once. */
const NEAR = 75;
const MOST = 8;
const WATERLINE = -1.6;
const RAIL_TOP = 0.34;
const ROAD_TOP = 0.2;

/** One vehicle of one line, wherever it happens to be. */
export interface Ride {
  line: Line;
  index: number;
}
export interface Seat {
  position: THREE.Vector3;
  /** Direction of travel, in radians clockwise from north. */
  heading: number;
  halted: boolean;
  /** Metres and stops left on this trip. */
  left: number;
}

/** Everything on a timetable. Its vehicles are where world time says, for everyone. */
/** How much of its usual speed a driver keeps with you ahead, from 0 to 1. */
export function pace(p: TransitPose, you: Outline, { speed, length }: { speed: number; length: number }): number {
  const [de, dn] = [you.east - p.east, you.north - p.north];
  const [c, s] = [Math.cos(p.angle), Math.sin(p.angle)];
  const [f, r] = [de * c + dn * s, dn * c - de * s];
  const turn = Math.PI / 2 - you.facing - p.angle;
  const long = Math.abs(Math.cos(turn)) * you.long + Math.abs(Math.sin(turn)) * you.wide;
  const wide = Math.abs(Math.sin(turn)) * you.long + Math.abs(Math.cos(turn)) * you.wide;
  if (f < 0 || Math.abs(r) > wide + 1.45) return 1;
  return Math.min(1, Math.sqrt(2 * 3 * Math.max(0, f - long - length / 2 - 1.5)) / speed);
}

export class Transit implements Layer {
  object = new THREE.Group();
  lines: Line[];
  private site: Site;
  private meshes = new Map<RouteKind, THREE.InstancedMesh>();
  private fine = new Map<RouteKind, THREE.InstancedMesh>();
  private seconds = 0;
  private o = new THREE.Object3D();
  /** Whoever is on the street, for drivers to stop for. */
  you: Outline | null = null;
  /** Seconds each one is running behind, having waited for you. */
  private late = new Map<string, number>();
  /** Where every vehicle on wheels is right now: east, north, direction and half its length. */
  private there: [number, number, number, number][] = [];

  constructor(routes: Route[], site: Site) {
    this.site = site;
    this.lines = routes.map((r, i) => makeLine(r, i)).filter((l) => l !== null);
    for (const kind of KINDS) {
      const most = this.lines.filter((l) => l.route.kind === kind).reduce((n, l) => n + l.count, 0);
      if (!most) continue;
      const close = fineTransit(kind);
      for (const [shape, room, list] of [[transitGeometry(kind), most, this.meshes], ...(close ? [[close, Math.min(most, MOST), this.fine] as const] : [])] as const) {
        const g = shape.clone();
        g.setAttribute('coat', new THREE.InstancedBufferAttribute(new Float32Array(room * 4).fill(1), 4));
        g.setAttribute('stride', new THREE.InstancedBufferAttribute(new Float32Array(room), 1));
        const mesh = new THREE.InstancedMesh(g, moverMaterial(site.night), room);
        mesh.castShadow = mesh.receiveShadow = true;
        mesh.frustumCulled = false;
        list.set(kind, mesh);
        this.object.add(mesh);
      }
    }
  }

  private height(kind: RouteKind, e: number, n: number) {
    return kind === 'ferry' ? WATERLINE : this.site.ground(e, n) + (kind === 'bus' ? ROAD_TOP : RAIL_TOP);
  }

  private place(kind: RouteKind, p: TransitPose) {
    const half = SERVICE[kind].length * 0.32;
    const [de, dn] = [Math.cos(p.angle) * half, Math.sin(p.angle) * half];
    const [front, back] = [this.height(kind, p.east + de, p.north + dn), this.height(kind, p.east - de, p.north - dn)];
    const bob = kind === 'ferry' ? Math.sin(this.seconds * 0.7 + p.along * 0.02) * 0.16 : 0;
    this.o.position.set(p.east, (front + back) / 2 + bob, -p.north);
    this.o.rotation.set(kind === 'ferry' ? Math.sin(this.seconds * 0.5) * 0.012 : 0, p.angle, Math.atan2(front - back, half * 2), 'YXZ');
    this.o.updateMatrix();
  }

  private pose(l: Line, k: number, seconds = this.seconds) {
    return transitPose(l, k, seconds - (this.late.get(`${l.path.seed} ${k}`) ?? 0));
  }
  update({ seconds, focus }: Moment) {
    const dt = Math.min(0.2, Math.max(0, seconds - this.seconds));
    this.seconds = seconds;
    const counts = new Map<THREE.InstancedMesh, number>();
    this.there.length = 0;
    for (const l of this.lines) {
      const { kind } = l.route;
      if (Math.hypot(l.path.middle[0] - focus.x, l.path.middle[1] + focus.z) - l.path.reach > RANGE[kind]) continue;
      for (let k = 0; k < l.count; k++) {
        let p = this.pose(l, k, seconds);
        const key = `${l.path.seed} ${k}`;
        if (p && kind !== 'ferry' && dt && (this.late.get(key) || Math.hypot(p.east - focus.x, p.north + focus.z) < 60)) {
          const late = this.late.get(key) ?? 0;
          const go = this.you ? pace(p, this.you, SERVICE[kind]) : 1;
          // Held up, or making the time back.
          const next = go < 1 ? late + (1 - go) * dt : Math.max(0, late - dt * 0.2);
          if (next !== late) {
            this.late.set(key, next);
            p = this.pose(l, k, seconds);
          }
        }
        if (!p || Math.hypot(p.east - focus.x, p.north + focus.z) > RANGE[kind]) continue;
        const close = this.fine.get(kind);
        const mesh = close && (counts.get(close) ?? 0) < close.instanceMatrix.count && Math.hypot(p.east - focus.x, p.north + focus.z) < NEAR ? close : this.meshes.get(kind)!;
        const n = counts.get(mesh) ?? 0;
        this.place(kind, p);
        if (kind !== 'ferry') this.there.push([p.east, p.north, p.angle, SERVICE[kind].length / 2]);
        mesh.setMatrixAt(n, this.o.matrix);
        // Each has its own passengers.
        (mesh.geometry.attributes.coat as THREE.BufferAttribute).setW(n, (l.path.middle[0] * 0.013 + k * 0.37) % 1);
        counts.set(mesh, n + 1);
      }
    }
    for (const mesh of [...this.meshes.values(), ...this.fine.values()]) {
      mesh.count = counts.get(mesh) ?? 0;
      mesh.visible = mesh.count > 0;
      if (!mesh.visible) continue;
      send(mesh.instanceMatrix, mesh.count);
      send(mesh.geometry.attributes.coat as THREE.BufferAttribute, mesh.count);
    }
  }

  /** Those close by: east, north, direction and half its length. */
  close(east: number, north: number, within: number) {
    return this.there.filter(([e, n, , half]) => Math.hypot(e - east, n - north) < within + half);
  }
  /** Whether a car here would be inside a bus or cable car. */
  blocks(east: number, north: number): boolean {
    return this.there.some(([e, n, angle, half]) => {
      const [de, dn] = [east - e, north - n];
      return Math.abs(de * Math.cos(angle) + dn * Math.sin(angle)) < half + 3.2 && Math.abs(dn * Math.cos(angle) - de * Math.sin(angle)) < 2.6;
    });
  }

  /** The closest vehicle you could step onto from here. */
  nearest(east: number, north: number, within: number, only?: (l: Line) => boolean): Ride | null {
    let best: { ride: Ride; d: number } | null = null;
    for (const line of this.lines) {
      if (only && !only(line)) continue;
      const reach = within + SERVICE[line.route.kind].length / 2;
      for (let index = 0; index < line.count; index++) {
        const p = this.pose(line, index);
        if (!p) continue;
        const d = Math.hypot(p.east - east, p.north - north);
        // Only worth boarding if there's some way left to go.
        if (d < reach && d < (best?.d ?? Infinity) && line.halts.at(-1)! - p.along > 60) best = { ride: { line, index }, d };
      }
    }
    return best?.ride ?? null;
  }

  /** Null once the trip is over. */
  seat({ line, index }: Ride): Seat | null {
    const p = this.pose(line, index);
    if (!p || p.along >= line.halts.at(-1)! - 0.05) return null;
    this.place(line.route.kind, p);
    return {
      position: this.o.position.clone(),
      heading: Math.PI / 2 - p.angle,
      halted: p.halted,
      left: line.halts.at(-1)! - p.along,
    };
  }
}
