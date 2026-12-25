import * as THREE from 'three';
import type { Point } from '../geo/types.ts';
import { merge, piece } from '../scene/shapes.ts';
import { type Board, Boards, blocksOf, frontsOn, onWall } from './fronts.ts';
import { box, drum, type Geo, gable, letters, type Made, type Tools } from './landmarks.ts';
import { Scatter, type Spot } from './scatter.ts';
import type { Sight } from './sights.ts';
import { arch, buildingOf, chance, every, middle, pane, pillar } from './walls.ts';

/** Chinatown: Grant Avenue's painted balconies and tiled eaves, Stockton Street's markets, the temples of Waverly Place, and Portsmouth Square. */
const PI = Math.PI;
const HOME: [number, number] = [37.7936, -122.3975];
const JADE = '#2b6b4c';
const RED = '#b3261e';
const GOLD = '#d2a437';

/** A tiled eave along a wall, its ends curling up. */
function eave(length: number, y: number, deep: number, tile: string, z = 0): Geo[] {
  const g = new THREE.BoxGeometry(length + 0.9, 0.16, deep, 10, 1, 2);
  const p = g.getAttribute('position');
  for (let i = 0; i < p.count; i++) {
    const [x, d] = [Math.abs(p.getX(i)) / (length / 2 + 0.45), (p.getZ(i) + deep / 2) / deep];
    p.setY(i, p.getY(i) + Math.max(0, 1 - d) ** 1.4 * deep * 0.62 + x ** 7 * 0.75 * d);
  }
  g.computeVertexNormals();
  const ribs = every(length, 0.8, 0.1).map((x) => piece(new THREE.CylinderGeometry(0.08, 0.08, deep * 1.12, 4, 1, true).rotateX(PI / 2 + 0.5).translate(x, y + deep * 0.29, z + deep / 2), { color: tile, shine: 0.45 }));
  return [piece(g.translate(0, y, z + deep / 2), { color: tile, shine: 0.35 }), ...ribs, box(length + 0.5, 0.16, 0.14, 0, y - 0.1, z + deep - 0.1, GOLD, 0.5), box(length + 0.3, 0.3, 0.3, 0, y + deep * 0.62 + 0.12, z + 0.12, tile, 0.3)];
}
/** A small roof with four curling corners, for pagodas and pavilions. */
function crown(w: number, y: number, rise: number, tile: string, x = 0, z = 0): Geo[] {
  const g = new THREE.PlaneGeometry(w, w, 12, 12).rotateX(-PI / 2);
  const p = g.getAttribute('position');
  for (let i = 0; i < p.count; i++) {
    const [a, b] = [Math.abs(p.getX(i)) / (w / 2), Math.abs(p.getZ(i)) / (w / 2)];
    p.setY(i, rise * Math.max(0, 1 - Math.max(a, b)) ** 0.75 + (a * b) ** 4 * rise * 0.55);
  }
  g.computeVertexNormals();
  const under = g.clone();
  under.scale(0.97, 1, 0.97).translate(0, -0.14, 0);
  const idx = under.getIndex()!;
  for (let i = 0; i < idx.count; i += 3) {
    const t = idx.getX(i);
    idx.setX(i, idx.getX(i + 1));
    idx.setX(i + 1, t);
  }
  under.computeVertexNormals();
  return [piece(g.translate(x, y, z), { color: tile, shine: 0.35 }), piece(under.translate(x, y, z), { color: RED }), ...[0, 1, 2, 3].map((k) => piece(new THREE.CylinderGeometry(0.08, 0.1, w * 0.62, 5).rotateZ(PI / 2 + Math.atan2(rise * 0.75, w * 0.62)).translate(-w * 0.33, rise * 0.45, 0).rotateY(PI / 4 + (k * PI) / 2).translate(x, y, z), { color: GOLD, shine: 0.5 }))];
}

const BOARDS: Board[] = [
  { text: '茶', color: '#f6d56a', back: '#12402f', tall: true }, { text: '酒家', color: '#ffe08a', back: '#8d1a16', tall: true }, { text: '點心', color: '#fff2c4', back: '#a3241c', tall: true }, { text: '珠寶', color: '#f6d56a', back: '#1c2f5c', tall: true },
  { text: '藥材', color: '#f3f0dc', back: '#1f5a3c', tall: true }, { text: '麵包', color: '#fff7df', back: '#b5651d', tall: true }, { text: '海鮮', color: '#e8fbff', back: '#175a78', tall: true }, { text: '燒臘', color: '#ffdf7e', back: '#7e1512', tall: true },
  { text: '茶莊 TEA', color: '#f6d56a', back: '#12402f' }, { text: '點心 DIM SUM', color: '#fff2c4', back: '#a3241c' }, { text: '古董 ANTIQUES', color: '#f3e3b6', back: '#3a2418' }, { text: '餅家 BAKERY', color: '#7a1712', back: '#f4e3b5' },
  { text: '珠寶 JEWELRY', color: '#ffe08a', back: '#1c2f5c' }, { text: '禮品 GIFTS', color: '#fff2c4', back: '#b3261e' }, { text: '絲綢 SILK', color: '#fbe7ef', back: '#7c1f4b' }, { text: '風箏 KITES', color: '#fff7df', back: '#1c6d8a' },
  { text: '菜市場 PRODUCE', color: '#fff8d8', back: '#2c7a3a' }, { text: '海鮮 SEAFOOD', color: '#eaffff', back: '#175a78' }, { text: '燒臘 ROAST DUCK', color: '#ffe9a8', back: '#8d1a16' }, { text: '藥材 HERBS', color: '#f3f0dc', back: '#1f5a3c' },
  { text: '福', color: '#ffd766', back: '#b3261e', tall: true }, { text: '餐館', color: '#ff6a4a', back: '#1c1412', tall: true }, { text: '金龍', color: '#7dffb0', back: '#14201a', tall: true }, { text: '幸運餅 COOKIES', color: '#7a1712', back: '#f7dc94' },
];
const WALLS: [body: string, trim: string, tile: string][] = [['#b3261e', '#d2a437', '#2b6b4c'], ['#1f6650', '#e3bd5a', '#b0492e'], ['#c9a13a', '#a3241c', '#2b6b4c'], ['#a3241c', '#2f8464', '#2f7f7a'], ['#285a86', '#e3bd5a', '#2b6b4c'], ['#d9b98a', '#a3241c', '#336f57']];

function* streets({ features, site, stone }: Tools): Generator<void, Made> {
  const group = new THREE.Group();
  const boards = new Boards(BOARDS);
  const pieces: { at: Point; geos: Geo[] }[] = [];
  const own = new Set(['way/260520154', 'way/251790077', 'way/260520160']);
  const all = frontsOn(features, { 'Grant Avenue': 16, 'Stockton Street': 17, 'Waverly Place': 13, 'Ross Alley': 8, 'Spofford Street': 9, 'Commercial Street': 12, 'Clay Street': 13, 'Washington Street': 14, 'Jackson Street': 14, 'Sacramento Street': 14, 'Pacific Avenue': 14 }, [-960, -330, -655, 420]).filter((f) => !own.has(f.building.id.split('#')[0]));
  const stalls: Spot[] = [];
  for (const f of all) {
    yield;
    const { length, seed, street, at, out } = f;
    const up = site.ground(at[0] + out[0], at[1] + out[1]);
    // The roof, seen from the pavement in front.
    const ground = f.building.ground ?? site.ground(...middle(f.building.rings[0]));
    const top = ground + f.building.height - up;
    if (top < 3.6) continue;
    const market = street === 'Stockton Street';
    const alley = street === 'Ross Alley' || street === 'Spofford Street';
    const [body, trim, tile] = WALLS[Math.floor(chance(seed) * WALLS.length)];
    const g: Geo[] = [];
    const place = (x: number, y: number, z: number, turn = 0) => (q: Geo) => onWall([q.rotateY(turn).translate(x, y, z)], f, up)[0];
    const bays = every(length, alley ? 4.6 : 3.4, 0.35);
    const gap = bays.length > 1 ? bays[1] - bays[0] : length - 0.8;
    // Shop windows full of light, between lacquered posts.
    g.push(box(length, 0.5, 0.2, 0, 0.1, 0.08, '#6d6a64'));
    bays.forEach((x, k) => {
      const door = k % 3 === 1 || bays.length === 1;
      const w = gap - 0.5;
      if (alley && chance(seed + k) > 0.45) g.push(box(1.05, 2.15, 0.12, x, 1.1, 0.06, trim), ...pane(1, 1, x + 1.6, 1.2, 0.02, '#5a5148', seed + k));
      else g.push(piece(new THREE.PlaneGeometry(w, door ? 2.7 : 2).translate(x, door ? 1.5 : 1.85, 0.1), { color: '#39454a', shine: 0.7, glow: '#d59a4e' }), box(w, 0.09, 0.1, x, 2.55, 0.12, trim), door ? box(0.09, 2.6, 0.1, x, 1.45, 0.12, trim) : box(w, 0.75, 0.16, x, 0.55, 0.09, body));
      if (!alley && !market && !door) for (let j = 0; j < 5; j++) g.push(box(0.26, 0.24 + chance(seed + k * 7 + j) * 0.35, 0.2, x - w / 2 + (w * (j + 0.5)) / 5, 1.12, 0.14, ['#d2a437', '#b3261e', '#2f8464', '#e9e3d0', '#285a86'][(seed + j + k) % 5], 0.3));
    });
    if (!alley) for (const x of [...bays.map((b) => b - gap / 2), (bays.at(-1) ?? 0) + gap / 2]) g.push(drum(0.17, 0.15, 3.05, x, 1.55, 0.18, RED, 10, 0.35), box(0.4, 0.22, 0.4, x, 0.14, 0.2, '#8f8b82'), box(0.46, 0.16, 0.4, x, 3, 0.2, GOLD, 0.4));
    // A name over the shop.
    if (!alley || chance(seed + 3) > 0.6) {
      const k = market ? 16 + (seed % 4) : 8 + (seed % 8);
      const wide = Math.min(length - 0.5, 5.4);
      g.push(box(length, 0.95, 0.2, 0, 3.55, 0.1, body), box(length, 0.1, 0.28, 0, 4.05, 0.13, GOLD, 0.4));
      boards.hang(k, wide, wide * 0.17 < 0.86 ? wide * 0.2 : 0.86, place(0, 3.55, 0.21));
    }
    const floors = Math.max(0, Math.floor((top - 4.6) / 3.3));
    const grand = !alley && !market && length > 5;
    if (grand) {
      for (let n = 0; n < floors; n++) {
        const y = 4.5 + n * 3.3;
        // A painted balcony for each floor, or every other.
        if (chance(seed + n * 5) > 0.35) {
          const wide = length - 0.7;
          g.push(box(wide, 0.16, 1.15, 0, y, 0.6, trim), box(wide, 0.09, 0.09, 0, y + 1.02, 1.12, body), box(wide, 0.07, 0.07, 0, y + 0.3, 1.12, body));
          // Fretwork.
          for (const x of every(wide, 0.62, 0.1)) g.push(box(0.06, 0.8, 0.06, x, y + 0.62, 1.12, body), box(0.34, 0.06, 0.05, x + 0.3, y + 0.48 + 0.26 * (Math.round(x * 3) % 2), 1.12, trim));
          for (const x of [-wide / 2 + 0.08, wide / 2 - 0.08]) g.push(box(0.13, 3.1, 0.13, x, y + 1.6, 1.1, RED), box(0.06, 0.85, 1.05, x, y + 0.6, 0.6, body));
        }
      }
      // Upswept tiles over the shop and along the roof.
      if (floors && chance(seed + 21) > 0.3) g.push(...eave(length, 4.2, 1.2, tile));
      g.push(...eave(length, top - 0.5, 1.55, tile));
      if (chance(seed + 31) > 0.55) g.push(box(length * 0.5, 1.5, 0.3, 0, top + 1.2, 0.2, body), ...eave(length * 0.5, top + 1.9, 1.1, tile, -0.1));
    } else if (street === 'Waverly Place' && floors) {
      // Family halls: every floor a balcony, the temple highest of all.
      for (let n = 0; n < floors; n++) g.push(box(length - 0.5, 0.16, 1.2, 0, 4.4 + n * 3.3, 0.6, trim), box(length - 0.5, 0.08, 0.08, 0, 5.4 + n * 3.3, 1.15, trim));
    } else if (floors && !alley) g.push(box(length, 0.3, 0.4, 0, top - 0.4, 0.2, trim));
    // A tall neon sign out over the pavement.
    if (!alley && length > 4.5 && chance(seed + 41) > 0.42) {
      const x = (chance(seed + 43) > 0.5 ? 1 : -1) * (length / 2 - 0.5);
      const h = Math.min(4.6, Math.max(2.4, top - 5.4));
      const y = 5 + h / 2;
      if (y + h / 2 < top + 1.5) {
        g.push(box(0.2, h + 0.16, h * 0.3 + 0.16, x, y, 1.75, '#23201e'), box(0.06, 0.06, 1.8, x, y + h * 0.36, 0.9, '#3a3d3e'), box(0.06, 0.06, 1.8, x, y - h * 0.36, 0.9, '#3a3d3e'));
        for (const s of [-1, 1]) boards.hang([0, 1, 2, 3, 4, 5, 6, 7, 20, 21, 22][seed % 11], h * 0.3, h, place(x + s * 0.09, y, 1.75, (s * PI) / 2));
      }
    }
    if (market && length > 4) {
      // Striped awnings, with crates of greens and oranges out on the pavement.
      const n = Math.max(3, Math.round(length / 0.7));
      for (let j = 0; j < n; j++) g.push(piece(new THREE.BoxGeometry(length / n, 0.05, 1.7).rotateX(0.33).translate(-length / 2 + (length * (j + 0.5)) / n, 2.82, 0.9), { color: j % 2 ? '#f1ece0' : ['#2c7a3a', '#b3261e', '#1c6d8a'][seed % 3] }));
      for (const x of every(length, 2.4, 0.5)) stalls.push({ east: at[0] + out[0] * 0.75 + out[1] * -x, north: at[1] + out[1] * 0.75 + out[0] * x, up, turn: Math.atan2(out[0], -out[1]) });
    }
    pieces.push({ at, geos: onWall(g, f, up) });
  }
  group.add(yield* blocksOf(pieces, stone));
  const signs = boards.mesh(site.night);
  if (signs) group.add(signs);

  const crate = (x: number, fruit: string, k: number): Geo[] => [box(0.72, 0.5, 0.62, x, 0.28, 0, '#a5814f'), box(0.76, 0.06, 0.66, x, 0.55, 0, '#c29a62'), ...Array.from({ length: 9 }, (_, i) => piece(new THREE.IcosahedronGeometry(0.115, 0).translate(x - 0.22 + (i % 3) * 0.22, 0.62 + chance(i + k) * 0.05, -0.18 + Math.floor(i / 3) * 0.18), { color: fruit }))];
  const produce = new Scatter(stalls, [{ geometry: merge([...crate(-0.8, '#e8872b', 1), ...crate(0, '#4f9a3c', 2), ...crate(0.8, '#c9382c', 3)]), material: stone }], { range: 130, max: 90 });
  group.add(produce.object);

  // Green lampposts wound with golden dragons.
  const lamps: Spot[] = [];
  for (const r of features.roads) {
    if (r.name !== 'Grant Avenue' || r.kind === 'path') continue;
    for (let i = 1; i < r.points.length; i++) {
      const [a, b] = [r.points[i - 1], r.points[i]];
      const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
      for (let d = 11, k = 0; d < len - 6; d += 24, k++) for (const s of [1, -1]) {
        const off = s * (r.width / 2 + 0.75);
        const [e, n] = [a[0] + ((b[0] - a[0]) * d - (b[1] - a[1]) * off) / len, a[1] + ((b[1] - a[1]) * d + (b[0] - a[0]) * off) / len];
        if (n > -305 && n < 270) lamps.push({ east: e, north: n, up: site.ground(e, n) + 0.12, turn: Math.atan2(b[1] - a[1], b[0] - a[0]) + (s > 0 ? PI : 0) });
      }
    }
  }
  const coil = (s: number) => new THREE.CatmullRomCurve3(Array.from({ length: 15 }, (_, i) => new THREE.Vector3(Math.cos(i * 0.95) * 0.2, 1.1 + i * 0.17, s * Math.sin(i * 0.95) * 0.2)));
  const lamp: Geo[] = [
    drum(0.24, 0.16, 0.9, 0, 0.45, 0, '#1f5a40', 8, 0.3), drum(0.085, 0.07, 4.2, 0, 2.9, 0, '#1f5a40', 10, 0.35),
    piece(new THREE.TubeGeometry(coil(1), 60, 0.055, 6), { color: GOLD, shine: 0.6 }), piece(new THREE.SphereGeometry(0.11, 8, 6).scale(1.6, 1, 1).translate(0.24, 3.55, 0.1), { color: GOLD, shine: 0.6 }),
    // The lantern: six panes under a little tiled roof hung with bells.
    piece(new THREE.CylinderGeometry(0.34, 0.24, 0.72, 6).translate(0, 5.35, 0), { color: '#fbe9bd', shine: 0.3, glow: '#ffc36a' }), ...Array.from({ length: 6 }, (_, i) => box(0.04, 0.74, 0.04, Math.cos((i / 6) * PI * 2) * 0.3, 5.35, Math.sin((i / 6) * PI * 2) * 0.3, RED)),
    piece(new THREE.ConeGeometry(0.62, 0.42, 6).translate(0, 5.95, 0), { color: JADE, shine: 0.4 }), drum(0.63, 0.6, 0.06, 0, 5.75, 0, GOLD, 6, 0.6), piece(new THREE.SphereGeometry(0.09, 8, 6).translate(0, 6.22, 0), { color: GOLD, shine: 0.7 }),
    ...Array.from({ length: 6 }, (_, i) => piece(new THREE.ConeGeometry(0.045, 0.12, 5).translate(Math.cos((i / 6) * PI * 2) * 0.58, 5.62, Math.sin((i / 6) * PI * 2) * 0.58), { color: GOLD, shine: 0.6 })),
  ];
  const posts = new Scatter(lamps, [{ geometry: merge(lamp), material: stone }], { range: 260, max: 60 });
  group.add(posts.object);
  return {
    object: group,
    update: (now) => {
      produce.update(now);
      posts.update(now);
    },
  };
}

/** The two bazaars that set the style of the new Chinatown after 1906, a pagoda on each corner of California and Grant. */
function bazaars({ put, features, site }: Tools): Made {
  const group = new THREE.Group();
  const cross: Point = [-745, -127];
  for (const [east, north, body] of [[-1, 1, '#b5452f'], [-1, -1, '#c98a4a']] as const) {
    // The nearest building corner in that quarter of the crossing.
    let best: { p: Point; gap: number; high: number } | null = null;
    for (const b of features.buildings) for (const p of b.rings[0]) {
      const [x, y] = [p[0] - cross[0], p[1] - cross[1]];
      const [u, v] = [x * 0.987 + y * 0.157, -x * 0.157 + y * 0.987];
      if (u * east < 2 || v * north < 2 || b.base > 0) continue;
      const gap = Math.hypot(x, y);
      if (gap < 45 && (!best || gap < best.gap)) best = { p, gap, high: (b.ground ?? site.ground(...p)) + b.height - site.ground(...p) };
    }
    if (!best) continue;
    const at: Point = [best.p[0] + east * 2.6 * 0.987 - north * 2.6 * 0.157, best.p[1] + east * 2.6 * 0.157 + north * 2.6 * 0.987];
    const g: Geo[] = [box(6.4, best.high + 4, 6.4, 0, best.high / 2 - 2, 0, body)];
    let y = best.high;
    for (let y0 = 5; y0 < best.high - 1; y0 += 3.6) for (let s = 0; s < 4; s++) for (const x of [-1.6, 1.6]) g.push(...pane(1.3, 1.9, x, y0, 3.22, '#e3bd5a', y0 + s + x).map((q) => q.rotateY((s * PI) / 2)));
    [7.6, 5.8, 4.2].forEach((w, k) => {
      const inner = w * 0.62;
      g.push(...crown(w, y + 0.1, 1.2, JADE), box(inner, 2.9, inner, 0, y + 2.1, 0, k % 2 ? '#d2a437' : RED));
      for (let s = 0; s < 4; s++) g.push(piece(new THREE.PlaneGeometry(inner * 0.6, 1.4).rotateY((s * PI) / 2).translate(Math.sin((s * PI) / 2) * (inner / 2 + 0.03), y + 2.3, Math.cos((s * PI) / 2) * (inner / 2 + 0.03)), { color: '#3a2c1c', shine: 0.5, glow: '#ffb45a' }));
      y += 3.1;
    });
    g.push(...crown(4, y, 2, JADE), drum(0.12, 0.05, 2.2, 0, y + 3, 0, GOLD, 8, 0.7), piece(new THREE.SphereGeometry(0.28, 10, 8).translate(0, y + 2.4, 0), { color: GOLD, shine: 0.7 }));
    group.add(put(g, at, [0.987, 0.157]));
  }
  return { object: group };
}

/** Old St Mary's, 1854: red brick, a clock, and a warning to young men beneath it. */
function oldSaintMarys({ put, site }: Tools): Made {
  const [brick, trim] = ['#8f4a38', '#cbb79a'];
  // The tower stands in the middle of the California Street front, which looks south.
  const along: Point = [0.988, 0.157];
  const at: Point = [-728.2, -103.2];
  const g: Geo[] = [box(8, 31, 8, 0, 11.5, -1.4, brick), box(21, 20, 1.2, 0, 7, -3.4, brick), gable(1.2, 21, 5.5, 17, brick).rotateY(PI / 2).translate(0, 0, -3.4)];
  for (const [x, z] of [[-3.7, 2.4], [3.7, 2.4], [-3.7, -5.2], [3.7, -5.2]]) g.push(box(1.2, 29, 1.2, x, 11, z, brick), piece(new THREE.ConeGeometry(0.85, 3.2, 4).rotateY(PI / 4).translate(x, 27.4, z), { color: trim }));
  for (const y of [9.4, 17.6, 24.6]) g.push(box(8.8, 0.4, 8.8, 0, y, -1.4, trim));
  g.push(...arch(2.8, 5, 0, 0.4, 2.62, '#4a2d1e', trim, '#a06a30'), ...arch(2, 5.2, 0, 10.6, 2.62, '#22282e', trim, '#8a5a34'));
  for (const x of [-7.6, 7.6]) g.push(...arch(1.9, 4.2, x, 0.4, -2.78, '#4a2d1e', trim), ...arch(1.6, 6, x, 7.4, -2.78, '#22282e', trim, '#7a5a38'));
  for (let s = 0; s < 4; s++) {
    const face: Geo[] = [piece(new THREE.CircleGeometry(1.25, 28).translate(0, 21.4, 4.04), { color: '#f1ead6', glow: '#ffe0a0' }), piece(new THREE.TorusGeometry(1.28, 0.12, 6, 28).translate(0, 21.4, 4.04), { color: trim }), box(0.1, 0.85, 0.05, 0, 21.75, 4.08, '#1c1f22'), box(0.62, 0.1, 0.05, 0.26, 21.4, 4.08, '#1c1f22')];
    g.push(...face.map((q) => q.rotateY((s * PI) / 2).translate(0, 0, -1.4)));
  }
  g.push(...[0, 1, 2, 3].map((i) => box(9 - i * 0.7, 0.2, 3.4 - i * 0.7, 0, 0.1 + i * 0.2, 4.2 - i * 0.35, '#b3aea2')), box(0.16, 2.4, 0.16, 0, 28.2, -1.4, GOLD, 0.6), box(1.2, 0.16, 0.16, 0, 28.6, -1.4, GOLD, 0.6));
  const group = new THREE.Group();
  group.add(put(g, [0, 0], [1, 0], NaN));
  const words = letters('SON, OBSERVE THE TIME AND FLY FROM EVIL', 7.2, 0.42, site.night, '#efe4c8', '#ffe9b8');
  words.position.set(0, 18.7, 2.66);
  group.add(words);
  return { object: put(group, at, along), of: ['way/260520154'] };
}

/** The old telephone exchange on Washington Street: three roofs, one on another. */
function exchange({ put, features }: Tools): Made {
  const found = features.buildings.find((b) => b.id.startsWith('way/251790077')) ?? buildingOf(features, 'way/251790077');
  if (!found) throw new Error('The telephone exchange isn’t here.');
  const at = middle(found.rings[0]);
  const g: Geo[] = [box(9, 1, 9, 0, 0, 0, '#8f8b82')];
  for (const [x, z] of [[-3.6, 3.6], [-1.3, 3.6], [1.3, 3.6], [3.6, 3.6], [-3.6, -3.6], [3.6, -3.6]]) g.push(drum(0.24, 0.22, 4.2, x, 2.4, z, RED, 12, 0.4));
  g.push(box(6.6, 4.4, 6.6, 0, 2.5, 0, '#a3241c'), piece(new THREE.PlaneGeometry(4.6, 2.6).translate(0, 2.2, 3.33), { color: '#3a2c1c', shine: 0.5, glow: '#ffb45a' }));
  let y = 4.6;
  for (const w of [10.4, 8, 5.8]) {
    g.push(...crown(w, y, 1.7, JADE), box(w * 0.5, 2.6, w * 0.5, 0, y + 1.5, 0, RED), box(w * 0.52, 0.3, w * 0.52, 0, y + 2.6, 0, GOLD, 0.4));
    y += 2.7;
  }
  g.push(...crown(3.8, y, 1.6, JADE), drum(0.1, 0.04, 1.6, 0, y + 2.2, 0, GOLD, 8, 0.7));
  return { object: put(g, at, [0.988, 0.157]), instead: [found.id] };
}

/** Portsmouth Square, where the city began: pavilions, card tables, and the Goddess of Democracy. */
function portsmouth({ put }: Tools): Made {
  const group = new THREE.Group();
  const along: Point = [0.988, 0.157];
  const spot = (x: number, y: number): Point => [-683 + 0.988 * x - 0.157 * y, 140 + 0.157 * x + 0.988 * y];
  const pavilion = (): Geo[] => [
    box(7.4, 0.3, 7.4, 0, 0.1, 0, '#a7a297'), ...crown(9.2, 3.5, 2, '#b0492e'), ...crown(4.4, 5.3, 1.6, '#b0492e'), box(2.4, 0.9, 2.4, 0, 5.1, 0, RED), piece(new THREE.SphereGeometry(0.25, 10, 8).translate(0, 7, 0), { color: GOLD, shine: 0.7 }),
    ...[[-3, -3], [3, -3], [-3, 3], [3, 3]].flatMap(([x, z]) => [drum(0.2, 0.18, 3.5, x, 1.85, z, RED, 10, 0.3)]), ...[-3, 3].flatMap((x) => [box(0.12, 0.35, 6, x, 3.3, 0, JADE), box(6, 0.35, 0.12, 0, 3.3, x, JADE)]),
  ];
  group.add(put(pavilion(), spot(-14, 18), along), put(pavilion(), spot(13, -20), along));
  const table = (): Geo[] => [drum(0.12, 0.12, 0.7, 0, 0.4, 0, '#8f8b82', 8), box(0.95, 0.08, 0.95, 0, 0.78, 0, '#c9c4b6'), ...Array.from({ length: 8 }, (_, i) => box(0.09, 0.012, 0.09, -0.32 + (i % 4) * 0.21, 0.83, -0.2 + Math.floor(i / 4) * 0.36, '#7a1712')), ...[0, 1, 2, 3].map((k) => drum(0.2, 0.2, 0.46, Math.cos((k * PI) / 2) * 0.95, 0.28, Math.sin((k * PI) / 2) * 0.95, '#a09a8c', 12))];
  for (let i = 0; i < 6; i++) group.add(put(table(), spot(-6 + (i % 3) * 5, 2 + Math.floor(i / 3) * 5.4), along));
  const bronze = '#4a3f30';
  group.add(put([box(1.6, 1.3, 1.6, 0, 0.65, 0, '#b3aea2'), piece(new THREE.CylinderGeometry(0.22, 0.52, 1.9, 12).translate(0, 2.2, 0), { color: bronze, shine: 0.45 }), piece(new THREE.CapsuleGeometry(0.21, 0.5, 4, 10).translate(0, 3.25, 0), { color: bronze, shine: 0.45 }), piece(new THREE.SphereGeometry(0.17, 12, 10).translate(0, 3.85, 0), { color: bronze, shine: 0.45 }), piece(new THREE.CapsuleGeometry(0.06, 0.95, 4, 8).rotateZ(0.42).translate(-0.3, 3.95, 0.05), { color: bronze, shine: 0.45 }), piece(new THREE.CapsuleGeometry(0.06, 0.6, 4, 8).rotateZ(-0.5).translate(0.02, 3.8, 0.12), { color: bronze, shine: 0.45 }), piece(new THREE.ConeGeometry(0.13, 0.5, 8).translate(-0.52, 4.62, 0.05), { color: GOLD, shine: 0.6, glow: '#ffb45a' })], spot(2, 26), along));
  // The Stevenson monument: a bronze galleon under full sail.
  group.add(put([box(1.5, 2.2, 0.9, 0, 1.1, 0, '#c1bcae'), ...pillar(0.5, 0.1, 0, 2.2, 0, '#c1bcae'), piece(new THREE.CapsuleGeometry(0.2, 0.9, 4, 10).rotateZ(PI / 2).scale(1, 0.8, 0.7).translate(0, 2.8, 0), { color: '#5d7f6d', shine: 0.5 }), ...[-0.35, 0, 0.35].map((x) => box(0.26, 0.7 + (x ? 0 : 0.2), 0.05, x, 3.4, 0, '#6d917e', 0.5))], spot(-19, -6), along));
  return { object: group };
}

const SF = 'San Francisco';
export const CHINATOWN: Sight[] = [
  { city: SF, from: HOME, at: [-810, 50], size: 420, make: streets },
  { city: SF, from: HOME, at: [-750, -125], size: 40, make: bazaars },
  { city: SF, from: HOME, at: [-728, -90], size: 40, make: oldSaintMarys },
  { city: SF, from: HOME, at: [-772, 163], size: 12, make: exchange },
  { city: SF, from: HOME, at: [-683, 140], size: 45, make: portsmouth },
];
