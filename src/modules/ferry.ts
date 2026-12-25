import * as THREE from 'three';
import type { Point } from '../geo/types.ts';
import type { HallPlan, Rect, Spot } from '../scene/hall.ts';
import { floorTexture, lit, materials } from '../scene/interior.ts';
import { merge, piece } from '../scene/shapes.ts';
import { hash } from '../sim/movers.ts';
import { brick } from './hillstone.ts';

/**
 * Inside the Ferry Building. Bays, passages, the tower and the openings in the upper floor are measured from the
 * drawings the Port published in 2023. The welcome desk, café, lamps and round windows follow SHACK15's own photographs.
 * The shops are real, but which bay each one has is approximate, and so is how SHACK15's other rooms are arranged.
 */
export const FERRY_ORIGIN: Point = [358.6, 215.1];
export const FERRY_ALONG: Point = [0.591, -0.806];

type Geo = THREE.BufferGeometry;
// x runs along the building towards the bridge. z points at the city, so the bay is at -23.6.
const [END, BAY, CITY, FRONT] = [100.6, -23.6, 23.8, 32.6];
const [N0, N1, MID] = [1.5, 14.5, 8]; // The nave upstairs.
const [A0, A1] = [3.7, 12.3]; // The aisle between the shops.
const [L1, L2] = [5.2, 9.4];
const [HOLE0, HOLE1] = [22.5, 65.5];
const EAVES = 14.9;
const PI = Math.PI;
/** Which way a person or chair faces. */
const [SOUTH, TO_BAY, NORTH, TO_CITY] = [0, PI / 2, PI, -PI / 2];

const GREY = '#a9a69c';
const PALE = '#d9d4c7';
const STEEL = '#4b4843';
const OAK = '#b98f62';
const SAGE = '#6f8f80';

export const box = (w: number, h: number, d: number, x: number, y: number, z: number, color: string, shine = 0.1, glow?: string) => piece(new THREE.BoxGeometry(w, h, d).translate(x, y, z), { color, shine, glow });
/** The same, from corner to corner. */
export const block = (x0: number, x1: number, y0: number, y1: number, z0: number, z1: number, color: string, shine = 0.1, glow?: string) => box(x1 - x0, y1 - y0, z1 - z0, (x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2, color, shine, glow);
export const tube = (r: number, h: number, x: number, y: number, z: number, color: string, r2 = r, shine = 0.2, glow?: string) => piece(new THREE.CylinderGeometry(r2, r, h, r > 0.3 ? 20 : r > 0.12 ? 12 : r > 0.03 ? 6 : 4).translate(x, y, z), { color, shine, glow });
export const ball = (r: number, x: number, y: number, z: number, color: string, flat = 1, shine = 0.1, glow?: string) => piece(new THREE.SphereGeometry(r, r > 0.1 ? 12 : 6, r > 0.1 ? 8 : 4).scale(1, flat, 1).translate(x, y, z), { color, shine, glow });
/** A bar from one point to another. */
export function bar(a: [number, number, number], b: [number, number, number], thick: number, color: string): Geo {
  const [p, q] = [new THREE.Vector3(...a), new THREE.Vector3(...b)];
  const g = new THREE.BoxGeometry(thick, thick, p.distanceTo(q)).applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 0, 1), q.clone().sub(p).normalize()));
  return piece(g.translate(...p.add(q).multiplyScalar(0.5).toArray()), { color, shine: 0.2 });
}
export const turned = (list: Geo[], turn: number, x: number, z: number, y = 0) => list.map((g) => g.rotateY(turn).translate(x, y, z));

interface Shop { name: string; sells: Stock; x: number; wide: number; west: boolean }
type Stock = 'bread' | 'cakes' | 'meat' | 'fish' | 'mushrooms' | 'bottles' | 'books' | 'bowls' | 'coffee' | 'beer' | 'tea' | 'hot' | 'knives' | 'jars' | 'gifts' | 'ice';
const FIVE = [0, 1, 2, 3, 4].map((i) => HOLE0 + 8.6 * (i + 0.5));
const THREE_BAYS = [76.35, 86.05, 95.75];
const SHOPS: Shop[] = (() => {
  const row = (names: [string, Stock][], xs: number[], west: boolean, wide: number) => names.map(([name, sells], i): Shop => ({ name, sells, x: xs[i], wide, west }));
  const north = (xs: number[]) => xs.map((x) => -x).reverse();
  return [
    // North half, from the far end to the middle.
    ...row([['Gott’s Roadside', 'hot'], ['Humphry Slocombe', 'ice'], ['The Epicurean Trader', 'bottles']], north(THREE_BAYS), true, 9.7),
    ...row([['Peaches Patties', 'hot'], ['Fort Point Beer Co.', 'beer'], ['Dandelion Chocolate', 'cakes'], ['Blue Bottle Coffee', 'coffee'], ['Mishka Dog Boutique', 'gifts']], north(FIVE), true, 8.6),
    ...row([['Parachute Bakery', 'bread'], ['Miette', 'cakes'], ['Tsar Nicoulai Caviar', 'fish']], north(THREE_BAYS), false, 9.7),
    ...row([['Heath Ceramics', 'bowls'], ['Fatted Calf', 'meat'], ['Acme Bread Company', 'bread'], ['A16 La Pala', 'hot'], ['Reem’s', 'hot']], north(FIVE), false, 8.6),
    { name: 'El Porteño Empanadas', sells: 'hot', x: -15.2, wide: 14.6, west: false },
    // South half.
    { name: 'Ferry Plaza Wine Merchant', sells: 'bottles', x: 13.35, wide: 18.3, west: false },
    ...row([['Stonehouse Olive Oil', 'bottles'], ['Bernal Cutlery', 'knives'], ['Recchiuti Confections', 'cakes'], ['Far West Fungi', 'mushrooms'], ['Mariposa Baking Co.', 'bread']], FIVE, false, 8.6),
    ...row([['Señor Sisig', 'hot'], ['Delica', 'hot'], ['Red Bay Coffee', 'coffee']], THREE_BAYS, false, 9.7),
    ...row([['Signal Coffee Roasters', 'coffee'], ['Imperial Tea Court', 'tea'], ['Lunette Cambodia', 'hot'], ['Nopa Fish', 'fish'], ['Cholita Linda', 'hot']], FIVE, true, 8.6),
    ...row([['Village Market', 'jars'], ['Fog City Flea', 'gifts'], ['Benedetta', 'jars']], THREE_BAYS, true, 9.7),
  ];
})();
const KIOSKS: [string, Stock, number][] = [['Ocean Malasada', 'bread', -84], ['The Frenchy Gourmet', 'jars', -13], ['Obour Foods', 'jars', 13], ['Nash Bakes', 'cakes', 84]];
/** The big rooms on the water, reached from the passages. */
const BAYSIDE: { name: string; from: number; to: number; books?: boolean }[] = [{ name: 'Arquet', from: -END, to: -71.6 }, { name: 'Hog Island Oyster Co.', from: -68.4, to: -7.4 }, { name: 'Book Passage', from: 4.4, to: 68.4, books: true }, { name: 'Bay Crossings', from: 71.6, to: END }];
const EATS = /bread|cakes|meat|fish|coffee|beer|tea|hot|ice/;

/** Names painted on boards: one picture for all of them, so they cost one draw. */
export class Boards {
  private list: { text: string; at: [number, number, number]; turn: number; wide: number; tall: number; ink: string; paper: string }[] = [];
  add(text: string, at: [number, number, number], turn: number, wide: number, tall: number, ink = '#f4efe2', paper = '#2b3a36') {
    this.list.push({ text, at, turn, wide, tall, ink, paper });
  }
  build(): THREE.Mesh {
    const [cols, w, h] = [4, 512, 80];
    const c = document.createElement('canvas');
    c.width = cols * w;
    c.height = Math.ceil(this.list.length / cols) * h;
    const g = c.getContext('2d')!;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    const geos = this.list.map(({ text, at, turn, wide, tall, ink, paper }, i) => {
      const [x, y] = [(i % cols) * w, Math.floor(i / cols) * h];
      g.fillStyle = paper;
      g.fillRect(x, y, w, h);
      g.fillStyle = ink;
      g.font = '700 46px Gabarito Variable, Gabarito, sans-serif';
      // The board is a different shape from its place in the picture, so squeeze the letters to match.
      const squeeze = (w / h) / (wide / tall);
      g.save();
      g.translate(x + w / 2, y + h / 2 + 3);
      g.scale(Math.min(squeeze, (w - 30) / g.measureText(text).width), 1);
      g.fillText(text, 0, 0);
      g.restore();
      const p = new THREE.PlaneGeometry(wide, tall);
      const uv = p.getAttribute('uv');
      for (let k = 0; k < uv.count; k++) uv.setXY(k, (x + 1 + uv.getX(k) * (w - 2)) / c.width, 1 - (y + 1 + (1 - uv.getY(k)) * (h - 2)) / c.height);
      return p.rotateY(turn).translate(...at);
    });
    const map = new THREE.CanvasTexture(c);
    map.colorSpace = THREE.SRGBColorSpace;
    map.anisotropy = 8;
    const all = new THREE.BufferGeometry();
    for (const name of ['position', 'normal', 'uv']) all.setAttribute(name, new THREE.Float32BufferAttribute(geos.flatMap((q) => [...q.toNonIndexed().getAttribute(name).array]), name === 'uv' ? 2 : 3));
    return new THREE.Mesh(all, lit(new THREE.MeshStandardMaterial({ map, roughness: 0.6 }), 0.55));
  }
}

/** Flat floors, given as rectangles. The pattern keeps its real size. */
export function flat(rects: Rect[], y: number, material: THREE.Material): THREE.Mesh {
  const [p, n, uv]: number[][] = [[], [], []];
  for (const [x0, z0, x1, z1] of rects) for (const [x, z] of [[x0, z0], [x0, z1], [x1, z1], [x0, z0], [x1, z1], [x1, z0]]) {
    p.push(x, y, z);
    n.push(0, 1, 0);
    uv.push(x, -z);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(n, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  const m = new THREE.Mesh(g, material);
  m.receiveShadow = true;
  return m;
}
const canvas = (size: number, draw: (g: CanvasRenderingContext2D) => void) => {
  const c = document.createElement('canvas');
  c.width = c.height = size;
  draw(c.getContext('2d')!);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
};
/** White and grey marble, set by hand. */
const mosaic = () => {
  const t = canvas(512, (g) => {
    g.fillStyle = '#b9b5aa';
    g.fillRect(0, 0, 512, 512);
    for (let i = 0; i < 64; i++) for (let j = 0; j < 64; j++) {
      const v = 196 + hash(i * 7.3 + j * 3.1) * 46 - (hash(i * 1.7 + j * 9.1) < 0.16 ? 52 : 0);
      g.fillStyle = `rgb(${v},${v - 3},${v - 10})`;
      g.fillRect(i * 8 + hash(i + j * 5) * 0.8, j * 8 + hash(j + i * 3) * 0.8, 7, 7);
    }
  });
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.setScalar(0.6);
  return t;
};
/** The state seal at the head of the stairs, in the spirit of the mosaic rather than a copy of it. */
const seal = () => canvas(1024, (g) => {
  const disc = (r: number, color: string) => { g.fillStyle = color; g.beginPath(); g.arc(0, 0, r, 0, 7); g.fill(); };
  g.translate(512, 512);
  disc(505, '#6b2738'); disc(480, '#d8c48e'); disc(462, '#4b3b63'); disc(372, '#d8c48e'); disc(360, '#a9c3cf');
  g.save();
  g.beginPath(); g.arc(0, 0, 360, 0, 7); g.clip();
  const hill = (points: number[][], color: string) => { g.fillStyle = color; g.beginPath(); points.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y))); g.fill(); };
  hill([[-380, 0], [-250, -150], [-160, -60], [-40, -210], [70, -70], [180, -170], [380, 10], [380, 60], [-380, 60]], '#8d93a8');
  hill([[-60, -185], [-40, -210], [-14, -178], [-40, -165]], '#f3f1ea');
  g.fillStyle = '#4f7f93'; g.fillRect(-380, 20, 760, 150);
  hill([[-380, 170], [-120, 120], [120, 150], [380, 120], [380, 380], [-380, 380]], '#8a8a52');
  for (const x of [-150, -60, 40]) { hill([[x, 60], [x + 60, 60], [x + 48, 80], [x + 10, 80]], '#5b3b26'); hill([[x + 28, -10], [x + 30, 54], [x + 62, 54]], '#f3f1ea'); hill([[x + 24, 0], [x + 24, 54], [x + 2, 54]], '#f3f1ea'); }
  // Minerva with her spear and shield, and the bear beside her.
  hill([[150, 60], [230, 60], [262, 270], [110, 270]], '#b8573f'); g.fillStyle = '#d9a57c'; g.beginPath(); g.arc(190, 30, 30, 0, 7); g.fill(); hill([[156, 26], [190, -26], [228, 26]], '#c79a3b');
  g.fillStyle = '#5b3b26'; g.fillRect(270, -110, 9, 380);
  g.fillStyle = '#c79a3b'; g.beginPath(); g.ellipse(118, 200, 44, 62, 0, 0, 7); g.fill();
  g.fillStyle = '#5a3d28'; g.beginPath(); g.ellipse(-20, 235, 84, 40, 0, 0, 7); g.ellipse(62, 220, 28, 24, 0, 0, 7); g.fill();
  g.restore();
  g.fillStyle = '#efe6c8';
  g.font = '700 58px Georgia, serif';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  const words = 'THE GREAT SEAL OF THE STATE OF CALIFORNIA ★ ';
  [...words].forEach((ch, i) => { g.save(); g.rotate((i / words.length) * PI * 2 - 2.6); g.fillText(ch, 0, -417); g.restore(); });
  g.globalAlpha = 0.16;
  g.strokeStyle = '#2c2620';
  for (let i = -512; i < 512; i += 9) { g.beginPath(); g.moveTo(i, -512); g.lineTo(i, 512); g.moveTo(-512, i); g.lineTo(512, i); g.stroke(); }
});

/** A wall with openings cut through it. x runs along it, and it faces +z. */
export interface Opening { x: number; wide: number; from: number; to: number; arched?: boolean }
export function pierced(x0: number, x1: number, y0: number, y1: number, holes: Opening[], thick: number): Geo {
  const s = new THREE.Shape([[x0, y0], [x1, y0], [x1, y1], [x0, y1]].map(([x, y]) => new THREE.Vector2(x, y)));
  for (const { x, wide, from, to, arched } of holes) {
    const r = wide / 2;
    const top = arched ? to - r : to;
    const h = new THREE.Path().moveTo(x - r, from).lineTo(x + r, from).lineTo(x + r, top) as THREE.Path;
    if (arched) h.absarc(x, top, r, 0, PI, false);
    else h.lineTo(x - r, top);
    h.lineTo(x - r, from);
    s.holes.push(h);
  }
  return new THREE.ExtrudeGeometry(s, { depth: thick, bevelEnabled: false, curveSegments: 14 }).translate(0, 0, -thick / 2);
}

export interface Work {
  /** Painted things, kept in stretches so only what's in view gets drawn. */
  put(...g: Geo[]): void;
  glass: Geo[];
  bricks: Geo[];
  boards: Pick<Boards, 'add'>;
}
const plans: Pick<HallPlan, 'walls' | 'things' | 'people'> = { walls: [[], [], []], things: [[], [], []], people: [] };
const wall = (level: number, ...r: Rect) => void plans.walls[level].push(r);
const thing = (level: number, ...r: Rect) => void plans.things[level].push(r);
const person = (level: number, role: string, x: number, z: number, turn: number, more: { sit?: boolean; up?: number; says?: string[] } = {}) => void plans.people.push({ level, role, at: [x, z], turn, ...more });
const VISITORS = ['diner', 'guest', 'office', 'elder'];
const someone = (seed: number) => VISITORS[Math.floor(hash(seed) * 4)];

/** Goods on a surface, `wide` along x and `deep` along z, resting at height y. */
export function goods(kind: Stock, wide: number, deep: number, y: number, seed: number): Geo[] {
  const list: Geo[] = [];
  const step = { books: 0.075, bottles: 0.13, beer: 0.14, jars: 0.16, tea: 0.18 }[kind as string] ?? 0.3;
  const rows = Math.max(1, Math.floor(deep / 0.3));
  for (let r = 0; r < rows; r++) for (let i = 0; i < Math.floor(wide / step); i++) {
    const k = hash(i * 3.7 + r * 11.3 + seed);
    if (k > 0.93) continue;
    const [x, z] = [-wide / 2 + (i + 0.5) * step, -deep / 2 + (r + 0.5) * (deep / rows)];
    const of = (...c: string[]) => c[Math.floor(hash(i * 5.9 + r * 2.3 + seed * 1.7) * c.length)];
    if (kind === 'bread') list.push(piece(new THREE.CapsuleGeometry(0.075, 0.12, 2, 5).rotateZ(PI / 2).rotateY(k).translate(x, y + 0.07, z), { color: of('#b9773a', '#a4622b', '#c98d4c', '#8d5227') }));
    else if (kind === 'cakes') list.push(tube(0.09, 0.08, x, y + 0.04, z, of('#5a3220', '#f0dcc0', '#d98fa0', '#3d2217', '#e9c15b')), ball(0.025, x, y + 0.095, z, '#b5313a'));
    else if (kind === 'meat') list.push(box(0.22, 0.08, 0.16, x, y + 0.04, z, of('#8f3a34', '#a84f44', '#7a2c28', '#d9b8a0'), 0.3));
    else if (kind === 'fish') list.push(piece(new THREE.SphereGeometry(0.13, 6, 4).scale(1, 0.32, 0.42).rotateY(0.5).translate(x, y + 0.06, z), { color: of('#a9b7bd', '#c98a78', '#7f929b', '#1c1c1f'), shine: 0.7 }));
    else if (kind === 'mushrooms') list.push(tube(0.022, 0.08, x, y + 0.04, z, '#efe6d4'), ball(0.07, x, y + 0.09, z, of('#c9a677', '#8b6446', '#efe4cf', '#d9a43c'), 0.55));
    else if (kind === 'bottles' || kind === 'beer') list.push(tube(0.038, 0.2, x, y + 0.1, z, of('#26472c', '#5a1f26', '#b98a3a', '#3b2a1a'), 0.038, 0.8), tube(0.014, 0.09, x, y + 0.24, z, '#1f2a20', 0.014, 0.7));
    else if (kind === 'books') list.push(box(0.06, 0.2 + k * 0.08, 0.17, x, y + 0.1 + k * 0.04, z, of('#7d2f2b', '#26456b', '#3f6246', '#c9b98f', '#4b3a5e', '#d08a3a', '#e8e2d4')));
    else if (kind === 'bowls') list.push(tube(0.05, 0.08, x, y + 0.04, z, of('#5b7f86', '#c9b79a', '#b5623f', '#e8e2d4', '#6d7a5a'), 0.11, 0.55));
    else if (kind === 'knives') list.push(box(0.03, 0.05, 0.11, x, y + 0.03, z + 0.05, of('#3a2a1e', '#14161a', '#8a5a34')), box(0.012, 0.045, 0.2, x, y + 0.03, z - 0.1, '#d5dadd', 1));
    else if (kind === 'jars' || kind === 'tea') list.push(tube(0.055, 0.13, x, y + 0.065, z, of('#c98a35', '#7a2f2a', '#6d7a3a', '#d9c9a0', '#3f5f4a'), 0.055, 0.6), tube(0.057, 0.02, x, y + 0.14, z, '#2b2e33'));
    else if (kind === 'coffee') list.push(tube(0.045, 0.11, x, y + 0.055, z, of('#f4f1ea', '#8a5a34', '#f4f1ea'), 0.052, 0.4));
    else if (kind === 'ice') list.push(tube(0.1, 0.06, x, y + 0.03, z, of('#f2d7c4', '#cfe0c3', '#d9a9b5', '#6b4632', '#f4ecd2')));
    else if (kind === 'hot') list.push(tube(0.11, 0.02, x, y + 0.01, z, '#f4f1ea', 0.12, 0.5), ball(0.075, x, y + 0.04, z, of('#c9853a', '#a33c2a', '#5f7d3a', '#d9b45a'), 0.6));
    else list.push(box(0.2, 0.1 + k * 0.14, 0.16, x, y + 0.05 + k * 0.07, z, of('#c0493a', '#2f6b8a', '#e0a93a', '#4f7f55', '#efeae0')));
  }
  return list;
}

export const chair = (color: string) => [box(0.44, 0.05, 0.44, 0, 0.45, 0, color, 0.3), box(0.05, 0.4, 0.44, -0.2, 0.7, 0, color, 0.3), ...[-1, 1].flatMap((s) => [-1, 1].map((t) => tube(0.018, 0.44, s * 0.18, 0.22, t * 0.18, STEEL)))];
/** A soft round seat, stacked in rolls like the ones by the welcome desk. */
const pouf = (color: string, w = 1) => [piece(new THREE.CapsuleGeometry(0.24, w * 0.7, 4, 12).rotateX(PI / 2).translate(0.08, 0.24, 0), { color }), piece(new THREE.CapsuleGeometry(0.2, w * 0.7, 4, 12).rotateX(PI / 2).translate(0.28, 0.4, 0), { color }), piece(new THREE.CapsuleGeometry(0.19, w * 0.8, 4, 12).rotateX(PI / 2).translate(-0.3, 0.62, 0), { color }), piece(new THREE.CapsuleGeometry(0.21, w * 0.8, 4, 12).rotateX(PI / 2).translate(-0.24, 0.32, 0), { color })];
export const plant = (tall = 1.6) => [tube(0.24, 0.45, 0, 0.23, 0, '#d9d0bf', 0.3), tube(0.025, tall * 0.7, 0, 0.45 + tall * 0.3, 0, '#5b4a38'), ...Array.from({ length: 22 }, (_, i) => piece(new THREE.SphereGeometry(0.2, 6, 4).scale(1, 0.12, 0.45).translate(0.24, 0, 0).rotateZ(0.4 + hash(i) * 0.8).rotateY(i * 2.4).translate(0, 0.55 + (i / 22) * tall * 0.9, 0), { color: i % 3 ? '#3f6a42' : '#5d8a50', shine: 0.3 }))];
export const goldLamp = (x: number, y: number, z: number) => [tube(0.05, 0.02, x, y + 0.01, z, '#c79a4a', 0.05, 0.8), tube(0.009, 0.28, x, y + 0.15, z, '#c79a4a', 0.009, 0.8), tube(0.06, 0.05, x, y + 0.31, z, '#e2b765', 0.045, 0.6, '#ffc66a')];

// ---------------------------------------------------------------- Ground floor

function shopFront({ name, sells, x, wide, west }: Shop, { put, glass, boards }: Work, i: number) {
  const s = west ? 1 : -1; // Away from the aisle.
  const front = west ? A1 : A0;
  const deep = west ? 8.6 : 11;
  const [l, r] = [x - wide / 2, x + wide / 2];
  const at = (d: number) => front + s * d;
  const span = (a: number, b: number): [number, number] => (s > 0 ? [at(a), at(b)] : [at(b), at(a)]);
  const paint = ['#e7e1d3', '#c9d2c6', '#d9c6b0', '#bccad0', '#e3d2bd', '#cfc8d2'][i % 6];
  // Side walls, back wall, and a pier each side of an open front.
  put(block(l, l + 0.12, 0, 4.7, ...span(0.3, deep), paint), block(r - 0.12, r, 0, 4.7, ...span(0.3, deep), paint), block(l, r, 0, 4.7, ...span(deep, deep + 0.15), paint));
  put(block(l, r, 3.55, 4.7, ...span(0, 0.35), GREY), box(wide, 0.14, 0.6, x, 3.5, at(0.15), PALE));
  for (const e of [l, r]) put(box(0.8, 4.7, 0.95, e, 2.35, at(0.2), GREY), box(0.95, 0.35, 1.1, e, 0.18, at(0.2), '#8f8c83'), box(0.95, 0.2, 1.1, e, 3.7, at(0.2), PALE));
  wall(0, l - 0.05, ...([span(0, deep)[0], l + 0.12, span(0, deep)[1]] as [number, number, number]));
  wall(0, r - 0.12, ...([span(0, deep)[0], r + 0.05, span(0, deep)[1]] as [number, number, number]));
  wall(0, l, ...([span(deep, deep + 0.3)[0], r, span(deep, deep + 0.3)[1]] as [number, number, number]));
  for (const e of [l, r]) wall(0, e - 0.4, ...([Math.min(at(-0.3), at(0.7)), e + 0.4, Math.max(at(-0.3), at(0.7))] as [number, number, number]));
  const tone = ['#2b3a36', '#5a2a24', '#24384f', '#3d3228', '#4a5a3a', '#1f2124'][(i * 5) % 6];
  boards.add(name, [x, 4.05, at(-0.03)], west ? PI : 0, Math.min(wide - 1.4, 5.4), 0.72, '#f4efe2', tone);

  // The counter, with goods on show in front of whoever is serving.
  const c = wide - 3.6;
  const cx = x - 0.8;
  const cz = at(2.6);
  put(box(c, 0.95, 0.8, cx, 0.48, cz, ['#7a5638', '#e4ddcf', '#4f5a56', '#a9784c'][i % 4], 0.3), box(c + 0.1, 0.05, 0.9, cx, 0.97, cz, '#efeae0', 0.6));
  put(...goods(sells, c - 0.3, 0.6, 1.0, i * 3.1).map((g) => g.translate(cx, 0, cz)));
  if (/bread|cakes|meat|fish|ice/.test(sells)) {
    glass.push(new THREE.BoxGeometry(c, 0.42, 0.02).translate(cx, 1.21, cz - s * 0.42), new THREE.BoxGeometry(c, 0.02, 0.7).translate(cx, 1.42, cz));
    put(box(c, 0.025, 0.03, cx, 1.42, cz - s * 0.42, '#c9cdd0', 0.9));
  }
  thing(0, cx - c / 2, cz - 0.42, cx + c / 2, cz + 0.42);
  // Shelves on the back wall, and a menu over them.
  const shelf = ({ hot: 'jars', coffee: 'jars', ice: 'jars', fish: 'bottles', meat: 'jars', mushrooms: 'jars' } as Record<string, Stock>)[sells] ?? sells;
  for (const y of [0.5, 1.0, 1.5, 2.0]) put(box(wide - 1.2, 0.05, 0.42, x, y, at(deep - 0.24), OAK, 0.2), ...goods(shelf, wide - 1.4, 0.3, y + 0.03, i * 7 + y).map((g) => g.translate(x, 0, at(deep - 0.24))));
  thing(0, l, ...([span(deep - 0.5, deep)[0], r, span(deep - 0.5, deep)[1]] as [number, number, number]));
  put(box(Math.min(3.4, c), 0.8, 0.06, cx, 3.0, at(deep - 0.1), '#20261f', 0.2), ...Array.from({ length: 5 }, (_, k) => box(0.9 + hash(k + i) * 1.4, 0.035, 0.02, cx - 0.3, 3.26 - k * 0.13, at(deep - 0.15), '#e9e3d2')));
  // A table of more in the middle for shops you browse, or seats for the ones you eat at.
  const tz = at(6);
  if (EATS.test(sells) && sells !== 'bread' && sells !== 'cakes') put(...turned([box(1.7, 0.06, 0.6, 0, 0.92, 0, OAK, 0.3), tube(0.04, 0.9, 0, 0.45, 0, STEEL)], 0, x, tz));
  else put(box(2, 0.06, 1, x, 0.8, tz, OAK, 0.3), box(1.7, 0.76, 0.7, x, 0.38, tz, '#8a6a4a'), ...goods(sells, 1.8, 0.8, 0.84, i * 2.2).map((g) => g.translate(x, 0, tz)));
  thing(0, x - 1, tz - 0.5, x + 1, tz + 0.5);
  for (const dx of [-c / 3, 0, c / 3]) put(tube(0.008, 1.5, cx + dx, 3.95, cz, '#222'), tube(0.19, 0.16, cx + dx, 3.15, cz, tone, 0.06, 0.4), ball(0.07, cx + dx, 3.05, cz, '#fff0cf', 1, 0, '#ffd891'));
  person(0, /hot|meat|fish/.test(sells) ? 'chef' : /coffee|beer|ice|tea/.test(sells) ? 'waiter' : 'clerk', cx + (hash(i) - 0.5) * c * 0.5, cz + s * 0.85, west ? TO_BAY : TO_CITY, { says: LINES[name] ?? [`Welcome to ${name}.`, 'Try something before you decide.'] });
  if (hash(i * 3.3) < 0.75) person(0, someone(i * 1.9), cx + (hash(i * 2.7) - 0.5) * 2, cz - s * 0.95, west ? TO_CITY : TO_BAY);
  if (hash(i * 5.1) < 0.4) person(0, someone(i * 4.3), x + 1.5, tz - s * 0.2, hash(i) * 6);
}
const LINES: Record<string, string[]> = {
  'Acme Bread Company': ['The bread comes out of the oven right behind me.', 'Get here early if you want a baguette.'],
  'Dandelion Chocolate': ['Two ingredients: cocoa beans and sugar.'],
  'Far West Fungi': ['Those look like coral. They’re lion’s mane.'],
  'Ferry Plaza Wine Merchant': ['Something from Napa, or something nobody’s heard of?'],
  'Heath Ceramics': ['It’s made across the bay in Sausalito.'],
  'Imperial Tea Court': ['Sit down. Tea can’t be hurried.'],
  'Blue Bottle Coffee': ['There’s always a queue. It moves quickly.'],
};

function groundFloor(w: Work) {
  const { put, glass, boards } = w;
  SHOPS.forEach((s, i) => shopFront(s, w, i));
  // The ceiling, which is also the floor above, is open over the aisle in two long stretches.
  const lid = (x0: number, x1: number, z0: number, z1: number) => put(block(x0, x1, 4.7, L1 - 0.02, z0, z1, '#cfcabd'));
  lid(-END, END, BAY, 3); lid(-END, END, 13, CITY);
  for (const s of [-1, 1]) lid(...([s * END, s * HOLE1].sort((a, b) => a - b) as [number, number]), 3, 13);
  lid(-HOLE0, HOLE0, 3, 13);
  for (let x = -96; x < 100; x += 5.4) if (Math.abs(x) < HOLE0 || Math.abs(x) > HOLE1) put(tube(0.22, 0.03, x, 4.68, MID, '#fff6e4', 0.22, 0, '#ffe2ae'));
  // Three passages from the street to the water.
  for (const [x, half] of [[-70, 1.5], [70, 1.5], [0, 4.2]]) {
    for (const s of [-1, 1]) {
      const e = x + s * half;
      const [e0, e1] = [Math.min(e, e + s * 0.16), Math.max(e, e + s * 0.16)];
      for (const [z0, z1] of [[-9.8, A0], [A1, CITY]] as [number, number][]) {
        // The stairs open off the south side of the middle passage, and the lift off the north.
        const gap: [number, number] | null = !x && s > 0 && z0 === A1 ? [14.8, 18.6] : !x && s < 0 && z0 < 0 ? [-2.6, -1.2] : null;
        for (const [a, b] of gap ? [[z0, gap[0]], [gap[1], z1]] : [[z0, z1]]) {
          put(block(e0, e1, 0, 4.7, a, b, PALE), block(e0 - 0.03, e1 + 0.03, 0, 1.1, a, b, '#7f8a80', 0.3));
          wall(0, e0, a, e1, b);
        }
        if (gap) put(block(e0, e1, gap[0] < 0 ? 2.3 : 3.6, 4.7, ...gap, PALE));
      }
      if (Math.abs(x) === 70) {
        const o = e + s * 1.5;
        if (Math.abs(o) < 70) wall(0, Math.min(e, o), A0 - 11, Math.max(e, o), A0), wall(0, Math.min(e, o), A1, Math.max(e, o), CITY), put(block(Math.min(e, o), Math.max(e, o), 0, 4.7, A0 - 0.3, A0, GREY), block(Math.min(e, o), Math.max(e, o), 0, 4.7, A1, A1 + 0.3, GREY));
      }
    }
  }
  // Behind the lift lobby, and under the stairs.
  put(block(-22.5, -4.36, 0, 4.7, A1, A1 + 0.3, GREY), block(15.4, 22.5, 0, 4.7, A1, A1 + 0.3, GREY), block(4.36, 15.4, 0, 4.7, A1, A1 + 0.3, GREY));
  wall(0, -22.5, A1, -4.2, A1 + 0.4); wall(0, 4.2, A1, 22.5, A1 + 0.4); wall(0, 4.4, A1, 22, 14.8); wall(0, 4.4, 18.6, 22, CITY);
  boards.add('Restrooms and offices', [-13, 3.2, A1 - 0.04], PI, 3.4, 0.4); boards.add('Upstairs: the nave and SHACK15', [4.16, 4.1, 16.7], -PI / 2, 3.6, 0.42); boards.add('Lift', [-4.16, 2.65, -1.9], PI / 2, 1, 0.3);
  put(block(4.36, 15, 0, 4.7, 14.62, 14.78, PALE), block(4.36, 15, 0, 4.7, 18.62, 18.78, PALE));

  // Big rooms on the water side, with glass from end to end.
  BAYSIDE.forEach(({ name, from, to, books }, k) => {
    const back = -9.9;
    put(block(from, to, 0, 4.7, back + 0.02, back + 0.1, '#e6dfd0'));
    wall(0, from, back - 0.05, to, back + 0.2);
    // The wall to the passage, with a wide way in.
    const inner = Math.abs(from) < Math.abs(to) ? from : to;
    const outer = inner === from ? to : from;
    for (const e of k === 1 || k === 2 ? [inner, outer] : [inner]) {
      const door: [number, number] = [-17.6, -14.8];
      for (const [a, b] of [[BAY, door[0]], [door[1], back]] as [number, number][]) { put(block(e - 0.1, e + 0.1, 0, 4.7, a, b, '#cbb693')); wall(0, e - 0.12, a, e + 0.12, b); }
      put(block(e - 0.1, e + 0.1, 3, 4.7, ...door, '#cbb693'));
      const facing = Math.abs(e) < 10 ? -Math.sign(e || 1) : e < 0 ? (e < -70 ? 1 : -1) : e > 70 ? -1 : 1;
      boards.add(name, [e + facing * 0.13, 3.5, -16.2], facing > 0 ? PI / 2 : -PI / 2, 3.8, 0.6, '#f4efe2', '#22343d');
    }
    const long = to - from;
    for (let x = from + 5; x < to - 3; x += books ? 4.2 : 3.6) {
      if (books) {
        for (const z of [-20.4, -13]) {
          put(...[0.1, 0.55, 1.0, 1.45].flatMap((y) => [box(2.6, 0.04, 0.62, x, y, z, '#7a5638'), ...goods('books', 2.5, 0.6, y + 0.02, x + y * 9 + z).map((g) => g.translate(x, 0, z))]), box(0.05, 1.8, 0.62, x - 1.3, 0.9, z, '#7a5638'), box(0.05, 1.8, 0.62, x + 1.3, 0.9, z, '#7a5638'));
          thing(0, x - 1.33, z - 0.32, x + 1.33, z + 0.32);
          if (hash(x * 3 + z) < 0.3) person(0, someone(x + z), x + 0.4, z + 0.8, TO_BAY);
        }
      } else {
        const z = -20.6 + (Math.round(x) % 2) * 0.8;
        put(...turned([box(0.9, 0.05, 0.9, 0, 0.75, 0, '#6b4a30', 0.4), tube(0.045, 0.72, 0, 0.37, 0, STEEL), ...goldLamp(0, 0.78, 0), tube(0.12, 0.015, 0.24, 0.785, 0, '#f4f1ea'), tube(0.12, 0.015, -0.24, 0.785, 0, '#f4f1ea'), ...turned(chair('#7a5638'), 0, -0.8, 0), ...turned(chair('#7a5638'), PI, 0.8, 0)], 0, x, z));
        thing(0, x - 1.05, z - 0.45, x + 1.05, z + 0.45);
        if (hash(x * 1.3 + k) < 0.75) person(0, someone(x), x - 0.76, z, SOUTH, { sit: true, says: name.startsWith('Hog') ? ['A dozen, please. Then another dozen.', 'You can watch the ferries come in from here.'] : undefined });
        if (hash(x * 2.9 + k) < 0.6) person(0, someone(x * 2), x + 0.76, z, NORTH, { sit: true });
      }
    }
    if (!books) {
      // A long bar with oysters on ice.
      const [b0, b1] = [from + long * 0.28, to - long * 0.28];
      put(block(b0, b1, 0, 1.02, -13.6, -13, '#2f4a52', 0.3), block(b0 - 0.1, b1 + 0.1, 1.02, 1.08, -13.9, -12.9, '#e9e6de', 0.7), block(b0 + 0.6, b1 - 0.6, 1.08, 1.16, -13.55, -13.05, '#e3eef2', 0.9), ...goods('fish', b1 - b0 - 1.4, 0.45, 1.16, k).map((g) => g.translate((b0 + b1) / 2, 0, -13.3)));
      put(...[1.4, 1.9].flatMap((y) => [block(b0, b1, y, y + 0.05, -10.3, -9.95, OAK), ...goods('bottles', b1 - b0 - 0.4, 0.2, y + 0.05, k + y).map((g) => g.translate((b0 + b1) / 2, 0, -10.1))]));
      thing(0, b0 - 0.1, -13.95, b1 + 0.1, -12.9);
      for (let x = b0 + 0.6; x < b1; x += 1.3) { put(tube(0.18, 0.07, x, 0.75, -14.6, '#7a5638'), tube(0.025, 0.72, x, 0.37, -14.6, STEEL)); if (hash(x * 4.1) < 0.45) person(0, someone(x * 3), x, -14.6, TO_CITY, { sit: true, up: 0.3 }); }
      thing(0, b0 + 0.3, -14.8, b1 - 0.3, -14.4);
      person(0, 'chef', (b0 + b1) / 2, -11.9, TO_BAY, { says: name.startsWith('Hog') ? ['These came out of Tomales Bay this morning.', 'Lemon if you like. Nothing if you’re brave.'] : ['Dinner’s nearly on.'] }); person(0, 'waiter', b0 + 1.5, -11.9, TO_BAY);
    } else person(0, 'clerk', from + 2.2, -12, TO_BAY, { says: ['Authors read here some evenings. Pull up a chair.', 'The bay’s the best shelf in the shop.'] });
    for (let x = from + 3; x < to; x += 6) put(tube(0.01, 1.4, x, 4, -18, '#222'), ball(0.17, x, 3.2, -18, '#fff0cf', 1, 0, '#ffd891'));
  });
  // The kiosks standing in the aisle.
  KIOSKS.forEach(([name, sells, x], i) => {
    put(box(2.6, 0.95, 1.3, x, 0.48, MID, '#3f5a50', 0.3), box(2.7, 0.05, 1.4, x, 0.97, MID, OAK, 0.3), ...goods(sells, 2.4, 1.1, 1, i * 4).map((g) => g.translate(x, 0, MID)), ...[-1.25, 1.25].map((d) => tube(0.03, 2.4, x + d, 1.2, MID, STEEL)), box(2.9, 0.1, 1.7, x, 2.45, MID, '#c9a35a'));
    for (const s of [1, -1]) boards.add(name, [x, 2.72, MID + s * 0.1], s > 0 ? 0 : PI, 2.4, 0.4);
    thing(0, x - 1.4, MID - 0.75, x + 1.4, MID + 0.75);
    person(0, 'clerk', x + 1.8, MID, NORTH, { says: [`This is ${name}. One bite and you’ll be back.`] });
  });
  // Tables down the open part of the aisle, and people strolling.
  for (const s of [-1, 1]) for (let i = 0; i < 6; i++) {
    const x = s * (27 + i * 6.6);
    put(...turned([tube(0.42, 0.04, 0, 0.74, 0, '#e9e4da'), tube(0.035, 0.72, 0, 0.37, 0, STEEL), tube(0.25, 0.03, 0, 0.02, 0, STEEL), ...turned(chair('#3f5a50'), 0, -0.75, 0), ...turned(chair('#3f5a50'), PI, 0.75, 0)], 0, x, MID));
    thing(0, x - 1, MID - 0.42, x + 1, MID + 0.42);
    if (hash(x * 1.1) < 0.7) person(0, someone(x * 1.3), x - 0.72, MID, SOUTH, { sit: true });
    if (hash(x * 2.1) < 0.6) person(0, someone(x * 1.7), x + 0.72, MID, NORTH, { sit: true });
    if (i % 2) person(0, someone(x * 5.3), x + 2.4, i % 4 > 1 ? 5.2 : 10.8, i % 4 > 1 ? NORTH : SOUTH);
  }
  // Over the way in: what this place is, and what's where.
  for (const [z, turn] of [[A1 + 0.5, 0], [A0 - 0.5, PI]] as [number, number][]) {
    boards.add('Ferry Building Marketplace', [0, 4.15, z], turn, 6.4, 0.8, '#f4efe2', '#22343d');
    put(box(6.6, 0.9, 0.06, 0, 4.15, z - Math.cos(turn) * 0.05, '#22343d'), ...[-2.6, 2.6].map((x) => tube(0.02, 0.2, x, 4.62, z, STEEL)));
  }
  put(box(0.08, 2.4, 3.2, -4.14, 1.9, 20.6, '#22343d'), box(0.08, 2.4, 3.2, 4.14, 1.9, 21.4, '#22343d'));
  ['3  SHACK15', '2  The nave and offices', '1  Shops, food and ferries'].forEach((t, i) => boards.add(t, [-4.08, 2.65 - i * 0.6, 20.6], PI / 2, 2.8, 0.4, '#f4efe2', '#22343d'));
  ['Farmers market', 'Tue  Thu  Sat'].forEach((t, i) => boards.add(t, [4.08, 2.4 - i * 0.7, 21.4], -PI / 2, 2.8, 0.5, '#f4efe2', '#22343d'));
  for (const [x, z] of [[-3.7, 17.8], [3.7, 13.4], [-3.7, 13.2], [3.7, -9], [-3.7, -9]]) { put(...turned(plant(1.7), x + z, x, z)); thing(0, x - 0.3, z - 0.3, x + 0.3, z + 0.3); }
  person(0, 'host', 2.4, 15.4, TO_CITY, { says: ['Shops down here, the nave up the stairs, and SHACK15 above that.', 'Look for the state seal in the floor upstairs.'] });
  person(0, 'musician', -3, 21.6, TO_CITY);

  // Outside walls: arches to the street, glass to the bay, and doors in both ends.
  const city: Opening[] = [];
  for (const s of [-1, 1]) for (let i = 0; i < 18; i++) city.push({ x: s * (HOLE0 + 4.34 * (i + 0.5)), wide: 3, from: 0.3, to: 4.4, arched: true });
  const street = (x0: number, x1: number, z: number) => {
    put(piece(pierced(x0, x1, 0, 4.7, city.filter((o) => o.x > x0 && o.x < x1), 0.4).translate(0, 0, z), { color: GREY }));
    glass.push(new THREE.PlaneGeometry(x1 - x0, 4.6).translate((x0 + x1) / 2, 2.35, z));
  };
  street(-END, -HOLE0, CITY); street(HOLE0, END, CITY);
  wall(0, -END, CITY - 0.1, -HOLE0, CITY + 0.3); wall(0, HOLE0, CITY - 0.1, END, CITY + 0.3);
  // The portico, five bays wide.
  put(piece(pierced(-22.5, 20.7, 0, 4.7, [-17.4, -9.8, -0.9, 8, 15.6].map((x) => ({ x, wide: 5.2, from: 0.05, to: 4.5 })), 0.8).translate(0, 0, FRONT - 0.4), { color: GREY }), block(-22.5, 20.7, 4.7, L1, CITY, FRONT, '#cfcabd'));
  put(block(-22.7, -22.5, 0, 4.7, CITY, FRONT, GREY), block(20.7, 20.9, 0, 4.7, CITY, FRONT, GREY), block(-22.5, -4.2, 0, 4.7, CITY, CITY + 0.2, PALE), block(4.2, 20.7, 0, 4.7, CITY, CITY + 0.2, PALE));
  glass.push(new THREE.PlaneGeometry(43.2, 4.6).translate(-0.9, 2.35, FRONT - 0.3));
  wall(0, -23, CITY, -22.3, FRONT); wall(0, 20.5, CITY, 21.2, FRONT); wall(0, -22.5, FRONT - 0.5, 20.7, FRONT + 0.5); wall(0, -22.5, CITY - 0.1, -4.2, CITY + 0.3); wall(0, 4.2, CITY - 0.1, 20.7, CITY + 0.3);
  // The bay side.
  glass.push(new THREE.PlaneGeometry(END * 2, 4.6).translate(0, 2.35, BAY + 0.15));
  for (let x = -END; x <= END + 0.1; x += END / 24) put(box(0.12, 4.7, 0.2, x, 2.35, BAY + 0.15, STEEL));
  put(block(-END, END, 3.1, 3.2, BAY + 0.05, BAY + 0.25, STEEL), block(-END, END, 0, 0.15, BAY + 0.05, BAY + 0.25, STEEL));
  wall(0, -END, BAY - 0.4, END, BAY + 0.2);
  for (const s of [-1, 1]) {
    const ends = pierced(BAY, CITY, 0, 4.7, [{ x: MID, wide: 5, from: 0.05, to: 4.2, arched: true }, ...[-18, -8].map((x) => ({ x, wide: 4.4, from: 0.4, to: 4.2, arched: true })), { x: 18.4, wide: 4.4, from: 0.4, to: 4.2, arched: true }], 0.4).rotateY(-PI / 2).translate(s * END, 0, 0);
    put(piece(ends, { color: GREY }));
    glass.push(new THREE.PlaneGeometry(CITY - BAY, 4.6).rotateY(PI / 2).translate(s * END, 2.35, (BAY + CITY) / 2));
    wall(0, s * END - 0.25, BAY, s * END + 0.25, CITY);
  }
}

// ---------------------------------------------------------------- The nave

function nave({ put, glass, bricks, boards }: Work) {
  const bays: number[] = [];
  for (let i = -11; i <= 11; i++) bays.push(i * 8.6);
  const centres = bays.slice(0, -1).map((x) => x + 4.3);
  for (const [z, s] of [[N0, 1], [N1, -1]] as [number, 1 | -1][]) {
    const face = z + s * 0.2;
    // Painted panels, pilasters and oak doors below; brick arches above; then a row of small windows under the roof.
    const ways: Opening[] = s > 0 ? [{ x: 0, wide: 5.6, from: L1, to: 8.7 }] : [{ x: 16.8, wide: 3, from: L1, to: 8.4 }];
    put(piece(pierced(-END, END, L1, 9.1, ways, 0.4).translate(0, 0, z), { color: '#c3beb1' }));
    for (const [a, b] of s > 0 ? [[-END, -2.8], [2.8, END]] : [[-END, 15.3], [18.3, END]]) wall(1, a, z - 0.25, b, z + 0.25);
    const arches: Opening[] = centres.map((x) => ({ x, wide: 5, from: L2 + 0.05, to: 13.1, arched: true }));
    bricks.push(pierced(-END, END, 9.1, 13.5, arches, 0.5).translate(0, 0, z));
    put(piece(pierced(-END, END, 13.5, EAVES, Array.from({ length: 88 }, (_, i) => ({ x: -98.4 + i * 2.263, wide: 1.5, from: 13.75, to: 14.75 })), 0.3).translate(0, 0, z), { color: PALE }));
    glass.push(new THREE.PlaneGeometry(END * 2, 1.2).translate(0, 14.25, z), new THREE.PlaneGeometry(END * 2, 3.8).translate(0, 11.3, z));
    put(box(END * 2, 0.22, 0.7, 0, 9.0, face, PALE), box(END * 2, 0.12, 0.95, 0, 9.16, face, PALE), box(END * 2, 0.2, 0.6, 0, 13.45, face, '#cdb592'), box(END * 2, 0.12, 0.9, 0, 13.62, face, '#cdb592'));
    for (const x of bays) put(box(0.7, 3.8, 0.3, x, L1 + 1.9, face + s * 0.1, PALE), box(0.9, 0.4, 0.42, x, L1 + 0.2, face + s * 0.1, PALE));
    for (const x of centres) {
      put(piece(new THREE.TorusGeometry(2.72, 0.2, 5, 22, PI).translate(x, 10.6, face + s * 0.08), { color: '#d9c39c' }));
      if (!ways.some((o) => Math.abs(o.x - x) < 3.6)) put(box(1.5, 3, 0.08, x, L1 + 1.5, face, '#8a6340', 0.4), box(1.1, 1.7, 0.1, x, L1 + 1.9, face, '#5d6b70', 0.8, '#5a4522'), box(1.8, 0.14, 0.2, x, L1 + 3.05, face, PALE));
      // White lattice in the arches.
      for (let k = -2; k <= 2; k++) { const high = Math.sqrt(2.5 ** 2 - k * k * 0.69) + 10.6; put(box(0.05, high - L2, 0.06, x + k * 0.83, (high + L2) / 2, z, '#ece8dd')); }
      for (const y of [10.2, 11.1, 12]) { const half = y < 10.6 ? 2.5 : Math.sqrt(2.5 ** 2 - (y - 10.6) ** 2); put(box(half * 2, 0.05, 0.06, x, y, z, '#ece8dd')); }
      if (s < 0) put(box(5, 3.7, 0.05, x, 11.25, z + 0.6, '#8d99a0', 0.5, '#6b5530'));
    }
  }
  // Steel arches from wall to wall, holding up a boarded roof with glass along the top.
  const [half, spring] = [6.3, 9.7];
  for (const x of bays) {
    const arc = (t: number, r = 1): [number, number, number] => [x, spring + Math.sin(t) * 6.3 * r, MID + Math.cos(t) * half * r];
    for (let k = 0; k < 20; k++) put(bar(arc((k / 20) * PI), arc(((k + 1) / 20) * PI), 0.2, STEEL));
    for (const s of [-1, 1]) {
      const roof = (d: number): [number, number, number] => [x, EAVES + 0.1 + (6.5 - d) * 0.76, MID + s * d];
      put(bar(roof(6.5), roof(1.9), 0.2, STEEL), bar([x, EAVES, MID + s * 6.4], arc(PI / 2 - s * 0.95), 0.1, STEEL), bar(roof(5), arc(PI / 2 - s * 0.72), 0.1, STEEL), bar(roof(5), arc(PI / 2 - s * 0.45), 0.1, STEEL), bar(roof(3.2), arc(PI / 2 - s * 0.45), 0.1, STEEL), bar(roof(3.2), arc(PI / 2 - s * 0.15), 0.1, STEEL), bar(roof(1.9), arc(PI / 2 - s * 0.15), 0.1, STEEL));
      put(bar(roof(1.9), [x, 19.6, MID], 0.1, STEEL));
    }
    put(tube(0.16, 0.34, x, 15.6, MID + 3, '#26282b', 0.12, 0.3), tube(0.14, 0.02, x, 15.42, MID + 3, '#fff0cf', 0.14, 0, '#ffd891'), tube(0.16, 0.34, x, 15.6, MID - 3, '#26282b', 0.12, 0.3), tube(0.14, 0.02, x, 15.42, MID - 3, '#fff0cf', 0.14, 0, '#ffd891'));
  }
  for (const s of [-1, 1]) {
    const slope = (d0: number, y0: number, d1: number, y1: number) => {
      const g = new THREE.PlaneGeometry(END * 2, Math.hypot(d1 - d0, y1 - y0)).rotateX(-PI / 2).rotateX(s * Math.atan2(y1 - y0, d0 - d1));
      return g.translate(0, (y0 + y1) / 2, MID + (s * (d0 + d1)) / 2);
    };
    const boards0 = slope(6.6, EAVES, 1.9, 18.45);
    // Seen from below.
    const under = boards0.clone();
    under.index!.array.reverse();
    under.computeVertexNormals();
    put(piece(under, { color: '#a08d72' }), piece(boards0, { color: '#4a4844' }));
    glass.push(slope(1.9, 18.5, 0, 19.65));
    for (let i = 1; i < 6; i++) put(box(END * 2, 0.05, 0.09, 0, EAVES + (i / 6) * 3.5 - 0.06, MID + s * (6.6 - (i / 6) * 4.7), '#7d6d58'));
    // White ducts along both sides.
    put(piece(new THREE.CylinderGeometry(0.34, 0.34, 78, 12).rotateZ(PI / 2).translate(s * 30, 14.1, MID + s * 5.4), { color: '#d9d9d4', shine: 0.3 }));
  }
  put(bar([-END, 19.65, MID], [END, 19.65, MID], 0.12, STEEL));

  // Railings round the openings.
  for (const s of [-1, 1]) {
    const [a, b] = [Math.min(s * HOLE0, s * HOLE1), Math.max(s * HOLE0, s * HOLE1)];
    thing(1, a - 0.05, 3, b + 0.05, 13);
    for (const z of [3, 13]) put(box(b - a, 0.06, 0.08, (a + b) / 2, L1 + 1.05, z, '#6b5a48', 0.4), box(b - a, 0.6, 0.25, (a + b) / 2, L1 - 0.3, z, PALE)), glass.push(new THREE.PlaneGeometry(b - a, 0.9).translate((a + b) / 2, L1 + 0.5, z));
    for (const x of [a, b]) put(box(0.08, 0.06, 10, x, L1 + 1.05, MID, '#6b5a48', 0.4), box(0.25, 0.6, 10, x, L1 - 0.3, MID, PALE)), glass.push(new THREE.PlaneGeometry(10, 0.9).rotateY(PI / 2).translate(x, L1 + 0.5, MID));
    for (let x = a; x <= b + 0.01; x += (b - a) / 20) for (const z of [3, 13]) put(box(0.04, 1.05, 0.05, x, L1 + 0.52, z, STEEL));
    // Red and purple marble round the edge of the floor.
    for (const [x0, x1] of [[-22, 22], [66.2 * s, 100 * s].sort((p, q) => p - q)] as [number, number][]) for (const [inset, color] of [[0.55, '#7b3040'], [0.85, '#54406b']] as [number, string][]) for (const z of [N0 + inset, N1 - inset]) if (s > 0 || x0 !== -22) put(box(x1 - x0, 0.012, 0.2, (x0 + x1) / 2, L1 + 0.008, z, color, 0.5));
    // Two bridges cross at the level above.
    const bx = s * 20;
    put(box(3, 0.3, 13, bx, L2 - 0.15, MID, '#d8d3c6'), box(0.12, 0.5, 13, bx - 1.5, L2 - 0.3, MID, STEEL), box(0.12, 0.5, 13, bx + 1.5, L2 - 0.3, MID, STEEL), ...[-1.45, 1.45].map((d) => box(0.06, 0.06, 13, bx + d, L2 + 1.05, MID, '#6b5a48', 0.4)));
    for (const d of [-1.45, 1.45]) { glass.push(new THREE.PlaneGeometry(13, 1).rotateY(PI / 2).translate(bx + d, L2 + 0.52, MID)); thing(2, bx + d - 0.05, N0, bx + d + 0.05, N1); }
  }
  // The far south end is offices, behind glass.
  glass.push(new THREE.PlaneGeometry(13, 11).rotateY(PI / 2).translate(67.4, L1 + 5.5, MID));
  for (const z of [1.7, 4.8, 8, 11.2, 14.3]) put(box(0.12, 10, 0.12, 67.4, L1 + 5, z, STEEL));
  for (const y of [8.2, 11.4]) put(box(0.12, 0.12, 13, 67.4, y, MID, STEEL));
  wall(1, 67.2, N0, 67.7, N1);
  for (let x = 71; x < 97; x += 4.4) for (const z of [4.4, 8, 11.6]) { put(box(1.6, 0.05, 0.8, x, L1 + 0.74, z, '#d9c3a0', 0.3), box(1.4, 0.7, 0.05, x, L1 + 0.37, z, '#e8e8e6'), box(0.6, 0.36, 0.03, x, L1 + 1.0, z - 0.2, '#14161a', 0.7, '#27496b')); if (hash(x + z) < 0.3) person(1, 'office', x, z + 0.8, TO_BAY, { sit: true }); }
  // End walls with a great half-round window. The north one belongs to SHACK15.
  for (const s of [-1, 1]) {
    const g = pierced(N0, N1, L1, 19.7, [{ x: MID, wide: 8.4, from: L2 + 0.7, to: L2 + 4.9, arched: true }], 0.3).rotateY(-PI / 2).translate(s * END, 0, 0);
    put(piece(g, { color: s < 0 ? '#d3a493' : PALE }));
    glass.push(new THREE.PlaneGeometry(9, 5).rotateY(PI / 2).translate(s * END, L2 + 2.8, MID));
    for (let k = 1; k < 6; k++) put(bar([s * END, L2 + 0.7, MID], [s * END, L2 + 0.7 + Math.sin((k / 6) * PI) * 4.2, MID + Math.cos((k / 6) * PI) * 4.2], 0.12, '#e9ddd0'));
    put(piece(new THREE.TorusGeometry(1.6, 0.13, 6, 20, PI).rotateY(PI / 2).translate(s * END, L2 + 0.7, MID), { color: '#e9ddd0' }), piece(new THREE.TorusGeometry(4.2, 0.16, 6, 30, PI).rotateY(PI / 2).translate(s * END, L2 + 0.7, MID), { color: '#e9ddd0' }));
  }
  wall(1, END - 0.3, N0, END + 0.3, N1);

  // The head of the stairs, on the city side.
  put(block(4.4, 19, 9, 9.3, N1, CITY, PALE), block(4.3, 4.4, L1, 9, N1, 19.2, PALE), block(18.9, 19, L1, 9, N1, 19.2, PALE), block(4.4, 19, L1, 9, 19, 19.2, PALE));
  wall(1, 4.2, N1, 4.6, 19.2); wall(1, 18.8, N1, 19.2, 19.2); wall(1, 4.4, 18.9, 19, 19.3);
  const count = 30;
  for (let i = 0; i < count; i++) put(block(5 + (i / count) * 10, 5 + ((i + 1) / count) * 10 + 0.02, 0, ((i + 1) / count) * L1, 14.8, 18.6, i % 2 ? '#d5cfc1' : '#cdc7b8', 0.4));
  for (const z of [14.95, 18.45]) put(bar([5, 1, z], [15, L1 + 1, z], 0.07, '#7a5638'));
  thing(1, 4.6, 14.5, 15, 14.9); thing(1, 4.6, 18.5, 15, 19);
  put(box(10.4, 0.06, 0.08, 9.8, L1 + 1.05, 14.72, '#7a5638'));
  // The lift lobby, looking into the nave.
  put(block(-4.4, 4.4, 9, 9.2, -5, N0, PALE), block(-4.4, 4.4, L1, 9, -5.2, -5, PALE), block(4.2, 4.4, L1, 9, -5, N0, PALE), block(-4.36, -4.2, L1, 9, -5, -2.6, PALE), block(-4.36, -4.2, L1, 9, -1.2, N0, PALE), block(-4.36, -4.2, L1 + 2.3, 9, -2.6, -1.2, PALE));
  wall(1, -4.4, -5.3, 4.4, -4.9); wall(1, 4.1, -5, 4.5, N0); wall(1, -4.4, -5, -4.2, -2.6); wall(1, -4.4, -1.2, -4.2, N0);
  boards.add('SHACK15 is on 3', [0, L1 + 2.7, -4.97], 0, 2.6, 0.42);
  person(1, 'elder', 3.4, 9.6, PI * 0.8, { says: ['That’s the Great Seal, all in marble. Everyone walked over it to catch a ferry.', 'Before the bridges, this was the way into the city.'] }); person(1, 'guest', -4.4, 6, SOUTH); person(1, 'guest', 30, 13.9, TO_BAY); person(1, 'diner', -33, 2.3, TO_CITY);
}

// ---------------------------------------------------------------- SHACK15

function shack({ put, glass, boards }: Work) {
  // The welcome desk, behind a wall of glass at the north end of the nave.
  const G = -67.4;
  glass.push(new THREE.PlaneGeometry(13, 11).rotateY(PI / 2).translate(G, L1 + 5.5, MID));
  for (const z of [1.7, 4.8, 11.2, 14.3]) put(box(0.12, 11, 0.12, G, L1 + 5.5, z, STEEL));
  for (const y of [8.1, 11.6]) put(box(0.12, 0.12, 13, G, y, MID, STEEL));
  wall(1, G - 0.15, N0, G + 0.15, 6.5); wall(1, G - 0.15, 9.5, G + 0.15, N1);
  for (const z of [6.5, 9.5]) put(box(0.1, 2.9, 0.1, G, L1 + 1.45, z, STEEL));
  const F = -76; // The front of the café above.
  put(block(F - 0.3, F, L1, L2 + 0.05, 4.3, N1, '#e6e0d6'), block(F, F + 0.02, L1 + 0.1, L1 + 3.3, 4.8, 9.2, '#f0c987', 0, '#c98a35'), block(F + 0.01, F + 0.05, L1 + 2.5, L1 + 3.3, 9.7, 13.6, '#c99266', 0, '#a8622c'));
  put(piece(new THREE.CapsuleGeometry(0.09, 2.6, 4, 8).rotateX(PI / 2 + 0.06).translate(F + 0.08, L1 + 2.85, 11.7), { color: '#3a2a20' }));
  // A copper ladder on the wall.
  for (const z of [13, 13.6]) put(box(0.05, 4.1, 0.05, F + 0.12, L1 + 2.05, z, '#b9704a', 0.7));
  for (let i = 1; i < 12; i++) put(box(0.04, 0.04, 0.6, F + 0.12, L1 + i * 0.34, 13.3, '#b9704a', 0.7));
  put(box(0.8, 1.08, 4.2, -73.4, L1 + 0.54, 6.6, '#cfccc6', 0.6), box(0.95, 0.05, 4.4, -73.4, L1 + 1.1, 6.6, '#e6e3dc', 0.7), box(0.3, 0.32, 0.45, -73.4, L1 + 1.28, 5.4, '#1c1e21', 0.7));
  thing(1, -73.9, 4.4, -72.9, 8.8); wall(1, F - 0.3, 4.2, F, N1);
  boards.add('SHACK15', [-72.97, L1 + 0.62, 6.3], PI / 2, 1.8, 0.45, '#ffffff', '#8f8d8a');
  for (const s of [-1, 1]) for (const y of [0, 0.13]) put(bar([-72.96, L1 + 0.72 + y - 0.13, 7.55 + s * 0.24], [-72.96, L1 + 0.72 + y, 7.55], 0.05, '#ffffff'));
  person(1, 'host', -74.3, 6.2, SOUTH, { says: ['Welcome to SHACK15. The café is up those stairs.', 'Members work, eat and meet here. Have a look around.'] });
  person(1, 'office', -72, 7.4, NORTH); person(1, 'guest', -71, 10.2, NORTH * 0.8);
  put(...turned(pouf('#8f9a93', 1.6), NORTH, -70.6, 12.8, L1)); thing(1, -71.3, 12, -69.9, 13.7);
  // Stairs up to the café.
  const [foot, head] = [-70, -79];
  for (let i = 0; i < 24; i++) put(block(foot + ((i + 1) / 24) * (head - foot) - 0.02, foot + (i / 24) * (head - foot), L1, L1 + ((i + 1) / 24) * (L2 - L1), 1.8, 4.1, '#2f3234', 0.3));
  for (const z of [1.9, 4.05]) put(bar([foot, L1 + 1, z], [head, L2 + 1, z], 0.06, '#26282b'));
  put(block(head, F, L1, L2, 4.1, 4.3, '#e6e0d6'));

  // The café, over the desk.
  const holes = (x: number, z: number, wide: number) => put(box(0.06, 0.06, wide, x, L2 + 1.05, z, '#26282b'));
  put(block(-END, F, L2 - 0.4, L2 - 0.02, 4.3, N1, '#e6e0d6'), block(-END, head, L2 - 0.4, L2 - 0.02, N0, 4.3, '#e6e0d6'));
  holes(F, 9.4, 10.2); glass.push(new THREE.PlaneGeometry(10.2, 1).rotateY(PI / 2).translate(F, L2 + 0.52, 9.4), new THREE.PlaneGeometry(3, 1).translate(-77.5, L2 + 0.52, 4.25));
  put(box(3, 0.06, 0.06, -77.5, L2 + 1.05, 4.25, '#26282b'));
  thing(2, F - 0.05, 4.2, F + 3, N1); thing(2, head, 4.15, F, 4.35);
  // Lamps hung in two arcs round the window.
  for (const [r, n, dx] of [[5.1, 16, 0], [5.8, 17, 0.5]]) for (let i = 0; i < n; i++) {
    const a = PI * (0.06 + (0.88 * i) / (n - 1));
    const [y, z] = [L2 + 1.4 + Math.sin(a) * r * 0.92, MID + Math.cos(a) * r];
    const top = EAVES + (6.5 - Math.abs(z - MID)) * 0.7;
    put(tube(0.008, top - y, -92 + dx, (y + top) / 2, z, '#222'), piece(new THREE.CapsuleGeometry(0.09, 0.22, 3, 8).translate(-92 + dx, y, z), { color: '#ffe9c4', glow: '#ffc27a' }));
  }
  // The counter, with a coffee machine, facing the window.
  put(box(1, 1.05, 6.4, -86, L2 + 0.53, 10.2, OAK, 0.2), box(1.15, 0.06, 6.6, -86, L2 + 1.08, 10.2, '#e9e4da', 0.6), box(0.6, 0.5, 1.1, -86, L2 + 1.36, 12, '#c9cdd0', 0.9), box(0.5, 0.7, 0.4, -86, L2 + 1.46, 10.6, '#1f2124', 0.6), ...turned(goods('coffee', 2, 0.6, L2 + 1.11, 3), PI / 2, -86, 8.6));
  thing(2, -86.6, 6.9, -85.4, 13.5);
  person(2, 'waiter', -84.8, 10.4, NORTH, { says: ['Coffee? Take it to the window. The light’s good up here.', 'Stay as long as you like.'] }); person(2, 'waiter', -84.8, 12, NORTH);
  for (const [x, z, c] of [[-79, 6.4, SAGE], [-79, 12.6, SAGE], [-97.8, 12.4, SAGE], [-97.8, 3.4, SAGE]] as [number, number, string][]) { put(...turned(pouf(c, 1.3), z > MID ? PI * 0.75 : -PI * 0.75, x, z, L2)); thing(2, x - 0.6, z - 0.8, x + 0.6, z + 0.8); }
  for (const [x, z] of [[-81.5, 9], [-90.5, 4], [-90.5, 8], [-94.5, 6], [-94.5, 10.4], [-90.5, 12.4]]) table(2, x, z, x * 3 + z);
  for (const [x, z] of [[-88, 7.4], [-87.8, 11.4], [-83, 6.2]]) person(2, someone(x * z), x, z, SOUTH);

  /** A round table for two. */
  function table(level: number, x: number, z: number, seed: number, color = OAK) {
    const y = level === 2 ? L2 : level ? L1 : 0;
    put(...turned([tube(0.42, 0.04, 0, 0.74, 0, '#ded2bd'), tube(0.035, 0.72, 0, 0.37, 0, STEEL), ...turned(chair(color), 0, -0.76, 0), ...turned(chair(color), PI, 0.76, 0), tube(0.04, 0.09, 0.15, 0.8, 0.1, '#f4f1ea')], 0, x, z, y));
    thing(level, x - 1, z - 0.42, x + 1, z + 0.42);
    if (hash(seed) < 0.75) person(level, someone(seed * 1.3), x - 0.73, z, SOUTH, { sit: true });
    if (hash(seed * 2.1) < 0.6) person(level, someone(seed * 1.9), x + 0.73, z, NORTH, { sit: true });
  }

  // The long rooms over the water: white, with a half-round window in every bay.
  const windows: Opening[] = [];
  for (let i = 0; i < 26; i++) windows.push({ x: -END + 3.87 + i * 7.74, wide: 6.6, from: L2 + 0.25, to: L2 + 4, arched: true });
  const bay = windows.filter((o) => o.x < END);
  put(piece(pierced(-END, END, L2, 13.9, bay, 0.4).translate(0, 0, BAY + 0.1), { color: '#f1ede4' }));
  glass.push(new THREE.PlaneGeometry(END * 2, 4.2).translate(0, L2 + 2.2, BAY + 0.1));
  for (const { x } of bay) {
    for (const d of [-1.9, 0, 1.9]) { const high = Math.sqrt(3.3 ** 2 - d * d) + L2 + 0.7; put(box(0.13, high - L2, 0.13, x + d, (high + L2) / 2, BAY + 0.1, '#2f3234')); }
    put(box(6.6, 0.1, 0.13, x, L2 + 1.15, BAY + 0.1, '#2f3234'));
  }
  wall(2, -END, BAY - 0.3, END, BAY + 0.35);
  for (const s of [-1, 1]) { put(block(s * END - 0.15, s * END + 0.15, L2, 16.4, BAY, N0, '#f1ede4')); wall(2, s * END - 0.3, BAY, s * END + 0.3, N1); }
  // A white pitched roof on white steel.
  const RIDGE = (BAY + N0) / 2;
  for (const s of [-1, 1]) {
    const run = (N0 - BAY) / 2;
    const tilt = Math.atan2(2.5, run);
    const g = new THREE.PlaneGeometry(END * 2, Math.hypot(run, 2.5)).rotateX(PI / 2).rotateX(s * tilt).translate(0, 13.75 + 1.25, RIDGE + (s * run) / 2);
    put(piece(g, { color: '#efece4', glow: '#1c1a16' }));
    for (let x = -96; x < 100; x += 8.6) put(bar([x, 13.6, RIDGE + s * run], [x, 16, RIDGE], 0.14, '#e4e0d7'), bar([x, 13.2, RIDGE + s * run * 0.5], [x, 16, RIDGE], 0.09, '#e4e0d7'), bar([x, 13.2, RIDGE + s * run * 0.5], [x, 14.7, RIDGE + s * run * 0.52], 0.09, '#e4e0d7'));
  }
  for (let x = -96; x < 100; x += 8.6) put(box(0.12, 0.12, N0 - BAY, x, 13.2, RIDGE, '#e4e0d7'), ...[-18, -11, -4].map((z) => tube(0.13, 0.3, x + 2, 12.95, z, '#2b2e33', 0.13)), ...[-18, -11, -4].map((z) => tube(0.11, 0.02, x + 2, 12.79, z, '#fff6e4', 0.11, 0, '#ffe9c4')));
  for (const z of [-17, -5]) put(piece(new THREE.CylinderGeometry(0.3, 0.3, 190, 12).rotateZ(PI / 2).translate(0, 13.6, z), { color: '#e9e7e1', shine: 0.3 }));
  // Between here and the nave you can walk through at the café, the bridges and the lift.
  const through = [-90.3, -20, 20];
  let from = -END;
  for (const x of through) { wall(2, from, N0 - 0.25, x - 1.3, N0 + 0.25); from = x + 1.3; }
  wall(2, from, N0 - 0.25, END, N0 + 0.25);
  wall(2, -END, N1 - 0.2, END, CITY);
  for (const [a, b] of [[F, -21.5], [-18.5, 18.5], [21.5, END]]) thing(2, a, N0 + 0.25, b, N1);

  /** A white wall across the rooms, leaving the long way through beside the nave. */
  const across = (x: number, open?: [number, number]) => {
    for (const [a, b] of open ? [[BAY, open[0]], [open[1], -4.6]] : [[BAY, -4.6]]) { put(block(x - 0.1, x + 0.1, L2, 14.6, a, b, '#f4f1ea')); wall(2, x - 0.12, a, x + 0.12, b); }
    if (open) put(block(x - 0.1, x + 0.1, L2 + 3, 14.6, ...open, '#f4f1ea'));
  };
  across(-72, [-16, -12]); across(-38, [-16, -12]); across(8); across(46);

  // The members' lounge.
  for (const [x, z, c] of [[-95, -18, SAGE], [-85, -18, '#c9b79a'], [-77, -18, '#b5735a'], [-95, -8.5, '#c9b79a'], [-85, -8.5, SAGE]] as [number, number, string][]) {
    put(box(5, 0.02, 4.4, x, L2 + 0.015, z, ['#cbbfa8', '#a9b3a6', '#b98f78'][Math.abs(Math.round(x)) % 3]), tube(0.6, 0.36, x, L2 + 0.18, z, '#8a6a4a', 0.6, 0.4), ball(0.09, x + 0.2, L2 + 0.42, z, '#e0a93a'));
    thing(2, x - 0.6, z - 0.6, x + 0.6, z + 0.6);
    for (const [dx, dz, turn, w] of [[-1.7, 0, SOUTH, 2], [1.7, 0, NORTH, 1.2], [0, 1.7, TO_BAY, 1.2]] as [number, number, number, number][]) {
      put(...turned(pouf(c, w), turn, x + dx, z + dz, L2));
      thing(2, x + dx - (dz ? w * 0.6 : 0.55), z + dz - (dz ? 0.55 : w * 0.6), x + dx + (dz ? w * 0.6 : 0.55), z + dz + (dz ? 0.55 : w * 0.6));
      if (hash(x * dx + z * 3 + turn) < 0.6) person(2, someone(x + dx * 7 + z), x + dx + Math.cos(turn) * 0.1, z + dz - Math.sin(turn) * 0.1, turn, { sit: true, says: ['I came for an hour. That was this morning.', 'Three companies started at this table. One of them worked.'] });
    }
  }
  for (const [x, z] of [[-99, -22], [-73.2, -22], [-73.2, -8], [-99, -12.5], [-37, -22], [-39, -8], [7, -22], [47.5, -6]]) { put(...turned(plant(2), hash(x) * 6, x, z, L2)); thing(2, x - 0.35, z - 0.35, x + 0.35, z + 0.35); }
  // Big quiet paintings on the end wall, and a lamp by each sofa.
  for (const [z, a, b] of [[-19, '#c98f6f', '#2f4f5a'], [-13.4, '#e3c58a', '#7a3f3a'], [-7.6, '#8fb0a4', '#26324a']] as [number, string, string][]) put(box(0.08, 2.6, 3.6, -100.38, L2 + 2.1, z, '#f0e9da'), box(0.04, 1.1, 3.2, -100.32, L2 + 1.5, z, b), piece(new THREE.CylinderGeometry(0.62, 0.62, 0.04, 28).rotateZ(PI / 2).translate(-100.31, L2 + 2.4, z + 0.5), { color: a }));
  for (const [x, z] of [[-92.6, -20.4], [-82.6, -20.4], [-92.6, -6.2], [-82.6, -6.2]]) { put(tube(0.16, 0.03, x, L2 + 0.02, z, STEEL), tube(0.014, 1.6, x, L2 + 0.8, z, STEEL), tube(0.24, 0.3, x, L2 + 1.7, z, '#f3e3c4', 0.17, 0, '#e8b46a')); thing(2, x - 0.2, z - 0.2, x + 0.2, z + 0.2); }
  // A blue painting of a mechanical heart by the way in, and a pink dancer.
  put(box(0.08, 3, 2.6, -72.16, L2 + 2.2, -8.4, '#7fb6d2'), ...[[0.5, -0.4, 0.55], [0.75, 0.5, 0.42], [-0.6, -0.1, 0.4], [-0.9, 0.5, 0.3]].map(([y, z, r]) => piece(new THREE.TorusGeometry(r, 0.09, 6, 20).rotateY(PI / 2).translate(-72.22, L2 + 2.2 + y, -8.4 + z), { color: '#eef0ec' })), ...Array.from({ length: 14 }, (_, i) => box(0.02, 0.2 + hash(i) * 0.5, 0.2 + hash(i * 3) * 0.5, -72.21, L2 + 1 + hash(i * 5) * 2.4, -9.5 + hash(i * 7) * 2.2, i % 2 ? '#3f86ad' : '#cfe3ec')));
  const [px, pz] = [-90, -13.4];
  put(tube(0.45, 0.5, px, L2 + 0.25, pz, '#f4f1ea'), ...[[[0, 0.5, -0.12], [0, 1.35, -0.08]], [[0, 0.5, 0.12], [0, 1.35, 0.08]]].map(([a, b]) => bar([px + a[0], L2 + a[1], pz + a[2]], [px + b[0], L2 + b[1], pz + b[2]], 0.15, '#e0607a')), piece(new THREE.CapsuleGeometry(0.17, 0.5, 4, 10).translate(px, L2 + 1.65, pz), { color: '#e0607a', shine: 0.4 }), ball(0.13, px, L2 + 2.22, pz, '#e0607a', 1.15, 0.4), bar([px, L2 + 1.95, pz - 0.12], [px, L2 + 2.6, pz - 0.75], 0.1, '#e0607a'), bar([px, L2 + 1.95, pz + 0.12], [px, L2 + 2.6, pz + 0.75], 0.1, '#e0607a'));
  thing(2, px - 0.45, pz - 0.45, px + 0.45, pz + 0.45);

  // Dinner at long tables by the windows, and an open kitchen behind.
  for (const x of [-66, -57.5, -49]) for (const z of [-20.6, -17]) {
    put(box(5.4, 0.07, 0.95, x, L2 + 0.74, z, OAK, 0.3), ...[-2.2, 2.2].map((d) => box(0.1, 0.7, 0.8, x + d, L2 + 0.36, z, STEEL)), ...[-1.8, 0, 1.8].flatMap((d) => goldLamp(x + d, L2 + 0.78, z)));
    thing(2, x - 2.75, z - 1.05, x + 2.75, z + 1.05);
    for (let k = 0; k < 6; k++) for (const s of [-1, 1]) {
      const sx = x - 2.2 + k * 0.88;
      put(...turned(chair('#6b4a30'), s > 0 ? TO_BAY : TO_CITY, sx, z + s * 0.78, L2), tube(0.12, 0.015, sx, L2 + 0.785, z + s * 0.28, '#f4f1ea'), tube(0.025, 0.14, sx + 0.18, L2 + 0.85, z + s * 0.16, '#dfe8ea', 0.035, 0.9));
      if (hash(sx * 3.1 + z + s) < 0.55) person(2, someone(sx * 5 + z * s), sx, z + s * 0.75, s > 0 ? TO_BAY : TO_CITY, { sit: true });
    }
  }
  put(box(12, 0.95, 0.9, -57, L2 + 0.48, -11.6, '#d9c3a0', 0.2), box(12.2, 0.06, 1.1, -57, L2 + 0.97, -11.6, '#e2c79c', 0.4), box(12, 0.9, 0.8, -57, L2 + 0.45, -8.2, '#b4b9bc', 0.8), box(12, 0.05, 0.85, -57, L2 + 0.92, -8.2, '#d3d7d9', 0.9), box(1.4, 0.5, 0.6, -60, L2 + 1.2, -8.2, '#c9cdd0', 0.9), box(5, 0.6, 0.9, -55, L2 + 3, -8.2, '#c9cdd0', 0.7), ...goods('hot', 9, 0.5, L2 + 1, 5).map((g) => g.translate(-57, 0, -11.7)), ...goods('bowls', 3, 0.5, L2 + 0.95, 8).map((g) => g.translate(-54, 0, -8.2)));
  thing(2, -63.1, -12.15, -50.9, -11.05); thing(2, -63, -8.65, -51, -7.75);
  person(2, 'chef', -58.4, -10, TO_BAY, { says: ['Scandinavian ideas, California vegetables.', 'Sit anywhere. You’ll meet people.'] }); person(2, 'chef', -55.6, -10, TO_BAY);
  for (let x = -62; x < -51; x += 1.8) put(tube(0.008, 2, x, L2 + 3.2, -11.6, '#222'), ball(0.13, x, L2 + 2.2, -11.6, '#ffe9c4', 1, 0, '#ffc27a'));
  // Pale curtains at the sides of the windows.
  for (let x = -72; x < -37; x += 7.74) for (let k = 0; k < 6; k++) put(tube(0.07, 3.9, x + k * 0.11, L2 + 1.95, BAY + 0.65, '#e9dfc9'));

  // Desks to work at, with booths for calls and lockers for coats.
  for (const x of [-33, -25.5, -18, -10.5, -3]) for (const z of [-20, -14.6]) {
    if (x > -5 && z > -18) continue;
    put(box(4.4, 0.06, 1.5, x, L2 + 0.74, z, '#dcc6a2', 0.3), ...[-1.9, 1.9].map((d) => box(0.08, 0.72, 1.2, x + d, L2 + 0.36, z, '#e8e4da')), box(4, 0.05, 0.06, x, L2 + 1.15, z, SAGE), ...[-1.2, 1.2].map((d) => box(0.03, 0.4, 0.03, x + d, L2 + 0.95, z, SAGE)));
    thing(2, x - 2.25, z - 1.25, x + 2.25, z + 1.25);
    for (let k = 0; k < 4; k++) for (const s of [-1, 1]) {
      const sx = x - 1.6 + k * 1.07;
      put(...turned(chair('#e8e4da'), s > 0 ? TO_BAY : TO_CITY, sx, z + s * 1.0, L2));
      if (hash(sx * 2.3 + z * s) > 0.6) continue;
      put(box(0.34, 0.015, 0.24, sx, L2 + 0.78, z + s * 0.45, '#c9cdd0', 0.8), box(0.34, 0.23, 0.012, sx, L2 + 0.9, z + s * 0.32, '#1c2f40', 0.6, '#3f6f9f'));
      person(2, ['office', 'guest', 'office', 'diner'][Math.floor(hash(sx + s) * 4)], sx, z + s * 0.98, s > 0 ? TO_BAY : TO_CITY, { sit: true, says: ['One more email, then I’ll look at the bay. I say that every day.', 'We ship on Friday. Don’t ask which one.'] });
    }
  }
  for (let i = 0; i < 6; i++) { const x = -34 + i * 2.1; put(box(1.7, 2.3, 0.1, x, L2 + 1.15, -5, '#4f665b'), box(0.1, 2.3, 1.5, x - 0.85, L2 + 1.15, -5.75, '#4f665b'), box(0.1, 2.3, 1.5, x + 0.85, L2 + 1.15, -5.75, '#4f665b'), box(1.8, 0.1, 1.6, x, L2 + 2.35, -5.75, '#4f665b'), box(1.4, 0.05, 0.4, x, L2 + 1.05, -5.3, OAK), box(0.4, 0.45, 0.4, x, L2 + 0.23, -6.0, '#c9b79a')); glass.push(new THREE.PlaneGeometry(1.6, 2.2).translate(x, L2 + 1.15, -6.5)); }
  thing(2, -35, -6.5, -22.6, -4.9);
  for (let i = 0; i < 10; i++) for (let k = 0; k < 4; k++) put(box(0.48, 0.44, 0.5, -20.6 + i * 0.5, L2 + 0.3 + k * 0.46, -5.3, (i + k) % 5 ? '#e8e4da' : SAGE, 0.2), tube(0.015, 0.02, -20.45 + i * 0.5, L2 + 0.3 + k * 0.46, -5.57, STEEL));
  thing(2, -20.9, -5.6, -15.8, -5);
  // The lift comes up here.
  put(block(-6.8, -4.36, L2, 13.4, -3.2, -3.06, '#e8e4da'), block(-6.8, -4.36, L2, 13.4, -0.74, -0.6, '#e8e4da'), block(-6.94, -6.8, L2, 13.4, -3.2, -0.6, '#e8e4da'), block(-4.44, -4.3, L2, 13.4, -3.2, -2.6, '#e8e4da'), block(-4.44, -4.3, L2, 13.4, -1.2, -0.6, '#e8e4da'), block(-4.44, -4.3, L2 + 2.3, 13.4, -2.6, -1.2, '#e8e4da'));
  boards.add('SHACK15', [-4.27, L2 + 2.75, -1.9], PI / 2, 1.8, 0.4, '#ffffff', '#4f665b');
  person(2, 'host', -1.6, -4.4, TO_CITY, { says: ['Quiet desks that way. Talks through there.', 'Go and see the café by the round window.'] });

  // Talks: a low stage, a screen and rows of chairs.
  put(box(5, 0.3, 9, 42.8, L2 + 0.15, -14, '#c39a68', 0.3), box(0.08, 3, 5.4, 45.8, L2 + 2.4, -14, '#14161a', 0.4), box(0.03, 2.7, 5.1, 45.74, L2 + 2.4, -14, '#6b62b5', 0.2, '#6f62d0'));
  boards.add('SHACK15', [45.7, L2 + 2.7, -14], -PI / 2, 3.6, 0.9, '#ffffff', '#5a50a5'); boards.add('Tonight: ideas worth sailing for', [45.7, L2 + 1.75, -14], -PI / 2, 4.2, 0.45, '#ffffff', '#5a50a5');
  thing(2, 40.2, -18.6, 45.4, -9.4);
  person(2, 'office', 41.2, -13, NORTH, { up: 0.3, says: ['So that’s the idea. Any questions?', 'I practised this on the ferry.'] });
  for (let r = 0; r < 9; r++) for (let k = 0; k < 11; k++) {
    if (k === 5) continue;
    const [x, z] = [36.5 - r * 1.5, -19.4 + k * 1.05];
    put(...turned(chair('#5a5f63'), SOUTH, x, z, L2));
    if (hash(r * 4.1 + k * 7.7) < 0.42) person(2, someone(r * 11 + k * 3), x, z, SOUTH, { sit: true, says: ['Shh. This is the good bit.', 'I’m here for the free wine.'] });
  }
  for (const [z0, z1] of [[-19.8, -14.8], [-13.4, -8.4]]) thing(2, 24, z0, 37, z1);
  // A mural of big soft shapes.
  for (const [y, z, r, c] of [[2.4, -17, 1.5, '#4b4fa8'], [3, -14.8, 1.1, '#d8cba8'], [1.9, -12.6, 1.3, '#cf8f7a'], [3.1, -10.6, 0.9, '#7fa08c'], [1.6, -19.6, 0.9, '#e0b45a']] as [number, number, number, string][]) put(piece(new THREE.CylinderGeometry(r, r, 0.04, 28).rotateZ(PI / 2).scale(1, 1.1, 0.85).translate(8.14, L2 * 1 + y - 0.0, z), { color: c }));

  // Six meeting rooms with glass fronts.
  for (let i = 0; i < 6; i++) {
    const [a, b] = [46 + i * 9.1, 46 + (i + 1) * 9.1];
    const mid = (a + b) / 2;
    if (i < 5) across(b);
    put(block(a, b, L2 + 2.7, L2 + 2.8, -4.66, -4.54, STEEL)); boards.add(['Alcatraz', 'Angel Island', 'Treasure Island', 'Yerba Buena', 'Farallon', 'Red Rock'][i], [mid + 2.6, L2 + 3.05, -4.5], 0, 2.4, 0.4, '#2b2e33', '#f4f1ea');
    glass.push(new THREE.PlaneGeometry(b - a - 1.6, 2.7).translate(mid + 0.8, L2 + 1.35, -4.6));
    wall(2, a + 1.7, -4.7, b, -4.5);
    put(box(4.6, 0.07, 1.7, mid, L2 + 0.74, -14, '#cba878', 0.4), ...[-1.6, 1.6].map((d) => box(0.5, 0.7, 0.8, mid + d, L2 + 0.36, -14, '#33373d')), box(2, 1.15, 0.06, mid, L2 + 1.6, -5.2, '#14161a', 0.7, '#1d3a55'));
    thing(2, mid - 2.35, -15.7, mid + 2.35, -12.3);
    for (let k = 0; k < 4; k++) for (const s of [-1, 1]) { const x = mid - 1.65 + k * 1.1; put(...turned(chair('#7a8a80'), s > 0 ? TO_BAY : TO_CITY, x, -14 + s * 1.2, L2)); if (i % 2 === 0 && hash(x + s * 3) < 0.6) person(2, 'office', x, -14 + s * 1.18, s > 0 ? TO_BAY : TO_CITY, { sit: true }); }
  }
}

/** Collects painted pieces by stretch of building, then makes a mesh of each. */
function build(): THREE.Object3D {
  const group = new THREE.Group();
  const cells = new Map<string, Geo[]>();
  const signs = new Boards();
  const work: Work = {
    put: (...list) => {
      for (const g of list) {
        g.computeBoundingBox();
        const { min, max } = g.boundingBox!;
        const key = max.x - min.x > 60 ? 'long' : `${Math.floor((min.x + max.x) / 2 / 34)},${min.y > 9 ? 2 : min.y > 4.6 ? 1 : 0}`;
        const cell = cells.get(key);
        if (cell) cell.push(g);
        else cells.set(key, [g]);
      }
    },
    glass: [], bricks: [], boards: signs,
  };
  layOut(work);
  const { things, glass } = materials();
  const own = (g: Geo, m: THREE.Material, shadow = true) => {
    const mesh = new THREE.Mesh(g, m);
    mesh.userData.own = true;
    mesh.castShadow = shadow;
    mesh.receiveShadow = true;
    group.add(mesh);
  };
  for (const list of cells.values()) own(merge(list), things);
  const bare = (list: Geo[]) => merge(list.map((g) => { for (const n of Object.keys(g.attributes)) if (n !== 'position' && n !== 'normal') g.deleteAttribute(n); return g; }));
  own(bare(work.glass), glass, false);
  own(bare(work.bricks), naveBrick);
  const flats = [
    flat([[-END, BAY, END, CITY], [-22.5, CITY, 20.7, FRONT]], 0, paving),
    flat([[-HOLE0, N0, HOLE0, N1], [-END, N0, -HOLE1, N1], [HOLE1, N0, END, N1], ...[-1, 1].flatMap((s): Rect[] => { const [a, b] = [Math.min(s * HOLE0, s * HOLE1), Math.max(s * HOLE0, s * HOLE1)]; return [[a, N0, b, 3], [a, 13, b, N1]]; }), [-4.4, -5, 4.4, N0], [15, N1, 19, 19]], L1, marble),
    flat([[-END, BAY, END, N0], [-END, 4.3, -76, N1], [-END, N0, -79, 4.3], [-21.5, N0, -18.5, N1], [18.5, N0, 21.5, N1]], L2, oak),
  ];
  for (const f of flats) { f.userData.own = true; group.add(f); }
  const disc = new THREE.Mesh(new THREE.CircleGeometry(3.1, 64).rotateX(-PI / 2).translate(0, L1 + 0.02, MID), sealed);
  disc.userData.own = disc.receiveShadow = true;
  const names = signs.build();
  names.userData.own = true;
  group.add(disc, names);
  return group;
}
/** Draws everything, noting where the walls, furniture and people are on the way. */
export function layOut(work: Work) {
  for (const list of [...plans.walls, ...plans.things, plans.people]) list.length = 0;
  groundFloor(work);
  nave(work);
  shack(work);
  // The lift shaft goes through every floor.
  const [x0, z0, x1, z1] = LIFT.area;
  for (const k of [0, 1, 2]) { wall(k, x0 - 0.2, z0 - 0.1, x0, z1 + 0.1); wall(k, x0, z0 - 0.15, x1, z0); wall(k, x0, z1, x1, z1 + 0.15); if (k === 2) { wall(k, x1 - 0.04, z0, x1 + 0.1, LIFT.door[0]); wall(k, x1 - 0.04, LIFT.door[1], x1 + 0.1, z1); } }
}
const LIFT: HallPlan['lift'] = { area: [-6.8, -3.05, -4.4, -0.75], door: [-2.6, -1.2] };

// Made the first time someone goes in.
const once = <T,>(make: () => T) => { let made: T | undefined; return () => (made ??= make()); };
/** Scrubbed boards, lighter than the wood in the picture. */
const pale = (m: THREE.MeshStandardMaterial) => (m.color.setRGB(2.1, 2.5, 3.1), m);
const looks = once(() => {
  const floor = (map: THREE.Texture, color: string, roughness: number) => lit(new THREE.MeshStandardMaterial({ map, color, roughness }), 0.3);
  return { paving: floor(floorTexture('stone'), '#b3aa9b', 0.5), marble: floor(mosaic(), '#ffffff', 0.35), oak: pale(floor(floorTexture('wood'), '#ffffff', 0.5)), seal: floor(seal(), '#ffffff', 0.35), brick: brick('#cbb08a', 0.32) };
});
let [paving, marble, oak, sealed, naveBrick]: THREE.Material[] = [];

export const FERRY: HallPlan = {
  ids: ['way/24460886', 'way/404449724', ...[3, 4, 5, 6, 7, 8, 9].map((n) => `way/40671083${n}`)],
  name: 'The Ferry Building',
  origin: FERRY_ORIGIN,
  along: FERRY_ALONG,
  half: [END, FRONT],
  levels: [0, L1, L2],
  floors: ['1: The market', '2: The nave', '3: SHACK15'],
  doors: [
    ...[-9.8, -0.9, 8].map((x) => ({ at: [x, FRONT] as Spot, inward: [0, -1] as Spot })),
    ...[-70, 0, 70].map((x) => ({ at: [x, BAY] as Spot, inward: [0, 1] as Spot })),
    ...[-70, 70].map((x) => ({ at: [x, CITY] as Spot, inward: [0, -1] as Spot })),
    { at: [-END, MID], inward: [1, 0] }, { at: [END, MID], inward: [-1, 0] },
  ],
  ...plans,
  ramps: [{ low: 0, area: [5, 14.8, 15, 18.6], up: 1 }, { low: 1, area: [-79, 1.8, -70, 4.1], up: -1 }],
  lift: LIFT,
  ceiling(level, x, z) {
    const inNave = z > N0 && z < N1;
    if (level === 0) return inNave && z > 3 && z < 13 && Math.abs(x) > HOLE0 && Math.abs(x) < HOLE1 ? 15 : 4.7;
    if (level === 1) return inNave && x > -76 ? 15 : 8.9;
    return inNave ? 15.5 : 13.2;
  },
  kindAt(level, x, z) {
    if (level === 2) return x < -76 && z > N0 ? 'food' : x > -72 && x < -38 && z < -4 ? 'food' : 'lobby';
    if (level === 1) return 'lobby';
    if (z < -10) return Math.abs(x) > 4.4 && !(x > 4.4 && x < 68.4) ? 'food' : 'library';
    const s = SHOPS.find((q) => Math.abs(q.x - x) < q.wide / 2 && (q.west ? z > A1 : z < A0));
    return s && EATS.test(s.sells) ? 'food' : 'lobby';
  },
  build() {
    ({ paving, marble, oak, seal: sealed, brick: naveBrick } = looks());
    return build();
  },
};
