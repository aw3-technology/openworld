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
export class Transit implements Layer {
  object = new THREE.Group();
  lines: Line[];
  private site: Site;
  private meshes = new Map<RouteKind, THREE.InstancedMesh>();
  private fine = new Map<RouteKind, THREE.InstancedMesh>();
  private seconds = 0;
  private o = new THREE.Object3D();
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

  update({ seconds, focus }: Moment) {
    this.seconds = seconds;
    const counts = new Map<THREE.InstancedMesh, number>();
    this.there.length = 0;
    for (const l of this.lines) {
      const { kind } = l.route;
      if (Math.hypot(l.path.middle[0] - focus.x, l.path.middle[1] + focus.z) - l.path.reach > RANGE[kind]) continue;
      for (let k = 0; k < l.count; k++) {
        const p = transitPose(l, k, seconds);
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

  /** Whether a car here would be inside a bus or cable car. */
  /** Those close by: east, north, direction and half its length. */
  close(east: number, north: number, within: number) {
    return this.there.filter(([e, n, , half]) => Math.hypot(e - east, n - north) < within + half);
  }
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
        const p = transitPose(line, index, this.seconds);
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
    const p = transitPose(line, index, this.seconds);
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
