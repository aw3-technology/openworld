import * as THREE from 'three';
import { merge, piece } from '../scene/shapes.ts';
import { loft } from './vehicles.ts';

/** Boats and aircraft. Everything faces +x. Boats float with the waterline at y = 0. */
export interface Spinner {
  shape: THREE.BufferGeometry;
  at: [number, number, number];
  axis: 'x' | 'y' | 'z';
  /** Turns a second. */
  rate: number;
}
const box = (l: number, h: number, w: number, x: number, y: number, z = 0) => new THREE.BoxGeometry(l, h, w).translate(x, y, z);
const rod = (a: [number, number, number], b: [number, number, number], r: number) => {
  const [p, q] = [new THREE.Vector3(...a), new THREE.Vector3(...b)];
  const d = q.clone().sub(p);
  return new THREE.CylinderGeometry(r, r, d.length(), 8).applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize())).translate(...p.add(q).multiplyScalar(0.5).toArray());
};
const PAINT = { color: '#ffffff', coat: true, shine: 0.88 };
const WHITE = { color: '#f3f4f3', shine: 0.85 };
const GLASS = { color: '#12181d', shine: 1 };
const LIT = { color: '#141a1f', glow: '#ffdf9e', shine: 1 };
const TEAK = { color: '#a77a4c', shine: 0.25 };
const STEEL = { color: '#c3c8cb', shine: 0.9 };
const DARK = { color: '#1c1f22', shine: 0.4 };

/** A hull with a fine bow and a square stern. */
function hull(length: number, beam: number, draft: number, side: number, rise = side * 0.4) {
  const at = (t: number) => (t - 0.5) * length;
  return loft([[0, 0.8, 0], [0.12, 0.92, 0], [0.4, 1, 0], [0.62, 0.94, 0.12], [0.78, 0.74, 0.35], [0.9, 0.42, 0.68], [0.97, 0.16, 0.9], [1, 0.03, 1]].map(([t, w, u]) => [at(t), (w * beam) / 2, -draft * (1 - u * 0.85), side + rise * u, 2.8]), 24);
}
const deck = (length: number, beam: number, y: number, look = TEAK) => piece(loft([[-length / 2 + 0.05, beam * 0.38, y, y + 0.05, 6], [-length * 0.1, beam * 0.47, y, y + 0.05, 6], [length * 0.14, beam * 0.43, y, y + 0.05, 6], [length * 0.32, beam * 0.28, y, y + 0.05, 4], [length * 0.44, beam * 0.09, y, y + 0.05, 3]], 16), look);
const cabin = (from: number, to: number, half: number, low: number, high: number) => loft([[from, half * 0.94, low, high, 7], [from + 0.3, half, low, high, 8], [to - (high - low) * 0.9, half, low, high, 7], [to, half * 0.72, low, low + (high - low) * 0.2, 5]], 20);

export const speedboat = () => merge([
  piece(hull(6.8, 2.3, 0.4, 0.62), PAINT), deck(6.6, 2.2, 0.62, WHITE),
  piece(box(3.0, 0.3, 1.5, -1.3, 0.72), DARK), piece(loft([[0.7, 0.88, 0.68, 0.72, 5], [0.35, 0.86, 0.7, 1.12, 5], [0.28, 0.84, 0.7, 1.14, 5]], 16), GLASS),
  ...[0.35, -0.35].map((z) => piece(box(0.5, 0.5, 0.55, -0.6, 1.0, z * 1.3), { color: '#e8e2d5' })), piece(box(0.55, 0.45, 1.7, -2.3, 0.98), { color: '#e8e2d5' }),
  piece(box(0.6, 0.8, 0.5, -3.55, 0.65), DARK), piece(box(0.25, 0.7, 0.16, -3.6, -0.1), DARK),
]);
export const jetski = () => merge([
  piece(hull(3.1, 1.15, 0.28, 0.36, 0.3), PAINT), piece(loft([[-1.3, 0.3, 0.3, 0.72, 4], [-0.2, 0.28, 0.3, 0.86, 4], [0.5, 0.36, 0.3, 0.95, 4], [1.3, 0.1, 0.36, 0.5, 3]], 16), DARK),
  piece(rod([0.4, 0.9, 0], [0.22, 1.12, 0], 0.04), DARK), piece(rod([0.2, 1.12, -0.38], [0.2, 1.12, 0.38], 0.025), DARK),
]);
export const kayak = () => merge([
  piece(loft([[-2.4, 0.03, 0.12, 0.28, 2.4], [-1.5, 0.24, -0.08, 0.26, 2.6], [0, 0.33, -0.12, 0.25, 2.8], [1.5, 0.23, -0.08, 0.27, 2.6], [2.4, 0.03, 0.14, 0.32, 2.4]], 18), PAINT),
  piece(new THREE.TorusGeometry(0.3, 0.03, 6, 22).rotateX(Math.PI / 2).scale(1.4, 1, 0.85).translate(-0.15, 0.27, 0), DARK),
  piece(rod([0.28, 0.72, -1.05], [0.28, 0.6, 1.05], 0.018), DARK), ...[-1, 1].map((s) => piece(box(0.17, 0.02, 0.42, 0.28, 0.66 - s * 0.07, s * 1.15), { color: '#f0f0ec', shine: 0.5 })),
]);

/** Cloth bellied out by the wind, seen from both sides. */
function sail(corners: [THREE.Vector3, THREE.Vector3, THREE.Vector3], belly: number) {
  const n = 9;
  const [tack, head, clew] = corners;
  const point = (u: number, v: number) => {
    const p = tack.clone().lerp(head, u).lerp(clew.clone().lerp(head, u), v);
    p.z += Math.sin(v * Math.PI) * Math.sin(Math.min(1, u * 1.15) * Math.PI * 0.86 + 0.32) * belly;
    return p;
  };
  const pos: number[] = [];
  for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) {
    const [a, b, c, d] = [point(i / n, j / n), point((i + 1) / n, j / n), point((i + 1) / n, (j + 1) / n), point(i / n, (j + 1) / n)];
    pos.push(...[a, b, c, a, c, d, c, b, a, d, c, a].flatMap((p) => p.toArray()));
  }
  const g = new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.computeVertexNormals();
  return g;
}
const V = (x: number, y: number, z = 0) => new THREE.Vector3(x, y, z);
export const sailboat = () => merge([
  piece(hull(10.4, 3.2, 0.7, 0.85, 0.35), PAINT), deck(10.2, 3.1, 0.88), piece(cabin(-1.2, 2.4, 0.95, 0.9, 1.4), WHITE), piece(box(2.2, 0.16, 1.93, 0.2, 1.17), GLASS),
  piece(rod([0.9, 0.9, 0], [0.9, 13.6, 0], 0.075), STEEL), piece(rod([0.9, 1.95, 0], [-3.7, 1.85, 0.5], 0.06), STEEL),
  piece(sail([V(0.75, 2.1), V(0.8, 13.3), V(-3.6, 2.0, 0.48)], 0.75), { color: '#faf8f1', shine: 0.05 }), piece(sail([V(4.9, 1.3), V(1.05, 12), V(0.5, 1.7, 0.75)], 0.85), { color: '#faf8f1', shine: 0.05 }),
  ...[[4.95, 1.2, 0], [-5, 1, 0], [0.7, 0.9, 1.5], [0.7, 0.9, -1.5]].map((p) => piece(rod(p as [number, number, number], [0.9, 13.5, 0], 0.012), STEEL)),
  piece(new THREE.TorusGeometry(0.45, 0.025, 6, 22).rotateY(Math.PI / 2).translate(-3.4, 1.55, 0), STEEL), piece(box(0.5, 1.5, 0.08, -5.0, -0.2), DARK), piece(box(1.6, 1.6, 0.14, 0.2, -1.2), DARK),
]);
export const yacht = () => merge([
  piece(hull(27, 6.4, 1.3, 2.2, 0.9), PAINT), deck(26.6, 6.2, 2.25),
  piece(box(10.5, 0.34, 6.36, -1.5, 1.35), LIT),
  piece(cabin(-8.2, 6.6, 2.5, 2.25, 4.5), WHITE), piece(cabin(-7.4, 6.2, 2.56, 3.0, 4.0), LIT),
  piece(cabin(-6.4, 3.0, 2.1, 4.5, 6.4), WHITE), piece(cabin(-5.4, 2.7, 2.16, 5.1, 6.0), LIT),
  piece(box(7.4, 0.13, 4.4, -2.2, 7.9), WHITE), ...[-1, 1].flatMap((s) => [piece(rod([-5.4, 6.4, s * 1.9], [-4.6, 7.9, s * 1.9], 0.09), WHITE), piece(rod([1.2, 6.4, s * 1.9], [0.4, 7.9, s * 1.9], 0.09), WHITE)]),
  piece(rod([-3.2, 7.9, 0], [-3.7, 10.2, 0], 0.09), WHITE), piece(new THREE.SphereGeometry(0.42, 14, 10).translate(-2.0, 8.4, 0), WHITE),
  ...[-1, 1].flatMap((s) => [piece(rod([4, 3.45, s * 2.5], [11.6, 3.95, s * 0.9], 0.03), STEEL), piece(rod([-12.8, 3.2, s * 2.5], [-8, 3.2, s * 2.6], 0.03), STEEL)]),
  piece(box(3, 0.3, 5.2, -14.4, 0.55), TEAK), piece(box(2.6, 0.45, 4, -11, 2.55), { color: '#e8e2d5' }),
]);
export function cargoShip() {
  const parts = [piece(hull(170, 27, 7, 9.5, 3), { color: '#ffffff', coat: true, shine: 0.3 }), piece(box(150, 0.3, 24, -6, 9.5), { color: '#6d3b32' }), piece(box(12, 20, 23, -66, 19), { color: '#eceae4' }), piece(box(12.2, 1.2, 25, -66, 27), LIT), piece(box(6, 8, 6, -76, 25), { color: '#2b3e58' })];
  const colors = ['#a8423a', '#2f5f8f', '#c98a35', '#4b7a55', '#b8bcbf', '#7a4a6b', '#d9d5ca'];
  for (let i = 0; i < 10; i++) for (let k = 0; k < 9; k++) {
    const stack = 2 + ((i * 7 + k * 3) % 4);
    for (let h = 0; h < stack; h++) parts.push(piece(box(12, 2.45, 2.4, 61 - i * 12.6, 11 + h * 2.55, (k - 4) * 2.55), { color: colors[(i * 5 + k * 3 + h * 11) % colors.length] }));
  }
  return merge(parts);
}

/** A wing or fin: half as long as `span`, from the body out along +z. */
function wing(span: number, root: number, tip: number, thick: number, sweep = 0, lift = 0) {
  const g = loft([[0, root / 2, -thick / 2, thick / 2, 2.4], [span * 0.94, tip / 2, -thick / 5, thick / 5, 2.4], [span, tip * 0.36, -thick / 14, thick / 14, 2.4]], 16).rotateY(-Math.PI / 2);
  const p = g.getAttribute('position');
  for (let i = 0; i < p.count; i++) p.setXYZ(i, p.getX(i) - (p.getZ(i) / span) * sweep, p.getY(i) + (p.getZ(i) / span) * lift, p.getZ(i));
  return g;
}
const mirrored = (g: THREE.BufferGeometry) => {
  const m = g.clone().scale(1, 1, -1);
  const flat = m.index ? m.toNonIndexed() : m;
  for (const a of ['position', 'normal']) {
    const p = flat.getAttribute(a);
    for (let i = 0; i < p.count; i += 3) {
      const [x, y, z] = [p.getX(i), p.getY(i), p.getZ(i)];
      p.setXYZ(i, p.getX(i + 1), p.getY(i + 1), p.getZ(i + 1));
      p.setXYZ(i + 1, x, y, z);
    }
  }
  return flat;
};
const pair = (g: THREE.BufferGeometry, x: number, y: number, z: number, look: Parameters<typeof piece>[1]) => [piece(g.clone().translate(x, y, z), look), piece(mirrored(g.clone().translate(x, y, z)), look)];
const blades = (count: number, length: number, width: number, axis: 'x' | 'y') => merge(Array.from({ length: count }, (_, k) => {
  const g = new THREE.BoxGeometry(length, 0.03, width).translate(length / 2, 0, 0).rotateX(0.12).rotateY((k / count) * Math.PI * 2);
  return piece(axis === 'x' ? g.rotateZ(Math.PI / 2) : g, { color: '#26292c', shine: 0.5 });
}));

export const helicopter = () => merge([
  piece(loft([[2.6, 0.12, 0.95, 1.2, 2.4], [2.2, 0.62, 0.6, 1.62, 2.6], [1.3, 0.92, 0.45, 2.2, 2.8], [0, 0.98, 0.45, 2.36, 3], [-1.2, 0.8, 0.62, 2.3, 2.8], [-2.2, 0.32, 1.3, 2.0, 2.4], [-6.4, 0.13, 1.72, 1.98, 2.2]], 24), PAINT),
  piece(loft([[2.52, 0.4, 1.08, 1.4, 2.5], [2.18, 0.66, 1.05, 1.68, 2.6], [1.3, 0.945, 1.15, 2.22, 2.8], [0.9, 0.965, 1.2, 2.2, 2.8]], 24), GLASS),
  ...[-1, 1].flatMap((s) => [piece(box(0.95, 0.72, 0.03, -0.1, 1.72, s * 0.97), GLASS), piece(rod([1.7, 0.08, s * 1.05], [-1.6, 0.08, s * 1.05], 0.05), DARK), piece(rod([1.0, 0.6, s * 0.7], [1.0, 0.08, s * 1.05], 0.035), DARK), piece(rod([-0.8, 0.7, s * 0.7], [-0.8, 0.08, s * 1.05], 0.035), DARK)]),
  piece(box(1.6, 0.35, 0.8, -0.3, 2.45), DARK), piece(rod([-0.1, 2.4, 0], [-0.1, 2.95, 0], 0.07), STEEL),
  ...pair(wing(0.95, 0.5, 0.35, 0.06), -5.2, 1.85, 0.1, PAINT), piece(wing(1.25, 0.75, 0.4, 0.08, 0.6).rotateX(-Math.PI / 2).translate(-6.2, 1.85, 0), PAINT),
  piece(box(0.1, 0.1, 0.1, 2.5, 0.85), { color: '#f6f4ec', glow: '#fff1d2' }), piece(box(0.08, 0.08, 0.08, -6.5, 2.0), { color: '#8a1713', glow: '#ff2413' }),
]);
export const helicopterSpin = (): Spinner[] => [{ shape: blades(4, 4.9, 0.2, 'y'), at: [-0.1, 2.98, 0], axis: 'y', rate: 5 }, { shape: blades(3, 0.75, 0.12, 'y').rotateX(Math.PI / 2), at: [-6.35, 1.95, 0.22], axis: 'z', rate: 9 }];

/** A high-wing plane on floats, so it can come down anywhere on the bay. */
export const seaplane = () => merge([
  piece(loft([[3.0, 0.3, 1.75, 2.35, 2.6], [2.5, 0.52, 1.5, 2.6, 3], [1.4, 0.6, 1.42, 2.72, 3.6], [0.7, 0.62, 1.4, 3.0, 4], [-0.9, 0.6, 1.42, 3.0, 4], [-1.8, 0.45, 1.6, 2.75, 3], [-5.4, 0.1, 2.25, 2.55, 2.4]], 24), PAINT),
  piece(loft([[1.42, 0.5, 2.68, 2.76, 4], [0.72, 0.635, 2.35, 2.98, 4], [-1.0, 0.615, 2.35, 2.95, 4]], 20), GLASS),
  ...pair(wing(5.9, 1.65, 1.25, 0.24, 0.1, 0.15), 0.2, 3.05, 0, WHITE), ...pair(wing(1.9, 1.0, 0.7, 0.1, 0.2), -4.9, 2.4, 0, WHITE), piece(wing(1.55, 1.2, 0.6, 0.12, 0.7).rotateX(-Math.PI / 2).translate(-4.8, 2.4, 0), PAINT),
  ...[-1, 1].flatMap((s) => [
    piece(loft([[3.1, 0.06, 0.25, 0.42, 2.4], [2.4, 0.3, -0.2, 0.42, 2.6], [0, 0.34, -0.25, 0.42, 3], [-2.6, 0.14, 0.08, 0.38, 2.6]], 16).translate(0, 0, s * 1.25), WHITE),
    piece(rod([1.3, 0.4, s * 1.25], [1.2, 1.55, s * 0.45], 0.05), STEEL), piece(rod([-1.1, 0.4, s * 1.25], [-0.6, 1.55, s * 0.45], 0.05), STEEL), piece(rod([0.3, 1.5, s * 0.6], [0.3, 3.05, s * 3], 0.045), STEEL),
  ]),
  ...[-1, 1].map((s) => piece(box(0.1, 0.08, 0.1, 0.2, 3.2, s * 5.9), s > 0 ? { color: '#127a3a', glow: '#20ff70' } : { color: '#8a1713', glow: '#ff2413' })),
]);
export const seaplaneSpin = (): Spinner[] => [{ shape: blades(3, 1.05, 0.16, 'x'), at: [3.1, 2.05, 0], axis: 'x', rate: 14 }];

export const airliner = () => merge([
  piece(loft([[19, 0.15, 2.7, 3.0, 2.2], [18.1, 0.95, 2.1, 3.8, 2.2], [15.6, 1.75, 1.45, 4.85, 2.1], [12, 1.97, 1.2, 5.2, 2], [-9, 1.97, 1.2, 5.2, 2], [-15, 1.2, 2.4, 5.1, 2], [-19.4, 0.25, 4.2, 4.9, 2]], 28), WHITE),
  piece(loft([[17.6, 1.1, 3.5, 4.05, 2.4], [16.6, 1.52, 3.65, 4.55, 2.4], [16.2, 1.6, 3.8, 4.55, 2.4]], 16), GLASS),
  ...[-1, 1].map((s) => piece(box(25, 0.32, 0.03, 1.5, 3.75, s * 1.965), LIT)), piece(loft([[14, 1.93, 1.18, 2.4, 2.4], [-10, 1.98, 1.18, 2.4, 2.4]], 20), PAINT),
  ...pair(wing(17, 6.4, 1.7, 0.72, 7.6, 1.5), 2, 1.9, 0.9, { color: '#d5d9dc', shine: 0.8 }), ...pair(wing(6.2, 3.3, 1.3, 0.3, 2.8, 0.4), -16.6, 4.5, 0.3, { color: '#d5d9dc', shine: 0.8 }),
  piece(wing(6.3, 5.2, 2.0, 0.4, 4.4).rotateX(-Math.PI / 2).translate(-15.6, 4.9, 0), PAINT),
  ...[-1, 1].flatMap((s) => [piece(loft([[4.6, 0.95, 0.0, 1.9, 2], [3.4, 1.08, -0.13, 2.03, 2], [0.4, 0.7, 0.25, 1.65, 2]], 20).translate(0, 0, s * 5.7), PAINT), piece(new THREE.CircleGeometry(0.85, 20).rotateY(Math.PI / 2).translate(4.62, 0.95, s * 5.7), DARK), piece(box(0.2, 0.15, 0.2, -5.6, 3.4, s * 17.8), s > 0 ? { color: '#127a3a', glow: '#20ff70' } : { color: '#8a1713', glow: '#ff2413' })]),
]);
/** A twin-engine fighter. The wheels are apart, so they can fold away. */
export const jet = () => merge([
  piece(loft([[8.4, 0.03, 1.52, 1.6, 2], [7.4, 0.27, 1.3, 1.82, 2], [5.8, 0.52, 1.08, 2.1, 2.1], [3.6, 0.68, 0.98, 2.3, 2.3], [1, 0.8, 0.95, 2.36, 2.5], [-3, 0.9, 1.0, 2.2, 2.6], [-6.4, 0.7, 1.15, 1.95, 2.6], [-7.3, 0.3, 1.35, 1.75, 2.4]], 28), PAINT),
  piece(loft([[5.5, 0.1, 2.0, 2.1, 2.2], [4.7, 0.4, 1.95, 2.62, 2.2], [3.6, 0.48, 2.0, 2.92, 2.2], [2.3, 0.42, 2.05, 2.78, 2.2], [0.9, 0.12, 2.2, 2.4, 2.2]], 22), GLASS),
  ...[-1, 1].flatMap((s) => [
    piece(loft([[2.5, 0.42, 0.95, 1.98, 5], [1, 0.48, 0.92, 2.0, 5], [-4, 0.52, 0.98, 2.02, 3.4], [-6.9, 0.5, 1.08, 2.04, 2]], 22).translate(0, 0, s * 1.02), PAINT),
    piece(box(0.04, 0.84, 0.66, 2.5, 1.46, s * 1.02), DARK),
    piece(loft([[-6.6, 0.44, 1.12, 2.0, 2], [-7.9, 0.39, 1.17, 1.95, 2]], 22).translate(0, 0, s * 1.02), { color: '#4b4744', shine: 0.7 }),
  ]),
  ...pair(wing(4.1, 5.9, 1.5, 0.24, 3.5), -1.5, 1.62, 1.3, PAINT), ...pair(wing(2.4, 2.5, 1.0, 0.14, 1.8), -6.1, 1.5, 1.35, PAINT),
  ...pair(wing(2.7, 2.7, 1.1, 0.16, 1.7).rotateX(0.28 - Math.PI / 2), -5.2, 1.9, 1.15, PAINT),
  ...[-1, 1].map((s) => piece(box(0.35, 0.09, 0.09, -4.9, 1.62, s * 5.38), s > 0 ? { color: '#127a3a', glow: '#20ff70' } : { color: '#8a1713', glow: '#ff2413' })),
]);
const undercarriage = (nose: number, back: number, apart: number) => merge([[nose, 0], [back, apart], [back, -apart]].flatMap(([x, z]) => [
  piece(rod([x, 1.2, z], [x, 0.34, z], 0.07), STEEL), piece(new THREE.CylinderGeometry(0.34, 0.34, 0.22, 18).rotateX(Math.PI / 2).translate(x, 0.34, z), DARK),
]));
export const jetWheels = () => undercarriage(4.6, -2.2, 1.15);

/** A business jet, with its engines by the tail. */
export const privateJet = () => merge([
  piece(loft([[9.4, 0.05, 1.5, 1.62, 2], [8.7, 0.45, 1.18, 2.02, 2], [7.4, 0.86, 0.94, 2.62, 2], [5.6, 1.1, 0.85, 3.05, 2], [-3.4, 1.1, 0.85, 3.05, 2], [-6.4, 0.78, 1.4, 3.0, 2], [-9.2, 0.15, 2.35, 2.75, 2]], 30), WHITE),
  piece(loft([[7.75, 0.4, 2.05, 2.42, 2.4], [7.1, 0.86, 2.02, 2.76, 2.4], [6.3, 0.97, 2.14, 2.9, 2.4]], 20), GLASS),
  ...[-1, 1].flatMap((s) => [
    ...Array.from({ length: 7 }, (_, i) => piece(box(0.46, 0.36, 0.04, 4.6 - i * 1.15, 2.24, s * 1.07), LIT)),
    piece(box(11.5, 0.09, 0.04, 0.6, 1.72, s * 1.075), PAINT),
    piece(loft([[-3.3, 0.5, 1.98, 2.98, 2], [-4.1, 0.56, 1.92, 3.04, 2], [-6.4, 0.34, 2.14, 2.82, 2]], 22).translate(0, 0, s * 1.72), PAINT),
    piece(new THREE.CircleGeometry(0.44, 20).rotateY(Math.PI / 2).translate(-3.28, 2.48, s * 1.72), DARK),
    piece(box(1.5, 0.12, 0.7, -4.9, 2.48, s * 1.1), WHITE),
    piece(box(0.3, 0.09, 0.09, -3.1, 1.98, s * 8.95), s > 0 ? { color: '#127a3a', glow: '#20ff70' } : { color: '#8a1713', glow: '#ff2413' }),
  ]),
  ...pair(wing(8.2, 3.3, 1.1, 0.3, 3.1, 0.8), 0, 1.2, 0.8, { color: '#d5d9dc', shine: 0.85 }),
  piece(wing(2.9, 3.0, 1.9, 0.24, 2.3).rotateX(-Math.PI / 2).translate(-6.7, 2.5, 0), PAINT),
  ...pair(wing(3.1, 1.7, 0.8, 0.14, 1.1), -9.0, 5.3, 0, WHITE),
]);
export const privateJetWheels = () => undercarriage(6.2, -1.2, 1.5);

export const quadcopter = () => merge([
  piece(loft([[0.2, 0.05, 0.12, 0.19, 3], [0.1, 0.085, 0.09, 0.22, 3], [-0.14, 0.08, 0.09, 0.21, 3], [-0.2, 0.05, 0.12, 0.19, 3]], 16), PAINT),
  ...[[1, 1], [1, -1], [-1, 1], [-1, -1]].flatMap(([x, z]) => [piece(rod([x * 0.08, 0.16, z * 0.05], [x * 0.24, 0.18, z * 0.24], 0.014), DARK), piece(new THREE.CylinderGeometry(0.026, 0.026, 0.06, 10).translate(x * 0.24, 0.19, z * 0.24), DARK), piece(rod([x * 0.24, 0.17, z * 0.24], [x * 0.24, 0.02, z * 0.24], 0.01), DARK)]),
  piece(new THREE.SphereGeometry(0.045, 14, 10).translate(0.19, 0.08, 0), GLASS), piece(box(0.02, 0.012, 0.05, -0.205, 0.16), { color: '#8a1713', glow: '#ff2413' }),
]);
export const quadcopterSpin = (): Spinner[] => [[1, 1], [1, -1], [-1, 1], [-1, -1]].map(([x, z]) => ({ shape: blades(2, 0.15, 0.022, 'y').scale(1, 0.2, 1), at: [x * 0.24, 0.225, z * 0.24], axis: 'y', rate: 13 * x * z }));

export const blimp = () => merge([
  piece(loft([[30, 0.4, 12.6, 13.4, 2], [28, 2.9, 10.1, 15.9, 2], [21, 5.9, 7.1, 18.9, 2], [10, 7.6, 5.4, 20.6, 2], [-4, 7.4, 5.6, 20.4, 2], [-18, 5.1, 7.9, 18.1, 2], [-27, 2.1, 10.9, 15.1, 2], [-30, 0.3, 12.7, 13.3, 2]], 36), { color: '#ffffff', coat: true, shine: 0.45 }),
  ...[-1, 1].map((s) => piece(loft([[19, 0.06, 11.4, 14.6, 2], [6, 0.1, 10.4, 15.6, 2], [-10, 0.06, 11.4, 14.6, 2]], 18).translate(0, 0, s * 7.42), { color: '#f7f5ee', glow: '#5a5240' })),
  ...[0, 1, 2, 3].map((k) => piece(wing(6.8, 7, 4, 0.5, 2).translate(0, 0, 2.2).rotateX((k * Math.PI) / 2 + Math.PI / 4).translate(-22, 13, 0), PAINT)),
  piece(loft([[7.6, 0.9, 3.5, 4.8, 3], [6.6, 1.25, 3.1, 5.6, 4], [-1.5, 1.25, 3.1, 5.7, 4], [-2.8, 0.8, 3.6, 5.6, 3]], 20), WHITE), piece(loft([[7.0, 1.12, 4.1, 5.0, 4], [6.4, 1.28, 4.1, 5.2, 5], [-1.4, 1.28, 4.1, 5.2, 5]], 20), LIT),
  ...[-1, 1].map((s) => piece(loft([[1, 0.42, 3.6, 4.5, 2.4], [-0.9, 0.2, 3.9, 4.25, 2.4]], 14).translate(0, 0, s * 2.4), DARK)), piece(box(0.5, 0.14, 4.6, 0, 4.05), DARK),
]);
export const blimpSpin = (): Spinner[] => [-1, 1].map((s) => ({ shape: blades(3, 1.0, 0.18, 'x'), at: [1.1, 4.05, s * 2.4], axis: 'x', rate: 6 }));
