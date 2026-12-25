import * as THREE from 'three';
import { toLocal } from '../geo/geometry.ts';
import type { Place, Point } from '../geo/types.ts';
import type { Made, Tools } from './landmarks.ts';
import type { Moment } from './layer.ts';
import { grown, type Level, type Look, outward, rect, Shell, shellMaterial } from './shell.ts';
import type { Sight } from './sights.ts';
import { STANDS, type Tower, waysOf } from './tower-ids.ts';

/**
 * San Francisco's best known skyscrapers. Each is modelled in its own frame, x along and y across, from
 * its outline on the map. `always` is what you see from anywhere, `near` is added close by and `far` takes
 * its place further off.
 */
interface Parts {
  always: Shell;
  near: Shell;
  far: Shell;
}

const PI = Math.PI;
const DOWNTOWN: [number, number] = [37.7936, -122.3975];
/** How the streets run: north of Market, and south of it. */
const NORTH = 0.161;
const SOUTH = -PI / 4;

const ROOF: Look = { wall: '#8b8a86' };
const PLANT: Look = { wall: '#77797a', shine: 0.2 };
const WHITE: Look = { wall: '#e6e9ea', shine: 0.35 };
const LOBBY: Look = { wall: '#9da2a4', glass: '#dcc3a0', pane: [0.03, 0.97, 0.02, 0.97], lit: 0.38, mirror: 0.24, kind: 'steady', shine: 0.5 };
const BEACON: Look = { wall: '#701512', glass: '#ff2a18', pane: [0, 1, 0, 1], lit: 0.9, mirror: 0.05, kind: 'steady' };

const circle = (n: number, r: (a: number, k: number) => number): Point[] => Array.from({ length: n }, (_, k) => {
  const a = (k / n) * PI * 2;
  return [Math.cos(a) * r(a, k), Math.sin(a) * r(a, k)];
});
const rise = (from: number, to: number, steps: number) => Array.from({ length: steps + 1 }, (_, i) => from + ((to - from) * i) / steps);
/** Ledges at every floor. */
function floors(s: Shell, ring: (y: number) => Point[], from: number, to: number, tall: number, out: number, thick: number, look: Look, gaps: number[] = []) {
  for (let y = from; y < to - 0.1; y += tall) s.ledge(ring(y), y - thick / 2, out, thick, look, gaps);
}
/** Machine rooms on a flat roof, and the rail that window cleaners hang from. */
function plant(s: Shell, [x0, x1, y0, y1]: number[], y: number, tall: number, look = PLANT) {
  s.box(x0, x1, y0, y1, y - 1, y + tall, look);
  const [w, d] = [(x1 - x0) / 5, (y1 - y0) / 4];
  s.box(x0 + w, x0 + w * 2.4, y0 + d, y0 + d * 2.6, y + tall - 0.1, y + tall + 1.6, ROOF);
}

/** Salesforce Tower's shape, shared by its walls and the fins outside them. */
const pearl = () => {
  const [TOP, CROWN, FLOOR] = [326, 296, 4.62];
  const size = (y: number) => 26.3 * (1 - 0.36 * Math.max(0, (y / TOP - 0.18) / 0.82) ** 1.55);
  // A square with generous corners.
  const ring = (y: number, out = 0) => circle(64, (a) => (size(y) + out) / (Math.abs(Math.cos(a)) ** 4.2 + Math.abs(Math.sin(a)) ** 4.2) ** (1 / 4.2));
  const levels = (ys: number[], out = 0): Level[] => ys.map((y) => [ring(y, out), y]);
  const PEARL: Look = { wall: '#dce2e6', shine: 0.45 };
  // The crown is open at the top, with a slot down the middle of each side.
  const slots = [0, 16, 32, 48].flatMap((k) => [(k + 63) % 64, k]);
  return { TOP, CROWN, FLOOR, ring, levels, PEARL, slots };
};

function salesforce({ always, near, far }: Parts) {
  const { TOP, CROWN, FLOOR, ring, levels, PEARL, slots } = pearl();
  const GLASS: Look = { wall: '#c9d1d6', shine: 0.4, glass: '#c3d6e0', pane: [0.09, 0.91, 0.2, 0.93], lit: 0.34, mirror: 0.34 };
  const PANELS: Look = { wall: '#d5dbde', shine: 0.35, pane: [0, 1, 0, 1], lit: 0.62, kind: 'picture' };
  const shaft = { bay: 1.5, floor: FLOOR, smooth: true, seed: 3 };
  near.skin(levels(rise(14, CROWN, 14)), GLASS, shaft);
  // Far off the fins are too fine to draw, so the wall between the windows is as wide and white as they look.
  far.skin(levels(rise(14, CROWN, 14)), { ...GLASS, wall: '#f0f4f6', pane: [0.2, 0.8, 0.3, 0.86] }, shaft);
  always.cap(ring(CROWN), CROWN, ROOF);
  always.box(-8, 8, -8, 8, CROWN, 318, { wall: '#aab3b8', shine: 0.3 });
  // A tall glass hall behind round columns.
  always.skin(levels([-4, 14], -3), LOBBY, { bay: 3, floor: 18, smooth: true });
  always.cap(ring(14), 14, WHITE, true);
  always.ledge(ring(13.4), 13.4, 1.4, 0.7, PEARL);
  always.ribs(levels([-4, 14], -0.9), 0.95, 0.8, PEARL, { bay: 9, only: (i) => i % 4 === 2 });
  // The way across to the park on the roof of the transit centre.
  always.box(-4.5, 4.5, -36, -25, 18.8, 20.28, PEARL);
  near.skin([[rect(-4.3, 4.3, -36, -25.5), 20.3], [rect(-4.3, 4.3, -36, -25.5), 23.8]], { ...LOBBY, lit: 0.25 }, { bay: 2.1, floor: 3.5 });
  near.cap(rect(-4.6, 4.6, -36, -25), 23.8, PEARL);
  near.skin(levels(rise(CROWN, 324, 2), -0.55), PANELS, { bay: 1.1, floor: 1.1, smooth: true, gaps: slots });
  far.skin(levels(rise(CROWN, TOP, 2)), { ...PANELS, wall: '#f0f4f6' }, { bay: 1.1, floor: 1.1, smooth: true, gaps: slots });
}

/** Every floor has its sunshade and every mullion stands proud of the glass, up into the open crown. */
function salesforceFins(near: Shell) {
  const { TOP, CROWN, FLOOR, ring, levels, PEARL, slots } = pearl();
  floors(near, (y) => ring(y), 14 + FLOOR, CROWN - 1, FLOOR, 0.72, 0.26, PEARL);
  near.ribs(levels(rise(14, CROWN, 7)), 0.13, 0.42, PEARL, { bay: 1.42 });
  for (let y = CROWN; y < TOP + 0.1; y += 2.31) near.ledge(ring(y), y - 0.12, 0.42, 0.24, PEARL, slots);
  near.ribs(levels(rise(CROWN, TOP + 0.6, 2)), 0.16, 0.3, PEARL, { bay: 1.1, only: (i) => !slots.includes(i) });
}

function transamerica({ always, near, far }: Parts) {
  const half = (y: number) => 26.06 * (1 - y / 260);
  const ring = (y: number, out = 0) => rect(-half(y) - out, half(y) + out, -half(y) - out, half(y) + out);
  const FLOOR = 3.93;
  const [LOW, SPIRE] = [14.6, 195.4];
  const QUARTZ: Look = { wall: '#ece8de' };
  const WALL: Look = { wall: '#ece8de', glass: '#8fa3ae', pane: [0.15, 0.85, 0.36, 0.8], lit: 0.4, mirror: 0.2 };
  const SLATS: Look = { wall: '#d3d6d6', shine: 0.35, glass: '#a99b86', pane: [0, 1, 0.05, 0.4], lit: 0.16, mirror: 0.04, kind: 'steady' };
  // Each floor has as many whole windows as fit, so its corners stay solid.
  for (let k = 0; k < 46; k++) {
    const [y0, y1] = [LOW + k * FLOOR, LOW + (k + 1) * FLOOR];
    const [h0, h1] = [half(y0), half(y1)];
    const n = Math.floor((h1 * 2 - 1.1) / 1.56);
    const w = (n * 1.56) / 2;
    for (let s = 0; s < 4; s++) {
      const [c, d] = [Math.round(Math.cos((s * PI) / 2)), Math.round(Math.sin((s * PI) / 2))];
      const at = (x: number, y: number, z: number): [number, number, number] => [x * c + z * d, y, z * c - x * d];
      always.quad(at(-w, y0, h0), at(w, y0, h0), at(w, y1, h1), at(-w, y1, h1), WALL, [s * 40, k, s * 40 + n, k, s * 40 + n, k + 1, s * 40, k + 1], 7);
      always.quad(at(-h0, y0, h0), at(-w, y0, h0), at(-w, y1, h1), at(-h1, y1, h1), QUARTZ);
      always.quad(at(w, y0, h0), at(h0, y0, h0), at(h1, y1, h1), at(w, y1, h1), QUARTZ);
    }
    near.ledge(ring(y0), y0 - 0.08, 0.16, 0.16, QUARTZ);
  }
  // The wings carry the lifts and a stair straight up as the building draws in between them.
  const JOINTS: Look = { wall: '#ece8de', glass: '#6d6a62', pane: [0, 1, 0, 0.05], lit: 0, mirror: 0.02 };
  const out = half(108) + 0.35;
  for (const s of [1, -1]) {
    const p = (x: number, y: number, z: number): [number, number, number] => [x * s, y, z * s];
    const [a, b] = [3.75, 199];
    always.quad(p(out, 106.5, a), p(out, 106.5, -a), p(out, b, -a), p(out, b, a), JOINTS, [0, 0, 1, 0, 1, 23, 0, 23]);
    for (const z of [a, -a]) always.quad(p(half(106.5) - 1.5, 106.5, z), p(out, 106.5, z), p(out, b, z), p(half(b) - 1.5, b, z), JOINTS, [0, 0, 1, 0, 1, 23, 0, 23]);
    always.quad(p(out, b, a), p(out, b, -a), p(half(212) - 0.3, 212, -a * 0.9), p(half(212) - 0.3, 212, a * 0.9), QUARTZ);
    for (const z of [a, -a]) always.quad(p(out, b, z), p(half(b) - 1.5, b, z), p(half(212) - 0.8, 212, z * 0.9), p(half(212) - 0.3, 212, z * 0.9), QUARTZ);
    // Slim windows down the outer edge.
    for (let y = 112; y < 194; y += FLOOR) near.box(...(s > 0 ? [out - 0.1, out + 0.05] : [-out - 0.05, -out + 0.1]) as [number, number], -0.5, 0.5, y, y + 1.6, { wall: '#4d565c', shine: 0.8 });
  }
  // Slatted aluminium covers the top, with a glass cap over the light.
  always.ledge(ring(SPIRE), SPIRE - 0.3, 0.3, 0.6, QUARTZ);
  far.skin([[ring(SPIRE), SPIRE], [ring(254.5), 254.5]], SLATS, { bay: 100, floor: 1.28 });
  near.skin([[ring(SPIRE, -0.45), SPIRE], [ring(254.5, -0.2), 254.5]], { ...SLATS, wall: '#7f7f7a', pane: [0, 1, 0, 1], lit: 0.1 }, { bay: 100, floor: 1.28 });
  for (let y = SPIRE; y < 254; y += 1.28) {
    near.skin([[ring(y, 0.2), y], [ring(y + 0.82, 0.02), y + 0.82]], { wall: '#d6d9d9', shine: 0.35 }, { bay: 100 });
    near.ledge(ring(y, -0.3), y, 0.5, 0.05, SLATS);
  }
  always.skin([[ring(254.5), 254.5], [ring(259.6), 259.6]], { wall: '#dfe3e2', glass: '#ffe9c4', pane: [0, 1, 0, 1], lit: 0.7, mirror: 0.25, kind: 'steady' });
  // It stands on slanted legs, in threes that spread as they rise, with a glass hall set back behind.
  const foot = half(LOW);
  always.cap(ring(LOW), LOW, QUARTZ, true);
  always.skin([[ring(LOW - 1.1), LOW - 1.1], [ring(LOW), LOW]], QUARTZ, { bay: 100 });
  always.skin([[rect(-foot + 6, foot - 6, -foot + 6, foot - 6), -4], [rect(-foot + 6, foot - 6, -foot + 6, foot - 6), LOW]], LOBBY, { bay: 2.8, floor: 9.4 });
  const wide = (foot * 2) / 5;
  for (let s = 0; s < 4; s++) {
    const [c, d] = [Math.round(Math.cos((s * PI) / 2)), Math.round(Math.sin((s * PI) / 2))];
    const at = (x: number, y: number, z: number): [number, number, number] => [x * c + z * d, y, z * c - x * d];
    for (let i = 0; i < 5; i++) {
      const x = -foot + wide * (i + 0.5);
      const base = at(x * 1.02, -3, half(0) - 0.4);
      for (const side of [-1, 1]) always.beam(base, at(x + (side * wide) / 2, LOW - 0.6, foot - 0.7), 1.25, QUARTZ, 1.05);
      always.beam(base, at(x, LOW - 0.4, foot - 6.4), 1.15, QUARTZ, 1);
    }
  }
}

/** The bays of 555 California: the real outline of its upper floors, by quarters. */
const BAYS_TOP: Point[] = [[21.2, -10.1], [18.1, -8.2], [15.1, -10.1], [11.8, -8.3], [9.2, -10.2], [5.7, -8.3], [3, -10.2], [-0.2, -8.4], [-3, -10.3], [-6.4, -8.4], [-9.3, -10.3], [-12.5, -8.3], [-15.5, -10.4], [-18.1, -8.3], [-21.3, -10.3], [-24, -8.3], [-26.2, -5.6], [-24.1, -2.5], [-26.1, 0.8], [-24, 3.6], [-26.1, 6.8], [-24, 9.6], [-21.3, 11.1], [-18.1, 9.5], [-15.4, 11.1], [-12.1, 9.6], [-9.3, 11], [-6, 9.6], [-3.3, 11.1], [0, 9.5], [2.8, 11.1], [6.2, 9.5], [8.9, 11.1], [12.3, 9.6], [15, 11.1], [18.3, 9.5], [21.3, 11.1], [23.8, 9.4], [25.7, 6.4], [23.8, 3.6], [25.7, 0.5], [23.7, -2.4], [25.7, -5.6], [23.8, -8.2]];
const BAYS_EAST: Point[] = [[30.7, 7.2], [32.8, 4], [30.5, 0.7], [32.7, -2.5], [30.7, -5.6]];
const BAYS_NORTH: Point[] = [[20.6, 15.3], [18.2, 17.6], [15, 15.9], [12.1, 18], [9.1, 15.3], [6.3, 17.8], [2.9, 15.4], [0.3, 17.9], [-2.9, 15.7], [-6, 18.1], [-9.4, 15.9], [-11.9, 18.2], [-15.5, 15.9], [-18.2, 18.2], [-21.7, 16.3]];
const CORNER: Point[] = [[35.1, 13.2], [36.7, 16], [34.6, 19.7], [30.8, 22.6], [27.9, 20.8]];
function california555({ always, near }: Parts) {
  const GRANITE: Look = { wall: '#7d5a4e', shine: 0.25 };
  const WALL: Look = { wall: '#7d5a4e', shine: 0.25, glass: '#b0907a', pane: [0.11, 0.89, 0.27, 0.95], lit: 0.4, mirror: 0.34 };
  const south = (r: Point[]) => r.map(([x, y]): Point => [x, 2.4 - y]);
  const west = (r: Point[]) => r.map(([x, y]): Point => [-x, y]);
  /** Four corners that rise unbroken, with the sides between them pushed out by a metre count. */
  const shape = (push: number): Point[] => {
    const north = BAYS_NORTH.map(([x, y]): Point => [x, y + push]);
    const east = BAYS_EAST.map(([x, y]): Point => [x + push, y]).reverse();
    const ne = CORNER;
    return outward([...east, ...ne, ...north, ...west(ne).reverse(), ...west(east).reverse(), ...south(west(ne)), ...south(north).reverse(), ...south(ne).reverse()]);
  };
  const o = { bay: 1.85, floor: 4.2, from: 13, seed: 5 };
  const [low, mid, top] = [shape(4.9), shape(0), outward(BAYS_TOP)];
  always.skin([[low, 13], [low, 168]], WALL, o);
  always.cap(low, 167.2, ROOF);
  always.skin([[mid, 167], [mid, 226]], WALL, o);
  always.cap(mid, 225.2, ROOF);
  always.skin([[top, 225], [top, 237]], { ...WALL, lit: 0.1 }, o);
  always.cap(top, 236, ROOF);
  // A deep arcade at the street.
  always.cap(low, 13, GRANITE, true);
  const hall = grown(low, -4.5).filter((_, i) => i % 2 === 0);
  always.skin([[hall, -4], [hall, 13]], { ...LOBBY, wall: '#5a4036', glass: '#9a6f45', lit: 0.4 }, { bay: 3, floor: 17 });
  always.ribs([[grown(low, -0.7), -4], [grown(low, -0.7), 13]], 0.95, 0.7, GRANITE, { bay: 90 });
  near.ribs([[low, 13], [low, 168.4]], 0.3, 0.32, GRANITE, { bay: 1.85 });
  near.ribs([[mid, 168], [mid, 226.4]], 0.3, 0.32, GRANITE, { bay: 1.85 });
  near.ribs([[top, 226], [top, 237.4]], 0.3, 0.32, GRANITE, { bay: 1.85 });
  for (const [r, y] of [[low, 13], [low, 167.4], [mid, 225.4], [top, 236.4]] as const) near.ledge(r, y, 0.4, 0.9, GRANITE);
  plant(near, [-14, 14, -4, 5], 236, 3, GRANITE);
}

function california345({ always, near }: Parts) {
  const STONE: Look = { wall: '#c9c1b4' };
  const WALL: Look = { wall: '#c9c1b4', glass: '#93a7b2', pane: [0.14, 0.86, 0.3, 0.86], bars: 2, lit: 0.36, mirror: 0.24 };
  const HOTEL: Look = { ...WALL, pane: [0.1, 0.9, 0.22, 0.88], lit: 0.3 };
  const o = { bay: 2.9, floor: 3.93, seed: 9 };
  // Offices as far as the 36th floor, then two square towers turned to face each other corner to corner.
  const body: Point[] = [[-33.6, 0.3], [-20.5, -13.2], [20.6, -13.6], [33.9, -0.4], [20.8, 12.9], [-20.4, 13.2]];
  const twin = (x: number, by = 0): Point[] => [[x - 13.3 + by, -0.1], [x, -13.4 + by], [x + 13.3 - by, -0.1], [x, 13.2 - by]];
  const [SHOULDER, TOP] = [145.4, 189];
  always.tier(body, -4, SHOULDER, WALL, ROOF, { ...o, from: 0 });
  for (const x of [-20.4, 20.5]) {
    always.tier(twin(x), SHOULDER - 1, 182, HOTEL, ROOF, { ...o, from: 0 });
    always.tier(twin(x, 2.6), 181, TOP, { ...HOTEL, lit: 0.12 }, ROOF, { ...o, from: 0 });
    near.ledge(twin(x), 181.4, 0.35, 0.8, STONE);
    near.ledge(twin(x, 2.6), TOP - 0.7, 0.35, 0.8, STONE);
    near.ribs([[twin(x), SHOULDER], [twin(x), 182]], 0.34, 0.3, STONE, { bay: 2.9 });
    plant(near, [x - 4, x + 4, -3, 3], TOP - 1, 2.6);
  }
  // Glass bridges join them at every hotel floor, open to the air in between.
  for (let k = 0; k < 9; k++) {
    const y = SHOULDER + 1.2 + k * 3.93;
    always.skin([[rect(-9.5, 9.5, -2, 2), y], [rect(-9.5, 9.5, -2, 2), y + 2.9]], { wall: '#d7dbdc', shine: 0.4, glass: '#b4c8d0', pane: [0.06, 0.94, 0.12, 0.9], lit: 0.45, mirror: 0.25 }, { bay: 2.4, floor: 2.9 });
    always.cap(rect(-9.5, 9.5, -2, 2), y + 2.9, STONE);
    always.cap(rect(-9.5, 9.5, -2, 2), y, STONE, true);
  }
  // The pair of pinnacles that give it its nickname, the tweezers.
  for (const [x, z] of [[-2.8, 0.3], [2.75, -0.1]] as const) {
    const sq = (r: number): Point[] => [[x - r, z], [x, z - r], [x + r, z], [x, z + r]];
    always.skin([[sq(1.9), 146], [sq(1.5), 194], [sq(0.14), 212]], { wall: '#d3cec4', shine: 0.2 }, { bay: 90 });
    near.beam([x, 211, -z], [x, 220, -z], 0.12, WHITE);
  }
  near.ribs([[body, 0], [body, SHOULDER]], 0.34, 0.3, STONE, { bay: 2.9 });
  near.ledge(body, SHOULDER - 0.7, 0.45, 0.9, STONE);
}

function fremont181({ always, near }: Parts) {
  const STEEL: Look = { wall: '#dfe3e4', shine: 0.3 };
  const WALL: Look = { wall: '#aab3b8', shine: 0.5, glass: '#a9c0cb', pane: [0.03, 0.97, 0.1, 0.97], bars: 2, lit: 0.36, mirror: 0.33 };
  const FLATS: Look = { ...WALL, glass: '#b6cad2', lit: 0.28 };
  // The corners fold in and out as it climbs, and the braces follow the folds.
  const ring = (cut: number, by: number): Point[] => {
    const [x0, x1, y0, y1] = [-13.1 + by, 22.6 - by, -19.1 + by * 0.8, 7.4 - by * 0.6];
    return [[x0 + cut, y0], [x1 - cut, y0], [x1, y0 + cut], [x1, y1 - cut], [x1 - cut, y1], [x0 + cut, y1], [x0, y1 - cut], [x0, y0 + cut]];
  };
  const [BELT, NECK, HOME, ROOFTOP] = [76, 152, 160, 213];
  const lower: Level[] = [[ring(1, 0), 12], [ring(10.5, 0.9), BELT], [ring(1, 1.8), NECK]];
  const upper: Level[] = [[ring(1, 1.8), HOME], [ring(10, 3.2), ROOFTOP]];
  always.skin(lower, WALL, { bay: 3, floor: 3.9, from: 12, seed: 13 });
  always.skin(upper, FLATS, { bay: 3, floor: 3.55, from: HOME, seed: 14 });
  always.cap(ring(1, 1.8), NECK, ROOF);
  always.cap(ring(1, 1.8), HOME, STEEL, true);
  // An open terrace at the 39th floor, where the offices stop.
  always.skin([[ring(2, 6), NECK], [ring(2, 6), HOME]], { ...FLATS, lit: 0.4 }, { bay: 3, floor: 4 });
  always.skin([[ring(1, 4), -4], [ring(1, 4), 12]], LOBBY, { bay: 3, floor: 16 });
  always.cap(ring(1, 0), 12, STEEL, true);
  // The narrower part beside it goes no higher than the offices.
  always.tier(rect(-12.4, 11.5, 5, 21), -4, NECK - 1, WALL, ROOF, { bay: 3, floor: 3.9, from: 12, seed: 15 });
  // Its top is cut off at a slant, rising to the corner that carries the spire.
  const top = ring(10, 3.2);
  const high = (p: Point) => 217 + ((p[0] + 13) / 35) * 9 + ((7 - p[1]) / 26) * 2;
  const GLAZED: Look = { wall: '#c7d0d4', shine: 0.5, glass: '#c2d5dc', pane: [0.04, 0.96, 0, 1], lit: 0.12, mirror: 0.3, kind: 'steady' };
  top.forEach((p, i) => {
    const q = top[(i + 1) % top.length];
    always.quad([p[0], ROOFTOP, -p[1]], [q[0], ROOFTOP, -q[1]], [q[0], high(q), -q[1]], [p[0], high(p), -p[1]], GLAZED, [0, 0, 6, 0, 6, 1, 0, 1]);
    always.beam([p[0], high(p), -p[1]], [q[0], high(q), -q[1]], 0.7, STEEL);
  });
  always.cap(top, ROOFTOP + 0.5, ROOF);
  plant(always, [-4, 12, -12, 0], ROOFTOP, 5);
  always.beam([18.2, ROOFTOP, 6], [18.2, 236, 6], 1.1, STEEL, 0.6);
  always.beam([18.2, 236, 6], [18.2, 244.4, 6], 0.6, STEEL, 0.12);
  // Braces
  const run = (levels: Level[], w: number) => {
    for (let k = 1; k < levels.length; k++) {
      const [[a, y0], [b, y1]] = [levels[k - 1], levels[k]];
      a.forEach((p, i) => always.beam([p[0], y0, -p[1]], [b[i][0], y1, -b[i][1]], w, STEEL));
    }
  };
  run(lower.map(([r, y]) => [grown(r, 0.35), y]), 1.35);
  run(upper.map(([r, y]) => [grown(r, 0.3), y]), 1.1);
  const legs = ring(1, 0);
  for (const i of [0, 1, 2, 3, 4, 5, 6, 7]) always.beam([legs[i][0], -3, -legs[i][1]], [legs[i][0], 12.4, -legs[i][1]], 1.5, STEEL);
  for (const [r, y] of [[ring(10.5, 0.9), BELT], [ring(1, 1.8), NECK - 0.4], [ring(1, 1.8), HOME], [ring(1, 0), 12]] as const) always.ledge(r, y - 0.5, 0.7, 1, STEEL);
  // Each floor's glass leans out a little over the one below.
  const within = (levels: Level[], y: number) => {
    const k = levels.findIndex(([, h], i) => i > 0 && y <= h);
    const [[a, y0], [b, y1]] = [levels[k - 1], levels[k]];
    const t = (y - y0) / (y1 - y0);
    return a.map((p, i): Point => [p[0] + (b[i][0] - p[0]) * t, p[1] + (b[i][1] - p[1]) * t]);
  };
  floors(near, (y) => within(lower, y), 15.9, NECK - 1, 3.9, 0.3, 0.2, STEEL);
  floors(near, (y) => within(upper, y), HOME + 3.55, ROOFTOP, 3.55, 0.3, 0.2, STEEL);
  floors(near, () => rect(-12.4, 11.5, 5, 21), 15.9, NECK - 2, 3.9, 0.3, 0.2, STEEL);
}

function millennium({ always, near }: Parts) {
  const ring = outward([[-24.2, -15.6], [-13.9, -15.7], [-13.9, -18.7], [23.5, -19.2], [24, 12], [10.1, 12.1], [8.7, 14.2], [-11.6, 14.3], [-12.9, 12.3], [-22.9, 12.4], [-23.1, 1.1], [-24, 1.1]]);
  const FRAME: Look = { wall: '#b9c3c8', shine: 0.45 };
  const WALL: Look = { wall: '#8fa0a9', shine: 0.45, glass: '#9fbac8', pane: [0.04, 0.96, 0.14, 0.98], bars: 2, lit: 0.3, mirror: 0.36 };
  const top = grown(ring, -2.4);
  always.skin([[ring, 7], [ring, 183]], WALL, { bay: 2.9, floor: 3.2, seed: 17 });
  always.cap(ring, 182.2, ROOF);
  always.skin([[ring, -4], [ring, 7]], LOBBY, { bay: 2.9, floor: 11 });
  // The last floors step in behind a taller screen of glass.
  always.skin([[top, 182], [top, 197]], { ...WALL, glass: '#bdd2dc', pane: [0.04, 0.96, 0.03, 0.98], lit: 0.24 }, { bay: 2.9, floor: 5, seed: 18 });
  always.cap(top, 195, ROOF);
  plant(always, [-9, 9, -8, 3], 195, 1.4);
  near.ledge(ring, 6.6, 1.1, 0.5, FRAME);
  near.ledge(top, 196.6, 0.3, 0.5, FRAME);
  floors(near, () => ring, 10.2, 184, 3.2, 0.14, 0.24, FRAME);
  near.ribs([[ring, 7], [ring, 184]], 0.16, 0.26, FRAME, { bay: 2.9 });
}

function california101({ always, near }: Parts) {
  const STONE: Look = { wall: '#b7a294', shine: 0.15 };
  const WALL: Look = { wall: '#b7a294', shine: 0.15, glass: '#8d9ba3', pane: [0.05, 0.95, 0.34, 0.97], lit: 0.4, mirror: 0.24 };
  // A drum of narrow facets, like the edge of a coin.
  const saw = circle(144, (_, k) => (k % 2 ? 27.5 : 28.6));
  const [LOW, TOP] = [19, 183];
  always.skin([[saw, LOW], [saw, TOP]], WALL, { bay: 1.5, floor: 3.72, from: LOW, seed: 21 });
  always.cap(saw, TOP - 1.4, ROOF);
  always.cap(saw, LOW, STONE, true);
  const inner = circle(48, () => 18);
  always.skin([[inner, TOP - 2], [inner, TOP + 1.6]], PLANT, { smooth: true, bay: 90 });
  always.cap(inner, TOP + 1.6, ROOF);
  // At street level it stands on columns round a glass hall, whose roof comes down towards the plaza in steps.
  const hall = circle(48, () => 23.5);
  always.skin([[hall, -4], [hall, LOW]], LOBBY, { smooth: true, bay: 3, floor: 11.5 });
  for (let k = 0; k < 24; k++) {
    const a = ((k + 0.5) / 24) * PI * 2;
    always.beam([Math.cos(a) * 26.6, -4, Math.sin(a) * 26.6], [Math.cos(a) * 26.6, LOW + 0.3, Math.sin(a) * 26.6], 1.5, STONE);
  }
  const GLAZING: Look = { ...LOBBY, wall: '#a9b1b4', glass: '#c2b49c', lit: 0.3, mirror: 0.34, pane: [0.05, 0.95, 0.04, 0.96] };
  const a0 = 0.79;
  for (let k = 0; k < 4; k++) {
    // Each step reaches further out and lower than the last.
    const [out, high] = [33 + k * 4.6, 16.5 - k * 3.2];
    const at = (r: number, s: number): Point => [-Math.cos(a0) * r - Math.sin(a0) * s, Math.sin(a0) * r - Math.cos(a0) * s];
    const step = outward([at(20, -20), at(out, -20), at(out, 20), at(20, 20)]);
    always.skin([[step, -4], [step, high]], GLAZING, { bay: 2.3, floor: 3.2, from: 0 });
    always.cap(step, high, { wall: '#93a4ad', shine: 0.8 });
    near.ledge(step, high - 0.3, 0.2, 0.35, WHITE);
  }
  for (const y of [LOW, TOP - 0.8]) always.ledge(circle(72, () => 28.2), y, 0.7, 0.9, STONE);
  near.ribs([[saw, LOW], [saw, TOP]], 0.12, 0.14, STONE, { bay: 90, only: (i) => i % 2 === 0 });
}

/** The four slabs of the Embarcadero Center, each a stack of thin blocks that stop at different heights. */
type Block = [x0: number, x1: number, y0: number, y1: number, high: number];
const SLABS: Block[][] = [
  [[-36.3, 36.4, -5.1, 5.4, 173], [-36.3, 28.1, 5.4, 10.9, 147], [-24.1, 17.6, 10.9, 16, 122.5], [-30, 38.8, -11.5, -5.1, 147], [-17.8, 19.1, -17, -11.5, 122.5]],
  [[-38.1, 37.1, -7, 5.5, 130], [-38, 41.1, 5.5, 16, 101.5], [-30, 40.9, -17.9, -7, 101.5]],
  [[-36.7, 39.3, -4.2, 7.2, 130], [-39.2, 39.4, 7.2, 16.5, 101.5], [-39.8, 32.8, -18, -4.2, 101.5]],
  [[-31.8, 31.7, -5.5, 5.9, 173.7], [-30, 28.7, 5.9, 12.8, 160], [-24.5, 26.9, 12.8, 18.3, 150], [-30.4, 28.9, -11.8, -5.5, 160], [-30.4, 26.4, -19.2, -11.8, 150]],
];
const embarcadero = (which: number) => ({ always, near }: Parts) => {
  const CONCRETE: Look = { wall: '#b3a898' };
  const WALL: Look = { wall: '#b3a898', glass: '#8c9aa1', pane: [0.24, 0.82, 0.24, 0.86], lit: 0.42, mirror: 0.18 };
  for (const [i, [x0, x1, y0, y1, high]] of SLABS[which].entries()) {
    const r = rect(x0, x1, y0, y1);
    always.tier(r, -4, high, WALL, ROOF, { bay: 1.85, floor: 3.8, from: 0, seed: 25 + which * 5 + i });
    // The rough concrete stands out in fins from top to bottom, and only on walls you can see.
    const open = (side: number) => i === 0 || side !== (y0 >= 5 ? 0 : 2);
    near.ribs([[r, 0], [r, high - 4.4]], 0.42, 0.42, CONCRETE, { bay: 1.85, only: open });
    always.skin([[grown(r, 0.12), high - 4.4], [grown(r, 0.12), high]], CONCRETE, { bay: 90 });
    if (!i) plant(near, [x0 + 12, x1 - 12, y0 + 2.5, y1 - 2.5], high - 1, 3, CONCRETE);
  }
};

function rincon({ always, near }: Parts) {
  const ring = outward([[15.2, -5.1], [11.4, 2.3], [5.9, 8.8], [1.3, 12], [-3.8, 14.1], [-7.8, 14.2], [-11.2, 13.6], [-13.4, 11.4], [-14.7, 8.5], [-15, 4.5], [-13.2, 0.7], [-15.8, -1.4], [-13.4, -3.8], [-9.9, -7.1], [-6, -10.8], [-2.7, -14], [-0.5, -15], [2.2, -16.1], [4.2, -16.5]]);
  slim({ always, near }, ring, 182, 195, 31);
}
function harrison({ always, near }: Parts) {
  const ring = outward([[-5.9, 14.6], [-17.9, 2.6], [-15.4, -1.9], [-12.1, -6.4], [-9.4, -9.2], [-4.5, -13.5], [-0.7, -14.9], [2.4, -15.8], [7, -15.8], [10.1, -14.6], [12.1, -11.8], [12.8, -9.2], [12.2, -4], [12.1, -1.9], [14.4, 1], [11.9, 3.4], [8.1, 7.2], [-1.1, 12]]);
  slim({ always, near }, ring, 153, 165, 32);
}
/** The two flats of One Rincon Hill: curved glass, white floor edges and a crown that hides the water tanks. */
function slim({ always, near }: Omit<Parts, 'far'>, ring: Point[], shoulder: number, top: number, seed: number) {
  const EDGE: Look = { wall: '#dfe2e1', shine: 0.2 };
  const WALL: Look = { wall: '#d5dada', shine: 0.2, glass: '#a5c1c6', pane: [0.03, 0.97, 0.15, 1], bars: 2, lit: 0.3, mirror: 0.32 };
  always.skin([[ring, -4], [ring, shoulder]], WALL, { bay: 3, floor: 3.15, from: 0, seed });
  always.cap(ring, shoulder - 0.8, ROOF);
  const inner = grown(ring, -2.2);
  always.skin([[inner, shoulder - 1], [inner, top]], { ...WALL, pane: [0.04, 0.96, 0.04, 0.96], lit: 0.12, kind: 'steady' }, { bay: 3, floor: 6 });
  always.cap(inner, top - 1.4, ROOF);
  always.ledge(inner, top - 0.7, 0.5, 0.7, EDGE);
  always.ledge(ring, shoulder - 0.5, 0.4, 0.8, EDGE);
  floors(near, () => ring, 3.15, shoulder - 1, 3.15, 0.3, 0.42, EDGE);
}

const lumina = (ring: Point[], top: number, seed: number) => ({ always, near }: Parts) => {
  const EDGE: Look = { wall: '#e3e4e1', shine: 0.15 };
  const WALL: Look = { wall: '#dcdedb', shine: 0.2, glass: '#a9c3cb', pane: [0.02, 0.98, 0.16, 1], bars: 2, lit: 0.3, mirror: 0.32 };
  const out = outward(ring);
  always.skin([[out, 6], [out, top - 5]], WALL, { bay: 3, floor: 3.05, smooth: true, seed });
  always.skin([[out, -4], [out, 6]], LOBBY, { bay: 3, floor: 10, smooth: true });
  always.cap(out, top - 5.8, ROOF);
  const inner = grown(out, -3);
  always.skin([[inner, top - 6], [inner, top]], { ...WALL, pane: [0.04, 0.96, 0.05, 0.9], lit: 0.2 }, { bay: 3, floor: 6, smooth: true, seed });
  always.cap(inner, top - 0.8, ROOF);
  always.ledge(out, top - 5.6, 0.5, 0.7, EDGE);
  floors(near, () => out, 6, top - 6, 3.05, 0.55, 0.36, EDGE);
};
const LUMINA_1: Point[] = [[-6.8, 19.7], [-3.9, 21.9], [0.3, 21.6], [4.1, 20.7], [8.1, 19.1], [11.2, 15], [15.7, 8.3], [21.7, 3.5], [21.7, -1.7], [18.5, -6.4], [7.8, -16.4], [7, -19.4], [5.1, -21.3], [1.3, -22.2], [-4.9, -20.5], [-9.7, -16.7], [-14, -11.9], [-16.9, -7.2], [-20.3, -5.5], [-21.4, -3], [-21.6, 0], [-18.3, 7.1], [-14, 12.7], [-8.8, 15.7]];
const LUMINA_2: Point[] = [[-0.2, 22.1], [3.8, 21.5], [7.9, 18.6], [11.7, 14.8], [14.8, 9.9], [17.2, 7.2], [20.1, 5.8], [21.3, 1.5], [20.6, -2.8], [15.3, -10.4], [7.1, -16.6], [6, -19.6], [3, -21.6], [-0.2, -21.8], [-3.6, -21.2], [-9.9, -15], [-12.5, -11.6], [-14.9, -7.8], [-17.9, -7], [-20.2, -4.3], [-21, -0.7], [-19.7, 3.9], [-17.1, 9.2], [-6.1, 16.9], [-5.1, 20], [-2.7, 21.5]];

function park({ always, near }: Parts) {
  const FRAME: Look = { wall: '#c3cbce', shine: 0.5 };
  const WALL: Look = { wall: '#9ba9b0', shine: 0.5, glass: '#a7bfca', pane: [0.03, 0.97, 0.12, 0.98], bars: 2, lit: 0.34, mirror: 0.36 };
  const o = { bay: 3, floor: 4.1, from: 0, seed: 41 };
  const [tall, low] = [rect(-21.2, 21.2, -10, 10.1), rect(-21.1, 21.1, -23.4, -10)];
  always.tier(tall, -4, 177, WALL, ROOF, o);
  always.tier(grown(tall, -2.2), 176, 183, { ...WALL, lit: 0.1 }, ROOF, o);
  always.tier(low, -4, 94.5, WALL, ROOF, { ...o, seed: 42 });
  for (const [r, top] of [[tall, 177], [low, 94.5]] as const) {
    floors(near, () => r, 4.1, top - 0.5, 4.1, 0.2, 0.26, FRAME);
    near.ribs([[r, 0], [r, top]], 0.18, 0.4, FRAME, { bay: 3, only: (i) => r === tall || i !== 2 });
    near.ledge(r, top - 0.6, 0.4, 0.8, FRAME);
  }
}

function fremont50({ always, near }: Parts) {
  const STONE: Look = { wall: '#cbbfae' };
  const WALL: Look = { wall: '#cbbfae', glass: '#8fa1aa', pane: [0.16, 0.84, 0.26, 0.88], lit: 0.38, mirror: 0.24 };
  // Its corners are cut back in steps, and more so towards the top.
  const ring = (by: number): Point[] => {
    const [hx, hy, a, b] = [26 - by, 19 - by * 0.7, 3 + by, 4.4 + by];
    return [[-hx + b, -hy], [hx - b, -hy], [hx - b, -hy + a * 0.6], [hx - a * 0.5, -hy + a * 0.6], [hx - a * 0.5, -hy + b], [hx, -hy + b], [hx, hy - b], [hx - a * 0.5, hy - b], [hx - a * 0.5, hy - a * 0.6], [hx - b, hy - a * 0.6], [hx - b, hy], [-hx + b, hy], [-hx + b, hy - a * 0.6], [-hx + a * 0.5, hy - a * 0.6], [-hx + a * 0.5, hy - b], [-hx, hy - b], [-hx, -hy + b], [-hx + a * 0.5, -hy + b], [-hx + a * 0.5, -hy + a * 0.6], [-hx + b, -hy + a * 0.6]];
  };
  const o = { bay: 1.75, floor: 4.05, from: 9, seed: 45 };
  always.skin([[ring(0), -4], [ring(0), 9]], { ...LOBBY, wall: '#b9ab99', pane: [0.12, 0.88, 0.02, 0.9] }, { bay: 5.2, floor: 13 });
  [[0, 9, 158], [2, 157, 170], [4.4, 169, 183]].forEach(([by, y0, y1]) => {
    const r = ring(by);
    always.tier(r, y0, y1, WALL, ROOF, o);
    near.ribs([[r, y0], [r, y1 + 0.4]], 0.42, 0.34, STONE, { bay: 1.75 });
    near.ledge(r, y1 - 0.8, 0.45, 0.9, STONE);
  });
  plant(near, [-10, 10, -6, 6], 182, 2.5, STONE);
}

function montgomery44({ always, near }: Parts) {
  const METAL: Look = { wall: '#c9ccca', shine: 0.4 };
  const WALL: Look = { wall: '#a9aeae', shine: 0.35, glass: '#87959c', pane: [0.1, 0.9, 0.3, 0.98], lit: 0.4, mirror: 0.24 };
  // Two wings that meet at a corner, clad in aluminium from top to bottom.
  const ring = outward([[-23, -24.7], [-3.9, -24.7], [-3.9, 3.9], [26.9, 3.9], [26.8, 24.4], [-23, 24.4]]);
  always.skin([[ring, 7], [ring, 166]], WALL, { bay: 1.55, floor: 3.85, seed: 51 });
  always.cap(ring, 7, METAL, true);
  always.skin([[grown(ring, 0.1), 166], [grown(ring, 0.1), 172]], { wall: '#b4b8b7', shine: 0.35, glass: '#5b6163', pane: [0.3, 0.7, 0.1, 0.9], lit: 0, mirror: 0.03 }, { bay: 1.55, floor: 6 });
  always.cap(ring, 171, ROOF);
  plant(near, [-18, -8, -12, 14], 171, 3);
  near.ribs([[ring, 7], [ring, 172.4]], 0.24, 0.42, METAL, { bay: 1.55 });
  near.beam([-13, 172, 0], [-13, 180.8, 0], 0.35, WHITE, 0.1);
}

/** A row of slender stone finials along the top of a wall. */
function finials(s: Shell, ring: Point[], y: number, tall: number, bay: number, look: Look) {
  ring.forEach((p, i) => {
    const q = ring[(i + 1) % ring.length];
    const n = Math.max(1, Math.round(Math.hypot(q[0] - p[0], q[1] - p[1]) / bay));
    for (let k = 0; k < n; k++) {
      const [x, z] = [p[0] + ((q[0] - p[0]) * k) / n, p[1] + ((q[1] - p[1]) * k) / n];
      s.beam([x, y - 0.6, -z], [x, y + tall * (k ? 0.7 : 1), -z], 0.8, look, 0.12);
    }
  });
}

function russ({ always, near }: Parts) {
  const TERRACOTTA: Look = { wall: '#cdc0a8' };
  const WALL: Look = { wall: '#c7b9a0', glass: '#7f8a8e', pane: [0.26, 0.74, 0.2, 0.74], lit: 0.34, mirror: 0.14 };
  const o = { bay: 1.75, floor: 3.95, from: 0 };
  // A full block of wings that climb in stages to the tower in the middle.
  const main = rect(-9.8, 9, -17.3, 15.1);
  const cross = outward([[-6.5, -17.3], [5.8, -17.3], [5.8, -13.2], [9, -13.2], [9, 11.1], [5.2, 11.1], [5.2, 15.1], [-6.5, 15.1], [-6.5, 10.6], [-9.8, 10.6], [-9.8, -13.1], [-6.5, -13.1]]);
  const stages: [Point[], number, number][] = [
    [rect(-37, 8.9, 20.1, 40.6), -5, 56], [rect(-29.7, 9.1, -42.3, -21.5), -5, 56],
    [rect(-9.9, 9, 15, 20.2), -5, 77], [rect(-9.5, 9.1, -21.6, -17.2), -5, 77],
    [rect(-29.8, -9.7, -6.6, 5.2), -5, 84], [main, -5, 94.5], [cross, 93.6, 121], [grown(cross, -1.6), 120, 127.4],
  ];
  stages.forEach(([r, y0, y1], i) => {
    always.tier(r, y0, y1, WALL, ROOF, { ...o, seed: 55 + i });
    near.ribs([[r, y0], [r, y1 + 0.5]], 0.52, 0.42, TERRACOTTA, { bay: 1.75 });
    near.ledge(r, y1 - 1.2, 0.5, 0.7, TERRACOTTA);
    finials(near, r, y1, i > 5 ? 4 : 2.8, 5.2, TERRACOTTA);
  });
  always.tier(rect(-4.5, 3.6, -5.4, 2.6), 126.5, 130, { ...WALL, lit: 0.1 }, ROOF, o);
  always.beam([-1.9, 129.5, 1.4], [-1.9, 136, 1.4], 2.2, TERRACOTTA, 0.2);
}

function shellBuilding({ always, near }: Parts) {
  const TERRACOTTA: Look = { wall: '#bda68a' };
  const WALL: Look = { wall: '#b39b7e', glass: '#7b8386', pane: [0.24, 0.76, 0.18, 0.76], lit: 0.34, mirror: 0.14 };
  const RIM: Look = { wall: '#cbb698' };
  const ring = (by: number) => rect(-13.4 + by, 13.3 - by, -13.2 + by, 13.2 - by);
  // Slender and stepped, all in sepia terracotta.
  const stages = [[0, -5, 88], [1.7, 87, 100], [3.6, 99, 108.5], [5.6, 107.5, 115.2]];
  stages.forEach(([by, y0, y1], i) => {
    const r = ring(by);
    always.tier(r, y0, y1, WALL, ROOF, { bay: 1.68, floor: 3.9, from: 0, seed: 65 + i });
    near.ribs([[r, y0], [r, y1 + 1]], 0.6, 0.46, TERRACOTTA, { bay: 1.68 });
    near.ledge(r, y1 - 0.9, 0.5, 0.8, RIM);
    finials(near, r, y1, 2.2, 3.4, RIM);
  });
}

function pacbell({ always, near }: Parts) {
  const STONE: Look = { wall: '#d2cfc5' };
  const WALL: Look = { wall: '#c4c1b7', glass: '#76828a', pane: [0.22, 0.78, 0.2, 0.8], lit: 0.34, mirror: 0.15 };
  const o = { bay: 1.8, floor: 3.95, from: 0 };
  // An L of offices, with the tower stepping back above its front on New Montgomery Street.
  const base = outward([[29.7, 17.3], [29.7, -1.6], [13.9, -1.6], [13.9, 1.8], [11.8, 1.8], [11.9, -6.1], [10.3, -6.1], [10.3, -8.6], [0.5, -8.7], [0.5, 3.8], [-4.4, 3.8], [-4.4, -27.9], [-19.1, -27.9], [-19, 17]]);
  const front = (x: number, y: number) => rect(-19 + x, 29.6 - x, -1 + y, 17.1 - y);
  const stages: [Point[], number, number][] = [[base, -4, 91], [front(4, 0.9), 90, 104], [front(8.2, 1.9), 103, 115], [front(12, 3), 114, 125.9]];
  stages.forEach(([r, y0, y1], i) => {
    always.tier(r, y0, y1, WALL, ROOF, { ...o, seed: 71 + i });
    near.ribs([[r, y0], [r, y1 + 1.1]], 0.72, 0.5, STONE, { bay: 1.8 });
    finials(near, r, y1, 2.4, 3.6, STONE);
  });
  const crown = front(13.8, 4.2);
  always.tier(crown, 125, 130, STONE, ROOF);
  always.tier(front(17, 6), 129, 132.7, STONE, ROOF);
  near.ledge(crown, 129.2, 0.5, 0.8, STONE);
  // Eight eagles keep watch round the top, each four metres tall.
  const [x0, x1, y0, y1] = [-19 + 13.8, 29.6 - 13.8, 3.2, 12.9];
  for (const [x, z] of [[x0, y0], [x1, y0], [x0, y1], [x1, y1], [(x0 * 2 + x1) / 3, y0], [(x0 + x1 * 2) / 3, y0], [(x0 * 2 + x1) / 3, y1], [(x0 + x1 * 2) / 3, y1]]) {
    const w = z > 8 ? 1 : -1;
    near.beam([x, 129.8, -z], [x, 133, -z - w * 0.25], 1.3, STONE, 0.95);
    near.beam([x, 132.9, -z - w * 0.2], [x, 133.9, -z - w * 0.6], 0.75, STONE, 0.35);
    for (const s of [-1, 1]) near.beam([x + s * 0.8, 130, -z], [x + s * 1.05, 133.1, -z + w * 0.1], 0.75, STONE, 0.3);
  }
  always.beam([5.3, 132, -8], [5.3, 140.2, -8], 0.4, STONE, 0.1);
}

function sutter450({ always, near }: Parts) {
  const CLAY: Look = { wall: '#cbbda2' };
  const WALL: Look = { wall: '#c6b79b', glass: '#7f8c90', pane: [0.1, 0.9, 0.3, 0.86], bars: 1, lit: 0.34, mirror: 0.16 };
  // Shallow bays ripple along every wall and run from the street to the top without a break.
  const plan = outward([[-19.4, -23.3], [17, -23.5], [17, -5], [6.8, -5], [6.8, 22], [-10.2, 22], [-10.2, -5.3], [-19.4, -5.3]]);
  const wavy = plan.flatMap((p, i): Point[] => {
    const q = plan[(i + 1) % plan.length];
    const l = Math.hypot(q[0] - p[0], q[1] - p[1]);
    const n = Math.max(1, Math.round(l / 4.4));
    const [tx, ty] = [(q[0] - p[0]) / l, (q[1] - p[1]) / l];
    return Array.from({ length: n }, (_, k) => k).flatMap((k) => [[0, 0], [0.12, 0], [0.32, 0.75], [0.68, 0.75], [0.88, 0]].map(([t, o]): Point => [p[0] + tx * l * ((k + t) / n) + ty * o, p[1] + ty * l * ((k + t) / n) - tx * o]));
  });
  always.skin([[wavy, -6], [wavy, 105]], WALL, { bay: 1.5, floor: 3.9, from: 5, seed: 81 });
  always.cap(plan, 104.2, ROOF);
  plant(always, [-7, 4, -16, 2], 104, 4, CLAY);
  near.ledge(wavy, 104, 0.2, 1.1, CLAY);
  near.ledge(wavy, 9, 0.25, 0.7, CLAY);
  // Panels of ornament between the windows, picked out as thin raised lines.
  for (let y = 12; y < 102; y += 3.9) near.ledge(wavy, y + 0.35, 0.1, 0.16, CLAY);
}

function hobart({ always, near }: Parts) {
  const CREAM: Look = { wall: '#dad2c2' };
  const WALL: Look = { wall: '#d3cab8', glass: '#7b868a', pane: [0.24, 0.76, 0.22, 0.8], lit: 0.32, mirror: 0.14 };
  const TILE: Look = { wall: '#8f6d5e' };
  const base = outward([[10.3, 15.8], [9.7, -16.8], [-13.5, -33.1], [-13.4, -13.7], [2, -2.8], [2.1, 1.6], [-5.1, 1.4], [-4.9, 15.9]]);
  // Above the offices rises a narrow tower with rounded ends.
  const oval = (by: number) => outward(circle(24, (a) => {
    const [hx, hy] = [6.6 - by, 14.5 - by];
    return 1 / (Math.abs(Math.cos(a) / hx) ** 3.2 + Math.abs(Math.sin(a) / hy) ** 3.2) ** (1 / 3.2);
  })).map(([x, y]): Point => [x + 3.2, y + 0.6]);
  always.tier(base, -5, 47, WALL, ROOF, { bay: 1.9, floor: 3.95, from: 0, seed: 91 });
  always.skin([[oval(0), 46], [oval(0), 76]], WALL, { bay: 1.9, floor: 3.95, from: 46, smooth: true, seed: 92 });
  always.skin([[oval(0.8), 76], [oval(0.8), 81]], { ...WALL, pane: [0.2, 0.8, 0.12, 0.86] }, { bay: 1.9, floor: 5, smooth: true, seed: 93 });
  always.cap(oval(0), 76, CREAM);
  always.skin([[oval(-0.5), 81], [oval(2.4), 85], [oval(4.6), 86.9]], TILE, { bay: 90 });
  always.cap(oval(4.6), 86.9, TILE);
  always.cap(oval(-0.5), 81, CREAM, true);
  for (const [r, y] of [[base, 11], [base, 45.6], [oval(0), 49.5], [oval(0), 75.4], [oval(0.4), 80.4]] as const) near.ledge(r, y, 0.7, 0.7, CREAM);
  near.ribs([[oval(0), 50], [oval(0), 75.4]], 0.4, 0.3, CREAM, { bay: 90, only: (i) => i % 2 === 0 });
}

/** How far off the finer parts still show, in metres. Beyond this they'd flicker against the walls behind. */
const FINE = 550;
/** How each tower is built, and the way it faces. `later` is slow to make, so it waits until someone comes near. */
const TOWERS: Record<Tower, { make: (p: Parts) => void; turn: number; later?: (near: Shell) => void }> = {
  salesforce: { make: salesforce, turn: PI / 4, later: salesforceFins },
  transamerica: { make: transamerica, turn: NORTH },
  california555: { make: california555, turn: NORTH },
  california345: { make: california345, turn: NORTH },
  fremont181: { make: fremont181, turn: SOUTH },
  millennium: { make: millennium, turn: SOUTH },
  california101: { make: california101, turn: NORTH },
  embarcadero1: { make: embarcadero(0), turn: NORTH },
  embarcadero2: { make: embarcadero(1), turn: NORTH },
  embarcadero3: { make: embarcadero(2), turn: NORTH },
  embarcadero4: { make: embarcadero(3), turn: NORTH },
  rincon: { make: rincon, turn: 0 },
  harrison: { make: harrison, turn: 0 },
  pacbell: { make: pacbell, turn: SOUTH },
  fremont50: { make: fremont50, turn: SOUTH },
  montgomery44: { make: montgomery44, turn: NORTH },
  russ: { make: russ, turn: NORTH },
  shell: { make: shellBuilding, turn: NORTH },
  sutter450: { make: sutter450, turn: NORTH },
  lumina1: { make: lumina(LUMINA_1, 120, 35), turn: 0 },
  lumina2: { make: lumina(LUMINA_2, 110, 36), turn: 0 },
  park: { make: park, turn: SOUTH },
  hobart: { make: hobart, turn: NORTH },
};
/** Red lights on the tallest, to keep aircraft away. */
const WARNED: Partial<Record<Tower, [x: number, y: number, z: number][]>> = {
  salesforce: [[0, 312, 0]],
  transamerica: [[0, 260, 0]],
  fremont181: [[18.2, 244.4, 6]],
};

/** One tower's shapes, with those left for later only if it's to be `whole`. Exported so a test can keep them light. */
export function shapeOf(t: Tower, whole = false): Parts {
  const parts = { always: new Shell(), near: new Shell(), far: new Shell() };
  TOWERS[t].make(parts);
  if (whole) TOWERS[t].later?.(parts.near);
  for (const [x, y, z] of WARNED[t] ?? []) parts.always.box(x - 0.35, x + 0.35, -z - 0.35, -z + 0.35, y, y + 0.8, BEACON);
  return parts;
}
export const ALL = Object.keys(TOWERS) as Tower[];

/** Shared by every tower in a district, so the graphics card has one set of instructions for them all. */
const shared = new WeakMap<object, { clock: { value: number }; see: { value: number }; near?: THREE.Material; away?: THREE.Material }>();
function materialFor({ facade }: Tools, away: boolean) {
  let s = shared.get(facade.night);
  if (!s) shared.set(facade.night, (s = { clock: { value: 0 }, see: { value: 30_000 } }));
  const key = away ? 'away' : 'near';
  const material = (s[key] ??= shellMaterial({ ...facade, clock: s.clock, see: s.see }, away));
  const { clock, see } = s;
  return { material, update: ({ seconds, weather }: Moment) => {
    clock.value = seconds % 3600;
    see.value = Math.min(45_000, Math.max(200, weather?.visibility ?? 30_000));
  } };
}

const stand = (t: Tower) => (tools: Tools): Made => {
  const { turn, later } = TOWERS[t];
  const { material, update } = materialFor(tools, false);
  const { always, near, far } = shapeOf(t);
  const mesh = (s: Shell) => {
    const m = new THREE.Mesh(s.build(), material);
    m.castShadow = m.receiveShadow = true;
    return m;
  };
  const group = new THREE.Group();
  const detail = new THREE.LOD();
  const fine = mesh(near);
  fine.visible = false;
  detail.addLevel(fine, 0);
  // The gap stops it flickering between the two as you hover at the edge.
  detail.addLevel(far.triangles ? mesh(far) : new THREE.Object3D(), FINE, 0.05);
  group.add(mesh(always), detail);
  let waiting = later;
  return { object: tools.put(group, STANDS[t].at, [Math.cos(turn), Math.sin(turn)]), instead: waysOf(t), update: (now) => {
    update(now);
    if (!waiting || !fine.visible || !group.visible) return;
    const more = new Shell();
    waiting(more);
    waiting = undefined;
    fine.add(mesh(more));
  } };
};
export const TOWER_SIGHTS: Sight[] = ALL.map((t) => ({ city: 'San Francisco', from: DOWNTOWN, at: STANDS[t].at as Point, size: STANDS[t].size, make: stand(t) }));

/** The same towers as you see them from other districts, a few to a piece so that none takes long to make. */
export function skyline(place: Place): ((t: Tools) => Made)[] {
  if (place.city !== 'San Francisco') return [];
  const [de, dn] = toLocal(place.center, ...DOWNTOWN);
  const away = ALL.filter((t) => Math.hypot(STANDS[t].at[0] + de, STANDS[t].at[1] + dn) >= place.radius);
  const pieces = Array.from({ length: Math.ceil(away.length / 4) }, (_, i) => away.slice(i * 4, i * 4 + 4));
  return pieces.map((few) => (tools) => {
    const all = new Shell();
    for (const t of few) {
      const { at, foot } = STANDS[t];
      const { always, far } = shapeOf(t);
      for (const s of [always, far]) all.take(s, at[0] + de, at[1] + dn, foot, TOWERS[t].turn);
    }
    const { material, update } = materialFor(tools, true);
    return { object: new THREE.Mesh(all.build(), material), update };
  });
}
