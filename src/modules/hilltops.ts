import * as THREE from 'three';
import type { Point } from '../geo/types.ts';
import { piece } from '../scene/shapes.ts';
import { inBlocks } from './fronts.ts';
import { box, drum, type Geo, type Made, type Tools } from './landmarks.ts';
import type { Sight } from './sights.ts';
import { chance, middle } from './walls.ts';

/** Steps, courts and playgrounds that follow the hills they're on, and the two hilltop parks of Pacific Heights. */
const PI = Math.PI;
const SF = 'San Francisco';
const MARINA: [number, number] = [37.7963, -122.4339];
type Ground = Pick<Tools['site'], 'ground'>;

/** Sets pieces beside a line: `d` metres along it, `off` metres to its left and `up` from the ground, tipped to match the slope if asked. */
export function beside(site: Ground, a: Point, b: Point) {
  const length = Math.hypot(b[0] - a[0], b[1] - a[1]);
  const [x, y] = [(b[0] - a[0]) / length, (b[1] - a[1]) / length];
  const at = (d: number, off: number): Point => [a[0] + x * d - y * off, a[1] + y * d + x * off];
  const lay = (g: Geo, d: number, off: number, up: number, tip = 0): Geo => {
    const [e, n] = at(d, off);
    if (tip) g.rotateZ(Math.atan2(site.ground(...at(d + tip / 2, off)) - site.ground(...at(d - tip / 2, off)), tip));
    return g.rotateY(Math.atan2(y, x)).translate(e, site.ground(e, n) + up, -n);
  };
  return { length, at, lay };
}
/** A flight of stone steps from one spot to another. */
export function flight(site: Ground, a: Point, b: Point, wide: number, colors: [string, string] = ['#c9c3b4', '#beb8a8']): Geo[] {
  const { length, lay } = beside(site, a, b);
  return Array.from({ length: Math.floor(length / 0.42) }, (_, i) => lay(box(0.44, 0.5, wide, 0, 0, 0, colors[i % 2]), i * 0.42 + 0.21, 0, 0));
}

/** A patch of ground in one colour, following every rise and dip. Its corners go round in order. */
function patch(site: Ground, [a, b, c, d]: Point[], up: number, color: string): Geo {
  const [m, n] = [Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / 1.5)), Math.max(1, Math.ceil(Math.hypot(d[0] - a[0], d[1] - a[1]) / 1.5))];
  const spot = (i: number, j: number): [number, number, number] => {
    const [u, v] = [i / m, j / n];
    const mix = (k: 0 | 1) => (a[k] * (1 - u) + b[k] * u) * (1 - v) + (d[k] * (1 - u) + c[k] * u) * v;
    const [e, q] = [mix(0), mix(1)];
    return [e, site.ground(e, q) + up, -q];
  };
  const pos: number[] = [];
  const turned = (b[0] - a[0]) * (d[1] - a[1]) - (b[1] - a[1]) * (d[0] - a[0]) < 0;
  for (let i = 0; i < m; i++) for (let j = 0; j < n; j++) {
    const q = [spot(i, j), spot(i + 1, j), spot(i + 1, j + 1), spot(i, j + 1)];
    for (const k of turned ? [0, 2, 1, 0, 3, 2] : [0, 1, 2, 0, 2, 3]) pos.push(...q[k]);
  }
  const g = new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.computeVertexNormals();
  return piece(g, { color });
}

/** The same for any outline: cut into triangles, then halved until each is small enough to follow the hill. */
function spread(site: Ground, ring: Point[], up: number, color: string): Geo {
  const flat = ring.map(([e, n]) => new THREE.Vector2(e, n));
  const pos: number[] = [];
  const add = (a: Point, b: Point, c: Point) => {
    const far = (p: Point, q: Point) => Math.hypot(p[0] - q[0], p[1] - q[1]);
    const [ab, bc, ca] = [far(a, b), far(b, c), far(c, a)];
    const most = Math.max(ab, bc, ca);
    if (most > 2) {
      const [p, q, r] = most === ab ? [a, b, c] : most === bc ? [b, c, a] : [c, a, b];
      const m: Point = [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2];
      add(p, m, r);
      add(m, q, r);
      return;
    }
    const left = (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]) > 0;
    for (const [e, n] of left ? [a, b, c] : [a, c, b]) pos.push(e, site.ground(e, n) + up, -n);
  };
  for (const [a, b, c] of THREE.ShapeUtils.triangulateShape(flat, [])) add(ring[a], ring[b], ring[c]);
  const g = new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.computeVertexNormals();
  return piece(g, { color });
}

/** A tennis court: painted lines, a net, and a tall wire fence. */
export function court(site: Ground, ring: Point[], floor = '#3d7a5c', play = '#356c94'): Geo[] {
  const long = (i: number) => Math.hypot(ring[(i + 1) % 4][0] - ring[i][0], ring[(i + 1) % 4][1] - ring[i][1]);
  const [a, b, , d] = long(0) > long(1) ? ring : [ring[1], ring[2], ring[3], ring[0]];
  const [l, w] = [Math.hypot(b[0] - a[0], b[1] - a[1]), Math.hypot(d[0] - a[0], d[1] - a[1])];
  const spot = (x: number, y: number): Point => [a[0] + ((b[0] - a[0]) * x) / l + ((d[0] - a[0]) * y) / w, a[1] + ((b[1] - a[1]) * x) / l + ((d[1] - a[1]) * y) / w];
  const area = (x0: number, y0: number, x1: number, y1: number, up: number, color: string) => patch(site, [spot(x0, y0), spot(x1, y0), spot(x1, y1), spot(x0, y1)], up, color);
  const line = (x0: number, y0: number, x1: number, y1: number) => area(x0 - 0.04, y0 - 0.04, x1 + 0.04, y1 + 0.04, 0.2, '#f4f4ee');
  const [e, s] = [2.4, 1.37];
  const g = [area(-e, -e, l + e, w + e, 0.14, floor), area(0, 0, l, w, 0.17, play)];
  for (const y of [0, s, w - s, w]) g.push(line(0, y, l, y));
  for (const x of [0, l]) g.push(line(x, 0, x, w));
  for (const x of [l / 2 - 6.4, l / 2 + 6.4]) g.push(line(x, s, x, w - s));
  g.push(line(l / 2 - 6.4, w / 2, l / 2 + 6.4, w / 2));
  const net = beside(site, spot(l / 2, -0.9), spot(l / 2, w + 0.9));
  g.push(net.lay(box(net.length, 0.8, 0.03, 0, 0, 0, '#2c3134'), net.length / 2, 0, 0.6, net.length), net.lay(box(net.length, 0.07, 0.05, 0, 0, 0, '#f4f4ee'), net.length / 2, 0, 1.03, net.length));
  for (const x of [0, net.length]) g.push(net.lay(drum(0.05, 0.05, 1.1, 0, 0, 0, '#2f4a3c', 8), x, 0, 0.6));
  const posts: [Point, Point][] = [[spot(-e, -e), spot(l + e, -e)], [spot(l + e, -e), spot(l + e, w + e)], [spot(l + e, w + e), spot(-e, w + e)], [spot(-e, w + e), spot(-e, -e)]];
  posts.forEach(([from, to], k) => {
    const f = beside(site, from, to);
    const n = Math.round(f.length / 3);
    const each = f.length / n;
    for (let i = 0; i < n; i++) {
      g.push(f.lay(drum(0.035, 0.035, 3.2, 0, 0, 0, '#3b4a42', 6), i * each, 0, 1.6));
      // A way in.
      if (k === 1 && i === 1) continue;
      for (const y of [0.25, 1.7, 3.15]) g.push(f.lay(box(each, 0.045, 0.045, 0, 0, 0, '#3b4a42'), (i + 0.5) * each, 0, y, each));
      for (let j = 1; j < 7; j++) g.push(f.lay(box(0.012, 2.9, 0.012, 0, 0, 0, '#5c6a62'), (i + j / 7) * each, 0, 1.7));
    }
  });
  return g;
}

/** Soft ground with a climbing tower, a slide, swings and a dome to scramble over. */
export function playground(site: Ground, ring: Point[], colors: [ground: string, frame: string, roof: string]): Geo[] {
  const mid = middle(ring);
  const [soft, frame, roof] = colors;
  const g: Geo[] = [spread(site, ring, 0.15, soft)];
  ring.forEach((p, i) => {
    const q = ring[(i + 1) % ring.length];
    const edge = beside(site, p, q);
    if (edge.length > 0.1) g.push(edge.lay(box(edge.length + 0.1, 0.34, 0.24, 0, 0, 0, '#a39a88'), edge.length / 2, 0, 0.16, edge.length));
  });
  const reach = Math.min(...ring.map((p) => Math.hypot(p[0] - mid[0], p[1] - mid[1])));
  const set = (parts: Geo[], x: number, y: number, turn: number) => {
    const [e, n] = [mid[0] + x * reach, mid[1] + y * reach];
    g.push(...parts.map((q) => q.rotateY(turn).translate(e, site.ground(e, n) + 0.12, -n)));
  };
  const post = (x: number, z: number, h: number, color = frame) => drum(0.07, 0.07, h, x, h / 2, z, color, 8, 0.4);
  // Two towers joined by a bridge, with a slide from each.
  const towers: Geo[] = [];
  for (const [x, high] of [[-2.1, 1.7], [2.1, 1.3]]) {
    for (const s of [-0.75, 0.75]) for (const z of [-0.75, 0.75]) towers.push(post(x + s, z, high + 2));
    towers.push(box(1.6, 0.1, 1.6, x, high, 0, '#8c6b45'), piece(new THREE.ConeGeometry(1.4, 0.95, 4).rotateY(PI / 4).translate(x, high + 2.4, 0), { color: roof }));
    const slide = Math.hypot(high, 2.6);
    towers.push(piece(new THREE.BoxGeometry(0.62, 0.05, slide).rotateX(Math.atan2(high, 2.6)).translate(x, high / 2 + 0.05, 2.05), { color: '#e9b531', shine: 0.6 }));
    for (const s of [-0.32, 0.32]) towers.push(piece(new THREE.BoxGeometry(0.05, 0.22, slide).rotateX(Math.atan2(high, 2.6)).translate(x + s, high / 2 + 0.15, 2.05), { color: '#e9b531', shine: 0.6 }));
    for (let i = 0; i < 5; i++) towers.push(box(0.6, 0.05, 0.07, x, 0.25 + i * (high / 5), -0.95, '#d8d5cb'));
  }
  towers.push(box(2.7, 0.08, 0.9, 0, 1.45, 0, '#8c6b45'), ...[-0.45, 0.45].flatMap((z) => [box(2.7, 0.05, 0.05, 0, 2.2, z, frame), box(2.7, 0.05, 0.05, 0, 1.85, z, frame)]));
  set(towers, 0.05, 0.3, 0.3);
  const swings: Geo[] = [box(5.4, 0.1, 0.1, 0, 2.5, 0, frame, 0.4)];
  for (const x of [-2.7, 2.7]) for (const s of [-1, 1]) swings.push(piece(new THREE.CylinderGeometry(0.05, 0.05, 2.7, 8).rotateX(s * 0.36).translate(x, 1.26, s * 0.47), { color: frame }));
  for (const x of [-1.8, -0.6, 0.6, 1.8]) swings.push(box(0.5, 0.05, 0.2, x, 0.55, 0, '#24282a'), ...[-0.22, 0.22].map((s) => box(0.02, 1.95, 0.02, x + s, 1.52, 0, '#9aa1a3')));
  set(swings, -0.35, -0.42, 0.3);
  const dome: Geo[] = [];
  for (let k = 0; k < 6; k++) dome.push(piece(new THREE.TorusGeometry(1.6, 0.035, 5, 16, PI).rotateY((k / 6) * PI), { color: frame, shine: 0.4 }));
  for (const y of [0.6, 1.15]) dome.push(piece(new THREE.TorusGeometry(Math.sqrt(1.6 ** 2 - y ** 2), 0.035, 5, 20).rotateX(PI / 2).translate(0, y, 0), { color: frame, shine: 0.4 }));
  set(dome, 0.5, -0.4, 0);
  return g;
}

/** Alta Plaza: grand stairs up terraces from Clay Street, tennis courts, and a playground on top. */
function altaPlaza({ site, stone, features }: Tools): Made {
  const g: Geo[] = [];
  const stairs: Point[] = [[-318.6, -657], [-320, -646], [-321, -640], [-323, -630], [-324, -623], [-325, -614], [-326, -607], [-327.4, -599.5]];
  for (let i = 1; i < stairs.length; i++) {
    const side = beside(site, stairs[i - 1], stairs[i]);
    if (i % 2) {
      g.push(...flight(site, stairs[i - 1], stairs[i], 7.2, ['#cfc9bb', '#c3bdae']));
      // Sloping side walls, with a globe on a pier at the foot of each.
      for (const s of [-1, 1]) {
        for (let d = 0.5; d < side.length; d++) g.push(side.lay(box(1.03, 1.1, 0.5, 0, 0, 0, '#d8d2c4'), d, s * 3.9, 0.4, 1));
        g.push(side.lay(box(0.95, 1.7, 0.95, 0, 0, 0, '#dcd7ca'), 0, s * 3.9, 0.8), side.lay(piece(new THREE.SphereGeometry(0.36, 12, 8), { color: '#e6e1d5' }), 0, s * 3.9, 1.95));
      }
    } else g.push(patch(site, [side.at(-0.3, -4.2), side.at(side.length + 0.3, -4.2), side.at(side.length + 0.3, 4.2), side.at(-0.3, 4.2)], 0.2, '#c4beb0'));
  }
  // The terraces' retaining walls, broken by the stairs.
  const terraces: [Point, Point][] = [[[-448, -643.5], [-222, -609.5]], [[-433, -625.5], [-241, -595.5]], [[-440, -659.5], [-203, -621.8]]];
  for (const [a, b] of terraces) {
    const w = beside(site, a, b);
    for (let d = 1; d < w.length; d += 2) {
      const [e] = w.at(d, 0);
      if (Math.abs(e + 322) < 6.5) continue;
      g.push(w.lay(box(2.03, 1.1, 0.42, 0, 0, 0, '#bfb8a8'), d, 0, 0.1, 2), w.lay(box(2.03, 0.12, 0.6, 0, 0, 0, '#d5cfc1'), d, 0, 0.7, 2));
    }
  }
  const near = features.areas.filter((x) => x.kind === 'green').map((x) => ({ ring: x.ring, mid: middle(x.ring) })).filter(({ mid: [e, n] }) => e > -480 && e < -185 && n > -675 && n < -460);
  for (const { ring } of near) if (isCourt(ring)) g.push(...court(site, ring));
  const play = near.find(({ ring }) => ring.length === 24);
  if (play) g.push(...playground(site, play.ring, ['#b5694a', '#2f6f8f', '#c23f36']));
  return { object: inBlocks([{ at: [-330, -570], geos: g }], stone) };
}
/** Four corners, 23.8 metres by 11 or so. */
const isCourt = (r: Point[]) => {
  if (r.length !== 4) return false;
  const [a, b] = [0, 1].map((i) => Math.hypot(r[i + 1][0] - r[i][0], r[i + 1][1] - r[i][1])).sort((x, y) => x - y);
  return a > 9 && a < 13 && b > 21 && b < 27;
};

/** Lafayette Park: courts and a big playground under the trees, and beds of flowers at the top of the hill. */
function lafayette({ site, stone, features }: Tools): Made {
  const g: Geo[] = [];
  const near = features.areas.filter((x) => x.kind === 'green').map((x) => ({ ring: x.ring, mid: middle(x.ring) })).filter(({ mid: [e, n] }) => e > 405 && e < 700 && n > -634 && n < -420);
  for (const { ring } of near) if (isCourt(ring)) g.push(...court(site, ring, '#7a4a3c', '#3d7a5c'));
  const play = near.find(({ ring }) => ring.length === 72);
  if (play) g.push(...playground(site, play.ring, ['#c9a873', '#4c6b3a', '#7a4a2c']));
  // Clipped rings of flowers either side of the way in from Washington Street.
  for (const [e, n] of [[527, -462], [557, -455]] as Point[]) {
    for (let i = 0; i < 90; i++) {
      const [a, r] = [i * 2.4, Math.sqrt(i / 90) * 4.2];
      const [x, y] = [e + Math.cos(a) * r, n + Math.sin(a) * r];
      const color = r > 3.6 ? '#3d5f34' : ['#d2566a', '#f0e6d2', '#8a5ab0', '#e8a53a'][Math.floor(r + chance(i)) % 4];
      g.push(piece(new THREE.IcosahedronGeometry(r > 3.6 ? 0.42 : 0.26, r > 3.6 ? 1 : 0).translate(x, site.ground(x, y) + 0.25, -y), { color }));
    }
  }
  return { object: inBlocks([{ at: [550, -520], geos: g }], stone) };
}

const COURTS: [number, number, number][] = [[-306, -580, 9], [-314, -581, 6], [-298, -578, 6], [-278, -530, 8], [-277, -536, 8], [-280, -523, 8], [-272, -565, 8], [-270, -572, 8], [-274, -558, 8]];
const STAIRS: [number, number, number][] = [[-319, -654, 6], [-321, -646, 6], [-322, -638, 6], [-323, -630, 6], [-324, -622, 6], [-325, -614, 6], [-327, -605, 6]];
const LAWNS: [number, number, number][] = [[596, -549, 8], [598, -556, 8], [595, -542, 8], [621, -545, 8], [623, -552, 8], [620, -538, 8]];
export const HILLTOPS: Sight[] = [
  { city: SF, from: MARINA, at: [-330, -570], size: 150, clear: [...COURTS, ...STAIRS, [-342, -585, 12]], bare: [...COURTS, ...STAIRS, [-342, -585, 9]], make: altaPlaza },
  { city: SF, from: MARINA, at: [550, -525], size: 150, clear: [...LAWNS, [537, -557, 24], [527, -462, 7], [557, -455, 7]], bare: [...LAWNS, [537, -557, 22]], make: lafayette },
];
