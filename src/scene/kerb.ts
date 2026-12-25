/**
 * Where pavements stop: rounded corners, ramps at crossings and painted kerbs.
 * Nothing here draws. It works out the shapes, so it can be tested on its own.
 */
import { square } from '../geo/geometry.ts';
import { layout } from '../geo/street.ts';
import type { Point, Road } from '../geo/types.ts';

export const PAVEMENT_Y = 0.36;
/** Where nobody has said how wide it is. */
export const PAVEMENT_WIDTH = 3.2;
/** How far a kerb drops at a ramp, and how far back the slope runs. */
export const DROP = 0.13;
export const SLOPE = 1.5;
/** A ramp is flat to here on each side of its middle, and level with the pavement again by here. */
const FLAT = 0.75;
const FLARE = 1.4;
const RADIUS = 3;

/** A length of kerb from a to b. `n` points away from the street. */
export interface Kerb {
  a: Point;
  b: Point;
  n: Point;
  /** The street's width. */
  width: number;
  /** How far the pavement goes back from the kerb. */
  deep?: number;
  oneway?: boolean;
  /** A road made for speed, with nobody walking beside it. */
  fast?: boolean;
  /** The map already says where cars may park here. */
  ruled?: boolean;
}
/** A rounded corner: the kerb swings from a to b about its middle. */
export interface Corner {
  a: Point;
  b: Point;
  middle: Point;
  /** Where the kerbs would have met. */
  tip: Point;
  radius: number;
}
export interface Ramp {
  at: Point;
  /** Up the slope, away from the street. */
  n: Point;
}

const sub = (a: Point, b: Point): Point => [a[0] - b[0], a[1] - b[1]];
const dot = (a: Point, b: Point) => a[0] * b[0] + a[1] * b[1];
const go = (p: Point, d: Point, by: number): Point => [p[0] + d[0] * by, p[1] + d[1] * by];
const gap = (a: Point, b: Point) => Math.hypot(a[0] - b[0], a[1] - b[1]);
const unit = (d: Point): Point => {
  const l = Math.hypot(...d) || 1;
  return [d[0] / l, d[1] / l];
};

/** Things kept in squares, to find those near a spot. */
class Near<T> {
  private cells = new Map<number, T[]>();
  private size: number;
  constructor(size: number) {
    this.size = size;
  }
  put(p: Point, it: T) {
    const key = square(p[0] / this.size, p[1] / this.size);
    const list = this.cells.get(key);
    if (!list) this.cells.set(key, [it]);
    else if (list.at(-1) !== it) list.push(it);
  }
  /** The same as `get`, but cheaper: things that sit in one square only, so none come up twice. */
  each(p: Point, call: (it: T) => void) {
    const x = Math.floor(p[0] / this.size);
    const y = Math.floor(p[1] / this.size);
    for (let i = x - 1; i <= x + 1; i++) {
      for (let j = y - 1; j <= y + 1; j++) {
        const list = this.cells.get(square(i, j));
        if (list) for (const it of list) call(it);
      }
    }
  }
  /** Everything within one square, so nothing closer than `size` is missed. */
  get(p: Point): T[] {
    const [x, y] = [Math.floor(p[0] / this.size), Math.floor(p[1] / this.size)];
    const out = new Set<T>();
    for (let i = x - 1; i <= x + 1; i++) for (let j = y - 1; j <= y + 1; j++) for (const it of this.cells.get(square(i, j)) ?? []) out.add(it);
    return [...out];
  }
}

/** Joins kerbs that carry straight on. Streets come in short pieces, which leaves corners no room to turn. */
export function joinKerbs(kerbs: Kerb[]): Kerb[] {
  const starts = new Near<number>(2);
  kerbs.forEach((k, i) => starts.put(k.a, i));
  const next = new Map<number, number>();
  const led = new Set<number>();
  kerbs.forEach((k, i) => {
    const u = unit(sub(k.b, k.a));
    for (const j of starts.get(k.b)) {
      const o = kerbs[j];
      if (j === i || led.has(j) || o.width !== k.width || o.deep !== k.deep || o.oneway !== k.oneway || o.ruled !== k.ruled || o.fast !== k.fast || dot(o.n, k.n) < 0.996) continue;
      const d = sub(o.a, k.b);
      if (Math.abs(dot(d, k.n)) > 0.2 || Math.abs(dot(d, u)) > 0.8 || dot(sub(o.b, o.a), u) < 0) continue;
      next.set(i, j);
      led.add(j);
      break;
    }
  });
  const straight = (run: Kerb[]): Kerb => {
    const [a, b] = [run[0].a, run.at(-1)!.b];
    const u = unit(sub(b, a));
    const way = Math.sign(u[1] * run[0].n[0] - u[0] * run[0].n[1]);
    return { ...run[0], a, b, n: run.length > 1 ? [u[1] * way, -u[0] * way] : run[0].n };
  };
  return kerbs.flatMap((k, i) => {
    if (led.has(i)) return [];
    const out: Kerb[] = [];
    let run = [k];
    for (let at = next.get(i); at !== undefined; at = next.get(at)) {
      // Streets bend slowly, so start afresh once a straight line would leave the kerb.
      const { a, n } = straight([...run, kerbs[at]]);
      if (run.some((o) => Math.abs(dot(sub(o.b, a), n)) > 0.15)) {
        out.push(straight(run));
        run = [];
      }
      run.push(kerbs[at]);
    }
    out.push(straight(run));
    return out;
  });
}

/** Where two kerbs meet at a street corner, cuts both back and swings an arc between them. */
export function roundCorners(kerbs: Kerb[], onStreet: (p: Point, slack: number) => boolean = () => false): { kerbs: Kerb[]; corners: Corner[] } {
  interface End { i: number; p: Point; u: Point; last: boolean }
  const ends: End[] = kerbs.flatMap(({ a, b }, i) => [
    { i, p: a, u: unit(sub(b, a)), last: false },
    { i, p: b, u: unit(sub(a, b)), last: true },
  ]);
  const near = new Near<End>(6);
  for (const e of ends) near.put(e.p, e);
  const out = kerbs.map((k) => ({ ...k }));
  const corners: Corner[] = [];
  const used = new Set<End>();
  for (const e of ends) {
    if (used.has(e)) continue;
    let best: { o: End; x: Point; reach: number; half: number } | null = null;
    for (const o of near.get(e.p)) {
      if (o.i === e.i || used.has(o)) continue;
      const cos = dot(e.u, o.u);
      if (cos > 0.75 || cos < -0.8) continue;
      // Both pavements lie inside the corner, not across the street from each other.
      if (dot(kerbs[e.i].n, o.u) < 0.3 || dot(kerbs[o.i].n, e.u) < 0.3) continue;
      const cross = e.u[0] * o.u[1] - e.u[1] * o.u[0];
      const d = sub(o.p, e.p);
      const [s, t] = [(d[0] * o.u[1] - d[1] * o.u[0]) / cross, (d[0] * e.u[1] - d[1] * e.u[0]) / cross];
      const reach = Math.max(Math.abs(s), Math.abs(t));
      if (reach > 6 || (best && best.reach <= reach)) continue;
      best = { o, x: go(e.p, e.u, s), reach, half: Math.acos(cos) / 2 };
    }
    if (!best) continue;
    const { o, x, half } = best;
    const room = Math.min(gap(kerbs[e.i].a, kerbs[e.i].b), gap(kerbs[o.i].a, kerbs[o.i].b)) * 0.42;
    const cut = Math.min(RADIUS / Math.tan(half), room);
    const radius = cut * Math.tan(half);
    if (radius < 0.8) continue;
    const [a, b] = [go(x, e.u, cut), go(x, o.u, cut)];
    // One kerb may have to grow to reach the corner, but never over a drive.
    const grown = [[e, a], [o, b]] as const;
    if (grown.some(([end, p]) => dot(sub(p, end.p), end.u) < -0.3 && [0.25, 0.5, 0.75, 1].some((t) => onStreet(go([p[0] + (end.p[0] - p[0]) * t, p[1] + (end.p[1] - p[1]) * t], kerbs[end.i].n, 0.4), 0)))) continue;
    used.add(e).add(o);
    for (const [end, p] of grown) out[end.i][end.last ? 'b' : 'a'] = p;
    corners.push({ a, b, middle: go(a, kerbs[e.i].n, radius), tip: x, radius });
  }
  return { kerbs: out, corners };
}

/** The kerb round a corner as short straight pieces. */
export function arc({ a, b, middle, radius }: Corner, most = 0.6): Point[] {
  const from = Math.atan2(a[1] - middle[1], a[0] - middle[0]);
  const turn = Math.atan2(b[1] - middle[1], b[0] - middle[0]) - from;
  const swing = Math.atan2(Math.sin(turn), Math.cos(turn));
  const steps = Math.max(2, Math.ceil((Math.abs(swing) * radius) / most));
  return Array.from({ length: steps + 1 }, (_, k) => {
    const t = from + (swing * k) / steps;
    return [middle[0] + Math.cos(t) * radius, middle[1] + Math.sin(t) * radius];
  });
}

/** A ramp wherever a crossing meets a kerb. */
export function rampsAt(roads: Road[], kerbs: Kerb[], corners: Corner[]): Ramp[] {
  interface Side { a: Point; b: Point; n: Point }
  const sides: Side[] = [...kerbs, ...corners.flatMap((c) => arc(c).slice(1).map((b, i, all): Side => {
    const a = i ? all[i - 1] : c.a;
    return { a, b, n: unit(sub(c.middle, [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2])) };
  }))];
  const near = new Near<Side>(12);
  for (const s of sides) {
    const steps = Math.ceil(gap(s.a, s.b) / 8) || 1;
    for (let k = 0; k <= steps; k++) near.put([s.a[0] + ((s.b[0] - s.a[0]) * k) / steps, s.a[1] + ((s.b[1] - s.a[1]) * k) / steps], s);
  }
  const placed = new Near<Ramp>(4);
  const out: Ramp[] = [];
  for (const r of roads) {
    if (r.kind !== 'crossing' || r.points.length < 2) continue;
    // Crossings are often drawn a little short of the kerb.
    const line = [...r.points];
    line[0] = go(line[0], unit(sub(line[0], line[1])), 2.5);
    line.push(go(line.at(-1)!, unit(sub(line.at(-1)!, line.at(-2)!)), 2.5));
    for (let i = 1; i < line.length; i++) {
      const [p, q] = [line[i - 1], line[i]];
      const d = sub(q, p);
      const found = new Set([p, [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2] as Point, q].flatMap((m) => near.get(m)));
      for (const s of found) {
        const k = sub(s.b, s.a);
        const cross = d[0] * k[1] - d[1] * k[0];
        // A crossing that runs along the kerb doesn't step up it.
        if (Math.abs(dot(d, s.n)) < 0.4 * Math.hypot(...d)) continue;
        const o = sub(s.a, p);
        const [t, u] = [(o[0] * k[1] - o[1] * k[0]) / cross, (o[0] * d[1] - o[1] * d[0]) / cross];
        if (t < 0 || t > 1 || u < 0 || u > 1) continue;
        const at = go(p, d, t);
        if (placed.get(at).some((w) => gap(w.at, at) < 2.6)) continue;
        const ramp: Ramp = { at, n: s.n };
        placed.put(at, ramp);
        out.push(ramp);
      }
    }
  }
  return out;
}

/** Looks up how high the pavement is above the ground, ramps and all. */
export class Slopes {
  private near = new Near<Ramp>(4);
  constructor(ramps: Ramp[]) {
    for (const r of ramps) this.near.put(r.at, r);
  }
  by(p: Point): Ramp[] {
    return this.near.get(p);
  }
  height(p: Point): number {
    let low = 0;
    this.near.each(p, ({ at, n }) => {
      const de = p[0] - at[0];
      const dn = p[1] - at[1];
      const side = Math.abs(de * n[1] - dn * n[0]);
      const back = de * n[0] + dn * n[1];
      if (side > FLARE || back > SLOPE || back < -1) return;
      low = Math.max(low, Math.min(1, (FLARE - side) / (FLARE - FLAT)) * (1 - Math.max(0, back) / SLOPE));
    });
    return PAVEMENT_Y - DROP * low;
  }
  /** Distances along a straight kerb where its height changes. */
  breaks(a: Point, b: Point): number[] {
    const len = gap(a, b);
    const u = unit(sub(b, a));
    const out = [0, len];
    const seen = new Set<Ramp>();
    for (let s = 0; s <= len + 3; s += 3) {
      for (const r of this.near.get(go(a, u, Math.min(s, len)))) {
        if (seen.has(r)) continue;
        seen.add(r);
        const d = sub(r.at, a);
        if (Math.abs(d[0] * u[1] - d[1] * u[0]) > 3) continue;
        for (const x of [-FLARE, -FLAT, FLAT, FLARE]) if (dot(d, u) + x > 0.02 && dot(d, u) + x < len - 0.02) out.push(dot(d, u) + x);
      }
    }
    return [...new Set(out)].sort((x, y) => x - y);
  }
}

export interface Painted {
  from: number;
  to: number;
  color: string;
}
/** Red kerb beside hydrants and bus stops, where nobody may park. */
export function redKerbs(kerbs: Kerb[], hydrants: Point[], stops: Point[]): Map<Kerb, Painted[]> {
  const near = new Near<Kerb>(12);
  for (const k of kerbs) {
    const steps = Math.ceil(gap(k.a, k.b) / 8) || 1;
    for (let i = 0; i <= steps; i++) near.put([k.a[0] + ((k.b[0] - k.a[0]) * i) / steps, k.a[1] + ((k.b[1] - k.a[1]) * i) / steps], k);
  }
  const out = new Map<Kerb, Painted[]>();
  for (const [spots, reach] of [[hydrants, 2.3], [stops, 10]] as const) {
    for (const p of spots) {
      let best: { k: Kerb; s: number; d: number } | null = null;
      for (const k of near.get(p)) {
        const u = unit(sub(k.b, k.a));
        const [s, back] = [dot(sub(p, k.a), u), dot(sub(p, k.a), k.n)];
        if (s < 0 || s > gap(k.a, k.b) || back < -1.5 || back > 5) continue;
        if (!best || Math.abs(back) < best.d) best = { k, s, d: Math.abs(back) };
      }
      if (!best) continue;
      const { k, s } = best;
      out.set(k, [...(out.get(k) ?? []), { from: Math.max(0, s - reach), to: Math.min(gap(k.a, k.b), s + reach), color: '#a8322b' }]);
    }
  }
  return out;
}

/** The lines drivers stop behind, one for each way in to a crossing with a light or a stop sign. */
export function limitLines(roads: Road[], controls: Point[]): [Point, Point][] {
  const near = new Near<Point>(30);
  for (const c of controls) near.put(c, c);
  const streets = new Near<{ a: Point; b: Point; r: Road }>(20);
  for (const r of roads) {
    if (r.kind !== 'major' && r.kind !== 'street') continue;
    for (let i = 1; i < r.points.length; i++) {
      const [a, b] = [r.points[i - 1], r.points[i]];
      const steps = Math.ceil(gap(a, b) / 15) || 1;
      const it = { a, b, r };
      for (let k = 0; k <= steps; k++) streets.put([a[0] + ((b[0] - a[0]) * k) / steps, a[1] + ((b[1] - a[1]) * k) / steps], it);
    }
  }
  const out: [Point, Point][] = [];
  for (const c of roads) {
    if (c.kind !== 'crossing') continue;
    for (let i = 1; i < c.points.length; i++) {
      const [p, q] = [c.points[i - 1], c.points[i]];
      const d = sub(q, p);
      for (const { a, b, r } of streets.get(p)) {
        const k = sub(b, a);
        const cross = d[0] * k[1] - d[1] * k[0];
        if (Math.abs(cross) < 0.7 * Math.hypot(...d) * Math.hypot(...k)) continue;
        const o = sub(a, p);
        const [t, u] = [(o[0] * k[1] - o[1] * k[0]) / cross, (o[0] * d[1] - o[1] * d[0]) / cross];
        // Half-open, so a line isn't drawn twice where two pieces of street join.
        if (t < 0 || t > 1 || u < 0 || u >= 1) continue;
        const at = go(p, d, t);
        const control = near.get(at).filter((s) => gap(s, at) < 26);
        if (!control.length) continue;
        for (const way of r.oneway ? [1] : [1, -1]) {
          const u2 = unit([k[0] * way, k[1] * way]);
          // Only on the way in: the junction is past the crossing, not before it.
          if (!control.some((s) => dot(sub(s, at), u2) > -2)) continue;
          const right: Point = [u2[1], -u2[0]];
          const back = go(at, u2, -(c.width / 2 + 1.3));
          const { middle, parked } = layout(r);
          out.push([go(back, right, r.oneway ? -r.width / 2 + 0.4 : middle * way + 0.25), go(back, right, r.width / 2 - Math.max(0.4, parked[way > 0 ? 1 : 0]))]);
        }
      }
    }
  }
  return out;
}
