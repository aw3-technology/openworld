import * as THREE from 'three';
import type { Point } from '../geo/types.ts';
import { SURFACE_GLSL, surfaces } from '../scene/materials.ts';
import { merge, piece } from '../scene/shapes.ts';
import { hash } from '../sim/movers.ts';
import type { Moment } from './layer.ts';
import type { Setting } from '../scene/interior.ts';

/**
 * Hillstone, 1800 Montgomery Street, which used to be Houston's. Its outline is from the map.
 * The south side follows the restaurant's own photograph; the rest is in keeping with it.
 */
export const HILLSTONE = 'way/1414702214';
type Geo = THREE.BufferGeometry;
/** Across the plan: x runs east along the south front, z comes out of it towards the path. */
type Spot = [x: number, z: number];

export const ORIGIN: Point = [-688.1, 1362.5];
export const ALONG: Point = [0.9905, 0.1374];
const spotOf = ([e, n]: Point): Spot => [(e - ORIGIN[0]) * ALONG[0] + (n - ORIGIN[1]) * ALONG[1], (e - ORIGIN[0]) * ALONG[1] - (n - ORIGIN[1]) * ALONG[0]];
const pointOf = ([x, z]: Spot): Point => [ORIGIN[0] + x * ALONG[0] + z * ALONG[1], ORIGIN[1] + x * ALONG[1] - z * ALONG[0]];
const RING = ([[-680.2, 1392.7], [-685.1, 1385.8], [-687.3, 1387.6], [-691.6, 1386.8], [-688.1, 1362.5], [-677.2, 1364], [-675.6, 1366.5], [-672.2, 1364.2], [-672.7, 1363.4], [-672.5, 1362], [-668.5, 1358.9], [-657.2, 1360.9], [-658.2, 1367.2], [-653.4, 1374.2]] as Point[]).map(spotOf);

const BRONZE = '#38332b';
const SLAT = '#2b211c';
const WOOD = '#4a2c1c';
const LEATHER = '#7c1f1b';
const LAMP = { color: '#f4c65c', glow: '#ffb52e' };

const box = (w: number, h: number, d: number, x: number, y: number, z: number, color: string, shine = 0.1, glow?: string) => piece(new THREE.BoxGeometry(w, h, d).translate(x, y, z), { color, shine, glow });
const tube = (r: number, h: number, x: number, y: number, z: number, color: string, r2 = r, shine = 0.2, glow?: string) => piece(new THREE.CylinderGeometry(r2, r, h, 14).translate(x, y, z), { color, shine, glow });
const ball = (r: number, x: number, y: number, z: number, color: string, flat = 1) => piece(new THREE.IcosahedronGeometry(r, 0).scale(1, flat, 1).translate(x, y, z), { color });
const plain = (w: number, h: number, d: number, x: number, y: number, z: number) => new THREE.BoxGeometry(w, h, d).translate(x, y, z);

/** Dark brick, laid along whichever way the wall runs. */
export function brick(color = '#6b4a40', own = 0): THREE.MeshStandardMaterial {
  const m = new THREE.MeshStandardMaterial({ color, roughness: 0.9, side: THREE.DoubleSide });
  m.customProgramCacheKey = () => `hillstone-brick-${own}`;
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, surfaces);
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vAt; varying vec3 vOut;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvAt = position; vOut = normal;');
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', `#include <common>\nvarying vec3 vAt; varying vec3 vOut;\n${SURFACE_GLSL}`)
      .replace('#include <color_fragment>', `#include <color_fragment>
        vec2 q = abs(vOut.y) > 0.6 ? vAt.xz : vec2(dot(vAt.xz, normalize(vec2(-vOut.z, vOut.x) + 1e-5)), vAt.y);
        diffuseColor.rgb *= matColour(3.0, q / 2.0);`)
      .replace('#include <opaque_fragment>', `outgoingLight += diffuseColor.rgb * vec3(1.0, 0.86, 0.68) * ${own.toFixed(2)};\n#include <opaque_fragment>`);
  };
  return m;
}

/** The name in red glass tube, with the H's sloping bar. */
function neon(tall: number): { shape: Geo; long: number } {
  const S: Spot[] = [[0.47, 0.85], [0.26, 1], [0.05, 0.78], [0.25, 0.53], [0.49, 0.26], [0.26, 0], [0.01, 0.14]];
  const letters: Record<string, [wide: number, strokes: Spot[][]]> = {
    H: [0.62, [[[0, 0], [0, 1]], [[0.62, 0], [0.62, 1]], [[0, 0.62], [0.62, 0.48]]]],
    I: [0, [[[0, 0], [0, 1]]]],
    L: [0.42, [[[0, 1], [0, 0]], [[0, 0], [0.42, 0]]]],
    S: [0.5, [S]],
    T: [0.6, [[[0, 1], [0.6, 1]], [[0.3, 1], [0.3, 0]]]],
    O: [0.98, [Array.from({ length: 25 }, (_, i): Spot => [0.49 + Math.cos((i / 24) * Math.PI * 2) * 0.49, 0.5 + Math.sin((i / 24) * Math.PI * 2) * 0.5])]],
    N: [0.64, [[[0, 0], [0, 1]], [[0, 1], [0.64, 0]], [[0.64, 0], [0.64, 1]]]],
    E: [0.42, [[[0, 0], [0, 1]], [[0, 1], [0.42, 1]], [[0, 0.5], [0.36, 0.5]], [[0, 0], [0.42, 0]]]],
  };
  const parts: Geo[] = [];
  let at = 0;
  for (const c of 'HILLSTONE') {
    const [wide, strokes] = letters[c];
    for (const s of strokes) {
      const line = s.map(([x, y]) => new THREE.Vector3((at + x) * tall, y * tall, 0));
      const curve = line.length > 2 ? new THREE.CatmullRomCurve3(line) : new THREE.LineCurve3(line[0], line[1]);
      parts.push(new THREE.TubeGeometry(curve, line.length > 2 ? 40 : 1, 0.032, 6));
    }
    at += wide + 0.3;
  }
  const long = (at - 0.3) * tall;
  return { shape: merge(parts).translate(-long / 2, 0, 0), long };
}

export function hillstone(stone: THREE.Material, night: { value: number }): { object: THREE.Object3D; update(now: Moment): void } {
  const parts: Geo[] = [];
  const bricks: Geo[] = [];
  /** Moves things made along x, facing +z, onto the stretch of wall from a to b. */
  const onto = (a: Spot, b: Spot, list: Geo[]) => list.map((g) => g.rotateY(Math.atan2(-(b[1] - a[1]), b[0] - a[0])).translate(a[0], 0, a[1]));
  const glazing = (from: number, to: number, top: number): Geo[] => {
    const long = to - from;
    const n = Math.max(1, Math.round(long / 1.3));
    const mid = (from + to) / 2;
    return [
      // A dim room behind each pane: light near the ceiling, dark booths below, and people here and there.
      ...Array.from({ length: n }, (_, i) => {
        const [x, w, seed] = [from + ((i + 0.5) / n) * long, long / n, from * 3.1 + i * 7.7 + long];
        const [wall, dark] = [['#4a2611', '#5c3216', '#3b1d0d'][Math.floor(hash(seed) * 3)], '#120905'];
        const list = [box(w, top - 1.45, 0.05, x, (top + 1.45) / 2, -0.12, '#2a2119', 0.9, wall), box(w, 0.62, 0.05, x, 1.14, -0.12, '#241b14', 0.9, '#2e160a'), box(w, 0.48, 0.05, x, 0.59, -0.12, '#1c1511', 0.9, dark), tube(0.09, 0.05, x + w * 0.2, top - 0.42, -0.1, '#f7ead0', 0.09, 0, '#ffd08a')];
        if (hash(seed + 2) < 0.55) list.push(piece(new THREE.CapsuleGeometry(0.2, 0.3, 3, 10).scale(1, 1, 0.1).translate(x - w * 0.15, 1.02, -0.09), { color: '#17110d' }), piece(new THREE.SphereGeometry(0.115, 12, 8).scale(1, 1.15, 0.1).translate(x - w * 0.15, 1.5, -0.09), { color: '#17110d' }));
        return list;
      }).flat(),
       box(long, 0.1, 0.16, mid, top - 0.05, -0.05, BRONZE, 0.5), box(long, 0.36, 0.22, mid, 0.18, -0.08, BRONZE, 0.3),
      ...Array.from({ length: n + 1 }, (_, i) => box(0.07, top - 0.3, 0.16, from + (i / n) * long, top / 2 + 0.15, -0.05, BRONZE, 0.5)),
      // Shaded lamps on the tables just inside.
      ...Array.from({ length: Math.floor(long / 2.4) }, (_, i) => box(0.42, 0.3, 0.03, from + 1.2 + i * 2.4, 1.22, -0.085, LAMP.color, 0, LAMP.glow)),
    ];
  };
  const slats = (from: number, to: number, low: number, high: number): Geo[] => {
    const [long, mid] = [to - from, (from + to) / 2];
    const posts = Math.max(1, Math.round(long / 2.6));
    return [
      box(long, high - low - 0.55, 0.08, mid, (low + high - 0.55) / 2, 0, '#17120f'),
      ...Array.from({ length: Math.floor((high - low) / 0.36) + 1 }, (_, i) => piece(new THREE.BoxGeometry(long + 0.1, 0.045, 0.34).rotateX(0.42).translate(mid, low + i * 0.36, 0.3), { color: SLAT, shine: 0.25 })),
      ...Array.from({ length: posts + 1 }, (_, i) => box(0.09, high - low, 0.1, from + 0.1 + (i / posts) * (long - 0.2), (low + high) / 2, 0.12, '#17120f')),
    ];
  };
  const [HEAD, TOP, LOW] = [2.95, 5.2, 3.15];

  // The south front: a tall chimney with an open fire, and the name on dark slats beside it.
  const chimney = { from: 1.3, to: 4.9, out: 0.75, high: 7.9 };
  const [deep, middle] = [chimney.out + 1.2, (chimney.out - 1.2) / 2];
  bricks.push(plain(0.9, 1.75, deep, chimney.from + 0.45, 0.875, middle), plain(0.9, 1.75, deep, chimney.to - 0.45, 0.875, middle), plain(3.6, chimney.high - 1.75, deep, 3.1, (chimney.high + 1.75) / 2, middle), plain(1.8, 0.3, deep, 3.1, 0.15, middle));
  parts.push(box(1.8, 1.5, 0.1, 3.1, 1.05, -0.3, '#0c0a09'), box(2.2, 0.09, 0.5, 3.1, 0.34, chimney.out, '#8b857a'), box(3.8, 0.16, deep + 0.2, 3.1, chimney.high + 0.08, middle, '#4d4a45'));
  for (const [x, y, a] of [[2.85, 0.45, 0.2], [3.3, 0.45, -0.25], [3.08, 0.6, 0.08]]) parts.push(piece(new THREE.CylinderGeometry(0.075, 0.085, 0.95, 8).rotateZ(Math.PI / 2).rotateY(a).translate(x, y, 0.15), { color: '#33241a', glow: '#5a1c05' }));
  const front: [Spot, Spot] = [RING[4], RING[5]];
  parts.push(...onto(...front, [...glazing(0, chimney.from, HEAD), ...slats(0, chimney.from, HEAD, TOP), ...glazing(chimney.to, 11, HEAD), ...slats(chimney.to, 11, HEAD, TOP + 0.35)]));

  // The other sides of the main room: brick piers, glass between them and slats above.
  const side = (a: Spot, b: Spot, solid = false) => {
    const long = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (solid) return void bricks.push(...onto(a, b, [plain(long, TOP, 0.3, long / 2, TOP / 2, -0.15)]));
    const n = Math.max(1, Math.round(long / 6));
    for (let i = 0; i < n; i++) {
      const [from, to] = [(i / n) * long, ((i + 1) / n) * long];
      const pier = Math.min(1.5, (to - from) * 0.3);
      bricks.push(...onto(a, b, [plain(pier, TOP - 0.3, 0.5, from + pier / 2, (TOP - 0.3) / 2, -0.1)]));
      parts.push(...onto(a, b, [...glazing(from + pier, to, HEAD), ...slats(from + pier, to, HEAD, TOP)]));
    }
  };
  side(RING[3], RING[4]);
  side(RING[5], RING[6]);
  side(RING[6], RING[7]);
  side(RING[12], RING[13]);
  side(RING[13], RING[0]);
  // The front door, in the corner of the terrace.
  parts.push(...onto(RING[6], RING[7], [box(1.5, 2.6, 0.16, 2.05, 1.3, 0.06, BRONZE, 0.4), box(1.2, 2.4, 0.1, 2.05, 1.2, 0.14, '#6b3d22', 0.55), box(0.05, 0.9, 0.07, 1.6, 1.15, 0.24, '#c08a4a', 0.9), box(0.36, 1.2, 0.03, 2.15, 1.45, 0.2, '#2a2119', 0.9, '#7a451c'), box(2.1, 0.12, 1.1, 2.05, 2.72, 0.5, SLAT)]));
  for (const i of [0, 1, 2]) side(RING[i], RING[i + 1], true);
  const over = Math.hypot(RING[12][0] - RING[7][0], RING[12][1] - RING[7][1]);
  parts.push(...onto(RING[7], RING[12], slats(0, over, LOW + 0.2, TOP)));

  // The glass pavilion by the path, under a deep flat roof with lights in it.
  for (let i = 7; i < 12; i++) {
    const [a, b] = [RING[i], RING[i + 1]];
    parts.push(...onto(a, b, glazing(0, Math.hypot(b[0] - a[0], b[1] - a[1]), LOW)));
  }
  const slab = (outline: Spot[], y: number, thick: number, color: string) => piece(new THREE.ExtrudeGeometry(new THREE.Shape(outline.map(([x, z]) => new THREE.Vector2(x, -z))), { depth: thick, bevelEnabled: false }).rotateX(-Math.PI / 2).translate(0, y, 0), { color, shine: 0.15 });
  parts.push(slab([[14.4, 0.6], [14.1, 3], [17.8, 7.5], [31.7, 7.2], [31.5, -0.8]], LOW, 0.32, '#2b2722'));
  for (let x = 18.5; x < 31.5; x += 1.6) parts.push(tube(0.09, 0.03, x, LOW - 0.01, 6.75, '#f7ead0', 0.09, 0, '#ffdf9e'));
  parts.push(slab([...RING.slice(0, 8), RING[12], RING[13]], 4.45, 0.2, '#57534d'));
  // Air handling on the roof, out of sight from the street.
  parts.push(box(2.6, 1.1, 1.8, 8, 5.2, -17, '#8d9092', 0.4), box(1.6, 0.8, 1.6, 15, 5.05, -14, '#8d9092', 0.4));

  // The terrace, behind a low brick wall with small lights.
  parts.push(slab([[-2.2, 0], [-2.2, 6.5], [18.4, 6.5], [15.6, 2.6], [15.6, 0.4], [13, -2], [11, 0]], 0.02, 0.09, '#8f8577'));
  const wall = (from: number, to: number) => {
    bricks.push(plain(to - from, 0.8, 0.34, (from + to) / 2, 0.4, 6.85));
    parts.push(box(to - from, 0.07, 0.44, (from + to) / 2, 0.83, 6.85, '#6d4a3f'));
    for (let x = from + 1.4; x < to - 0.5; x += 3) parts.push(box(0.2, 0.13, 0.04, x, 0.5, 7.03, '#f7edd8', 0, '#ffe6b0'));
  };
  wall(-2.6, 12.4);
  wall(14.4, 31.5);
  bricks.push(plain(0.34, 0.8, 7, -2.43, 0.4, 3.4));
  parts.push(box(0.44, 0.07, 7.2, -2.43, 0.83, 3.4, '#6d4a3f'));
  // A clipped hedge at the corner, then tall grasses.
  parts.push(box(5.5, 0.85, 0.6, 0.7, 0.5, 6.2, '#263b20'));
  for (let i = 0; i < 900; i++) parts.push(ball(0.07 + hash(i) * 0.07, -2.1 + hash(i * 1.3) * 5.6, 0.55 + Math.sqrt(hash(i * 2.7)) * 0.42, 5.95 + hash(i * 3.1) * 0.5, ['#2c4526', '#375630', '#24391f'][i % 3], 0.8));
  for (let i = 0; i < 420; i++) {
    const x = i < 300 ? 3.6 + hash(i * 1.1) * 8.6 : 14.7 + hash(i * 1.1) * 3;
    parts.push(piece(new THREE.ConeGeometry(0.022, 0.75 + hash(i) * 0.5, 3).translate(0, 0.45, 0).rotateZ((hash(i * 5.3) - 0.5) * 0.9).rotateX((hash(i * 7.7) - 0.5) * 0.7).translate(x, 0.45, 6.2 + hash(i * 2.3) * 0.45), { color: ['#5d7a35', '#48672d', '#7a9447'][i % 3] }));
  }
  for (const [x, z] of [[12, 5.6], [14.9, 5.7], [11.6, 0.9], [32.2, 5.6]]) {
    parts.push(tube(0.3, 0.55, x, 0.38, z, '#a5603c', 0.42), tube(0.45, 0.09, x, 0.68, z, '#b06a44'));
    parts.push(tube(0.03, 0.8, x, 0.9, z, '#5b4330'));
    for (let i = 0; i < 190; i++) {
      const [a, up] = [hash(i * 1.9 + x) * 6.28, hash(i * 3.3 + x)];
      const r = Math.sqrt(hash(i * 4.1 + z)) * (0.28 + Math.sin(up * 2.7) * 0.32);
      parts.push(ball(0.06 + hash(i + x) * 0.07, x + Math.cos(a) * r, 0.85 + up * 1.45, z + Math.sin(a) * r, ['#2f4d28', '#3d6033', '#4b7040'][i % 3]));
    }
  }
  // Yellow umbrellas over the tables.
  for (const [x, z] of [[6.4, 4], [10.4, 4.1], [0, 3.6]]) {
    const cloth = new THREE.ConeGeometry(1.95, 0.75, 8, 1, true).translate(0, 2.6, 0);
    const under = cloth.clone().scale(0.995, 1, 0.995).translate(0, -0.02, 0);
    const flip = (under.index ? under.toNonIndexed() : under) as Geo;
    const p = flip.getAttribute('position');
    for (let i = 0; i < p.count; i += 3) {
      const keep = [p.getX(i), p.getY(i), p.getZ(i)] as const;
      p.setXYZ(i, p.getX(i + 1), p.getY(i + 1), p.getZ(i + 1));
      p.setXYZ(i + 1, ...keep);
    }
    flip.computeVertexNormals();
    parts.push(piece(cloth.translate(x, 0, z), { color: '#e3b92b', glow: '#4a3806' }), piece(flip.translate(x, 0, z), { color: '#d9ad22', glow: '#8a6a10' }), tube(0.035, 2.85, x, 1.47, z, '#a88658'), tube(0.3, 0.1, x, 0.15, z, '#4d4a45'));
    parts.push(tube(0.55, 0.05, x, 0.84, z, '#8b5e3b', 0.55, 0.4));
    for (let k = 0; k < 4; k++) {
      const a = (k / 4) * Math.PI * 2 + 0.6;
      const seat = [box(0.44, 0.06, 0.44, 0, 0.55, 0, '#8b5e3b'), box(0.05, 0.48, 0.44, 0.21, 0.82, 0, '#8b5e3b'), ...[-1, 1].flatMap((s) => [-1, 1].map((t) => box(0.045, 0.45, 0.045, s * 0.19, 0.32, t * 0.19, '#6f4a2e')))];
      parts.push(...seat.map((g) => g.translate(0.98, 0, 0).rotateY(a).translate(x, 0, z)));
    }
  }
  // Bollard lights along the far side of the path.
  for (let x = 1; x < 33; x += 6.5) parts.push(tube(0.085, 0.8, x, 0.4, 10.3, '#17191b', 0.085, 0.4), tube(0.08, 0.14, x, 0.87, 10.3, '#fff4dc', 0.08, 0, '#fff0cc'), tube(0.095, 0.05, x, 0.96, 10.3, '#17191b', 0.095, 0.4));

  const object = new THREE.Group();
  for (const m of [new THREE.Mesh(merge(parts), stone), new THREE.Mesh(merge(bricks), brick())]) {
    m.castShadow = m.receiveShadow = true;
    object.add(m);
  }
  const red = new THREE.Color('#ff1712');
  const glow = new THREE.MeshBasicMaterial({ color: red });
  const name = neon(0.72);
  const south = new THREE.Mesh(name.shape, glow);
  south.position.set(7.95, HEAD + 0.62, 0.56);
  object.add(south);
  // The same again for people coming along the Embarcadero.
  const [a, b] = [RING[13], RING[0]];
  const bay = new THREE.Mesh(name.shape, glow);
  const [ux, uz] = [(b[0] - a[0]) / 32.6, (b[1] - a[1]) / 32.6];
  bay.position.set(a[0] + ux * 9.3 - uz * 0.56, HEAD + 0.62, a[1] + uz * 9.3 + ux * 0.56);
  bay.rotation.y = Math.atan2(-uz, ux);
  object.add(bay);

  const fire = Array.from({ length: 7 }, (_, i) => {
    const m = new THREE.Mesh(new THREE.LatheGeometry([[0, 0], [0.11, 0.08], [0.14, 0.18], [0.1, 0.34], [0.045, 0.5], [0, 0.64]].map(([x, y]) => new THREE.Vector2(x, y)), 10), new THREE.MeshBasicMaterial({ color: i % 2 ? '#ff7a1a' : '#ffc044', transparent: true, opacity: 0.85, blending: THREE.AdditiveBlending, depthWrite: false }));
    m.position.set(2.72 + i * 0.13, 0.48, 0.12 + (i % 3) * 0.07);
    object.add(m);
    return m;
  });
  return {
    object,
    update({ seconds }) {
      glow.color.copy(red).multiplyScalar(1 + night.value * 0.35);
      fire.forEach((m, i) => m.scale.set(1, 0.75 + Math.sin(seconds * (7 + i * 1.3) + i * 2) * 0.22 + Math.sin(seconds * 13 + i) * 0.12, 1));
    },
  };
}

// Inside. Everything faces +x and stands on the floor, like the rest of the furniture.

const lampOn = (x: number, y: number, z: number) => [tube(0.07, 0.04, x, y + 0.02, z, '#8a6a34', 0.07, 0.7), tube(0.018, 0.22, x, y + 0.14, z, '#8a6a34', 0.018, 0.7), tube(0.15, 0.2, x, y + 0.33, z, LAMP.color, 0.1, 0, LAMP.glow)];
const place = (x: number, y: number, z: number) => [tube(0.13, 0.015, x, y + 0.01, z, '#f4f1ea', 0.13, 0.5), tube(0.03, 0.13, x + 0.05, y + 0.07, z + 0.2, '#cfdde2', 0.035, 0.9)];
const stool = (x: number, z: number) => [tube(0.19, 0.09, x, 0.76, z, LEATHER, 0.19, 0.4), tube(0.03, 0.72, x, 0.37, z, '#8a6a34', 0.03, 0.6), tube(0.2, 0.03, x, 0.02, z, '#8a6a34', 0.2, 0.6)];
const seatAt = (x: number, z: number, turn: number) => [box(0.48, 0.09, 0.48, 0, 0.45, 0, LEATHER, 0.4), box(0.07, 0.5, 0.48, -0.23, 0.74, 0, LEATHER, 0.4), ...[-1, 1].flatMap((s) => [-1, 1].map((t) => box(0.045, 0.42, 0.045, s * 0.2, 0.21, t * 0.2, WOOD)))].map((g) => g.rotateY(turn).translate(x, 0, z));
const furniture: Setting['furniture'] = {
  booth: () => merge([
    ...[-1, 1].flatMap((s) => [box(1.45, 0.42, 0.6, 0, 0.21, s * 0.95, WOOD, 0.4), box(1.45, 0.13, 0.62, 0, 0.47, s * 0.93, LEATHER, 0.45), box(1.45, 0.75, 0.16, 0, 0.9, s * 1.2, LEATHER, 0.45), box(1.5, 1.38, 0.07, 0, 0.69, s * 1.31, WOOD, 0.5)]),
    box(1.35, 0.06, 0.8, 0, 0.76, 0, '#5d3822', 0.6), box(0.12, 0.74, 0.3, -0.3, 0.37, 0, '#2a1a12'), ...lampOn(-0.5, 0.79, 0), ...place(0.2, 0.79, -0.24), ...place(0.2, 0.79, 0.2),
  ]),
  table: () => merge([box(0.95, 0.05, 0.95, 0, 0.75, 0, '#5d3822', 0.6), tube(0.05, 0.72, 0, 0.36, 0, '#2a1a12'), tube(0.28, 0.04, 0, 0.02, 0, '#2a1a12'), ...lampOn(0, 0.78, 0), ...place(0.3, 0.78, 0), ...place(-0.3, 0.78, 0), ...seatAt(-0.82, 0, 0), ...seatAt(0.82, 0, Math.PI)]),
  bar: () => {
    const bottles = Array.from({ length: 72 }, (_, i) => tube(0.04, 0.27, -2.7 + (i % 24) * 0.235, [1.17, 1.6, 2.03][Math.floor(i / 24)] + 0.14, (i % 2 ? 0.07 : -0.07), ['#6b3a12', '#26472c', '#c98a35', '#d9e2e0', '#7a1e1a'][Math.floor(hash(i) * 5)], 0.025, 0.95));
    return merge([
      ...[-1, 1].flatMap((s) => [box(7, 1.02, 0.5, 0, 0.51, s * 1.35, WOOD, 0.45), box(7.2, 0.07, 0.72, 0, 1.06, s * 1.4, '#6d4226', 0.8), piece(new THREE.CylinderGeometry(0.025, 0.025, 7, 8).rotateZ(Math.PI / 2).translate(0, 0.2, s * 1.72), { color: '#b18a45', shine: 0.9 }), ...Array.from({ length: 8 }, (_, i) => stool(-3.1 + i * 0.885, s * 2.05)).flat(), ...lampOn(-3.2, 1.09, s * 1.4), ...lampOn(3.2, 1.09, s * 1.4)]),
      ...[-1, 1].flatMap((s) => [box(0.5, 1.02, 2.7, s * 3.35, 0.51, 0, WOOD, 0.45), box(0.72, 0.07, 3.1, s * 3.4, 1.06, 0, '#6d4226', 0.8)]),
      box(5.9, 0.95, 0.42, 0, 0.48, 0, '#2a1a12'), ...[1.13, 1.56, 1.99, 2.42].map((y) => box(5.9, 0.04, 0.4, 0, y, 0, '#6d4226', 0.6, '#5a3208')), ...[-2.95, 0, 2.95].map((x) => box(0.06, 1.5, 0.4, x, 1.7, 0, WOOD)), ...bottles,
    ]);
  },
  // The open kitchen: a pass with heat lamps, and the grill and hood behind.
  openKitchen: () => merge([
    box(0.75, 1.0, 7, 0, 0.5, 0, '#6b4336'), box(0.95, 0.06, 7.1, 0, 1.03, 0, '#c9cdd0', 0.8), box(0.4, 0.04, 7, -0.05, 1.55, 0, '#c9cdd0', 0.8), ...[-3.4, 0, 3.4].map((z) => box(0.05, 0.5, 0.05, -0.05, 1.3, z, '#9da2a6', 0.8)),
    ...Array.from({ length: 6 }, (_, i) => tube(0.11, 0.14, 0.1, 1.42, -2.9 + i * 1.16, '#c9762c', 0.05, 0.6, '#ff9a3c')), ...Array.from({ length: 6 }, (_, i) => tube(0.14, 0.02, 0.12, 1.07, -2.7 + i * 1.1, '#f4f1ea', 0.14, 0.5)),
    box(0.8, 0.95, 6.6, -2.3, 0.48, 0, '#b4b9bc', 0.7), box(0.75, 0.05, 2.4, -2.3, 0.98, -1.2, '#17130f', 0.2, '#ff5a14'), box(1.1, 0.7, 6.6, -2.3, 2.6, 0, '#c9cdd0', 0.75), box(0.05, 1.5, 6.6, -2.72, 1.6, 0, '#d6dadb', 0.6),
  ]),
  piano: () => {
    const lid = new THREE.Shape();
    lid.moveTo(0, -0.74).lineTo(0, 0.74).lineTo(0.9, 0.74).bezierCurveTo(1.3, 0.7, 1.1, 0.1, 1.6, 0).bezierCurveTo(2, -0.15, 1.9, -0.74, 1.4, -0.74).lineTo(0, -0.74);
    const top = (y: number, tall: number) => new THREE.ExtrudeGeometry(lid, { depth: tall, bevelEnabled: false, curveSegments: 14 }).rotateX(-Math.PI / 2).translate(0, y, 0);
    return merge([
      piece(top(0.62, 0.34), { color: '#0d0d0f', shine: 0.95 }), piece(top(0, 0.03).rotateX(0.62).translate(0, 1.42, 0.25), { color: '#0d0d0f', shine: 0.95 }), box(0.03, 0.62, 0.03, 0.9, 1.2, -0.45, '#0d0d0f'),
      box(0.26, 0.1, 1.44, -0.12, 0.68, 0, '#0d0d0f', 0.9), box(0.15, 0.03, 1.26, -0.14, 0.745, 0, '#f4f1ea', 0.6), ...Array.from({ length: 20 }, (_, i) => box(0.09, 0.03, 0.022, -0.1, 0.765, -0.59 + i * 0.062, '#101012')),
      ...[[0.1, -0.6], [0.1, 0.6], [1.5, -0.4]].map(([x, z]) => tube(0.05, 0.62, x, 0.31, z, '#0d0d0f')), box(0.4, 0.07, 0.8, -0.72, 0.47, 0, '#17171a'), ...[-0.3, 0.3].map((z) => box(0.32, 0.44, 0.05, -0.72, 0.22, z, '#17171a')),
    ]);
  },
  bass: () => merge([
    ...[[0.36, 0.45, 0.32], [0.27, 0.95, 0.26]].map(([r, y, w]) => piece(new THREE.SphereGeometry(r, 18, 12).scale(0.38, 1, w / 0.32).translate(0, y, 0), { color: '#8a4a1e', shine: 0.8 })),
    box(0.05, 1.05, 0.055, 0.07, 1.45, 0, '#17110d', 0.5), box(0.07, 0.16, 0.09, 0.05, 2.02, 0, '#5b2f14', 0.6), box(0.05, 0.03, 0.16, 0.16, 0.72, 0, '#c9a678'), tube(0.012, 0.2, 0, 0.08, 0, '#b9bdc2'),
  ]),
  painting: () => merge([box(0.05, 1.0, 1.5, 0, 2.15, 0, '#17120f', 0.4), box(0.02, 0.86, 1.36, 0.03, 2.15, 0, '#d8cdb6'), box(0.02, 0.5, 0.6, 0.04, 2.2, -0.25, '#a5402c'), box(0.02, 0.3, 0.8, 0.045, 2.0, 0.2, '#24405c'), box(0.12, 0.05, 0.6, 0.12, 2.76, 0, '#b18a45', 0.8, '#ffca6a')]),
};

const TURN = Math.atan2(ALONG[1], ALONG[0]);
const [EAST, NORTH, WEST, SOUTH] = [0, 1, 2, 3].map((k) => TURN + (k * Math.PI) / 2);
export const hillstoneRoom: Setting = (() => {
  const s: Setting = { floor: 'wood', tint: '#8f6a4e', ceiling: '#4a372b', wall: () => brick('#8a5a4b', 0.34), furniture, items: [], people: [], lamps: [] };
  const item = (name: string, at: Spot, turn: number, blocks: [forward: number, left: number, r: number][] = [[0, 0, 1]]) => {
    const p = pointOf(at);
    const [c, k] = [Math.cos(turn), Math.sin(turn)];
    s.items.push({ name, at: p, turn, blocks: blocks.map(([f, l, r]) => ({ x: p[0] + c * f - k * l, y: p[1] + k * f + c * l, r })) });
  };
  const person = (role: string, at: Spot, turn: number, sit = false, up = 0, says?: string[]) => s.people.push({ role, at: pointOf(at), turn, sit, up, says });

  // Booths down the west wall, with pictures between them.
  for (let i = 0; i < 6; i++) {
    const z = -3.4 - i * 2.75;
    item('booth', [1.35, z], EAST, [[0, 0.8, 0.8], [0, -0.8, 0.8], [0, 0, 0.8]]);
    if (i % 3 !== 1) person(['diner', 'guest', 'elder'][i % 3], [1.5, z - 0.85], SOUTH, true, 0.05);
    if (i % 2 === 0) person(['guest', 'office', 'diner'][i % 3], [1.3, z + 0.85], NORTH, true, 0.05);
  }
  for (const z of [-4.8, -10.3, -15.8]) item('painting', [0.42, z], EAST, []);

  // The bar stands in the middle of the room.
  item('bar', [15.5, -8.5], EAST, Array.from({ length: 8 }, (_, i): [number, number, number] => [-3.2 + i * 0.914, 0, 1.75]));
  person('waiter', [14.2, -7.85], SOUTH, false, 0, ['What can I get you? The bar’s first come, first served.', 'Stay for the music. They start around six.']);
  person('waiter', [17, -9.15], NORTH);
  for (const [x, side] of [[12.4, 1], [13.3, 1], [15.95, 1], [17.7, 1], [13.3, -1], [15.05, -1], [18.6, -1]]) person(['diner', 'office', 'guest', 'elder'][Math.round(x * 3) % 4], [x, -8.5 + side * 2.05], side > 0 ? NORTH : SOUTH, true, 0.33);

  item('openKitchen', [6.6, -19.3], SOUTH, [-3, -2, -1, 0, 1, 2, 3].map((l): [number, number, number] => [0, l, 0.8]));
  person('chef', [5, -20.5], SOUTH, false, 0, ['The ribs come off the bone when they’re ready, not before.', 'I like that you can see us work.']);
  person('chef', [8.2, -20.5], SOUTH);

  // The trio, in the corner that faces the water.
  item('piano', [26.6, -6.2], EAST, [[0.8, 0, 1.05], [-0.7, 0, 0.45]]);
  person('musician', [25.95, -6.2], EAST, true, 0.04, ['We’re a trio. We play every night.', 'Any requests? Keep it slow.']);
  item('bass', [27.3, -8.5], SOUTH, [[0, 0, 0.45]]);
  person('musician', [27.3, -8.95], SOUTH);
  person('musician', [29.2, -4.1], WEST, false, 0, ['I sit this chorus out.', 'The room does half the work.']);

  // Tables in the glass pavilion and round the bar.
  for (const [x, z] of [[18.6, 3], [21.4, 3.9], [24.2, 3.9], [27, 3.9], [20, 1.1], [23, 1.2], [26, 1.2], [28.8, 1.6], [21.6, -5.2], [21.6, -8.4], [21.6, -11.6], [8, -4], [8, -7.4], [8, -10.8], [8, -14.2], [17, -14.8], [13.4, -15.2]] as Spot[]) {
    item('table', [x, z], EAST, [[0, 0, 0.95]]);
    if (hash(x * 3.7 + z) < 0.7) person(['diner', 'guest', 'office', 'elder'][Math.floor(hash(x + z * 2) * 4)], [x - 0.76, z], EAST, true, 0.03);
    if (hash(x * 1.9 + z * 5) < 0.6) person(['guest', 'diner', 'elder', 'office'][Math.floor(hash(x * 2 + z) * 4)], [x + 0.76, z], WEST, true, 0.03);
    s.lamps.push(pointOf([x, z]));
  }
  person('host', [12, -3.6], SOUTH, false, 0, ['Welcome to Hillstone. It was Houston’s before, if you’re looking for that.', 'We’ll find you a booth.']);
  person('waiter', [11, -12.6], SOUTH);
  for (let i = 0; i < 6; i++) s.lamps.push(pointOf([1.4, -3.4 - i * 2.75]), pointOf([12.6 + i * 1.2, -7.1]), pointOf([12.6 + i * 1.2, -9.9]));
  return s;
})();
