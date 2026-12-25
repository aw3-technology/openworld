import * as THREE from 'three';
import type { Point } from '../geo/types.ts';
import { piece } from '../scene/shapes.ts';
import { inBlocks } from './fronts.ts';
import { box, drum, type Geo, gable, letters, type Made, type Tools } from './landmarks.ts';
import type { Sight } from './sights.ts';
import { arch, area, chance, middle, pillar, ringOf } from './walls.ts';

/** Golden Gate Park beyond its museums: the Botanical Garden, Blue Heron Lake, the carousel and the bison. */
const PI = Math.PI;
const SF = 'San Francisco';
const PARK: [number, number] = [37.7729, -122.4612];
const WEST: [number, number] = [37.781, -122.4988];

const within = ([x, y]: Point, r: Point[]) => r.reduce((on, a, i) => {
  const b = r[(i + 1) % r.length];
  return a[1] > y !== b[1] > y && x < ((b[0] - a[0]) * (y - a[1])) / (b[1] - a[1]) + a[0] ? !on : on;
}, false);
const blob = (r: number, x: number, y: number, z: number, color: string, flat = 1) => piece(new THREE.IcosahedronGeometry(r, 1).scale(1, flat, 1).translate(x, y, z), { color });

/** Lays pieces on the ground, one spot at a time. */
function scatter({ site, stone }: Tools) {
  const pieces: { at: Point; geos: Geo[] }[] = [];
  return {
    lay: (g: Geo[], at: Point, turn = 0, up = 0) => void pieces.push({ at, geos: g.map((q) => q.rotateY(turn).translate(at[0], site.ground(...at) + up, -at[1])) }),
    done: () => inBlocks(pieces, stone),
  };
}

/** The Botanical Garden: the gate, collections in bloom, the fountain, and a deck over the Moon Viewing pond. */
function* botanical(t: Tools): Generator<void, Made> {
  const { features, site } = t;
  const group = new THREE.Group();
  const { lay, done } = scatter(t);
  const lawns = features.areas.filter((a) => a.kind === 'green' && a.ring.length > 40 && Math.abs(area(a.ring)) > 900 && Math.abs(area(a.ring)) < 12000 && a.ring[0][0] > -1040 && a.ring[0][0] < -500 && a.ring[0][1] < -440 && a.ring[0][1] > -770);
  const water = features.areas.filter((a) => a.kind === 'water');
  const blooms = [['#e86f9c', '#f3b1c8', '#c23a6a'], ['#f2c230', '#f08a2a', '#fbe28a'], ['#8a5ad0', '#c6a6ee', '#5a3fa0'], ['#ffffff', '#f4efe0', '#f6d5dd'], ['#d8402f', '#f07a4a', '#a8281f']];
  let k = 0;
  // Each lawn is one collection: beds in one family of colours along its edge.
  for (const [n, lawn] of lawns.entries()) {
    const kind = n % 6;
    const mid: Point = [lawn.ring.reduce((s, p) => s + p[0], 0) / lawn.ring.length, lawn.ring.reduce((s, p) => s + p[1], 0) / lawn.ring.length];
    for (let i = 0; i < lawn.ring.length; i += 3) {
      yield;
      const p = lawn.ring[i];
      const pull = 0.12 + chance(i + n) * 0.16;
      const at: Point = [p[0] + (mid[0] - p[0]) * pull, p[1] + (mid[1] - p[1]) * pull];
      if (!within(at, lawn.ring) || water.some((w) => within(at, w.ring))) continue;
      const g: Geo[] = [];
      const seed = ++k * 7;
      if (kind === 0) {
        // Magnolias, flowering on bare wood.
        g.push(drum(0.17, 0.1, 2.8, 0, 1.4, 0, '#6d6257', 7));
        for (let j = 0; j < 7; j++) g.push(piece(new THREE.CylinderGeometry(0.03, 0.07, 2.4, 5).translate(0, 1.2, 0).rotateZ(0.7).rotateY(j * 0.9).translate(0, 2.3, 0), { color: '#6d6257' }));
        for (let j = 0; j < 26; j++) g.push(piece(new THREE.OctahedronGeometry(0.17 + chance(seed + j) * 0.1).scale(1, 1.4, 1).translate((chance(seed + j * 3) - 0.5) * 4, 3 + chance(seed + j * 5) * 2, (chance(seed + j * 7) - 0.5) * 4), { color: blooms[0][j % 3] }));
      } else if (kind === 1) {
        // Succulents: agaves, aloes in flower, barrel cactus.
        for (let j = 0; j < 5; j++) {
          const [x, z, r] = [(chance(seed + j) - 0.5) * 5, (chance(seed + j * 3) - 0.5) * 5, 0.5 + chance(seed + j * 5) * 0.6];
          for (let q = 0; q < 14; q++) g.push(piece(new THREE.ConeGeometry(0.1 * r * 1.6, 1.3 * r, 4).translate(0, 0.65 * r, 0).rotateZ(0.35 + (q % 3) * 0.35).rotateY(q * 2.4).translate(x, 0, z), { color: ['#7f9c86', '#6b8a7a', '#93aa84'][j % 3] }));
          if (j % 2) g.push(drum(0.03, 0.03, 1.7, x, 1.2, z, '#8a6a4a', 5), piece(new THREE.ConeGeometry(0.14, 0.7, 6).translate(x, 2.2, z), { color: '#ee6a2c' }));
        }
        g.push(...[0, 1, 2].map((j) => blob(0.35, chance(seed + j) * 3 - 1.5, 0.3, chance(seed + j * 9) * 3 - 1.5, '#7f9a4a', 0.9)));
      } else if (kind === 2) {
        // Tree ferns from the cloud forest.
        for (let j = 0; j < 3; j++) {
          const [x, z, h] = [(chance(seed + j) - 0.5) * 5, (chance(seed + j * 3) - 0.5) * 5, 2 + chance(seed + j * 5) * 2.4];
          g.push(drum(0.2, 0.14, h, x, h / 2, z, '#4a3a2c', 7));
          for (let q = 0; q < 13; q++) g.push(piece(new THREE.BoxGeometry(2.1, 0.03, 0.44).translate(1.05, 0, 0).rotateZ(0.3 - (q % 3) * 0.32).rotateY(q * 2.4).translate(x, h, z), { color: q % 2 ? '#4d7d38' : '#5f9142' }));
        }
      } else {
        const colors = blooms[(n + 1) % 5];
        for (let j = 0; j < 9; j++) {
          const [x, z] = [(chance(seed + j) - 0.5) * 6, (chance(seed + j * 3) - 0.5) * 4];
          g.push(blob(0.55 + chance(seed + j * 5) * 0.4, x, 0.35, z, j % 2 ? '#4a7034' : '#5b833f', 0.8));
          for (let q = 0; q < 5; q++) g.push(piece(new THREE.OctahedronGeometry(0.12).translate(x + (chance(seed + j + q * 9) - 0.5) * 1.1, 0.85 + chance(seed + q) * 0.25, z + (chance(seed + j + q * 11) - 0.5) * 1.1), { color: colors[q % 3] }));
        }
      }
      if (i % 9 === 0) g.push(box(0.05, 0.6, 0.05, 2.6, 0.3, 2.6, '#3a4440'), box(0.5, 0.3, 0.04, 2.6, 0.65, 2.6, '#22423a'));
      lay(g, at, chance(seed) * 6);
    }
  }
  // The main gate: stone piers, iron leaves standing open, a ticket kiosk.
  const gate: Point = [-687, -588];
  const g: Geo[] = [];
  for (const s of [-1, 1]) {
    g.push(box(1.5, 3.6, 1.5, s * 4.6, 1.6, 0, '#a99f8c'), box(1.8, 0.3, 1.8, s * 4.6, 3.5, 0, '#c9c0ae'), piece(new THREE.SphereGeometry(0.4, 12, 9).translate(s * 4.6, 4, 0), { color: '#fff2d2', glow: '#ffd890' }), box(9, 1.5, 0.7, s * 10, 0.6, 0, '#a99f8c'), box(9.2, 0.2, 0.9, s * 10, 1.4, 0, '#c9c0ae'));
    for (let j = 0; j < 11; j++) g.push(box(0.05, 2.6, 0.05, s * 3.8, 1.5, 0.3 + j * 0.32, '#23302b', 0.4));
    g.push(box(0.08, 0.08, 3.5, s * 3.8, 2.7, 1.9, '#23302b', 0.4), box(0.08, 0.08, 3.5, s * 3.8, 0.5, 1.9, '#23302b', 0.4));
  }
  g.push(box(3.2, 2.7, 2.6, 9, 1.3, 5, '#5b6f5c'), gable(4, 3.4, 1.2, 2.7, '#6d5a44').translate(9, 0, 5), box(2, 1, 0.1, 9, 1.8, 6.32, '#33454a', 0.7, '#ffd890'));
  const turn = -0.35;
  lay(g, gate, turn);
  const sign = letters('BOTANICAL GARDEN', 7.6, 0.8, site.night, '#1f4a38', '#d9ffe4');
  sign.position.set(gate[0] + Math.sin(turn) * 0.5, site.ground(...gate) + 4.6, -gate[1] + Math.cos(turn) * 0.5);
  sign.rotation.y = turn;
  group.add(sign);
  // The fountain on the great lawn.
  lay([drum(6, 6, 0.6, 0, 0.3, 0, '#b8b0a0', 36), drum(5.5, 5.5, 0.1, 0, 0.6, 0, '#4d8391', 36, 0.9), drum(1.1, 0.7, 1.5, 0, 1.2, 0, '#b8b0a0', 14), drum(0.6, 2, 0.35, 0, 2, 0, '#c4bcac', 24), ...Array.from({ length: 12 }, (_, j) => piece(new THREE.TorusGeometry(1.3, 0.035, 4, 10, PI).translate(1.3, 0, 0).rotateY((j / 12) * PI * 2).translate(0, 2.1, 0), { color: '#dcedf0', shine: 0.7 }))], [-790, -600]);
  // The Moon Viewing garden: a timber deck out over the pond, a stone lantern and maples.
  const deck: Point = [-757, -505];
  const wood: Geo[] = Array.from({ length: 22 }, (_, j) => box(0.36, 0.1, 7, -4.2 + j * 0.4, 0.75, 0, j % 2 ? '#8a6f50' : '#7d6446'));
  for (const x of [-4.2, 0, 4.2]) for (const z of [-3.4, 3.4]) wood.push(drum(0.14, 0.14, 2.2, x, -0.2, z, '#5a4632', 8));
  wood.push(box(8.8, 0.1, 0.12, 0, 1.55, 3.45, '#5a4632'), box(8.8, 0.1, 0.12, 0, 1.55, -3.45, '#5a4632'), ...[-4.2, -2.1, 0, 2.1, 4.2].flatMap((x) => [-3.45, 3.45].map((z) => box(0.1, 0.85, 0.1, x, 1.15, z, '#5a4632'))), box(2.4, 0.12, 0.5, 0, 1.2, 0, '#9a7d5a'));
  lay(wood, deck, 0.5);
  lay([drum(0.35, 0.25, 1, 0, 0.5, 0, '#9c988c', 6), box(0.8, 0.14, 0.8, 0, 1.05, 0, '#9c988c'), box(0.5, 0.5, 0.5, 0, 1.35, 0, '#d8b878', 0, '#ffcf80'), piece(new THREE.ConeGeometry(0.8, 0.5, 6).translate(0, 1.85, 0), { color: '#8d897d' })], [-734, -491]);
  for (const [i, at] of ([[-742, -508], [-764, -520], [-785, -505], [-770, -492], [-752, -486]] as Point[]).entries()) {
    const m: Geo[] = [piece(new THREE.CylinderGeometry(0.08, 0.16, 2.4, 6).rotateZ(0.2).translate(0, 1.2, 0), { color: '#5d4c40' })];
    for (let j = 0; j < 6; j++) m.push(blob(0.9 + chance(i + j) * 0.5, Math.cos(j * 1.05) * 1.2, 2.5 + (j % 3) * 0.45, Math.sin(j * 1.05) * 1.2, ['#a8332a', '#c4552f', '#8f2a2c'][(i + j) % 3], 0.45));
    lay(m, at);
  }
  group.add(done());
  return { object: group };
}

/** Blue Heron Lake, once Stow Lake: pedal boats, the Golden Gate Pavilion, Huntington Falls and the stone bridge. */
function blueHeron(t: Tools): Made {
  const { features } = t;
  const { lay, done } = scatter(t);
  const lake = features.areas.filter((a) => a.kind === 'water').sort((a, b) => b.ring.length - a.ring.length).find((a) => a.ring.some((p) => p[0] < -1390 && p[0] > -1450 && p[1] < -290 && p[1] > -380));
  if (lake) {
    let n = 0;
    for (let i = 0; i < 900 && n < 38; i++) {
      const at: Point = [-1440 + chance(i * 3) * 420, -610 + chance(i * 7) * 350];
      // Well clear of the banks.
      if (![[0, 0], [5, 0], [-5, 0], [0, 5], [0, -5]].every(([x, y]) => within([at[0] + x, at[1] + y], lake.ring))) continue;
      const color = ['#d8402f', '#2f7fb8', '#f0b52a', '#3f9a5a', '#f2efe6'][n % 5];
      const g: Geo[] = n % 3
        ? [piece(new THREE.CapsuleGeometry(0.4, 2.1, 4, 10).rotateX(PI / 2).translate(-0.62, 0.2, 0), { color }), piece(new THREE.CapsuleGeometry(0.4, 2.1, 4, 10).rotateX(PI / 2).translate(0.62, 0.2, 0), { color }), box(1.5, 0.14, 2, 0, 0.55, 0, '#f2efe6'), box(1.4, 0.7, 0.12, 0, 0.95, -0.7, color), ...[-0.75, 0.75].map((x) => box(0.05, 1.2, 0.05, x, 1.2, 0.1, '#e8e4da')), box(1.8, 0.06, 1.7, 0, 1.85, 0, color)]
        : [piece(new THREE.SphereGeometry(1, 14, 8, 0, PI * 2, PI / 2, PI / 2).scale(0.65, 0.45, 1.9).translate(0, 0.45, 0), { color: '#8a5f3a' }), box(1.05, 0.06, 0.3, 0, 0.36, 0.3, '#b98f5c'), box(1, 0.06, 0.3, 0, 0.36, -0.8, '#b98f5c'), ...[-1, 1].map((s) => piece(new THREE.CylinderGeometry(0.03, 0.03, 2.2, 5).rotateZ(1.3 * s).translate(s * 1.3, 0.55, 0.2), { color: '#d9bd8a' }))];
      lay(g, at, chance(i) * 6, 0.05);
      n++;
    }
  }
  // The dock by the boathouse.
  lay([box(18, 0.14, 3, 0, 0.45, 0, '#8f7657'), ...[-8, -4, 0, 4, 8].flatMap((x) => [-1.4, 1.4].map((z) => drum(0.12, 0.12, 1.6, x, 0.2, z, '#5e4a36', 7))), box(5, 0.12, 8, 6, 0.44, 4, '#8f7657')], [-1396, -270]);
  // The pavilion Taipei gave the city: red posts, a green roof turned up at six corners.
  const red = '#b3261e';
  const p: Geo[] = [drum(5.4, 5.2, 5, 0, -1.6, 0, '#a8a294', 6), drum(5.5, 5.5, 0.25, 0, 0.95, 0, '#c9c3b4', 6)];
  const roof = (r: number, y: number, h: number) => {
    const pos: number[] = [];
    const at = (a: number, d: number) => {
      const near = Math.abs(((a / (PI / 3)) % 1) - 0.5) * 2;
      const e = d * (1 + near ** 4 * 0.16);
      return [Math.cos(a) * r * e, y + h * Math.max(0, 1 - d) ** 1.5 + near ** 6 * d ** 3 * 0.7, Math.sin(a) * r * e];
    };
    for (let i = 0; i < 48; i++) for (let j = 0; j < 5; j++) {
      const [a, b] = [(i / 48) * PI * 2, ((i + 1) / 48) * PI * 2];
      const q = [at(a, j / 5), at(b, j / 5), at(b, (j + 1) / 5), at(a, (j + 1) / 5)];
      for (const o of [[0, 1, 2], [0, 2, 3], [2, 1, 0], [3, 2, 0]]) for (const v of o) pos.push(...q[v]);
    }
    const s = new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    s.computeVertexNormals();
    return piece(s, { color: '#2c7a55', shine: 0.4 });
  };
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * PI * 2;
    p.push(drum(0.2, 0.2, 4, Math.cos(a) * 4, 3, Math.sin(a) * 4, red, 10));
    p.push(box(3.6, 0.35, 0.2, 0, 4.7, 3.46, '#2a5fa0').rotateY(a + PI / 6), box(3.6, 0.14, 0.24, 0, 4.45, 3.46, '#e0b040').rotateY(a + PI / 6));
    if (i) p.push(box(3.6, 0.1, 0.12, 0, 1.9, 3.46, red).rotateY(a + PI / 6), box(3.6, 0.1, 0.5, 0, 1.4, 3.3, red).rotateY(a + PI / 6));
  }
  p.push(roof(5.9, 4.9, 1.9), drum(2.3, 2.3, 1, 0, 6.8, 0, red, 6), roof(3.8, 7.2, 1.8), piece(new THREE.SphereGeometry(0.32, 10, 8).translate(0, 9.3, 0), { color: '#e0b040', shine: 0.7 }));
  const spot = ringOf(features, 'way/120479810')?.[0];
  lay(p, spot ? middle(spot) : [-1101, -508], 0.2, 0.6);
  // Huntington Falls, tumbling down Strawberry Hill beside it.
  for (let i = 0; i < 30; i++) {
    const at: Point = [-1146 + i * 1.75, -470 + Math.sin(i * 0.5) * 1.2];
    const next: Point = [at[0] + 1.75, at[1]];
    const drop = t.site.ground(...at) - t.site.ground(...next);
    const g: Geo[] = [piece(new THREE.BoxGeometry(Math.hypot(1.75, drop) + 0.35, 0.18, 2.4 + chance(i) * 0.8).rotateZ(-Math.atan2(drop, 1.75)).translate(0.87, 0.4 - drop / 2, 0), { color: i % 3 ? '#cfe4ea' : '#eef7f8', shine: 0.75 })];
    for (const s of [-1, 1]) for (let j = 0; j < 2; j++) g.push(piece(new THREE.DodecahedronGeometry(0.8 + chance(i * 5 + j + s) * 0.9).translate(j * 0.8, 0.2, s * (2 + chance(i + j) * 1.1)), { color: ['#7d7468', '#8d8375', '#6b6459'][(i + j) % 3] }));
    lay(g, at);
  }
  // The rustic bridge: two rough stone arches over the south arm.
  const b: Geo[] = [];
  for (const s of [-1, 1]) {
    b.push(box(30, 1.7, 0.5, 0, 4.2, s * 2.6, '#8a8071'), ...Array.from({ length: 20 }, (_, i) => box(1.3, 0.5, 0.65, -14.2 + i * 1.5, 5.2, s * 2.6, i % 2 ? '#a0968a' : '#7c7264')));
    for (const x of [-7, 7]) b.push(...arch(9.5, 3.4, x, 0, s > 0 ? 2.88 : 0, '#26343a', '#a59b8c').slice(1).map((q) => (s > 0 ? q : q.rotateY(PI).translate(0, 0, -2.88))));
    b.push(...[-14, 0, 14].map((x) => box(3.2, 4, 0.5, x, 1.5, s * 2.6, '#8a8071')));
  }
  b.push(box(30, 0.5, 5, 0, 3.7, 0, '#9a9184'));
  lay(b, [-1232, -592], PI / 2 + 0.15);
  return { object: done(), instead: ['way/120479810'] };
}

/** The 1914 carousel, turning under its dome while the park is open, and drummers' Hippie Hill beside it. */
function carousel(t: Tools): Made {
  const { site, put } = t;
  const at: Point = [279.2, -553.7];
  const group = new THREE.Group();
  const cream = '#efe6d0';
  const house: Geo[] = [drum(12.4, 12.4, 0.5, 0, 0.2, 0, '#b9b2a2', 32), ...Array.from({ length: 16 }, (_, i) => pillar(5.2, 0.32, Math.cos((i / 16) * PI * 2) * 11.4, 0.4, Math.sin((i / 16) * PI * 2) * 11.4, cream, 14)).flat(), drum(12.1, 12.1, 0.9, 0, 6, 0, cream, 48), drum(12.6, 12.6, 0.25, 0, 6.5, 0, '#fbf5e6', 48), piece(new THREE.SphereGeometry(12.2, 40, 12, 0, PI * 2, 0, PI / 2).scale(1, 0.38, 1).translate(0, 6.6, 0), { color: '#9aa39a' }), drum(0.2, 0.1, 2.4, 0, 12, 0, '#d8b04a', 8, 0.7)];
  group.add(put(house, at, [1, 0]));
  const ride: Geo[] = [drum(8.6, 8.6, 0.35, 0, 0.75, 0, '#7a4a30', 40), drum(1.5, 1.5, 4.4, 0, 3, 0, '#e7c06a', 14, 0.4)];
  const coats = ['#f4efe2', '#8a5a34', '#2f2a28', '#c9a06a', '#d9d4c6', '#b5432f'];
  for (let i = 0; i < 30; i++) {
    const [a, r, y] = [((i % 15) / 15) * PI * 2 + (i > 14 ? 0.2 : 0), i > 14 ? 5.2 : 7.4, 1.9 + (i % 3) * 0.3];
    const coat = coats[i % 6];
    const horse = [piece(new THREE.CapsuleGeometry(0.32, 0.9, 4, 10).rotateZ(PI / 2).translate(0, 0, 0), { color: coat }), piece(new THREE.CylinderGeometry(0.15, 0.25, 0.8, 8).rotateZ(-0.6).translate(0.75, 0.45, 0), { color: coat }), piece(new THREE.CapsuleGeometry(0.14, 0.35, 4, 8).rotateZ(1.1).translate(1.08, 0.72, 0), { color: coat }), ...[[-0.5, 0.5], [-0.5, -0.5], [0.5, 0.6], [0.5, -0.3]].map(([x, l], j) => piece(new THREE.CylinderGeometry(0.06, 0.08, 0.85, 6).rotateZ(l).translate(x + l * 0.3, -0.6, j % 2 ? 0.16 : -0.16), { color: coat })), box(0.5, 0.14, 0.7, 0, 0.32, 0, ['#c8202c', '#2f5fb0', '#2f8f5a', '#e0a52a'][i % 4]), piece(new THREE.ConeGeometry(0.12, 0.8, 6).rotateZ(2.4).translate(-0.95, 0, 0), { color: '#3a2a20' }), drum(0.035, 0.035, 5, 0, 1.2, 0, '#e0b84a', 6, 0.8)];
    ride.push(...horse.map((q) => q.rotateY(PI / 2).translate(r, y, 0).rotateY(a)));
  }
  const turning = new THREE.Group();
  turning.add(put(ride, at, [1, 0], Number.NaN));
  turning.position.set(at[0], site.ground(...at) + 0.1, -at[1]);
  group.add(turning);
  return { object: group, instead: ['way/1554375367'], update: () => void (turning.rotation.y = (performance.now() / 1000) * 0.35) };
}

const PADDOCK: Point[] = [[-120, -1372], [40, -1312], [150, -1262], [150, -1165], [-120, -1165]];

/** The bison herd, here since 1892, behind a wire fence with a barn and a hay rack. */
function bison(t: Tools): Made {
  const { site, put } = t;
  const group = new THREE.Group();
  const { lay, done } = scatter(t);
  PADDOCK.forEach((a, i) => {
    const b = PADDOCK[(i + 1) % PADDOCK.length];
    const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
    const n = Math.round(len / 3);
    const turn = Math.atan2(b[1] - a[1], b[0] - a[0]);
    for (let j = 0; j < n; j++) {
      const at: Point = [a[0] + ((b[0] - a[0]) * (j + 0.5)) / n, a[1] + ((b[1] - a[1]) * (j + 0.5)) / n];
      const w = len / n;
      lay([drum(0.07, 0.07, 2, -w / 2, 1, 0, '#6b5a45', 6), ...[0.3, 0.6, 0.9, 1.2, 1.5, 1.8].map((y) => box(w, 0.025, 0.025, 0, y, 0, '#8d9294', 0.4)), ...[-1, -0.5, 0, 0.5, 1].map((x) => box(0.02, 1.6, 0.02, (x * w) / 2.2, 1, 0, '#8d9294', 0.4))], at, turn);
    }
  });
  lay([box(14, 3.6, 7, 0, 1.8, 0, '#7a5238'), gable(15, 8.4, 2.6, 3.6, '#5c5f5c'), box(3, 2.8, 0.1, 0, 1.4, 3.55, '#2c211a'), ...Array.from({ length: 14 }, (_, i) => box(0.06, 3.6, 0.06, -6.5 + i, 1.8, 3.52, '#5f3f2b'))], [100, -1182], 0.1);
  lay([box(4, 0.15, 1.2, 0, 0.8, 0, '#6b5a45'), ...Array.from({ length: 12 }, (_, i) => box(0.06, 1, 0.06, -1.9 + i * 0.345, 1.2, i % 2 ? 0.6 : -0.6, '#6b5a45')), blob(1, -0.8, 1.2, 0, '#cbb168', 0.6), blob(1, 0.9, 1.2, 0, '#d6bd74', 0.6), box(3, 0.6, 1.1, 6, 0.3, 0, '#8b9498'), box(2.8, 0.05, 0.9, 6, 0.58, 0, '#4d8391', 0.9)], [60, -1205]);
  // The herd, heads swinging as they graze.
  const [wool, hide, dark] = ['#3d2a1e', '#6b4a30', '#1f1713'];
  const herd: { body: THREE.Object3D; head: THREE.Object3D; k: number; home: Point }[] = [];
  for (let k = 0; k < 11; k++) {
    const home: Point = [-85 + (k % 4) * 58 + (chance(k) - 0.5) * 30, -1215 - Math.floor(k / 4) * 38 + (chance(k + 5) - 0.5) * 18];
    if (!within(home, PADDOCK)) continue;
    const calf = k % 5 === 4;
    const body: Geo[] = [
      piece(new THREE.SphereGeometry(1, 14, 10).scale(1.05, 0.85, 0.62).translate(-0.65, 1.2, 0), { color: hide }), piece(new THREE.SphereGeometry(1, 14, 10).scale(0.95, 1.02, 0.68).translate(0.55, 1.45, 0), { color: wool }), piece(new THREE.SphereGeometry(0.55, 10, 8).scale(1.1, 0.8, 0.7).translate(0.4, 2.15, 0), { color: wool }),
      ...[[-1.25, 0.26, hide], [-1.25, -0.26, hide], [0.75, 0.28, wool], [0.75, -0.28, wool]].map(([x, z, c]) => piece(new THREE.CylinderGeometry(0.17, 0.08, 1, 7).translate(x as number, 0.48, z as number), { color: c as string })), piece(new THREE.CylinderGeometry(0.03, 0.05, 0.8, 5).rotateZ(-0.35).translate(-1.72, 1, 0), { color: dark }),
    ];
    const head: Geo[] = [piece(new THREE.SphereGeometry(0.5, 12, 9).scale(1, 1.05, 0.8).translate(0.3, -0.25, 0), { color: dark }), piece(new THREE.SphereGeometry(0.28, 10, 8).scale(1, 1, 0.9).translate(0.62, -0.62, 0), { color: '#2b2019' }), piece(new THREE.ConeGeometry(0.24, 0.8, 7).rotateX(PI).translate(0.2, -0.95, 0), { color: dark }), ...[-1, 1].map((s) => piece(new THREE.ConeGeometry(0.075, 0.42, 7).rotateX(s * 0.7).translate(0.16, 0.2, s * 0.46), { color: '#c9bd9f' }))];
    const one = new THREE.Group();
    const neck = put(head, [0, 0], [1, 0], Number.NaN);
    neck.position.set(1.25, 1.55, 0);
    one.add(put(body, [0, 0], [1, 0], Number.NaN), neck);
    one.scale.setScalar(calf ? 0.6 : 0.95 + chance(k + 9) * 0.2);
    group.add(one);
    herd.push({ body: one, head: neck, k, home });
  }
  // A sign at the rail on John F Kennedy Drive.
  const post: Point = [20, -1325];
  lay([box(0.16, 2.2, 0.16, -1.5, 1.1, 0, '#5e4a36'), box(0.16, 2.2, 0.16, 1.5, 1.1, 0, '#5e4a36'), box(3.4, 1, 0.12, 0, 1.7, 0, '#4a3524')], post, 0.38);
  const sign = letters('BISON PADDOCK', 3, 0.42, site.night, '#f4e8c8', '#f4e8c8');
  sign.position.set(post[0] + Math.sin(0.38) * 0.09, site.ground(...post) + 1.7, -post[1] + Math.cos(0.38) * 0.09);
  sign.rotation.y = 0.38;
  group.add(sign, done());
  return {
    object: group,
    update: () => {
      const s = performance.now() / 1000;
      for (const { body, head, k, home } of herd) {
        // A slow wander in a circle, stopping to eat.
        const a = s * 0.012 + k * 2 + Math.sin(s * 0.05 + k) * 0.25;
        const at: Point = [home[0] + Math.cos(a) * 9, home[1] + Math.sin(a) * 9];
        body.position.set(at[0], site.ground(...at), -at[1]);
        body.rotation.y = a + PI / 2;
        head.rotation.z = -0.55 + Math.sin(s * 0.4 + k * 1.7) * 0.3;
      }
    },
  };
}

export const PARKS: Sight[] = [
  { city: SF, from: PARK, at: [-790, -590], size: 200, clear: [[-757, -505, 15], [-687, -588, 13], [-790, -600, 20]], make: botanical },
  { city: SF, from: PARK, at: [-1235, -430], size: 230, clear: [[-1101, -508, 13], [-1120, -470, 24], [-1232, -592, 18]], make: blueHeron },
  { city: SF, from: PARK, at: [279, -554], size: 20, clear: [[279, -554, 17]], make: carousel },
  { city: SF, from: WEST, at: [10, -1250], size: 150, clear: [[-65, -1255, 70], [30, -1235, 70], [100, -1215, 55]], make: bison },
];
