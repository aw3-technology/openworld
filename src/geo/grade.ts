import { groundAt } from './terrain.ts';
import type { Features, RoadKind, Terrain } from './types.ts';

/**
 * Roads cut into the hills. The survey only knows the lie of the land, so a road drawn straight
 * on it leans over sideways. Here each road is made level from side to side and smooth along its
 * length, and the ground banks up or falls away on either side of it.
 */
export interface Grade {
  /** How many times each square of the terrain is halved to follow the shape, from 0 to 2. */
  fine: Uint8Array;
  /** Heights in metres four to a side of each square, and points along each side of that grid. Only as many as `fine` asks for are used. */
  heights: Float32Array;
  size: number;
}
const STEP = 2.5;
/** Pavement on each side that stays level with the road, and who wins where two are close. */
const SHAPE: Partial<Record<RoadKind, [verge: number, rank: number]>> = { major: [3.8, 4], street: [3.8, 3], service: [0.8, 1.5] };
/** How far the drawn ground may stray from the true shape, in metres. */
const CLOSE = 0.16;

const ROUND = Array.from({ length: 8 }, (_, k): [number, number] => [Math.cos((k * Math.PI) / 4), Math.sin((k * Math.PI) / 4)]);
/** The height a road would like at a spot: the land around it, evened out. Roads that meet agree, because it only depends on where they are. */
function evened(t: Terrain, e: number, n: number): number {
  let near = 0;
  let far = 0;
  for (let k = 0; k < 8; k++) {
    const [c, s] = ROUND[k];
    near += groundAt(t, e + c * 7, n + s * 7);
    far += groundAt(t, e + c * 14, n + s * 14);
  }
  return groundAt(t, e, n) * 0.2 + (near / 8) * 0.45 + (far / 8) * 0.35;
}

/**
 * Where streets run close together at different heights, each drags the other's ground its way and both
 * end up leaning. This goes over the ones that still do, levelling only their own width, and leaves the
 * drop to the strip between them.
 */
function* settle(level: Float32Array, known: Float32Array, size: number, half: number, f: Pick<Features, 'roads'>): Generator<void> {
  const read = (e: number, n: number): number | null => {
    const [u, v] = [(e + half) / STEP, (n + half) / STEP];
    const [i, j] = [Math.floor(u), Math.floor(v)];
    if (i < 0 || j < 0 || i > size - 2 || j > size - 2) return null;
    const k = j * size + i;
    if (!known[k] || !known[k + 1] || !known[k + size] || !known[k + size + 1]) return null;
    const [x, y] = [u - i, v - j];
    return (level[k] * (1 - x) + level[k + 1] * x) * (1 - y) + (level[k + size] * (1 - x) + level[k + size + 1] * x) * y;
  };
  let steps: { at: [number, number]; along: [number, number]; wide: number; long: number }[] = [];
  for (const r of f.roads) {
    if (r.kind !== 'major' && r.kind !== 'street') continue;
    for (let i = 1; i < r.points.length; i++) {
      const [a, b] = [r.points[i - 1], r.points[i]];
      const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
      if (len < 1) continue;
      const count = Math.ceil(len / 3);
      for (let k = 0; k < count; k++) {
        const t = (k + 0.5) / count;
        steps.push({ at: [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t], along: [(b[0] - a[0]) / len, (b[1] - a[1]) / len], wide: r.width / 2, long: len / count / 2 });
      }
    }
  }
  yield;
  for (let pass = 0; pass < 8 && steps.length; pass++) {
    const pull = new Map<number, [height: number, weight: number]>();
    const still: typeof steps = [];
    for (const s of steps) {
      const [de, dn] = s.along;
      const side = (d: number) => read(s.at[0] + dn * d, s.at[1] - de * d);
      const [l, m, r] = [side(-s.wide), side(0), side(s.wide)];
      if (l === null || m === null || r === null || Math.abs(l - r) < s.wide * 2 * 0.05) continue;
      still.push(s);
      const mean = (l + r + m * 2) / 4;
      // How it climbs along its length stays as it was.
      const [back, front] = [read(s.at[0] - de * 3, s.at[1] - dn * 3), read(s.at[0] + de * 3, s.at[1] + dn * 3)];
      const climb = back === null || front === null ? 0 : (front - back) / 6;
      const out = s.wide + STEP * 0.75;
      const reach = Math.hypot(out, s.long + STEP);
      for (let j = Math.max(0, Math.ceil((s.at[1] - reach + half) / STEP)); j <= Math.min(size - 1, (s.at[1] + reach + half) / STEP); j++) {
        for (let i = Math.max(0, Math.ceil((s.at[0] - reach + half) / STEP)); i <= Math.min(size - 1, (s.at[0] + reach + half) / STEP); i++) {
          const [e, n] = [i * STEP - half - s.at[0], j * STEP - half - s.at[1]];
          const [x, y] = [e * de + n * dn, e * dn - n * de];
          if (Math.abs(y) > out || Math.abs(x) > s.long + STEP) continue;
          const k = j * size + i;
          const w = 1 / (0.1 + (Math.abs(y) / Math.max(2, s.wide)) ** 4);
          const p = pull.get(k);
          if (p) [p[0], p[1]] = [p[0] + (mean + climb * x) * w, p[1] + w];
          else pull.set(k, [(mean + climb * x) * w, w]);
        }
      }
    }
    for (const [k, [h, w]] of pull) level[k] += (h / w - level[k]) * 0.8;
    steps = still;
    yield;
  }
}

const made = new WeakMap<Terrain, Terrain>();
/** The same land with its roads levelled. Stops for breath now and then. */
export function* grading(land: Terrain, f: Pick<Features, 'roads'>): Generator<void, Terrain> {
  const before = made.get(land);
  if (before) return before;
  const span = (land.size - 1) * land.step;
  const size = Math.floor(span / STEP) + 1;
  const half = ((size - 1) * STEP) / 2;
  const [sum, share, sway] = [new Float32Array(size * size), new Float32Array(size * size), new Uint8Array(size * size)];
  const raw: Terrain = { step: land.step, size: land.size, heights: land.heights };
  let work = 0;
  for (const r of f.roads) {
    const shape = SHAPE[r.kind];
    if (!shape) continue;
    const flat = r.width / 2 + shape[0];
    const mid = Math.max(2, r.width / 2);
    for (let i = 1; i < r.points.length; i++) {
      const [a, b] = [r.points[i - 1], r.points[i]];
      const long = Math.hypot(b[0] - a[0], b[1] - a[1]);
      if (long < 0.05) continue;
      const [de, dn] = [(b[0] - a[0]) / long, (b[1] - a[1]) / long];
      // The height along the middle, and how much the land leans across it.
      const n = Math.max(1, Math.ceil(long / 4));
      const heights: number[] = [];
      let lean = 0;
      for (let k = 0; k <= n; k++) {
        const [e, m] = [a[0] + de * long * (k / n), a[1] + dn * long * (k / n)];
        heights.push(evened(raw, e, m));
        lean = Math.max(lean, Math.abs(groundAt(raw, e + dn * flat, m - de * flat) - heights[k]), Math.abs(groundAt(raw, e - dn * flat, m + de * flat) - heights[k]));
      }
      const bank = Math.min(15, 3 + lean * 1.9);
      const out = flat + bank;
      const from = (v: number) => Math.max(0, Math.ceil((v - out + half) / STEP));
      const to = (v: number) => Math.min(size - 1, Math.floor((v + out + half) / STEP));
      const [i0, i1, j0, j1] = [from(Math.min(a[0], b[0])), to(Math.max(a[0], b[0])), from(Math.min(a[1], b[1])), to(Math.max(a[1], b[1]))];
      for (let j = j0; j <= j1; j++) for (let k = i0; k <= i1; k++) {
        const [e, m] = [k * STEP - half - a[0], j * STEP - half - a[1]];
        const along = Math.min(long, Math.max(0, e * de + m * dn));
        const away = Math.sqrt((e - de * along) ** 2 + (m - dn * along) ** 2);
        if (away >= out) continue;
        const x = Math.min(1, (out - away) / bank);
        const pull = x * x * (3 - 2 * x);
        const [strong, aside] = [pull * pull, (away / mid) ** 2];
        const at = j * size + k;
        const s = Math.min(n - 1, Math.floor((along / long) * n));
        const h = heights[s] + (heights[s + 1] - heights[s]) * ((along / long) * n - s);
        // Whoever's middle is closest has most say.
        const w = (strong * strong * shape[1]) / (1 + aside * aside) + 1e-6;
        sum[at] += h * w;
        share[at] += w;
        sway[at] = Math.max(sway[at], Math.round(pull * 255));
      }
      if ((work += (i1 - i0) * (j1 - j0) + 300) > 60_000) { work = 0; yield; }
    }
  }
  for (let i = 0; i < sum.length; i++) if (share[i]) sum[i] /= share[i];
  yield* settle(sum, share, size, half, f);
  // Untouched points next to a road take its height, so the levels blend cleanly up to the last step.
  for (let j = 1; j < size - 1; j++) for (let i = 1; i < size - 1; i++) {
    const k = j * size + i;
    if (share[k]) continue;
    let [h, c] = [0, 0];
    for (const o of [-1, 1, -size, size, -size - 1, -size + 1, size - 1, size + 1]) if (share[k + o]) { h += sum[k + o]; c++; }
    if (c) sum[k] = h / c;
  }
  yield;
  /** The true shape: the land, pulled towards the road by however near it is. How hard it was pulled goes in `pulled`. */
  let pulled = 0;
  const shape = (e: number, n: number): number => {
    pulled = 0;
    const natural = groundAt(raw, e, n);
    const u = e / STEP + (size - 1) / 2;
    const v = n / STEP + (size - 1) / 2;
    const i = Math.floor(u);
    const j = Math.floor(v);
    if (i < 0 || j < 0 || i > size - 2 || j > size - 2) return natural;
    const k = j * size + i;
    if (!(sway[k] | sway[k + 1] | sway[k + size] | sway[k + size + 1])) return natural;
    const fu = u - i;
    const fv = v - j;
    let pull = 0;
    let level = 0;
    let w = 0;
    for (let c = 0; c < 4; c++) {
      const q = k + (c & 1) + (c > 1 ? size : 0);
      const by = (c & 1 ? fu : 1 - fu) * (c > 1 ? fv : 1 - fv);
      pull += sway[q] * by;
      if (!sum[q]) continue;
      level += sum[q] * by;
      w += by;
    }
    if (!w) return natural;
    pulled = pull;
    return natural + ((level / w - natural) * pull) / 255;
  };
  const N = 4;
  const squares = land.size - 1;
  const wide = squares * N + 1;
  const fine = new Uint8Array(squares * squares);
  const heights = new Float32Array(wide * wide);
  const h = new Float32Array((N + 1) ** 2);
  for (let j = 0; j < squares; j++) {
    for (let i = 0; i < squares; i++) {
      const [e0, n0] = [(i - squares / 2) * land.step, (j - squares / 2) * land.step];
      let touched = false;
      for (let v = 0; v <= N; v++) for (let u = 0; u <= N; u++) {
        h[v * (N + 1) + u] = heights[(j * N + v) * wide + i * N + u] = shape(e0 + (u / N) * land.step, n0 + (v / N) * land.step);
        if (pulled) touched = true;
      }
      if (!touched) continue;
      const strays = (level: number) => {
        const s = N >> level;
        for (let v = 0; v <= N; v++) for (let u = 0; u <= N; u++) {
          const [cu, cv] = [Math.min(N - s, u - (u % s)), Math.min(N - s, v - (v % s))];
          const [fu, fv] = [(u - cu) / s, (v - cv) / s];
          const at = (x: number, y: number) => h[(cv + y * s) * (N + 1) + cu + x * s];
          const flat = fu > fv ? at(0, 0) + (at(1, 0) - at(0, 0)) * fu + (at(1, 1) - at(1, 0)) * fv : at(0, 0) + (at(1, 1) - at(0, 1)) * fu + (at(0, 1) - at(0, 0)) * fv;
          if (Math.abs(flat - h[v * (N + 1) + u]) > CLOSE) return true;
        }
        return false;
      };
      let level = 0;
      while (level < 2 && strays(level)) level++;
      fine[j * squares + i] = level;
    }
    if (j % 16 === 0) yield;
  }
  // Where a finely cut square meets a coarser one, the shared edge is as straight as the coarser one makes it, so no gaps open.
  const seam = (at: number, by: number, level: number) => {
    const [a, b] = [heights[at], heights[at + by * 4]];
    if (level === 0) for (let k = 1; k < 4; k++) heights[at + by * k] = a + ((b - a) * k) / 4;
    else if (level === 1) {
      const middle = heights[at + by * 2];
      heights[at + by] = (a + middle) / 2;
      heights[at + by * 3] = (middle + b) / 2;
    }
  };
  for (let j = 0; j <= squares; j++) for (let i = 0; i <= squares; i++) {
    const own = (x: number, y: number) => (x < 0 || y < 0 || x >= squares || y >= squares ? 2 : fine[y * squares + x]);
    const at = j * N * wide + i * N;
    if (i < squares) seam(at, 1, Math.min(own(i, j), own(i, j - 1)));
    if (j < squares) seam(at, wide, Math.min(own(i, j), own(i - 1, j)));
  }
  const out: Terrain = { ...raw, grade: { fine, heights, size: wide } };
  made.set(land, out);
  made.set(out, out);
  return out;
}
export function graded(land: Terrain, f: Pick<Features, 'roads'>): Terrain {
  const work = grading(land, f);
  for (;;) {
    const { done, value } = work.next();
    if (done) return value;
  }
}
