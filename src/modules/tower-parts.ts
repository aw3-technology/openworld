import type { Point } from '../geo/types.ts';
import { type Look, Shell } from './shell.ts';

/** What the hand-made towers have in common. */
export interface Parts {
  always: Shell;
  near: Shell;
  far: Shell;
}

export const ROOF: Look = { wall: '#8b8a86' };
export const PLANT: Look = { wall: '#77797a', shine: 0.2 };
export const WHITE: Look = { wall: '#e6e9ea', shine: 0.35 };
export const LOBBY: Look = { wall: '#9da2a4', glass: '#dcc3a0', pane: [0.03, 0.97, 0.02, 0.97], lit: 0.38, mirror: 0.24, kind: 'steady', shine: 0.5 };
export const BEACON: Look = { wall: '#701512', glass: '#ff2a18', pane: [0, 1, 0, 1], lit: 0.9, mirror: 0.05, kind: 'steady' };

export const circle = (n: number, r: (a: number, k: number) => number): Point[] => Array.from({ length: n }, (_, k) => {
  const a = (k / n) * Math.PI * 2;
  return [Math.cos(a) * r(a, k), Math.sin(a) * r(a, k)];
});
export const rise = (from: number, to: number, steps: number) => Array.from({ length: steps + 1 }, (_, i) => from + ((to - from) * i) / steps);
/** Ledges at every floor. */
export function floors(s: Shell, ring: (y: number) => Point[], from: number, to: number, tall: number, out: number, thick: number, look: Look, gaps: number[] = []) {
  for (let y = from; y < to - 0.1; y += tall) s.ledge(ring(y), y - thick / 2, out, thick, look, gaps);
}
/** Machine rooms on a flat roof, and the rail that window cleaners hang from. */
export function plant(s: Shell, [x0, x1, y0, y1]: number[], y: number, tall: number, look = PLANT) {
  s.box(x0, x1, y0, y1, y - 1, y + tall, look);
  const [w, d] = [(x1 - x0) / 5, (y1 - y0) / 4];
  s.box(x0 + w, x0 + w * 2.4, y0 + d, y0 + d * 2.6, y + tall - 0.1, y + tall + 1.6, ROOF);
}

/** A row of slender stone finials along the top of a wall. */
export function finials(s: Shell, ring: Point[], y: number, tall: number, bay: number, look: Look) {
  ring.forEach((p, i) => {
    const q = ring[(i + 1) % ring.length];
    const n = Math.max(1, Math.round(Math.hypot(q[0] - p[0], q[1] - p[1]) / bay));
    for (let k = 0; k < n; k++) {
      const [x, z] = [p[0] + ((q[0] - p[0]) * k) / n, p[1] + ((q[1] - p[1]) * k) / n];
      s.beam([x, y - 0.6, -z], [x, y + tall * (k ? 0.7 : 1), -z], 0.8, look, 0.12);
    }
  });
}
