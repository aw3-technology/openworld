import * as THREE from 'three';
import type { Point } from '../geo/types.ts';
import { slopes, wings } from '../scene/roof.ts';
import { piece } from '../scene/shapes.ts';
import { box, cornice, drum, type Geo, gable, letters, type Made, type Tools } from './landmarks.ts';
import type { Sight } from './sights.ts';
import { arch, balusters, buildingOf, chance, every, mass, middle, pane, pillar, sides } from './walls.ts';

/** The head of the Presidio's old parade ground: the Officers' Club, the Chapel of Our Lady, and the Inn. */
const PI = Math.PI;
const SF = 'San Francisco';
const GATE: [number, number] = [37.8062, -122.4726];
const TILE = '#94593f';

/** Clay barrel tiles down a slope: a slab with ridges, hung from its top edge. */
function tiles(length: number, deep: number, pitch: number, y: number, z: number, color = TILE): Geo[] {
  const place = (g: THREE.BufferGeometry) => g.translate(0, 0, deep / 2).rotateX(pitch).translate(0, y, z);
  return [piece(place(new THREE.BoxGeometry(length, 0.18, deep)), { color }), ...every(length, 0.62, 0).map((x) => piece(place(new THREE.CylinderGeometry(0.13, 0.13, deep, 5, 1, true).rotateX(PI / 2).translate(x, 0.1, 0)), { color: chance(x * 3.1) > 0.5 ? color : '#a5654a' }))];
}
/** A tiled roof over a rectangle, with its ridge along x or along z, and the walls that close its ends. */
function tiled(x0: number, x1: number, z0: number, z1: number, eaves: number, pitch: number, along: 'x' | 'z', wall: string | null, over = 0.6): Geo[] {
  const [cx, cz] = [(x0 + x1) / 2, (z0 + z1) / 2];
  const [l, w] = along === 'x' ? [x1 - x0, z1 - z0] : [z1 - z0, x1 - x0];
  const rise = (w / 2) * Math.tan(pitch);
  const deep = (w / 2 + over) / Math.cos(pitch);
  const g = [...tiles(l + over, deep, pitch, eaves + rise, 0), ...tiles(l + over, deep, pitch, eaves + rise, 0).map((q) => q.rotateY(PI)), piece(new THREE.CylinderGeometry(0.2, 0.2, l + over, 6).rotateZ(PI / 2).translate(0, eaves + rise + 0.1, 0), { color: '#a5654a' })];
  if (wall) g.push(gable(l - 0.1, w, rise, eaves, wall));
  return g.map((q) => (along === 'z' ? q.rotateY(PI / 2) : q).translate(cx, 0, cz));
}

/** Where the club's plan starts: the middle of its front wall. x runs east along Moraga Avenue, and z runs back into the building. */
export const CLUB_FRONT: Point = [1202.15, -949.45];
export const CLUB_ALONG: Point = [0.885, -0.466];
/** The club's roofs, which you also see from the courtyards inside. */
export const clubRoofs = (wall: string | null = null): Geo[] => [
  ...tiled(5.4, 28.3, 0, 9, 3.55, 0.33, 'x', wall), ...tiled(9, 28.3, 9.6, 25, 3.95, 0.3, 'x', wall), ...tiled(-28.3, -5.4, 0, 13, 3.55, 0.3, 'x', wall), ...tiled(-28.3, -12, 13, 18, 3.5, 0.3, 'x', wall),
  ...tiled(-5.5, 5.5, -1.4, 14.6, 5.5, 0.43, 'z', wall),
];
const [WHITE, DARK] = ['#efeae0', '#3b2a20'];

/** The Officers' Club: a tall white gable between low wings of tile, round adobe walls from the Spanish fort. */
function officersClub({ put, features, site }: Tools): Made {
  const b = buildingOf(features, 'way/32775201');
  if (!b) throw new Error('The Officers’ Club isn’t here.');
  const group = new THREE.Group();
  const g: Geo[] = [...clubRoofs(WHITE)];
  const block = (x0: number, x1: number, y0: number, y1: number, z0: number, z1: number, color: string) => box(x1 - x0, y1 - y0, z1 - z0, (x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2, color);
  // The street is on the side of -z, so anything made to face +z turns round.
  const faced = (list: Geo[], x: number, z: number) => list.map((q) => q.rotateY(PI).translate(x, 0, z));
  // Low wings each side, with the porch along the front held up on dark posts.
  g.push(block(5.4, 28.3, -5, 3.5, 0.9, 25, WHITE), block(9, 28.3, 3.4, 3.95, 9.6, 25, WHITE), block(-28.3, -5.4, -5, 3.5, 0.9, 13, WHITE), block(-28.3, -12, -5, 3.4, 13, 18, WHITE));
  // Courtyard walls, then the ranges behind.
  g.push(block(-28.3, -28, -5, 2.4, 18, 25, WHITE), block(-28.3, 18.5, -5, 4.1, 25, 40, WHITE), block(-28.3, 18.5, 4.1, 4.4, 25, 40, '#9a948a'), block(-28.3, -9, -5, 3.6, 40, 47, WHITE), block(-14.2, 18.5, -5, 3.8, 40, 55.9, WHITE), ...tiled(-28.3, -9.5, 40, 47, 3.6, 0.3, 'x', WHITE), ...tiled(-14.2, 18.5, 44, 55.9, 3.8, 0.28, 'x', WHITE));
  for (const [x0, x1] of [[5.6, 28.2], [-28.2, -5.6]]) {
    g.push(block(x0, x1, -5, 0.12, -0.5, 0.9, '#a9674c'), block(x0, x1, 2.9, 3.15, -0.35, -0.1, DARK));
    for (const x of every(x1 - x0, 3, 0.2).map((q) => q + (x0 + x1) / 2)) g.push(box(0.24, 2.9, 0.24, x, 1.5, -0.22, DARK));
    for (const x of every(x1 - x0, 3, 0.2).map((q) => q + (x0 + x1) / 2 + 1.5)) {
      if (x > x1 - 0.8 || Math.abs(x - 8.9) < 1.4 || Math.abs(x + 16.8) < 1.4) continue;
      g.push(...faced(pane(1.1, 1.5, 0, 1.05, 0, DARK, x * 7), x, 0.9));
    }
  }
  // Glazed doors in: the club's own, and the restaurant's.
  for (const x of [8.9, -16.8]) g.push(...faced([box(2.1, 2.7, 0.1, 0, 1.45, 0.04, DARK), ...[-0.5, 0.5].map((s) => box(0.8, 2.1, 0.08, s, 1.4, 0.1, '#46565c', 0.7, '#dca654')), box(0.06, 2.4, 0.14, 0, 1.4, 0.1, DARK)], x, 0.9));
  // The hall's tall gable, with sloping shoulders, a round window and three long ones behind iron.
  const body = new THREE.Shape([[-5.5, -5], [5.5, -5], [5.5, 5.5], [0, 8.02], [-5.5, 5.5]].map(([x, y]) => new THREE.Vector2(x, y)));
  const eye = new THREE.Path().absarc(0, 6.3, 0.45, 0, PI * 2, true);
  body.holes.push(eye);
  g.push(piece(new THREE.ExtrudeGeometry(body, { depth: 0.4, bevelEnabled: false, curveSegments: 16 }).translate(0, 0, -1.6), { color: WHITE }), block(-5.5, 5.5, -5, 5.6, -1.3, 14.6, WHITE));
  g.push(...faced([piece(new THREE.CircleGeometry(0.46, 24).translate(0, 6.3, 0), { color: '#3a4448', shine: 0.6, glow: '#b98a4a' }), piece(new THREE.TorusGeometry(0.47, 0.05, 6, 24).translate(0, 6.3, 0.2), { color: DARK }), box(0.05, 0.9, 0.05, 0, 6.3, 0.1, DARK), box(0.9, 0.05, 0.05, 0, 6.3, 0.1, DARK)], 0, -1.32));
  for (const s of [-1, 1]) {
    const shoulder = new THREE.Shape([[0, -5], [1.5, -5], [1.15, 3.9], [0, 3.9]].map(([x, y]) => new THREE.Vector2(x * s, y)));
    g.push(piece(new THREE.ExtrudeGeometry(shoulder, { depth: 0.9, bevelEnabled: false }).translate(s * 5.45, 0, -1.6), { color: WHITE }), ...tiles(1.6, 0.8, 0.5, 4.25, 0).map((q) => q.rotateY(PI).translate(s * 6.05, 0, -1.1)));
  }
  for (const x of [-2.9, 0, 2.9]) g.push(...faced([box(1.4, 2.9, 0.1, 0, 2.25, 0, '#2b2622'), piece(new THREE.PlaneGeometry(1.2, 2.7).translate(0, 2.25, 0.07), { color: '#39454a', shine: 0.7, glow: '#d09a50' }), box(1.24, 0.05, 0.05, 0, 2.6, 0.1, DARK), ...[-0.2, 0.2].map((q) => box(0.05, 2.7, 0.05, q, 2.25, 0.1, DARK)), ...Array.from({ length: 9 }, (_, i) => box(0.025, 1.05, 0.025, -0.6 + i * 0.15, 1.15, 0.34, '#1d1b1a')), box(1.3, 0.04, 0.04, 0, 1.66, 0.34, '#1d1b1a'), box(1.3, 0.04, 0.04, 0, 0.66, 0.34, '#1d1b1a')], x, -1.6));
  // Behind it all, the ballroom upstairs: walls of glass, a hipped roof with skylights, and the little bell tower.
  g.push(block(-9, 19, 4.1, 9.6, 27.6, 40, WHITE), block(-8.4, 8.4, 4.1, 9.6, 24.6, 28, WHITE));
  const hip = (x0: number, x1: number, z0: number, z1: number, y: number, h: number): Geo[] => {
    const [w, d] = [(x1 - x0) / 2 + 0.7, (z1 - z0) / 2 + 0.7];
    const r = Math.max(0, w - d);
    const v = [[-w, 0, d], [w, 0, d], [w, 0, -d], [-w, 0, -d], [-r, h, 0], [r, h, 0]];
    const f = new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute([0, 1, 5, 0, 5, 4, 2, 3, 4, 2, 4, 5, 1, 2, 5, 3, 0, 4].flatMap((k) => v[k]), 3));
    f.computeVertexNormals();
    return [piece(f.translate((x0 + x1) / 2, y, (z0 + z1) / 2), { color: TILE }), box(x1 - x0 + 1.4, 0.2, z1 - z0 + 1.4, (x0 + x1) / 2, y - 0.08, (z0 + z1) / 2, DARK)];
  };
  g.push(...hip(-9, 19, 24.6, 40, 9.7, 2.9), box(13, 0.12, 2.4, 4, 11.45, 28.6, '#a9bcc2', 0.8).rotateX(0));
  for (const x of every(16.4, 2.7, 0.1)) g.push(...faced([box(2.3, 3.6, 0.08, 0, 6.6, 0, '#4a5c64', 0.8, '#d8b070'), box(0.08, 3.6, 0.12, 0, 6.6, 0.03, DARK), box(2.3, 0.08, 0.12, 0, 7.4, 0.03, DARK)], x, 24.58));
  for (const x of [11, 13.6, 16.2]) g.push(...faced(pane(1.5, 1.9, 0, 5.6, 0, DARK, x), x, 27.58));
  g.push(block(12.4, 15.8, 9, 12.6, 25.4, 28.8, WHITE), ...hip(12.4, 15.8, 25.4, 28.8, 12.7, 1.4));
  for (const x of [13.3, 14.9]) g.push(...faced(arch(0.9, 1.5, 0, 10.7, 0.02, '#2b2622', WHITE), x, 25.38));
  g.push(box(4.7, 0.5, 0.07, 13.1, 2.62, -0.42, '#5a2f24'), box(2.7, 0.52, 0.07, -10.6, 2.62, -0.42, '#8a2f3a'));
  // Bushes, spiky agaves, and one of the old bronze Spanish guns by the door.
  const agave = (x: number, z: number, r: number) => Array.from({ length: 11 }, (_, i) => piece(new THREE.ConeGeometry(0.09 * r, 1.05 * r, 4).translate(0, 0.52 * r, 0).rotateZ(0.35 + chance(i + x) * 0.75).rotateY((i / 11) * PI * 2).translate(x, 0.1, z), { color: i % 2 ? '#6f8f7a' : '#5d7d68' }));
  for (const [x, z, r] of [[-4.6, -2.4, 1], [-1.4, -2.3, 0.8], [1.5, -2.4, 1.1], [4.4, -2.2, 0.9], [12.6, -1.6, 0.9], [15.4, -1.5, 1.1], [18.6, -1.6, 0.9], [22.4, -1.5, 1], [-9.4, -1.6, 0.9], [-22, -1.5, 1], [-25.4, -1.6, 0.8]]) g.push(...agave(x, z, r));
  g.push(box(3.4, 0.7, 1.5, 6.9, 0.25, -2.3, '#b9b3a5'), piece(new THREE.CylinderGeometry(0.15, 0.24, 2.9, 14).rotateZ(PI / 2 + 0.05).translate(6.9, 0.84, -2.3), { color: '#4f6e58', shine: 0.5 }), piece(new THREE.SphereGeometry(0.13, 8, 6).translate(8.45, 0.92, -2.3), { color: '#4f6e58', shine: 0.5 }));
  group.add(put(g, CLUB_FRONT, CLUB_ALONG));
  const base = site.ground(...CLUB_FRONT);
  const at = (x: number, z: number): Point => [CLUB_FRONT[0] + CLUB_ALONG[0] * x + CLUB_ALONG[1] * z, CLUB_FRONT[1] + CLUB_ALONG[1] * x - CLUB_ALONG[0] * z];
  for (const [text, w, h, x, y, ink] of [['PRESIDIO OFFICERS’ CLUB', 4.2, 0.34, 13.1, 2.62, '#f1e6cc'], ['COLIBRÍ', 2.3, 0.36, -10.6, 2.62, '#ffe2a0']] as const) {
    const m = letters(text, w, h, site.night, ink, '#ffdf9a');
    const [e, n] = at(x, -0.47);
    m.position.set(e, base + y, -n);
    // Facing the street, which is towards -z.
    m.rotation.y = Math.atan2(CLUB_ALONG[1], CLUB_ALONG[0]) + PI;
    group.add(m);
  }
  return { object: group, instead: [b.id] };
}

/** The Chapel of Our Lady, begun in 1873: white boards, a steep red roof, a louvred belfry, and a wall of coloured glass. */
function chapel({ put, features, site }: Tools): Made {
  const b = buildingOf(features, 'way/288336453');
  if (!b) throw new Error('The chapel isn’t here.');
  const [white, roof, wood, trim] = ['#f3f1ea', '#944a3d', '#4a3226', '#dcd8cc'];
  // z = 0 is the front, which looks north-east over Moraga Avenue, and the nave runs back from it. x points north-west.
  const front: Point = [0.532, 0.847];
  const along: Point = [-front[1], front[0]];
  const door: Point = [1267.1, -994.4];
  const group = new THREE.Group();
  const g: Geo[] = [box(9.2, 9, 20, 0, -1.1, -10, white), gable(20.9, 10.6, 5.4, 3.3, roof).rotateY(PI / 2).translate(0, 0, -10.1), gable(0.3, 9, 4.65, 3.35, white).rotateY(PI / 2).translate(0, 0, 0.42), box(9, 3.4, 0.3, 0, 1.7, 0.42, white)];
  for (let i = 0; i < 27; i++) {
    const y = 0.4 + i * 0.28;
    const w = y < 3.4 ? 9 : 9 * (1 - (y - 3.4) / 4.6);
    if (w > 0.4) g.push(box(w, 0.04, 0.05, 0, y, 0.58, trim));
  }
  for (const s of [-1, 1]) g.push(piece(new THREE.BoxGeometry(7.4, 0.3, 0.16).rotateZ(-s * 0.795).translate(s * 2.62, 5.98, 0.66), { color: '#ffffff' }));
  // The wall of glass on the north-west side, in a dark timber frame, under the eaves.
  const hues = ['#3f63c9', '#b8323c', '#2f8f83', '#e0a52a', '#d9d2bc', '#7a4a9a', '#d9d2bc', '#c9602a'];
  const [z0, z1, rows, cols] = [-3, -13.4, 5, 18];
  g.push(box(0.12, 3, z0 - z1, 4.72, 1.6, (z0 + z1) / 2, wood));
  for (let c = 0; c < cols; c++) for (let r = 0; r < rows; r++) {
    const seed = c * 5.3 + r * 11.7;
    const [w, h] = [(z0 - z1) / cols, 2.8 / rows];
    const hue = chance(seed) > 0.42 ? hues[Math.floor(chance(seed + 3) * hues.length)] : '#8f8a78';
    g.push(piece(new THREE.PlaneGeometry(w - 0.09, h - 0.08).rotateY(PI / 2).translate(4.8, 0.2 + (r + 0.5) * h, z1 + (c + 0.5) * w), { color: hue, shine: 0.6, glow: hue }));
  }
  for (let c = 0; c <= cols; c += 3) g.push(box(0.22, 3, 0.16, 4.84, 1.6, z1 + (c * (z0 - z1)) / cols, wood));
  g.push(box(0.7, 0.2, z0 - z1 + 0.4, 5, 3.16, (z0 + z1) / 2, wood));
  // Plain windows on the far side, and the low white wing at the back.
  for (const z of [-4, -8, -12, -16]) g.push(...pane(1.2, 1.7, 0, 1.1, 0, trim, z).map((q) => q.rotateY(-PI / 2).translate(-4.62, 0, z)));
  g.push(box(9.4, 7.6, 7.6, 9, -1, -17, white), gable(9.6, 8.4, 2.2, 2.8, roof).translate(9, 0, -17), ...pane(1.4, 1.4, 8, 1, -13.18, trim, 3));
  // Doors of dark wood under a small hood.
  g.push(...arch(2.2, 2.8, 0, 0.2, 0.62, wood, white, '#d8a050'), box(0.06, 2.4, 0.1, 0, 1.4, 0.7, '#2c1e16'), gable(1.5, 3.2, 1, 3.2, roof).rotateY(PI / 2).translate(0, 0, 1.2), ...[-1.3, 1.3].map((x) => box(0.14, 3.1, 0.14, x, 1.6, 1.8, white)), box(3.2, 0.2, 1.8, 0, 0.1, 1.3, '#b1aca0'));
  // The belfry sits on the ridge, just behind the front.
  g.push(box(2, 2.9, 2, 0, 9.1, -1.9, white), box(2.3, 0.16, 2.3, 0, 10.5, -1.9, white));
  for (let k = 0; k < 4; k++) g.push(...[piece(new THREE.CircleGeometry(0.58, 20).translate(0, 9.5, 1.02), { color: '#8d8a80' }), ...[-0.36, -0.18, 0, 0.18, 0.36].map((y) => box(Math.sqrt(0.34 - y * y) * 2, 0.05, 0.08, 0, 9.5 + y, 1.05, white)), piece(new THREE.TorusGeometry(0.6, 0.06, 6, 20).translate(0, 9.5, 1.03), { color: white })].map((q) => q.rotateY((k * PI) / 2).translate(0, 0, -1.9)));
  g.push(piece(new THREE.CylinderGeometry(0.85, 1.75, 0.5, 4).rotateY(PI / 4).translate(0, 10.8, -1.9), { color: roof }), piece(new THREE.ConeGeometry(0.85, 1.5, 4).rotateY(PI / 4).translate(0, 11.8, -1.9), { color: roof }), box(0.09, 1.3, 0.09, 0, 13.1, -1.9, '#3a3532'), box(0.62, 0.09, 0.09, 0, 13.3, -1.9, '#3a3532'));
  // Dark clipped cypresses at the corner.
  for (const [x, z, h] of [[5.4, 0.2, 4.6], [-5.3, 0.4, 3.4]]) g.push(piece(new THREE.SphereGeometry(1, 12, 10).scale(0.85, h / 2, 0.85).translate(x, h / 2, z), { color: '#33492f' }));
  group.add(put(g, door, along));
  const words = letters('CHAPEL OF OUR LADY', 3, 0.24, site.night, '#33404a', '#ffe9b8');
  words.position.set(door[0] + front[0] * 0.7, site.ground(...door) + 4.5, -door[1] - front[1] * 0.7);
  words.rotation.y = Math.atan2(front[0], -front[1]);
  group.add(words);
  return { object: group, instead: [b.id] };
}

/** The Inn at the Presidio: Pershing Hall of 1903, brick quarters for bachelor officers, with a white porch and rocking chairs. */
function inn({ put, features, site }: Tools): Made {
  const b = buildingOf(features, 'way/288340256');
  if (!b) throw new Error('The Inn isn’t here.');
  const [brick, white, slate] = ['#99573f', '#f2efe6', '#8f4a3e'];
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
  // Red hipped roofs, with dormers and tall chimneys.
  const turn = Math.atan2(along[1], along[0]);
  const centre: Point = [1298.6, -1010.6];
  const local = (q: Geo) => q.rotateY(turn).translate(centre[0] - mid[0], 0, mid[1] - centre[1]);
  const over = slopes({ wings: wings(ring) ?? [], eaves: 10.3, pitch: 0.46 }, false);
  for (const [corners, color] of [[over.roof, slate], [over.under, white]] as const) {
    const q = new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(corners.flat(), 3));
    q.computeVertexNormals();
    g.push(piece(q.translate(-mid[0], 0, mid[1]), { color }));
  }
  for (const x of [-13, 0, 13]) for (const s of [1, -1]) g.push(...[box(2.4, 2, 3, x, 11.9, s * 5, white), gable(3.4, 3, 1.1, 12.9, slate).rotateY(PI / 2).translate(x, 0, s * 5), ...pane(1.2, 1.3, 0, 11.3, 1.52, white, x + s).map((q) => q.rotateY(s > 0 ? 0 : PI).translate(x, 0, s * 5))].map(local));
  for (const x of [-15.5, -6.5, 6.5, 15.5]) g.push(local(box(1.5, 5.6, 0.9, x, 13.6, 2.4 * Math.sign(x), brick)), local(box(1.8, 0.3, 1.2, x, 16.4, 2.4 * Math.sign(x), '#c9bca4')));
  // The porch: two floors of white columns looking down the parade ground.
  const at: Point = [1302.7, -1003.8];
  const low = 0;
  const porch: Geo[] = [box(25, 0.5, 4.2, 0, low + 0.35, 1.9, '#8a8f8c'), box(25.6, 0.36, 4.6, 0, low + 4.3, 1.9, white), box(25.6, 0.42, 4.6, 0, low + 8, 1.9, white), box(25, 0.12, 4, 0, low + 4.08, 1.9, '#cfe0e2')];
  for (const x of every(25, 4, 0.2)) porch.push(...pillar(3.6, 0.2, x, low + 0.6, 3.8, white), ...pillar(3.4, 0.17, x, low + 4.5, 3.8, white));
  porch.push(...balusters(25, low + 4.5, 3.8, white), ...balusters(25, low + 8.2, 3.8, white), ...[0, 1, 2, 3].map((k) => box(4.6, 0.16, 0.4, 0, low + 0.12 + k * 0.15, 5.4 - k * 0.36, '#b9b3a5')), ...arch(1.8, 2.9, 0, low + 0.6, 0.12, '#33404a', white, '#e0b060'));
  // A brick bay stands forward between the verandas, with a fan of glass under its gable.
  porch.push(box(6.4, 12, 4.9, 0, 4.8, 1.9, brick), gable(5.4, 7.4, 2.3, 10.7, slate).rotateY(PI / 2).translate(0, 0, 1.9), gable(0.2, 6.4, 1.95, 10.75, brick).rotateY(PI / 2).translate(0, 0, 4.42), ...arch(1.8, 2.9, 0, 0.6, 4.4, '#33404a', white, '#e0b060'), ...arch(2.4, 1.9, 0, 8.7, 4.4, '#33404a', white, '#c99a50'), ...[-1.9, 1.9].flatMap((x) => [1.6, 5.2].flatMap((y) => pane(1.1, 1.9, x, y, 4.36, white, x + y))), ...pane(1.2, 1.9, 0, 5.2, 4.36, white, 5));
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
