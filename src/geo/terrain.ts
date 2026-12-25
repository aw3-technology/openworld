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
  const [x, y, z] = [groundAt(t, ...a), groundAt(t, ...b), groundAt(t, ...c)];
  for (const [i, j, k] of SPOTS) if (Math.abs(groundAt(t, a[0] * i + b[0] * j + c[0] * k, a[1] * i + b[1] * j + c[1] * k) - (x * i + y * j + z * k)) > 0.025) return false;
  return true;
}
const SPOTS = [[0.5, 0.5, 0], [0, 0.5, 0.5], [0.5, 0, 0.5], [0.25, 0.75, 0], [0.75, 0.25, 0], [0, 0.25, 0.75], [0, 0.75, 0.25], [0.25, 0, 0.75], [0.75, 0, 0.25], [1 / 3, 1 / 3, 1 / 3], [0.6, 0.2, 0.2], [0.2, 0.6, 0.2], [0.2, 0.2, 0.6]];
function splitOnGrid(t: Pick<Terrain, 'step' | 'size'>, triangle: Point[], emit: (a: Point, b: Point, c: Point) => void) {
  const half = (t.size - 1) / 2;
  const grid = triangle.map((p): Point => [p[0] / t.step + half, p[1] / t.step + half]);
  const back = (p: Point): Point => [(p[0] - half) * t.step, (p[1] - half) * t.step];
  const fan = (shape: Point[]) => {
    for (let k = 2; k < shape.length; k++) {
      const [a, b, c] = [shape[0], shape[k - 1], shape[k]];
      if (Math.abs((b[0] - a[0]) * (c[1] - a[1]) - (c[0] - a[0]) * (b[1] - a[1])) > 1e-7) emit(back(a), back(b), back(c));
    }
  };
  const span = (shape: Point[], axis: 0 | 1): [number, number] => {
    const all = shape.map((p) => p[axis]);
    return [Math.floor(Math.min(...all) + 1e-9), Math.ceil(Math.max(...all) - 1e-9)];
  };
  const [j0, j1] = span(grid, 1);
  for (let j = j0; j < j1; j++) {
    const row = j1 - j0 === 1 ? grid : cut(cut(grid, (p) => p[1] - j), (p) => j + 1 - p[1]);
    if (row.length < 3) continue;
    const [i0, i1] = span(row, 0);
    for (let i = i0; i < i1; i++) {
      const cell = i1 - i0 === 1 ? row : cut(cut(row, (p) => p[0] - i), (p) => i + 1 - p[0]);
      if (cell.length < 3) continue;
      const lower: Side = (p) => p[0] - i - (p[1] - j);
      fan(cut(cell, lower));
      fan(cut(cell, (p) => -lower(p)));
    }
  }
}
