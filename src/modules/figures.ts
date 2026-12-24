import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

/**
 * People, sculpted from soft shapes that melt into one another and then skinned
 * with a mesh. All face +x and stand about 1.75 metres tall.
 */
export type V = [number, number, number];
/** What a surface is, which decides whose colour it takes. */
const PLAIN = 0;
const COAT = 1;
const SKIN = 2;
const LEGS = 3;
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
  /** Grey at the temples, glasses, or something to lean on. */
  glasses?: boolean;
  cane?: boolean;
  /** Leaves the eyes and mouth off, for a face that's drawn separately. */
  blank?: boolean;
  hairColor: string;
  broad: number;
  bag?: boolean;
}
export const FIGURES: Figure[] = [
  { hair: 'short', top: 'jacket', hairColor: '#241a14', broad: 1.05 },
  { hair: 'long', top: 'coat', hairColor: '#3b2416', broad: 0.92 },
  { hair: 'curly', top: 'tee', hairColor: '#15110f', broad: 1.02, bag: true },
  { hair: 'bun', top: 'dress', hairColor: '#6b4a2c', broad: 0.9 },
  { hair: 'cap', top: 'jacket', hairColor: '#2c3a52', broad: 1.08, bag: true },
  { hair: 'short', top: 'suit', hairColor: '#4a4a4c', broad: 1.04, glasses: true },
  { hair: 'beanie', top: 'hoodie', hairColor: '#7a2f2c', broad: 1.0 },
  { hair: 'scarf', top: 'coat', hairColor: '#3f6d78', broad: 0.92 },
  { hair: 'short', top: 'jacket', hairColor: '#c9c7c2', broad: 1, glasses: true, cane: true },
  { hair: 'long', top: 'tank', legs: 'shorts', hairColor: '#a8763e', broad: 0.9 },
];

const ball2 = (x: number, y: number, z: number): Blob => blob([x, y, z], [x + 0.001, y, z], 0.0042, 0.0042, PLAIN, '#17181b', 0.8);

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
    } else if (swing) turn(i, 0.55, 1.4);
    part.setY(i, 0);
    p.setY(i, p.getY(i) - 0.38);
  }
  return out;
}

/** `face` is how finely the head is sculpted, for someone you'll see up close. */
export const figureGeometry = (f: Figure, cell: number, face = cell * 0.72) => keep(`${cell} ${face} ${JSON.stringify(f)}`, () => sculpt(f, cell, face));
function sculpt(f: Figure, cell: number, face: number): THREE.BufferGeometry {
  const w = f.broad;
  const bare = f.top === 'tee' || f.top === 'dress' || f.top === 'tank';
  const hair = (a: V, b: V, ra: number, rb = ra) => blob(a, b, ra, rb, PLAIN, f.hairColor, 0.25);
  const head: Blob[] = [
    blob([0.0, 1.47, 0], [0.018, 1.56, 0], 0.05, 0.05, SKIN),
    blob([0.012, 1.655, 0], [0.02, 1.64, 0], 0.092, 0.088, SKIN),
    blob([0.045, 1.585, 0], [0.035, 1.6, 0], 0.052, 0.06, SKIN),
    blob([0.112, 1.622, 0], [0.105, 1.645, 0], 0.013, 0.008, SKIN),
    ...[-1, 1].flatMap((s): Blob[] => [
      blob([0.01, 1.625, s * 0.088], [0.005, 1.65, s * 0.092], 0.014, 0.016, SKIN),
      blob([0.0985, 1.652, s * 0.035], [0.0985, 1.652, s * 0.034], 0.0065, 0.0065, PLAIN, '#17110d', 0.9),
    ]),
    blob([0.103, 1.583, -0.018], [0.103, 1.583, 0.018], 0.0085, 0.0085, PLAIN, '#8f4a40'),
  ];
  const ball = (x: number, y: number, r: number, color = f.hairColor, shine = 0.25) => blob([x, y, -0.004], [x, y, 0.004], r, r, PLAIN, color, shine);
  if (f.blank) for (let i = head.length - 1; i >= 0; i--) if (head[i].kind === PLAIN) head.splice(i, 1);
  if (f.glasses) for (const s of [-1, 1]) for (let i = 0; i < 6; i++) head.push(ball2(0.108, 1.652 + Math.sin(i) * 0.018, s * 0.036 + Math.cos(i) * 0.02));
  if (f.hair === 'bald') head.push();
  else if (f.hair === 'hardhat' || f.hair === 'helmet') {
    head.push(ball(-0.005, 1.7, 0.112, f.hairColor, 0.6));
    for (let i = 0; i < 12; i++) {
      const [c, z] = [Math.cos(i * 0.5236), Math.sin(i * 0.5236)];
      const out = f.hair === 'helmet' ? (c < 0 ? 0.165 : 0.135) : c > 0.3 ? 0.14 : 0.118;
      const [c2, z2] = [Math.cos((i + 1) * 0.5236), Math.sin((i + 1) * 0.5236)];
      head.push(blob([c * out, 1.695, z * out * 0.92], [c2 * out, 1.695, z2 * out * 0.92], 0.012, 0.012, PLAIN, f.hairColor, 0.6));
    }
    if (f.hair === 'helmet') head.push(blob([0.11, 1.74, 0], [0.09, 1.8, 0], 0.022, 0.014, PLAIN, '#d9b04a', 0.7), blob([0.09, 1.8, 0], [-0.1, 1.79, 0], 0.012, 0.012, PLAIN, f.hairColor, 0.5));
  } else if (f.hair === 'peaked') {
    head.push(ball(-0.005, 1.7, 0.098), blob([-0.02, 1.765, -0.05], [-0.02, 1.765, 0.05], 0.07, 0.07, PLAIN, f.hairColor, 0.2), blob([0.1, 1.715, -0.045], [0.1, 1.715, 0.045], 0.018, 0.018, PLAIN, '#0c0e12', 0.9), ball(0.095, 1.755, 0.016, '#d9b04a', 0.9));
  } else if (f.hair === 'toque') head.push(blob([-0.01, 1.71, 0], [-0.015, 1.84, 0], 0.095, 0.092, PLAIN, '#f7f6f2'), blob([-0.02, 1.87, -0.045], [-0.02, 1.87, 0.045], 0.085, 0.085, PLAIN, '#f7f6f2'));
  else if (f.hair === 'beanie') head.push(ball(-0.012, 1.7, 0.102, f.hairColor, 0), ball(-0.02, 1.74, 0.085, f.hairColor, 0), ball(-0.05, 1.67, 0.08, f.hairColor, 0));
  else if (f.hair === 'scarf') head.push(ball(-0.02, 1.695, 0.103, f.hairColor, 0), blob([-0.05, 1.64, 0], [-0.045, 1.5, 0], 0.085, 0.09, PLAIN, f.hairColor), ...[-1, 1].map((s) => blob([0.005, 1.66, s * 0.085], [0.03, 1.53, s * 0.05], 0.03, 0.045, PLAIN, f.hairColor)), blob([0.05, 1.5, -0.03], [0.05, 1.5, 0.03], 0.05, 0.05, PLAIN, f.hairColor));
  else if (f.hair === 'cap') head.push(hair([-0.005, 1.705, 0], [-0.005, 1.7, 0], 0.088), hair([0.09, 1.7, -0.03], [0.09, 1.7, 0.03], 0.02), hair([0.13, 1.695, -0.02], [0.13, 1.695, 0.02], 0.014));
  else {
    head.push(hair([-0.022, 1.69, 0], [-0.012, 1.7, 0], 0.094), hair([-0.045, 1.635, 0], [-0.04, 1.6, 0], 0.074, 0.06), hair([0.045, 1.728, -0.03], [0.045, 1.728, 0.03], 0.034));
    if (f.hair === 'long') for (const s of [-1, 1]) head.push(hair([-0.035, 1.66, s * 0.068], [-0.05, 1.45, s * 0.066], 0.042, 0.03), hair([-0.075, 1.6, 0], [-0.082, 1.42, 0], 0.055, 0.045));
    if (f.hair === 'bun') head.push(hair([-0.09, 1.745, 0], [-0.095, 1.745, 0], 0.044));
    if (f.hair === 'curly') for (let i = 0; i < 11; i++) head.push(hair([-0.02 + Math.cos(i * 2.4) * 0.062, 1.715 + Math.sin(i * 1.7) * 0.03, Math.sin(i * 2.4) * 0.072], [-0.02 + Math.cos(i * 2.4) * 0.062, 1.715 + Math.sin(i * 1.7) * 0.03, Math.sin(i * 2.4) * 0.072], 0.042));
  }

  const over = f.over === 'vest' ? '#f26a12' : '#ffffff';
  const long = f.top === 'coat' ? 0.76 : f.top === 'dress' ? 0.72 : 0.9;
  const puff = f.top === 'jacket' || f.top === 'coat' || f.top === 'hoodie' ? 0.012 : f.top === 'suit' ? 0.006 : 0;
  const torso: Blob[] = [
    blob([0, 1.4, -0.12 * w], [0, 1.4, 0.12 * w], 0.075 + puff, 0.075 + puff, COAT),
    blob([0, 1.27, -0.075 * w], [0, 1.27, 0.075 * w], 0.115 + puff, 0.115 + puff, COAT),
    blob([0, 1.1, -0.055 * w], [0, 1.1, 0.055 * w], 0.1 + puff, 0.1 + puff, COAT),
    blob([0, 0.97, -0.07], [0, 0.97, 0.07], 0.112 + puff, 0.112 + puff, COAT),
    blob([0, long, -0.075], [0, long, 0.075], long < 0.8 ? 0.135 : 0.108, long < 0.8 ? 0.135 : 0.108, COAT),
  ];
  if (long < 0.8) torso.push(blob([0, 0.8, -0.07], [0, 0.8, 0.07], 0.122, 0.122, COAT));
  else torso.push(blob([0, 0.86, -0.06], [0, 0.86, 0.06], 0.1, 0.1, LEGS));
  if (f.top === 'jacket') torso.push(blob([-0.03, 1.475, -0.04], [-0.03, 1.475, 0.04], 0.052, 0.052, COAT), blob([0.166, 1.38, 0], [0.172, 1.0, 0], 0.006, 0.006, PLAIN, '#d9d7d0', 0.5));
  if (f.top === 'hoodie') torso.push(blob([-0.1, 1.46, -0.05], [-0.1, 1.46, 0.05], 0.062, 0.062, COAT), blob([0.15, 1.05, -0.06], [0.15, 1.05, 0.06], 0.045, 0.045, COAT));
  if (f.top === 'suit') torso.push(blob([0.165, 1.42, 0], [0.18, 1.24, 0], 0.02, 0.042, PLAIN, '#f4f3ef'), blob([0.19, 1.4, 0], [0.205, 1.18, 0], 0.013, 0.017, PLAIN, '#7c2430', 0.3), ...[-1, 1].map((s) => blob([0.13, 1.45, s * 0.045], [0.19, 1.2, s * 0.028], 0.018, 0.012, COAT)));
  if (f.over === 'vest') {
    // Bright orange, with reflective bands.
    for (const [y, r] of [[1.36, 0.098], [1.26, 0.13], [1.14, 0.125], [1.02, 0.132]]) torso.push(blob([0, y, -0.095 * w], [0, y, 0.095 * w], r, r, PLAIN, over));
    for (const y of [1.2, 1.04]) torso.push(blob([0, y, -0.097 * w], [0, y, 0.097 * w], y > 1.1 ? 0.1325 : 0.1365, y > 1.1 ? 0.1325 : 0.1365, PLAIN, '#eef2c8', 0.9));
  }
  if (f.over === 'stripes') for (const y of [1.18, 0.93]) torso.push(blob([0, y, -0.08 * w], [0, y, 0.08 * w], y > 1 ? 0.133 : 0.137, y > 1 ? 0.133 : 0.137, PLAIN, '#e4e84a', 0.9));
  if (f.over === 'badge') torso.push(blob([0.185, 1.33, 0.07], [0.186, 1.325, 0.07], 0.014, 0.014, PLAIN, '#d9b04a', 1), blob([0, 0.955, -0.075], [0, 0.955, 0.075], 0.124, 0.124, PLAIN, '#101216', 0.4), blob([0, 0.94, 0.19], [0, 0.88, 0.2], 0.03, 0.03, PLAIN, '#15171b', 0.3), blob([-0.02, 1.43, -0.13], [0.03, 1.43, -0.13], 0.02, 0.018, PLAIN, '#15171b', 0.4));
  // Close together, so they read as one piece of cloth.
  if (f.over === 'apron') for (let y = 0.72; y < 1.33; y += 0.045) torso.push(blob([0.1 + (y - 0.72) * 0.055, y, -0.08], [0.1 + (y - 0.72) * 0.055, y, 0.08], 0.055, 0.055, PLAIN, '#f3f1ea'));
  if (f.legs === 'skirt') torso.push(blob([0, 0.86, -0.08], [0, 0.86, 0.08], 0.12, 0.12, LEGS), blob([0, 0.66, -0.09], [0, 0.66, 0.09], 0.15, 0.15, LEGS));
  if (f.bag) torso.push(...[-1, 1].map((s) => blob([-0.23, 1.35, s * 0.05], [-0.25, 1.08, s * 0.065], 0.09, 0.1, PLAIN, '#33383d')), blob([-0.33, 1.16, -0.03], [-0.33, 1.08, 0.03], 0.055, 0.055, PLAIN, '#2a2e32'));

  const limbs = [-1, 1].flatMap((s) => {
    const hip = s * 0.085;
    const shoulder = s * 0.185 * w;
    const bareLegs = f.top === 'dress' || !!f.legs;
    const kind = bareLegs ? SKIN : LEGS;
    const thick = bareLegs ? 0.86 : 1;
    const leg: Blob[] = [
      blob([0, 0.9, hip * 0.9], [0.012, 0.5, hip], 0.088 * thick, 0.06 * thick, kind),
      blob([0.012, 0.5, hip], [-0.012, 0.3, hip], 0.06 * thick, 0.056 * thick, kind),
      blob([-0.012, 0.3, hip], [-0.008, 0.1, hip], 0.056 * thick, 0.05 * thick * thick, kind),
      blob([-0.03, 0.048, hip], [0.1, 0.038, hip * 1.08], 0.043, 0.036, PLAIN, '#e6e3dc', 0.2),
      blob([-0.045, 0.018, hip], [0.13, 0.016, hip * 1.1], 0.03, 0.026, PLAIN, '#cfccc4', 0.1),
    ];
    const arm: Blob[] = [
      blob([0, 1.4, shoulder], [-0.02, 1.13, s * 0.225 * w], 0.058 + puff, 0.045 + puff, f.top === 'tank' ? SKIN : COAT),
      blob([-0.02, 1.13, s * 0.225 * w], [0.06, 0.93, s * 0.222 * w], 0.041 + puff, 0.034 + puff, bare ? SKIN : COAT),
      blob([0.066, 0.905, s * 0.22 * w], [0.09, 0.84, s * 0.212 * w], 0.03, 0.026, SKIN),
      blob([0.085, 0.86, s * 0.2 * w], [0.112, 0.82, s * 0.196 * w], 0.013, 0.01, SKIN),
    ];
    if (f.legs === 'shorts') leg.push(blob([0, 0.88, hip * 0.9], [0.01, 0.6, hip], 0.094, 0.082, LEGS));
    if (f.over === 'stripes') leg.push(blob([-0.012, 0.24, hip], [-0.012, 0.2, hip], 0.064, 0.064, PLAIN, '#e4e84a', 0.9));
    if (f.over === 'vest' || f.over === 'stripes') leg.push(blob([-0.02, 0.12, hip], [-0.02, 0.05, hip], 0.062, 0.052, PLAIN, '#6b4a2a', 0.2), blob([-0.03, 0.04, hip], [0.11, 0.036, hip * 1.08], 0.048, 0.042, PLAIN, '#6b4a2a', 0.2));
    if (f.cane && s > 0) arm.push(blob([0.1, 0.84, s * 0.2 * w], [0.16, 0.02, s * 0.22 * w], 0.013, 0.011, PLAIN, '#4d3322', 0.5));
    return [wrap(leg, cell, 0.011, 1, s, 0.9), wrap(arm, cell, 0.011, 1, -s * 0.75, 1.4)];
  });
  // Corners stay shared, so each is only worked out once.
  return mergeGeometries([wrap(head, face, 0.008, 1, 0, 0), wrap(torso, cell, 0.024, 0.72, 0, 0), ...limbs]);
}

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
  const w = f.broad;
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
      dress(new THREE.BoxGeometry(0.24, 0.07, 0.085).translate(0.035, 0.035, s * 0.088), PLAIN, '#d8d5cd', s, 0.9),
    );
  }
  return mergeGeometries(parts);
}
