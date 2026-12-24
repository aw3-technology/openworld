import * as THREE from 'three';
import { merge } from '../scene/shapes.ts';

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
  const [bx, by, bz] = [o.b[0] - o.a[0], o.b[1] - o.a[1], o.b[2] - o.a[2]];
  const [px, py, pz] = [x - o.a[0], y - o.a[1], z - o.a[2]];
  const t = Math.max(0, Math.min(1, (px * bx + py * by + pz * bz) / (bx * bx + by * by + bz * bz || 1)));
  return Math.hypot(px - bx * t, py - by * t, pz - bz * t) - (o.ra + (o.rb - o.ra) * t);
}

/** Wraps a mesh round the blobs (surface nets). `flat` squashes front to back. */
export function skin(blobs: Blob[], cell: number, melt: number, flat = 1, swing = 0, hinge = 0): THREE.BufferGeometry {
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
  for (let k = 0; k < n[2]; k++) for (let j = 0; j < n[1]; j++) for (let i = 0; i < n[0]; i++) value[id(i, j, k)] = field(at(i, 0), at(j, 1), at(k, 2));

  const vertex = new Int32Array(value.length).fill(-1);
  const points: V[] = [];
  const EDGES = [[0, 1], [0, 2], [0, 4], [1, 3], [1, 5], [2, 3], [2, 6], [3, 7], [4, 5], [4, 6], [5, 7], [6, 7]];
  for (let k = 0; k < n[2] - 1; k++) {
    for (let j = 0; j < n[1] - 1; j++) {
      for (let i = 0; i < n[0] - 1; i++) {
        const v = [0, 1, 2, 3, 4, 5, 6, 7].map((q) => value[id(i + (q & 1), j + ((q >> 1) & 1), k + (q >> 2))]);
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

export interface Figure {
  hair: 'short' | 'long' | 'bun' | 'cap' | 'curly';
  top: 'jacket' | 'coat' | 'tee' | 'dress';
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
];

export function figureGeometry(f: Figure, cell: number): THREE.BufferGeometry {
  const w = f.broad;
  const bare = f.top === 'tee' || f.top === 'dress';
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
  if (f.hair === 'cap') head.push(hair([-0.005, 1.705, 0], [-0.005, 1.7, 0], 0.088), hair([0.09, 1.7, -0.03], [0.09, 1.7, 0.03], 0.02), hair([0.13, 1.695, -0.02], [0.13, 1.695, 0.02], 0.014));
  else {
    head.push(hair([-0.022, 1.69, 0], [-0.012, 1.7, 0], 0.094), hair([-0.045, 1.635, 0], [-0.04, 1.6, 0], 0.074, 0.06), hair([0.045, 1.728, -0.03], [0.045, 1.728, 0.03], 0.034));
    if (f.hair === 'long') for (const s of [-1, 1]) head.push(hair([-0.035, 1.66, s * 0.068], [-0.05, 1.45, s * 0.066], 0.042, 0.03), hair([-0.075, 1.6, 0], [-0.082, 1.42, 0], 0.055, 0.045));
    if (f.hair === 'bun') head.push(hair([-0.09, 1.745, 0], [-0.095, 1.745, 0], 0.044));
    if (f.hair === 'curly') for (let i = 0; i < 11; i++) head.push(hair([-0.02 + Math.cos(i * 2.4) * 0.062, 1.715 + Math.sin(i * 1.7) * 0.03, Math.sin(i * 2.4) * 0.072], [-0.02 + Math.cos(i * 2.4) * 0.062, 1.715 + Math.sin(i * 1.7) * 0.03, Math.sin(i * 2.4) * 0.072], 0.042));
  }

  const long = f.top === 'coat' ? 0.76 : f.top === 'dress' ? 0.72 : 0.9;
  const puff = f.top === 'jacket' || f.top === 'coat' ? 0.012 : 0;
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
  if (f.bag) torso.push(...[-1, 1].map((s) => blob([-0.23, 1.35, s * 0.05], [-0.25, 1.08, s * 0.065], 0.09, 0.1, PLAIN, '#33383d')), blob([-0.33, 1.16, -0.03], [-0.33, 1.08, 0.03], 0.055, 0.055, PLAIN, '#2a2e32'));

  const limbs = [-1, 1].flatMap((s) => {
    const hip = s * 0.085;
    const shoulder = s * 0.185 * w;
    const kind = f.top === 'dress' ? SKIN : LEGS;
    const thick = f.top === 'dress' ? 0.86 : 1;
    const leg: Blob[] = [
      blob([0, 0.9, hip * 0.9], [0.012, 0.5, hip], 0.088 * thick, 0.06 * thick, kind),
      blob([0.012, 0.5, hip], [-0.012, 0.3, hip], 0.06 * thick, 0.056 * thick, kind),
      blob([-0.012, 0.3, hip], [-0.008, 0.1, hip], 0.056 * thick, 0.05 * thick * thick, kind),
      blob([-0.03, 0.048, hip], [0.1, 0.038, hip * 1.08], 0.043, 0.036, PLAIN, '#e6e3dc', 0.2),
      blob([-0.045, 0.018, hip], [0.13, 0.016, hip * 1.1], 0.03, 0.026, PLAIN, '#cfccc4', 0.1),
    ];
    const arm: Blob[] = [
      blob([0, 1.4, shoulder], [-0.02, 1.13, s * 0.225 * w], 0.058 + puff, 0.045 + puff, COAT),
      blob([-0.02, 1.13, s * 0.225 * w], [0.06, 0.93, s * 0.222 * w], 0.041 + puff, 0.034 + puff, bare ? SKIN : COAT),
      blob([0.066, 0.905, s * 0.22 * w], [0.09, 0.84, s * 0.212 * w], 0.03, 0.026, SKIN),
      blob([0.085, 0.86, s * 0.2 * w], [0.112, 0.82, s * 0.196 * w], 0.013, 0.01, SKIN),
    ];
    return [skin(leg, cell, 0.011, 1, s, 0.9), skin(arm, cell, 0.011, 1, -s * 0.75, 1.4)];
  });
  return merge([skin(head, Math.min(cell, cell * 0.72), 0.008), skin(torso, cell, 0.024, 0.72), ...limbs]);
}
