import { contains, square } from '../src/geo/geometry.ts';
import { parkedDepth } from '../src/geo/street.ts';
import type { Features, Point, Road } from '../src/geo/types.ts';

const tenth = (v: number) => Math.round(v * 10) / 10;
const key = (p: Point) => p.join();
/** Walls further off than this aren't beside the street. */
const REACH = 12;
/** Pavement to leave on each side wherever there's room for it. */
const LEAST = 1.2;

/**
 * Buildings and kerbs were surveyed at different times, and small alleys weren't measured at all, so
 * some streets run right up to a wall on one side. This moves those over to the middle of the gap,
 * and narrows the ones that don't fit. Corners stay where they are, so streets still meet.
 */
export function fitStreets(f: Features): number {
  const walls = new Map<number, Point[][]>();
  for (const b of f.buildings) {
    if ((b.base ?? 0) > 2.5) continue;
    const [xs, ys] = [b.rings[0].map((p) => p[0] / 30), b.rings[0].map((p) => p[1] / 30)];
    for (let x = Math.floor(Math.min(...xs)); x <= Math.max(...xs); x++) {
      for (let y = Math.floor(Math.min(...ys)); y <= Math.max(...ys); y++) walls.set(square(x, y), [...(walls.get(square(x, y)) ?? []), b.rings[0]]);
    }
  }
  const streets = f.roads.filter((r) => r.kind === 'major' || r.kind === 'street');
  const uses = new Map<string, number>();
  for (const r of streets) for (const p of r.points) uses.set(key(p), (uses.get(key(p)) ?? 0) + 1);

  /** How far the walls stand from the middle, left and right, along most of the street. */
  const gaps = (r: Road): [number, number] | null => {
    const found: [number[], number[]] = [[], []];
    for (let i = 1; i < r.points.length; i++) {
      const [p, q] = [r.points[i - 1], r.points[i]];
      const len = Math.hypot(q[0] - p[0], q[1] - p[1]);
      if (len < 1) continue;
      const [x, y] = [(q[0] - p[0]) / len, (q[1] - p[1]) / len];
      for (let d = Math.min(3, len / 2); d < len; d += 5) {
        for (const side of [0, 1]) {
          const s = side ? 1 : -1;
          let off = 0;
          for (; off < REACH; off += 0.2) {
            const at: Point = [p[0] + x * d + y * s * off, p[1] + y * d - x * s * off];
            if (walls.get(square(at[0] / 30, at[1] / 30))?.some((ring) => contains(ring, ...at))) break;
          }
          found[side].push(off);
        }
      }
    }
    if (found[0].length < 4) return null;
    const [left, right] = found.map((v) => v.sort((a, b) => a - b)[Math.floor(v.length * 0.3)]);
    return [left, right];
  };

  const went = new Map<string, Point>();
  let changed = 0;
  for (const r of streets) {
    const [first, last] = [r.points[0], r.points.at(-1)!];
    const long = r.points.reduce((s, p, i) => (i ? s + Math.hypot(p[0] - r.points[i - 1][0], p[1] - r.points[i - 1][1]) : 0), 0);
    if (!r.lanes || r.width > 16 || long < 20 || long > 1.3 * Math.hypot(first[0] - last[0], first[1] - last[1])) continue;
    const g = gaps(r);
    if (!g || Math.min(...g) - r.width / 2 >= 1) continue;
    const room = g[0] + g[1];
    // It goes under a building, or the map has a wall across it.
    if (Math.min(...g) < 0.8 || room < 4) continue;
    changed++;

    if (r.width > room - LEAST * 2) {
      const lanes = r.lanes[0] + r.lanes[1];
      const fits = (each: number) => Math.max(room - LEAST * 2, Math.min(room - 0.8, each));
      const width = () => tenth(Math.min(r.width, fits(lanes > 1 && !r.oneway ? 4.4 : 2.9)));
      const narrow = width();
      delete r.bike;
      delete r.turn;
      if (r.oneway) r.lanes = [Math.max(1, Math.min(r.lanes[0], Math.floor(narrow / 2.7))), 0];
      else r.lanes = [1, 1];
      const free = () => narrow - parkedDepth(r).reduce((s, v) => s + v, 0);
      const least = r.oneway ? 2.7 : 3.4;
      if (r.park && free() < least) {
        const side = r.park.filter((x) => x[0] === 1).length * 2 >= r.park.length ? 1 : -1;
        r.park = r.park.filter((x) => x[0] === side);
        if (free() < least) delete r.park;
      }
      r.width = narrow;
    }
    // An open side has space to spare, so only the pavement by the wall counts there.
    const spare = (room - r.width) / 2;
    const half = r.width / 2;
    const want = Math.min(spare, Math.max(LEAST, Math.min(2.4, Math.min(...r.walk!.filter((w) => w > 0), 3))));
    const over = Math.max(-3, Math.min(3, g[1] === g[0] ? 0 : g[0] < g[1] ? Math.max(0, half + want - g[0]) : -Math.max(0, half + want - g[1])));
    r.walk = [g[0] + over, g[1] - over].map((v, i) => tenth(Math.max(0.4, Math.min(Math.max(r.walk![i], LEAST), v - half)))) as [number, number];
    if (Math.abs(over) < 0.1) continue;

    const out: Point[] = [];
    const put = (p: Point) => {
      const q: Point = [tenth(p[0]), tenth(p[1])];
      if (!out.length || key(out.at(-1)!) !== key(q)) out.push(q);
    };
    const held = r.points.map((p) => uses.get(key(p))! > 1);
    const dirs = r.points.slice(1).map((q, i): Point => {
      const d: Point = [q[0] - r.points[i][0], q[1] - r.points[i][1]];
      const len = Math.hypot(...d) || 1;
      return [d[0] / len, d[1] / len];
    });
    r.points.forEach((p, i) => {
      const [u, v] = [dirs[i - 1] ?? dirs[i], dirs[i] ?? dirs[i - 1]];
      if (!held[i]) {
        const l = Math.hypot(u[0] + v[0], u[1] + v[1]) || 1;
        const q: Point = [tenth(p[0] + ((u[1] + v[1]) / l) * over), tenth(p[1] - ((u[0] + v[0]) / l) * over)];
        went.set(key(p), q);
        return put(q);
      }
      // Leaves each corner straight for its new line, within the width of the crossing.
      const near = (d: Point, to: Point, way: number) => {
        const s = Math.min(8, Math.hypot(to[0] - p[0], to[1] - p[1]) * 0.3) * way;
        put([p[0] + d[0] * s + d[1] * over, p[1] + d[1] * s - d[0] * over]);
      };
      if (i) near(u, r.points[i - 1], -1);
      out.push(p);
      if (i < dirs.length) near(v, r.points[i + 1], 1);
    });
    r.points = out;
  }
  // Drives and paths that end on a street that moved go with it.
  for (const r of f.roads) if (r.kind !== 'major' && r.kind !== 'street') r.points = r.points.map((p) => went.get(key(p)) ?? p);
  return changed;
}

/**
 * Lanes that fan out from one point, as at a toll plaza, have paving between them. Mapped one by one
 * they can miss each other by a hand's width, which lets grass through. This widens them until they meet.
 */
export function closeFans(f: Features): number {
  const lanes = f.roads.filter((r) => r.kind === 'major' && r.oneway && r.lanes?.[0] === 1);
  const ends = (r: Road) => [key(r.points[0]), key(r.points.at(-1)!)];
  const fans = new Map<string, Road[]>();
  for (const r of lanes) for (const k of ends(r)) fans.set(k, [...(fans.get(k) ?? []), r]);
  const wider = new Map<Road, number>();
  for (const fan of fans.values()) {
    // Two or three are an ordinary fork, with ground between them.
    if (fan.length < 4) continue;
    for (const r of fan) {
      for (let i = 1; i < r.points.length; i++) {
        const [p, q] = [r.points[i - 1], r.points[i]];
        const len = Math.hypot(q[0] - p[0], q[1] - p[1]);
        for (let d = 0; d <= len; d += 2) {
          const at: Point = [p[0] + ((q[0] - p[0]) * d) / (len || 1), p[1] + ((q[1] - p[1]) * d) / (len || 1)];
          for (const o of fan) {
            if (o === r) continue;
            let away = Infinity;
            for (let k = 1; k < o.points.length; k++) {
              const [a, b] = [o.points[k - 1], o.points[k]];
              const [x, y] = [b[0] - a[0], b[1] - a[1]];
              const t = Math.max(0, Math.min(1, ((at[0] - a[0]) * x + (at[1] - a[1]) * y) / (x * x + y * y || 1)));
              away = Math.min(away, Math.hypot(a[0] + x * t - at[0], a[1] + y * t - at[1]));
            }
            const gap = away - (r.width + o.width) / 2;
            if (gap > -0.2 && gap < 1.5) wider.set(r, Math.max(wider.get(r) ?? 0, gap + 0.3));
          }
        }
      }
    }
  }
  // Each side takes half of the gap, and the lane next door the other half.
  for (const [r, by] of wider) r.width = tenth(r.width + by);
  return wider.size;
}

/**
 * Leaves out parks and lawns on top of buildings that stand over streets. The map gives them no height,
 * so they'd lie across the road underneath.
 */
export function offRoofs(f: Features): number {
  const roofs = f.buildings.filter((b) => (b.base ?? 0) >= 4).map((b) => b.rings[0]);
  const before = f.areas.length;
  f.areas = f.areas.filter(({ kind, ring }) => {
    if (kind !== 'green') return true;
    const [xs, ys] = [ring.map((p) => p[0]), ring.map((p) => p[1])];
    const [w, e, s, n] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
    let [all, up] = [0, 0];
    for (let i = 0.5; i < 24; i++) for (let j = 0.5; j < 24; j++) {
      const p: Point = [w + ((e - w) * i) / 24, s + ((n - s) * j) / 24];
      if (!contains(ring, ...p)) continue;
      all++;
      if (roofs.some((r) => contains(r, ...p))) up++;
    }
    return !all || up / all < 0.8;
  });
  return before - f.areas.length;
}
