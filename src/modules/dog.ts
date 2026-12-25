import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { blob, skin, type Blob, type V } from './figures.ts';

const b = (a: V, c: V, ra: number, rb: number, color: string, shine = 0): Blob => blob(a, c, ra, rb, 0, color, shine);
const EYE = '#0f0c0a';

/** A dog facing +x, out for a walk or at work. */
export function dog(coat: string, chest: string, ears: 'up' | 'down', size: number): THREE.BufferGeometry {
  const body = skin([
    b([-0.3, 0.5, 0], [0.22, 0.52, 0], 0.115, 0.145, coat), b([0.2, 0.47, 0], [0.24, 0.5, 0], 0.13, 0.13, chest), b([0.26, 0.6, 0], [0.42, 0.76, 0], 0.085, 0.075, coat), b([0.46, 0.8, 0], [0.48, 0.8, 0], 0.095, 0.09, coat), b([0.52, 0.76, 0], [0.64, 0.745, 0], 0.056, 0.042, chest),
    b([0.68, 0.76, 0], [0.685, 0.76, 0], 0.02, 0.02, EYE, 0.8), ...[-1, 1].flatMap((s) => [b([0.545, 0.825, s * 0.05], [0.55, 0.825, s * 0.05], 0.013, 0.013, EYE, 1), ears === 'up' ? b([0.42, 0.87, s * 0.06], [0.4, 0.97, s * 0.075], 0.035, 0.012, coat) : b([0.42, 0.85, s * 0.085], [0.42, 0.7, s * 0.11], 0.036, 0.03, coat)]),
    b([-0.38, 0.56, 0], [-0.58, 0.76, 0], 0.036, 0.022, coat),
  ], 0.034, 0.012);
  // Diagonal legs move together, as in a trot.
  const legs = [[0.17, 1, 1], [0.17, -1, -1], [-0.3, 1, -1], [-0.3, -1, 1]].map(([x, z, swing]) => skin([b([x, 0.46, z * 0.075], [x - 0.01, 0.06, z * 0.075], 0.05, 0.026, coat), b([x, 0.03, z * 0.075], [x + 0.045, 0.026, z * 0.075], 0.027, 0.024, chest)], 0.02, 0.008, 1, swing * 0.8, 0.46));
  return mergeGeometries([body, ...legs]).scale(size, size, size);
}
