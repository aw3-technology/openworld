import type { Point, Road } from '../geo/types.ts';

/**
 * Cars and people are a pure function of world time. Two visitors looking at the
 * same corner at the same moment see the same car, with no server involved.
 */
export interface Lane {
  points: Point[];
  lengths: number[];
  total: number;
  speed: number;
  count: number;
  seed: number;
  /** A circle around the lane, for skipping ones far from view. */
  middle: Point;
  reach: number;
  /** Heights above sea level, for lanes that aren't on the ground. */
  ups?: number[];
}

export interface Pose {
  east: number;
  north: number;
  /** Radians, counterclockwise from east. */
  angle: number;
  /** 0 to 1. Shrinks to nothing at the ends of a lane. */
  scale: number;
  /** Metres travelled along the lane. */
  along: number;
  /** Height above sea level, when not on the ground. */
  up?: number;
  /** How far they'll walk before they stop, so the last step can end on both feet. */
  whole?: number;
  /** Who it is, when that's been decided: a place in the list of figures. */
  who?: number;
  /** Talking to someone on their right, 1, or on their left, -1. */
  chat?: number;
  /** Squeezing past you, so you can't be stopped by it. */
  slips?: boolean;
}

export function hash(n: number): number {
  const s = Math.sin(n * 127.1 + 311.7) * 43758.5453;
  return s - Math.floor(s);
}

export function lane(points: Point[], offset: number, speed: number, spacing: number, seed: number): Lane | null {
  const shifted = points.map((p, i): Point => {
    const a = points[Math.max(0, i - 1)];
    const b = points[Math.min(points.length - 1, i + 1)];
    const len = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
    return [p[0] + ((b[1] - a[1]) / len) * offset, p[1] - ((b[0] - a[0]) / len) * offset];
  });
  const lengths = [0];
  for (let i = 1; i < shifted.length; i++) {
    lengths.push(lengths[i - 1] + Math.hypot(shifted[i][0] - shifted[i - 1][0], shifted[i][1] - shifted[i - 1][1]));
  }
  const total = lengths.at(-1)!;
  if (total < 12) return null;
  const xs = shifted.map((p) => p[0]);
  const ys = shifted.map((p) => p[1]);
  const [w, e, s, n] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
  return {
    points: shifted, lengths, total, speed, seed,
    count: Math.max(1, Math.round(total / spacing)),
    middle: [(w + e) / 2, (s + n) / 2],
    reach: Math.hypot(e - w, n - s) / 2,
  };
}

export function carLanes(roads: Road[], driveOnLeft = false): Lane[] {
  const side = driveOnLeft ? -1 : 1;
  return roads.flatMap((r, i) => {
    if (r.kind !== 'major' && r.kind !== 'street') return [];
    const speed = r.kind === 'major' ? 10 : 7;
    // Narrow streets leave room for the cars parked along them.
    const offset = r.oneway ? 0 : (r.width < 11 ? 1.35 : r.width / 4) * side;
    const there = lane(r.points, offset, speed, 34, i * 2);
    const back = r.oneway ? null : lane([...r.points].reverse(), offset, speed, 34, i * 2 + 1);
    return [there, back].filter((l) => l !== null);
  });
}

export function walkLanes(roads: Road[]): Lane[] {
  return roads.flatMap((r, i) => {
    if (r.kind !== 'path' && r.kind !== 'crossing') return [];
    const off = r.width * 0.2;
    return [
      lane(r.points, off, 1.3, 22, i * 2 + 9000),
      lane([...r.points].reverse(), off, 1.2, 26, i * 2 + 9001),
    ].filter((l) => l !== null);
  });
}

/**
 * Paths as people really walk them. Where a mapped path strays into the road it runs beside, it's moved over the kerb.
 * `astray` says whether a spot is in the road; `kerb` finds the nearest spot on the pavement going the same way.
 */
export function keepOff(roads: Road[], astray: (e: number, n: number) => boolean, kerb: (e: number, n: number, angle: number) => Point | null): Road[] {
  return roads.map((r) => {
    let moved = false;
    const points: Point[] = [];
    for (let i = 0; i < r.points.length; i++) {
      const [a, b] = [r.points[i], r.points[i + 1] ?? r.points[i]];
      const [c, d] = r.points[i + 1] ? [a, b] : [r.points[Math.max(0, i - 1)], a];
      const angle = Math.atan2(d[1] - c[1], d[0] - c[0]);
      const steps = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / 5));
      for (let k = 0; k < steps; k++) {
        const p: Point = [a[0] + ((b[0] - a[0]) * k) / steps, a[1] + ((b[1] - a[1]) * k) / steps];
        const to = astray(...p) ? kerb(...p, angle) : null;
        if (to) moved = true;
        if (to || k === 0) points.push(to ?? p);
        else if (moved) points.push(p);
      }
    }
    return moved ? { ...r, points } : r;
  });
}

/** How busy a street is, 0 to 1, by local hour. */
export function bustle(hour: number): number {
  const peak = (at: number, spread: number) => Math.exp(-(((hour - at) / spread) ** 2));
  return Math.min(1, 0.06 + 0.7 * peak(8.5, 2) + 0.6 * peak(13, 3) + 0.85 * peak(17.5, 2.6) + 0.25 * peak(21, 2));
}

export function poseAt(l: Lane, i: number, seconds: number, busy: number): Pose | null {
  if (hash(l.seed * 31 + i) > busy) return null;
  const at = (seconds * l.speed + ((i + hash(l.seed + i) * 0.6) / l.count) * l.total) % l.total;
  let k = 1;
  while (k < l.lengths.length - 1 && l.lengths[k] < at) k++;
  const [ax, ay] = l.points[k - 1];
  const [bx, by] = l.points[k];
  const t = (at - l.lengths[k - 1]) / (l.lengths[k] - l.lengths[k - 1] || 1);
  return {
    east: ax + (bx - ax) * t,
    north: ay + (by - ay) * t,
    angle: Math.atan2(by - ay, bx - ax),
    scale: Math.min(1, at / 0.5, (l.total - at) / 0.5),
    along: at,
    ...(l.ups && { up: l.ups[k - 1] + (l.ups[k] - l.ups[k - 1]) * t }),
  };
}
