import * as THREE from 'three';
import type { Point } from '../geo/types.ts';
import { piece } from '../scene/shapes.ts';
import { box, cornice, drum, type Geo, gable, letters, type Made, type Tools } from './landmarks.ts';
import type { Sight } from './sights.ts';
import { arch, balusters, buildingOf, chance, every, flag, mass, middle, pane, pillar, sides } from './walls.ts';

/** The head of the Presidio's old parade ground: the Officers' Club, the Chapel of Our Lady, and the Inn. */
const PI = Math.PI;
const SF = 'San Francisco';
const GATE: [number, number] = [37.8062, -122.4726];
const TILE = '#a9573b';

/** Clay barrel tiles down a slope: a slab with ridges, hung from its top edge. */
function tiles(length: number, deep: number, pitch: number, y: number, z: number, color = TILE): Geo[] {
  const place = (g: THREE.BufferGeometry) => g.translate(0, 0, deep / 2).rotateX(pitch).translate(0, y, z);
  return [piece(place(new THREE.BoxGeometry(length, 0.18, deep)), { color }), ...every(length, 0.62, 0).map((x) => piece(place(new THREE.CylinderGeometry(0.13, 0.13, deep, 5).rotateX(PI / 2).translate(x, 0.1, 0)), { color: chance(x * 3.1) > 0.5 ? color : '#b8684a' }))];
}

/** The Officers' Club: adobe walls from the Spanish fort of the 1790s, inside a white Mission front with a tiled porch. */
function officersClub({ put, features, site }: Tools): Made {
  const b = buildingOf(features, 'way/32775201');
  if (!b) throw new Error('The Officers’ Club isn’t here.');
  const [white, adobe, wood] = ['#efe9db', '#d9c7a4', '#5b3d28'];
  const ring = b.rings[0];
  const mid = middle(ring);
  const base = site.ground(...mid);
  const group = new THREE.Group();
  const g: Geo[] = [mass([ring], mid, -6, 5.2, white), mass([ring], mid, 5.2, 5.5, '#8d8478', -0.6)];
  g.push(...sides(ring, mid, (len, i, at, out) => {
    const low = site.ground(...at) - base;
    const w: Geo[] = [];
    // A band of tiled roof round every side, sloping out over the walls.
    w.push(...tiles(len + 0.9, 3.1, 0.44, 6.5, -2.1), piece(new THREE.BoxGeometry(len, 0.24, 0.5).translate(0, 6.6, -2.1), { color: '#8f4a32' }));
    const front = out[0] * 0.466 + out[1] * 0.885 > 0.9 && len > 40;
    if (!front) {
      if (len > 3) for (const x of every(len, 4.2, 1)) w.push(...pane(1.3, 1.7, x, low + 1.4, 0, wood, i * 17 + x), box(1.7, 0.2, 0.34, x, low + 3.35, 0.1, wood));
      return w;
    }
    // The porch along the parade: square white piers, dark beams, and a stretch of the old adobe laid bare.
    const deep = 3.6;
    w.push(box(len, 0.3, deep + 0.6, 0, low + 0.1, deep / 2, '#a9674c'), ...tiles(len + 0.6, 4.4, 0.27, 5.15, 0));
    for (const x of every(len, 4.4, 0.4)) w.push(box(0.7, 3.4, 0.7, x, low + 1.9, deep, white), box(0.95, 0.3, 0.95, x, low + 0.4, deep, white), box(0.95, 0.2, 0.95, x, low + 3.5, deep, white), box(0.2, 0.26, deep, x, low + 3.75, deep / 2, wood));
    w.push(box(len, 0.34, 0.4, 0, low + 3.8, deep, wood), box(9, 2.6, 0.1, -len / 4, low + 1.7, 0.05, adobe));
    for (const x of every(len, 4.4, 2.4)) {
      if (Math.abs(x) < 3.4 || Math.abs(x + len / 4) < 4.4) continue;
      w.push(...pane(1.5, 1.9, x, low + 1.2, 0.02, wood, i * 7 + x));
    }
    // The way in, under a curved Mission gable with a bell.
    const s = new THREE.Shape();
    s.moveTo(-5.2, 0).lineTo(5.2, 0).lineTo(5.2, 5.6).quadraticCurveTo(4.6, 7, 3.4, 7).quadraticCurveTo(3, 8.8, 1.6, 9).quadraticCurveTo(0.9, 9.9, 0, 9.9).quadraticCurveTo(-0.9, 9.9, -1.6, 9).quadraticCurveTo(-3, 8.8, -3.4, 7).quadraticCurveTo(-4.6, 7, -5.2, 5.6).lineTo(-5.2, 0);
    const door = new THREE.Path();
    door.moveTo(-1.8, 0.2).lineTo(1.8, 0.2).lineTo(1.8, 2.6).absarc(0, 2.6, 1.8, 0, PI, false).lineTo(-1.8, 0.2);
    s.holes.push(door);
    const bell = new THREE.Path();
    bell.moveTo(-0.6, 7.1).lineTo(0.6, 7.1).lineTo(0.6, 7.9).absarc(0, 7.9, 0.6, 0, PI, false).lineTo(-0.6, 7.1);
    s.holes.push(bell);
    w.push(piece(new THREE.ExtrudeGeometry(s, { depth: 0.8, bevelEnabled: false, curveSegments: 10 }).translate(0, low, deep + 0.3), { color: white }), piece(new THREE.CylinderGeometry(0.16, 0.42, 0.62, 12).translate(0, low + 7.6, deep + 0.7), { color: '#7d6a34', shine: 0.6 }), box(1.3, 0.08, 0.08, 0, low + 7.95, deep + 0.7, wood));
    w.push(...arch(3, 3.9, 0, low + 0.2, 0.06, '#4a2d1e', wood, '#d8a050'), ...[0, 1, 2].map((k) => box(6.4 - k * 0.7, 0.16, 2 - k * 0.5, 0, low + 0.08 + k * 0.12, deep + 1.8 - k * 0.25, '#b7ab98')));
    const name = letters('PRESIDIO OFFICERS’ CLUB', 6.6, 0.46, site.night, '#4a2d1e', '#ffdf9a');
    name.position.set(at[0] + out[0] * (deep + 1.16), base + low + 5.4, -at[1] - out[1] * (deep + 1.16));
    name.rotation.y = Math.atan2(out[0], -out[1]);
    group.add(name);
    return w;
  }));
  // The two old wings show their own long roofs behind.
  g.push(...[[1200, -956, 40, 9, 0.885, -0.466], [1183, -984, 26, 9, 0.885, -0.466]].map(([e, n, l, wide, x, y]) => gable(l, wide, 2.4, 5.6, TILE).rotateY(Math.atan2(y, x)).translate(e - mid[0], 0, mid[1] - n)));
  group.add(put(g, mid, [1, 0]));
  // Bronze Spanish guns by the door, two of the oldest in the country, and the colours.
  const along: Point = [0.885, -0.466];
  const face: Point = [0.466, 0.885];
  const spot = (x: number, out: number): Point => [1202.2 + along[0] * x + face[0] * out, -949.4 + along[1] * x + face[1] * out];
  for (const x of [-5.4, 5.4]) group.add(put([box(0.9, 0.6, 1.9, 0, 0.3, 0, '#8f8b82'), piece(new THREE.CylinderGeometry(0.17, 0.27, 2.7, 14).rotateX(PI / 2 - 0.1).translate(0, 0.98, 0.25), { color: '#4f6e58', shine: 0.5 }), piece(new THREE.SphereGeometry(0.14, 8, 6).translate(0, 0.86, -1.22), { color: '#4f6e58', shine: 0.5 }), ...[-0.32, 0.32].map((s) => box(0.12, 0.5, 1.3, s, 0.72, 0, wood))], spot(x, 7), along));
  group.add(put(flag(17, 0, 0, 0, ['#b22234', '#ffffff', '#b22234', '#ffffff', '#b22234'], 4.2), spot(-16, 10), along), put(flag(13, 0, 0, 0, ['#aa151b', '#f1bf00', '#f1bf00', '#aa151b'], 3), spot(-19, 10), along));
  return { object: group, instead: [b.id] };
}

/** The Chapel of Our Lady, begun in 1873: white boards, pointed windows and a little open belfry. */
function chapel({ put, features, site }: Tools): Made {
  const b = buildingOf(features, 'way/288336453');
  if (!b) throw new Error('The chapel isn’t here.');
  const [white, roof, trim] = ['#f3f1ea', '#5d5f60', '#dcd8cc'];
  // Along the nave from back to front, which looks north-east over Moraga Avenue.
  const front: Point = [0.532, 0.847];
  const along: Point = [front[1], -front[0]];
  const door: Point = [1267.1, -994.4];
  const group = new THREE.Group();
  const g: Geo[] = [];
  const boards = (w: number, h: number, x: number, z: number, y0: number, turn = 0) => Array.from({ length: Math.floor(h / 0.3) }, (_, i) => piece(new THREE.BoxGeometry(w, 0.05, 0.07).rotateY(turn).translate(x, y0 + i * 0.3, z), { color: trim }));
  // Nave, side chapel and porch. The front wall is z = 0 and the nave runs back from it.
  g.push(box(9.4, 6.4, 25, 0, 2.2, -12.5, white), gable(26, 11, 5.4, 5.2, roof).rotateY(PI / 2).translate(0, 0, -12.6), gable(0.4, 9.6, 4.9, 5.2, white).rotateY(PI / 2).translate(0, 0, 0.1));
  g.push(box(8.6, 5, 9.6, -7.4, 1.5, -16, white), gable(9.6, 10.4, 3.6, 4, roof).translate(-8, 0, -16));
  for (const s of [-1, 1]) {
    g.push(...boards(25, 5, s * 4.74, -12.5, 0.3, PI / 2));
    for (let i = 0; i < 6; i++) {
      const hue = ['#3f63c9', '#b8323c', '#2f8f83', '#e0a52a'][i % 4];
      const s2 = new THREE.Shape();
      s2.moveTo(-0.5, 0).lineTo(0.5, 0).lineTo(0.5, 1.9).quadraticCurveTo(0.45, 2.5, 0, 2.9).quadraticCurveTo(-0.45, 2.5, -0.5, 1.9);
      for (const [grow, color, off, glow] of [[1.24, white, 4.79, undefined], [1, hue, 4.83, hue]] as const) g.push(piece(new THREE.ShapeGeometry(s2, 5).scale(grow, grow, 1).rotateY((s * PI) / 2).translate(s * off, 1.4 - (grow - 1) * 1.2, -3 - i * 3.9), { color, shine: glow ? 0.5 : 0, glow }));
      g.push(box(0.6, 3.6, 0.42, s * 4.9, 1.8, -5 - i * 3.9, white));
    }
  }
  g.push(...boards(9.4, 5, 0, 0.05, 0.3));
  for (let i = 0; i < 14; i++) g.push(box(9.2 * (1 - i / 14.6), 0.05, 0.07, 0, 5.4 + i * 0.33, 0.52, trim));
  // The great window, and a porch with a pointed roof.
  g.push(...arch(2.7, 4, 0, 4.6, 0.55, '#3f63c9', white, '#4a6fd0'), box(0.12, 3.6, 0.14, 0, 6.4, 0.64, white), box(2.6, 0.12, 0.14, 0, 6.6, 0.64, white));
  g.push(box(3.8, 0.26, 3, 0, 0.1, 1.6, '#b1aca0'), gable(3, 4.4, 2, 3.1, roof).rotateY(PI / 2).translate(0, 0, 1.6), ...[-1.6, 1.6].map((x) => box(0.24, 3, 0.24, x, 1.6, 2.9, white)), ...arch(1.9, 3, 0, 0.2, 0.16, '#6b3a22', white, '#d8a050'), box(0.07, 2.4, 0.12, 0, 1.4, 0.24, '#3a2418'));
  for (const [y, w] of [[0.1, 3.9]] as const) g.push(...[0, 1].map((k) => box(w - k * 0.5, 0.16, 1, 0, y - 0.05 + k * 0.08, 3.5 - k * 0.3, '#b1aca0')));
  // The belfry over the door.
  g.push(box(2.5, 2.6, 2.5, 0, 10.6, -1.8, white), box(2.9, 0.2, 2.9, 0, 11.9, -1.8, trim), ...[[-1, -1], [1, -1], [-1, 1], [1, 1]].map(([x, z]) => box(0.26, 2.1, 0.26, x * 1.05, 13, -1.8 + z * 1.05, white)), piece(new THREE.CylinderGeometry(0.18, 0.5, 0.7, 12).translate(0, 13.1, -1.8), { color: '#8a7434', shine: 0.6 }), piece(new THREE.ConeGeometry(2.15, 4.4, 4).rotateY(PI / 4).translate(0, 16.2, -1.8), { color: roof }), box(0.12, 1.5, 0.12, 0, 19, -1.8, '#d8b04a', 0.7), box(0.8, 0.12, 0.12, 0, 19.2, -1.8, '#d8b04a', 0.7));
  // Clipped hedges and a white statue on the lawn.
  for (const x of [-4.2, 4.2]) g.push(box(3.4, 0.9, 0.9, x, 0.4, 2, '#3f5f33'));
  group.add(put(g, door, along));
  const words = letters('CHAPEL OF OUR LADY', 3.6, 0.3, site.night, '#33404a', '#ffe9b8');
  const out = 3.16;
  words.position.set(door[0] + front[0] * out, site.ground(...door) + 3.25, -door[1] - front[1] * out);
  words.rotation.y = Math.atan2(front[0], -front[1]);
  group.add(words);
  return { object: group, instead: [b.id] };
}

/** The Inn at the Presidio: Pershing Hall of 1903, brick quarters for bachelor officers, with a white porch and rocking chairs. */
function inn({ put, features, site }: Tools): Made {
  const b = buildingOf(features, 'way/288340256');
  if (!b) throw new Error('The Inn isn’t here.');
  const [brick, white, slate] = ['#9a4e3a', '#f2efe6', '#5a6064'];
  const ring = b.rings[0];
  const mid = middle(ring);
  const base = site.ground(...mid);
  const along: Point = [0.856, -0.517];
  const front: Point = [0.517, 0.856];
  const group = new THREE.Group();
  const g: Geo[] = [mass([ring], mid, -6, 9.6, brick), mass([ring], mid, 9.6, 10.1, white, 0.6), mass([ring], mid, 10.1, 10.6, slate, 0.2)];
  g.push(...sides(ring, mid, (len, i, at) => {
    const low = site.ground(...at) - base;
    const w: Geo[] = [box(len, 1.1, 0.24, 0, low + 0.4, 0.04, '#b9b3a5'), ...cornice(len, 9, 0.12, white, 0.7), box(len, 0.24, 0.16, 0, low + 4.3, 0.04, '#c9bca4')];
    if (len < 2) return w;
    for (const x of every(len, 3, 0.6)) for (const y of [low + 1.6, low + 5.2]) {
      if (y + 2.2 > 9) continue;
      w.push(...pane(1.15, 2, x, y, 0, white, i * 23 + x + y), box(1.6, 0.3, 0.14, x, y + 2.3, 0.05, '#d9d0bc'), box(0.07, 2, 0.1, x, y + 1, 0.06, white));
    }
    return w;
  }));
  // A hipped slate roof over the long front range, with dormers and tall chimneys.
  const turn = Math.atan2(along[1], along[0]);
  const centre: Point = [1298.6, -1010.6];
  const local = (q: Geo) => q.rotateY(turn).translate(centre[0] - mid[0], 0, mid[1] - centre[1]);
  const hip = (l: number, d: number, h: number): THREE.BufferGeometry => {
    const [x, z, r] = [l / 2, d / 2, l / 2 - d / 2];
    const v = [[-x, 0, z], [x, 0, z], [x, 0, -z], [-x, 0, -z], [-r, h, 0], [r, h, 0]];
    const f = [0, 1, 5, 0, 5, 4, 2, 3, 4, 2, 4, 5, 1, 2, 5, 3, 0, 4];
    const o = new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(f.flatMap((k) => v[k]), 3));
    o.computeVertexNormals();
    return o;
  };
  g.push(local(piece(hip(45.6, 17, 4.6).translate(0, 10.4, 0), { color: slate, shine: 0.15 })));
  for (const x of [-13, 0, 13]) for (const s of [1, -1]) g.push(...[box(2.4, 2, 3, x, 11.9, s * 5, white), gable(3.4, 3, 1.1, 12.9, slate).rotateY(PI / 2).translate(x, 0, s * 5), ...pane(1.2, 1.3, 0, 11.3, 1.52, white, x + s).map((q) => q.rotateY(s > 0 ? 0 : PI).translate(x, 0, s * 5))].map(local));
  for (const x of [-15.5, -6.5, 6.5, 15.5]) g.push(local(box(1.5, 5.6, 0.9, x, 13.6, 2.4 * Math.sign(x), brick)), local(box(1.8, 0.3, 1.2, x, 16.4, 2.4 * Math.sign(x), '#c9bca4')));
  // The porch: two floors of white columns looking down the parade ground.
  const at: Point = [1302.7, -1003.8];
  const low = 0;
  const porch: Geo[] = [box(25, 0.5, 4.2, 0, low + 0.35, 1.9, '#8a8f8c'), box(25.6, 0.36, 4.6, 0, low + 4.3, 1.9, white), box(25.6, 0.42, 4.6, 0, low + 8, 1.9, white), box(25, 0.12, 4, 0, low + 4.08, 1.9, '#cfe0e2')];
  for (const x of every(25, 4, 0.2)) porch.push(...pillar(3.6, 0.2, x, low + 0.6, 3.8, white), ...pillar(3.4, 0.17, x, low + 4.5, 3.8, white));
  porch.push(...balusters(25, low + 4.5, 3.8, white), ...balusters(25, low + 8.2, 3.8, white), ...[0, 1, 2, 3].map((k) => box(4.6, 0.16, 0.4, 0, low + 0.12 + k * 0.15, 5.4 - k * 0.36, '#b9b3a5')), ...arch(1.8, 2.9, 0, low + 0.6, 0.12, '#33404a', white, '#e0b060'));
  // Rocking chairs in a row.
  for (const x of [-10, -7.4, -4.8, 4.8, 7.4, 10]) porch.push(box(0.62, 0.07, 0.6, x, low + 1.06, 2.3, '#f4f2ea'), box(0.62, 0.8, 0.07, x, low + 1.5, 2, '#f4f2ea'), ...[-0.3, 0.3].flatMap((s) => [box(0.05, 0.5, 0.05, x + s, low + 0.86, 2.55, '#f4f2ea'), box(0.06, 0.06, 0.95, x + s, low + 0.66, 2.3, '#f4f2ea'), box(0.07, 0.05, 0.6, x + s, low + 1.36, 2.35, '#f4f2ea')]));
  for (const x of [-6, 6]) porch.push(piece(new THREE.SphereGeometry(0.17, 10, 8).translate(x, low + 3.6, 2), { color: '#fff1d0', glow: '#ffd890' }));
  group.add(put(g, mid, [1, 0]), put(porch, at, along));
  const name = letters('INN AT THE PRESIDIO', 6, 0.42, site.night, '#2c3a34', '#ffe3ac');
  name.position.set(at[0] + front[0] * 4.3, site.ground(...at) + 4.32, -at[1] - front[1] * 4.3);
  name.rotation.y = Math.atan2(front[0], -front[1]);
  group.add(name);
  // The fire pit out the back, ringed with chairs.
  const pit: Point = [1310, -1027];
  group.add(put([drum(1.1, 1.1, 0.55, 0, 0.27, 0, '#8f8b82', 16), drum(0.8, 0.8, 0.1, 0, 0.56, 0, '#2b2523', 14), ...[0, 1, 2, 3].map((k) => piece(new THREE.ConeGeometry(0.24, 0.8, 6).translate(Math.cos(k * 1.6) * 0.3, 0.9, Math.sin(k * 1.6) * 0.3), { color: '#f0913a', glow: '#ff9a3c' })), ...Array.from({ length: 6 }, (_, k) => [box(0.7, 0.12, 0.7, 0, 0.42, 2.5, '#7a5a3c'), box(0.7, 0.8, 0.1, 0, 0.8, 2.86, '#7a5a3c')].map((q) => q.rotateY((k / 6) * PI * 2))).flat()], pit, along));
  return { object: group, instead: [b.id] };
}

export const PRESIDIO: Sight[] = [
  { city: SF, from: GATE, at: [1189, -970], size: 55, make: officersClub },
  { city: SF, from: GATE, at: [1259, -1004], size: 25, make: chapel },
  { city: SF, from: GATE, at: [1300, -1016], size: 35, make: inn },
];
