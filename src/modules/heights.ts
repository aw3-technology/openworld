import * as THREE from 'three';
import type { Building, Point } from '../geo/types.ts';
import { piece } from '../scene/shapes.ts';
import { blocksOf, frontsOn, inBlocks, lanesOf } from './fronts.ts';
import { beside, flight } from './hilltops.ts';
import { box, cornice, drum, type Geo, type Made, type Tools } from './landmarks.ts';
import type { Sight } from './sights.ts';
import { arch, area, balusters, buildingOf, chance, every, mass, middle, pane, pillar, sides } from './walls.ts';

/** The high ground: Pacific Heights and Sea Cliff's grand houses, the Lyon Street Steps, Twin Peaks and Diamond Heights. */
const PI = Math.PI;
const SF = 'San Francisco';
const MARINA: [number, number] = [37.7963, -122.4339];
const WEST: [number, number] = [37.781, -122.4988];
const PEAKS: [number, number] = [37.7477, -122.451];

interface House { wall: string; trim: string; roof: string; /** Tiled and round-arched, or slate and square. */ south?: boolean; columns?: boolean; brick?: boolean }
const CITY: House[] = [
  { wall: '#e6dfd0', trim: '#f6f2e8', roof: '#6a6f72', columns: true }, { wall: '#96503c', trim: '#f0ebdf', roof: '#555b5f', brick: true, columns: true }, { wall: '#d9cdb4', trim: '#f3ecdb', roof: '#a35a3f', south: true },
  { wall: '#8a5a48', trim: '#efe6d4', roof: '#4f5558', brick: true }, { wall: '#c9c6bb', trim: '#f2f0e8', roof: '#5d6468', columns: true }, { wall: '#7b6a55', trim: '#e9dfca', roof: '#4d4a45' }, { wall: '#efe8da', trim: '#ffffff', roof: '#7a5a4a', south: true },
];
const SHORE: House[] = [
  { wall: '#f1e6d2', trim: '#ffffff', roof: '#b3603f', south: true }, { wall: '#e9cfae', trim: '#f8efdd', roof: '#a9573b', south: true }, { wall: '#f3eee2', trim: '#fffdf6', roof: '#b86a48', south: true }, { wall: '#d9b99a', trim: '#f5ead6', roof: '#9c5236', south: true },
  { wall: '#dcd9cf', trim: '#f7f5ee', roof: '#5f666a', columns: true }, { wall: '#ead9c6', trim: '#ffffff', roof: '#a9573b', south: true },
];

/** Dresses the biggest houses along these streets: hipped roofs, tall windows, and a grand door on the street side. */
function* mansions({ features, site, stone }: Tools, streets: Record<string, number>, patch: [number, number, number, number], styles: House[], most: number, skip: string[] = []): Generator<void, THREE.Object3D & { ids: string[] }> {
  const inside = (b: Building) => b.rings[0].some((p) => p[0] > patch[0] && p[0] < patch[2] && p[1] > patch[1] && p[1] < patch[3]);
  const doors = new Map<string, { at: Point; out: Point; length: number }>();
  for (const f of frontsOn(features, streets, patch, 5)) if (!doors.has(f.building.id) || doors.get(f.building.id)!.length < f.length) doors.set(f.building.id, { at: f.at, out: f.out, length: f.length });
  const chosen = features.buildings
    .filter((b) => b.base === 0 && b.height > 5.5 && b.height < 19 && !b.name && doors.has(b.id) && inside(b) && Math.abs(area(b.rings[0])) > 165 && Math.abs(area(b.rings[0])) < 1300 && !skip.includes(b.id))
    .sort((a, b) => Math.abs(area(b.rings[0])) - Math.abs(area(a.rings[0])))
    .slice(0, most);
  const pieces: { at: Point; geos: Geo[] }[] = [];
  const inLane = lanesOf(features);
  for (const b of chosen) {
    const ring = b.rings[0];
    const mid = middle(ring);
    const base = site.ground(...mid);
    const seed = Number(b.id.replace(/\D/g, '').slice(-5));
    const s = styles[Math.floor(chance(seed) * styles.length)];
    const top = (b.ground ?? base) + b.height - base;
    const door = doors.get(b.id)!;
    const eaves = top - 1.7;
    const g: Geo[] = [mass(b.rings, mid, -9, eaves, s.wall), mass(b.rings, mid, eaves, eaves + 0.3, s.trim, 0.5), mass(b.rings, mid, eaves + 0.3, top - 0.1, s.roof, -1.9)];
    g.push(...sides(ring, mid, (len, i, at) => {
      const low = site.ground(...at) - base;
      const w: Geo[] = [piece(new THREE.BoxGeometry(len + 0.7, 0.16, 2.7).rotateX(0.6).translate(0, eaves + 0.98, -0.62), { color: s.roof }), box(len, 0.5, 0.14, 0, low + 0.2, 0.05, '#a7a196'), box(len, 0.18, 0.16, 0, low + 4, 0.05, s.trim)];
      if (len < 2) return w;
      const floors = Math.max(1, Math.floor((eaves - low - 0.6) / 3.3));
      const street = Math.hypot(at[0] - door.at[0], at[1] - door.at[1]) < 0.2;
      for (const x of every(len, 3.1, 0.7)) for (let f = 0; f < floors; f++) {
        if (street && f === 0 && Math.abs(x) < 2.2) continue;
        const y = low + 1.2 + f * 3.3;
        if (y + 2 > eaves) continue;
        if (s.south && f === 0) w.push(...arch(1.4, 2.4, x, y - 0.2, 0.02, '#2c3840', s.trim, chance(seed + i * 5 + x) > 0.45 ? '#8a6632' : undefined));
        else w.push(...pane(1.15, 1.9, x, y, 0, s.trim, seed + i * 7 + f * 3 + x));
      }
      if (street) {
        // A porch needs room for its steps before the road.
        const { out } = doors.get(b.id)!;
        const columns = s.columns && ![-2.8, 0, 2.8].some((x) => [1.6, 3.4].some((off) => inLane(at[0] + out[0] * off - out[1] * x, at[1] + out[1] * off + out[0] * x)));
        if (columns) {
          // A columned porch with a balcony over it.
          const wide = Math.min(len - 0.6, 5.4);
          for (const x of [-wide / 2 + 0.3, -1.3, 1.3, wide / 2 - 0.3]) w.push(...pillar(3.5, 0.2, x, low + 0.35, 1.7, s.trim, 10));
          w.push(box(wide + 0.3, 0.35, 2.3, 0, low + 4, 1, s.trim), ...balusters(wide, low + 4.15, 2, s.trim));
        } else w.push(box(2.9, 3.7, 0.4, 0, low + 1.9, 0.15, s.trim));
        w.push(...arch(1.5, 2.8, 0, low + 0.4, columns ? 0.06 : 0.37, ['#4a2d1e', '#23382f', '#5a1f24', '#1f2f45'][seed % 4], s.trim), ...[0, 1, 2].map((k) => box(3 - k * 0.3, 0.15, 0.4, 0, low + 0.08 + k * 0.13, (columns ? 2.9 : 1.2) - k * 0.32, '#b9b3a5')));
        for (const x of [-1.15, 1.15]) w.push(piece(new THREE.SphereGeometry(0.12, 8, 6).translate(x, low + 2.7, 0.45), { color: '#fff1d0', glow: '#ffd890' }));
        for (const x of [-len / 2 + 1, len / 2 - 1]) if (len > 9) w.push(piece(new THREE.ConeGeometry(0.5, 2.3, 9).translate(x, low + 1.2, 1), { color: '#38562f' }));
      }
      return w;
    }));
    // Chimneys.
    for (let k = 0; k < 2; k++) g.push(box(1.1, 2.6, 0.75, (ring[k * 2 % ring.length][0] - mid[0]) * 0.5, top + 0.6, (mid[1] - ring[k * 2 % ring.length][1]) * 0.5, s.brick ? s.wall : '#9a5a44'));
    pieces.push({ at: mid, geos: g.map((q) => q.translate(mid[0], base, -mid[1])) });
    yield;
  }
  return Object.assign(yield* blocksOf(pieces, stone), { ids: chosen.map((b) => b.id) });
}

/** The flights of the Lyon Street Steps, from Broadway down to Green Street. */
const LYON: [Point, Point][] = [[[-1106.5, -374], [-1110, -346]], [[-1110, -346], [-1114, -311.5]], [[-1116, -295], [-1117, -289]], [[-1119, -271], [-1123.6, -236]]];
const BESIDE_LYON = LYON.flatMap(([a, b]) => [0, 0.2, 0.4, 0.6, 0.8, 1].map((t): [number, number, number] => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, 6]));

/** Pacific Heights: the mansions of Broadway and Jackson, the Spreckels Mansion, and the Lyon Street Steps down to the Marina. */
function* pacificHeights(t: Tools): Generator<void, Made> {
  const { put, features, site } = t;
  const group = new THREE.Group();
  const spreckels = 'way/257004417';
  const houses = yield* mansions(t, { Broadway: 24, 'Vallejo Street': 22, 'Pacific Avenue': 22, 'Jackson Street': 22, 'Washington Street': 22, 'Green Street': 22 }, [-1130, -560, 760, -90], CITY, 120, [spreckels]);
  group.add(houses);
  const instead = [...houses.ids];
  const own = buildingOf(features, spreckels);
  if (own) {
    // White Utah limestone, a giant colonnade and an iron balcony, facing Lafayette Park.
    const ring = own.rings[0];
    const mid = middle(ring);
    const base = site.ground(...mid);
    const [white, pale] = ['#eae6da', '#f7f4ec'];
    const g: Geo[] = [mass([ring], mid, -9, 14.4, white), mass([ring], mid, 14.4, 15, pale, 0.5)];
    g.push(...sides(ring, mid, (len, i, at, out) => {
      const low = site.ground(...at) - base;
      const w: Geo[] = [...cornice(len, 13.2, 0.25, pale, 1), ...balusters(len, 15, 0.1, pale), box(len, 0.3, 0.4, 0, low + 4.6, 0.12, pale)];
      const south = out[1] < -0.9 && len > 20;
      if (len > 2) for (const x of every(len, 3.7, 0.8)) {
        w.push(...arch(1.8, 3.4, x, low + 0.7, 0.04, '#2c3840', pale, chance(i * 3 + x) > 0.4 ? '#a07a40' : undefined), ...arch(1.6, 3.7, x, low + 5.4, 0.04, '#2c3840', pale, chance(i * 5 + x) > 0.4 ? '#a07a40' : undefined), ...pane(1.3, 1.7, x, low + 10.2, 0, pale, i * 9 + x));
        if (south) w.push(...[-0.62, 0.62].flatMap((d) => pillar(8.2, 0.27, x + 1.85 + d * 0.5, low + 4.8, 0.7, pale, 12)), box(2.2, 0.08, 0.9, x, low + 5.2, 0.5, '#2a2f2c'), ...every(2.2, 0.2, 0).map((q) => box(0.03, 0.8, 0.03, x + q, low + 5.6, 0.95, '#2a2f2c')));
      }
      return w;
    }));
    group.add(put(g, mid, [1, 0]));
    instead.push(spreckels);
  }
  // The steps, in long flights between clipped hedges and flower beds. A street crosses below the round bed.
  const steps: Geo[] = [];
  const blooms = ['#d2566a', '#f0e6d2', '#8a5ab0', '#e8a53a'];
  LYON.forEach(([a, b], f) => {
    steps.push(...flight(site, a, b, 5.2));
    const { length, lay } = beside(site, a, b);
    for (let d = 0.75, k = f * 100; d < length; d += 1.5, k++) for (const s of [-1, 1]) {
      steps.push(lay(box(1.54, 1.25, 1.1, 0, 0, 0, k % 2 ? '#3d5f34' : '#40633a'), d, s * 3.3, 0.5, 1.5), lay(box(1.54, 0.45, 1.5, 0, 0, 0, '#5d7a3f'), d, s * 4.7, 0.2, 1.5));
      for (let j = 0; j < 4; j++) steps.push(lay(piece(new THREE.IcosahedronGeometry(0.2, 0), { color: blooms[Math.floor(chance(k * 7 + j + s) * 4)] }), d - 0.55 + j * 0.37, s * (4.35 + chance(k * 3 + j) * 0.7), 0.5));
    }
    // Urns where each flight begins and ends.
    for (const d of length > 12 ? [0.5, length - 0.5] : [0.5]) for (const s of [-1, 1]) steps.push(
      lay(box(0.9, 1.7, 0.9, 0, 0, 0, '#d9d3c4'), d, s * 3.2, 0.7), lay(piece(new THREE.CylinderGeometry(0.5, 0.22, 0.7, 12), { color: '#e6e1d4' }), d, s * 3.2, 1.9), lay(piece(new THREE.IcosahedronGeometry(0.46, 1), { color: '#4d7a3a' }), d, s * 3.2, 2.4));
  });
  for (let i = 0; i < 150; i++) {
    const [t, q] = [i * 2.4, Math.sqrt(i / 150) * 4.6];
    const [e, n] = [-1115 + Math.cos(t) * q, -303.5 + Math.sin(t) * q];
    const rim = q > 4;
    steps.push(piece(new THREE.IcosahedronGeometry(rim ? 0.5 : 0.3, rim ? 1 : 0).translate(e, site.ground(e, n) + (rim ? 0.4 : 0.3), -n), { color: rim ? '#3d5f34' : i % 3 ? blooms[Math.floor(q * 1.1) % 4] : '#5d7a3f' }));
  }
  group.add(yield* blocksOf([{ at: [-1112, -300], geos: steps }], t.stone));
  return { object: group, instead };
}

/** Sea Cliff: tiled villas above China Beach, and the stone gateposts at the edge of the quarter. */
function* seaCliff(t: Tools): Generator<void, Made> {
  const group = new THREE.Group();
  const reach = 26;
  const houses = yield* mansions(t, Object.fromEntries(['Sea Cliff Avenue', 'Seacliff Avenue', 'El Camino del Mar', 'El Camino Del Mar', 'Scenic Way', 'McLaren Avenue', 'Lake Street', '25th Avenue', '26th Avenue', '27th Avenue', '28th Avenue', '29th Avenue', '30th Avenue', '32nd Avenue'].map((n) => [n, reach])), [560, 560, 1120, 930], SHORE, 85);
  group.add(houses);
  return { object: group, instead: houses.ids };
}

/** Twin Peaks: timber stairs up both summits, and the lookout at Christmas Tree Point. */
function twinPeaks({ put, site, stone }: Tools): Made {
  const group = new THREE.Group();
  const geos: Geo[] = [];
  // Follow the steepest way up from each side to the very top.
  const summit = (from: Point): Point => {
    let p = from;
    for (let i = 0; i < 80; i++) {
      let best = p;
      for (let a = 0; a < 12; a++) {
        const q: Point = [p[0] + Math.cos((a / 12) * PI * 2) * 4, p[1] + Math.sin((a / 12) * PI * 2) * 4];
        if (site.ground(...q) > site.ground(...best)) best = q;
      }
      if (best === p) break;
      p = best;
    }
    return p;
  };
  for (const start of [[329, 749], [293, 450]] as Point[]) {
    const top = summit(start);
    for (const s of [1, -1]) {
      const len = 96;
      for (let d = 1.6; d < len; d += 0.62) {
        const [e, n] = [top[0] + Math.sin(d * 0.045) * 5, top[1] + s * d];
        geos.push(box(1.9, 0.2, 0.2, 0, 0, 0, '#7a5f42').translate(e, site.ground(e, n) + 0.08, -n), box(1.8, 0.1, 0.5, 0, 0, 0, '#a08d6c').translate(e, site.ground(e, n) + 0.05, -n - s * 0.3));
      }
      for (let d = 4; d < len; d += 5) for (const side of [-1.15, 1.15]) {
        const [e, n] = [top[0] + Math.sin(d * 0.045) * 5 + side, top[1] + s * d];
        geos.push(box(0.12, 1, 0.12, 0, 0.5, 0, '#6b5238').translate(e, site.ground(e, n), -n));
      }
    }
    group.add(put([drum(1.5, 1.5, 0.16, 0, 0.06, 0, '#b3aea2', 24), drum(0.14, 0.14, 0.05, 0, 0.17, 0, '#b58a3a', 12, 0.7)], top, [1, 0]));
  }
  // The lookout: a stone wall along the north edge, with coin telescopes.
  const edge: Point = [392, 858];
  for (let i = -7; i <= 7; i++) {
    const a = PI / 2 + i * 0.055;
    const [e, n] = [edge[0] + Math.cos(a) * 46 - 6, edge[1] - 46 + Math.sin(a) * 46];
    geos.push(box(2.7, 1.5, 0.6, 0, 0.35, 0, i % 2 ? '#9a9182' : '#a59c8c').rotateY(a - PI / 2).translate(e, site.ground(e, n), -n), box(2.75, 0.14, 0.75, 0, 1.12, 0, '#beb6a6').rotateY(a - PI / 2).translate(e, site.ground(e, n), -n));
    if (i % 5 === 0) {
      const [x, y] = [e - Math.cos(a) * 1.3, n - Math.sin(a) * 1.3];
      geos.push(drum(0.16, 0.07, 1.25, 0, 0.62, 0, '#4d565a', 10, 0.5).translate(x, site.ground(x, y), -y), piece(new THREE.CylinderGeometry(0.17, 0.2, 0.62, 12).rotateX(PI / 2).translate(0, 1.45, 0), { color: '#8b9498', shine: 0.7 }).rotateY(a - PI / 2).translate(x, site.ground(x, y), -y));
    }
  }
  group.add(inBlocks([{ at: [320, 640], geos }], stone));
  return { object: group };
}

/** Diamond Heights: St Nicholas's gold dome, the redwood Safety Wall, and the red rocks and rope swing over Glen Canyon. */
function diamondHeights({ put, features, site, stone }: Tools): Made {
  const group = new THREE.Group();
  const church = buildingOf(features, 'way/272123813');
  if (church) {
    const mid = middle(church.rings[0]);
    const g: Geo[] = [box(15, 8, 15, 0, 9, 0, '#efe8d8'), ...cornice(15.4, 12.4, 7.4, '#fbf7ec', 0.8), drum(5.6, 5.6, 3.4, 0, 14.4, 0, '#efe8d8', 28), ...Array.from({ length: 12 }, (_, i) => piece(new THREE.PlaneGeometry(1, 2.2).translate(0, 14.4, 5.56).rotateY((i / 12) * PI * 2), { color: '#31404a', shine: 0.6, glow: '#c08a48' })), piece(new THREE.SphereGeometry(5.9, 32, 14, 0, PI * 2, 0, PI / 2).scale(1, 1.05, 1).translate(0, 16, 0), { color: '#d2a437', shine: 0.75 }), box(0.2, 2.6, 0.2, 0, 23.3, 0, '#d8b04a', 0.7), box(1.4, 0.2, 0.2, 0, 23.7, 0, '#d8b04a', 0.7), box(0.9, 0.2, 0.2, 0, 23, 0, '#d8b04a', 0.7)];
    group.add(put(g, mid, [0.997, -0.076]));
  }
  // The Safety Wall of 1968: weathered redwood beams stacked like a great open puzzle.
  const wood = ['#6b4630', '#7a5238', '#5d3d2a'];
  const wall: Geo[] = [];
  for (let k = 0; k < 15; k++) wall.push(box(0.55, 2.4 + chance(k) * 2.2, 0.55, (k % 8) * 1.7 - 6, 1.4 + chance(k) * 0.8, k < 8 ? 0 : 1.6, wood[k % 3]).rotateZ((chance(k + 9) - 0.5) * 0.16));
  for (let k = 0; k < 9; k++) wall.push(box(5 + chance(k + 3) * 5, 0.5, 0.5, chance(k + 5) * 7 - 3.5, 0.8 + (k % 5) * 0.75, 0.3 + (k % 3) * 0.6, wood[(k + 1) % 3]).rotateY((chance(k + 7) - 0.5) * 0.25));
  group.add(put(wall, [1376, -700], [0.2, 0.98]));
  // Red chert breaking through the grass.
  const rocks: Geo[] = [];
  for (const [e, n, big] of [[776, -799, 4.6], [742, -741, 3.8], [798, -690, 3.2], [720, -860, 4.2], [812, -912, 3.4], [760, -640, 2.8]]) for (let i = 0; i < 11; i++) {
    const [x, y] = [e + (chance(e + i) - 0.5) * big * 4, n + (chance(n + i * 3) - 0.5) * big * 4];
    const r = big * (0.35 + chance(i * 5 + e) * 0.65);
    rocks.push(piece(new THREE.DodecahedronGeometry(r).scale(1.2, 0.85 + chance(i) * 0.6, 0.9).rotateZ(0.35).rotateY(i * 1.3).translate(x, site.ground(x, y) + r * 0.2, -y), { color: ['#8d5a45', '#7c4f3f', '#9c6a50', '#6f4a3e'][i % 4] }));
  }
  group.add(inBlocks([{ at: [765, -780], geos: rocks }], stone));
  return { object: group, of: church ? [church.id] : [] };
}

export const HEIGHTS: Sight[] = [
  { city: SF, from: MARINA, at: [-190, -320], size: 960, clear: [...BESIDE_LYON, [-1115, -303.5, 6]], bare: [...BESIDE_LYON, [-1115, -303.5, 5]], make: pacificHeights },
  { city: SF, from: WEST, at: [840, 750], size: 300, make: seaCliff },
  { city: SF, from: PEAKS, at: [320, 640], size: 260, clear: [[329, 749, 130], [293, 450, 150], [310, 600, 130], [392, 860, 80]], make: twinPeaks },
  { city: SF, from: PEAKS, at: [1050, -560], size: 420, clear: [[931, -311, 24], [765, -780, 55], [1376, -700, 12]], make: diamondHeights },
];
