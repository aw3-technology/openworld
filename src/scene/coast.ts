import * as THREE from 'three';
import { BEACHES } from '../geo/beaches.ts';
import { toLocal } from '../geo/geometry.ts';
import type { Place, Point, Ring } from '../geo/types.ts';
import { hash } from '../sim/movers.ts';
import { WATER_Y } from './build.ts';
import type { Solids } from './solids.ts';

type Line = [a: Point, b: Point];
/** The stretches of sand in a place, which have their own way into the sea. */
export const beachesNear = (place: Place): Line[] =>
  BEACHES.filter((b) => b.city === place.city).map((b): Line => [toLocal(place.center, ...b.from), toLocal(place.center, ...b.to)]);

function away([a, b]: Line, p: Point): number {
  const d = [b[0] - a[0], b[1] - a[1]];
  const t = Math.max(0, Math.min(1, ((p[0] - a[0]) * d[0] + (p[1] - a[1]) * d[1]) / (d[0] ** 2 + d[1] ** 2)));
  return Math.hypot(a[0] + d[0] * t - p[0], a[1] + d[1] * t - p[1]);
}
const WALL = new THREE.Color('#a19c92');
const [ROCK, PALE, WET, WEED] = ['#75685a', '#9a8b77', '#38342f', '#4a4a33'].map((c) => new THREE.Color(c));

/** Soft bumps, the same wherever they're asked for. */
function rough(e: number, n: number, size: number): number {
  const [x, y] = [e / size, n / size];
  const [i, j] = [Math.floor(x), Math.floor(y)];
  const [u, v] = [x - i, y - j].map((t) => t * t * (3 - 2 * t));
  const at = (a: number, b: number) => hash(a * 13.7 + b * 71.3 + size);
  return (at(i, j) * (1 - u) + at(i + 1, j) * u) * (1 - v) + (at(i, j + 1) * (1 - u) + at(i + 1, j + 1) * u) * v - 0.5;
}

/** Where the land meets the water: a wall beside the city's streets, and tumbled rock everywhere else. */
export function coast(ring: Ring, solids: Solids, streets: (p: Point, slack: number) => boolean, beaches: Line[]): THREE.BufferGeometry[] {
  const pos: number[] = [];
  const col: number[] = [];
  const put = (p: number[], c: THREE.Color) => {
    pos.push(...p);
    col.push(c.r, c.g, c.b);
  };
  // Which way round the ring goes says which side the sea is on.
  let area = 0;
  ring.forEach((a, i) => {
    const b = ring[(i + 1) % ring.length];
    area += a[0] * b[1] - b[0] * a[1];
  });
  const hand = area > 0 ? 1 : -1;
  const line: { p: Point; run: number }[] = [];
  let run = 0;
  ring.forEach((a, i) => {
    const b = ring[(i + 1) % ring.length];
    const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
    const steps = Math.max(1, Math.ceil(len / 4));
    for (let k = 0; k < steps; k++) line.push({ p: [a[0] + ((b[0] - a[0]) * k) / steps, a[1] + ((b[1] - a[1]) * k) / steps], run: run + (len * k) / steps });
    run += len;
  });
  const n = line.length;
  // Islands and headlands are rock. Where streets run along the water, people have built a wall.
  const wild = line.map(({ p }) => !streets(p, 18) && !beaches.some((b) => away(b, p) < 170));
  const natural = wild.map((_, i) => {
    let yes = 0;
    for (let k = -4; k <= 4; k++) if (wild[(i + k + n) % n]) yes++;
    return yes > 4;
  });
  const out = (i: number): Point => {
    const [a, b] = [line[(i - 2 + n) % n].p, line[(i + 2) % n].p];
    const l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
    return [((b[1] - a[1]) / l) * hand, (-(b[0] - a[0]) / l) * hand];
  };
  /** The grass folds between two points on its edge. Fills whatever would show between it and the rock. */
  const fill = (a: Point, b: Point, c: (e: number, n: number) => THREE.Color) => {
    const ts = [0, 1];
    for (const f of [(p: Point) => p[0], (p: Point) => p[1], (p: Point) => p[0] - p[1]]) {
      const [u, v] = [f(a) / 4, f(b) / 4];
      for (let k = Math.ceil(Math.min(u, v)); k < Math.max(u, v); k++) if (u !== v) ts.push((k - u) / (v - u));
    }
    const tops = ts.filter((t) => t >= 0 && t <= 1).sort((x, y) => x - y).map((t): number[] => {
      const [e, m] = [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
      return [e, solids.ground(e, m), -m];
    });
    for (let k = 1; k < tops.length; k++) {
      // Down past the straight edge of the rock, so none of it is left open.
      const [p, q] = [tops[k - 1], tops[k]];
      const [pl, ql] = [p, q].map(([x, y, z]) => [x, y - 1.2, z]);
      for (const v of [pl, ql, q, pl, q, p]) put(v, c(v[0], -v[2]));
    }
  };
  const low = WATER_Y - 0.8;
  /** Points from the edge of the grass down into the sea. */
  const profile = (i: number): { at: number[]; c: THREE.Color }[] => {
    const { p } = line[i];
    const o = out(i);
    const top = solids.ground(...p);
    const tall = Math.max(0.6, top - WATER_Y);
    // Tall cliffs drop almost straight; low shores slope away over boulders.
    const reach = 5 + Math.min(9, tall * 0.35) + rough(...p, 17) * 5;
    return [[0, 1], [0.12, 0.8], [0.3, 0.52], [0.5, 0.27], [0.74, 0.08], [1, -0.12]].map(([f, h], k) => {
      const lump = k === 0 ? 0 : 1;
      const far = f * reach + lump * rough(p[0] + k * 31, p[1], 5.5) * 3.2;
      const [e, m] = [p[0] + o[0] * far, p[1] + o[1] * far];
      const y = k === 0 ? top : Math.max(low, WATER_Y + tall * h + rough(e, m, 4) * Math.min(2.4, 0.9 + tall * 0.16) + rough(e, m, 11) * Math.min(3, tall * 0.2));
      const c = ROCK.clone().lerp(PALE, Math.max(0, Math.min(1, 0.4 + rough(e, m, 7) * 1.6)));
      const damp = 1 - Math.min(1, Math.max(0, (y - WATER_Y - 0.5) / 1.6));
      c.lerp(k % 2 ? WEED : WET, damp * 0.75);
      return { at: [e, y, -m], c };
    });
  };
  let before: ReturnType<typeof profile> | null = null;
  for (let i = 0; i <= n; i++) {
    const [j, prior] = [i % n, (i - 1 + n) % n];
    if (i && !(natural[j] && natural[prior])) {
      const [p, q] = [line[prior].p, line[j].p];
      const [hp, hq] = [solids.ground(...p), solids.ground(...q)];
      for (const v of [[p[0], low, -p[1]], [q[0], low, -q[1]], [q[0], hq, -q[1]], [p[0], low, -p[1]], [q[0], hq, -q[1]], [p[0], hp, -p[1]]]) put(v, WALL);
    }
    const now = natural[j] ? profile(j) : null;
    if (i && now && before) {
      fill(line[prior].p, line[j].p, (e, m) => ROCK.clone().lerp(PALE, Math.max(0, Math.min(1, 0.4 + rough(e, m, 7) * 1.6))));
      for (let k = 1; k < now.length; k++) {
        const [a, b, c, d] = [before[k - 1], now[k - 1], now[k], before[k]];
        // Cut across the shorter way, so facets look broken instead of woven.
        const set = hash(i * 3.1 + k * 7.7) < 0.5 ? [a, b, c, a, c, d] : [a, b, d, b, c, d];
        for (const v of set) put(v.at, v.c);
      }
    }
    before = now;
  }
  // Boulders lying about at the foot of it.
  for (let i = 0; i < n; i++) {
    if (!natural[i] || hash(i * 5.3 + line[i].p[0]) > 0.42) continue;
    const { p } = line[i];
    const o = out(i);
    const tall = Math.max(0.6, solids.ground(...p) - WATER_Y);
    const far = 3 + Math.min(9, tall * 0.35) + hash(i * 1.9) * 9;
    const r = 0.7 + hash(i * 2.7) ** 2 * 2.6;
    const g = new THREE.IcosahedronGeometry(r, 1);
    const v = g.getAttribute('position');
    const c = ROCK.clone().lerp(PALE, hash(i * 9.1)).multiplyScalar(0.9);
    const [e, m, y] = [p[0] + o[0] * far, p[1] + o[1] * far, WATER_Y - r * 0.15 + hash(i * 4.3) * 0.4];
    for (let k = 0; k < v.count; k++) {
      const [x, up, z] = [v.getX(k), v.getY(k), v.getZ(k)];
      const bulge = 1 + rough(x * 3 + i * 7, z * 3 + up * 5, 2.2) * 0.75;
      const h = y + up * bulge * 0.72;
      put([e + x * bulge * 1.2, h, -m + z * bulge], h < WATER_Y + 0.55 ? WET : c);
    }
    g.dispose();
  }
  if (!pos.length) return [];
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.computeVertexNormals();
  return [g];
}
