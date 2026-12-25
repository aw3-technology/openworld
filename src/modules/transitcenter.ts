import * as THREE from 'three';
import { toLocal } from '../geo/geometry.ts';
import type { Bridge, Place, Point } from '../geo/types.ts';
import { shared, still } from '../scene/shapes.ts';
import { hash, lane, type Lane } from '../sim/movers.ts';
import { leafColour, leafy, shape } from './flora.ts';
import type { Made, Tools } from './landmarks.ts';
import type { Moment } from './layer.ts';
import { Scatter, type Spot } from './scatter.ts';
import { type Look, rect, Shell, type ShellUniforms, shellMaterial } from './shell.ts';
import type { Sight } from './sights.ts';
import { SPECIES, type TreeForm } from '../geo/species.ts';

/**
 * Salesforce Transit Center: four blocks of buses under a wave of white perforated metal, with a park along
 * its whole roof. Worked in its own frame, x towards the bay and y towards Mission Street, with heights
 * counted from the street. The edge of the wave, the skylights and the lawns are where the map has them.
 */
const DOWNTOWN: [number, number] = [37.7936, -122.3975];
const AT: Point = [54.57, -497.73];
const TURN = 0.78225;
/** The street, above the sea. */
const FOOT = 5;
/** The park, above the street: seventy feet up. */
const DECK = 20.3;
const HALF = 213;
/** The floor of the bus deck, which is also the ceiling over the streets it crosses. */
const SOFFIT = 7.6;

const PARTS = [
  'relation/10725926',
  ...[616222772, 616222774, 616222775, 616385859, 616385861, 616385862, 616385863, 616385884, 616385887, 616385891, 773887796, 773887797, 773887801, 773887802, 773887803, 773887804, 773887807, 773887808, 773887809, 773887810, 773887812, 1375817012, 1053143802].map((w) => `way/${w}`),
];

/** How far the top of the wave stands out along each side, from the map: metres along, then metres out. */
const MISSION: Point[] = [[-213, 22], [-207, 24], [-195, 23], [-168, 23], [-161, 25], [-150, 23], [-120, 23], [-109, 26], [-99, 23], [-68, 22], [-57, 25], [-47, 23], [-18, 22], [-6, 25], [4, 22], [38, 22], [50, 25], [63, 22], [92, 22], [103, 26], [113, 23], [145, 23], [156, 25], [168, 23], [204, 24], [213, 23]];
const HOWARD: Point[] = [[-213, 23], [-208, 24], [-194, 23], [-177, 23], [-160, 27], [-148, 24], [-123, 24], [-109, 27], [-96, 25], [-70, 25], [-57, 27], [-44, 25], [-18, 25], [-4, 28], [7, 24], [35, 24], [48, 26], [59, 24], [91, 22], [102, 26], [113, 23], [143, 23], [192, 22], [208, 23], [213, 23]];
function along(line: Point[], x: number): number {
  const i = Math.max(1, line.findIndex((p) => p[0] >= x));
  if (x >= line.at(-1)![0]) return line.at(-1)![1];
  const [[a, p], [b, q]] = [line[i - 1], line[i]];
  const t = THREE.MathUtils.smoothstep(x, a, b);
  return p + (q - p) * t;
}

/** Ways in from above: the bridges from Salesforce Tower and 181 Fremont, and the gondola. Side, then from and to. */
const GAPS: [side: number, from: number, to: number][] = [[1, 43.6, 53.8], [1, 61, 70.6], [1, 97.4, 104.6], [-1, 142.4, 153.2]];
const gap = (side: number, x: number) => GAPS.some(([s, a, b]) => s === side && x > a && x < b);
const GONDOLA = { x: 101, low: 58, high: 21.5 };

const [COS, SIN] = [Math.cos(TURN), Math.sin(TURN)];
const onMap = ([x, y]: Point): Point => [AT[0] + x * COS - y * SIN, AT[1] + x * SIN + y * COS];
/** The middle of the path that loops round the park. It swings wide round the pavilion. */
const path = (x: number) => 12.3 + 6 * (THREE.MathUtils.smoothstep(x, -190, -174) - THREE.MathUtils.smoothstep(x, -146, -130)) + 0.8 * Math.sin(x / 15);
const WALK = 2.2;
const steps = (a: number, b: number, by: number) => {
  const n = Math.max(1, Math.round((b - a) / by));
  return Array.from({ length: n + 1 }, (_, i) => a + ((b - a) * i) / n);
};
const oval = (x: number, y: number, a: number, b: number, n = 28): Point[] => Array.from({ length: n }, (_, i) => [x + Math.cos((i / n) * Math.PI * 2) * a, y + Math.sin((i / n) * Math.PI * 2) * b]);

const DOMES = [{ x: 76.5, y: -0.4, a: 13.4, b: 9.6, tall: 2.6 }, { x: 142.2, y: -0.3, a: 9.8, b: 6, tall: 1.7 }, { x: -83.2, y: -0.8, a: 9.8, b: 6, tall: 1.7 }];
/** Lifts and stairs up from the bus deck. */
const HOUSES = [[21, 28.5, -4.5, 3.5], [-20, -9, -4.5, 3.5], [-124, -118, -6.5, 2.5], [96, 104, -4.5, 3.5], [190, 201, -5, 3], [167.5, 180.6, -5.7, 4]];
/** Beds and lawns down the middle, between the two long paths. */
const MIDDLE: [from: number, to: number, kind: 'lawn' | 'bed'][] = [[-206, -178, 'lawn'], [-143, -126, 'lawn'], [-116, -100, 'lawn'], [-70, -48, 'bed'], [-45, -24, 'bed'], [33, 44, 'bed'], [54, 61, 'bed'], [108, 129, 'bed'], [155, 165, 'bed'], [184, 188, 'bed']];
/** Lawns ease in from the paths at their ends. */
const half = (x: number, a: number, b: number) => {
  const t = (x - a) / (b - a);
  return (path(x) - WALK) * Math.sqrt(Math.max(0, 1 - Math.abs(t * 2 - 1) ** 5));
};
const outer = (side: number, x: number) => along(side > 0 ? MISSION : HOWARD, x) - 1.4;

const WHITE: Look = { wall: '#eceeed', shine: 0.25 };
const MESH: Look = { wall: '#f3f4f2', shine: 0.2, glass: '#ffe2b8', pane: [0, 1, 0, 1], lit: 0.3, kind: 'lattice' };
const HALL: Look = { wall: '#a9adae', glass: '#e6cfa8', pane: [0.03, 0.97, 0.04, 0.93], lit: 0.34, mirror: 0.2, kind: 'steady', shine: 0.4 };
const BUSES: Look = { wall: '#8d9193', glass: '#ecd9b6', pane: [0.06, 0.94, 0.1, 0.82], lit: 0.3, mirror: 0.12, kind: 'steady', shine: 0.3 };
const PATH: Look = { wall: '#c3bcae' };
const CURB: Look = { wall: '#b3ada1' };
const LAWN: Look = { wall: '#6b8a42' };
const BED: Look = { wall: '#566b38' };
const DOME: Look = { wall: '#e9eceb', glass: '#dfe9e4', pane: [0.05, 0.95, 0.05, 0.95], lit: 0.3, mirror: 0.3, kind: 'steady', shine: 0.4 };
const WOOD: Look = { wall: '#9a7a55' };
const LAMP: Look = { wall: '#d8d2c4', glass: '#ffd9a0', pane: [0, 1, 0, 1], lit: 0.8, mirror: 0.05, kind: 'steady' };
const DARK: Look = { wall: '#4c5052', shine: 0.4 };

/** A bed or lawn held in by a kerb, between two edges. */
function patch(s: Shell, xs: number[], low: (x: number) => number, high: (x: number) => number, up: number, look: Look) {
  const y = DECK + up;
  for (let i = 1; i < xs.length; i++) {
    const [a, b] = [xs[i - 1], xs[i]];
    s.quad([a, y, -low(a)], [b, y, -low(b)], [b, y, -high(b)], [a, y, -high(a)], look);
    s.quad([a, DECK, -low(a)], [b, DECK, -low(b)], [b, y, -low(b)], [a, y, -low(a)], CURB);
    s.quad([b, DECK, -high(b)], [a, DECK, -high(a)], [a, y, -high(a)], [b, y, -high(b)], CURB);
  }
  for (const [x, way] of [[xs[0], 1], [xs.at(-1)!, -1]]) {
    const [p, q] = way > 0 ? [high(x), low(x)] : [low(x), high(x)];
    s.quad([x, DECK, -p], [x, DECK, -q], [x, y, -q], [x, y, -p], CURB);
  }
}

/** The wave: how far in it starts at the bottom, and how it swells on the way up. */
const SWELL: [up: number, out: number, wave: number][] = [[0, -3, 0.1], [0.16, -1.7, 0.35], [0.38, -0.7, 0.7], [0.62, -0.15, 0.95], [0.84, 0, 1], [1, -0.35, 1]];
function wave(s: Shell, by: number) {
  // Once round the building, from the Beale Street end of the Mission side, with the way each spot faces.
  type Spot = [x: number, y: number, side: number, facing: number];
  const EDGE = HALF - 5;
  const corner = (cx: number, cy: number, from: number): Spot[] => [0.2, 0.4, 0.6, 0.8].map((t) => {
    const a = ((from + t) * Math.PI) / 2;
    return [cx + Math.cos(a) * 7.5, cy + Math.sin(a) * 7.5, 0, a];
  });
  const [ne, nw, sw, se] = [along(MISSION, EDGE), along(MISSION, -EDGE), along(HOWARD, -EDGE), along(HOWARD, EDGE)].map((v) => v - 7.5);
  const round: Spot[] = [
    ...steps(-EDGE, EDGE, by).reverse().map((x): Spot => [x, along(MISSION, x), 1, Math.PI / 2]),
    ...corner(-EDGE, nw, 1),
    ...steps(-sw, nw, by).reverse().map((y): Spot => [-EDGE - 7.5, y, 0, Math.PI]),
    ...corner(-EDGE, -sw, 2),
    ...steps(-EDGE, EDGE, by).map((x): Spot => [x, -along(HOWARD, x), -1, -Math.PI / 2]),
    ...corner(EDGE, -se, 3),
    ...steps(-se, ne, by).map((y): Spot => [EDGE + 7.5, y, 0, 0]),
    ...corner(EDGE, ne, 0),
  ];
  const n = round.length;
  const far: number[] = [0];
  for (let i = 0; i < n; i++) far.push(far[i] + Math.hypot(round[(i + 1) % n][0] - round[i][0], round[(i + 1) % n][1] - round[i][1]));
  const spot = (i: number, k: number): [number, number, number] => {
    const [x, y, side, facing] = round[(i + n) % n];
    const [t, out, share] = SWELL[k];
    const top = gap(side, x) ? DECK - 0.35 : DECK + 1.15;
    const up = SOFFIT + 0.4 + (top - SOFFIT - 0.4) * t;
    if (!side) return [x + Math.cos(facing) * out, up, -(y + Math.sin(facing) * out)];
    return [x, up, -side * (22.4 + (Math.abs(y) - 22.4) * share + out)];
  };
  const grid = Array.from({ length: n }, (_, i) => SWELL.map((_, k) => spot(i, k)));
  const lean = grid.map((column, i) => column.map((_, k): [number, number, number] => {
    const [a, b] = [grid[(i + n - 1) % n][k], grid[(i + 1) % n][k]];
    const [c, d] = [column[Math.max(0, k - 1)], column[Math.min(SWELL.length - 1, k + 1)]];
    const [u, v] = [new THREE.Vector3(b[0] - a[0], b[1] - a[1], b[2] - a[2]), new THREE.Vector3(d[0] - c[0], d[1] - c[1], d[2] - c[2])];
    return u.cross(v).normalize().toArray();
  }));
  for (let i = 0; i < n; i++) for (let k = 1; k < SWELL.length; k++) {
    const j = (i + 1) % n;
    s.quad(grid[i][k - 1], grid[j][k - 1], grid[j][k], grid[i][k], MESH, [far[i], SWELL[k - 1][0] * 13, far[i + 1], SWELL[k - 1][0] * 13, far[i + 1], SWELL[k][0] * 13, far[i], SWELL[k][0] * 13], 0, [lean[i][k - 1], lean[j][k - 1], lean[j][k], lean[i][k]]);
  }
}

/** Where it stands on the street, and where First, Fremont and Shaw Alley run through. */
const HALLS: [number, number][] = [[-208, -117], [-102, -65], [-51, -6.5], [22.2, 101]];
const open = (x: number) => (x > -8 && x < 23) || (x > 101 && x < 119) || (x > -115 && x < -104);

/** Its shapes: seen from anywhere, added close by, and in their place further off. Exported so a test can keep them light. */
export function transitShapes() {
  const [always, near, far] = [new Shell(), new Shell(), new Shell()];
  const body = rect(-HALF + 4.6, HALF - 4.6, -19.4, 19.4);
  always.cap(body, SOFFIT, WHITE, true);
  always.skin([[body, SOFFIT], [body, DECK - 0.6]], BUSES, { bay: 6.4, floor: 6.1 });
  for (const [a, b] of HALLS) always.skin([[rect(a, b, -16.6, 16.6), -2], [rect(a, b, -16.6, 16.6), SOFFIT]], HALL, { bay: 3.2, floor: 4.8 });
  always.skin([[rect(191, 200, -5, 4), -2], [rect(191, 200, -5, 4), SOFFIT]], HALL, { bay: 3, floor: 4.8 });
  wave(near, 2.2);
  wave(far, 6);

  // The deck runs out to the wave on both sides.
  const xs = [-HALF + 0.2, -HALF + 1.6, -HALF + 3.4, ...steps(-HALF + 5, HALF - 5, 5), HALF - 3.4, HALF - 1.6, HALF - 0.2];
  const edge = (line: Point[], x: number) => along(line, Math.sign(x) * Math.min(Math.abs(x), HALF - 5)) - 7.5 + Math.sqrt(49 - Math.max(0, Math.abs(x) - HALF + 5) ** 2);
  for (let i = 1; i < xs.length; i++) {
    const [a, b] = [xs[i - 1], xs[i]];
    always.quad([a, DECK, edge(HOWARD, a)], [b, DECK, edge(HOWARD, b)], [b, DECK, -edge(MISSION, b)], [a, DECK, -edge(MISSION, a)], PATH);
  }
  for (const side of [1, -1]) {
    const cuts = GAPS.filter((g) => g[0] === side).sort((p, q) => p[1] - q[1]);
    let from = -HALF + 6;
    for (const [, a, b] of [...cuts, [side, HALF - 6, 0]]) {
      const [low, high] = side > 0 ? [(x: number) => path(x) + WALK + (side > 0 ? 0.9 : 0), (x: number) => outer(1, x)] : [(x: number) => -outer(-1, x), (x: number) => -path(x) - WALK];
      patch(always, steps(from, a - 0.8, 4), low, high, 0.4, BED);
      from = b + 0.8;
    }
  }
  for (const [a, b, kind] of MIDDLE) patch(always, steps(a, b, 2), (x) => -half(x, a, b), (x) => half(x, a, b), kind === 'lawn' ? 0.12 : 0.4, kind === 'lawn' ? LAWN : BED);

  for (const { x, y, a, b, tall } of DOMES) {
    always.ledge(oval(x, y, a, b), DECK, 0.7, 0.5, WHITE);
    const rings = [0, 0.35, 0.62, 0.84].map((t): [Point[], number] => [oval(x, y, a * Math.cos((t * Math.PI) / 2), b * Math.cos((t * Math.PI) / 2)), DECK + 0.3 + tall * Math.sin((t * Math.PI) / 2)]);
    always.skin(rings, DOME, { bay: (a + b) * 0.11, floor: tall / 3, smooth: true });
    always.cap(rings[3][0], rings[3][1], WHITE);
  }
  for (const [a, b, c, d] of HOUSES) {
    always.skin([[rect(a, b, c, d), DECK], [rect(a, b, c, d), DECK + 3.3]], HALL, { bay: 2, floor: 3.4 });
    always.box(a - 1, b + 1, c - 1, d + 1, DECK + 3.3, DECK + 3.65, WHITE);
  }
  // The pavilion near Second Street: two storeys of glass under broad white roofs.
  for (const [grow, up] of [[0, 0], [-1.4, 3.6]]) {
    const wall = oval(-159.5, -0.6, 11.6 + grow, 14 + grow, 36);
    always.skin([[wall, DECK + up], [wall, DECK + up + 3.3]], HALL, { bay: 2.2, floor: 3.4, smooth: true });
    const roof = oval(-159.5, -0.6, 13 + grow, 15.2 + grow, 36);
    always.skin([[roof, DECK + up + 3.3], [roof, DECK + up + 3.7]], WHITE, { bay: 1e6 });
    always.cap(roof, DECK + up + 3.7, WHITE);
    always.cap(roof, DECK + up + 3.3, WHITE, true);
  }
  // The stage, facing its lawn.
  always.box(-211, -207.4, -8, 8, DECK, DECK + 0.8, WOOD);
  always.box(-211.6, -205.6, -9, 9, DECK + 5, DECK + 5.4, WHITE);
  for (const y of [-8.6, 8.6]) always.beam([-210.8, DECK, y], [-210.8, DECK + 5, y], 0.35, WHITE);

  // A glass tower of lifts and stairs up from the square by Salesforce Tower.
  always.skin([[rect(62, 69.6, 25.4, 31), -1], [rect(62, 69.6, 25.4, 31), DECK + 3.3]], { ...HALL, lit: 0.26 }, { bay: 1.9, floor: 4.06 });
  always.box(61.4, 70.2, 21.5, 31.6, DECK + 3.3, DECK + 3.65, WHITE);
  always.box(61.4, 70.2, 21.5, 25.6, DECK - 0.6, DECK - 0.01, WHITE);

  // The bridge from 181 Fremont.
  always.box(143, 152.6, -29.6, -21, DECK - 1.2, DECK - 0.02, WHITE);
  near.skin([[rect(143.2, 152.4, -29.6, -23), DECK], [rect(143.2, 152.4, -29.6, -23), DECK + 1.2]], { ...HALL, lit: 0.1 }, { bay: 1.6, floor: 1.2, gaps: [0, 2] });

  // Slanted white columns along both streets, in pairs that meet at the pavement.
  for (const side of [1, -1]) for (const x of steps(-205, 205, 12.8)) {
    if (open(x)) continue;
    for (const lean of [-3.2, 3.2]) near.beam([x, -2.5, -side * 20.6], [x + lean, SOFFIT + 1.2, -side * 19.9], 0.62, WHITE, 0.42);
    far.beam([x, -2.5, -side * 20.6], [x, SOFFIT + 1.2, -side * 19.9], 0.9, WHITE);
  }
  // The bus plaza by Beale Street stands open, on round-looking columns.
  for (const x of [124, 137, 150, 163, 176]) for (const y of [-12, 12]) always.beam([x, -2.5, y], [x, SOFFIT, y], 0.9, WHITE);
  for (let x = -200; x < 206; x += 8) near.box(x, x + 4, -0.2, 0.2, SOFFIT - 0.06, SOFFIT - 0.02, LAMP);

  // Benches face the path, with a lamp between every few.
  for (const { x, y, side } of BENCHES) {
    near.box(x - 1.1, x + 1.1, y - 0.24, y + 0.24, DECK + 0.38, DECK + 0.46, WOOD);
    near.box(x - 1.1, x + 1.1, y + side * 0.24 - 0.03, y + side * 0.24 + 0.03, DECK + 0.5, DECK + 0.86, WOOD);
    for (const d of [-0.9, 0.9]) near.box(x + d - 0.05, x + d + 0.05, y - 0.2, y + 0.2, DECK, DECK + 0.4, DARK);
  }
  for (const [x, y] of LAMPS) {
    near.box(x - 0.05, x + 0.05, y - 0.05, y + 0.05, DECK, DECK + 3.6, DARK);
    near.box(x - 0.16, x + 0.16, y - 0.16, y + 0.16, DECK + 3.6, DECK + 3.95, LAMP);
  }

  // The gondola's two landings, its mast and its cables.
  const { x, low, high } = GONDOLA;
  always.box(x - 2.6, x + 2.6, low - 2.6, low + 2.6, -2, -0.35, CURB);
  always.box(x - 2.8, x + 2.8, 19.6, high + 3.4, DECK - 0.6, DECK - 0.01, WHITE);
  for (const s of [-1.9, 1.9]) {
    always.beam([x + s, -1, -low - 2], [x + s, 6, -low - 2], 0.4, WHITE);
    always.beam([x + s, DECK, -high + 1.5], [x + s, DECK + 6.4, -high + 1.5], 0.4, WHITE);
    near.beam([x + s * 0.4, 5.9, -low - 2], [x + s * 0.4, DECK + 6, -high + 1.5], 0.07, DARK);
  }
  always.beam([x - 2.1, 6, -low - 2], [x + 2.1, 6, -low - 2], 0.45, WHITE);
  always.beam([x - 2.1, DECK + 6.4, -high + 1.5], [x + 2.1, DECK + 6.4, -high + 1.5], 0.45, WHITE);
  return { always, near, far };
}

const LAMPS = [1, -1].flatMap((side) => steps(-198, 198, 18).filter((x) => !gap(side, x)).map((x): Point => [x, side * (path(x) - WALK - 0.35)]));
const BENCHES = [1, -1].flatMap((side) => steps(-190, 194, 12).flatMap((x, i) => {
  const y = side * (path(x) - WALK - 0.4);
  // Only where there's something behind to sit against, and nothing in the way.
  return (i + (side > 0 ? 0 : 1)) % 2 || !MIDDLE.some(([a, b]) => x > a + 2.5 && x < b - 2.5) ? [] : [{ x, y, side: -side }];
}));

/** Every tree and shrub in the park. Each stretch is a garden of its own, from a different part of the world. */
const GARDENS: [upTo: number, name: string, trees: string[]][] = [
  [-150, 'Australia', ['Eucalyptus', 'Acacia', 'Corymbia ficifolia']],
  [-95, 'the Mediterranean', ['Olea', 'Quercus ilex', 'Cupressus']],
  [-40, 'the prehistoric garden', ['Araucaria', 'Ginkgo', 'Phoenix canariensis']],
  [20, 'the wetland', ['Salix', 'Acer', 'Metrosideros']],
  [75, 'the redwoods', ['Sequoia', 'Sequoia', 'Acer']],
  [130, 'the palms', ['Phoenix canariensis', 'Washingtonia', 'Phoenix canariensis']],
  [999, 'Chile', ['Araucaria', 'Magnolia', 'Metrosideros']],
];
function planting(month: number): Map<TreeForm, { at: Point; up: number; tall: number; tint: THREE.Color; turn: number }[]> {
  const out = new Map<TreeForm, { at: Point; up: number; tall: number; tint: THREE.Color; turn: number }[]>();
  const put = (name: string, x: number, y: number, tall: number, seed: number) => {
    const kind = Math.max(0, SPECIES.findIndex((s) => s.match.test(name)));
    const s = SPECIES[kind];
    const tint = new THREE.Color(leafColour(kind, month).color).multiplyScalar(0.86 + hash(seed + 0.4) * 0.26);
    out.set(s.form, [...(out.get(s.form) ?? []), { at: [x, y], up: DECK + 0.35, tall, tint, turn: hash(seed + 0.7) * 6.28 }]);
  };
  const names = (x: number) => GARDENS.find(([to]) => x < to)![2];
  let seed = 1;
  for (const side of [1, -1]) for (let x = -203; x < 204; x += 2.6) {
    seed++;
    const [low, high] = [path(x) + WALK + 1.3, outer(side, x) - 0.6];
    if (high < low || GAPS.some(([s, a, b]) => s === side && x > a - 3 && x < b + 3)) continue;
    const y = low + (high - low) * hash(seed * 1.7);
    // Something tall every few metres, with shrubs in between.
    if (seed % 3 === 0) put(names(x)[Math.floor(hash(seed) * 3)], x, side * y, 5.5 + hash(seed * 2.3) * 5, seed);
    else put(['Metrosideros', 'Olea', 'Magnolia'][Math.floor(hash(seed) * 3)], x, side * y, 1.4 + hash(seed * 3.1) * 1.3, seed);
  }
  for (const [a, b, kind] of MIDDLE) for (let x = a + 1.5; x < b - 1; x += kind === 'lawn' ? 6 : 2.2) {
    seed++;
    const room = half(x, a, b) - 1.6;
    if (room < 0.5) continue;
    const y = (hash(seed * 1.3) * 2 - 1) * room;
    // Lawns stay open, with a tree only at the edge.
    if (kind === 'lawn') { if (hash(seed) < 0.4) put('Acer', x, Math.sign(y) * room, 5 + hash(seed) * 2, seed); } else if (seed % 2) put(names(x)[Math.floor(hash(seed) * 3)], x, y, 6 + hash(seed * 2.3) * 5, seed);
    else put('Metrosideros', x, y, 1.5 + hash(seed) * 1.2, seed);
  }
  return out;
}

/** Light from the lamps, lying on the paths. */
function pools(night: { value: number }): THREE.InstancedMesh {
  const light = new THREE.ShaderMaterial({
    uniforms: { night }, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(position, 1.0); }',
    fragmentShader: 'uniform float night; varying vec2 vUv; void main() { float d = 1.0 - min(1.0, length(vUv - 0.5) * 2.0); gl_FragColor = vec4(vec3(1.0, 0.74, 0.44) * d * d * 0.3 * night, 1.0); }',
  });
  const all = new THREE.InstancedMesh(new THREE.PlaneGeometry(13, 13).rotateX(-Math.PI / 2), light, LAMPS.length);
  LAMPS.forEach(([x, y], i) => all.setMatrixAt(i, new THREE.Matrix4().makeTranslation(x, DECK + 0.46, -y)));
  all.renderOrder = 1;
  return all;
}

/** Jets of water along the path, that rise and fall as buses go by underneath. */
function fountain(): { object: THREE.InstancedMesh; update(seconds: number): void } {
  const xs = steps(-125, 200, 3).filter((x) => !gap(1, x) && !gap(1, x - 1.5) && !gap(1, x + 1.5));
  const water = new THREE.MeshStandardMaterial({ color: '#e8f3f7', transparent: true, opacity: 0.55, roughness: 0.2, depthWrite: false });
  const jets = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.02, 0.07, 1, 5, 1, true).translate(0, 0.5, 0), water, xs.length);
  jets.frustumCulled = false;
  const m = new THREE.Matrix4();
  return { object: jets, update(seconds) {
    xs.forEach((x, i) => {
      // Two buses at a time, one each way.
      const [a, b] = [((seconds * 7) % 560) - 280, 280 - ((seconds * 6 + 210) % 560)];
      const high = 0.12 + 1.5 * Math.max(Math.exp(-(((x - a) / 9) ** 2)), Math.exp(-(((x - b) / 9) ** 2))) + 0.05 * Math.sin(seconds * 5 + i * 2.1);
      jets.setMatrixAt(i, m.makeScale(1, high, 1).setPosition(x, DECK + 0.05, -(path(x) + WALK + 0.45)));
    });
    jets.instanceMatrix.needsUpdate = true;
  } };
}

function* transitCenter({ put, site, facade }: Tools): Generator<void, Made> {
  const uniforms: ShellUniforms = { ...facade, clock: { value: 0 }, see: { value: 30_000 } };
  const material = shellMaterial(uniforms);
  const shapes = transitShapes();
  yield;
  const mesh = (s: Shell) => {
    const m = new THREE.Mesh(s.build(), material);
    m.castShadow = m.receiveShadow = true;
    return m;
  };
  const group = new THREE.Group();
  const detail = new THREE.LOD();
  detail.addLevel(mesh(shapes.near), 0);
  detail.addLevel(mesh(shapes.far), 620, 0.05);
  group.add(mesh(shapes.always), detail);
  yield;

  const cabin = new Shell();
  cabin.box(-1.5, 1.5, -1.9, 1.9, 0, 0.3, WHITE);
  cabin.skin([[rect(-1.45, 1.45, -1.85, 1.85), 0.3], [rect(-1.45, 1.45, -1.85, 1.85), 2.8]], { ...HALL, mirror: 0.3 }, { bay: 1.4, floor: 2.6 });
  cabin.box(-1.5, 1.5, -1.9, 1.9, 2.8, 3.05, WHITE);
  cabin.beam([0, 3, 0], [0, 5.6, 0], 0.18, DARK);
  const car = mesh(cabin);
  const jets = fountain();
  const glow = pools(facade.night);
  group.add(car, jets.object, glow);
  const object = put(group, AT, [COS, SIN], FOOT - site.ground(...AT));

  // The trees are kept by where they stand in the district, so undo the building's own turn.
  object.updateMatrix();
  const garden = new THREE.Group();
  garden.matrixAutoUpdate = false;
  garden.matrix.copy(object.matrix).invert();
  garden.matrixWorldNeedsUpdate = true;
  const woods: Scatter[] = [];
  const v = new THREE.Vector3();
  for (const [form, plants] of planting(new Date().getMonth() + 1)) {
    const spots = plants.map(({ at, up, tall, tint, turn }): Spot => {
      v.set(at[0], up, -at[1]).applyMatrix4(object.matrix);
      return { east: v.x, north: -v.z, up: v.y, turn, scale: tall / 10, tint };
    });
    for (const [fine, from, range] of [[1, 0, 70], [0.13, 70, 300], [0.06, 300, 1300]]) {
      woods.push(new Scatter(spots, [{ geometry: shared(`${form} ${fine}`, () => shape(form, fine)), material: leafy() }], { from, range, max: spots.length, step: Math.max(9, range / 40), shadow: range < 1000 }));
    }
    yield;
  }
  garden.add(...woods.map((p) => p.object));
  group.add(still(garden));
  garden.matrix.copy(object.matrix).invert();

  const { x, low, high } = GONDOLA;
  return { object, instead: PARTS, update(now: Moment) {
    uniforms.clock.value = now.seconds % 3600;
    for (const p of woods) p.update(now);
    const away = Math.hypot(now.focus.x - object.position.x, now.focus.z - object.position.z);
    jets.object.visible = car.visible = away < 420;
    glow.visible = now.night > 0.02 && away < 900;
    if (away > 420) return;
    jets.update(now.seconds % 100_000);
    // Waits at each end, then eases across.
    const t = (now.seconds % 80) / 80;
    const up = THREE.MathUtils.smootherstep(t, 0.12, 0.42) - THREE.MathUtils.smootherstep(t, 0.62, 0.92);
    car.position.set(x, -0.3 + (DECK + 0.3) * up, -(low + (high - low) * up));
  } };
}

/** Nothing grows on the street underneath, though from above the map takes the park for a wood there. */
const UNDER = steps(-208, 208, 13).flatMap((x) => [-15, 0, 15].map((y): [number, number, number] => [...onMap([x, y]), 10]));
export const TRANSIT: Sight[] = [{ city: 'San Francisco', from: DOWNTOWN, at: AT, size: 220, clear: UNDER, bare: UNDER, make: transitCenter }];

/** How far a place's middle is from downtown's, or nothing when the building isn't in it. */
function shift(place: Place): Point | null {
  if (place.city !== 'San Francisco') return null;
  const [e, n] = toLocal(place.center, ...DOWNTOWN);
  return Math.hypot(AT[0] + e, AT[1] + n) + 220 > place.radius ? null : [e, n];
}
const moved = ([e, n]: Point, by: Point): Point => [e + by[0], n + by[1]];

/** The park as something to walk on. */
export function parkDeck(place: Place): Bridge[] {
  const by = shift(place);
  if (!by) return [];
  const up = FOOT + DECK;
  return [{ name: 'Salesforce Park', width: 41.4, decks: 1, points: [-206, 206].map((x): [number, number, number] => [...moved(onMap([x, 0]), by), up]) }];
}
/** People out for a walk, both ways round. */
export function parkWalks(place: Place): Lane[] {
  const by = shift(place);
  if (!by) return [];
  const xs = steps(-168, 203, 5);
  // They turn back through the plaza at one end and in front of the stage at the other.
  const loop: Point[] = [...xs.map((x): Point => [x, path(x)]), ...[...xs].reverse().map((x): Point => [x, -path(x)])];
  const round = [...loop, loop[0]].map((p) => moved(onMap(p), by));
  return [round, [...round].reverse()].flatMap((points, i) => {
    const l = lane(points, 0.8, 1.2 + i * 0.12, 24, 72_500 + i);
    if (!l) return [];
    l.ups = points.map(() => FOOT + DECK + 0.05);
    return [l];
  });
}
/** People resting on the benches. */
export function parkSitters(place: Place): { role: string; at: Point; turn: number; up: number; place: string }[] {
  const by = shift(place);
  if (!by) return [];
  return BENCHES.flatMap(({ x, y, side }, i) => (hash(i * 7.3) > 0.5 ? [] : [{
    role: ['guest', 'office', 'elder', 'diner'][Math.floor(hash(i * 2.1) * 4)],
    at: moved(onMap([x + (hash(i) - 0.5) * 1.2, y - side * 0.05]), by),
    turn: TURN - (side * Math.PI) / 2,
    up: FOOT + DECK + 0.02,
    place: 'Salesforce Park',
  }]));
}

/** The gondola, from either end: what it offers, and where it lets you off. */
export function gondola(place: Place, e: number, n: number, aloft: boolean): { text: string; to: Point; up: number; look: number; says: string } | null {
  const by = shift(place);
  if (!by) return null;
  const { x, low, high } = GONDOLA;
  const spot = (y: number) => moved(onMap([x, y]), by);
  const near = ([a, b]: Point) => Math.hypot(a - e, b - n) < 6;
  // Facing down the park, or back towards Mission Street.
  if (!aloft && near(spot(low + 1))) return { text: 'Ride the gondola up to Salesforce Park', to: spot(high - 4.5), up: FOOT + DECK, look: Math.PI * 1.25 - (TURN - Math.PI / 4), says: 'Salesforce Park. It runs for four blocks, seventy feet above the street.' };
  if (aloft && near(spot(high - 3))) return { text: 'Ride the gondola down to the street', to: spot(low + 4), up: -Infinity, look: -Math.PI / 4, says: 'Back on the street, beside Salesforce Tower.' };
  return null;
}
