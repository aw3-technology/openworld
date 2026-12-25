import * as THREE from 'three';
import { gather, square, toLocal } from '../geo/geometry.ts';
import type { Place, Point } from '../geo/types.ts';
import { merge, piece } from '../scene/shapes.ts';
import { arcade, around, box, cornice, drum, gable, type Geo, letters, type Made, type Make, type Making, type Tools } from './landmarks.ts';
import { CHINATOWN } from './chinatown.ts';
import { GRAND } from './grand.ts';
import { HEIGHTS } from './heights.ts';
import { HILLTOPS } from './hilltops.ts';
import { ICONS } from './icons.ts';
import { NOB_HILL } from './nobhill.ts';
import { NORTH_BEACH } from './northbeach.ts';
import { PARKS } from './park.ts';
import { GARRISON } from './garrison.ts';
import { PRESIDIO } from './presidio.ts';
import { SHORES } from './shores.ts';
import { SOUTH } from './south.ts';
import { SOUTH_BEACH } from './southbeach.ts';
import { skyline, TOWER_SIGHTS } from './towers.ts';
import { TRANSIT } from './transitcenter.ts';
import { VILLAGES } from './villages.ts';

type LatLon = [number, number];

/**
 * San Francisco's sights outside downtown. Districts overlap, so each is given in the frame of
 * one spot on the globe and stands in every district that reaches it.
 */
export interface Sight {
  city: string;
  /** The spot its coordinates count from. */
  from: LatLon;
  /** Its middle, in metres east and north of there. */
  at: Point;
  /** How far it reaches from its middle. */
  size: number;
  /** Spots to keep trees back from: metres east, north, and how wide. */
  clear?: [number, number, number][];
  /** Spots where no grass or flowers grow, given the same way. */
  bare?: [number, number, number][];
  make(t: Tools): Making;
}

const PI = Math.PI;
const SF = 'San Francisco';
const MARINA: LatLon = [37.7963, -122.4339];
const CIVIC: LatLon = [37.7747, -122.4282];
const POTRERO: LatLon = [37.7603, -122.3918];
const ROCK: LatLon = [37.8262, -122.4204];
const PARK: LatLon = [37.7729, -122.4612];
const WEST: LatLon = [37.781, -122.4988];
const DOWNTOWN: LatLon = [37.7936, -122.3975];

const chance = (n: number) => {
  const x = Math.sin(n * 127.1) * 43758.5453;
  return x - Math.floor(x);
};
/** A colour dimmed, for things that catch the light of floodlamps. */
export const shaded = (color: string, by: number) => `#${new THREE.Color(color).multiplyScalar(by).getHexString()}`;
/** An outline raised from one height to another. East and north, not yet turned. */
export function slab(ring: Point[], low: number, high: number, color: string, at: Point): Geo {
  const s = new THREE.Shape(ring.map(([e, n]) => new THREE.Vector2(e - at[0], n - at[1])));
  return piece(new THREE.ExtrudeGeometry(s, { depth: high - low, bevelEnabled: false }).rotateX(-PI / 2).translate(0, low, 0), { color });
}
/** A round shape turned from its outline: [radius, height] from the bottom up. */
export const lathe = (outline: Point[], color: string, sides = 32, shine = 0, glow?: string) => piece(new THREE.LatheGeometry(outline.map(([r, y]) => new THREE.Vector2(r, y)), sides), { color, shine, glow });
/** A fluted column with a carved top. */
export function column(h: number, r: number, x: number, z: number, y: number, color: string, sides = 12): Geo[] {
  return [
    drum(r, r * 0.84, h * 0.86, x, y + h * 0.46, z, color, sides),
    box(r * 2.7, h * 0.03, r * 2.7, x, y + h * 0.015, z, color),
    drum(r * 0.85, r * 1.45, h * 0.09, x, y + h * 0.935, z, color, sides),
    box(r * 3, h * 0.02, r * 3, x, y + h * 0.99, z, color),
  ];
}

/** Bernard Maybeck's ruin from the 1915 fair: a domed rotunda open to the sky on all sides, and its colonnades. */
function* palace({ put, features }: Tools): Generator<void, Made> {
  const group = new THREE.Group();
  const ochre = '#cfa983';
  const clay = '#b98a66';
  const rust = '#b06c47';
  const at: Point = [-1276, 734.5];
  const g: Geo[] = [];
  const INNER = 17.6;
  for (let i = 0; i < 8; i++) {
    // Piers stand at the corners, each fronted by a pair of tall columns on a plinth.
    const pier = [
      box(8.4, 26, 5, 0, 13, INNER + 2.5, ochre),
      box(9.6, 3.4, 9, 0, 1.7, INNER + 3.6, clay),
      ...[-3, 3].flatMap((x) => column(21.5, 1.05, x, INNER + 6.6, 3.4, ochre, 16)),
      box(9.4, 1.4, 8.4, 0, 25.6, INNER + 3.6, ochre),
      box(10, 0.7, 9.2, 0, 26.6, INNER + 3.8, clay),
      box(8.8, 6, 6.6, 0, 30, INNER + 2.8, ochre),
      box(9.8, 0.8, 7.8, 0, 33.4, INNER + 3, clay),
      // A great urn on every corner.
      lathe([[0, 33.8], [0.9, 33.9], [0.5, 34.6], [1.5, 36], [1.3, 37.2], [0.5, 37.6], [0, 38]], clay, 14).translate(0, 0, INNER + 4),
    ];
    // Between them, an arch as wide as a street.
    const wide = 14.4;
    const s = new THREE.Shape([new THREE.Vector2(-wide / 2, 17), new THREE.Vector2(-wide / 2, 33.6), new THREE.Vector2(wide / 2, 33.6), new THREE.Vector2(wide / 2, 17)]);
    const arch = new THREE.Path();
    arch.moveTo(-5.4, 17).lineTo(-5.4, 18).absarc(0, 18, 5.4, PI, 0, true).lineTo(5.4, 17);
    s.curves.length = 0;
    s.setFromPoints([new THREE.Vector2(-wide / 2, 17), ...arch.getPoints(20), new THREE.Vector2(wide / 2, 17), new THREE.Vector2(wide / 2, 33.6), new THREE.Vector2(-wide / 2, 33.6)]);
    const span = [
      piece(new THREE.ExtrudeGeometry(s, { depth: 3.4, bevelEnabled: false }).translate(0, 0, INNER - 0.2), { color: ochre }),
      piece(new THREE.TorusGeometry(5.7, 0.38, 6, 28, PI).translate(0, 18, INNER + 3.3), { color: clay }),
      // The carved panels above.
      box(wide - 2.6, 4.6, 0.5, 0, 29.4, INNER + 3.5, clay),
      ...Array.from({ length: 7 }, (_, k) => piece(new THREE.CapsuleGeometry(0.34, 2.1, 3, 7).translate((k - 3) * 1.55, 29.4, INNER + 3.8), { color: ochre })),
      box(wide, 0.9, 1.6, 0, 33.2, INNER + 3.6, clay),
    ];
    for (const x of pier) g.push(x.rotateY((i / 8) * PI * 2));
    for (const x of span) g.push(x.rotateY(((i + 0.5) / 8) * PI * 2));
    yield;
  }
  g.push(
    lathe([[20.4, 33], [20.4, 35], [21, 35], [21, 35.8], [18.6, 35.8], [18.6, 39.4], [19.2, 39.6], [19.2, 40.4], [17.4, 40.4]], ochre, 48),
    lathe([[17.6, 40.2], [17.3, 41.6], [16, 44], [13.6, 46.2], [10, 48], [5.4, 49.1], [0, 49.4]], rust, 48),
    // Looking up from inside, the ceiling is coffered.
    piece(new THREE.SphereGeometry(18, 40, 12, 0, PI * 2, 0, PI / 2).scale(-1, 0.75, 1).translate(0, 33, 0), { color: '#c08a63' }),
    lathe([[17.6, 32.6], [16.6, 33], [16.8, 34]], clay, 48),
    drum(26, 26, 0.3, 0, 0.15, 0, '#b8ab98', 40),
  );
  const [a, b] = [Math.cos((14 * PI) / 180), Math.sin((14 * PI) / 180)];
  group.add(put(g, at, [a, b]));
  yield;

  // The colonnades follow their real outlines: columns below, a deep band above.
  const walks = ['way/288371306', 'way/288371310', 'way/288371313', 'way/288371314'];
  for (const id of walks) {
    const ring = features.buildings.find((x) => x.id.split('#')[0] === id)?.rings[0];
    if (!ring) continue;
    const mid: Point = [ring.reduce((s, p) => s + p[0], 0) / ring.length, ring.reduce((s, p) => s + p[1], 0) / ring.length];
    const parts: Geo[] = [slab(ring, 13.6, 17.4, ochre, mid), slab(ring.map(([e, n]) => [mid[0] + (e - mid[0]) * 1.004, mid[1] + (n - mid[1]) * 1.004]), 17.4, 18.2, clay, mid)];
    let since = 2;
    const stood: Point[] = [];
    for (let i = 0; i < ring.length; i++) {
      const [p, q] = [ring[i], ring[(i + 1) % ring.length]];
      const len = Math.hypot(q[0] - p[0], q[1] - p[1]);
      for (; since < len; since += 4.2) {
        const spot: Point = [p[0] + ((q[0] - p[0]) * since) / len, p[1] + ((q[1] - p[1]) * since) / len];
        // Set in from the edge, and never two in one place.
        const inward: Point = [spot[0] + (mid[0] - spot[0]) * 0.015, spot[1] + (mid[1] - spot[1]) * 0.015];
        if (stood.some((o) => Math.hypot(o[0] - inward[0], o[1] - inward[1]) < 2.6)) continue;
        stood.push(inward);
        parts.push(...column(13.6, 0.72, inward[0] - mid[0], mid[1] - inward[1], 0, ochre, 10));
      }
      since -= len;
    }
    group.add(put(parts, mid, [1, 0]));
    yield;
  }
  return { object: group, instead: ['way/288371295', 'way/456820271', 'way/456820274', ...Array.from({ length: 23 }, (_, i) => `way/${1549377328 + i}`), ...[315, 317, 319, 321, 323, 325].map((n) => `way/288371${n}`), ...walks] };
}

/** The dome of City Hall, taller than the one on the Capitol in Washington, and the porches under it. */
function cityHall({ put }: Tools): Made {
  const stone = '#dcd9d0';
  const blue = '#5f7480';
  const gold = '#d9a92f';
  const along: Point = [0.988, 0.16];
  const g: Geo[] = [
    lathe([[18.4, 30], [18.4, 38], [19, 38.4], [19, 39.4], [16.6, 39.6]], stone, 48),
    drum(13.6, 13.6, 16, 0, 47.4, 0, '#c9c6bc', 48),
    lathe([[16.9, 54], [17.4, 54.6], [17.4, 55.8], [14.6, 56], [14.6, 60], [15.2, 60.4], [15.2, 61.2], [14.2, 61.4]], stone, 48),
    // The dome itself, in copper gone blue, with gilded ribs.
    lathe([[14.2, 61], [13.9, 63.6], [13, 66.8], [11.4, 70], [9, 72.8], [6, 74.8], [4.2, 75.4]], blue, 48, 0.25),
    lathe([[4.8, 75.2], [4.8, 76.4], [4.2, 76.6]], gold, 24, 0.7),
    drum(2.7, 2.7, 6, 0, 79.2, 0, '#3c4850', 16, 0.3),
    lathe([[3.8, 81.8], [4, 82.4], [3, 83], [2.4, 85.4], [1.2, 87.2], [0.35, 88.2], [0.3, 91], [0.02, 93.6]], blue, 20, 0.3),
    lathe([[0.7, 88], [0.8, 88.6], [0.3, 89.2], [0.25, 92], [0.02, 93.7]], gold, 10, 0.9, '#8a6414'),
  ];
  for (let i = 0; i < 24; i++) {
    const a = (i / 24) * PI * 2;
    g.push(...column(14.4, 0.62, Math.cos(a) * 15.9, Math.sin(a) * 15.9, 39.6, stone, 10));
    // Tall windows between the columns, lit at night.
    g.push(box(1.7, 9.6, 0.3, 0, 46.6, 13.6, '#28323a', 0.6, '#b98a3e').rotateY(a + PI / 24));
    g.push(box(1.3, 2.6, 0.3, 0, 58, 14.6, '#28323a', 0.6, '#b98a3e').rotateY(a + PI / 24));
  }
  for (let i = 0; i < 16; i++) {
    const rib = new THREE.CatmullRomCurve3([[14.3, 61.2], [14, 63.8], [13.1, 67], [11.5, 70.2], [9.1, 73], [6.1, 75], [4.4, 75.6]].map(([r, y]) => new THREE.Vector3(r, y, 0)));
    g.push(piece(new THREE.TubeGeometry(rib, 14, 0.2, 5), { color: gold, shine: 0.7 }).rotateY((i / 16) * PI * 2));
    if (i % 2 === 0) g.push(...column(5.6, 0.24, 3.4 * Math.cos((i / 16) * PI * 2), 3.4 * Math.sin((i / 16) * PI * 2), 76.4, '#cdd3d3', 8));
  }
  const group = new THREE.Group();
  group.add(put(g, [789.6, 507.6], along, -2));
  // The porch on each side: columns two storeys tall under a carved gable, over a rusticated base.
  for (const s of [1, -1]) {
    const front: Point = [along[1] * -s, along[0] * s];
    const mid: Point = [787.3 + along[0] * 49.6 * s, 507.6 + along[1] * 49.6 * s];
    const porch: Geo[] = [
      ...arcade(38, 9.2, 7, [{ width: 3, from: 0.2, to: 7.4, arched: true }], stone, { depth: 1.4 }),
      ...cornice(38, 9.2, 1, stone, 0.9),
      box(38, 15.4, 0.8, 0, 17.8, -1.6, '#cfccc2'),
      ...Array.from({ length: 5 }, (_, i) => box(2.6, 9, 0.2, (i - 2) * 5.6, 16.2, -1.1, '#28323a', 0.6, '#a87a38')),
      ...Array.from({ length: 6 }, (_, i) => column(15, 0.8, (i - 2.5) * 5.6, 0.9, 10.2, stone, 16)).flat(),
      box(38, 2.2, 4.2, 0, 26.4, 0, stone),
      ...cornice(38, 27.4, 1.6, stone, 1.1),
      gable(4.4, 36, 6, 28.6, stone).rotateY(PI / 2),
      ...Array.from({ length: 9 }, (_, i) => piece(new THREE.CapsuleGeometry(0.42, 2.6 - Math.abs(i - 4) * 0.5, 3, 8).translate((i - 4) * 2.5, 30.6 - Math.abs(i - 4) * 0.2, 2.4), { color: '#c9c5b8' })),
      box(9.4, 0.5, 2.6, 0, 8.8, 2, gold, 0.6),
      ...[0, 1, 2, 3, 4].map((i) => box(24 - i, 0.32, 6.5 - i * 1.1, 0, 0.16 + i * 0.32, 4.4 - i * 0.55, '#bdbab0')),
    ];
    group.add(put(porch, mid, front));
  }
  return { object: group, instead: ['way/494810783', 'way/494810785', 'way/494810787', 'way/494810790', 'way/494810820', 'way/494810823', 'way/494810826', 'way/494810839', 'way/494810841', 'relation/7261821'], of: ['relation/7261820'] };
}

/** The seven sisters of Steiner Street, all built in the 1890s by Matthew Kavanaugh. */
function paintedLadies({ put, site }: Tools): Made {
  const group = new THREE.Group();
  const along: Point = [0.157, -0.988];
  const houses: [id: number, front: Point, wall: string, trim: string, accent: string][] = [
    [261412896, [-405, 150.85], '#8fa9c0', '#f3efe4', '#33475c'],
    [261412895, [-406.25, 157.75], '#e2d2a8', '#fbf6ea', '#8a5a3a'],
    [261412900, [-407.6, 164.95], '#a9b89a', '#f1ecdd', '#54663f'],
    [261412894, [-408.4, 171.95], '#e9dfcf', '#ffffff', '#a8483f'],
    [261412879, [-409.6, 179.1], '#7f98ad', '#f0eee6', '#26384a'],
    [261412899, [-410.65, 185.6], '#d9b48f', '#f8f0e2', '#7a4a2e'],
    [261412887, [-411.6, 194.9], '#98ae9c', '#f4f0e4', '#6b3b36'],
  ];
  houses.forEach(([, front, wall, trim, accent], k) => {
    const wide = k === 6 ? 9.4 : 6.95;
    const w = wide / 2;
    const slate = '#5c5a58';
    const g: Geo[] = [
      box(wide - 0.12, 10.4, 15.4, 0, 5.2, -7.7, wall),
      // A steep roof with its gable to the street.
      gable(15.6, wide + 0.7, 4.7, 10.4, slate).rotateY(PI / 2).translate(0, 0, -7.7),
      gable(0.5, wide - 0.3, 4.4, 10.4, wall).rotateY(PI / 2).translate(0, 0, 0.12),
    ];
    // Fish-scale shingles in the gable.
    for (let r = 0; r < 7; r++) {
      const half = (w - 0.35) * (1 - (r + 1) / 8.4);
      const n = Math.max(1, Math.round((half * 2) / 0.4));
      for (let i = 0; i < n; i++) g.push(piece(new THREE.CircleGeometry(0.23, 8, PI, PI).translate(-half + (i + 0.5) * ((half * 2) / n), 11.2 + r * 0.42, 0.4 - r * 0.004), { color: r % 2 ? wall : trim }));
    }
    for (const s of [-1, 1]) {
      const len = Math.hypot(w + 0.3, 4.7);
      g.push(piece(new THREE.BoxGeometry(len, 0.34, 0.5).rotateZ(-s * Math.atan2(4.7, w + 0.3)).translate((s * (w + 0.3)) / 2, 12.75, 0.55), { color: trim }));
      for (let i = 0; i < 6; i++) g.push(piece(new THREE.SphereGeometry(0.1, 6, 5).translate(s * (w + 0.1) * (1 - (i + 0.7) / 6.6), 10.4 + 4.6 * ((i + 0.7) / 6.6) - 0.28, 0.72), { color: accent }));
    }
    g.push(piece(new THREE.CylinderGeometry(0.52, 0.52, 0.12, 20).rotateX(PI / 2).translate(0, 12.6, 0.5), { color: '#26323c', shine: 0.6, glow: '#8a6530' }), piece(new THREE.TorusGeometry(0.56, 0.1, 6, 22).translate(0, 12.6, 0.52), { color: trim }));
    const pane = (x: number, y: number, z: number, wd: number, h: number, turn = 0) => {
      const list = [box(wd, h, 0.06, 0, y, 0.03, '#242e36', 0.75, '#7a5a30'), box(wd + 0.24, 0.16, 0.2, 0, y + h / 2 + 0.06, 0.06, trim), box(wd + 0.24, 0.12, 0.24, 0, y - h / 2 - 0.06, 0.08, trim), box(wd, 0.07, 0.1, 0, y, 0.06, trim), ...[-1, 1].map((s) => box(0.12, h, 0.14, (s * (wd + 0.1)) / 2, y, 0.06, trim))];
      for (const m of list) g.push(m.rotateY(turn).translate(x, 0, z));
    };
    // The slanted bay, two storeys of it, on the left. The door and its steps are on the right.
    const bx = -w + 2.15;
    for (const [low, high] of [[2.7, 6.3], [6.5, 9.9]] as const) {
      const s = new THREE.Shape([[-1.75, 0], [1.75, 0], [0.95, 1.05], [-0.95, 1.05]].map(([x, z]) => new THREE.Vector2(x, -z)));
      g.push(piece(new THREE.ExtrudeGeometry(s, { depth: high - low, bevelEnabled: false }).rotateX(-PI / 2).translate(bx, low, 0), { color: wall }));
      const y = (low + high) / 2 + 0.15;
      pane(bx, y, 1.06, 1.25, 2.1);
      for (const q of [-1, 1]) pane(bx + q * 1.36, y, 0.54, 0.72, 2.1, q * 0.92);
      g.push(box(2.3, 0.75, 0.06, bx, low + 0.5, 1.07, accent), box(3.9, 0.22, 2.7, bx, high + 0.05, 0.02, trim), box(3.6, 0.14, 2.5, bx, high - 0.24, 0.02, accent));
      for (let i = 0; i < 7; i++) g.push(box(0.12, 0.26, 0.2, bx - 0.9 + i * 0.3, high - 0.2, 1.16, trim));
    }
    pane(w - 1.55, 8.3, 0.02, 1.05, 2);
    // Garages were dug in under the bays later on.
    g.push(box(2.6, 2.2, 0.1, bx, 1.12, 0.05, trim), ...[0, 1, 2, 3].map((i) => box(2.4, 0.42, 0.05, bx, 0.4 + i * 0.5, 0.13, accent)), box(wide - 0.1, 0.24, 0.5, 0, 2.55, 0.1, trim), box(wide - 0.1, 0.3, 0.6, 0, 10.35, 0.15, trim));
    const door = w - 1.55;
    for (let i = 0; i < 12; i++) g.push(box(1.9, 0.23 * (i + 1), 0.3, door, 0.115 * (i + 1), 3.6 - i * 0.3, '#b9b2a4'));
    for (const s of [-1, 1]) {
      g.push(...[0, 1, 2, 3].map((i) => drum(0.055, 0.055, 0.95, door + s * 0.95, 0.7 + i * 0.75, 3.4 - i * 0.98, trim, 6)));
      g.push(piece(new THREE.BoxGeometry(0.1, 0.1, 4.2).rotateX(0.655).translate(door + s * 0.95, 2.35, 1.95), { color: accent }));
      g.push(drum(0.1, 0.08, 2.7, door + s * 0.95, 4.1, 0.85, trim, 10));
    }
    g.push(box(1.05, 2.3, 0.1, door, 3.95, 0.06, accent), box(0.65, 0.9, 0.06, door, 4.4, 0.13, '#3a4750', 0.6, '#c08a40'), box(2.3, 0.3, 1.3, door, 5.6, 0.5, trim), gable(1.2, 2.3, 0.75, 5.75, accent).rotateY(PI / 2).translate(door, 0, 0.5));
    const height = Math.min(site.ground(...front), site.ground(front[0] + 0.157 * w, front[1] - 0.988 * w), site.ground(front[0] - 0.157 * w, front[1] + 0.988 * w));
    group.add(put(g, front, along, height - site.ground(...front)));
  });
  return { object: group, instead: houses.map(([id]) => `way/${id}`) };
}

/** Eight hairpins down Russian Hill, paved in brick and planted with hydrangeas in 1922. */
function* lombard({ site, stone, features }: Tools, [ox, oy]: Point): Generator<void, Made> {
  const inside = ([e, n]: Point) => e - ox > 1262 && e - ox < 1394 && n - oy > 626 && n - oy < 664;
  const path = features.roads.find((r) => r.name === 'Lombard Street' && r.width < 7 && r.points.filter(inside).length > 40)?.points ?? [];
  const road = path.filter(inside);
  if (!road.length) throw new Error('Lombard Street isn’t here.');
  const g: Geo[] = [];
  const kerbs: number[] = [];
  const brick: number[] = [];
  const side = (i: number, off: number, up: number): [number, number, number] => {
    const [a, b] = [road[Math.max(0, i - 1)], road[Math.min(road.length - 1, i + 1)]];
    const len = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
    const [e, n] = [road[i][0] + ((b[1] - a[1]) / len) * off, road[i][1] - ((b[0] - a[0]) / len) * off];
    return [e, site.floor(e, n) + up, -n];
  };
  for (let i = 1; i < road.length; i++) {
    const quad = (into: number[], l: number, r: number, up: number) => {
      const [a, b, c, d] = [side(i - 1, l, up), side(i - 1, r, up), side(i, r, up), side(i, l, up)];
      into.push(...a, ...b, ...c, ...a, ...c, ...d);
    };
    for (let k = 0; k < 5; k++) quad(brick, -2.75 + k * 1.1, -1.65 + k * 1.1, 0.13);
    quad(kerbs, -3, -2.72, 0.3);
    quad(kerbs, 2.72, 3, 0.3);
  }
  const strip = (list: number[], color: string) => {
    const s = new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(list, 3));
    s.computeVertexNormals();
    g.push(piece(s, { color }));
  };
  strip(brick, '#9a5240');
  strip(kerbs, '#c5beb0');
  yield;
  // The beds fill whatever the bricks leave.
  const [w, e] = [road[0], road[road.length - 1]];
  const len = Math.hypot(e[0] - w[0], e[1] - w[1]);
  const [ux, uy] = [(e[0] - w[0]) / len, (e[1] - w[1]) / len];
  const blooms = ['#d46a94', '#8f86cf', '#e9e4ec', '#c94f7c', '#7aa0d8', '#e7b1c4'];
  let k = 0;
  for (let d = 0; d < len; d += 1.35) for (let off = -8.2; off <= 8.2; off += 1.35) {
    k++;
    if (k % 160 === 0) yield;
    const p: Point = [w[0] + ux * d - uy * off + chance(k) * 0.7, w[1] + uy * d + ux * off + chance(k + 0.5) * 0.7];
    if (road.some((q) => Math.hypot(q[0] - p[0], q[1] - p[1]) < 3.7) || site.built(...p)) continue;
    const r = 0.55 + chance(k * 1.7) * 0.35;
    const y = site.ground(...p);
    g.push(piece(new THREE.IcosahedronGeometry(r, 1).scale(1.15, 0.85, 1.15).translate(p[0], y + r * 0.55, -p[1]), { color: ['#3f6b32', '#4a7a3a', '#35602f'][k % 3] }));
    if (chance(k * 2.3) < 0.75) {
      const color = blooms[Math.floor(d / 9 + (off > 0 ? 3 : 0)) % blooms.length];
      for (let j = 0; j < 4; j++) {
        const [a, t] = [chance(k * 3.1 + j) * PI * 2, 0.25 + chance(k * 4.3 + j) * 0.55];
        g.push(piece(new THREE.IcosahedronGeometry(0.19, 0).translate(p[0] + Math.cos(a) * r * t * 1.2, y + r * (0.55 + 0.85 * Math.sqrt(1 - t * t)), -p[1] + Math.sin(a) * r * t * 1.2), { color }));
      }
    }
  }
  yield;
  const mesh = new THREE.Mesh(merge(g), stone);
  mesh.receiveShadow = mesh.castShadow = true;
  return { object: mesh };
}

/** Where the Giants play, with the bay over the right-field wall. */
function ballpark({ put, site }: Tools): Made {
  const at: Point = [222, 2010];
  const pitch: Point[] = [[157, 2004], [163, 1995.6], [168, 1991.1], [211.7, 1961.3], [227.9, 1959.5], [237, 1952.3], [282.6, 1975.9], [277.3, 2036.2], [236.7, 2076.8], [233.7, 2077.8], [158, 2010]];
  const outer: Point[] = [[221, 2159], [146.5, 2084], [81, 2017], [70.7, 1968.3], [105, 1937], [134, 1947.4], [173, 1918.3], [212, 1942], [236, 1946], [292, 1972], [322, 1986], [316, 2047], [262, 2110]];
  const reach = (ring: Point[], a: number): number => {
    const [dx, dy] = [Math.cos(a), Math.sin(a)];
    let best = 40;
    ring.forEach((p, i) => {
      const q = ring[(i + 1) % ring.length];
      const [ex, ey] = [q[0] - p[0], q[1] - p[1]];
      const det = dx * ey - dy * ex;
      if (Math.abs(det) < 1e-9) return;
      const [px, py] = [p[0] - at[0], p[1] - at[1]];
      const t = (px * ey - py * ex) / det;
      const u = (px * dy - py * dx) / det;
      if (t > 0 && u >= 0 && u <= 1) best = t;
    });
    return best;
  };
  // Level, and just clear of the ground anywhere on the field.
  const ground = Math.max(...pitch.map((p) => site.ground(...p)), site.ground(...at));
  const brick = '#9c5a45';
  const seats = '#1f4d3c';
  const pale = '#bfb9ab';
  const g: Geo[] = [];
  const N = 144;
  const ends = Array.from({ length: N + 1 }, (_, i) => {
    const a = (i / N) * PI * 2;
    // Angles count anticlockwise from east. The bowl wraps the infield; the cove side stays low.
    const deg = (a * 180) / PI;
    const cove = deg > 262 && deg < 338;
    const bleachers = deg >= 338 || deg < 52;
    const bowl = !cove && !bleachers;
    const ease = bowl ? Math.min(1, Math.min(deg - 52, 262 - deg) / 7 + 0.35) : 1;
    return { a, inner: reach(pitch, a) + 2.2, out: Math.max(reach(outer, a), reach(pitch, a) + 7), cove, bowl, ease };
  });
  const lines: Record<string, number[]> = { [seats]: [], [pale]: [], [brick]: [], '#54584f': [], '#2b3036': [] };
  type Row = [t: number, y: number];
  const spot = (e: (typeof ends)[number], [t, y]: Row) => {
    const r = e.inner + (e.out - e.inner) * t;
    return [Math.cos(e.a) * r, y, -Math.sin(e.a) * r];
  };
  const band = (i: number, from: (e: (typeof ends)[number]) => Row, to: (e: (typeof ends)[number]) => Row, color: string) => {
    const [p, q] = [ends[i], ends[i + 1]];
    const [a, b, c, d] = [spot(p, from(p)), spot(q, from(q)), spot(q, to(q)), spot(p, to(p))];
    lines[color].push(...a, ...c, ...b, ...a, ...d, ...c);
  };
  for (let i = 0; i < N; i++) {
    const e = ends[i];
    const h = (y: number) => (x: (typeof ends)[number]) => y * (x.bowl ? x.ease : 1);
    const row = (t: number, y: number) => (x: (typeof ends)[number]): Row => [t, h(y)(x)];
    band(i, () => [0, 0], () => [0, e.cove ? 5.6 : 1.4], e.cove ? brick : seats);
    if (e.bowl) {
      // Three decks, with rows you can make out.
      const decks: [Row, Row][] = [[[0, 1.4], [0.44, 11]], [[0.4, 14.5], [0.66, 21.5]], [[0.6, 25.5], [0.96, 39]]];
      for (const [[t0, y0], [t1, y1]] of decks) {
        const rows = 9;
        for (let k = 0; k < rows; k++) {
          const [ta, tb] = [t0 + ((t1 - t0) * k) / rows, t0 + ((t1 - t0) * (k + 1)) / rows];
          const [ya, yb] = [y0 + ((y1 - y0) * k) / rows, y0 + ((y1 - y0) * (k + 1)) / rows];
          // An aisle every few bays.
          const aisle = i % 6 === 0;
          band(i, row(ta, ya), row(tb, ya), aisle ? pale : '#54584f');
          band(i, row(tb, ya), row(tb, yb), aisle ? pale : seats);
        }
      }
      band(i, row(0.44, 11), row(0.44, 14.5), '#2b3036');
      band(i, row(0.4, 13.2), row(0.4, 15.4), pale);
      band(i, row(0.66, 21.5), row(0.66, 25.5), '#2b3036');
      band(i, row(0.6, 24.4), row(0.6, 26.6), pale);
      // The brick front to the street.
      band(i, row(0.96, 39), row(0.96, 41), pale);
      band(i, row(0.96, 41), row(1, 41), pale);
      band(i, row(1, 41), row(1, 24), '#54584f');
      band(i, row(1, 24), row(1, 0), brick);
    } else {
      band(i, () => [0, e.cove ? 5.6 : 1.4], () => [e.cove ? 1 : 0.75, e.cove ? 5.6 : 8], e.cove ? pale : seats);
      band(i, () => [e.cove ? 1 : 0.75, e.cove ? 5.6 : 8], () => [1, e.cove ? 6.6 : 8], pale);
      band(i, () => [1, e.cove ? 6.6 : 8], () => [1, 0], brick);
    }
    // Arches in the brick, all the way round.
    if (i % 2 === 0) {
      const r = e.out + 0.15;
      const tall = e.bowl ? 9 : 4;
      g.push(piece(new THREE.BoxGeometry(3, tall, 0.4).translate(0, tall / 2, r).rotateY(e.a + PI / 2 + PI / N), { color: '#2a2e31', shine: 0.4, glow: '#8a6233' }), box(3.6, 0.4, 0.7, 0, tall + 0.2, r, pale).rotateY(e.a + PI / 2 + PI / N));
      if (e.bowl) g.push(box(2.6, 5, 0.4, 0, 15.6, r, '#2a2e31', 0.4, '#8a6233').rotateY(e.a + PI / 2 + PI / N));
    }
  }
  for (const [color, list] of Object.entries(lines)) {
    if (!list.length) continue;
    // Seen from both sides.
    const two = [...list];
    for (let i = 0; i < list.length; i += 9) two.push(...list.slice(i, i + 3), ...list.slice(i + 6, i + 9), ...list.slice(i + 3, i + 6));
    const s = new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(two, 3));
    s.computeVertexNormals();
    g.push(piece(s, { color, glow: shaded(color, 0.12) }));
  }

  // The field: mown stripes, the dirt, the bases and the lines. Home plate is in the west corner.
  const home: Point = [170, 2004.5];
  const local = ([e, n]: Point): Point => [e - at[0], n - at[1]];
  const flat = (ring: Point[], y: number, color: string) => g.push(piece(new THREE.ShapeGeometry(new THREE.Shape(ring.map((p) => new THREE.Vector2(...local(p)))), 24).rotateX(-PI / 2).translate(0, y, 0), { color, glow: shaded(color, 0.42) }));
  const aim = Math.atan2(2013 - home[1], 280 - home[0]);
  const from = (d: number, a: number): Point => [home[0] + Math.cos(aim + a) * d, home[1] + Math.sin(aim + a) * d];
  const field = ends.slice(0, -1).map((e): Point => [at[0] + Math.cos(e.a) * (e.inner + 0.3), at[1] + Math.sin(e.a) * (e.inner + 0.3)]);
  flat(field, 0.12, '#a2714c');
  const lawn = ends.slice(0, -1).map((e): Point => [at[0] + Math.cos(e.a) * (e.inner - 4.2), at[1] + Math.sin(e.a) * (e.inner - 4.2)]);
  flat(lawn, 0.16, '#3f7a35');
  for (let i = -7; i <= 7; i += 2) {
    const a = (i / 7) * 0.62;
    const wedge: Point[] = [from(34, a - 0.044), ...[a - 0.044, a, a + 0.044].map((x) => from(Math.max(40, Math.min(108, reachFrom(lawn, home, aim + x) - 1)), x)), from(34, a + 0.044)];
    flat(wedge, 0.19, '#4d8c40');
  }
  const arc = (d: number, c: Point, a0: number, a1: number, n = 20) => Array.from({ length: n + 1 }, (_, i): Point => [c[0] + Math.cos(a0 + ((a1 - a0) * i) / n) * d, c[1] + Math.sin(a0 + ((a1 - a0) * i) / n) * d]);
  flat([from(2, PI), ...arc(29, from(18.4, 0), aim - 1.25, aim + 1.25)], 0.22, '#a2714c');
  const q = PI / 4;
  const inner = [from(4.5, 0), from(25.5, -q * 0.86), from(35, 0), from(25.5, q * 0.86)];
  flat(inner, 0.25, '#478339');
  flat(arc(2.75, from(18.4, 0), 0, PI * 2), 0.32, '#a2714c');
  flat(arc(4, home, 0, PI * 2), 0.27, '#a2714c');
  for (const a of [-q, q]) {
    const [p, r] = [from(1, a), from(Math.max(40, reachFrom(lawn, home, aim + a)), a)];
    const [nx, ny] = [-(r[1] - p[1]), r[0] - p[0]].map((v) => (v / Math.hypot(r[0] - p[0], r[1] - p[1])) * 0.09);
    flat([[p[0] - nx, p[1] - ny], [r[0] - nx, r[1] - ny], [r[0] + nx, r[1] + ny], [p[0] + nx, p[1] + ny]], 0.34, '#f4f2ea');
  }
  for (const [d, a] of [[27.4, -q], [38.8, 0], [27.4, q], [0, 0]] as const) {
    const [x, y] = local(from(d, a));
    g.push(box(0.6, 0.12, 0.6, x, 0.36, -y, '#ffffff'));
  }
  // Light towers.
  for (const deg of [62, 100, 140, 185, 225, 255]) {
    const e = ends[Math.round((deg / 360) * N)];
    const lamp = [box(1, 52, 1, 0, 26, 0, '#8f949a'), box(13, 6, 1, 0, 53, 0, '#6d7277'), ...Array.from({ length: 24 }, (_, i) => box(1.1, 1.1, 0.3, -5.2 + (i % 8) * 1.5, 51 + Math.floor(i / 8) * 1.9, -0.6, '#f7f6ee', 0.5, '#fff4d8'))];
    for (const m of lamp) g.push(m.translate(0, 0, e.out - 2).rotateY(e.a + PI / 2));
  }
  // The scoreboard over centre field.
  const board = [box(44, 17, 3, 0, 19, 0, '#26302d'), box(40, 11.5, 0.3, 0, 18, -1.7, '#122029', 0.3, '#24506a'), box(3, 11, 2, -14, 5.5, 0, '#6d7277'), box(3, 11, 2, 14, 5.5, 0, '#6d7277'), box(30, 1.2, 0.3, 0, 26, -1.7, '#d8622a', 0, '#c4541c')];
  for (const m of board) g.push(m.translate(0, 0, reach(outer, 0.09) - 3).rotateY(0.09 + PI / 2));
  // The old-time glove and the slide shaped like a bottle, over left field.
  const left = 0.62;
  const far = (reach(pitch, left) + reach(outer, left)) / 2 + 4;
  const glove = [
    piece(new THREE.SphereGeometry(4, 20, 14).scale(1.05, 1, 0.45).translate(0, 13, 0), { color: '#8a5a34' }),
    ...[-3, -1.1, 0.8, 2.7].map((x, i) => piece(new THREE.CapsuleGeometry(0.95, 4.2, 5, 12).rotateZ(-x * 0.07).translate(x * 1.05, 18 + (i % 3 ? 0.5 : 0), 0), { color: '#94633b' })),
    piece(new THREE.CapsuleGeometry(1, 3, 5, 12).rotateZ(0.8).translate(-4.6, 14.5, 0), { color: '#94633b' }), box(1.4, 9.5, 1.4, 0, 4.7, 0, '#6d7277'),
  ];
  for (const m of glove) g.push(m.translate(6, 0, far).rotateY(left + PI / 2));
  const bottle = [lathe([[0, 0], [1.9, 0], [2, 7], [1.7, 8.4], [2, 12], [1.7, 15], [0.8, 19], [0.7, 22], [0.85, 22.2], [0, 22.6]], '#5a7f6c', 20, 0.6, '#3a5a2c').rotateZ(0.9).translate(-6, 8, 0)];
  for (const m of bottle) g.push(m.translate(0, 0, far).rotateY(left + PI / 2));
  const object = put(g, at, [1, 0]);
  object.position.y = ground + 0.05;
  return { object, instead: ['relation/7330762', 'way/499568642', 'way/499568643', 'way/499568644', 'way/499568645', 'way/499568646', 'way/499568647', 'way/499568648', 'way/499568649'] };
}
/** How far you can go from a point in a direction before leaving a ring. */
function reachFrom(ring: Point[], [x, y]: Point, a: number): number {
  const [dx, dy] = [Math.cos(a), Math.sin(a)];
  let best = 0;
  ring.forEach((p, i) => {
    const q = ring[(i + 1) % ring.length];
    const [ex, ey] = [q[0] - p[0], q[1] - p[1]];
    const det = dx * ey - dy * ex;
    if (Math.abs(det) < 1e-9) return;
    const t = ((p[0] - x) * ey - (p[1] - y) * ex) / det;
    const u = ((p[0] - x) * dy - (p[1] - y) * dx) / det;
    if (t > best && u >= 0 && u <= 1) best = t;
  });
  return best;
}

/** The sea lions who moved in to Pier 39 in 1990 and never left, on their floating rafts, with the carousel and the sign. */
function pier39({ put, stone, site }: Tools, [ox, oy]: Point): Made {
  const group = new THREE.Group();
  // The rafts float beside the pier, in rows.
  const rafts = new THREE.Group();
  const wood: Geo[] = [];
  const beds: [x: number, z: number][] = [];
  for (let r = 0; r < 4; r++) for (let c = 0; c < 5; c++) {
    if (chance(r * 5 + c + 0.3) < 0.12) continue;
    const [x, z] = [c * 4.6 - 9.2, r * 7 - 10.5];
    beds.push([x, z]);
    wood.push(box(3.8, 0.5, 4.6, x, 0.35, z, '#8b7a63'), ...Array.from({ length: 9 }, (_, i) => box(3.8, 0.06, 0.42, x, 0.63, z - 2.05 + i * 0.51, i % 2 ? '#a08d72' : '#93815f')));
  }
  const deck = new THREE.Mesh(merge(wood), stone);
  deck.castShadow = deck.receiveShadow = true;
  rafts.add(deck);
  rafts.position.set(ox - 1205, 0.2, -(oy + 1815));
  rafts.rotation.y = Math.atan2(0.91, -0.41) + PI / 2;
  group.add(rafts);

  const fur = '#5e4632';
  const lion = (up: boolean): Geo[] => {
    const spine = new THREE.CatmullRomCurve3((up ? [[-1.15, 0.12], [-0.7, 0.26], [-0.1, 0.4], [0.4, 0.75], [0.6, 1.2], [0.85, 1.42]] : [[-1.2, 0.12], [-0.7, 0.26], [0, 0.36], [0.55, 0.32], [0.9, 0.24], [1.2, 0.2]]).map(([x, y]) => new THREE.Vector3(x, y, 0)));
    const body = new THREE.TubeGeometry(spine, 18, 1, 12);
    const p = body.getAttribute('position');
    const [c, v] = [new THREE.Vector3(), new THREE.Vector3()];
    for (let i = 0; i < p.count; i++) {
      const t = Math.floor(i / 13) / 18;
      const fat = 0.05 + 0.36 * Math.sin(Math.min(1, t * 1.25 + 0.08) * PI * 0.78) ** 1.2 * (t > 0.66 ? 1 - (t - 0.66) * 1.55 : 1);
      spine.getPointAt(t, c);
      v.fromBufferAttribute(p, i).sub(c).multiplyScalar(fat).add(c);
      p.setXYZ(i, v.x, Math.max(0.01, v.y), v.z);
    }
    body.computeVertexNormals();
    const [hx, hy] = up ? [0.92, 1.45] : [1.26, 0.2];
    const g = [piece(body, { color: fur, shine: 0.35 }), piece(new THREE.SphereGeometry(0.19, 12, 9).scale(1.25, 0.95, 0.9).translate(hx, hy, 0), { color: fur, shine: 0.35 }), piece(new THREE.ConeGeometry(0.11, 0.24, 10).rotateZ(-PI / 2).translate(hx + 0.26, hy - 0.02, 0), { color: '#453222', shine: 0.35 })];
    for (const s of [-1, 1]) g.push(piece(new THREE.SphereGeometry(0.2, 10, 6).scale(1.5, 0.16, 0.7).rotateY(s * 0.8).translate(0.28, up ? 0.1 : 0.08, s * 0.42), { color: '#3f2e20', shine: 0.35 }), piece(new THREE.SphereGeometry(0.03, 6, 5).translate(hx + 0.1, hy + 0.06, s * 0.13), { color: '#0c0a08', shine: 1 }), piece(new THREE.SphereGeometry(0.15, 8, 5).scale(1.4, 0.2, 0.6).translate(-1.25, 0.08, s * 0.14), { color: '#3f2e20', shine: 0.35 }));
    return g;
  };
  const herds = [false, true].map((up) => {
    const list = beds.flatMap(([x, z], b) => Array.from({ length: 5 }, (_, i) => ({ x: x + (chance(b * 7 + i) - 0.5) * 2.2, z: z - 1.7 + i * 0.85, turn: (chance(b * 11 + i) - 0.5) * 1.1 + (i % 2 ? PI : 0), size: 0.72 + chance(b * 13 + i) * 0.5, seed: chance(b * 17 + i) * 40, up: chance(b * 19 + i) < 0.27, on: chance(b * 23 + i) < 0.82 })).filter((l) => l.on && l.up === up));
    const mesh = new THREE.InstancedMesh(merge(lion(up)), stone, list.length);
    mesh.castShadow = true;
    mesh.frustumCulled = false;
    rafts.add(mesh);
    return { list, mesh, up };
  });
  const m = new THREE.Matrix4();
  const turn = new THREE.Quaternion();
  const euler = new THREE.Euler();

  // Two storeys of painted horses in the middle of the pier.
  const ride = new THREE.Group();
  const spin = new THREE.Group();
  const frame: Geo[] = [drum(4.6, 4.6, 0.5, 0, 0.25, 0, '#a8433a', 32), drum(0.9, 0.9, 7.4, 0, 3.9, 0, '#e9dfc8', 16), lathe([[5.2, 7.2], [5.4, 7.6], [5.2, 8.3], [3, 9.6], [0.5, 10.8], [0.25, 11.6], [0, 11.7]], '#d9b36a', 24, 0.3, '#5a3a14')];
  const horses: Geo[] = [drum(4.4, 4.4, 0.15, 0, 3.95, 0, '#e9dfc8', 32)];
  for (let i = 0; i < 24; i++) {
    const a = (i / 24) * PI * 2;
    frame.push(box(0.9, 0.7, 0.12, 0, 7.7, 5.35, i % 2 ? '#c23b3b' : '#f3ecd9', 0.2, '#ffcf80').rotateY(a));
    if (i % 2) continue;
    for (const y of [0.55, 4.1]) {
      const coat = ['#f2eee4', '#7b4a2c', '#2f2a28', '#d8c29a'][(i / 2 + (y > 1 ? 1 : 0)) % 4];
      const horse = [piece(new THREE.CapsuleGeometry(0.24, 0.7, 4, 10).rotateZ(PI / 2).translate(0, 1.25, 0), { color: coat }), piece(new THREE.CapsuleGeometry(0.12, 0.45, 3, 8).rotateZ(-0.6).translate(0.55, 1.6, 0), { color: coat }), piece(new THREE.CapsuleGeometry(0.1, 0.25, 3, 8).rotateZ(-1.9).translate(0.78, 1.8, 0), { color: coat }), box(0.4, 0.1, 0.52, 0, 1.52, 0, '#b8332f'), drum(0.035, 0.035, 3.3, 0.05, 1.7, 0, '#d9b33c', 6, 0.8), ...[[-0.35, 0.12], [-0.35, -0.12], [0.35, 0.12], [0.35, -0.12]].map(([x, z]) => piece(new THREE.CapsuleGeometry(0.055, 0.6, 2, 6).rotateZ(x).translate(x * 1.2, 0.8, z), { color: coat }))];
      for (const h of horses.length ? horse : []) horses.push(h.translate(0, y, 3.5).rotateY(a));
    }
  }
  const horsesMesh = new THREE.Mesh(merge(horses), stone);
  horsesMesh.castShadow = true;
  spin.add(horsesMesh);
  const frameMesh = new THREE.Mesh(merge(frame), stone);
  frameMesh.castShadow = true;
  ride.add(frameMesh, spin);
  group.add(put(ride, [-1133.5, 1806], [1, 0]));
  // The sign over the way in.
  const sign: Geo[] = [box(0.6, 7, 0.6, -6.6, 3.5, 0, '#5a4634'), box(0.6, 7, 0.6, 6.6, 3.5, 0, '#5a4634'), box(14.4, 2.6, 0.5, 0, 7.6, 0, '#1f4f86')];
  const gate = put(sign, [-1147, 1702], [0.988, 0.153]);
  for (const s of [1, -1]) {
    const text = letters('PIER 39', 8.4, 1.9, site.night, '#f6f1e2', '#ffd58a');
    text.position.set(0, 7.65, s * 0.28);
    text.rotation.y = s > 0 ? 0 : PI;
    gate.add(text);
  }
  group.add(gate);
  let last = -1;
  return {
    object: group,
    update({ seconds, focus }) {
      spin.rotation.y = seconds * 0.35;
      if (last >= 0 && Math.hypot(focus.x - rafts.position.x, focus.z - rafts.position.z) > 420) return;
      last = seconds;
      rafts.position.y = 0.2 + Math.sin(seconds * 0.7) * 0.05;
      for (const { list, mesh, up } of herds) {
        list.forEach((l, i) => {
          // They breathe, sway and now and then throw their heads back to bark.
          const bark = up && Math.sin(seconds * 0.23 + l.seed) > 0.55 ? Math.abs(Math.sin(seconds * 5 + l.seed)) * 0.09 : 0;
          const breath = 1 + Math.sin(seconds * 1.4 + l.seed) * 0.02;
          euler.set(0, l.turn + (up ? Math.sin(seconds * 0.4 + l.seed) * 0.25 : 0), bark);
          m.compose(new THREE.Vector3(l.x, 0.66, l.z), turn.setFromEuler(euler), new THREE.Vector3(l.size, l.size * breath, l.size * breath));
          mesh.setMatrixAt(i, m);
        });
        mesh.instanceMatrix.needsUpdate = true;
      }
    },
  };
}

/** The Rock: the lighthouse, the water tower still painted from the 1969 occupation, and a guard tower. */
function alcatraz({ put, site }: Tools): Made {
  const group = new THREE.Group();
  const grey = '#cdc8bb';
  const light: Geo[] = [
    lathe([[2.5, 0], [2.4, 1.2], [1.9, 1.4], [1.45, 20], [1.9, 20.6], [2.3, 21], [2.3, 21.5], [0, 21.5]], grey, 8),
    drum(1.15, 1.15, 2.6, 0, 22.8, 0, '#7d97a0', 12, 0.8),
    lathe([[1.55, 24], [1.5, 24.3], [0.7, 25.4], [0.2, 25.8], [0.12, 26.8], [0, 26.8]], '#6e3b2e', 12),
    ...Array.from({ length: 12 }, (_, i) => drum(0.04, 0.04, 1, Math.cos((i / 12) * PI * 2) * 2.15, 22, Math.sin((i / 12) * PI * 2) * 2.15, '#3c3f41', 5)),
    piece(new THREE.TorusGeometry(2.15, 0.05, 5, 24).rotateX(PI / 2).translate(0, 22.5, 0), { color: '#3c3f41' }),
    ...[5, 10, 15].map((y) => box(0.6, 1.1, 0.2, 0, y, 2 - y * 0.03, '#2b3338', 0.5)),
  ];
  const house = put(light, [-166.5, 6], [1, 0]);
  // One flash every five seconds, as it has since 1909.
  const lamp = new THREE.Mesh(new THREE.SphereGeometry(0.7, 12, 10).translate(0, 22.9, 0), new THREE.MeshBasicMaterial({ color: '#fff3cf', toneMapped: false }));
  const beam = new THREE.Mesh(
    new THREE.ConeGeometry(9, 240, 20, 1, true).translate(0, -120, 0).rotateZ(PI / 2),
    new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, uniforms: { on: { value: 0 } }, vertexShader: 'varying float vFar; void main() { vFar = length(position) / 240.0; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }', fragmentShader: 'uniform float on; varying float vFar; void main() { gl_FragColor = vec4(1.0, 0.94, 0.78, on * 0.16 * pow(max(0.0, 1.0 - vFar), 2.0)); }' }),
  );
  beam.position.y = 22.9;
  house.add(lamp, beam);
  group.add(house);

  const steel = '#8e9189';
  const tank: Geo[] = [lathe([[0, 19], [3, 19.4], [5.4, 20.6], [5.6, 21.4], [5.6, 27.4], [5.8, 27.5], [3.4, 29], [0.5, 29.9], [0, 30]], '#b9b7ab', 28), drum(0.5, 0.5, 19, 0, 9.5, 0, steel, 10), drum(6.5, 6.5, 0.2, 0, 21, 0, steel, 28), piece(new THREE.TorusGeometry(6.4, 0.06, 5, 36).rotateX(PI / 2).translate(0, 22.1, 0), { color: steel })];
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * PI * 2;
    const b = ((i + 1) / 6) * PI * 2;
    const leg = (x: number, y: number): THREE.Vector3 => new THREE.Vector3(Math.cos(x) * (7.4 - y * 0.09), y, Math.sin(x) * (7.4 - y * 0.09));
    const strut = (p: THREE.Vector3, q: THREE.Vector3, r: number) => {
      const d = q.clone().sub(p);
      tank.push(piece(new THREE.CylinderGeometry(r, r, d.length(), 7).applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.clone().normalize())).translate((p.x + q.x) / 2, (p.y + q.y) / 2, (p.z + q.z) / 2), { color: steel }));
    };
    strut(leg(a, 0), leg(a, 21), 0.28);
    for (const y of [0.5, 7, 13.5]) {
      strut(leg(a, y), leg(b, y + 6.5), 0.07);
      strut(leg(b, y), leg(a, y + 6.5), 0.07);
      strut(leg(a, y + 6.5), leg(b, y + 6.5), 0.13);
    }
  }
  const tower = put(tank, [-310, 152.5], [1, 0]);
  ['PEACE AND FREEDOM', 'WELCOME', 'HOME OF THE FREE', 'INDIAN LAND'].forEach((t, i) => {
    const text = letters(t, t.length * 0.52, 1, site.night, '#a8322a', '#000000');
    // Bent round the tank.
    const g = new THREE.PlaneGeometry(t.length * 0.52, 1.05, 24, 1);
    const p = g.getAttribute('position');
    for (let k = 0; k < p.count; k++) p.setXYZ(k, Math.sin(p.getX(k) / 5.66) * 5.66, p.getY(k) + 26.4 - i * 1.3, Math.cos(p.getX(k) / 5.66) * 5.66);
    text.geometry = g;
    text.rotation.y = 0.5;
    tower.add(text);
  });
  group.add(tower);
  const post: Geo[] = [...[[-1.6, -1.6], [1.6, -1.6], [1.6, 1.6], [-1.6, 1.6]].map(([x, z]) => box(0.28, 11, 0.28, x, 5.5, z, steel)), ...[2.6, 5.4, 8.2].flatMap((y) => around([box(3.3, 0.14, 0.14, 0, y, 1.6, steel), piece(new THREE.BoxGeometry(4.2, 0.1, 0.1).rotateZ(0.7).translate(0, y + 1.4, 1.6), { color: steel })])), box(5.2, 0.25, 5.2, 0, 11, 0, steel), ...around([box(3.4, 1.1, 0.12, 0, 11.7, 1.7, grey), box(3.2, 1.3, 0.08, 0, 12.9, 1.68, '#38474f', 0.8), box(5.1, 0.06, 0.06, 0, 12.1, 2.55, steel)]), piece(new THREE.ConeGeometry(3.1, 1.2, 4).rotateY(PI / 4).translate(0, 14.2, 0), { color: '#7a4a3a' })];
  group.add(put(post, [-122.9, 97.6], [0.82, 0.57]));
  return {
    object: group,
    instead: ['way/99202294', 'way/660870452', 'way/1056707180'],
    update({ seconds, night }) {
      const t = seconds % 5;
      beam.rotation.y = -((t / 5) * PI * 2);
      (beam.material as THREE.ShaderMaterial).uniforms.on.value = night;
      beam.visible = night > 0.05;
      lamp.scale.setScalar(t < 0.6 ? 1 + night * 1.4 : 0.6);
    },
  };
}

/** A mill that once pumped water for Golden Gate Park. */
function windmill(at: Point, id: string, tall: number, span: number, facing: number, wall: string, cap: string) {
  return ({ put }: Tools): Made => {
    const r = tall * 0.27;
    const g: Geo[] = [
      lathe([[r * 1.12, 0], [r * 1.1, 3.4], [r * 1.02, 3.6]], '#a49b8b', 8),
      lathe([[r, 3.4], [r * 0.52, tall], [0, tall]], wall, 8),
      ...Array.from({ length: Math.floor((tall - 5) / 0.8) }, (_, i) => {
        // Rows of shingles.
        const t = (i * 0.8) / (tall - 3.4);
        return drum(r * (1 - 0.48 * t) + 0.07, r * (1 - 0.48 * t) - 0.02, 0.14, 0, 3.7 + i * 0.8, 0, wall, 8);
      }),
      lathe([[r * 1.45, 6.4], [r * 1.45, 6.7], [r * 0.85, 6.7]], '#7a6a55', 8),
      ...Array.from({ length: 24 }, (_, i) => drum(0.05, 0.05, 1.1, Math.cos((i / 24) * PI * 2) * r * 1.36, 7.2, Math.sin((i / 24) * PI * 2) * r * 1.36, '#efeade', 5)),
      piece(new THREE.TorusGeometry(r * 1.36, 0.06, 5, 32).rotateX(PI / 2).translate(0, 7.8, 0), { color: '#efeade' }),
      piece(new THREE.SphereGeometry(r * 0.62, 18, 10, 0, PI * 2, 0, PI / 2).scale(1, 1.05, 1.25).translate(0, tall, 0), { color: cap }),
      box(1.4, 2.4, 0.3, 0, 1.3, r * 1.05, '#4a3524'),
      ...[9, 14, 18].filter((y) => y < tall - 2).map((y) => box(0.9, 1.3, 0.2, 0, y, r * (1 - 0.48 * ((y - 3.4) / (tall - 3.4))) * 0.93, '#27313a', 0.6, '#8a6233')),
      piece(new THREE.CylinderGeometry(0.4, 0.4, r * 1.5, 12).rotateX(PI / 2).translate(0, tall + 0.5, r * 0.8), { color: '#5b4330' }),
    ];
    const sails: Geo[] = [piece(new THREE.CylinderGeometry(0.75, 0.75, 0.8, 14).rotateX(PI / 2), { color: '#5b4330' })];
    for (let i = 0; i < 4; i++) {
      const arm: Geo[] = [box(0.34, span / 2, 0.3, 0, span / 4, 0, '#efeade')];
      const lattice = span / 2 - 3;
      for (let k = 0; k <= 16; k++) arm.push(box(2.3, 0.08, 0.08, 0.75, 2.6 + (k / 16) * lattice, 0.05, '#efeade'));
      for (const x of [-0.4, 0.7, 1.3, 1.9]) arm.push(box(0.08, lattice, 0.08, x, 2.6 + lattice / 2, 0.05, '#efeade'));
      for (const a of arm) sails.push(a.rotateY(0.18).rotateZ((i / 4) * PI * 2));
    }
    const mill = put(g, at, [Math.cos(facing), Math.sin(facing)]);
    const wheel = new THREE.Mesh(merge(sails), (mill as THREE.Mesh).material as THREE.Material);
    wheel.castShadow = true;
    wheel.position.set(0, tall + 0.5, r * 1.55 + 0.5);
    mill.add(wheel);
    return { object: mill, instead: [id], update: ({ seconds, weather }) => (wheel.rotation.z = -((seconds * 0.35 * (weather && weather.wind < 1 ? 0.3 : 1)) % (PI * 2))) };
  };
}

/** The oldest building in Golden Gate Park: a Victorian glasshouse from 1879. */
function conservatory({ put, site }: Tools): Made {
  const white = '#f3f2ec';
  const glass = '#cfe0de';
  const g: Geo[] = [];
  /** A long glass vault with white ribs. */
  const vault = (long: number, wide: number, wall: number, x: number, z: number, turn = 0) => {
    const list: Geo[] = [box(long, 1, wide, 0, 0.5, 0, white), box(long, wall - 1, wide - 0.3, 0, (wall + 1) / 2, 0, glass, 0.85, '#6a7a42')];
    list.push(piece(new THREE.CylinderGeometry(wide / 2 - 0.15, wide / 2 - 0.15, long, 24, 1, false, 0, PI).rotateZ(PI / 2).scale(1, 0.85, 1).translate(0, wall, 0), { color: glass, shine: 0.85, glow: '#6a7a42' }));
    const n = Math.round(long / 1.5);
    for (let i = 0; i <= n; i++) {
      const px = -long / 2 + (long * i) / n;
      list.push(piece(new THREE.TorusGeometry(wide / 2, i % 4 ? 0.05 : 0.13, 4, 20, PI).scale(1, 0.85, 1).rotateY(PI / 2).translate(px, wall, 0), { color: white }));
      for (const s of [-1, 1]) list.push(box(i % 4 ? 0.1 : 0.26, wall, 0.14, px, wall / 2, (s * wide) / 2, white));
    }
    for (const s of [-1, 1]) list.push(box(long + 0.2, 0.3, 0.4, 0, wall, (s * wide) / 2, white));
    for (const a of [0.5, 1, PI / 2, PI - 1, PI - 0.5]) list.push(box(long, 0.08, 0.08, 0, wall + Math.sin(a) * (wide / 2) * 0.85, Math.cos(a) * (wide / 2), white));
    for (const s of [-1, 1]) list.push(piece(new THREE.CircleGeometry(wide / 2, 20, 0, PI).scale(1, 0.85, 1).rotateY((s * PI) / 2).translate((s * long) / 2, wall, 0), { color: glass, shine: 0.8, glow: '#6a7a42' }));
    for (const m of list) g.push(m.rotateY(turn).translate(x, 0, z));
  };
  vault(66, 9.4, 3.6, 0, 0);
  for (const s of [-1, 1]) {
    vault(30, 9.4, 3.6, s * 32.5, 5, PI / 2);
    g.push(lathe([[4.9, 7.4], [4.9, 8.4], [4.4, 9.6], [2.8, 11], [1, 11.8], [0.3, 12.4], [0, 13.4]], glass, 16, 0.85, '#6a7a42').translate(s * 32.5, 0, 0));
    for (let i = 0; i < 16; i++) g.push(piece(new THREE.BoxGeometry(0.1, 1.2, 0.1).translate(0, 8, 4.95).rotateY((i / 16) * PI * 2).translate(s * 32.5, 0, 0), { color: white }));
  }
  // The big dome over the palms.
  const shape: Point[] = [[9.2, 0], [9.2, 7.4], [8.6, 7.8], [8.6, 10], [8.2, 12], [6.9, 14.2], [4.6, 15.9], [2, 16.7], [2, 17.8], [1.4, 18.6], [0, 19.2]];
  g.push(lathe(shape, glass, 24, 0.85, '#7c8a4a'), lathe([[9.35, 7.2], [9.6, 7.6], [9.3, 8]], white, 24), lathe([[8.7, 9.8], [8.95, 10.1], [8.6, 10.4]], white, 24), lathe([[2.1, 16.6], [2.35, 16.8], [2.1, 17]], white, 16), drum(0.08, 0.05, 2.6, 0, 20.3, 0, white, 6), drum(9.45, 9.45, 1, 0, 0.5, 0, white, 24));
  for (let i = 0; i < 24; i++) {
    const rib = new THREE.CatmullRomCurve3(shape.slice(1, 8).map(([r, y]) => new THREE.Vector3(r + 0.05, y, 0)));
    g.push(piece(new THREE.TubeGeometry(rib, 14, i % 3 ? 0.05 : 0.11, 4), { color: white }).rotateY((i / 24) * PI * 2), box(i % 3 ? 0.1 : 0.24, 7.4, 0.14, 0, 3.7, 9.22, white).rotateY((i / 24) * PI * 2));
  }
  // The porch.
  vault(9, 6.4, 3.6, 0, 11.5, PI / 2);
  g.push(gable(0.5, 7.2, 2.6, 5.6, white).rotateY(PI / 2).translate(0, 0, 16.2), box(2.2, 3, 0.2, 0, 1.6, 16.1, '#5c4632', 0.3), ...[0, 1, 2, 3].map((i) => box(9 - i * 0.5, 0.2, 3 - i * 0.6, 0, 0.1 + i * 0.2, 17.8 - i * 0.3, '#bdb7a9')));
  const front: Point = [-0.995, -0.1];
  const low = Math.min(site.ground(56, -36), site.ground(118, -32), site.ground(87, -32));
  return { object: put(g, [87, -30], front, low - site.ground(87, -30)), instead: ['way/30675038', 'way/906618461', 'way/906618462'] };
}

const SIGHTS: Sight[] = [
  { city: SF, from: MARINA, at: [-1276, 734], size: 120, make: palace },
  { city: SF, from: CIVIC, at: [789, 508], size: 70, make: cityHall },
  { city: SF, from: CIVIC, at: [-401, 172], size: 30, make: paintedLadies },
  { city: SF, from: MARINA, at: [1328, 645], size: 72, clear: Array.from({ length: 15 }, (_, i): [number, number, number] => [1266 + i * 9, 632 + i * 1.5, 11]), make: (t) => lombard(t, [0, 0]) },
  { city: SF, from: POTRERO, at: [222, 2010], size: 110, make: ballpark },
  { city: SF, from: DOWNTOWN, at: [-1165, 1790], size: 50, make: (t) => pier39(t, [0, 0]) },
  { city: SF, from: ROCK, at: [-220, 80], size: 110, make: alcatraz },
  { city: SF, from: WEST, at: [-935, -1171], size: 16, make: windmill([-935, -1171], 'way/287921407', 23, 31, 0, '#6f5b45', '#5b6b5f') },
  { city: SF, from: WEST, at: [-871.5, -1775.5], size: 20, make: windmill([-871.5, -1775.5], 'way/287927026', 28, 35, 0, '#7a6650', '#a8683f') },
  { city: SF, from: PARK, at: [87, -30], size: 45, make: conservatory },
];

/** Listed here, not at the top, since these files all lean on each other. */
const every = () => [...SIGHTS, ...SHORES, ...NOB_HILL, ...CHINATOWN, ...GRAND, ...PRESIDIO, ...GARRISON, ...VILLAGES, ...HEIGHTS, ...HILLTOPS, ...PARKS, ...SOUTH, ...SOUTH_BEACH, ...ICONS, ...TOWER_SIGHTS, ...TRANSIT, ...NORTH_BEACH];

/** Whether a spot is free of anything that needs its trees kept back, or its grass. */
export function openGround(place: Place, of: 'clear' | 'bare' = 'clear'): (e: number, n: number) => boolean {
  const kept = every().flatMap((s) => {
    if (s.city !== place.city || !s[of]) return [];
    const [de, dn] = toLocal(place.center, ...s.from);
    return s[of].map(([e, n, r]) => [e + de, n + dn, r]);
  });
  // Kept by the 50 m squares they reach into, since every tree and tuft of grass asks.
  const around = new Map<number, number[][]>();
  for (const spot of kept) {
    const [x, y, r] = spot;
    for (let i = Math.floor((x - r) / 50); i <= Math.floor((x + r) / 50); i++) for (let j = Math.floor((y - r) / 50); j <= Math.floor((y + r) / 50); j++) gather(around, square(i, j), spot);
  }
  return (e, n) => !around.get(square(e / 50, n / 50))?.some(([x, y, r]) => Math.hypot(e - x, n - y) < r);
}

/** The sights that stand in a place, ready to be made. Tools are moved into each one's own frame. */
export function sightsIn(place: Place): Make[] {
  return [...skyline(place), ...every().flatMap((s) => {
    if (s.city !== place.city) return [];
    const [de, dn] = toLocal(place.center, ...s.from);
    if (Math.hypot(s.at[0] + de, s.at[1] + dn) + s.size > place.radius) return [];
    const moved = ([e, n]: Point): Point => [e + de, n + dn];
    const back = ([e, n]: Point): Point => [e - de, n - dn];
    return [Object.assign(function* (t: Tools): Generator<void, Made> {
      const site = new Proxy(t.site, {
        get(o, key) {
          const v = o[key as keyof typeof o];
          return typeof v === 'function' ? (e: number, n: number): unknown => Reflect.apply(v, o, [e + de, n + dn]) : v;
        },
      });
      const reach = s.size * 1.6;
      const near = (p: Point) => {
        const [x, y] = [p[0] - s.at[0] - de, p[1] - s.at[1] - dn];
        // Nearly everything in the district is too far off, which is quick to tell.
        return x < reach && x > -reach && y < reach && y > -reach && Math.hypot(x, y) < reach;
      };
      const features = {
        ...t.features,
        buildings: t.features.buildings.filter((b) => near(b.rings[0][0])).map((b) => ({ ...b, rings: b.rings.map((r) => r.map(back)) })),
        areas: t.features.areas.filter((x) => near(x.ring[0])).map((x) => ({ ...x, ring: x.ring.map(back) })),
        roads: t.features.roads.filter((r) => r.points.some(near)).map((r) => ({ ...r, points: r.points.map(back) })),
      };
      const making = s.make({ stone: t.stone, facade: t.facade, site, features, shops: t.shops.filter((x) => near(x.at)).map((x) => ({ ...x, at: back(x.at) })), get lamps() { return t.lamps.filter(({ p }) => near(p)).map(({ p, turn }) => ({ p: back(p), turn })); }, put: (g, at, along, up) => {
        const o = t.put(g, moved(at), along, up);
        // Everything is gathered in one group that's already been moved.
        o.position.x -= de;
        o.position.z += dn;
        return o;
      } });
      const inner = 'next' in making ? yield* making : making;
      const frame = new THREE.Group();
      frame.add(inner.object);
      frame.position.set(de, 0, -dn);
      const object = new THREE.Group();
      object.add(frame);
      return { ...inner, object, update: inner.update && ((now) => inner.update!({ ...now, focus: new THREE.Vector3(now.focus.x - de, now.focus.y, now.focus.z + dn) })) };
    }, { spot: { at: moved(s.at), size: s.size } })];
  })];
}
