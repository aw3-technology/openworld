import * as THREE from 'three';
import { toLocal } from '../geo/geometry.ts';
import type { Features, Place, Point } from '../geo/types.ts';
import { WATER_Y } from '../scene/build.ts';
import { merge, piece } from '../scene/shapes.ts';
import type { Layer, Moment, Site } from './layer.ts';

/** A beach the open ocean breaks on. The sea is on your left as you go from one end to the other. */
interface Beach {
  city: string;
  from: [number, number];
  to: [number, number];
  /** Height of the breakers in metres. */
  surf: number;
  /** A seawall along the road, between these two shares of the way. */
  wall?: { road: RegExp; from: number; to: number };
  /** Rings for bonfires, between these two shares of the way. */
  fires?: [number, number];
  surfers?: number;
}
const BEACHES: Beach[] = [
  { city: 'San Francisco', from: [37.735, -122.5072], to: [37.7762, -122.5136], surf: 1.7, wall: { road: /^(Upper )?Great Highway/, from: 0.72, to: 0.985 }, fires: [0.62, 0.74], surfers: 9 },
  { city: 'San Francisco', from: [37.8288, -122.5352], to: [37.8328, -122.5398], surf: 1.5, surfers: 4 },
  { city: 'San Francisco', from: [37.7902, -122.4853], to: [37.7974, -122.4797], surf: 0.7 },
];
const STEP = 12;
const OUT = 150;

/** One spot on the waterline: where it is, which way the sea lies, and how high the sand stands there. */
interface Spot { at: Point; sea: Point; up: number; along: number; share: number }

/** Finds the edge of the land along a beach, smoothed so waves don't kink. */
export function waterline(land: Point[][], a: Point, b: Point, radius: number, ground: (e: number, n: number) => number): Spot[] {
  const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
  const d: Point = [(b[0] - a[0]) / len, (b[1] - a[1]) / len];
  const sea: Point = [-d[1], d[0]];
  const found: { t: number; off: number }[] = [];
  for (let t = 0; t <= len; t += STEP) {
    const p: Point = [a[0] + d[0] * t, a[1] + d[1] * t];
    let off = -Infinity;
    for (const ring of land) for (let i = 0; i < ring.length; i++) {
      const [q, r] = [ring[i], ring[(i + 1) % ring.length]];
      const [u, v] = [(q[0] - p[0]) * d[0] + (q[1] - p[1]) * d[1], (r[0] - p[0]) * d[0] + (r[1] - p[1]) * d[1]];
      if (u > 0 === v > 0) continue;
      const k = u / (u - v);
      const x = (q[0] + (r[0] - q[0]) * k - p[0]) * sea[0] + (q[1] + (r[1] - q[1]) * k - p[1]) * sea[1];
      if (Math.abs(x) < 170) off = Math.max(off, x);
    }
    if (off > -Infinity) found.push({ t, off });
  }
  return found.flatMap(({ t }, i) => {
    const near = found.slice(Math.max(0, i - 3), i + 4);
    // Kept a little inland, so the smoothed line never leaves a gap.
    const off = near.reduce((s, f) => s + f.off, 0) / near.length - 1.5;
    const at: Point = [a[0] + d[0] * t + sea[0] * off, a[1] + d[1] * t + sea[1] * off];
    if (Math.hypot(...at) > radius - 12) return [];
    return [{ at, sea, up: Math.max(0.2, ground(at[0] - sea[0] * 5, at[1] - sea[1] * 5)), along: t, share: t / len }];
  });
}
/** Unbroken runs of neighbours. */
const runs = (spots: Spot[]): Spot[][] => spots.reduce<Spot[][]>((all, s) => {
  const last = all.at(-1);
  if (last && s.along - last.at(-1)!.along < STEP * 1.5) last.push(s);
  else all.push([s]);
  return all;
}, []).filter((r) => r.length > 4);

/** Sloping sand, breaking waves, seawalls, bonfires and surfers, wherever the open ocean meets a beach. */
export class Shore implements Layer {
  object = new THREE.Group();
  private seconds = { value: 0 };
  private site: Site;
  private riders: { body: THREE.Object3D; spot: Spot; nth: number; surf: number }[] = [];

  constructor(place: Place, features: Features, site: Site) {
    this.site = site;
    for (const beach of BEACHES) {
      if (beach.city !== place.city) continue;
      const [a, b] = [toLocal(place.center, ...beach.from), toLocal(place.center, ...beach.to)];
      for (const run of runs(waterline(features.land, a, b, place.radius, site.ground))) {
        this.sand(run);
        this.surf(run, beach.surf);
        const solid = [...(beach.wall ? this.wall(run, features, beach.wall) : []), ...this.fires(run, beach.fires)];
        if (solid.length) {
          const mesh = new THREE.Mesh(merge(solid), glowing(site.night));
          mesh.castShadow = mesh.receiveShadow = true;
          this.object.add(mesh);
        }
        const n = Math.round((beach.surfers ?? 0) * Math.min(1, run.length * STEP / Math.hypot(b[0] - a[0], b[1] - a[1])));
        for (let i = 0; i < n; i++) {
          const body = surfer(i);
          this.object.add(body);
          this.riders.push({ body, spot: run[Math.floor(((i + 0.5) / n) * run.length)], nth: i, surf: beach.surf });
        }
      }
    }
  }

  /** The land stops short at the waterline, so wet sand carries on from there down under the waves. */
  private sand(run: Spot[]) {
    const rows = [[-34, 1, 0], [-16, 1, 0], [-7, 1, 0], [0, 0.93, 0], [14, 0.6, 0.35], [28, 0.25, 0.8], [40, -0.12, 1], [70, -0.8, 1]] as const;
    const [pos, col, index]: [number[], number[], number[]] = [[], [], []];
    const [dry, wet] = [new THREE.Color('#d6c49b'), new THREE.Color('#8f7c5c')];
    run.forEach((s, i) => {
      for (const [out, share, damp] of rows) {
        const [e, n] = [s.at[0] + s.sea[0] * out, s.at[1] + s.sea[1] * out];
        // Behind the waterline it lies just under the land, and shows only where the map leaves a gap.
        const y = out < 0 ? Math.min(s.up, this.site.ground(e, n)) - 0.25 : WATER_Y + (s.up + 0.1 - WATER_Y) * share;
        pos.push(e, y, -n);
        const c = dry.clone().lerp(wet, damp);
        col.push(c.r, c.g, c.b);
      }
      if (i) for (let k = 0; k < rows.length - 1; k++) {
        const [p, q] = [(i - 1) * rows.length + k, i * rows.length + k];
        index.push(p, q, p + 1, q, q + 1, p + 1);
      }
    });
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    g.setIndex(index);
    g.computeVertexNormals();
    const mesh = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.75, side: THREE.DoubleSide }));
    mesh.receiveShadow = true;
    this.object.add(mesh);
  }

  private surf(run: Spot[], height: number) {
    const across = 50;
    const [pos, sea, index]: [number[], number[], number[]] = [[], [], []];
    run.forEach((s, i) => {
      for (let k = 0; k <= across; k++) {
        const out = 30 + (k / across) * OUT;
        pos.push(s.at[0] + s.sea[0] * out, WATER_Y + 0.5, -(s.at[1] + s.sea[1] * out));
        sea.push(s.along, out - 30);
      }
      if (i) for (let k = 0; k < across; k++) {
        const [p, q] = [(i - 1) * (across + 1) + k, i * (across + 1) + k];
        index.push(p, q, p + 1, q, q + 1, p + 1);
      }
    });
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(pos.map((_, i) => (i % 3 === 1 ? 1 : 0)), 3));
    g.setAttribute('surf', new THREE.Float32BufferAttribute(sea, 2));
    g.setIndex(index);
    const m = new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.55, transparent: true, depthWrite: false, side: THREE.DoubleSide });
    m.onBeforeCompile = (s) => {
      Object.assign(s.uniforms, { uSeconds: this.seconds, uSurf: { value: height } });
      s.vertexShader = s.vertexShader
        .replace('#include <common>', `#include <common>\nattribute vec2 surf; varying vec2 vSurf; varying float vRise;${BREAKERS}`)
        .replace('#include <begin_vertex>', '#include <begin_vertex>\nvSurf = surf; vRise = breaker(surf); transformed.y += vRise * uSurf;');
      s.fragmentShader = s.fragmentShader
        .replace('#include <common>', `#include <common>\nvarying vec2 vSurf; varying float vRise;${BREAKERS}
          float dice(vec2 p) { return fract(sin(dot(p, vec2(41.3, 289.1))) * 43758.5); }
          float grain(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(dice(i), dice(i + vec2(1, 0)), f.x), mix(dice(i + vec2(0, 1)), dice(i + 1.0), f.x), f.y); }`)
        .replace('#include <color_fragment>', `#include <color_fragment>
          float phase = (vSurf.y + uSeconds * SPEED) / GAP + bend(vSurf.x);
          float p = fract(phase);
          float broken = 1.0 - smoothstep(60.0, 100.0, vSurf.y);
          // Foam drifts in with the wave it belongs to.
          vec2 q = vec2(vSurf.x, vSurf.y + uSeconds * SPEED * 0.55);
          float lace = grain(q * vec2(0.35, 0.6)) * 0.55 + grain(q * vec2(1.1, 1.7)) * 0.3 + grain(q * 4.1) * 0.15;
          // Ragged along its front, and no two stretches the same.
          p += (grain(vec2(vSurf.x * 0.09, phase)) - 0.5) * 0.09 + (lace - 0.5) * 0.06;
          float roll = smoothstep(0.34, 0.43, p) * (1.0 - smoothstep(0.47, 0.5 + 0.42 * broken, p));
          float power = 0.35 + 0.65 * strength(phase, vSurf.x);
          float white = roll * power * (0.55 + 0.45 * broken) * smoothstep(128.0, 96.0, vSurf.y) * smoothstep(0.2, 0.55, lace + 0.25 * broken);
          // The last thin sheet of it slides up the sand and back.
          float edge = 9.0 + 6.0 * sin(uSeconds * 0.45 + vSurf.x * 0.021) + 4.0 * grain(vec2(vSurf.x * 0.08, 3.0));
          float swash = smoothstep(edge - 3.5, edge, vSurf.y) * (1.0 - smoothstep(edge, edge + 12.0, vSurf.y)) * smoothstep(0.35, 0.6, lace);
          white = clamp(max(white * smoothstep(edge - 2.0, edge + 4.0, vSurf.y), swash * 0.8), 0.0, 1.0);
          float body = smoothstep(0.08, 0.6, vRise) * 0.8;
          diffuseColor.rgb = mix(vec3(0.075, 0.24, 0.25), vec3(0.86, 0.9, 0.9), white);
          diffuseColor.a = max(white * 0.95, body) * smoothstep(${OUT.toFixed(1)}, 118.0, vSurf.y);`);
    };
    const mesh = new THREE.Mesh(g, m);
    mesh.receiveShadow = true;
    mesh.renderOrder = 1;
    // The waves rise above the flat shape it was measured from.
    g.computeBoundingSphere();
    g.boundingSphere!.radius += 4;
    this.object.add(mesh);
  }

  private wall(run: Spot[], f: Features, w: NonNullable<Beach['wall']>): THREE.BufferGeometry[] {
    const lines = f.roads.filter((r) => w.road.test(r.name ?? '') && r.kind !== 'path');
    const line = run.flatMap((s) => {
      if (s.share < w.from || s.share > w.to) return [];
      let off = -Infinity;
      for (const r of lines) for (let i = 1; i < r.points.length; i++) {
        const [p, q] = [r.points[i - 1], r.points[i]].map((x): Point => [(x[0] - s.at[0]) * s.sea[1] - (x[1] - s.at[1]) * s.sea[0], (x[0] - s.at[0]) * s.sea[0] + (x[1] - s.at[1]) * s.sea[1]]);
        if (p[0] > 0 === q[0] > 0) continue;
        off = Math.max(off, p[1] + ((q[1] - p[1]) * p[0]) / (p[0] - q[0]) + r.width / 2);
      }
      return off > -Infinity && off < -26 ? [{ s, off: off + 9 }] : [];
    });
    const out: THREE.BufferGeometry[] = [];
    for (let i = 1; i < line.length; i++) {
      const [a, b] = [line[i - 1], line[i]];
      if (b.s.along - a.s.along > STEP * 1.5 || Math.abs(a.off - b.off) > 9) continue;
      const [p, q] = [a, b].map(({ s, off }): Point => [s.at[0] + s.sea[0] * off, s.at[1] + s.sea[1] * off]);
      const mid: Point = [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2];
      const len = Math.hypot(q[0] - p[0], q[1] - p[1]);
      const y = Math.max(this.site.ground(...p), this.site.ground(...q));
      // Every so often there's a gap, with steps down to the sand.
      const gap = Math.round(a.s.along / STEP) % 8 === 0;
      const made = gap
        ? [0, 1, 2, 3].map((k) => box(len, 0.5, 0.5, 0, 0.12 - k * 0.22, -0.2 - k * 0.5, '#c2bbab'))
        : [box(len + 0.1, 2.6, 0.5, 0, -0.35, 0, '#cbc3b2'), box(len + 0.1, 0.22, 0.85, 0, 1.02, 0, '#d8d1c1'), ...[0, 1, 2].map((k) => box(len + 0.1, 1.6, 0.8, 0, -0.35 - k * 0.42, -0.6 - k * 0.8, k % 2 ? '#b9b1a0' : '#c4bcab')), ...[-1, 1].map((k) => box(0.5, 1.5, 0.9, (k * len) / 4, 0.35, 0, '#bfb7a5'))];
      const turn = Math.atan2(q[1] - p[1], q[0] - p[0]);
      out.push(...made.map((g) => g.rotateY(turn).translate(mid[0], y, -mid[1])));
    }
    return out;
  }

  private fires(run: Spot[], between?: [number, number]): THREE.BufferGeometry[] {
    if (!between) return [];
    return run.filter((s, i) => s.share > between[0] && s.share < between[1] && i % 3 === 0).flatMap((s, i) => {
      const at: Point = [s.at[0] - s.sea[0] * (26 + (i % 3) * 7), s.at[1] - s.sea[1] * (26 + (i % 3) * 7)];
      const y = this.site.ground(...at);
      const lit = i % 2 === 0;
      return [
        piece(new THREE.CylinderGeometry(0.85, 0.95, 0.6, 14, 1, true), { color: '#8b857a' }),
        piece(new THREE.CylinderGeometry(0.75, 0.75, 0.6, 14), { color: '#24201d', glow: lit ? '#ff6a1e' : undefined }).translate(0, -0.12, 0),
        ...[0, 1, 2].map((k) => piece(new THREE.CylinderGeometry(0.09, 0.09, 1.1, 6), { color: '#4a3626', glow: lit ? '#c4420c' : undefined }).rotateZ(1.2).rotateY(k * 2.1).translate(0, 0.35, 0)),
        // Tongues of flame, tall in the middle and yellow at the heart.
        ...(lit ? [0, 1, 2, 3, 4, 5, 6, 7].map((k) => {
          const [r, tall] = [k ? 0.34 : 0, (k ? 0.7 : 1.35) + ((i * 7 + k * 5) % 4) * 0.11];
          return piece(new THREE.ConeGeometry(k ? 0.17 : 0.3, tall, 6), { color: k % 3 ? '#ff8a2a' : '#ffc64a', glow: k % 3 ? '#ff6a1a' : '#ffb636' }).rotateZ(k ? -0.16 : 0).translate(r, 0.3 + tall / 2, 0).rotateY(k * 0.9 + i);
        }) : []),
        // Driftwood to sit on.
        ...[0, 1, 2].map((k) => piece(new THREE.CylinderGeometry(0.2, 0.24, 2.2, 8), { color: '#a99a85' }).rotateZ(Math.PI / 2).translate(0, 0, 2.6).rotateY(k * 2.1 + i)),
      ].map((g) => g.translate(at[0], y + 0.22, -at[1]));
    });
  }

  update({ seconds, focus, night }: Moment) {
    this.seconds.value = seconds % 36000;
    for (const { body, spot, nth, surf } of this.riders) {
      const wait = 26 + (nth % 4) * 5;
      const ride = 13;
      const t = (seconds + nth * 17.3) % (wait + ride);
      // They sit out the back until a wave comes, then stand up and ride it in.
      const up = t > wait;
      const out = up ? 112 - (t - wait) * SPEED : 112 + 5 * Math.sin(seconds * 0.2 + nth);
      const side = (nth % 5) * 6 - 12 + (up ? (t - wait) * (nth % 2 ? 2.2 : -2.2) : 0);
      const [e, n] = [spot.at[0] + spot.sea[0] * (out + 30) + spot.sea[1] * side, spot.at[1] + spot.sea[1] * (out + 30) - spot.sea[0] * side];
      body.visible = night < 0.6 && Math.hypot(e - focus.x, -n - focus.z) < 900;
      if (!body.visible) continue;
      body.position.set(e, WATER_Y + 0.35 + (up ? surf * 0.45 : 0.25 * Math.sin(seconds * 0.9 + nth)), -n);
      body.rotation.y = Math.atan2(-spot.sea[1], -spot.sea[0]) + (up ? (nth % 2 ? 0.6 : -0.6) : 0);
      body.children[0].visible = up;
      body.children[1].visible = !up;
    }
  }
}

/** Metres a second towards the shore, and metres between crests. */
const SPEED = 5;
const BREAKERS = `
  uniform float uSeconds, uSurf;
  const float SPEED = ${SPEED.toFixed(1)};
  const float GAP = 46.0;
  float bend(float x) { return 0.16 * sin(x * 0.011) + 0.07 * sin(x * 0.031 + 2.0); }
  float strength(float phase, float x) { float id = floor(phase); return 0.5 + 0.5 * sin(x * 0.012 + id * 2.4) * sin(x * 0.005 - id * 1.3); }
  // They steepen as the water shallows, and fall away as they break.
  float breaker(vec2 s) {
    float phase = (s.y + uSeconds * SPEED) / GAP + bend(s.x);
    float p = fract(phase);
    float shape = smoothstep(0.36, 0.47, p) * (1.0 - smoothstep(0.47, 0.85, p));
    return shape * (0.3 + 0.7 * strength(phase, s.x)) * smoothstep(${OUT.toFixed(1)}, 100.0, s.y) * smoothstep(6.0, 70.0, s.y);
  }`;

const box = (w: number, h: number, d: number, x: number, y: number, z: number, color: string) => piece(new THREE.BoxGeometry(w, h, d).translate(x, y, z), { color });

function glowing(night: { value: number }) {
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.92 });
  m.onBeforeCompile = (s) => {
    s.uniforms.uNight = night;
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec3 glow; varying vec3 vGlow;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvGlow = glow;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vGlow; uniform float uNight;').replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += vGlow * uNight * 2.0;');
  };
  return m;
}

/** Someone in a wetsuit, standing on their board and sitting on it. Forward is x. */
function surfer(nth: number): THREE.Group {
  const suit = ['#1b1f24', '#22303d', '#2a2a2e'][nth % 3];
  const skin = ['#c99a78', '#8a5a3c', '#e2b896', '#6d4630'][nth % 4];
  const board = piece(new THREE.SphereGeometry(1, 16, 8).scale(1.25, 0.05, 0.27), { color: ['#f2efe6', '#e8c65a', '#6fb3bf', '#d9694a'][nth % 4] });
  const limb = (a: [number, number, number], b: [number, number, number], r: number, color = suit) => {
    const [p, q] = [new THREE.Vector3(...a), new THREE.Vector3(...b)];
    const g = new THREE.CapsuleGeometry(r, p.distanceTo(q), 3, 8);
    return piece(g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), q.clone().sub(p).normalize())).translate(...p.add(q).multiplyScalar(0.5).toArray()), { color });
  };
  const head = (x: number, y: number) => piece(new THREE.SphereGeometry(0.115, 12, 10).translate(x, y, 0), { color: skin });
  const standing = [board, limb([0.38, 0.08, 0], [0.24, 0.5, 0.12], 0.07), limb([0.24, 0.5, 0.12], [0, 0.78, 0], 0.08), limb([-0.42, 0.08, 0], [-0.24, 0.48, 0.12], 0.07), limb([-0.24, 0.48, 0.12], [-0.03, 0.78, 0], 0.08), limb([0, 0.82, 0], [0.12, 1.26, -0.03], 0.14), limb([0.14, 1.3, 0.1], [0.62, 1.2, 0.2], 0.05), limb([0.1, 1.3, -0.12], [-0.42, 1.28, -0.22], 0.05), head(0.2, 1.56)];
  const sitting = [board.clone(), limb([-0.1, 0.1, 0.2], [0.25, -0.1, 0.32], 0.08), limb([-0.1, 0.1, -0.2], [0.25, -0.1, -0.32], 0.08), limb([-0.15, 0.2, 0], [-0.1, 0.62, 0], 0.14), limb([-0.1, 0.62, 0.17], [0.2, 0.2, 0.2], 0.05), limb([-0.1, 0.62, -0.17], [0.2, 0.2, -0.2], 0.05), head(-0.07, 0.92)];
  const group = new THREE.Group();
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.5 });
  for (const set of [standing, sitting]) {
    const mesh = new THREE.Mesh(merge(set), m);
    mesh.castShadow = true;
    group.add(mesh);
  }
  return group;
}
