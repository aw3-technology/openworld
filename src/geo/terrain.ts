import type { Point, Terrain } from './types.ts';

/** Ground height at a point, on the same triangles the ground is drawn with. */
export function groundAt(t: Terrain, east: number, north: number): number {
  const g = t.grade;
  if (!g) return landAt(t, east, north);
  const n = t.size - 1;
  const [x, y] = [Math.min(n - 1e-6, Math.max(0, east / t.step + n / 2)), Math.min(n - 1e-6, Math.max(0, north / t.step + n / 2))];
  const cuts = 1 << g.fine[Math.floor(y) * n + Math.floor(x)];
  const [u, v] = [x * cuts, y * cuts];
  const [i, j] = [Math.floor(u), Math.floor(v)];
  const [fu, fv] = [u - i, v - j];
  const s = 4 / cuts;
  const k = j * s * g.size + i * s;
  const h = g.heights;
  const [a, b, c, d] = [h[k], h[k + s], h[k + s * g.size], h[k + s * g.size + s]];
  return fu > fv ? a + (b - a) * fu + (d - b) * fv : a + (d - c) * fu + (c - a) * fv;
}
/** The land as surveyed, before any road was cut into it. */
function landAt(t: Terrain, east: number, north: number): number {
  const { size, step, heights } = t;
  const edge = size - 1.001;
  const u = Math.min(edge, Math.max(0, east / step + (size - 1) / 2));
  const v = Math.min(edge, Math.max(0, north / step + (size - 1) / 2));
  const i = Math.floor(u);
  const j = Math.floor(v);
  const fu = u - i;
  const fv = v - j;
  const k = j * size + i;
  const sw = heights[k];
  const ne = heights[k + size + 1];
  // Each square is two triangles, split from south-west to north-east.
  if (fu > fv) return (sw + (heights[k + 1] - sw) * fu + (ne - heights[k + 1]) * fv) / 10;
  return (sw + (ne - heights[k + size]) * fu + (heights[k + size] - sw) * fv) / 10;
}

/** Which way is up at a point, as [east, up, north], smoothed over the slope around it. */
export function slopeAt(t: Terrain, east: number, north: number, reach = t.step / 2): [number, number, number] {
  const de = (groundAt(t, east + reach, north) - groundAt(t, east - reach, north)) / (2 * reach);
  const dn = (groundAt(t, east, north + reach) - groundAt(t, east, north - reach)) / (2 * reach);
  const len = Math.hypot(de, 1, dn);
  return [-de / len, 1 / len, -dn / len];
}

type Side = (p: Point) => number;

/** Keeps the part of a shape where side(p) is not negative. */
export function cut(shape: Point[], side: Side): Point[] {
  const out: Point[] = [];
  for (let i = 0; i < shape.length; i++) {
    const a = shape[i];
    const b = shape[(i + 1) % shape.length];
    const [sa, sb] = [side(a), side(b)];
    if (sa >= 0) out.push(a);
    if (sa > 0 !== sb > 0 && sa !== 0 && sb !== 0) {
      const k = sa / (sa - sb);
      out.push([a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k]);
    }
  }
  return out;
}

/**
 * Splits a flat triangle wherever the ground beneath it folds, so that layers
 * laid over each other follow the hills without cutting into one another.
 */
export function splitOnTerrain(t: Terrain, triangle: Point[], emit: (a: Point, b: Point, c: Point) => void) {
  const g = t.grade;
  if (!g) return splitOnGrid(t, triangle, emit);
  const n = t.size - 1;
  const cut = (a: Point, b: Point, c: Point, level: number, most: number) => {
    if (level >= most || (level > 0 && follows(t, a, b, c))) return emit(a, b, c);
    const next = level + 1;
    splitOnGrid({ step: t.step / 2 ** next, size: n * 2 ** next + 1 }, [a, b, c], (p, q, r) => cut(p, q, r, next, most));
  };
  splitOnGrid(t, triangle, (a, b, c) => {
    const [i, j] = [0, 1].map((k) => Math.min(n - 1, Math.max(0, Math.floor((a[k] + b[k] + c[k]) / 3 / t.step + n / 2))));
    const most = g.fine[j * n + i];
    if (!most || follows(t, a, b, c)) emit(a, b, c);
    else cut(a, b, c, 0, most);
  });
}
/** Whether a flat triangle lies on the ground closely enough that cutting it further would change nothing you could see. */
function follows(t: Terrain, a: Point, b: Point, c: Point): boolean {
  const [ax, ay, bx, by, cx, cy] = [a[0], a[1], b[0], b[1], c[0], c[1]];
  const [x, y, z] = [groundAt(t, ax, ay), groundAt(t, bx, by), groundAt(t, cx, cy)];
  for (let s = 0; s < SPOTS.length; s += 3) {
    const [i, j, k] = [SPOTS[s], SPOTS[s + 1], SPOTS[s + 2]];
    if (Math.abs(groundAt(t, ax * i + bx * j + cx * k, ay * i + by * j + cy * k) - (x * i + y * j + z * k)) > 0.025) return false;
  }
  return true;
}
const SPOTS = Float64Array.from([[0.5, 0.5, 0], [0, 0.5, 0.5], [0.5, 0, 0.5], [0.25, 0.75, 0], [0.75, 0.25, 0], [0, 0.25, 0.75], [0, 0.75, 0.25], [0.25, 0, 0.75], [0.75, 0, 0.25], [1 / 3, 1 / 3, 1 / 3], [0.6, 0.2, 0.2], [0.2, 0.6, 0.2], [0.2, 0.2, 0.6]].flat());
/** Working space for the cutter, one set for each cut going on inside another, so that nothing is made and thrown away. */
type Desk = { grid: Float64Array; row: Float64Array; cell: Float64Array; half: Float64Array; spare: Float64Array };
const desks: Desk[] = [];
let deep = 0;
const desk = (): Desk => (desks[deep] ??= { grid: new Float64Array(32), row: new Float64Array(32), cell: new Float64Array(32), half: new Float64Array(32), spare: new Float64Array(32) });

/** Keeps the part of a shape of `n` corners inside one edge of square (i, j). Gives the new number of corners. */
function keep(from: Float64Array, n: number, to: Float64Array, side: 0 | 1 | 2 | 3 | 4 | 5, i: number, j: number): number {
  let m = 0;
  let [ax, ay] = [from[0], from[1]];
  let sa = reach(side, ax, ay, i, j);
  for (let k = 1; k <= n; k++) {
    const at = k === n ? 0 : k * 2;
    const bx = from[at];
    const by = from[at + 1];
    const sb = reach(side, bx, by, i, j);
    if (sa >= 0) {
      to[m++] = ax;
      to[m++] = ay;
    }
    if (sa > 0 !== sb > 0 && sa !== 0 && sb !== 0) {
      const t = sa / (sa - sb);
      to[m++] = ax + (bx - ax) * t;
      to[m++] = ay + (by - ay) * t;
    }
    ax = bx;
    ay = by;
    sa = sb;
  }
  return m / 2;
}
/** How far a point is inside one edge of square (i, j): bottom, top, left, right, then below and above its diagonal. */
function reach(side: number, x: number, y: number, i: number, j: number): number {
  if (side === 0) return y - j;
  if (side === 1) return j + 1 - y;
  if (side === 2) return x - i;
  if (side === 3) return i + 1 - x;
  return side === 4 ? x - i - (y - j) : -(x - i - (y - j));
}
function lowest(shape: Float64Array, n: number, axis: 0 | 1): number {
  let least = Infinity;
  for (let k = 0; k < n; k++) least = Math.min(least, shape[k * 2 + axis]);
  return Math.floor(least + 1e-9);
}
function highest(shape: Float64Array, n: number, axis: 0 | 1): number {
  let most = -Infinity;
  for (let k = 0; k < n; k++) most = Math.max(most, shape[k * 2 + axis]);
  return Math.ceil(most - 1e-9);
}
function splitOnGrid(t: Pick<Terrain, 'step' | 'size'>, triangle: Point[], emit: (a: Point, b: Point, c: Point) => void) {
  const { step } = t;
  const half = (t.size - 1) / 2;
  const d = desk();
  const { grid, spare } = d;
  for (let k = 0; k < 3; k++) {
    grid[k * 2] = triangle[k][0] / step + half;
    grid[k * 2 + 1] = triangle[k][1] / step + half;
  }
  deep++;
  const [j0, j1] = [lowest(grid, 3, 1), highest(grid, 3, 1)];
  for (let j = j0; j < j1; j++) {
    const row = j1 - j0 === 1 ? grid : d.row;
    const rows = row === grid ? 3 : keep(spare, keep(grid, 3, spare, 0, 0, j), row, 1, 0, j);
    if (rows < 3) continue;
    const [i0, i1] = [lowest(row, rows, 0), highest(row, rows, 0)];
    for (let i = i0; i < i1; i++) {
      const cell = i1 - i0 === 1 ? row : d.cell;
      const cells = cell === row ? rows : keep(spare, keep(row, rows, spare, 2, i, j), cell, 3, i, j);
      if (cells < 3) continue;
      for (const side of [4, 5] as const) {
        const s = d.half;
        const n = keep(cell, cells, s, side, i, j);
        for (let k = 2; k < n; k++) {
          const [ax, ay, bx, by, cx, cy] = [s[0], s[1], s[k * 2 - 2], s[k * 2 - 1], s[k * 2], s[k * 2 + 1]];
          if (Math.abs((bx - ax) * (cy - ay) - (cx - ax) * (by - ay)) > 1e-7) emit([(ax - half) * step, (ay - half) * step], [(bx - half) * step, (by - half) * step], [(cx - half) * step, (cy - half) * step]);
        }
      }
    }
  }
  deep--;
}
