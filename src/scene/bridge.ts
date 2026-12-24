import * as THREE from 'three';
import type { Bridge, Point } from '../geo/types.ts';
import { lane, type Lane } from '../sim/movers.ts';
import { merge, paint } from './shapes.ts';

const DECK_GAP = 8;

/** The roadways over bridges, for standing and driving on. */
export class Decks {
  private spans: { a: Bridge['points'][number]; b: Bridge['points'][number]; half: number }[];
  constructor(bridges: Bridge[]) {
    this.spans = bridges.flatMap((b) => b.points.slice(1).map((p, i) => ({ a: b.points[i], b: p, half: b.width / 2 - 0.8 })));
  }
  /** Height of the road surface here, or null when there's no bridge. */
  at(e: number, n: number): number | null {
    for (const { a, b, half } of this.spans) {
      const [x, y] = [b[0] - a[0], b[1] - a[1]];
      const long = x * x + y * y;
      const t = ((e - a[0]) * x + (n - a[1]) * y) / long;
      // A little overlap closes the gaps where spans bend.
      const over = half / 4 / Math.sqrt(long);
      if (t < -over || t > 1 + over || Math.abs((e - a[0]) * y - (n - a[1]) * x) / Math.sqrt(long) > half) continue;
      return a[2] + (b[2] - a[2]) * Math.min(1, Math.max(0, t)) + 0.05;
    }
    return null;
  }
}

/** A box running from one point to another. */
function beam(a: THREE.Vector3, b: THREE.Vector3, high: number, wide: number, color: string) {
  const d = b.clone().sub(a);
  const g = new THREE.BoxGeometry(d.length(), high, wide);
  const m = new THREE.Matrix4();
  const x = d.normalize();
  const z = Math.abs(x.y) > 0.999 ? new THREE.Vector3(0, 0, 1) : new THREE.Vector3(-x.z, 0, x.x).normalize();
  m.makeBasis(x, z.clone().cross(x), z).setPosition(a.clone().add(b).multiplyScalar(0.5));
  return paint(g.applyMatrix4(m), color);
}

export function bridgeMeshes(b: Bridge, ground: (e: number, n: number) => number, night: { value: number }): THREE.Object3D[] {
  const STEEL = b.color ?? '#8f979c';
  const parts: THREE.BufferGeometry[] = [];
  const lit: number[] = [];
  const at = (p: Point, up: number) => new THREE.Vector3(p[0], up, -p[1]);
  const deckAt = (p: Point): number => {
    let best = Infinity;
    let up = b.points[0][2];
    for (let i = 1; i < b.points.length; i++) {
      const [a, c] = [b.points[i - 1], b.points[i]];
      const d = [c[0] - a[0], c[1] - a[1]];
      const t = THREE.MathUtils.clamp(((p[0] - a[0]) * d[0] + (p[1] - a[1]) * d[1]) / (d[0] ** 2 + d[1] ** 2), 0, 1);
      const far = Math.hypot(a[0] + d[0] * t - p[0], a[1] + d[1] * t - p[1]);
      if (far < best) [best, up] = [far, a[2] + (c[2] - a[2]) * t];
    }
    return up;
  };
  const supports = b.supports ?? [];
  const hung = (p: Point) => supports.some((s, i) => i && Math.hypot(s.at[0] - p[0], s.at[1] - p[1]) + Math.hypot(supports[i - 1].at[0] - p[0], supports[i - 1].at[1] - p[1]) < Math.hypot(s.at[0] - supports[i - 1].at[0], s.at[1] - supports[i - 1].at[1]) + 12);

  for (let i = 1; i < b.points.length; i++) {
    const [a, c] = [b.points[i - 1], b.points[i]];
    const len = Math.hypot(c[0] - a[0], c[1] - a[1]);
    const side: Point = [-(c[1] - a[1]) / len, (c[0] - a[0]) / len];
    const along = (t: number, off: number): Point => [a[0] + (c[0] - a[0]) * t + side[0] * off, a[1] + (c[1] - a[1]) * t + side[1] * off];
    const up = (t: number) => a[2] + (c[2] - a[2]) * t;
    for (let k = 0; k < b.decks; k++) {
      const drop = k * DECK_GAP;
      parts.push(beam(at(along(0, 0), a[2] - 0.6 - drop), at(along(1, 0), c[2] - 0.6 - drop), 1.2, b.width, '#6f6e6b'));
      if (k === 0) parts.push(beam(at(along(0, 0), a[2] + 0.02), at(along(1, 0), c[2] + 0.02), 0.06, b.width - 1.4, '#4b4a48'));
      for (const s of [-1, 1]) parts.push(beam(at(along(0, (s * b.width) / 2), a[2] + 0.4 - drop), at(along(1, (s * b.width) / 2), c[2] + 0.4 - drop), 0.9, 0.35, b.color ?? '#a7a59f'));
    }
    const bays = Math.max(1, Math.round(len / 11));
    for (let k = 0; k < bays; k++) {
      const [t, u] = [k / bays, (k + 1) / bays];
      if (b.decks > 1) {
        // The truss that ties the two decks together.
        for (const s of [-1, 1]) {
          const off = (s * b.width) / 2;
          parts.push(beam(at(along(t, off), up(t) - DECK_GAP), at(along(t, off), up(t)), 0.4, 0.4, STEEL));
          parts.push(k % 2 ? beam(at(along(t, off), up(t)), at(along(u, off), up(u) - DECK_GAP), 0.4, 0.4, STEEL) : beam(at(along(t, off), up(t) - DECK_GAP), at(along(u, off), up(u)), 0.4, 0.4, STEEL));
        }
      }
      const p = along(t, 0);
      if (k % 4 === 0 && !hung(p)) {
        const low = ground(...p) - 1;
        const high = up(t) - 1 - (b.decks - 1) * DECK_GAP;
        if (high - low > 3) for (const s of [-1, 1]) parts.push(beam(at(along(t, s * b.width * 0.32), low), at(along(t, s * b.width * 0.32), high), 1.8, 1.8, '#94918b'));
      }
    }
  }

  supports.forEach((s, i) => {
    const near = supports[i + 1] ?? supports[i - 1];
    const len = Math.hypot(near.at[0] - s.at[0], near.at[1] - s.at[1]);
    const d: Point = [(near.at[0] - s.at[0]) / len, (near.at[1] - s.at[1]) / len];
    const n: Point = [-d[1], d[0]];
    const off = (k: number, f = 0): Point => [s.at[0] + n[0] * k + d[0] * f, s.at[1] + n[1] * k + d[1] * f];
    const half = b.width / 2 + 1.6;
    if (s.anchor) {
      parts.push(beam(at(off(0, -14), s.top / 2 - 2), at(off(0, 14), s.top / 2 - 2), s.top + 4, b.width + 8, '#a5a29b'));
      return;
    }
    if (s.drawn) return;
    const steps = 9;
    const from = 3;
    for (const k of [-1, 1]) parts.push(beam(at(off(k * half), -3), at(off(k * half), s.top), 4.2, 3.4, STEEL));
    parts.push(beam(at(off(0, -9), 1), at(off(0, 9), 1), 6, b.width + 14, '#a5a29b'));
    for (let k = 0; k < steps; k++) {
      const [lo, hi] = [from + ((s.top - from) * k) / steps, from + ((s.top - from) * (k + 1)) / steps];
      const deck = deckAt(s.at);
      // Crossed bracing between the legs, left open where the road goes through.
      if (hi > deck - DECK_GAP - 1 && lo < deck + 8) continue;
      parts.push(beam(at(off(-half), lo), at(off(half), hi), 1.1, 1.1, STEEL), beam(at(off(half), lo), at(off(-half), hi), 1.1, 1.1, STEEL), beam(at(off(-half), hi), at(off(half), hi), 1.6, 1.6, STEEL));
    }
  });

  for (let i = 1; i < supports.length; i++) {
    const [p, q] = [supports[i - 1], supports[i]];
    const len = Math.hypot(q.at[0] - p.at[0], q.at[1] - p.at[1]);
    const n: Point = [-(q.at[1] - p.at[1]) / len, (q.at[0] - p.at[0]) / len];
    const main = !p.anchor && !q.anchor;
    const middle: Point = [(p.at[0] + q.at[0]) / 2, (p.at[1] + q.at[1]) / 2];
    // The cable dips to just above the road at the centre of a main span.
    const sag = main ? (p.top + q.top) / 2 - deckAt(middle) - 4 : len * 0.028;
    const steps = Math.round(len / 9);
    const spot = (k: number, s: number) => {
      const t = k / steps;
      const at2: Point = [p.at[0] + (q.at[0] - p.at[0]) * t + n[0] * s, p.at[1] + (q.at[1] - p.at[1]) * t + n[1] * s];
      return { at: at2, up: p.top + (q.top - p.top) * t - sag * 4 * t * (1 - t) };
    };
    for (const s of [-1, 1]) {
      const off = s * (b.width / 2 + 1);
      for (let k = 0; k < steps; k++) {
        const [a, c] = [spot(k, off), spot(k + 1, off)];
        parts.push(beam(at(a.at, a.up), at(c.at, c.up), 0.75, 0.75, STEEL));
        const deck = deckAt(a.at);
        if (k && a.up > deck + 1) {
          parts.push(beam(at(a.at, deck), at([a.at[0] + 0.01, a.at[1]], a.up), 0.14, 0.14, STEEL));
          const v = at(a.at, deck);
          lit.push(v.x, deck, v.z, v.x, a.up, v.z);
        }
      }
    }
  }

  const mesh = new THREE.Mesh(merge(parts), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.6, metalness: 0.15 }));
  mesh.castShadow = mesh.receiveShadow = true;
  if (!lit.length) return [mesh];
  // The lights strung along the cables come on after dark.
  const lights = new THREE.LineSegments(
    new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(lit, 3)),
    new THREE.ShaderMaterial({
      uniforms: { night },
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      vertexShader: 'varying vec3 vP; void main() { vP = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: 'uniform float night; varying vec3 vP; void main() { float s = 0.55 + 0.45 * sin(vP.y * 0.22 + vP.x * 0.021); gl_FragColor = vec4(vec3(1.0, 0.95, 0.84) * s * night * 1.5, 1.0); }',
    }),
  );
  return [mesh, lights];
}

/** Traffic over the top deck. */
export function bridgeLanes(bridges: Bridge[]): Lane[] {
  return bridges.flatMap((b, i) =>
    [-0.32, -0.1, 0.12, 0.34].map((share, k) => {
      const points = [...b.points].reverse();
      const l = lane(points.map((p): Point => [p[0], p[1]]), share * b.width, 19 + k, 42, 70_000 + i * 10 + k)!;
      l.ups = points.map((p) => p[2]);
      return l;
    }),
  );
}
