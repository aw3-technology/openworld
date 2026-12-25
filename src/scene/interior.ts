import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { contains } from '../geo/geometry.ts';
import type { Building, Point, Ring, Shop } from '../geo/types.ts';
import { figureGeometry, seated } from '../modules/figures.ts';
import { cafeTable, isFood, withCoat, type Someone } from '../modules/folk.ts';
import { HILLSTONE, hillstoneRoom } from '../modules/hillstone.ts';
import { Meal, type Seat } from '../modules/meal.ts';
import { ROLES } from '../modules/roles.ts';
import { hash } from '../sim/movers.ts';
import { merge, moverMaterial, piece } from './shapes.ts';
import type { Solid } from './solids.ts';

export type RoomKind = 'lobby' | 'office' | 'home' | 'hotel' | 'clothes' | 'shop' | 'food' | 'library' | 'gallery' | 'church' | 'theatre' | 'bar' | 'bank' | 'gym' | 'school' | 'firehouse';
/** A room laid out by hand instead of filled in by the rules below. Everything is placed where it really goes on the map. */
export interface Setting {
  floor: string;
  /** Colours the floor. */
  tint: string;
  ceiling: string;
  wall: () => THREE.MeshStandardMaterial;
  furniture: Record<string, () => THREE.BufferGeometry>;
  /** `blocks` are circles you can't walk through. */
  items: { name: string; at: Point; turn: number; blocks: { x: number; y: number; r: number }[] }[];
  people: { role: string; at: Point; turn: number; sit: boolean; up: number; says?: string[] }[];
  /** Places you can sit down and eat. */
  seats?: Seat[];
  /** Hanging lamps. */
  lamps: Point[];
}
const SETTINGS: Record<string, Setting> = { [HILLSTONE]: hillstoneRoom };
interface Finish { floor: THREE.Material; wall: THREE.Material; ceiling: THREE.Material }
const finishes = new Map<Setting, Finish>();
const finishOf = (s: Setting): Finish => finishes.get(s) ?? finishes.set(s, {
  floor: lit(new THREE.MeshStandardMaterial({ map: floorTexture(s.floor), color: s.tint, roughness: 0.38, side: THREE.DoubleSide }), 0.3),
  wall: s.wall(),
  ceiling: lit(new THREE.MeshStandardMaterial({ color: s.ceiling, roughness: 1, side: THREE.DoubleSide }), 0.3),
}).get(s)!;
const COAT_COLORS = ['#a63d33', '#2f4b73', '#e8e4da', '#26282c', '#4f7355', '#c99a3b', '#7d5a86', '#d58a9a'];

// Furniture, each piece built once. Everything faces +x and stands on the floor.
const box = (w: number, h: number, d: number, x: number, y: number, z: number, color: string, shine = 0.1, glow?: string) => piece(new THREE.BoxGeometry(w, h, d).translate(x, y, z), { color, shine, glow });
const tube = (r: number, h: number, x: number, y: number, z: number, color: string, r2 = r) => piece(new THREE.CylinderGeometry(r2, r, h, 12).translate(x, y, z), { color, shine: 0.2 });
const chair = (x: number, z: number, way = 1) => [box(0.46, 0.07, 0.46, x, 0.46, z, '#2b2e33'), box(0.06, 0.5, 0.42, x - way * 0.23, 0.78, z, '#2b2e33'), tube(0.03, 0.4, x, 0.25, z, '#6d7278'), box(0.5, 0.04, 0.06, x, 0.05, z, '#6d7278'), box(0.06, 0.04, 0.5, x, 0.05, z, '#6d7278')];
const FURNITURE: Record<string, () => THREE.BufferGeometry> = {
  desk: () => merge([box(0.8, 0.04, 1.6, 0, 0.73, 0, '#c9a678', 0.3), ...[-0.72, 0.72].map((z) => box(0.7, 0.71, 0.04, 0, 0.36, z, '#e8e8e6')), box(0.03, 0.36, 0.62, 0.16, 1.05, 0, '#121417', 0.7), box(0.005, 0.31, 0.57, 0.142, 1.05, 0, '#5c8fc4', 0.6, '#27496b'), box(0.16, 0.13, 0.05, 0.18, 0.82, 0, '#3b3f45'), box(0.14, 0.02, 0.42, -0.12, 0.76, 0, '#e4e5e6'), tube(0.035, 0.09, 0.05, 0.8, 0.55, '#c0493a', 0.04), ...chair(-0.72, 0.05)]),
  meeting: () => merge([box(3.2, 0.05, 1.3, 0, 0.74, 0, '#8a6442', 0.4), box(0.1, 0.7, 0.8, -1, 0.36, 0, '#33373d'), box(0.1, 0.7, 0.8, 1, 0.36, 0, '#33373d')]),
  sofa: () => merge([box(0.85, 0.26, 2.1, 0, 0.3, 0, '#5f6f7a'), box(0.22, 0.5, 2.1, -0.34, 0.58, 0, '#5f6f7a'), ...[-1, 1].map((s) => box(0.85, 0.36, 0.2, 0, 0.45, s * 1.0, '#556570')), box(0.62, 0.12, 0.88, 0.06, 0.48, -0.45, '#6d7e8a'), box(0.62, 0.12, 0.88, 0.06, 0.48, 0.45, '#6d7e8a')]),
  low: () => merge([box(0.6, 0.05, 1.1, 0, 0.4, 0, '#9a7450', 0.4), ...[-1, 1].flatMap((a) => [-1, 1].map((b) => tube(0.022, 0.38, a * 0.24, 0.19, b * 0.48, '#2b2e33'))), box(0.24, 0.03, 0.32, 0, 0.44, 0.15, '#c0493a')]),
  plant: () => merge([tube(0.2, 0.42, 0, 0.21, 0, '#e2ddd3', 0.25), ...Array.from({ length: 16 }, (_, i) => piece(new THREE.SphereGeometry(0.16, 6, 4).scale(1, 0.12, 0.42).translate(0.2, 0, 0).rotateZ(0.5 + hash(i) * 0.8).rotateY(i * 2.4).translate(0, 0.55 + i * 0.05, 0), { color: i % 3 ? '#3f7a45' : '#5d9450', shine: 0.3 })), tube(0.02, 0.8, 0, 0.8, 0, '#5b4a38')]),
  counter: () => merge([box(0.75, 0.95, 3, 0, 0.48, 0, '#e6e2da'), box(0.9, 0.05, 3.15, 0, 0.98, 0, '#6b4c33', 0.5), box(0.05, 0.3, 0.4, 0.05, 1.17, 0.7, '#17191c', 0.7, '#1c2f40'), box(0.25, 0.04, 0.2, 0.12, 1.02, 0.1, '#33373d')]),
  shelves: () => merge([box(0.5, 0.06, 2.4, 0, 0.12, 0, '#d9d5cc'), ...[0.55, 1.0, 1.45].map((y) => box(0.46, 0.03, 2.4, 0, y, 0, '#d9d5cc')), box(0.03, 1.6, 2.4, 0, 0.9, 0, '#c8c3b8'), ...Array.from({ length: 64 }, (_, i) => box(0.13, 0.16 + hash(i) * 0.14, 0.11, (i % 2 ? 1 : -1) * 0.13, [0.23, 0.68, 1.13, 1.58][(i >> 1) % 4], -1.05 + ((i >> 3) / 7) * 2.1, ['#c0493a', '#2f6b8a', '#e0a93a', '#4f7f55', '#efeae0', '#6a4c86'][Math.floor(hash(i * 3.3) * 6)], 0.3))]),
  books: () => merge([box(0.36, 2.1, 0.04, 0, 1.05, -1.2, '#7a5638'), box(0.36, 2.1, 0.04, 0, 1.05, 1.2, '#7a5638'), ...[0.1, 0.5, 0.9, 1.3, 1.7, 2.08].map((y) => box(0.36, 0.03, 2.4, 0, y, 0, '#7a5638')), ...Array.from({ length: 170 }, (_, i) => box(0.28, 0.22 + hash(i) * 0.1, 0.05 + hash(i * 2) * 0.012, 0, [0.24, 0.64, 1.04, 1.44, 1.84][i % 5], -1.13 + (Math.floor(i / 5) / 34) * 2.28, ['#7d2f2b', '#26456b', '#3f6246', '#c9b98f', '#4b3a5e', '#a87636'][Math.floor(hash(i * 7.7) * 6)]))]),
  rack: () => merge([...[-1, 1].flatMap((s) => [tube(0.018, 1.45, 0, 0.73, s * 0.85, '#b9bdc2'), box(0.55, 0.03, 0.05, 0, 0.03, s * 0.85, '#b9bdc2')]), piece(new THREE.CylinderGeometry(0.016, 0.016, 1.75, 8).rotateX(Math.PI / 2).translate(0, 1.45, 0), { color: '#b9bdc2', shine: 0.8 }), ...Array.from({ length: 17 }, (_, i) => box(0.46 - (i % 3) * 0.04, 0.78 - (i % 4) * 0.08, 0.055, 0, 1.02 + (i % 4) * 0.04, -0.76 + i * 0.095, COAT_COLORS[Math.floor(hash(i * 3.9) * 8)]))]),
  folded: () => merge([box(0.95, 0.05, 1.7, 0, 0.78, 0, '#c9a678', 0.3), ...[-1, 1].flatMap((a) => [-1, 1].map((b) => tube(0.025, 0.77, a * 0.42, 0.38, b * 0.78, '#2b2e33'))), ...Array.from({ length: 24 }, (_, i) => box(0.32, 0.05, 0.36, (i % 2 ? 1 : -1) * 0.23, 0.83 + Math.floor(i / 8) * 0.052, -0.6 + ((i >> 1) % 4) * 0.4, COAT_COLORS[Math.floor(hash(i * 5.1) * 8)]))]),
  mirror: () => merge([box(0.05, 2, 0.9, 0, 1.05, 0, '#2b2e33'), box(0.02, 1.88, 0.8, 0.03, 1.05, 0, '#cfdbe2', 1)]),
  bed: () => merge([box(2, 0.3, 1.6, 0, 0.25, 0, '#8a6a4a'), box(1.95, 0.24, 1.55, 0, 0.5, 0, '#f4f1ea'), box(1.3, 0.08, 1.62, 0.33, 0.62, 0, '#4a6680'), box(0.08, 0.8, 1.7, -1.02, 0.6, 0, '#7a5638'), ...[-1, 1].map((s) => box(0.4, 0.14, 0.6, -0.72, 0.68, s * 0.38, '#ffffff'))]),
  dining: cafeTable,
  kitchen: () => merge([box(0.62, 0.9, 3, 0, 0.45, 0, '#dfe3e2'), box(0.66, 0.04, 3.04, 0, 0.92, 0, '#3a3d42', 0.6), box(0.7, 1.9, 0.75, 0, 0.95, 1.95, '#c9cdd0', 0.6), box(0.35, 0.6, 2.4, -0.14, 1.75, 0, '#dfe3e2'), box(0.45, 0.02, 0.6, 0, 0.95, -0.6, '#0f1114', 0.8)]),
  pew: () => merge([box(0.45, 0.06, 2.2, 0, 0.45, 0, '#7a5232', 0.4), box(0.06, 0.55, 2.2, -0.24, 0.74, 0, '#7a5232', 0.4), ...[-1.08, 1.08].map((z) => box(0.55, 0.92, 0.06, -0.02, 0.46, z, '#5e3d24', 0.4))]),
  altar: () => merge([box(3.4, 0.3, 6, 0, 0.15, 0, '#cfc6b4', 0.3), box(1, 0.95, 2.4, 0, 0.78, 0, '#e9e2d2', 0.4), box(1.06, 0.06, 2.6, 0, 1.28, 0, '#fbf8f0'), ...[-0.8, 0.8].flatMap((z) => [tube(0.05, 0.3, 0, 1.45, z, '#c9a64a'), tube(0.03, 0.24, 0, 1.72, z, '#fffaf0')]), box(0.5, 1.15, 0.6, 0.9, 0.86, 2.3, '#6b4527', 0.4)]),
  seats: () => merge([-0.84, -0.28, 0.28, 0.84].flatMap((z) => [box(0.5, 0.12, 0.5, 0, 0.44, z, '#8e2230'), box(0.12, 0.62, 0.5, -0.26, 0.78, z, '#8e2230'), box(0.42, 0.4, 0.06, -0.02, 0.4, z - 0.28, '#2a2022')])),
  stage: () => merge([box(3.6, 0.9, 9, 0, 0.45, 0, '#5a3a24', 0.5), box(0.12, 4.4, 9, -1.7, 3, 0, '#6e1420'), ...Array.from({ length: 17 }, (_, i) => box(0.16, 4.3, 0.2, -1.58, 3, -4.2 + i * 0.525, i % 2 ? '#8b1a28' : '#5c101b')), ...[-1, 1].map((s) => box(0.5, 5.2, 0.5, 1.4, 2.6, s * 4.4, '#c9a64a', 0.6)), box(0.5, 0.6, 9.3, 1.4, 5.1, 0, '#c9a64a', 0.6)]),
  bar: () => merge([box(0.6, 1.06, 4.4, 0, 0.53, 0, '#4a2f1d', 0.4), box(0.78, 0.06, 4.6, 0, 1.09, 0, '#2b1a10', 0.8), ...[0.95, 1.4, 1.85].map((y) => box(0.24, 0.04, 4.2, -1.5, y, 0, '#6b4527')), ...Array.from({ length: 60 }, (_, i) => tube(0.04, 0.24 + hash(i) * 0.08, -1.5, [1.1, 1.55, 2.0][i % 3], -1.95 + Math.floor(i / 3) * 0.2, ['#3f6b3a', '#7a3d1c', '#c9a040', '#d9e4e4', '#5b1f28'][Math.floor(hash(i * 3) * 5)], 0.03)), ...Array.from({ length: 5 }, (_, i) => [tube(0.17, 0.05, 0.72, 0.76, -1.7 + i * 0.85, '#7a3d2a'), tube(0.03, 0.74, 0.72, 0.38, -1.7 + i * 0.85, '#8d9297')]).flat()]),
  tellers: () => merge([box(0.7, 1.05, 5.4, 0, 0.53, 0, '#7a5638', 0.4), box(0.86, 0.05, 5.6, 0, 1.08, 0, '#e4e0d6', 0.7), ...[-1.8, 0, 1.8].flatMap((z) => [box(0.05, 0.34, 0.44, -0.1, 1.34, z, '#17191c', 0.7, '#1c2f40'), box(0.04, 0.8, 1.2, 0.25, 1.52, z, '#bcd0d6', 0.9)])]),
  weights: () => merge([box(0.5, 0.1, 1.3, 0, 0.46, 0, '#26282c'), box(0.3, 0.4, 0.08, 0, 0.22, -0.5, '#8d9297'), box(0.3, 0.4, 0.08, 0, 0.22, 0.5, '#8d9297'), ...[-1, 1].map((s) => tube(0.03, 1.1, s * 0.45, 0.55, -0.6, '#8d9297')), piece(new THREE.CylinderGeometry(0.02, 0.02, 1.9, 8).rotateZ(Math.PI / 2).translate(0, 1.1, -0.6), { color: '#c4c9cd', shine: 0.8 }), ...[-1, 1].map((s) => piece(new THREE.CylinderGeometry(0.22, 0.22, 0.1, 18).rotateZ(Math.PI / 2).translate(s * 0.8, 1.1, -0.6), { color: '#1b1c1f', shine: 0.3 }))]),
  treadmill: () => merge([box(1.7, 0.16, 0.75, 0, 0.1, 0, '#26282c'), box(1.4, 0.02, 0.5, -0.1, 0.19, 0, '#111214'), ...[-1, 1].map((s) => box(0.06, 1.15, 0.06, 0.72, 0.7, s * 0.34, '#8d9297')), box(0.12, 0.34, 0.74, 0.7, 1.34, 0, '#1b1c1f', 0.6, '#1c3a4a')]),
  pupil: () => merge([box(0.5, 0.04, 0.65, 0.1, 0.72, 0, '#c9a678', 0.3), ...[-1, 1].flatMap((s) => [box(0.04, 0.7, 0.04, 0.3, 0.35, s * 0.28, '#6d7278'), box(0.04, 0.7, 0.04, -0.1, 0.35, s * 0.28, '#6d7278')]), box(0.4, 0.04, 0.4, -0.5, 0.45, 0, '#2f6b8a'), box(0.04, 0.4, 0.4, -0.7, 0.72, 0, '#2f6b8a'), ...[-1, 1].map((s) => box(0.36, 0.44, 0.03, -0.5, 0.22, s * 0.18, '#6d7278'))]),
  board: () => merge([box(0.08, 1.3, 4, -0.6, 1.65, 0, '#24473a'), box(0.1, 0.06, 4.1, -0.58, 0.98, 0, '#a87b4c'), box(0.75, 0.76, 1.5, 0.7, 0.38, 0, '#9a7450', 0.3)]),
  engine: () => merge([box(7.6, 1.9, 2.4, 0, 1.65, 0, '#b8161f', 0.7), box(1.9, 1, 2.3, 2.8, 2.9, 0, '#f3f1ec', 0.6), box(0.04, 0.75, 2, 3.78, 2.85, 0, '#1b2730', 0.9), box(7.7, 0.16, 2.44, 0, 1.5, 0, '#f3f1ec', 0.6), box(5, 0.14, 0.6, -1.1, 2.8, 0, '#c4c9cd', 0.8), box(0.3, 0.16, 1.6, 2.8, 3.48, 0, '#d2232a', 0.6, '#5a0a0d'), box(0.1, 0.5, 1.9, 3.84, 1.2, 0, '#c4c9cd', 0.8), ...[-2.5, 2.5].flatMap((x) => [-1, 1].map((s) => piece(new THREE.CylinderGeometry(0.55, 0.55, 0.36, 20).rotateX(Math.PI / 2).translate(x, 0.55, s * 1.05), { color: '#1b1c1f', shine: 0.2 })))]),
  art: () => merge([box(0.6, 0.9, 0.6, 0, 0.45, 0, '#f1efe9'), piece(new THREE.TorusKnotGeometry(0.22, 0.07, 48, 8).translate(0, 1.25, 0), { color: '#a87636', shine: 0.9 })]),
};
const made = new Map<string, THREE.BufferGeometry>();
const furniture = (name: string, from = FURNITURE) => made.get(name) ?? made.set(name, from[name]()).get(name)!;

/** What goes in each kind of room, and how closely. `edge` items stand against the walls. */
/** `focus` is what a room faces, at the far end from the door. The rest then stands in rows looking at it. */
const LAYOUT: Record<RoomKind, { items: [string, number][]; across: number; along: number; floor: string; people: string[]; share: number; focus?: { name: string; deep: number; wide: number; who?: string } }> = {
  church: { items: [['pew', 1]], across: 1.15, along: 2.9, floor: 'stone', people: ['elder', 'guest'], share: 0.09, focus: { name: 'altar', deep: 2, wide: 3 } },
  theatre: { items: [['seats', 1]], across: 1.1, along: 2.5, floor: 'carpet', people: ['guest', 'diner', 'elder'], share: 0.3, focus: { name: 'stage', deep: 2.2, wide: 4.6, who: 'musician' } },
  bar: { items: [['dining', 6], ['plant', 1]], across: 2.5, along: 2.6, floor: 'wood', people: ['diner', 'guest'], share: 0.5, focus: { name: 'bar', deep: 1.9, wide: 2.4, who: 'waiter' } },
  bank: { items: [['desk', 2], ['sofa', 1], ['plant', 1]], across: 3.8, along: 3.6, floor: 'stone', people: ['office', 'clerk'], share: 0.3, focus: { name: 'tellers', deep: 1.4, wide: 2.9, who: 'office' } },
  gym: { items: [['treadmill', 3], ['weights', 3]], across: 2.7, along: 2, floor: 'carpet', people: ['courier'], share: 0.22 },
  school: { items: [['pupil', 1]], across: 1.7, along: 1.5, floor: 'wood', people: ['guest'], share: 0, focus: { name: 'board', deep: 1.6, wide: 2.1, who: 'elder' } },
  firehouse: { items: [['low', 1], ['plant', 1]], across: 4.2, along: 4.2, floor: 'stone', people: ['firefighter'], share: 0.4, focus: { name: 'engine', deep: 4.1, wide: 1.6, who: 'firefighter' } },
  lobby: { items: [['sofa', 2], ['low', 2], ['plant', 2], ['art', 1]], across: 3.6, along: 4.2, floor: 'stone', people: ['office', 'guest', 'host'], share: 0.1 },
  office: { items: [['desk', 8], ['meeting', 1], ['plant', 1]], across: 2.5, along: 2.3, floor: 'carpet', people: ['office', 'clerk'], share: 0.3 },
  home: { items: [['sofa', 2], ['dining', 2], ['bed', 2], ['low', 1], ['plant', 1], ['kitchen', 1]], across: 3.3, along: 3.4, floor: 'wood', people: ['elder', 'guest'], share: 0.08 },
  hotel: { items: [['bed', 5], ['sofa', 1], ['low', 1], ['plant', 1], ['mirror', 1]], across: 4, along: 3.6, floor: 'carpet', people: ['guest'], share: 0.05 },
  clothes: { items: [['rack', 6], ['folded', 3], ['mirror', 1], ['plant', 1]], across: 2.6, along: 3, floor: 'wood', people: ['clerk', 'guest', 'diner'], share: 0.16 },
  shop: { items: [['shelves', 7], ['folded', 1], ['plant', 1]], across: 2.3, along: 3.2, floor: 'stone', people: ['clerk', 'guest', 'elder'], share: 0.14 },
  food: { items: [['dining', 9], ['plant', 1]], across: 2.3, along: 2.5, floor: 'wood', people: ['diner', 'guest', 'waiter'], share: 0.55 },
  library: { items: [['books', 7], ['dining', 2], ['plant', 1]], across: 2.1, along: 3.3, floor: 'carpet', people: ['elder', 'clerk'], share: 0.12 },
  gallery: { items: [['art', 4], ['plant', 1]], across: 4.5, along: 4.5, floor: 'stone', people: ['guest', 'diner'], share: 0.25 },
};

export function floorTexture(kind: string): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = c.height = 512;
  const g = c.getContext('2d')!;
  if (kind === 'wood') {
    for (let r = 0; r < 16; r++) for (let k = -1; k < 3; k++) {
      const v = 0.82 + hash(r * 7 + k) * 0.3;
      g.fillStyle = `rgb(${172 * v},${128 * v},${84 * v})`;
      g.fillRect(k * 256 + ((r * 97) % 256), r * 32, 255, 31);
      for (let i = 0; i < 5; i++) { g.fillStyle = `rgba(70,40,18,${0.05 + hash(i + r * 3) * 0.08})`; g.fillRect(k * 256 + ((r * 97) % 256), r * 32 + hash(i * 3 + r + k) * 30, 255, 1.4); }
    }
  } else if (kind === 'carpet') {
    g.fillStyle = '#77808a';
    g.fillRect(0, 0, 512, 512);
    for (let i = 0; i < 26000; i++) { const v = 96 + hash(i) * 60; g.fillStyle = `rgba(${v},${v + 6},${v + 14},0.6)`; g.fillRect(hash(i * 2.1) * 512, hash(i * 3.7) * 512, 2, 2); }
  } else {
    for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) { const v = 205 + hash(i * 5 + j) * 22; g.fillStyle = `rgb(${v},${v - 4},${v - 10})`; g.fillRect(i * 128, j * 128, 126.5, 126.5); }
    for (let i = 0; i < 3000; i++) { g.fillStyle = `rgba(110,100,92,${hash(i) * 0.25})`; g.fillRect(hash(i * 1.7) * 512, hash(i * 2.9) * 512, 2.4, 2.4); }
  }
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.setScalar(0.25);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}
const floors = new Map<string, THREE.Material>();
/** Rooms have lamps, so they never go as dark as the street. By candlelight, it's only as bright as the night is dark. */
export function lit<T extends THREE.MeshStandardMaterial>(m: T, own = 0.42, night?: { value: number }): T {
  const before = m.onBeforeCompile;
  const key = m.customProgramCacheKey?.() ?? '';
  m.customProgramCacheKey = () => `${key}-lit${own}${night ? '-candle' : ''}`;
  m.onBeforeCompile = (s, r) => {
    before.call(m, s, r);
    if (night) s.uniforms.uCandle = night;
    s.fragmentShader = `${night ? 'uniform float uCandle;\n' : ''}${s.fragmentShader}`.replace('#include <opaque_fragment>', `outgoingLight += diffuseColor.rgb * ${night ? 'vec3(1.0, 0.72, 0.42) * uCandle' : 'vec3(1.0, 0.95, 0.87)'} * ${own.toFixed(2)};\n#include <opaque_fragment>`);
  };
  return m;
}
const floorOf = (kind: string) => floors.get(kind) ?? floors.set(kind, lit(new THREE.MeshStandardMaterial({ map: floorTexture(kind), roughness: kind === 'carpet' ? 0.98 : 0.38, side: THREE.DoubleSide }))).get(kind)!;
let kit: { wall: THREE.Material; things: THREE.Material; glass: THREE.Material; ceiling: THREE.Material; lamp: THREE.Material } | null = null;
export const materials = () => (kit ??= {
  wall: lit(new THREE.MeshStandardMaterial({ color: '#efece5', roughness: 0.9, side: THREE.DoubleSide })),
  things: lit(moverMaterial({ value: 0.35 }), 0.36),
  glass: new THREE.MeshStandardMaterial({ color: '#cfe0e6', roughness: 0.05, transparent: true, opacity: 0.13, depthWrite: false, side: THREE.DoubleSide }),
  ceiling: lit(new THREE.MeshStandardMaterial({ color: '#f5f4f0', roughness: 1, side: THREE.DoubleSide }), 0.5),
  lamp: new THREE.MeshBasicMaterial({ color: '#fff4de' }),
});
/** Someone to bring the food to a seat, and the meal they bring. */
export function waitOn(seat: Seat, things: THREE.Material): Meal {
  const server = new THREE.InstancedMesh(withCoat(figureGeometry(ROLES.waiter.figure, 0.024, 0.009), 1), things, 1);
  server.setMatrixAt(0, new THREE.Matrix4());
  server.frustumCulled = false;
  const c = new THREE.Color(ROLES.waiter.coat);
  server.geometry.getAttribute('coat').setXYZW(0, c.r, c.g, c.b, 0.55);
  return new Meal(seat, things, server);
}
/** Halls for shows are kept dark: deep red walls under a brown ceiling. */
let dark: { wall: THREE.Material; ceiling: THREE.Material } | null = null;
const darkHall = () => (dark ??= {
  wall: lit(new THREE.MeshStandardMaterial({ color: '#4d1b20', roughness: 0.95, side: THREE.DoubleSide }), 0.3),
  ceiling: lit(new THREE.MeshStandardMaterial({ color: '#2b211e', roughness: 1, side: THREE.DoubleSide }), 0.3),
});

const LIFT = { x: 1.1, back: 0.85, front: 3.05 };
const STAIR = { long: 2.6, wide: 0.72 };
/** One floor's outline: the pieces it's made of, and only the walls that face outside. */
interface Outline {
  pieces: Ring[][];
  walls: [Point, Point][];
}
interface Room {
  group: THREE.Group;
  things: { x: number; y: number; r: number }[];
  people: Someone[];
}

const within = (pieces: Ring[][], e: number, n: number) => pieces.some((r) => contains(r[0], e, n) && !r.slice(1).some((h) => contains(h, e, n)));
/** Works out which stretches of wall face outside, since big buildings are often drawn in several pieces. */
function outlineOf(pieces: Ring[][]): Outline {
  const walls: [Point, Point][] = [];
  for (const rings of pieces) for (const r of rings) r.forEach((a, i) => {
    const b = r[(i + 1) % r.length];
    const long = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (long < 0.05) return;
    const n: Point = [(-(b[1] - a[1]) / long) * 0.35, ((b[0] - a[0]) / long) * 0.35];
    const at = (t: number): Point => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
    const steps = pieces.length > 1 ? Math.max(1, Math.ceil(long / 0.8)) : 1;
    let from = -1;
    for (let k = 0; k <= steps; k++) {
      const m = at((k + 0.5) / steps);
      const open = k < steps && !(within(pieces, m[0] + n[0], m[1] + n[1]) && within(pieces, m[0] - n[0], m[1] - n[1]));
      if (open && from < 0) from = k;
      if (!open && from >= 0) {
        walls.push([at(from / steps), at(k / steps)]);
        from = -1;
      }
    }
  });
  return { pieces, walls };
}

/** Rooms that go with what a place is, for places that aren't shops or restaurants. */
export function placeKind(s: Shop | null): RoomKind | null {
  if (!s) return null;
  if (s.kind === 'place_of_worship') return 'church';
  if (/^(theatre|cinema|music_venue)$/.test(s.kind)) return 'theatre';
  if (/^(bar|pub|nightclub)$/.test(s.kind)) return 'bar';
  if (s.kind === 'bank') return 'bank';
  if (/^(fitness_centre|sports_centre|dance)$/.test(s.kind)) return 'gym';
  if (/^(school|college|university)$/.test(s.kind)) return 'school';
  if (s.kind === 'fire_station') return 'firehouse';
  if (s.kind === 'library') return 'library';
  if (/^(museum|gallery|arts_centre)$/.test(s.kind)) return 'gallery';
  if (/^(hotel|motel|hostel|police|courthouse|townhall|hospital|dentist|veterinary|community_centre|conference_centre|events_venue|post_office|parking)$/.test(s.kind)) return 'lobby';
  return null;
}

/** The inside of a real building: its true footprint and height, with stairs and a lift through the middle. */
export class Interior {
  object = new THREE.Group();
  name: string;
  base: number;
  storeys: number;
  storeyHeight: number;
  /** Height underfoot, above sea level. */
  height: number;
  /** Where you came in, on the wall. */
  door: Point;
  inward: Point;
  core: { at: Point; angle: number; lift: boolean; stairs: boolean; floors: number } | null = null;
  readonly building: Building;
  private rooms = new Map<number, Room>();
  private outline: (up: number) => Outline;
  private shop: Shop | null;
  private setting: Setting | undefined;
  private flight: number | null = null;
  private cabin = new THREE.Group();
  private doors = new THREE.Group();
  private open = 0;
  private lift: { from: number; to: number; t: number } | null = null;

  constructor(solid: Solid, parts: Solid[], from: Point, ground: number, shop: Shop | null) {
    this.building = solid.building;
    this.shop = shop;
    this.setting = SETTINGS[solid.building.id];
    this.name = shop?.name ?? solid.building.name ?? 'This building';
    const top = Math.max(solid.top, ...parts.map((p) => p.top));
    const tall = Math.max(2.9, top - ground);
    // Churches and theatres are one great room, open to the roof.
    const hall = placeKind(shop);
    const open = hall === 'church' || (hall === 'theatre' && tall < 32);
    this.storeys = open ? 1 : Math.max(1, Math.min(90, Math.round(tall / 3.7)));
    // A steeple doesn't make the room below it any taller.
    this.storeyHeight = open ? Math.min(tall, 18) : tall / this.storeys;
    this.base = this.height = ground + 0.14;
    // Parts that start higher up still stand on something, so their floor plan carries on down.
    const piecesAt = (up: number): Ring[][] => parts.filter((s) => up < s.top && (up > s.bottom || s.building.base > 0)).map((s) => {
      const { rings, spire } = s.building;
      const slim = spire ? Math.min(1, (s.top - up) / spire) : 1;
      if (slim === 1) return rings;
      const mid: Point = [rings[0].reduce((a, p) => a + p[0], 0) / rings[0].length, rings[0].reduce((a, p) => a + p[1], 0) / rings[0].length];
      return [rings[0].map((p): Point => [mid[0] + (p[0] - mid[0]) * slim, mid[1] + (p[1] - mid[1]) * slim])];
    });
    const drawn = new Map<number, Outline>();
    this.outline = (up) => {
      const key = Math.round(up * 4);
      let o = drawn.get(key);
      if (!o) drawn.set(key, (o = outlineOf(piecesAt(up).length ? piecesAt(up) : [solid.building.rings])));
      return o;
    };

    // The way in, on the nearest stretch of wall.
    const street = this.outline(ground + 1.2);
    const ring = street.pieces.flatMap((r) => r[0]);
    let best = Infinity;
    [this.door, this.inward] = [ring[0], [1, 0]];
    street.walls.forEach(([a, b]) => {
      const [dx, dy] = [b[0] - a[0], b[1] - a[1]];
      const long = Math.hypot(dx, dy);
      if (long < 1.4) return;
      const t = THREE.MathUtils.clamp(((from[0] - a[0]) * dx + (from[1] - a[1]) * dy) / long ** 2, 0.7 / long, 1 - 0.7 / long);
      const p: Point = [a[0] + dx * t, a[1] + dy * t];
      const d = Math.hypot(p[0] - from[0], p[1] - from[1]);
      if (d >= best) return;
      best = d;
      const n: Point = [-dy / long, dx / long];
      const inside = within(street.pieces, p[0] + n[0] * 0.5, p[1] + n[1] * 0.5) ? 1 : -1;
      [this.door, this.inward] = [p, [n[0] * inside, n[1] * inside]];
    });

    // Stairs and lift go wherever the most room is.
    const xs = ring.map((p) => p[0]);
    const ys = ring.map((p) => p[1]);
    let long = street.walls[0];
    street.walls.forEach(([a, b]) => {
      if (Math.hypot(b[0] - a[0], b[1] - a[1]) > Math.hypot(long[1][0] - long[0][0], long[1][1] - long[0][1])) long = [a, b];
    });
    const angle = Math.atan2(long[1][1] - long[0][1], long[1][0] - long[0][0]);
    // It has to fit on every floor it reaches, so test the top one too.
    const fitsOn = (pieces: Ring[][], p: Point, w: number, d: number, turn: number) => pieces.some((piece) => [[w, d], [-w, d], [w, -d], [-w, -d], [0, 0], [w, 0], [-w, 0]].every(([x, y]) => within([piece], p[0] + Math.cos(turn) * x - Math.sin(turn) * y, p[1] + Math.sin(turn) * x + Math.cos(turn) * y)));
    const middleOf = (k: number) => this.base + (k + 0.5) * this.storeyHeight;
    const reach = (p: Point, w: number, d: number, turn: number) => {
      let k = 0;
      while (k < this.storeys && fitsOn(piecesAt(middleOf(k)), p, w, d, turn)) k++;
      return k;
    };
    if (this.storeys > 1) {
      for (const lift of this.storeys > 2 ? [true, false] : [false]) {
        let score = -Infinity;
        for (let i = 1; i < 16; i++) for (let j = 1; j < 16; j++) for (const turn of [angle, angle + Math.PI / 2]) {
          const p: Point = [Math.min(...xs) + ((Math.max(...xs) - Math.min(...xs)) * i) / 16, Math.min(...ys) + ((Math.max(...ys) - Math.min(...ys)) * j) / 16];
          if (Math.hypot(p[0] - this.door[0], p[1] - this.door[1]) < 5.5 || !fitsOn(street.pieces, p, 3.9, lift ? 4.4 : 1.2, turn)) continue;
          const floors = reach(p, 3.9, lift ? 4.4 : 1.2, turn);
          if (floors < 2) continue;
          // Getting higher matters most, then being in the middle.
          const s = floors * 40 - Math.hypot(p[0] - (Math.min(...xs) + Math.max(...xs)) / 2, p[1] - (Math.min(...ys) + Math.max(...ys)) / 2) - (turn === angle ? 0 : 1);
          if (s > score) [score, this.core] = [s, { at: p, angle: turn, lift, stairs: true, floors }];
        }
        if (this.core) break;
      }
    }
    this.storeys = this.core?.floors ?? 1;
    if (this.core?.lift) this.buildLift();
    this.refresh();
  }

  /** The kind of room on each floor. Shops and cafés are the real ones; offices and homes are a fair guess. */
  kindAt(storey: number): RoomKind {
    const { name = '', facade, height } = this.building;
    if (storey === 0 && this.setting) return 'food';
    const own = placeKind(this.shop);
    // A place with the building to itself carries on upstairs.
    if (own && (storey === 0 || (this.shop!.building && /^(school|gym|library|gallery)$/.test(own)))) return own;
    if (storey > 0 && this.shop?.building && /^(hotel|motel|hostel)$/.test(this.shop.kind)) return 'hotel';
    if (storey === 0 && this.shop) return isFood(this.shop) ? 'food' : /^(clothes|shoes|boutique|department_store|jewelry|bag|fashion|tailor)$/.test(this.shop.sells ?? '') ? 'clothes' : /books/.test(this.shop.sells ?? '') ? 'library' : /art/.test(this.shop.sells ?? '') ? 'gallery' : /bank|theatre|cinema/.test(this.shop.kind) ? 'lobby' : 'shop';
    if (/macy|department store|\bmall\b|shopping|san francisco centre/i.test(name)) return storey % 3 === 2 ? 'shop' : 'clothes';
    if (storey === 0) return 'lobby';
    if (/hotel|\binn\b/i.test(name)) return 'hotel';
    if (/library/i.test(name)) return 'library';
    if (/museum|gallery|arts/i.test(name)) return 'gallery';
    if (this.building.use === 'hotel') return 'hotel';
    if (this.building.use === 'office') return 'office';
    if (this.building.use === 'home' || this.building.use === 'flats') return 'home';
    return facade === 'glass' || facade === 'bands' || height > 45 ? 'office' : 'home';
  }
  floorName(k: number) {
    return k ? String(k + 1) : 'Lobby';
  }
  get storey() {
    return THREE.MathUtils.clamp(Math.round((this.height - this.base) / this.storeyHeight), 0, this.storeys - 1);
  }
  get riding() {
    return this.lift !== null;
  }

  private local(e: number, n: number): Point {
    const { at, angle } = this.core!;
    const [x, y] = [e - at[0], n - at[1]];
    return [x * Math.cos(angle) + y * Math.sin(angle), -x * Math.sin(angle) + y * Math.cos(angle)];
  }
  private world(x: number, y: number): Point {
    const { at, angle } = this.core!;
    return [at[0] + x * Math.cos(angle) - y * Math.sin(angle), at[1] + x * Math.sin(angle) + y * Math.cos(angle)];
  }

  private inRing({ pieces, walls }: Outline, e: number, n: number, room: number): boolean {
    return within(pieces, e, n) && walls.every(([a, b]) => {
      const [dx, dy] = [b[0] - a[0], b[1] - a[1]];
      const t = THREE.MathUtils.clamp(((e - a[0]) * dx + (n - a[1]) * dy) / (dx * dx + dy * dy || 1), 0, 1);
      return Math.hypot(a[0] + dx * t - e, a[1] + dy * t - n) >= room;
    });
  }

  /** Whether you can step from one spot to another, up and down stairs included. */
  canGo(from: Point, to: Point): boolean {
    if (this.lift) return false;
    if (this.core) {
      const [x, y] = this.local(...to);
      const [x0, y0] = this.local(...from);
      const on = Math.abs(x) < STAIR.long && Math.abs(y) < STAIR.wide;
      const was = Math.abs(x0) < STAIR.long && Math.abs(y0) < STAIR.wide;
      if (on) {
        if (Math.abs(y) > STAIR.wide - 0.22) return false;
        if (was) return true;
        // Step on at the foot to go up, or at the head to go down.
        return x0 <= -STAIR.long ? this.storey < this.storeys - 1 : x0 >= STAIR.long ? this.storey > 0 : false;
      }
      if (was) return Math.abs(x) >= STAIR.long;
      if (Math.abs(x) < STAIR.long && Math.abs(y) < STAIR.wide + 0.25) return false;
      if (this.core.lift && Math.abs(x) < LIFT.x + 0.2 && y > LIFT.back - 0.1 && y < LIFT.front + 0.2) {
        const doorway = Math.abs(x) < 0.62;
        return y > LIFT.front - 0.3 ? doorway && this.open > 0.6 : Math.abs(x) < LIFT.x - 0.32 && y > LIFT.back + 0.35;
      }
    }
    if (!this.inRing(this.outline(this.height + 1.2), ...to, 0.42)) return false;
    const things = this.rooms.get(this.storey)?.things ?? [];
    return !things.some((t) => {
      const d = Math.hypot(t.x - to[0], t.y - to[1]);
      return d < t.r && d < Math.hypot(t.x - from[0], t.y - from[1]);
    });
  }

  /** Something the camera shouldn't pass through. */
  blocked(e: number, n: number, up: number): boolean {
    if (this.core) {
      const [x, y] = this.local(e, n);
      const [px, py] = [Math.abs(x), y];
      if (this.inCabin) return px > LIFT.x - 0.12 || py < LIFT.back + 0.1 || py > LIFT.front - 0.08 || up > this.height + 2.4;
      if (this.core.lift && px < LIFT.x + 0.1 && py > LIFT.back - 0.05 && py < LIFT.front + 0.1) return true;
    }
    if (this.flight !== null) {
      // Stay under the next flight up, and under the floor above.
      const [x, y] = this.local(e, n);
      const level = this.base + this.flight * this.storeyHeight;
      if (Math.abs(y) < STAIR.wide && Math.abs(x) < STAIR.long) return up > level + ((x + STAIR.long) / (STAIR.long * 2) + 1) * this.storeyHeight - 0.35;
      if (up > level + this.storeyHeight - 0.35 && this.height < level + this.storeyHeight * 0.75) return true;
    }
    const ceiling = this.flight === null ? this.base + (this.storey + 1) * this.storeyHeight - 0.25 : Infinity;
    return up > ceiling || !this.inRing(this.outline(this.height + 1.2), e, n, 0.25);
  }

  private here: Point = [0, 0];
  get inCabin(): boolean {
    if (!this.core?.lift) return false;
    const [x, y] = this.local(...this.here);
    return Math.abs(x) < LIFT.x && y > LIFT.back && y < LIFT.front;
  }
  get atDoor(): boolean {
    return this.storey === 0 && this.flight === null && Math.hypot(this.here[0] - this.door[0], this.here[1] - this.door[1]) < 2.2;
  }
  nearest(reach = 2.4): Someone | null {
    const list = this.rooms.get(this.storey)?.people ?? [];
    return list.map((p) => ({ p, d: Math.hypot(p.at[0] - this.here[0], p.at[1] - this.here[1]) })).filter((x) => x.d < reach).sort((a, b) => a.d - b.d)[0]?.p ?? null;
  }
  private seats: Seat[] = [];
  /** The nearest free seat, if there's one within reach. */
  seatNear(reach = 1.7): Seat | null {
    if (this.storey > 0) return null;
    return this.seats.map((s) => ({ s, d: Math.hypot(s.at[0] - this.here[0], s.at[1] - this.here[1]) })).filter((x) => x.d < reach).sort((a, b) => a.d - b.d)[0]?.s ?? null;
  }
  /** Sets a table for you, with someone to bring the food. */
  dine(seat: Seat): Meal {
    const meal = waitOn(seat, materials().things);
    this.rooms.get(0)!.group.add(meal.object);
    return meal;
  }
  call(to: number) {
    if (this.inCabin && to !== this.storey) this.lift = { from: this.storey, to, t: 0 };
  }

  /** Moves the lift, its doors, and you with them. */
  update(e: number, n: number, dt: number) {
    this.here = [e, n];
    if (this.core) {
      const [x, y] = this.local(e, n);
      if (Math.abs(x) < STAIR.long && Math.abs(y) < STAIR.wide) {
        this.flight ??= x < 0 ? this.storey : this.storey - 1;
        this.height = this.base + (this.flight + (x + STAIR.long) / (STAIR.long * 2)) * this.storeyHeight;
      } else if (this.flight !== null) {
        this.height = this.base + (this.flight + (x > 0 ? 1 : 0)) * this.storeyHeight;
        this.flight = null;
      }
      if (this.core.lift) {
        const near = Math.abs(x) < 2.2 && y > LIFT.back && y < LIFT.front + 2.2;
        const want = this.lift ? 0 : near ? 1 : 0;
        this.open += THREE.MathUtils.clamp(want - this.open, -dt * 1.8, dt * 1.8);
        if (this.lift) {
          const { from, to } = this.lift;
          if (this.open < 0.02) this.lift.t += dt / Math.min(7, 1.6 + Math.abs(to - from) * 0.55);
          const t = Math.min(1, this.lift.t);
          this.height = this.base + (from + (to - from) * t * t * (3 - 2 * t)) * this.storeyHeight;
          if (this.lift.t >= 1) this.lift = null;
        }
        const level = this.lift || this.inCabin ? this.height : this.base + this.storey * this.storeyHeight;
        this.cabin.position.y = level;
        this.doors.position.y = level;
        this.doors.children.forEach((d, i) => (d.position.x = (i % 2 ? 1 : -1) * (0.31 + this.open * 0.6)));
      }
    }
    this.refresh();
  }

  private shown = -1;
  private refresh() {
    const now = this.storey;
    if (now === this.shown) return;
    this.shown = now;
    for (const [k, r] of this.rooms) if (Math.abs(k - now) > 1) {
      this.object.remove(r.group);
      r.group.traverse((o) => o instanceof THREE.Mesh && o.userData.own && o.geometry.dispose());
      this.rooms.delete(k);
    }
    for (let k = now - 1; k <= now + 1; k++) if (k >= 0 && k < this.storeys && !this.rooms.has(k)) {
      const r = this.build(k);
      this.rooms.set(k, r);
      this.object.add(r.group);
    }
  }

  private buildLift() {
    const { at, angle } = this.core!;
    const m = materials();
    for (const g of [this.cabin, this.doors]) {
      g.position.set(at[0], this.base, -at[1]);
      g.rotation.y = angle;
      this.object.add(g);
    }
    const [w, d] = [LIFT.x * 2 - 0.2, LIFT.front - LIFT.back - 0.2];
    const z = -(LIFT.back + LIFT.front) / 2;
    const shell = merge([box(w, 0.04, d, 0, 0.02, z, '#4b4f55', 0.4), box(w, 0.04, d, 0, 2.5, z, '#eeeeea'), box(0.04, 2.5, d, -w / 2, 1.25, z, '#a8794c', 0.5), box(0.04, 2.5, d, w / 2, 1.25, z, '#a8794c', 0.5), box(w, 2.5, 0.04, 0, 1.25, z + d / 2, '#c9ced2', 0.9), box(w, 0.05, 0.05, 0, 1, z + d / 2 - 0.08, '#d9dde0', 0.9), box(0.02, 0.5, 0.2, w / 2 - 0.03, 1.3, z - d / 2 + 0.35, '#26292e', 0.6, '#3a2a10'), box(0.8, 0.02, 0.8, 0, 2.47, z, '#fff6e4', 0, '#fff0d0')]);
    this.cabin.add(new THREE.Mesh(shell, m.things));
    for (let i = 0; i < 2; i++) this.doors.add(new THREE.Mesh(merge([box(0.62, 2.25, 0.05, 0, 1.13, -LIFT.front - 0.02, '#c4c9cd', 0.85)]), m.things));
  }

  private build(k: number): Room {
    const m = materials();
    const group = new THREE.Group();
    const [low, H] = [this.base + k * this.storeyHeight, this.storeyHeight];
    group.position.y = low;
    const plan0 = this.outline(low + H / 2);
    const { pieces, walls: outside } = plan0;
    const kind = this.kindAt(k);
    const setting = k === 0 ? this.setting : undefined;
    const finish = setting ? finishOf(setting) : kind === 'theatre' ? { ...darkHall(), floor: floorOf('carpet') } : undefined;
    const own = (g: THREE.BufferGeometry, material: THREE.Material, shadow = false) => {
      const mesh = new THREE.Mesh(g, material);
      mesh.userData.own = true;
      mesh.receiveShadow = true;
      mesh.castShadow = shadow;
      group.add(mesh);
      return mesh;
    };
    const slab = (hole: boolean) => mergeGeometries(pieces.map((rings) => {
      const s = new THREE.Shape(rings[0].map(([e, n]) => new THREE.Vector2(e, n)));
      for (const h of rings.slice(1)) s.holes.push(new THREE.Path(h.map(([e, n]) => new THREE.Vector2(e, n))));
      if (hole && within([rings], ...this.core!.at)) s.holes.push(new THREE.Path([[-STAIR.long, -STAIR.wide], [STAIR.long, -STAIR.wide], [STAIR.long, STAIR.wide], [-STAIR.long, STAIR.wide]].map(([x, y]) => new THREE.Vector2(...this.world(x, y)))));
      return new THREE.ShapeGeometry(s).rotateX(-Math.PI / 2);
    }));
    own(slab(k > 0 && !!this.core), finish?.floor ?? floorOf(LAYOUT[kind].floor));
    own(slab(k < this.storeys - 1 && !!this.core).translate(0, H - 0.14, 0), finish?.ceiling ?? m.ceiling, true);

    // Outside walls, with windows you can really look out of.
    const glassy = kind === 'office' || this.building.facade === 'glass' || (k === 0 && kind !== 'home');
    // Theatres have no windows, and churches have tall ones, set high.
    const [sill, head] = kind === 'theatre' ? [2.35, 2.35] : kind === 'church' && H > 4.5 ? [2.35, Math.min(H - 1, 8.5)] : glassy ? [setting ? 0.4 : 0.12, Math.min(H - 0.35, 3.4)] : [0.85, Math.min(H - 0.5, 2.5)];
    const walls: THREE.BufferGeometry[] = [];
    const panes: THREE.BufferGeometry[] = [];
    for (const [a, b] of outside) {
      const long = Math.hypot(b[0] - a[0], b[1] - a[1]);
      if (long < 0.05) continue;
      const turn = Math.atan2(b[1] - a[1], b[0] - a[0]);
      const place = (g: THREE.BufferGeometry) => g.rotateY(turn).translate(a[0], 0, -a[1]);
      const slabOf = (x0: number, x1: number, y0: number, y1: number, thick: number) => new THREE.BoxGeometry(x1 - x0, y1 - y0, thick).translate((x0 + x1) / 2, (y0 + y1) / 2, 0);
      const isDoor = k === 0 && Math.abs((this.door[0] - a[0]) * Math.sin(turn) - (this.door[1] - a[1]) * Math.cos(turn)) < 0.05;
      const doorAt = isDoor ? (this.door[0] - a[0]) * Math.cos(turn) + (this.door[1] - a[1]) * Math.sin(turn) : -9;
      const gap = isDoor && doorAt > 0 && doorAt < long ? [doorAt - 0.6, doorAt + 0.6] : null;
      const run = (y0: number, y1: number, thick: number, cut: boolean) => {
        if (gap && cut) {
          if (gap[0] > 0.02) walls.push(place(slabOf(0, gap[0], y0, y1, thick)));
          if (gap[1] < long - 0.02) walls.push(place(slabOf(gap[1], long, y0, y1, thick)));
        } else walls.push(place(slabOf(0, long, y0, y1, thick)));
      };
      run(0, sill, 0.24, true);
      run(head, H - 0.14, 0.24, false);
      if (sill === head) continue;
      const bay = setting ? 3 : kind === 'church' ? 4.4 : glassy ? 1.6 : 2.6;
      const n = Math.max(1, Math.round(long / bay));
      const pier = setting ? 0.32 : kind === 'church' ? Math.min(1.35, long / n / 3) : glassy ? 0.05 : Math.min(0.55, long / n / 4);
      for (let j = 0; j <= n; j++) {
        const x = (j / n) * long;
        if (gap && x > gap[0] && x < gap[1]) continue;
        walls.push(place(slabOf(Math.max(0, x - pier), Math.min(long, x + pier), sill, head, 0.2)));
      }
      if (gap) for (const x of gap) walls.push(place(slabOf(x - 0.05, x + 0.05, 0, 2.3, 0.28)));
      if (gap) walls.push(place(slabOf(gap[0], gap[1], 2.25, 2.35, 0.28)));
      panes.push(place(new THREE.PlaneGeometry(long, head - sill).translate(long / 2, (sill + head) / 2, 0)));
    }

    const steps: THREE.BufferGeometry[] = [];
    if (this.core) {
      const { at, angle, lift } = this.core;
      const place = (g: THREE.BufferGeometry) => g.rotateY(angle).translate(at[0], 0, -at[1]);
      if (k < this.storeys - 1) {
        const count = Math.round(H / 0.18);
        for (let i = 0; i < count; i++) {
          const run = (STAIR.long * 2) / count;
          steps.push(place(box(run + 0.02, 0.05, STAIR.wide * 2 - 0.08, -STAIR.long + (i + 0.5) * run, ((i + 1) * H) / count - 0.025, 0, '#c4b8a4', 0.2)), place(box(0.02, H / count, STAIR.wide * 2 - 0.08, -STAIR.long + i * run, ((i + 0.5) * H) / count, 0, '#e8e4da')));
        }
        const slope = Math.atan2(H, STAIR.long * 2);
        for (const s of [-1, 1]) {
          const rail = new THREE.BoxGeometry(Math.hypot(H, STAIR.long * 2), 0.05, 0.05).rotateZ(slope).translate(0, H / 2 + 0.95, s * (STAIR.wide - 0.03));
          steps.push(place(piece(rail, { color: '#6b4c33', shine: 0.5 })));
          for (let i = 0; i <= 10; i++) steps.push(place(box(0.025, 0.92, 0.025, -STAIR.long + (i / 10) * STAIR.long * 2, (i / 10) * H + 0.48, s * (STAIR.wide - 0.03), '#3a3e44')));
        }
      }
      // A rail round the opening on the floor above.
      if (k > 0) for (const s of [-1, 1]) steps.push(place(box(STAIR.long * 2, 0.05, 0.05, 0, 1.0, s * (STAIR.wide + 0.05), '#6b4c33', 0.5)), place(box(STAIR.long * 2, 0.9, 0.015, 0, 0.5, s * (STAIR.wide + 0.05), '#b9c9cf', 0.8)));
      if (lift) {
        const z = -(LIFT.back + LIFT.front) / 2;
        const deep = LIFT.front - LIFT.back;
        const shaft = (w: number, h: number, d: number, x: number, y: number, zz: number) => walls.push(place(new THREE.BoxGeometry(w, h, d).translate(x, y, zz)));
        for (const s of [-1, 1]) shaft(0.1, H - 0.14, deep, s * LIFT.x, (H - 0.14) / 2, z);
        shaft(LIFT.x * 2, H - 0.14, 0.1, 0, (H - 0.14) / 2, -LIFT.back);
        for (const s of [-1, 1]) shaft(0.5, H - 0.14, 0.12, s * 0.87, (H - 0.14) / 2, -LIFT.front);
        shaft(1.3, H - 0.14 - 2.25, 0.12, 0, (H - 0.14 + 2.25) / 2, -LIFT.front);
        steps.push(place(box(0.12, 0.2, 0.03, 0.85, 1.2, -LIFT.front - 0.07, '#2b2e33', 0.7, '#6b4a16')));
      }
    }
    const boxes = (list: THREE.BufferGeometry[]) => merge(list.map((g) => { for (const n of Object.keys(g.attributes)) if (n !== 'position' && n !== 'normal') g.deleteAttribute(n); return g; }));
    own(boxes(walls), finish?.wall ?? m.wall, true);
    if (steps.length) own(merge(steps), m.things);
    if (panes.length) own(boxes(panes), m.glass);

    // Furniture in rows, leaving clear paths to the door, the stairs and the lift.
    const things: Room['things'] = [];
    const people: Someone[] = [];
    const plan = LAYOUT[kind];
    const total = plan.items.reduce((s, [, w]) => s + w, 0);
    const turn = plan.focus ? Math.atan2(this.inward[1], this.inward[0]) : (this.core?.angle ?? Math.atan2(this.inward[1], this.inward[0]));
    const put = new Map<string, { e: number; n: number; turn: number; up?: number }[]>();
    const lamps: Point[] = [];
    const xs = pieces.flatMap((r) => r[0].map((p) => p[0]));
    const ys = pieces.flatMap((r) => r[0].map((p) => p[1]));
    const [cx, cy] = [(Math.min(...xs) + Math.max(...xs)) / 2, (Math.min(...ys) + Math.max(...ys)) / 2];
    const span = Math.hypot(Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys)) / 2;
    const seedOf = this.door[0] * 3 + k * 17;
    const nearPath = (e: number, n: number) => {
      const [x, y] = [e - this.door[0], n - this.door[1]];
      const deep = x * this.inward[0] + y * this.inward[1];
      if (k === 0 && Math.abs(x * this.inward[1] - y * this.inward[0]) < 1.3 && deep < 7) return true;
      if (!this.core) return false;
      const [u, v] = this.local(e, n);
      return Math.abs(u) < 4.6 && v > -2 && v < (this.core.lift ? 5.6 : 2);
    };
    const seat = (role: string, at: Point, way: number, sit: boolean, up = 0, lines = ROLES[role].lines) => {
      people.push({ role: lines === ROLES[role].lines ? ROLES[role] : { ...ROLES[role], lines }, seed: seedOf + people.length * 5.3, at, place: this.name });
      const name = `person,${role},${sit}`;
      put.set(name, [...(put.get(name) ?? []), { e: at[0], n: at[1], turn: way, up }]);
    };
    if (setting) {
      // Leave the way in clear, wherever that turned out to be.
      const inWay = (e: number, n: number, r: number) => {
        const [x, y] = [e - this.door[0], n - this.door[1]];
        const deep = x * this.inward[0] + y * this.inward[1];
        return deep < 1.8 + r && Math.abs(x * this.inward[1] - y * this.inward[0]) < 0.7 + r;
      };
      const gone: Point[] = [];
      for (const { name, at, turn: way, blocks } of setting.items) {
        if (blocks.some((b) => inWay(b.x, b.y, b.r))) {
          gone.push(at);
          continue;
        }
        put.set(name, [...(put.get(name) ?? []), { e: at[0], n: at[1], turn: way }]);
        things.push(...blocks);
      }
      this.seats = (setting.seats ?? []).filter((s) => !gone.some((g) => Math.hypot(g[0] - s.at[0], g[1] - s.at[1]) < 1.3));
      for (const p of setting.people) if (!inWay(...p.at, 0.3) && !gone.some((g) => Math.hypot(g[0] - p.at[0], g[1] - p.at[1]) < 1.3)) seat(p.role, p.at, p.turn, p.sit, p.up, p.says);
      lamps.push(...setting.lamps);
    }
    // What the room faces goes as far in from the door as it will fit.
    let front: { at: Point; deep: number; wide: number } | null = null;
    if (plan.focus && !setting) {
      const { name, deep, wide, who } = plan.focus;
      const [ix, iy] = this.inward;
      const spot = (d: number, s: number): Point => [this.door[0] + ix * d - iy * s, this.door[1] + iy * d + ix * s];
      search: for (let d = span * 2; d > deep + 2.6; d -= 0.5) for (const s of [0, 1, -1, 2, -2, 3.5, -3.5, 5, -5, 7, -7, 9, -9]) {
        if (![-1, 0, 1].every((u) => [-1, 0, 1].every((v) => {
          const p = spot(d + u * deep, s + v * wide);
          return this.inRing(plan0, ...p, 0.15) && !(this.core && nearPath(...p));
        }))) continue;
        const at = spot(d, s);
        front = { at, deep, wide };
        put.set(name, [{ e: at[0], n: at[1], turn: turn + Math.PI }]);
        for (let v = -wide; v <= wide; v += 0.7) for (let u = -deep + 0.6; u <= deep; u += 0.8) if (name !== 'bar' || u < 0.9) things.push({ x: at[0] + ix * u - iy * v, y: at[1] + iy * u + ix * v, r: 0.62 });
        if (who) {
          const back = name === 'engine' ? [-deep - 0.8, wide] : name === 'stage' ? [0, 0] : [name === 'board' ? -0.1 : 0.85, name === 'board' ? 1.4 : 0];
          seat(who, [at[0] + ix * back[0] - iy * back[1], at[1] + iy * back[0] + ix * back[1]], turn + Math.PI, false, name === 'stage' ? 0.9 : 0);
        }
        break search;
      }
    }
    const rows = /^(church|theatre|school)$/.test(kind);
    const most = rows ? 420 : 110;
    let index = 0;
    if (!setting) for (let u = -span; u < span; u += plan.across) for (let v = -span; v < span; v += plan.along) {
      const p: Point = [cx + Math.cos(turn) * u - Math.sin(turn) * v, cy + Math.sin(turn) * u + Math.cos(turn) * v];
      index++;
      if ((index + k) % 2 === 0 && this.inRing(plan0, ...p, 0.9) && lamps.length < 90) lamps.push(p);
      if (!this.inRing(plan0, ...p, 1.35) || nearPath(...p) || things.length > most) continue;
      if (rows || front) {
        // Keep an aisle up the middle, and clear floor round whatever the room faces.
        const [x, y] = front ? [front.at[0] - p[0], front.at[1] - p[1]] : [this.door[0] - p[0], this.door[1] - p[1]];
        const [far, side] = [x * this.inward[0] + y * this.inward[1], x * this.inward[1] - y * this.inward[0]];
        if (rows && Math.abs(side) < 1.75) continue;
        if (front && far < front.deep + (rows ? 1.6 : 1.3) && (rows || Math.abs(side) < front.wide + 1.4)) continue;
      }
      let roll = hash(index * 2.3 + seedOf) * total;
      const name = plan.items.find(([, w]) => (roll -= w) < 0)![0];
      if (!rows && hash(index * 7.1 + seedOf) > 0.88) continue;
      put.set(name, [...(put.get(name) ?? []), { e: p[0], n: p[1], turn }]);
      things.push({ x: p[0], y: p[1], r: name === 'plant' ? 0.45 : 0.95 });
      if (hash(index * 4.4 + seedOf) > plan.share || people.length > 26) continue;
      const who = plan.people[Math.floor(hash(index * 9.7) * plan.people.length)];
      if (name === 'pew' || name === 'seats') seat(who, [p[0] + Math.sin(turn) * 0.28, p[1] - Math.cos(turn) * 0.28], turn, true);
      else if (name === 'dining') seat(who === 'waiter' ? 'diner' : who, [p[0] + Math.cos(turn) * 0.72, p[1] + Math.sin(turn) * 0.72], turn + Math.PI, true);
      else if (name === 'desk') seat(who, [p[0] - Math.cos(turn) * 0.72, p[1] - Math.sin(turn) * 0.72], turn, true);
      else seat(who, [p[0] - Math.sin(turn) * 1.25, p[1] + Math.cos(turn) * 1.25], turn + hash(index) * 6, false);
    }
    // Someone behind the counter, just to the side of the way in.
    if (k === 0 && kind !== 'home' && !setting && !front && !rows) {
      for (const side of [1, -1]) {
        const p: Point = [this.door[0] + this.inward[0] * 5 - this.inward[1] * side * 2.9, this.door[1] + this.inward[1] * 5 + this.inward[0] * side * 2.9];
        if (!this.inRing(plan0, ...p, 1.7) || (this.core && nearPath(p[0], p[1]))) continue;
        for (const [name, list] of put) if (!name.startsWith('person')) put.set(name, list.filter((o) => Math.hypot(o.e - p[0], o.n - p[1]) > 2.6));
        for (let i = things.length - 1; i >= 0; i--) if (Math.hypot(things[i].x - p[0], things[i].y - p[1]) < 2.6) things.splice(i, 1);
        const way = Math.atan2(-this.inward[1], -this.inward[0]);
        put.set('counter', [{ e: p[0], n: p[1], turn: way }]);
        things.push({ x: p[0], y: p[1], r: 1.1 });
        seat(kind === 'food' ? 'chef' : kind === 'lobby' ? 'host' : 'clerk', [p[0] + this.inward[0] * 0.8, p[1] + this.inward[1] * 0.8], way, false);
        break;
      }
    }
    const o = new THREE.Object3D();
    for (const [name, spots] of put) {
      if (!spots.length) continue;
      const [, who, sit] = name.split(',');
      const g = who ? withCoat(sit === 'true' ? seated(body(who)) : body(who).clone(), spots.length) : furniture(name, setting?.furniture);
      const mesh = new THREE.InstancedMesh(g, m.things, spots.length);
      spots.forEach((s, i) => {
        o.position.set(s.e, 0.01 + (s.up ?? 0), -s.n);
        o.rotation.y = s.turn;
        o.updateMatrix();
        mesh.setMatrixAt(i, o.matrix);
        if (who) {
          const c = new THREE.Color(ROLES[who].coat);
          g.getAttribute('coat').setXYZW(i, c.r, c.g, c.b, ROLES[who].skin ?? hash(s.e * 3.1));
        }
      });
      mesh.userData.own = !!who;
      mesh.castShadow = false;
      mesh.receiveShadow = true;
      mesh.frustumCulled = false;
      group.add(mesh);
    }
    if (lamps.length) {
      const mesh = new THREE.InstancedMesh(setting ? mergeGeometries([new THREE.CylinderGeometry(0.1, 0.17, 0.2, 14), new THREE.CylinderGeometry(0.006, 0.006, H - 2.99, 4).translate(0, (H - 2.89) / 2 + 0.05, 0)]) : new THREE.BoxGeometry(1.2, 0.03, 0.3), m.lamp, lamps.length);
      lamps.forEach(([e, n], i) => {
        o.position.set(e, setting ? 2.75 : H - 0.17, -n);
        o.rotation.y = turn;
        o.updateMatrix();
        mesh.setMatrixAt(i, o.matrix);
      });
      mesh.userData.own = true;
      group.add(mesh);
    }
    return { group, things, people };
  }

  dispose() {
    for (const r of this.rooms.values()) r.group.traverse((o) => o instanceof THREE.Mesh && o.userData.own && o.geometry.dispose());
    this.object.removeFromParent();
  }
}
const bodies = new Map<string, THREE.BufferGeometry>();
export const body = (role: string) => bodies.get(role) ?? bodies.set(role, ROLES[role].hearingAid ? merge([figureGeometry(ROLES[role].figure, 0.018, 0.007), ...olderFace(), ...hearingAid(1), ...hearingAid(-1)]) : figureGeometry(ROLES[role].figure, 0.026)).get(role)!;
/** Fine features for someone you'll sit across from: lids, white eyebrows, a thin smile and the lines of a long life. */
function olderFace() {
  const line = (points: [number, number, number][], r: number, color: string) => piece(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(points.map((p) => new THREE.Vector3(...p))), 12, r, 6), { color });
  // Takes the colour of the skin.
  const skin = (g: THREE.BufferGeometry) => {
    const part = g.getAttribute('part');
    for (let i = 0; i < part.count; i++) part.setX(i, 2);
    return g;
  };
  return [
    ...[-1, 1].flatMap((s) => [
      piece(new THREE.SphereGeometry(0.0105, 14, 10).translate(0.0925, 1.652, s * 0.034), { color: '#f3efe8', shine: 0.5 }),
      piece(new THREE.SphereGeometry(0.0052, 12, 8).translate(0.0992, 1.652, s * 0.0335), { color: '#4d6f86', shine: 0.6 }),
      piece(new THREE.SphereGeometry(0.0027, 8, 6).translate(0.1024, 1.652, s * 0.0333), { color: '#0c0d10', shine: 0.9 }),
      skin(piece(new THREE.SphereGeometry(0.0122, 14, 8, 0, Math.PI * 2, 0, Math.PI * 0.42).rotateZ(-0.35).translate(0.0925, 1.6525, s * 0.034), { color: '#ffffff' })),
      skin(piece(new THREE.SphereGeometry(0.0118, 14, 8, 0, Math.PI * 2, 0, Math.PI * 0.3).rotateZ(Math.PI + 0.35).translate(0.0925, 1.6505, s * 0.034), { color: '#ffffff' })),
      line([[0.0985, 1.671, s * 0.018], [0.0985, 1.6755, s * 0.034], [0.089, 1.672, s * 0.052]], 0.0034, '#e9e6df'),
      line([[0.101, 1.612, s * 0.021], [0.0985, 1.597, s * 0.029], [0.0935, 1.583, s * 0.032]], 0.0011, '#a9745f'),
      ...[-1, 0, 1].map((k) => line([[0.0815, 1.652 + k * 0.004, s * 0.0535], [0.074, 1.652 + k * 0.009, s * 0.062]], 0.0009, '#b07c66')),
    ]),
    line([[0.0945, 1.5865, -0.02], [0.1, 1.583, -0.009], [0.101, 1.5822, 0], [0.1, 1.583, 0.009], [0.0945, 1.5865, 0.02]], 0.0021, '#a4604f'),
  ];
}
/** The part that sits behind the ear, and the clear tube that goes over it. */
function hearingAid(side: number) {
  const over = new THREE.CatmullRomCurve3([[-0.022, 1.672], [-0.008, 1.688], [0.014, 1.68], [0.02, 1.655], [0.012, 1.64]].map(([x, y], i) => new THREE.Vector3(x, y, side * (0.106 + (i > 1 ? 0.003 : 0)))));
  return [
    piece(new THREE.CapsuleGeometry(0.0085, 0.026, 4, 10).rotateZ(-0.35).translate(-0.028, 1.652, side * 0.104), { color: '#8b9299', shine: 0.7 }),
    piece(new THREE.TubeGeometry(over, 16, 0.0028, 6), { color: '#e6edf0', shine: 0.9 }),
    piece(new THREE.SphereGeometry(0.0065, 10, 8).translate(0.011, 1.638, side * 0.106), { color: '#d9dee2', shine: 0.6 }),
  ];
}
