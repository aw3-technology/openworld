import * as THREE from 'three';
import type { Point } from '../geo/types.ts';
import { piece } from '../scene/shapes.ts';
import { type Board, Boards, type Front, blocksOf, frontsOn, inBlocks, onWall } from './fronts.ts';
import { box, cornice, drum, type Geo, gable, letters, type Made, type Tools } from './landmarks.ts';
import type { Sight } from './sights.ts';
import { chance, every, middle, pane } from './walls.ts';

/** Neighbourhood main streets: Haight and Ashbury, and Divisadero through NoPa. */
const PI = Math.PI;
const SF = 'San Francisco';
const PARK: [number, number] = [37.7729, -122.4612];
const CIVIC: [number, number] = [37.7747, -122.4282];

export interface Street { boards: Board[]; walls: [body: string, trim: string, accent: string][]; streets: Record<string, number>; patch: [number, number, number, number] }

/** Victorian shopfronts: bay windows with painted panels and bracketed cornices over bright shops. */
export function* row({ features, site, stone }: Tools, street: Street, skip: (f: Front) => boolean = () => false): Generator<void, { group: THREE.Group; fronts: Front[] }> {
  const group = new THREE.Group();
  const boards = new Boards(street.boards);
  const pieces: { at: Point; geos: Geo[] }[] = [];
  const fronts = frontsOn(features, street.streets, street.patch, 4.5);
  for (const f of fronts) {
    if (skip(f)) continue;
    const { length, seed, at, out } = f;
    const up = site.ground(at[0] + out[0], at[1] + out[1]);
    const top = (f.building.ground ?? site.ground(...middle(f.building.rings[0]))) + f.building.height - up;
    if (top < 3.6) continue;
    const [body, trim, accent] = street.walls[Math.floor(chance(seed) * street.walls.length)];
    const g: Geo[] = [];
    const place = (x: number, y: number, z: number, turn = 0) => (q: Geo) => onWall([q.rotateY(turn).translate(x, y, z)], f, up)[0];
    // The shop: a tiled foot, tall glass, a transom and a door set back.
    const bays = every(length, 3.6, 0.4);
    const gap = bays.length > 1 ? bays[1] - bays[0] : length - 0.8;
    bays.forEach((x, k) => {
      const door = (k + seed) % 3 === 0;
      const w = gap - 0.36;
      g.push(piece(new THREE.PlaneGeometry(w, door ? 2.6 : 1.95).translate(x, door ? 1.35 : 1.7, 0.08), { color: '#39454a', shine: 0.75, glow: '#d59a4e' }), box(w, 0.5, 0.08, x, 3, 0.08, '#56646a', 0.6, '#a0773e'), box(w, 0.1, 0.16, x, 2.7, 0.1, trim));
      if (door) g.push(box(0.1, 2.6, 0.14, x - 0.55, 1.35, 0.1, trim), box(0.1, 2.6, 0.14, x + 0.55, 1.35, 0.1, trim));
      else g.push(box(w, 0.7, 0.16, x, 0.35, 0.08, accent), ...[0, 1, 2, 3].map((j) => box(0.3, 0.3 + chance(seed + k * 9 + j) * 0.6, 0.16, x - w / 2 + (w * (j + 0.5)) / 4, 1, 0.14, ['#b04a7a', '#e0a52a', '#3f8fae', '#6fa04a', '#d2653a'][(seed + j + k) % 5])));
    });
    for (const x of [...bays.map((b) => b - gap / 2), (bays.at(-1) ?? 0) + gap / 2]) g.push(box(0.32, 3.5, 0.24, x, 1.75, 0.12, trim));
    g.push(box(length, 0.9, 0.22, 0, 3.85, 0.1, body), box(length + 0.1, 0.16, 0.42, 0, 4.36, 0.2, trim));
    const k = seed % street.boards.length;
    const wide = Math.min(length - 0.6, 5.2);
    boards.hang(k, wide, Math.min(0.8, wide * 0.24), place(0, 3.85, 0.23));
    if (chance(seed + 5) > 0.5) {
      const n = Math.max(3, Math.round(length / 0.65));
      for (let j = 0; j < n; j++) g.push(piece(new THREE.BoxGeometry(length / n, 0.05, 1.35).rotateX(0.42).translate(-length / 2 + (length * (j + 0.5)) / n, 3.05, 0.75), { color: j % 2 ? '#f3efe4' : accent }));
    }
    if (chance(seed + 8) > 0.6) for (const s of [-1, 1]) boards.hang(k, 1.5, 0.45, place(length / 2 - 0.5 + s * 0.04, 4.9, 1, (s * PI) / 2));
    // Slanted bays upstairs, with a panel under each window and brackets under the roof.
    const floors = Math.max(0, Math.floor((top - 4.8) / 3.3));
    if (floors) {
      const wings = length > 5.4 ? every(length, 5, 0.4) : [0];
      const h = floors * 3.3;
      for (const x of wings) {
        g.push(box(1.9, h, 1, x, 4.5 + h / 2, 0.5, body));
        for (const s of [-1, 1]) g.push(piece(new THREE.BoxGeometry(1.42, h, 0.16).rotateY(s * PI / 4).translate(x + s * 1.42, 4.5 + h / 2, 0.5), { color: body }));
        for (let n = 0; n < floors; n++) {
          const y = 5.3 + n * 3.3;
          g.push(...pane(1.35, 1.75, x, y, 1.01, trim, seed + n * 7 + x), box(1.5, 0.55, 0.1, x, y - 0.5, 1.02, accent), box(3.4, 0.14, 0.24, x, y + 2.15, 0.92, trim));
          for (const s of [-1, 1]) g.push(...pane(0.85, 1.75, 0, 0, 0.09, trim, seed + n * 11 + s + x).map((q) => q.rotateY((s * PI) / 4).translate(x + s * 1.42, y, 0.5)));
        }
      }
    }
    g.push(...cornice(length + 0.1, top - 0.5, 0.35, trim, 0.9));
    for (const x of every(length, 0.9, 0.2)) g.push(box(0.16, 0.46, 0.5, x, top - 0.75, 0.3, accent));
    if (floors && chance(seed + 13) > 0.62) g.push(gable(0.3, Math.min(length, 4.6), 1.9, top + 0.3, body).rotateY(PI / 2).translate(0, 0, 0.3), piece(new THREE.CircleGeometry(0.42, 14).translate(0, top + 0.95, 0.48), { color: accent }));
    pieces.push({ at, geos: onWall(g, f, up) });
    yield;
  }
  group.add(yield* blocksOf(pieces, stone));
  const signs = boards.mesh(site.night);
  if (signs) group.add(signs);
  return { group, fronts };
}

const round = 'Cooper Black, "Bookman Old Style", Georgia, serif';
const sans = '"Avenir Next", "Helvetica Neue", Arial, sans-serif';

/** Haight Street: tie-dye and thrift, a clock that always says 4:20, and the famous legs out of a window. */
function* haight(t: Tools): Generator<void, Made> {
  const { put, site, stone } = t;
  const { group, fronts } = yield* row(t, {
    streets: { 'Haight Street': 15 }, patch: [560, -460, 1440, -270],
    walls: [['#6b4a9a', '#f4e7b8', '#e0a52a'], ['#2f8f83', '#f3efe2', '#c23a6a'], ['#d2653a', '#f8ecc9', '#3a5fa8'], ['#e3b83f', '#6b2f7a', '#c23a4a'], ['#c25a8a', '#f7f0e0', '#2f7f7a'], ['#4a7fae', '#f5efdf', '#d2553f'], ['#8fae6a', '#f5f0dd', '#7a3f6a'], ['#efe6d2', '#8a3f3a', '#4a6f8a']],
    boards: [
      { text: 'Tie-Dye & Beads', color: '#ffe06a', back: '#6b2f8a', font: round }, { text: 'Vintage', color: '#fff3d0', back: '#b3392e', font: round }, { text: 'Records', color: '#1c1c1c', back: '#f0a52a', font: round }, { text: 'Thrift', color: '#fdf4dc', back: '#2f7f7a', font: round },
      { text: 'Incense', color: '#f7d8ff', back: '#3a2a5e', font: round }, { text: 'Books', color: '#f7efd8', back: '#234a35', font: round }, { text: 'Café', color: '#fff0d8', back: '#6a4028', font: round }, { text: 'Posters', color: '#ff7ac0', back: '#1f2f6a', font: round },
      { text: 'Burritos', color: '#fff2b8', back: '#a33a1c', font: round }, { text: 'Skates', color: '#e9ff7a', back: '#1c1c1c', font: round }, { text: 'Pizza', color: '#ffffff', back: '#b0231f', font: round }, { text: 'Costumes', color: '#ffe9f4', back: '#b03a7a', font: round },
    ],
  });
  // The corner of Haight and Ashbury, on the north-east side.
  const cross: Point = [1255, -320];
  const along: Point = [0.988, 0.155];
  const from = (x: number, y: number): Point => [cross[0] + along[0] * x - along[1] * y, cross[1] + along[1] * x + along[0] * y];
  const post = from(6.4, 6.4);
  group.add(put([drum(0.06, 0.05, 4.4, 0, 2.2, 0, '#5d666b', 8, 0.5), box(1.3, 0.3, 0.05, 0.1, 4, 0, '#f6f6f2'), box(0.05, 0.3, 1.3, 0, 4.36, 0.1, '#f6f6f2')], post, along));
  const up = site.ground(...post);
  for (const [text, high, turn] of [['HAIGHT', 4, 0], ['HAIGHT', 4, PI], ['ASHBURY', 4.36, PI / 2], ['ASHBURY', 4.36, -PI / 2]] as const) {
    const m = letters(text, 1.05, 0.2, site.night, '#1c1f22', '#4a4f55');
    const arm = new THREE.Group();
    m.position.set(0, 0, 0.04);
    arm.add(m);
    arm.rotation.y = Math.atan2(along[1], along[0]) + turn;
    arm.position.set(post[0], up + high, -post[1]);
    group.add(arm);
  }
  // The clock, on the nearest wall that faces Haight Street.
  const nearest = (p: Point, out?: number) => fronts.filter((f) => out === undefined || f.out[1] * out > 0.5).sort((a, b) => Math.hypot(a.at[0] - p[0], a.at[1] - p[1]) - Math.hypot(b.at[0] - p[0], b.at[1] - p[1]))[0];
  const corner = nearest(from(10, 9));
  if (corner) {
    const hand = (l: number, a: number, w: number) => piece(new THREE.BoxGeometry(w, l, 0.04).translate(0, l / 2, 0.16).rotateZ(-a), { color: '#1c1f22' });
    // Twenty past four.
    const clock = [drum(0.85, 0.85, 0.24, 0, 0, 0, '#3a2a5e', 28).rotateX(PI / 2), piece(new THREE.CircleGeometry(0.72, 28).translate(0, 0, 0.13), { color: '#f8f1da', glow: '#ffe6ae' }), ...Array.from({ length: 12 }, (_, i) => piece(new THREE.BoxGeometry(0.06, 0.14, 0.03).translate(0, 0.62, 0.14).rotateZ((i / 12) * PI * 2), { color: '#1c1f22' })), hand(0.36, ((4 + 20 / 60) / 12) * PI * 2, 0.08), hand(0.56, (20 / 60) * PI * 2, 0.05)];
    group.add(mounted(clock.map((q) => q.translate(0, 7.4, 1.4)), corner, site, stone));
  }
  const shop = nearest([1335, -298], -1);
  if (shop) {
    // Two giant legs in fishnets and red heels, kicking out over the pavement.
    const legs: Geo[] = [];
    for (const s of [-1, 1]) {
      const bone = new THREE.CatmullRomCurve3([new THREE.Vector3(s * 0.55, 6.6, 0.1), new THREE.Vector3(s * 0.7, 6.5, 1.3), new THREE.Vector3(s * 0.75, 5.7, 2.2), new THREE.Vector3(s * 0.8, 4.9, 2.7)]);
      legs.push(piece(new THREE.TubeGeometry(bone, 20, 0.3, 12), { color: '#e2b08e' }), ...Array.from({ length: 13 }, (_, i) => {
        const p = bone.getPoint((i + 0.5) / 13);
        const d = bone.getTangent((i + 0.5) / 13);
        return piece(new THREE.TorusGeometry(0.31, 0.022, 4, 14).applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 0, 1), d)).translate(p.x, p.y, p.z), { color: '#1c1c1c' });
      }), piece(new THREE.SphereGeometry(0.3, 12, 10).scale(0.8, 0.7, 1.9).rotateX(0.5).translate(s * 0.8, 4.65, 3.05), { color: '#c21f2e', shine: 0.7 }), piece(new THREE.CylinderGeometry(0.1, 0.04, 0.6, 8).translate(s * 0.8, 4.5, 2.62), { color: '#c21f2e', shine: 0.7 }));
    }
    group.add(mounted(legs, shop, site, stone));
  }
  // Murals: rainbows, suns and flowers on blank walls down the side streets.
  frontsOn(t.features, { 'Ashbury Street': 14, 'Clayton Street': 14, 'Masonic Avenue': 15, 'Belvedere Street': 14, 'Cole Street': 14, 'Shrader Street': 14 }, [560, -400, 1440, -280], 9).slice(0, 7).forEach((f, k) => {
    const g: Geo[] = [box(f.length - 0.6, 3.6, 0.06, 0, 2.2, 0.03, ['#20386a', '#5a2f7a', '#1f5f6a'][k % 3])];
    ['#d23a3a', '#e8822a', '#f0c73a', '#4fa04a', '#3a7fc4', '#7a4ab0'].forEach((c, i) => g.push(piece(new THREE.RingGeometry(2.9 - i * 0.24, 3.14 - i * 0.24, 28, 1, 0, PI).translate(-f.length * 0.14, 0.5, 0.07 + i * 0.002), { color: c })));
    for (let i = 0; i < 5; i++) {
      const [x, y] = [-f.length / 2 + 1 + chance(k * 9 + i) * (f.length - 2), 1.2 + chance(k * 7 + i * 3) * 2.2];
      for (let p = 0; p < 6; p++) g.push(piece(new THREE.CircleGeometry(0.17, 8).translate(x + Math.cos(p * 1.047) * 0.24, y + Math.sin(p * 1.047) * 0.24, 0.09), { color: ['#ff8ac0', '#ffe06a', '#ff9a4a', '#b9e06a'][(i + k) % 4] }));
      g.push(piece(new THREE.CircleGeometry(0.13, 10).translate(x, y, 0.1), { color: '#fff6d0' }));
    }
    group.add(mounted(g, f, site, stone));
  });
  return { object: group };
}

/** Hangs painted pieces on one wall. */
function mounted(g: Geo[], f: Front, site: Tools['site'], material: THREE.Material): THREE.Object3D {
  return inBlocks([{ at: f.at, geos: onWall(g, f, site.ground(f.at[0] + f.out[0], f.at[1] + f.out[1])) }], material);
}

/** NoPa: Divisadero's cafés and grocers, the Independent's marquee, and the old Harding Theater. */
function* nopa(t: Tools): Generator<void, Made> {
  const { site, stone } = t;
  const named: Record<string, [string, string, string]> = { 'way/174076537': ['THE INDEPENDENT', '#ffffff', '#23282b'], 'way/220522604': ['HARDING', '#ffd36a', '#8d1f28'], 'way/261292748': ['nopa', '#f3e7cc', '#5a3a28'], 'way/261292750': ['Bi-Rite Market', '#ffffff', '#2f6a4a'] };
  const idOf = (f: Front) => f.building.id.split('#')[0];
  const { group, fronts } = yield* row(t, {
    streets: { 'Divisadero Street': 17 }, patch: [-930, -260, -770, 460],
    walls: [['#54707f', '#f1ece0', '#c98a3a'], ['#d8c9a8', '#4a3a30', '#8d3f33'], ['#7d8f78', '#f3efe2', '#3f4f45'], ['#b9674a', '#f3e6cf', '#3a4a52'], ['#3f4a52', '#d9c9a4', '#b5823a'], ['#e6e0d2', '#54605f', '#7a8f86'], ['#9fb0b8', '#ffffff', '#b04f3f']],
    boards: [
      { text: 'Coffee', color: '#f6efdf', back: '#4a3428', font: sans }, { text: 'Natural Wine', color: '#f7e4e0', back: '#6a2434', font: sans }, { text: 'Bakery', color: '#3a2c20', back: '#efdcb4', font: sans }, { text: 'Bicycles', color: '#ffffff', back: '#2f5f7a', font: sans },
      { text: 'Barbecue', color: '#ffe2b0', back: '#8d2f1c', font: sans }, { text: 'Flowers', color: '#fff0f4', back: '#4f7a4a', font: sans }, { text: 'Ice Cream', color: '#7a3a52', back: '#f8dfe4', font: sans }, { text: 'Hardware', color: '#ffffff', back: '#a3372c', font: sans },
      { text: 'Tacos', color: '#fff6d0', back: '#c2662a', font: sans }, { text: 'Books', color: '#f0ead8', back: '#2f3f5a', font: sans },
    ],
  }, (f) => idOf(f) in named);
  for (const f of fronts) {
    const own = named[idOf(f)];
    if (!own || f.length < 6) continue;
    const [text, color, back] = own;
    const up = site.ground(f.at[0] + f.out[0], f.at[1] + f.out[1]);
    const top = (f.building.ground ?? site.ground(...middle(f.building.rings[0]))) + f.building.height - up;
    const l = f.length;
    const g: Geo[] = [box(l, top, 0.2, 0, top / 2, 0.05, text === 'HARDING' ? '#cdbb98' : back === '#23282b' ? '#3f464a' : '#d9cfb8'), piece(new THREE.PlaneGeometry(l - 1.4, 2.7).translate(0, 1.6, 0.18), { color: '#39454a', shine: 0.75, glow: '#dba45a' }), ...every(l - 1.4, 1.7, 0).map((x) => box(0.09, 2.7, 0.1, x, 1.6, 0.2, back)), ...cornice(l, top - 0.6, 0.2, '#e9e2d0', 0.8), box(l * 0.8, 1.25, 0.2, 0, 4, 0.22, back)];
    if (text === 'HARDING' || text === 'THE INDEPENDENT') {
      // A marquee ringed with bulbs.
      g.push(box(Math.min(l - 0.6, 9), 1.3, 2.2, 0, 4, 1.3, back), box(Math.min(l - 0.8, 8.8), 0.06, 2, 0, 3.32, 1.3, '#fff0cc', 0, '#ffd890'), ...every(Math.min(l - 0.6, 9), 0.5, 0.1).flatMap((x) => [3.42, 4.6].map((y) => piece(new THREE.SphereGeometry(0.07, 6, 5).translate(x, y, 2.42), { color: '#fff3d0', glow: '#ffd070' }))));
      if (text === 'HARDING') g.push(box(0.5, 6.4, 1.7, 0, top - 0.6, 1.1, back), ...[-2.5, -1.25, 0, 1.25, 2.5].map((y) => piece(new THREE.SphereGeometry(0.1, 6, 5).translate(0, top - 0.6 + y, 2), { color: '#fff3d0', glow: '#ffd070' })), ...[-1, 1].map((s) => box(1.6, 5, 0.2, s * l * 0.3, top * 0.62, 0.14, '#a89572')));
    }
    group.add(mounted(g, f, site, stone));
    const m = letters(text, Math.min(l * 0.72, 7.4), text === 'nopa' ? 1 : 0.8, site.night, color, color);
    const z = text === 'HARDING' || text === 'THE INDEPENDENT' ? 2.44 : 0.35;
    m.position.set(f.at[0] + f.out[0] * z, up + 4, -f.at[1] - f.out[1] * z);
    m.rotation.y = Math.atan2(f.out[0], -f.out[1]);
    group.add(m);
  }
  return { object: group };
}

export const VILLAGES: Sight[] = [
  { city: SF, from: PARK, at: [1000, -340], size: 450, make: haight },
  { city: SF, from: CIVIC, at: [-850, 100], size: 370, make: nopa },
];
