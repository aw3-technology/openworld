import * as THREE from 'three';
import { mergeVertices, toCreasedNormals } from 'three/addons/utils/BufferGeometryUtils.js';
import type { RouteKind } from '../geo/types.ts';
import { merge, piece } from '../scene/shapes.ts';
import { keep } from './figures.ts';

/** Everything here faces +x, stands on y = 0, and is measured in metres. */

const GLASS = '#141a1f';
const RUBBER = '#17181a';
const METAL = '#a9adb1';

/** A smooth skin stretched over cross-sections: x, half-width, bottom and top, and how square it is. */
export type Section = [x: number, half: number, low: number, high: number, square: number];
export function loft(sections: Section[], around = 20): THREE.BufferGeometry {
  // Sections may be listed from either end.
  if (sections[0][0] < sections.at(-1)![0]) sections = [...sections].reverse();
  const pos: number[] = [];
  const index: number[] = [];
  const ring = (x: number, half: number, low: number, high: number, sq: number) => {
    for (let k = 0; k < around; k++) {
      const a = ((k + 0.5) / around) * Math.PI * 2;
      const bend = (v: number) => Math.sign(v) * Math.abs(v) ** (2 / sq);
      pos.push(x, (low + high) / 2 + (bend(Math.sin(a)) * (high - low)) / 2, bend(Math.cos(a)) * half);
    }
  };
  for (const s of sections) ring(...s);
  for (let i = 0; i < sections.length - 1; i++) {
    for (let k = 0; k < around; k++) {
      const [a, b] = [i * around + k, i * around + ((k + 1) % around)];
      index.push(a, b, a + around, b, b + around, a + around);
    }
  }
  for (const end of [0, sections.length - 1]) {
    const c = pos.length / 3;
    const [x, , low, high] = sections[end];
    pos.push(x, (low + high) / 2, 0);
    for (let k = 0; k < around; k++) {
      const [a, b] = [end * around + k, end * around + ((k + 1) % around)];
      index.push(...(end ? [a, b, c] : [b, a, c]));
    }
  }
  const g = new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(index);
  return toCreasedNormals(mergeVertices(g), 0.75);
}

const box = (l: number, h: number, w: number, x: number, y: number, z = 0) => new THREE.BoxGeometry(l, h, w).translate(x, y, z);

function wheels(at: number[], radius: number, half: number, wide = 0.24): THREE.BufferGeometry[] {
  return at.flatMap((x) =>
    [-1, 1].flatMap((s) => {
      const z = s * (half - wide / 2 + 0.01);
      const spokes = [0, 1, 2, 3, 4].map((k) => piece(box(0.05, radius * 0.62, 0.03, 0, radius * 0.31).rotateZ((k / 5) * Math.PI * 2).translate(x, radius, z + s * (wide / 2 + 0.005)), { color: '#b9bdc1', shine: 0.8 }));
      return [
        // The dark hollow above each wheel.
        piece(new THREE.CylinderGeometry(radius * 1.17, radius * 1.17, wide + 0.1, 20).rotateX(Math.PI / 2).translate(x, radius * 1.04, z - s * 0.045), { color: '#0b0c0d' }),
        piece(new THREE.CylinderGeometry(radius, radius, wide, 20).rotateX(Math.PI / 2).translate(x, radius, z), { color: RUBBER }),
        piece(new THREE.CylinderGeometry(radius * 0.68, radius * 0.68, 0.02, 18).rotateX(Math.PI / 2).translate(x, radius, z + s * (wide / 2 + 0.002)), { color: '#3a3d41', shine: 0.6 }),
        ...spokes,
      ];
    }),
  );
}

export type CarKind = 'sedan' | 'suv' | 'hatch' | 'van' | 'taxi' | 'pickup' | 'sports' | 'classic' | 'robotaxi' | 'police' | 'ambulance';
/** What you'll meet in traffic. */
export const CAR_KINDS: CarKind[] = ['sedan', 'suv', 'hatch', 'van', 'taxi', 'pickup', 'sports', 'robotaxi'];

/** Nose, windscreen foot, roof front, roof back, rear-screen foot and tail, then belt and roof heights. */
const CARS: Record<CarKind, { x: [number, number, number, number, number, number]; belt: number; roof: number; half: number }> = {
  sedan: { x: [2.35, 1.0, 0.25, -0.85, -1.75, -2.35], belt: 0.92, roof: 1.44, half: 0.92 },
  taxi: { x: [2.35, 1.0, 0.25, -0.85, -1.75, -2.35], belt: 0.92, roof: 1.46, half: 0.92 },
  suv: { x: [2.35, 1.05, 0.35, -1.75, -2.2, -2.35], belt: 1.08, roof: 1.72, half: 0.97 },
  robotaxi: { x: [2.35, 1.1, 0.4, -1.4, -2.1, -2.35], belt: 1.02, roof: 1.6, half: 0.97 },
  hatch: { x: [2.05, 1.05, 0.35, -1.2, -1.85, -2.02], belt: 0.95, roof: 1.52, half: 0.89 },
  pickup: { x: [2.8, 1.45, 0.8, -0.45, -0.72, -2.8], belt: 1.12, roof: 1.84, half: 1.0 },
  sports: { x: [2.25, 0.85, 0.0, -0.6, -1.7, -2.2], belt: 0.8, roof: 1.2, half: 0.96 },
  classic: { x: [2.6, 0.85, 0.35, -0.95, -1.45, -2.65], belt: 0.95, roof: 1.42, half: 0.95 },
  police: { x: [2.35, 1.05, 0.35, -1.75, -2.2, -2.35], belt: 1.08, roof: 1.72, half: 0.97 },
  ambulance: { x: [2.65, 1.95, 1.25, -2.5, -2.65, -2.7], belt: 1.25, roof: 2.35, half: 1.0 },
  van: { x: [2.65, 1.95, 1.25, -2.5, -2.65, -2.7], belt: 1.25, roof: 2.35, half: 1.0 },
};

export const carGeometry = (kind: CarKind) => keep(`car ${kind}`, () => mergeVertices(assemble(kind)));
/** The same car in a few hundred triangles, for further down the street. */
export const farCar = (kind: CarKind) => keep(`far car ${kind}`, () => mergeVertices(outline(kind)));
function outline(kind: CarKind): THREE.BufferGeometry {
  const { x: [nose, foot, front, back, rear, tail], belt, roof, half } = CARS[kind];
  const tall = kind === 'van' || kind === 'ambulance';
  const wheel = belt > 1 ? 0.37 : 0.33;
  const hood = tall ? belt - 0.1 : belt - 0.16;
  const top = half * 0.8;
  const paintwork = { color: '#ffffff', coat: true, shine: 0.9 };
  const parts = [
    piece(loft([[nose, half * 0.78, 0.34, hood - 0.14, 5], [nose - 0.45, half * 0.97, 0.2, hood - 0.02, 6], [foot - 0.2, half, 0.18, belt, 8], [rear + 0.05, half * 0.99, 0.2, belt + 0.02, 7], [tail, half * 0.84, 0.36, belt - 0.1, 5]], 10), paintwork),
    piece(loft([[foot, half * 0.86, belt - 0.12, belt, 6], [front, top, belt - 0.1, roof - 0.03, 5], [back, top, belt - 0.1, roof - 0.04, 5], [rear, half * 0.84, belt - 0.12, belt + 0.03, 6]], 10), { color: GLASS, shine: 1 }),
    piece(loft([[front, top * 0.92, roof - 0.08, roof + 0.01, 5], [back, top * 0.92, roof - 0.09, roof, 5]], 10), paintwork),
    ...[nose - 0.92, tail + 0.92].flatMap((x) => [-1, 1].map((s) => piece(new THREE.CylinderGeometry(wheel, wheel, 0.24, 8).rotateX(Math.PI / 2).translate(x, wheel, s * (half - 0.1)), { color: RUBBER }))),
    ...[-1, 1].flatMap((s) => [
      piece(box(0.1, 0.12, 0.34, nose - 0.08, hood - 0.2, s * half * 0.64), { color: '#e9eef0', glow: '#fff1d2', shine: 1 }),
      piece(box(0.07, 0.12, 0.38, tail + 0.03, belt - 0.2, s * half * 0.66), { color: '#8a1713', glow: '#ff2413', shine: 1 }),
    ]),
  ];
  if (kind === 'taxi') parts.push(piece(box(0.22, 0.14, 0.6, (front + back) / 2, roof + 0.09), { color: '#f7f3e8', glow: '#ffd98a' }));
  if (kind === 'robotaxi') parts.push(piece(box(0.7, 0.24, 0.7, -0.3, roof + 0.12), { color: '#17191c', shine: 0.7 }));
  if (kind === 'pickup') parts.push(piece(box(1.86, 0.04, half * 1.62, -1.78, belt + 0.01), { color: '#17181a' }));
  if (tall) parts.push(piece(box(3.0, 0.62, half * 2 - 0.12, -0.95, 1.78), { ...paintwork, shine: 0.7 }));
  return merge(parts);
}
function assemble(kind: CarKind): THREE.BufferGeometry {
  const { x: [nose, foot, front, back, rear, tail], belt, roof, half } = CARS[kind];
  const tall = kind === 'van' || kind === 'ambulance';
  const wheel = belt > 1 ? 0.37 : 0.33;
  const hood = tall ? belt - 0.1 : belt - 0.16;
  const body = loft([
    [nose, half * 0.7, 0.36, hood - 0.2, 4],
    [nose - 0.1, half * 0.88, 0.25, hood - 0.1, 5],
    [nose - 0.45, half * 0.97, 0.2, hood - 0.02, 6],
    [foot + 0.1, half, 0.18, belt - 0.06, 7],
    [foot - 0.35, half, 0.18, belt, 8],
    [back, half, 0.18, belt + 0.02, 8],
    [rear + 0.05, half * 0.99, 0.2, belt + 0.02, 7],
    [tail + 0.1, half * 0.93, 0.26, belt - 0.03, 6],
    [tail, half * 0.8, 0.38, belt - 0.14, 4],
  ], 28);
  const top = half * 0.8;
  const glass = loft([
    [foot, half * 0.86, belt - 0.12, belt, 6],
    [front, top, belt - 0.1, roof - 0.03, 5],
    [(front + back) / 2, top + 0.02, belt - 0.1, roof - 0.01, 5],
    [back, top, belt - 0.1, roof - 0.04, 5],
    [rear, half * 0.84, belt - 0.12, belt + 0.03, 6],
  ], 28);
  const shell = loft([
    [front + 0.03, top * 0.84, roof - 0.07, roof - 0.015, 4],
    [front - 0.15, top * 0.93, roof - 0.09, roof + 0.015, 5],
    [(front + back) / 2, top * 0.96, roof - 0.09, roof + 0.03, 5],
    [back + 0.12, top * 0.93, roof - 0.1, roof + 0.005, 5],
    [back - 0.04, top * 0.84, roof - 0.08, roof - 0.03, 4],
  ], 20);
  const pillar = (x: number) => [-1, 1].map((s) => {
    const g = box(0.09, roof - belt + 0.02, 0.03, 0, 0);
    return piece(g.rotateX(s * -0.17).translate(x, (roof + belt) / 2 - 0.02, s * (half * 0.875)), { color: tall ? '#ffffff' : '#0e1114', coat: tall, shine: 0.5 });
  });
  const parts = [
    piece(body, { color: '#ffffff', coat: true, shine: 0.9 }),
    piece(glass, { color: GLASS, shine: 1 }),
    piece(shell, { color: '#ffffff', coat: true, shine: 0.9 }),
    ...pillar((front + back) / 2 + 0.05),
    ...wheels([nose - 0.92, tail + 0.92], wheel, half),
    // Sills, grille, plates and mirrors.
    piece(box(nose - tail - 2.7, 0.1, half * 2 + 0.01, (nose + tail) / 2, 0.24), { color: '#1d1f22' }),
    piece(box(0.06, 0.16, half * 1.05, nose - 0.02, hood - 0.36), { color: '#101214', shine: 0.5 }),
    piece(box(0.02, 0.11, 0.3, nose + 0.012, 0.42), { color: '#e9eaec' }),
    piece(box(0.02, 0.11, 0.3, tail - 0.012, 0.62), { color: '#e9eaec' }),
    ...[-1, 1].flatMap((s) => [
      piece(box(0.13, 0.12, 0.2, foot - 0.32, belt + 0.07, s * (half + 0.08)), { color: '#ffffff', coat: true, shine: 0.8 }),
      piece(loft([[nose - 0.42, 0.04, hood - 0.2, hood - 0.1, 3], [nose - 0.08, 0.2, hood - 0.25, hood - 0.13, 3], [nose - 0.02, 0.13, hood - 0.25, hood - 0.16, 3]], 10).translate(0, 0, s * half * 0.68), { color: '#f1f3f4', glow: '#fff1d2', shine: 1 }),
      piece(box(0.07, 0.12, 0.38, tail + 0.03, belt - 0.2, s * half * 0.66), { color: '#8a1713', glow: '#ff2413', shine: 1 }),
      // Door gaps and handles.
      ...[foot - 0.5, (front + back) / 2 + 0.05, back - 0.1].map((x) => piece(box(0.012, belt - 0.36, 0.01, x, belt / 2 + 0.13, s * (half + 0.001)), { color: '#101214' })),
      ...[0.35, -0.6].map((d) => piece(box(0.16, 0.03, 0.03, (front + back) / 2 + d, belt - 0.12, s * (half + 0.012)), { color: METAL, shine: 0.8 })),
    ]),
  ];
  if (kind === 'taxi') parts.push(piece(box(0.22, 0.14, 0.6, (front + back) / 2, roof + 0.09), { color: '#f7f3e8', glow: '#ffd98a' }));
  // Spinning lidar on the roof, and smaller sensors at each corner.
  if (kind === 'robotaxi') parts.push(piece(new THREE.CylinderGeometry(0.34, 0.42, 0.16, 20).translate(-0.3, roof + 0.09, 0), { color: '#17191c', shine: 0.7 }), piece(new THREE.CylinderGeometry(0.19, 0.21, 0.24, 20).translate(-0.3, roof + 0.29, 0), { color: '#0c0d0f', shine: 1, glow: '#1d6f8f' }), ...[-1, 1].flatMap((s) => [nose - 0.5, tail + 0.4].map((x) => piece(new THREE.CylinderGeometry(0.09, 0.1, 0.2, 12).translate(x, belt - 0.12, s * (half + 0.03)), { color: '#17191c', shine: 0.8 }))));
  if (tall) parts.push(piece(box(3.0, 0.62, half * 2 - 0.12, -0.95, 1.78), { color: '#ffffff', coat: true, shine: 0.7 }));
  if (kind === 'ambulance') parts.push(piece(box(3.9, 0.16, half * 2 + 0.02, -0.5, 1.12), { color: '#c4221f', shine: 0.7 }), ...[-1, 1].flatMap((s) => [[0.5, 0.16], [0.16, 0.5]].map(([l, h]) => piece(box(l, h, 0.02, -1.0, 1.78, s * (half - 0.05)), { color: '#c4221f' }))));
  if (kind === 'police') parts.push(...[-1, 1].map((s) => piece(box(1.9, 0.62, 0.02, -0.55, 0.72, s * (half + 0.002)), { color: '#f1f2f3', shine: 0.8 })), piece(box(0.1, 0.42, 1.3, nose + 0.05, 0.62), { color: '#1a1b1d' }));
  if (kind === 'pickup') parts.push(piece(box(1.86, 0.04, half * 1.62, -1.78, belt + 0.01), { color: '#17181a' }), ...[-1, 1].map((s) => piece(box(1.95, 0.05, 0.07, -1.76, belt + 0.03, s * half * 0.89), { color: '#2b2e31', shine: 0.4 })));
  if (kind === 'classic') parts.push(...[-1, 1].flatMap((s) => [piece(box(4.3, 0.035, 0.02, 0, 0.68, s * (half + 0.004)), { color: '#d5d8da', shine: 1 }), piece(box(0.9, 0.2, 0.06, -2.2, 0.98, s * half * 0.88), { color: '#ffffff', coat: true, shine: 0.9 })]), ...[nose + 0.04, tail - 0.04].map((x) => piece(box(0.1, 0.13, half * 1.9, x, 0.45), { color: '#d5d8da', shine: 1 })));
  if (kind === 'sports') parts.push(piece(box(0.28, 0.025, half * 1.7, tail + 0.14, belt + 0.14), { color: '#ffffff', coat: true, shine: 0.9 }), ...[-1, 1].map((s) => piece(box(0.05, 0.14, 0.03, tail + 0.16, belt + 0.06, s * half * 0.6), { color: '#1a1b1d' })));
  return merge(parts);
}

/** The long windowed body that buses, trams and streetcars share. */
interface Coach {
  length: number;
  width: number;
  /** Heights of the underside, window sill, window head and roof. */
  low: number;
  sill: number;
  head: number;
  roof: number;
  lower: string;
  upper: string;
  top: string;
  trim: string;
  round: number;
  bays: number;
  doors: number[];
  wheels: number[];
}
function coach(c: Coach): THREE.BufferGeometry[] {
  const [half, w] = [c.length / 2, c.width / 2];
  const hull = (low: number, high: number, out: number, square = 10) => {
    const r = c.round;
    return loft([[half - 0.02, w * 0.86 + out, low, high, square], [half - r * 0.4, w * 0.97 + out, low, high, square], [half - r, w + out, low, high, square], [-half + r, w + out, low, high, square], [-half + r * 0.4, w * 0.97 + out, low, high, square], [-half + 0.02, w * 0.86 + out, low, high, square]], 24);
  };
  const out: THREE.BufferGeometry[] = [
    piece(hull(c.low, c.sill, 0, 30), { color: c.lower, shine: 0.75 }),
    piece(hull(c.sill - 0.05, c.head + 0.05, -0.05, 30), { color: GLASS, shine: 1, glow: '#4a3a22' }),
    piece(hull(c.head, c.roof - 0.12, 0, 30), { color: c.upper, shine: 0.75 }),
    piece(hull(c.roof - 0.2, c.roof, -0.06, 5), { color: c.top, shine: 0.4 }),
    piece(hull(c.sill - 0.06, c.sill + 0.02, 0.012, 30), { color: c.trim, shine: 0.6 }),
    ...wheels(c.wheels, 0.46, w, 0.28),
  ];
  const span = c.length - 1.6;
  for (let i = 0; i <= c.bays; i++) {
    const x = -span / 2 + (i * span) / c.bays;
    for (const s of [-1, 1]) out.push(piece(box(0.1, c.head - c.sill, 0.06, x, (c.head + c.sill) / 2, s * (w - 0.02)), { color: c.upper, shine: 0.6 }));
  }
  for (const x of c.doors) {
    out.push(piece(box(1.15, c.head - c.low - 0.12, 0.03, x, (c.head + c.low) / 2, w + 0.005), { color: '#23282d', shine: 0.95, glow: '#4a3a22' }));
    for (const d of [-0.58, 0, 0.58]) out.push(piece(box(0.05, c.head - c.low - 0.1, 0.05, x + d, (c.head + c.low) / 2, w + 0.01), { color: c.trim, shine: 0.6 }));
  }
  for (const s of [-1, 1]) {
    out.push(
      piece(box(0.05, 0.16, 0.26, half + 0.0, c.low + 0.42, s * w * 0.66), { color: '#f3f4f2', glow: '#fff1d2', shine: 1 }),
      piece(box(0.05, 0.22, 0.14, -half - 0.0, c.low + 0.5, s * w * 0.72), { color: '#8a1713', glow: '#ff2413', shine: 1 }),
    );
  }
  // The lit destination sign on the front.
  out.push(piece(box(0.05, 0.24, w * 1.2, half - 0.02, c.head + 0.16), { color: '#1b1306', glow: '#ff9d2e' }));
  return out;
}

const pole = (x: number, z: number, low: number, high: number, r = 0.022, color = '#c9a544') =>
  piece(new THREE.CylinderGeometry(r, r, high - low, 6).translate(x, (low + high) / 2, z), { color, shine: 0.9 });

/** San Francisco's cable car: closed in the middle, open benches at both ends. */
function cableCar(): THREE.BufferGeometry {
  const [red, cream, blue, wood] = ['#6e1a17', '#e6d9b4', '#23395f', '#7a4a26'];
  const parts: THREE.BufferGeometry[] = [
    piece(box(8.3, 0.16, 1.5, 0, 0.62), { color: '#2b2a28' }),
    piece(box(8.3, 0.07, 2.45, 0, 0.5), { color: wood }),
    // The closed middle.
    piece(box(3.3, 0.85, 1.95, 0, 1.12), { color: red, shine: 0.8 }),
    piece(box(3.32, 0.07, 2.0, 0, 1.56), { color: cream, shine: 0.6 }),
    piece(box(3.24, 0.95, 1.86, 0, 2.05), { color: GLASS, shine: 1, glow: '#7a5526' }),
    piece(box(3.32, 0.2, 2.0, 0, 2.6), { color: cream, shine: 0.6 }),
    // Roof with its raised clerestory.
    piece(loft([[4.2, 0.95, 2.72, 2.84, 6], [3.9, 1.14, 2.7, 2.9, 6], [-3.9, 1.14, 2.7, 2.9, 6], [-4.2, 0.95, 2.72, 2.84, 6]], 20), { color: '#d8cfb6', shine: 0.3 }),
    piece(box(6.6, 0.26, 1.15, 0, 3.0), { color: red, shine: 0.7 }),
    ...[-2.7, -1.8, -0.9, 0, 0.9, 1.8, 2.7].flatMap((x) => [-1, 1].map((s) => piece(box(0.62, 0.15, 0.02, x, 3.01, s * 0.58), { color: GLASS, shine: 1, glow: '#9a6c30' }))),
    piece(loft([[3.45, 0.5, 3.12, 3.19, 5], [3.2, 0.66, 3.1, 3.23, 5], [-3.2, 0.66, 3.1, 3.23, 5], [-3.45, 0.5, 3.12, 3.19, 5]], 16), { color: '#d8cfb6', shine: 0.3 }),
  ];
  for (const x of [-1.66, -0.83, 0, 0.83, 1.66]) for (const s of [-1, 1]) parts.push(piece(box(0.09, 1.0, 0.05, x, 2.05, s * 0.96), { color: red, shine: 0.7 }));
  for (const end of [-1, 1]) {
    // Outward-facing benches, a rounded dash and the headlamp.
    for (const s of [-1, 1]) {
      parts.push(
        piece(box(1.95, 0.08, 0.46, end * 2.75, 0.98, s * 0.55), { color: wood, shine: 0.5 }),
        piece(box(1.95, 0.5, 0.06, end * 2.75, 1.3, s * 0.3), { color: wood, shine: 0.5 }),
        piece(box(1.95, 0.42, 0.06, end * 2.75, 0.76, s * 0.76), { color: red, shine: 0.7 }),
      );
      for (const x of [1.85, 2.5, 3.15, 3.8]) parts.push(pole(end * x, s * 1.02, 0.55, 2.74));
    }
    parts.push(
      piece(box(0.09, 0.95, 1.9, end * 4.08, 1.05), { color: red, shine: 0.85 }),
      piece(box(0.1, 0.2, 1.92, end * 4.085, 1.42), { color: cream, shine: 0.6 }),
      piece(box(0.1, 0.09, 1.92, end * 4.09, 0.7), { color: blue, shine: 0.6 }),
      piece(new THREE.CylinderGeometry(0.15, 0.15, 0.12, 16).rotateZ(Math.PI / 2).translate(end * 4.17, 1.12, 0), { color: '#f6f1df', glow: '#ffe2a6', shine: 1 }),
      piece(box(0.05, 0.26, 1.3, end * 4.0, 2.58), { color: cream, glow: '#6b4a1c' }),
    );
    for (const s of [-1, 1]) parts.push(pole(end * 4.05, s * 0.85, 1.5, 2.74, 0.03, red));
  }
  parts.push(...[-2.2, 2.2].flatMap((x) => [-1, 1].map((s) => piece(new THREE.CylinderGeometry(0.33, 0.33, 0.1, 16).rotateX(Math.PI / 2).translate(x, 0.33, s * 0.56), { color: '#1d1c1b' }))));
  return merge(parts);
}

function ferry(): THREE.BufferGeometry {
  const hull = loft([[19, 0.25, 1.6, 3.6, 3], [16, 2.0, 0.2, 3.3, 3], [10, 4.1, -0.6, 3.0, 4], [-15, 4.6, -0.6, 2.8, 6], [-19, 4.4, -0.2, 2.8, 8]], 22);
  const deck = (y: number, h: number, front: number, back: number, half: number) => [
    piece(loft([[front, half * 0.62, y, y + h, 12], [front - 2.6, half, y, y + h, 14], [back, half, y, y + h, 14]], 24), { color: '#f2f4f5', shine: 0.7 }),
    piece(loft([[front + 0.05, half * 0.62, y + h * 0.36, y + h * 0.74, 14], [front - 2.6, half + 0.03, y + h * 0.36, y + h * 0.74, 16], [back + 1.4, half + 0.03, y + h * 0.36, y + h * 0.74, 16]], 24), { color: GLASS, glow: '#c99750', shine: 1 }),
  ];
  return merge([
    piece(hull, { color: '#1d3f73', shine: 0.7 }),
    piece(loft([[18.6, 0.3, 3.2, 3.7, 4], [10, 4.15, 2.8, 3.15, 8], [-18.9, 4.5, 2.7, 3.0, 10]], 18), { color: '#e9edf0' }),
    ...deck(3.0, 2.7, 11, -15, 3.9),
    ...deck(5.7, 2.5, 7.5, -10, 3.5),
    ...deck(8.2, 2.1, 5.5, 0.5, 2.3),
    piece(new THREE.CylinderGeometry(0.09, 0.14, 4, 8).translate(1, 12, 0), { color: '#e9edf0' }),
    piece(box(0.3, 0.25, 2.2, 1, 12.6), { color: '#e9edf0' }),
    piece(box(3.2, 1.8, 2.6, -7.5, 9.1), { color: '#c9452e', shine: 0.5 }),
  ]);
}

export function transitGeometry(kind: RouteKind): THREE.BufferGeometry {
  if (kind === 'cable') return cableCar();
  if (kind === 'ferry') return ferry();
  if (kind === 'streetcar') {
    // A 1940s streamliner in green and cream.
    return merge([
      ...coach({ length: 14, width: 2.6, low: 0.45, sill: 1.55, head: 2.4, roof: 3.1, lower: '#1f5c46', upper: '#efe3bd', top: '#7d7f7c', trim: '#c8462f', round: 2.2, bays: 11, doors: [5.2, -0.6], wheels: [] }),
      ...[-4.2, -2.6, 2.6, 4.2].flatMap((x) => [-1, 1].map((s) => piece(new THREE.CylinderGeometry(0.36, 0.36, 0.12, 16).rotateX(Math.PI / 2).translate(x, 0.36, s * 0.75), { color: '#1d1c1b' }))),
      piece(new THREE.CylinderGeometry(0.03, 0.04, 5.6, 6).rotateZ(1.05).translate(-3.4, 4.45, 0), { color: '#26282a' }),
      piece(new THREE.CylinderGeometry(0.2, 0.2, 0.12, 16).rotateZ(Math.PI / 2).translate(7.0, 1.25, 0), { color: '#f6f1df', glow: '#ffe2a6', shine: 1 }),
    ]);
  }
  if (kind === 'tram') {
    return merge([
      ...coach({ length: 22.5, width: 2.65, low: 0.35, sill: 1.6, head: 2.75, roof: 3.4, lower: '#d4d8db', upper: '#c9ced2', top: '#8d9296', trim: '#b3202a', round: 1.5, bays: 13, doors: [7.6, 2.6, -2.6, -7.6], wheels: [] }),
      piece(new THREE.CylinderGeometry(1.2, 1.2, 2.9, 20).translate(0, 1.85, 0).scale(1, 1, 1.09), { color: '#2a2d30' }),
      ...[-8.4, -6.6, -0.9, 0.9, 6.6, 8.4].flatMap((x) => [-1, 1].map((s) => piece(new THREE.CylinderGeometry(0.36, 0.36, 0.12, 14).rotateX(Math.PI / 2).translate(x, 0.36, s * 0.75), { color: '#1d1c1b' }))),
      piece(box(1.6, 0.05, 0.05, 3, 4.1).rotateZ(0.0), { color: '#26282a' }),
      piece(box(0.06, 0.06, 1.7, 3, 4.75), { color: '#26282a' }),
      ...[-1, 1].map((s) => piece(new THREE.CylinderGeometry(0.025, 0.025, 1.45, 5).rotateZ(s * 0.55).translate(3 + s * 0.05, 4.1, 0), { color: '#26282a' })),
      piece(box(5, 0.3, 1.7, -5, 3.5), { color: '#a9aeb2' }),
    ]);
  }
  return merge([
    ...coach({ length: 12, width: 2.55, low: 0.32, sill: 1.35, head: 2.45, roof: 3.05, lower: '#c9cdd0', upper: '#e4e6e7', top: '#d9dcde', trim: '#b3202a', round: 0.9, bays: 7, doors: [4.9, -0.8], wheels: [3.4, -3.3] }),
    piece(box(3.4, 0.32, 1.9, -2.8, 3.15), { color: '#d2d6d8', shine: 0.4 }),
    piece(box(1.8, 0.24, 1.7, 2.6, 3.12), { color: '#d2d6d8', shine: 0.4 }),
    piece(box(0.05, 1.05, 2.1, 5.99, 1.85), { color: GLASS, shine: 1 }),
    piece(box(0.9, 0.06, 1.7, 6.35, 0.95), { color: '#26282a' }),
  ]);
}

/** A fire engine, about nine metres long. */
export function fireEngine(): THREE.BufferGeometry {
  return merge([
    ...coach({ length: 9.2, width: 2.5, low: 0.45, sill: 1.7, head: 2.45, roof: 2.95, lower: '#b3181c', upper: '#b3181c', top: '#e8e6e0', trim: '#f2f0ea', round: 0.5, bays: 6, doors: [], wheels: [3.1, -2.7] }),
    ...[-1, 1].flatMap((s) => [0, 1, 2].map((k) => piece(box(1.35, 1.75, 0.03, -0.4 - k * 1.5, 1.55, s * 1.265), { color: '#c3c7ca', shine: 0.75 }))),
    ...[-1, 1].map((s) => piece(box(6.6, 0.07, 0.06, -0.8, 3.2, s * 0.32), { color: '#c9cdd0', shine: 0.9 })),
    ...Array.from({ length: 14 }, (_, k) => piece(box(0.04, 0.04, 0.62, -3.9 + k * 0.48, 3.2), { color: '#c9cdd0', shine: 0.9 })),
    piece(box(0.2, 0.32, 2.4, 4.65, 0.62), { color: '#d5d8da', shine: 0.95 }),
  ]);
}
