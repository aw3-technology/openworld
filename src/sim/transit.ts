import type { Point, Route, RouteKind } from '../geo/types.ts';
import { lane, type Lane } from './movers.ts';

/** Metres per second between stops, seconds spent at each, and seconds between vehicles. */
export const SERVICE: Record<RouteKind, { speed: number; dwell: number; headway: number; aside: number; length: number }> = {
  cable: { speed: 4.2, dwell: 9, headway: 150, aside: 0, length: 8.4 },
  streetcar: { speed: 6.5, dwell: 14, headway: 240, aside: 0, length: 14 },
  tram: { speed: 8, dwell: 18, headway: 260, aside: 0, length: 22 },
  bus: { speed: 7, dwell: 12, headway: 300, aside: 1.9, length: 12 },
  ferry: { speed: 8, dwell: 90, headway: 900, aside: 0, length: 38 },
};

/** A route with its stops placed along it. */
export interface Line {
  route: Route;
  path: Lane;
  /** Distances along the path where it halts, first and last included. */
  halts: number[];
  /** Seconds for one full trip, and for the whole cycle of vehicles. */
  trip: number;
  count: number;
}
export interface TransitPose {
  east: number;
  north: number;
  angle: number;
  along: number;
  /** Stopped, with the doors open. */
  halted: boolean;
}

export function makeLine(route: Route, seed: number): Line | null {
  const s = SERVICE[route.kind];
  const path = lane(route.points, s.aside, s.speed, 1000, seed);
  if (!path) return null;
  const project = (p: Point) => {
    let best = { d: Infinity, along: 0 };
    for (let i = 1; i < path.points.length; i++) {
      const [a, b] = [path.points[i - 1], path.points[i]];
      const len = path.lengths[i] - path.lengths[i - 1] || 1;
      const t = Math.max(0, Math.min(1, ((p[0] - a[0]) * (b[0] - a[0]) + (p[1] - a[1]) * (b[1] - a[1])) / len ** 2));
      const d = Math.hypot(a[0] + (b[0] - a[0]) * t - p[0], a[1] + (b[1] - a[1]) * t - p[1]);
      if (d < best.d) best = { d, along: path.lengths[i - 1] + len * t };
    }
    return best.along;
  };
  const [first, last] = [Math.min(s.length / 2 + 1, path.total / 4), path.total - Math.min(s.length / 2 + 1, path.total / 4)];
  const halts = [first];
  for (const at of route.stops.map(project).sort((a, b) => a - b)) {
    if (at > halts.at(-1)! + 40 && at < last - 40) halts.push(at);
  }
  halts.push(last);
  const trip = (last - first) / s.speed + halts.length * s.dwell;
  return { route, path, halts, trip, count: Math.ceil(trip / s.headway) };
}

export function pointOn(path: Lane, along: number): { east: number; north: number; angle: number } {
  let [lo, hi] = [1, path.lengths.length - 1];
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (path.lengths[mid] < along) lo = mid + 1;
    else hi = mid;
  }
  const [a, b] = [path.points[lo - 1], path.points[lo]];
  const t = (along - path.lengths[lo - 1]) / (path.lengths[lo] - path.lengths[lo - 1] || 1);
  return { east: a[0] + (b[0] - a[0]) * t, north: a[1] + (b[1] - a[1]) * t, angle: Math.atan2(b[1] - a[1], b[0] - a[0]) };
}

/** Where vehicle `k` of a line is. Null while it's between trips. */
export function transitPose(l: Line, k: number, seconds: number): TransitPose | null {
  const s = SERVICE[l.route.kind];
  let t = (seconds + k * s.headway + l.path.seed * 37) % (l.count * s.headway);
  if (t > l.trip) return null;
  let along = l.halts[0];
  let halted = true;
  for (let i = 0; i < l.halts.length; i++) {
    along = l.halts[i];
    if (t < s.dwell || i === l.halts.length - 1) break;
    t -= s.dwell;
    const gap = l.halts[i + 1] - l.halts[i];
    const time = gap / s.speed;
    if (t < time) {
      // Pulls away gently, cruises, then slows for the next stop.
      const ramp = Math.min(0.3, 5 / time);
      const u = t / time;
      const top = 1 / (1 - ramp);
      const eased = u < ramp ? (top * u * u) / (2 * ramp) : u > 1 - ramp ? 1 - (top * (1 - u) ** 2) / (2 * ramp) : top * (u - ramp / 2);
      along += gap * eased;
      halted = false;
      break;
    }
    t -= time;
  }
  // Point along the line between both ends of the vehicle, so it swings round corners.
  const half = s.length * 0.32;
  const [front, back] = [pointOn(l.path, Math.min(l.path.total, along + half)), pointOn(l.path, Math.max(0, along - half))];
  return {
    east: (front.east + back.east) / 2,
    north: (front.north + back.north) / 2,
    angle: Math.atan2(front.north - back.north, front.east - back.east),
    along,
    halted,
  };
}
