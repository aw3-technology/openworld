import * as THREE from 'three';
import type { Point } from '../geo/types.ts';
import { piece } from '../scene/shapes.ts';
import { type Board, Boards, inBlocks, lanesOf } from './fronts.ts';
import { box, cornice, drum, type Geo, gable, lancet, letters, type Made, rose, type Tools } from './landmarks.ts';
import type { Sight } from './sights.ts';
import { row } from './villages.ts';
import { arch, buildingOf, chance, every, mass, middle, palm, pane, ringOf, sides } from './walls.ts';

/** South of Market and the Mission: Gap's headquarters, the museums on Third Street, the two main streets, and Dolores Park. */
const PI = Math.PI;
const SF = 'San Francisco';
const HOME: [number, number] = [37.7936, -122.3975];
const MISSION: [number, number] = [37.7495, -122.4203];
const brick = '#a5583f';

/** Gap Inc. at 2 Folsom: stone and brick base, a fifteen-storey tower, and a glass lantern at the top. */
function gap({ put, features, site }: Tools): Made {
  const [low, high] = [ringOf(features, 'relation/12734155'), ringOf(features, 'way/944981401')];
  if (!low || !high) throw new Error('2 Folsom isn’t here.');
  const mid = middle(high[0]);
  const base = site.ground(...mid);
  const [stone, pale, glass] = ['#d9ccb2', '#ece3cf', '#37505c'];
  const group = new THREE.Group();
  const g: Geo[] = [mass(low, mid, -5, 22, stone), mass(low, mid, 22, 22.6, pale, 0.5), mass(high, mid, 20, 72, brick), mass(high, mid, 72, 73, pale, 0.7), mass(high, mid, 73, 82, glass, -3.5), mass(high, mid, 82, 82.7, pale, -2.6)];
  g.push(...sides(low[0], mid, (len, i, at) => {
    const foot = site.ground(...at) - base;
    const w: Geo[] = [box(len, 1, 0.3, 0, foot + 0.4, 0.05, '#8f867a'), ...cornice(len, 21.4, 0.2, pale, 0.9), box(len, 0.4, 0.4, 0, foot + 6.2, 0.1, pale)];
    if (len > 4) for (const x of every(len, 4.6, 0.8)) {
      w.push(...arch(3.4, 5.2, x, foot + 0.5, 0.05, '#2f434d', pale, chance(i + x) > 0.35 ? '#c99a50' : undefined));
      for (let f = 0; f < 4; f++) w.push(...[-0.95, 0.95].flatMap((d) => pane(1.6, 2.4, x + d, foot + 7.2 + f * 3.6, 0, pale, i * 7 + f * 3 + x + d)));
    }
    return w;
  }));
  g.push(...sides(high[0], mid, (len, i) => {
    const w: Geo[] = [...[26, 58, 68].map((y) => box(len + 0.3, 0.5, 0.5, 0, y, 0.12, pale)), ...cornice(len, 71.4, 0.3, pale, 1)];
    if (len > 4) for (const x of every(len, 3.6, 0.9)) {
      for (let f = 0; f < 12; f++) w.push(...pane(2.2, 2.3, x, 24.4 + f * 3.9, 0, f > 8 ? pale : '#3b4a4e', i * 11 + f * 5 + x));
      w.push(box(0.5, 46, 0.35, x + 1.8, 48, 0.1, f8(i, x) ? '#b0644a' : brick));
    }
    for (const x of every(len, 2, 3.5)) w.push(box(0.2, 9, 0.2, x, 77.5, -3.5, pale));
    if (len > 8) w.push(box(len - 8, 8, 0.1, 0, 77.4, -3.44, '#8fb0b8', 0.9, '#ffdfa0'));
    return w;
  }));
  group.add(put(g, mid, [1, 0]));
  // The name over the corner facing the bay and Folsom Street.
  const out: Point = [0.7, -0.714];
  for (const [at, o] of [[[617.5, -346.5], out], [[602.3, -283.5], [0.707, 0.707]]] as [Point, Point][]) {
    const m = letters('Gap Inc.', 6.5, 1.5, site.night, '#14284b', '#dfe9ff');
    const from = low[0].reduce((b, p) => Math.max(b, (p[0] - at[0]) * o[0] + (p[1] - at[1]) * o[1]), -99);
    const push = Math.abs(from) < 14 ? Math.max(from, 0) + 0.6 : 0.6;
    m.position.set(at[0] + o[0] * push, base + 19.4, -at[1] - o[1] * push);
    m.rotation.y = Math.atan2(o[0], -o[1]);
    group.add(m);
  }
  return { object: group, instead: ['relation/12734155', 'way/944981401'] };
}
const f8 = (i: number, x: number) => (i + Math.round(x)) % 2 === 0;

/** Yerba Buena: SFMOMA, St Patrick's, and the blue cube of the Contemporary Jewish Museum. */
function museums({ put, features, site }: Tools): Made {
  const group = new THREE.Group();
  const instead: string[] = [];
  const part = (id: string, draw: (ring: Point[], mid: Point, base: number) => Geo[]) => {
    const ring = ringOf(features, id)?.[0];
    if (!ring) return;
    const mid = middle(ring);
    group.add(put(draw(ring, mid, site.ground(...mid)), mid, [1, 0]));
    instead.push(id);
  };
  // Mario Botta's brick steps, each course laid proud of the last.
  const clay = '#a8573c';
  const step = (from: number, to: number, grow: number, ring: Point[], mid: Point) => {
    const g = [mass([ring], mid, from, to, clay, grow)];
    for (let y = Math.max(0, from) + 1.4; y < to; y += 1.4) g.push(mass([ring], mid, y, y + 0.16, '#8f4a34', grow + 0.1));
    return g;
  };
  part('way/1365384415', (ring, mid, base) => [
    ...step(-5, 18, 0, ring, mid),
    ...sides(ring, mid, (len, _i, at, out) => {
      if (len < 40 || out[0] > -0.5) return [];
      const foot = site.ground(...at) - base;
      return [box(16, 4.4, 0.3, 0, foot + 2.4, 0.1, '#26343a', 0.8, '#ffdc9c'), box(18, 0.4, 2.6, 0, foot + 4.9, 1.1, '#2f2d2b'), ...every(16, 2, 0).map((x) => box(0.12, 4.4, 0.4, x, foot + 2.4, 0.14, '#16191b')), ...[-1, 1].flatMap((s) => [0, 1, 2].map((k) => box(1.1, 9 - k * 2, 0.2, s * (19 + k * 3), 11, 0.08, '#26343a', 0.7)))];
    }),
  ]);
  for (const id of ['way/1365384412', 'way/1365384413', 'way/1365384414']) part(id, (ring, mid) => step(-5, 25, 0, ring, mid));
  part('way/1365384410', (ring, mid) => {
    // The striped drum, sliced off at an angle with the oculus on the slope.
    const g: Geo[] = [mass([ring], mid, -5, 26, '#d9d5ca')];
    for (let k = 0; k < 11; k++) g.push(mass([ring], mid, 26 + k * 1.3, 27.3 + k * 1.3, k % 2 ? '#efece2' : '#26282a', 0.05));
    const slant = (q: Geo) => q.rotateY(PI * 0.75).translate(0, 41.6, 0);
    g.push(slant(piece(new THREE.CylinderGeometry(9.6, 9.6, 1, 36).scale(1, 1, 1.24).rotateX(0.62), { color: '#26282a' })), slant(piece(new THREE.CylinderGeometry(8.4, 8.4, 1.1, 36).scale(1, 1, 1.24).rotateX(0.62), { color: '#6f93a3', shine: 0.95, glow: '#cfe4ee' })), ...every(16, 2.6, 0).map((x) => slant(box(0.18, 0.5, 20, x, 0.5, 0, '#efece2').rotateX(0.62))));
    return g;
  });
  part('way/1365384411', (ring, mid) => {
    // Snøhetta's rippled white wall behind it.
    const g: Geo[] = [mass([ring], mid, -5, 6, '#3a474d')];
    for (let k = 0; k < 46; k++) g.push(mass([ring], mid, 6 + k * 1.15, 7.2 + k * 1.15, k % 2 ? '#eceae4' : '#dfddd6', 0.5 + Math.sin(k * 0.42) * 0.9 + (k > 36 ? -(k - 36) * 0.35 : 0)));
    g.push(...sides(ring, mid, (len) => (len > 25 ? [14, 24, 34, 44].flatMap((y) => every(len, 9, 3).map((x) => box(6, 2.2, 0.4, x, y, 1.6, '#3b525e', 0.8, '#ffdfa8'))) : [])));
    return g;
  });
  part('way/1365384416', (ring, mid) => [mass([ring], mid, -4, 7, '#55686f'), mass([ring], mid, 7, 7.5, '#eceae4', 0.5)]);
  // St Patrick's, in red brick, the spire on the Mission Street side.
  part('way/32963425', (ring, mid, base) => {
    const g: Geo[] = [mass([ring], mid, -4, 12, brick), mass([ring], mid, 12, 12.6, '#e2d5bd', 0.4)];
    g.push(...sides(ring, mid, (len, i, at) => {
      const foot = site.ground(...at) - base;
      return len > 6 ? every(len, 5, 1).flatMap((x) => [...lancet(1.7, 7.4, x, foot + 2.4, 0.06, ['#24508f', '#8f2433', '#2f7f5a', '#c08a2a'][(i + Math.abs(Math.round(x))) % 4], '#26324a'), box(0.8, 12, 1, x + 2.5, foot + 6, 0.4, '#8f4a35'), box(1, 0.5, 1.2, x + 2.5, foot + 12.2, 0.4, '#e2d5bd')]) : [];
    }));
    return g;
  });
  const nave: Point = [-534, -892];
  const a: Point = [-0.707, 0.707];
  const spot = (x: number, y: number): Point => [nave[0] + a[0] * x - a[1] * y, nave[1] + a[1] * x + a[0] * y];
  group.add(put([box(40, 17, 13, 0, 8.5, 0, brick), gable(41, 14.4, 8, 17, '#5a5f62')], nave, a));
  const face: Geo[] = [...rose(2.7, 0, 15, 5.55), box(9.8, 0.4, 0.5, 0, 10.6, 5.5, '#e2d5bd'), ...arch(3, 5.4, 0, 0.3, 5.55, '#5a3322', '#e2d5bd')];
  group.add(put([mass([[[-5, -5], [5, -5], [5, 5], [-5, 5]]], [0, 0], -4, 29, brick), ...[19, 28.6].map((y) => box(10.6, 0.6, 10.6, 0, y, 0, '#e2d5bd')), ...[0, 1, 2, 3].flatMap((k) => [-1.8, 1.8].flatMap((x) => lancet(1.5, 6.6, x, 20.4, 5.06)).map((q) => q.rotateY((k * PI) / 2))), piece(new THREE.ConeGeometry(4.6, 16, 8).rotateY(PI / 8).translate(0, 37, 0), { color: '#5f7a70' }), box(0.18, 2.6, 0.18, 0, 46, 0, '#d8b04a', 0.7), box(1.2, 0.18, 0.18, 0, 46.4, 0, '#d8b04a', 0.7), ...face], spot(17.5, 0), [-0.707, -0.707]));
  // The old power substation in brick and cream terracotta, and Libeskind's cube of blue steel standing on one corner.
  part('way/118106934', (ring, mid, base) => [
    mass([ring], mid, -4, 14, brick), mass([ring], mid, 14, 14.7, '#efe3c8', 0.5),
    ...sides(ring, mid, (len, i, at) => {
      const foot = site.ground(...at) - base;
      const w: Geo[] = [...cornice(len, 13, 0.2, '#efe3c8', 1)];
      if (len > 12) for (const x of every(len, 6.4, 1.5)) w.push(...arch(3.4, 7.4, x, foot + 1, 0.05, '#2f3d45', '#efe3c8', i % 2 ? '#d9a050' : undefined), box(0.7, 0.7, 0.2, x + 3.2, foot + 10.4, 0.05, '#efe3c8'));
      return w;
    }),
  ]);
  const cube: Geo[] = [piece(new THREE.BoxGeometry(14, 14, 14), { color: '#2d4f86', shine: 0.85 })];
  for (let k = 0; k < 4; k++) for (let i = 0; i < 9; i++) cube.push(piece(new THREE.CircleGeometry(0.5 + (i % 3) * 0.2, 4).translate((chance(k * 9 + i) - 0.5) * 11, (chance(k * 5 + i * 3) - 0.5) * 11, 7.03).rotateY((k * PI) / 2), { color: '#dbe8f2', shine: 0.9, glow: '#dcecff' }));
  for (let k = 0; k < 7; k++) for (const s of [0, 1, 2, 3]) cube.push(piece(new THREE.BoxGeometry(14, 0.05, 0.05).translate(0, -6 + k * 2, 7.03).rotateY((s * PI) / 2), { color: '#5f86c0' }));
  group.add(put(cube.map((q) => q.rotateX(0.72).rotateZ(0.62).translate(0, 9.5, 0)), [-582, -883], [0.707, 0.707]));
  return { object: group, instead };
}

const sans = '"Avenir Next", "Helvetica Neue", Arial, sans-serif';
const slab = 'Rockwell, "Bookman Old Style", Georgia, serif';
const strip = (list: [string, string, string][], font: string): Board[] => list.map(([text, color, back]) => ({ text, color, back, font }));

/** A tall theatre blade with bulbs up its edges, and a marquee beneath it. */
function blade(name: string, foot: string, night: { value: number }, body: string): THREE.Group {
  const o = new THREE.Group();
  const boards = new Boards([{ text: foot, color: '#1f1f1f', back: '#f7f1df', font: sans }]);
  boards.hang(0, 6, 1.5, (g) => g.translate(0, 5, 3.1));
  const marquee = boards.mesh(night);
  if (marquee) o.add(marquee);
  [...name].forEach((c, i) => {
    if (c === ' ') return;
    for (const s of [-1, 1]) {
      const m = letters(c, 1.15, 1.15, night, '#fff3d6', '#ffd06a');
      m.position.set(s * 0.32, 8.2 + (name.length - 1 - i) * 1.4, 1.5);
      m.rotation.y = (s * PI) / 2;
      o.add(m);
    }
  });
  o.userData.body = [box(0.55, name.length * 1.4 + 1.6, 1.8, 0, 7.4 + (name.length * 1.4) / 2, 1.5, body), box(7, 1.9, 3, 0, 5, 1.5, body), box(7.2, 0.16, 3.2, 0, 4, 1.5, '#fff1c8', 0, '#ffd68a'), ...Array.from({ length: name.length * 3 }, (_, i) => piece(new THREE.SphereGeometry(0.09, 6, 5).translate(0, 7.3 + i * 0.47, 2.45), { color: '#fff1c8', glow: '#ffcf6a' }))];
  return o;
}

/** Mission Street and Valencia Street, with their murals, taquerias and theatre signs. */
function* mission(t: Tools): Generator<void, Made> {
  const { put, features, site } = t;
  const group = new THREE.Group();
  const main = yield* row(t, {
    streets: { 'Mission Street': 19 }, patch: [20, 690, 160, 1725],
    walls: [['#d9643a', '#fbeccb', '#2f8f8a'], ['#e8b63a', '#fff6df', '#b3392e'], ['#3f9a94', '#fbf3df', '#e0702a'], ['#c23a5a', '#fdeed8', '#f0b52a'], ['#e9dcc0', '#8a4a30', '#3a7f5a'], ['#6f9a4a', '#fbf5df', '#c2452f'], ['#f0e4ca', '#3a5f8a', '#d2553f']],
    boards: strip([['Taquería', '#fff3c4', '#b3281e'], ['Panadería', '#5a2f1a', '#f6d98a'], ['Frutería', '#fff8dc', '#2f8a45'], ['Joyería', '#ffe9a0', '#3a2a5e'], ['Pupusas', '#ffffff', '#1f6fae'], ['Mariscos', '#fff2c0', '#0f7f8a'], ['Botánica', '#f7e4ff', '#6a2f7a'], ['Discoteca', '#ffea5a', '#a81f4a'], ['Mercado', '#ffffff', '#c2452f'], ['Zapatería', '#fbeccb', '#5a3a28'], ['Quinceañeras', '#ffffff', '#d2478a'], ['Carnicería', '#ffffff', '#a81f1f'], ['Café', '#fff0d8', '#4a2f20'], ['Pollo Asado', '#fff0a0', '#d2661e'], ['Libros', '#f7efd8', '#234a6a'], ['Helados', '#b3286a', '#fbe0ec']], slab),
  });
  const west = yield* row(t, {
    streets: { 'Valencia Street': 18 }, patch: [-175, 700, -40, 1725],
    walls: [['#4f6f7f', '#f1ece0', '#d98a3a'], ['#c9d3c4', '#3f4a45', '#b5532f'], ['#e4d6b8', '#4a3a30', '#3f7f7a'], ['#a34a3a', '#f5e8d0', '#33454f'], ['#33413f', '#d9c9a4', '#c98a3a'], ['#8f9fae', '#ffffff', '#c23a4a'], ['#ead9c9', '#6a3a3a', '#5a7f4a']],
    boards: strip([['Bookstore', '#f3ead0', '#2a4a3a'], ['Espresso', '#f6efdf', '#3a2a22'], ['Bikes', '#1f1f1f', '#f0c23a'], ['Ceramics', '#4a3a30', '#e6dcc6'], ['Ice Cream', '#8a2f5a', '#f8dfe8'], ['Vinyl', '#ffffff', '#1f1f23'], ['Plants', '#eef7dc', '#3a6a3f'], ['Pizza', '#fff3d6', '#b3281e'], ['Furniture', '#2f2a24', '#d9c9a4'], ['Eyewear', '#ffffff', '#1f4a7a'], ['Wine Bar', '#f7e4e0', '#5a1f30'], ['Pirate Supplies', '#f2e6c0', '#23282b'], ['Chocolate', '#f0d8b0', '#4a2a1c'], ['Yoga', '#ffffff', '#6a8f8a'], ['Vintage', '#fff3d0', '#a84a2f'], ['Gallery', '#1f1f1f', '#f4f2ec']], sans),
  });
  group.add(main.group, west.group);
  // Neon blades: the New Mission, now a cinema again, and the Victoria on 16th Street.
  const shop = main.fronts.filter((f) => f.building.id.startsWith('relation/20579467')).sort((a, b) => b.length - a.length)[0];
  const sign = blade('NEW MISSION', 'NOW SHOWING', site.night, '#a81f2a');
  if (shop) sign.add(put(sign.userData.body as Geo[], [0, 0], [1, 0], Number.NaN));
  if (shop) {
    sign.position.set(shop.at[0], site.ground(shop.at[0] + shop.out[0], shop.at[1] + shop.out[1]), -shop.at[1]);
    sign.rotation.y = Math.atan2(shop.out[0], -shop.out[1]);
    group.add(sign);
  }
  const of: string[] = shop ? [shop.building.id] : [];
  // The Women's Building, painted from pavement to cornice: MaestraPeace.
  const id = 'way/260194175';
  const women = buildingOf(features, id);
  if (women) {
    const ring = women.rings[0];
    const mid = middle(ring);
    const paint = ['#1f7f9a', '#e8892f', '#c22f4a', '#f2c23a', '#2f8f5a', '#6a3f9a', '#e8662f', '#3aa6b8'];
    const g: Geo[] = [mass([ring], mid, -4, 17, '#2a7f94'), mass([ring], mid, 17, 17.5, '#f0dfb0', 0.4)];
    // Joins the small steps of the outline into the two long painted walls.
    for (const [at, turn, len] of [[[-202.6, 1339.1], 0.069 - PI, 28.4], [[-188.95, 1323.6], PI / 2 + 0.069, 28]] as [Point, number, number][]) {
      const w: Geo[] = [box(len, 17, 0.3, 0, 8.5, 0, '#2a8fa4')];
      for (let k = 0; k < 60; k++) {
        const [x, y, r] = [(chance(k * 3) - 0.5) * (len - 3), 1.5 + chance(k * 7) * 14, 0.5 + chance(k * 11) * 1.3];
        w.push(piece(new THREE.CircleGeometry(r, 18).translate(x, y, 0.17 + k * 0.001), { color: paint[k % 8] }), piece(new THREE.RingGeometry(r * 0.5, r * 0.66, 18).translate(x, y, 0.24 + k * 0.001), { color: paint[(k + 3) % 8] }));
      }
      // Ribbons of woven cloth, and the great figure with the sun behind her.
      for (let k = 0; k < 5; k++) for (let j = 0; j < 26; j++) w.push(box(len / 26 + 0.1, 0.42, 0.06, -len / 2 + (len * (j + 0.5)) / 26, 2.6 + k * 0.42 + Math.sin(j * 0.5) * 1.1, 0.34, paint[(k + (j % 2) * 3) % 8]));
      w.push(...Array.from({ length: 18 }, (_, k) => piece(new THREE.PlaneGeometry(0.5, 3).translate(0, 4, 0).rotateZ((k / 18) * PI * 2).translate(0, 11, 0.36), { color: k % 2 ? '#f6c83a' : '#ee8a2a' })), piece(new THREE.CircleGeometry(2.7, 30).translate(0, 11, 0.37), { color: '#f6d465' }), piece(new THREE.CircleGeometry(1.2, 24).scale(0.85, 1, 1).translate(0, 11.6, 0.4), { color: '#8a5234' }), piece(new THREE.RingGeometry(1.1, 1.9, 24, 1, -0.3, PI + 0.6).translate(0, 11.7, 0.39), { color: '#24190f' }), piece(new THREE.CircleGeometry(3, 24, PI, PI).scale(1, 1.6, 1).rotateZ(PI).translate(0, 5.6, 0.38), { color: '#c22f4a' }));
      for (const x of every(len, 4.6, 1.6)) if (Math.abs(x) > 3.4) for (const y of [6, 10, 13.4]) w.push(...pane(1.2, 2, x, y, 0.4, '#f0dfb0', k0(x, y)));
      w.push(...arch(2.4, 3.6, len / 3, 0.2, 0.4, '#4a2a1c', '#f0dfb0'));
      g.push(...w.map((q) => q.rotateY(turn).translate(at[0] - mid[0], 0, mid[1] - at[1])));
    }
    group.add(put(g, mid, [1, 0]));
  }
  return { object: group, instead: women ? [id] : [], of };
}
const k0 = (x: number, y: number) => x * 7 + y;

/** Dolores Park on a sunny day: palms down the avenue, blankets on the slope, the playground, the bell and the best view in town. */
function dolores(t: Tools): Made {
  const { put, features, site, stone } = t;
  const group = new THREE.Group();
  const pieces: { at: Point; geos: Geo[] }[] = [];
  const lay = (g: Geo[], at: Point, turn = 0, up = 0) => void pieces.push({ at, geos: g.map((q) => q.rotateY(turn).translate(at[0], site.ground(...at) + up, -at[1])) });
  // Palms in the median of Dolores Street, all the way through the Mission.
  const one = put(palm(3, false), [0, 0], [1, 0], Number.NaN) as THREE.Mesh;
  const spots: Point[] = [];
  const line: Point[] = [[-529, 1606], [-511.5, 1323.5], [-457, 613.5]];
  for (let i = 1; i < line.length; i++) {
    const [a, b] = [line[i - 1], line[i]];
    const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
    for (let d = 8; d < len - 4; d += 15) {
      const at: Point = [a[0] + ((b[0] - a[0]) * d) / len, a[1] + ((b[1] - a[1]) * d) / len];
      // Not in the middle of a crossing.
      if (features.roads.some((r) => r.name && /^(1[5-9]th|2[0-2]\w+|Cumberland|Liberty|Dorland|Chula)/.test(r.name) && r.points.some((p) => Math.hypot(p[0] - at[0], p[1] - at[1]) < 10))) continue;
      spots.push(at);
    }
  }
  // And a double row along the park's own walks, on the grass and never in the streets around it.
  const inLane = lanesOf(features);
  const onGrass = ([e, n]: Point, r: number) => ![[0, 0], [r, 0], [-r, 0], [0, r], [0, -r]].some(([x, y]) => inLane(e + x, n + y) || site.pavement(e + x, n + y));
  for (let k = 0; k < 9; k++) spots.push(...([[-690 + k * 21, 1290 - k * 1.5], [-520 - k * 0.8, 1010 + k * 30]] as Point[]).filter((q) => onGrass(q, 1)));
  const palms = new THREE.InstancedMesh(one.geometry, stone, spots.length);
  const m = new THREE.Matrix4();
  spots.forEach((p, k) => palms.setMatrixAt(k, m.makeRotationY(k * 1.7).scale(new THREE.Vector3().setScalar(0.85 + chance(k) * 0.4)).setPosition(p[0], site.ground(...p) - 0.3, -p[1])));
  palms.castShadow = palms.receiveShadow = true;
  palms.computeBoundingSphere();
  group.add(palms);
  // The crowd on the slope, blanket by blanket.
  const cloth = ['#d2553f', '#3f7fae', '#e8b63a', '#6a9a5a', '#c25a8a', '#f0e6d0', '#5a4a8a', '#2f8f83'];
  const skin = ['#8d5a3c', '#c68e66', '#e6b893', '#5f3b28', '#f0cdb0'];
  for (let k = 0; k < 84; k++) {
    const at: Point = [-705 + chance(k * 3) * 160, 990 + chance(k * 7) * 270];
    if (!onGrass(at, 2.5) || features.buildings.some((b) => Math.hypot(b.rings[0][0][0] - at[0], b.rings[0][0][1] - at[1]) < 16)) continue;
    const e = 1.2;
    const [dx, dy] = [(site.ground(at[0] + e, at[1]) - site.ground(at[0] - e, at[1])) / (2 * e), (site.ground(at[0], at[1] + e) - site.ground(at[0], at[1] - e)) / (2 * e)];
    // Laid along the slope, and spun first so it stays flat to the grass.
    const settle = new THREE.Matrix4().makeRotationFromQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), new THREE.Vector3(-dx, 1, dy).normalize())).multiply(new THREE.Matrix4().makeRotationY(chance(k) * 6));
    const g: Geo[] = [box(2.2, 0.05, 1.7, 0, 0.07, 0, cloth[k % 8]), ...[-0.6, 0, 0.6].map((x) => box(0.16, 0.055, 1.7, x, 0.075, 0, cloth[(k + 3) % 8])), box(0.4, 0.3, 0.3, 0.6, 0.25, 0.4, ['#a8763f', '#c8402f', '#3f6fae'][k % 3]), drum(0.04, 0.04, 0.26, 0.2, 0.22, 0.5, '#2f5a3a', 7)];
    for (let j = 0; j < 1 + (k % 3); j++) {
      const [x, z, c, s] = [-0.7 + j * 0.65, -0.3 + (j % 2) * 0.3, cloth[(k * 3 + j * 5 + 1) % 8], skin[(k + j * 2) % 5]];
      if ((k + j) % 3) g.push(piece(new THREE.CapsuleGeometry(0.17, 0.4, 4, 8).translate(x, 0.45, z), { color: c }), piece(new THREE.SphereGeometry(0.14, 10, 8).translate(x, 0.98, z), { color: s }), piece(new THREE.SphereGeometry(0.15, 10, 8).scale(1, 0.8, 1).translate(x, 1.03, z - 0.03), { color: ['#2a1c14', '#6a4326', '#c9a05a', '#1c1c1f'][(k + j) % 4] }), ...[-0.1, 0.1].map((d) => piece(new THREE.CapsuleGeometry(0.075, 0.6, 3, 6).rotateX(PI / 2).translate(x + d, 0.18, z + 0.42), { color: ['#34486a', '#2c2c30', '#8a8272'][(k + j) % 3] })));
      else g.push(piece(new THREE.CapsuleGeometry(0.17, 0.55, 4, 8).rotateX(PI / 2).translate(x, 0.26, z), { color: c }), piece(new THREE.SphereGeometry(0.14, 10, 8).translate(x, 0.28, z - 0.6), { color: s }), piece(new THREE.CapsuleGeometry(0.12, 0.75, 3, 6).rotateX(PI / 2).translate(x, 0.2, z + 0.75), { color: '#34486a' }));
    }
    pieces.push({ at, geos: g.map((q) => q.applyMatrix4(settle).translate(at[0], site.ground(...at), -at[1])) });
  }
  // The playground: a net tower, a long slide, and swings.
  const play: Point = [-598, 1140];
  const net: Geo[] = [drum(12, 12, 0.12, 0, 0.1, 0, '#c98a5a', 40), drum(0.12, 0.12, 6.4, 0, 3.2, 0, '#d2452f', 8)];
  for (let k = 0; k < 8; k++) for (let j = 0; j < 5; j++) {
    const [a, b, r, q] = [(k / 8) * PI * 2, ((k + 1) / 8) * PI * 2, 3.6 * (1 - j / 5.4), 3.6 * (1 - (j + 1) / 5.4)];
    const rope = (p: number[], o: number[]) => {
      const [u, v] = [new THREE.Vector3(...p), new THREE.Vector3(...o)];
      net.push(piece(new THREE.CylinderGeometry(0.03, 0.03, u.distanceTo(v), 4).applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), v.clone().sub(u).normalize())).translate((u.x + v.x) / 2, (u.y + v.y) / 2, (u.z + v.z) / 2), { color: '#2f5fae' }));
    };
    rope([Math.cos(a) * r, 0.3 + j * 1.2, Math.sin(a) * r], [Math.cos(b) * r, 0.3 + j * 1.2, Math.sin(b) * r]);
    rope([Math.cos(a) * r, 0.3 + j * 1.2, Math.sin(a) * r], [Math.cos(a) * q, 1.5 + j * 1.2, Math.sin(a) * q]);
  }
  for (const x of [7, 9.4]) net.push(box(0.1, 2.8, 0.1, x - 1.1, 1.4, 4, '#3f9a5a'), box(0.1, 2.8, 0.1, x + 1.1, 1.4, 4, '#3f9a5a'), box(2.3, 0.1, 0.1, x, 2.8, 4, '#3f9a5a'), box(0.5, 0.06, 0.24, x, 0.6, 4, '#23282b'), ...[-0.22, 0.22].map((d) => box(0.02, 2.2, 0.02, x + d, 1.7, 4, '#8b9498')));
  lay(net, play);
  const slide: Geo[] = [];
  for (let i = 0; i < 12; i++) slide.push(piece(new THREE.BoxGeometry(0.9, 0.06, 1.1).rotateX(0.5).translate(0, 5.6 - i * 0.48, i * 0.92), { color: '#b9c4c8', shine: 0.8 }), ...[-0.48, 0.48].map((x) => piece(new THREE.BoxGeometry(0.07, 0.3, 1.1).rotateX(0.5).translate(x, 5.72 - i * 0.48, i * 0.92), { color: '#e0702a' })));
  lay(slide, [-612, 1146], -PI / 2);
  // Mexico's bell, a copy of the one Father Hidalgo rang.
  lay([box(5, 0.5, 4, 0, 0.2, 0, '#b3aa98'), box(0.8, 4.4, 0.8, -1.6, 2.4, 0, '#cfc4ae'), box(0.8, 4.4, 0.8, 1.6, 2.4, 0, '#cfc4ae'), box(4.4, 0.7, 1, 0, 4.9, 0, '#dcd2be'), piece(new THREE.CylinderGeometry(0.42, 0.95, 1.4, 20).translate(0, 3.6, 0), { color: '#6f5a35', shine: 0.6 }), drum(0.98, 0.98, 0.14, 0, 2.9, 0, '#7d6740', 20, 0.6)], [-540, 1168], -PI / 2);
  // Tennis courts at the 18th Street corner.
  for (let k = 0; k < 3; k++) {
    const g: Geo[] = [box(17, 0.06, 34, 0, 0.12, 0, '#2f6f5a'), box(11, 0.07, 23.8, 0, 0.125, 0, '#3a6fa0')];
    for (const x of [-5.5, -4.1, 4.1, 5.5]) g.push(box(0.08, 0.08, 23.8, x, 0.13, 0, '#ffffff'));
    for (const z of [-11.9, -6.4, 6.4, 11.9]) g.push(box(11, 0.08, 0.08, 0, 0.13, z, '#ffffff'));
    g.push(box(12, 0.95, 0.05, 0, 0.6, 0, '#e8ebe8'), box(0.09, 1.1, 0.09, -6, 0.6, 0, '#2f3a36'), box(0.09, 1.1, 0.09, 6, 0.6, 0, '#2f3a36'));
    lay(g, [-690 + k * 18, 1282], 0.075);
  }
  group.add(inBlocks(pieces, stone));
  return { object: group };
}

export const SOUTH: Sight[] = [
  { city: SF, from: HOME, at: [572, -313], size: 70, make: gap },
  { city: SF, from: HOME, at: [-400, -860], size: 200, make: museums },
  { city: SF, from: MISSION, at: [-20, 1210], size: 540, make: mission },
  { city: SF, from: MISSION, at: [-560, 1120], size: 500, make: dolores },
];
