import type { Point, Ring } from './types.ts';

export const EARTH_AREA_KM2 = 510_065_623;
const RAD = Math.PI / 180;

/** Metres per degree of latitude and longitude, on the ellipsoid GPS uses (WGS 84). */
function metresPerDegree(lat: number): [north: number, east: number] {
  const a = 6378137;
  const e2 = 0.00669437999014;
  const w = Math.sqrt(1 - e2 * Math.sin(lat * RAD) ** 2);
  return [((a * (1 - e2)) / w ** 3) * RAD, (a / w) * Math.cos(lat * RAD) * RAD];
}

/** Flat local coordinates. Within a metre at the edge of the largest place. */
export function toLocal(center: [number, number], lat: number, lon: number): Point {
  const [north, east] = metresPerDegree(center[0]);
  return [(lon - center[1]) * east, (lat - center[0]) * north];
}

/** The reverse of toLocal. */
export function toLatLon(center: [number, number], [e, n]: Point): [lat: number, lon: number] {
  const [north, east] = metresPerDegree(center[0]);
  return [center[0] + n / north, center[1] + e / east];
}

export function signedArea(ring: Ring): number {
  let sum = 0;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    sum += ring[j][0] * ring[i][1] - ring[i][0] * ring[j][1];
  }
  return sum / 2;
}

export function contains(ring: Ring, x: number, y: number): boolean {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, yi] = ring[i];
    const [xj, yj] = ring[j];
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

/** Answers whether points are inside any of some rings. Quick to ask many times over. */
export class Inside {
  /** Rings with an edge in each square. Anywhere else, one answer does for the whole square. */
  private edges = new Map<number, Ring[]>();
  private whole = new Map<number, boolean>();
  /** For each ring, the edges that pass through each row, as x, y, x, y. Only those can tell inside from outside. */
  private rows: Map<number, number[]>[];
  private size: number;

  constructor(rings: Ring[], size = 24) {
    this.size = size;
    this.rows = rings.map((ring) => {
      const rows = new Map<number, number[]>();
      for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
        const [a, b] = [ring[i], ring[j]];
        for (let row = Math.floor(Math.min(a[1], b[1]) / size); row <= Math.floor(Math.max(a[1], b[1]) / size); row++) {
          const list = rows.get(row);
          if (list) list.push(a[0], a[1], b[0], b[1]);
          else rows.set(row, [a[0], a[1], b[0], b[1]]);
        }
      }
      return rows;
    });
    for (const ring of rings) {
      ring.forEach((a, i) => {
        const b = ring[(i + 1) % ring.length];
        const steps = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / (size * 0.5)));
        for (let k = 0; k <= steps; k++) {
          const [x, y] = [Math.floor((a[0] + ((b[0] - a[0]) * k) / steps) / size), Math.floor((a[1] + ((b[1] - a[1]) * k) / steps) / size)];
          // Its neighbours too, in case the line clips a corner between steps.
          for (let dx = -1; dx <= 1; dx++) for (let dy = -1; dy <= 1; dy++) {
            const key = this.key(x + dx, y + dy);
            const list = this.edges.get(key);
            if (!list) this.edges.set(key, [ring]);
            else if (list.at(-1) !== ring) list.push(ring);
          }
        }
      });
    }
  }
  private key(x: number, y: number) {
    return (x + 4096) * 8192 + y + 4096;
  }
  private inside(x: number, y: number): boolean {
    const row = Math.floor(y / this.size);
    for (const rows of this.rows) {
      const e = rows.get(row);
      if (!e) continue;
      let inside = false;
      for (let i = 0; i < e.length; i += 4) {
        if (e[i + 1] > y !== e[i + 3] > y && x < ((e[i + 2] - e[i]) * (y - e[i + 1])) / (e[i + 3] - e[i + 1]) + e[i]) inside = !inside;
      }
      if (inside) return true;
    }
    return false;
  }
  has(x: number, y: number): boolean {
    const key = this.key(Math.floor(x / this.size), Math.floor(y / this.size));
    if (this.edges.has(key)) return this.inside(x, y);
    let all = this.whole.get(key);
    if (all === undefined) this.whole.set(key, (all = this.inside(x, y)));
    return all;
  }
}

/** Adds to the list kept under a key, starting one if there isn't any. */
export function gather<K, V>(lists: Map<K, V[]>, key: K, item: V) {
  const list = lists.get(key);
  if (list) list.push(item);
  else lists.set(key, [item]);
}

/** One number for a square of the map, which looks up far faster than text. */
export const square = (x: number, y: number) => (Math.floor(x) + 32768) * 65536 + Math.floor(y) + 32768;

export function circle(radius: number, steps = 96): Ring {
  return Array.from({ length: steps }, (_, i): Point => {
    const a = (i / steps) * Math.PI * 2;
    return [Math.cos(a) * radius, Math.sin(a) * radius];
  });
}

const same = (a: Point, b: Point) => Math.hypot(a[0] - b[0], a[1] - b[1]) < 0.05;

/** Joins ways end to end, keeping their direction. */
export function joinWays(ways: Point[][], allowReverse = false): Point[][] {
  const pool = ways.filter((w) => w.length > 1).map((w) => [...w]);
  const out: Point[][] = [];
  while (pool.length) {
    let line = pool.pop()!;
    for (let grew = true; grew && !same(line[0], line.at(-1)!); ) {
      grew = false;
      for (let i = 0; i < pool.length; i++) {
        let w = pool[i];
        if (allowReverse && (same(w.at(-1)!, line.at(-1)!) || same(w[0], line[0]))) w = [...w].reverse();
        if (same(line.at(-1)!, w[0])) line = [...line, ...w.slice(1)];
        else if (same(w.at(-1)!, line[0])) line = [...w, ...line.slice(1)];
        else continue;
        pool.splice(i, 1);
        grew = true;
        break;
      }
    }
    out.push(line);
  }
  return out;
}

/** The pieces of a line that fall inside a circle around the origin. */
export function clipLine(line: Point[], radius: number): Point[][] {
  const out: Point[][] = [];
  let run: Point[] = [];
  const flush = () => {
    if (run.length > 1) out.push(run);
    run = [];
  };
  for (let i = 1; i < line.length; i++) {
    const [ax, ay] = line[i - 1];
    const dx = line[i][0] - ax;
    const dy = line[i][1] - ay;
    const a = dx * dx + dy * dy;
    if (a === 0) continue;
    const b = 2 * (ax * dx + ay * dy);
    const d = b * b - 4 * a * (ax * ax + ay * ay - radius * radius);
    if (d <= 0) {
      flush();
      continue;
    }
    const t0 = Math.max(0, (-b - Math.sqrt(d)) / (2 * a));
    const t1 = Math.min(1, (-b + Math.sqrt(d)) / (2 * a));
    if (t0 >= t1) {
      flush();
      continue;
    }
    if (t0 > 0) flush();
    if (!run.length) run.push([ax + dx * t0, ay + dy * t0]);
    run.push([ax + dx * t1, ay + dy * t1]);
    if (t1 < 1) flush();
  }
  flush();
  return out;
}

/**
 * Turns coastlines into land. OpenStreetMap draws coastlines with land on the
 * left, so land is traced by following each coast to where it leaves the circle,
 * then going counterclockwise round the edge to where the next coast enters.
 */
export function landFromCoast(coast: Point[][], radius: number): Ring[] {
  const land: Ring[] = [];
  const chains: Point[][] = [];
  for (const line of joinWays(coast)) {
    const pieces = clipLine(line, radius);
    const closed = same(line[0], line.at(-1)!);
    if (closed && pieces.length === 1 && same(pieces[0][0], pieces[0].at(-1)!)) {
      land.push(pieces[0].slice(0, -1));
    } else if (closed && pieces.length > 1 && same(pieces[0][0], pieces.at(-1)!.at(-1)!)) {
      const last = pieces.pop()!;
      chains.push([...last, ...pieces.shift()!.slice(1)], ...pieces);
    } else {
      chains.push(...pieces);
    }
  }
  if (!chains.length) return land.length ? land : [circle(radius)];

  const TAU = Math.PI * 2;
  const angle = (p: Point) => Math.atan2(p[1], p[0]);
  const gap = (from: number, to: number) => (((to - from) % TAU) + TAU) % TAU;
  const unused = new Set(chains);
  while (unused.size) {
    const first = unused.values().next().value!;
    const ring: Ring = [];
    let chain = first;
    for (;;) {
      unused.delete(chain);
      ring.push(...chain);
      const from = angle(chain.at(-1)!);
      let next = first;
      let best = gap(from, angle(first[0]));
      for (const c of unused) {
        const g = gap(from, angle(c[0]));
        if (g < best) [best, next] = [g, c];
      }
      for (let a = 0.06; a < best; a += 0.06) {
        ring.push([Math.cos(from + a) * radius, Math.sin(from + a) * radius]);
      }
      if (next === first) break;
      chain = next;
    }
    land.push(ring);
  }
  return land;
}

/** Something low in the way, such as a wall or a table: a line with a thickness. */
export interface Block { a: Point; b: Point; r: number }
/** How far a point is from the edge of something in the way. Less than nothing is inside it. */
export function away({ a, b, r }: Block, e: number, n: number): number {
  const [dx, dy] = [b[0] - a[0], b[1] - a[1]];
  const t = Math.max(0, Math.min(1, ((e - a[0]) * dx + (n - a[1]) * dy) / (dx * dx + dy * dy || 1)));
  return Math.hypot(e - a[0] - dx * t, n - a[1] - dy * t) - r;
}
