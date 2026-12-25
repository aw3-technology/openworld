import * as THREE from 'three';
import { toLocal } from '../geo/geometry.ts';
import type { Features, Place, Point } from '../geo/types.ts';
import { lanesOf } from './fronts.ts';
import { farFigure, FIGURES, figureGeometry, reclined, type Rest } from './figures.ts';
import { withCoat } from './folk.ts';
import type { Layer, Moment, Site } from './layer.ts';
import { Scatter, type Spot } from './scatter.ts';
import { hash } from '../sim/movers.ts';
import { merge, moverMaterial, piece } from '../scene/shapes.ts';

/** Where San Francisco really spreads its blankets: the middle, how far out, and how many on a perfect day. */
const LAWNS: { name: string; at: [number, number]; reach: number; most: number }[] = [
  { name: 'Dolores Park', at: [37.7598, -122.4271], reach: 130, most: 90 },
  { name: 'Alamo Square', at: [37.7763, -122.4346], reach: 75, most: 26 },
  { name: 'Washington Square', at: [37.8008, -122.4101], reach: 45, most: 18 },
  { name: 'Marina Green', at: [37.8067, -122.439], reach: 150, most: 26 },
  { name: 'Crissy Field', at: [37.804, -122.465], reach: 190, most: 26 },
  { name: 'Great Meadow, Fort Mason', at: [37.8053, -122.4277], reach: 90, most: 26 },
  { name: 'Palace of Fine Arts', at: [37.8021, -122.4472], reach: 70, most: 10 },
  { name: 'Duboce Park', at: [37.7695, -122.433], reach: 65, most: 16 },
  { name: 'Alta Plaza', at: [37.7912, -122.4376], reach: 70, most: 14 },
  { name: 'Lafayette Park', at: [37.7916, -122.4276], reach: 75, most: 16 },
  { name: 'Hellman Hollow', at: [37.7703, -122.487], reach: 130, most: 30 },
  { name: 'Robin Williams Meadow', at: [37.7687, -122.4592], reach: 80, most: 26 },
  { name: 'Conservatory Valley', at: [37.7714, -122.4601], reach: 60, most: 14 },
  { name: 'Yerba Buena Gardens', at: [37.7851, -122.4025], reach: 45, most: 16 },
  { name: 'Sue Bierman Park', at: [37.7958, -122.3966], reach: 70, most: 12 },
  { name: 'Main Parade, the Presidio', at: [37.8003, -122.4585], reach: 90, most: 16 },
  { name: 'Precita Park', at: [37.7472, -122.4125], reach: 60, most: 8 },
];
const CLOTH = ['#d2553f', '#3f7fae', '#e8b63a', '#6a9a5a', '#c25a8a', '#f0e6d0', '#5a4a8a', '#2f8f83'];
const SHIRTS = ['#36506e', '#c4554a', '#4d8a62', '#e6ddcc', '#2c2c31', '#d99a3a', '#8a6fa8', '#5aa0b8', '#d97f9a'].map((c) => new THREE.Color(c));
/** People as they rest, by their place in the list of figures. */
export const RESTING: [number, Rest][] = [[0, 'knees'], [3, 'legs out'], [9, 'lying'], [9, 'legs out'], [10, 'lying'], [6, 'knees'], [10, 'legs out'], [13, 'legs out'], [2, 'knees']];

export interface Blanket { at: Point; lawn: string; keen: number; turn: number; tilt: THREE.Matrix4; people: { who: number; x: number; z: number; turn: number }[] }

/** Finds a spot on the grass for every blanket: clear of paths, trees and each other, and facing down the slope. */
export function blankets(place: Place, f: Features, site: Site, open: (e: number, n: number, room: number) => boolean): Blanket[] {
  const out: Blanket[] = [];
  const inLane = lanesOf(f);
  for (const [w, lawn] of LAWNS.entries()) {
    const [e0, n0] = toLocal(place.center, ...lawn.at);
    if (Math.hypot(e0, n0) + lawn.reach > place.radius) continue;
    const near = ([e, n]: Point) => Math.hypot(e - e0, n - n0) < lawn.reach + 40;
    const greens = f.areas.filter((a) => a.kind === 'green' && (a.ring.some(near) || inside(a.ring, [e0, n0])));
    const others = f.areas.filter((a) => a.kind !== 'green' && a.ring.some(near));
    const paths = f.roads.filter((r) => r.points.some((p, i) => near(p) || (i > 0 && near([(p[0] + r.points[i - 1][0]) / 2, (p[1] + r.points[i - 1][1]) / 2]))));
    let made = 0;
    for (let k = 0; k < lawn.most * 7 && made < lawn.most; k++) {
      const [r, a] = [Math.sqrt(hash(k * 3.1 + w * 71)) * lawn.reach, hash(k * 7.7 + w * 37) * Math.PI * 2];
      const at: Point = [e0 + Math.cos(a) * r, n0 + Math.sin(a) * r];
      if (!greens.some((g) => inside(g.ring, at)) || others.some((o) => inside(o.ring, at))) continue;
      if (paths.some((p) => p.points.some((q, i) => i > 0 && away(at, p.points[i - 1], q) < p.width / 2 + 1.8))) continue;
      if ([[0, 0], [2, 0], [-2, 0], [0, 2], [0, -2]].some(([x, y]) => inLane(at[0] + x, at[1] + y) || site.pavement(at[0] + x, at[1] + y)) || !open(at[0], at[1], 1.6)) continue;
      if (out.some((b) => Math.hypot(b.at[0] - at[0], b.at[1] - at[1]) < 4.5)) continue;
      const dx = (site.ground(at[0] + 1.2, at[1]) - site.ground(at[0] - 1.2, at[1])) / 2.4;
      const dy = (site.ground(at[0], at[1] + 1.2) - site.ground(at[0], at[1] - 1.2)) / 2.4;
      if (Math.hypot(dx, dy) > 0.4) continue;
      const seed = w * 131 + k;
      // Whoever sits on a hill looks out from it.
      const turn = (Math.hypot(dx, dy) > 0.03 ? Math.atan2(-dy, -dx) : hash(seed) * 6.28) + (hash(seed * 1.3) - 0.5) * 0.9;
      const tilt = new THREE.Matrix4().makeTranslation(at[0], site.ground(...at), -at[1])
        .multiply(new THREE.Matrix4().makeRotationFromQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), new THREE.Vector3(-dx, 1, dy).normalize())))
        .multiply(new THREE.Matrix4().makeRotationY(turn));
      const n = 1 + Math.floor(hash(seed * 2.7) * 3);
      const people = Array.from({ length: n }, (_, j) => ({
        who: Math.floor(hash(seed * 4.3 + j * 5) * RESTING.length), x: -0.45 + (hash(seed + j) - 0.5) * 0.2,
        z: n === 1 ? -0.25 : ((j / (n - 1)) * 2 - 1) * (n === 2 ? 0.42 : 0.66), turn: n === 1 ? 0 : (0.5 - j / (n - 1)) * -0.5,
      }));
      // Children come with a grown-up.
      if (people.every((p) => FIGURES[RESTING[p.who][0]].child)) people[0].who = 0;
      out.push({ at, lawn: lawn.name, keen: hash(seed * 5.9), turn, tilt, people });
      made++;
    }
  }
  return out;
}
/** How full the lawns are, from 0 to 1. */
export function lazing(hour: number, celsius: number, rain: number, cloud: number): number {
  if (rain > 0) return 0;
  const day = Math.min(1, Math.max(0, (hour - 9.5) / 2.5), Math.max(0, (19.2 - hour) / 2.5));
  return day * Math.max(0, Math.min(1, (celsius - 9) / 9)) * (1 - cloud * 0.55);
}

const inside = (ring: Point[], [x, y]: Point) => {
  let is = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [[ax, ay], [bx, by]] = [ring[i], ring[j]];
    if (ay > y !== by > y && x < ((bx - ax) * (y - ay)) / (by - ay) + ax) is = !is;
  }
  return is;
};
const away = (p: Point, a: Point, b: Point) => {
  const [dx, dy] = [b[0] - a[0], b[1] - a[1]];
  const t = Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / (dx * dx + dy * dy || 1)));
  return Math.hypot(a[0] + dx * t - p[0], a[1] + dy * t - p[1]);
};

/** A blanket that isn't quite flat, with a striped or plain weave, and what came in the basket. */
function rug(kind: number): THREE.BufferGeometry {
  const box = (w: number, h: number, d: number, x: number, y: number, z: number, color: string, turn = 0) => piece(new THREE.BoxGeometry(w, h, d).rotateY(turn).translate(x, y, z), { color });
  const [main, stripe] = [new THREE.Color(CLOTH[kind]), new THREE.Color(CLOTH[(kind + 5) % 8])];
  const cloth = new THREE.PlaneGeometry(2.3, 1.9, 23, 19).rotateX(-Math.PI / 2);
  const p = cloth.getAttribute('position');
  for (let i = 0; i < p.count; i++) {
    const [x, z] = [p.getX(i), p.getZ(i)];
    const edge = Math.max(Math.abs(x) / 1.15, Math.abs(z) / 0.95);
    p.setXYZ(i, x + Math.sin(z * 5 + kind) * 0.02 * edge, 0.085 + 0.012 * Math.sin(x * 7 + kind * 2) * Math.sin(z * 6 + kind) - 0.05 * Math.max(0, edge - 0.93) * 10 * 0.6, z + Math.sin(x * 4 + kind) * 0.025 * edge);
  }
  cloth.computeVertexNormals();
  // Each square of the weave keeps its own colour right to the edge.
  const cut = cloth.toNonIndexed();
  cut.setIndex(Array.from({ length: cut.getAttribute('position').count }, (_, i) => i));
  const woven = piece(cut, { color: '#ffffff' });
  const color = woven.getAttribute('color');
  for (let i = 0; i < color.count; i++) {
    const square = Math.floor(i / 6);
    const [col, row] = [square % 23, Math.floor(square / 23)];
    const across = kind % 3 === 0 ? Math.floor(row / 2) % 2 : kind % 3 === 1 ? (Math.floor(col / 2) + Math.floor(row / 2)) % 2 : row === 1 || row === 17 || row === 3 || row === 15 ? 1 : 0;
    const c = across ? stripe : main;
    color.setXYZ(i, c.r, c.g, c.b);
  }
  const bottle = (x: number, z: number, c: string) => [piece(new THREE.CylinderGeometry(0.036, 0.036, 0.19, 10).translate(x, 0.19, z), { color: c, shine: 0.7 }), piece(new THREE.CylinderGeometry(0.013, 0.032, 0.1, 10).translate(x, 0.33, z), { color: c, shine: 0.7 })];
  const things = [
    // A wicker basket with its handle up.
    [box(0.4, 0.2, 0.27, 0.72, 0.19, 0.62, '#a8763f'), box(0.42, 0.03, 0.29, 0.72, 0.3, 0.62, '#8a5c2e'), piece(new THREE.TorusGeometry(0.16, 0.012, 5, 12, Math.PI).translate(0.72, 0.31, 0.62), { color: '#7a4f28' }), ...bottle(0.45, 0.7, '#2f5a3a')],
    // A cool box and cans.
    [box(0.38, 0.25, 0.26, 0.7, 0.215, -0.66, '#3f6fae'), box(0.4, 0.05, 0.28, 0.7, 0.365, -0.66, '#eceae4'), ...[0, 1].map((i) => piece(new THREE.CylinderGeometry(0.033, 0.033, 0.12, 10).translate(0.4 + i * 0.1, 0.155, -0.72 + i * 0.07), { color: i ? '#c8402f' : '#d8dcdf', shine: 0.7 }))],
    // Two books and a paper bag of fruit.
    [box(0.16, 0.03, 0.22, 0.75, 0.11, 0.55, '#7a3340', 0.4), box(0.15, 0.025, 0.21, 0.77, 0.137, 0.56, '#e8d9b8', 0.9), box(0.17, 0.24, 0.12, 0.55, 0.21, 0.74, '#b99567', -0.3), ...[0, 1, 2].map((i) => piece(new THREE.SphereGeometry(0.038, 9, 7).translate(0.38 + i * 0.07, 0.128, 0.6 + (i % 2) * 0.07), { color: i === 1 ? '#d9402f' : '#e08a2a' }))],
  ];
  return merge([woven, ...things[kind % 3]]);
}

/** Blankets on the grass, and everyone on them, whenever the weather's worth it. */
export class Lawns implements Layer {
  object = new THREE.Group();
  private pools: Scatter[] = [];
  private spots: { spot: Spot; keen: number }[] = [];
  private share = -1;
  private flatten: (spread: (e: number, n: number, room: number) => boolean) => void;
  private squares = new Map<string, { b: Blanket; spot: Spot }[]>();

  constructor(place: Place, f: Features, site: Site, open: (e: number, n: number, room: number) => boolean, few: boolean, flatten: (spread: (e: number, n: number, room: number) => boolean) => void = () => {}) {
    this.flatten = flatten;
    const all = blankets(place, f, site, open);
    if (!all.length) return;
    const material = moverMaterial({ value: 0 }, undefined, undefined, undefined, undefined, 1, true);
    const cloth = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95, side: THREE.DoubleSide });
    const add = (spots: Spot[], geometry: THREE.BufferGeometry, m: THREE.Material, from: number, range: number, max: number, shadow = true) => {
      const pool = new Scatter(spots, [{ geometry, material: m }], { from, range, max, step: 5, shadow });
      this.pools.push(pool);
      this.object.add(pool.object);
    };
    const kinds: Spot[][] = CLOTH.map(() => []);
    const people: Spot[][] = RESTING.map(() => []);
    for (const [i, b] of all.entries()) {
      const spot = (matrix: THREE.Matrix4, more: Partial<Spot> = {}): Spot => {
        const s: Spot = { east: b.at[0], north: b.at[1], up: 0, matrix, ...more };
        this.spots.push({ spot: s, keen: b.keen });
        return s;
      };
      const rugSpot = spot(b.tilt);
      kinds[Math.floor(hash(i * 1.9) * kinds.length)].push(rugSpot);
      const key = `${Math.floor(b.at[0] / 8)},${Math.floor(b.at[1] / 8)}`;
      this.squares.set(key, [...(this.squares.get(key) ?? []), { b, spot: rugSpot }]);
      b.people.forEach((p, j) => {
        const size = (FIGURES[RESTING[p.who][0]].size ?? 1) * (0.95 + hash(i * 3 + j) * 0.1);
        const seat = new THREE.Matrix4().makeTranslation(p.x, 0.085, p.z).multiply(new THREE.Matrix4().makeRotationY(p.turn)).scale(new THREE.Vector3(size, size, size));
        people[p.who].push(spot(b.tilt.clone().multiply(seat), { tint: SHIRTS[Math.floor(hash(i * 7 + j * 3) * SHIRTS.length)], tone: hash(i * 11 + j * 5) }));
      });
    }
    kinds.forEach((spots, k) => spots.length && add(spots, rug(k), cloth, 0, few ? 140 : 260, 60, false));
    // The figures themselves were sculpted for the pavements, and only need posing.
    const left = RESTING.map((_, i) => i).filter((i) => people[i].length);
    const next = () => {
      const i = left.shift();
      if (i === undefined) return;
      const [who, rest] = RESTING[i];
      const f0 = FIGURES[who];
      for (const [cell, from, range, max] of few ? [[0.05, 0, 40, 16], [0, 40, 120, 40]] : [[0.021, 0, 16, 10], [0.05, 16, 70, 30], [0, 70, 240, 60]]) {
        add(people[i], withCoat(reclined(cell ? figureGeometry(f0, cell) : farFigure(f0), rest), max), material, from, range, max);
      }
      this.share = -1;
      setTimeout(next, 90);
    };
    setTimeout(next, 1200);
  }

  /** True within `room` metres of a blanket that's out. */
  covers(e: number, n: number, room: number): boolean {
    const [x, y] = [Math.floor(e / 8), Math.floor(n / 8)];
    for (let i = x - 1; i <= x + 1; i++) for (let j = y - 1; j <= y + 1; j++) for (const { b, spot } of this.squares.get(`${i},${j}`) ?? []) {
      if (spot.gone) continue;
      const [dx, dy, c, s] = [e - b.at[0], n - b.at[1], Math.cos(b.turn), Math.sin(b.turn)];
      if (Math.abs(dx * c + dy * s) < 1.15 + room && Math.abs(dy * c - dx * s) < 0.95 + room) return true;
    }
    return false;
  }

  update(now: Moment) {
    const w = now.weather;
    const share = lazing(now.hour, w?.temperature ?? 16, w?.rain ?? 0, w?.cloud ?? 0.2);
    // People come and go a few at a time.
    if (Math.abs(share - this.share) > 0.04 || (share === 0) !== (this.share === 0)) {
      this.share = share;
      for (const { spot, keen } of this.spots) spot.gone = keen >= share;
      for (const p of this.pools) p.refresh();
      this.flatten(this.covers.bind(this));
    }
    for (const p of this.pools) p.update(now);
  }
}
