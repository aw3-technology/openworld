import * as THREE from 'three';
import { mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
import { merge, pane, piece, type Room } from '../scene/shapes.ts';
import type { Machine } from './cycles.ts';
import { keep } from './figures.ts';
import { loft } from './vehicles.ts';

/**
 * Cars, each made from a short list of measurements. To add one, copy a line in CARS and change
 * the numbers. Everything faces +x, stands on y = 0, and is measured in metres.
 */
type Face = 'grille' | 'hex' | 'slim' | 'split' | 'bar' | 'claw' | 'electric' | 'sport' | 'truck' | 'round' | 'flat';
type Tail = 'wide' | 'bar' | 'round' | 'tall';
type Rim = 'five' | 'many' | 'disc' | 'steel' | 'wire' | 'rugged';
interface Car {
  name: string;
  /** Front and back ends, half the width, and the height of the roof. */
  nose: number;
  tail: number;
  half: number;
  roof: number;
  /** Along the cabin: foot of the windscreen, front and back of the roof, foot of the rear screen. */
  cabin: [foot: number, front: number, back: number, rear: number];
  /** Heights of the bodywork at the nose, windscreen, rear screen and tail. */
  line: [number, number, number, number];
  axles: [number, number];
  wheel: number;
  /** How far the body clears the ground. */
  sill?: number;
  face?: Face;
  rear?: Tail;
  rim?: Rim;
  /** How far in the roof leans, as a share of the width. */
  lean?: number;
  /** Where the doors part, along the body. */
  doors?: number[];
  /** Painted pillars behind the last window, in metres. */
  quarter?: number;
  /** Rounded shoulders, or sharp ones near zero. */
  soft?: number;
  /** Straight lines from point to point, not curves. */
  straight?: boolean;
  open?: 'bed' | 'top';
  rails?: boolean;
  trim?: boolean;
  chrome?: boolean;
  /** Second colour, below the line or on the roof. */
  two?: { color: string; where: 'low' | 'roof' };
  /** A box on the back. */
  box?: { from: number; to: number; high: number; color?: string };
  extra?: 'taxi' | 'robotaxi' | 'police' | 'ambulance' | 'food' | 'wing' | 'spare' | 'camper' | 'fins' | 'stripes';
  /** How common it is in traffic and at the kerb, and how it drives. */
  traffic?: number;
  parked?: number;
  color: string;
  top: [number, number];
  pull: number;
  service?: boolean;
}

export const CARS = {
  sedan: { name: 'Family saloon', nose: 2.42, tail: -2.42, half: 0.92, roof: 1.45, cabin: [1.12, 0.3, -0.92, -1.72], line: [0.83, 0.96, 1.01, 0.99], axles: [1.46, -1.36], face: 'hex', wheel: 0.335, traffic: 11, parked: 14, color: '#f1f2f3', top: [18, 34], pull: 7 },
  compact: { name: 'Small saloon', nose: 2.2, tail: -2.2, half: 0.88, roof: 1.44, cabin: [1.12, 0.34, -0.8, -1.52], line: [0.83, 0.96, 1.01, 1.0], axles: [1.34, -1.26], face: 'slim', wheel: 0.315, rim: 'disc', traffic: 8, parked: 12, color: '#33527f', top: [17, 32], pull: 6.5 },
  electric: { name: 'Electric saloon', nose: 2.42, tail: -2.4, half: 0.94, roof: 1.44, cabin: [1.36, 0.28, -0.72, -1.98], line: [0.78, 0.93, 1.06, 1.05], axles: [1.5, -1.42], wheel: 0.35, face: 'electric', rear: 'wide', rim: 'disc', traffic: 11, parked: 12, color: '#f4f5f5', top: [22, 42], pull: 12 },
  crossover: { name: 'Electric crossover', nose: 2.38, tail: -2.38, half: 0.96, roof: 1.62, cabin: [1.42, 0.45, -0.95, -2.12], line: [0.82, 1.02, 1.16, 1.12], axles: [1.46, -1.44], wheel: 0.37, sill: 0.24, face: 'bar', rear: 'wide', rim: 'disc', traffic: 11, parked: 10, color: '#24282e', top: [21, 38], pull: 11 },
  hatch: { name: 'Hatchback', nose: 2.05, tail: -2.02, half: 0.89, roof: 1.5, cabin: [1.16, 0.38, -1.3, -1.82], line: [0.8, 0.96, 1.04, 0.98], axles: [1.26, -1.24], face: 'hex', wheel: 0.32, rear: 'tall', traffic: 7, parked: 10, color: '#2f6fb0', top: [17, 32], pull: 6.5 },
  hybrid: { name: 'Hybrid hatchback', nose: 2.27, tail: -2.25, half: 0.88, roof: 1.47, cabin: [1.42, 0.3, -0.62, -2.0], line: [0.72, 0.94, 1.08, 1.08], axles: [1.36, -1.34], wheel: 0.32, face: 'claw', rear: 'bar', rim: 'many', traffic: 9, parked: 9, color: '#9fb4bd', top: [16, 31], pull: 6 },
  micro: { name: 'Two-seater', nose: 1.36, tail: -1.34, half: 0.83, roof: 1.55, cabin: [0.92, 0.3, -0.85, -1.18], line: [0.82, 0.96, 1.04, 0.98], axles: [0.94, -0.93], wheel: 0.29, rear: 'tall', rim: 'five', two: { color: '#1d2125', where: 'roof' }, doors: [0.62, -0.42], traffic: 2, parked: 4, color: '#e9b949', top: [14, 26], pull: 5.5 },
  mini: { name: 'Retro hatchback', nose: 1.92, tail: -1.9, half: 0.86, roof: 1.42, cabin: [0.92, 0.45, -1.32, -1.66], line: [0.84, 0.98, 1.02, 0.96], axles: [1.24, -1.24], wheel: 0.32, face: 'round', rear: 'tall', rim: 'five', two: { color: '#f3f1ea', where: 'roof' }, extra: 'stripes', doors: [0.68, -0.5], traffic: 4, parked: 6, color: '#9e2b25', top: [18, 34], pull: 8 },
  beetle: { name: '1960s bug', nose: 2.02, tail: -2.0, half: 0.78, roof: 1.5, cabin: [0.72, 0.42, -0.55, -1.32], line: [0.84, 1.0, 1.06, 0.7], axles: [1.18, -1.2], wheel: 0.33, face: 'round', rear: 'round', rim: 'steel', chrome: true, soft: 0.24, doors: [0.55, -0.42], parked: 1.5, traffic: 1, color: '#8fc1c4', top: [13, 26], pull: 4.5 },
  wagon: { name: 'Estate', nose: 2.42, tail: -2.42, half: 0.93, roof: 1.5, cabin: [1.16, 0.34, -1.95, -2.26], line: [0.78, 0.95, 1.02, 1.0], axles: [1.48, -1.38], face: 'slim', wheel: 0.345, sill: 0.24, rails: true, trim: true, rear: 'tall', traffic: 6, parked: 8, color: '#3f5a4a', top: [18, 33], pull: 6.5 },
  suv: { name: 'SUV', nose: 2.4, tail: -2.36, half: 0.97, roof: 1.74, cabin: [1.2, 0.5, -1.72, -2.16], line: [1.0, 1.11, 1.16, 1.13], axles: [1.46, -1.38], face: 'split', wheel: 0.38, sill: 0.28, rails: true, trim: true, rear: 'wide', traffic: 11, parked: 12, color: '#46504a', top: [18, 33], pull: 6.5 },
  bigsuv: { name: 'Full-size SUV', nose: 2.72, tail: -2.68, half: 1.02, roof: 1.92, cabin: [1.3, 0.72, -2.22, -2.5], line: [1.06, 1.2, 1.24, 1.2], axles: [1.72, -1.4], wheel: 0.41, sill: 0.32, face: 'truck', rear: 'tall', rails: true, chrome: true, traffic: 5, parked: 5, color: '#15181c', top: [18, 34], pull: 7.5 },
  offroad: { name: 'Off-roader', nose: 2.05, tail: -1.88, half: 0.93, roof: 1.84, cabin: [0.78, 0.6, -1.6, -1.7], line: [1.08, 1.14, 1.16, 1.14], axles: [1.3, -1.16], wheel: 0.42, sill: 0.42, face: 'round', rear: 'tall', rim: 'rugged', soft: 0.05, lean: 0.9, trim: true, extra: 'spare', doors: [0.62, -0.35, -1.05], traffic: 3, parked: 5, color: '#c96a2b', top: [16, 29], pull: 6 },
  coupe: { name: 'Muscle car', nose: 2.42, tail: -2.4, half: 0.96, roof: 1.36, cabin: [0.86, 0.06, -0.92, -1.72], line: [0.82, 0.93, 1.02, 1.0], axles: [1.5, -1.3], wheel: 0.355, face: 'sport', rear: 'bar', quarter: 0.42, extra: 'stripes', doors: [0.72, -0.62], traffic: 3, parked: 3, color: '#b0281f', top: [24, 52], pull: 12 },
  sports: { name: 'Sports car', nose: 2.24, tail: -2.24, half: 0.93, roof: 1.29, cabin: [0.92, 0.14, -0.4, -1.72], line: [0.68, 0.88, 0.98, 0.84], axles: [1.3, -1.18], wheel: 0.345, sill: 0.15, face: 'round', rear: 'bar', soft: 0.2, doors: [0.7, -0.5], traffic: 3, parked: 3, color: '#f0b019', top: [26, 62], pull: 13 },
  supercar: { name: 'Supercar', nose: 2.3, tail: -2.24, half: 1.0, roof: 1.17, cabin: [1.3, 0.1, -0.34, -1.7], line: [0.5, 0.82, 0.96, 0.9], axles: [1.36, -1.3], wheel: 0.355, sill: 0.12, face: 'electric', rear: 'bar', rim: 'many', soft: 0.12, extra: 'wing', doors: [0.72, -0.42], traffic: 0.7, parked: 0.5, color: '#e0451b', top: [30, 78], pull: 18 },
  roadster: { name: 'Convertible', nose: 2.02, tail: -2.0, half: 0.87, roof: 1.22, cabin: [0.72, 0.36, -0.42, -0.86], line: [0.66, 0.87, 0.92, 0.84], axles: [1.22, -1.16], wheel: 0.32, sill: 0.16, face: 'sport', rear: 'round', soft: 0.17, open: 'top', doors: [0.56, -0.5], traffic: 1.5, parked: 1.5, color: '#8e1f2c', top: [22, 48], pull: 10 },
  classic: { name: '1960s cruiser', nose: 2.72, tail: -2.72, half: 0.98, roof: 1.4, cabin: [0.92, 0.42, -0.92, -1.42], line: [0.86, 0.94, 0.98, 0.98], axles: [1.62, -1.38], wheel: 0.345, face: 'round', rear: 'round', rim: 'wire', chrome: true, soft: 0.07, two: { color: '#f3efe2', where: 'roof' }, extra: 'fins', doors: [0.72, -0.5], traffic: 1, parked: 1.5, color: '#7fb8b4', top: [17, 31], pull: 5 },
  lowrider: { name: 'Lowrider', nose: 2.78, tail: -2.78, half: 1.0, roof: 1.3, cabin: [0.8, 0.28, -0.95, -1.5], line: [0.78, 0.86, 0.9, 0.86], axles: [1.62, -1.34], wheel: 0.3, sill: 0.11, face: 'round', rear: 'wide', rim: 'wire', chrome: true, soft: 0.06, two: { color: '#e9dfc8', where: 'roof' }, quarter: 0.34, doors: [0.62, -0.62], traffic: 0.8, parked: 1, color: '#5b2a86', top: [15, 28], pull: 5 },
  limo: { name: 'Limousine', nose: 3.9, tail: -3.9, half: 0.95, roof: 1.5, cabin: [2.55, 1.85, -2.42, -3.2], line: [0.82, 0.96, 1.0, 0.98], axles: [2.95, -2.75], wheel: 0.35, face: 'truck', chrome: true, doors: [2.1, 1.05, -1.5, -2.35], traffic: 0.7, color: '#0f1113', top: [17, 30], pull: 5 },
  pickup: { name: 'Pickup truck', nose: 2.86, tail: -2.86, half: 1.01, roof: 1.88, cabin: [1.42, 0.86, -0.66, -0.86], line: [1.08, 1.2, 1.22, 1.22], axles: [1.86, -1.72], wheel: 0.42, sill: 0.36, face: 'truck', rear: 'tall', rim: 'rugged', open: 'bed', soft: 0.09, traffic: 6, parked: 6, color: '#8a9aa3', top: [18, 33], pull: 6.5 },
  farm: { name: '1950s pickup', nose: 2.36, tail: -2.4, half: 0.9, roof: 1.76, cabin: [0.72, 0.52, -0.42, -0.6], line: [0.92, 1.12, 1.06, 1.02], axles: [1.46, -1.36], wheel: 0.37, sill: 0.34, face: 'round', rear: 'round', rim: 'steel', open: 'bed', soft: 0.22, chrome: true, doors: [0.58, -0.42], traffic: 0.6, parked: 1, color: '#4f8a72', top: [13, 25], pull: 4.5 },
  angular: { name: 'Steel electric truck', nose: 2.84, tail: -2.84, half: 1.02, roof: 1.8, cabin: [2.05, 0.36, 0.2, -2.66], line: [0.98, 1.12, 1.24, 1.28], axles: [1.84, -1.8], wheel: 0.44, sill: 0.4, face: 'electric', rear: 'bar', rim: 'disc', soft: 0.02, straight: true, trim: true, quarter: 1.55, lean: 0.82, traffic: 1.5, parked: 1, color: '#a9aeb2', top: [22, 46], pull: 12 },
  minivan: { name: 'People carrier', nose: 2.56, tail: -2.52, half: 0.98, roof: 1.78, cabin: [1.62, 0.62, -2.02, -2.36], line: [0.86, 1.06, 1.12, 1.08], axles: [1.6, -1.42], face: 'bar', wheel: 0.36, rear: 'tall', rails: true, doors: [1.05, 0.05, -1.25], traffic: 4, parked: 4, color: '#c8ccd0', top: [16, 30], pull: 6 },
  van: { name: 'Van', nose: 2.86, tail: -2.86, half: 1.0, roof: 2.42, cabin: [2.1, 1.35, -2.74, -2.82], line: [1.08, 1.26, 1.3, 1.3], axles: [1.94, -1.7], wheel: 0.37, sill: 0.28, face: 'flat', rear: 'tall', rim: 'steel', quarter: 3.55, soft: 0.05, lean: 0.9, trim: true, doors: [1.5, 0.55, -0.72], traffic: 5, parked: 3, color: '#e9ebec', top: [16, 28], pull: 5 },
  camper: { name: '1960s camper van', nose: 2.14, tail: -2.14, half: 0.88, roof: 1.92, cabin: [2.0, 1.72, -1.92, -2.06], line: [0.98, 1.12, 1.12, 1.06], axles: [1.18, -1.22], wheel: 0.34, sill: 0.26, face: 'round', rear: 'round', rim: 'steel', chrome: true, soft: 0.14, lean: 0.86, two: { color: '#f4efe0', where: 'roof' }, extra: 'camper', doors: [1.2, 0.35, -0.55], traffic: 0.8, parked: 1.2, color: '#d9772f', top: [12, 23], pull: 3.8 },
  stepvan: { name: 'Delivery van', nose: 3.1, tail: -3.2, half: 1.06, roof: 2.76, cabin: [2.5, 2.05, 1.05, 0.98], line: [1.12, 1.3, 1.3, 1.3], axles: [2.12, -1.86], wheel: 0.4, sill: 0.36, face: 'flat', rear: 'tall', rim: 'steel', soft: 0.05, lean: 0.95, trim: true, box: { from: 1.15, to: -3.18, high: 2.86 }, doors: [2.0, 1.15], traffic: 3, color: '#5a3a22', top: [14, 24], pull: 4 },
  boxtruck: { name: 'Box truck', nose: 3.35, tail: -3.5, half: 1.05, roof: 2.3, cabin: [2.82, 2.2, 1.35, 1.24], line: [1.18, 1.36, 1.36, 0.95], axles: [2.4, -2.1], wheel: 0.44, sill: 0.42, face: 'truck', rear: 'tall', rim: 'steel', soft: 0.06, lean: 0.88, trim: true, box: { from: 1.1, to: -3.5, high: 3.25, color: '#eceeee' }, doors: [2.1, 1.3], traffic: 2.5, color: '#e8eaeb', top: [14, 24], pull: 4 },
  foodtruck: { name: 'Food truck', nose: 3.1, tail: -3.2, half: 1.06, roof: 2.7, cabin: [2.5, 2.05, 1.2, 1.1], line: [1.12, 1.3, 1.3, 1.3], axles: [2.12, -1.86], wheel: 0.4, sill: 0.36, face: 'flat', rear: 'tall', rim: 'steel', soft: 0.05, lean: 0.95, box: { from: 1.25, to: -3.18, high: 2.9 }, extra: 'food', doors: [2.0, 1.2], traffic: 0.8, parked: 0.8, color: '#e26a3c', top: [13, 22], pull: 3.8 },
  taxi: { name: 'Taxi', nose: 2.42, tail: -2.4, half: 0.92, roof: 1.5, cabin: [1.3, 0.38, -0.95, -1.82], line: [0.84, 0.98, 1.04, 1.02], axles: [1.46, -1.38], wheel: 0.335, rim: 'steel', extra: 'taxi', traffic: 5, color: '#e3a51c', top: [19, 34], pull: 7, service: true },
  robotaxi: { name: 'Driverless taxi', nose: 2.36, tail: -2.34, half: 0.96, roof: 1.58, cabin: [1.34, 0.42, -1.18, -2.08], line: [0.8, 1.0, 1.1, 1.08], axles: [1.5, -1.48], wheel: 0.37, face: 'slim', rear: 'wide', rim: 'disc', extra: 'robotaxi', traffic: 7, color: '#f7f8f8', top: [15, 26], pull: 7 },
  police: { name: 'Police car', nose: 2.45, tail: -2.42, half: 0.98, roof: 1.74, cabin: [1.22, 0.5, -1.72, -2.2], line: [1.01, 1.11, 1.16, 1.13], axles: [1.5, -1.4], wheel: 0.385, sill: 0.27, face: 'grille', rear: 'wide', rim: 'steel', extra: 'police', color: '#15181c', top: [22, 44], pull: 9, service: true },
  ambulance: { name: 'Ambulance', nose: 3.1, tail: -3.1, half: 1.02, roof: 2.1, cabin: [2.3, 1.72, 0.72, 0.62], line: [1.1, 1.28, 1.28, 1.0], axles: [2.2, -1.84], wheel: 0.4, sill: 0.34, face: 'truck', rear: 'tall', rim: 'steel', box: { from: 0.7, to: -3.08, high: 2.72 }, extra: 'ambulance', doors: [1.7, 0.72], color: '#f3f4f4', top: [19, 35], pull: 6.5, service: true },
} satisfies Record<string, Car>;
export type CarKind = keyof typeof CARS;
const car = (kind: CarKind): Car => CARS[kind];
/** What you'll meet in traffic, and what's left along the kerb, with how common each is. */
const kinds = Object.keys(CARS) as CarKind[];
export const CAR_KINDS = kinds.filter((k) => car(k).traffic);
export const PARKED_KINDS = kinds.filter((k) => car(k).parked);
const pick = (list: CarKind[], share: (k: CarKind) => number) => {
  const all = list.reduce((s, k) => s + share(k), 0);
  return (r: number) => {
    let left = r * all;
    return Math.max(0, list.findIndex((k) => (left -= share(k)) < 0));
  };
};
/** The place in CAR_KINDS for a random number from 0 to 1. */
export const anyCar = pick(CAR_KINDS, (k) => car(k).traffic!);
export const anyParked = pick(PARKED_KINDS, (k) => car(k).parked!);
/** Half the length and half the width. */
export const carSize = (kind: CarKind): [number, number] => [(car(kind).nose - car(kind).tail) / 2, car(kind).half];
/** The colour some always come in. */
export const livery = (kind: CarKind): string | null => (['taxi', 'robotaxi', 'police', 'ambulance', 'angular'].includes(kind) ? car(kind).color : null);

export const PAINT = { color: '#ffffff', coat: true, shine: 0.92 };
const GLASS = { color: '#10161b', shine: 1 };
export const BLACK = { color: '#141517', shine: 0.25 };
export const GLOSS = { color: '#0c0d0f', shine: 0.85 };
export const CHROME = { color: '#cfd3d6', shine: 1 };
export const LAMP = { color: '#f3f5f6', shine: 1, glow: '#fff1d2' };
export const RED = { color: '#8d1412', shine: 0.95, glow: '#ff2413' };
export type Look = Parameters<typeof piece>[1];
const lerp = THREE.MathUtils.lerp;

/** A curved sheet: `at` gives the point for every u and v from 0 to 1. */
export function sheet(at: (u: number, v: number) => [number, number, number], nu: number, nv: number, flip = false): THREE.BufferGeometry {
  const pos: number[] = [];
  for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) pos.push(...at(i / nu, j / nv));
  const index: number[] = [];
  for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) {
    const [a, b] = [j * (nu + 1) + i, (j + 1) * (nu + 1) + i];
    index.push(...(flip ? [a, b, a + 1, a + 1, b, b + 1] : [a, a + 1, b, a + 1, b + 1, b]));
  }
  const g = new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(index);
  g.computeVertexNormals();
  return g;
}
export const block = (l: number, h: number, w: number, x: number, y: number, z = 0) => new THREE.BoxGeometry(l, h, w).translate(x, y, z);
/** A solid with softened edges, for cargo boxes and bumpers. */
export const slab = (x0: number, x1: number, low: number, high: number, half: number, round: number, around: number) =>
  loft([[x0, half - round, low + round, high - round, 9], [x0 - round * 0.4, half - round * 0.25, low + round * 0.25, high - round * 0.25, 14], [x0 - round * 1.4, half, low, high, 18], [x1 + round * 1.4, half, low, high, 18], [x1 + round * 0.4, half - round * 0.25, low + round * 0.25, high - round * 0.25, 14], [x1, half - round, low + round, high - round, 9]], around);

/** The outline of the bodywork, and points on its skin. */
class Hull {
  readonly c: Car;
  readonly sill: number;
  readonly arch: number;
  readonly soft: number;
  private knots: [number, number][];
  constructor(c: Car) {
    this.c = c;
    this.sill = c.sill ?? 0.19;
    this.arch = c.wheel * 1.13;
    this.soft = c.soft ?? 0.075;
    this.knots = [[c.nose, c.line[0]], [c.cabin[0], c.line[1]], [c.cabin[3], c.line[2]], [c.tail, c.line[3]]];
  }
  /** Half the width, drawn in round the corners. */
  wide(x: number): number {
    const { nose, tail, half, straight } = this.c;
    const corner = (d: number, long: number, cut: number) => (d >= long ? 0 : straight ? cut * (1 - d / long) : cut * (1 - Math.sqrt(Math.max(0, 1 - ((long - d) / long) ** 2))));
    return half - corner(nose - x, 0.5, half * 0.21) - corner(x - tail, 0.36, half * 0.15);
  }
  /** Height of the top edge of the sides. */
  top(x: number): number {
    const k = this.knots;
    let i = k.findIndex((p, j) => j < k.length - 1 && x <= p[0] && x >= k[j + 1][0]);
    if (i < 0) i = x > k[0][0] ? 0 : k.length - 2;
    const [a, b] = [k[i], k[i + 1]];
    const t = THREE.MathUtils.clamp((a[0] - x) / (a[0] - b[0] || 1), 0, 1);
    let y: number;
    if (this.c.straight) y = lerp(a[1], b[1], t);
    else {
      const [p, q] = [k[Math.max(0, i - 1)][1], k[Math.min(k.length - 1, i + 2)][1]];
      const [m0, m1] = [i === 0 ? (b[1] - a[1]) * 1.5 : (b[1] - p) * 0.35, i === k.length - 2 ? (b[1] - a[1]) * 1.5 : (q - a[1]) * 0.35];
      y = (2 * t ** 3 - 3 * t ** 2 + 1) * a[1] + (t ** 3 - 2 * t ** 2 + t) * m0 + (-2 * t ** 3 + 3 * t ** 2) * b[1] + (t ** 3 - t ** 2) * m1;
    }
    // The bonnet and boot roll over at their ends.
    const roll = (d: number, long: number, by: number) => (d >= long ? 0 : by * (1 - Math.sqrt(Math.max(0, 1 - ((long - d) / long) ** 2))));
    return y - (this.c.straight ? 0 : roll(this.c.nose - x, 0.24, 0.09) + roll(x - this.c.tail, 0.16, 0.07));
  }
  /** Height of the bottom edge, which rises over the wheels. */
  low(x: number): number {
    const { nose, tail, axles, wheel } = this.c;
    for (const a of axles) {
      const d = Math.abs(x - a);
      if (d < this.arch) return wheel + (this.c.straight ? Math.min(this.arch * 0.94, (this.arch - d) * 1.9) : Math.sqrt(this.arch ** 2 - d * d));
    }
    // Bumpers sweep up at each end.
    return this.sill + 0.12 * Math.max(0, 1 - (nose - x) / 0.5) ** 2 + 0.16 * Math.max(0, 1 - (x - tail) / 0.5) ** 2;
  }
  /** How far out the side is at a height. */
  side(x: number, y: number): number {
    const [low, top, w] = [this.sill, this.top(x), this.wide(x)];
    const edge = top - this.soft;
    if (y > edge) return w - this.soft * (1 - Math.sqrt(Math.max(0, 1 - ((y - edge) / this.soft) ** 2)));
    const t = THREE.MathUtils.clamp((y - low) / Math.max(0.01, edge - low), 0, 1);
    // Fullest above the middle, with a crease below the windows.
    return w - 0.075 * (1 - t) ** 2.2 - (this.c.straight ? 0 : 0.034 * Math.exp(-(((t - 0.6) / 0.13) ** 2))) - (this.c.straight ? 0.06 * Math.abs(t - 0.7) : 0);
  }
  /** Height along the middle, a little proud of the edges. */
  middle(x: number): number {
    return this.top(x) + (this.c.straight ? 0.02 : 0.055) * Math.min(1, (this.c.nose - x) / 0.5, (x - this.c.tail) / 0.4);
  }
}

/** 0 is the finest, for up close, and 2 the plainest, for far off. */
type Detail = 0 | 1 | 2;

/** The dark hollows round the wheels. */
export function hollows(axles: readonly number[], arch: number, wheel: number, half: number, n: number, squash = 1): THREE.BufferGeometry[] {
  return axles.flatMap((a) => [1, -1].flatMap((s) => [
    piece(sheet((u, v) => { const q = u * Math.PI; return [a + Math.cos(q) * arch, wheel + Math.sin(q) * arch * squash - (u === 0 || u === 1 ? 0.12 : 0), s * lerp(half - 0.03, half - 0.36, v)]; }, n, 1, s < 0), { color: '#08090a' }),
    piece(new THREE.CircleGeometry(arch, n, 0, Math.PI).rotateY(s > 0 ? 0 : Math.PI).translate(a, wheel, s * (half - 0.35)), { color: '#08090a' }),
  ]));
}

function bodywork(h: Hull, d: Detail): THREE.BufferGeometry[] {
  const { c, arch } = h;
  const { nose, tail, axles, cabin, open } = c;
  const xs = new Set<number>();
  const add = (from: number, to: number, n: number, ease = (t: number) => t) => { for (let i = 0; i <= n; i++) xs.add(+(from + (to - from) * ease(i / n)).toFixed(4)); };
  add(nose, nose - 0.5, [8, 5, 2][d], (t) => 1 - Math.cos((t * Math.PI) / 2));
  add(tail, tail + 0.36, [7, 4, 2][d], (t) => 1 - Math.cos((t * Math.PI) / 2));
  add(nose - 0.5, tail + 0.36, [16, 6, 3][d]);
  for (const a of axles) {
    const n = [12, 6, 4][d];
    for (let i = 0; i <= n; i++) xs.add(+(a + Math.cos((i / n) * Math.PI) * arch * 0.9999).toFixed(4));
    for (const s of [-1, 1]) xs.add(+(a + s * (arch + 0.004)).toFixed(4));
  }
  // Somewhere to sit, or somewhere to put things.
  const well: [number, number, number] | null = open === 'bed' ? [cabin[3] - 0.12, tail + 0.09, 0.72] : open === 'top' ? [cabin[0] - 0.12, cabin[3], 0.42] : null;
  if (well) for (const x of [well[0], well[0] - 0.012, well[1], well[1] + 0.012]) xs.add(+x.toFixed(4));
  const rows = [...xs].filter((x) => x <= nose && x >= tail).sort((a, b) => b - a);
  const [ns, na, nt] = [[10, 4, 4], [4, 2, 2], [2, 1, 1]][d];
  const half = ns + na + nt;
  const section = (x: number): [number, number][] => {
    const [low, top, w, r] = [h.low(x), h.top(x), h.wide(x), h.soft];
    const out: [number, number][] = [];
    const edge = Math.max(low + 0.02, top - r);
    for (let i = 0; i <= ns; i++) { const y = lerp(low, edge, i / ns); out.push([h.side(x, y), y]); }
    for (let i = 1; i <= na; i++) { const a = (i / na) * (Math.PI / 2); out.push([w - r + Math.cos(a) * r, edge + Math.sin(a) * (top - edge)]); }
    const inside = well && x < well[0] - 0.005 && x > well[1] + 0.005;
    for (let i = 1; i <= nt; i++) {
      const t = i / nt;
      if (inside) out.push(i === 1 ? [w - r - 0.015, nt === 1 ? well[2] : well[2] + 0.001] : [(w - r - 0.015) * (1 - (i - 1) / (nt - 1)), well[2]]);
      else out.push([(w - r) * (1 - t), lerp(top, h.middle(x), 1 - (1 - t) ** 2)]);
    }
    return out;
  };
  const sections = rows.map(section);
  const outer = (s: 1 | -1, from: number, to: number) => {
    const pos: number[] = [];
    const n = to - from;
    rows.forEach((x, j) => { for (let k = from; k <= to; k++) pos.push(x, sections[j][k][1], sections[j][k][0] * s); });
    const index: number[] = [];
    for (let j = 0; j < rows.length - 1; j++) for (let k = 0; k < n; k++) {
      const [a, b] = [j * (n + 1) + k, (j + 1) * (n + 1) + k];
      index.push(...(s > 0 ? [a, a + 1, b, a + 1, b + 1, b] : [a, b, a + 1, a + 1, b, b + 1]));
    }
    const g = new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setIndex(index);
    return g;
  };
  const cap = (j: number, front: boolean) => {
    const pos: number[] = [];
    const n = sections[j].length;
    const [low, high] = [sections[j][0][1], sections[j].at(-1)![1]];
    const x = rows[j];
    for (const s of [1, -1]) for (const [z, y] of sections[j]) pos.push(x, y, z * s);
    pos.push(x, (low + high) / 2, 0);
    const index: number[] = [];
    const tri = (a: number, b: number, e: number) => index.push(...(front ? [a, b, e] : [b, a, e]));
    for (let k = 0; k < n - 1; k++) { tri(k + 1, k, n * 2); tri(n + k, n + k + 1, n * 2); }
    tri(0, n, n * 2);
    const g = new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setIndex(index);
    g.computeVertexNormals();
    return g;
  };
  // Lit by the true curve of the sides, so cutting out the wheel arches leaves no creases.
  const skin = merge(([1, -1] as const).map((s) => {
    const g = outer(s, 0, half);
    g.computeVertexNormals();
    const normal = g.getAttribute('normal');
    const n = new THREE.Vector3();
    rows.forEach((x, j) => {
      for (let k = 0; k < ns; k++) {
        const y = sections[j][k][1];
        const [x0, x1] = [Math.max(tail, x - 0.02), Math.min(nose, x + 0.02)];
        n.set(-(h.side(x1, y) - h.side(x0, y)) / (x1 - x0), -(h.side(x, y + 0.01) - h.side(x, y - 0.01)) / 0.02, 1).normalize();
        normal.setXYZ(j * (half + 1) + k, n.x, n.y, n.z * s);
      }
    });
    return g;
  }));
  const parts = [piece(skin, PAINT), piece(cap(0, true), PAINT), piece(cap(rows.length - 1, false), PAINT)];
  // The floor and the dark hollows round the wheels.
  const w = c.half;
  parts.push(piece(block(nose - tail - 0.5, 0.12, w * 2 - 0.62, (nose + tail) / 2, h.sill + 0.08), BLACK));
  parts.push(...hollows(axles, arch, c.wheel, w, [16, 8, 4][d], c.straight ? 0.97 : 1));
  if (well) {
    const lining = (lo: number, hi: number) => block(well[0] - well[1] - 0.03, 0.004, (h.wide((well[0] + well[1]) / 2) - h.soft - 0.03) * 2, (well[0] + well[1]) / 2, lo + hi, 0);
    parts.push(piece(lining(well[2], 0.006), { color: '#1c1d1f', shine: 0.1 }));
    if (open === 'bed' && d < 2) for (let i = -4; i <= 4; i++) parts.push(piece(block(well[0] - well[1] - 0.1, 0.012, 0.035, (well[0] + well[1]) / 2, well[2] + 0.014, i * 0.15), { color: '#2a2c2f', shine: 0.2 }));
  }
  return parts;
}

/** Windows, pillars and roof. */
function cabin(h: Hull, d: Detail): THREE.BufferGeometry[] {
  const { c } = h;
  const [foot, front, back, rear] = c.cabin;
  const edge = 0.075;
  const inner = c.half * (c.lean ?? 0.76);
  const [mid, long] = [(front + back) / 2, Math.max(0.3, (front - back) / 2)];
  // The roof is highest just behind the windscreen and falls away behind.
  const rail = (x: number) => c.roof - edge - (c.straight ? 0 : 0.028 * ((x - mid - long * 0.2) / long) ** 2);
  const side = (b: number, t: number, v: number, s: number, out = 0): [number, number, number] => [
    lerp(b, t, v), lerp(h.top(b) - 0.02, rail(t), v), s * (lerp(h.wide(b) - Math.min(0.07, h.soft * 0.6 + 0.02), inner, v) + (c.straight ? 0 : 0.032 * Math.sin(v * Math.PI)) + out)];
  const bow = c.straight ? 0.01 : Math.min(0.13, 0.05 + (foot - front) * 0.08);
  const crown = (u: number) => edge * (1 - Math.abs(u) ** 2.6);
  const [nv, nu] = [[8, 12], [3, 4], [2, 2]][d];
  const parts: THREE.BufferGeometry[] = [];
  const blind = !!c.box || (c.quarter ?? 0) > 3;
  const first = Math.max(front - (c.straight ? 0.55 : 0.78), blind ? back + 0.2 : back - 0.35);
  const room: Room = { first, rows: blind ? 1 : 1 + Math.max(0, Math.floor((first - back + 0.12) / 0.86)), aside: c.half * 0.41, half: c.half * 0.88, belt: h.top((foot + rear) / 2) - 0.02, roof: c.roof - 0.06, crowd: c.extra === 'robotaxi' ? -0.4 : c.name === 'Limousine' ? 0.6 : 0.22, blind };
  const window = (g: THREE.BufferGeometry) => pane(g, room);
  const across = (b: number, t: number, sign: number) => (u: number, v: number, out = 0): [number, number, number] => {
    const q = u * 2 - 1;
    const [x, y, z] = side(b, t, v, 1);
    return [x + sign * (bow * (1 - q * q) + out), y + crown(q) * v, z * q];
  };
  const screen = across(foot, front, 1);
  const behind = across(rear, back, -1);
  const roofPaint: Look = c.two?.where === 'roof' ? { color: c.two.color, shine: 0.9 } : PAINT;
  parts.push(window(sheet((u, v) => screen(u, v), nu, nv, true)));
  if (c.open === 'top') {
    // A frame round the windscreen, seats, a dash and a wheel.
    for (const s of [0, 1]) parts.push(piece(sheet((u, v) => { const p = screen(s, v); return [p[0] - 0.03 * u, p[1], p[2] + (s ? 0.012 : -0.012)]; }, 1, nv, s === 1), PAINT));
    parts.push(piece(new THREE.CapsuleGeometry(0.018, inner * 2 - 0.1, 3, 8).rotateX(Math.PI / 2).translate(front + bow * 0.4, rail(front) + 0.04, 0), PAINT));
    parts.push(piece(sheet((u, v) => { const p = screen(u, v); return [p[0] - 0.02, p[1], p[2]]; }, nu, nv), GLASS));
    if (d === 2) return parts;
    const leather: Look = { color: '#7a4a2c', shine: 0.3 };
    for (const z of [-0.37, 0.37]) parts.push(
      piece(loft([[-0.28, 0.2, 0.5, 0.62, 4], [-0.05, 0.24, 0.46, 0.68, 4], [0.16, 0.2, 0.5, 0.64, 4]], 14).translate(0, 0, z), leather),
      piece(loft([[-0.09, 0.2, -0.36, 0.32, 5], [0, 0.23, -0.4, 0.36, 5], [0.08, 0.18, -0.34, 0.3, 5]], 14).rotateZ(0.2).translate(-0.34, 0.9, z), leather));
    parts.push(piece(block(0.34, 0.2, c.half * 1.56, foot - 0.2, 0.84), { color: '#1b1c1e', shine: 0.2 }), piece(new THREE.TorusGeometry(0.17, 0.014, 6, 24).rotateY(Math.PI / 2).rotateZ(0.4).translate(foot - 0.46, 0.94, -0.37), { color: '#141517', shine: 0.4 }),
      ...[-0.37, 0.37].map((z) => piece(new THREE.TorusGeometry(0.15, 0.022, 6, 16, Math.PI).rotateY(Math.PI / 2).translate(rear + 0.02, 0.9, z), CHROME)));
    return parts;
  }
  parts.push(c.quarter && c.quarter > 3 ? piece(sheet((u, v) => behind(u, v), nu, nv), PAINT) : window(sheet((u, v) => behind(u, v), nu, nv)));
  parts.push(piece(sheet((u, v) => {
    const q = u * 2 - 1;
    const bend = bow * (1 - q * q);
    const x = lerp(front + bend, back - bend, v);
    return [x, rail(lerp(front, back, v)) + crown(q), lerp(side(foot, front, 1, 1)[2], side(rear, back, 1, 1)[2], v) * q];
  }, nu, [6, 4, 2][d], true), roofPaint));
  // Side glass, then painted pillars over it.
  const glassTop = 0.955;
  const quarter = c.quarter ?? 0.13;
  const at = (k: number, v: number, s: number, out = 0) => side(lerp(foot, rear, k), lerp(front, back, k), v, s, out);
  const strip = (from: number, to: number, look: Look | null, out: number, v0 = 0, v1 = 1, shift = 0) => {
    for (const s of [1, -1]) {
      const g = sheet((u, v) => {
        const y = lerp(v0, v1, v);
        return at(lerp(from, to, u) + shift * (y - 0.5), y, s, out);
      }, Math.max(1, Math.round((to - from) * [10, 6, 2][d])), d === 2 ? 1 : 3, s > 0);
      parts.push(look ? piece(g, look) : window(g));
    }
  };
  const span = foot - rear;
  const thin = 0.055 / span;
  strip(0, 1, null, 0);
  const cover: Look = c.straight ? PAINT : c.two?.where === 'roof' && c.extra !== 'camper' ? roofPaint : PAINT;
  strip(0, thin, cover, 0.006);
  strip(1 - quarter / span, 1, cover, 0.006);
  if (d < 2) {
    strip(0, 1, cover, 0.007, glassTop, 1);
    strip(0, 1, c.chrome ? CHROME : BLACK, 0.009, 0, 0.035);
    for (const x of c.doors ?? [0, 0]) {
      const k = c.doors ? (foot - x) / span : 0.47;
      if (k < 0.12 || k > 1 - (quarter + 0.1) / span) continue;
      strip(k - thin * 0.55, k + thin * 0.55, GLOSS, 0.004, 0, 1);
    }
    if (!c.doors && span > 2.6) strip(0.8 - thin * 0.4, 0.8 + thin * 0.4, GLOSS, 0.004, 0, 1);
  }
  if (c.extra === 'camper') for (const k of [0.24, 0.42, 0.6, 0.78]) strip(k - 0.02, k + 0.02, roofPaint, 0.008);
  if (d === 0) {
    // Wipers and an aerial.
    for (const z of [0.28, 0.62]) { const [a, b] = [screen(z - 0.2, 0.05, 0.012), screen(z + 0.12, 0.13, 0.014)]; const dir = new THREE.Vector3(...b).sub(new THREE.Vector3(...a)); parts.push(piece(new THREE.CylinderGeometry(0.007, 0.007, dir.length(), 5).applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.clone().normalize())).translate((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2), BLACK)); }
    if (!c.box && !c.straight && !c.chrome) parts.push(piece(new THREE.ConeGeometry(0.035, 0.07, 8).scale(1.7, 1, 0.45).translate(back + 0.12, c.roof - 0.012, 0), PAINT));
  }
  if (c.rails && d < 2) for (const s of [1, -1]) parts.push(piece(new THREE.CapsuleGeometry(0.016, front - back - 0.5, 3, 6).rotateZ(Math.PI / 2).translate(mid, c.roof - 0.005, s * inner * 0.88), { color: '#1d1f22', shine: 0.6 }), ...[front - 0.24, back + 0.24].map((x) => piece(block(0.09, 0.06, 0.03, x, c.roof - 0.03, s * inner * 0.88), BLACK)));
  return parts;
}

/** A wheel standing at the origin, its face towards +z. */
export function wheel(c: Pick<Car, 'wheel' | 'half' | 'rim' | 'chrome'>, d: Detail): THREE.BufferGeometry[] {
  const [r, w] = [c.wheel, c.half > 0.95 ? 0.25 : 0.22];
  const rubber: Look = { color: '#17181a', shine: 0.08 };
  if (d === 2) return [piece(new THREE.CylinderGeometry(r, r, w, 9).rotateX(Math.PI / 2), rubber), piece(new THREE.CircleGeometry(r * 0.64, 7).translate(0, 0, w / 2 + 0.004), { color: '#8f959a', shine: 0.6 })];
  const n = d ? 12 : 32;
  const rim = r * (c.rim === 'steel' || c.rim === 'wire' || c.rim === 'rugged' ? 0.62 : 0.72);
  const turn = (points: [number, number][]) => new THREE.LatheGeometry(points.map(([a, b]) => new THREE.Vector2(a, b)), n).rotateX(Math.PI / 2);
  const alloy: Look = { color: c.rim === 'rugged' ? '#2c2f33' : '#b6bbbf', shine: 0.85 };
  const parts = [
    piece(turn([[rim, w / 2 - 0.005], [rim + (r - rim) * 0.45, w / 2 + 0.006], [r - 0.028, w / 2 - 0.004], [r - 0.004, w / 2 - 0.035], [r, 0], [r - 0.004, -w / 2 + 0.035], [r - 0.028, -w / 2]].reverse() as [number, number][]), rubber),
    piece(turn([[0.001, w / 2 - 0.1], [rim * 0.86, w / 2 - 0.1], [rim * 0.93, w / 2 - 0.02], [rim, w / 2 - 0.004], [rim + 0.012, w / 2 + 0.002]].reverse() as [number, number][]), { color: c.rim === 'wire' || c.rim === 'steel' ? '#9ea3a7' : '#25282b', shine: 0.6 }),
    piece(turn([[rim * 0.92, w / 2 - 0.012], [rim, w / 2 + 0.004], [rim + 0.012, w / 2 + 0.002]].reverse() as [number, number][]), c.rim === 'rugged' ? alloy : CHROME),
  ];
  const spoke = (k: number, count: number, wide: number, deep: number, twist = 0, look = alloy) => piece(new THREE.BoxGeometry(wide, rim * 0.92, deep).translate(twist, rim * 0.5, 0).rotateZ((k / count) * Math.PI * 2).translate(0, 0, w / 2 - 0.03), look);
  const ring = (count: number, wide: number, deep: number, twist = 0) => { for (let k = 0; k < count; k++) parts.push(spoke(k, count, wide, deep, twist)); };
  if (c.rim === 'disc') {
    parts.push(piece(new THREE.CylinderGeometry(rim * 0.96, rim * 0.9, 0.03, n).rotateX(Math.PI / 2).translate(0, 0, w / 2 - 0.02), { color: '#8d9398', shine: 0.75 }));
    for (let k = 0; k < 5; k++) parts.push(piece(new THREE.BoxGeometry(0.05, rim * 0.5, 0.01).translate(0.02, rim * 0.6, 0).rotateZ((k / 5) * Math.PI * 2).translate(0, 0, w / 2 - 0.003), { color: '#1c1f22', shine: 0.5 }));
  } else if (c.rim === 'steel') {
    parts.push(piece(new THREE.CylinderGeometry(rim * 0.55, rim * 0.72, 0.045, n).rotateX(Math.PI / 2).translate(0, 0, w / 2 - 0.045), { color: '#b9bec2', shine: 0.7 }));
    if (!d) for (let k = 0; k < 8; k++) parts.push(piece(new THREE.CircleGeometry(rim * 0.1, 8).translate(0, rim * 0.8, 0).rotateZ((k / 8) * Math.PI * 2).translate(0, 0, w / 2 - 0.05), { color: '#141517' }));
  } else if (c.rim === 'wire') ring(d ? 8 : 26, 0.007, 0.008, 0.02);
  else if (c.rim === 'many') ring(d ? 7 : 10, 0.028, 0.03);
  else if (c.rim === 'rugged') ring(6, 0.075, 0.05);
  else for (let k = 0; k < 5; k++) parts.push(spoke(k + 0.09, 5, 0.032, 0.04), ...(d ? [] : [spoke(k - 0.09, 5, 0.032, 0.04)]));
  if (c.rim === 'wire' && !d) parts.push(piece(turn([[r * 0.92, w / 2 + 0.003], [r * 0.7, w / 2 + 0.006]]), { color: '#ece8dc', shine: 0.15 }));
  parts.push(piece(new THREE.CylinderGeometry(rim * 0.17, rim * 0.2, 0.03, d ? 8 : 16).rotateX(Math.PI / 2).translate(0, 0, w / 2 - 0.006), c.chrome ? CHROME : { color: '#3a3e42', shine: 0.8 }));
  if (!d && c.rim !== 'disc' && c.rim !== 'steel' && c.rim !== 'wire') parts.push(piece(new THREE.CylinderGeometry(rim * 0.72, rim * 0.72, 0.012, 24).rotateX(Math.PI / 2).translate(0, 0, w / 2 - 0.085), { color: '#777c80', shine: 0.8 }), piece(block(rim * 0.34, rim * 0.62, 0.05, rim * 0.56, 0, w / 2 - 0.075), { color: '#a11d17', shine: 0.5 }));
  return parts;
}

/** Lights, grille, doors, mirrors and everything else on the outside. */
function fittings(h: Hull, d: Detail): THREE.BufferGeometry[] {
  const { c } = h;
  const { nose, tail, half } = c;
  const parts: THREE.BufferGeometry[] = [];
  /** A patch lying on both sides of the body, between two points along and two heights. */
  const patch = (x0: number, x1: number, y0: (t: number) => number, y1: (t: number) => number, look: Look, out = 0.006, nx = 6, ny = 2, ease = 1) => {
    if (d === 2) [nx, ny] = [2, 1];
    for (const s of [1, -1]) parts.push(piece(sheet((u, v) => { const x = lerp(x0, x1, u ** ease); const y = lerp(y0(u), y1(u), v); return [x + (x0 > nose - 0.02 || x0 < tail + 0.02 ? Math.sign(x0) * 0.004 * (1 - u) : 0), y, s * (h.side(x, y) + out)]; }, nx, ny, (x1 < x0) === (s > 0)), look));
  };
  const [hood, boot] = [h.top(nose), h.top(tail)];
  const [frontLow, backLow] = [h.low(nose), h.low(tail)];
  const wn = h.wide(nose);
  const wt = h.wide(tail);
  const face = c.face ?? 'grille';
  const flat = (l: number, hi: number, w: number, y: number, z: number, look: Look, x = nose) => parts.push(piece(block(l, hi, w, x + Math.sign(x) * (l / 2 - 0.004), y, z), look));
  // Headlamps wrap round from the front to the side.
  const lampHigh = face === 'split' ? 0.05 : face === 'bar' ? 0.055 : face === 'slim' || face === 'electric' || face === 'claw' ? 0.075 : face === 'truck' ? 0.17 : 0.125;
  const y1 = hood - 0.075;
  if (face === 'round') {
    const r = c.chrome ? 0.1 : 0.095;
    const low = c.straight ? 0 : Math.min(0.02, c.soft ?? 0);
    for (const s of [1, -1]) {
      const [x, y, z] = [nose - 0.05, hood - r - 0.02 - low, s * (wn - 0.02)];
      parts.push(piece(new THREE.CylinderGeometry(r + 0.022, r + 0.03, 0.16, [28, 14, 7][d]).rotateZ(-Math.PI / 2).translate(x, y, z), c.chrome ? CHROME : c.extra === 'spare' ? BLACK : PAINT));
      parts.push(piece(new THREE.SphereGeometry(r, [24, 12, 7][d], [8, 4, 2][d], 0, Math.PI * 2, 0, Math.PI / 2).rotateZ(-Math.PI / 2).scale(0.35, 1, 1).translate(x + 0.078, y, z), LAMP));
    }
  } else {
    const long = face === 'split' ? 0.3 : face === 'bar' ? 0.38 : face === 'hex' ? 0.56 : face === 'electric' ? 0.5 : face === 'truck' || face === 'flat' ? 0.26 : 0.46;
    patch(nose, nose - long, () => y1 - lampHigh, (t) => y1 + t * (h.top(nose - long) - hood) * 0.5 - t * lampHigh * 0.25, GLOSS, 0.01, 10, d ? 2 : 5, 2);
    patch(nose, nose - long * 0.82, () => y1 - lampHigh * 0.8, (t) => y1 - lampHigh * 0.2 + t * (h.top(nose - long) - hood) * 0.4, LAMP, 0.015, 10, d ? 2 : 5, 2);
    for (const s of [1, -1]) {
      const w = face === 'electric' ? 0.1 : 0.17;
      flat(0.012, lampHigh, w, y1 - lampHigh / 2, s * (wn - w / 2 - 0.01), GLOSS);
      flat(0.018, lampHigh * 0.6, w * 0.8, y1 - lampHigh / 2, s * (wn - w / 2 - 0.01), LAMP);
    }
  }
  const wide = (wn - (face === 'round' ? 0.16 : 0.2)) * 2;
  const gap = y1 - frontLow;
  /** A flat shape on the nose, given as half of its outline from the middle out. */
  const plate = (points: [number, number][], look: Look, out: number) => {
    const shape = new THREE.Shape([...points, ...[...points].reverse().map(([z, y]) => [-z, y] as [number, number])].map(([z, y]) => new THREE.Vector2(z, y)));
    parts.push(piece(new THREE.ShapeGeometry(shape).rotateY(Math.PI / 2).translate(nose + out, 0, 0), look));
  };
  const low0 = frontLow + 0.03;
  const slats = (n: number, w0: number, w1: number, y0: number, y2: number, look: Look) => { if (d === 0) for (let i = 1; i < n; i++) flat(0.017, 0.008, lerp(w0, w1, i / n) * 2, lerp(y0, y2, i / n), 0, look); };
  if (face === 'hex') {
    // One tall grille with a bright edge.
    const [a, b, m] = [wide * 0.26, wide * 0.4, y1 - gap * 0.34];
    plate([[a + 0.02, low0 + 0.07], [b + 0.03, m], [b - 0.05, y1 + 0.012]], CHROME, 0.006);
    plate([[a, low0 + 0.085], [b, m], [b - 0.07, y1 - 0.004]], GLOSS, 0.01);
    slats(9, a, b - 0.05, low0 + 0.085, y1 - 0.01, { color: '#4a4f54', shine: 0.7 });
    for (const s of [1, -1]) flat(0.014, gap * 0.26, 0.16, frontLow + gap * 0.22, s * (wn - 0.12), BLACK);
    plate([[wide * 0.4, low0], [wide * 0.44, low0 + 0.035]], BLACK, 0.012);
  } else if (face === 'slim') {
    // Narrow eyes over one wide mouth.
    plate([[wide * 0.5, low0], [wide * 0.4, frontLow + gap * 0.5]], BLACK, 0.012);
    slats(6, wide * 0.48, wide * 0.4, low0, frontLow + gap * 0.5, { color: '#3b4045', shine: 0.5 });
    flat(0.012, 0.03, wide, y1 - 0.045, 0, GLOSS);
  } else if (face === 'split') {
    // Thin running lights above, headlamps down in the bumper.
    flat(0.014, gap * 0.3, wide * 0.95, y1 - gap * 0.24, 0, GLOSS);
    if (d < 2) for (let i = -5; i <= 5; i++) flat(0.022, gap * 0.26, 0.018, y1 - gap * 0.24, i * wide * 0.082, { color: '#7b8287', shine: 0.8 });
    for (const s of [1, -1]) { flat(0.016, gap * 0.34, 0.24, frontLow + gap * 0.4, s * (wn - 0.13), BLACK); flat(0.026, 0.1, 0.17, frontLow + gap * 0.44, s * (wn - 0.13), LAMP); }
    flat(0.014, gap * 0.16, wide * 0.8, frontLow + gap * 0.14, 0, { color: '#8b9196', shine: 0.7 });
  } else if (face === 'bar') {
    // One line of light from side to side.
    flat(0.016, 0.03, wn * 1.9, y1 - 0.026, 0, LAMP);
    plate([[wide * 0.36, low0], [wide * 0.46, frontLow + gap * 0.3]], BLACK, 0.012);
    for (const s of [1, -1]) { flat(0.012, 0.15, 0.13, frontLow + gap * 0.5, s * (wn - 0.09), GLOSS); if (d < 2) flat(0.02, 0.05, 0.08, frontLow + gap * 0.56, s * (wn - 0.09), LAMP); }
  } else if (face === 'claw') {
    for (const s of [1, -1]) { flat(0.013, gap * 0.52, 0.09, y1 - gap * 0.3, s * (wn - 0.055), GLOSS); flat(0.02, gap * 0.42, 0.025, y1 - gap * 0.28, s * (wn - 0.05), LAMP); }
    plate([[wide * 0.3, low0], [wide * 0.52, low0 + 0.04], [wide * 0.36, frontLow + gap * 0.42]], BLACK, 0.012);
    slats(5, wide * 0.44, wide * 0.36, low0 + 0.03, frontLow + gap * 0.42, { color: '#3b4045', shine: 0.5 });
  } else if (face === 'electric') {
    flat(0.012, gap * 0.24, wide * 1.05, frontLow + gap * 0.2, 0, BLACK);
    if (c.straight) flat(0.02, 0.03, wn * 1.96, y1 + 0.01, 0, LAMP);
  } else if (face === 'sport') {
    flat(0.014, gap * 0.4, wide * 0.92, frontLow + gap * 0.28, 0, BLACK);
    if (d === 0) for (let i = 0; i < 4; i++) flat(0.02, 0.008, wide * 0.9, frontLow + gap * (0.13 + i * 0.1), 0, { color: '#33373b', shine: 0.5 });
    flat(0.012, gap * 0.12, wide * 0.7, y1 - gap * 0.13, 0, GLOSS);
  } else if (face === 'truck') {
    flat(0.03, gap * 0.52, wide * 0.98, y1 - gap * 0.27, 0, GLOSS);
    if (d < 2) for (let i = 0; i < 4; i++) flat(0.045, 0.022, wide * 0.94, y1 - gap * (0.1 + i * 0.12), 0, CHROME);
    parts.push(piece(slab(nose + 0.1, nose - 0.25, frontLow + 0.02, frontLow + 0.2, wn + 0.05, 0.03, d ? 10 : 18), c.chrome ? CHROME : { color: '#3a3e42', shine: 0.7 }));
  } else if (face === 'flat') {
    flat(0.016, 0.16, wide * 0.8, y1 - 0.1, 0, BLACK);
    parts.push(piece(slab(nose + 0.07, nose - 0.3, frontLow + 0.0, frontLow + 0.24, wn + 0.06, 0.04, d ? 10 : 18), { color: '#2a2c2f', shine: 0.2 }));
  } else if (face === 'round') {
    if (c.extra === 'spare') { if (d < 2) for (let i = -3; i <= 3; i++) flat(0.012, 0.24, 0.045, y1 - 0.13, i * 0.085, GLOSS); }
    else if (c.extra !== 'camper' && c.name !== '1960s bug' && c.name !== 'Sports car') { flat(0.014, 0.15, wide * 0.94, y1 - 0.1, 0, GLOSS); if (c.chrome && d < 2) for (let i = 0; i < 4; i++) flat(0.022, 0.012, wide * 0.94, y1 - 0.045 - i * 0.036, 0, CHROME); }
    if (c.name === 'Sports car' || c.name === 'Retro hatchback') flat(0.012, 0.1, wide * 0.9, frontLow + 0.09, 0, BLACK);
    if (c.extra === 'spare' || c.name === '1950s pickup') parts.push(piece(slab(nose + 0.14, nose - 0.05, frontLow, frontLow + 0.13, half * 0.96, 0.03, d ? 8 : 14), c.chrome ? CHROME : { color: '#222427', shine: 0.3 }));
  } else {
    flat(0.014, gap * 0.24, wide * 0.9, y1 - gap * 0.18, 0, GLOSS);
    if (d === 0) for (let i = 0; i < 4; i++) flat(0.02, 0.009, wide * 0.88, y1 - gap * (0.1 + i * 0.055), 0, CHROME);
    flat(0.012, gap * 0.24, wide * 0.86, frontLow + gap * 0.17, 0, BLACK);
    if (d < 2) for (const s of [1, -1]) flat(0.016, 0.05, 0.09, frontLow + gap * 0.2, s * wn * 0.8, LAMP);
  }
  // Older cars wear chrome bumpers.
  if (c.chrome && face === 'round' && c.name !== '1950s pickup') for (const [x, w, low] of [[nose, wn, frontLow], [tail, wt, backLow]] as const) {
    parts.push(piece(slab(Math.max(x, x + Math.sign(x) * 0.11), Math.min(x, x + Math.sign(x) * 0.11), low + 0.05, low + 0.17, w + 0.12, 0.025, d ? 8 : 16), CHROME));
    if (d < 2) for (const s of [1, -1]) parts.push(piece(new THREE.CapsuleGeometry(0.028, 0.12, 3, 8).translate(x + Math.sign(x) * 0.12, low + 0.13, s * w * 0.45), CHROME));
  }
  // Tail lamps.
  const t1 = boot - 0.09;
  const back = c.rear ?? 'wide';
  if (back === 'round') {
    for (const s of [1, -1]) for (const k of c.extra === 'fins' ? [0, 1] : [0]) parts.push(piece(new THREE.SphereGeometry(0.06, [18, 10, 6][d], [8, 5, 3][d]).scale(0.7, c.name === '1960s bug' || c.extra === 'camper' ? 1.5 : 1, 1).translate(tail + 0.02, t1 - 0.04, s * (wt - 0.06 - k * 0.15)), RED));
  } else if (back === 'tall') {
    const high = Math.min(0.42, (boot - backLow) * 0.52);
    for (const s of [1, -1]) flat(0.03, high, 0.1, t1 + 0.03 - high / 2, s * (wt - 0.06), RED, tail);
    patch(tail, tail + 0.13, () => t1 + 0.03 - high, () => t1 + 0.03, RED, 0.013, 5, d ? 2 : 8, 2);
  } else {
    if (back === 'bar') flat(0.018, 0.055, wt * 1.94, t1 - 0.03, 0, RED, tail);
    else for (const s of [1, -1]) flat(0.02, 0.12, 0.3, t1 - 0.05, s * (wt - 0.16), RED, tail);
    patch(tail, tail + 0.3, () => t1 - 0.03 - (back === 'bar' ? 0.03 : 0.08), (t) => t1 - 0.005 - t * 0.02, RED, 0.013, 6, d ? 2 : 4, 2);
  }
  // Bumper, plates and exhausts.
  flat(0.012, (boot - backLow) * 0.2, wt * 1.7, backLow + (boot - backLow) * 0.1, 0, BLACK, tail);
  if (d < 2) {
    const [py, qy] = [face === 'truck' || face === 'flat' ? frontLow + 0.12 : frontLow + gap * 0.42, backLow + (boot - backLow) * (back === 'tall' ? 0.36 : 0.45)];
    const fx = nose + (face === 'truck' ? 0.1 : face === 'flat' ? 0.07 : c.chrome ? 0.11 : 0);
    for (const [x, y] of [[fx, py], [tail - (c.chrome ? 0.01 : 0), qy]]) {
      flat(0.014, 0.115, 0.31, y, 0, { color: '#f2f3f1', shine: 0.35 }, x);
      if (d === 0) { flat(0.018, 0.05, 0.22, y - 0.008, 0, { color: '#20345f' }, x); flat(0.018, 0.012, 0.13, y + 0.038, 0, { color: '#b0322b' }, x); }
    }
    if (face !== 'electric' && face !== 'bar' && c.extra !== 'robotaxi') for (const s of c.pull > 9 ? [1, -1] : [1]) parts.push(piece(new THREE.CylinderGeometry(0.034, 0.034, 0.12, d ? 8 : 14).rotateZ(Math.PI / 2).translate(tail + 0.02, backLow + 0.02, s * wt * 0.68), CHROME));
    // Doors, handles, fuel flap and mirrors.
    const line = (x: number, from: number, to: number) => { for (const s of [1, -1]) parts.push(piece(sheet((u, v) => { const y = lerp(from, to, v); return [x + (u - 0.5) * 0.011, y, s * (h.side(x, y) + 0.007)]; }, 1, d ? 5 : 16, s < 0), { color: '#0a0b0c' })); };
    const doors = (c.doors ?? [c.cabin[0] - 0.42, (c.cabin[0] + c.cabin[3]) / 2 + 0.05, c.cabin[3] + 0.42]).filter((x) => c.axles.every((a) => Math.abs(x - a) > h.arch * 0.75));
    for (const x of doors) line(x, h.low(x) + 0.05, h.top(x) - 0.03);
    doors.slice(1).forEach((x) => {
      const y = h.top(x) - h.soft - 0.05;
      for (const s of [1, -1]) parts.push(piece(new THREE.CapsuleGeometry(0.014, 0.13, 3, 6).rotateZ(Math.PI / 2).translate(x + 0.16, y, s * (h.side(x + 0.16, y) + 0.008)), c.chrome ? CHROME : PAINT));
    });
    // The bonnet and boot lid.
    const seam = (x: number) => parts.push(piece(sheet((u, v) => { const q = u * 2 - 1; const w = h.wide(x) - h.soft; return [x + (v - 0.5) * 0.012, h.top(x) + (h.middle(x) - h.top(x)) * (1 - q * q) + 0.003, q * w]; }, d ? 4 : 10, 1), { color: '#0a0b0c' }));
    if (!c.straight && c.cabin[0] < nose - 0.6) seam(nose - 0.3);
    if (!c.open && !c.box && c.cabin[3] > tail + 0.4 && c.cabin[2] < c.cabin[1] - 0.6) seam(c.cabin[3] - 0.1);
    const mx = c.cabin[0] - (c.straight ? 0.75 : 0.22);
    const my = h.top(mx) + 0.09;
    for (const s of [1, -1]) {
      const mz = s * (h.wide(mx) + 0.1);
      const old = c.chrome && face === 'round';
      parts.push(piece(block(0.04, 0.025, 0.13, mx, my - 0.06, s * (h.wide(mx) + 0.0)), BLACK));
      parts.push(piece(new THREE.SphereGeometry(0.1, d ? 8 : 16, d ? 6 : 10).scale(old ? 0.35 : 0.75, old ? 0.62 : c.box || c.roof > 2.3 ? 1.6 : 0.68, old ? 0.7 : 1).translate(mx, my + (c.box ? 0.1 : 0), mz), old ? CHROME : PAINT));
      parts.push(piece(new THREE.CircleGeometry(0.062, d ? 8 : 16).rotateY(-Math.PI / 2).scale(1, old ? 0.8 : c.box || c.roof > 2.3 ? 1.6 : 0.8, old ? 0.8 : 1.15).translate(mx - (old ? 0.034 : 0.07), my + (c.box ? 0.1 : 0), mz), { color: '#9fb5c2', shine: 1 }));
    }
    // Black cladding, or a bright line along the sills.
    const [fa, ra] = c.axles;
    if (c.trim) {
      patch(fa - h.arch - 0.01, ra + h.arch + 0.01, () => h.sill - 0.01, () => h.sill + 0.13, BLACK, 0.012, 8, 2);
      for (const a of c.axles) for (const s of [1, -1]) parts.push(piece(sheet((u, v) => { const q = u * Math.PI; const r = h.arch + 0.055 * v; const [x, y] = [a + Math.cos(q) * r, c.wheel + Math.sin(q) * r * (c.straight ? 0.98 : 1)]; return [x, y, s * (h.side(x, Math.max(h.sill, y)) + 0.014)]; }, d ? 9 : 18, 1, s > 0), BLACK));
    }
    if (c.chrome && c.name !== 'Full-size SUV') for (const [a, b] of [[nose - 0.4, fa + h.arch + 0.02], [fa - h.arch - 0.02, ra + h.arch + 0.02], [ra - h.arch - 0.02, tail + 0.3]]) if (a - b > 0.15) patch(a, b, () => c.wheel + h.arch * 0.62, () => c.wheel + h.arch * 0.62 + 0.026, CHROME, 0.007, 8, 1);
  }

  // The box on the back of a truck.
  if (c.box) {
    const { from, to, high, color } = c.box;
    const look: Look = color ? { color, shine: 0.6 } : { ...PAINT, shine: 0.7 };
    const low = color ? c.wheel * 2 + 0.12 : h.sill + 0.5;
    parts.push(piece(slab(from, to, low, high, half + 0.015, 0.05, [22, 14, 8][d]), look));
    if (d < 2) {
      for (const y of [low + 0.03, high - 0.05]) for (const s of [1, -1]) parts.push(piece(block(from - to - 0.16, 0.05, 0.02, (from + to) / 2, y, s * (half + 0.02)), { color: '#b9bec2', shine: 0.7 }));
      // A roller door, with its corner lights.
      for (let i = 0; i < 9; i++) parts.push(piece(block(0.012, (high - low - 0.3) / 9 - 0.012, half * 1.72, to - 0.004, low + 0.15 + ((i + 0.5) * (high - low - 0.3)) / 9), { color: '#d5d8da', shine: 0.5 }));
      for (const s of [1, -1]) parts.push(piece(block(0.03, 0.05, 0.12, to - 0.01, high - 0.07, s * half * 0.88), RED), piece(block(0.03, 0.04, 0.1, from + 0.01, high - 0.07, s * half * 0.88), { color: '#e08a1e', shine: 0.8, glow: '#a35a10' }));
    }
  }
  return parts.filter((g) => g.getAttribute('position').count > 0);
}

/** What makes some of them what they are. */
function extras(h: Hull, d: Detail): THREE.BufferGeometry[] {
  const { c } = h;
  const [foot, front, back, rear] = c.cabin;
  const mid = (front + back) / 2;
  const both = (make: (s: number) => THREE.BufferGeometry[]) => [1, -1].flatMap(make);
  switch (c.extra) {
    case 'taxi':
      return [piece(slab(mid + 0.13, mid - 0.13, c.roof - 0.01, c.roof + 0.17, 0.34, 0.03, d ? 8 : 16), { color: '#f7f3e8', glow: '#ffd98a', shine: 0.6 }), ...both((s) => [0, 1].flatMap((row) => Array.from({ length: d ? 0 : 12 }, (_, i) => i).filter((i) => (i + row) % 2 === 0).map((i) => {
        const [x, y] = [0.9 - i * 0.16, 0.62 + row * 0.07];
        return piece(block(0.16, 0.07, 0.006, x, y, s * (h.side(x, y) + 0.004)), { color: '#15171a', shine: 0.6 });
      })))];
    case 'robotaxi':
      return [
        piece(new THREE.CylinderGeometry(0.36, 0.46, 0.13, [28, 14, 8][d]).translate(mid + 0.2, c.roof + 0.04, 0), { color: '#f1f2f2', shine: 0.7 }),
        piece(new THREE.CylinderGeometry(0.17, 0.19, 0.2, [28, 14, 8][d]).translate(mid + 0.2, c.roof + 0.2, 0), { color: '#0c0d0f', shine: 1, glow: '#1d6f8f' }), piece(new THREE.CylinderGeometry(0.19, 0.17, 0.05, [28, 14, 8][d]).translate(mid + 0.2, c.roof + 0.32, 0), { color: '#f1f2f2', shine: 0.7 }),
        ...(d === 2 ? [] : both((s) => [[c.nose - 0.42, h.top(c.nose - 0.42) - 0.16], [c.tail + 0.32, h.top(c.tail + 0.32) - 0.12]].map(([x, y]) => piece(new THREE.CylinderGeometry(0.075, 0.09, 0.17, 14).translate(x, y, s * (h.side(x, y) + 0.05)), { color: '#17191c', shine: 0.85 })))),
      ];
    case 'police':
      return [
        // White doors, a push bar and the light bar.
        ...both((s) => [piece(sheet((u, v) => { const x = lerp(foot - 0.42, c.axles[1] + h.arch + 0.05, u); const y = lerp(h.sill + 0.12, h.top(x) - h.soft - 0.01, v); return [x, y, s * (h.side(x, y) + 0.01)]; }, d ? 4 : 12, d ? 3 : 10, s > 0), { color: '#f2f3f4', shine: 0.88 })]),
        piece(block(0.05, 0.4, 0.05, c.nose + 0.09, 0.62, 0.34), BLACK), piece(block(0.05, 0.4, 0.05, c.nose + 0.09, 0.62, -0.34), BLACK), piece(block(0.05, 0.05, 1.1, c.nose + 0.09, 0.78), BLACK), piece(block(0.05, 0.05, 1.1, c.nose + 0.09, 0.52), BLACK),
        piece(slab(mid + 0.42, mid + 0.14, c.roof + 0.03, c.roof + 0.13, 0.6, 0.03, d ? 8 : 16), { color: '#1a1d21', shine: 0.9 }), piece(block(0.24, 0.07, 0.42, mid + 0.28, c.roof + 0.085, 0.37), { color: '#1c3fc4', shine: 1, glow: '#2a5cff' }), piece(block(0.24, 0.07, 0.42, mid + 0.28, c.roof + 0.085, -0.37), { color: '#c21a16', shine: 1, glow: '#ff2018' }),
      ];
    case 'ambulance':
      return [
        ...both((s) => [piece(block(3.72, 0.2, 0.012, -1.2, 1.42, s * (c.half + 0.02)), { color: '#c4221f', shine: 0.7 }), ...[0, 1, 2].map((k) => piece(block(0.6, 0.17, 0.014, -1.2, 2.1, s * (c.half + 0.021)).applyMatrix4(new THREE.Matrix4().makeTranslation(-1.2, 2.1, 0).multiply(new THREE.Matrix4().makeRotationZ((k * Math.PI) / 3)).multiply(new THREE.Matrix4().makeTranslation(1.2, -2.1, 0))), { color: '#1d4fa0', shine: 0.7 }))]),
        ...[0.55, -2.95].flatMap((x) => [0.7, -0.7].map((z) => piece(block(0.2, 0.12, 0.36, x, 2.76, z), { color: '#c21a16', shine: 1, glow: '#ff2018' }))),
      ];
    case 'food':
      return [
        // The hatch, its awning and the menu.
        piece(block(2.1, 0.86, 0.03, -1.0, 1.95, c.half + 0.02), { color: '#1b1510', glow: '#ffcf87' }), piece(block(2.2, 0.05, 0.34, -1.0, 1.5, c.half + 0.16), { color: '#c9cdd0', shine: 0.8 }),
        ...Array.from({ length: 9 }, (_, i) => piece(block(0.25, 0.02, 0.8, 0, 0, 0.4).rotateX(0.3).translate(-2.0 + i * 0.25, 2.46, c.half + 0.02), { color: i % 2 ? '#f6f2e6' : '#c8322b' })),
        piece(block(0.62, 0.8, 0.02, 0.62, 1.95, c.half + 0.022), { color: '#22302a' }), ...(d === 2 ? [] : [0, 1, 2, 3]).map((i) => piece(block(0.4, 0.03, 0.024, 0.62, 2.2 - i * 0.14, c.half + 0.024), { color: '#e9e4d2' })),
        piece(new THREE.CylinderGeometry(0.16, 0.18, 0.3, 14).translate(-2.2, 3.02, 0), { color: '#b9bec2', shine: 0.8 }), piece(block(3.6, 0.3, 0.02, -1, 1.12, c.half + 0.021), { color: '#f6d25a', shine: 0.6 }), piece(block(3.6, 0.3, 0.02, -1, 1.12, -c.half - 0.021), { color: '#f6d25a', shine: 0.6 }),
      ];
    case 'wing':
      return [piece(loft([[c.tail + 0.3, 0.92, 1.18, 1.2, 4], [c.tail + 0.12, 0.94, 1.17, 1.21, 4], [c.tail - 0.02, 0.92, 1.2, 1.22, 4]], 10), GLOSS), ...both((s) => [piece(block(0.12, 0.26, 0.02, c.tail + 0.14, 1.05, s * 0.55), GLOSS),
        // Air intakes ahead of the rear wheels.
        piece(sheet((u, v) => { const x = lerp(-0.42, -0.86, u); const y = lerp(0.42 + u * 0.05, 0.78, v); return [x, y, s * (h.side(x, y) + 0.004)]; }, 4, 3, s > 0), BLACK)])];
    case 'spare':
      return [...wheel(c, d).map((g) => g.rotateY(-Math.PI / 2).translate(c.tail - 0.16, 1.02, 0.08)), piece(block(0.14, 0.2, 0.2, c.tail - 0.04, 1.02, 0.08), BLACK), ...(d < 2 ? both((s) => [piece(block(1.7, 0.05, 0.1, 0.06, h.sill - 0.02, s * (c.half + 0.05)), BLACK)]) : [])];
    case 'camper':
      return [
        // The white V on the nose, a split windscreen and a surfboard on top.
        ...(d < 2 ? both((s) => [piece(sheet((u, v) => { const z = lerp(0.02, h.wide(c.nose) - 0.03, u); return [c.nose + 0.006, lerp(lerp(0.62, 0.9, u ** 0.7), h.top(c.nose) - 0.01, v), s * z]; }, 6, 1, s > 0), { color: '#f4efe0', shine: 0.9 })]) : []),
        piece(block(0.03, 0.72, 0.05, (foot + front) / 2 + 0.1, 1.5).rotateZ(0), { color: '#f4efe0', shine: 0.8 }),
        piece(loft([[1.25, 0.03, 0, 0.05, 2.4], [0.8, 0.2, -0.03, 0.05, 2.6], [-0.6, 0.25, -0.05, 0.03, 2.6], [-1.25, 0.05, -0.03, 0.03, 2.4]], d ? 10 : 18).translate(-0.2, c.roof + 0.12, 0.2), { color: '#f2c14b', shine: 0.7 }), ...(d < 2 ? [0.5, -0.9].map((x) => piece(block(0.05, 0.05, 1.2, x, c.roof + 0.04), BLACK)) : []),
      ];
    case 'fins':
      return both((s) => [piece(loft([[c.tail + 1.25, 0.012, 0.9, 1.0, 3], [c.tail + 0.5, 0.03, 0.88, 1.1, 3], [c.tail + 0.03, 0.028, 0.86, 1.19, 3]], d ? 6 : 12).translate(0, 0, s * (h.wide(c.tail + 0.4) - 0.09)), PAINT)]);
    case 'stripes': {
      // Two racing stripes over the bonnet, roof and boot.
      if (d === 2) return [];
      const stripe: Look = { color: '#f3f1ea', shine: 0.9 };
      const over = (x0: number, x1: number, y: (x: number) => number) => both((s) => [piece(sheet((u, v) => { const x = lerp(x0, x1, v); return [x, y(x) + 0.006, s * lerp(0.05, 0.2, u)]; }, 1, 8, s > 0), stripe)]);
      return [...over(c.nose - 0.04, foot + 0.12, (x) => h.middle(x) - (h.middle(x) - h.top(x)) * 0.05), ...(c.cabin[3] - c.tail > 0.45 ? over(rear - 0.14, c.tail + 0.03, (x) => h.middle(x) - (h.middle(x) - h.top(x)) * 0.05) : [])];
    }
    default:
      return [];
  }
}

function parts(kind: CarKind, d: Detail) {
  const c = car(kind);
  const h = new Hull(c);
  const wide = c.half > 0.95 ? 0.25 : 0.22;
  const frame = [...bodywork(h, d), ...cabin(h, d), ...fittings(h, d), ...extras(h, d)];
  const wheels = c.axles.flatMap((x, i) => [1, -1].map((s) => ({
    front: i === 0,
    at: [x, c.wheel, s * (c.half - wide / 2 - 0.025)] as [number, number, number],
    parts: wheel(c, d).map((g) => (s > 0 ? g : g.rotateY(Math.PI)).translate(x, c.wheel, s * (c.half - wide / 2 - 0.025))),
  })));
  return { frame, wheels };
}
const build = (kind: CarKind, d: Detail) => keep(`car ${kind} ${d}`, () => {
  const { frame, wheels } = parts(kind, d);
  return mergeVertices(merge([...frame, ...wheels.flatMap((w) => w.parts)]));
});
/** For the ones close enough to touch. */
export const carGeometry = (kind: CarKind) => build(kind, 0);
/** The same car a little plainer, for across the street. */
export const midCar = (kind: CarKind) => build(kind, 1);
/** The same car in a few hundred triangles, for further down the street. */
export const farCar = (kind: CarKind) => build(kind, 2);
/** The same car in the parts that turn, for the one you drive. */
export const carMachine = (kind: CarKind): Machine => parts(kind, 0);
