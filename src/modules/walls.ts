import * as THREE from 'three';
import type { Features, Point } from '../geo/types.ts';
import { piece } from '../scene/shapes.ts';
import { drum, box, type Geo } from './landmarks.ts';

/** Tools for dressing a building's real outline in windows, columns and mouldings. */
const PI = Math.PI;
export const chance = (n: number) => {
  const x = Math.sin(n * 91.7) * 43758.5453;
  return x - Math.floor(x);
};
export const middle = (ring: Point[]): Point => [ring.reduce((s, p) => s + p[0], 0) / ring.length, ring.reduce((s, p) => s + p[1], 0) / ring.length];
export const area = (r: Point[]) => r.reduce((s, p, i) => s + p[0] * r[(i + 1) % r.length][1] - r[(i + 1) % r.length][0] * p[1], 0) / 2;
export const buildingOf = (f: Features, id: string) => f.buildings.find((b) => b.id.split('#')[0] === id);
export const ringOf = (f: Features, id: string) => buildingOf(f, id)?.rings;

/** Dresses each side of an outline. What `side` makes stands along x with z facing out, or in for a courtyard. Pauses after each. */
export function* sidesOf(ring: Point[], mid: Point, side: (length: number, i: number, at: Point, out: Point) => Geo[], inward = false): Generator<void, Geo[]> {
  const r = area(ring) > 0 === !inward ? ring : [...ring].reverse();
  const all: Geo[] = [];
  for (const [i, p] of r.entries()) {
    const q = r[(i + 1) % r.length];
    const len = Math.hypot(q[0] - p[0], q[1] - p[1]);
    if (len < 0.4) continue;
    const at: Point = [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2];
    for (const g of side(len, i, at, [(q[1] - p[1]) / len, (p[0] - q[0]) / len])) all.push(g.rotateY(Math.atan2(q[1] - p[1], q[0] - p[0])).translate(at[0] - mid[0], 0, mid[1] - at[1]));
    yield;
  }
  return all;
}
/** The same, all in one go. */
export function sides(...what: Parameters<typeof sidesOf>): Geo[] {
  const work = sidesOf(...what);
  for (;;) {
    const { done, value } = work.next();
    if (done) return value;
  }
}
/** Evenly spaced spots along a side. */
export const every = (length: number, gap: number, margin = 1.5) => {
  const n = Math.floor((length - margin * 2) / gap);
  return n < 1 ? [] : Array.from({ length: n }, (_, i) => (i - (n - 1) / 2) * ((length - margin * 2) / n));
};
/** A round-topped opening, dark inside. */
export function arch(w: number, h: number, x: number, y: number, z: number, color: string, rim: string, glow?: string): Geo[] {
  const s = new THREE.Shape();
  s.moveTo(-w / 2, 0).lineTo(w / 2, 0).lineTo(w / 2, h - w / 2).absarc(0, h - w / 2, w / 2, 0, PI, false).lineTo(-w / 2, 0);
  return [piece(new THREE.ShapeGeometry(s, 8).translate(x, y, z + 0.04), { color, shine: 0.1, glow }), piece(new THREE.TorusGeometry(w / 2 + 0.14, 0.16, 4, 10, PI).translate(x, y + h - w / 2, z), { color: rim })];
}
/** A solid from an outline, courtyards and all. */
export function mass(rings: Point[][], mid: Point, low: number, high: number, color: string, grow = 0): Geo {
  const c = middle(rings[0]);
  const path = (r: Point[], by: number) => r.map((p) => {
    const d = Math.hypot(p[0] - c[0], p[1] - c[1]) || 1;
    return new THREE.Vector2(p[0] - mid[0] + ((p[0] - c[0]) / d) * by, p[1] - mid[1] + ((p[1] - c[1]) / d) * by);
  });
  const s = new THREE.Shape(path(rings[0], grow));
  for (const r of rings.slice(1)) s.holes.push(new THREE.Path(path(r, -grow)));
  return piece(new THREE.ExtrudeGeometry(s, { depth: high - low, bevelEnabled: false }).rotateX(-PI / 2).translate(0, low, 0), { color });
}

const LIT = ['#8a6632', '#6f5230', '#a47a40', '#5c4a36'];
/** One window: glass a little back from the wall, a frame, a crossbar and a sill. About half are lit after dark. */
export function pane(w: number, h: number, x: number, y: number, z: number, frame: string, seed: number, glass = '#2c3840'): Geo[] {
  return [
    piece(new THREE.PlaneGeometry(w, h).translate(x, y + h / 2, z + 0.03), { color: glass, shine: 0.75, glow: chance(seed) > 0.52 ? LIT[Math.floor(chance(seed + 7) * LIT.length)] : undefined }),
    box(w + 0.24, 0.14, 0.26, x, y - 0.04, z + 0.1, frame), box(w + 0.16, 0.14, 0.16, x, y + h + 0.05, z + 0.06, frame), box(w, 0.07, 0.08, x, y + h * 0.52, z + 0.05, frame),
  ];
}
/** A fluted-looking column with a base and a leafy capital. */
export function pillar(h: number, r: number, x: number, y: number, z: number, color: string, sides_ = 12): Geo[] {
  return [
    box(r * 2.9, r * 0.7, r * 2.9, x, y + r * 0.35, z, color),
    piece(new THREE.CylinderGeometry(r * 0.86, r, h - r * 2.6, sides_, 1, true).translate(x, y + h / 2 - r * 0.3, z), { color }),
    piece(new THREE.CylinderGeometry(r * 1.45, r * 0.9, r * 1.6, 8).translate(x, y + h - r * 1.1, z), { color }),
    box(r * 3, r * 0.4, r * 3, x, y + h - r * 0.2, z, color),
  ];
}
/** A stone railing. */
export const balusters = (length: number, y: number, z: number, color: string): Geo[] => [
  box(length, 0.16, 0.34, 0, y + 0.98, z, color), box(length, 0.16, 0.34, 0, y + 0.1, z, color),
  ...every(length, 0.55, 0.2).map((x) => piece(new THREE.CylinderGeometry(0.09, 0.13, 0.75, 5).translate(x, y + 0.55, z), { color })),
];
/** A flag on a pole, streaming the way the west wind blows. */
export function flag(h: number, x: number, y: number, z: number, bands: string[], size = 2.6): Geo[] {
  const g: Geo[] = [piece(new THREE.CylinderGeometry(0.05, 0.08, h, 6).translate(x, y + h / 2, z), { color: '#d9dcdc', shine: 0.6 }), piece(new THREE.SphereGeometry(0.13, 8, 6).translate(x, y + h, z), { color: '#d8b04a', shine: 0.7 })];
  bands.forEach((color, i) => {
    const tall = (size * 0.62) / bands.length;
    const cloth = new THREE.BoxGeometry(size, tall, 0.03, 8, 1, 1);
    const p = cloth.getAttribute('position');
    for (let k = 0; k < p.count; k++) p.setZ(k, p.getZ(k) + Math.sin((p.getX(k) + size / 2) * 2.6) * 0.1 * (p.getX(k) / size + 0.5));
    cloth.computeVertexNormals();
    g.push(piece(cloth.translate(x + size / 2 + 0.06, y + h - 0.25 - tall * (i + 0.5), z), { color }));
  });
  return g;
}

/** A Canary Island date palm, in a planter or straight out of the ground. */
export function palm(k: number, planter = true): Geo[] {
  const g: Geo[] = [...(planter ? [box(3.4, 0.7, 3.4, 0, 0.35, 0, '#b9b5ab')] : []), drum(0.5, 0.42, 9.4, 0, 5, 0, '#7d6a50', 10), piece(new THREE.SphereGeometry(0.85, 10, 8).scale(1, 0.8, 1).translate(0, 9.8, 0), { color: '#8a6d3c' })];
  for (let i = 0; i < 34; i++) {
    const [a, lift] = [i * 2.4 + k, 0.9 - (i / 34) * 1.5];
    const path = new THREE.QuadraticBezierCurve3(new THREE.Vector3(0, 10.2, 0), new THREE.Vector3(Math.cos(a) * 2, 10.6 + lift * 2.4, Math.sin(a) * 2), new THREE.Vector3(Math.cos(a) * 4, 9.4 + lift * 1.9, Math.sin(a) * 4));
    const pts = path.getPoints(6);
    const pos: number[] = [];
    for (let j = 1; j < pts.length; j++) {
      const [p, q] = [pts[j - 1], pts[j]];
      const w = 0.42 * Math.sin((j / 6.6) * Math.PI) + 0.08;
      const [sx, sz] = [-Math.sin(a) * w, Math.cos(a) * w];
      const quad = [[p.x - sx, p.y - 0.1, p.z - sz], [p.x, p.y, p.z], [q.x, q.y, q.z], [q.x - sx, q.y - 0.1, q.z - sz], [p.x + sx, p.y - 0.1, p.z + sz], [q.x + sx, q.y - 0.1, q.z + sz]];
      for (const o of [[0, 1, 2], [0, 2, 3], [1, 4, 5], [1, 5, 2]]) for (const side of [o, [...o].reverse()]) for (const v of side) pos.push(...quad[v]);
    }
    const leaf = new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    leaf.computeVertexNormals();
    g.push(piece(leaf, { color: ['#4d6b34', '#5b7a3c', '#415c2e'][i % 3] }));
  }
  return g;
}
