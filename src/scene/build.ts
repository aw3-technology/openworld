/**
 * Turns a place into triangles. It runs in a worker, because a whole downtown
 * takes a few seconds and the page has to stay smooth meanwhile.
 */
import * as THREE from 'three';
import { beachesNear, coast } from './coast.ts';
import { roadside } from './roadside.ts';
import { contains, signedArea, square } from '../geo/geometry.ts';
import { graded } from '../geo/grade.ts';
import { groundAt, splitOnTerrain } from '../geo/terrain.ts';
import { STYLES } from '../geo/presidio.ts';
import { roofOver, slopes } from './roof.ts';
import type { Building, Details, Features, Place, Point, Ring, RoadKind, Terrain } from '../geo/types.ts';
import { hash } from '../sim/movers.ts';
import { merge, paint } from './shapes.ts';
import { bays, layout } from '../geo/street.ts';
import { arc, joinKerbs, limitLines, PAVEMENT_WIDTH, PAVEMENT_Y, rampsAt, redKerbs, roundCorners, Slopes, SLOPE, type Corner, type Kerb, type Painted, type Ramp } from './kerb.ts';
import { colorOf, FACADES, FLOOR, look } from './look.ts';
import { Solids } from './solids.ts';

/** A geometry's arrays, small enough to hand between threads. */
export type Shape = Record<string, { array: Float32Array | Int8Array | Uint8Array | Uint32Array; size: number; normalized: boolean }>;
export interface City {
  ground: Shape[];
  edges: Shape[];
  /** `end` is the last face belonging to the building at `index`. */
  buildings: { shape: Shape; owners: { end: number; index: number }[] }[];
  lamps: { p: Point; turn: number }[];
  /** Raised pavements: the kerb from a to b, then how far it reaches back. Six numbers each. */
  pavements: Float32Array;
  /** Rounded corners: from, to, middle and radius. Seven numbers each. */
  corners: Float32Array;
  /** Where kerbs drop at crossings: the spot, then the way up. Four numbers each. */
  ramps: Float32Array;
  /** Walls and barriers beside the road, each a line from a to b. Four numbers each. */
  barriers: Float32Array;
  /** The kerbs with room to park beside them, in the same form. */
  parking: Float32Array;
}

/** What each of the other threads makes. */
export type Laid = Pick<City, 'ground' | 'edges'>;
export type Kerbs = Omit<City, 'buildings'>;
/** The parts of a city, each ready in its own time. */
export interface Coming { kerbs: Promise<Kerbs>; roads: Promise<Laid>; houses: Promise<City['buildings']>; /** The cars and people, once they're sculpted. */ crowd: Promise<void> }

function pack(g: THREE.BufferGeometry): Shape {
  const out: Shape = {};
  for (const [name, a] of Object.entries(g.attributes)) {
    const from = a.array as Float32Array;
    const n = from.length;
    if (name === 'normal') {
      const array = new Int8Array(n);
      for (let i = 0; i < n; i++) array[i] = Math.round(from[i] * 127);
      out[name] = { array, size: 3, normalized: true };
    } else if (name === 'color') {
      const array = new Uint8Array(n);
      for (let i = 0; i < n; i++) array[i] = Math.min(255, Math.round(from[i] * 255));
      out[name] = { array, size: 3, normalized: true };
    } else if (name === 'kind') out[name] = { array: new Uint8Array(from), size: 1, normalized: false };
    else out[name] = { array: from, size: a.itemSize, normalized: false };
  }
  return out;
}

/** Stores a corner once when it comes up again within the next few, as both halves of a wall do. Faces stay in order. */
export function compact(shape: Shape): Shape {
  const lists = Object.values(shape);
  const n = lists[0].array.length / lists[0].size;
  // Few corners share even their first number, so that's asked before anything slower.
  const { array: first, size: wide } = shape.position;
  const index = new Uint32Array(n);
  let kept = 0;
  for (let i = 0; i < n; i++) {
    let found = -1;
    for (let k = kept - 1; k >= 0 && k >= kept - 5 && found < 0; k--) {
      if (first[k * wide] !== first[i * wide] || first[k * wide + 1] !== first[i * wide + 1]) continue;
      let same = true;
      for (const { array, size } of lists) for (let c = 0; c < size && same; c++) same = array[k * size + c] === array[i * size + c];
      if (same) found = k;
    }
    if (found < 0) {
      for (const { array, size } of lists) for (let c = 0; c < size; c++) array[kept * size + c] = array[i * size + c];
      found = kept++;
    }
    index[i] = found;
  }
  const out: Shape = { index: { array: index, size: 1, normalized: false } };
  for (const [name, a] of Object.entries(shape)) out[name] = { ...a, array: a.array.slice(0, kept * a.size) };
  return out;
}

const ROOFS = ['#8f8c86', '#b5b2aa', '#77756f', '#a39d92', '#c6c3bb'];
/** Buildings and ground are drawn in squares this wide, so what's out of view costs nothing. */
const CHUNK = 420;
/** Surface patterns, drawn in the ground shader. */
const PLAIN = 0;
const ASPHALT = 1;
const PAVING = 2;
const GRASS = 3;
/** Paving in town, and whatever grows there out of it. */
const LAND = 5;
const KERBSTONE = 4;
const DOMES = 6;
const GRATE = 7;
const COVER = 8;
const ROAD: Record<RoadKind, { color: string; y: number }> = {
  path: { color: '#a8a297', y: 0.1 },
  service: { color: '#6a6864', y: 0.15 },
  street: { color: '#4e4d4b', y: 0.2 },
  major: { color: '#474644', y: 0.25 },
  rail: { color: '#3f3e3d', y: 0.33 },
  crossing: { color: '#f1efe9', y: 0.28 },
};
export const WATER_Y = -1.6;
/** Places use east and north; the scene uses x east, z south. */
export const at = (p: Point, y: number) => new THREE.Vector3(p[0], y, -p[1]);

export function flat(rings: Ring[], y: number): THREE.BufferGeometry {
  const loops = rings.map((r, i) => {
    const ccw = signedArea(r) > 0;
    return (i === 0) === ccw ? r : [...r].reverse();
  });
  const v = loops.map((r) => r.map((p) => new THREE.Vector2(p[0], p[1])));
  const faces = THREE.ShapeUtils.triangulateShape(v[0], v.slice(1));
  const pts = v.flat();
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pts.flatMap((p) => [p.x, y, -p.y]), 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(pts.flatMap(() => [0, 1, 0]), 3));
  g.setIndex(faces.flat());
  return g;
}

const BAY = 3.1;

/** Walls carry bay, floor, seed and style, fitted so windows never get cut at a corner. */
function walls(rings: Ring[], bottom: number, top: number, seed: number, style = 0, shops = false, { era = 0, bay = BAY, shared }: { era?: number; bay?: number; shared?: (a: Point, b: Point) => boolean } = {}) {
  const pos: number[] = [];
  const nor: number[] = [];
  const wall: number[] = [];
  const floors = Math.max(1, Math.round((top - bottom) / FLOOR));
  rings.forEach((ring, k) => {
    const r = (signedArea(ring) > 0) === (k === 0) ? ring : [...ring].reverse();
    let run = 0;
    r.forEach((a, i) => {
      const b = r[(i + 1) % r.length];
      const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
      if (len < 0.01) return;
      const n = [(b[1] - a[1]) / len, 0, (b[0] - a[0]) / len];
      // Curves are many short segments, so windows run on across them.
      const bays = len < 2 ? len / bay : Math.max(1, Math.round(len / bay));
      const start = len < 2 ? run : Math.ceil(run);
      run = start + bays;
      // Nobody puts windows in a wall that touches next door.
      const blank = shared?.(a, b);
      const quad: [Point, number, number, number][] = [
        [a, bottom, start, 0], [b, bottom, run, 0], [b, top, run, floors],
        [a, bottom, start, 0], [b, top, run, floors], [a, top, start, floors],
      ];
      for (const [p, y, u, v] of quad) {
        pos.push(p[0], y, -p[1]);
        nor.push(...n);
        if (blank) wall.push(-1, 0, 0, 1 + (seed % 2));
        else wall.push(u, v, shops ? seed : -seed, style + 4 * era + 24 * floors);
      }
    });
  });
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('wall', new THREE.Float32BufferAttribute(wall, 4));
  return g;
}

/** The flat top of a parapet. */
function coping(rings: Ring[], y: number): THREE.BufferGeometry {
  const pos: number[] = [];
  rings.forEach((ring, k) => {
    const r = (signedArea(ring) > 0) === (k === 0) ? ring : [...ring].reverse();
    r.forEach((a, i) => {
      const b = r[(i + 1) % r.length];
      const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
      if (len < 0.3) return;
      const [x, z] = [(-(b[1] - a[1]) / len) * 0.32, ((b[0] - a[0]) / len) * 0.32];
      const v = [a, b, [b[0] + x, b[1] + z], a, [b[0] + x, b[1] + z], [a[0] + x, a[1] + z]];
      for (const p of v) pos.push(p[0], y, -p[1]);
    });
  });
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(pos.map((_, i) => (i % 3 === 1 ? 1 : 0)), 3));
  return g;
}

/** Lift housings, air handlers and vents, wherever they fit on a roof. */
function rooftop(ring: Ring, box: [number, number, number, number], area: number, height: number, y: number, seed: number): THREE.BufferGeometry[] {
  if (area < 90 || height < 8) return [];
  const out: THREE.BufferGeometry[] = [];
  const [w, h] = [box[2] - box[0], box[3] - box[1]];
  // Line up with the longest wall.
  let turn = 0;
  let longest = 0;
  ring.forEach((a, i) => {
    const b = ring[(i + 1) % ring.length];
    const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (len > longest) [longest, turn] = [len, Math.atan2(b[1] - a[1], b[0] - a[0])];
  });
  const placed: { e: number; n: number; r: number }[] = [];
  const want = Math.min(12, 1 + Math.floor(area / 170));
  for (let k = 0; k < want * 3 && placed.length < want; k++) {
    const main = placed.length === 0;
    const long = main ? Math.min(height > 45 ? 26 : 14, Math.sqrt(area) * (height > 45 ? 0.52 : 0.34)) : 1.6 + hash(seed + k * 3.1) * 2.6;
    const wide = main ? long * 0.62 : 1.2 + hash(seed + k * 5.3) * 1.2;
    const high = main ? (height > 45 ? 5.6 : height > 30 ? 4.2 : 2.6) : 0.9 + hash(seed + k * 7.7) * 1.1;
    const e = box[0] + w * (main && k === 0 ? 0.5 : 0.1 + 0.8 * hash(seed + k * 1.7));
    const n = box[1] + h * (main && k === 0 ? 0.5 : 0.1 + 0.8 * hash(seed + k * 2.9));
    const r = Math.hypot(long, wide) / 2;
    const fits = [0, 1, 2, 3, 4, 5].every((c) => contains(ring, e + Math.cos(c * 1.047) * (r + 0.8), n + Math.sin(c * 1.047) * (r + 0.8)));
    if (!fits || placed.some((p) => Math.hypot(p.e - e, p.n - n) < p.r + r + 0.5)) continue;
    placed.push({ e, n, r });
    out.push(new THREE.BoxGeometry(long, high, wide).rotateY(turn).translate(e, y + high / 2, -n));
  }
  return out;
}

/** Walls that lean in to meet at a point. */
function taper(ring: Ring, bottom: number, top: number, seed: number, style: number) {
  const g = walls([ring], bottom, top, seed, style);
  const p = g.getAttribute('position');
  const wall = g.getAttribute('wall');
  const middle = ring.reduce((m, q) => [m[0] + q[0] / ring.length, m[1] + q[1] / ring.length], [0, 0]);
  for (let i = 0; i < p.count; i++) {
    if (p.getY(i) > bottom + 0.001) p.setXYZ(i, middle[0], top, -middle[1]);
    // Short roofs are plain; a tall one is a tower with floors.
    if (top - bottom < 30) wall.setX(i, -1);
  }
  g.computeVertexNormals();
  return g;
}

/** Short bars laid across a line: dashes when long, zebra stripes when wide. */
function bars(points: Point[], y: number, length: number, gap: number, width: number, offset = 0, wanted: (p: Point) => boolean = () => true): THREE.BufferGeometry | null {
  const pos: number[] = [];
  let next = gap;
  let run = 0;
  for (let i = 1; i < points.length; i++) {
    const [a, b] = [points[i - 1], points[i]];
    const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
    const d: Point = [(b[0] - a[0]) / len, (b[1] - a[1]) / len];
    for (; next + length <= run + len; next += length + gap) {
      const s = next - run;
      if (s < 0) continue;
      const c = (along: number, side: number) => {
        const w = offset + (side * width) / 2;
        return [a[0] + d[0] * along + d[1] * w, y, -(a[1] + d[1] * along - d[0] * w)];
      };
      if (!wanted([a[0] + d[0] * (s + length / 2), a[1] + d[1] * (s + length / 2)])) continue;
      const [p, q, r, t] = [c(s, -1), c(s, 1), c(s + length, 1), c(s + length, -1)];
      pos.push(...p, ...q, ...r, ...p, ...r, ...t);
    }
    run += len;
  }
  if (!pos.length) return null;
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(pos.map((_, i) => (i % 3 === 1 ? 1 : 0)), 3));
  return g;
}

function ribbon(points: Point[], width: number, y: number): THREE.BufferGeometry {
  const pos: number[] = [];
  const h = width / 2;
  const tri = (a: Point, b: Point, c: Point) => pos.push(a[0], y, -a[1], b[0], y, -b[1], c[0], y, -c[1]);
  for (let i = 1; i < points.length; i++) {
    const [a, b] = [points[i - 1], points[i]];
    const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (len < 0.01) continue;
    const n: Point = [(-(b[1] - a[1]) / len) * h, ((b[0] - a[0]) / len) * h];
    const [al, ar, bl, br]: Point[] = [
      [a[0] + n[0], a[1] + n[1]], [a[0] - n[0], a[1] - n[1]],
      [b[0] + n[0], b[1] + n[1]], [b[0] - n[0], b[1] - n[1]],
    ];
    tri(ar, br, bl);
    tri(ar, bl, al);
  }
  // Round joints hide the gaps where segments and streets meet.
  points.forEach((p, i) => {
    const [a, b] = [points[i - 1], points[i + 1]];
    if (a && b) {
      const turn = Math.atan2(b[1] - p[1], b[0] - p[0]) - Math.atan2(p[1] - a[1], p[0] - a[0]);
      if (Math.cos(turn) > 0.995) return;
    } else if (width < 4) return;
    const sides = width < 4 ? 6 : 12;
    for (let k = 0; k < sides; k++) {
      const [s, e] = [(k / sides) * Math.PI * 2, ((k + 1) / sides) * Math.PI * 2];
      tri(p, [p[0] + Math.cos(s) * h, p[1] + Math.sin(s) * h], [p[0] + Math.cos(e) * h, p[1] + Math.sin(e) * h]);
    }
  });
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(pos.map((_, i) => (i % 3 === 1 ? 1 : 0)), 3));
  return g;
}

/** Numbers for corners that have been seen before. A plain Map does the same, but takes several times as long. */
class Known {
  private size = 1 << 12;
  private used = 0;
  /** Three numbers each: the two halves of the key, then the answer plus one. */
  private slots = new Int32Array(this.size * 3);
  /** The corner's number, or -1 if it's new, in which case it becomes `fresh`. */
  find(a: number, b: number, fresh: number): number {
    if (this.used * 2 > this.size) this.grow();
    const i = this.slot(a | 0, b | 0);
    if (this.slots[i + 2]) return this.slots[i + 2] - 1;
    this.slots[i] = a;
    this.slots[i + 1] = b;
    this.slots[i + 2] = fresh + 1;
    this.used++;
    return -1;
  }
  private slot(a: number, b: number): number {
    let h = Math.imul(a ^ Math.imul(b, 0x9e3779b1), 0x85ebca6b);
    h = (h ^ (h >>> 15)) & (this.size - 1);
    while (this.slots[h * 3 + 2] && (this.slots[h * 3] !== a || this.slots[h * 3 + 1] !== b)) h = (h + 1) & (this.size - 1);
    return h * 3;
  }
  private grow() {
    const old = this.slots;
    this.size *= 2;
    this.slots = new Int32Array(this.size * 3);
    for (let i = 0; i < old.length; i += 3) if (old[i + 2]) this.slots.set(old.subarray(i, i + 3), this.slot(old[i], old[i + 1]));
  }
}

type Chunk = { pos: number[]; nor: number[]; col: number[]; kind: number[]; index: number[]; known: Known; west: number; south: number };
/** Collects ground triangles by chunk, laying each one over the hills. */
class Drape {
  private chunks = new Map<number, Chunk>();
  /** Each colour and pattern in use, by number. */
  private paints = new Map<string, number>();
  private terrain: Terrain;
  /** Rise per metre going east and north, at every point of the grid. */
  private slopes: Float32Array;
  constructor(terrain: Terrain) {
    this.terrain = terrain;
    const { size, step, heights } = terrain;
    this.slopes = new Float32Array(size * size * 2);
    for (let j = 1; j < size - 1; j++) {
      for (let i = 1; i < size - 1; i++) {
        const k = j * size + i;
        this.slopes[k * 2] = (heights[k + 1] - heights[k - 1]) / (20 * step);
        this.slopes[k * 2 + 1] = (heights[k + size] - heights[k - size]) / (20 * step);
      }
    }
  }
  add(g: THREE.BufferGeometry | null, color: string, kind: number) {
    if (!g) return;
    const { step, size } = this.terrain;
    const c = new THREE.Color(color);
    const name = `${color} ${kind}`;
    const coat = this.paints.get(name) ?? this.paints.size;
    this.paints.set(name, coat);
    const p = g.getAttribute('position').array;
    const index = g.index?.array;
    const half = (size - 1) / 2;
    let y = 0;
    // How the piece rises going east and north. Most are level.
    let [rise, over, e0, n0] = [0, 0, 0, 0];
    const { grade } = this.terrain;
    // Pieces mostly land in the same chunk as the one before.
    let last = NaN;
    let to!: Chunk;
    const emit = (a: Point, b: Point, d: Point) => {
      const [ce, cn] = [Math.floor(a[0] / CHUNK), Math.floor(a[1] / CHUNK)];
      const key = ce * 1000 + cn;
      if (key !== last) to = this.chunks.get(key)!;
      last = key;
      if (!to) this.chunks.set(key, (to = { pos: [], nor: [], col: [], kind: [], index: [], known: new Known(), west: ce * CHUNK - 60, south: cn * CHUNK - 60 }));
      for (let i = 0; i < 3; i++) {
        const p = i === 0 ? a : i === 1 ? b : d;
        const e = p[0];
        const n = p[1];
        const up = y + (e - e0) * rise + (n - n0) * over;
        // Triangles that meet share their corners. A corner is known by its paint, its height and where it is to the centimetre.
        const x = Math.round((e - to.west) * 100);
        const z = Math.round((n - to.south) * 100);
        const share = x >= 0 && z >= 0 && x < 65536 && z < 65536 && up > -1 && up < 1;
        const next = to.kind.length;
        const seen = share ? to.known.find(x * 65536 + z, Math.round((up + 1) * 1000) * 256 + coat, next) : -1;
        if (seen >= 0) {
          to.index.push(seen);
          continue;
        }
        to.index.push(next);
        const k = 2 * (Math.round(n / step + half) * size + Math.round(e / step + half));
        let de = this.slopes[k] ?? 0;
        let dn = this.slopes[k + 1] ?? 0;
        if (grade && this.near(e, n)) {
          de = (groundAt(this.terrain, e + 1.5, n) - groundAt(this.terrain, e - 1.5, n)) / 3;
          dn = (groundAt(this.terrain, e, n + 1.5) - groundAt(this.terrain, e, n - 1.5)) / 3;
        }
        const len = Math.sqrt(de * de + dn * dn + 1);
        to.pos.push(e, up + groundAt(this.terrain, e, n), -n);
        to.nor.push(-de / len, 1 / len, dn / len);
        to.col.push(c.r, c.g, c.b);
        to.kind.push(kind);
      }
    };
    const count = index?.length ?? p.length / 3;
    const corner = (i: number): Point => {
      const v = (index ? index[i] : i) * 3;
      return [p[v], -p[v + 2]];
    };
    const cell = (q: Point) => {
      const [u, v] = [q[0] / step + half, q[1] / step + half];
      const [i, j] = [Math.floor(u), Math.floor(v)];
      // Finely cut squares always need splitting.
      if (this.terrain.grade?.fine[j * (size - 1) + i]) return -1 - Math.random();
      return (j * size + i) * 2 + (u - i > v - j ? 1 : 0);
    };
    for (let i = 0; i < count; i += 3) {
      const [a, b, d] = [corner(i), corner(i + 1), corner(i + 2)];
      const [ya, yb, yd] = [0, 1, 2].map((k) => p[(index ? index[i + k] : i + k) * 3 + 1]);
      [y, rise, over, e0, n0] = [ya, 0, 0, a[0], a[1]];
      if (ya !== yb || ya !== yd) {
        const det = (b[0] - a[0]) * (d[1] - a[1]) - (d[0] - a[0]) * (b[1] - a[1]);
        if (Math.abs(det) > 1e-6) {
          rise = ((yb - ya) * (d[1] - a[1]) - (yd - ya) * (b[1] - a[1])) / det;
          over = ((yd - ya) * (b[0] - a[0]) - (yb - ya) * (d[0] - a[0])) / det;
        }
      }
      // Most pieces are smaller than a square of terrain and need no cutting.
      const home = cell(a);
      if (cell(b) === home && cell(d) === home) emit(a, b, d);
      else splitOnTerrain(this.terrain, [a, b, d], emit);
    }
  }
  /** Whether this square or one beside it is shaped by a road. */
  private near(e: number, n: number): boolean {
    const { step, size, grade } = this.terrain;
    const [i, j] = [e / step + (size - 1) / 2, n / step + (size - 1) / 2];
    for (const [x, y] of [[-0.3, -0.3], [0.3, -0.3], [-0.3, 0.3], [0.3, 0.3]]) {
      const [a, b] = [Math.floor(i + x), Math.floor(j + y)];
      if (a >= 0 && b >= 0 && a < size - 1 && b < size - 1 && grade!.fine[b * (size - 1) + a]) return true;
    }
    return false;
  }
  shapes(): Shape[] {
    return [...this.chunks.values()].map((c) => {
      const g = new THREE.BufferGeometry();
      for (const [name, data, n] of [['position', c.pos, 3], ['normal', c.nor, 3], ['color', c.col, 3], ['kind', c.kind, 1]] as const) {
        g.setAttribute(name, new THREE.Float32BufferAttribute(data, n));
      }
      return { ...pack(g), index: { array: Uint32Array.from(c.index), size: 1, normalized: false } };
    });
  }
}

/** The bays that push out over San Francisco's pavements, on walls with open air in front. */
function bayWindows(solids: Solids, b: Building, bottom: number, eaves: number, seed: number, era: number): THREE.BufferGeometry[] {
  const out: THREE.BufferGeometry[] = [];
  const from = bottom + FLOOR;
  if (eaves - from < 2.8) return out;
  const r = signedArea(b.rings[0]) > 0 ? b.rings[0] : [...b.rings[0]].reverse();
  r.forEach((p, i) => {
    const q = r[(i + 1) % r.length];
    const len = Math.hypot(q[0] - p[0], q[1] - p[1]);
    if (len < 5 || len > 16) return;
    const d: Point = [(q[0] - p[0]) / len, (q[1] - p[1]) / len];
    const n: Point = [d[1], -d[0]];
    const at = (along: number, off: number): Point => [p[0] + d[0] * along + n[0] * off, p[1] + d[1] * along + n[1] * off];
    if ([1.5, 5].some((off) => solids.solidAt(...at(len / 2, off), eaves - 0.5))) return;
    const count = len > 9 ? 2 : 1;
    for (let k = 0; k < count; k++) {
      const c = (len * (k + 0.5)) / count;
      const bay = [at(c - 1.6, -0.1), at(c - 1.05, 0.95), at(c + 1.05, 0.95), at(c + 1.6, -0.1)].reverse();
      const ring = signedArea(bay) > 0 ? bay : bay.reverse();
      out.push(walls([ring], from, eaves - 0.35, seed, 0, false, { era }));
      for (const y of [from, eaves - 0.35]) {
        const cap = flat([ring], y).toNonIndexed();
        const m = cap.getAttribute('position').count;
        cap.setAttribute('wall', new THREE.Float32BufferAttribute(Array.from({ length: m }, () => [-1, 0, 0, 0]).flat(), 4));
        out.push(cap);
      }
    }
  });
  return out;
}

function buildings(solids: Solids, mine: (east: number, north: number) => boolean): City['buildings'] {
  const chunks = new Map<string, { parts: THREE.BufferGeometry[]; faces: number; owners: City['buildings'][number]['owners'] }>();
  const plain = (g: THREE.BufferGeometry, bay: number) => {
    const flatG = g.index ? g.toNonIndexed() : g;
    flatG.deleteAttribute('uv');
    const n = flatG.getAttribute('position').count;
    const data = new Float32Array(n * 4);
    for (let i = 0; i < n; i++) data[i * 4] = bay;
    flatG.setAttribute('wall', new THREE.Float32BufferAttribute(data, 4));
    return flatG;
  };
  solids.list.forEach(({ building: b, bottom, top, box }, i) => {
    const square = b.rings[0][0].map((v) => Math.floor(v / CHUNK));
    if (!mine(square[0], square[1])) return;
    const { key, era, facade, shops, bays } = look(b, i);
    const ring = b.rings[0];
    const { style } = FACADES[facade];
    const color = colorOf(b, i);
    const pitched = roofOver(b, bottom, top);
    const eaves = pitched?.eaves ?? top - (b.spire ?? 0);
    const area = Math.abs(signedArea(ring));
    const grounded = b.base <= 0;
    const pieces: THREE.BufferGeometry[] = [];
    // Row houses touch. Bigger buildings often come in parts that touch too, but those are all one building.
    const shared = b.name || !grounded || b.height > 30 ? undefined : (p: Point, q: Point) => {
      const len = Math.hypot(q[0] - p[0], q[1] - p[1]);
      if (len < 3.5) return false;
      const n = [((q[1] - p[1]) / len) * 0.7, (-(q[0] - p[0]) / len) * 0.7];
      return [0.25, 0.5, 0.75].filter((t) => {
        const next = solids.solidAt(p[0] + (q[0] - p[0]) * t + n[0], p[1] + (q[1] - p[1]) * t + n[1], bottom + (eaves - bottom) * 0.55);
        return next && next !== b;
      }).length > 1;
    };
    // Thin roofs held up on posts, such as canopies and patio covers, have no windows in their edges.
    if (!grounded && b.height - b.base <= 1.3) pieces.push(paint(plain(walls(b.rings, bottom, top, key + 1), -1), color));
    else if (eaves - bottom > 0.1) pieces.push(paint(walls(b.rings, bottom, eaves, key + 1, style, shops, { era, bay: b.height > 45 ? BAY : BAY * (0.84 + 0.34 * hash(key + 41)), shared }), color));
    if (b.spire) pieces.push(paint(taper(ring, eaves, top, key + 1, style), color));
    if (!grounded) pieces.push(paint(plain(flat(b.rings, bottom), -1), color, 0.6));
    if (pitched) {
      const { roof, tiled, gabled } = STYLES[b.quarters!];
      const { roof: slope, ends, under } = slopes(pitched, gabled);
      const faces = (corners: [number, number, number][], bay: number, kind = 0) => {
        const g = plain(new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(corners.flat(), 3)), bay);
        const wall = g.getAttribute('wall');
        for (let k = 0; k < wall.count; k++) wall.setW(k, kind);
        g.computeVertexNormals();
        return g;
      };
      pieces.push(paint(faces(slope, -3, tiled ? 1 : 0), roof), paint(faces(under, -1), '#efece4'));
      if (ends.length) pieces.push(paint(faces(ends, -1), color));
    } else if (!b.spire) {
      // Flat roofs sit a little below the top of the wall, which makes a parapet.
      const lip = area > 40 && b.height - b.base > 5 ? 0.95 : 0;
      const roof = ROOFS[Math.floor(hash(key + 21) * ROOFS.length)];
      pieces.push(paint(plain(flat(b.rings, eaves - lip), -2), roof));
      if (lip) {
        pieces.push(paint(plain(coping(b.rings, eaves), -1), color, 1.08));
        pieces.push(...rooftop(ring, box, area, b.height, eaves - lip, key).map((g) => paint(plain(g, -1), hash(key + 5) < 0.5 ? '#9a9c9c' : '#83817c')));
      }
    }
    if (bays) pieces.push(...bayWindows(solids, b, bottom, eaves, key + 1, era).map((g) => paint(g, color, 1.04)));

    const id = square.join();
    let chunk = chunks.get(id);
    if (!chunk) chunks.set(id, (chunk = { parts: [], faces: 0, owners: [] }));
    for (const p of pieces) chunk.faces += p.getAttribute('position').count / 3;
    chunk.parts.push(...pieces);
    chunk.owners.push({ end: chunk.faces, index: i });
  });
  return [...chunks.values()].map((c) => ({ shape: compact(pack(merge(c.parts))), owners: c.owners }));
}

/** Answers whether a spot is on any street. */
export function streetFinder(f: Features): (p: Point, slack: number, except?: string) => boolean {
  const near = new Map<number, { a: Point; b: Point; half: number; name?: string }[]>();
  const spot = (v: number) => Math.floor(v / 40);
  for (const r of f.roads) {
    if (r.kind !== 'major' && r.kind !== 'street' && r.kind !== 'service') continue;
    for (let i = 1; i < r.points.length; i++) {
      const [a, b] = [r.points[i - 1], r.points[i]];
      for (let x = spot(Math.min(a[0], b[0]) - 10); x <= spot(Math.max(a[0], b[0]) + 10); x++) {
        for (let y = spot(Math.min(a[1], b[1]) - 10); y <= spot(Math.max(a[1], b[1]) + 10); y++) {
          const key = square(x, y);
          if (!near.has(key)) near.set(key, []);
          near.get(key)!.push({ a, b, half: r.width / 2, name: r.name });
        }
      }
    }
  }
  return (p, slack, except) => {
    const list = near.get(square(spot(p[0]), spot(p[1])));
    if (!list) return false;
    for (const { a, b, half, name } of list) {
      if (except && name === except) continue;
      const [dx, dy, px, py] = [b[0] - a[0], b[1] - a[1], p[0] - a[0], p[1] - a[1]];
      const t = Math.max(0, Math.min(1, (px * dx + py * dy) / (dx * dx + dy * dy || 1)));
      const [x, y, far] = [dx * t - px, dy * t - py, half + slack];
      if (far > 0 && x * x + y * y < far * far) return true;
    }
    return false;
  };
}
type OnStreet = ReturnType<typeof streetFinder>;

/** Pavements down both sides of every street, stopping wherever another street or drive crosses. */
export function pavements(f: Features, onStreet: OnStreet, land: Solids['land'], ground: Solids['ground'] = () => 0): Kerb[] {
  const out: Kerb[] = [];
  // Tracks run through the open, so nothing is raised over them.
  const rails = streetFinder({ ...f, roads: f.roads.filter((r) => r.kind === 'rail').map((r) => ({ ...r, kind: 'service', width: 2.6 })) });
  // Where two streets run close together, only the first gets the strip between them.
  const taken = new Map<number, number>();
  const cell = (p: Point) => square(p[0] / 1.5, p[1] / 1.5);
  let id = 0;
  const dry = (p: Point) => land.has(...p);
  /** How wide the pavement is. A strip between two roads is paved up to its middle. */
  const depthOf = (r: Features['roads'][number], side: -1 | 1, on: (along: number, off: number) => Point, len: number): number => {
    const wide = r.walk?.[side < 0 ? 0 : 1] ?? PAVEMENT_WIDTH;
    if (wide) return wide;
    // Freeways have a barrier there instead.
    if (r.kind === 'major' && r.oneway && r.walk) return 0.35;
    for (let off = 0.6; off < 9; off += 0.6) if (onStreet(on(len / 2, r.width / 2 + off), 0)) return Math.max(0.35, Math.round(off * 5) / 10);
    return 0.35;
  };
  for (const r of f.roads) {
    if (r.kind !== 'major' && r.kind !== 'street') continue;
    id++;
    for (let i = 1; i < r.points.length; i++) {
      const [a, b] = [r.points[i - 1], r.points[i]];
      const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
      if (len < 1) continue;
      const d: Point = [(b[0] - a[0]) / len, (b[1] - a[1]) / len];
      const steps = Math.max(1, Math.round(len / 1.2));
      for (const side of [-1, 1]) {
        const n: Point = [d[1] * side, -d[0] * side];
        const on = (along: number, off: number): Point => [a[0] + d[0] * along + n[0] * off, a[1] + d[1] * along + n[1] * off];
        const kerb = r.width / 2;
        const deep = depthOf(r, side as -1 | 1, on, len);
        const back = Math.min(1.6, deep * 0.8);
        let from = -1;
        // Where the ground falls away or climbs too steeply to stand on, there's only a kerb, and room for a wall.
        const steep = (k: number) => deep > 1 && Math.abs(ground(...on(((k + 0.5) * len) / steps, kerb + deep)) - ground(...on(((k + 0.5) * len) / steps, kerb))) > deep * 0.42;
        let narrow = false;
        for (let k = 0; k <= steps; k++) {
          const at = ((k + 0.5) * len) / steps;
          const was: boolean = narrow;
          narrow = k < steps && steep(k);
          const middle = cell(on(at, kerb + back));
          const clear = k < steps && !onStreet(on(at, kerb + 0.15), 0.05) && !onStreet(on(at, kerb + back), 0) && dry(on(at, kerb + 1))
            && [0.2, 1.6, 3].every((off) => !rails(on(at, kerb + off), 0)) && (taken.get(middle) ?? id) === id;
          if (clear) for (const off of [0.4, 1.6, 2.8, 4.3, 5.8].filter((o) => o < Math.max(0.5, deep))) {
            const spot = cell(on(at, kerb + off));
            if (!taken.has(spot)) taken.set(spot, id);
          }
          if (clear && from < 0) from = k;
          if ((!clear || narrow !== was) && from >= 0) {
            // Overlap the next stretch a little so bends don't gape.
            const [s, e] = [(from * len) / steps - (from ? 0 : 0.25), (k * len) / steps + (k === steps ? 0.25 : 0)];
            if (e - s > 1.5) out.push({ a: on(s, kerb), b: on(e, kerb), n, width: r.width, deep: was ? 0.35 : deep, ...(r.oneway && { oneway: true }), ...(r.kind === 'major' && r.oneway && r.walk && !r.walk[0] && !r.walk[1] && { fast: true }), ...(r.lanes && { ruled: true }) });
            from = clear ? k : -1;
          }
        }
      }
    }
  }
  return out;
}

/** Everything that borders the streets. */
interface Paved {
  kerbs: Kerb[];
  corners: Corner[];
  ramps: Ramp[];
  red: Map<Kerb, Painted[]>;
}
/** Triangles whose corners each have their own height. */
class Sheet {
  private pos: number[] = [];
  quad(...[a, b, c, d]: [Point, number][]) {
    this.tri(a, b, c);
    this.tri(a, c, d);
  }
  tri(a: [Point, number], b: [Point, number], c: [Point, number]) {
    // Whichever way round they come, they face the sky.
    const up = (b[0][0] - a[0][0]) * (c[0][1] - a[0][1]) - (b[0][1] - a[0][1]) * (c[0][0] - a[0][0]) >= 0;
    for (const [p, y] of up ? [a, b, c] : [a, c, b]) this.pos.push(p[0], y, -p[1]);
  }
  shape(): THREE.BufferGeometry | null {
    return this.pos.length ? new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3)) : null;
  }
}
/** Lays the pavements with their kerbstones, corners and ramps, and returns the upright faces. */
function lay({ kerbs, corners, ramps, red }: Paved, solids: Solids, add: Drape['add']): THREE.BufferGeometry {
  const slopes = new Slopes(ramps);
  const STONE = 0.18;
  const pos: number[] = [];
  const nor: number[] = [];
  const col: number[] = [];
  const face = (p: Point, q: Point, n: Point, color: string, yp: number, yq: number) => {
    const c = new THREE.Color(color);
    const steps = Math.max(1, Math.ceil(Math.hypot(q[0] - p[0], q[1] - p[1]) / 8));
    const spot = (k: number): Point => [p[0] + ((q[0] - p[0]) * k) / steps, p[1] + ((q[1] - p[1]) * k) / steps];
    for (let k = 0; k < steps; k++) {
      const [s, t] = [spot(k), spot(k + 1)];
      const [hs, ht] = [solids.ground(...s), solids.ground(...t)];
      const v = [[s[0], hs + 0.1, -s[1]], [t[0], ht + 0.1, -t[1]], [t[0], ht + yp + ((yq - yp) * (k + 1)) / steps, -t[1]], [s[0], hs + yp + ((yq - yp) * k) / steps, -s[1]]];
      for (const i of [0, 1, 2, 0, 2, 3]) {
        pos.push(...v[i]);
        nor.push(-n[0], 0, n[1]);
        col.push(c.r, c.g, c.b);
      }
    }
  };
  const [slab, plain] = [new Sheet(), new Map<string, Sheet>()];
  const stone = (color: string) => plain.get(color) ?? plain.set(color, new Sheet()).get(color)!;
  const GREY = '#a9a59c';
  /** One stretch of kerb, with its way back from the street at each end. */
  const stretch = (p: Point, q: Point, np: Point, nq: Point, deep: number, color: string, middle?: Point) => {
    const [yp, yq] = [slopes.height(p), slopes.height(q)];
    const level = yp === PAVEMENT_Y && yq === PAVEMENT_Y;
    const at = (o: Point, n: Point, d: number): [Point, number] => {
      const s: Point = [o[0] + n[0] * d, o[1] + n[1] * d];
      return [s, level || d >= SLOPE ? PAVEMENT_Y : slopes.height(s)];
    };
    // A hair lower, so the paving wins wherever two strips meet.
    const low = ([s, y]: [Point, number]): [Point, number] => [s, y - 0.02];
    stone(color).quad(low(at(p, np, 0)), low(at(q, nq, 0)), low(at(q, nq, STONE)), low(at(p, np, STONE)));
    const depths = level || deep <= SLOPE ? [STONE, deep] : [STONE, SLOPE, deep];
    if (middle) slab.tri(at(p, np, depths.at(-2)!), at(q, nq, depths.at(-2)!), [middle, PAVEMENT_Y]);
    for (let k = 1; k < depths.length - (middle ? 1 : 0); k++) slab.quad(at(p, np, depths[k - 1]), at(q, nq, depths[k - 1]), at(q, nq, depths[k]), at(p, np, depths[k]));
    face(p, q, [(np[0] + nq[0]) / 2, (np[1] + nq[1]) / 2], color, yp, yq);
  };
  for (const k of kerbs) {
    const len = Math.hypot(k.b[0] - k.a[0], k.b[1] - k.a[1]);
    if (len < 0.05) continue;
    const paint = red.get(k) ?? [];
    const cuts = [...new Set([...slopes.breaks(k.a, k.b), ...paint.flatMap((r) => [r.from, r.to])])].sort((x, y) => x - y);
    const on = (s: number): Point => [k.a[0] + ((k.b[0] - k.a[0]) * s) / len, k.a[1] + ((k.b[1] - k.a[1]) * s) / len];
    for (let i = 1; i < cuts.length; i++) {
      const middle = (cuts[i - 1] + cuts[i]) / 2;
      stretch(on(cuts[i - 1]), on(cuts[i]), k.n, k.n, k.deep ?? PAVEMENT_WIDTH, paint.find((r) => r.from <= middle && middle <= r.to)?.color ?? GREY);
    }
  }
  for (const c of corners) {
    const line = arc(c, 0.72);
    const back = (p: Point): Point => [(c.middle[0] - p[0]) / c.radius, (c.middle[1] - p[1]) / c.radius];
    for (let i = 1; i < line.length; i++) {
      const [p, q] = [line[i - 1], line[i]];
      if (c.radius > SLOPE) {
        stretch(p, q, back(p), back(q), c.radius, GREY, c.middle);
        continue;
      }
      slab.tri([p, slopes.height(p)], [q, slopes.height(q)], [c.middle, PAVEMENT_Y]);
      face(p, q, back(p), GREY, slopes.height(p), slopes.height(q));
    }
  }
  // The street runs on into what the curve gave up.
  const given = new Sheet();
  for (const { a, b, tip } of corners) given.tri([a, 0.19], [tip, 0.19], [b, 0.19]);
  add(given.shape(), ROAD.street.color, ASPHALT);
  const domes = new Sheet();
  for (const { at, n } of ramps) {
    const t: Point = [n[1], -n[0]];
    const put = (side: number, d: number): [Point, number] => {
      const p: Point = [at[0] + t[0] * side + n[0] * d, at[1] + t[1] * side + n[1] * d];
      return [p, slopes.height(p) + 0.02];
    };
    domes.quad(put(-0.62, 0.2), put(0.62, 0.2), put(0.62, 0.85), put(-0.62, 0.85));
  }
  // Drains sit in the gutter just before the corner, where the water ends up.
  const grates = new Sheet();
  for (const c of corners) {
    const n: Point = [(c.middle[0] - c.a[0]) / c.radius, (c.middle[1] - c.a[1]) / c.radius];
    const t: Point = [n[1], -n[0]];
    if (ramps.some((r) => Math.hypot(r.at[0] - c.a[0], r.at[1] - c.a[1]) < 1.9)) continue;
    const put = (side: number, d: number): [Point, number] => [[c.a[0] + t[0] * side + n[0] * d, c.a[1] + t[1] * side + n[1] * d], 0.285];
    grates.quad(put(-0.45, -0.55), put(0.45, -0.55), put(0.45, -0.05), put(-0.45, -0.05));
  }
  for (const [color, sheet] of plain) add(sheet.shape(), color, KERBSTONE);
  add(slab.shape(), '#8f8b84', PAVING);
  add(domes.shape(), '#d9a520', DOMES);
  add(grates.shape(), '#4a4a48', GRATE);
  const g = new THREE.BufferGeometry();
  for (const [name, data] of [['position', pos], ['normal', nor], ['color', col]] as const) g.setAttribute(name, new THREE.Float32BufferAttribute(data, 3));
  return g;
}

/** Lamps along both kerbs, kept clear of buildings and other streets. */
function lampSpots(f: Features, solids: Solids, onStreet: OnStreet): City['lamps'] {
  const streets = f.roads.filter((r) => r.kind === 'major' || r.kind === 'street');
  const taken = new Map<string, Point[]>();
  const crowded = (p: Point) => {
    const [x, y] = [Math.floor(p[0] / 14), Math.floor(p[1] / 14)];
    for (let i = x - 1; i <= x + 1; i++) {
      for (let j = y - 1; j <= y + 1; j++) if (taken.get(`${i},${j}`)?.some((q) => Math.hypot(q[0] - p[0], q[1] - p[1]) < 14)) return true;
    }
    return false;
  };
  const spots: { p: Point; turn: number }[] = [];
  for (const r of streets) {
    let next = 12;
    let run = 0;
    for (let i = 1; i < r.points.length; i++) {
      const [a, b] = [r.points[i - 1], r.points[i]];
      const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
      for (; next < run + len; next += 26) {
        const t = (next - run) / len;
        for (const side of [-1, 1]) {
          const off = (r.width / 2 + 0.9) * side;
          const n = [(b[1] - a[1]) / len, -(b[0] - a[0]) / len];
          const p: Point = [a[0] + (b[0] - a[0]) * t + n[0] * off, a[1] + (b[1] - a[1]) * t + n[1] * off];
          if (crowded(p) || onStreet(p, 0.4) || !solids.canStand(...p)) continue;
          const key = `${Math.floor(p[0] / 14)},${Math.floor(p[1] / 14)}`;
          taken.set(key, [...(taken.get(key) ?? []), p]);
          spots.push({ p, turn: Math.atan2(-n[1] * side, -n[0] * side) });
        }
      }
      run += len;
    }
  }
  return spots;
}

/** Manhole covers down the middle of each lane, every so often. */
function covers(f: Features, onStreet: OnStreet): THREE.BufferGeometry | null {
  const sheet = new Sheet();
  for (const [i, r] of f.roads.entries()) {
    if ((r.kind !== 'major' && r.kind !== 'street') || r.width < 6) continue;
    let next = 14 + hash(i * 1.7) * 22;
    let run = 0;
    for (let k = 1; k < r.points.length; k++) {
      const [a, b] = [r.points[k - 1], r.points[k]];
      const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
      for (; next < run + len; next += 26 + hash(i * 3.1 + next) * 38) {
        const t = (next - run) / len;
        const off = (hash(i + next) < 0.5 ? -1 : 1) * r.width * 0.24;
        const p: Point = [a[0] + (b[0] - a[0]) * t + ((b[1] - a[1]) / len) * off, a[1] + (b[1] - a[1]) * t - ((b[0] - a[0]) / len) * off];
        if (!onStreet(p, -0.6)) continue;
        const rim = (q: number): [Point, number] => [[p[0] + Math.cos((q * Math.PI) / 5) * 0.36, p[1] + Math.sin((q * Math.PI) / 5) * 0.36], 0.285];
        for (let q = 1; q < 9; q++) sheet.tri(rim(0), rim(q), rim(q + 1));
      }
      run += len;
    }
  }
  return sheet.shape();
}

function ground(place: Place, f: Features, terrain: Terrain, solids: Solids, onStreet: OnStreet, controls: Point[]): Laid {
  const drape = new Drape(terrain);
  const add = drape.add.bind(drape);
  const edges: THREE.BufferGeometry[] = [];
  const beaches = place.city ? beachesNear(place) : [];
  const streets = streetFinder({ ...f, roads: f.roads.filter((r) => r.kind === 'major' || r.kind === 'street').map((r) => ({ ...r, width: r.width + 6 })) });
  for (const ring of f.land) {
    add(flat([ring], 0), '#96918a', LAND);
    edges.push(...coast(ring, solids, streets, beaches));
  }
  const area = { plaza: ['#aba497', 0.05, PAVING], green: ['#5d7440', 0.07, GRASS], water: ['#4a86bb', 0.09, PLAIN] } as const;
  for (const a of f.areas) add(flat([a.ring], area[a.kind][1]), area[a.kind][0], area[a.kind][2]);
  // Lane lines stop short of crossings and the streets they meet.
  const zebra = streetFinder({ ...f, roads: f.roads.filter((r) => r.kind === 'crossing').map((r) => ({ ...r, kind: 'service', width: r.width + 4 })) });
  const across = streetFinder({ ...f, roads: f.roads.filter((r) => r.name && (r.kind === 'major' || r.kind === 'street')) });
  for (const r of f.roads) {
    const { color, y } = ROAD[r.kind];
    if (r.kind === 'crossing') {
      add(bars(r.points, y, 0.55, 0.6, r.width, 0, (p) => onStreet(p, -0.25)), color, PLAIN);
      continue;
    }
    if (r.kind === 'rail') {
      for (const side of [-0.72, 0.72]) add(bars(r.points, y, 4, 0.01, 0.12, side), '#a9aeb4', PLAIN);
      continue;
    }
    add(ribbon(r.points, r.width, y), color, r.kind === 'path' ? PAVING : ASPHALT);
    if (r.kind === 'major' || r.kind === 'street') {
      const open = (p: Point) => !zebra(p, 0) && !(r.name && across(p, 0.5, r.name));
      for (const { at, look } of layout(r).lines) {
        // A pair of yellow lines down the middle, dashes between lanes, and unbroken white beside bikes.
        if (look === 'middle') for (const by of [-0.13, 0.13]) add(bars(r.points, y + 0.03, 2.5, 0.01, 0.11, at + by, open), '#e0b13c', PLAIN);
        else add(bars(r.points, y + 0.03, look === 'lane' ? 3 : 2.5, look === 'lane' ? 5 : 0.01, 0.13, at, open), '#e9e9e4', PLAIN);
      }
    }
  }
  for (const [a, b] of limitLines(f.roads, controls)) add(ribbon([a, b], 0.3, 0.29), '#efeee8', PLAIN);
  add(covers(f, onStreet), '#5c5854', COVER);
  return { ground: drape.shapes(), edges: edges.length ? [compact(pack(merge(edges)))] : [] };
}

// These parts don't need each other, so they can be built side by side.
/** Half the buildings, taking every other square of the map like a chessboard. */
export function buildHouses(place: Place, f: Features, terrain: Terrain, half: 0 | 1): Pick<City, 'buildings'> {
  return { buildings: buildings(new Solids(place, f, graded(terrain, f)), (x, y) => Math.abs(x + y) % 2 === half) };
}
const spots = (list: [number, number, number][] = []) => list.map(([e, n]): Point => [e, n]);
/** The land itself, with its roads and markings. */
export function buildRoads(place: Place, f: Features, terrain: Terrain, props: Details['props'] = {}): Laid {
  const land = graded(terrain, f);
  return ground(place, f, land, new Solids(place, f, land), streetFinder(f), [...spots(props.signal), ...spots(props.stop)]);
}
/** Pavements, and all that follows from where they are. */
export function buildKerbs(place: Place, f: Features, terrain: Terrain, props: Details['props'] = {}): Omit<City, 'buildings'> {
  terrain = graded(terrain, f);
  const solids = new Solids(place, f, terrain);
  const onStreet = streetFinder(f);
  const { kerbs, corners } = roundCorners(joinKerbs(pavements(f, onStreet, solids.land, solids.ground.bind(solids))), onStreet);
  const ramps = rampsAt(f.roads, kerbs, corners);
  const red = redKerbs(kerbs, spots(props.hydrant), spots(props.shelter));
  // Paths, stairs and crossings need a way through.
  const afoot = streetFinder({ ...f, roads: f.roads.filter((r) => r.kind === 'path' || r.kind === 'crossing').map((r) => ({ ...r, kind: 'service' })) });
  const sides = roadside(kerbs, solids, onStreet, afoot);
  const drape = new Drape(terrain);
  const edges = lay({ kerbs, corners, ramps, red }, solids, drape.add.bind(drape));
  return {
    ground: drape.shapes(),
    edges: [compact(pack(edges)), ...(sides.shapes.length ? [compact(pack(merge(sides.shapes)))] : [])],
    barriers: Float32Array.from(sides.lines.flat()),
    lamps: lampSpots(f, solids, onStreet),
    parking: Float32Array.from([...f.roads.flatMap(bays), ...kerbs.flatMap(({ a, b, n, width, oneway, ruled }) => {
      if (ruled || width < 6.5) return [];
      // Traffic runs from a to b, which on the left of a two-way street means turning it round.
      const right = (b[1] - a[1]) * n[0] - (b[0] - a[0]) * n[1] > 0;
      const [s, e] = right || oneway ? [a, b] : [b, a];
      const len = Math.hypot(e[0] - s[0], e[1] - s[1]);
      if (len < 18) return [];
      const at = (d: number): Point => [s[0] + ((e[0] - s[0]) * d) / len, s[1] + ((e[1] - s[1]) * d) / len];
      return [{ a: at(6), b: at(len - 6), n, deep: 2.2 }];
    })].flatMap(({ a, b, n, deep }) => [...a, ...b, ...n, deep])),
    pavements: Float32Array.from(kerbs.flatMap(({ a, b, n, deep }) => [...a, ...b, ...n, deep ?? PAVEMENT_WIDTH])),
    corners: Float32Array.from(corners.flatMap(({ a, b, middle, radius }) => [...a, ...b, ...middle, radius])),
    ramps: Float32Array.from(ramps.flatMap(({ at, n }) => [...at, ...n])),
  };
}
