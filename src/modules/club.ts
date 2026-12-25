import * as THREE from 'three';
import { type HallPlan, OPEN_SKY, type Rect } from '../scene/hall.ts';
import { floorTexture, lit, materials } from '../scene/interior.ts';
import { merge, piece } from '../scene/shapes.ts';
import { hash } from '../sim/movers.ts';
import { ball, bar, block, Boards, box, chair, flat, goldLamp, goods, plant, tube, turned } from './ferry.ts';
import { CLUB_ALONG, CLUB_FRONT, clubRoofs } from './presidio.ts';

/**
 * Inside the Presidio Officers' Club. Moraga Hall, its fireplace and chandeliers, and the Mesa Room follow photographs,
 * and the halls' sizes are the ones the club publishes. No floor plan is public, so how the rooms join up is a guess.
 */
type Geo = THREE.BufferGeometry;
const PI = Math.PI;
const [WHITE, DARK, IRON, ADOBE, TERRA] = ['#efe8da', '#33241b', '#1f1c1b', '#a98a68', '#a9674c'];
/** Half the depth of the ground floor. The plan is written from the front wall back, and slid here to sit about its middle. */
const MID = 18.5;
const UP = 4.7;
/** Which way a person or chair faces. The street is on the side of -z. */
const [EAST, STREET, WEST, BACK] = [0, PI / 2, PI, -PI / 2];

interface Work { put(...g: Geo[]): void; glass: Geo[]; boards: Pick<Boards, 'add'> }
const plans: Pick<HallPlan, 'walls' | 'things' | 'people'> = { walls: [[], []], things: [[], []], people: [] };
const slide = ([x0, z0, x1, z1]: Rect): Rect => [x0, z0 - MID, x1, z1 - MID];
const wall = (level: number, ...r: Rect) => void plans.walls[level].push(slide(r));
const thing = (level: number, ...r: Rect) => void plans.things[level].push(slide(r));
const person = (level: number, role: string, x: number, z: number, turn: number, more: { sit?: boolean; up?: number; says?: string[] } = {}) => void plans.people.push({ level, role, at: [x, z - MID], turn, ...more });
const someone = (n: number) => ['diner', 'guest', 'elder', 'office'][Math.floor(hash(n) * 4)];

/** A gap in a wall: from, to, sill and head. A gap that starts at the floor is a doorway; others hold glass. */
type Gap = [from: number, to: number, low: number, high: number];
/** A wall along x at one z, or along z at one x, with doors and windows let into it. */
function build(w: Work, level: number, way: 'x' | 'z', at: number, from: number, to: number, high: number, gaps: Gap[] = [], color = WHITE, thick = 0.24) {
  const base = level * UP;
  const solid = (a: number, b: number, y0: number, y1: number, c = color, t = thick) => {
    if (b - a < 0.01 || y1 - y0 < 0.01) return;
    w.put(way === 'x' ? block(a, b, base + y0, base + y1, at - t / 2, at + t / 2, c) : block(at - t / 2, at + t / 2, base + y0, base + y1, a, b, c));
  };
  const stop = (a: number, b: number) => b - a > 0.01 && (way === 'x' ? wall(level, a, at - thick / 2, b, at + thick / 2) : wall(level, at - thick / 2, a, at + thick / 2, b));
  let done = from;
  for (const [a, b, low, top] of [...gaps].sort((p, q) => p[0] - q[0])) {
    solid(done, a, 0, high);
    stop(done, a);
    solid(a, b, top, high);
    for (const e of [a, b]) solid(e - 0.05, e + 0.05, low, top, DARK, thick + 0.06);
    solid(a, b, top - 0.1, top + 0.04, DARK, thick + 0.06);
    if (low > 0) {
      solid(a, b, 0, low);
      solid(a, b, low - 0.04, low + 0.06, DARK, thick + 0.1);
      for (let k = 1; k < Math.round((b - a) / 0.8); k++) solid(a + (k * (b - a)) / Math.round((b - a) / 0.8) - 0.025, a + (k * (b - a)) / Math.round((b - a) / 0.8) + 0.025, low, top, DARK, 0.08);
      const g = new THREE.PlaneGeometry(b - a, top - low);
      w.glass.push(way === 'x' ? g.translate((a + b) / 2, base + (low + top) / 2, at) : g.rotateY(PI / 2).translate(at, base + (low + top) / 2, (a + b) / 2));
      stop(a, b);
    }
    done = b;
  }
  solid(done, to, 0, high);
  stop(done, to);
}
/** A plaster ceiling with dark beams under it. */
function beams(w: Work, [x0, z0, x1, z1]: Rect, y: number, way: 'x' | 'z', gap = 1.1, size = 0.2) {
  w.put(block(x0, x1, y, y + 0.12, z0, z1, '#efe6d6'));
  const [a, b] = way === 'x' ? [z0, z1] : [x0, x1];
  const n = Math.max(1, Math.round((b - a) / gap));
  for (let i = 0; i <= n; i++) {
    const v = a + ((b - a) * i) / n;
    w.put(way === 'x' ? block(x0, x1, y - size, y, v - size / 2, v + size / 2, DARK) : block(v - size / 2, v + size / 2, y - size, y, z0, z1, DARK));
  }
}
const candle = (x: number, y: number, z: number): Geo[] => [tube(0.022, 0.13, x, y + 0.065, z, '#f3ecd9'), ball(0.028, x, y + 0.17, z, '#fff3d2', 1.7, 0, '#ffd27a')];
/** Wrought iron: rings of candles, each smaller than the one above, on a chain. */
function chandelier(r: number, x: number, y: number, z: number, top: number, tiers = 3): Geo[] {
  const g: Geo[] = [tube(0.02, top - y, x, (top + y) / 2, z, IRON), ball(0.07, x, y - (tiers - 1) * 0.3, z, IRON)];
  for (let t = 0; t < tiers; t++) {
    const [q, h] = [r * (1 - t * 0.3), y - t * 0.3];
    g.push(piece(new THREE.TorusGeometry(q, 0.028, 5, 36).rotateX(PI / 2).translate(x, h, z), { color: IRON, shine: 0.3 }), piece(new THREE.TorusGeometry(q, 0.018, 4, 36).rotateX(PI / 2).translate(x, h + 0.09, z), { color: IRON, shine: 0.3 }));
    const n = Math.round(q * 14);
    for (let i = 0; i < n; i++) { const a = (i / n) * PI * 2 + t; g.push(...candle(x + Math.cos(a) * q, h + 0.08, z + Math.sin(a) * q)); }
  }
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * PI * 2;
    g.push(bar([x, y + r * 0.55, z], [x + Math.cos(a) * r, y + 0.05, z + Math.sin(a) * r], 0.02, IRON), bar([x + Math.cos(a) * r, y, z + Math.sin(a) * r], [x + Math.cos(a) * r * 0.4, y - (tiers - 1) * 0.3, z + Math.sin(a) * r * 0.4], 0.018, IRON), piece(new THREE.TorusGeometry(r * 0.14, 0.012, 4, 12).rotateY(-a).translate(x + Math.cos(a) * r * 0.8, y + 0.2, z + Math.sin(a) * r * 0.8), { color: IRON }));
  }
  return g;
}
/** An iron bracket with a pair of candles, on a wall at z = 0 facing +z. */
const sconce = (y: number): Geo[] => [box(0.1, 0.34, 0.03, 0, y, 0.02, IRON), ...[-0.13, 0.13].flatMap((x) => [bar([0, y - 0.05, 0.03], [x, y, 0.16], 0.018, IRON), ...candle(x, y, 0.16)])];
const fire = (w: number): Geo[] => [...[-0.2, 0, 0.2].map((x) => piece(new THREE.CylinderGeometry(0.07, 0.08, w * 0.7, 7).rotateZ(PI / 2 + x * 0.5).translate(0, 0.12 + Math.abs(x) * 0.5, x * 0.4), { color: '#4a3322' })), ...Array.from({ length: 7 }, (_, i) => piece(new THREE.ConeGeometry(0.1, 0.3 + hash(i) * 0.35, 6).translate(-w * 0.26 + i * w * 0.087, 0.34 + hash(i) * 0.15, 0.02), { color: '#f29a3e', glow: '#ff9a3c' }))];

const seatAt = (w: Work, x: number, z: number, turn: number, color: string, level = 0) => w.put(...turned(chair(color), turn, x, z, level * UP));
/** A round table laid for dinner. */
function roundTable(w: Work, level: number, x: number, z: number, r: number, seats: number, full: number, seed: number) {
  const y = level * UP;
  w.put(tube(r, 0.05, x, y + 0.74, z, '#f6f3ea'), tube(r * 0.98, 0.5, x, y + 0.5, z, '#efeade', r), tube(0.05, 0.16, x, y + 0.84, z, '#7a9a8a'), ...Array.from({ length: 5 }, (_, i) => ball(0.05, x + Math.cos(i * 1.26) * 0.07, y + 0.98, z + Math.sin(i * 1.26) * 0.07, ['#d9777f', '#f0e2c0', '#c9516a'][i % 3])));
  thing(level, x - r - 0.35, z - r - 0.35, x + r + 0.35, z + r + 0.35);
  for (let i = 0; i < seats; i++) {
    const a = (i / seats) * PI * 2 + seed;
    const [sx, sz] = [x + Math.cos(a) * (r + 0.32), z + Math.sin(a) * (r + 0.32)];
    // Chairs look along +x, so this turns each to the table.
    const turn = PI - a;
    seatAt(w, sx, sz, turn, '#c9a45e', level);
    w.put(tube(0.13, 0.012, x + Math.cos(a) * (r - 0.22), y + 0.775, z + Math.sin(a) * (r - 0.22), '#ffffff', 0.13, 0.5));
    if (hash(seed * 7 + i) < full) person(level, someone(seed + i * 3), sx, sz, turn, { sit: true });
  }
}
/** A glass case on a white plinth, with something in it. */
function exhibit(w: Work, x: number, z: number, wide: number, deep: number, inside: Geo[]) {
  w.put(box(wide, 0.86, deep, x, 0.43, z, '#f1ede4'), box(wide + 0.04, 0.03, deep + 0.04, x, 0.875, z, '#2b2826'), ...inside.map((g) => g.translate(x, 0.89, z)));
  for (const [gw, turn, dx, dz] of [[wide, 0, 0, deep / 2], [wide, 0, 0, -deep / 2], [deep, PI / 2, wide / 2, 0], [deep, PI / 2, -wide / 2, 0]]) w.glass.push(new THREE.PlaneGeometry(gw, 0.6).rotateY(turn).translate(x + dx, 1.19, z + dz));
  w.glass.push(new THREE.PlaneGeometry(wide, deep).rotateX(-PI / 2).translate(x, 1.49, z));
  thing(0, x - wide / 2, z - deep / 2, x + wide / 2, z + deep / 2);
}
const FINDS: ((s: number) => Geo[])[] = [
  // A woven basket, a clay bowl, tiles and beads, buttons on a card, and a bottle.
  () => [tube(0.16, 0.2, 0, 0.1, 0, '#b08a56', 0.22), ...[0.05, 0.11, 0.17].map((y) => piece(new THREE.TorusGeometry(0.17 + y * 0.3, 0.012, 4, 24).rotateX(PI / 2).translate(0, y, 0), { color: '#6f4a2a' }))],
  () => [tube(0.1, 0.13, -0.2, 0.065, 0, '#a5674a', 0.17), tube(0.09, 0.03, 0.2, 0.015, 0.02, '#d9cdb4', 0.15), tube(0.05, 0.2, 0.36, 0.1, -0.05, '#4f6b52')],
  (s) => Array.from({ length: 14 }, (_, i) => ball(0.02, -0.3 + i * 0.045, 0.02, Math.sin(i * 0.7 + s) * 0.06, ['#3f6f9f', '#f0ead8', '#b8323c'][i % 3])),
  () => [box(0.5, 0.02, 0.3, 0, 0.01, 0, '#ddd2b6'), ...Array.from({ length: 10 }, (_, i) => tube(0.022, 0.012, -0.18 + (i % 5) * 0.09, 0.027, i > 4 ? 0.07 : -0.07, '#b9924a', 0.022, 0.8))],
  () => [box(0.5, 0.06, 0.26, 0, 0.03, 0, TERRA), box(0.22, 0.12, 0.2, -0.3, 0.06, 0.06, ADOBE)],
];

// ---------------------------------------------------------------- Moraga Hall

function moraga(w: Work) {
  const { put } = w;
  const [x0, x1, z0, z1, h] = [-5.2, 5.2, -1.4, 14.4, 4.27];
  build(w, 0, 'x', z0, x0, x1, h, [-2.9, 0, 2.9].map((x): Gap => [x - 0.62, x + 0.62, 0.7, 3.6]));
  build(w, 0, 'z', x0, z0, z1, h, [[2.2, 4.2, 0, 2.5]]);
  build(w, 0, 'z', x1, z0, z1, h, [[2.2, 4.2, 0, 2.5], [10, 12, 0, 2.5]]);
  build(w, 0, 'x', z1, x0, x1, h, [[2.9, 4.1, 0, 2.3]]);
  // Boards between beams, carried on two great girders with carved ends.
  beams(w, [x0, z0, x1, z1], h, 'x', 0.88, 0.17);
  for (const x of [-3, 3]) {
    put(block(x - 0.18, x + 0.18, h - 0.52, h - 0.17, z0, z1, DARK));
  }
  for (const z of [2.6, 6.5, 10.4]) {
    put(block(x0, x1, h - 0.55, h - 0.17, z - 0.17, z + 0.17, DARK));
    for (const s of [-1, 1]) put(box(0.9, 0.24, 0.3, s * (x1 - 0.5), h - 0.67, z, DARK), box(0.55, 0.2, 0.28, s * (x1 - 0.32), h - 0.88, z, DARK));
  }
  // A dark skirting all round.
  for (const x of [x0 + 0.14, x1 - 0.14]) for (const [a, b] of x < 0 ? [[z0, 2.2], [4.2, z1]] : [[z0, 2.2], [4.2, 10], [12, z1]]) put(block(x - 0.03, x + 0.03, 0, 0.2, a, b, DARK));
  // The great fireplace: white plaster swelling out of the end wall, round a low arch.
  const hood = new THREE.Shape([[-1.9, 0], [1.9, 0], [1.9, 2.1], [1.15, 2.75], [0.95, h], [-0.95, h], [-1.15, 2.75], [-1.9, 2.1]].map(([x, y]) => new THREE.Vector2(x, y)));
  const mouth = new THREE.Path();
  mouth.moveTo(-0.92, 0).lineTo(0.92, 0).quadraticCurveTo(0.8, 1.5, 0, 1.55).quadraticCurveTo(-0.8, 1.5, -0.92, 0);
  hood.holes.push(mouth);
  const at = (list: Geo[]) => list.map((g) => g.rotateY(PI).translate(0, 0, z1 - 0.12));
  put(...at([
    piece(new THREE.ExtrudeGeometry(hood, { depth: 0.62, bevelEnabled: false, curveSegments: 14 }), { color: '#f3ede1' }),
    box(2, 1.6, 0.06, 0, 0.8, 0.04, '#5a2f24'), ...Array.from({ length: 6 }, (_, i) => box(1.9, 0.02, 0.02, 0, 0.18 + i * 0.22, 0.08, '#8a6a58')),
    box(3.3, 0.15, 0.24, 0, 2.18, 0.72, '#1f1713'), box(3.9, 0.06, 1.2, 0, 0.03, 0.9, '#7a3f30'),
    ...[-0.98, 0.98].flatMap((x) => [box(0.05, 0.75, 0.05, x, 0.4, 0.86, IRON), piece(new THREE.TorusGeometry(0.09, 0.02, 5, 14).translate(x, 0.86, 0.86), { color: IRON })]), bar([-0.98, 0.36, 0.86], [0.98, 0.36, 0.86], 0.04, IRON),
    // A carved shield over the mantel.
    ball(0.26, 0, 3.05, 0.6, '#3a2b22', 1.3).scale(1, 1, 1), piece(new THREE.TorusGeometry(0.27, 0.035, 5, 18).scale(1, 1.25, 1).translate(0, 3.05, 0.86), { color: '#8a6a3a', shine: 0.5 }),
  ]), ...fire(1.3).map((g) => g.translate(0, 0.02, z1 - 0.5)));
  thing(0, -1.95, z1 - 1.2, 1.95, z1);
  put(...chandelier(1.15, 0, 3.05, 6.5, h - 0.4), ...[[-3, 10.6], [3, 10.6], [-3, 2.4], [3, 2.4]].flatMap(([x, z]) => chandelier(0.5, x, 3.05, z, h - 0.4, 2)));
  for (const z of [0.6, 6.5, 8.6, 13]) put(...turned(sconce(2), PI / 2, x0 + 0.13, z), ...turned(sconce(2), -PI / 2, x1 - 0.13, z === 8.6 ? 8.2 : z));
  for (const x of [-4, -2.4]) put(...sconce(2).map((g) => g.rotateY(PI).translate(x, 0, z1 - 0.13)));
  // Leather chairs drawn up to the fire, on a red rug. The middle of the floor is left clear for dancing.
  put(box(5.6, 0.02, 2.6, 0, 0.02, 11.5, '#7a2f2a'), box(5.1, 0.022, 2.1, 0, 0.021, 11.5, '#a8583f'));
  for (const [x, z, turn] of [[-2.2, 11.9, -0.5], [2.2, 11.9, PI + 0.5], [-1.1, 10.7, BACK], [1.1, 10.7, BACK]]) {
    put(...turned([box(0.7, 0.36, 0.72, 0, 0.26, 0, '#6b3f28', 0.4), box(0.16, 0.62, 0.72, -0.32, 0.66, 0, '#6b3f28', 0.4), ...[-0.38, 0.38].map((s) => box(0.66, 0.24, 0.12, 0, 0.52, s, '#5c3421', 0.4))], turn, x, z));
    thing(0, x - 0.42, z - 0.42, x + 0.42, z + 0.42);
  }
  person(0, 'elder', -2.2, 11.9, -0.5, { sit: true, says: ['They danced here the night before they shipped out. You can still feel it.', 'Under that plaster there’s Spanish adobe.'] });
  person(0, 'guest', 0.3, 5.2, 0.6, { says: ['Look up. All of that is hand-forged iron.', 'I could waltz in here. Nobody’s watching.'] });
  person(0, 'guest', 1.1, 5.2, PI + 0.2);
  put(...turned(plant(1.5), 0.4, -4.6, 13.8), ...turned(plant(1.5), 2, -4.6, -0.8));
  thing(0, -4.95, 13.45, -4.25, 14.4); thing(0, -4.95, -1.2, -4.25, -0.45);
  w.boards.add('Moraga Hall', [x1 + 0.14, 2.75, 3.2], PI / 2, 1.7, 0.28, '#f4efe2', DARK);
}

// ---------------------------------------------------------------- Lobby, Mesa Room and museum

function lobby(w: Work) {
  build(w, 0, 'x', 0.9, 5.3, 12.6, 3.2, [[7.9, 9.9, 0, 2.5], [5.9, 7.2, 0.9, 2.4], [10.6, 12, 0.9, 2.4]]);
  build(w, 0, 'z', 12.6, 0.9, 6.6, 3.2, [[2.6, 4.8, 0, 2.4]]);
  beams(w, [5.3, 0.9, 12.6, 10.4], 3.2, 'x', 1.2);
  w.put(box(2.6, 1.02, 0.7, 10.6, 0.51, 7.3, '#6a4630', 0.3), box(2.8, 0.06, 0.84, 10.6, 1.05, 7.3, '#8a6242', 0.4), box(0.4, 0.26, 0.03, 10.2, 1.24, 7.4, '#15181c', 0.6, '#4a7fa0'), ...Array.from({ length: 5 }, (_, i) => box(0.11, 0.16, 0.05, 11 + i * 0.15, 1.16, 7.1, ['#a83a32', '#2f5f6a', '#c9a04a'][i % 3])));
  thing(0, 9.2, 6.9, 12, 7.72);
  person(0, 'host', 10.6, 8.15, STREET, { says: ['Welcome to the Officers’ Club. The museum’s free. Start in the Mesa Room.', 'Moraga Hall is on your right. The ballroom is upstairs.', 'Colibrí is through the hall, if you’re hungry.'] });
  w.boards.add('Welcome', [10.6, 2.3, 8.95], PI, 2.4, 0.4, '#f4efe2', '#7a2f2a');
  w.put(box(3.4, 2.7, 0.12, 10.9, 1.35, 9.02, '#7a2f2a')); wall(0, 9.2, 8.95, 12.6, 9.1);
  w.put(...chandelier(0.55, 8.9, 2.5, 4, 3.1, 2), box(3, 0.02, 2.2, 8.9, 0.015, 3.4, '#7a2f2a'));
}
function museum(w: Work) {
  const { put, boards } = w;
  // The Mesa Room, where the walls are opened up to show what's underneath.
  build(w, 0, 'x', 0.9, 12.6, 28.2, 3.2, [15, 18, 21].map((x): Gap => [x, x + 1.4, 0.9, 2.4]));
  build(w, 0, 'z', 28.2, 0.9, 6.6, 3.2, [[2.9, 4.5, 0.12, 2.4]], ADOBE);
  build(w, 0, 'x', 6.6, 12.6, 28.2, 3.2, [[24.4, 26.6, 0, 2.4]]);
  beams(w, [12.6, 0.9, 28.2, 6.6], 3.2, 'z', 1.3, 0.24);
  const adobe = (x: number, z: number, wide: number, turn: number) => {
    const g: Geo[] = [box(wide, 2.5, 0.1, 0, 1.35, 0, '#6d4a33')];
    for (let r = 0; r < 14; r++) for (let k = 0; k < Math.ceil(wide / 0.5); k++) {
      const s = hash(r * 7.1 + k * 3.3 + x);
      const left = -wide / 2 + k * 0.5 + (r % 2 ? 0.12 : 0);
      if (left + 0.46 > wide / 2) continue;
      g.push(box(0.46, 0.155, 0.08 + s * 0.05, left + 0.23, 0.2 + r * 0.175, 0.05, ['#a98a68', '#b89a78', '#97785a', '#d8c4a6'][Math.floor(s * 4)]));
    }
    // Laths left in place where the plaster used to be.
    for (const q of [-wide / 2, 0, wide / 2]) g.push(box(0.1, 2.6, 0.08, q, 1.35, 0.14, '#7a4a30'));
    for (const y of [0.85, 1.7]) g.push(box(wide, 0.09, 0.07, 0, y, 0.14, '#7a4a30'));
    put(...turned(g, turn, x, z));
  };
  adobe(28, 1.95, 1.7, -PI / 2); adobe(28, 5.5, 1.8, -PI / 2); adobe(22.6, 6.42, 2.6, PI);
  put(...turned([box(2.6, 1.5, 0.4, 0, 0.75, 0.2, '#f3ede1'), box(1.3, 0.95, 0.1, 0, 0.5, 0.38, '#231a16'), box(2.9, 0.12, 0.56, 0, 1.55, 0.26, '#e6dcc8'), ...fire(0.9).map((g) => g.translate(0, 0.05, 0.5))], PI, 17.6, 6.5));
  thing(0, 16.2, 5.7, 19, 6.6);
  put(...chandelier(0.5, 18, 2.5, 3.7, 3, 1), ...chandelier(0.5, 24, 2.5, 3.7, 3, 1));
  exhibit(w, 15.4, 2, 1.2, 0.6, FINDS[4](1)); exhibit(w, 20.4, 2, 1.2, 0.6, FINDS[1](2)); exhibit(w, 21, 4.9, 1.2, 0.6, FINDS[3](2));
  boards.add('The Mesa Room', [12.46, 2.75, 3.7], -PI / 2, 1.9, 0.28, '#f4efe2', DARK);
  boards.add('Adobe, begun in the 1810s', [22.6, 2.85, 6.4], PI, 2.2, 0.24, '#33241b', '#e9ddc4');
  person(0, 'guest', 24.8, 2.4, 0.2, { says: ['That mud wall is older than the state.', 'You can see the straw in the bricks.'] });

  // A passage with a timeline, on the way to the Heritage Gallery.
  build(w, 0, 'x', 10.4, 9, 28.2, 3.4, [[17, 20.4, 0, 2.6]]);
  build(w, 0, 'z', 28.2, 6.6, 25, 3.6);
  beams(w, [12.6, 6.6, 28.2, 10.4], 3.2, 'z', 1.6);
  boards.add('Beyond the Gates', [22.6, 2.6, 10.26], PI, 3, 0.4, '#f4efe2', '#7a2f2a');
  ([['Before 1776: Ohlone land', '#6f7f5a'], ['1776: Spain builds a fort', '#a83a32'], ['1822: Mexico', '#2f6a4a'], ['1846: The United States', '#2f4b73'], ['1994: A national park', '#8a6a2a']] as const).forEach(([t, c], i) => {
    boards.add(t, [14.4 + i * 1.9 - (i > 0 ? 0 : 0), 1.7, 6.75], 0, 1.8, 0.3, '#f7f2e6', c);
    put(box(1.8, 1.1, 0.05, 14.4 + i * 1.9, 0.95, 6.75, '#efe6d2'), ...Array.from({ length: 4 }, (_, k) => box(1.3 - hash(i * 5 + k) * 0.6, 0.05, 0.01, 14.2 + i * 1.9, 1.3 - k * 0.14, 6.78, '#8a8172')));
  });

  // The Heritage Gallery.
  build(w, 0, 'z', 9, 10.4, 25, 3.6, [[21, 23, 0, 2.6]]);
  put(block(9, 28.2, 3.6, 3.75, 10.4, 25, '#3a3634'));
  for (const z of [13, 16.5, 20, 23]) put(block(9.4, 27.8, 3.36, 3.4, z - 0.03, z + 0.03, '#15171a'), ...Array.from({ length: 9 }, (_, i) => tube(0.05, 0.16, 10.4 + i * 2.1, 3.26, z, '#15171a', 0.07, 0.3, i % 2 ? undefined : '#ffe9c0')));
  // The wall of things found in the ground: shelf upon shelf, lit from inside.
  put(box(12, 2.8, 0.7, 20.4, 1.5, 24.5, '#e9e2d2'), box(11.7, 2.5, 0.04, 20.4, 1.5, 24.14, '#cdbf9f', 0, '#8a7a58'));
  for (let r = 0; r < 4; r++) {
    put(box(11.8, 0.04, 0.5, 20.4, 0.4 + r * 0.62, 23.95, '#2b2826'));
    for (let k = 0; k < 14; k++) put(...FINDS[Math.floor(hash(r * 9 + k) * 5)](k).map((g) => g.scale(0.85, 0.95, 0.7).translate(15.1 + k * 0.82, 0.43 + r * 0.62, 23.95)));
  }
  w.glass.push(new THREE.PlaneGeometry(12, 2.6).translate(20.4, 1.5, 23.68));
  thing(0, 14.4, 23.6, 26.4, 25);
  boards.add('Heritage Gallery', [18.7, 2.95, 10.56], 0, 3.2, 0.42, '#f4efe2', '#7a2f2a');
  boards.add('Found beneath your feet', [20.4, 3.15, 23.9], PI, 4, 0.36, '#33241b', '#e9ddc4');
  // The Ohlone room within a room: a tule boat under a painted bay.
  put(box(0.1, 2.6, 6, 27.95, 1.5, 15.4, '#7fa6b4'), box(0.12, 0.8, 6, 27.94, 0.75, 15.4, '#6f8a5a'), ...[13.4, 15, 17].map((z, i) => piece(new THREE.SphereGeometry(1.1 + i * 0.2, 14, 8).scale(0.06, 0.5, 1).translate(27.9, 1.2, z), { color: '#8a9a66' })));
  boards.add('Ohlone', [27.88, 2.9, 15.4], -PI / 2, 2, 0.36, '#f4efe2', '#6f7f5a');
  put(...[-0.2, 0, 0.2].map((s) => piece(new THREE.CapsuleGeometry(0.17, 2.6, 4, 10).rotateX(PI / 2).translate(26 + s, 0.42 + Math.abs(s) * 0.5, 15.4), { color: '#b79a5a' })), ...[-1.3, -0.5, 0.5, 1.3].map((z) => piece(new THREE.TorusGeometry(0.34, 0.02, 4, 14).translate(26, 0.44, 15.4 + z), { color: '#6f5a30' })));
  thing(0, 25.3, 13.6, 26.7, 17.2);
  // Cases, a model of the fort, and a film with a bench in front of it.
  for (const [x, z, k] of [[12, 13.4, 0], [12, 16.4, 2], [23.4, 12.6, 0], [23.4, 20.6, 3]]) exhibit(w, x, z, 1.4, 0.7, FINDS[k](x));
  put(box(3.4, 0.8, 2.4, 18.6, 0.4, 16.6, '#33302d'), box(3.3, 0.04, 2.3, 18.6, 0.82, 16.6, '#9a8a5e'), ...([[2.4, 0.12, 0, -0.8], [2.4, 0.12, 0, 0.8], [0.12, 1.6, -1.2, 0], [0.12, 1.6, 1.2, 0]] as const).map(([a, b, dx, dz]) => box(a, 0.16, b, 18.6 + dx, 0.92, 16.6 + dz, ADOBE)), box(0.6, 0.16, 0.24, 18.2, 0.92, 17, TERRA), tube(0.01, 0.4, 18.6, 1.04, 16.6, IRON));
  thing(0, 16.8, 15.3, 20.4, 17.9);
  boards.add('El Presidio, 1776', [18.6, 0.5, 15.38], PI, 1.8, 0.24, '#f4efe2', '#7a2f2a');
  put(box(0.08, 1.9, 3.2, 9.3, 1.7, 17.6, '#101215'), box(0.02, 1.7, 3, 9.36, 1.7, 17.6, '#6a5a48', 0.2, '#9a7a52'), box(0.03, 0.5, 2.9, 9.37, 1.15, 17.6, '#4a5a3a', 0.2, '#51613c'), box(0.5, 0.44, 2.4, 13.9, 0.22, 18.6, '#6a4630', 0.3));
  thing(0, 13.6, 17.4, 14.2, 19.8);
  person(0, 'guest', 13.9, 18.1, WEST, { sit: true, says: ['The whole city camped here after the earthquake in 1906.'] }); person(0, 'elder', 13.9, 19.1, WEST, { sit: true, says: ['I was stationed here. It smelled of eucalyptus and boot polish.'] });
  person(0, 'clerk', 22, 18, 2.4, { says: ['Everything in that wall was dug up within a mile of here.', 'The archaeologists are out front most days.'] }); person(0, 'guest', 18.8, 19, STREET);
}

// ---------------------------------------------------------------- Courtyard, offices and classrooms

function middleOfClub(w: Work) {
  const { put, boards } = w;
  // A walk with posts along the open side of Hardie Courtyard.
  build(w, 0, 'z', -5.2, 14.4, 25, 3.2, [], '#b98a62', 0.5);
  put(block(5.2, 9, 3.2, 3.32, 10.4, 25, '#efe6d6'));
  for (const z of [14.6, 17.2, 19.8, 22.4, 24.8]) { put(box(0.3, 3.2, 0.3, 5.3, 1.6, z, DARK), box(3.7, 0.2, 0.2, 7.1, 3.1, z, DARK)); thing(0, 5.12, z - 0.18, 5.48, z + 0.18); }
  boards.add('Hardie Courtyard', [5.3, 2.8, 18.5], PI / 2, 2.2, 0.3, '#f4efe2', DARK);
  // Andy Goldsworthy's Earth Wall: a ball of curved branches, half dug out of rammed earth.
  for (let k = 0; k < 11; k++) put(box(0.02, 0.05, 10.4, -4.94, 0.25 + k * 0.28, 19.7, k % 2 ? '#a5764f' : '#c49a72'));
  put(piece(new THREE.SphereGeometry(0.92, 20, 14).translate(-5.1, 1.65, 19.6), { color: '#6a4a34' }));
  for (let i = 0; i < 46; i++) {
    const [a, b, c] = [hash(i * 1.7) * PI, hash(i * 2.9) * PI, hash(i * 4.3) * PI];
    put(piece(new THREE.TorusGeometry(0.9 + hash(i) * 0.07, 0.018 + hash(i * 3) * 0.016, 4, 16, PI * (0.5 + hash(i * 5) * 0.7)).rotateX(a).rotateY(b).rotateZ(c).translate(-5.02, 1.65, 19.6), { color: ['#8a6a4e', '#5c4332', '#a08262'][i % 3] }));
  }
  thing(0, -5.2, 18.6, -4, 20.6);
  // Paving, planting beds and benches, open to the sky.
  put(block(-5, 5.2, -0.1, 0.015, 14.5, 25, '#b7a58c'));
  for (let i = 0; i < 9; i++) put(block(-5, 5.2, 0.015, 0.02, 15.4 + i * 1.15, 15.43 + i * 1.15, '#978670'));
  for (const [x, z] of [[-1.6, 16.2], [3.2, 16.2], [-1.6, 23.4], [3.2, 23.4]]) {
    put(box(1.9, 0.4, 1.2, x, 0.2, z, '#a9a08e'), ...Array.from({ length: 16 }, (_, i) => piece(new THREE.ConeGeometry(0.06, 0.7 + hash(i + x) * 0.5, 4).rotateZ((hash(i * 3 + z) - 0.5) * 0.9).translate(x - 0.75 + (i % 8) * 0.21, 0.72, z + (i > 7 ? 0.25 : -0.25)), { color: ['#5d7d58', '#7f9a62', '#4a6a4a'][i % 3] })));
    thing(0, x - 0.95, z - 0.6, x + 0.95, z + 0.6);
  }
  put(box(2, 0.08, 0.5, 1, 0.45, 19.8, '#8a6242'), ...[-0.8, 0.8].map((d) => box(0.1, 0.42, 0.44, 1 + d, 0.21, 19.8, IRON)));
  thing(0, 0, 19.5, 2, 20.1);
  person(0, 'guest', 1, 19.8, WEST, { sit: true, says: ['It’s all eucalyptus from the forest up the hill.', 'Out of the wind, for once.'] });

  // The back corridor, with offices along it.
  const [c0, c1, h] = [25, 27.6, 3.3];
  build(w, 0, 'x', c0, -28.2, 28.2, h, [[-17, -14.6, 0, 2.4], [5.6, 8.6, 0, 2.6], ...[-26, -22, -11, -3, 1].map((x): Gap => [x, x + 1.8, 0.9, 2.4])]);
  put(block(-28.2, 18.4, h, h + 0.12, c0, 37, '#f1ece0'));
  for (let x = -26; x < 18; x += 4) put(box(1.2, 0.04, 0.3, x, h - 0.03, 26.3, '#fff6e4', 0, '#fff0d0'));
  build(w, 0, 'z', -28.2, 0.9, 37, 3.3);
  build(w, 0, 'z', 18.4, 25, 37, 4.5);
  build(w, 0, 'x', 37, -28.2, 18.4, h, [[-26, 2.3], [-19.8, 2.3], [-13.6, 2.3], [-9, 0.9], [6.4, 0.9]].map(([x, low]): Gap => [x, x + 2, low, 2.95]));
  const rooms: [name: string, from: number, to: number][] = [['Presidio Trust', -28.2, -22], ['Events', -22, -15.8], ['Archaeology', -15.8, -9.4], ['Classroom 1', -9.4, -0.2], ['Classroom 2', -0.2, 9]];
  rooms.forEach(([name, a, b], i) => {
    build(w, 0, 'x', c1, a, b, h, [[a + 0.8, a + 1.9, 0, 2.3], [a + 2.5, b - 0.5, 0.8, 2.3]], '#f1ece0', 0.14);
    if (b < 9) build(w, 0, 'z', b, c1, 37, h, [], '#f1ece0', 0.14);
    boards.add(name, [a + 1.35, 2.62, c1 - 0.1], PI, 1.5, 0.24, '#f4efe2', DARK);
    const mid = (a + b) / 2;
    if (i < 3) {
      for (const [x, z] of [[mid + 1, 30.6], [mid - 1.2, 34.4]]) {
        put(box(1.7, 0.05, 0.8, x, 0.74, z, '#a97a4e', 0.3), ...[-0.75, 0.75].map((s) => box(0.06, 0.72, 0.7, x + s, 0.36, z, '#4a4f54')), box(0.6, 0.36, 0.03, x, 1.05, z - 0.18, '#15181c', 0.5, '#4f7fa0'), box(0.24, 0.03, 0.3, x + 0.6, 0.78, z, '#efe9da'));
        thing(0, x - 0.85, z - 0.4, x + 0.85, z + 0.4);
        seatAt(w, x, z + 0.75, STREET, '#3f5560');
        thing(0, x - 0.2, z + 0.55, x + 0.2, z + 0.95);
      }
      person(0, 'office', mid + 1, 31.35, STREET, { sit: true, says: [['Every tree out there is on a spreadsheet of mine.', 'We look after about eight hundred buildings.'], ['A wedding upstairs, a lecture in the hall, and I’m out of chairs.'], ['This box is all roof tile. So are those nine.', 'Yesterday we found a button. Good day.']][i] });
      // Shelves of files, or finds waiting to be cleaned.
      put(box(2.6, 2.1, 0.36, mid, 1.05, 36.6, '#7a5a40'), ...Array.from({ length: 27 }, (_, k) => box(0.22, 0.42, 0.26, mid - 1.1 + (k % 9) * 0.275, 0.4 + Math.floor(k / 9) * 0.62, 36.42, i === 2 ? ['#c9b48a', '#b99a6a', '#d9c9a4'][k % 3] : ['#7a2f2a', '#2f4b5a', '#c9a04a', '#e9e2d2'][Math.floor(hash(k + i) * 4)])));
      thing(0, mid - 1.3, 36.2, mid + 1.3, 37);
    } else {
      put(box(3.4, 1.6, 0.06, mid, 1.9, 36.85, '#f7f7f2', 0.2, '#6a7a80'), box(3.6, 0.08, 0.1, mid, 2.74, 36.82, IRON));
      for (let r = 0; r < 3; r++) for (const s of [-1, 1]) {
        const [x, z] = [mid + s * 1.9, 30.2 + r * 1.75];
        put(box(2.2, 0.05, 0.6, x, 0.72, z, '#d9c29a', 0.3), ...[-1, 1].map((q) => box(0.05, 0.7, 0.5, x + q, 0.36, z, '#6a7074')));
        thing(0, x - 1.1, z - 0.95, x + 1.1, z + 0.3);
        for (const q of [-0.5, 0.5]) { seatAt(w, x + q, z - 0.65, BACK, ['#b8593a', '#3f6f7a', '#d0a040'][r]); if (i === 3 && hash(x + z + q) < 0.55) person(0, someone(x * 3 + z + q), x + q, z - 0.65, BACK, { sit: true, says: ['Shh. We’re making adobe bricks after this.'] }); }
      }
      if (i === 3) person(0, 'office', mid, 35.6, STREET, { says: ['Who can tell me what adobe is made of?', 'Mud, straw, water and patience.'] });
    }
  });
}

// ---------------------------------------------------------------- Colibrí

function colibri(w: Work) {
  const { put, boards } = w;
  build(w, 0, 'x', 0.9, -28.2, -5.3, 3.2, [[-17.8, -15.8, 0, 2.5], ...[-27, -24, -21, -13.6, -10.6, -7.6].map((x): Gap => [x, x + 1.5, 0.9, 2.4])], '#f0dfc0');
  build(w, 0, 'x', 13, -28.2, -5.3, 3.2, [[-10.8, -8, 0, 2.5], [-26.6, -20, 1.05, 2.3]], '#f0dfc0');
  build(w, 0, 'z', -12, 13, 18, 3.2, [], '#f0dfc0');
  build(w, 0, 'x', 18, -28.2, -12, 3.2, [], '#f0dfc0');
  beams(w, [-28.2, 0.9, -5.3, 13], 3.2, 'z', 1.5, 0.22);
  put(block(-28.2, -12, 3.2, 3.3, 13, 18, '#e9e4da'));
  boards.add('Colibrí Mexican Bistro', [-16.8, 2.82, 1.05], 0, 3.4, 0.36, '#ffe9b0', '#8a2f3a');
  // A band of painted tiles round the room.
  for (let i = 0; i < 74; i++) put(box(0.29, 0.29, 0.02, -28 + i * 0.306, 0.62, 12.86, ['#2f5fa0', '#f4efe0', '#d9a03a', '#f4efe0', '#3f8f7a'][i % 5], 0.5));
  // The bar.
  put(box(8, 1.05, 0.7, -16.4, 0.53, 10.4, '#5a3524', 0.3), box(8.3, 0.07, 0.9, -16.4, 1.09, 10.4, '#b5773f', 0.5), box(7, 2.4, 0.3, -16.4, 1.2, 12.7, '#4a2d20'), ...[1.25, 1.75, 2.2].flatMap((y, i) => [box(6.8, 0.04, 0.34, -16.4, y, 12.5, '#8a5a38'), ...goods('bottles', 6.4, 0.24, y + 0.02, i * 7).map((g) => g.translate(-16.4, 0, 12.5))]));
  thing(0, -20.5, 9.95, -12.3, 10.85); thing(0, -20, 12.3, -12.8, 13);
  for (let i = 0; i < 7; i++) {
    const x = -19.7 + i * 1.1;
    put(tube(0.18, 0.06, x, 0.76, 9.5, '#8a2f3a'), tube(0.025, 0.74, x, 0.37, 9.5, IRON), tube(0.17, 0.02, x, 0.02, 9.5, IRON));
    if (hash(i * 3.7) < 0.55) person(0, someone(i * 5), x, 9.5, BACK, { sit: true, up: 0.3, says: ['The one with the smoky salt. Two of them.', 'I come for the bar and stay for the patio.'] });
    if (i % 2) put(tube(0.035, 0.09, x, 1.17, 10.2, '#c9d98a', 0.045, 0.8), tube(0.008, 0.7, x, 2.75, 10.4, IRON), ball(0.14, x, 2.32, 10.4, '#e8a24a', 1.2, 0.2, '#ffb45a'));
  }
  person(0, 'waiter', -17.2, 11.6, STREET, { says: ['Margarita? We squeeze the limes ourselves.', 'Happy hour’s three to six, Monday to Friday.'] });
  // Tables, and dinner on them.
  for (const [x, z] of [[-26.4, 3], [-23, 3], [-19.8, 3], [-13.2, 3], [-9.6, 5.8], [-26.4, 6.6], [-23, 6.6], [-19.8, 6.6], [-13.2, 6.6], [-26.4, 10.4], [-23, 10.4]]) {
    put(box(1.3, 0.06, 0.9, x, 0.74, z, '#8a5a38', 0.35), tube(0.05, 0.7, x, 0.36, z, IRON), box(0.7, 0.03, 0.6, x, 0.02, z, IRON), tube(0.07, 0.05, x, 0.8, z, '#33302d'), ball(0.05, x, 0.83, z, '#6f9a4a', 0.6), ...goldLamp(x + 0.45, 0.77, z - 0.3));
    thing(0, x - 1, z - 0.5, x + 1, z + 0.5);
    for (const s of [-1, 1]) {
      const turn = s < 0 ? EAST : WEST;
      seatAt(w, x + s * 0.86, z, turn, ['#c2662a', '#2f7f7a', '#8a2f3a'][Math.floor(hash(x + z) * 3)]);
      put(tube(0.14, 0.015, x + s * 0.36, 0.78, z, '#f4efe2'), ...[-0.05, 0.05].map((q) => piece(new THREE.CylinderGeometry(0.06, 0.06, 0.03, 10, 1, false, 0, PI).rotateX(-PI / 2).translate(x + s * 0.36, 0.8, z + q), { color: '#e2b45a' })));
      if (hash(x * 1.3 + z * 2.1 + s) < 0.68) person(0, someone(x + z * 3 + s), x + s * 0.86, z, turn, { sit: true, says: ['Order the chile relleno. Trust me.', 'The ceviche, then the carnitas. Then a nap.', 'They make the tortillas while you watch.'] });
    }
  }
  person(0, 'waiter', -16.6, 5, STREET, { says: ['Welcome to Colibrí. Inside, or out on the patio?', 'The carnitas are good today. They’re good every day.'] });
  // Hummingbirds, which is what the name means, and cut paper overhead.
  for (const [x, y, z] of [[-28.02, 2.1, 5], [-28.02, 1.9, 8.6]]) put(ball(0.16, x, y, z, '#2f8f7a', 0.7), piece(new THREE.ConeGeometry(0.03, 0.4, 6).rotateX(PI / 2).translate(x, y + 0.06, z + 0.3), { color: IRON }), piece(new THREE.SphereGeometry(0.3, 10, 6).scale(0.08, 0.35, 1).rotateX(0.8).translate(x, y + 0.22, z - 0.16), { color: '#7a4a9a' }));
  // The kitchen, with someone at the comal.
  put(box(6.4, 0.9, 0.8, -23.3, 0.45, 13.7, '#b4b9bc', 0.8), box(6, 0.9, 0.8, -20, 0.45, 17.3, '#b4b9bc', 0.8), tube(0.5, 0.05, -23.3, 0.94, 13.7, '#26221f'), ...Array.from({ length: 5 }, (_, i) => tube(0.1, 0.012, -23.3 + Math.cos(i * 1.26) * 0.28, 0.975, 13.7 + Math.sin(i * 1.26) * 0.28, '#ecd9a4')), box(5, 0.6, 0.9, -20, 2.5, 17.2, '#c9cdd0', 0.7), ...[-2, -1, 0, 1].map((d) => tube(0.2, 0.26, -20 + d, 1.04, 17.3, '#c9cdd0', 0.2, 0.9)));
  person(0, 'chef', -23.3, 14.7, STREET, { says: ['Masa, water, salt. That’s all a tortilla is.', 'Thirty seconds a side. Don’t walk away.'] });

  // The patio: open sky, heaters, coloured flags and somebody playing.
  build(w, 0, 'z', -5.45, 13, 18, 3.2, [], '#f0dfc0', 0.1);
  put(block(-28.2, -5.4, -0.1, 0.015, 18, 25, '#b8704f'), block(-12, -5.4, -0.1, 0.015, 13, 18, '#b8704f'));
  for (const [x, z] of [[-26, 20], [-22, 20], [-18, 20], [-11, 20], [-26, 23], [-22, 23], [-11.4, 23.2]]) {
    put(tube(0.5, 0.05, x, 0.74, z, '#2f7f7a', 0.5, 0.4), tube(0.04, 0.72, x, 0.36, z, IRON), tube(0.28, 0.03, x, 0.02, z, IRON), ...goldLamp(x, 0.77, z));
    thing(0, x - 1, z - 0.5, x + 1, z + 0.5);
    for (const s of [-1, 1]) { seatAt(w, x + s * 0.8, z, s < 0 ? EAST : WEST, '#d9a03a'); if (hash(x * 2.3 + z + s) < 0.6) person(0, someone(x * 2 + z + s), x + s * 0.8, z, s < 0 ? EAST : WEST, { sit: true, says: ['Sit under the heater. It’s San Francisco.'] }); }
  }
  for (const x of [-24, -14.4]) { put(tube(0.24, 0.5, x, 0.25, 21.5, '#6f7478', 0.24, 0.8), tube(0.03, 1.7, x, 1.3, 21.5, '#9aa0a4', 0.03, 0.8), tube(0.1, 0.24, x, 2.2, 21.5, '#e8823a', 0.1, 0, '#ff7a2a'), piece(new THREE.ConeGeometry(0.46, 0.16, 18).translate(x, 2.42, 21.5), { color: '#b4b9bc', shine: 0.8 })); thing(0, x - 0.26, 21.24, x + 0.26, 21.76); }
  for (const z of [19.4, 21.6, 23.8]) {
    put(bar([-28.1, 3.1, z], [-5.4, 3.1, z], 0.015, IRON));
    for (let i = 0; i < 44; i++) put(box(0.4, 0.28, 0.006, -27.8 + i * 0.51, 2.95, z, ['#d23a6a', '#f0a02a', '#2f9f8a', '#7a4ab0', '#3a7fc4', '#e0502a'][(i + Math.round(z)) % 6]));
  }
  person(0, 'musician', -7, 21.4, WEST, { says: ['This one’s for the couple by the heater.', 'Any requests? Not that one.'] });
  put(...turned(plant(1.8), 0, -27.6, 24.4), ...turned(plant(1.8), 1, -6.2, 24.4));
  thing(0, -28, 24, -27.2, 24.8); thing(0, -6.6, 24, -5.8, 24.8);
}

// ---------------------------------------------------------------- Upstairs

const STAIR: Rect = [9.6, 31, 16.6, 33.4];
const LIFT: { area: Rect; door: [number, number] } = { area: [9.4, 34.4, 11.7, 36.6], door: [34.8, 36.2] };
function upstairs(w: Work) {
  const { put, boards } = w;
  // Stairs of oak with an iron rail.
  const n = 26;
  for (let i = 0; i < n; i++) { const x = STAIR[0] + ((i + 0.5) * (STAIR[2] - STAIR[0])) / n; put(box((STAIR[2] - STAIR[0]) / n + 0.02, 0.16, 2.3, x, ((i + 1) * UP) / n - 0.08, 32.2, i % 2 ? '#a97a4e' : '#a2744a', 0.3)); }
  for (const z of [31.05, 33.35]) { put(bar([STAIR[0], 0.95, z], [STAIR[2], UP + 0.95, z], 0.06, DARK)); for (let i = 0; i < 20; i++) { const t = (i + 0.5) / 20; put(box(0.025, 0.95, 0.025, STAIR[0] + t * (STAIR[2] - STAIR[0]), t * UP + 0.48, z, IRON)); } }
  for (let i = 0; i <= 28; i++) for (const z of [30.95, 33.45]) put(box(0.025, 0.95, 0.025, 9.6 + i * 0.25, UP + 0.48, z, IRON));
  for (const z of [30.95, 33.45]) put(box(7, 0.06, 0.07, 13.1, UP + 0.96, z, DARK));
  put(...Array.from({ length: 10 }, (_, i) => box(0.025, 0.95, 0.025, 9.55, UP + 0.48, 31 + i * 0.26, IRON)), box(0.07, 0.06, 2.5, 9.55, UP + 0.96, 32.2, DARK));
  thing(1, 9.4, 30.9, 9.6, 33.5);
  // The floor between, leaving the stairwell open.
  for (const [x0, z0, x1, z1] of FLOORS) put(block(x0, x1, UP - 0.28, UP - 0.03, z0, z1, '#e9e2d4'));
  // The lift.
  const [x0, z0, x1, z1] = LIFT.area;
  put(...[0, UP].flatMap((y) => [block(x0, x1, y, y + 4.4, z0 - 0.14, z0, WHITE), block(x0, x1, y, y + 4.4, z1, z1 + 0.14, WHITE), block(x0 - 0.14, x0, y, y + 4.4, z0, z1, WHITE), block(x1, x1 + 0.12, y, y + 4.4, z0, LIFT.door[0], WHITE), block(x1, x1 + 0.12, y, y + 4.4, LIFT.door[1], z1, WHITE), block(x1, x1 + 0.12, y + 2.3, y + 4.4, LIFT.door[0], LIFT.door[1], WHITE)]));
  for (const k of [0, 1]) { wall(k, x0 - 0.2, z0 - 0.15, x0, z1 + 0.15); wall(k, x0, z0 - 0.15, x1 + 0.1, z0); wall(k, x0, z1, x1 + 0.1, z1 + 0.15); wall(k, x1 - 0.04, z0, x1 + 0.1, LIFT.door[0]); wall(k, x1 - 0.04, LIFT.door[1], x1 + 0.1, z1); }
  boards.add('Ortega Ballroom upstairs', [14, 2.9, 25.16], 0, 3, 0.32, '#f4efe2', DARK);

  // Upstairs lobby.
  const h = 4.8;
  build(w, 1, 'x', 27.6, 8.4, 18.4, h, [11, 13.6, 16.2].map((x): Gap => [x - 0.75, x + 0.75, 0.9, 2.8]));
  build(w, 1, 'z', 18.4, 27.6, 37, h, [[29, 31, 0.9, 2.8], [33.6, 35.6, 0.9, 2.8]]);
  build(w, 1, 'x', 37, 8.4, 18.4, h, [[13, 16, 0.9, 2.8]]);
  put(block(8.4, 18.4, UP + h, UP + h + 0.1, 27.6, 37, '#efe6d6'), ...chandelier(0.8, 14, UP + 3, 29.4, UP + h, 2), ...turned(plant(1.8), 1, 17.8, 36.4, UP), box(2, 0.42, 0.6, 14.4, UP + 0.21, 36.5, '#7a2f2a'));
  thing(1, 17.4, 36, 18.3, 36.9); thing(1, 13.4, 36.2, 15.4, 36.8);
  // The ballroom: white walls, steel trusses, and glass from floor to ceiling on both sides.
  const [bx, bz0, bz1, bh] = [8.4, 24.6, 39.8, 6.1];
  build(w, 1, 'z', bx, bz0, bz1, bh, [[28.2, 30.4, 0, 2.6]]);
  build(w, 1, 'z', -bx, bz0, bz1, bh);
  build(w, 1, 'x', bz0, -bx, bx, bh, [[-8.1, -4.4, 0.05, 4.4], [-4.1, -1.2, 0.05, 4.4], [-1, 1, 0, 2.5], [1.2, 4.1, 0.05, 4.4], [4.4, 8.1, 0.05, 4.4]]);
  build(w, 1, 'x', bz1, -bx, bx, bh, [[-7.8, -4, 0.05, 4], [-3.6, 0.2, 0.05, 4], [0.6, 4.2, 0.05, 4]]);
  for (const s of [-1, 1]) put(piece(new THREE.BoxGeometry(16.9, 0.1, 8.1).rotateX(s * 0.24).translate(0, UP + bh + 0.92, (bz0 + bz1) / 2 + s * 3.85), { color: '#f1ece0' }));
  for (const s of [-1, 1]) put(piece(new THREE.ExtrudeGeometry(new THREE.Shape([[-7.7, 0], [7.7, 0], [0, 1.95]].map(([a, b]) => new THREE.Vector2(a, b))), { depth: 0.1, bevelEnabled: false }).rotateY(PI / 2).translate(s * bx - 0.05, UP + bh - 0.02, (bz0 + bz1) / 2), { color: '#efe8da' }));
  for (let x = -6.3; x < 7; x += 3.15) {
    const mid = (bz0 + bz1) / 2;
    put(block(x - 0.07, x + 0.07, UP + bh - 0.2, UP + bh, bz0, bz1, '#3a3f43'), ...[-1, 1].map((s) => bar([x, UP + bh, mid + s * 7.4], [x, UP + bh + 1.75, mid], 0.12, '#3a3f43')), tube(0.04, 1.8, x, UP + bh + 0.8, mid, '#3a3f43'), ...[-1, 1].map((s) => bar([x, UP + bh, mid], [x, UP + bh + 0.9, mid + s * 3.6], 0.07, '#3a3f43')));
    for (const z of [28.4, 32.2, 36]) put(tube(0.01, 1.5, x, UP + bh - 0.9, z, IRON), tube(0.22, 0.4, x, UP + bh - 1.8, z, '#f3ead6', 0.22, 0.1, '#ffd9a0'));
  }
  // Set for a wedding, with a floor to dance on and a band.
  for (const [x, z, s] of [[-5.8, 27.6, 1], [-5.8, 31.6, 2], [-5.8, 35.6, 3], [5.4, 33.4, 4], [5.4, 37.2, 5], [-1.6, 37.2, 6]]) roundTable(w, 1, x, z, 0.85, 8, 0.45, s);
  put(box(6, 0.02, 6, 0.6, UP + 0.02, 30.6, '#c99a62', 0.6));
  for (const [x, z, t] of [[-0.6, 30, 0.4], [0.2, 30.2, PI + 0.4], [1.9, 32, 2], [2.4, 31.4, -1.1]]) person(1, someone(x * 9 + z), x, z, t, { says: ['I only know the one step.', 'Best view of the bay from any dance floor in the city.'] });
  person(1, 'waiter', 6.6, 30.8, WEST, { says: ['Champagne? The speeches are nearly over.'] }); person(1, 'musician', 3.6, 27, BACK, { says: ['We do weddings, jazz and one very slow waltz.'] });
  boards.add('Ortega Ballroom', [8.54, UP + 3, 29.3], PI / 2, 2.4, 0.34, '#f4efe2', DARK);
  // Out on the terrace, over the parade ground to the bay.
  put(block(-bx, bx, UP - 0.28, UP, 21.6, bz0, '#a99a84'));
  for (const [a, b, z] of [[-bx, bx, 21.65]] as const) { put(box(b - a, 0.07, 0.08, 0, UP + 1.05, z, DARK), box(b - a, 0.05, 0.05, 0, UP + 0.12, z, IRON)); for (let x = a; x <= b; x += 0.28) put(box(0.025, 1, 0.025, x, UP + 0.55, z, IRON)); thing(1, a, z - 0.1, b, z + 0.1); }
  for (const x of [-bx, bx]) { put(box(0.08, 0.07, 3, x, UP + 1.05, 23.1, DARK)); for (let z = 21.8; z < 24.5; z += 0.28) put(box(0.025, 1, 0.025, x, UP + 0.55, z, IRON)); thing(1, x - 0.1, 21.5, x + 0.1, bz0); }
  for (const [x, z] of [[-7.6, 22], [-2.6, 22], [2.6, 22], [7.6, 22]]) put(box(0.26, UP - 0.28, 0.26, x, (UP - 0.28) / 2, z, WHITE));
  for (const x of [-2.6, 2.6]) thing(0, x - 0.15, 21.85, x + 0.15, 22.15);
  person(1, 'guest', 3, 22.4, STREET, { says: ['There’s the parade ground, and there’s the bay.', 'You’d never guess there was a museum under us.'] });
}
const FLOORS: Rect[] = [[-8.4, 24.6, 8.4, 39.8], [8.4, 27.6, 18.4, 31], [8.4, 31, 9.6, 33.4], [16.6, 31, 18.4, 33.4], [8.4, 33.4, 9.26, 37], [9.26, 33.4, 11.82, 34.26], [9.26, 36.74, 11.82, 37], [11.82, 33.4, 18.4, 37]];

/** Draws everything, noting where the walls, furniture and people are on the way. */
export function layOutClub(w: Work) {
  for (const list of [...plans.walls, ...plans.things, plans.people]) list.length = 0;
  // Glazed doors to the street. You leave by them rather than walk through.
  for (const x of [8.9, -16.8]) {
    wall(0, x - 1, 0.6, x + 1, 0.95);
    w.glass.push(new THREE.PlaneGeometry(1.9, 2.4).translate(x, 1.25, 0.86));
    w.put(box(0.08, 2.5, 0.1, x, 1.25, 0.86, DARK), ...[-0.12, 0.12].map((d) => box(0.03, 0.5, 0.06, x + d, 1.1, 0.96, '#b9924a', 0.8)), box(1.9, 0.2, 0.08, x, 0.12, 0.86, DARK));
  }
  for (const part of [moraga, lobby, museum, middleOfClub, colibri, upstairs]) part(w);
}

let looks: { oak: THREE.Material; clay: THREE.Material } | undefined;
export const CLUB: HallPlan = {
  ids: ['way/32775201'],
  name: 'The Presidio Officers’ Club',
  origin: [CLUB_FRONT[0] + CLUB_ALONG[1] * MID, CLUB_FRONT[1] - CLUB_ALONG[0] * MID],
  along: CLUB_ALONG,
  half: [28, MID],
  levels: [0, UP],
  floors: ['1: Moraga Hall, museum and Colibrí', '2: Ortega Ballroom'],
  doors: [{ at: [8.9, 0.9 - MID], inward: [0, 1] }, { at: [-16.8, 0.9 - MID], inward: [0, 1] }],
  ...plans,
  ramps: [{ low: 0, area: slide(STAIR), up: 1 }],
  lift: { area: slide(LIFT.area), door: [LIFT.door[0] - MID, LIFT.door[1] - MID] },
  ceiling(level, x, z) {
    const f = z + MID;
    if (level === 1) return f < 24.6 ? OPEN_SKY : UP + (x < 8.4 ? 6 : 4.7);
    if (x > 9 && x < 18.4 && f > 27.6) return UP + 4.7;
    if (Math.abs(x) < 5.2 && f < 14.4) return 4.1;
    const open = (Math.abs(x) < 5.2 && f > 14.4 && f < 21.6) || (x < -5.3 && f < 25 && (f > 18 || (f > 13 && x > -12)));
    return open ? OPEN_SKY : 3.2;
  },
  kindAt(level, x, z) {
    const f = z + MID;
    if (level === 1) return x < 8.4 ? 'bar' : 'lobby';
    if (x < -5.3 && f < 25) return 'food';
    if (x > 9 && f < 25 && f > 0.9 && (x > 12.6 || f > 10.4)) return 'gallery';
    if (f > 27.6 && x < 9) return x < -9.4 ? 'office' : 'school';
    return 'lobby';
  },
  build() {
    const floor = (map: THREE.Texture, color: string, roughness: number) => lit(new THREE.MeshStandardMaterial({ map, color, roughness }), 0.3);
    looks ??= { oak: floor(floorTexture('wood'), '#c9a78c', 0.28), clay: floor(floorTexture('stone'), '#c98a68', 0.7) };
    const group = new THREE.Group();
    const inner = new THREE.Group();
    inner.position.z = -MID;
    group.add(inner);
    const cells = new Map<string, Geo[]>();
    const boards = new Boards();
    const glass: Geo[] = [];
    const put = (...list: Geo[]) => {
      for (const g of list) {
        g.computeBoundingBox();
        const { min, max } = g.boundingBox!;
        const key = `${Math.floor((min.x + max.x) / 2 / 14)},${Math.floor((min.z + max.z) / 2 / 14)},${(min.y + max.y) / 2 > UP ? 1 : 0}`;
        cells.set(key, cells.get(key) ?? []);
        cells.get(key)!.push(g);
      }
    };
    layOutClub({ put, glass, boards });
    // The roofs, as you see them from the courtyards and the terrace.
    put(...clubRoofs(WHITE));
    // The hall's walls carry on above its ceiling, and the low walls meet their eaves.
    for (const [x0, z0, x1, z1, y0, y1] of [[-5.3, -1.5, -5.1, 14.5, 4.2, 5.6], [5.1, -1.5, 5.3, 14.5, 4.2, 5.6], [-5.3, 14.3, 5.3, 14.5, 4.2, 5.6], [-5.3, -1.5, 5.3, -1.3, 4.2, 5.6], [9, 24.88, 28.2, 25.12, 3.2, 4], [8.88, 10.4, 9.12, 25, 3.5, 4], [-28.2, 12.88, -5.3, 13.12, 3.1, 3.6], [-28.2, 17.88, -12, 18.12, 3.1, 3.55]]) put(block(x0, x1, y0, y1, z0, z1, WHITE));
    const own = (o: THREE.Mesh, shadow = false) => {
      o.userData.own = true;
      o.castShadow = shadow;
      o.receiveShadow = true;
      inner.add(o);
    };
    const { things, glass: pane } = materials();
    for (const list of cells.values()) own(new THREE.Mesh(merge(list), things), true);
    own(new THREE.Mesh(merge(glass.map((g) => { for (const n of Object.keys(g.attributes)) if (n !== 'position' && n !== 'normal') g.deleteAttribute(n); return g; })), pane));
    own(flat([[-28.2, 0.9, 28.2, 13], [-5.2, -1.4, 5.2, 0.9], [-5.3, 13, 5.2, 14.4], [5.2, 13, 28.2, 25], [-28.2, 25, 18.4, 37]], 0, looks.oak));
    own(flat([[-28.2, 13, -12, 18]], 0.004, looks.clay));
    own(flat(FLOORS, UP, looks.oak));
    own(boards.build());
    return group;
  },
};
