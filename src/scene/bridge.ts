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
  /** Parts lit from below after dark. */
  const towers: THREE.BufferGeometry[] = [];
  const deco = b.style === 'deco';
  const road = b.width - (b.walk ? b.walk * 2 + 1.6 : 1.4);
  const cables: Strand[] = [];
  let gone = 0;
  const glows: number[] = [];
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
      if (k === 0) parts.push(beam(at(along(0, 0), a[2] + 0.02), at(along(1, 0), c[2] + 0.02), 0.06, road, '#4b4a48'));
      if (k === 0) {
        // Lane lines, with a yellow pair down the middle when traffic runs both ways.
        const lanes = Math.round(road / 3.1);
        const dashes = Math.max(1, Math.round(len / 12));
        for (let q = 1; q < lanes; q++) {
          const off = (q / lanes - 0.5) * road;
          const middle = !!b.walk && q === lanes / 2;
          if (middle) for (const w of [-0.14, 0.14]) parts.push(beam(at(along(0, off + w), a[2] + 0.06), at(along(1, off + w), c[2] + 0.06), 0.02, 0.12, '#d9a62e'));
          else for (let j = 0; j < dashes; j++) parts.push(beam(at(along((j + 0.1) / dashes, off), up((j + 0.1) / dashes) + 0.06), at(along((j + 0.4) / dashes, off), up((j + 0.4) / dashes) + 0.06), 0.02, 0.14, '#e6e5df'));
        }
        if (b.walk) for (const s of [-1, 1]) {
          const mid = s * (b.width / 2 - b.walk / 2);
          parts.push(beam(at(along(0, mid), a[2] + 0.08), at(along(1, mid), c[2] + 0.08), 0.12, b.walk, '#b3aca0'));
          // A low barrier keeps cars off the footpath.
          const kerb = s * (road / 2 + 0.4);
          parts.push(beam(at(along(0, kerb), a[2] + 0.4), at(along(1, kerb), c[2] + 0.4), 0.8, 0.22, STEEL));
          const posts = Math.max(1, Math.round(len / 3.8));
          const rail = s * (b.width / 2 - 0.1);
          for (const h of [0.45, 0.85, 1.3]) parts.push(beam(at(along(0, rail), a[2] + h), at(along(1, rail), c[2] + h), h > 1 ? 0.12 : 0.05, h > 1 ? 0.16 : 0.05, STEEL));
          for (let j = 0; j < posts; j++) parts.push(beam(at(along(j / posts, rail), up(j / posts)), at(along(j / posts, rail), up(j / posts) + 1.3), 0.14, 0.14, STEEL));
          const lamps = Math.max(1, Math.round(len / 45));
          for (let j = 0; j < lamps; j++) {
            const t = (j + 0.5) / lamps;
            const [foot, over] = [at(along(t, s * (road / 2 + 0.7)), up(t)), at(along(t, s * (road / 2 - 1.6)), up(t) + 8.4)];
            const top = foot.clone().setY(up(t) + 8.6);
            parts.push(beam(foot, top, 0.2, 0.2, STEEL), beam(top, over, 0.14, 0.14, STEEL), beam(over.clone().add(new THREE.Vector3(-0.35, -0.1, 0)), over.clone().add(new THREE.Vector3(0.35, -0.1, 0)), 0.2, 0.5, '#f3d9a4'));
            glows.push(over.x, over.y - 0.2, over.z);
          }
        }
      }
      if (deco) {
        // The truss that keeps the road from swaying.
        const bays = Math.max(1, Math.round(len / 7.6));
        const deep = 7.4;
        // Where the road comes ashore there's no room for one.
        const buried = (t: number) => ground(...along(t, 0)) > up(t) - deep;
        for (const s of [-1, 1]) {
          const off = (s * b.width) / 2;
          for (const h of [-0.7, -deep]) if (h > -1 || !buried(0) || !buried(1)) parts.push(beam(at(along(0, off), a[2] + h), at(along(1, off), c[2] + h), 0.8, 0.5, STEEL));
          for (let j = 0; j < bays; j++) {
            const [t, u] = [j / bays, (j + 1) / bays];
            if (buried(t)) continue;
            parts.push(beam(at(along(t, off), up(t) - deep), at(along(t, off), up(t) - 0.7), 0.35, 0.35, STEEL));
            parts.push(j % 2 ? beam(at(along(t, off), up(t) - deep), at(along(u, off), up(u) - 0.7), 0.3, 0.3, STEEL) : beam(at(along(t, off), up(t) - 0.7), at(along(u, off), up(u) - deep), 0.3, 0.3, STEEL));
          }
        }
      } else for (const s of [-1, 1]) parts.push(beam(at(along(0, (s * b.width) / 2), a[2] + 0.4 - drop), at(along(1, (s * b.width) / 2), c[2] + 0.4 - drop), 0.9, 0.35, b.color ?? '#a7a59f'));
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
      if (k % 4 === 0 && !hung(p) && !(b.arches ?? []).some(([f, g]) => Math.hypot(p[0] - (f[0] + g[0]) / 2, p[1] - (f[1] + g[1]) / 2) < Math.hypot(g[0] - f[0], g[1] - f[1]) / 2 + 6)) {
        const low = ground(...p) - 1;
        const high = up(t) - 1 - (b.decks - 1) * DECK_GAP;
        if (deco) {
          if (high - low > 9) parts.push(...trestle(along(t, 0), side, low, high - 7, b.width * 0.42));
        } else if (high - low > 3) for (const s of [-1, 1]) parts.push(beam(at(along(t, s * b.width * 0.32), low), at(along(t, s * b.width * 0.32), high), 1.8, 1.8, '#94918b'));
      }
    }
  }

  /** A steel tower on four legs, holding up the road on dry land. */
  function trestle(p: Point, side: Point, low: number, high: number, half: number): THREE.BufferGeometry[] {
    const out: THREE.BufferGeometry[] = [];
    const leg = (k: number, j: number, y: number) => at([p[0] + side[0] * k * half + side[1] * j * 5, p[1] + side[1] * k * half - side[0] * j * 5], y);
    const tiers = Math.max(1, Math.round((high - low) / 12));
    const y = (i: number) => low + ((high - low) * i) / tiers;
    for (const k of [-1, 1]) for (const j of [-1, 1]) out.push(beam(leg(k, j, low), leg(k, j, high), 1, 1, STEEL), beam(leg(k, j, low - 2), leg(k, j, low + 1.8), 3, 3, '#b9b3a6'));
    for (let i = 0; i < tiers; i++) {
      for (const k of [-1, 1]) out.push(beam(leg(k, -1, y(i)), leg(k, 1, y(i + 1)), 0.4, 0.4, STEEL), beam(leg(k, 1, y(i)), leg(k, -1, y(i + 1)), 0.4, 0.4, STEEL), beam(leg(k, -1, y(i + 1)), leg(k, 1, y(i + 1)), 0.6, 0.5, STEEL));
      for (const j of [-1, 1]) out.push(beam(leg(-1, j, y(i)), leg(1, j, y(i + 1)), 0.4, 0.4, STEEL), beam(leg(1, j, y(i)), leg(-1, j, y(i + 1)), 0.4, 0.4, STEEL), beam(leg(-1, j, y(i + 1)), leg(1, j, y(i + 1)), 0.6, 0.5, STEEL));
    }
    return out;
  }

  for (const [f, g] of b.arches ?? []) {
    const len = Math.hypot(g[0] - f[0], g[1] - f[1]);
    const n: Point = [-(g[1] - f[1]) / len, (g[0] - f[0]) / len];
    const steps = 14;
    const foot = Math.max(ground(...f), ground(...g)) + 15;
    // Two ribs, one above the other, on each side of the road.
    const spot = (i: number, s: number, rib: number) => {
      const t = i / steps;
      const p: Point = [f[0] + (g[0] - f[0]) * t + n[0] * s * b.width * 0.42, f[1] + (g[1] - f[1]) * t + n[1] * s * b.width * 0.42];
      const crown = deckAt(p) - 11.5;
      return { p, up: foot + (crown - foot) * 4 * t * (1 - t) + rib * (3 + 3 * Math.abs(1 - 2 * t)) };
    };
    for (let i = 0; i <= steps; i++) {
      for (const s of [-1, 1]) {
        const [low, high] = [spot(i, s, 0), spot(i, s, 1)];
        const deck = deckAt(low.p) - 7.4;
        parts.push(beam(at(low.p, low.up), at([low.p[0] + 0.01, low.p[1]], Math.max(deck, high.up)), 0.6, 0.6, STEEL));
        if (i === steps) continue;
        const [low2, high2] = [spot(i + 1, s, 0), spot(i + 1, s, 1)];
        parts.push(beam(at(low.p, low.up), at(low2.p, low2.up), 1.3, 1, STEEL), beam(at(high.p, high.up), at(high2.p, high2.up), 1, 1, STEEL), beam(at(low.p, low.up), at(high2.p, high2.up), 0.45, 0.45, STEEL));
      }
      parts.push(beam(at(spot(i, -1, 0).p, spot(i, -1, 0).up), at(spot(i, 1, 0).p, spot(i, 1, 0).up), 0.7, 0.7, STEEL));
    }
    // The far foot stands against a pylon. This one needs its own.
    for (const s of [-1, 1]) parts.push(beam(at(spot(0, s, 0).p, ground(...f) - 3), at([spot(0, s, 0).p[0] + 0.01, spot(0, s, 0).p[1]], deckAt(f) - 7.4), 5, 7, '#c3bcad'));
  }

  supports.forEach((s, i) => {
    const near = supports[i + 1] ?? supports[i - 1];
    const len = Math.hypot(near.at[0] - s.at[0], near.at[1] - s.at[1]);
    const d: Point = [(near.at[0] - s.at[0]) / len, (near.at[1] - s.at[1]) / len];
    const n: Point = [-d[1], d[0]];
    const off = (k: number, f = 0): Point => [s.at[0] + n[0] * k + d[0] * f, s.at[1] + n[1] * k + d[1] * f];
    const half = b.width / 2 + 1.6;
    if (s.anchor && deco) {
      // Tall concrete pylons on both sides of the road, joined by a wall under it.
      const deck = deckAt(s.at);
      const foot = ground(...s.at) - 3;
      const pale = '#c3bcad';
      for (const k of [-1, 1]) {
        const mid = off(k * (b.width / 2 + 3.4));
        [[9, 6.4, deck - 9], [7.6, 5.4, deck + 1.5], [6.2, 4.4, deck + 6.5], [4.6, 3.2, deck + 8]].forEach(([long, wide, top], j) => {
          const from = j ? [deck - 9, deck + 1.5, deck + 6.5][j - 1] : foot;
          parts.push(beam(at([mid[0] - d[0] * long, mid[1] - d[1] * long], (from + top) / 2), at([mid[0] + d[0] * long, mid[1] + d[1] * long], (from + top) / 2), top - from, wide, pale));
        });
        // Upright grooves, like the towers have.
        for (const x of [-5, -1.7, 1.7, 5]) parts.push(beam(at([mid[0] + d[0] * (x - 0.5), mid[1] + d[1] * (x - 0.5)], (foot + deck) / 2 - 4), at([mid[0] + d[0] * (x + 0.5), mid[1] + d[1] * (x + 0.5)], (foot + deck) / 2 - 4), deck - foot - 12, 7, '#aaa294'));
      }
      parts.push(beam(at(off(0, -5), (foot + deck - 9) / 2), at(off(0, 5), (foot + deck - 9) / 2), deck - 9 - foot, b.width + 4, pale));
      return;
    }
    if (s.anchor) {
      parts.push(beam(at(off(0, -14), s.top / 2 - 2), at(off(0, 14), s.top / 2 - 2), s.top + 4, b.width + 8, '#a5a29b'));
      return;
    }
    if (s.drawn) return;
    if (deco) {
      const place = (g: THREE.BufferGeometry) => g.applyMatrix4(new THREE.Matrix4().makeBasis(new THREE.Vector3(d[0], 0, -d[1]), new THREE.Vector3(0, 1, 0), new THREE.Vector3(-n[0], 0, n[1])).setPosition(s.at[0], 0, -s.at[1]));
      towers.push(...decoTower(b, s.top, deckAt(s.at), place));
      // The pier stands in the water.
      parts.push(place(paint(new THREE.CylinderGeometry(1, 1.04, 19, 28).toNonIndexed().scale(15, 1, b.width / 2 + 11.4).translate(0, 3.5, 0), '#b9b3a6')));
      return;
    }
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
      const off = s * (b.width / 2 + (deco ? 0.4 : 1));
      for (let k = 0; k < steps; k++) {
        const [a, c] = [spot(k, off), spot(k + 1, off)];
        parts.push(beam(at(a.at, a.up), at(c.at, c.up), 0.75, 0.75, STEEL));
        const deck = deckAt(a.at);
        if (k && a.up > deck + 1) {
          parts.push(beam(at(a.at, deck), at([a.at[0] + 0.01, a.at[1]], a.up), 0.14, 0.14, STEEL));
          if (b.strung) cables.push({ x: a.at[0], z: -a.at[1], along: gone + (k / steps) * len, low: deck, high: a.up, side: s });
        }
      }
    }
    gone += len;
  }

  const mesh = new THREE.Mesh(merge(parts), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.6, metalness: 0.15 }));
  mesh.castShadow = mesh.receiveShadow = true;
  const out: THREE.Object3D[] = [mesh];
  if (towers.length) {
    const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.55, metalness: 0.1, emissive: '#c8401c' });
    m.onBeforeRender = () => (m.emissiveIntensity = night.value * 0.16);
    const tall = new THREE.Mesh(merge(towers), m);
    tall.castShadow = tall.receiveShadow = true;
    out.push(tall);
  }
  if (glows.length) {
    const bulbs = new THREE.PointsMaterial({ color: '#ffb765', size: 1.6, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending });
    bulbs.onBeforeRender = () => (bulbs.opacity = night.value);
    out.push(new THREE.Points(new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(glows, 3)), bulbs));
  }
  if (cables.length) out.push(lightShow(cables, night));
  return out;
}

/** A hanger that carries lights: where it stands, how far along the bridge, and its foot and top. */
interface Strand { x: number; z: number; along: number; low: number; high: number; side: number }

/**
 * Thousands of white LEDs down the hangers, each one dimmed by itself, after Leo Villareal's Bay Lights.
 * Scenes follow one another through the night, the same for everyone watching, with a twinkle under them all.
 */
function lightShow(strands: Strand[], night: { value: number }): THREE.Points {
  const [at, seat]: [number[], number[]] = [[], []];
  strands.forEach((s, i) => {
    for (let y = s.low + 1; y < s.high; y += 1.1) {
      at.push(s.x, y, s.z);
      seat.push(s.along, y - s.low, (y - s.low) / (s.high - s.low), i + s.side * 0.5);
    }
  });
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(at, 3));
  g.setAttribute('seat', new THREE.Float32BufferAttribute(seat, 4));
  const seconds = { value: 0 };
  const m = new THREE.ShaderMaterial({
    uniforms: { night, uSeconds: seconds, uTall: { value: 800 } },
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    vertexShader: `
      attribute vec4 seat;
      uniform float uSeconds, uTall, night;
      varying float vLit;
      float dice(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
      float grain(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(dice(i), dice(i + vec2(1.0, 0.0)), f.x), mix(dice(i + vec2(0.0, 1.0)), dice(i + 1.0), f.x), f.y); }
      // Each light flashes to its own clock: up at once, then a slow fade.
      float twinkle(vec2 id, float rate, float share) {
        float t = uSeconds * rate * (0.6 + 0.8 * dice(id + 3.1)) + dice(id) * 50.0;
        float on = step(1.0 - share, dice(id + floor(t)));
        return on * exp(-fract(t) * 4.0);
      }
      float scene(int k, vec4 s, vec2 id) {
        float t = uSeconds;
        // Broad waves rolling from the city to the island.
        if (k == 0) return pow(0.5 + 0.5 * sin(s.x * 0.011 - t * 0.9 + sin(s.y * 0.05) * 0.7), 6.0);
        // Rain, a drop to each cable.
        if (k == 1) { float d = fract(s.y / 60.0 + t * (0.16 + 0.2 * dice(vec2(s.w, 1.0))) + dice(vec2(s.w, 2.0))); return pow(1.0 - d, 6.0); }
        // Rings spreading over the water like dropped stones.
        if (k == 2) { float c = floor(t / 6.0); vec2 o = vec2(dice(vec2(c, 1.0)) * 2900.0, 25.0); float r = length((s.xy - o) * vec2(1.0, 2.2)); float f = fract(t / 6.0); return exp(-pow((r - f * 1100.0) / 60.0, 2.0)) * (1.0 - f * 0.7) * 1.3; }
        // Curtains swaying like the northern lights: the lit part of every cable rises and falls.
        if (k == 3) { float top = 0.5 + 0.3 * sin(s.x * 0.006 + t * 0.5) + 0.2 * sin(s.x * 0.017 - t * 0.37); return smoothstep(top, top - 0.12, s.z) * (0.25 + 0.75 * smoothstep(top - 0.35, top, s.z)); }
        // Two comets crossing, each with a long tail.
        if (k == 4) {
          float ahead = mod(t * 190.0, 4200.0) - s.x;
          float back = s.x - (3300.0 - mod(t * 150.0 + 1500.0, 4200.0));
          float one = step(0.0, ahead) * exp(-ahead / 210.0) * exp(-pow((s.z - 0.5 - 0.3 * sin(s.x * 0.004)) * 3.0, 2.0));
          float two = step(0.0, back) * exp(-back / 170.0) * exp(-pow((s.z - 0.5 + 0.3 * sin(s.x * 0.005)) * 3.0, 2.0));
          return max(one, two) * 1.3;
        }
        // Shoals gliding both ways.
        if (k == 5) {
          float a = smoothstep(0.62, 0.74, grain(vec2(s.x * 0.014 - t * 0.55, s.y * 0.06)));
          float b = smoothstep(0.66, 0.78, grain(vec2(s.x * 0.014 + t * 0.42 + 40.0, s.y * 0.06 + 9.0)));
          return max(a, b);
        }
        // Drifting clouds of glitter.
        if (k == 6) return (0.3 + twinkle(id, 1.9, 0.7)) * smoothstep(0.5, 0.7, grain(vec2(s.x * 0.007 - t * 0.2, s.y * 0.03 + t * 0.06)));
        // The whole bridge breathing out from its middle.
        float d = abs(s.x - 1450.0) / 1450.0;
        return pow(0.5 + 0.5 * sin(d * 7.0 - t * 1.3), 4.0) * smoothstep(1.15, 0.2, d * 0.7 + s.z * 0.4);
      }
      void main() {
        vec2 id = vec2(seat.w, floor(seat.y));
        // Twenty seconds each, melting into the next.
        float turn = uSeconds / 20.0;
        int k = int(mod(floor(turn), 8.0));
        int l = int(mod(floor(turn) + 1.0, 8.0));
        float lit = mix(scene(k, seat, id), scene(l, seat, id), smoothstep(0.88, 1.0, fract(turn)));
        // Enough left on everywhere to see the shape of the bridge, but dark enough for the show to stand out.
        lit = max(lit, 0.3 * twinkle(id + 71.0, 0.8, 0.05)) + 0.03;
        vec4 eye = modelViewMatrix * vec4(position, 1.0);
        gl_Position = projectionMatrix * eye;
        // From across the bay a light is smaller than a pixel, so it's drawn as one, dimmed to match.
        float size = 0.42 * uTall * projectionMatrix[1][1] / max(1.0, -eye.z);
        gl_PointSize = clamp(size, 1.7, 22.0);
        // Far off, many lights land on each pixel and add up, so each gives less. Otherwise it's all one white wall.
        vLit = lit * night * clamp(size * size * 7.0, 0.05, 1.0);
      }`,
    fragmentShader: `
      varying float vLit;
      void main() {
        float r = length(gl_PointCoord - 0.5) * 2.0;
        float spot = smoothstep(1.0, 0.25, r) * 0.6 + smoothstep(0.45, 0.0, r);
        if (vLit < 0.01) discard;
        gl_FragColor = vec4(vec3(1.0, 0.96, 0.88) * vLit * spot * 1.9, 1.0);
      }`,
  });
  const points = new THREE.Points(g, m);
  const screen = new THREE.Vector2();
  points.onBeforeRender = (renderer) => {
    seconds.value = (Date.now() / 1000) % 25200;
    m.uniforms.uTall.value = renderer.getDrawingBufferSize(screen).y / 2;
  };
  return points;
}

/** A tower like the Golden Gate's: two fluted legs that step in four times, tied by deep portals. Along the road is x. */
function decoTower(b: Bridge, top: number, deck: number, place: (g: THREE.BufferGeometry) => THREE.BufferGeometry): THREE.BufferGeometry[] {
  const out: THREE.BufferGeometry[] = [];
  const steel = b.color ?? '#b5432c';
  const block = (long: number, high: number, wide: number, x: number, y: number, z: number, shade = 1) => out.push(place(paint(new THREE.BoxGeometry(long, high, wide).translate(x, y, z), steel, shade)));
  const from = 13;
  const rises = [0, 0.29, 0.52, 0.7, 0.86, 1].map((t) => from + (top - from) * t);
  const half = b.width / 2 + 2.4;
  for (const s of [-1, 1]) {
    for (let k = 0; k < 5; k++) {
      const [low, high] = [rises[k], rises[k + 1]];
      const [long, wide] = [10.6 - k * 1.05, 5.4 - k * 0.45];
      const y = (low + high) / 2;
      // Corners cut back in steps make the long upright lines you see from the road.
      block(long, high - low, wide * 0.52, 0, y, s * half);
      block(long * 0.8, high - low, wide * 0.78, 0, y, s * half, 0.93);
      block(long * 0.56, high - low, wide, 0, y, s * half, 1.05);
      for (const x of [-0.18, 0, 0.18]) block(long * 0.07, high - low, wide + 0.3, long * x, y, s * half, 0.86);
      block(long + 0.7, 1.1, wide + 0.7, 0, high - 0.5, s * half, 1.08);
    }
    block(5, 4, 3.4, 0, top + 1.4, s * half);
  }
  const between = half * 2 - 3.6;
  // Below the road the legs are cross-braced. Above it, each portal is shallower than the last.
  const cross = (low: number, high: number) => {
    const long = Math.hypot(between, high - low);
    for (const s of [-1, 1]) for (const x of [-2.6, 2.6]) out.push(place(paint(new THREE.BoxGeometry(1.1, 1.5, long).rotateX(s * Math.atan2(high - low, between)).translate(x, (low + high) / 2, 0), steel, 0.95)));
    block(7, 2, between, 0, high, 0);
  };
  cross(from + 1, 38);
  cross(38, deck - 9);
  [[0.5, 11], [0.69, 9.6], [0.845, 8.4], [0.965, 7.4]].forEach(([t, deep]) => {
    const y = from + (top - from) * t;
    block(6.4, deep, between, 0, y, 0);
    block(7.2, 1.1, between, 0, y + deep / 2, 0, 1.08);
    block(7.2, 1.1, between, 0, y - deep / 2, 0, 1.08);
    // Upright ribs and stepped brackets in the corners.
    for (let k = -5; k <= 5; k++) block(7, deep * 0.84, 0.55, 0, y, (k / 11) * between, 0.86);
    for (const s of [-1, 1]) for (let k = 0; k < 4; k++) block(5.6, 1.5, 3.6 - k * 0.85, 0, y - deep / 2 - 1.1 - k * 1.5, s * (between / 2 - (3.6 - k * 0.85) / 2), 0.97);
  });
  return out;
}

const share = (b: Bridge) => (b.walk
  ? [-0.42, -0.25, -0.083, 0.083, 0.25, 0.42].map((s) => ({ off: Math.abs(s) * (b.width - b.walk! * 2 - 1.6), way: s > 0 ? 1 : -1 }))
  : [-0.32, -0.1, 0.12, 0.34].map((s) => ({ off: s * b.width, way: 1 })));
const raised = (b: Bridge, way: number, off: number, speed: number, gap: number, seed: number): Lane => {
  const points = way > 0 ? [...b.points].reverse() : b.points;
  const l = lane(points.map((p): Point => [p[0], p[1]]), off, speed, gap, seed)!;
  l.ups = points.map((p) => p[2]);
  return l;
};
/** People crossing on foot, on the bridges that let them. */
export const bridgeWalks = (bridges: Bridge[]): Lane[] =>
  bridges.flatMap((b, i) => (b.walk ? [1, -1].flatMap((way) => [0, 1].map((k) => raised(b, way, b.width / 2 - 0.9 - k * 1.4, 1.25 + k * 0.1, 46, 71_000 + i * 10 + k + way))) : []));

/** Traffic over the top deck. */
export function bridgeLanes(bridges: Bridge[]): Lane[] {
  return bridges.flatMap((b, i) => share(b).map(({ off, way }, k) => raised(b, way, off, 19 + k, 42, 70_000 + i * 10 + k)));
}
