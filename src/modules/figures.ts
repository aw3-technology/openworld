import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { tailor } from './body.ts';
import { COAT, HEAD, LEGS, LID, PLAIN, RIDING, SEATED, SKIN } from './joints.ts';

/**
 * Everyone who walks the city, and the animals' way of being sculpted: soft shapes that
 * melt into one another and are then skinned with a mesh. All face +x.
 */
export type V = [number, number, number];
export interface Blob {
  a: V;
  b: V;
  ra: number;
  rb: number;
  kind: number;
  color: string;
  shine?: number;
}
export const blob = (a: V, b: V, ra: number, rb: number, kind: number, color = '#ffffff', shine = 0): Blob => ({ a, b, ra, rb, kind, color, shine });

function distance(o: Blob, x: number, y: number, z: number): number {
  const bx = o.b[0] - o.a[0], by = o.b[1] - o.a[1], bz = o.b[2] - o.a[2];
  const px = x - o.a[0], py = y - o.a[1], pz = z - o.a[2];
  const t = Math.max(0, Math.min(1, (px * bx + py * by + pz * bz) / (bx * bx + by * by + bz * bz || 1)));
  const dx = px - bx * t, dy = py - by * t, dz = pz - bz * t;
  return Math.sqrt(dx * dx + dy * dy + dz * dz) - (o.ra + (o.rb - o.ra) * t);
}

/** Sculpting takes a while, so everything made for one district is kept for the next. */
const kept = new Map<string, THREE.BufferGeometry>();
export function keep(key: string, make: () => THREE.BufferGeometry): THREE.BufferGeometry {
  let g = kept.get(key);
  if (!g) kept.set(key, (g = make()));
  // Visitors with their own clothes shouldn't add up for ever.
  if (kept.size > 240) kept.delete(kept.keys().next().value!);
  return g.clone();
}
/** A finished shape as plain lists, for handing from one thread to another. */
export interface Sculpted { key: string; lists: { name: string; array: THREE.TypedArray; size: number; normalized: boolean }[]; index: Uint16Array | Uint32Array | null }
/** Every whole figure and car made so far, leaving out the pieces they were made from. */
export const sculpted = (): Sculpted[] => [...kept].filter(([key]) => !key.startsWith('[')).map(([key, g]) => ({
  key,
  lists: Object.entries(g.attributes).map(([name, a]) => ({ name, array: a.array, size: a.itemSize, normalized: a.normalized })),
  index: (g.index?.array as Uint16Array | Uint32Array | undefined) ?? null,
}));
/** Takes in what another thread sculpted. */
export function takeIn(made: Sculpted[]) {
  for (const { key, lists, index } of made) {
    const g = new THREE.BufferGeometry();
    for (const { name, array, size, normalized } of lists) g.setAttribute(name, new THREE.BufferAttribute(array, size, normalized));
    if (index) g.setIndex(new THREE.BufferAttribute(index, 1));
    kept.set(key, g);
  }
}
/** Wraps a mesh round the blobs (surface nets). `flat` squashes front to back. */
export const skin = (blobs: Blob[], cell: number, melt: number, flat = 1, swing = 0, hinge = 0) => keep(JSON.stringify([blobs, cell, melt, flat, swing, hinge]), () => wrap(blobs, cell, melt, flat, swing, hinge));
function wrap(blobs: Blob[], cell: number, melt: number, flat: number, swing: number, hinge: number): THREE.BufferGeometry {
  const field = (x: number, y: number, z: number) => {
    let sum = 0;
    for (const o of blobs) sum += Math.exp(-distance(o, x, y, z) / melt);
    return -Math.log(sum + 1e-30) * melt;
  };
  const low: V = [Infinity, Infinity, Infinity];
  const high: V = [-Infinity, -Infinity, -Infinity];
  for (const o of blobs) {
    for (let c = 0; c < 3; c++) {
      low[c] = Math.min(low[c], o.a[c] - o.ra, o.b[c] - o.rb);
      high[c] = Math.max(high[c], o.a[c] + o.ra, o.b[c] + o.rb);
    }
  }
  const pad = melt * 2 + cell * 2;
  const n = low.map((v, c) => Math.ceil((high[c] - v + pad * 2) / cell) + 1);
  const at = (i: number, c: number) => low[c] - pad + i * cell;
  const id = (i: number, j: number, k: number) => (k * n[1] + j) * n[0] + i;
  const value = new Float32Array(n[0] * n[1] * n[2]);
  // The field can only change so fast, so one look at the middle of a block says whether the surface could come near it.
  const BLOCK = 5;
  const steep = Math.max(...blobs.map((o) => 1 + Math.abs(o.ra - o.rb) / (Math.hypot(o.b[0] - o.a[0], o.b[1] - o.a[1], o.b[2] - o.a[2]) || Infinity)));
  const clear = steep * cell * (((BLOCK - 1) / 2) * Math.sqrt(3) + 1.01);
  for (let k0 = 0; k0 < n[2]; k0 += BLOCK) {
    for (let j0 = 0; j0 < n[1]; j0 += BLOCK) {
      for (let i0 = 0; i0 < n[0]; i0 += BLOCK) {
        const mid = field(at(i0 + (BLOCK - 1) / 2, 0), at(j0 + (BLOCK - 1) / 2, 1), at(k0 + (BLOCK - 1) / 2, 2));
        const far = Math.abs(mid) > clear;
        for (let k = k0; k < Math.min(n[2], k0 + BLOCK); k++) for (let j = j0; j < Math.min(n[1], j0 + BLOCK); j++) for (let i = i0; i < Math.min(n[0], i0 + BLOCK); i++) value[id(i, j, k)] = far ? mid : field(at(i, 0), at(j, 1), at(k, 2));
      }
    }
  }

  const vertex = new Int32Array(value.length).fill(-1);
  const points: V[] = [];
  const v = new Array<number>(8);
  const EDGES = [[0, 1], [0, 2], [0, 4], [1, 3], [1, 5], [2, 3], [2, 6], [3, 7], [4, 5], [4, 6], [5, 7], [6, 7]];
  for (let k = 0; k < n[2] - 1; k++) {
    for (let j = 0; j < n[1] - 1; j++) {
      for (let i = 0; i < n[0] - 1; i++) {
        let below = 0;
        for (let q = 0; q < 8; q++) if ((v[q] = value[id(i + (q & 1), j + ((q >> 1) & 1), k + (q >> 2))]) < 0) below++;
        if (!below || below === 8) continue;
        const sum: V = [0, 0, 0];
        let count = 0;
        for (const [p, q] of EDGES) {
          if (v[p] < 0 === v[q] < 0) continue;
          const t = v[p] / (v[p] - v[q]);
          for (let c = 0; c < 3; c++) sum[c] += ((p >> c) & 1) + (((q >> c) & 1) - ((p >> c) & 1)) * t;
          count++;
        }
        if (!count) continue;
        vertex[id(i, j, k)] = points.length;
        points.push([at(i + sum[0] / count, 0), at(j + sum[1] / count, 1), at(k + sum[2] / count, 2)]);
      }
    }
  }
  const index: number[] = [];
  const step = [1, n[0], n[0] * n[1]];
  for (let k = 1; k < n[2] - 1; k++) {
    for (let j = 1; j < n[1] - 1; j++) {
      for (let i = 1; i < n[0] - 1; i++) {
        const here = id(i, j, k);
        for (let c = 0; c < 3; c++) {
          const inside = value[here] < 0;
          if (inside === value[here + step[c]] < 0) continue;
          const [u, w] = [step[(c + 1) % 3], step[(c + 2) % 3]];
          const q = [vertex[here - u - w], vertex[here - w], vertex[here], vertex[here - u]];
          index.push(...(inside ? [q[0], q[1], q[2], q[0], q[2], q[3]] : [q[0], q[2], q[1], q[0], q[3], q[2]]));
        }
      }
    }
  }

  const m = points.length;
  const [pos, nor, col, part, glow] = [new Float32Array(m * 3), new Float32Array(m * 3), new Float32Array(m * 3), new Float32Array(m * 4), new Float32Array(m * 3)];
  const color = new THREE.Color();
  points.forEach(([x, y, z], i) => {
    const e = cell * 0.5;
    const g = new THREE.Vector3(field(x + e, y, z) - field(x - e, y, z), field(x, y + e, z) - field(x, y - e, z), field(x, y, z + e) - field(x, y, z - e));
    g.x /= flat;
    g.normalize().toArray(nor, i * 3);
    pos.set([x * flat, y, z], i * 3);
    let own = blobs[0];
    let best = Infinity;
    for (const o of blobs) {
      const d = distance(o, x, y, z);
      if (d < best) [best, own] = [d, o];
    }
    color.set(own.color).toArray(col, i * 3);
    part.set([own.kind, swing, hinge, own.shine ?? 0], i * 4);
  });
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  g.setAttribute('part', new THREE.BufferAttribute(part, 4));
  g.setAttribute('glow', new THREE.BufferAttribute(glow, 3));
  g.setIndex(index);
  return g;
}

export type Hair = 'short' | 'long' | 'bun' | 'curly' | 'bald' | 'cap' | 'beanie' | 'scarf' | 'hardhat' | 'helmet' | 'peaked' | 'toque';
export type Top = 'jacket' | 'coat' | 'tee' | 'dress' | 'hoodie' | 'suit' | 'tank';
export interface Figure {
  hair: Hair;
  top: Top;
  /** Long trousers unless it says otherwise. */
  legs?: 'shorts' | 'skirt';
  /** Worn over the top: a hi-vis vest, an apron, a firefighter's stripes or an officer's badge. */
  over?: 'vest' | 'apron' | 'stripes' | 'badge';
  glasses?: boolean;
  cane?: boolean;
  beard?: boolean;
  /** Lines round the eyes and mouth, and grey brows. */
  old?: boolean;
  hairColor: string;
  broad: number;
  /** From 0, slim, to 1, heavy. */
  heavy?: number;
  /** A softer jaw, fuller lips and a narrower waist. */
  soft?: boolean;
  bag?: boolean;
  /** Something in the hand, on the ears, or on the front. */
  with?: 'coffee' | 'phone' | 'headphones' | 'baby' | 'white cane' | 'frame' | 'wheelchair' | 'tote' | 'umbrella' | 'pushchair' | 'guide dog';
  /** The colour of an umbrella or a pushchair. */
  cloth?: string;
  shoes?: string;
  /** Height, where 1 is about 1.75 metres. Children have larger heads for their size. */
  size?: number;
  child?: boolean;
}
export const FIGURES: Figure[] = [
  { hair: 'short', top: 'jacket', hairColor: '#241a14', broad: 1.05, shoes: '#3b2a20' },
  { hair: 'long', top: 'coat', hairColor: '#3b2416', broad: 0.92, soft: true, shoes: '#1f1d1e' },
  { hair: 'curly', top: 'tee', hairColor: '#15110f', broad: 1.02, bag: true, beard: true },
  { hair: 'bun', top: 'dress', hairColor: '#6b4a2c', broad: 0.9, soft: true, shoes: '#7c2f35' },
  { hair: 'cap', top: 'jacket', hairColor: '#2c3a52', broad: 1.08, bag: true, shoes: '#4b4f55' },
  { hair: 'short', top: 'suit', hairColor: '#4a4a4c', broad: 1.04, glasses: true, shoes: '#17130f' },
  { hair: 'beanie', top: 'hoodie', hairColor: '#7a2f2c', broad: 1.0, with: 'headphones' },
  { hair: 'scarf', top: 'coat', hairColor: '#3f6d78', broad: 0.92, soft: true, with: 'tote', shoes: '#2a2422' },
  { hair: 'short', top: 'jacket', hairColor: '#c9c7c2', broad: 1, glasses: true, cane: true, old: true, shoes: '#4a3a2c', size: 0.97 },
  { hair: 'long', top: 'tank', legs: 'shorts', hairColor: '#a8763e', broad: 0.9, soft: true },
  { hair: 'short', top: 'tee', hairColor: '#2b1d14', broad: 1.1, heavy: 1, beard: true, shoes: '#2f3338' },
  { hair: 'curly', top: 'dress', hairColor: '#1b1210', broad: 1.02, heavy: 0.85, soft: true, with: 'coffee', shoes: '#c98b3a', size: 0.96 },
  { hair: 'short', top: 'hoodie', hairColor: '#3a2517', broad: 0.92, child: true, bag: true, size: 0.74 },
  { hair: 'long', top: 'tee', legs: 'skirt', hairColor: '#20150f', broad: 0.86, soft: true, child: true, size: 0.68, shoes: '#d2486a' },
  { hair: 'long', top: 'suit', hairColor: '#1a1311', broad: 0.92, soft: true, with: 'phone', shoes: '#141214' },
  { hair: 'bald', top: 'tee', hairColor: '#2a1d15', broad: 1.06, beard: true, with: 'baby', heavy: 0.3 },
  { hair: 'bun', top: 'coat', hairColor: '#d9d6cf', broad: 0.92, soft: true, old: true, glasses: true, with: 'frame', shoes: '#5a4a44', size: 0.92, heavy: 0.35 },
  { hair: 'short', top: 'hoodie', hairColor: '#5a3820', broad: 1.04, with: 'wheelchair', shoes: '#2f5f8a' },
  { hair: 'curly', top: 'jacket', hairColor: '#3a2a20', broad: 1, with: 'white cane', shoes: '#33302e' },
  { hair: 'bun', top: 'hoodie', hairColor: '#8a4a24', broad: 0.9, soft: true, with: 'coffee', glasses: true },
  { hair: 'long', top: 'jacket', hairColor: '#4a2c1a', broad: 0.92, soft: true, with: 'pushchair', cloth: '#2f4858' },
  { hair: 'short', top: 'jacket', hairColor: '#6a5a4c', broad: 1.02, glasses: true, with: 'guide dog', shoes: '#3a3633' },
];
/** Those who put up an umbrella when it rains, by their place in the list, with its colour. */
const BROLLIES: [number, string][] = [[0, '#1c1e22'], [1, '#8e2f33'], [3, '#d9b13f'], [5, '#1a2233'], [7, '#4f7f86'], [10, '#2f5a43'], [2, '#25272c'], [11, '#b9566f'], [14, '#20222a'], [19, '#3f6fa3']];
/** Where each of them is again further down the list, umbrella up. */
export const SHELTERED = new Map(BROLLIES.map(([who], i) => [who, FIGURES.length + i]));
FIGURES.push(...BROLLIES.map(([who, cloth]): Figure => ({ ...FIGURES[who], with: 'umbrella', cloth })));

/** The same person sitting down, for benches, tables and desks. Feet stay near the ground. */
export function seated(g: THREE.BufferGeometry): THREE.BufferGeometry {
  const out = g.clone();
  const [p, n, part] = [out.getAttribute('position'), out.getAttribute('normal'), out.getAttribute('part')];
  const turn = (i: number, a: number, hinge: number) => {
    const [x, y, nx, ny] = [p.getX(i), p.getY(i) - hinge, n.getX(i), n.getY(i)];
    const [c, s] = [Math.cos(a), Math.sin(a)];
    p.setXY(i, x * c - y * s, hinge + x * s + y * c);
    n.setXY(i, nx * c - ny * s, nx * s + ny * c);
  };
  for (let i = 0; i < p.count; i++) {
    const swing = part.getY(i);
    if (Math.abs(swing) > 0.9) {
      if (p.getY(i) < 0.5) turn(i, -1.45, 0.5);
      turn(i, 1.45, 0.9);
    } else if (swing && part.getZ(i) < 1) turn(i, 1.45 * Math.min(1, Math.max(0, (0.95 - p.getY(i)) / 0.12)), 0.9);
    else if (swing && part.getZ(i) < HEAD - 0.01) turn(i, 0.55, 1.4);
    // Nothing of theirs walks any more, but the head still turns.
    const z = part.getZ(i);
    if (z < HEAD - 0.01 || z > LID + 0.01) part.setY(i, 0);
    part.setZ(i, z > HEAD - 0.01 && z < LID + 0.01 ? z + SEATED : RIDING);
    p.setY(i, p.getY(i) - 0.38);
  }
  return out;
}

export type Rest = 'legs out' | 'knees' | 'lying';
/** The same person on the grass: leaning back on their hands, holding their knees, or flat on their back. */
export function reclined(g: THREE.BufferGeometry, how: Rest): THREE.BufferGeometry {
  const out = g.clone();
  const [p, n, part] = [out.getAttribute('position'), out.getAttribute('normal'), out.getAttribute('part')];
  const turn = (i: number, a: number, x0: number, y0: number) => {
    const [x, y, nx, ny] = [p.getX(i) - x0, p.getY(i) - y0, n.getX(i), n.getY(i)];
    const [c, s] = [Math.cos(a), Math.sin(a)];
    p.setXY(i, x0 + x * c - y * s, y0 + x * s + y * c);
    n.setXY(i, nx * c - ny * s, nx * s + ny * c);
  };
  // How far the thighs come up, the shins fold, the back leans and the arms reach.
  const [thigh, shin, back, arm] = { 'legs out': [1.72, -0.27, 0.38, -0.8], knees: [2.25, -1.55, 0.06, 0.95], lying: [1.57, 0, 1.5, 0.12] }[how];
  const ease = (a: number, b: number, v: number) => { const t = Math.max(0, Math.min(1, (v - a) / (b - a))); return t * t * (3 - 2 * t); };
  for (let i = 0; i < p.count; i++) {
    const [swing, hinge, y] = [part.getY(i), part.getZ(i), p.getY(i)];
    const limb = swing !== 0 && hinge < HEAD - 0.05;
    if (limb && Math.abs(swing) > 0.9) {
      turn(i, shin * ease(0.56, 0.44, y), 0, 0.5);
      turn(i, thigh * ease(0.98, 0.84, y), 0, 0.9);
    } else if (limb && hinge < 1) turn(i, Math.min(thigh, 1.5) * ease(0.97, 0.82, y), 0, 0.9);
    else {
      if (limb) turn(i, arm, 0, 1.42);
      // Hems spread over the lap instead of hanging through the ground.
      if (!limb && y < 0.9) turn(i, Math.min(thigh, 1.5) * ease(0.94, 0.78, y), 0, 0.9);
      else turn(i, back, 0, 0.9);
    }
    part.setY(i, 0);
    part.setZ(i, RIDING);
    p.setY(i, p.getY(i) - 0.79);
  }
  return out;
}

/** `face` is how finely the head is made, for someone you'll see up close. */
export const figureGeometry = (f: Figure, cell: number, face = cell * 0.72) => keep(`${cell} ${face} ${JSON.stringify(f)}`, () => tailor(f, cell, face));

/** The same person in about a hundred triangles, for when they're only a few pixels tall. */
export const farFigure = (f: Figure) => keep(`far ${JSON.stringify(f)}`, () => sketch(f));
function sketch(f: Figure): THREE.BufferGeometry {
  const limb = (a: V, b: V, ra: number, rb: number, kind: number, { color = '#ffffff', swing = 0, hinge = 0, sides = 5, deep = 1, cuts = 1 } = {}) => {
    const [from, to] = [new THREE.Vector3(...a), new THREE.Vector3(...b)];
    const way = to.clone().sub(from);
    const g = new THREE.CylinderGeometry(rb, ra, way.length(), sides, cuts, true).scale(deep, 1, 1);
    g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), way.normalize()));
    return dress(g.translate(...from.add(to).multiplyScalar(0.5).toArray()), kind, color, swing, hinge);
  };
  const dress = (g: THREE.BufferGeometry, kind: number, color: string, swing = 0, hinge = 0) => {
    const n = g.getAttribute('position').count;
    const c = new THREE.Color(color);
    g.deleteAttribute('uv');
    g.setAttribute('color', new THREE.BufferAttribute(Float32Array.from({ length: n * 3 }, (_, i) => [c.r, c.g, c.b][i % 3]), 3));
    g.setAttribute('part', new THREE.BufferAttribute(Float32Array.from({ length: n * 4 }, (_, i) => [kind, swing, hinge, 0][i % 4]), 4));
    g.setAttribute('glow', new THREE.BufferAttribute(new Float32Array(n * 3), 3));
    return g;
  };
  const w = f.broad * (1 + (f.heavy ?? 0) * 0.16);
  const long = f.top === 'coat' ? 0.7 : f.top === 'dress' ? 0.62 : 0.88;
  const bare = f.top === 'dress' || !!f.legs;
  const arms = f.top === 'tee' || f.top === 'dress' || f.top === 'tank' ? SKIN : COAT;
  const vest = f.over === 'vest' ? { color: '#f26a12' } : {};
  const parts = [
    dress(new THREE.SphereGeometry(0.1, 6, 4).translate(0.015, 1.63, 0), SKIN, '#ffffff'),
    limb([0, 1.42, 0], [0, 1.56, 0], 0.055, 0.05, SKIN),
    limb([0, 1.1, 0], [0, 1.46, 0], 0.17 * w, 0.17 * w, f.over === 'vest' ? PLAIN : COAT, { sides: 7, deep: 0.66, ...vest }),
    limb([0, long, 0], [0, 1.1, 0], long < 0.8 ? 0.2 : 0.17, 0.17 * w, f.over === 'vest' ? PLAIN : COAT, { sides: 7, deep: 0.72, ...vest }),
  ];
  if (f.hair !== 'bald') parts.push(dress(new THREE.SphereGeometry(f.hair === 'scarf' || f.hair === 'long' ? 0.125 : 0.112, 6, 3, 0, Math.PI * 2, 0, f.hair === 'long' || f.hair === 'scarf' ? 2.2 : 1.6).rotateZ(0.35).translate(-0.012, 1.655, 0), PLAIN, f.hairColor));
  if (f.bag) parts.push(dress(new THREE.BoxGeometry(0.18, 0.4, 0.28).translate(-0.22, 1.2, 0), PLAIN, '#33383d'));
  for (const s of [-1, 1]) {
    parts.push(
      limb([-0.01, 0.02, s * 0.085], [0, 0.92, s * 0.08], 0.05, 0.085, bare ? SKIN : LEGS, { swing: s, hinge: 0.9, cuts: 2 }),
      limb([0.05, 0.84, s * 0.215 * w], [0, 1.44, s * 0.185 * w], 0.038, 0.06, arms, { swing: -s * 0.75, hinge: 1.4 }),
      dress(new THREE.BoxGeometry(0.24, 0.07, 0.085).translate(0.035, 0.035, s * 0.088), PLAIN, f.shoes ?? '#d8d5cd', s, 0.9),
    );
  }
  if (f.with === 'umbrella') parts.push(dress(new THREE.ConeGeometry(0.52, 0.22, 8, 1, true).translate(0.1, 2.04, 0.08), PLAIN, f.cloth!));
  if (f.with === 'pushchair') parts.push(dress(new THREE.BoxGeometry(0.62, 0.5, 0.42).translate(0.72, 0.6, 0), PLAIN, f.cloth!));
  if (f.with === 'guide dog') parts.push(dress(new THREE.BoxGeometry(0.75, 0.24, 0.2).translate(0.45, 0.5, -0.48), PLAIN, '#d9b778'), ...[0.2, 0.72].map((x) => dress(new THREE.BoxGeometry(0.06, 0.4, 0.16).translate(x, 0.2, -0.48), PLAIN, '#d9b778')));
  if (f.with !== 'wheelchair') return mergeGeometries(parts);
  const wheels = [-1, 1].map((s) => dress(new THREE.CylinderGeometry(0.3, 0.3, 0.04, 6).rotateX(Math.PI / 2).translate(-0.02, 0.3, s * 0.29), PLAIN, '#1d1f22'));
  return mergeGeometries([seated(mergeGeometries(parts)), dress(new THREE.BoxGeometry(0.05, 0.5, 0.46).translate(-0.2, 0.72, 0), PLAIN, '#26292d'), ...wheels]);
}
