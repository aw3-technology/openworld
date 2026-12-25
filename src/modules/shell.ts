import * as THREE from 'three';
import { lamplit } from '../scene/lamplight.ts';
import type { Point } from '../geo/types.ts';
import { LIT_ROOMS, type FacadeUniforms } from '../scene/facade.ts';
import { SURFACE_GLSL, surfaces } from '../scene/materials.ts';

/** How a wall is made up. Windows are drawn on it, so a whole face is only a couple of triangles. */
export interface Look {
  /** Whatever isn't glass: stone, metal or concrete. */
  wall: string;
  /** What the glass does to the light it reflects. */
  glass?: string;
  /** The part of each bay and floor that's glass: left, right, bottom, top, from 0 to 1. */
  pane?: [number, number, number, number];
  /** How many lights each window is divided into. */
  bars?: number;
  /** Share of rooms lit in the evening. For steady lights, how bright they are. */
  lit?: number;
  /** 0 is stone, 1 is polished metal. */
  shine?: number;
  /** How much of a mirror the glass is, seen straight on. */
  mirror?: number;
  /** Rooms with people in them, a light that stays on in the colour of the glass, a moving picture, or metal pierced with a star pattern. */
  kind?: 'rooms' | 'steady' | 'picture' | 'lattice';
}
const KINDS = { rooms: 0, steady: 1, picture: 2, lattice: 3 };
const byte = (v: number) => Math.max(0, Math.min(255, Math.round(v * 255)));
/** Colours are kept as square roots, which leaves more room for the dark ones. */
const packed = (color: string) => new THREE.Color(color).toArray().map((v) => byte(Math.sqrt(v)));
const looks = new Map<Look, number[]>();
function pack(l: Look): number[] {
  let p = looks.get(l);
  if (!p) {
    p = [
      ...packed(l.wall), byte(KINDS[l.kind ?? 'rooms'] / 4),
      ...(l.pane ?? [0, 0, 0, 0]).map(byte),
      ...packed(l.glass ?? '#ffffff'), byte(l.mirror ?? 0.2),
      byte((l.bars ?? 0) / 16), byte(l.lit ?? 0), byte(l.shine ?? 0), 255,
    ];
    looks.set(l, p);
  }
  return p;
}

type V = [x: number, y: number, z: number];
export type Level = [ring: Point[], y: number];

/** The outline running anticlockwise, so its walls face outwards. */
export function outward(ring: Point[]): Point[] {
  const area = ring.reduce((s, [x, y], i) => s + x * ring[(i + 1) % ring.length][1] - ring[(i + 1) % ring.length][0] * y, 0);
  return area > 0 ? ring : [...ring].reverse();
}
/** The same outline, pushed out by some metres. */
export function grown(ring: Point[], by: number): Point[] {
  return ring.map((p, i) => {
    const a = ring[(i + ring.length - 1) % ring.length];
    const b = ring[(i + 1) % ring.length];
    const [ux, uy, vx, vy] = [p[0] - a[0], p[1] - a[1], b[0] - p[0], b[1] - p[1]];
    const [lu, lv] = [Math.hypot(ux, uy) || 1, Math.hypot(vx, vy) || 1];
    const [nx, ny] = [uy / lu + vy / lv, -ux / lu - vx / lv];
    const k = (2 * by) / Math.max(1, nx * nx + ny * ny);
    return [p[0] + nx * k, p[1] + ny * k];
  });
}
export const rect = (x0: number, x1: number, y0: number, y1: number): Point[] => [[x0, y0], [x1, y0], [x1, y1], [x0, y1]];
const between = (a: Point, b: Point, t: number): Point => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];

/** One bay and one floor. */
const ONCE = [0, 0, 1, 0, 1, 1, 0, 1];

/** Collects walls, ledges and beams into one shape. Outlines are x along and y across; heights go up from the street. */
export class Shell {
  /** Room for this many corners, doubled whenever it runs out. Filled in place, since towers are built while people play. */
  private room = 4096;
  private corners = 0;
  private spots = new Float32Array(this.room * 3);
  private normals = new Int8Array(this.room * 3);
  private walls = new Float32Array(this.room * 3);
  private bytes = new Uint8Array(this.room * 16);

  private grow(more: number) {
    if (this.corners + more <= this.room) return;
    while (this.corners + more > this.room) this.room *= 2;
    const wider = <T extends Float32Array | Int8Array | Uint8Array>(from: T, to: T) => (to.set(from), to);
    this.spots = wider(this.spots, new Float32Array(this.room * 3));
    this.normals = wider(this.normals, new Int8Array(this.room * 3));
    this.walls = wider(this.walls, new Float32Array(this.room * 3));
    this.bytes = wider(this.bytes, new Uint8Array(this.room * 16));
  }

  /** Four corners, anticlockwise from outside. `wall` is bay and floor at the first and third. */
  quad(a: V, b: V, c: V, d: V, look: Look, wall: number[] = ONCE, seed = 0, normals?: V[]) {
    this.grow(4);
    const { spots, walls } = this;
    let nx = 0, ny = 1, nz = 0;
    if (!normals) {
      const ux = c[0] - a[0], uy = c[1] - a[1], uz = c[2] - a[2], vx = d[0] - b[0], vy = d[1] - b[1], vz = d[2] - b[2];
      [nx, ny, nz] = [uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx];
      const l = 127 / (Math.sqrt(nx * nx + ny * ny + nz * nz) || 1);
      [nx, ny, nz] = [Math.round(nx * l), Math.round(ny * l), Math.round(nz * l)];
    }
    const bytes = pack(look);
    for (let i = 0; i < 4; i++) {
      const p = i === 0 ? a : i === 1 ? b : i === 2 ? c : d;
      const at = this.corners++ * 3;
      spots[at] = p[0]; spots[at + 1] = p[1]; spots[at + 2] = p[2];
      const n = normals?.[i];
      this.normals[at] = n ? Math.round(n[0] * 127) : nx;
      this.normals[at + 1] = n ? Math.round(n[1] * 127) : ny;
      this.normals[at + 2] = n ? Math.round(n[2] * 127) : nz;
      walls[at] = wall[i * 2]; walls[at + 1] = wall[i * 2 + 1]; walls[at + 2] = seed;
      for (let k = 0, to = (this.corners - 1) * 16; k < 16; k++) this.bytes[to + k] = bytes[k];
    }
  }

  /**
   * A skin stretched over outlines at rising heights. Whole windows are fitted to each side, or, when it's
   * smooth, all the way round. `gaps` leaves out some of the sides.
   */
  skin(levels: Level[], look: Look, { bay = 3, floor = 4, from = levels[0][1], smooth = false, seed = 1, gaps = [] as number[] } = {}) {
    const first = levels[0][0];
    const n = first.length;
    const lengths = first.map((p, i) => Math.hypot(first[(i + 1) % n][0] - p[0], first[(i + 1) % n][1] - p[1]));
    const around = lengths.reduce((a, b) => a + b, 0);
    const stretch = Math.max(1, Math.round(around / bay)) / around;
    const starts: number[] = [];
    const bays: number[] = [];
    let u = 0;
    for (const l of lengths) {
      starts.push(u);
      bays.push(smooth ? l * stretch : l < bay * 0.55 ? 0 : Math.max(1, Math.round(l / bay)));
      u += smooth ? l * stretch : bays.at(-1)! + 7;
    }
    const plain: Look = { ...look, pane: undefined };
    const out = levels.map(([ring]) => ring.map((_, i): V => {
      const [a, b] = [ring[(i + n - 1) % n], ring[(i + 1) % n]];
      const l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
      return [(b[1] - a[1]) / l, 0, (b[0] - a[0]) / l];
    }));
    for (let k = 1; k < levels.length; k++) {
      const [[low, y0], [high, y1]] = [levels[k - 1], levels[k]];
      for (let i = 0; i < n; i++) {
        if (gaps.includes(i)) continue;
        const j = (i + 1) % n;
        const [u0, u1] = [starts[i], starts[i] + bays[i]];
        const [v0, v1] = [(y0 - from) / floor, (y1 - from) / floor];
        this.quad([low[i][0], y0, -low[i][1]], [low[j][0], y0, -low[j][1]], [high[j][0], y1, -high[j][1]], [high[i][0], y1, -high[i][1]], bays[i] ? look : plain, [u0, v0, u1, v0, u1, v1, u0, v1], seed, smooth ? [out[k - 1][i], out[k - 1][j], out[k][j], out[k][i]] : undefined);
      }
    }
  }
  /** A flat top, or an underside. */
  cap(ring: Point[], y: number, look: Look, under = false) {
    const faces = THREE.ShapeUtils.triangulateShape(ring.map(([x, z]) => new THREE.Vector2(x, z)), []);
    for (const f of faces) {
      const [a, b, c] = (under ? [...f].reverse() : f).map((i): V => [ring[i][0], y, -ring[i][1]]);
      this.quad(a, b, c, c, look, undefined, 0, Array(4).fill([0, under ? -1 : 1, 0]));
    }
  }
  /** Walls and a roof with a low parapet round it. */
  tier(ring: Point[], y0: number, y1: number, look: Look, roof: Look, o: Parameters<Shell['skin']>[2] = {}) {
    this.skin([[ring, y0], [ring, y1]], look, o);
    this.cap(ring, y1 - 0.9, roof);
  }
  /** A ledge running round an outline. */
  ledge(ring: Point[], y: number, out: number, tall: number, look: Look, gaps: number[] = []) {
    const wide = grown(ring, out);
    const at = (p: Point, up: number): V => [p[0], y + up, -p[1]];
    const [low, high] = [wide.map((p) => at(p, 0)), wide.map((p) => at(p, tall))];
    const [under, over] = [ring.map((p) => at(p, 0)), ring.map((p) => at(p, tall))];
    for (let i = 0; i < ring.length; i++) {
      if (gaps.includes(i)) continue;
      const j = (i + 1) % ring.length;
      this.quad(low[i], low[j], high[j], high[i], look);
      this.quad(high[i], high[j], over[j], over[i], look);
      this.quad(under[i], under[j], low[j], low[i], look);
    }
  }
  /** Upright ribs standing out from a skin, one to each bay, following it as it narrows. */
  ribs(levels: Level[], wide: number, deep: number, look: Look, { bay = 3, only = (_side: number, _k: number, _n: number): boolean => true } = {}) {
    const ring = levels[0][0];
    for (let i = 0; i < ring.length; i++) {
      const j = (i + 1) % ring.length;
      const long = Math.hypot(ring[j][0] - ring[i][0], ring[j][1] - ring[i][1]);
      const n = Math.max(1, Math.round(long / bay));
      for (let k = 0; k < n; k++) if (only(i, k, n)) this.rib(levels, i, k / n, wide, deep, look);
    }
  }
  private rib(levels: Level[], i: number, t: number, wide: number, deep: number, look: Look) {
    const rows = levels.map(([ring, y]) => {
      const [a, b] = [ring[i], ring[(i + 1) % ring.length]];
      const l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
      const [tx, ty] = [(b[0] - a[0]) / l, (b[1] - a[1]) / l];
      const p = between(a, b, t);
      const at = (s: number, o: number): V => [p[0] + (tx * s * wide) / 2 + ty * o, y, -(p[1] + (ty * s * wide) / 2 - tx * o)];
      return [at(-1, -0.05), at(-1, deep), at(1, deep), at(1, -0.05)];
    });
    for (let k = 1; k < rows.length; k++) for (let s = 0; s < 3; s++) this.quad(rows[k - 1][s], rows[k - 1][s + 1], rows[k][s + 1], rows[k][s], look);
  }
  /** A square beam from one spot to another. */
  beam(a: V, b: V, wide: number, look: Look, end = wide) {
    const [p, q] = [new THREE.Vector3(...a), new THREE.Vector3(...b)];
    const d = q.clone().sub(p).normalize();
    const side = (Math.abs(d.y) > 0.99 ? new THREE.Vector3(1, 0, 0) : new THREE.Vector3(0, 1, 0).cross(d)).normalize();
    const up = d.clone().cross(side);
    const ring = (at: THREE.Vector3, w: number) => [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([s, u]) => at.clone().addScaledVector(side, (s * w) / 2).addScaledVector(up, (u * w) / 2).toArray() as V);
    const [r, s] = [ring(p, wide), ring(q, end)];
    for (let i = 0; i < 4; i++) this.quad(r[i], r[(i + 1) % 4], s[(i + 1) % 4], s[i], look);
    this.quad(s[0], s[1], s[2], s[3], look);
    this.quad(r[3], r[2], r[1], r[0], look);
  }
  box(x0: number, x1: number, y0: number, y1: number, low: number, high: number, look: Look) {
    const r = rect(x0, x1, y0, y1);
    // A lamp shines from its sides as well.
    this.skin([[r, low], [r, high]], look, look.pane ? { bay: Math.min(x1 - x0, y1 - y0), floor: high - low } : { bay: 1e6 });
    this.cap(r, high, look);
    this.cap(r, low, look, true);
  }

  get triangles() {
    return this.corners / 2;
  }
  build(): THREE.BufferGeometry {
    const g = new THREE.BufferGeometry();
    const n = this.corners;
    g.setAttribute('position', new THREE.BufferAttribute(this.spots.slice(0, n * 3), 3));
    g.setAttribute('normal', new THREE.BufferAttribute(this.normals.slice(0, n * 3), 3, true));
    g.setAttribute('wall', new THREE.BufferAttribute(this.walls.slice(0, n * 3), 3));
    const all = new THREE.InterleavedBuffer(this.bytes.slice(0, n * 16), 16);
    ['paint', 'pane', 'tint', 'make'].forEach((name, i) => g.setAttribute(name, new THREE.InterleavedBufferAttribute(all, 4, i * 4, true)));
    // Every four corners are two triangles.
    const index = new Uint32Array((n / 4) * 6);
    for (let i = 0, v = 0; v < n; v += 4) {
      index[i++] = v; index[i++] = v + 1; index[i++] = v + 2;
      index[i++] = v; index[i++] = v + 2; index[i++] = v + 3;
    }
    return g.setIndex(new THREE.BufferAttribute(index, 1));
  }
  /** Adds everything in another, turned and moved into place. */
  take(o: Shell, e: number, n: number, up: number, turn: number) {
    this.grow(o.corners);
    const [c, s] = [Math.cos(turn), Math.sin(turn)];
    for (let i = 0, to = this.corners * 3; i < o.corners * 3; i += 3, to += 3) {
      const x = o.spots[i], z = o.spots[i + 2], p = o.normals[i], r = o.normals[i + 2];
      this.spots[to] = e + x * c + z * s; this.spots[to + 1] = o.spots[i + 1] + up; this.spots[to + 2] = -n - x * s + z * c;
      this.normals[to] = Math.round(p * c + r * s); this.normals[to + 1] = o.normals[i + 1]; this.normals[to + 2] = Math.round(r * c - p * s);
    }
    this.walls.set(o.walls.subarray(0, o.corners * 3), this.corners * 3);
    this.bytes.set(o.bytes.subarray(0, o.corners * 16), this.corners * 16);
    this.corners += o.corners;
  }
}

export interface ShellUniforms extends FacadeUniforms {
  /** Seconds, for the moving picture. */
  clock: { value: number };
  /** How far you can see, in metres. */
  see: { value: number };
}
/**
 * One material for every tower. Whatever repeats is averaged over each pixel rather than sampled, so
 * walls settle into an even tone far away instead of shimmering. `away` is for towers in another
 * district, which fade and close up with distance the way the rest of the far city does.
 */
export function shellMaterial(u: ShellUniforms, away = false): THREE.MeshStandardMaterial {
  const m = new THREE.MeshStandardMaterial({ side: THREE.DoubleSide });
  m.fog = !away;
  m.customProgramCacheKey = () => `shell-${away}`;
  m.onBeforeCompile = (s) => {
    lamplit(s);
    Object.assign(s.uniforms, { uNight: u.night, uAwake: u.awake, uTop: u.top, uHorizon: u.horizon, uClock: u.clock, uSee: u.see, ...surfaces });
    s.vertexShader = s.vertexShader
      .replace('#include <common>', `#include <common>
        attribute vec3 wall; attribute vec4 paint, pane, tint, make;
        varying vec3 vWall, vAt, vOut; varying vec4 vPaint, vPane, vTint, vMake;`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        vWall = wall; vPaint = paint; vPane = pane; vTint = tint; vMake = make;
        vAt = (modelMatrix * vec4(position, 1.0)).xyz; vOut = mat3(modelMatrix) * normal;
        ${away ? `vec3 off = vAt - cameraPosition; float far = length(off);
        transformed += off * ((far < 8000.0 ? 1.0 : (8000.0 + (far - 8000.0) * 0.13) / far) - 1.0);` : ''}`);
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', `#include <common>
        varying vec3 vWall, vAt, vOut; varying vec4 vPaint, vPane, vTint, vMake;
        uniform float uNight, uAwake, uClock, uSee; uniform vec3 uTop, uHorizon;
        ${SURFACE_GLSL}
        ${LIT_ROOMS}
        /** How much of a pixel w wide falls in the part from a to b of something that repeats. */
        float share(float x, float a, float b, float w) {
          vec2 e = vec2(x - w * 0.5, x + w * 0.5);
          vec2 p = floor(e) * (b - a) + clamp(fract(e) - a, 0.0, b - a);
          return clamp((p.y - p.x) / w, 0.0, 1.0);
        }
        /** Slow, soft shapes in the colours of the evening, the way the lights on the crown show them. */
        vec3 picture(vec2 dot_) {
          vec2 p = dot_ * vec2(0.049, 0.16);
          float t = uClock * 0.07;
          float drift = sin(p.x * 2.0 + t) + sin(p.y * 1.7 - t * 1.3 + sin(p.x + t * 0.6) * 1.6) + sin(p.x * 4.0 - t * 1.9 + p.y) * 0.6;
          vec3 c = mix(vec3(0.05, 0.10, 0.32), vec3(0.62, 0.20, 0.24), smoothstep(-1.6, 0.9, drift));
          c = mix(c, vec3(0.85, 0.50, 0.20), smoothstep(0.7, 2.3, drift));
          return c * (0.75 + 0.25 * wHash(vec3(dot_, 4.0)));
        }`)
      .replace('#include <color_fragment>', `#include <color_fragment>
        diffuseColor.rgb = vPaint.rgb * vPaint.rgb;
        vec3 outward = normalize(vOut) * (gl_FrontFacing ? 1.0 : -1.0);
        vec3 along3 = normalize(abs(outward.y) > 0.9 ? vec3(1.0, 0.0, 0.0) : vec3(outward.z, 0.0, -outward.x));
        vec3 look = normalize(vAt - cameraPosition);
        vec2 g = vWall.xy; vec2 w = max(fwidth(g), vec2(0.0002)); vec2 f = fract(g); vec2 cell = floor(g);
        float kind = floor(vPaint.a * 4.0 + 0.5); float shine = vMake.z;
        vec3 tint = vTint.rgb * vTint.rgb;
        vec2 onWall = abs(outward.y) > 0.6 ? vAt.xz : vec2(dot(vAt, along3), vAt.y);
        // Two sizes of the same stone, so the eye finds no repeat.
        diffuseColor.rgb *= mix(vec3(1.0), mix(matColour(5.0, onWall / 3.1), matColour(5.0, onWall.yx / 11.3), 0.5), 0.45 * (1.0 - shine));
        float near = 1.0 - smoothstep(0.03, 0.16, max(w.x, w.y));
        float pane = 0.0; vec3 inside = vec3(0.0); vec2 lean = vec2(0.0); vec3 steady = vec3(0.0);
        if (vPane.y > vPane.x) {
          float hole = share(g.x, vPane.x, vPane.y, w.x) * share(g.y, vPane.z, vPane.w, w.y);
          // Glass sits back in the wall, so from the side you see the edge of the opening.
          vec2 aside = clamp(vec2(dot(look, along3), look.y) / max(0.12, -dot(look, outward)), -2.5, 2.5) * 0.045 * near;
          vec2 q = g + aside;
          pane = hole * share(q.x, vPane.x, vPane.y, w.x) * share(q.y, vPane.z, vPane.w, w.y);
          diffuseColor.rgb *= 1.0 - (hole - pane) * 0.55;
          float bars = floor(vMake.x * 16.0 + 0.5);
          if (bars > 0.5) {
            float k = bars / (vPane.y - vPane.x); float x = (fract(q.x) - vPane.x) * k; float wide = min(w.x * k, 1.0);
            float bar = clamp(share(x, 0.0, 0.035, wide) + share(x, 0.965, 1.0, wide), 0.0, 1.0);
            pane *= 1.0 - bar;
          }
          if (kind < 0.5) {
            vec2 roomAt = vec2(g.x * 0.5, g.y); vec2 room = floor(roomAt);
            float tenant = wHash(vec3(floor(room.y / 2.0), vWall.z, 11.0));
            float chance = vMake.y * mix(0.35, 1.8, step(0.62, tenant)) * uAwake;
            vec3 lamp = mix(vec3(1.0, 0.66, 0.36), vec3(1.0, 0.86, 0.66), wHash(vec3(room, vWall.z + 5.0)));
            // Close by, a ceiling with its lights, a back wall and a floor. Further off, just whether it's lit.
            vec3 d = vec3(dot(look, along3) / 3.0, look.y / 4.0, max(0.03, -dot(look, outward)) / 6.0);
            vec2 p = fract(roomAt); vec3 inv = 1.0 / max(abs(d), vec3(0.0001));
            float ty = (d.y > 0.0 ? 1.0 - p.y : p.y) * inv.y; float tx = (d.x > 0.0 ? 1.0 - p.x : p.x) * inv.x;
            float t = min(min(tx, ty), inv.z); vec3 h = vec3(p, 0.0) + d * t;
            float strip = t == ty && d.y > 0.0 ? step(0.32, fract(h.x * 2.0)) * step(fract(h.x * 2.0), 0.6) * step(fract(h.z * 3.0), 0.7) : 0.0;
            float shade_ = (t == ty && d.y < 0.0 ? 0.22 : t == inv.z ? 0.62 : 0.5) * (1.0 - 0.45 * h.z);
            float on = step(1.0 - chance, wHash(vec3(room, vWall.z)));
            float blind = step(0.72, wHash(vec3(cell, vWall.z + 8.0))) * smoothstep(0.62, 0.64, f.y);
            vec3 close = lamp * on * (shade_ * 0.6 + strip * 0.5 + blind * 0.2) * uNight + (vec3(shade_ * 0.10) + blind * 0.16) * (1.0 - uNight);
            vec3 far_ = lamp * litRooms(roomAt, fwidth(roomAt), vWall.z, chance) * 0.42 * uNight + vec3(0.045) * (1.0 - uNight);
            inside = mix(far_, close, near);
            lean = (vec2(wHash(vec3(cell, vWall.z + 1.0)), wHash(vec3(cell, vWall.z + 2.0))) - 0.5) * 0.014;
          } else if (kind < 1.5) {
            inside = mix(vec3(0.075), tint * vMake.y * (0.6 + 0.4 * f.y), uNight);
            // Close by, a hall you can see into: lights in the ceiling, doors along the back and a polished floor.
            if (near > 0.001 && vTint.a > 0.1 && abs(outward.y) < 0.4) {
              vec3 d = vec3(dot(look, along3) / 4.5, look.y / 4.5, max(0.03, -dot(look, outward)) / 9.0);
              float ty = (d.y > 0.0 ? 1.0 - f.y : f.y) / max(abs(d.y), 0.0001);
              float t = min(ty, 1.0 / d.z); vec3 h = vec3(onWall.x / 4.5, f.y, 0.0) + d * t;
              float spot = smoothstep(0.17, 0.11, length((fract(vec2(h.x * 1.6, h.z * 4.0)) - 0.5) * vec2(1.0, 1.3)));
              float door = step(0.62, wHash(vec3(floor(h.x * 0.8), vWall.z, 3.0))) * step(h.y, 0.55) * step(abs(fract(h.x * 0.8) - 0.5), 0.3);
              float part = t < ty ? (0.5 + 0.55 * h.y * h.y) * (1.0 - 0.7 * door) * (0.86 + 0.14 * step(0.03, fract(h.x * 1.6)))
                : d.y > 0.0 ? 0.42 + 1.5 * spot : 0.26 + 0.3 * h.z;
              inside = mix(inside, tint * part * mix(0.13, vMake.y * 1.1, uNight), near);
            }
          } else if (kind > 2.5) {
            // Five sets of parallel strips, a fifth of a turn apart, leave stars and diamonds between them.
            float metal = 0.0;
            for (int i = 0; i < 5; i++) {
              float a = float(i) * 1.256637; float x = dot(g, vec2(cos(a), sin(a))) / 1.9 + 0.2;
              metal = 1.0 - (1.0 - metal) * (1.0 - share(x, 0.0, 0.11, max(fwidth(x), 0.0002)));
            }
            // Fine round holes fill the gaps. Too far off to see, they only darken it a little.
            vec2 hole = fract(g / 0.16) - 0.5; float each = 1.0 - smoothstep(0.02, 0.07, max(w.x, w.y));
            float holes = mix(0.4, 1.0 - smoothstep(0.32, 0.4, length(hole)), each) * (1.0 - metal);
            diffuseColor.rgb *= 1.0 - 0.62 * holes;
            steady = tint * vMake.y * uNight * holes * (0.45 + 0.55 * smoothstep(13.0, 2.0, g.y));
            pane = 0.0;
          } else {
            // Points of light behind perforated metal.
            float seen = 1.0 - smoothstep(0.25, 0.8, max(w.x, w.y));
            steady = picture(cell) * uNight * vMake.y * mix(1.0, 0.72 + 0.4 * share(g.x, 0.2, 0.8, w.x) * share(g.y, 0.2, 0.8, w.y), seen);
            diffuseColor.rgb *= 1.0 - 0.28 * pane * mix(1.0, 0.5 + share(g.x * 2.0, 0.0, 0.5, w.x * 2.0), seen);
            pane = 0.0;
          }
          diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.012), pane);
        }`)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = mix(mix(0.9, 0.34, shine), 0.14, pane);')
      .replace('#include <metalnessmap_fragment>', '#include <metalnessmap_fragment>\nmetalnessFactor = shine * 0.4 * (1.0 - pane);')
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += steady;')
      .replace('#include <opaque_fragment>', `// Moonlight is held back just as it is on the other buildings.
        vec3 gleam = reflectedLight.directSpecular; float brightest = 40.0 * pow(0.004, uNight);
        gleam *= brightest / (brightest + max(gleam.r, max(gleam.g, gleam.b)));
        outgoingLight += gleam - reflectedLight.directSpecular;
        if (pane > 0.001) {
          vec3 n = normalize(outward + along3 * lean.x + vec3(0.0, lean.y, 0.0));
          vec3 r = reflect(look, n);
          vec3 sky = mix(uHorizon, uTop, pow(clamp(r.y, 0.0, 1.0), 0.55));
          // Lower down, the buildings opposite stand in the reflection.
          float part = atan(r.z, r.x) * 9.0 + (vAt.x + vAt.z) / 46.0;
          float roofline = 0.12 + 0.4 * wHash(vec3(floor(part), 2.0, 5.0)) - vAt.y / 260.0;
          vec3 opposite = mix(uHorizon, vec3(0.30, 0.29, 0.28) * (1.0 - 0.75 * uNight), 0.62) * (0.6 + 0.35 * wHash(vec3(floor(part), 8.0, 1.0)));
          float edge = fwidth(r.y) + 0.02;
          sky = mix(sky, opposite, 1.0 - smoothstep(roofline - edge, roofline + edge, r.y));
          float mirror = vTint.a + (1.0 - vTint.a) * pow(1.0 - max(dot(-look, n), 0.0), 4.5);
          vec3 seen = kind < 0.5 ? inside * mix(vec3(1.0), tint, 0.35) + tint * 0.05 * (1.0 - uNight) : inside;
          vec3 glint = min(gleam, vec3(0.7));
          outgoingLight = mix(outgoingLight, seen * (1.0 - mirror) + sky * mix(kind < 0.5 ? tint : vec3(1.0), vec3(1.0), mirror * mirror) * mirror + glint, pane);
        }
        ${away ? 'outgoingLight = mix(outgoingLight, uHorizon, 1.0 - exp(-distance(vAt, cameraPosition) * 1.7 / uSee));' : ''}
        #include <opaque_fragment>`);
  };
  return m;
}
