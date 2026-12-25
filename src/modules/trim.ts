import * as THREE from 'three';
import { signedArea } from '../geo/geometry.ts';
import type { Features, Point } from '../geo/types.ts';
import { ERA, FLOOR, look } from '../scene/look.ts';
import { merge, moverMaterial, piece } from '../scene/shapes.ts';
import { hash } from '../sim/movers.ts';
import type { Layer, Moment, Site } from './layer.ts';
import { Scatter, type Spot } from './scatter.ts';

const box = (w: number, h: number, d: number, x: number, y: number, z: number) => new THREE.BoxGeometry(w, h, d).translate(x, y, z);
const IRON = '#23262a';
const CREAM = '#ece7da';

/** Iron landings and stairs, one storey at a time. */
function fireEscape(floors: number): THREE.BufferGeometry {
  const g: THREE.BufferGeometry[] = [];
  const add = (w: number, h: number, d: number, x: number, y: number, z: number) => g.push(piece(box(w, h, d, x, y, z), { color: IRON, shine: 0.3 }));
  for (let k = 1; k < floors; k++) {
    const y = k * FLOOR + 0.35;
    for (let i = 0; i < 6; i++) add(3.4, 0.03, 0.1, 0, y, 0.12 + i * 0.18);
    add(3.4, 0.08, 0.04, 0, y, 1.08);
    for (const h of [0.5, 0.95]) {
      add(3.4, 0.03, 0.03, 0, y + h, 1.08);
      for (const s of [-1.7, 1.7]) add(0.03, 0.03, 1.05, s, y + h, 0.55);
    }
    for (let i = 0; i <= 12; i++) add(0.018, 0.95, 0.018, -1.7 + (i * 3.4) / 12, y + 0.48, 1.08);
    for (const s of [-1.7, 1.7]) g.push(piece(new THREE.BoxGeometry(0.04, 1.3, 0.04).rotateX(0.85).translate(s, y - 0.42, 0.5), { color: IRON }));
    if (k < floors - 1) {
      // The stair to the next landing, leaning the other way each time.
      const lean = k % 2 ? 1 : -1;
      const long = Math.hypot(FLOOR, 2.3);
      for (const z of [0.42, 0.88]) g.push(piece(new THREE.BoxGeometry(0.035, long, 0.09).rotateZ(-lean * Math.atan2(2.3, FLOOR)).translate(0, y + FLOOR / 2, z), { color: IRON }));
      for (let i = 1; i < 13; i++) add(0.2, 0.025, 0.46, lean * (-1.15 + (i / 13) * 2.3), y + (i / 13) * FLOOR, 0.65);
    }
  }
  // The ladder that drops to the street.
  for (const s of [-0.2, 0.2]) add(0.03, 2.4, 0.03, 1.2 + s, FLOOR + 0.9, 1.12);
  for (let i = 0; i < 8; i++) add(0.4, 0.025, 0.025, 1.2, FLOOR - 0.2 + i * 0.3, 1.12);
  return merge(g);
}

/** Six metres of bracketed cornice, stretched to fit each house. */
function cornice(gabled: boolean): THREE.BufferGeometry {
  const g = [
    piece(box(6, 0.4, 0.3, 0, 0.1, 0.15), { color: CREAM }),
    piece(box(6.16, 0.12, 0.88, 0, 0.36, 0.44), { color: CREAM }),
    piece(box(6.28, 0.1, 1, 0, 0.47, 0.5), { color: '#f4f0e6' }),
    ...Array.from({ length: 11 }, (_, i) => piece(box(0.13, 0.34, 0.55, -2.85 + i * 0.57, 0.14, 0.5), { color: '#dcd5c4' })),
  ];
  if (gabled) {
    const s = new THREE.Shape([new THREE.Vector2(-3, 0), new THREE.Vector2(3, 0), new THREE.Vector2(0, 2.3)]);
    s.holes.push(new THREE.Path([new THREE.Vector2(-2.2, 0.28), new THREE.Vector2(0, 1.9), new THREE.Vector2(2.2, 0.28)]));
    g.push(piece(new THREE.ExtrudeGeometry(s, { depth: 0.5, bevelEnabled: false }).translate(0, 0.5, 0.2), { color: CREAM }));
    g.push(piece(new THREE.ExtrudeGeometry(new THREE.Shape([new THREE.Vector2(-2.6, 0.1), new THREE.Vector2(2.6, 0.1), new THREE.Vector2(0, 2.1)]), { depth: 0.2, bevelEnabled: false }).translate(0, 0.5, 0.2), { color: '#a9b2ac' }));
    g.push(piece(new THREE.CylinderGeometry(0.34, 0.34, 0.1, 20).rotateX(Math.PI / 2).translate(0, 1.2, 0.46), { color: '#2b343c', shine: 0.7 }), piece(new THREE.TorusGeometry(0.36, 0.06, 6, 20).translate(0, 1.2, 0.5), { color: CREAM }));
  }
  return merge(g);
}

/** Six metres of clay tiles along the top of a stucco front. */
function tiles(): THREE.BufferGeometry {
  const g = [piece(box(6.1, 0.16, 0.5, 0, 0.02, 0.22), { color: '#e6dcc6' })];
  for (let i = 0; i < 24; i++) g.push(piece(new THREE.CylinderGeometry(0.115, 0.115, 0.95, 8).rotateX(Math.PI / 2 + 0.6).translate(-2.88 + i * 0.25, 0.4, 0.22), { color: ['#a4553a', '#b0603f', '#97492f'][i % 3] }));
  g.push(piece(new THREE.BoxGeometry(6.1, 0.05, 0.95).rotateX(0.6).translate(0, 0.38, 0.22), { color: '#8a4530' }));
  return merge(g);
}

function garageDoor(): THREE.BufferGeometry {
  const g = [piece(box(2.9, 2.6, 0.1, 0, 1.3, 0.05), { color: CREAM }), piece(box(2.5, 2.35, 0.06, 0, 1.17, 0.1), { color: '#c9c6bc' })];
  for (let r = 0; r < 4; r++) {
    for (let c = 0; c < 4; c++) {
      const glass = r === 3;
      g.push(piece(box(0.52, 0.42, 0.03, -0.92 + c * 0.615, 0.32 + r * 0.57, 0.135), { color: glass ? '#2b343c' : '#d8d5cb', shine: glass ? 0.8 : 0.2, glow: glass ? '#5a4525' : undefined }));
    }
  }
  // Where the drive crosses the pavement.
  g.push(piece(new THREE.PlaneGeometry(2.8, 0.7).rotateX(-Math.PI / 2).translate(0, 0.02, 0.45), { color: '#7d7a74' }));
  return merge(g);
}

/** Steps up to a front door with a hood over it. The door takes the owner's colour. */
function stoop(): THREE.BufferGeometry {
  const g: THREE.BufferGeometry[] = [];
  for (let i = 0; i < 4; i++) g.push(piece(box(1.7, 0.18 * (i + 1), 0.3, 0, 0.09 * (i + 1), 1.25 - i * 0.3), { color: '#a7a196' }));
  g.push(piece(box(1.9, 2.75, 0.12, 0, 2.05, 0.06), { color: CREAM }), piece(box(1.05, 2.15, 0.08, 0, 1.82, 0.12), { color: '#ffffff', coat: true, shine: 0.45 }));
  for (const y of [1.25, 2.25]) for (const x of [-0.24, 0.24]) g.push(piece(box(0.36, y > 2 ? 0.8 : 0.62, 0.03, x, y, 0.165), { color: y > 2 ? '#39424a' : '#dddddd', coat: y < 2, shine: y > 2 ? 0.8 : 0.4, glow: y > 2 ? '#7a5c30' : undefined }));
  g.push(piece(box(1.05, 0.36, 0.04, 0, 3.12, 0.13), { color: '#39424a', shine: 0.8, glow: '#7a5c30' }));
  g.push(piece(new THREE.SphereGeometry(0.045, 10, 8).translate(0.42, 1.75, 0.2), { color: '#c79a3b', shine: 1 }));
  g.push(piece(box(2.1, 0.12, 0.7, 0, 3.46, 0.35), { color: CREAM }), ...[-0.8, 0.8].map((x) => piece(new THREE.CylinderGeometry(0.075, 0.085, 2.7, 10).translate(x, 2.07, 0.58), { color: CREAM })));
  for (const x of [-0.86, 0.86]) {
    g.push(piece(new THREE.BoxGeometry(0.04, 0.04, 1.35).rotateX(0.52).translate(x, 1.28, 0.98), { color: IRON }));
    g.push(piece(box(0.04, 0.95, 0.04, x, 0.55, 1.5), { color: IRON }));
  }
  return merge(g);
}
const DOORS = ['#7d1f22', '#1f4a3a', '#22365c', '#2a2a2c', '#a5552e', '#5b3a22', '#c08a2b', '#3f6f7a'];

/** Everything fixed to the front of ordinary buildings: fire escapes, cornices, front steps and garages. */
export class Trim implements Layer {
  object = new THREE.Group();
  private pools: Scatter[] = [];
  /** What's fixed to each building. */
  private fixed = new Map<number, Spot[]>();

  /** Fixes it all in place, stopping for breath as it goes. */
  *fill(f: Features, site: Site, taken: Point[], few: boolean): Generator<void> {
    const escapes = new Map<number, Spot[]>();
    const [plain, gabled, tiled, garages, steps]: Spot[][] = [[], [], [], [], []];
    const busy = new Set(taken.flatMap(([e, n]) => [-1, 0, 1].flatMap((x) => [-1, 0, 1].map((y) => `${Math.round(e / 3) + x},${Math.round(n / 3) + y}`))));
    for (const [i, b] of f.buildings.entries()) {
      if (i % 2500 === 2499) yield;
      if (b.quarters || b.base > 0 || b.height < 5 || b.height > 32 || b.spire) continue;
      const { key, era, home, low, facade, shops, bays } = look(b, i);
      if (facade !== 'windows') continue;
      const ring = signedArea(b.rings[0]) > 0 ? b.rings[0] : [...b.rings[0]].reverse();
      const base = b.ground ?? site.ground(...b.rings[0][0]);
      const bottom = Math.min(base, ...ring.map((p) => site.ground(...p))) - 0.3;
      const top = base + b.height;
      const floors = Math.max(1, Math.round((top - bottom) / FLOOR));
      ring.forEach((p, k) => {
        const q = ring[(k + 1) % ring.length];
        const len = Math.hypot(q[0] - p[0], q[1] - p[1]);
        if (len < 5 || len > 45) return;
        const d: Point = [(q[0] - p[0]) / len, (q[1] - p[1]) / len];
        const n: Point = [d[1], -d[0]];
        const at = (along: number, off: number): Point => [p[0] + d[0] * along + n[0] * off, p[1] + d[1] * along + n[1] * off];
        // Many houses stand well back from the kerb, but nothing stands between them and the street.
        const street = [0.8, 1.8, 3, 4.5, 6, 7.5, 9, 10.5].find((off) => site.pavement(...at(len / 2, off)));
        if (street === undefined || (street > 1 && [0.7, 0.35].some((t) => site.built(...at(len / 2, Math.max(0.6, street * t)))))) return;
        const seed = key * 3 + k;
        const spot = (along: number, up: number, [x, y, z]: [number, number, number], tint?: THREE.Color): Spot => {
          const [east, north] = at(along, 0);
          const matrix = new THREE.Matrix4().makeBasis(new THREE.Vector3(d[0] * x, 0, -d[1] * x), new THREE.Vector3(0, y, 0), new THREE.Vector3(n[0] * z, 0, -n[1] * z)).setPosition(east, up, -north);
          const made: Spot = { east, north, up, matrix, tint };
          this.fixed.set(i, [...(this.fixed.get(i) ?? []), made]);
          return made;
        };
        const free = (along: number) => {
          const [e, m] = at(along, 0.6);
          return !busy.has(`${Math.round(e / 3)},${Math.round(m / 3)}`);
        };
        if (low && len < 16) {
          // Bracketed cornices went out with the First World War, and red tile came in after it.
          const crowned = [0.72, 0.95, 0.88, 0.06, 0, 0][era];
          if (era === ERA.stucco && hash(seed + 56) < 0.4) tiled.push(spot(len / 2, top - 0.3, [len / 6, 1, 1]));
          else if (hash(seed + 50) < crowned) (hash(seed + 51) < [0.35, 0.5, 0.14, 0, 0, 0][era] && len < 9 ? gabled : plain).push(spot(len / 2, top - 0.42, [len / 6, 1, bays ? 1.12 : 0.6]));
          if (shops || !home) return;
          const left = hash(seed + 52) < 0.5;
          const [door, drive] = left ? [1.35, len - 1.75] : [len - 1.35, 1.75];
          const floor = (along: number) => site.floor(...at(along, 0.9));
          // On steep streets a door this simple would hang in the air at one side.
          if (free(door) && Math.abs(floor(door) - floor(door + 0.8)) < 0.3) steps.push(spot(door, floor(door), [1, 1, 1], new THREE.Color(DOORS[Math.floor(hash(seed + 53) * DOORS.length)])));
          if (len > 6 && hash(seed + 54) < [0.65, 0.35, 0.5, 0.95, 0.9, 0.9][era] && free(drive) && Math.abs(floor(drive) - floor(drive + 1)) < 0.35) garages.push(spot(drive, floor(drive) - 0.05, [1, 1, 1]));
        } else if (!low && floors >= 4 && floors <= 8 && len > 7 && era <= ERA.stucco && hash(seed + 55) < 0.45) {
          const list = escapes.get(floors) ?? [];
          escapes.set(floors, list);
          list.push(spot(len * (len > 16 ? 0.3 : 0.5), bottom, [1, (top - bottom) / floors / FLOOR, 1]));
        }
      });
    }
    yield;
    const m = moverMaterial(site.night, '#ffffff', { value: 0 });
    const door = moverMaterial(site.night);
    const add = (spots: Spot[], geometry: THREE.BufferGeometry, material: THREE.Material, range: number, max: number) => {
      if (!spots.length) return;
      const s = new Scatter(spots, [{ geometry, material }], { range, max: few ? Math.ceil(max / 2) : max });
      this.pools.push(s);
      this.object.add(s.object);
    };
    add(plain, cornice(false), m, 230, 260);
    add(gabled, cornice(true), m, 230, 90);
    add(tiled, tiles(), m, 230, 160);
    add(garages, garageDoor(), m, 130, 90);
    const entry = stoop();
    entry.setAttribute('coat', new THREE.InstancedBufferAttribute(new Float32Array(110 * 4), 4));
    entry.setAttribute('stride', new THREE.InstancedBufferAttribute(new Float32Array(110), 1));
    add(steps, entry, door, 130, 110);
    for (const [floors, spots] of escapes) add(spots, fireEscape(floors), m, 190, 26);
  }
  /** Buildings that something else stands in for. */
  private never = new Set<number>();
  strip(gone: Set<number>) {
    this.never = gone;
    this.open(new Set());
  }
  /** Takes the trim off buildings you've gone into, and puts back the rest. */
  open(inside: Set<number>) {
    for (const [i, spots] of this.fixed) for (const s of spots) s.gone = inside.has(i) || this.never.has(i);
    for (const p of this.pools) p.refresh();
  }
  update(now: Moment) {
    for (const p of this.pools) p.update(now);
  }
}
