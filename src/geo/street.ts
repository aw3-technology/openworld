import type { Point, Road } from './types.ts';

/** Where everything lies across a street, in metres to the right of its middle, looking the way it was drawn. */
export interface Layout {
  /** Middle of each lane, and whether it runs the way the street was drawn (1) or against it (-1). */
  lanes: { at: number; wide: number; way: 1 | -1 }[];
  /** Painted lines. Yellow ones part traffic going opposite ways. */
  lines: { at: number; look: 'middle' | 'lane' | 'solid' }[];
  /** Depth of the parked cars down the left and the right. */
  parked: [left: number, right: number];
  /** Where traffic going opposite ways meets. */
  middle: number;
}

export const BIKE = 1.6;
const isStreet = (r: Road) => r.kind === 'major' || r.kind === 'street';

/** How far parked cars stick out on each side. A few odd spaces don't narrow a whole block. */
export function parkedDepth(r: Road): [left: number, right: number] {
  const out: [number, number] = [0, 0];
  if (!r.park) return out;
  for (const side of [-1, 1] as const) {
    let long = 0;
    let deep = 0;
    for (const [s, from, to, d] of r.park) if (s === side) [long, deep] = [long + to - from, Math.max(deep, d)];
    if (long > 0) out[side < 0 ? 0 : 1] = deep;
  }
  return out;
}

const known = new WeakMap<Road, Layout>();
export function layout(r: Road): Layout {
  let l = known.get(r);
  if (!l) known.set(r, (l = work(r)));
  return l;
}
function work(r: Road): Layout {
  const half = r.width / 2;
  if (!isStreet(r)) return { lanes: [], lines: [], parked: [0, 0], middle: 0 };
  // Places without the details get lanes of an ordinary width, and room to park where there's enough.
  const spare = r.width >= 8.5 ? 2.1 : 0;
  const parked: Layout['parked'] = r.lanes ? parkedDepth(r) : [spare, spare];
  const guess = Math.max(1, Math.round((r.width - spare * 2) / 3.4));
  const [ahead, back] = r.lanes ?? (r.oneway ? [guess, 0] : [Math.max(1, Math.ceil(guess / 2)), Math.max(1, Math.floor(guess / 2))]);
  const bike = r.bike ?? [0, 0];
  const left = -half + parked[0] + (bike[0] ? BIKE : 0);
  const right = half - parked[1] - (bike[1] ? BIKE : 0);
  const count = ahead + back + (r.turn ? 1 : 0);
  const wide = (right - left) / count;
  const lanes: Layout['lanes'] = [];
  const lines: Layout['lines'] = [];
  for (let i = 0; i < count; i++) {
    const at = left + wide * (i + 0.5);
    if (i < back) lanes.push({ at, wide, way: -1 });
    else if (!r.turn || i > back) lanes.push({ at, wide, way: 1 });
  }
  if (!r.plain) {
    for (let i = 1; i < count; i++) lines.push({ at: left + wide * i, look: i === back || (r.turn && i === back + 1) ? 'middle' : 'lane' });
    if (bike[0]) lines.push({ at: left, look: 'solid' }, ...(parked[0] ? [{ at: left - BIKE, look: 'solid' as const }] : []));
    if (bike[1]) lines.push({ at: right, look: 'solid' }, ...(parked[1] ? [{ at: right + BIKE, look: 'solid' as const }] : []));
  }
  return { lanes, lines, parked, middle: left + wide * (back + (r.turn ? 0.5 : 0)) };
}

/** Middles of the lanes running one way, in metres to the driver's right of the street's middle, inside lane first. */
export function lanesFor(r: Road, way: 1 | -1): number[] {
  let both = sorted.get(r);
  if (!both) {
    const of = (w: 1 | -1) => layout(r).lanes.filter((l) => l.way === w).map((l) => l.at * w).sort((a, b) => a - b);
    sorted.set(r, (both = [of(-1), of(1)]));
  }
  return both[way < 0 ? 0 : 1];
}
const sorted = new WeakMap<Road, [number[], number[]]>();

/** Lengths of kerb where cars may stand. Traffic beside them runs from a to b, and n points out of the street. */
export interface Bay {
  a: Point;
  b: Point;
  n: Point;
  deep: number;
}
export function bays(r: Road): Bay[] {
  if (!r.park) return [];
  const out: Bay[] = [];
  let run = 0;
  for (let i = 1; i < r.points.length; i++) {
    const [p, q] = [r.points[i - 1], r.points[i]];
    const len = Math.hypot(q[0] - p[0], q[1] - p[1]);
    if (!len) continue;
    const d: Point = [(q[0] - p[0]) / len, (q[1] - p[1]) / len];
    for (const [side, from, to, deep] of r.park) {
      const [s, e] = [Math.max(0, from - run), Math.min(len, to - run)];
      if (e - s < 2.4) continue;
      const n: Point = [d[1] * side, -d[0] * side];
      const on = (t: number): Point => [p[0] + d[0] * t + (n[0] * r.width) / 2, p[1] + d[1] * t + (n[1] * r.width) / 2];
      // On the left of a two-way street, traffic comes the other way.
      const with_ = side > 0 || r.oneway;
      out.push({ a: on(with_ ? s : e), b: on(with_ ? e : s), n, deep });
    }
    run += len;
  }
  return out;
}

/** Finds the nearest edge of the streets, for moving things off them. */
export class OffStreet {
  private near = new Map<number, { a: Point; b: Point; half: number }[]>();
  private key = (x: number, y: number) => (Math.floor(x / 24) + 4096) * 8192 + Math.floor(y / 24) + 4096;
  constructor(roads: Road[]) {
    for (const r of roads) {
      if (!isStreet(r) && r.kind !== 'service') continue;
      for (let i = 1; i < r.points.length; i++) {
        const [a, b] = [r.points[i - 1], r.points[i]];
        const reach = r.width / 2 + 2;
        for (let x = Math.floor((Math.min(a[0], b[0]) - reach) / 24); x <= Math.floor((Math.max(a[0], b[0]) + reach) / 24); x++) {
          for (let y = Math.floor((Math.min(a[1], b[1]) - reach) / 24); y <= Math.floor((Math.max(a[1], b[1]) + reach) / 24); y++) {
            const k = (x + 4096) * 8192 + y + 4096;
            const list = this.near.get(k);
            if (list) list.push({ a, b, half: r.width / 2 });
            else this.near.set(k, [{ a, b, half: r.width / 2 }]);
          }
        }
      }
    }
  }
  /** The deepest a spot is inside any street, and the shortest way out. */
  private worst(p: Point, slack: number): { deep: number; out: Point } | null {
    let best: { deep: number; out: Point } | null = null;
    for (const { a, b, half } of this.near.get(this.key(...p)) ?? []) {
      const [dx, dy] = [b[0] - a[0], b[1] - a[1]];
      const t = Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / (dx * dx + dy * dy || 1)));
      const [x, y] = [p[0] - a[0] - dx * t, p[1] - a[1] - dy * t];
      const d = Math.hypot(x, y);
      const deep = half + slack - d;
      if (deep <= 0.001 || (best && best.deep >= deep)) continue;
      const l = Math.hypot(dx, dy) || 1;
      best = { deep, out: d > 0.01 ? [x / d, y / d] : [dy / l, -dx / l] };
    }
    return best;
  }
  has(p: Point, slack = 0): boolean {
    return this.worst(p, slack) !== null;
  }
  /** The same spot if it's clear, one just beside the kerb if that's near enough, or null. */
  clear(p: Point, slack: number, most: number): Point | null {
    let q = p;
    for (let i = 0; i < 4; i++) {
      const w = this.worst(q, slack);
      if (!w) return q;
      q = [q[0] + w.out[0] * (w.deep + 0.02), q[1] + w.out[1] * (w.deep + 0.02)];
      if (Math.hypot(q[0] - p[0], q[1] - p[1]) > most) return null;
    }
    return null;
  }
}
