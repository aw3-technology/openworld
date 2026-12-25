import type { Point } from '../geo/types.ts';
import { grown, type Look, outward, rect, type Shell } from './shell.ts';
import { circle, floors, LOBBY, type Parts, PLANT, plant, ROOF } from './tower-parts.ts';

/** More of the towers in towers.ts, each in its own frame with its outline from the map. */

/** A barrel roof along x or y, with a window like an open fan in each end that shows. */
function vault({ always, near }: Omit<Parts, 'far'>, [x0, x1, y0, y1]: number[], spring: number, along: 'x' | 'y', ends: ('low' | 'high')[], shell: Look, fan: Look) {
  const n = 10;
  const [u0, u1] = along === 'y' ? [y0, y1] : [x0, x1];
  const [v0, v1] = along === 'y' ? [x0, x1] : [-y1, -y0];
  const [mid, r] = [(v0 + v1) / 2, (v1 - v0) / 2];
  const at = (u: number, k: number, size: number): [number, number, number] => {
    const a = (k / n) * Math.PI;
    const [v, h] = [mid + Math.cos(a) * r * size, spring + Math.sin(a) * r * size];
    return along === 'y' ? [v, h, -u] : [u, h, v];
  };
  for (let k = 0; k < n; k++) {
    always.quad(at(u0, k, 1), at(u1, k, 1), at(u1, k + 1, 1), at(u0, k + 1, 1), shell);
    for (const end of ends) {
      const low = end === 'low';
      const u = low ? u0 : u1;
      const [a, b] = low ? [k, k + 1] : [k + 1, k];
      always.quad(at(u, a, 0.24), at(u, a, 1), at(u, b, 1), at(u, b, 0.24), fan, [a, 0, a, 1, b, 1, b, 0], 3);
      always.quad(at(u, a, 0), at(u, a, 0.24), at(u, b, 0.24), at(u, b, 0.24), shell);
      const out = low ? u - 0.15 : u + 0.15;
      near.beam(at(out, k, 0.2), at(out, k, 1), 0.28, shell);
      near.beam(at(out, k, 1), at(out, k + 1, 1), 0.7, shell);
      near.beam(at(out, k, 0.62), at(out, k + 1, 0.62), 0.2, shell);
    }
  }
}

/** The Marriott Marquis, which everyone calls the jukebox: four arms that step up to the middle, each step with a fan window. */
export function marriott({ always, near }: Parts) {
  const METAL: Look = { wall: '#b4b8bd', shine: 0.35 };
  const WALL: Look = { wall: '#a9adb3', shine: 0.3, glass: '#93a6b8', pane: [0.06, 0.94, 0.3, 0.92], bars: 2, lit: 0.32, mirror: 0.36 };
  const FAN: Look = { wall: '#b4b8bd', shine: 0.35, glass: '#dcc8a8', pane: [0.03, 0.97, 0.02, 0.98], lit: 0.42, mirror: 0.3, kind: 'steady' };
  const steps: [number[], number, 'x' | 'y', ('low' | 'high')[]][] = [
    [[-6.4, 9.6, -58, -46], 92, 'y', ['low']], [[-6.4, 9.6, -46, -34], 106, 'y', ['low']], [[-6.4, 9.6, -34, -17.9], 120, 'y', ['low']],
    [[12.1, 32.7, 40, 52.2], 92, 'y', ['high']], [[12.1, 32.7, 27, 40], 106, 'y', ['high']], [[12.1, 32.7, 0, 27], 120, 'y', ['low', 'high']],
    [[-42.6, -25.1, -10, 16.4], 100, 'x', ['low']], [[-25.1, -6.4, -10, 3.5], 116, 'x', ['low']],
    [[9.6, 21.6, -18, 0], 112, 'x', ['high']],
    [[-6.4, 12.1, -17.9, 17.8], 137, 'y', ['low', 'high']],
  ];
  steps.forEach(([box, top, along, ends], i) => {
    const [x0, x1, y0, y1] = box;
    const spring = top - (along === 'y' ? x1 - x0 : y1 - y0) / 2;
    const ring = rect(x0, x1, y0, y1);
    always.skin([[ring, -4], [ring, spring]], WALL, { bay: 3.7, floor: 3.05, from: 0, seed: 80 + i });
    vault({ always, near }, box, spring, along, ends, METAL, FAN);
    near.ribs([[ring, 0], [ring, spring]], 0.3, 0.25, METAL, { bay: 3.7 });
    near.ledge(ring, spring - 0.5, 0.3, 0.6, METAL);
  });
}

/** The Hyatt Regency: two tall wings, and between them sixteen terraces climbing back from the plaza. */
export function hyatt({ always, near }: Parts) {
  const CONCRETE: Look = { wall: '#b9b0a3' };
  const WALL: Look = { wall: '#b3aa9d', glass: '#7f8b90', pane: [0.12, 0.88, 0.16, 0.84], bars: 2, lit: 0.34, mirror: 0.18 };
  const ROOMS: Look = { wall: '#a59c90', glass: '#87949a', pane: [0.08, 0.92, 0.04, 0.88], bars: 2, lit: 0.36, mirror: 0.2 };
  const o = { bay: 4.1, floor: 3.5, from: 0 };
  const west = outward([[-37, 36.4], [-47.2, 36.4], [-47.2, 26.1], [-51.5, 26.1], [-51.4, 16.4], [-47.4, 16.4], [-47.1, -44.9], [-37, -44.9]]);
  const market = outward([[-8.8, -12.1], [-8.9, -37.8], [7.4, -26.2], [68.9, 17.6], [63, 25.7], [57.5, 21.3], [54.3, 25.9], [55.1, 36.8]]);
  for (const [ring, top, seed] of [[west, 66.5, 91], [market, 66.5, 92], [rect(-37, -8.9, -44.9, -12), 77, 93]] as const) {
    always.tier(ring, -3, top, WALL, ROOF, { ...o, seed });
    near.ledge(ring, top - 1, 0.35, 1.1, CONCRETE);
    near.ribs([[ring, 7], [ring, top - 1]], 0.55, 0.5, CONCRETE, { bay: 4.1 });
  }
  // Where the front of each terrace runs: at the west wing, at the corner, and at the Market Street wing.
  const fronts: [number, number, number, number][] = [
    [-9, -9.4, -8.5, 51.1], [-5.7, -9.7, -5.1, 47], [-2.4, -10.3, -2.1, 42.8], [-0.3, -10.4, -0.1, 38.7], [2.4, -10.1, 2.7, 34.5], [5.2, -10.3, 5.5, 30.6],
    [8.5, -10.5, 8.9, 26], [12.1, -10.4, 12.1, 22.4], [15.2, -10.5, 14.9, 18], [18.2, -10.6, 18.1, 13.5], [21.1, -10.6, 21.1, 9.6], [24.1, -10.5, 24, 6],
    [27.2, -10.7, 27.3, 1.2], [29.9, -10.4, 30.3, -2.4], [33.7, -10.7, 33.7, -6.8],
  ];
  const BACK = [0, 1, 5];
  fronts.forEach(([w, x, y, e], n) => {
    const top = 63 - 3.5 * n;
    const ring: Point[] = [[-37, -12], [-8.8, -12.1], [55.1, 36.7], [e, 36.6], [x, y], [-37, w]];
    always.skin([[ring, top - 3.5], [ring, top]], ROOMS, { bay: 4.1, floor: 3.5, seed: 94 + n, gaps: BACK });
    always.cap(ring, top, CONCRETE);
    near.ledge(ring, top - 0.35, 0.5, 1.35, CONCRETE, BACK);
  });
  const foot: Point[] = [[-37, -12], [-8.8, -12.1], [55.1, 36.7], [-37, 36.6]];
  always.skin([[foot, -3], [foot, 10.5]], ROOMS, { bay: 4.1, floor: 5, from: 0, gaps: [0, 1] });
  always.cap(foot, 10.5, CONCRETE);
  // The round restaurant on the roof, which used to turn.
  const drum = (r: number) => circle(28, () => r).map(([x, y]): Point => [x - 23, y - 28.5]);
  always.skin([[drum(8), 76], [drum(8), 79]], CONCRETE, { bay: 90, smooth: true });
  always.cap(drum(12), 79, CONCRETE, true);
  always.skin([[drum(12), 79], [drum(12), 82.6]], { wall: '#8d8880', glass: '#8d9aa0', pane: [0.03, 0.97, 0.1, 0.94], lit: 0.7, mirror: 0.25 }, { bay: 2.7, floor: 3.6, smooth: true });
  always.skin([[drum(12.4), 82.6], [drum(12.4), 83.8]], CONCRETE, { bay: 90, smooth: true });
  always.cap(drum(12.4), 83.8, ROOF);
  always.cap(drum(12.4), 82.6, CONCRETE, true);
}

/** An outline with stairs for corners, the same in every quarter. */
const stairs = (quarter: Point[]): Point[] => [
  ...quarter,
  ...[...quarter].reverse().map(([x, y]): Point => [-x, y]),
  ...quarter.map(([x, y]): Point => [-x, -y]),
  ...[...quarter].reverse().map(([x, y]): Point => [x, -y]),
];

/** 333 Bush: a square of granite whose corners step away until the top is nearly round. */
export function bush333({ always, near }: Parts) {
  const GRANITE: Look = { wall: '#bfb2a7' };
  const WALL: Look = { wall: '#b8aba0', glass: '#76848c', pane: [0.2, 0.8, 0.24, 0.84], lit: 0.36, mirror: 0.24 };
  const levels: [Point[], number, number][] = [
    [[[23.2, 20.4]], -5, 10.5],
    [[[23.2, 15.7], [18.4, 15.7], [18.4, 20.4]], 9.5, 21],
    [[[23.2, 11.2], [18.4, 11.2], [18.4, 15.7], [13.6, 15.7], [13.6, 20.4]], 20, 108.5],
    [[[23.2, 6.9], [18.4, 6.9], [18.4, 11.2], [13.6, 11.2], [13.6, 15.7], [9, 15.7], [9, 20.4]], 107.5, 122.5],
    [[[18.4, 11.2], [13.6, 11.2], [13.6, 15.7], [4.6, 15.7], [4.6, 20.4]], 121.5, 133],
    [[[18.4, 6.9], [13.6, 6.9], [13.6, 11.2], [9, 11.2], [9, 15.7]], 132, 143.5],
    [[[18.4, 2.4], [13.6, 2.4], [13.6, 6.9], [9, 6.9], [9, 11.2], [4.6, 11.2], [4.6, 15.7]], 142.5, 147],
    [[[13.6, 2.4], [9, 2.4], [9, 6.9], [4.6, 6.9], [4.6, 11.2]], 146, 151],
  ];
  levels.forEach(([quarter, y0, y1], i) => {
    const ring = stairs(quarter);
    always.tier(ring, y0, y1, WALL, ROOF, { bay: 2.3, floor: 3.5, from: 0, seed: 110 + i });
    near.ribs([[ring, Math.max(y0, 0)], [ring, y1 + 0.4]], 0.5, 0.3, GRANITE, { bay: 2.3 });
    near.ledge(ring, y1 - 0.8, 0.35, 0.9, GRANITE);
  });
  // A tall way in on Bush Street.
  always.box(-5, 5, 20, 20.9, -2, 15, GRANITE);
  always.skin([[rect(-3.6, 3.6, 20.5, 21), 0], [rect(-3.6, 3.6, 20.5, 21), 13.4]], LOBBY, { bay: 1.8, floor: 13.4 });
}

/** The InterContinental: a thin slab of pale blue glass. */
export function intercontinental({ always, near }: Parts) {
  const METAL: Look = { wall: '#c3d3db', shine: 0.45 };
  const WALL: Look = { wall: '#9cb8c6', shine: 0.4, glass: '#8fbfd8', pane: [0.04, 0.96, 0.22, 0.96], bars: 2, lit: 0.32, mirror: 0.34 };
  const ring = outward([[-35.2, 13.5], [-35, -5.6], [-1, -5.1], [-1, -6.4], [24.2, -6.1], [24, 13.5]]);
  always.tier(ring, -4, 103.6, WALL, ROOF, { bay: 3.4, floor: 3.15, from: 0, seed: 121 });
  floors(near, () => ring, 22, 102, 3.15, 0.12, 0.3, METAL);
  near.ribs([[ring, 17], [ring, 103.6]], 0.14, 0.24, METAL, { bay: 3.4 });
  near.ledge(ring, 102.8, 0.4, 0.9, METAL);
  plant(near, [-22, 12, -1, 9], 102.7, 3.4);
}

/** 575 Market Street, once Chevron's: flat granite, with a slightly raised frame round every window. */
export function market575({ always, near }: Parts) {
  const GRANITE: Look = { wall: '#c4bfb6' };
  const WALL: Look = { wall: '#b9b4ab', glass: '#6f7b82', pane: [0.2, 0.8, 0.2, 0.82], lit: 0.38, mirror: 0.22 };
  const ring = outward([[17.3, 15.6], [-5.3, 15.6], [-5.3, 14.3], [-12, 14.3], [-12, -30], [17.3, -30]]);
  always.skin([[ring, 8.6], [ring, 166]], WALL, { bay: 1.95, floor: 4.1, seed: 131 });
  always.tier(ring, 165.9, 175, { ...GRANITE, glass: '#4c5255', pane: [0.28, 0.72, 0.1, 0.88], lit: 0, mirror: 0.03 }, ROOF, { bay: 1.95, floor: 9 });
  const hall = grown(ring, -2.6);
  always.skin([[hall, -4], [hall, 8.6]], LOBBY, { bay: 3.9, floor: 8.6, from: 0 });
  always.cap(ring, 8.6, GRANITE, true);
  always.ribs([[ring, -4], [ring, 8.7]], 1.3, 0.02, GRANITE, { bay: 7.8 });
  near.ribs([[ring, 8.6], [ring, 175.3]], 0.62, 0.2, GRANITE, { bay: 1.95 });
  floors(near, () => ring, 8.9, 166, 4.1, 0.13, 1.1, GRANITE);
  plant(near, [-4, 10, -20, 6], 174, 3);
}

/** A panel that leans out under each window, then turns back in at the sill. */
function sawtooth(s: Shell, ring: Point[], from: number, to: number, tall: number, panel: number, out: number, look: Look) {
  const lip = grown(ring, out);
  for (let y = from; y < to - 0.1; y += tall) {
    s.skin([[ring, y], [lip, y + panel]], look, { bay: 90 });
    s.skin([[lip, y + panel], [ring, y + panel + 0.05]], look, { bay: 90 });
  }
}

/** 425 Market Street: aluminium from top to bottom, with wide panes over panels that lean out and throw shadows. */
export function market425({ always, near }: Parts) {
  const METAL: Look = { wall: '#b3b2ad', shine: 0.35 };
  const WALL: Look = { wall: '#a5a49f', shine: 0.3, glass: '#7b8a92', pane: [0.05, 0.95, 0.36, 0.98], lit: 0.4, mirror: 0.26 };
  const ring = rect(-19.3, 19.3, -30.5, 30.5);
  always.skin([[ring, 9], [ring, 149]], WALL, { bay: 3.05, floor: 4, seed: 141 });
  always.tier(ring, 149, 156, { ...METAL, glass: '#51575a', pane: [0.06, 0.94, 0.1, 0.85], lit: 0, mirror: 0.03 }, ROOF, { bay: 3.05, floor: 7 });
  const hall = grown(ring, -3);
  always.skin([[hall, -3], [hall, 9]], LOBBY, { bay: 3.05, floor: 9, from: 0 });
  always.cap(ring, 9, METAL, true);
  always.ribs([[ring, -3], [ring, 9.1]], 1.2, 0.02, METAL, { bay: 9.15 });
  near.ribs([[ring, 9], [ring, 156.3]], 0.3, 0.5, METAL, { bay: 3.05 });
  sawtooth(near, ring, 9, 149, 4, 1.35, 0.42, METAL);
  plant(near, [-10, 10, -16, 14], 155, 3.2);
}

/** One Sansome Street: grey granite and glass with rounded corners, behind the front of an old bank. */
export function sansome1({ always, near }: Parts) {
  const GRANITE: Look = { wall: '#a9a9a8' };
  const WALL: Look = { wall: '#a3a3a3', glass: '#7d8b94', pane: [0.2, 0.8, 0.34, 0.86], bars: 2, lit: 0.38, mirror: 0.28 };
  const [x0, x1, y0, y1, r] = [-15, 22.4, -14.2, 18.9, 4.2];
  const turn = (x: number, y: number, a: number): Point[] => [0, 1, 2, 3, 4].map((k) => [x + Math.cos(a + (k * Math.PI) / 8) * r, y + Math.sin(a + (k * Math.PI) / 8) * r]);
  const ring = [...turn(x1 - r, y1 - r, 0), ...turn(x0 + r, y1 - r, Math.PI / 2), ...turn(x0 + r, y0 + r, Math.PI), ...turn(x1 - r, y0 + r, -Math.PI / 2)];
  const o = { bay: 3, floor: 4, from: 0, smooth: true };
  always.skin([[ring, -4], [ring, 160]], WALL, { ...o, seed: 151 });
  always.cap(ring, 160, ROOF);
  const top = grown(ring, -1.8);
  always.skin([[top, 160], [top, 170.2]], WALL, { ...o, seed: 152 });
  always.cap(top, 169.4, ROOF);
  floors(near, () => ring, 12.4, 160, 4, 0.16, 1.1, GRANITE);
  near.ledge(ring, 159.4, 0.4, 1.4, GRANITE);
  near.ledge(top, 169.6, 0.3, 1.2, GRANITE);
  plant(near, [-3, 11, -4, 9], 169.4, 2.4);
}

/** The Hilton's tall tower: rooms set in between two smooth aluminium sides, under nine wider floors and a bar. */
export function hilton({ always, near }: Parts) {
  const METAL: Look = { wall: '#c2c1bc', shine: 0.35 };
  const SIDE: Look = { wall: '#bab9b4', shine: 0.3, glass: '#707b81', pane: [0.36, 0.64, 0.3, 0.74], lit: 0.26, mirror: 0.2 };
  const ROOMS: Look = { wall: '#9a9994', shine: 0.2, glass: '#7f8c93', pane: [0.06, 0.94, 0.24, 0.92], bars: 2, lit: 0.34, mirror: 0.24 };
  const [WIDE, TOP, FLOOR] = [121, 150, 3.2];
  const ring: Point[] = [[-13.7, -23.9], [7.7, -23.9], [7.7, -3], [5.5, -3], [5.5, 17.2], [-13.7, 17.2], [-13.7, 9.5], [-11.2, 9.5], [-11.2, -16.2], [-13.7, -16.2]];
  // Hotel rooms look out from the parts set back, one of them on each side.
  const set = [3, 7];
  always.skin([[ring, -5], [ring, WIDE]], SIDE, { bay: 3.7, floor: FLOOR, from: 0, seed: 161, gaps: set });
  always.skin([[ring, -5], [ring, WIDE]], ROOMS, { bay: 3.7, floor: FLOOR, from: 0, seed: 162, gaps: ring.map((_, i) => i).filter((i) => !set.includes(i)) });
  const crown = rect(-13.7, 7.7, -23.9, 17.2);
  always.cap(crown, WIDE, METAL, true);
  always.skin([[crown, WIDE], [crown, 144]], ROOMS, { bay: 3.7, floor: FLOOR, seed: 163 });
  always.tier(crown, 144, TOP, { ...ROOMS, pane: [0.03, 0.97, 0.06, 0.8], lit: 0.75 }, ROOF, { bay: 3.7, floor: 6, seed: 164 });
  // Balconies, on every other floor.
  for (let y = 12.8; y < WIDE - 3; y += FLOOR * 2) {
    near.box(5.4, 7.5, -2.9, 17.1, y - 0.12, y + 0.12, METAL);
    near.box(7.4, 7.5, -2.9, 17.1, y, y + 1.05, { ...METAL, wall: '#8d8d89' });
  }
  for (const y of [WIDE - 0.3, 143.7, TOP - 0.6]) near.ledge(crown, y, 0.3, 0.7, METAL);
  near.ribs([[crown, WIDE], [crown, TOP]], 0.3, 0.22, METAL, { bay: 3.7 });
  near.box(-9, 3, -14, 8, TOP - 1, TOP + 3.2, PLANT);
}
