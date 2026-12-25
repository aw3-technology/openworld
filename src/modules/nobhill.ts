import * as THREE from 'three';
import type { Point } from '../geo/types.ts';
import { piece } from '../scene/shapes.ts';
import { around, box, collar, cornice, drum, type Geo, gable, lancet, letters, type Made, rose, type Tools } from './landmarks.ts';
import type { Sight } from './sights.ts';
import { arch, balusters, buildingOf, chance, every, flag, mass, middle, pane, pillar, sides, sidesOf } from './walls.ts';

/** The grand hotels at the top of Nob Hill, built out from their real outlines. */
const PI = Math.PI;
const SF = 'San Francisco';
const HOME: [number, number] = [37.7936, -122.3975];

/** The Fairmont of 1907: a granite palace with a colonnade, flags over the door, and the tower of 1961 behind. */
function* fairmont({ put, features, site }: Tools): Generator<void, Made> {
  const id = 'relation/6480431';
  const rings = buildingOf(features, id)?.rings;
  if (!rings) throw new Error('The Fairmont isn’t here.');
  const mid = middle(rings[0]);
  const base = site.ground(...mid);
  const [stone, light] = ['#d8d0bf', '#e8e2d3'];
  const group = new THREE.Group();
  const g: Geo[] = [mass(rings, mid, -22, 33, stone), mass(rings, mid, 33, 33.5, light, 0.7)];
  const wall = (inward: boolean) => (len: number, i: number, at: Point): Geo[] => {
    const low = site.ground(...at) - base;
    const w: Geo[] = [];
    const bays = every(len, 3.7, 1.2);
    // Courses of cut stone at the foot.
    for (let y = Math.floor(low); y < 8.4; y += 0.85) w.push(box(len, 0.09, 0.12, 0, y, 0.03, '#b9b1a0'));
    w.push(box(len + 0.5, 0.6, 0.7, 0, 9, 0.2, light), ...cornice(len + 0.6, 25.2, 0.4, light, 1.1), ...cornice(len + 0.6, 32.6, 0.3, light, 0.8));
    // Teeth under the cornice.
    for (const x of every(len, 0.95, 0.4)) w.push(box(0.4, 0.42, 0.5, x, 24.9, 0.4, light));
    bays.forEach((x, k) => {
      const s = i * 97 + k * 11;
      for (let y = 5.2; y > low + 1; y -= 3.9) w.push(...pane(1.6, 2.4, x, y - 0.4, 0, light, s + y));
      w.push(...arch(1.9, 3.4, x, 5, 0, '#2c3840', light, chance(s) > 0.4 ? '#8a6632' : undefined));
      [10.2, 14, 17.8, 21.4].forEach((y, f) => w.push(...pane(1.5, f === 3 ? 2 : 2.5, x, y, 0, light, s + f)));
      // Little pediments over the tall windows of the main floor.
      w.push(piece(new THREE.CylinderGeometry(1.25, 1.25, 0.4, 3).rotateX(-PI / 2).scale(1, 0.55, 1).translate(x, 13.1, 0.2), { color: light }));
      for (const y of [27.4, 30]) w.push(...pane(1.4, 1.7, x, y, 0, light, s + y));
    });
    if (!inward && len > 12) {
      const gap = bays.length > 1 ? bays[1] - bays[0] : 3.7;
      for (const x of [...bays.map((b) => b - gap / 2), (bays.at(-1) ?? 0) + gap / 2]) w.push(...pillar(15.4, 0.46, x, 9.4, 0.42, light, 10));
      w.push(...balusters(len, 33.9, 0.3, light));
      for (const x of every(len, 9, 0.5)) w.push(box(0.8, 1.3, 0.8, x, 34.5, 0.3, light), piece(new THREE.SphereGeometry(0.4, 10, 8).translate(x, 35.5, 0.3), { color: light }));
    }
    return w;
  };
  g.push(...(yield* sidesOf(rings[0], mid, wall(false))));
  yield;
  for (const r of rings.slice(1)) g.push(...(yield* sidesOf(r, mid, wall(true), true)));

  yield;
  // The front looks west across Mason Street: a deep porch where cars pull in, with flags along its roof.
  g.push(...(yield* sidesOf(rings[0], mid, (len, _i, at, out) => {
    if (out[0] > -0.8 || len < 30) return [];
    const low = site.ground(...at) - base;
    const wide = 32;
    const p: Geo[] = [box(wide, 0.5, 8.4, 0, low + 0.1, 4.2, '#aaa598'), box(wide + 1, 1.5, 8.8, 0, low + 7.6, 4.3, light), ...cornice(wide + 1.4, low + 8.3, 8.5, light, 0.8), box(wide - 1, 0.1, 7.8, 0, low + 6.8, 4.1, '#efe7d2', 0, '#e8b868')];
    for (const x of [-14.8, -10.2, -5.2, 5.2, 10.2, 14.8]) p.push(...pillar(6.6, 0.5, x, low + 0.3, 7.7, light, 16));
    for (const x of [-14.8, 14.8]) p.push(...pillar(6.6, 0.5, x, low + 0.3, 4, light, 16));
    // Gilded doors and a red carpet.
    for (const x of [-4.4, 0, 4.4]) p.push(...arch(2.8, 4.6, x, low + 0.35, 0.3, '#4a3520', '#d8b04a', '#ffca7a'), box(0.1, 3.6, 0.12, x, low + 2.1, 0.4, '#d8b04a', 0.7));
    p.push(box(4, 0.04, 9.4, 0, low + 0.38, 4.8, '#8f2430'));
    for (const x of [-7.6, 7.6]) p.push(piece(new THREE.SphereGeometry(0.42, 12, 10).translate(x, low + 5.7, 4), { color: '#fff1d0', glow: '#ffd890' }), box(0.05, 0.9, 0.05, x, low + 6.4, 4, '#d8b04a', 0.6));
    const flags = [['#b22234', '#ffffff', '#3c3b6e'], ['#ffffff', '#ffffff', '#9a5a2e'], ['#bc002d', '#ffffff', '#bc002d'], ['#0055a4', '#ffffff', '#ef4135'], ['#000000', '#dd0000', '#ffce00'], ['#009246', '#ffffff', '#ce2b37'], ['#ff9933', '#ffffff', '#138808'], ['#aa151b', '#f1bf00', '#aa151b']];
    flags.forEach((bands, k) => p.push(...flag(6.4, -14 + k * 4, low + 8.9, 8, bands)));
    p.push(...balusters(wide, low + 8.9, 7.9, light));
    const name = letters('THE FAIRMONT', 13, 1, site.night, '#8a6a2c', '#ffdf9a');
    name.position.set(at[0] + out[0] * 8.95, site.ground(...at) + 7.7, -at[1] - out[1] * 8.95);
    name.rotation.y = Math.atan2(out[0], -out[1]);
    group.add(name);
    return p;
  })));
  yield;
  group.add(put(g, mid, [1, 0]));

  yield;
  // The tower: pale ribs, a glass lift up the outside, and the Crown Room on top.
  const tower = buildingOf(features, 'way/436477702');
  const instead = [id];
  if (tower) {
    const ring = tower.rings[0];
    const m = middle(ring);
    const high = tower.height;
    const t: Geo[] = [mass([ring], m, -10, high - 9, '#cfc9bb'), mass([ring], m, high - 9, high - 4.6, '#1f2a31', 0.9), mass([ring], m, high - 4.6, high - 3.4, '#e4dfd2', 1.6), mass([ring], m, high - 9.8, high - 9, '#e4dfd2', 1.5), mass([ring], m, high - 3.4, high, '#bdb7a9', -3)];
    t.push(...(yield* sidesOf(ring, m, (len, i) => {
      if (len < 3) return [];
      const w: Geo[] = [];
      const bays = every(len, 3.1, 0.6);
      const gap = bays.length > 1 ? bays[1] - bays[0] : 3;
      for (const x of [...bays.map((b) => b - gap / 2), (bays.at(-1) ?? 0) + gap / 2]) w.push(box(0.55, high - 15, 0.8, x, (high - 15) / 2 + 5, 0.3, '#e4dfd2'));
      for (let f = 0; f * 3.5 < high - 18; f++) bays.forEach((x, k) => w.push(piece(new THREE.PlaneGeometry(gap - 0.7, 2.1).translate(x, 7.6 + f * 3.5, 0.06), { color: '#3a4850', shine: 0.75, glow: chance(i * 331 + f * 17 + k) > 0.55 ? '#7d5e34' : undefined })));
      // The Crown Room looks out in every direction.
      w.push(piece(new THREE.PlaneGeometry(len + 1.2, 3.8).translate(0, high - 6.9, 0.98), { color: '#31424c', shine: 0.85, glow: '#c08a48' }));
      for (const x of every(len, 2.6, 0.2)) w.push(box(0.12, 4, 0.2, x, high - 6.9, 1, '#d6d1c4'));
      return w;
    })));
    yield;
    // Lift cars climb the east face in the open.
    const east = Math.max(...ring.map((p) => p[0]));
    t.push(box(1.1, high - 4, 5, east - m[0] + 0.3, (high - 4) / 2, 0, '#aeb6b8', 0.5), box(1.6, 3, 2.3, east - m[0] + 0.7, high * 0.62, 0, '#ffe9bb', 0.6, '#ffcf80'));
    group.add(put(t, m, [1, 0]));
    instead.push(tower.id);
  }
  return { object: group, instead };
}

/** The Mark Hopkins of 1926: a buff brick tower with a wing on either side of its forecourt, and the Top of the Mark. */
function* markHopkins({ put, features, site }: Tools): Generator<void, Made> {
  const part = (n: number) => buildingOf(features, `way/136149${n}`);
  const [tower, left, right, hall, annex] = [2526, 2527, 2528, 2530, 2531].map(part);
  if (!tower || !left || !right) throw new Error('The Mark Hopkins isn’t here.');
  const mid = middle(tower.rings[0]);
  const base = site.ground(...mid);
  const [brick, clay, dark] = ['#cbb08a', '#e9dcc0', '#a98d68'];
  const g: Geo[] = [];
  const block = (ring: Point[], top: number, grand: boolean) => {
    g.push(mass([ring], mid, -16, top, brick), mass([ring], mid, top, top + 0.7, clay, 0.5));
    g.push(...sides(ring, mid, (len, i, at) => {
      const low = site.ground(...at) - base;
      const w: Geo[] = [box(len + 0.3, 1, 0.5, 0, low + 9.2, 0.15, clay), box(len, 9.2 - 0.4, 0.16, 0, low + 4.6, 0.05, clay)];
      if (len < 2.2) return w;
      const bays = every(len, 3, 0.7);
      const floors = Math.floor((top - low - 13) / 3.35);
      bays.forEach((x, k) => {
        const s = i * 53 + k * 7 + top;
        w.push(...arch(1.7, 3.6, x, low + 4.6, 0.14, '#2c3840', dark, chance(s) > 0.35 ? '#8a6632' : undefined));
        for (let f = 0; f < floors; f++) {
          const y = low + 10.6 + f * 3.35;
          if (y + 2 > top - 1) break;
          w.push(...pane(1.35, 1.9, x, y, 0, clay, s + f * 3.3));
          // Carved terracotta gathers towards the top.
          if (f >= floors - 2) w.push(box(1.9, 0.9, 0.24, x, y - 0.75, 0.1, clay));
        }
        // Points along the parapet.
        w.push(box(0.55, 1.7, 0.5, x + 1.5, top + 0.9, 0.1, clay), piece(new THREE.ConeGeometry(0.36, 1.2, 4).rotateY(PI / 4).translate(x + 1.5, top + 2.3, 0.1), { color: clay }));
      });
      w.push(...cornice(len + 0.3, top - 0.7, 0.2, clay, 0.8), box(len, 0.35, 0.4, 0, top - 8, 0.12, clay));
      // Balconies on the great fronts.
      if (grand && len > 8) for (const y of [top - 7.6]) w.push(box(len * 0.6, 0.3, 1.2, 0, y, 0.6, clay), ...balusters(len * 0.6, y + 0.1, 1.1, clay));
      return w;
    }));
  };
  const topOf = (b: typeof tower) => (b.ground ?? site.ground(...middle(b.rings[0]))) + b.height - base;
  const high = topOf(tower);
  block(left.rings[0], topOf(left), true);
  yield;
  block(right.rings[0], topOf(right), true);
  yield;
  block(tower.rings[0], high - 17, true);
  yield;
  const own = tower.rings[0];
  // The Top of the Mark: a room of glass all the way round, under a stepped crown and a tiled roof.
  g.push(mass([own], mid, high - 17, high - 16.2, clay, 0.9), mass([own], mid, high - 16.2, high - 11.6, '#27333b', -0.5), mass([own], mid, high - 11.6, high - 10.4, clay, 0.7), mass([own], mid, high - 10.4, high - 6.5, brick, -2.6), mass([own], mid, high - 6.5, high - 5.8, clay, -1.9));
  g.push(...sides(own, mid, (len) => [piece(new THREE.PlaneGeometry(Math.max(0.5, len - 0.6), 4.3).translate(0, high - 13.9, -0.25), { color: '#3a4c57', shine: 0.85, glow: '#e0a050' }), ...every(len, 1.9, 0.1).map((x) => box(0.2, 4.6, 0.4, x, high - 13.9, -0.15, clay)), ...every(len, 3.2, 0.4).map((x) => piece(new THREE.ConeGeometry(0.4, 1.9, 4).rotateY(PI / 4).translate(x, high - 9.4, 0.2), { color: clay }))]));
  g.push(piece(new THREE.ConeGeometry(10.2, 6.6, 4).rotateY(PI / 4).scale(1, 1, 0.72).rotateY(Math.atan2(-0.815, -0.58)).translate(0, high - 2.6, 0), { color: '#a35a3f' }), drum(1.5, 1.3, 2.4, 0, high + 0.6, 0, clay, 8), ...flag(11, 0, high + 1.4, 0, ['#b22234', '#ffffff', '#b22234', '#ffffff', '#b22234'], 4));

  yield;
  for (const b of [hall, annex]) {
    if (!b) continue;
    const ring = b.rings[0];
    const top = topOf(b);
    g.push(mass([ring], mid, -16, top, brick), mass([ring], mid, top, top + 0.5, clay, 0.3));
    g.push(...sides(ring, mid, (len, i, at) => {
      const low = site.ground(...at) - base;
      const w: Geo[] = [...cornice(len, top - 0.6, 0.1, clay, 0.6)];
      if (len > 2) every(len, 3.6, 0.8).forEach((x, k) => {
        for (let y = low + 1.6; y + 2.4 < top - 1; y += 4) w.push(...pane(1.7, 2.3, x, y, 0, clay, i * 41 + k * 5 + y));
      });
      return w;
    }));
  }

  yield;
  const group = new THREE.Group();
  group.add(put(g, mid, [1, 0]));
  yield;
  // The forecourt opens to the corner of California and Mason. A fountain, a glass porch and lamps.
  const out: Point = [-0.815, 0.58];
  const court = (d: number, s: number): Point => [mid[0] + out[0] * d - out[1] * s, mid[1] + out[1] * d + out[0] * s];
  const across: Point = [out[1], -out[0]];
  group.add(put([box(13, 0.35, 6.5, 0, 4.4, 0, '#d9d2c0'), box(12.6, 0.08, 6.1, 0, 4.18, 0, '#fff0cc', 0, '#ffd890'), box(13.2, 0.7, 0.2, 0, 4.4, 3.3, '#7a1f2b'), ...[-6, 6].flatMap((x) => pillar(4.2, 0.24, x, 0, 2.9, clay))], court(14.6, 0), [-across[0], -across[1]]));
  const sign = letters('MARK HOPKINS', 9.5, 0.56, site.night, '#f3e6c6', '#ffe2a0');
  const [se, sn] = court(18.05, 0);
  sign.position.set(se, site.ground(...court(14.6, 0)) + 4.4, -sn);
  sign.rotation.y = Math.atan2(out[0], -out[1]);
  group.add(sign);
  group.add(put([drum(2.6, 2.6, 0.7, 0, 0.35, 0, clay, 24), drum(2.3, 2.3, 0.1, 0, 0.72, 0, '#4d8391', 24, 0.9), drum(0.35, 0.28, 1.7, 0, 1.5, 0, clay, 10), drum(0.4, 1.15, 0.4, 0, 2.4, 0, clay, 18), piece(new THREE.ConeGeometry(0.5, 1.3, 10).translate(0, 3.1, 0), { color: '#cfe6ea', shine: 0.7 })], court(27, 0), [1, 0]));
  for (const s of [-9, 9]) group.add(put([drum(0.16, 0.1, 3.6, 0, 1.8, 0, '#2c3a34', 8, 0.3), ...[-0.5, 0, 0.5].map((x) => piece(new THREE.SphereGeometry(0.24, 10, 8).translate(x, x ? 3.6 : 4, 0), { color: '#fff4d8', glow: '#ffd890' })), box(1, 0.07, 0.07, 0, 3.4, 0, '#2c3a34')], court(25, s), across));
  return { object: group, instead: [tower, left, right, hall, annex].flatMap((b) => (b ? [b.id] : [])) };
}

/** Grace Cathedral: French Gothic in concrete, with the Doors of Paradise at the top of the great stairs. */
function grace({ put, features, site }: Tools): Made {
  const id = 'way/939433954';
  const ring = buildingOf(features, id)?.rings[0];
  if (!ring) throw new Error('Grace Cathedral isn’t here.');
  const [grey, pale, lead] = ['#bab6ab', '#c9c5ba', '#7d877f'];
  const along: Point = [0.988, 0.153];
  const glass = ['#24408f', '#8f2433', '#2f6f5a', '#7a5a1e', '#4a2f7f'];
  const group = new THREE.Group();
  const mid = middle(ring);
  const base = site.ground(...mid);
  // The aisles follow the real outline, with stained glass between the buttresses.
  const low = mass([ring], mid, -9, 13.5, grey);
  const walls = sides(ring, mid, (len, i, at) => {
    const foot = site.ground(...at) - base;
    const w: Geo[] = [box(len + 0.3, 0.9, 0.5, 0, foot + 0.4, 0.15, pale), ...cornice(len, 13, 0.15, pale, 0.7)];
    if (len > 5) for (const x of every(len, 7.2, 1)) w.push(...lancet(1.5, 8, x - 1, foot + 2.6, 0.05, glass[(i + Math.round(x)) % 5 < 0 ? 0 : Math.abs(i + Math.round(x)) % 5], '#1f2a44'), ...lancet(1.5, 8, x + 1, foot + 2.6, 0.05, glass[Math.abs(i * 2 + Math.round(x)) % 5], '#3a1f2c'), box(1, 14.5, 1.5, x + 3.6, foot + 6.2, 0.6, grey), piece(new THREE.ConeGeometry(0.6, 2.4, 4).rotateY(PI / 4).translate(x + 3.6, foot + 14.6, 0.6), { color: grey }));
    return w;
  });
  group.add(put([low, ...walls], mid, [1, 0]));
  // The nave above them, its clerestory lit in colour, and flying buttresses down to the aisles.
  const nave: Geo[] = [gable(72, 14, 9, 28, lead), box(72, 28, 13, 0, 14, 0, grey), gable(0.8, 15, 9.8, 28, grey).translate(36, 0, 0)];
  for (let i = 0; i < 9; i++) for (const s of [1, -1]) {
    const x = -30 + i * 7.4;
    const face = (q: Geo) => (s < 0 ? q.rotateY(PI) : q);
    nave.push(...[-1.1, 1.1].flatMap((d) => lancet(1.6, 10.5, (x + d) * s, 15, 6.56, glass[(i + (d > 0 ? 1 : 0)) % 5], i % 2 ? '#22356f' : '#5a2030')).map(face));
    nave.push(piece(new THREE.BoxGeometry(0.7, 0.9, 8.2).rotateX(s * 0.62).translate(x + 3.7, 18.6, s * 9.4), { color: grey }), box(1.1, 21, 1.8, x + 3.7, 10, s * 12.6, grey), piece(new THREE.ConeGeometry(0.85, 3.2, 4).rotateY(PI / 4).translate(x + 3.7, 22, s * 12.6), { color: grey }));
  }
  group.add(put(nave, [-1412, -190.6], along));
  // Two solid towers, a hundred and seventy-four feet high.
  const tower = () => [
    mass([[[-5.2, -5.2], [5.2, -5.2], [5.2, 5.2], [-5.2, 5.2]]], [0, 0], -8, 53, grey),
    ...around([...lancet(1.7, 15, -2, 32, 5.22), ...lancet(1.7, 15, 2, 32, 5.22), ...lancet(1.5, 9, -1.7, 15, 5.22, '#24408f'), ...lancet(1.5, 9, 1.7, 15, 5.22, '#8f2433'), ...[13, 28, 30.4, 49].map((y) => box(10.9, 0.5, 0.5, 0, y, 5.3, pale)), ...[-3.6, 0, 3.6].map((x) => box(0.4, 18, 0.35, x, 39, 5.35, pale)), ...every(9, 1.1, 0).map((x) => box(0.5, 1.1, 0.4, x, 54.4, 5.2, pale))]),
    ...[[1, 1], [1, -1], [-1, 1], [-1, -1]].flatMap(([a, b]) => [box(2.1, 60, 2.1, a * 5, 24, b * 5, grey), piece(new THREE.ConeGeometry(1.3, 5.5, 4).rotateY(PI / 4).translate(a * 5, 56.7, b * 5), { color: grey })]),
    ...collar(5.3, 52.4, pale, 0.8),
  ];
  group.add(put(tower(), [-1370.7, -179.4], along), put(tower(), [-1368, -197.4], along));
  // The front: the rose window, and Ghiberti's doors in gilded bronze, ten panels in two leaves.
  const front: Geo[] = [box(10, 39, 0.5, 0, 11.5, -0.2, grey), ...cornice(10, 30.6, 0.1, pale, 0.8), ...rose(3.9, 0, 21, 0.2), box(9.6, 0.6, 1, 0, 11.4, 0.2, pale)];
  for (let k = 0; k < 4; k++) front.push(...arch(4.6 - k * 0.3, 8.6 - k * 0.25, 0, 0.2, 0.1 + k * 0.06, k % 2 ? pale : '#8f8b80', pale));
  for (const s of [-1, 1]) {
    front.push(box(1.45, 5.2, 0.14, s * 0.76, 2.9, 0.42, '#a87a2a', 0.8));
    for (let k = 0; k < 5; k++) front.push(box(1.12, 0.84, 0.1, s * 0.76, 0.9 + k * 1, 0.5, '#d9a93f', 0.9), box(0.5, 0.4, 0.08, s * 0.76 + 0.12, 0.86 + k, 0.56, '#f0c860', 0.9));
    front.push(...lancet(1.5, 5, s * 3.9, 0.6, 0.2, '#8a5a28', '#4a2f1f'));
  }
  const face: Point = [-1361.9, -187.3];
  group.add(put(front, face, [-0.153, 0.988]));
  // The great stairs down to Taylor Street, with lamps, and the outdoor labyrinth to the right of the doors.
  const step: Geo[] = [];
  const turn = Math.atan2(along[1], along[0]);
  const from = (x: number, y: number): Point => [face[0] + along[0] * x - along[1] * y, face[1] + along[1] * x + along[0] * y];
  const top = site.ground(...face);
  for (let k = 0; k < 40; k++) {
    const at = from(3 + k * 0.62, 0);
    const y = site.ground(...at);
    step.push(box(0.62, 0.34, 21, 0, 0, 0, k % 2 ? '#cbc7bc' : '#c0bbaf').rotateY(turn).translate(at[0], Math.min(top, y) + 0.06, -at[1]));
    if (k % 8 === 3) for (const s of [-10.8, 10.8]) {
      const p = from(3 + k * 0.62, s);
      const h = site.ground(...p);
      step.push(box(1, 1.3, 1, 0, 0.6, 0, pale).translate(p[0], h, -p[1]), drum(0.07, 0.07, 2.4, 0, 2.4, 0, '#2c332f', 8).translate(p[0], h, -p[1]), piece(new THREE.SphereGeometry(0.28, 10, 8).translate(p[0], h + 3.8, -p[1]), { color: '#fff4d8', glow: '#ffd890' }));
    }
  }
  const walk = from(17, 26);
  step.push(...Array.from({ length: 11 }, (_, k) => piece(new THREE.RingGeometry(0.75 + k * 0.5, 0.93 + k * 0.5, 40, 1, (k * 1.9) % 6, PI * 1.86).rotateX(-PI / 2).translate(walk[0], site.ground(...walk) + 0.09, -walk[1]), { color: '#8d877a' })));
  const m = put(step, [0, 0], [1, 0]);
  m.position.set(0, 0, 0);
  group.add(m);
  // The green bronze spire over the crossing.
  group.add(put([drum(2.3, 1.9, 12, 0, 34, 0, lead, 8), ...Array.from({ length: 8 }, (_, i) => piece(new THREE.ConeGeometry(0.35, 4, 4).translate(Math.cos((i / 8) * PI * 2) * 2.1, 41, Math.sin((i / 8) * PI * 2) * 2.1), { color: lead })), piece(new THREE.ConeGeometry(1.8, 32, 8).translate(0, 55.5, 0), { color: lead }), box(0.18, 3.4, 0.18, 0, 73, 0, '#d8b04a', 0.7), box(1.6, 0.18, 0.18, 0, 73.4, 0, '#d8b04a', 0.7)], [-1424.2, -196.6], along));
  return { object: group, instead: [id, 'way/939433955', 'way/939433956', 'way/939433957'] };
}

export const NOB_HILL: Sight[] = [
  { city: SF, from: HOME, at: [-1115, -120], size: 95, make: fairmont },
  { city: SF, from: HOME, at: [-1128, -236], size: 60, make: markHopkins },
  { city: SF, from: HOME, at: [-1405, -190], size: 70, clear: [[-1352, -186, 15], [-1338, -184, 13]], make: grace },
];
