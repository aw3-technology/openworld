import * as THREE from 'three';
import { lamplit } from '../scene/lamplight.ts';
import { away, type Block, contains } from '../geo/geometry.ts';
import type { Point } from '../geo/types.ts';
import { SURFACE_GLSL, surfaces } from '../scene/materials.ts';
import { merge, piece } from '../scene/shapes.ts';
import { hash } from '../sim/movers.ts';
import { figureGeometry, seated } from './figures.ts';
import type { Moment } from './layer.ts';
import { dishOf, type Seat, served } from './meal.ts';
import { ROLES } from './roles.ts';
import type { Setting } from '../scene/interior.ts';

/**
 * Hillstone, 1800 Montgomery Street, which used to be Houston's. Its outline is from the map, and so
 * are the four yellow sails over the back patio. The rest follows photographs: the south side, both
 * patios, and inside, the red booths, the long beam and lattice, the leaf lamps and the penguins.
 * How many booths there are, and the way round the room, is a fair guess.
 */
export const HILLSTONE = 'way/1414702214';
type Geo = THREE.BufferGeometry;
/** Across the plan: x runs east along the south front, z comes out of it towards the path. */
type Spot = [x: number, z: number];

export const ORIGIN: Point = [-688.1, 1362.5];
export const ALONG: Point = [0.9905, 0.1374];
const spotOf = ([e, n]: Point): Spot => [(e - ORIGIN[0]) * ALONG[0] + (n - ORIGIN[1]) * ALONG[1], (e - ORIGIN[0]) * ALONG[1] - (n - ORIGIN[1]) * ALONG[0]];
const pointOf = ([x, z]: Spot): Point => [ORIGIN[0] + x * ALONG[0] + z * ALONG[1], ORIGIN[1] + x * ALONG[1] - z * ALONG[0]];
const PLAN: Point[] = [[-680.2, 1392.7], [-685.1, 1385.8], [-687.3, 1387.6], [-691.6, 1386.8], [-688.1, 1362.5], [-677.2, 1364], [-675.6, 1366.5], [-672.2, 1364.2], [-672.7, 1363.4], [-672.5, 1362], [-668.5, 1358.9], [-657.2, 1360.9], [-658.2, 1367.2], [-653.4, 1374.2]];
const RING = PLAN.map(spotOf);

/** The dining room runs along the Embarcadero side: u goes north-west beside that wall, v comes in from it. */
const [CORNER, FAR]: Point[] = [[-653.4, 1374.2], [-680.2, 1392.7]];
const LONG = Math.hypot(FAR[0] - CORNER[0], FAR[1] - CORNER[1]);
const U: Point = [(FAR[0] - CORNER[0]) / LONG, (FAR[1] - CORNER[1]) / LONG];
const within = (u: number, v: number): Point => [CORNER[0] + U[0] * u - U[1] * v, CORNER[1] + U[1] * u + U[0] * v];

const BRONZE = '#3b4338';
const SLAT = '#77746c';
const WOOD = '#5b2e1a';
const CHERRY = '#6a3019';
const LEATHER = '#861419';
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
    lamplit(s);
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
function neon(tall: number, words = 'HILLSTONE'): { shape: Geo; long: number } {
  const S: Spot[] = [[0.47, 0.85], [0.26, 1], [0.05, 0.78], [0.25, 0.53], [0.49, 0.26], [0.26, 0], [0.01, 0.14]];
  const letters: Record<string, [wide: number, strokes: Spot[][]]> = {
    H: [0.62, [[[0, 0], [0, 1]], [[0.62, 0], [0.62, 1]], [[0, 0.62], [0.62, 0.48]]]],
    I: [0, [[[0, 0], [0, 1]]]],
    L: [0.42, [[[0, 1], [0, 0]], [[0, 0], [0.42, 0]]]],
    S: [0.5, [S]],
    T: [0.6, [[[0, 1], [0.6, 1]], [[0.3, 1], [0.3, 0]]]],
    O: [0.98, [Array.from({ length: 25 }, (_, i): Spot => [0.49 + Math.cos((i / 24) * Math.PI * 2) * 0.49, 0.5 + Math.sin((i / 24) * Math.PI * 2) * 0.5])]],
    U: [0.62, [[[0, 1], [0, 0.3], [0.1, 0.06], [0.31, 0], [0.52, 0.06], [0.62, 0.3], [0.62, 1]]]],
    "'": [0, [[[0, 1], [0, 0.78]]]],
    N: [0.64, [[[0, 0], [0, 1]], [[0, 1], [0.64, 0]], [[0.64, 0], [0.64, 1]]]],
    E: [0.42, [[[0, 0], [0, 1]], [[0, 1], [0.42, 1]], [[0, 0.5], [0.36, 0.5]], [[0, 0], [0.42, 0]]]],
  };
  const parts: Geo[] = [];
  let at = 0;
  for (const c of words) {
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

/** Someone in a booth, seen side on through the window: the usual figure, pressed nearly flat behind the glass. */
function sitter(x: number, seed: number): Geo[] {
  const role = ROLES[['diner', 'guest', 'office'][Math.floor(hash(seed * 1.3) * 3)]];
  const coat = new THREE.Color(['#8c4a3e', '#3e5876', '#4f6b52', '#b9a98c', '#5a4a6b', '#a9713c'][Math.floor(hash(seed * 1.9) * 6)]);
  const skin = new THREE.Color().setRGB(0.115, 0.055, 0.033).lerp(new THREE.Color().setRGB(0.64, 0.395, 0.285), hash(seed * 2.3));
  const g = seated(figureGeometry(role.figure, 0.034, 0.02)).toNonIndexed();
  const [p, n, color, part, glow] = ['position', 'normal', 'color', 'part', 'glow'].map((k) => g.getAttribute(k));
  const c = new THREE.Color();
  for (let k = 0; k < p.count; k++) {
    // Bodies here take no colours of their own, so they're painted in, and lit from the lamp in front.
    const kind = part.getX(k);
    c.fromBufferAttribute(color as THREE.BufferAttribute, k);
    if (kind > 2.5) c.setRGB(0.03, 0.032, 0.04);
    else if (kind > 1.5) c.copy(skin);
    else if (kind > 0.5) c.multiply(coat);
    color.setXYZ(k, c.r, c.g, c.b);
    c.multiplyScalar(0.1 + 0.3 * Math.max(0, n.getX(k) * 0.8 + n.getZ(k) * 0.4));
    glow.setXYZ(k, c.r, c.g * 0.82, c.b * 0.6);
    part.setXYZW(k, 0, 0, 0, 0);
  }
  const back = piece(new THREE.BoxGeometry(0.12, 0.72, 0.3).translate(-0.27, 0.8, 0), { color: LEATHER, glow: '#1d0405' });
  return [back, g].map((o) => o.scale(1, 1, 0.09).translate(x, 0, -0.062));
}
export function* hillstone(stone: THREE.Material, night: { value: number }): Generator<void, { object: THREE.Object3D; update(now: Moment): void }> {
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
        const list = [box(w, top - 1.45, 0.05, x, (top + 1.45) / 2, -0.12, '#5b4532', 0.9, wall), box(w, 0.62, 0.05, x, 1.14, -0.12, '#4a2f22', 0.9, '#2e160a'), box(w, 0.48, 0.05, x, 0.59, -0.12, '#33241c', 0.9, dark), tube(0.09, 0.05, x + w * 0.2, top - 0.42, -0.1, '#f7ead0', 0.09, 0, '#ffd08a')];
        if (hash(seed + 2) < 0.55) list.push(...sitter(x - w * 0.12, seed));
        return list;
      }).flat(),
       box(long, 0.1, 0.16, mid, top - 0.05, -0.05, BRONZE, 0.5), box(long, 0.36, 0.22, mid, 0.18, -0.08, BRONZE, 0.3),
      ...Array.from({ length: n + 1 }, (_, i) => box(0.07, top - 0.3, 0.16, from + (i / n) * long, top / 2 + 0.15, -0.05, BRONZE, 0.5)),
      // Shaded lamps on the tables just inside.
      ...Array.from({ length: Math.floor(long / 2.4) }, (_, i) => [tube(0.13, 0.32, 0, 1.26, 0, LAMP.color, 0.13, 0, LAMP.glow), tube(0.08, 0.05, 0, 1.075, 0, '#2b1a10')].map((g) => g.scale(1, 1, 0.12).translate(from + 1.2 + i * 2.4, 0, -0.075))).flat(),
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
  // The hearth is at sitting height, under a wide opening.
  bricks.push(plain(0.8, 2.35, deep, chimney.from + 0.4, 1.175, middle), plain(0.8, 2.35, deep, chimney.to - 0.4, 1.175, middle), plain(3.6, chimney.high - 2.35, deep, 3.1, (chimney.high + 2.35) / 2, middle), plain(2, 0.85, deep, 3.1, 0.425, middle));
  parts.push(box(2, 1.5, 0.1, 3.1, 1.6, -0.3, '#8a6a4c', 0.1, '#3a1a08'), ...[-1, 1].map((k) => box(0.06, 1.5, 1, 3.1 + k * 0.98, 1.6, 0.2, '#7a5c42', 0.1, '#2c1406')), box(2.5, 0.11, 0.6, 3.1, 0.9, chimney.out, '#b5ad9c'), box(3.9, 0.2, deep + 0.3, 3.1, chimney.high + 0.1, middle, '#c2b9a6'), tube(0.28, 0.5, 3.1, chimney.high + 0.42, middle, '#c2b9a6', 0.2), ball(0.2, 3.1, chimney.high + 0.75, middle, '#c2b9a6'));
  for (const [x, y, a] of [[2.85, 1.05, 0.2], [3.3, 1.05, -0.25], [3.08, 1.2, 0.08]]) parts.push(piece(new THREE.CylinderGeometry(0.075, 0.085, 0.95, 8).rotateZ(Math.PI / 2).rotateY(a).translate(x, y, 0.15), { color: '#33241a', glow: '#5a1c05' }));
  const front: [Spot, Spot] = [RING[4], RING[5]];
  parts.push(...onto(...front, [...glazing(0, chimney.from, HEAD), ...slats(0, chimney.from, HEAD, TOP), ...glazing(chimney.to, 11, HEAD), ...slats(chimney.to, 11, HEAD, TOP + 0.35),
    // A metal canopy under the name, with lights in it.
    box(11.4 - chimney.to, 0.34, 1.5, (11.4 + chimney.to) / 2, HEAD + 0.15, 0.7, BRONZE, 0.45), ...[6.2, 8, 9.8].map((x) => tube(0.08, 0.02, x, HEAD - 0.03, 0.9, '#f7ead0', 0.08, 0, '#ffdf9e'))]));

  yield;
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
  yield;
  side(RING[5], RING[6]);
  side(RING[6], RING[7]);
  yield;
  side(RING[12], RING[13]);
  side(RING[13], RING[0]);
  parts.push(...onto(RING[13], RING[0], [box(LONG, 0.3, 1.1, LONG / 2, HEAD + 0.12, 0.45, BRONZE, 0.4)]));
  yield;
  // The front door, in the corner of the terrace.
  parts.push(...onto(RING[6], RING[7], [box(1.5, 2.6, 0.16, 2.05, 1.3, 0.06, BRONZE, 0.4), box(1.2, 2.4, 0.1, 2.05, 1.2, 0.14, '#a8733f', 0.5), box(0.05, 0.9, 0.07, 1.6, 1.15, 0.24, '#c08a4a', 0.9), box(0.36, 1.2, 0.03, 2.15, 1.45, 0.2, '#2a2119', 0.9, '#7a451c'), box(2.1, 0.12, 1.1, 2.05, 2.72, 0.5, SLAT)]));
  for (const i of [0, 1, 2]) side(RING[i], RING[i + 1], true);
  const over = Math.hypot(RING[12][0] - RING[7][0], RING[12][1] - RING[7][1]);
  parts.push(...onto(RING[7], RING[12], slats(0, over, LOW + 0.2, TOP)));

  yield;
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

  yield;
  const object = new THREE.Group();
  for (const m of [new THREE.Mesh(merge(parts), stone), new THREE.Mesh(merge(bricks), brick())]) {
    m.castShadow = m.receiveShadow = true;
    object.add(m);
  }
  const red = new THREE.Color('#ff1712');
  const glow = new THREE.MeshBasicMaterial({ color: red });
  const name = neon(0.72);
  const south = new THREE.Mesh(name.shape, glow);
  south.position.set(7.95, HEAD + 0.55, 1.05);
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
    m.position.set(2.72 + i * 0.13, 1.08, 0.12 + (i % 3) * 0.07);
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

/** A woven chair with arms, facing +x. */
const wicker = (): Geo[] => {
  const weave = '#5a4433';
  const back = new THREE.CylinderGeometry(0.3, 0.27, 0.42, 14, 1, true, Math.PI * 0.95, Math.PI * 1.1).translate(0, 0.66, 0);
  const inner = back.clone().toNonIndexed();
  const p = inner.getAttribute('position');
  for (let i = 0; i < p.count; i += 3) {
    const keep = [p.getX(i), p.getY(i), p.getZ(i)] as const;
    p.setXYZ(i, p.getX(i + 1), p.getY(i + 1), p.getZ(i + 1));
    p.setXYZ(i + 1, ...keep);
  }
  inner.computeVertexNormals();
  return [tube(0.28, 0.07, 0, 0.44, 0, weave, 0.29), piece(back, { color: weave }), piece(inner, { color: '#4b382a' }), piece(new THREE.TorusGeometry(0.3, 0.022, 6, 14, Math.PI * 1.1).rotateX(Math.PI / 2).rotateY(Math.PI * 0.55 + Math.PI).translate(0, 0.87, 0), { color: '#6d543f' }), ...[-1, 1].flatMap((x) => [-1, 1].map((z) => tube(0.022, 0.42, x * 0.19, 0.21, z * 0.19, '#3a2b20')))];
};
/** A round wooden table with chairs round it. */
const outdoors = (x: number, z: number, seats: number, turn: number): Geo[] => [
  tube(0.52, 0.05, 0, 0.75, 0, '#8b5a36', 0.52, 0.4, '#2e1506'), tube(0.04, 0.7, 0, 0.38, 0, '#33302b'), tube(0.26, 0.03, 0, 0.03, 0, '#33302b'), tube(0.036, 0.1, 0.1, 0.825, 0.1, '#f3dcae', 0.042, 0.3, '#ff9a3a'),
  ...Array.from({ length: seats }, (_, k) => wicker().map((g) => g.translate(-0.86, 0, 0).rotateY((k / seats) * Math.PI * 2))).flat(),
].map((g) => g.rotateY(turn).translate(x, 0.1, z));
/** A square sheet pulled up to a point in the middle and drawn in along its edges. */
function sail(half: number): Geo[] {
  const n = 12;
  const at = (i: number, j: number): [number, number, number] => {
    const [s, t] = [(i / n) * 2 - 1, (j / n) * 2 - 1];
    const r = Math.max(Math.abs(s), Math.abs(t));
    return [s * half * (1 - 0.13 * (1 - t * t) * Math.abs(s)), 2.62 + 0.85 * (1 - r) ** 1.7 + 0.1 * Math.abs(s * t), t * half * (1 - 0.13 * (1 - s * s) * Math.abs(t))];
  };
  const [top, under]: number[][] = [[], []];
  for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) {
    const [a, b, c, d] = [at(i, j), at(i + 1, j), at(i + 1, j + 1), at(i, j + 1)];
    top.push(...a, ...c, ...b, ...a, ...d, ...c);
    for (const p of [a, b, c, a, c, d]) under.push(p[0], p[1] - 0.02, p[2]);
  }
  const cloth = (list: number[]) => {
    const g = new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(list, 3));
    g.computeVertexNormals();
    return g;
  };
  return [
    piece(cloth(top), { color: '#eec03a', glow: '#3a2c05' }), piece(cloth(under), { color: '#e6b02c', glow: '#8a6410' }), tube(0.06, 3.4, 0, 1.75, 0, '#c4c8c8', 0.06, 0.7), tube(0.13, 0.22, 0, 2.86, 0, '#a9adae', 0.13, 0.6),
    // Arms out to the corners, each with a heater under it.
    ...[0, 1, 2, 3].flatMap((k) => [piece(new THREE.BoxGeometry(half * 1.36, 0.04, 0.05).translate(half * 0.68, 0, 0).rotateZ(-0.06).rotateY(Math.PI / 4 + (k * Math.PI) / 2).translate(0, 2.74, 0), { color: '#b4b8b8', shine: 0.6 }), piece(new THREE.BoxGeometry(0.85, 0.07, 0.13).translate(half * 0.72, 0, 0).rotateY(Math.PI / 4 + (k * Math.PI) / 2).translate(0, 2.58, 0), { color: '#22201e', glow: '#3a0e02' })]),
  ];
}

/** The four sails on the back patio. The map has them as roofs. */
export const SAILS = ['way/288473992', 'way/288473993', 'way/288473996'];
const UMBRELLAS: Spot[] = [[6.4, 4], [10.2, 4.1], [0, 3.6]];
const OLIVES: Spot[] = [[12, 5.6], [14.9, 5.7], [11.6, 1.3]];
/** The low brick wall in front, with a gap to come in by. */
const WALLS = [[-2.6, 12.4], [14.4, 27.5]];
/** Sails over the back patio: u, v, half their width, how they're turned, and chairs beneath. */
const SAILED = [[-4.5, 8.1, 1.95, 0.62, 4], [-1.95, 5, 1.95, 0, 4], [-8.4, 6.1, 1.8, 0.05, 4], [-6.1, 3.8, 1.8, 0.75, 3]];
const HEDGE: [u: number, v: number][] = [[-0.6, 1.7], [-9.2, 2], [-10.7, 3.8], [-10.3, 7.5], [-8, 10.1]];
/** Every table outside: where it is, how many chairs, and how it's turned. */
const TABLES: [at: Spot, chairs: number, turn: number][] = (() => {
  const back = (u: number, v: number, off = 0): Spot => {
    const [x, z] = spotOf(within(u, v));
    return [x + off, z];
  };
  return [
    // Under the yellow umbrellas, then two drawn up to the fire.
    ...UMBRELLAS.map((p): [Spot, number, number] => [p, 4, p[0]]), [[2.1, 2.6], 2, 0.4], [[4.4, 2.5], 2, 2.4],
    // Under the sails, then out in the open.
    ...SAILED.map(([u, v, , twist, n]): [Spot, number, number] => [back(u, v, 0.05), n, twist + 0.4]),
    ...([[-2.2, 7.5], [-3.9, 5.4], [-1.9, 2.9], [-8.6, 8.4]] as const).map(([u, v]): [Spot, number, number] => [back(u, v), 3, u]),
  ];
})();
/** The tables outside, for sitting at: free chairs, people in the others, and what's in the way. */
export const hillstonePatio: { seats: Seat[]; people: { role: string; at: Point; turn: number }[]; blocks: Block[] } = (() => {
  const line = (a: Spot, b: Spot, r: number): Block => ({ a: pointOf(a), b: pointOf(b), r });
  const dot = (p: Spot, r: number) => line(p, p, r);
  const back = HEDGE.map(([u, v]) => spotOf(within(u, v)));
  const blocks = [
    ...WALLS.map(([from, to]) => line([from, 6.85], [to, 6.85], 0.2)), line([-2.43, 0], [-2.43, 6.9], 0.2),
    line([-2.1, 6.2], [3.8, 6.2], 0.4), line([4, 6.4], [12.2, 6.4], 0.3), line([14.7, 6.4], [17.7, 6.4], 0.3),
    ...OLIVES.map((p) => dot(p, 0.4)), dot(spotOf(within(-6.4, 6.1)), 0.3),
    ...back.slice(1).map((p, i) => line(back[i], p, 0.5)),
    ...TABLES.map(([p]) => dot(p, 0.5)),
  ];
  const people: { role: string; at: Point; turn: number }[] = [];
  const free: { table: Point; turn: number }[] = [];
  const reach = (p: Point, turn: number, f: number, l = 0): Point => [p[0] + Math.cos(turn) * f - Math.sin(turn) * l, p[1] + Math.sin(turn) * f + Math.cos(turn) * l];
  TABLES.forEach(([at, chairs, turned], i) => {
    const table = pointOf(at);
    for (let k = 0; k < chairs; k++) {
      const turn = Math.atan2(ALONG[1], ALONG[0]) + turned + (k / chairs) * Math.PI * 2;
      if (hash(i * 5.7 + k * 2.3) < 0.36) people.push({ role: ['diner', 'guest', 'office', 'elder'][Math.floor(hash(i * 3.1 + k) * 4)], at: reach(table, turn, -0.86), turn });
      else free.push({ table, turn });
    }
  });
  /** How much room there is around a spot. */
  const room = (p: Point, table: Point) => Math.min(
    contains(PLAN, ...p) ? -1 : 9,
    ...people.map((o) => Math.hypot(o.at[0] - p[0], o.at[1] - p[1]) - 0.3),
    ...blocks.filter((b) => b.a[0] !== table[0]).map((b) => away(b, ...p)),
  );
  const seats = free.map(({ table, turn }): Seat => {
    // Whoever brings the food comes the clearest way, and never over your shoulder.
    const ways = Array.from({ length: 24 }, (_, k) => (k / 24) * Math.PI * 2).filter((a) => Math.cos(a - turn) > -0.75).map((a) => ({ a, room: Math.min(...[1.15, 1.6, 2, 2.4, 2.8].map((r) => room(reach(table, a, r), table))) }));
    const { a } = ways.sort((x, y) => y.room - x.room)[0];
    return {
      at: reach(table, turn, -0.86), turn, up: 0, top: 0.775, spots: [reach(table, turn, -0.33), reach(table, turn, -0.1, 0.3), reach(table, turn, -0.1, -0.3)],
      drink: reach(table, turn, -0.3, -0.25), server: [reach(table, a, 2.8), reach(table, a, 1.15)],
    };
  });
  return { seats, people, blocks };
})();
/** Both patios. They stay in sight through the windows when you're inside. */
export function* hillstonePatios(stone: THREE.Material): Generator<void, THREE.Object3D> {
  const parts: Geo[] = [];
  const bricks: Geo[] = [];
  const slab = (outline: Spot[], y: number, thick: number, color: string) => piece(new THREE.ExtrudeGeometry(new THREE.Shape(outline.map(([x, z]) => new THREE.Vector2(x, -z))), { depth: thick, bevelEnabled: false }).rotateX(-Math.PI / 2).translate(0, y, 0), { color, shine: 0.05 });
  /** Rosemary, grown thick along a line. */
  const rosemary = (a: Spot, b: Spot, wide: number, tall: number) => {
    const long = Math.hypot(b[0] - a[0], b[1] - a[1]);
    const [dx, dz] = [(b[0] - a[0]) / long, (b[1] - a[1]) / long];
    parts.push(piece(new THREE.BoxGeometry(long, tall * 0.8, wide * 0.92).rotateY(Math.atan2(-dz, dx)).translate((a[0] + b[0]) / 2, tall * 0.4, (a[1] + b[1]) / 2), { color: '#3d5a31' }));
    for (let i = 0; i < long * wide * 420; i++) {
      const t = hash(i * 1.13 + a[0]) * long;
      // Two in three grow out of the sides, so it never looks like a box.
      const edge = i % 3 ? (i % 3 === 1 ? 1 : -1) : 0;
      const o = edge ? edge * wide * (0.42 + hash(i * 2.71) * 0.08) : (hash(i * 2.71 + a[1]) - 0.5) * wide;
      const rise = edge ? tall * hash(i * 3.7) * 0.85 : tall * (0.62 + hash(i * 3.7) * 0.45);
      parts.push(piece(new THREE.ConeGeometry(0.02, 0.3, 3).translate(0, 0.1, 0).rotateZ((hash(i * 5.3) - 0.5) * 1.1).rotateX((hash(i * 7.7) - 0.5) * 1.1).translate(a[0] + dx * t - dz * o, rise, a[1] + dz * t + dx * o), { color: ['#4a6b3a', '#5d7f49', '#3b5930', '#6f8f5a'][i % 4] }));
    }
  };

  // The front patio by the fire, behind a low brick wall with small lights.
  parts.push(slab([[-2.2, 0], [-2.2, 6.5], [18.4, 6.5], [15.6, 2.6], [15.6, 0.4], [13, -2], [11, 0]], 0.02, 0.09, '#7f7a70'));
  const wall = (from: number, to: number) => {
    bricks.push(plain(to - from, 0.8, 0.34, (from + to) / 2, 0.4, 6.85));
    parts.push(box(to - from, 0.07, 0.44, (from + to) / 2, 0.83, 6.85, '#7d5647'));
    for (let x = from + 1.4; x < to - 0.5; x += 3) parts.push(box(0.2, 0.13, 0.04, x, 0.5, 7.03, '#f7edd8', 0, '#ffe6b0'));
  };
  for (const [from, to] of WALLS) wall(from, to);
  bricks.push(plain(0.34, 0.8, 7, -2.43, 0.4, 3.4));
  parts.push(box(0.44, 0.07, 7.2, -2.43, 0.83, 3.4, '#7d5647'));
  rosemary([-2.1, 6.2], [3.8, 6.2], 0.8, 1.05);
  for (let i = 0; i < 520; i++) {
    const x = i < 400 ? 4 + hash(i * 1.1) * 8.2 : 14.7 + hash(i * 1.1) * 3;
    parts.push(piece(new THREE.ConeGeometry(0.024, 0.8 + hash(i) * 0.5, 3).translate(0, 0.45, 0).rotateZ((hash(i * 5.3) - 0.5) * 0.9).rotateX((hash(i * 7.7) - 0.5) * 0.7).translate(x, 0.45, 6.1 + hash(i * 2.3) * 0.6), { color: ['#5d7a35', '#48672d', '#7a9447'][i % 3] }));
  }
  yield;
  const olive = (x: number, z: number, pot: boolean) => {
    if (pot) parts.push(tube(0.3, 0.55, x, 0.38, z, '#a5603c', 0.42), tube(0.45, 0.09, x, 0.68, z, '#b06a44'));
    parts.push(tube(0.03, 0.8, x, pot ? 0.9 : 0.5, z, '#5b4330'));
    for (let i = 0; i < 190; i++) {
      const [a, up] = [hash(i * 1.9 + x) * 6.28, hash(i * 3.3 + x)];
      const r = Math.sqrt(hash(i * 4.1 + z)) * (0.28 + Math.sin(up * 2.7) * (pot ? 0.32 : 0.6));
      parts.push(ball(0.06 + hash(i + x) * 0.07, x + Math.cos(a) * r, (pot ? 0.85 : 0.35) + up * 1.35, z + Math.sin(a) * r, ['#5b7350', '#6f8862', '#4c6643'][i % 3]));
    }
  };
  for (const [x, z] of OLIVES) {
    olive(x, z, true);
    yield;
  }
  yield;
  // Yellow umbrellas on wooden poles.
  for (const [x, z] of UMBRELLAS) {
    const cloth = new THREE.ConeGeometry(1.75, 0.7, 8, 1, true).translate(0, 2.62, 0);
    const under = cloth.clone().toNonIndexed();
    const p = under.getAttribute('position');
    for (let i = 0; i < p.count; i += 3) {
      const keep = [p.getX(i), p.getY(i), p.getZ(i)] as const;
      p.setXYZ(i, p.getX(i + 1), p.getY(i + 1) - 0.02, p.getZ(i + 1));
      p.setXYZ(i + 1, keep[0], keep[1] - 0.02, keep[2]);
    }
    under.computeVertexNormals();
    parts.push(piece(cloth.translate(x, 0, z), { color: '#eec03a', glow: '#3a2c05' }), piece(under.translate(x, 0, z), { color: '#e6b02c', glow: '#8a6410' }), tube(0.24, 0.16, x, 3.0, z, '#eec03a', 0.05), tube(0.035, 2.9, x, 1.5, z, '#9a5f33'));
  }
  yield;
  for (const [[x, z], chairs, turn] of TABLES) parts.push(...outdoors(x, z, chairs, turn));

  yield;
  // The back patio looks across the Embarcadero to the piers: sandy ground inside a rosemary hedge.
  const spot = (u: number, v: number) => spotOf(within(u, v));
  parts.push(slab([[-0.1, 1.1], [-9.4, 1.6], [-11, 3.6], [-10.7, 7.6], [-7.6, 11], [-4.6, 12.9], [-0.1, 8.4]].map(([u, v]) => spot(u, v)), 0.02, 0.07, '#cdb07c'));
  for (let i = 1; i < HEDGE.length; i++) {
    rosemary(spot(...HEDGE[i - 1]), spot(...HEDGE[i]), 1, 1.05);
    yield;
  }
  yield;
  olive(...spot(-6.4, 6.1), false);
  const turn = Math.atan2(spot(1, 0)[1] - spot(0, 0)[1], spot(1, 0)[0] - spot(0, 0)[0]);
  for (const [u, v, half, twist] of SAILED) {
    const [x, z] = spot(u, v);
    parts.push(...sail(half).map((g) => g.rotateY(-turn + twist).translate(x, 0.05, z)));
  }
  // Bollard lights along the far side of the path.
  for (let x = 1; x < 27; x += 6.5) parts.push(tube(0.085, 0.8, x, 0.4, 10.3, '#17191b', 0.085, 0.4), tube(0.08, 0.14, x, 0.87, 10.3, '#fff4dc', 0.08, 0, '#fff0cc'), tube(0.095, 0.05, x, 0.96, 10.3, '#17191b', 0.095, 0.4));

  yield;
  const object = new THREE.Group();
  for (const m of [new THREE.Mesh(merge(parts), stone), new THREE.Mesh(merge(bricks), brick())]) {
    m.castShadow = m.receiveShadow = true;
    object.add(m);
  }
  return object;
}

// Inside. Everything faces +x and stands on the floor, like the rest of the furniture.

const LEDGE = 1.22;
/** Tall paper lamps that stand along the ledges. */
const lampOn = (x: number, y: number, z: number) => [tube(0.1, 0.03, x, y + 0.015, z, '#2b1a10', 0.1, 0.5), tube(0.105, 0.48, x, y + 0.27, z, LAMP.color, 0.105, 0, LAMP.glow)];
const place = (x: number, y: number, z: number) => [piece(new THREE.CylinderGeometry(0.017, 0.017, 0.22, 14).rotateX(Math.PI / 2).translate(x, y + 0.03, z), { color: '#f4f1ea' }), tube(0.03, 0.13, x - 0.25, y + 0.07, z, '#cfdde2', 0.035, 0.9)];
/** A napkin and a glass at the edge of a small table, clear of where a plate goes. */
const setting = (s: number) => [piece(new THREE.CylinderGeometry(0.017, 0.017, 0.22, 14).rotateX(Math.PI / 2).translate(s * 0.28, 0.81, s * 0.34), { color: '#f4f1ea' }), tube(0.03, 0.13, s * 0.05, 0.85, s * 0.4, '#cfdde2', 0.035, 0.9)];
const stool = (x: number, z: number) => [tube(0.19, 0.09, x, 0.76, z, LEATHER, 0.19, 0.4), ...[-1, 1].flatMap((s) => [-1, 1].map((t) => tube(0.022, 0.74, x + s * 0.14, 0.37, z + t * 0.14, CHERRY, 0.022, 0.4))), box(0.32, 0.03, 0.32, x, 0.28, z, CHERRY)];
const seatAt = (x: number, z: number, turn: number) => [box(0.48, 0.09, 0.48, 0, 0.45, 0, '#1d1a19', 0.4), box(0.07, 0.5, 0.48, -0.23, 0.74, 0, '#1d1a19', 0.4), ...[-1, 1].flatMap((s) => [-1, 1].map((t) => box(0.045, 0.42, 0.045, s * 0.2, 0.21, t * 0.2, WOOD)))].map((g) => g.rotateY(turn).translate(x, 0, z));
const oval = (r: [number, number, number], at: [number, number, number], color: string, shine = 0.9) => piece(new THREE.SphereGeometry(1, 22, 16).scale(...r).translate(...at), { color, shine });
/** A penguin in black and cream lacquer, looking up a little. */
const penguin = (tall: number, x: number, z: number, turn: number): Geo[] => [
  oval([0.2, 0.36, 0.2], [0, 0.42, 0], '#15120f'), oval([0.17, 0.33, 0.17], [0.055, 0.41, 0], '#efe6cc'), oval([0.115, 0.13, 0.105], [0.0, 0.84, 0], '#15120f'), oval([0.09, 0.12, 0.09], [0, 0.73, 0], '#15120f'),
  piece(new THREE.ConeGeometry(0.035, 0.2, 10).rotateZ(-Math.PI / 2 + 0.35).translate(0.17, 0.88, 0), { color: '#a8603c', shine: 0.7 }),
  ...[-1, 1].flatMap((s) => [piece(new THREE.SphereGeometry(1, 14, 10).scale(0.1, 0.27, 0.035).rotateX(s * -0.16).rotateZ(0.1).translate(-0.01, 0.45, s * 0.2), { color: '#15120f', shine: 0.9 }), piece(new THREE.SphereGeometry(1, 10, 8).scale(0.1, 0.03, 0.05).translate(0.09, 0.035, s * 0.08), { color: '#4a3222', shine: 0.5 }), oval([0.014, 0.014, 0.014], [0.085, 0.87, s * 0.07], '#d9b36a')]),
  piece(new THREE.ConeGeometry(0.07, 0.2, 8).rotateZ(1.2).translate(-0.2, 0.12, 0), { color: '#15120f', shine: 0.8 }),
].map((g) => g.scale(tall, tall, tall).rotateY(turn).translate(x, 0, z));
const leaves = (n: number, spread: number, tall: number, from: number, colors: string[]) => Array.from({ length: n }, (_, i) => {
  const [a, up] = [i * 2.4, hash(i * 1.7)];
  return piece(new THREE.SphereGeometry(0.13, 6, 4).scale(1.25, 0.1, 0.45).translate(0.13, 0, 0).rotateZ(0.7 - up * 0.9).rotateY(a).translate(Math.cos(a) * spread * hash(i * 3.1), from + up * tall, -Math.sin(a) * spread * hash(i * 3.1)), { color: colors[i % colors.length], shine: 0.3 });
});
/** Where the lower wooden ceiling reaches. The rest of the room is open to the beams. */
const CEILING: Spot[] = [[0.25, 5.4], [32.35, 5.4], [32.45, 8.7], [35.4, 8.5], [38.1, 11.4], [21.9, 28.9], [14.1, 21.8], [14.1, 18.7], [9.6, 18.7], [9.5, 19.8], [8.7, 20.7], [3.8, 21], [-4.1, 13.1], [0.25, 8.6]];
const BOARDS = 2.92;
/** The stretches of a line across the ceiling, v metres in, that have ceiling over them. */
function across(v: number): [number, number][] {
  const cuts = CEILING.flatMap((p, i) => {
    const q = CEILING[(i + 1) % CEILING.length];
    return p[1] > v === q[1] > v ? [] : [p[0] + ((v - p[1]) / (q[1] - p[1])) * (q[0] - p[0])];
  }).sort((a, b) => a - b);
  return Array.from({ length: cuts.length >> 1 }, (_, i) => [cuts[i * 2], cuts[i * 2 + 1]]);
}

const furniture: Setting['furniture'] = {
  // Everything fixed: drawn in the dining room's own frame, so x is u and z is -v.
  room: () => {
    const g: Geo[] = [];
    const flat = new THREE.Shape(CEILING.map(([u, v]) => new THREE.Vector2(u, v)));
    g.push(piece(new THREE.ExtrudeGeometry(flat, { depth: 0.06, bevelEnabled: false }).rotateX(-Math.PI / 2).translate(0, BOARDS, 0), { color: '#54230f', shine: 0.6 }));
    for (let v = 6; v < 28.5; v += 0.55) for (const [a, b] of across(v)) g.push(box(b - a, 0.012, 0.035, (a + b) / 2, BOARDS - 0.004, -v, '#1c0d08'));
    for (let v = 6.9; v < 28; v += 2.2) for (const [a, b] of across(v)) for (let u = a + 1.2; u < b - 0.6; u += 2.6) g.push(tube(0.07, 0.02, u, BOARDS - 0.012, -v, '#fff1d2', 0.07, 0, '#ffd68a'));
    // The long beam, with a wooden lattice above it up to the roof.
    g.push(box(32, 0.34, 0.2, 16.3, 3.02, -5.4, CHERRY, 0.45), box(32, 0.16, 0.16, 16.3, 4.7, -5.4, CHERRY, 0.4), box(32, 1.6, 0.03, 16.3, 3.95, -5.52, '#17110e'));
    for (let y = 3.28; y < 4.62; y += 0.085) g.push(box(32, 0.028, 0.07, 16.3, y, -5.4, '#7a3819', 0.35));
    for (let u = 0.5; u < 32.4; u += 3.95) g.push(box(0.17, 1.5, 0.14, u, 3.9, -5.36, CHERRY, 0.4));
    // Bare beams under a dark roof.
    for (let u = 0.9; u < 32; u += 1.25) g.push(piece(new THREE.BoxGeometry(0.11, 0.24, 5.1).rotateX(-0.09).translate(u, 4.52, -2.85), { color: '#6e381b', shine: 0.3 }));
    // A plaster ledge over the windows, and a strip of daylight above it.
    const soffit = new THREE.Shape([[0.12, 3.02], [1.7, 3.3], [1.5, 3.75], [0.12, 3.75]].map(([x, y]) => new THREE.Vector2(x, y)));
    g.push(piece(new THREE.ExtrudeGeometry(soffit, { depth: 32, bevelEnabled: false }).rotateY(Math.PI / 2).translate(0.3, 0, 0), { color: '#77736a' }));
    for (let u = 1.6; u < 31; u += 2.1) g.push(box(1.8, 0.5, 0.04, u, 4.15, -0.16, '#cfe2ea', 0.3, '#5f7480'), box(0.07, 0.6, 0.08, u + 1.05, 4.15, -0.17, '#2b2f2c'));
    // Grey steel posts under the beam.
    for (const u of [1.6, 6.525, 14.475, 22.425, 30.8]) g.push(box(0.2, 3, 0.2, u, 1.5, -5.45, '#4d5650', 0.3));
    // Behind the kitchen is only wall.
    g.push(box(14.8, 2.92, 0.16, 26.2, 1.46, -17.3, '#40302a'), box(0.16, 2.92, 4.4, 18.8, 1.46, -15.2, '#40302a'));
    return merge(g);
  },
  lampLeaves: () => {
    const g: Geo[] = [tube(0.006, 1.1, 0, 0.95, 0, '#1b1b1b'), tube(0.07, 0.2, 0, 0.42, 0, '#1b1b1b'), oval([0.13, 0.2, 0.13], [0, 0, 0], '#ffe2a8', 0)];
    g[2] = piece(new THREE.SphereGeometry(0.14, 12, 10).translate(0, 0.02, 0), { color: '#ffd68a', glow: '#ffb84a' });
    // Overlapping copper leaves, ring under ring.
    for (let ring = 0; ring < 9; ring++) {
      const t = ring / 8;
      const r = 0.12 + Math.sin(Math.PI * (0.16 + t * 0.78)) * 0.33;
      for (let k = 0; k < 12; k++) g.push(piece(new THREE.BoxGeometry(0.2, 0.012, 0.19).rotateZ(-0.62 - t * 0.35).translate(r, 0.36 - t * 0.7, 0).rotateY(((k + (ring % 2) / 2) / 12) * Math.PI * 2), { color: '#e39a5c', shine: 0.7, glow: '#6a2c08' }));
    }
    return merge(g).translate(0, 3.62, 0);
  },
  booth: () => merge([
    ...[-1, 1].flatMap((s) => [
      box(1.45, 0.3, 0.55, 0, 0.15, s * 0.98, '#1d1310'), box(1.5, 0.18, 0.64, 0, 0.4, s * 0.92, LEATHER, 0.6),
      // Backs in three soft rolls.
      ...[0.62, 0.86, 1.08].map((y, k) => piece(new THREE.CapsuleGeometry(0.115, 1.27, 4, 10).rotateZ(Math.PI / 2).scale(1, 1.08, 0.8).translate(0, y, s * (1.17 + k * 0.012)), { color: LEATHER, shine: 0.6 })), box(1.5, 1.14, 0.09, 0, 0.6, s * 1.28, '#6f1015', 0.5),
    ]),
    box(1.4, 0.06, 0.78, 0, 0.76, 0, '#8a4520', 0.6), tube(0.05, 0.74, 0.05, 0.37, 0, '#1b1512'), box(0.5, 0.03, 0.5, 0.05, 0.02, 0, '#1b1512'), ...place(0.2, 0.79, -0.26), ...place(0.2, 0.79, 0.26), tube(0.04, 0.1, -0.52, 0.84, 0.06, '#b9bdc2', 0.03, 0.9), tube(0.03, 0.14, -0.52, 0.86, -0.08, '#7a1e1a', 0.02, 0.8),
  ]),
  /** A stretch of the wooden ledge between two rows of booths. */
  ledge: () => merge([box(0.34, LEDGE - 0.06, 2.65, 0, (LEDGE - 0.06) / 2, 0, WOOD, 0.4), box(0.44, 0.06, 2.65, 0, LEDGE - 0.03, 0, CHERRY, 0.65)]),
  ledgeLamp: () => merge(lampOn(0, LEDGE, 0)),
  halfWall: () => merge([...Array.from({ length: 13 }, (_, r) => Array.from({ length: 13 }, (_, c) => box(0.36, 0.078, 0.265, 0, 0.05 + r * 0.088, -1.68 + c * 0.28 + (r % 2 ? 0.07 : -0.07), ['#54423b', '#5e4a42', '#4b3a34'][Math.floor(hash(r * 13 + c) * 3)], 0.15))).flat(), box(0.33, 1.15, 3.55, 0, 0.575, 0, '#8d8176'), box(0.42, 0.07, 3.75, 0, 1.185, 0, '#5e4a42')]),
  blind: () => merge([...Array.from({ length: 22 }, (_, i) => piece(new THREE.BoxGeometry(0.05, 0.012, 2.3).rotateZ(0.5).translate(0, 0.95 + i * 0.092, 0), { color: '#8a4a20', glow: '#2e1204' })), box(0.08, 0.09, 2.34, 0, 2.98, 0, CHERRY), ...[-0.7, 0.7].map((z) => box(0.055, 2.05, 0.03, 0.002, 1.95, z, '#7a3f1c'))]),
  penguins: () => merge([...penguin(0.92, 0, 0.2, 0.1), ...penguin(0.76, 0.02, -0.22, -0.25)]).translate(0, LEDGE, 0),
  bigPenguin: () => merge([box(0.8, 0.16, 0.8, 0, 0.08, 0, '#54504a', 0.3), ...penguin(1.5, 0, 0, 0).map((g) => g.translate(0, 0.16, 0))]),
  frenchDip: () => served(dishOf('dip')).rotateY(Math.PI / 2).translate(-0.1, 0.792, -0.2),
  fern: () => merge([tube(0.17, 0.3, 0, LEDGE + 0.15, 0, '#4a423b', 0.25), ...leaves(70, 0.42, 0.55, LEDGE + 0.32, ['#3f7a45', '#5d9450', '#2f6238'])]),
  flowers: () => merge([tube(0.07, 0.42, 0, LEDGE + 0.21, 0, '#b9c4c4', 0.12, 0.9), ...leaves(16, 0.2, 0.3, LEDGE + 0.42, ['#3b6b3a']), ...Array.from({ length: 22 }, (_, i) => ball(0.055, Math.cos(i * 2.4) * 0.22 * hash(i), LEDGE + 0.62 + hash(i * 3) * 0.26, Math.sin(i * 2.4) * 0.22 * hash(i), i % 3 ? '#d81f4a' : '#f06a86'))]),
  palm: () => merge([tube(0.24, 0.5, 0, 0.25, 0, '#3b3733', 0.32), ...Array.from({ length: 5 }, (_, i) => tube(0.02, 1.5, Math.cos(i * 1.3) * 0.1, 1.2, Math.sin(i * 1.3) * 0.1, '#6b5a3c')), ...leaves(150, 0.55, 1.35, 0.95, ['#2f6238', '#3f7a45', '#4f8a4a'])]),
  /** The crane whose hook is a light bulb. */
  crane: () => merge([...[-0.12, 0.12].map((z) => box(0.62, 0.12, 0.1, 0, LEDGE + 0.06, z, '#141416', 0.3)), box(0.46, 0.2, 0.26, -0.06, LEDGE + 0.24, 0, '#141416', 0.3), box(0.14, 0.2, 0.18, 0.2, LEDGE + 0.24, 0, '#ffe9c0', 0, '#c98a3a'), ...[-0.05, 0.05].map((z) => piece(new THREE.BoxGeometry(0.95, 0.025, 0.025).translate(0.475, 0, 0).rotateZ(0.95).translate(0.12, LEDGE + 0.3, z), { color: '#141416' })), tube(0.006, 0.42, 0.67, LEDGE + 0.86, 0, '#141416'), piece(new THREE.SphereGeometry(0.09, 14, 10).translate(0.67, LEDGE + 0.6, 0), { color: '#fff6dc', glow: '#ffdf9e' })]),
  /** Rough stones balanced one on another. */
  stones: () => merge([box(0.34, 0.8, 0.34, 0, 0.4, 0, '#2a2a2b'), ...([[0, 1.06, 0, 0.1, 0.27, 0.1, 0.05], [0.02, 1.42, 0, 0.16, 0.15, 0.12, 0.6], [-0.06, 1.68, 0, 0.08, 0.17, 0.08, -0.25], [0.05, 1.95, 0, 0.2, 0.08, 0.1, 0.35]] as const).map(([x, y, z, a, b, c, t]) => piece(new THREE.IcosahedronGeometry(1, 1).scale(a, b, c).rotateZ(t).translate(x, y, z), { color: '#8a857a' }))]),
  /** Popcorn, photographed like portraits. */
  popcorn: () => merge(Array.from({ length: 7 }, (_, i) => [box(0.03, 0.62, 0.46, 0, 1.95, -1.8 + i * 0.6, '#0b0b0b', 0.5), ...Array.from({ length: 6 }, (_, k) => piece(new THREE.IcosahedronGeometry(0.07 + hash(i * 7 + k) * 0.04, 1).scale(0.25, 1, 1).translate(0.02, 1.95 + (hash(i * 3 + k * 2) - 0.5) * 0.2, -1.8 + i * 0.6 + (hash(i * 5 + k * 3) - 0.5) * 0.16), { color: k === 2 ? '#d99a2a' : '#f3efe4' }))]).flat()),
  landscape: () => merge([box(0.05, 1.05, 1.7, 0, 2.05, 0, '#17120f', 0.4), box(0.02, 0.93, 1.58, 0.03, 2.05, 0, '#3f7f86'), box(0.02, 0.46, 1.58, 0.035, 1.82, 0, '#4f8f3f'), box(0.02, 0.2, 0.34, 0.045, 2.08, 0.25, '#eef0ea'), box(0.02, 0.09, 0.4, 0.046, 2.21, 0.25, '#5b93b8')]),
  houstons: () => {
    const { shape } = neon(0.24, "HOUSTON'S");
    return merge([box(0.05, 0.42, 2.5, 0, 2.62, 0, '#141210', 0.3), piece(shape.scale(1, 1, 0.5).rotateY(Math.PI / 2).translate(0.05, 2.5, 0), { color: '#ff3a30', glow: '#ff1712' })]);
  },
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
  hostStand: () => merge([box(0.5, 1.08, 1.1, 0, 0.54, 0, WOOD, 0.4), piece(new THREE.BoxGeometry(0.6, 0.05, 1.2).rotateZ(0.12).translate(0, 1.13, 0), { color: CHERRY, shine: 0.6 }), box(0.3, 0.03, 0.22, 0, 1.19, 0.2, '#2a5f6b')]),
  table: () => merge([box(0.95, 0.05, 0.95, 0, 0.75, 0, '#a65a2c', 0.6), tube(0.05, 0.72, 0, 0.36, 0, '#2a1a12'), tube(0.28, 0.04, 0, 0.02, 0, '#2a1a12'), ...[-1, 1].flatMap((s) => setting(s)), ...seatAt(-0.82, 0, 0), ...seatAt(0.82, 0, Math.PI)]),
  bar: () => {
    const bottles = Array.from({ length: 72 }, (_, i) => tube(0.04, 0.27, -2.7 + (i % 24) * 0.235, [1.17, 1.6, 2.03][Math.floor(i / 24)] + 0.14, (i % 2 ? 0.07 : -0.07), ['#6b3a12', '#26472c', '#c98a35', '#d9e2e0', '#7a1e1a'][Math.floor(hash(i) * 5)], 0.025, 0.95));
    // Wine glasses hanging by their feet from a rack.
    const glasses = [-1, 1].flatMap((s) => Array.from({ length: 22 }, (_, i) => [tube(0.045, 0.1, -2.9 + i * 0.275, 2.16, s * 0.95, '#e4eef0', 0.03, 1), tube(0.006, 0.09, -2.9 + i * 0.275, 2.25, s * 0.95, '#e4eef0', 0.006, 1)]).flat());
    return merge([
      ...[-1, 1].flatMap((s) => [box(7, 1.02, 0.5, 0, 0.51, s * 1.35, '#33201a', 0.45), box(7.2, 0.08, 0.72, 0, 1.06, s * 1.4, '#7a3f1d', 0.7), box(7.2, 0.12, 0.02, 0, 0.98, s * 1.76, '#c9cdd0', 0.9), ...Array.from({ length: 8 }, (_, i) => stool(-3.1 + i * 0.885, s * 2.05)).flat(), ...lampOn(-3.2, 1.1, s * 1.4), ...lampOn(3.2, 1.1, s * 1.4), box(6.4, 0.025, 0.4, 0, 2.31, s * 0.95, '#8d9297', 0.8)]),
      ...[-1, 1].flatMap((s) => [box(0.5, 1.02, 2.7, s * 3.35, 0.51, 0, '#33201a', 0.45), box(0.72, 0.08, 3.1, s * 3.4, 1.055, 0, '#7a3f1d', 0.7)]),
      box(5.9, 0.95, 0.42, 0, 0.48, 0, '#2a1a12'), ...[1.13, 1.56, 1.99].map((y) => box(5.9, 0.04, 0.4, 0, y, 0, '#6d4226', 0.6, '#5a3208')), ...[-2.95, 0, 2.95].map((x) => box(0.06, 1.2, 0.4, x, 1.7, 0, WOOD)), ...bottles, ...glasses,
      // A copper hood over it all, with the game on.
      box(7.3, 0.5, 3.6, 0, 2.66, 0, '#6e3a20', 0.85), box(0.06, 0.5, 0.86, 3.72, 2.4, 0, '#0c0d0f', 0.8), box(0.01, 0.42, 0.76, 3.755, 2.4, 0, '#2f7a44', 0.4, '#17502a'), ...[-0.24, -0.08, 0.08, 0.24].map((z) => box(0.012, 0.42, 0.008, 3.757, 2.4, z, '#e8efe8', 0, '#8a9a8a')), ...Array.from({ length: 7 }, (_, i) => box(0.014, 0.05, 0.025, 3.758, 2.24 + hash(i) * 0.3, -0.3 + i * 0.1, i % 2 ? '#c8202a' : '#f2f2f2', 0, i % 2 ? '#6a1014' : '#8a8a8a')),
    ]);
  },
  // The open kitchen: a tiled counter, plates and heat lamps over it, and the line behind under a copper hood.
  openKitchen: () => merge([
    box(0.5, 1.12, 7, 0, 0.56, 0, '#33241f'), box(0.62, 0.07, 7, 0, 1.15, 0, '#5a5f63', 0.6), box(0.4, 0.03, 7, -0.2, 1.62, 0, '#c9cdd0', 0.8), box(0.4, 0.03, 7, -0.2, 1.95, 0, '#c9cdd0', 0.8), ...[-3.45, -1.15, 1.15, 3.45].map((z) => box(0.04, 1.2, 0.04, -0.2, 1.75, z, '#9da2a6', 0.8)),
    ...Array.from({ length: 7 }, (_, i) => tube(0.09, 0.2, -0.1, 2.12, -3 + i, '#b5683c', 0.09, 0.8, '#7a3208')), ...Array.from({ length: 18 }, (_, i) => tube(0.13, 0.05 + hash(i) * 0.12, -0.2, 1.68, -3.2 + i * 0.375, '#f4f1ea', 0.13, 0.5)),
    // Artichokes waiting for the grill.
    ...[-1.4, -0.7].flatMap((z) => [tube(0.13, 0.12, 0.05, 1.25, z, '#8a5a36', 0.22, 0.4), ...Array.from({ length: 11 }, (_, i) => ball(0.075, 0.05 + Math.cos(i * 2.4) * 0.12 * (i > 7 ? 0.3 : 1), 1.35 + (i > 7 ? 0.09 : 0), z + Math.sin(i * 2.4) * 0.12 * (i > 7 ? 0.3 : 1), i % 2 ? '#9cb83a' : '#86a52f', 1.1))]),
    box(1.2, 0.5, 7, -0.6, 2.67, 0, '#8a4c2a', 0.85), box(0.8, 0.95, 6.9, -2.3, 0.48, 0, '#b4b9bc', 0.7), box(0.75, 0.05, 2.4, -2.3, 0.98, -1.2, '#17130f', 0.2, '#ff5a14'), box(1.1, 0.55, 6.9, -2.3, 2.6, 0, '#c9cdd0', 0.75), box(0.05, 1.5, 6.9, -2.72, 1.6, 0, '#d6dadb', 0.6, '#3a3a36'),
  ]),
};

const ALONG_U = Math.atan2(U[1], U[0]);
/** The four ways things face in the dining room: up it, in from the windows, back down it, and towards them. */
const [UP, IN, DOWN, OUT] = [0, 1, 2, 3].map((k) => ALONG_U + (k * Math.PI) / 2);
const EAST = Math.atan2(ALONG[1], ALONG[0]);
export const hillstoneRoom: Setting = (() => {
  const s: Setting = { floor: 'carpet', tint: '#a08466', ceiling: '#25292c', wall: () => brick('#7d584a', 0.3), furniture, items: [], people: [], lamps: [], seats: [] };
  const set = (name: string, p: Point, turn: number, blocks: [forward: number, left: number, r: number][] = []) => {
    const [c, k] = [Math.cos(turn), Math.sin(turn)];
    s.items.push({ name, at: p, turn, blocks: blocks.map(([f, l, r]) => ({ x: p[0] + c * f - k * l, y: p[1] + k * f + c * l, r })) });
  };
  const item = (name: string, [u, v]: Spot, turn: number, blocks?: [number, number, number][]) => set(name, within(u, v), turn, blocks);
  const person = (role: string, p: Point, turn: number, sit = false, up = 0, says?: string[]) => s.people.push({ role, at: p, turn, sit, up, says });
  const who = (n: number) => ['diner', 'guest', 'office', 'elder'][Math.floor(hash(n) * 4)];

  item('room', [0, 0], UP);
  /** A place to sit, given from the middle of the table: `f` along the way it's turned, `l` to its left. */
  const free = (p: Point, turn: number, o: { at: Spot; faces: number; up: number; top: number; spots: Spot[]; drink: Spot; server: [Spot, Spot] }) => {
    const [c, k] = [Math.cos(turn), Math.sin(turn)];
    const on = ([f, l]: Spot): Point => [p[0] + c * f - k * l, p[1] + k * f + c * l];
    s.seats!.push({ at: on(o.at), turn: turn + o.faces, up: o.up, top: o.top, spots: o.spots.map(on), drink: on(o.drink), server: [on(o.server[0]), on(o.server[1])] });
  };
  /** `guests` says who sits on each side, or null for a free bench. Left out, it's up to chance. */
  const booth = (u: number, v: number, turn: number, guests?: Record<number, string | null>) => {
    item('booth', [u, v], turn, [[-0.3, 0.95, 0.55], [0.3, 0.95, 0.55], [-0.3, -0.95, 0.55], [0.3, -0.95, 0.55], [0, 0, 0.65], [-0.4, 0, 0.6]]);
    for (const side of [-1, 1]) {
      const [c, k] = [Math.cos(turn), Math.sin(turn)];
      const p = within(u, v);
      const guest = guests ? guests[side] : hash(u * 3.3 + v * 1.7 + side) < 0.62 ? who(u + v * 2 + side) : null;
      if (guest) person(guest, [p[0] - k * side * 0.86 + c * 0.1, p[1] + c * side * 0.86 + k * 0.1], turn - (side * Math.PI) / 2, true, 0.05);
      else free(p, turn, { at: [0.36, side * 0.84], faces: (-side * Math.PI) / 2, up: 0.05, top: 0.79, spots: [[0.38, side * 0.2], [0.05, 0], [-0.3, side * 0.2], [0.4, -side * 0.2], [-0.3, -side * 0.2]], drink: [0.08, side * 0.31], server: [[2.7, 0.1], [1.15, 0.1]] });
    }
  };
  // Booths under the windows, then two rows back to back along a ledge.
  const rows = Array.from({ length: 9 }, (_, i) => 5.2 + i * 2.65);
  for (const u of rows) {
    booth(u, 1.2, IN);
    item('blind', [u, 0.3], IN);
    booth(u, 4.45, OUT);
    booth(u, 6.45, IN);
    item('ledge', [u, 5.45], IN, [-1.1, -0.6, 0, 0.6, 1.1].map((l): [number, number, number] => [0, l, 0.4]));
    if (![6.525, 14.475, 22.425].some((post) => Math.abs(u + 1.32 - post) < 0.3)) item('ledgeLamp', [u + 1.32, 5.45], IN);
  }
  for (const u of [3.62, 27.98]) item('halfWall', [u, 5.45], UP, [-1.6, -0.8, 0, 0.8, 1.6].map((l): [number, number, number] => [0, l, 0.42]));
  // They stand where you see them as you come in.
  item('penguins', [10.4, 5.45], IN);
  // The big one, on its own stone, facing whoever comes in.
  item('bigPenguin', [2.5, 8.6], DOWN - 0.66, [[0, 0, 0.5]]);
  item('fern', [15.8, 5.45], IN);
  item('flowers', [7.9, 5.45], IN);
  item('fern', [21.1, 5.45], IN);
  for (const u of [6.4, 13.2, 20, 26.8]) item('lampLeaves', [u, 3.1], UP);
  for (const p of [[2.4, 1.2], [30.6, 1.3], [1, 7.6], [37, 11.4]] as Spot[]) item('palm', p, UP, [[0, 0, 0.45]]);

  // Booths with their backs to the kitchen counter, and cooks behind it.
  for (const u of [20.6, 23.25, 25.9, 28.55, 31.2]) booth(u, 11.75, OUT);
  for (const u of [22.6, 29.6]) item('openKitchen', [u, 12.95], OUT, [-3.2, -2.4, -1.6, -0.8, 0, 0.8, 1.6, 2.4, 3.2].map((l): [number, number, number] => [0, l, 0.5]));
  person('chef', within(21.6, 14.1), OUT, false, 0, ['The ribs come off the bone when they’re ready, not before.', 'The artichokes go on the grill next.']);
  person('chef', within(25, 14.2), OUT, false, 0, ['I like that you can see us work.']);
  person('chef', within(29.4, 14.1), OUT);
  for (let u = 19.5; u < 33.5; u += 0.9) s.items.push({ name: 'nothing', at: within(u, 17.3), turn: 0, blocks: [{ x: within(u, 17.3)[0], y: within(u, 17.3)[1], r: 0.55 }] });
  furniture.nothing = () => merge([box(0.01, 0.01, 0.01, 0, 0.02, 0, '#25292c')]);
  item('popcorn', [18.66, 15.2], DOWN);

  // The way in, from the door in the corner of the front patio.
  item('hostStand', [14.3, 15.6], DOWN, [[0, 0, 0.6]]);
  person('host', within(15.1, 15.6), DOWN, false, 0, ['Welcome to Hillstone. It was Houston’s before, and the old sign’s still up by the bar.', 'Have you said hello to the penguins?']);
  item('stones', [16.6, 13.4], DOWN, [[0, 0, 0.4]]);
  item('halfWall', [9.5, 13.4], UP, [-1.6, -0.8, 0, 0.8, 1.6].map((l): [number, number, number] => [0, l, 0.42]));
  item('crane', [9.5, 12.4], OUT);
  item('ledgeLamp', [9.5, 14.4], UP);
  for (const v of [12.1, 14.75]) booth(8.4, v, DOWN);
  // Steven Taylor's booth, with a French dip on the table. The bench across from him is free.
  booth(12.6, 9.7, OUT, { 1: 'steven', [-1]: null });
  item('frenchDip', [12.6, 9.7], OUT);

  // The bar, behind the south windows, with the old name over it.
  set('bar', pointOf([5.2, -4.35]), EAST, Array.from({ length: 8 }, (_, i): [number, number, number] => [-3.2 + i * 0.914, 0, 1.75]));
  person('waiter', pointOf([4, -3.7]), EAST - Math.PI / 2, false, 0, ['What can I get you? The bar’s first come, first served.']);
  person('waiter', pointOf([6.8, -5]), EAST + Math.PI / 2);
  // The other stools are free.
  const taken = [[2.1, 1], [3, 1], [5.65, 1], [7.4, 1], [3, -1], [4.75, -1], [8.3, -1]];
  for (const side of [-1, 1]) for (let i = 0; i < 8; i++) {
    const x = -3.1 + i * 0.885;
    if (taken.some(([t, on]) => on === -side && Math.abs(t - 5.2 - x) < 0.5)) continue;
    // Whoever brings the food comes from your end of the bar, and stops short of the person already behind it.
    const other = side < 0 ? -1.2 : 1.6;
    const [from, stop] = x < other ? [-2.9, Math.min(x * 0.85, other - 0.65)] : [2.9, Math.max(x * 0.85, other + 0.65)];
    free(pointOf([5.2, -4.35]), EAST, { at: [x, side * 2.05], faces: (-side * Math.PI) / 2, up: 0.33, top: 1.1, spots: [[x, side * 1.42], [x + 0.3, side * 1.32], [x - 0.3, side * 1.32]], drink: [x + 0.19, side * 1.53], server: [[from, side * 0.75], [stop, side * 0.75]] });
  }
  for (const [x, side] of [[2.1, 1], [3, 1], [5.65, 1], [7.4, 1], [3, -1], [4.75, -1], [8.3, -1]]) person(who(x * 5 + side), pointOf([x, -4.35 + side * 2.05]), side > 0 ? EAST + Math.PI / 2 : EAST - Math.PI / 2, true, 0.33);
  set('houstons', pointOf([8, -0.45]), EAST + Math.PI / 2);

  // Tables in the glass corner that looks out on the back patio.
  for (const [u, v] of [[-1.2, 11.6], [1.3, 13.6], [3.8, 16], [6.2, 18.6], [2.4, 10.6], [4.9, 13.1]] as Spot[]) {
    item('table', [u, v], UP, [[0, 0, 0.95]]);
    for (const side of [-1, 1]) if (hash(u * 1.9 + v * 5 + side) >= 0.65) free(within(u, v), UP, { at: [side * 0.76, 0], faces: side > 0 ? Math.PI : 0, up: 0.03, top: 0.78, spots: [[side * 0.27, side * 0.02], [side * 0.2, side * 0.32], [-side * 0.06, -side * 0.05], [-side * 0.34, -side * 0.2]], drink: [side * 0.1, -side * 0.22], server: [[side * 0.4, 2.6], [side * 0.2, 0.95]] });
    else person(who(u + v + side), within(u + side * 0.76, v), side > 0 ? DOWN : UP, true, 0.03);
  }
  // The trio that plays every night, in the far corner.
  item('piano', [34.2, 11.1], UP, [[0.8, 0, 1.05], [-0.7, 0, 0.45]]);
  person('musician', within(33.55, 11.1), UP, true, 0.04, ['We’re a trio. We play every night.', 'Any requests? Keep it slow.']);
  item('bass', [33.3, 9.4], DOWN, [[0, 0, 0.45]]);
  person('musician', within(33.8, 9.4), DOWN);
  item('landscape', [32.35, 3.4], DOWN);
  person('waiter', within(14.6, 8.6), UP, false, 0, ['The booths by the windows go first.', 'Mind yourself, hot plates.']);
  person('waiter', within(27, 9), DOWN);
  return s;
})();
