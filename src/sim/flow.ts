import { lanesFor } from '../geo/street.ts';
import type { Point, Road, Route } from '../geo/types.ts';
import { LIFTED } from '../modules/joints.ts';
import { hash, lane, type Lane, type Pose } from './movers.ts';

/** Traffic lights everywhere share one cycle, in seconds. Crossing streets take turns. */
export const CYCLE = { green: 26, amber: 3.5, all: 60 };
/** A signal: where it is, and the compass direction its main street runs in degrees. */
export type Signal = [number, number, number];

/** Which half of the cycle a street running this way gets. Radians, counterclockwise from east. */
export const side = (angle: number) => (Math.cos(2 * angle - 0.5) >= 0 ? 1 : 0);
const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));
/** Seconds into the cycle for traffic heading this way: green first, then amber, then red. */
export const phase = (seconds: number, half: number) => (((seconds + half * (CYCLE.all / 2)) % CYCLE.all) + CYCLE.all) % CYCLE.all;
/** The map marks some junctions once per approach. This keeps one of each. */
export function junctions(all: Signal[]): Signal[] {
  const out: Signal[] = [];
  for (const s of all) if (!out.some((o) => Math.hypot(o[0] - s[0], o[1] - s[1]) < 24)) out.push(s);
  return out;
}
/** Which half of the cycle a street at this junction belongs to, judged by the nearest arm of the junction. */
function halfAt([, , turn]: Signal, heading: number): number {
  const base = ((90 - turn) * Math.PI) / 180;
  const quarter = Math.round(wrap(heading - base) / (Math.PI / 2));
  return side(base + (quarter * Math.PI) / 2);
}

export interface Way {
  points: Point[];
  /** The street each stretch between two points is on, and whether it runs the way that street is drawn. */
  on: { road: Road; way: 1 | -1 }[];
  major: boolean;
  oneway: boolean;
}

/** Joins streets end to end through junctions, so traffic carries on instead of stopping at every corner. */
export function chain(roads: Road[], kinds: Road['kind'][], sharpest = 1.9): Way[] {
  const key = (p: Point) => `${Math.round(p[0] * 5)},${Math.round(p[1] * 5)}`;
  const chosen = roads.filter((r) => kinds.includes(r.kind));
  const uses = new Map<string, number>();
  for (const r of chosen) r.points.forEach((p, i) => uses.set(key(p), (uses.get(key(p)) ?? 0) + (i && i < r.points.length - 1 ? 2 : 1)));
  interface Piece { points: Point[]; road: Road; way: 1 | -1; next: Piece | null; before: Piece | null }
  const pieces: Piece[] = [];
  const from = new Map<string, Piece[]>();
  const put = (points: Point[], road: Road, way: 1 | -1) => {
    const p: Piece = { points, road, way, next: null, before: null };
    pieces.push(p);
    const k = key(points[0]);
    from.set(k, [...(from.get(k) ?? []), p]);
  };
  for (const r of chosen) {
    let start = 0;
    for (let i = 1; i < r.points.length; i++) {
      if (i < r.points.length - 1 && uses.get(key(r.points[i]))! < 3) continue;
      const part = r.points.slice(start, i + 1);
      put(part, r, 1);
      if (!r.oneway) put([...part].reverse(), r, -1);
      start = i;
    }
  }
  const angle = (a: Point, b: Point) => Math.atan2(b[1] - a[1], b[0] - a[0]);
  const joins: { a: Piece; b: Piece; bend: number }[] = [];
  for (const a of pieces) {
    const end = a.points.at(-1)!;
    const out = angle(a.points.at(-2)!, end);
    for (const b of from.get(key(end)) ?? []) {
      if (key(b.points.at(-1)!) === key(a.points[0]) && b.road === a.road) continue;
      const bend = Math.abs(wrap(angle(b.points[0], b.points[1]) - out));
      if (bend < sharpest) joins.push({ a, b, bend: bend + (a.road.name === b.road.name ? 0 : 0.35) });
    }
  }
  // Straightest first, and each stretch of road joins only one line of traffic.
  for (const { a, b } of joins.sort((x, y) => x.bend - y.bend)) {
    if (a.next || b.before) continue;
    a.next = b;
    b.before = a;
  }
  const done = new Set<Piece>();
  const ways: Way[] = [];
  const walk = (first: Piece) => {
    const way: Way = { points: [first.points[0]], on: [], major: first.road.kind === 'major', oneway: true };
    for (let p: Piece | null = first; p && !done.has(p); p = p.next) {
      done.add(p);
      if (!p.road.oneway) way.oneway = false;
      if (p.road.kind === 'major') way.major = true;
      for (const q of p.points.slice(1)) {
        way.points.push(q);
        way.on.push({ road: p.road, way: p.way });
      }
    }
    ways.push(way);
  };
  for (const p of pieces) if (!p.before) walk(p);
  for (const p of pieces) if (!done.has(p)) walk(p);
  return ways;
}

/** Moves a street's middle line over into a lane. Lanes come and go from block to block, so it eases across near each corner. */
function inLane(w: Way, pick: (lanes: number[]) => number, hand: number): Point[] {
  const off = w.on.map(({ road, way }) => pick(lanesFor(road, way)) * hand);
  const out: { p: Point; off: number }[] = [{ p: w.points[0], off: off[0] }];
  for (let i = 1; i < w.points.length; i++) {
    const [a, b] = [w.points[i - 1], w.points[i]];
    const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
    const own = off[i - 1];
    const next = off[i] ?? own;
    const at = (d: number): Point => [a[0] + ((b[0] - a[0]) * d) / len, a[1] + ((b[1] - a[1]) * d) / len];
    const ease = Math.min(9, len * 0.35);
    if (i > 1 && Math.abs(off[i - 2] - own) > 0.05) out.push({ p: at(ease), off: own });
    if (Math.abs(next - own) > 0.05) out.push({ p: at(len - ease), off: own }, { p: b, off: (own + next) / 2 });
    else out.push({ p: b, off: own });
  }
  return round(out.map(({ p, off: by }, i): Point => {
    const [a, b] = [out[Math.max(0, i - 1)].p, out[Math.min(out.length - 1, i + 1)].p];
    const [u, v] = [[p[0] - a[0], p[1] - a[1]], [b[0] - p[0], b[1] - p[1]]].map((d) => {
      const l = Math.hypot(d[0], d[1]);
      return l ? [d[0] / l, d[1] / l] : [0, 0];
    });
    const [x, y] = [u[0] + v[0], u[1] + v[1]];
    const l = Math.hypot(x, y) || 1;
    // On a bend the line has to move out further to stay in its lane.
    const wide = i && i < out.length - 1 ? Math.min(1.5, 2 / Math.max(l, 0.01)) : 1;
    return [p[0] + (y / l) * by * wide, p[1] - (x / l) * by * wide];
  }));
}

/** Bus routes follow the middle of each street. This puts them in the lane by the kerb. */
export function inLanes(routes: Route[], roads: Road[], aside = 1.9): Route[] {
  const near = new Map<string, { a: Point; b: Point; r: Road }[]>();
  for (const r of roads) {
    if (r.kind !== 'major' && r.kind !== 'street') continue;
    for (let i = 1; i < r.points.length; i++) {
      const [a, b] = [r.points[i - 1], r.points[i]];
      const steps = Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / 10) || 1;
      const seen = new Set<string>();
      for (let k = 0; k <= steps; k++) seen.add(`${Math.floor((a[0] + ((b[0] - a[0]) * k) / steps) / 20)},${Math.floor((a[1] + ((b[1] - a[1]) * k) / steps) / 20)}`);
      for (const key of seen) near.set(key, [...(near.get(key) ?? []), { a, b, r }]);
    }
  }
  return routes.map((route) => {
    if (route.kind !== 'bus') return route;
    const points: Point[] = [route.points[0]];
    for (let i = 1; i < route.points.length; i++) {
      const [p, q] = [route.points[i - 1], route.points[i]];
      const len = Math.hypot(q[0] - p[0], q[1] - p[1]);
      const u: Point = [(q[0] - p[0]) / len, (q[1] - p[1]) / len];
      const count = Math.max(1, Math.round(len / 16));
      for (let k = 0; k < count && len > 0.5; k++) {
        const m: Point = [p[0] + (q[0] - p[0]) * ((k + 0.5) / count), p[1] + (q[1] - p[1]) * ((k + 0.5) / count)];
        let best: { d: number; at: Point; off: number } | null = null;
        for (let x = -1; x <= 1; x++) for (let y = -1; y <= 1; y++) for (const { a, b, r } of near.get(`${Math.floor(m[0] / 20) + x},${Math.floor(m[1] / 20) + y}`) ?? []) {
          const l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
          const v: Point = [(b[0] - a[0]) / l, (b[1] - a[1]) / l];
          const along = u[0] * v[0] + u[1] * v[1];
          if (Math.abs(along) < 0.9 || (r.oneway && along < 0)) continue;
          const t = (m[0] - a[0]) * v[0] + (m[1] - a[1]) * v[1];
          const d = Math.abs((m[0] - a[0]) * v[1] - (m[1] - a[1]) * v[0]);
          if (t < 0 || t > l || d > 7 || (best && best.d <= d)) continue;
          best = { d, at: [a[0] + v[0] * t, a[1] + v[1] * t], off: lanesFor(r, along > 0 ? 1 : -1).at(-1)! };
        }
        // Whoever draws the bus moves it over by the usual amount, so take that off first.
        points.push(best ? [best.at[0] + u[1] * (best.off - aside), best.at[1] - u[0] * (best.off - aside)] : m);
      }
    }
    points.push(route.points.at(-1)!);
    return { ...route, points };
  });
}

/** Turns corners into curves. */
function round(points: Point[]): Point[] {
  const out: Point[] = [points[0]];
  for (let i = 1; i < points.length - 1; i++) {
    const [a, b, c] = [points[i - 1], points[i], points[i + 1]];
    const [ab, bc] = [Math.hypot(b[0] - a[0], b[1] - a[1]), Math.hypot(c[0] - b[0], c[1] - b[1])];
    const bend = Math.abs(wrap(Math.atan2(c[1] - b[1], c[0] - b[0]) - Math.atan2(b[1] - a[1], b[0] - a[0])));
    if (bend < 0.3 || ab < 0.5 || bc < 0.5) {
      out.push(b);
      continue;
    }
    const cut = Math.min(7, ab * 0.45, bc * 0.45);
    const [s, e]: Point[] = [[b[0] + ((a[0] - b[0]) / ab) * cut, b[1] + ((a[1] - b[1]) / ab) * cut], [b[0] + ((c[0] - b[0]) / bc) * cut, b[1] + ((c[1] - b[1]) / bc) * cut]];
    for (const t of [0, 0.25, 0.5, 0.75, 1]) out.push([s[0] * (1 - t) ** 2 + b[0] * 2 * t * (1 - t) + e[0] * t * t, s[1] * (1 - t) ** 2 + b[1] * 2 * t * (1 - t) + e[1] * t * t]);
  }
  out.push(points.at(-1)!);
  return out;
}

const STEP = 0.5;
const GAP = 6.8;
const [PULL, BRAKE] = [1.9, 3.2];
export interface Flow extends Lane {
  /** Cars that set off each cycle, and when. */
  starts: number[];
  /** Where each of them is, every half second after setting off. Worked out when first needed. */
  runs: Float32Array[] | null;
  /** Lines to stop at, and which half of the cycle is theirs. */
  stops: { at: number; half: number }[];
}

/**
 * One line of traffic that stops at lights and queues. Every cycle is alike, so each car's
 * whole trip can be worked out once, and anyone who knows the time knows where it is.
 */
export function flows(roads: Road[], signals: Signal[], driveOnLeft = false): Flow[] {
  const cells = new Map<string, Signal[]>();
  for (const s of junctions(signals)) {
    const k = `${Math.floor(s[0] / 60)},${Math.floor(s[1] / 60)}`;
    cells.set(k, [...(cells.get(k) ?? []), s]);
  }
  const hand = driveOnLeft ? -1 : 1;
  return chain(roads, ['major', 'street']).flatMap((w, i) => {
    // As many lines of cars as there are lanes the whole way, up to two.
    const count = Math.min(2, ...w.on.map(({ road, way }) => lanesFor(road, way).length || 1));
    return Array.from({ length: count }, (_, k) => k).flatMap((k): Flow[] => {
      // Spread over the lanes there are, so three lanes don't leave the kerb side empty.
      const l = lane(inLane(w, (all) => all[Math.floor(((k + 0.5) * all.length) / count)] ?? 0, hand), 0, w.major ? 10.5 : 8, 34, i * 4 + k);
      if (!l || l.total < 30) return [];
      const stops: Flow['stops'] = [];
      for (let j = 1; j < l.points.length; j++) {
        const [a, b] = [l.points[j - 1], l.points[j]];
        const long = l.lengths[j] - l.lengths[j - 1];
        if (long < 0.1) continue;
        const [ux, uy] = [(b[0] - a[0]) / long, (b[1] - a[1]) / long];
        for (let x = Math.floor((Math.min(a[0], b[0]) - 16) / 60); x <= Math.floor((Math.max(a[0], b[0]) + 16) / 60); x++) {
          for (let y = Math.floor((Math.min(a[1], b[1]) - 16) / 60); y <= Math.floor((Math.max(a[1], b[1]) + 16) / 60); y++) {
            for (const s of cells.get(`${x},${y}`) ?? []) {
              const t = (s[0] - a[0]) * ux + (s[1] - a[1]) * uy;
              if (t < 0 || t > long || Math.abs((s[0] - a[0]) * uy - (s[1] - a[1]) * ux) > 15) continue;
              const at = l.lengths[j - 1] + t - 13;
              if (at > 4 && !stops.some((o) => Math.abs(o.at - at) < 20)) stops.push({ at, half: halfAt(s, Math.atan2(uy, ux)) });
            }
          }
        }
      }
      const cars = w.major ? 7 : 4;
      const starts = Array.from({ length: cars }, (_, c) => Math.round((((c + hash(l.seed + c) * 0.6) / cars) * CYCLE.all) / STEP) * STEP);
      return [{ ...l, count: cars, starts, runs: null, stops: stops.sort((a, b) => a.at - b.at) }];
    });
  });
}

function heading(l: Lane, at: number): { east: number; north: number } {
  let [lo, hi] = [1, l.lengths.length - 1];
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (l.lengths[mid] < at) lo = mid + 1;
    else hi = mid;
  }
  const [a, b] = [l.points[lo - 1], l.points[lo]];
  const t = Math.min(1, Math.max(0, (at - l.lengths[lo - 1]) / (l.lengths[lo] - l.lengths[lo - 1] || 1)));
  return { east: a[0] + (b[0] - a[0]) * t, north: a[1] + (b[1] - a[1]) * t };
}
export function placed(l: Lane, at: number): Omit<Pose, 'scale' | 'along'> {
  const [front, back] = [heading(l, Math.min(l.total, at + 1.4)), heading(l, Math.max(0, at - 1.4))];
  return { east: (front.east + back.east) / 2, north: (front.north + back.north) / 2, angle: Math.atan2(front.north - back.north, front.east - back.east) };
}

/** Works out every trip in a line of traffic. */
export function settle(l: Flow): Float32Array[] {
  // How fast each stretch can be taken.
  const limits = new Float32Array(Math.ceil(l.total / 2) + 2);
  for (let i = 0; i < limits.length; i++) {
    const at = i * 2;
    const bend = Math.abs(wrap(placed(l, Math.min(l.total, at + 5)).angle - placed(l, Math.max(0, at - 2)).angle));
    limits[i] = Math.max(2.8, l.speed - bend * 9);
  }
  for (let i = limits.length - 2; i >= 0; i--) limits[i] = Math.min(limits[i], Math.sqrt(limits[i + 1] ** 2 + 2 * BRAKE * 2));
  const longest = Math.ceil(1500 / STEP);
  let runs: Float32Array[] = [];
  // Each car follows the one ahead, round and round until nothing changes.
  for (let pass = 0; pass < 3; pass++) {
    for (let c = 0; c < l.count; c++) {
      const lead: Float32Array | undefined = runs[(c + l.count - 1) % l.count];
      const later = Math.round((c ? l.starts[c] - l.starts[c - 1] : l.starts[0] + CYCLE.all - l.starts[l.count - 1]) / STEP);
      const path: number[] = [0];
      let [x, v, next] = [0, l.speed * 0.6, 0];
      while (x < l.total && path.length < longest) {
        const n = path.length;
        let most = Math.min(v + PULL * STEP, limits[Math.floor(x / 2)]);
        while (next < l.stops.length && l.stops[next].at < x - 0.3) next++;
        const stop = l.stops[next];
        if (stop) {
          const t = phase(l.starts[c] + n * STEP, stop.half);
          const room = Math.max(0, stop.at - x);
          if (t >= CYCLE.green && (t >= CYCLE.green + CYCLE.amber || room > (v * v) / (2 * BRAKE))) most = Math.min(most, Math.sqrt(2 * BRAKE * room) * 0.92, room / STEP);
        }
        if (lead && n + later < lead.length) {
          const room = Math.max(0, lead[n + later] - x - GAP);
          most = Math.min(most, Math.sqrt(2 * BRAKE * room) * 0.92, room / STEP);
        }
        v = Math.max(0, most < 0.05 ? 0 : most);
        x += v * STEP;
        path.push(x);
      }
      runs[c] = Float32Array.from(path);
    }
  }
  return (l.runs = runs);
}

/** Calls back with every car on a line of traffic at this moment. */
export function drive(l: Flow, seconds: number, busy: number, each: (p: Pose, id: number) => void) {
  const runs = l.runs ?? settle(l);
  for (let c = 0; c < l.count; c++) {
    const run = runs[c];
    const age = (((seconds - l.starts[c]) % CYCLE.all) + CYCLE.all) % CYCLE.all;
    const cycle = Math.round((seconds - l.starts[c] - age) / CYCLE.all);
    for (let k = 0; ; k++) {
      const t = (age + k * CYCLE.all) / STEP;
      if (t >= run.length - 1) break;
      const id = c + (((cycle - k) % 9973) + 9973) % 9973 * 8;
      if (hash(l.seed * 31 + id) > busy) continue;
      const i = Math.floor(t);
      const at = run[i] + (run[i + 1] - run[i]) * (t - i);
      each({ ...placed(l, at), scale: Math.max(0, Math.min(1, at / 2, (l.total - at) / 2)), along: at }, id);
    }
  }
}

/** Carries on from one spot past another until it's well up on the pavement, or gives up. */
function reach(from: Point, to: Point, pavement: (e: number, n: number) => boolean): Point {
  const long = Math.hypot(to[0] - from[0], to[1] - from[1]) || 1;
  const [e, n] = [(to[0] - from[0]) / long, (to[1] - from[1]) / long];
  for (let d = 0; d < 6; d += 0.25) if (pavement(to[0] + e * d, to[1] + n * d) && pavement(to[0] + e * (d + 0.6), to[1] + n * (d + 0.6))) return [to[0] + e * (d + 0.9), to[1] + n * (d + 0.9)];
  return to;
}
/** Crossings with lights, where people wait for their turn. */
export interface Crossing extends Lane {
  half: number;
}
export function crossings(roads: Road[], signals: Signal[], pavement: (e: number, n: number) => boolean = () => false): { lit: Crossing[]; open: Lane[] } {
  const all = junctions(signals);
  const out: { lit: Crossing[]; open: Lane[] } = { lit: [], open: [] };
  const seen = new Set<string>();
  chain(roads, ['crossing'], 0.6).forEach((w, i) => {
    const l = lane(w.points, 0.7, 1.35, 14, i * 2 + 41000);
    if (!l) return;
    const near = all.find((s) => Math.hypot(s[0] - l.middle[0], s[1] - l.middle[1]) < 22);
    const [a, b] = [w.points[0], w.points.at(-1)!];
    // The stripes stop short of the kerb, but people wait up on the pavement.
    const waits = lane([reach(w.points[1], a, pavement), ...w.points, reach(w.points.at(-2)!, b, pavement)].filter((p, k, all) => !k || Math.hypot(p[0] - all[k - 1][0], p[1] - all[k - 1][1]) > 0.01), 0, 1.35, 14, i * 2 + 41000);
    if (near && waits && l.total < 45) {
      // Each comes up twice, once from either side, but it's the same people going both ways.
      const name = [a, b].map((p) => `${Math.round(p[0] * 5)},${Math.round(p[1] * 5)}`).sort().join(' ');
      if (seen.has(name)) return;
      seen.add(name);
      out.lit.push({ ...waits, count: 6, half: halfAt(near, Math.atan2(b[1] - a[1], b[0] - a[0])) });
    } else out.open.push(l);
  });
  return out;
}
/** Seconds to lift a foot or put it down, and to get up to walking speed. */
const LIFT = 0.25;
const PICKUP = 0.6;
/** How far across someone is, this long after setting off, and how their legs are. */
export function stroll(far: number, speed: number, t: number): { at: number; along: number } {
  const time = far / speed + PICKUP;
  if (t <= 0) return { at: 0, along: 0 };
  if (t < LIFT) return { at: 0, along: LIFTED - t / LIFT };
  const on = t - LIFT;
  if (on >= time) return { at: far, along: on - time < LIFT ? LIFTED - 1 + (on - time) / LIFT : 0 };
  const at = on < PICKUP ? (speed * on * on) / (2 * PICKUP) : on > time - PICKUP ? far - (speed * (time - on) ** 2) / (2 * PICKUP) : speed * (on - PICKUP / 2);
  return { at, along: Math.max(0.001, at) };
}
/** People waiting at the kerb, crossing with the green, then waiting on the far side to come back. */
export function cross(l: Crossing, seconds: number, busy: number, each: (p: Pose, id: number) => void) {
  const t = phase(seconds, l.half);
  const cycle = Math.floor((seconds + l.half * (CYCLE.all / 2)) / CYCLE.all);
  for (let i = 0; i < l.count; i++) {
    if (hash(l.seed * 31 + i) > busy) continue;
    const back = (((i + cycle) % 2) + 2) % 2 === 1;
    const since = t - 0.6 - hash(l.seed + i * 3 + (((cycle % 997) + 997) % 997) * 7) * 5;
    // Nobody stands on anyone's toes: each has their own strip, and stops a little short of the end.
    const [near, end] = [hash(l.seed + i * 5) * 0.5, l.total - hash(l.seed + i * 9) * 0.5];
    const far = Math.max(1, end - near);
    const { at, along } = stroll(far, l.speed, since);
    const on = back ? end - at : near + at;
    const p = { ...placed(l, on), ...heading(l, on) };
    const spread = (i / Math.max(1, l.count - 1) - 0.5) * 3.2;
    // Once across, they look about and turn to face the road again.
    const turned = Math.max(0, Math.min(1, (since - far / l.speed - 2 - hash(l.seed + i * 13) * 3) / 1.4));
    each({ east: p.east - Math.sin(p.angle) * spread, north: p.north + Math.cos(p.angle) * spread, angle: p.angle + (back ? Math.PI : 0) + Math.PI * turned * turned * (3 - 2 * turned), scale: 1, along, whole: far }, i);
  }
}
