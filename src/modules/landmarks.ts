import * as THREE from 'three';
import type { Features, Place, Point } from '../geo/types.ts';
import { facadeMaterial, type FacadeUniforms } from '../scene/facade.ts';
import { SURFACE_GLSL, surfaces } from '../scene/materials.ts';
import { merge, piece } from '../scene/shapes.ts';
import { FERRY_ALONG, FERRY_ORIGIN, pierced } from './ferry.ts';
import { ALONG, HILLSTONE, hillstone, hillstonePatios, ORIGIN, SAILS } from './hillstone.ts';
import type { Layer, Moment, Site } from './layer.ts';
import { Scatter, type Spot } from './scatter.ts';
import { sightsIn } from './sights.ts';

export type Geo = THREE.BufferGeometry;
const PI = Math.PI;

/** Painted and carved surfaces with a stone grain, and lights that come on after dark. */
function stone(night: { value: number }): THREE.MeshStandardMaterial {
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.8 });
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, { uNight: night, ...surfaces });
    s.vertexShader = s.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec4 part; attribute vec3 glow; varying vec3 vGlow; varying float vShine; varying vec3 vAt; varying vec3 vUp;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvGlow = glow; vShine = part.w; vAt = position; vUp = abs(normal);');
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', `#include <common>\nvarying vec3 vGlow; varying float vShine; varying vec3 vAt; varying vec3 vUp; uniform float uNight;\n${SURFACE_GLSL}`)
      .replace('#include <color_fragment>', `#include <color_fragment>
        vec2 q = vUp.y > 0.6 ? vAt.xz : vUp.x > vUp.z ? vAt.zy : vAt.xy;
        diffuseColor.rgb *= mix(vec3(1.0), mix(matColour(5.0, q / 2.4), matColour(5.0, q.yx / 8.3), 0.5), 0.5 * (1.0 - vShine));`)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = mix(0.88, 0.12, vShine);')
      .replace('#include <metalnessmap_fragment>', '#include <metalnessmap_fragment>\nmetalnessFactor = vShine * 0.35;')
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += vGlow * uNight;');
  };
  return m;
}

// Building blocks. Along is x, up is y, and z points out of the wall.

export const box = (w: number, h: number, d: number, x: number, y: number, z: number, color: string, shine = 0, glow?: string) => piece(new THREE.BoxGeometry(w, h, d).translate(x, y, z), { color, shine, glow });
export const drum = (r: number, r2: number, h: number, x: number, y: number, z: number, color: string, sides = 16, shine = 0) => piece(new THREE.CylinderGeometry(r2, r, h, sides).translate(x, y, z), { color, shine });
const turned = (g: Geo, a: number) => g.clone().rotateY(a);
export const around = (g: Geo[], n = 4) => Array.from({ length: n }, (_, i) => g.map((x) => turned(x, (i / n) * PI * 2))).flat();

interface Opening { width: number; from: number; to: number; arched?: boolean }
/** A wall of repeated bays, each with openings cut right through and glass set back behind them. */
export function arcade(length: number, height: number, bays: number, openings: Opening[], color: string, { depth = 0.8, glass = '#26323c', glow = '#6b5026' } = {}): Geo[] {
  const bay = length / bays;
  const s = new THREE.Shape([new THREE.Vector2(-length / 2, 0), new THREE.Vector2(length / 2, 0), new THREE.Vector2(length / 2, height), new THREE.Vector2(-length / 2, height)]);
  const trim: Geo[] = [];
  for (let i = 0; i < bays; i++) {
    const x = -length / 2 + bay * (i + 0.5);
    for (const { width, from, to, arched } of openings) {
      const hole = new THREE.Path();
      const [l, r, top] = [x - width / 2, x + width / 2, arched ? to - width / 2 : to];
      hole.moveTo(l, from).lineTo(r, from).lineTo(r, top);
      if (arched) hole.absarc(x, top, width / 2, 0, PI, false);
      else hole.lineTo(l, top);
      hole.lineTo(l, from);
      s.holes.push(hole);
      if (arched) trim.push(piece(new THREE.TorusGeometry(width / 2 + 0.18, 0.17, 5, 14, PI).translate(x, top, depth), { color }));
      trim.push(box(width + 0.7, 0.22, 0.35, x, from - 0.1, depth + 0.1, color));
      // Slim bars in the window.
      for (const b of [-0.17, 0.17]) trim.push(box(0.09, to - from, 0.09, x + width * b, (from + to) / 2, depth * 0.35, '#3a3d3e'));
      trim.push(box(width, 0.09, 0.09, x, top - 0.05, depth * 0.35, '#3a3d3e'));
    }
  }
  return [
    piece(new THREE.ExtrudeGeometry(s, { depth, bevelEnabled: false, curveSegments: 10 }), { color }),
    piece(new THREE.PlaneGeometry(length, height).translate(0, height / 2, depth * 0.25), { color: glass, shine: 0.75, glow }),
    ...trim,
  ];
}
/** Mouldings along the top of a wall, stepping outwards. */
export const cornice = (length: number, y: number, z: number, color: string, big = 1) => [0, 1, 2].map((i) => box(length + i * 0.5 * big, 0.34 * big, 0.5 * big + i * 0.34 * big, 0, y + i * 0.34 * big, z, color));
/** The same, all round a square or round tower. */
const collar = (half: number, y: number, color: string, big = 1, sides = 4) =>
  [0, 1, 2].map((i) => (sides === 4 ? box((half + i * 0.22 * big) * 2, 0.32 * big, (half + i * 0.22 * big) * 2, 0, y + i * 0.32 * big, 0, color) : drum(half + i * 0.22 * big, half + (i + 1) * 0.22 * big, 0.32 * big, 0, y + i * 0.32 * big, 0, color, sides)));
/** A pitched roof along x. */
export function gable(length: number, width: number, rise: number, y: number, color: string, shine = 0): Geo {
  const s = new THREE.Shape([new THREE.Vector2(-width / 2, 0), new THREE.Vector2(width / 2, 0), new THREE.Vector2(0, rise)]);
  return piece(new THREE.ExtrudeGeometry(s, { depth: length, bevelEnabled: false }).translate(0, y, -length / 2).rotateY(PI / 2), { color, shine });
}
/** A window with a pointed or round top, laid on a wall. */
export function lancet(w: number, h: number, x: number, y: number, z: number, glow = '#7a5a30', color = '#20262c'): Geo[] {
  const s = new THREE.Shape();
  s.moveTo(-w / 2, 0).lineTo(w / 2, 0).lineTo(w / 2, h - w * 0.8).quadraticCurveTo(w / 2, h - w * 0.2, 0, h).quadraticCurveTo(-w / 2, h - w * 0.2, -w / 2, h - w * 0.8);
  return [piece(new THREE.ShapeGeometry(s, 6).translate(x, y, z + 0.05), { color, shine: 0.6, glow }), box(0.12, h * 0.9, 0.12, x, y + h * 0.45, z + 0.08, '#8d8a82'), box(w + 0.4, 0.25, 0.4, x, y - 0.12, z + 0.1, '#a8a59c')];
}
/** A round window of coloured glass. */
function rose(r: number, x: number, y: number, z: number): Geo[] {
  const petals = Array.from({ length: 12 }, (_, i) => {
    const a = (i / 12) * PI * 2;
    const hue = ['#3f63c9', '#b8323c', '#e0a52a', '#2f8f83'][i % 4];
    return piece(new THREE.CircleGeometry(r * 0.2, 12).translate(x + Math.cos(a) * r * 0.66, y + Math.sin(a) * r * 0.66, z + 0.1), { color: hue, shine: 0.6, glow: hue });
  });
  return [piece(new THREE.CircleGeometry(r, 36).translate(x, y, z + 0.05), { color: '#1d2126', shine: 0.5 }), ...petals, piece(new THREE.CircleGeometry(r * 0.3, 16).translate(x, y, z + 0.1), { color: '#3f63c9', shine: 0.6, glow: '#3f63c9' }), piece(new THREE.TorusGeometry(r, r * 0.09, 6, 36).translate(x, y, z), { color: '#bdb9ae' })];
}

export interface Made {
  object: THREE.Object3D;
  /** Buildings on the map this stands in for. They still block the way, but aren't drawn. */
  instead?: string[];
  /** Buildings it decorates. It hides with them when you go inside. */
  of?: string[];
  update?(now: Moment): void;
}
export interface Tools {
  site: Site;
  stone: THREE.Material;
  facade: FacadeUniforms;
  features: Features;
  /** Puts something at a spot, turned so its x axis runs along `along`. */
  put(g: Geo[] | THREE.Object3D, at: Point, along: Point, up?: number): THREE.Object3D;
}

/** The Ferry Building was repainted a warm grey in 2024. */
const GREY = '#bcb8ac';

function dial(night: { value: number }): THREE.MeshStandardMaterial {
  const c = document.createElement('canvas');
  c.width = c.height = 512;
  const g = c.getContext('2d')!;
  g.fillStyle = '#f3efe2';
  g.fillRect(0, 0, 512, 512);
  g.translate(256, 256);
  g.strokeStyle = g.fillStyle = '#1c1f22';
  g.lineWidth = 9;
  g.beginPath();
  g.arc(0, 0, 238, 0, 7);
  g.stroke();
  for (let i = 0; i < 60; i++) {
    g.save();
    g.rotate((i / 60) * PI * 2);
    g.fillRect(-(i % 5 ? 2 : 5), -232, i % 5 ? 4 : 10, i % 5 ? 14 : 26);
    g.restore();
  }
  g.font = '700 52px Georgia, serif';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  ['XII', 'I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X', 'XI'].forEach((t, i) => {
    const a = (i / 12) * PI * 2;
    g.save();
    g.translate(Math.sin(a) * 178, -Math.cos(a) * 178);
    g.rotate(a);
    g.fillText(t, 0, 0);
    g.restore();
  });
  const map = new THREE.CanvasTexture(c);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 8;
  const m = new THREE.MeshStandardMaterial({ map, emissiveMap: map, emissive: '#ffe9c0', roughness: 0.4 });
  m.onBeforeRender = () => (m.emissiveIntensity = night.value * 1.1);
  return m;
}
/** Lit letters standing on a roof. */
export function letters(text: string, width: number, height: number, night: { value: number }, day = '#a8392b', lit = '#ff4a2a'): THREE.Mesh {
  const c = document.createElement('canvas');
  const g = c.getContext('2d')!;
  const font = '800 150px Gabarito Variable, Gabarito, sans-serif';
  g.font = font;
  c.width = Math.ceil(g.measureText(text).width) + 20;
  c.height = 170;
  g.font = font;
  g.fillStyle = '#fff';
  g.textBaseline = 'middle';
  g.fillText(text, 10, 92);
  const map = new THREE.CanvasTexture(c);
  map.anisotropy = 8;
  const m = new THREE.MeshStandardMaterial({ alphaMap: map, alphaTest: 0.45, color: day, emissive: lit });
  m.onBeforeRender = () => (m.emissiveIntensity = night.value * 2.2);
  return new THREE.Mesh(new THREE.PlaneGeometry(width, height), m);
}

function ferryBuilding({ put, site }: Tools): Made {
  const group = new THREE.Group();
  const u = FERRY_ALONG;
  const base = 0.15;
  // Everything but the tower is laid out on the building's own plan: x along it, z towards the city.
  const G: Geo[] = [];
  const at = (list: Geo[], x: number, z: number, turn = 0) => G.push(...list.map((g) => g.rotateY(turn).translate(x, 0, z)));
  // A low arch and a tall one in every bay of the wings, and round the ends.
  const wall = (length: number, bays: number) => [
    ...arcade(length, 15, bays, [{ width: 3, from: 0.25, to: 4.5, arched: true }, { width: 2.9, from: 6.9, to: 12.7, arched: true }], GREY, { glow: '#8a6428' }),
    ...cornice(length, 5.5, 0.7, GREY, 0.6), ...cornice(length, 14.2, 0.7, GREY, 1), box(length, 1.1, 0.5, 0, 15.7, 0.5, GREY),
    ...Array.from({ length: bays + 1 }, (_, k) => box(0.55, 7.6, 0.3, (k / bays - 0.5) * length, 10.2, 0.9, GREY)),
  ];
  at(wall(78.1, 18), -61.55, 23.7);
  at(wall(79.9, 18), 60.65, 23.7);
  for (const s of [-1, 1]) at(wall(47.4, 10), s * 100.5, 0.1, (s * PI) / 2);
  // The way in: three wide bays with fan windows, two narrow ones, and pairs of columns between.
  const [wide, narrow] = [[-8.9, 0, 8.9], [-16.8, 16.8]];
  const portico: Geo[] = [
    piece(pierced(-21.6, 21.6, 0, 15.2, [
      ...wide.flatMap((x) => [{ x, wide: 5.8, from: 0.05, to: 5.6 }, { x, wide: 6.4, from: 7.1, to: 12.4, arched: true }]),
      ...narrow.flatMap((x) => [{ x, wide: 4.2, from: 0.05, to: 6.2, arched: true }, ...[-1.5, 0, 1.5].map((d) => ({ x: x + d, wide: 1, from: 9.6, to: 11.4 }))]),
    ], 1.2), { color: GREY }),
    piece(new THREE.PlaneGeometry(43, 8).translate(0, 10.6, 0.12), { color: '#26323c', shine: 0.75, glow: '#8a6428' }),
    piece(new THREE.PlaneGeometry(43, 6.4).translate(0, 3.2, 0.12), { color: '#3a3328', shine: 0.5, glow: '#c08a3c' }),
    ...cornice(43.2, 6.2, 0.6, GREY, 0.6), ...cornice(43.2, 14.6, 0.6, GREY, 1.4), box(43.2, 1.9, 1, 0, 16.6, 0.2, GREY), ...cornice(43.2, 17.4, 0.3, GREY, 0.5),
  ];
  for (const x of wide) {
    for (let k = 1; k < 8; k++) { const a = (k / 8) * PI; portico.push(box(0.09, 3.2, 0.12, 0, 1.6, 0, '#d9d5c9').rotateZ(a - PI / 2).translate(x, 9.2, 0.35)); }
    for (const r of [1.15, 2.2]) portico.push(piece(new THREE.TorusGeometry(r, 0.06, 4, 18, PI).translate(x, 9.2, 0.35), { color: '#d9d5c9' }));
    portico.push(box(6.4, 0.16, 0.2, x, 9.2, 0.35, '#d9d5c9'), ...[-2.1, -1.05, 0, 1.05, 2.1].map((d) => box(0.09, 2.1, 0.12, x + d, 8.15, 0.35, '#d9d5c9')));
    portico.push(piece(new THREE.TorusGeometry(3.4, 0.24, 6, 24, PI).translate(x, 9.2, 0.6), { color: GREY }), box(0.8, 1.2, 0.5, x, 12.9, 0.75, GREY));
    for (const d of [-2.2, -0.75, 0.75, 2.2]) portico.push(box(0.1, 5.2, 0.12, x + d, 2.6, 0.3, '#2f3234'));
  }
  for (const x of [-20.6, -13.35, -4.45, 4.45, 13.35, 20.6]) {
    portico.push(box(2.5, 1.5, 1.3, x, 0.75, 0.9, GREY), box(2.5, 0.9, 1.2, x, 14.1, 0.9, GREY));
    for (const d of [-0.62, 0.62]) portico.push(drum(0.56, 0.48, 11.4, x + d, 7.2, 1, GREY, 14), box(1.15, 0.7, 1.15, x + d, 13.2, 1, GREY), box(1.15, 0.3, 1.15, x + d, 1.6, 1, GREY));
  }
  for (const s of [-1, 1]) portico.push(box(0.6, 17, 8.6, s * 21.4, 8.5, -4.4, GREY));
  portico.push(box(43, 0.4, 8.6, 0, 16.9, -4.4, '#8b887f'));
  at(portico, -0.9, 32.6);
  // The water side is newer: a wall of glass, a green band, and a half-round window in every bay.
  at([...arcade(201, 15, 26, [{ width: 6.9, from: 0.2, to: 4.4 }, { width: 7.1, from: 5.6, to: 8.3 }, { width: 6.6, from: 9.5, to: 13.2, arched: true }], GREY, { glass: '#3d5854', glow: '#7d6230' }), ...cornice(201, 14.2, 0.7, GREY, 0.8), box(201, 1, 0.5, 0, 15.6, 0.5, GREY), box(196, 0.25, 3, 0, 4.9, 2, '#4a4f50', 0.3), ...Array.from({ length: 27 }, (_, k) => box(0.14, 4.8, 0.14, -100.5 + k * 7.73, 2.4, 3.3, '#4a4f50', 0.3))], 0, -23.5, PI);
  // Doors at the ends of the passages.
  const door = [box(3.4, 3.5, 0.25, 0, 1.75, 0, '#2f3f38', 0.3), ...[-0.78, 0.78].map((x) => box(1.35, 2.7, 0.3, x, 1.5, 0, '#6b5a38', 0.7, '#e0a550'))];
  const doors = () => door.map((g) => g.clone());
  for (const x of [-70, 70]) { at(doors(), x, 24.6); at(doors(), x, -24.4, PI); }
  at(doors(), 0, -24.4, PI);
  for (const s of [-1, 1]) at(doors(), s * 101.4, 8, (s * PI) / 2);
  // The roofs: the long one over the nave with glass along the top, and a lower one towards the water.
  const roof = '#4a4a48';
  at([box(200, 2.2, 13.6, 0, 17.1, 0, '#b5b0a2'), gable(200.4, 14.6, 3.9, 18.2, roof), gable(188, 4.4, 1.5, 21.4, '#8fa9ad', 0.8), ...Array.from({ length: 48 }, (_, i) => gable(0.16, 4.6, 1.6, 21.4, '#5f6668').translate(-94 + i * 4, 0, 0)),
    ...[-1, 1].flatMap((s) => Array.from({ length: 92 }, (_, i) => box(1.4, 1, 0.12, -99 + i * 2.17, 17.3, s * 6.82, '#2c363c', 0.6, '#a8772f')))], 0, 8);
  at([gable(200.4, 22, 2.6, 16.1, roof)], 0, -10.6);
  // Flags along the front.
  const flags = ['#b5313a', '#2f5f9a', '#e8e2d2', '#d08a3a', '#3f7f5a', '#7a4f9a'];
  [-96, -77, -58, -39, -20, -7, 5, 18, 38, 57, 76, 95].forEach((x, i) => {
    const z = Math.abs(x) < 21 ? 32 : 24;
    at([drum(0.09, 0.05, 6.4, 0, 19.4, 0, '#dfe1e0', 6, 0.4), box(2.3, 1.4, 0.04, 1.2, 21.7, 0, flags[i % 6]), box(2.3, 0.4, 0.05, 1.2, 21.7, 0, '#f1ede2')], x, z);
  });
  // One sign, meant to be read from the water. From the city it's back to front.
  const frame: Geo[] = [];
  for (const [text, x, long] of [['PORT OF', 24, 19], ['SAN FRANCISCO', -26, 36]] as [string, number, number][]) {
    const sign = letters(text, long, 3.4, site.night);
    (sign.material as THREE.Material).side = THREE.DoubleSide;
    sign.position.set(x, 25.4, -4);
    sign.rotation.y = PI;
    group.add(sign);
    for (const y of [23.6, 27.2]) frame.push(box(long + 1, 0.12, 0.12, x, y, -3.8, '#3a3d3e'));
    for (let d = -long / 2; d <= long / 2 + 0.01; d += long / 8) frame.push(box(0.12, 10, 0.12, x + d, 22.4, -3.8, '#3a3d3e'));
  }
  G.push(...frame);
  const plan = put(G, FERRY_ORIGIN, u, base);
  for (const sign of [...group.children]) plan.add(sign);
  group.add(plan);

  // The tower, after the one in Seville.
  const T: Geo[] = [];
  const side = 11.6;
  const h = side / 2;
  T.push(box(side - 1.2, 43.5, side - 1.2, 0, 21.75, 0, GREY));
  T.push(...around([
    box(2, 43.5, 0.7, -h + 1, 21.75, h - 0.35, GREY), box(2, 43.5, 0.7, h - 1, 21.75, h - 0.35, GREY),
    ...[-1.9, 0, 1.9].flatMap((x) => [box(0.75, 9.5, 0.2, x, 25.5, h - 0.55, '#2a333b', 0.6, '#5a431f'), box(0.35, 11, 0.45, x + 0.95, 25.5, h - 0.45, GREY)]),
    box(side - 3, 0.5, 0.6, 0, 20, h - 0.4, GREY), box(side - 3, 0.5, 0.6, 0, 31.4, h - 0.4, GREY),
    piece(new THREE.TorusGeometry(3.55, 0.32, 8, 44).translate(0, 37, h), { color: GREY }),
  ]));
  T.push(...collar(h, 42.4, GREY, 1.5));
  const loggia = (half: number, y: number, high: number, open: number) => [box((half - 0.9) * 2, high, (half - 0.9) * 2, 0, y + high / 2, 0, '#8a8577'), ...around(arcade(half * 2, high, open, [{ width: (half * 2) / open - 0.8, from: 0.9, to: high - 0.8, arched: true }], GREY, { depth: 0.55, glass: '#3a3a36', glow: '#a8752c' }).map((g) => g.translate(0, y, half - 0.55)))];
  T.push(...loggia(5.2, 43.8, 6.6, 3), ...collar(5.2, 50.2, GREY, 1.1), box(9.6, 3, 9.6, 0, 52.6, 0, GREY), ...collar(4.8, 54, GREY, 0.8));
  T.push(...loggia(3.9, 54.8, 5.4, 3), ...collar(3.9, 60, GREY, 0.9));
  T.push(drum(2.6, 2.6, 6, 0, 63.8, 0, '#8a8577', 20), ...Array.from({ length: 8 }, (_, i) => drum(0.34, 0.3, 5.4, Math.cos((i / 8) * PI * 2) * 3, 63.6, Math.sin((i / 8) * PI * 2) * 3, GREY, 10)), ...collar(3.1, 66.4, GREY, 0.7, 20));
  T.push(piece(new THREE.SphereGeometry(2.7, 24, 12, 0, PI * 2, 0, PI / 2).translate(0, 67.2, 0), { color: '#9aa39b' }), drum(0.7, 0.5, 2, 0, 70.6, 0, GREY, 12), drum(0.12, 0.05, 12, 0, 77, 0, '#d9dde0', 8, 0.5), piece(new THREE.SphereGeometry(0.28, 12, 8).translate(0, 83.1, 0), { color: '#d8b04a', shine: 0.8 }), box(0.04, 1.6, 2.8, 0, 81.6, 1.45, '#b5313a'));
  const tower = put(T, [343.15, 204.5], u, base);
  const face = dial(site.night);
  const black = new THREE.MeshStandardMaterial({ color: '#16181a', roughness: 0.4 });
  const [hours, minutes]: THREE.Mesh[][] = [[], []];
  for (let i = 0; i < 4; i++) {
    const clock = new THREE.Group();
    clock.rotation.y = (i * PI) / 2;
    const plate = new THREE.Mesh(new THREE.CircleGeometry(3.4, 48), face);
    plate.position.set(0, 37, h + 0.02);
    const hand = (long: number, wide: number, z: number) => {
      const m = new THREE.Mesh(new THREE.BoxGeometry(wide, long, 0.06).translate(0, long * 0.42, 0), black);
      m.position.set(0, 37, h + z);
      clock.add(m);
      return m;
    };
    clock.add(plate);
    hours.push(hand(2.1, 0.34, 0.09));
    minutes.push(hand(3.1, 0.2, 0.15));
    tower.add(clock);
  }
  group.add(tower);
  return {
    object: group,
    instead: ['way/404449724', ...[3, 4, 5, 6, 7, 8, 9].map((n) => `way/40671083${n}`)],
    of: ['way/24460886'],
    update({ hour }) {
      for (const m of hours) m.rotation.z = -((hour % 12) / 12) * PI * 2;
      for (const m of minutes) m.rotation.z = -(hour % 1) * PI * 2;
    },
  };
}

function transamerica({ put }: Tools): Made {
  const along: Point = [0.987, 0.16];
  const half = (z: number) => 23.2 * (1 - (z - 30) / 230);
  const white = '#e9e5da';
  const wing = (s: number) => {
    const shape = new THREE.Shape([new THREE.Vector2(half(108) - 1, 108), new THREE.Vector2(half(108) + 0.4, 108), new THREE.Vector2(half(108) + 0.4, 203), new THREE.Vector2(half(108) - 1.8, 206), new THREE.Vector2(half(206) - 1, 206)]);
    const g: Geo[] = [piece(new THREE.ExtrudeGeometry(shape, { depth: 7.4, bevelEnabled: false }).translate(0, 0, -3.7), { color: white })];
    for (let y = 112; y < 202; y += 4.2) g.push(box(0.12, 1.5, 6, half(108) + 0.44, y, 0, '#59636b', 0.6));
    return g.map((x) => (s < 0 ? x.rotateY(PI) : x));
  };
  const cap: Geo[] = [];
  // Slatted aluminium covers the top 64 metres.
  for (let y = 206; y < 257; y += 1.25) {
    const r = half(y) * Math.SQRT2;
    cap.push(piece(new THREE.CylinderGeometry(Math.max(0.05, half(y + 1) * Math.SQRT2) + 0.12, r + 0.3, 1.02, 4, 1).rotateY(PI / 4).translate(0, y + 0.5, 0), { color: '#cfd3d6', shine: 0.45 }));
  }
  cap.push(piece(new THREE.ConeGeometry(0.9, 6, 4).rotateY(PI / 4).translate(0, 259, 0), { color: '#fbfbf4', shine: 0.8, glow: '#ffffff' }));
  return { object: put([...wing(1), ...wing(-1), ...cap], [-465.55, 173.85], along, -0.5), of: ['way/451336902'] };
}

function salesforceTower({ put, facade, site }: Tools): Made {
  const TOP = 326;
  const FLOORS = 61;
  const at: Point = [50, -424];
  const size = (z: number) => 25.6 * (1 - 0.3 * Math.max(0, (z / TOP - 0.22) / 0.78) ** 2.3);
  /** A square with generous corners. */
  const ring = (z: number, k: number, out = 0): [number, number] => {
    const a = (k / 64) * PI * 2;
    const [c, s] = [Math.cos(a), Math.sin(a)];
    const r = (size(z) + out) / (Math.abs(c) ** 4.6 + Math.abs(s) ** 4.6) ** (1 / 4.6);
    return [c * r, s * r];
  };
  const pos: number[] = [];
  const wall: number[] = [];
  const steps = 48;
  const CROWN = 291;
  for (let j = 0; j < steps; j++) {
    const [z0, z1] = [(j / steps) * CROWN, ((j + 1) / steps) * CROWN];
    for (let k = 0; k < 64; k++) {
      const q = [[z0, k], [z0, k + 1], [z1, k + 1], [z1, k]] as const;
      for (const i of [0, 2, 1, 0, 3, 2]) {
        const [z, kk] = q[i];
        const [x, y] = ring(z, kk);
        pos.push(x, z, y);
        // Kept off the ground floor, whose shopfronts belong to the plaza.
        wall.push(kk * 1.0, 1 + (z / CROWN) * (FLOORS - 7), -7.3, 1 + 4 * FLOORS);
      }
    }
  }
  const skin = new THREE.BufferGeometry();
  skin.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  skin.setAttribute('wall', new THREE.Float32BufferAttribute(wall, 4));
  skin.setAttribute('color', new THREE.Float32BufferAttribute(pos.map((_, i) => [0.62, 0.68, 0.72][i % 3]), 3));
  skin.computeVertexNormals();
  const glass = new THREE.Mesh(skin, facadeMaterial(facade));
  glass.castShadow = glass.receiveShadow = true;
  const fins: Geo[] = [];
  const hoop = (z: number, out: number, tall: number) => {
    const g = new THREE.BufferGeometry();
    const p: number[] = [];
    for (let k = 0; k < 64; k++) {
      const [a, b, c, d] = [ring(z, k), ring(z, k + 1), ring(z, k, out), ring(z, k + 1, out)];
      const quad = (q: number[][]) => [0, 1, 2, 0, 2, 3].forEach((i) => p.push(...q[i]));
      quad([[a[0], z + tall, a[1]], [b[0], z + tall, b[1]], [d[0], z + tall, d[1]], [c[0], z + tall, c[1]]]);
      quad([[c[0], z + tall, c[1]], [d[0], z + tall, d[1]], [d[0], z, d[1]], [c[0], z, c[1]]]);
      quad([[c[0], z, c[1]], [d[0], z, d[1]], [b[0], z, b[1]], [a[0], z, a[1]]]);
    }
    g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3));
    g.computeVertexNormals();
    return piece(g, { color: '#dfe4e7', shine: 0.35 });
  };
  for (let f = 1; f < FLOORS - 6; f++) fins.push(hoop((f / (FLOORS - 7)) * CROWN - 0.3, 0.62, 0.24));
  for (let z = CROWN; z < TOP - 0.5; z += 2.1) fins.push(hoop(z, 0.5, 0.3));
  // The crown shows moving pictures after dark.
  const lattice: number[] = [];
  const uv: number[] = [];
  for (let j = 0; j < 8; j++) for (let k = 0; k < 64; k++) {
    const [z0, z1] = [CROWN + (j / 8) * (TOP - CROWN), CROWN + ((j + 1) / 8) * (TOP - CROWN)];
    const q = [[z0, k], [z0, k + 1], [z1, k + 1], [z1, k]] as const;
    for (const i of [0, 2, 1, 0, 3, 2]) {
      const [x, y] = ring(q[i][0], q[i][1]);
      lattice.push(x, q[i][0], y);
      uv.push(q[i][1] / 64, (q[i][0] - CROWN) / (TOP - CROWN));
    }
  }
  const crown = new THREE.BufferGeometry();
  crown.setAttribute('position', new THREE.Float32BufferAttribute(lattice, 3));
  crown.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  crown.computeVertexNormals();
  const clock = { value: 0 };
  const metal = new THREE.MeshStandardMaterial({ color: '#c3cbd0', roughness: 0.35, metalness: 0.3, side: THREE.DoubleSide });
  metal.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, { uClock: clock, uNight: site.night });
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec2 vPic;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvPic = uv;');
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec2 vPic; uniform float uClock, uNight;')
      .replace('#include <color_fragment>', '#include <color_fragment>\nfloat slat = step(0.42, fract(vPic.x * 128.0)); diffuseColor.rgb *= mix(0.55, 1.0, slat);')
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
        vec2 dots = vec2(floor(vPic.x * 96.0) / 96.0, floor(vPic.y * 18.0) / 18.0);
        float a = sin(dots.x * 25.13 + uClock * 0.13) + sin(dots.y * 5.0 - uClock * 0.21 + sin(dots.x * 12.566 + uClock * 0.05) * 2.0);
        vec3 hue = 0.5 + 0.5 * cos(vec3(0.0, 1.1, 2.4) + a * 1.1 + uClock * 0.03);
        totalEmissiveRadiance += hue * uNight * (0.35 + 0.65 * slat) * 1.35;`);
  };
  const lid = new THREE.Mesh(new THREE.ShapeGeometry(new THREE.Shape(Array.from({ length: 64 }, (_, k) => new THREE.Vector2(...ring(TOP - 5, k))))).rotateX(PI / 2).scale(1, 1, -1).translate(0, TOP - 5, 0), new THREE.MeshStandardMaterial({ color: '#8d959a', side: THREE.DoubleSide }));
  const group = new THREE.Group();
  group.add(glass, new THREE.Mesh(crown, metal), lid);
  const object = put(group, at, [0.71, 0.704]);
  object.add(put(fins, [0, 0], [1, 0], NaN));
  return { object, instead: Array.from({ length: 13 }, (_, i) => `way/105314379${i + 6}`).map((s, i) => (i > 3 ? `way/10531438${String(i - 4).padStart(2, '0')}` : s)).filter((s) => s !== 'way/1053143802'), update: ({ seconds }) => (clock.value = seconds % 3600) };
}

function coitTower({ put }: Tools): Made {
  const pale = '#dcd8cc';
  const g: Geo[] = [];
  const shaft = new THREE.CylinderGeometry(4.55, 5, 47, 192, 1, true).translate(0, 23.5, 0);
  const p = shaft.getAttribute('position');
  for (let i = 0; i < p.count; i++) {
    const a = Math.atan2(p.getZ(i), p.getX(i));
    const k = 1 - 0.055 * Math.sqrt(Math.abs(Math.cos(a * 12)));
    p.setXYZ(i, p.getX(i) * k, p.getY(i), p.getZ(i) * k);
  }
  shaft.computeVertexNormals();
  g.push(piece(shaft, { color: pale }));
  g.push(...collar(4.6, 47, pale, 0.7, 48), drum(3.7, 3.7, 9, 0, 52.5, 0, '#4a4d4e', 32));
  // The open arches people look out from.
  for (let i = 0; i < 12; i++) {
    const a = ((i + 0.5) / 12) * PI * 2;
    g.push(piece(new THREE.BoxGeometry(0.8, 9.4, 0.9).translate(0, 52.6, 4.35).rotateY(a), { color: pale }));
    g.push(piece(new THREE.TorusGeometry(0.85, 0.2, 5, 10, PI).translate(0, 55.4, 4.5).rotateY(a + PI / 12), { color: pale }));
  }
  g.push(drum(4.7, 4.7, 1.3, 0, 57.7, 0, pale, 48), ...collar(4.7, 58.2, pale, 0.6, 48), drum(4.2, 4.1, 4.4, 0, 61.4, 0, pale, 48), ...Array.from({ length: 12 }, (_, i) => piece(new THREE.BoxGeometry(0.7, 2.6, 0.2).translate(0, 61.4, 4.12).rotateY((i / 12) * PI * 2), { color: '#3c4145', glow: '#a87a38' })), ...collar(4.1, 63.3, pale, 0.4, 48));
  return { object: put(g, [-734.2, 973.8], [1, 0]), instead: ['way/451331530', 'relation/19887389'], of: ['way/451331532'] };
}

function graceCathedral({ put }: Tools): Made {
  const grey = '#bab6ab';
  const along: Point = [0.988, 0.153];
  const group = new THREE.Group();
  group.add(put([gable(72, 20.5, 9, 28, '#8b9189'), gable(0.8, 21.5, 9.8, 28, grey).translate(36, 0, 0), ...Array.from({ length: 9 }, (_, i) => [1, -1].flatMap((s) => lancet(2.4, 13, -30 + i * 7.4, 9, 13.4).map((x) => (s < 0 ? x.rotateY(PI) : x)))).flat(), ...Array.from({ length: 10 }, (_, i) => [1, -1].map((s) => box(1.1, 26, 1.8, -34 + i * 7.4, 13, s * 13.6, grey))).flat()], [-1412, -190.6], along));
  const tower = () => [
    box(10.4, 53, 10.4, 0, 26.5, 0, grey),
    ...around([...lancet(1.7, 15, -2, 30, 5.2), ...lancet(1.7, 15, 2, 30, 5.2), ...lancet(2.4, 11, 0, 13, 5.2), box(10.9, 0.5, 0.5, 0, 28, 5.3, grey), box(10.9, 0.5, 0.5, 0, 48.6, 5.3, grey)]),
    ...[[1, 1], [1, -1], [-1, 1], [-1, -1]].flatMap(([a, b]) => [box(2.1, 54, 2.1, a * 5, 27, b * 5, grey), piece(new THREE.ConeGeometry(1.3, 5.5, 4).rotateY(PI / 4).translate(a * 5, 56.7, b * 5), { color: grey })]),
    ...collar(5.3, 52.4, grey, 0.8),
  ];
  group.add(put(tower(), [-1370.7, -179.4], along), put(tower(), [-1368, -197.4], along));
  // The front, between the towers.
  group.add(put([box(10, 31, 0.5, 0, 15.5, -0.2, grey), ...cornice(10, 30.6, 0.1, grey, 0.8), ...rose(3.9, 0, 21, 0.2), ...[-3.2, 0, 3.2].flatMap((x) => lancet(2.1, 6.4, x, 0.4, 0.3, '#8a5a28', '#5a3a22')), box(9, 0.6, 1, 0, 9.4, 0.2, grey)], [-1361.9, -187.3], [-0.153, 0.988]));
  group.add(put([drum(2.3, 1.9, 12, 0, 34, 0, '#7d877f', 8), ...Array.from({ length: 8 }, (_, i) => piece(new THREE.ConeGeometry(0.35, 4, 4).translate(Math.cos((i / 8) * PI * 2) * 2.1, 41, Math.sin((i / 8) * PI * 2) * 2.1), { color: '#7d877f' })), piece(new THREE.ConeGeometry(1.8, 32, 8).translate(0, 55.5, 0), { color: '#7d877f' }), box(0.18, 3.4, 0.18, 0, 73, 0, '#d8b04a', 0.7), box(1.6, 0.18, 0.18, 0, 73.4, 0, '#d8b04a', 0.7)], [-1424.2, -196.6], along));
  return { object: group, instead: ['way/939433955', 'way/939433956', 'way/939433957'], of: ['way/939433954'] };
}

function peterAndPaul({ put }: Tools): Made {
  const cream = '#eae6dc';
  const along: Point = [0.988, 0.158];
  // Out from the middle of the front, which looks south over Washington Square.
  const at = (x: number, z: number): Point => [-1116.8 + 0.988 * x + 0.158 * z, 863.5 + 0.158 * x - 0.988 * z];
  const group = new THREE.Group();
  const tower = (): Geo[] => [
    box(7.4, 38, 7.4, 0, 19, 0, cream),
    ...around([...lancet(1.3, 9, -1.4, 25, 3.7), ...lancet(1.3, 9, 1.4, 25, 3.7), ...lancet(1.6, 7, 0, 12, 3.7), box(7.8, 0.4, 0.4, 0, 22, 3.8, cream), box(7.8, 0.4, 0.4, 0, 35.6, 3.8, cream), gable(7.4, 7.4, 5, 0, cream).rotateY(PI / 2).scale(1, 1, 0.06).translate(0, 38, 3.5)]),
    ...[[1, 1], [1, -1], [-1, 1], [-1, -1]].flatMap(([a, b]) => [box(1.3, 41, 1.3, a * 3.5, 20.5, b * 3.5, cream), piece(new THREE.ConeGeometry(0.85, 5, 4).rotateY(PI / 4).translate(a * 3.5, 43.4, b * 3.5), { color: cream })]),
    piece(new THREE.ConeGeometry(3.5, 19, 8).translate(0, 47.5, 0), { color: '#d9d5ca' }), ...Array.from({ length: 6 }, (_, i) => drum(3.5 * (1 - (i + 0.5) / 7) + 0.18, 3.5 * (1 - (i + 0.5) / 7) + 0.18, 0.25, 0, 39.4 + i * 2.7, 0, cream, 8)),
    box(0.14, 2.2, 0.14, 0, 57.8, 0, '#d8b04a', 0.7), box(1, 0.14, 0.14, 0, 58.2, 0, '#d8b04a', 0.7),
  ];
  group.add(put(tower(), at(-12.4, -2.6), along), put(tower(), at(12.4, -2.6), along));
  const front = new THREE.Shape([new THREE.Vector2(-9, 0), new THREE.Vector2(9, 0), new THREE.Vector2(9, 24), new THREE.Vector2(0, 33), new THREE.Vector2(-9, 24)]);
  group.add(put([piece(new THREE.ExtrudeGeometry(front, { depth: 0.8, bevelEnabled: false }), { color: cream }), ...rose(3.4, 0, 18.5, 0.85), ...[-5.4, 0, 5.4].flatMap((x) => [...lancet(x ? 2.6 : 3.4, x ? 7 : 9, x, 1.4, 0.95, '#8a5a28', '#5a3a22'), piece(new THREE.TorusGeometry(x ? 1.7 : 2.2, 0.28, 6, 16, PI).translate(x, x ? 6.4 : 8, 1), { color: cream })]), ...[0, 1, 2, 3].map((i) => box(24 - i * 0.8, 0.35, 5 - i * 1.1, 0, 0.17 + i * 0.35, 2.5 - i * 0.55, '#c9c5ba')), box(18, 0.5, 1, 0, 12.4, 0.6, cream)], at(0, 0.1), along));
  group.add(put([gable(44, 20, 9, 23, '#9b5f45')], at(-2.6, -24), [0.158, -0.988]));
  return { object: group, of: ['way/29902626'] };
}

/** A tiled roof whose corners sweep upwards. */
function sweep(w: number, d: number, h: number, x: number, y: number, z: number): Geo[] {
  const g = new THREE.BoxGeometry(w, 0.25, d, 20, 1, 8);
  const p = g.getAttribute('position');
  for (let i = 0; i < p.count; i++) {
    const [px, py, pz] = [p.getX(i), p.getY(i), p.getZ(i)];
    const [a, b] = [Math.min(1, Math.abs(px) / (w / 2)), Math.min(1, Math.abs(pz) / (d / 2))];
    p.setXYZ(i, px * (1 - (1 - b) * 0.12), py + h * (1 - b) ** 0.75 + h * 0.75 * a ** 5 * b, pz);
  }
  g.computeVertexNormals();
  const tiles = Array.from({ length: Math.floor(w / 0.42) }, (_, i) => {
    const px = -w / 2 + 0.3 + i * 0.42;
    return [1, -1].map((s) => piece(new THREE.CylinderGeometry(0.09, 0.09, Math.hypot(d / 2, h), 6).rotateX(s * Math.atan2(d / 2, -h)).translate(px * 0.95, h * 0.55, (s * d) / 4), { color: '#2f7a55', shine: 0.5 }));
  }).flat();
  return [piece(g, { color: '#2b6b4c', shine: 0.35 }), ...tiles, box(w * 0.86, 0.4, 0.4, 0, h + 0.15, 0, '#c9a13a', 0.5)].map((q) => q.translate(x, y, z));
}
function dragonGate({ put }: Tools): Made {
  const g: Geo[] = [];
  for (const [x, w] of [[-6.6, 1.1], [-3.1, 1.3], [3.1, 1.3], [6.6, 1.1]]) g.push(box(w, 6.2, 1.5, x, 3.1, 0, '#c4beb0'), box(w + 0.4, 1, 1.9, x, 0.5, 0, '#a9a396'));
  g.push(box(6.4, 1.5, 1, 0, 6.6, 0, '#2f6f58'), box(4.4, 0.9, 1.08, 0, 6.6, 0, '#a8322a'), box(4.4, 1.1, 0.9, -4.9, 5, 0, '#2f6f58'), box(4.4, 1.1, 0.9, 4.9, 5, 0, '#2f6f58'));
  g.push(...sweep(8.6, 3.4, 1.4, 0, 7.6, 0), ...sweep(5.6, 2.8, 1.1, -5.6, 5.8, 0), ...sweep(5.6, 2.8, 1.1, 5.6, 5.8, 0));
  for (const s of [1, -1]) {
    // Two gold dragons after a pearl.
    const path = new THREE.CatmullRomCurve3([0.5, 1.1, 1.8, 2.6, 3.3, 3.9].map((x, i) => new THREE.Vector3(s * x, 9.45 + (i % 2 ? 0.45 : 0) + i * 0.03, 0)));
    g.push(piece(new THREE.TubeGeometry(path, 24, 0.17, 7), { color: '#d2a437', shine: 0.7 }), piece(new THREE.SphereGeometry(0.3, 10, 8).scale(1.3, 1, 1).translate(s * 0.5, 9.6, 0), { color: '#d2a437', shine: 0.7 }));
    // And the stone lions at the foot.
    g.push(box(1, 1.1, 1.3, s * 4.8, 0.55, -1.8, '#a9a396'), piece(new THREE.SphereGeometry(0.5, 12, 10).scale(0.9, 1.2, 1.1).translate(s * 4.8, 1.6, -1.8), { color: '#b9b3a4' }), piece(new THREE.SphereGeometry(0.38, 12, 10).translate(s * 4.8, 2.35, -2.1), { color: '#b9b3a4' }));
  }
  g.push(piece(new THREE.SphereGeometry(0.24, 12, 10).translate(0, 9.7, 0), { color: '#e8482e', shine: 0.8, glow: '#ff5a30' }));
  return { object: put(g, [-714.6, -326], [0.994, 0.11]) };
}
/** Red lanterns strung over Grant Avenue through Chinatown. */
function lanterns({ features, site }: Tools): Made {
  const street = features.roads.filter((r) => r.name === 'Grant Avenue' && r.kind !== 'path');
  const spots: Spot[] = [];
  for (const r of street) {
    for (let i = 1; i < r.points.length; i++) {
      const [a, b] = [r.points[i - 1], r.points[i]];
      const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
      for (let d = 7; d < len; d += 15) {
        const [e, n] = [a[0] + ((b[0] - a[0]) * d) / len, a[1] + ((b[1] - a[1]) * d) / len];
        if (n > -300 && n < 440) spots.push({ east: e, north: n, up: site.ground(e, n), turn: Math.atan2(b[1] - a[1], b[0] - a[0]) });
      }
    }
  }
  const parts: Geo[] = [];
  const sag = (z: number) => 6.6 + (z / 7) ** 2 * 1.5;
  for (let z = -7; z < 7; z += 1) parts.push(piece(new THREE.CylinderGeometry(0.015, 0.015, Math.hypot(1, sag(z + 1) - sag(z)), 4).rotateX(PI / 2 - Math.atan2(sag(z + 1) - sag(z), 1)).translate(0, (sag(z) + sag(z + 1)) / 2, z + 0.5), { color: '#1c1c1c' }));
  for (const z of [-4.8, -2.4, 0, 2.4, 4.8]) {
    const y = sag(z) - 0.55;
    parts.push(piece(new THREE.SphereGeometry(0.42, 14, 10).scale(1, 0.82, 1).translate(0, y, z), { color: '#c8241c', shine: 0.2, glow: '#ff3a18' }), drum(0.2, 0.2, 0.09, 0, y + 0.35, z, '#d2a437', 10, 0.5), drum(0.2, 0.2, 0.09, 0, y - 0.35, z, '#d2a437', 10, 0.5), drum(0.05, 0.02, 0.35, 0, y - 0.55, z, '#d2a437', 6));
  }
  const pool = new Scatter(spots, [{ geometry: merge(parts), material: stone(site.night) }], { range: 260, max: 70 });
  return { object: pool.object, update: (now) => pool.update(now) };
}

function unionSquare({ put }: Tools): Made {
  const granite = '#b9b5ab';
  const g: Geo[] = [box(6.5, 0.5, 6.5, 0, 0.25, 0, granite), box(5.2, 0.5, 5.2, 0, 0.75, 0, granite), box(3.4, 5, 3.4, 0, 3.5, 0, granite), ...collar(1.8, 6, granite, 0.6), drum(1.1, 0.92, 17, 0, 15.3, 0, granite, 28), drum(1, 1.45, 1.3, 0, 24.4, 0, granite, 16), box(2.9, 0.5, 2.9, 0, 25.3, 0, granite)];
  const bronze = '#4d6b5c';
  // Victory, on one foot, with a wreath and a trident.
  g.push(piece(new THREE.SphereGeometry(0.5, 14, 10).translate(0, 25.9, 0), { color: bronze, shine: 0.4 }), piece(new THREE.ConeGeometry(0.62, 2.3, 14).translate(0, 27.3, 0), { color: bronze, shine: 0.4 }), piece(new THREE.CapsuleGeometry(0.28, 0.7, 4, 12).translate(0, 28.3, 0), { color: bronze, shine: 0.4 }), piece(new THREE.SphereGeometry(0.19, 12, 10).translate(0, 29.1, 0), { color: bronze, shine: 0.4 }), piece(new THREE.CapsuleGeometry(0.08, 1, 3, 8).rotateZ(-0.7).translate(0.55, 29, 0), { color: bronze, shine: 0.4 }), piece(new THREE.TorusGeometry(0.26, 0.06, 6, 16).translate(0.98, 29.55, 0), { color: bronze, shine: 0.4 }), drum(0.04, 0.04, 3.2, -0.6, 28.4, 0, bronze, 6, 0.4));
  const group = new THREE.Group();
  group.add(put(g, [-880.5, -629], [0.988, 0.153]));
  // Painted hearts, one near each corner.
  const heart = new THREE.Shape();
  heart.moveTo(0, 0).bezierCurveTo(-0.35, 0.45, -1.15, 0.85, -1.15, 1.45).bezierCurveTo(-1.15, 2.15, -0.25, 2.3, 0, 1.7).bezierCurveTo(0.25, 2.3, 1.15, 2.15, 1.15, 1.45).bezierCurveTo(1.15, 0.85, 0.35, 0.45, 0, 0);
  [['#d6336c', -28, 24], ['#2b8a9e', 28, 24], ['#e0a52a', 28, -24], ['#5b4fb0', -28, -24]].forEach(([color, x, y]) => {
    const [e, n] = [-880.5 + 0.988 * (x as number) - 0.153 * (y as number), -629 + 0.153 * (x as number) + 0.988 * (y as number)];
    group.add(put([box(1.6, 0.6, 1.2, 0, 0.3, 0, '#8f8b82'), piece(new THREE.ExtrudeGeometry(heart, { depth: 0.35, bevelSize: 0.22, bevelThickness: 0.22, bevelSegments: 4, curveSegments: 14 }).translate(0, 0.75, -0.17), { color: color as string, shine: 0.7 })], [e, n], [0.988, 0.153]));
  });
  return { object: group };
}

/** The ship's wheel that welcomes people to the Wharf. */
function wharfSign({ put, site }: Tools): Made {
  const g: Geo[] = [drum(0.28, 0.24, 7, 0, 3.5, 0, '#5d3a22', 14), drum(0.7, 0.6, 0.8, 0, 0.4, 0, '#8f8b82', 16)];
  g.push(piece(new THREE.TorusGeometry(2.3, 0.2, 10, 48).translate(0, 8.6, 0), { color: '#7a4a28' }), piece(new THREE.TorusGeometry(1.7, 0.09, 8, 48).translate(0, 8.6, 0), { color: '#c79a3b', shine: 0.5 }));
  for (let i = 0; i < 8; i++) g.push(piece(new THREE.CylinderGeometry(0.09, 0.09, 6, 8).rotateZ((i / 8) * PI).translate(0, 8.6, 0), { color: '#7a4a28' }));
  g.push(piece(new THREE.CylinderGeometry(1.35, 1.35, 0.3, 32).rotateX(PI / 2).translate(0, 8.6, 0), { color: '#f4f1e8' }));
  // The crab.
  for (const s of [0.18, -0.18]) {
    g.push(piece(new THREE.SphereGeometry(0.62, 16, 10).scale(1.25, 0.75, 0.25).translate(0, 8.6, s), { color: '#d8442a', shine: 0.4, glow: '#8a2414' }));
    for (const k of [1, -1]) {
      g.push(piece(new THREE.SphereGeometry(0.2, 10, 8).scale(1, 1.3, 0.5).translate(k * 0.75, 9.2, s), { color: '#d8442a', shine: 0.4 }));
      for (let i = 0; i < 3; i++) g.push(piece(new THREE.CapsuleGeometry(0.05, 0.5, 2, 6).rotateZ(k * (1.1 + i * 0.4)).translate(k * 0.85, 8.6 - i * 0.2, s), { color: '#d8442a' }));
    }
  }
  const object = put(g, [-1619, 1602], [0.988, 0.153]);
  for (const s of [1, -1]) {
    const text = letters('FISHERMAN’S WHARF', 5.6, 0.62, site.night, '#c0392b', '#ff5030');
    text.position.set(0, 5.7, s * 0.3);
    text.rotation.y = s > 0 ? 0 : PI;
    object.add(text);
  }
  return { object };
}

function hillstoneRestaurant({ put, site, stone }: Tools): Made {
  const { object, update } = hillstone(stone, site.night);
  return { object: put(object, ORIGIN, ALONG), instead: [HILLSTONE], update };
}

const PLACES: Record<string, ((t: Tools) => Made)[]> = {
  'downtown-san-francisco': [ferryBuilding, transamerica, salesforceTower, coitTower, graceCathedral, peterAndPaul, dragonGate, lanterns, unionSquare, wharfSign, hillstoneRestaurant, ({ put, stone }) => ({ object: put(hillstonePatios(stone), ORIGIN, ALONG), instead: SAILS })],
};

/** Buildings and monuments made by hand, because the map alone can't describe them. */
export class Landmarks implements Layer {
  object = new THREE.Group();
  private made: Made[] = [];

  constructor(place: Place, features: Features, site: Site, facade: FacadeUniforms) {
    const { id, radius } = place;
    const material = stone(site.night);
    const put: Tools['put'] = (g, [e, n], [x, y], up = 0) => {
      let o: THREE.Object3D;
      if (Array.isArray(g)) {
        const m = new THREE.Mesh(merge(g), material);
        m.castShadow = m.receiveShadow = true;
        o = m;
      } else o = g;
      // Not a number means it's already inside something that's been placed.
      if (Number.isNaN(up)) return o;
      o.position.set(e, site.ground(e, n) + up, -n);
      o.rotation.y = Math.atan2(y, x);
      return o;
    };
    for (const make of [...(PLACES[id] ?? []), ...sightsIn(place)]) {
      try {
        const m = make({ site, stone: material, facade, features, put });
        // Some stand just beyond what's been built so far, and wait until the place grows.
        if (Math.hypot(m.object.position.x, m.object.position.z) > radius) continue;
        this.made.push(m);
        this.object.add(m.object);
      } catch (e) {
        console.warn('A landmark couldn’t be built.', e);
      }
    }
  }
  /** Buildings on the map that shouldn't be drawn. */
  get instead(): string[] {
    return this.made.flatMap((m) => m.instead ?? []);
  }
  /** The buildings on the map that a piece of a landmark belongs to. */
  whose(piece: THREE.Object3D): string[] {
    for (const m of this.made) {
      for (let o: THREE.Object3D | null = piece; o; o = o.parent) if (o === m.object) return [...(m.instead ?? []), ...(m.of ?? [])];
    }
    return [];
  }
  /** Hides whatever stands around these buildings, or shows everything again. */
  open(ids: string[]) {
    for (const m of this.made) m.object.visible = ![...(m.instead ?? []), ...(m.of ?? [])].some((i) => ids.includes(i));
  }
  update(now: Moment) {
    for (const m of this.made) m.update?.(now);
  }
}
