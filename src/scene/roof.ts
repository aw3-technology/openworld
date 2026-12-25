import { contains, signedArea } from '../geo/geometry.ts';
import { STYLES } from '../geo/presidio.ts';
import type { Building, Point } from '../geo/types.ts';

/** One wing of a building under its own ridge: its middle, the way it runs, and half its length and width. */
export interface Wing { at: Point; along: Point; half: Point }
type Box = [x0: number, y0: number, x1: number, y1: number];

/** Cuts an outline with square corners into the fewest long rectangles that cover it. Null when it isn't that shape. */
export function wings(ring: Point[]): Wing[] | null {
  const edges = ring.map((p, i) => ({ p, q: ring[(i + 1) % ring.length] })).map(({ p, q }) => ({ len: Math.hypot(q[0] - p[0], q[1] - p[1]), dx: q[0] - p[0], dy: q[1] - p[1] }));
  const long = edges.reduce((a, b) => (b.len > a.len ? b : a));
  if (long.len < 2) return null;
  const [c, s] = [long.dx / long.len, long.dy / long.len];
  // Round and many-sided buildings have few walls that run along or across the rest.
  const square = edges.filter((e) => Math.min(Math.abs(e.dx * c + e.dy * s), Math.abs(e.dy * c - e.dx * s)) < e.len * 0.13).reduce((sum, e) => sum + e.len, 0);
  if (square < edges.reduce((sum, e) => sum + e.len, 0) * 0.72) return null;
  const flat = ring.map(([x, y]): Point => [x * c + y * s, y * c - x * s]);
  const lines = (k: 0 | 1, slack: number) => {
    const out: number[] = [];
    for (const v of flat.map((p) => p[k]).sort((a, b) => a - b)) if (!out.length || v - out.at(-1)! > slack) out.push(v);
    return out;
  };
  let slack = 1;
  let [xs, ys] = [lines(0, slack), lines(1, slack)];
  while (xs.length * ys.length > 200) [xs, ys] = [lines(0, (slack *= 1.6)), lines(1, slack)];
  const full = ys.slice(1).map((y1, j) => xs.slice(1).map((x1, i) => contains(flat, (xs[i] + x1) / 2, (ys[j] + y1) / 2)));
  const size = ([x0, y0, x1, y1]: Box) => (xs[x1] - xs[x0]) * (ys[y1] - ys[y0]);
  const all: Box[] = [];
  for (let y0 = 0; y0 < full.length; y0++) for (let x0 = 0; x0 < xs.length - 1; x0++) {
    let reach = xs.length - 1;
    for (let y1 = y0; y1 < full.length && full[y1][x0]; y1++) {
      let x1 = x0;
      while (x1 < reach && full[y1][x1]) x1++;
      reach = x1;
      all.push([x0, y0, x1, y1 + 1]);
    }
  }
  const area = Math.abs(signedArea(ring));
  const cells = full.flatMap((row, y) => row.flatMap((on, x) => (on ? [size([x, y, x + 1, y + 1])] : []))).reduce((a, b) => a + b, 0);
  if (Math.abs(cells / area - 1) > 0.22) return null;
  const covered = new Set<number>();
  const fresh = ([x0, y0, x1, y1]: Box) => {
    let sum = 0;
    for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) if (!covered.has(y * 100 + x)) sum += size([x, y, x + 1, y + 1]);
    return sum;
  };
  const out: Wing[] = [];
  for (let n = 0; n < 9; n++) {
    let [best, gain]: [Box | null, number] = [null, 5];
    for (const b of all) {
      if (Math.min(xs[b[2]] - xs[b[0]], ys[b[3]] - ys[b[1]]) < 2) continue;
      // Between two that cover as much, the longer one makes the better ridge.
      const worth = fresh(b) + size(b) * 0.001;
      if (worth > gain) [best, gain] = [b, worth];
    }
    if (!best) break;
    for (let y = best[1]; y < best[3]; y++) for (let x = best[0]; x < best[2]; x++) covered.add(y * 100 + x);
    const [x, y, w, d] = [(xs[best[0]] + xs[best[2]]) / 2, (ys[best[1]] + ys[best[3]]) / 2, (xs[best[2]] - xs[best[0]]) / 2, (ys[best[3]] - ys[best[1]]) / 2];
    out.push({ at: [x * c - y * s, x * s + y * c], along: w >= d ? [c, s] : [-s, c], half: w >= d ? [w, d] : [d, w] });
  }
  return out.length ? out : null;
}

export interface Roof { wings: Wing[]; eaves: number; pitch: number }
/** The roof over one of the Presidio's buildings, which fits inside the height on record. Null for flat ones. */
export function roofOver(b: Building, bottom: number, top: number): Roof | null {
  if (!b.quarters || b.spire || b.rings.length > 1) return null;
  const list = wings(b.rings[0]);
  if (!list) return null;
  const wide = Math.max(...list.map((w) => w.half[1]));
  // Very wide halls have low roofs, or they'd be all roof.
  const rise = Math.min(wide * STYLES[b.quarters].pitch, (top - bottom) * 0.42, 6);
  return { wings: list, eaves: top - rise, pitch: rise / wide };
}

type Corner = [x: number, y: number, z: number];
export interface Slopes { roof: Corner[]; ends: Corner[]; under: Corner[] }
/** The faces of a roof as triangles in the world: its slopes, the walls that close its ends, and what shows from below. */
export function slopes({ wings: list, eaves, pitch }: Roof, gabled: boolean, over = 0.55): Slopes {
  const out: Slopes = { roof: [], ends: [], under: [] };
  for (const { at, along: [c, s], half: [l, d] } of list) {
    const put = (x: number, y: number, z: number): Corner => [at[0] + x * c - z * s, y, -(at[1] + x * s + z * c)];
    const tri = (to: Corner[], p: Corner, q: Corner, r: Corner) => to.push(p, q, r);
    const quad = (to: Corner[], p: Corner, q: Corner, r: Corner, t: Corner) => { tri(to, p, q, r); tri(to, p, r, t); };
    const [L, D] = [l + over, d + over];
    const [low, high] = [eaves - over * pitch, eaves + d * pitch];
    const ridge = gabled ? L : Math.max(0, l - d);
    const thick = 0.2;
    // Seen from above, each face goes round anticlockwise.
    const [sw, se, ne, nw] = [put(-L, low, -D), put(L, low, -D), put(L, low, D), put(-L, low, D)];
    const [west, east] = [put(-ridge, high, 0), put(ridge, high, 0)];
    quad(out.roof, sw, se, east, west);
    quad(out.roof, ne, nw, west, east);
    if (gabled) {
      // The slopes' own edge, then the wall under it.
      for (const e of [-1, 1]) {
        const x = e * L;
        const edge = (z: number, y: number, z2: number, y2: number) => { const [p, q, r, t] = [put(x, y, z), put(x, y2, z2), put(x, y2 - thick, z2), put(x, y - thick, z)]; if (e > 0) quad(out.under, p, t, r, q); else quad(out.under, p, q, r, t); };
        edge(-D, low, 0, high);
        edge(0, high, D, low);
        const [p, q, r] = [put(e * l, eaves - 0.05, -d), put(e * l, eaves - 0.05, d), put(e * l, high - 0.05, 0)];
        if (e > 0) tri(out.ends, p, q, r); else tri(out.ends, q, p, r);
      }
      quad(out.under, put(-L, low - thick, -D), put(-L, high - thick, 0), put(L, high - thick, 0), put(L, low - thick, -D));
      quad(out.under, put(-L, low - thick, D), put(L, low - thick, D), put(L, high - thick, 0), put(-L, high - thick, 0));
    } else {
      tri(out.roof, se, ne, east);
      tri(out.roof, nw, sw, west);
      quad(out.under, put(-L, low - thick, -D), put(-L, low - thick, D), put(L, low - thick, D), put(L, low - thick, -D));
    }
    // A white board along the eaves.
    const round: Point[] = [[-L, -D], [L, -D], [L, D], [-L, D]];
    round.forEach(([x, z], i) => {
      if (gabled && i % 2) return;
      const [x2, z2] = round[(i + 1) % 4];
      quad(out.under, put(x, low - thick, z), put(x2, low - thick, z2), put(x2, low, z2), put(x, low, z));
    });
  }
  return out;
}
