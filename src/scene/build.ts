/**
 * Turns a place into triangles. It runs in a worker, because a whole downtown
 * takes a few seconds and the page has to stay smooth meanwhile.
 */
import * as THREE from 'three';
import { contains, signedArea } from '../geo/geometry.ts';
import { groundAt, splitOnTerrain } from '../geo/terrain.ts';
import type { Building, Features, Place, Point, Ring, RoadKind, Terrain } from '../geo/types.ts';
import { hash } from '../sim/movers.ts';
import { merge, paint } from './shapes.ts';
import { colorOf, FACADES, FLOOR, look } from './look.ts';
import { Solids } from './solids.ts';

/** A geometry's arrays, small enough to hand between threads. */
export type Shape = Record<string, { array: Float32Array | Int8Array | Uint8Array; size: number; normalized: boolean }>;
export interface City {
  ground: Shape[];
  edges: Shape;
  /** `end` is the last face belonging to the building at `index`. */
  buildings: { shape: Shape; owners: { end: number; index: number }[] }[];
  lamps: { p: Point; turn: number }[];
  /** Raised pavements: the kerb from a to b, then how far it reaches back. Six numbers each. */
  pavements: Float32Array;
  /** The kerbs with room to park beside them, in the same form. */
  parking: Float32Array;
}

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
const ROAD: Record<RoadKind, { color: string; y: number }> = {
  path: { color: '#a8a297', y: 0.1 },
  service: { color: '#6a6864', y: 0.15 },
  street: { color: '#4e4d4b', y: 0.2 },
  major: { color: '#474644', y: 0.25 },
  rail: { color: '#3f3e3d', y: 0.33 },
  crossing: { color: '#f1efe9', y: 0.31 },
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
    const long = main ? Math.min(14, Math.sqrt(area) * 0.34) : 1.6 + hash(seed + k * 3.1) * 2.6;
    const wide = main ? long * 0.62 : 1.2 + hash(seed + k * 5.3) * 1.2;
    const high = main ? (height > 30 ? 4.2 : 2.6) : 0.9 + hash(seed + k * 7.7) * 1.1;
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
function bars(points: Point[], y: number, length: number, gap: number, width: number, offset = 0): THREE.BufferGeometry | null {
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

/** Collects ground triangles by chunk, laying each one over the hills. */
class Drape {
  private chunks = new Map<number, { pos: number[]; nor: number[]; col: number[]; kind: number[] }>();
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
    const p = g.getAttribute('position').array;
    const index = g.index?.array;
    const half = (size - 1) / 2;
    let y = 0;
    const emit = (a: Point, b: Point, d: Point) => {
      const key = Math.floor(a[0] / CHUNK) * 1000 + Math.floor(a[1] / CHUNK);
      let to = this.chunks.get(key);
      if (!to) this.chunks.set(key, (to = { pos: [], nor: [], col: [], kind: [] }));
      for (const [e, n] of [a, b, d]) {
        const k = 2 * (Math.round(n / step + half) * size + Math.round(e / step + half));
        const [de, dn] = [this.slopes[k] ?? 0, this.slopes[k + 1] ?? 0];
        const len = Math.sqrt(de * de + dn * dn + 1);
        to.pos.push(e, y + groundAt(this.terrain, e, n), -n);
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
      return (j * size + i) * 2 + (u - i > v - j ? 1 : 0);
    };
    for (let i = 0; i < count; i += 3) {
      const [a, b, d] = [corner(i), corner(i + 1), corner(i + 2)];
      y = p[(index ? index[i] : i) * 3 + 1];
      // Most pieces are smaller than a square of terrain and need no cutting.
      const home = cell(a);
      if (cell(b) === home && cell(d) === home) emit(a, b, d);
      else splitOnTerrain(this.terrain, [a, b, d], emit);
    }
  }
  shapes(): Shape[] {
    return [...this.chunks.values()].map((c) => {
      const g = new THREE.BufferGeometry();
      for (const [name, data, n] of [['position', c.pos, 3], ['normal', c.nor, 3], ['color', c.col, 3], ['kind', c.kind, 1]] as const) {
        g.setAttribute(name, new THREE.Float32BufferAttribute(data, n));
      }
      return pack(g);
    });
  }
}

/** The cut side of the land, from below the water up to wherever the ground is. */
function edge(ring: Ring, solids: Solids): THREE.BufferGeometry {
  const pos: number[] = [];
  ring.forEach((a, i) => {
    const b = ring[(i + 1) % ring.length];
    const steps = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / 4));
    const on = (k: number): Point => [a[0] + ((b[0] - a[0]) * k) / steps, a[1] + ((b[1] - a[1]) * k) / steps];
    for (let k = 0; k < steps; k++) {
      const [p, q] = [on(k), on(k + 1)];
      const [hp, hq] = [solids.ground(...p), solids.ground(...q)];
      const low = WATER_Y - 0.5;
      pos.push(p[0], low, -p[1], q[0], low, -q[1], q[0], hq, -q[1], p[0], low, -p[1], q[0], hq, -q[1], p[0], hp, -p[1]);
    }
  });
  const g = new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.computeVertexNormals();
  return g;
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

function buildings(solids: Solids): City['buildings'] {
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
    const { key, era, facade, shops, bays } = look(b, i);
    const ring = b.rings[0];
    const { style } = FACADES[facade];
    const color = colorOf(b, i);
    const eaves = top - (b.spire ?? 0);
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
    if (eaves - bottom > 0.1) pieces.push(paint(walls(b.rings, bottom, eaves, key + 1, style, shops, { era, bay: b.height > 45 ? BAY : BAY * (0.84 + 0.34 * hash(key + 41)), shared }), color));
    if (b.spire) pieces.push(paint(taper(ring, eaves, top, key + 1, style), color));
    if (!grounded) pieces.push(paint(plain(flat(b.rings, bottom), -1), color, 0.6));
    if (!b.spire) {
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

    const id = `${Math.floor(ring[0][0] / CHUNK)},${Math.floor(ring[0][1] / CHUNK)}`;
    let chunk = chunks.get(id);
    if (!chunk) chunks.set(id, (chunk = { parts: [], faces: 0, owners: [] }));
    for (const p of pieces) chunk.faces += p.getAttribute('position').count / 3;
    chunk.parts.push(...pieces);
    chunk.owners.push({ end: chunk.faces, index: i });
  });
  return [...chunks.values()].map((c) => ({ shape: pack(merge(c.parts)), owners: c.owners }));
}

/** Answers whether a spot is on any street. */
function streetFinder(f: Features): (p: Point, slack: number) => boolean {
  const near = new Map<string, { a: Point; b: Point; half: number }[]>();
  const spot = (v: number) => Math.floor(v / 40);
  for (const r of f.roads) {
    if (r.kind !== 'major' && r.kind !== 'street' && r.kind !== 'service') continue;
    for (let i = 1; i < r.points.length; i++) {
      const [a, b] = [r.points[i - 1], r.points[i]];
      for (let x = spot(Math.min(a[0], b[0]) - 10); x <= spot(Math.max(a[0], b[0]) + 10); x++) {
        for (let y = spot(Math.min(a[1], b[1]) - 10); y <= spot(Math.max(a[1], b[1]) + 10); y++) {
          const key = `${x},${y}`;
          if (!near.has(key)) near.set(key, []);
          near.get(key)!.push({ a, b, half: r.width / 2 });
        }
      }
    }
  }
  return (p, slack) =>
    near.get(`${spot(p[0])},${spot(p[1])}`)?.some(({ a, b, half }) => {
      const d = [b[0] - a[0], b[1] - a[1]];
      const t = THREE.MathUtils.clamp(((p[0] - a[0]) * d[0] + (p[1] - a[1]) * d[1]) / (d[0] ** 2 + d[1] ** 2 || 1), 0, 1);
      return Math.hypot(a[0] + d[0] * t - p[0], a[1] + d[1] * t - p[1]) < half + slack;
    }) ?? false;
}
type OnStreet = ReturnType<typeof streetFinder>;

export const PAVEMENT_Y = 0.36;
const PAVEMENT_WIDTH = 3.2;
/** Pavements down both sides of every street, stopping wherever another street or drive crosses. */
function pavements(f: Features, onStreet: OnStreet, land: Solids['land']): [Point, Point, Point, number][] {
  const out: [Point, Point, Point, number][] = [];
  // Tracks run through the open, so nothing is raised over them.
  const rails = streetFinder({ ...f, roads: f.roads.filter((r) => r.kind === 'rail').map((r) => ({ ...r, kind: 'service', width: 2.6 })) });
  // Where two streets run close together, only the first gets the strip between them.
  const taken = new Map<string, number>();
  const cell = (p: Point) => `${Math.floor(p[0] / 1.5)},${Math.floor(p[1] / 1.5)}`;
  let id = 0;
  const dry = (p: Point) => land.has(...p);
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
        let from = -1;
        for (let k = 0; k <= steps; k++) {
          const at = ((k + 0.5) * len) / steps;
          const middle = cell(on(at, kerb + 1.6));
          const clear = k < steps && !onStreet(on(at, kerb + 0.15), 0.05) && !onStreet(on(at, kerb + 1.6), 0) && dry(on(at, kerb + 1))
            && [0.2, 1.6, 3].every((off) => !rails(on(at, kerb + off), 0)) && (taken.get(middle) ?? id) === id;
          if (clear) for (const off of [0.4, 1.6, 2.8]) taken.set(cell(on(at, kerb + off)), taken.get(cell(on(at, kerb + off))) ?? id);
          if (clear && from < 0) from = k;
          if (!clear && from >= 0) {
            // Overlap the next stretch a little so bends don't gape.
            const [s, e] = [(from * len) / steps - (from ? 0 : 0.25), (k * len) / steps + (k === steps ? 0.25 : 0)];
            if (e - s > 1.5) out.push([on(s, kerb), on(e, kerb), n, r.width]);
            from = -1;
          }
        }
      }
    }
  }
  return out;
}

/** The upright face of each kerb. */
function kerbs(list: [Point, Point, Point, number][], solids: Solids): THREE.BufferGeometry {
  const pos: number[] = [];
  const nor: number[] = [];
  for (const [a, b, n] of list) {
    const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
    const steps = Math.max(1, Math.ceil(len / 8));
    for (let k = 0; k < steps; k++) {
      const [p, q] = [k, k + 1].map((s): Point => [a[0] + ((b[0] - a[0]) * s) / steps, a[1] + ((b[1] - a[1]) * s) / steps]);
      const [hp, hq] = [solids.ground(...p), solids.ground(...q)];
      const v = [[p[0], hp + 0.1, -p[1]], [q[0], hq + 0.1, -q[1]], [q[0], hq + PAVEMENT_Y, -q[1]], [p[0], hp + PAVEMENT_Y, -p[1]]];
      for (const i of [0, 1, 2, 0, 2, 3]) {
        pos.push(...v[i]);
        nor.push(-n[0], 0, n[1]);
      }
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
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

function ground(f: Features, terrain: Terrain, solids: Solids, paved: [Point, Point, Point, number][]): { shapes: Shape[]; edges: Shape } {
  const drape = new Drape(terrain);
  const add = drape.add.bind(drape);
  const edges: THREE.BufferGeometry[] = [];
  for (const ring of f.land) {
    add(flat([ring], 0), '#96918a', LAND);
    edges.push(edge(ring, solids));
  }
  const area = { plaza: ['#aba497', 0.05, PAVING], green: ['#5d7440', 0.07, GRASS], water: ['#4a86bb', 0.09, PLAIN] } as const;
  for (const a of f.areas) add(flat([a.ring], area[a.kind][1]), area[a.kind][0], area[a.kind][2]);
  for (const r of f.roads) {
    const { color, y } = ROAD[r.kind];
    if (r.kind === 'crossing') {
      add(bars(r.points, y, 0.55, 0.6, r.width), color, PLAIN);
      continue;
    }
    if (r.kind === 'rail') {
      for (const side of [-0.72, 0.72]) add(bars(r.points, y, 4, 0.01, 0.12, side), '#a9aeb4', PLAIN);
      continue;
    }
    add(ribbon(r.points, r.width, y), color, r.kind === 'path' ? PAVING : ASPHALT);
    if (r.kind === 'major' || r.kind === 'street') {
      const lanes = Math.max(1, Math.round(r.width / 3.4));
      for (let k = 1; k < lanes; k++) {
        const middle = !r.oneway && k === Math.round(lanes / 2);
        const offset = (k / lanes - 0.5) * r.width;
        add(bars(r.points, y + 0.03, middle ? 5 : 3, middle ? 0.01 : 5, 0.14, offset), middle ? '#e0b13c' : '#e9e9e4', PLAIN);
      }
    }
  }
  for (const [a, b, n] of paved) {
    const back = (p: Point, d: number): Point => [p[0] + n[0] * d, p[1] + n[1] * d];
    const strip = (from: number, to: number, y = PAVEMENT_Y) => {
      const ring = [back(a, from), back(b, from), back(b, to), back(a, to)];
      return flat([ring], y);
    };
    // A hair lower, so the paving wins wherever two strips meet.
    add(strip(0, 0.18, PAVEMENT_Y - 0.03), '#a9a59c', PLAIN + 4);
    add(strip(0.18, PAVEMENT_WIDTH), '#8f8b84', PAVING);
  }
  edges.push(kerbs(paved, solids));
  return { shapes: drape.shapes(), edges: pack(merge(edges)) };
}

/** The two halves take about as long as each other, so they can be built side by side. */
export function buildHouses(place: Place, f: Features, terrain: Terrain): Pick<City, 'buildings'> {
  return { buildings: buildings(new Solids(place, f, terrain)) };
}
export function buildCity(place: Place, f: Features, terrain: Terrain): City {
  return { ...buildHouses(place, f, terrain), ...buildStreets(place, f, terrain) };
}
export function buildStreets(place: Place, f: Features, terrain: Terrain): Omit<City, 'buildings'> {
  const solids = new Solids(place, f, terrain);
  const onStreet = streetFinder(f);
  const paved = pavements(f, onStreet, solids.land);
  const { shapes, edges } = ground(f, terrain, solids, paved);
  return {
    ground: shapes,
    edges,
    lamps: lampSpots(f, solids, onStreet),
    parking: Float32Array.from(paved.flatMap(([a, b, n, width]) => (width >= 6.5 ? [...a, ...b, ...n] : []))),
    pavements: Float32Array.from(paved.flatMap(([a, b, n]) => [...a, ...b, ...n])),
  };
}
