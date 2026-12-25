import * as THREE from 'three';
import type { RouteKind } from '../geo/types.ts';
import { merge, pane, piece, type Room } from '../scene/shapes.ts';
import { BLACK, block, CHROME, GLOSS, hollows, LAMP, type Look, RED, sheet, slab, wheel } from './cars.ts';
import type { Machine } from './cycles.ts';
import { keep } from './figures.ts';
import { loft } from './vehicles.ts';

/**
 * Buses, trams, streetcars, cable cars and the fire engine, as seen from close by. Everything
 * faces +x, stands on y = 0, and is measured in metres. `vehicles.ts` has the plainer ones for far off.
 */
const lerp = THREE.MathUtils.lerp;
const AMBER = { color: '#1b1306', glow: '#ff9d2e' };
const RUBBER = { color: '#17181a', shine: 0.1 };
const STEEL = { color: '#aab0b4', shine: 0.75 };

interface Body {
  /** Front and back ends, and the width. */
  front: number;
  back: number;
  width: number;
  /** Heights of the skirt, window sills, window tops and roof, and how low the windscreen comes. */
  low: number;
  sill: number;
  head: number;
  roof: number;
  screen: number;
  /** How far the corners curve, along and across. */
  nose: [number, number];
  tail: [number, number];
  /** How rounded the roof's edge is. */
  round: number;
  /** How far the walls lean in, for each metre above the sills. */
  tilt: number;
  /** How far the windscreen leans back, for each metre. */
  rake?: number;
  paint: { lower: Look; upper: Look; roof: Look; stripe: Look };
  axles: number[];
  wheel: number;
  /** Middles of the doorways on the kerb side, or on both. */
  doors: number[];
  both?: boolean;
  /** How far apart the window posts are. */
  bay: number;
  room: Partial<Room>;
}

/** A body wrapped round a floor plan with curved corners. */
class Shell {
  readonly b: Body;
  readonly parts: THREE.BufferGeometry[] = [];
  /** Round the outside from the back: along, across, and which way it faces. */
  private rim: [x: number, z: number, nx: number, nz: number][] = [];
  readonly room: Room;
  readonly half: number;
  constructor(b: Body) {
    this.b = b;
    const w = (this.half = b.width / 2);
    const corner = (cx: number, cz: number, rx: number, rz: number, from: number) => {
      const n = 9;
      for (let i = 0; i <= n; i++) {
        const a = from + (i / n) * (Math.PI / 2);
        const m = new THREE.Vector2(Math.cos(a) / rx, Math.sin(a) / rz).normalize();
        this.rim.push([cx + Math.cos(a) * rx, cz + Math.sin(a) * rz, m.x, m.y]);
      }
    };
    const side = (from: number, to: number, z: number) => {
      const xs = new Set<number>();
      const n = Math.ceil(Math.abs(from - to) / 0.8);
      for (let i = 1; i < n; i++) xs.add(lerp(from, to, i / n));
      for (const a of b.axles) for (let i = 0; i <= 12; i++) xs.add(a + Math.cos((i / 12) * Math.PI) * this.arch * 0.9999);
      for (const a of b.axles) for (const s of [-1, 1]) xs.add(a + s * (this.arch + 0.004));
      const sorted = [...xs].filter((x) => x < Math.max(from, to) && x > Math.min(from, to)).sort((p, q) => (from > to ? q - p : p - q));
      for (const x of sorted) this.rim.push([x, z, 0, Math.sign(z)]);
    };
    const [nx, nz] = b.nose;
    const [tx, tz] = b.tail;
    corner(b.front - nx, w - nz, nx, nz, 0);
    side(b.front - nx, b.back + tx, w);
    corner(b.back + tx, w - tz, tx, tz, Math.PI / 2);
    corner(b.back + tx, -(w - tz), tx, tz, Math.PI);
    side(b.back + tx, b.front - nx, -w);
    corner(b.front - nx, -(w - nz), nx, nz, Math.PI * 1.5);
    this.rim.push(this.rim[0]);
    const first = b.front - 1.35;
    this.room = { first, rows: Math.max(1, Math.floor((first - b.back - 0.7) / 0.86)), aside: w * 0.6, half: w - 0.06, belt: b.sill + 0.02, roof: b.roof - 0.2, crowd: 0.42, lit: true, ...b.room };
  }
  get arch() { return this.b.wheel * 1.16; }
  private inset(y: number) {
    const { sill, roof, round, tilt } = this.b;
    const up = Math.max(0, y - sill) * tilt;
    const over = y - (roof - round);
    return up + (over > 0 ? round * (1 - Math.sqrt(Math.max(0, 1 - (over / round) ** 2))) : 0);
  }
  /** A point on the skin. */
  at(i: number, y: number, out = 0): [number, number, number] {
    const [x, z, nx, nz] = this.rim[i];
    const d = out - this.inset(y);
    const lean = nx > 0 ? (this.b.rake ?? 0) * Math.max(0, y - this.b.screen) * nx : 0;
    return [x + nx * d - lean, y, z + nz * d];
  }
  private skirt(x: number, z: number) {
    if (Math.abs(z) > this.half - 0.01) for (const a of this.b.axles) {
      const d = Math.abs(x - a);
      if (d < this.arch) return this.b.wheel + Math.sqrt(this.arch ** 2 - d * d);
    }
    return this.b.low;
  }
  /** The window line, which dips at the windscreen. */
  private line(i: number) {
    const [, , nx] = this.rim[i];
    return lerp(this.b.sill, this.b.screen, THREE.MathUtils.smoothstep(nx, 0.25, 0.6));
  }
  /** A strip all the way round, or round part of it. */
  band(y0: (i: number) => number, y1: (i: number) => number, look: Look | null, out = 0, nv = 1, keepIf: (i: number) => boolean = () => true) {
    let from = -1;
    for (let i = 0; i <= this.rim.length; i++) {
      const on = i < this.rim.length && keepIf(i);
      if (on && from < 0) from = i;
      if (!on && from >= 0) {
        const [a, n] = [from, i - 1 - from];
        from = -1;
        if (n < 1) continue;
        const g = sheet((u, v) => { const k = a + Math.round(u * n); return this.at(k, lerp(y0(k), y1(k), v), out); }, n, nv, true);
        this.parts.push(look ? piece(g, look) : pane(g, this.room));
      }
    }
  }
  /** A patch lying on one side: s is 1 for the kerb side. */
  side(x0: number, x1: number, y0: number, y1: number, s: number, look: Look | null, out = 0.006, nv = 1) {
    const g = sheet((u, v) => { const y = lerp(y0, y1, v); return [lerp(x0, x1, u), y, s * (this.half - this.inset(y) + out)]; }, 1, nv, s < 0 === x1 < x0 ? false : true);
    this.parts.push(look ? piece(g, look) : pane(g, this.room));
  }
  add(...g: THREE.BufferGeometry[]) { this.parts.push(...g); }

  build(): this {
    const { b, rim } = this;
    const { paint } = b;
    const nx = (i: number) => rim[i][2];
    this.band((i) => this.skirt(rim[i][0], rim[i][1]), (i) => this.line(i), paint.lower, 0, 2);
    this.band((i) => this.line(i), () => b.head, null, -0.012, 2);
    this.band(() => b.head, () => b.roof, paint.upper, 0, 7);
    // The roof itself, gently crowned.
    const mid = (b.front + b.back) / 2;
    const n = rim.length - 1;
    this.add(piece(sheet((u, v) => {
      const [x, , z] = this.at(Math.round(u * n), b.roof);
      const cx = THREE.MathUtils.clamp(x, mid - (b.front - b.back) / 2 + this.half, mid + (b.front - b.back) / 2 - this.half);
      return [lerp(x, cx, v), b.roof + 0.05 * (1 - (1 - v) ** 2), z * (1 - v)];
    }, n, 3, true), paint.roof));
    // Rubber round the glass, and a coloured line under it.
    this.band((i) => this.line(i) - 0.03, (i) => this.line(i) + 0.02, BLACK, 0.004);
    this.band(() => b.head - 0.03, () => b.head + 0.02, BLACK, 0.004);
    this.band(() => b.sill - 0.2, () => b.sill - 0.09, paint.stripe, 0.006, 1, (i) => nx(i) < 0.3);
    this.band((i) => this.skirt(rim[i][0], rim[i][1]), (i) => Math.max(this.skirt(rim[i][0], rim[i][1]), b.low + 0.07), BLACK, 0.008, 1, (i) => this.skirt(rim[i][0], rim[i][1]) === b.low);
    // Corner posts, then posts between the windows.
    this.band((i) => this.line(i), () => b.head, paint.upper, 0.004, 2, (i) => nx(i) < (b.nose[0] > 0.6 ? 0.2 : 0.42) && nx(i) > 0.02);
    this.band(() => b.sill, () => b.head, paint.upper, 0.004, 2, (i) => nx(i) > -0.8 && nx(i) < -0.02);
    const [x0, x1] = [b.back + b.tail[0], b.front - b.nose[0]];
    const bays = Math.round((x1 - x0) / b.bay);
    for (let i = 0; i <= bays; i++) for (const s of [1, -1]) {
      const x = lerp(x0, x1, i / bays);
      if (s === 1 || b.both ? b.doors.some((d) => Math.abs(d - x) < 0.72) : false) continue;
      this.side(x - 0.045, x + 0.045, b.sill, b.head, s, paint.upper, 0.005);
      // Vents that open along the top.
      if (i < bays) this.side(x + 0.05, lerp(x0, x1, (i + 1) / bays) - 0.05, b.head - 0.3, b.head - 0.275, s, BLACK, 0.002);
    }
    for (const x of b.doors) for (const s of b.both ? [1, -1] : [1]) {
      const [low, high] = [b.low + 0.06, b.head + 0.03];
      this.side(x - 0.68, x + 0.68, low - 0.04, high + 0.05, s, GLOSS, 0.009, 3);
      for (const k of [-1, 1]) {
        const c = x + k * 0.32;
        this.side(c - 0.25, c + 0.25, low + 0.14, high - 0.06, s, null, 0.014, 3);
        this.add(piece(new THREE.CapsuleGeometry(0.014, 0.75, 3, 6).translate(x + k * 0.09, b.sill + 0.05, s * (this.half + 0.035)), { color: '#e0b01e', shine: 0.6 }));
      }
      this.add(piece(block(1.3, 0.03, 0.06, x, b.low + 0.02, s * (this.half + 0.02)), { color: '#e0b01e', shine: 0.4 }));
    }
    this.add(...hollows(b.axles, this.arch, b.wheel, this.half, 14), piece(block(b.front - b.back - 0.5, 0.1, b.width - 0.75, mid, b.low + 0.08), BLACK));
    // Seams between the side panels.
    for (let x = x0 + 0.5; x < x1; x += b.bay) for (const s of [1, -1]) if (b.axles.every((a) => Math.abs(x - a) > this.arch + 0.05) && !(s > 0 && b.doors.some((d) => Math.abs(d - x) < 0.75))) this.side(x, x + 0.012, b.low + 0.08, b.sill - 0.22, s, { color: '#6e7376', shine: 0.3 }, 0.003);
    return this;
  }
  /** Wheels standing where the axles are. */
  wheels(rim: 'steel' | 'five' = 'steel', chrome = false): Machine['wheels'] {
    const { axles, wheel: r, front, back } = this.b;
    return axles.flatMap((x) => [1, -1].map((s) => {
      const z = s * (this.half - 0.15);
      return { front: x > (front + back) / 2, at: [x, r, z] as [number, number, number], parts: wheel({ wheel: r, half: 1, rim, chrome }, 0).map((g) => (s > 0 ? g : g.rotateY(Math.PI)).translate(x, r, z)) };
    }));
  }
  /** Lit letters over the windscreen, too far away to read. */
  sign(y: number, x: number, wide: number, high = 0.2) {
    this.add(piece(block(0.04, high + 0.08, wide + 0.16, x, y), GLOSS));
    const words = [0.16, 0.05, 0.2, 0.14, 0.24, 0.05, 0.18];
    const all = words.reduce((a, b) => a + b, 0);
    let z = -wide / 2;
    words.forEach((w, i) => { const l = (w / all) * wide; if (i !== 1 && i !== 5) this.add(piece(block(0.02, high, l * 0.86, x + 0.022, y, z + l / 2), AMBER)); z += l; });
  }
  lamps(y: number, z: number, x: number, r = 0.09) {
    for (const s of [1, -1]) this.add(piece(new THREE.CylinderGeometry(r + 0.02, r + 0.02, 0.05, 20).rotateZ(Math.PI / 2).translate(x, y, s * z), CHROME), piece(new THREE.SphereGeometry(r, 18, 8, 0, Math.PI * 2, 0, Math.PI / 2).rotateZ(-Math.PI / 2).scale(0.35, 1, 1).translate(x + 0.022, y, s * z), LAMP));
  }
  wipers(x: number, y: number, aside = 0.55) {
    for (const z of [aside, -aside]) this.add(piece(new THREE.CapsuleGeometry(0.011, 0.72, 2, 5).rotateX(1.15).translate(x, y, z), BLACK));
  }
  mirrors(x: number, y: number) {
    for (const s of [1, -1]) this.add(
      piece(new THREE.CapsuleGeometry(0.018, 0.34, 3, 6).rotateX(Math.PI / 2).rotateY(s * 0.5).translate(x, y + 0.2, s * (this.half + 0.02)), BLACK),
      piece(new THREE.CapsuleGeometry(0.085, 0.2, 4, 10).scale(0.6, 1, 1.05).translate(x + 0.08, y, s * (this.half + 0.19)), BLACK),
      piece(new THREE.CapsuleGeometry(0.068, 0.19, 4, 10).scale(0.1, 1, 1).translate(x + 0.028, y, s * (this.half + 0.19)), { color: '#9fb5c2', shine: 1 }));
  }
}
const box = (l: number, h: number, w: number, x: number, y: number, z: number, look: Look) => piece(block(l, h, w, x, y, z), look);
const rod = (r: number, from: [number, number, number], to: [number, number, number], look: Look, n = 8) => {
  const [a, b] = [new THREE.Vector3(...from), new THREE.Vector3(...to)];
  const d = b.clone().sub(a);
  return piece(new THREE.CylinderGeometry(r, r, d.length(), n).applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize())).translate(...a.add(b).multiplyScalar(0.5).toArray()), look);
};
const whole = (s: Shell) => merge([...s.parts, ...s.wheels().flatMap((w) => w.parts)]);

/** A low-floor city bus. */
function bus(): THREE.BufferGeometry {
  const white = { color: '#dfe2e3', shine: 0.85 };
  const s = new Shell({
    front: 6, back: -6, width: 2.55, low: 0.3, sill: 1.3, head: 2.42, roof: 2.98, screen: 0.98, nose: [0.38, 0.5], tail: [0.2, 0.24], round: 0.22, tilt: 0.035, rake: 0.05,
    paint: { lower: { color: '#c3c8cb', shine: 0.85 }, upper: white, roof: { color: '#e9ebeb', shine: 0.4 }, stripe: { color: '#b3202a', shine: 0.85 } },
    axles: [3.4, -3.2], wheel: 0.47, doors: [4.86, -0.75], bay: 1.42, room: {},
  }).build();
  s.sign(2.66, 5.93, 1.5);
  s.add(box(1.5, 0.24, 0.03, 3.7, 2.62, 1.235, GLOSS), box(0.3, 0.16, 0.012, 3.15, 2.62, 1.252, AMBER), box(0.75, 0.13, 0.012, 3.85, 2.62, 1.252, AMBER));
  s.lamps(0.72, 0.92, 5.985, 0.085);
  s.lamps(0.72, 0.68, 5.995, 0.07);
  s.wipers(6.02, 1.22);
  s.mirrors(5.86, 1.95);
  s.add(piece(slab(6.09, 5.7, 0.28, 0.52, 1.24, 0.05, 18), BLACK), piece(slab(-5.75, -6.1, 0.3, 0.55, 1.24, 0.05, 18), BLACK));
  // A rack for two bikes, folded up.
  const rack = { color: '#c9cdd0', shine: 0.85 };
  for (const y of [0.62, 1.12]) s.add(rod(0.018, [6.2, y, -0.8], [6.2, y, 0.8], rack));
  for (const z of [-0.8, -0.27, 0.27, 0.8]) s.add(rod(0.018, [6.2, 0.62, z], [6.2, 1.12, z], rack));
  s.add(rod(0.02, [6.02, 0.6, -0.4], [6.2, 0.62, -0.4], rack), rod(0.02, [6.02, 0.6, 0.4], [6.2, 0.62, 0.4], rack));
  // The engine's door and grille, tail lamps and a high brake light.
  s.add(box(0.02, 0.62, 1.7, -6.005, 0.92, 0, { color: '#a7adb1', shine: 0.6 }));
  for (let i = 0; i < 8; i++) s.add(box(0.03, 0.03, 1.5, -6.012, 0.68 + i * 0.066, 0, BLACK));
  for (const z of [1.08, -1.08]) for (const [y, look] of [[0.78, RED], [0.98, RED], [1.17, { color: '#d98a1f', shine: 0.9, glow: '#8a5210' }]] as const) s.add(piece(new THREE.SphereGeometry(0.075, 14, 8).scale(0.45, 1, 1).translate(-5.99, y, z), look));
  s.add(box(0.03, 0.05, 0.5, -5.97, 2.56, 0, RED));
  // Air conditioning and batteries under covers on the roof.
  s.add(piece(slab(-0.9, -4.6, 2.96, 3.3, 0.98, 0.12, 20), { color: '#d6dadb', shine: 0.5 }), piece(slab(3.6, 0.2, 2.96, 3.2, 0.92, 0.1, 20), { color: '#d6dadb', shine: 0.5 }));
  for (const x of [-1.8, -3.6]) s.add(piece(new THREE.CylinderGeometry(0.36, 0.36, 0.05, 24).translate(x, 3.32, 0), BLACK));
  for (const x of [5.4, 0.2, -5.4]) for (const z of [1.285, -1.285]) s.add(box(0.12, 0.05, 0.02, x, 0.72, z, { color: '#e08a1e', shine: 0.8, glow: '#a35a10' }));
  return whole(s);
}

const bogie = (xs: number[], wide = 0.72): THREE.BufferGeometry[] => xs.flatMap((x) => [1, -1].flatMap((s) => [
  piece(new THREE.CylinderGeometry(0.36, 0.36, 0.1, 24).rotateX(Math.PI / 2).translate(x, 0.36, s * wide), { color: '#5b5f62', shine: 0.7 }),
  piece(new THREE.CylinderGeometry(0.39, 0.39, 0.03, 24).rotateX(Math.PI / 2).translate(x, 0.36, s * (wide - 0.06)), { color: '#3a3d40', shine: 0.6 })]));

/** A 1940s streamlined streetcar, as the F line still runs. */
function streetcar(): THREE.BufferGeometry {
  const green = { color: '#1c5a43', shine: 0.92 };
  const cream = { color: '#ecdfb6', shine: 0.88 };
  const s = new Shell({
    front: 7, back: -7, width: 2.6, low: 0.42, sill: 1.55, head: 2.32, roof: 3.12, screen: 1.5, nose: [1.35, 1.0], tail: [1.25, 0.95], round: 0.42, tilt: 0.05, rake: 0.16,
    paint: { lower: green, upper: cream, roof: { color: '#8b8d88', shine: 0.35 }, stripe: { color: '#c8462f', shine: 0.9 } },
    axles: [], wheel: 0.36, doors: [4.6, -0.4], bay: 0.92, room: { first: 5.2 },
  }).build();
  // Small standing windows above the main ones.
  for (let x = -5.2; x < 5.3; x += 0.92) for (const z of [1, -1]) s.side(x - 0.33, x + 0.33, 2.46, 2.6, z, { color: '#1b2227', shine: 1, glow: '#7a5a2c' }, 0.004);
  s.band(() => 0.92, () => 0.95, CHROME, 0.012);
  s.band(() => 1.02, () => 1.05, CHROME, 0.012);
  // One big headlamp with chrome wings, and a sign above.
  s.add(piece(new THREE.CylinderGeometry(0.2, 0.24, 0.16, 28).rotateZ(-Math.PI / 2).translate(6.98, 1.12, 0), CHROME), piece(new THREE.SphereGeometry(0.17, 24, 10, 0, Math.PI * 2, 0, Math.PI / 2).rotateZ(-Math.PI / 2).scale(0.4, 1, 1).translate(7.06, 1.12, 0), LAMP));
  for (const z of [1, -1]) for (let i = 0; i < 3; i++) s.add(piece(new THREE.CapsuleGeometry(0.014, 0.42 - i * 0.09, 3, 6).rotateX(Math.PI / 2).translate(6.99 - i * 0.01, 1.2 - i * 0.075, z * (0.46 - i * 0.04)), CHROME));
  s.add(piece(slab(6.86, 6.2, 2.42, 2.76, 0.62, 0.05, 16), cream));
  s.sign(2.59, 6.87, 0.9, 0.16);
  s.wipers(6.93, 1.72, 0.3);
  s.add(piece(slab(7.12, 6.7, 0.44, 0.62, 0.82, 0.05, 16), BLACK), piece(slab(-6.7, -7.12, 0.44, 0.62, 0.82, 0.05, 16), BLACK));
  for (const z of [0.62, -0.62]) s.add(piece(new THREE.SphereGeometry(0.075, 14, 8).scale(0.5, 1, 1).translate(-6.99, 1.25, z), RED));
  // Vents along the roof, and the pole up to the wire.
  s.add(piece(slab(4.2, -4.6, 3.1, 3.32, 0.44, 0.1, 18), { color: '#7f817d', shine: 0.35 }), rod(0.03, [-2.6, 3.35, 0], [-6.9, 5.62, 0], BLACK), piece(new THREE.CylinderGeometry(0.2, 0.26, 0.16, 16).translate(-2.6, 3.38, 0), BLACK), rod(0.008, [-6.5, 5.4, 0], [-6.9, 2.3, 0], { color: '#c9b98c' }, 4));
  s.add(...bogie([-4.4, -2.6, 2.6, 4.4], 0.78), box(12.6, 0.3, 1.2, 0, 0.45, 0, BLACK));
  return merge(s.parts);
}

/** A two-part light rail train. */
function tram(): THREE.BufferGeometry {
  const paint = { lower: { color: '#c9ced1', shine: 0.88 }, upper: { color: '#d9dcde', shine: 0.88 }, roof: { color: '#9da3a7', shine: 0.35 }, stripe: { color: '#b3202a', shine: 0.9 } };
  const half = (flip: boolean) => {
    const s = new Shell({
      front: 11.25, back: 0.55, width: 2.65, low: 0.34, sill: 1.5, head: 2.66, roof: 3.4, screen: 1.22, nose: [1.0, 0.72], tail: [0.05, 0.08], round: 0.3, tilt: 0.03, rake: 0.3,
      paint, axles: [], wheel: 0.36, doors: [7.6, 3.4], both: true, bay: 1.45, room: { first: 9.4, rows: 9 },
    }).build();
    // A red face with narrow lamps, and the line's name.
    s.band((i) => (s.at(i, 1)[0] > 10.5 ? 0.72 : 0.9), () => 1.14, paint.stripe, 0.008, 1, (i) => s.at(i, 1)[0] > 10.35);
    for (const z of [0.86, -0.86]) s.add(box(0.05, 0.09, 0.36, 11.13, 0.84, z, flip ? RED : LAMP), box(0.05, 0.05, 0.3, 11.14, 0.73, z, flip ? RED : { color: '#e08a1e', shine: 0.8, glow: '#a35a10' }));
    s.sign(2.86, 10.62, 1.2);
    s.wipers(11.05, 1.6);
    s.add(piece(slab(11.42, 10.9, 0.36, 0.6, 0.95, 0.06, 16), BLACK), piece(slab(9.2, 5.2, 3.36, 3.74, 0.92, 0.1, 18), { color: '#aeb3b6', shine: 0.5 }), piece(slab(4.6, 1.8, 3.36, 3.62, 0.86, 0.08, 18), { color: '#a2a8ac', shine: 0.5 }));
    for (let i = 0; i < 9; i++) s.add(box(0.2, 0.2, 0.02, 5.7 + i * 0.36, 3.55, 0.925, BLACK), box(0.2, 0.2, 0.02, 5.7 + i * 0.36, 3.55, -0.925, BLACK));
    const g = merge([...s.parts, ...bogie([9.0, 7.0], 0.72)]);
    return flip ? g.rotateY(Math.PI) : g;
  };
  const parts = [half(false), half(true)];
  // The folding middle, and the arm that reaches the wire.
  for (let i = -5; i <= 5; i++) parts.push(piece(loft([[i * 0.105 + 0.045, 1.2 + (i % 2 ? 0.05 : 0), 0.5, 3.28, 14], [i * 0.105 - 0.045, 1.2 + (i % 2 ? 0.05 : 0), 0.5, 3.28, 14]], 20), { color: i % 2 ? '#2b2e31' : '#1c1e20', shine: 0.1 }));
  parts.push(...bogie([0.9, -0.9], 0.72));
  const arm = { color: '#3a3e42', shine: 0.5 };
  for (const z of [0.3, -0.3]) parts.push(rod(0.03, [3.6, 3.62, z], [4.9, 4.2, z * 0.8], arm), rod(0.022, [4.9, 4.2, z * 0.8], [3.7, 4.74, z * 1.2], arm));
  parts.push(rod(0.025, [3.7, 4.76, -0.85], [3.7, 4.76, 0.85], arm), rod(0.02, [4.9, 4.2, -0.3], [4.9, 4.2, 0.3], arm));
  return merge(parts);
}

/** San Francisco's cable car: closed in the middle, open benches at both ends. */
function cableCar(): THREE.BufferGeometry {
  const [red, cream, blue] = [{ color: '#6a1714', shine: 0.92 }, { color: '#e8dcb4', shine: 0.85 }, { color: '#1f3763', shine: 0.9 }];
  const wood = { color: '#8a5429', shine: 0.7 };
  const brass = { color: '#c9a544', shine: 1 };
  const room: Room = { first: 1.2, rows: 3, aside: 0.62, half: 0.93, belt: 1.58, roof: 2.62, crowd: 0.7, lit: true };
  const parts: THREE.BufferGeometry[] = [box(8.3, 0.16, 1.4, 0, 0.6, 0, BLACK), box(8.36, 0.06, 2.5, 0, 0.52, 0, { color: '#5e3a1e', shine: 0.4 })];
  // The closed middle: panelled below, five windows a side above.
  for (const s of [1, -1]) {
    parts.push(box(3.3, 0.86, 0.06, 0, 1.13, s * 0.96, red), box(3.36, 0.06, 0.12, 0, 1.58, s * 0.97, cream), box(3.36, 0.26, 0.08, 0, 2.58, s * 0.96, cream));
    parts.push(pane(new THREE.PlaneGeometry(3.3, 0.9).rotateY(s > 0 ? 0 : Math.PI).translate(0, 2.05, s * 0.94), room));
    for (let i = 0; i <= 5; i++) parts.push(box(0.085, 0.92, 0.07, -1.62 + i * 0.648, 2.04, s * 0.96, red));
    for (let i = 0; i < 5; i++) {
      const x = -1.296 + i * 0.648;
      parts.push(box(0.5, 0.6, 0.012, x, 1.13, s * 0.995, { color: '#7d1e19', shine: 0.92 }), ...[-0.255, 0.255].map((d) => box(0.014, 0.6, 0.016, x + d, 1.13, s * 0.997, brass)), ...[-0.3, 0.3].map((d) => box(0.52, 0.014, 0.016, x, 1.13 + d, s * 0.997, brass)));
      // Arched tops to the windows.
      parts.push(piece(new THREE.TorusGeometry(0.28, 0.022, 5, 14, Math.PI).scale(1, 0.4, 1).translate(x, 2.36, s * 0.965), cream));
    }
    // Running boards and the steps up.
    parts.push(box(7.9, 0.05, 0.3, 0, 0.38, s * 1.2, wood), box(3.3, 0.16, 0.03, 0, 0.62, s * 1.24, blue));
    for (const x of [-3.6, -1.7, 1.7, 3.6]) parts.push(rod(0.015, [x, 0.38, s * 1.3], [x, 0.56, s * 1.2], BLACK));
  }
  for (const e of [1, -1]) parts.push(pane(new THREE.PlaneGeometry(1.8, 0.92).rotateY((e * Math.PI) / 2).translate(e * 1.63, 2.05, 0), room), box(0.05, 0.86, 1.9, e * 1.64, 1.13, 0, red), box(0.07, 0.2, 1.94, e * 1.65, 2.6, 0, cream), ...[-0.42, 0.42].map((z) => box(0.06, 1.8, 0.05, e * 1.66, 1.6, z, red)));
  for (const end of [1, -1]) {
    for (const s of [1, -1]) {
      // Slatted benches facing out, with someone's hand rail along the back.
      for (let i = 0; i < 5; i++) parts.push(box(2.05, 0.03, 0.075, end * 2.76, 1.0, s * (0.42 + i * 0.09), wood), box(2.05, 0.075, 0.025, end * 2.76, 1.12 + i * 0.1, s * (0.33 - i * 0.012), wood));
      for (const x of [1.8, 2.76, 3.72]) parts.push(box(0.05, 0.92, 0.05, end * x, 1.12, s * 0.31, red), box(0.05, 0.42, 0.5, end * x, 0.77, s * 0.55, red));
      parts.push(box(2.05, 0.3, 0.03, end * 2.76, 0.74, s * 0.78, red), rod(0.02, [end * 1.75, 2.2, s * 1.05], [end * 3.8, 2.2, s * 1.05], brass));
      for (const x of [1.85, 2.5, 3.15, 3.8]) parts.push(rod(0.021, [end * x, 0.54, s * 1.06], [end * x, 2.74, s * 1.06], brass, 10));
      parts.push(box(0.09, 1.3, 0.09, end * 4.02, 2.08, s * 0.88, red));
    }
    // The rounded dash, its lamp, number and lettering, and the bumper.
    const dash = (y0: number, y1: number, out: number, look: Look) => piece(sheet((u, v) => { const q = u * 2 - 1; return [end * (4.14 - 0.16 * q * q + out), lerp(y0, y1, v), q * 0.99]; }, 14, 1, end > 0 ? false : true).applyMatrix4(new THREE.Matrix4()), look);
    for (const [y0, y1, out, look] of [[0.52, 1.62, 0, red], [1.38, 1.52, 0.008, cream], [0.6, 0.72, 0.008, blue], [1.6, 1.64, 0.012, brass]] as const) parts.push(dash(y0, y1, out, look), box(0.02, y1 - y0, 1.7, end * (4.06 + out), (y0 + y1) / 2, 0, look));
    parts.push(piece(new THREE.CylinderGeometry(0.17, 0.2, 0.18, 24).rotateZ((-end * Math.PI) / 2).translate(end * 4.2, 1.1, 0), brass), piece(new THREE.CircleGeometry(0.15, 24).rotateY((end * Math.PI) / 2).translate(end * 4.295, 1.1, 0), { color: '#f6f1df', glow: '#ffe2a6', shine: 1 }));
    parts.push(box(0.05, 0.3, 1.5, end * 4.06, 2.58, 0, cream), ...[-0.5, -0.27, -0.04, 0.22, 0.5].map((z, i) => box(0.02, 0.13, i % 2 ? 0.15 : 0.19, end * 4.09, 2.58, z, { color: '#6a1714', glow: '#6b4a1c' })));
    parts.push(piece(slab(end * 4.2 + 0.1, end * 4.2 - 0.1, 0.44, 0.58, 1.0, 0.03, 12), BLACK));
  }
  // The grip and brake levers, standing in the front.
  for (const [x, z, l] of [[2.0, 0, 1.75], [2.25, 0.09, 1.6], [2.4, -0.09, 1.6]] as const) parts.push(rod(0.022, [x, 0.6, z], [x + 0.18, l, z], STEEL), rod(0.026, [x + 0.16, l - 0.2, z], [x + 0.18, l, z], wood));
  // Two roofs, with little windows between them, and the bell.
  const canvas = { color: '#d9d0b8', shine: 0.35 };
  parts.push(piece(loft([[4.28, 0.75, 2.76, 2.82, 5], [4.12, 1.06, 2.73, 2.87, 5], [3.7, 1.16, 2.7, 2.92, 5], [-3.7, 1.16, 2.7, 2.92, 5], [-4.12, 1.06, 2.73, 2.87, 5], [-4.28, 0.75, 2.76, 2.82, 5]], 28), canvas), box(6.5, 0.28, 1.1, 0, 3.0, 0, red));
  for (let i = 0; i < 9; i++) for (const s of [1, -1]) parts.push(box(0.52, 0.17, 0.02, -2.8 + i * 0.7, 3.02, s * 0.555, { color: '#2a2118', shine: 1, glow: '#9a6c30' }));
  parts.push(piece(loft([[3.6, 0.35, 3.15, 3.19, 4], [3.4, 0.62, 3.12, 3.24, 5], [-3.4, 0.62, 3.12, 3.24, 5], [-3.6, 0.35, 3.15, 3.19, 4]], 24), canvas));
  parts.push(piece(new THREE.SphereGeometry(0.13, 20, 10, 0, Math.PI * 2, 0, Math.PI / 2).translate(3.0, 3.32, 0), brass), rod(0.02, [3.0, 3.22, 0], [3.0, 3.46, 0], brass));
  for (const x of [-2.2, -1.2, 1.2, 2.2]) parts.push(...bogie([x], 0.56).map((g) => g));
  return merge(parts);
}

/** A fire engine, about nine metres long, in the parts that turn. */
export function fireMachine(): Machine {
  const red = { color: '#b0171b', shine: 0.96 };
  const white = { color: '#eeece6', shine: 0.92 };
  const s = new Shell({
    front: 4.6, back: 1.15, width: 2.5, low: 0.5, sill: 1.72, head: 2.55, roof: 3.02, screen: 1.55, nose: [0.42, 0.42], tail: [0.04, 0.06], round: 0.2, tilt: 0.02, rake: 0.08,
    paint: { lower: red, upper: white, roof: white, stripe: white }, axles: [3.15], wheel: 0.52, doors: [], bay: 1.4, room: { first: 3.55, rows: 2, crowd: 0.8, lit: false },
  }).build();
  const add = (...g: THREE.BufferGeometry[]) => s.add(...g);
  // Chrome bumper with a siren, grille and paired lamps.
  add(piece(slab(5.12, 4.4, 0.46, 0.8, 1.24, 0.05, 20), CHROME), piece(new THREE.CylinderGeometry(0.17, 0.2, 0.16, 24).rotateZ(-Math.PI / 2).translate(5.16, 0.64, 0.75), CHROME), piece(new THREE.CylinderGeometry(0.12, 0.12, 0.03, 20).rotateZ(-Math.PI / 2).translate(5.25, 0.64, 0.75), BLACK));
  add(box(0.05, 0.52, 1.15, 4.6, 1.14, 0, CHROME));
  for (let i = 0; i < 7; i++) add(box(0.06, 0.035, 1.02, 4.605, 0.94 + i * 0.068, 0, BLACK));
  for (const z of [1, -1]) add(box(0.06, 0.26, 0.42, 4.56, 1.14, z * 0.86, CHROME), ...[0.75, 0.96].map((k) => piece(new THREE.CylinderGeometry(0.085, 0.085, 0.03, 18).rotateZ(-Math.PI / 2).translate(4.6, 1.14, z * k), LAMP)));
  s.wipers(4.68, 1.85);
  s.mirrors(4.45, 2.05);
  // Cab doors, handles and rails.
  for (const z of [1, -1]) {
    for (const x of [3.98, 2.42, 1.42]) s.side(x, x + 0.014, 0.72, 2.55, z, BLACK, 0.007, 3);
    for (const x of [2.62, 1.6]) add(piece(new THREE.CapsuleGeometry(0.016, 0.14, 3, 6).rotateZ(Math.PI / 2).translate(x, 1.6, z * 1.27), CHROME), rod(0.018, [x - 0.12, 1.0, z * 1.3], [x - 0.12, 2.3, z * 1.28], CHROME));
    add(box(1.3, 0.05, 0.2, 1.95, 0.52, z * 1.18, STEEL));
  }
  // The pump panel, full of dials and outlets.
  add(box(0.95, 2.05, 2.44, 0.62, 1.55, 0, STEEL));
  for (const z of [1, -1]) {
    for (let i = 0; i < 6; i++) add(piece(new THREE.CylinderGeometry(i < 2 ? 0.1 : 0.06, i < 2 ? 0.1 : 0.06, 0.03, 18).rotateX(Math.PI / 2).translate(0.38 + (i % 2) * 0.46, 2.3 - Math.floor(i / 2) * 0.24, z * 1.235), { color: '#f3f3ee', shine: 0.7, glow: '#57523f' }), piece(new THREE.TorusGeometry(i < 2 ? 0.1 : 0.06, 0.012, 6, 18).translate(0.38 + (i % 2) * 0.46, 2.3 - Math.floor(i / 2) * 0.24, z * 1.25), CHROME));
    for (const [x, y, r] of [[0.4, 1.3, 0.07], [0.84, 1.3, 0.07], [0.62, 0.92, 0.13]] as const) add(piece(new THREE.CylinderGeometry(r, r * 1.15, 0.2, 18).rotateX(Math.PI / 2).translate(x, y, z * 1.29), CHROME), piece(new THREE.CylinderGeometry(r * 1.1, r * 1.1, 0.03, 6).rotateX(Math.PI / 2).translate(x, y, z * 1.4), { color: '#8e1b18', shine: 0.7 }));
  }
  // The body behind, its lockers with roller shutters, and the wheel arches.
  const [from, to, axle] = [0.12, -4.6, -2.75];
  const arch = 0.6;
  add(box(from - to, 1.35, 2.46, (from + to) / 2, 1.98, 0, red), box(from - axle - arch, 0.85, 2.46, (from + axle + arch) / 2, 0.93, 0, red), box(axle - arch - to, 0.85, 2.46, (axle - arch + to) / 2, 0.93, 0, red), box(from - to, 0.5, 1.6, (from + to) / 2, 0.95, 0, BLACK));
  for (const z of [1, -1]) {
    const shutter = (x0: number, x1: number, y0: number, y1: number) => {
      add(box(x0 - x1 + 0.08, y1 - y0 + 0.08, 0.02, (x0 + x1) / 2, (y0 + y1) / 2, z * 1.235, CHROME));
      const n = Math.round((y1 - y0) / 0.075);
      for (let i = 0; i < n; i++) add(piece(new THREE.CylinderGeometry(0.036, 0.036, x0 - x1, 6).rotateZ(Math.PI / 2).scale(1, 1, 0.5).translate((x0 + x1) / 2, y0 + 0.04 + i * 0.075, z * 1.245), { color: '#c3c8cb', shine: 0.8 }));
      add(rod(0.018, [x0 - 0.15, y0 + 0.1, z * 1.28], [x1 + 0.15, y0 + 0.1, z * 1.28], CHROME));
    };
    shutter(-0.02, -1.05, 0.62, 2.45); shutter(-1.17, -2.0, 1.45, 2.45); shutter(-2.12, -3.35, 1.45, 2.45); shutter(-3.47, -4.5, 0.62, 2.45);
    add(piece(new THREE.TorusGeometry(arch + 0.02, 0.04, 6, 20, Math.PI).translate(axle, 0.52, z * 1.235), CHROME), box(from - to, 0.13, 0.015, (from + to) / 2, 2.57, z * 1.236, white), box(from - to, 0.025, 0.018, (from + to) / 2, 2.49, z * 1.236, { color: '#d2a93c', shine: 0.9 }));
    // Hose and warning lights along the top.
    for (const x of [-0.3, -2.4, -4.3]) add(box(0.3, 0.1, 0.03, x, 2.6, z * 1.245, { color: '#c21a16', shine: 1, glow: '#ff2018' }));
  }
  add(...hollows([axle], arch, 0.52, 1.23, 14));
  const over = new THREE.Shape([[arch, 0.5], [arch, 1.32], [-arch, 1.32], [-arch, 0.5]].map(([x, y]) => new THREE.Vector2(x, y)));
  over.absarc(0, 0.52, arch - 0.01, Math.PI, 0, true);
  for (const z of [1, -1]) add(piece(new THREE.ShapeGeometry(over, 16).rotateY(z > 0 ? 0 : Math.PI).translate(axle, 0, z * 1.23), red));
  // Ladders on the roof, folded hose, and the light bar.
  for (const [z, y] of [[0.78, 2.86], [0.3, 2.86]] as const) {
    for (const k of [-0.2, 0.2]) add(box(4.9, 0.09, 0.035, -2.1, y, z + k, STEEL));
    for (let i = 0; i < 16; i++) add(rod(0.016, [-4.4 + i * 0.305, y, z - 0.2], [-4.4 + i * 0.305, y, z + 0.2], STEEL, 6));
  }
  for (let i = 0; i < 7; i++) add(piece(new THREE.CapsuleGeometry(0.05, 3.6, 3, 8).rotateZ(Math.PI / 2).translate(-2.2, 2.7 + (i % 2) * 0.06, -0.95 + i * 0.13), { color: i % 2 ? '#d9c48a' : '#c9b47a', shine: 0.05 }));
  add(piece(slab(3.95, 3.6, 3.06, 3.2, 1.05, 0.03, 16), { color: '#1a1d21', shine: 0.9 }), ...[0.78, 0.4, -0.4, -0.78].map((z) => box(0.3, 0.1, 0.32, 3.79, 3.13, z, { color: '#c21a16', shine: 1, glow: '#ff2018' })));
  // The back: steps, chevrons and lamps.
  add(piece(slab(-4.55, -5.0, 0.48, 0.58, 1.2, 0.02, 12), STEEL));
  for (const m of [1, -1]) for (let i = 0; i < 12; i++) {
    // Each stripe climbs to the middle, and is cut off at the panel's edges.
    const [low, high] = [0.62, 1.52];
    const y = (z: number, k: number) => THREE.MathUtils.clamp(low - 0.9 + (i + k) * 0.17 + (0.9 - z) * 1.0, low, high);
    add(piece(sheet((u, v) => { const z = u * 0.9; return [-4.612, y(z, v), m * z]; }, 16, 1, m < 0), { color: i % 2 ? '#d8c21f' : '#c02a1c', shine: 0.7 }));
  }
  for (const z of [1.08, -1.08]) for (const y of [1.75, 1.98, 2.2]) add(box(0.04, 0.17, 0.19, -4.62, y, z, y === 1.98 ? { color: '#e08a1e', shine: 0.9, glow: '#a35a10' } : RED));
  const front = s.wheels('steel', true);
  const rear = [1, -1].map((k) => ({ front: false, at: [axle, 0.52, k * 1.08] as [number, number, number], parts: wheel({ wheel: 0.52, half: 1, rim: 'steel', chrome: true }, 0).map((g) => (k > 0 ? g : g.rotateY(Math.PI)).translate(axle, 0.52, k * 1.08)) }));
  return { frame: [...s.parts, box(0.1, 0.1, 2, axle, 0.52, 0, RUBBER)], wheels: [...front, ...rear] };
}
export const fireEngine = () => keep('fire engine', () => { const m = fireMachine(); return merge([...m.frame, ...m.wheels.flatMap((w) => w.parts)]); });

const MAKE: Partial<Record<RouteKind, () => THREE.BufferGeometry>> = { bus, streetcar, tram, cable: cableCar };
/** The close-up version, if there is one. */
export const fineTransit = (kind: RouteKind): THREE.BufferGeometry | null => (MAKE[kind] ? keep(`transit ${kind}`, MAKE[kind]!) : null);
