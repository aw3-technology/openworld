import { square } from '../geo/geometry.ts';
import type { Details, Point, Terrain } from '../geo/types.ts';
import { hash } from '../sim/movers.ts';

/** An edge you can slide a board along. Heights are above the ground. */
export interface Rail { a: Point; b: Point; h: number }
/** Something solid with a flat top: its middle, which way it runs, half its length and width, and its height. */
export interface Box { at: Point; along: Point; long: number; wide: number; h: number; color?: string }

const DEG = Math.PI / 180;
/** Whether someone's already sitting on the bench. */
export const taken = (bench: number) => hash(bench * 6.1) < 0.3;

/** A place built, or borrowed, for skating. */
export interface Plaza {
  name: string;
  middle: Point;
  boxes: Box[];
  rails: Rail[];
  /** How high the quay is, in metres, for a spot beside the water. */
  quay?: number;
}
/** Lays things out along one direction: `u` that way, and `v` to the left of it. */
function lay(middle: Point, way: Point) {
  const at = (u: number, v: number): Point => [middle[0] + way[0] * u - way[1] * v, middle[1] + way[1] * u + way[0] * v];
  return { at, box: (u: number, v: number, length: number, width: number, h: number, color?: string): Box => ({ at: at(u, v), along: way, long: length / 2, wide: width / 2, h, color }) };
}

/**
 * The skate plaza at UN Plaza, beside City Hall. The real one opened in 2023 with ledges and blocks
 * taken from old San Francisco spots. This is our own layout, with a way through for people walking.
 */
const un = lay([1190, 573], [0.986, 0.168]);
export const UN_PLAZA: Plaza = {
  name: 'UN Plaza', middle: un.at(0, 0),
  boxes: [
    un.box(-14, 5, 6, 0.7, 0.42), un.box(-3, 5, 6, 0.7, 0.45), un.box(-8.5, 8, 9, 0.9, 0.35), un.box(8, 6, 4.5, 2, 0.2), un.box(16, 6, 4.5, 2, 0.3),
    un.box(6, -6, 7, 0.7, 0.4), un.box(16, -7, 4, 2.4, 0.2), un.box(-8, -10.5, 8, 0.8, 0.5),
    // Bright blocks, for the ones an artist added in 2025.
    un.box(8.7, 10.5, 2.4, 1.2, 0.4, '#e4572e'), un.box(14.5, 10.5, 1.6, 1.6, 0.3, '#f2b632'), un.box(21, 10.5, 3, 0.8, 0.45, '#2f7fc1'),
  ],
  rails: [{ a: un.at(-15.5, -6), b: un.at(-10.5, -6), h: 0.38 }, { a: un.at(-6.5, -6), b: un.at(-1.5, -6), h: 0.48 }],
};
/**
 * Pier 7, at the foot of Broadway. Its low blocks were meant for lunch breaks, and skaters made them
 * famous in the 1990s. The blocks here are our own layout, between the footpath and the real benches.
 */
const STONE = '#a59c8e';
const seven = lay([57.6, 561.8], [-0.5805, 0.8143]);
export const PIER_7: Plaza = {
  name: 'Pier 7', middle: seven.at(20, -7.5), quay: 3.1,
  // Two lines to skate, one after another: blocks to roll over by the water, ledges by the path.
  boxes: [
    seven.box(9, -10, 5, 2.4, 0.25, STONE), seven.box(17, -10, 5, 2.4, 0.25, STONE), seven.box(26.5, -10, 6, 2.4, 0.35, STONE),
    seven.box(12, -5, 7, 0.8, 0.4, STONE), seven.box(24, -5, 7, 0.8, 0.45, STONE),
    seven.box(42, -5.5, 8, 0.8, 0.35, STONE), seven.box(43, -10, 5, 2.4, 0.3, STONE), seven.box(54, -8, 6, 2.6, 0.2, STONE), seven.box(64, -6, 7, 0.8, 0.5, STONE),
  ],
  rails: [],
};
export const PLAZAS: Record<string, Plaza> = { 'civic-center': UN_PLAZA, 'downtown-san-francisco': PIER_7 };

/** The survey is coarse enough to mix a quay with the water beside it, which makes flat ground sag. This props it up. */
export function levelQuay(id: string, t: Terrain): void {
  const { quay, boxes } = PLAZAS[id] ?? {};
  if (!quay || !boxes) return;
  const half = (t.size - 1) / 2;
  for (let k = 0; k < t.heights.length; k++) {
    const [e, n] = [((k % t.size) - half) * t.step, (Math.floor(k / t.size) - half) * t.step];
    if (t.heights[k] < quay * 10 && boxes.some((b) => Math.hypot(b.at[0] - e, b.at[1] - n) < t.step * 1.5)) t.heights[k] = quay * 10;
  }
}

/** Everything in a district that's good for skating. */
export class Spots {
  readonly rails: Rail[];
  readonly boxes: Box[];
  readonly plaza: Plaza | null;
  private near = new Map<number, Rail[]>();

  constructor(id: string, details: Pick<Details, 'props'> | null) {
    this.plaza = PLAZAS[id] ?? null;
    this.boxes = this.plaza?.boxes ?? [];
    const benches = (details?.props.bench ?? []).flatMap(([e, n, t], i): Rail[] => {
      if (taken(i)) return [];
      // Along the front edge of the seat, clear of the arms.
      const [f, s] = [[Math.sin(t * DEG), Math.cos(t * DEG)], [Math.cos(t * DEG), -Math.sin(t * DEG)]];
      const end = (k: number): Point => [e + f[0] * 0.31 + s[0] * k, n + f[1] * 0.31 + s[1] * k];
      return [{ a: end(-0.6), b: end(0.6), h: 0.45 }];
    });
    const edges = this.boxes.flatMap(({ at: [e, n], along: [x, y], long, wide, h }) =>
      [-1, 1].map((k): Rail => ({ a: [e - x * long - y * wide * k, n - y * long + x * wide * k], b: [e + x * long - y * wide * k, n + y * long + x * wide * k], h })));
    this.rails = [...(this.plaza?.rails ?? []), ...edges, ...benches];
    for (const r of this.rails) {
      const keys = new Set(Array.from({ length: 9 }, (_, i) => i / 8).flatMap((t) => [-1, 1].flatMap((x) => [-1, 1].map((y) => square((r.a[0] + (r.b[0] - r.a[0]) * t + x) / 8, (r.a[1] + (r.b[1] - r.a[1]) * t + y) / 8)))));
      for (const k of keys) this.near.set(k, [...(this.near.get(k) ?? []), r]);
    }
  }

  /** How high the thing under you is, or 0 on the ground. */
  top(e: number, n: number): number {
    let top = 0;
    for (const b of this.boxes) {
      const [x, y] = [e - b.at[0], n - b.at[1]];
      if (Math.abs(x * b.along[0] + y * b.along[1]) <= b.long && Math.abs(-x * b.along[1] + y * b.along[0]) <= b.wide) top = Math.max(top, b.h);
    }
    return top;
  }

  /** The nearest edge beside you, how far along it you are, and which way you'd go. */
  edge(e: number, n: number, heading: number, fits: (h: number) => boolean): { rail: Rail; s: number; way: 1 | -1; angle: number } | null {
    let best: ReturnType<Spots['edge']> = null;
    let close = 0.5;
    for (const rail of this.near.get(square(e / 8, n / 8)) ?? []) {
      if (!fits(rail.h)) continue;
      const [x, y] = [rail.b[0] - rail.a[0], rail.b[1] - rail.a[1]];
      const long = Math.hypot(x, y);
      const s = ((e - rail.a[0]) * x + (n - rail.a[1]) * y) / long;
      const off = Math.abs((e - rail.a[0]) * y - (n - rail.a[1]) * x) / long;
      if (s < -0.15 || s > long + 0.15 || off >= close) continue;
      const with_ = (Math.sin(heading) * x + Math.cos(heading) * y) / long;
      close = off;
      best = { rail, s: Math.max(0, Math.min(long, s)), way: with_ < 0 ? -1 : 1, angle: Math.acos(Math.min(1, Math.abs(with_))) };
    }
    return best;
  }
}
