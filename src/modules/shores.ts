import * as THREE from 'three';
import type { Point } from '../geo/types.ts';
import { piece } from '../scene/shapes.ts';
import { arcade, box, cornice, drum, gable, type Geo, letters, type Made, type Tools } from './landmarks.ts';
import { lathe, type Sight, slab } from './sights.ts';

import { arch, chance, every, middle, ringOf, sides } from './walls.ts';

const PI = Math.PI;
const SF = 'San Francisco';
const CREAM = '#e4dcc8';
const TILE = '#a9573b';
const GLASS = '#33424b';

/** A long army warehouse of Fort Mason: cream walls, steel windows and a red tiled roof. */
const warehouse = (letter: string, id: string, at: Point, size: Point, along: Point) => ({ put, site }: Tools): Made => {
  const [long, wide] = size;
  const g: Geo[] = [box(long, 11.6, wide, 0, 3.8, 0, CREAM), gable(long + 1.2, wide + 1.8, 3.7, 9.6, TILE), box(long + 0.3, 0.5, wide + 0.3, 0, 4.1, 0, '#cfc6b0'), box(long + 0.5, 0.35, wide + 1.2, 0, 9.5, 0, '#cfc6b0')];
  for (const s of [-1, 1]) {
    every(long, 5).forEach((x, i) => {
      const wall: Geo[] = [];
      const door = i % 3 === 1;
      if (door) wall.push(box(3.2, 3.3, 0.16, x, 1.65, wide / 2, '#3f6670'), box(0.12, 3.3, 0.22, x, 1.65, wide / 2, '#2c4a52'), box(4.4, 0.18, 2, x, 3.75, wide / 2 + 0.95, '#6c7478'), box(3, 0.5, 0.2, x, 4.6, wide / 2, GLASS, 0.7, '#8a6a3a'));
      else wall.push(box(2.8, 1.9, 0.12, x, 2.1, wide / 2, GLASS, 0.7, '#7a5c30'));
      wall.push(box(2.8, 1.9, 0.12, x, 7.2, wide / 2, GLASS, 0.7, chance(i + s * 40) > 0.5 ? '#7a5c30' : '#1c160d'));
      for (const y of door ? [7.2] : [2.1, 7.2]) {
        for (const b of [-0.7, 0, 0.7]) wall.push(box(0.07, 1.9, 0.2, x + b, y, wide / 2, '#dcd6c6'));
        wall.push(box(2.8, 0.07, 0.2, x, y, wide / 2, '#dcd6c6'), box(3.1, 0.16, 0.36, x, y - 1.05, wide / 2 + 0.1, '#cfc6b0'));
      }
      for (const w of wall) g.push(s > 0 ? w : w.rotateY(PI));
    });
    // The gable ends.
    const end = [box(4, 4, 0.2, 0, 2, long / 2, '#3f6670'), box(3, 2, 0.14, 0, 7.4, long / 2, GLASS, 0.7, '#7a5c30'), piece(new THREE.CircleGeometry(0.9, 20).translate(0, 11.2, long / 2 + 0.05), { color: GLASS, shine: 0.6, glow: '#7a5c30' })];
    for (const e of end) g.push(e.rotateY((s * PI) / 2));
  }
  const group = new THREE.Group();
  group.add(put(g, [0, 0], [1, 0], NaN));
  for (const s of [-1, 1]) {
    const sign = letters(letter, 2.1, 2.4, site.night, '#33505a', '#ffd9a0');
    sign.position.set(s * (long / 2 + 0.16), 5.2, wide / 2 - 3);
    sign.rotation.y = (s * PI) / 2;
    group.add(sign);
  }
  return { object: put(group, at, along), instead: [id] };
};

/** A shed on one of Fort Mason's piers, where troops once boarded for the Pacific. */
const pier = (name: string, id: string, at: Point, size: Point, along: Point, front: 1 | -1) => ({ put, site }: Tools): Made => {
  const [long, wide] = size;
  const g: Geo[] = [box(long, 9.4, wide, 0, 3.7, 0, CREAM), gable(long, wide + 1, 2.6, 8.4, '#8b8f8d'), box(long - 12, 2.2, wide * 0.3, 0, 11, 0, '#d8d0bd'), gable(long - 11, wide * 0.3 + 1, 1, 12, '#8b8f8d')];
  for (const s of [-1, 1]) {
    // Light comes in along the raised middle of the roof.
    g.push(box(long - 14, 1.1, 0.1, 0, 11.2, (s * wide * 0.3) / 2, GLASS, 0.8, '#8a6a3a'));
    every(long, 7.2).forEach((x, i) => {
      const w = [box(4.6, 4.4, 0.14, x, 2.2, wide / 2, i % 4 === 2 ? '#7d8a86' : '#466b73'), box(0.1, 4.4, 0.2, x, 2.2, wide / 2, '#32525a'), box(4.8, 1.3, 0.12, x, 6.3, wide / 2, GLASS, 0.7, '#6b5026'), ...[-1.2, 0, 1.2].map((b) => box(0.08, 1.3, 0.2, x + b, 6.3, wide / 2, '#dcd6c6')), box(0.5, 8.2, 0.3, x + 3.6, 4.1, wide / 2, '#d4ccb8')];
      for (const p of w) g.push(s > 0 ? p : p.rotateY(PI));
    });
    // Each end hides the roof behind a stepped front with a great arched door.
    const face = [box(wide + 0.6, 10.4, 0.8, 0, 5.2, long / 2, CREAM), box(wide * 0.66, 2.2, 0.8, 0, 11.4, long / 2, CREAM), box(wide * 0.36, 1.3, 0.8, 0, 13, long / 2, CREAM), box(wide * 0.36 + 0.5, 0.3, 1.2, 0, 13.7, long / 2, TILE), box(wide * 0.66 + 0.5, 0.3, 1.2, 0, 12.55, long / 2, TILE), box(wide + 1.1, 0.3, 1.2, 0, 10.45, long / 2, TILE), ...arch(6.4, 7.4, 0, 0, long / 2 + 0.42, '#3a5860', '#cbbfa6', '#4d3a1c')];
    for (const x of [-1, 1]) face.push(...arch(2.6, 4.6, x * wide * 0.32, 0.6, long / 2 + 0.42, GLASS, '#cbbfa6', '#7a5c30'));
    for (const p of face) g.push(p.rotateY((s * PI) / 2));
  }
  const group = new THREE.Group();
  group.add(put(g, [0, 0], [1, 0], NaN));
  const sign = letters(name, wide * 0.5, 1.5, site.night, '#33505a', '#ffd9a0');
  sign.position.set(front * (long / 2 + 0.5), 9, 0);
  sign.rotation.y = (front * PI) / 2;
  group.add(sign);
  return { object: put(group, at, along), instead: [id] };
};

/** The gate and the pilings along the quay. */
function quay({ put, site }: Tools): Made {
  const group = new THREE.Group();
  const sign = letters('FORT MASON CENTER', 19, 1.7, site.night, '#33505a', '#ffd9a0');
  sign.position.set(0, 5.5, 0.35);
  const back = letters('FORT MASON CENTER', 19, 1.7, site.night, '#33505a', '#ffd9a0');
  back.position.set(0, 5.5, -0.35);
  back.rotation.y = PI;
  const posts = [-10.4, 10.4].flatMap((x) => [box(1.5, 6.8, 1.5, x, 3.4, 0, CREAM), box(2, 0.4, 2, x, 6.9, 0, TILE), drum(0.3, 0.3, 0.6, x, 7.4, 0, '#f3e2b8')]);
  group.add(put([...posts, box(20, 0.35, 0.5, 0, 4.4, 0, '#51656b'), box(20, 0.35, 0.5, 0, 6.6, 0, '#51656b')], [0, 0], [1, 0], NaN), sign, back);
  return { object: put(group, [139.5, 1040], [0.989, 0.15]) };
}

/** The brick fort that guarded the Golden Gate, finished in 1861: three tiers of guns around a courtyard. */
function fortPoint({ put, features }: Tools): Made {
  const id = 'relation/5504536';
  const rings = ringOf(features, id);
  if (!rings) throw new Error('Fort Point isn’t on the map.');
  const [outer, yard] = rings;
  const mid = middle(outer);
  const brick = '#8d4a37';
  const pale = '#b9a38c';
  const dark = '#1d1a19';
  const v = ([e, n]: Point) => new THREE.Vector2(e - mid[0], n - mid[1]);
  const body = (low: number, high: number, color: string) => {
    const s = new THREE.Shape(outer.map(v));
    s.holes.push(new THREE.Path(yard.map(v)));
    return piece(new THREE.ExtrudeGeometry(s, { depth: high - low, bevelEnabled: false }).rotateX(-PI / 2).translate(0, low, 0), { color });
  };
  const g: Geo[] = [body(-3, 1.4, '#a39c90'), body(1.4, 14, brick), body(14, 14.3, '#8f8a7c'), slab(yard, -0.3, 0.12, '#a29a8c', mid)];
  g.push(...sides(outer, mid, (len) => [
    box(len, 1.5, 0.7, 0, 15, -0.35, brick),
    box(len + 0.3, 0.3, 1.1, 0, 15.8, -0.35, pale),
    box(len, 0.35, 0.35, 0, 13.4, 0.1, pale),
    ...every(len, 5.4).flatMap((x) => [2.6, 6.6, 10.4].flatMap((y) => [box(1.3, 1.5, 0.12, x, y + 0.4, 0.02, dark, 0, y > 8 ? undefined : '#2a1c0c'), box(1.9, 0.35, 0.3, x, y + 1.35, 0.06, pale), box(1.9, 0.25, 0.3, x, y - 0.48, 0.06, pale)])),
  ]));
  // Arches open on to galleries all round the courtyard.
  g.push(...sides(yard, mid, (len) => [
    ...every(len, 4.2, 0.6).flatMap((x) => [0.3, 4.9, 9.4].flatMap((y) => [...arch(3, 3.6, x, y, 0.02, dark, pale, '#3a2814')])),
    ...[4.5, 9].flatMap((y) => [box(len, 0.25, 1.2, 0, y, 0.5, '#8f8a7c'), box(len, 0.06, 0.06, 0, y + 1.1, 1.05, '#2c2c2c'), box(len, 0.06, 0.06, 0, y + 0.6, 1.05, '#2c2c2c')]),
    box(len, 1, 0.12, 0, 14.8, 0, '#77706a'),
  ], true));
  // The little iron lighthouse on the roof, and guns facing the strait.
  const [lx, lz] = [-413.4 - mid[0], mid[1] - 482];
  const white = '#e9e7df';
  g.push(drum(1.9, 1.3, 6.4, lx, 17.4, lz, white, 9), drum(2, 2, 0.25, lx, 20.7, lz, '#2b2d2f', 9), piece(new THREE.CylinderGeometry(1.05, 1.05, 1.7, 9).translate(lx, 21.7, lz), { color: '#c9d6da', shine: 0.9, glow: '#ffe2a0' }), drum(1.35, 0.1, 1, lx, 23, lz, '#2b2d2f', 9), drum(0.06, 0.06, 1.2, lx, 24, lz, '#2b2d2f', 5));
  for (let i = 0; i < 9; i++) g.push(box(0.05, 0.9, 0.05, lx + Math.cos((i / 9) * PI * 2) * 1.9, 21.2, lz + Math.sin((i / 9) * PI * 2) * 1.9, '#2b2d2f'));
  for (const [e, n] of [[-392, 512.5], [-376, 512], [-366, 513]] as Point[]) g.push(...[piece(new THREE.CylinderGeometry(0.28, 0.42, 3.4, 10).rotateX(PI / 2).translate(0, 1.3, 0.6), { color: '#26282a' }), box(1.5, 0.7, 2.4, 0, 0.6, -0.4, '#5b4634')].map((x) => x.rotateY(PI).translate(e - mid[0], 14.3, mid[1] - n)));
  g.push(drum(0.09, 0.05, 11, -6, 19.8, -6, '#dcdcd6', 6));
  return { object: put(g, mid, [1, 0]), instead: [id, 'way/1358282761'] };
}

/** The booths where drivers paid to cross until 2013, under their long red canopy with its clock. */
function tollPlaza({ put, site }: Tools): Made {
  const red = '#b5432c';
  const g: Geo[] = [box(43, 0.7, 7.6, 0, 5.4, 0, red), box(43.6, 0.25, 8.2, 0, 5.85, 0, '#c65a41'), box(43.2, 0.2, 7.2, 0, 5, 0, '#e4dfd2', 0, '#c79a58')];
  for (let i = 0; i <= 8; i++) {
    const x = (i - 4) * 4.72;
    if (i < 8) g.push(...[-1, 1].flatMap((s) => [box(0.9, 0.5, 0.12, x + 2.36, 5.42, s * 3.86, '#15181a', 0, i % 3 ? '#1f8a45' : '#a33a20'), box(1.6, 0.12, 0.3, x + 2.36, 4.92, s * 2, '#f5ead0', 0, '#ffe3ac')]));
    g.push(
      box(1.7, 0.3, 11, x, 0.15, 0, '#c8c3b6'),
      box(1.35, 1.1, 3, x, 0.85, 0, red),
      box(1.3, 1.2, 2.9, x, 2, 0, '#5c7079', 0.8, '#d8a860'),
      box(1.5, 0.25, 3.3, x, 2.72, 0, red),
      box(0.35, 2.4, 0.35, x, 4, 1.2, red),
      box(0.35, 2.4, 0.35, x, 4, -1.2, red),
      // Bumpers striped yellow and black.
      ...[-1, 1].flatMap((s) => [0, 1, 2, 3].map((k) => box(1.2, 0.22, 0.5, x, 0.42 + k * 0.22, s * 4.9, k % 2 ? '#1d1d1b' : '#e3b52c'))),
    );
  }
  g.push(box(5, 3.4, 1.2, 0, 7.6, 0, red), box(3.6, 0.7, 1, 0, 9.6, 0, red), box(2.2, 0.5, 0.8, 0, 10.2, 0, red));
  for (const s of [-1, 1]) {
    const face = [piece(new THREE.CircleGeometry(1.35, 32).translate(0, 7.6, 0.64), { color: '#efe9d8', shine: 0.2, glow: '#ffe0a0' }), piece(new THREE.TorusGeometry(1.4, 0.1, 6, 32).translate(0, 7.6, 0.64), { color: '#2a2a28' }), box(0.12, 0.85, 0.05, 0, 7.95, 0.68, '#1d1d1b'), box(0.7, 0.1, 0.05, 0.3, 7.6, 0.68, '#1d1d1b'), ...Array.from({ length: 12 }, (_, i) => box(0.07, 0.24, 0.04, 0, 1.15, 0.67, '#1d1d1b').rotateZ((i / 12) * PI * 2).translate(0, 7.6, 0))];
    for (const f of face) g.push(s > 0 ? f : f.rotateY(PI));
  }
  const group = new THREE.Group();
  group.add(put(g, [0, 0], [1, 0], NaN));
  for (const s of [-1, 1]) {
    const sign = letters('GOLDEN GATE BRIDGE', 15.5, 1.05, site.night, '#a83a26', '#ffe3ac');
    // They stand along the roof, clear of the lane signals.
    sign.position.set(s * 11.6, 6.55, s * 2.6);
    if (s < 0) sign.rotation.y = PI;
    group.add(sign);
  }
  return { object: put(group, [-271.3, 105.6], [0.763, 0.647]), instead: ['way/25814380', 'way/1386780447', 'way/1386780448', ...Array.from({ length: 8 }, (_, i) => `way/${1387335714 + i}`)] };
}

/** The engineer in bronze, looking over the garden by the visitors’ square, and a slice of the cable he hung. */
function strauss({ put }: Tools): Made {
  const bronze = '#4f5f52';
  const steel = '#7d8588';
  return {
    object: put([
      box(2.6, 0.5, 2.6, 0, 0.25, 0, '#a7a196'), box(1.7, 2.3, 1.7, 0, 1.6, 0, '#b9b2a4'), box(0.5, 1.7, 0.42, 0, 3.6, 0, bronze), box(0.72, 1, 0.46, 0, 4.55, 0, bronze), ...[-0.45, 0.45].map((x) => box(0.2, 1.1, 0.26, x, 4.4, 0.05, bronze)), piece(new THREE.SphereGeometry(0.25, 12, 10).scale(0.9, 1.15, 1).translate(0, 5.36, 0.02), { color: bronze }),
      piece(new THREE.CylinderGeometry(0.47, 0.47, 1.6, 24).rotateX(PI / 2).translate(6, 1.7, 0), { color: steel, shine: 0.6 }), box(1.4, 1.1, 1.2, 6, 0.55, 0, '#b9b2a4'),
    ], [-222, 176], [0.77, 0.64]),
  };
}

/** The Cliff House, on its rock above the surf since 1863 and rebuilt three times: white, low and nearly all window. */
function cliffHouse({ put, features, site }: Tools): Made {
  const id = 'way/168942988';
  const ring = ringOf(features, id)?.[0];
  if (!ring) throw new Error('The Cliff House isn’t on the map.');
  const mid = middle(ring);
  const white = '#ecebe5';
  const g: Geo[] = [slab(ring, -13, 0, '#b8b2a4', mid), slab(ring, 0, 8.6, white, mid), slab(ring, 8.6, 8.8, '#8d8c86', mid)];
  g.push(...sides(ring, mid, (len) => [
    box(len + 0.4, 0.35, 1, 0, 4.2, 0.2, white), box(len + 0.4, 0.45, 1.1, 0, 8.4, 0.2, white), box(len, 0.9, 0.25, 0, 9.2, -0.1, white),
    ...every(len, 2.5, 0.3).flatMap((x) => [box(2, 2.7, 0.1, x, 2.2, 0.03, '#4a626d', 0.9, '#a57a3c'), box(2, 2.7, 0.1, x, 6.4, 0.03, '#4a626d', 0.9, '#a57a3c'), box(0.22, 8.4, 0.3, x + 1.22, 4.2, 0.12, white)]),
  ]));
  const along: Point = [-0.426, 0.905];
  const group = new THREE.Group();
  group.add(put(g, mid, [1, 0], NaN));
  const sign = letters('CLIFF HOUSE', 13, 1.7, site.night, '#2b4a63', '#ffd9a0');
  // Read from the road, on the landward side.
  sign.position.set(along[1] * 9, 10.7, along[0] * 9);
  sign.rotation.y = Math.atan2(along[1], along[0]);
  group.add(sign);
  return { object: put(group, mid, [1, 0]), instead: [id] };
}

/** A walk-in camera from the days of Playland, built in the shape of one. */
function cameraObscura({ put, site }: Tools): Made {
  const group = new THREE.Group();
  group.add(put([box(8.4, 3.6, 6.4, 0, 1.8, 0, '#e6dfca'), box(8.8, 0.3, 6.8, 0, 3.7, 0, '#3e6f86'), box(8.6, 0.5, 6.6, 0, 0.25, 0, '#3e6f86'), piece(new THREE.CylinderGeometry(1.5, 1.7, 1.2, 28).rotateX(PI / 2).translate(0, 1.9, -3.7), { color: '#2b2e31' }), piece(new THREE.CircleGeometry(1.2, 28).rotateY(PI).translate(0, 1.9, -4.32), { color: '#547a8c', shine: 1 }), lathe([[1.5, 3.8], [1.5, 4.6], [0.7, 5.8], [0.7, 6.6], [0, 6.9]], '#e6dfca', 12), box(1.1, 2.1, 0.12, 2.4, 1.05, 3.22, '#3e6f86')], [0, 0], [1, 0], NaN));
  const sign = letters('GIANT CAMERA', 6.6, 0.95, site.night, '#b5432c', '#ff7a4a');
  sign.position.set(-0.4, 3, 3.3);
  group.add(sign);
  return { object: put(group, [-1359.6, -304.5], [0.371, 0.928]), instead: ['way/168942987'] };
}

/** What a fire in 1966 left of the largest indoor pools in the world. */
function sutroBaths({ put, features, site }: Tools): Made {
  const at: Point = [-1322, -76];
  const old = ['#a69d8d', '#978e7e', '#b1a898'];
  const g: Geo[] = [];
  const base = site.ground(...at);
  const block = (p: Point, long: number, high: number, wide: number, turn: number, k: number) => g.push(piece(new THREE.BoxGeometry(long, high + 2.4, wide).rotateY(turn).translate(p[0] - at[0], site.ground(...p) - base + high / 2 - 1.2, at[1] - p[1]), { color: old[k % 3] }));
  let k = 0;
  for (const pool of features.areas) {
    if (pool.kind !== 'water' || Math.hypot(middle(pool.ring)[0] - at[0], middle(pool.ring)[1] - at[1]) > 90) continue;
    const r = pool.ring;
    r.forEach((p, i) => {
      const q = r[(i + 1) % r.length];
      const len = Math.hypot(q[0] - p[0], q[1] - p[1]);
      const n = Math.max(1, Math.round(len / 3));
      for (let j = 0; j < n; j++, k++) {
        // Some of it has fallen down.
        if (chance(k) < 0.12) continue;
        const t = (j + 0.5) / n;
        block([p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t], len / n + 0.1, 0.7 + chance(k + 900) * 0.7, 0.9, Math.atan2(q[1] - p[1], q[0] - p[0]), k);
      }
    });
  }
  // Stumps of the columns that held up the glass roof, and the roofless boiler house.
  for (let i = 0; i < 16; i++) block([-1296 + (i % 2) * 7 - i * 0.6, -128 + i * 7], 0.9, 1 + chance(i + 40) * 2.6, 0.9, 0.4, i);
  return { object: put(g, at, [1, 0]) };
}
/** The bath’s boiler house, with holes for windows and nothing overhead. */
function boilerHouse({ put }: Tools): Made {
  const g: Geo[] = [];
  const wall = '#a2988a';
  for (const s of [-1, 1]) {
    for (let i = 0; i < 5; i++) g.push(box(1.7, 4.6 - chance(i + s * 9) * 1.6, 0.5, (i - 2) * 4, 1.6, s * 3.2, wall));
    g.push(box(17.8, 1.5, 0.5, 0, 0.3, s * 3.2, wall), box(12, 0.8, 0.5, -s * 2.4, 3.6, s * 3.2, wall), box(0.5, 3.4, 6.8, s * 8.8, 1.2, 0, wall));
  }
  return { object: put(g, [-1311.3, -63.1], [-0.402, 0.916]), instead: ['way/32776568'] };
}

/** Rocks off the Cliff House, white with birds. */
function sealRocks({ put }: Tools): Made {
  const g: Geo[] = [];
  ([[0, 0, 30, 15], [38, -16, 17, 9], [-34, 22, 20, 10], [14, 40, 12, 6], [-58, -10, 9, 4]] as const).forEach(([x, z, r, h], k) => {
    const rock = new THREE.IcosahedronGeometry(1, 4);
    const p = rock.getAttribute('position');
    for (let i = 0; i < p.count; i++) {
      const [a, b, c] = [p.getX(i), p.getY(i), p.getZ(i)];
      const rough = 1 + 0.2 * Math.sin(a * 5 + k) * Math.cos(c * 6 - k) + 0.12 * Math.sin(b * 11 + a * 9 + k * 2) + 0.05 * Math.sin(c * 23 + b * 17);
      p.setXYZ(i, a * r * rough + x, Math.sign(b) * Math.abs(b) ** 0.8 * h * rough, c * r * 0.7 * rough + z);
    }
    rock.computeVertexNormals();
    const cap = rock.clone().scale(0.8, 0.62, 0.8).translate(x * 0.2, h * 0.42, z * 0.2);
    g.push(piece(rock, { color: '#5f584d' }), piece(cap, { color: '#cfcabb' }));
  });
  return { object: put(g, [-1545, -300], [1, 0]) };
}

/** Willis Polk’s 1925 beach pavilion, its porch open to the sea, and the glass one behind it. */
function beachChalet({ put, site }: Tools): Made {
  const wall = '#ece4d3';
  const g: Geo[] = [box(33, 7.6, 15, 0, 7.8, 1.6, wall), box(33, 4, 9.4, 0, 2, 4.4, wall), box(33.4, 0.4, 18.6, 0, 3.98, 0, '#d8cdb6'), box(33.8, 0.3, 19, 0, 0.1, 0, '#b8ad9a')];
  // The sea is on its other side, so the front is made here and turned.
  const front = [
    ...arcade(33, 4, 9, [{ width: 2.5, from: 0.05, to: 3.6, arched: true }], wall, { depth: 0.7, glass: '#2c3a40', glow: '#a5793c' }).map((x) => x.translate(0, 0, 8)),
    ...every(33, 3.66, 0).flatMap((x) => [box(1.7, 2.6, 0.12, x, 7, 5.95, '#39494f', 0.8, '#a5793c'), box(0.1, 2.6, 0.2, x, 7, 5.95, wall), box(1.7, 0.1, 0.2, x, 7.3, 5.95, wall), box(2.1, 0.2, 0.4, x, 5.6, 6, '#d8cdb6')]),
    box(33, 0.9, 0.2, 0, 4.7, 8.6, wall),
    ...cornice(33, 11.2, 5.9, '#d8cdb6', 0.7),
  ];
  for (const f of front) g.push(f.rotateY(PI));
  for (const s of [-1, 1]) for (const x of every(15, 3.6)) g.push(box(0.12, 2.4, 1.5, s * 16.52, 7, x + 1.6, '#39494f', 0.8, '#a5793c'));
  for (const x of every(33, 3.66, 0)) g.push(box(1.7, 2.4, 0.12, x, 7, 9.12, '#39494f', 0.8, '#a5793c'), box(1.7, 2.2, 0.12, x, 2, 9.12, '#39494f', 0.8, '#a5793c'));
  // A hipped roof of red tiles.
  const hip = new THREE.CylinderGeometry(0.62, 1, 1, 4, 1).rotateY(PI / 4).scale(34.6 / Math.SQRT2, 3.2, 16.6 / Math.SQRT2);
  g.push(piece(hip.translate(0, 13.6, 1.6), { color: TILE }), ...[-9, 9].map((x) => box(1.4, 2.2, 1.4, x, 15.2, 3, wall)));
  const group = new THREE.Group();
  group.add(put(g, [0, 0], [1, 0], NaN));
  const sign = letters('BEACH CHALET', 10, 1, site.night, '#7a3b28', '#ffd9a0');
  sign.position.set(0, 4.72, -8.76);
  sign.rotation.y = PI;
  group.add(sign);
  return { object: put(group, [-1005.4, -1280.2], [-0.091, 0.996]), instead: ['way/28691595'] };
}
function parkChalet({ put }: Tools): Made {
  const g: Geo[] = [box(30, 3.6, 11, 0, 1.8, 0, '#54707a', 0.9, '#a5793c'), gable(31, 12.4, 2.2, 3.6, '#6d8790', 0.8), box(30.4, 0.3, 11.4, 0, 3.6, 0, '#e8e2d4')];
  for (const s of [-1, 1]) for (const x of every(30, 2, 0)) g.push(box(0.12, 3.6, 0.2, x + 1, 1.8, s * 5.5, '#e8e2d4'));
  return { object: put(g, [-987.3, -1278.5], [0.09, -0.996]), instead: ['way/120483949'] };
}

/** The last lighthouse in America reached by a suspension bridge, on a rock at the mouth of the bay. */
function pointBonita({ put, site }: Tools): Made {
  const at: Point = [-751.7, -1265.9];
  const white = '#efede6';
  const base = site.ground(...at);
  const dark = '#2a2d30';
  const g: Geo[] = [box(12, 9, 4.6, 0, 0, 0, white), box(12.6, 0.3, 5.2, 0, 4.6, 0, dark), ...[-4, 0, 4].map((x) => box(1, 1.5, 0.1, x, 2.4, 2.33, '#33424b', 0.7, '#a5793c')), piece(new THREE.CylinderGeometry(2, 2.2, 5.2, 6).translate(0, 7, 0), { color: white }), drum(2.7, 2.7, 0.25, 0, 9.6, 0, dark, 12), piece(new THREE.CylinderGeometry(1.55, 1.55, 2.3, 12).translate(0, 10.9, 0), { color: '#cfe0e4', shine: 1, glow: '#ffe7ae' }), lathe([[2, 12], [1.5, 12.7], [0.5, 13.3], [0.3, 13.8], [0, 14]], dark, 12)];
  for (let i = 0; i < 12; i++) g.push(box(0.06, 1, 0.06, Math.cos((i / 12) * PI * 2) * 2.6, 10.1, Math.sin((i / 12) * PI * 2) * 2.6, dark));
  const group = new THREE.Group();
  group.add(put(g, [0, 0], [1, 0], NaN));
  // Its beam goes round after dark.
  const beam = new THREE.Mesh(new THREE.ConeGeometry(9, 260, 20, 1, true).translate(0, -130, 0).rotateZ(PI / 2), new THREE.MeshBasicMaterial({ color: '#ffe9b8', transparent: true, opacity: 0, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, fog: false }));
  beam.position.y = 10.9;
  group.add(beam);
  const object = new THREE.Group();
  object.add(group);
  group.rotation.y = Math.atan2(0.506, 0.863);
  // The footbridge from the cliff, hung between two white frames.
  const [from, to]: [Point, Point] = [[-728, -1222], [-747, -1259]];
  const long = Math.hypot(to[0] - from[0], to[1] - from[1]);
  const [up0, up1] = [site.ground(...from) - base + 0.6, site.ground(...to) - base + 0.6];
  const b: Geo[] = [];
  const rise = (t: number) => up0 + (up1 - up0) * t;
  for (let i = 0; i < 16; i++) {
    const [t, u] = [i / 16, (i + 1) / 16];
    const x = ((t + u) / 2 - 0.5) * long;
    const y = rise((t + u) / 2);
    const cable = (q: number) => rise(q) + 1.2 + 5.4 * (2 * q - 1) ** 2;
    b.push(box(long / 16 + 0.05, 0.15, 1.7, x, y, 0, '#a08a68'));
    for (const s of [-1, 1]) b.push(box(long / 16 + 0.05, 0.06, 0.06, x, y + 1.05, s * 0.85, white), box(0.05, cable(t) - rise(t), 0.05, (t - 0.5) * long, (cable(t) + rise(t)) / 2, s * 0.85, white), piece(new THREE.BoxGeometry(Math.hypot(long / 16, cable(u) - cable(t)) + 0.05, 0.12, 0.12).rotateZ(Math.atan2(cable(u) - cable(t), long / 16)).translate(x, (cable(t) + cable(u)) / 2, s * 0.85), { color: white }));
  }
  for (const [x, y] of [[-long / 2, up0], [long / 2, up1]]) for (const s of [-1, 1]) b.push(box(0.4, 9.4, 0.4, x, y + 2.4, s * 1.1, white), box(0.3, 0.3, 2.4, x, y + 6.8, 0, white));
  const span = put(b, [0, 0], [1, 0], NaN);
  span.position.set((from[0] + to[0]) / 2 - at[0], 0, at[1] - (from[1] + to[1]) / 2);
  span.rotation.y = Math.atan2(to[1] - from[1], to[0] - from[0]);
  object.add(span);
  return {
    object: put(object, at, [1, 0]),
    instead: ['way/423023928'],
    update({ seconds, night }) {
      beam.visible = night > 0.05;
      beam.rotation.y = -((seconds % 12) / 12) * PI * 2;
      (beam.material as THREE.MeshBasicMaterial).opacity = night * 0.1;
    },
  };
}

/** Gun pits on the clifftop level with the bridge’s towers, where everyone stops for the view. */
function batterySpencer({ put, site }: Tools): Made {
  const at: Point = [742, -715];
  const g: Geo[] = [];
  const old = '#a8a195';
  const base = site.ground(...at);
  const [ax, ay] = [Math.cos(2.3), Math.sin(2.3)];
  for (let i = 0; i < 3; i++) {
    const x = (i - 1) * 24;
    const y = site.ground(at[0] + ax * x, at[1] + ay * x) - base;
    g.push(box(9, 3.6, 7, x + 10, y + 0.7, 4, old), box(9.6, 0.4, 7.6, x + 10, y + 2.6, 4, '#8f897d'), box(1.4, 2, 0.12, x + 10, y + 1, 7.52, '#1e1d1b'), box(0.9, 0.7, 0.12, x + 7, y + 1.4, 7.52, '#1e1d1b'));
    // The round platform, with its curved wall towards the strait.
    g.push(drum(5.2, 5.2, 1.4, x, y - 0.5, 0, '#b5aea1', 28), drum(1.3, 1.3, 0.4, x, y + 0.35, 0, '#6e6a62', 20));
    g.push(piece(new THREE.CylinderGeometry(6, 6, 2.6, 24, 1, true, PI * 0.55, PI * 0.9).translate(x, y + 0.7, 0), { color: old }), piece(new THREE.CylinderGeometry(5.3, 5.3, 2.6, 24, 1, true, PI * 0.55, PI * 0.9).scale(-1, 1, 1).translate(x, y + 0.7, 0), { color: '#958e82' }));
  }
  return { object: put(g, at, [ax, ay]) };
}

const MARINA: [number, number] = [37.7963, -122.4339];
const GATE: [number, number] = [37.8062, -122.4726];
const WEST: [number, number] = [37.781, -122.4988];
const MARIN: [number, number] = [37.834, -122.49];
const POINT: [number, number] = [37.827, -122.521];

/** Fort Mason, the ends of the Golden Gate Bridge, and the ocean side of the city. */
export const SHORES: Sight[] = [
  { city: SF, from: MARINA, at: [153.9, 1141.5], size: 76, make: warehouse('A', 'way/288387755', [153.9, 1141.5], [146.8, 16.2], [0.16, -0.987]) },
  { city: SF, from: MARINA, at: [183, 1159.1], size: 36, make: warehouse('B', 'way/288387757', [183, 1159.1], [63, 21], [0.163, -0.987]) },
  { city: SF, from: MARINA, at: [213.8, 1162.9], size: 36, make: warehouse('C', 'way/398609305', [213.8, 1162.9], [64.3, 21], [0.165, -0.986]) },
  { city: SF, from: MARINA, at: [279.2, 1173.7], size: 36, make: warehouse('D', 'way/398613751', [279.2, 1173.7], [64, 21], [-0.154, 0.988]) },
  { city: SF, from: MARINA, at: [308.5, 1178.9], size: 36, make: warehouse('E', 'way/398613752', [308.5, 1178.9], [63.9, 20.4], [-0.155, 0.988]) },
  { city: SF, from: MARINA, at: [132.5, 1285.4], size: 68, make: pier('PIER 1', 'way/288387751', [132.5, 1285.4], [130.2, 17.5], [-0.157, 0.988], -1) },
  { city: SF, from: MARINA, at: [222.4, 1322.3], size: 92, make: pier('HERBST PAVILION', 'way/288387752', [222.4, 1322.3], [176, 28.1], [-0.158, 0.987], -1) },
  { city: SF, from: MARINA, at: [323.9, 1338.4], size: 92, make: pier('FESTIVAL PAVILION', 'way/288387753', [323.9, 1338.4], [176, 34.9], [0.159, -0.987], 1) },
  { city: SF, from: MARINA, at: [139, 1040], size: 14, make: quay },
  { city: SF, from: GATE, at: [-398, 489], size: 60, make: fortPoint },
  { city: SF, from: GATE, at: [-271, 106], size: 26, make: tollPlaza },
  { city: SF, from: GATE, at: [-222, 176], size: 8, make: strauss },
  { city: SF, from: WEST, at: [-1344, -274], size: 40, make: cliffHouse },
  { city: SF, from: WEST, at: [-1360, -304], size: 8, make: cameraObscura },
  { city: SF, from: WEST, at: [-1322, -76], size: 70, make: sutroBaths },
  { city: SF, from: WEST, at: [-1311, -63], size: 12, make: boilerHouse },
  { city: SF, from: WEST, at: [-1545, -300], size: 80, make: sealRocks },
  { city: SF, from: WEST, at: [-1005, -1280], size: 20, make: beachChalet },
  { city: SF, from: WEST, at: [-987, -1278], size: 18, make: parkChalet },
  { city: SF, from: POINT, at: [-752, -1266], size: 60, make: pointBonita },
  { city: SF, from: MARIN, at: [742, -715], size: 40, make: batterySpencer },
];
