import * as THREE from 'three';
import { gather, square } from '../geo/geometry.ts';
import type { Building, Features, Point } from '../geo/types.ts';
import { merge, squeeze } from '../scene/shapes.ts';
import type { Geo } from './landmarks.ts';
import { area } from './walls.ts';

/** Shopfronts: finds the walls that face a street, and dresses them. */
export interface Front {
  building: Building;
  /** Middle of the wall, and the way it faces. */
  at: Point;
  out: Point;
  length: number;
  /** A steady number for choosing colours. */
  seed: number;
  street: string;
}

const near = (p: Point, a: Point, b: Point): { gap: number; to: Point } => {
  const [dx, dy] = [b[0] - a[0], b[1] - a[1]];
  const t = Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / (dx * dx + dy * dy || 1)));
  const to: Point = [a[0] + dx * t, a[1] + dy * t];
  return { gap: Math.hypot(p[0] - to[0], p[1] - to[1]), to };
};

/** Every wall at least `least` metres long that looks onto one of these streets, inside a patch of the map. */
export function frontsOn(features: Features, streets: Record<string, number>, [w, s, e, n]: [number, number, number, number], least = 4): Front[] {
  const inside = (p: Point) => p[0] > w && p[0] < e && p[1] > s && p[1] < n;
  const lines = features.roads.filter((r) => r.name && r.name in streets).flatMap((r) => r.points.slice(1).map((q, i) => ({ a: r.points[i], b: q, name: r.name!, reach: streets[r.name!] })));
  // Kept by the 60 m squares they can be seen from, so each wall only looks at the streets around it.
  const around = new Map<number, typeof lines>();
  const cell = (v: number) => Math.floor(v / 60);
  for (const l of lines) {
    const [x0, x1, y0, y1] = [Math.min(l.a[0], l.b[0]) - l.reach, Math.max(l.a[0], l.b[0]) + l.reach, Math.min(l.a[1], l.b[1]) - l.reach, Math.max(l.a[1], l.b[1]) + l.reach].map(cell);
    for (let x = x0; x <= x1; x++) for (let y = y0; y <= y1; y++) {
      const key = square(x, y);
      const list = around.get(key);
      if (list) list.push(l);
      else around.set(key, [l]);
    }
  }
  const found: Front[] = [];
  for (const building of features.buildings) {
    if (building.base > 0 || building.height < 4 || !building.rings[0].some(inside)) continue;
    const ring = area(building.rings[0]) > 0 ? building.rings[0] : [...building.rings[0]].reverse();
    ring.forEach((p, i) => {
      const q = ring[(i + 1) % ring.length];
      const length = Math.hypot(q[0] - p[0], q[1] - p[1]);
      const at: Point = [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2];
      if (length < least || !inside(at)) return;
      const out: Point = [(q[1] - p[1]) / length, (p[0] - q[0]) / length];
      let best: { gap: number; to: Point; street: string } | null = null;
      for (const l of around.get(square(cell(at[0]), cell(at[1]))) ?? []) {
        const hit = near(at, l.a, l.b);
        if (hit.gap < l.reach && (!best || hit.gap < best.gap)) best = { ...hit, street: l.name };
      }
      // It has to look at the street, not along it.
      if (!best || ((best.to[0] - at[0]) * out[0] + (best.to[1] - at[1]) * out[1]) / (best.gap || 1) < 0.85) return;
      const id = Number(building.id.replace(/\D/g, '').slice(-6));
      found.push({ building, at, out, length, seed: id + i * 13, street: best.street });
    });
  }
  return found;
}

/** Turns what stands on a wall, x along it and z out from it, into its place in the world. */
export const onWall = (g: Geo[], f: Front, up: number): Geo[] => g.map((x) => x.rotateY(Math.atan2(f.out[0], -f.out[1])).translate(f.at[0], up, -f.at[1]));

export interface Board { text: string; color: string; back: string; /** Written downwards. */ tall?: boolean; font?: string }
/** Painted and neon signs, all on one picture and drawn in one go. */
export class Boards {
  private quads: THREE.BufferGeometry[] = [];
  private boards: Board[];
  private slot = 1 / 8;
  constructor(boards: Board[]) {
    this.boards = boards;
  }
  /** Hangs board `k` flat on a wall, both faces if `twice`. */
  hang(k: number, wide: number, high: number, place: (g: Geo) => Geo, twice = false) {
    const b = this.boards[k % this.boards.length];
    const i = k % this.boards.length;
    const [u, v] = [(i % 8) * this.slot, 1 - (Math.floor(i / 8) + 1) * this.slot];
    // Tall boards are written on their side of the picture, a third as wide as they are high.
    const [w, h] = b.tall ? [0.3, 1] : [1, 0.3];
    for (const s of twice ? [0, Math.PI] : [0]) {
      const g = new THREE.PlaneGeometry(wide, high);
      const uv = g.getAttribute('uv');
      for (let j = 0; j < uv.count; j++) uv.setXY(j, u + (0.5 + (uv.getX(j) - 0.5) * w * 0.98) * this.slot, v + (0.5 + (uv.getY(j) - 0.5) * h * 0.98) * this.slot);
      this.quads.push(place(g.translate(0, 0, 0.03).rotateY(s)));
    }
  }
  mesh(night: { value: number }): THREE.Mesh | null {
    if (!this.quads.length) return null;
    const c = document.createElement('canvas');
    c.width = c.height = 2048;
    const g = c.getContext('2d')!;
    const cell = 2048 * this.slot;
    this.boards.forEach((b, i) => {
      g.save();
      g.translate((i % 8) * cell + cell / 2, Math.floor(i / 8) * cell + cell / 2);
      const [w, h] = b.tall ? [cell * 0.3, cell] : [cell, cell * 0.3];
      g.beginPath();
      g.rect(-w / 2, -h / 2, w, h);
      g.clip();
      g.fillStyle = b.back;
      g.fillRect(-w / 2, -h / 2, w, h);
      g.strokeStyle = g.fillStyle = b.color;
      g.lineWidth = 5;
      g.strokeRect(-w / 2 + 6, -h / 2 + 6, w - 12, h - 12);
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      const face = b.font ?? '"Songti SC", "Noto Serif CJK SC", "SimSun", Georgia, serif';
      if (b.tall) {
        const signs = [...b.text];
        const step = (h - 26) / signs.length;
        g.font = `700 ${Math.min(w * 0.76, step * 0.92)}px ${face}`;
        signs.forEach((x, k) => g.fillText(x, 0, -h / 2 + 13 + step * (k + 0.5)));
      } else {
        let size = h * 0.66;
        g.font = `700 ${size}px ${face}`;
        size = Math.min(size, (size * (w - 28)) / g.measureText(b.text).width);
        g.font = `700 ${size}px ${face}`;
        g.fillText(b.text, 0, 3);
      }
      g.restore();
    });
    const map = new THREE.CanvasTexture(c);
    map.colorSpace = THREE.SRGBColorSpace;
    map.anisotropy = 8;
    const m = new THREE.MeshStandardMaterial({ map, emissiveMap: map, emissive: '#ffffff', roughness: 0.5 });
    m.onBeforeCompile = (s) => {
      s.uniforms.uNight = night;
      s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nuniform float uNight;').replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance *= uNight * 1.5;');
    };
    const mesh = new THREE.Mesh(joined(this.quads), m);
    mesh.receiveShadow = true;
    return mesh;
  }
}
/** Joins flat pictures without the extras painted pieces carry. */
function joined(quads: THREE.BufferGeometry[]): THREE.BufferGeometry {
  const out: Record<string, number[]> = { position: [], normal: [], uv: [] };
  for (const q of quads) {
    const flat = q.toNonIndexed();
    for (const k of Object.keys(out)) out[k].push(...(flat.getAttribute(k).array as Float32Array));
  }
  const g = new THREE.BufferGeometry();
  for (const [k, v] of Object.entries(out)) g.setAttribute(k, new THREE.Float32BufferAttribute(v, k === 'uv' ? 2 : 3));
  return g;
}

/** Splits painted pieces into blocks about 90 metres across, so the far ones needn't be drawn. Pauses after each. */
export function* blocksOf(pieces: { at: Point; geos: Geo[] }[], material: THREE.Material): Generator<void, THREE.Group> {
  const group = new THREE.Group();
  const cells = new Map<string, Geo[]>();
  for (const { at, geos } of pieces) {
    const key = `${Math.floor(at[0] / 90)},${Math.floor(at[1] / 90)}`;
    for (const g of geos) gather(cells, key, g);
  }
  for (const geos of cells.values()) {
    if (!geos.length) continue;
    const m = new THREE.Mesh(squeeze(merge(geos)), material);
    m.castShadow = m.receiveShadow = true;
    group.add(m);
    yield;
  }
  return group;
}
/** The same, all in one go. */
export function inBlocks(pieces: { at: Point; geos: Geo[] }[], material: THREE.Material): THREE.Group {
  const work = blocksOf(pieces, material);
  for (;;) {
    const { done, value } = work.next();
    if (done) return value;
  }
}

/** Tells whether a spot is in a street, a lane or on tram tracks, so nothing built onto a wall ends up in the traffic. */
export function lanesOf(features: Features): (e: number, n: number) => boolean {
  // Kept by the 40 m squares they cross.
  const lanes = new Map<string, { a: Point; b: Point; half: number }[]>();
  const square = (e: number, n: number) => `${Math.floor(e / 40)},${Math.floor(n / 40)}`;
  for (const r of features.roads) {
    if (!['street', 'major', 'service', 'rail'].includes(r.kind)) continue;
    for (const [i, b] of r.points.entries()) {
      if (!i) continue;
      const a = r.points[i - 1];
      const n = Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / 10) || 1;
      const lane = { a, b, half: r.width / 2 };
      const near = new Set<string>();
      for (let k = 0; k <= n; k++) for (const x of [-12, 0, 12]) for (const y of [-12, 0, 12]) near.add(square(a[0] + ((b[0] - a[0]) * k) / n + x, a[1] + ((b[1] - a[1]) * k) / n + y));
      for (const q of near) gather(lanes, q, lane);
    }
  }
  return (e: number, n: number) => (lanes.get(square(e, n)) ?? []).some(({ a, b, half }) => {
    const [dx, dy] = [b[0] - a[0], b[1] - a[1]];
    const t = Math.max(0, Math.min(1, ((e - a[0]) * dx + (n - a[1]) * dy) / (dx * dx + dy * dy || 1)));
    return Math.hypot(a[0] + dx * t - e, a[1] + dy * t - n) < half + 0.3;
  });
}

/** How high above the ground the road is drawn at a spot, or nothing where there's no road. Crossings stand a little proud. */
const TOP: Partial<Record<string, number>> = { crossing: 0.25, major: 0.25, street: 0.2, service: 0.15 };
export function roadTop(features: Features): (e: number, n: number) => number {
  const cells = new Map<number, { a: Point; b: Point; half: number; top: number }[]>();
  const cell = (e: number, n: number) => (Math.floor(e / 24) + 32768) * 65536 + Math.floor(n / 24) + 32768;
  for (const r of features.roads) {
    const top = TOP[r.kind];
    if (!top) continue;
    for (let i = 1; i < r.points.length; i++) {
      const [a, b, half] = [r.points[i - 1], r.points[i], r.width / 2];
      const n = Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / 10) || 1;
      const near = new Set<number>();
      for (let k = 0; k <= n; k++) for (const x of [-half, 0, half]) for (const y of [-half, 0, half]) near.add(cell(a[0] + ((b[0] - a[0]) * k) / n + x, a[1] + ((b[1] - a[1]) * k) / n + y));
      const piece = { a, b, half, top };
      for (const q of near) { const list = cells.get(q); if (list) list.push(piece); else cells.set(q, [piece]); }
    }
  }
  return (e, n) => {
    let top = 0;
    for (const l of cells.get(cell(e, n)) ?? []) {
      if (l.top <= top) continue;
      const [dx, dy] = [l.b[0] - l.a[0], l.b[1] - l.a[1]];
      const t = Math.max(0, Math.min(1, ((e - l.a[0]) * dx + (n - l.a[1]) * dy) / (dx * dx + dy * dy || 1)));
      if (Math.hypot(l.a[0] + dx * t - e, l.a[1] + dy * t - n) < l.half) top = l.top;
    }
    return top;
  };
}
