import { lanesFor } from '../geo/street.ts';
import type { Point, Road } from '../geo/types.ts';
import { steepness } from './finding.ts';

/** How you're getting there. Cars keep to streets and one-way signs; people on foot can cut through parks. */
export type By = 'walk' | 'bike' | 'drive';
interface Link {
  from: number;
  to: number;
  long: number;
  kind: Road['kind'];
  name: string;
  /** Against a one-way street. */
  against: boolean;
  /** Metres to the right of the middle that its outside lane runs. */
  side: number;
}
export interface Way {
  line: Point[];
  /** The street under each stretch of the line, one fewer than its points. */
  names: string[];
  /** How far right of the line your lane is, for each stretch. */
  sides: number[];
  /** False when no street goes there and the line is only a direction. */
  found: boolean;
}
/** What a metre costs. Nothing is forbidden outright except footpaths by car, so there's nearly always a way. */
const COST: Record<By, Partial<Record<Road['kind'], number>>> = {
  walk: { major: 1.15, street: 1, service: 1.05, path: 0.95 },
  bike: { major: 1.25, street: 1, service: 1.2, path: 1.15 },
  drive: { major: 0.72, street: 1, service: 2.4 },
};
/** What going the wrong way up a one-way street is worth avoiding. */
const AGAINST: Record<By, number> = { walk: 1, bike: 2.5, drive: 14 };
/** Metres you'd rather drive than turn round in the road. */
const AROUND = 280;
const CELL = 60;

/** The street network, for finding the way from one place to another. */
export class Streets {
  nodes: Point[] = [];
  private links: Link[] = [];
  private out: number[][] = [];
  private grid = new Map<string, number[]>();
  /** Which links belong to the one big network, for each way of travelling. The rest are dead ends that go nowhere. */
  private main = new Map<By, Set<number>>();
  /** What each link's slope costs, once it's been measured. Both ways cost the same. */
  private hills = new Map<number, number>();

  /** `snap` joins ends that are within that many metres, for maps put together from pieces. */
  constructor(roads: Road[], snap = 0) {
    const ids = new Map<string, number>();
    const near = new Map<string, number[]>();
    const node = (p: Point) => {
      const key = p.join();
      let i = ids.get(key);
      if (i !== undefined) return i;
      if (snap) {
        const [x, y] = [Math.floor(p[0] / snap), Math.floor(p[1] / snap)];
        for (let a = x - 1; a <= x + 1; a++) for (let b = y - 1; b <= y + 1; b++) for (const k of near.get(`${a},${b}`) ?? []) {
          if (Math.hypot(this.nodes[k][0] - p[0], this.nodes[k][1] - p[1]) <= snap) return ids.set(key, k), k;
        }
        i = this.nodes.length;
        near.set(`${x},${y}`, [...(near.get(`${x},${y}`) ?? []), i]);
      }
      i = this.nodes.push(p) - 1;
      ids.set(key, i);
      this.out.push([]);
      return i;
    };
    for (const r of roads) {
      if (!COST.walk[r.kind]) continue;
      for (let i = 1; i < r.points.length; i++) {
        const [a, b] = [node(r.points[i - 1]), node(r.points[i])];
        const long = Math.hypot(this.nodes[a][0] - this.nodes[b][0], this.nodes[a][1] - this.nodes[b][1]);
        if (a === b) continue;
        const k = this.links.length;
        const one = { long, kind: r.kind, name: r.name ?? '' };
        // A link and its way back sit side by side, so k ^ 1 is the other one.
        this.links.push({ ...one, from: a, to: b, against: false, side: lanesFor(r, 1).at(-1) ?? 0 }, { ...one, from: b, to: a, against: !!r.oneway, side: lanesFor(r, -1).at(-1) ?? 0 });
        this.out[a].push(k);
        this.out[b].push(k + 1);
        const [p, q] = [this.nodes[a], this.nodes[b]];
        const seen = new Set<string>();
        const steps = Math.ceil(long / (CELL / 3)) || 1;
        for (let s = 0; s <= steps; s++) seen.add(`${Math.floor((p[0] + ((q[0] - p[0]) * s) / steps) / CELL)},${Math.floor((p[1] + ((q[1] - p[1]) * s) / steps) / CELL)}`);
        for (const c of seen) this.grid.set(c, [...(this.grid.get(c) ?? []), k]);
      }
    }
  }

  /** Links on the biggest connected network, so nobody is sent off from a path that joins nothing. */
  private network(by: By): Set<number> {
    let main = this.main.get(by);
    if (main) return main;
    main = new Set();
    const seen = new Uint8Array(this.nodes.length);
    for (let s = 0; s < seen.length; s++) {
      if (seen[s]) continue;
      seen[s] = 1;
      const [stack, found] = [[s], new Set<number>()];
      while (stack.length) for (const k of this.out[stack.pop()!]) {
        if (!COST[by][this.links[k].kind]) continue;
        found.add(k);
        const { to } = this.links[k];
        if (!seen[to]) seen[to] = 1, stack.push(to);
      }
      if (found.size > main.size) main = found;
    }
    this.main.set(by, main);
    return main;
  }

  /** The closest spot on a street you can use, and which link it's on. */
  private snap(p: Point, by: By): { link: number; t: number; at: Point; away: number } | null {
    const main = this.network(by);
    let best: { link: number; t: number; at: Point; away: number } | null = null;
    const [x, y] = [Math.floor(p[0] / CELL), Math.floor(p[1] / CELL)];
    for (let ring = 0; ring < 40; ring++) {
      if (best && best.away < (ring - 1) * CELL) break;
      for (let i = x - ring; i <= x + ring; i++) for (let j = y - ring; j <= y + ring; j++) {
        if (Math.max(Math.abs(i - x), Math.abs(j - y)) !== ring) continue;
        for (const k of this.grid.get(`${i},${j}`) ?? []) {
          if (!main.has(k)) continue;
          const [a, b] = [this.nodes[this.links[k].from], this.nodes[this.links[k].to]];
          const [de, dn] = [b[0] - a[0], b[1] - a[1]];
          const t = Math.min(1, Math.max(0, ((p[0] - a[0]) * de + (p[1] - a[1]) * dn) / (de * de + dn * dn || 1)));
          const at: Point = [a[0] + de * t, a[1] + dn * t];
          const away = Math.hypot(at[0] - p[0], at[1] - p[1]);
          if (!best || away < best.away) best = { link: k, t, at, away };
        }
      }
    }
    return best;
  }

  /** Where a car would stand on the street nearest to you, on the right-hand side and pointing the way traffic goes. */
  lane(p: Point, heading: number): { at: Point; heading: number; away: number } | null {
    const s = this.snap(p, 'drive');
    if (!s) return null;
    const [there, back] = [this.links[s.link], this.links[s.link ^ 1]];
    const point = (l: Link) => Math.atan2(this.nodes[l.to][0] - this.nodes[l.from][0], this.nodes[l.to][1] - this.nodes[l.from][1]);
    const used = there.against || (!back.against && Math.cos(point(there) - heading) < 0) ? back : there;
    const [way, side] = [point(used), used.side];
    return { at: [s.at[0] + Math.cos(way) * side, s.at[1] - Math.sin(way) * side], heading: way, away: s.away };
  }

  nearest(p: Point): number {
    const s = this.snap(p, 'walk');
    return s ? (s.t < 0.5 ? this.links[s.link].from : this.links[s.link].to) : -1;
  }

  /** A good way from a to b, as a line on the map. Falls back to a straight one. */
  route(a: Point, b: Point, by: By = 'walk'): Point[] {
    return this.way(a, b, by).line;
  }

  /**
   * The same with street names. `heading`, in radians clockwise from north, keeps you from being sent back the way you came.
   * Give it the `ground` to go round steep hills instead of over them.
   */
  way(a: Point, b: Point, by: By = 'drive', heading?: number, ground?: (e: number, n: number) => number): Way {
    const straight: Way = { line: [a, b], names: [''], sides: [0], found: false };
    const [s, e] = [this.snap(a, by), this.snap(b, by)];
    if (!s || !e) return straight;
    // On two networks that don't meet, or nowhere near a street at all.
    if (s.away > 1200 || e.away > 1200) return straight;
    const price = (k: number) => {
      const l = this.links[k];
      let hill = 1;
      if (ground) {
        hill = this.hills.get(k >> 1) ?? steepness(this.nodes[l.from], this.nodes[l.to], ground);
        this.hills.set(k >> 1, hill);
      }
      return (COST[by][l.kind] ?? Infinity) * (l.against ? AGAINST[by] : 1) * hill;
    };
    const least = Math.min(...Object.values(COST[by]));
    const guess = (i: number) => Math.hypot(this.nodes[i][0] - e.at[0], this.nodes[i][1] - e.at[1]) * least;
    // Costs belong to links, not corners, so that turns can cost something too.
    const cost = new Map<number, number>();
    const back = new Map<number, number>();
    const heap: [number, number][] = [];
    const push = (v: [number, number]) => {
      let i = heap.push(v) - 1;
      while (i && heap[(i - 1) >> 1][0] > heap[i][0]) {
        const up = (i - 1) >> 1;
        [heap[i], heap[up], i] = [heap[up], heap[i], up];
      }
    };
    const pop = () => {
      const top = heap[0];
      const last = heap.pop()!;
      if (heap.length) {
        heap[0] = last;
        for (let i = 0; ; ) {
          let k = 2 * i + 1;
          if (k + 1 < heap.length && heap[k + 1][0] < heap[k][0]) k++;
          if (k >= heap.length || heap[k][0] >= heap[i][0]) break;
          [heap[i], heap[k], i] = [heap[k], heap[i], k];
        }
      }
      return top[1];
    };
    const END = -1;
    const goal = (k: number) => (k === e.link ? e.t : k === (e.link ^ 1) ? 1 - e.t : -1);
    const offer = (k: number, c: number, from: number | null) => {
      if (c >= (cost.get(k) ?? Infinity)) return;
      cost.set(k, c);
      if (from !== null) back.set(k, from);
      push([c + (k === END ? 0 : guess(this.links[k].to)), k]);
    };
    for (const k of [s.link, s.link ^ 1]) {
      const l = this.links[k];
      const t = k === s.link ? s.t : 1 - s.t;
      const [p, q] = [this.nodes[l.from], this.nodes[l.to]];
      const way = Math.atan2(q[0] - p[0], q[1] - p[1]);
      const turned = heading === undefined || by === 'walk' ? 0 : (1 - Math.cos(way - heading)) / 2;
      const base = turned * turned * AROUND;
      const g = goal(k);
      if (g >= t) offer(END, base + (g - t) * l.long * price(k), k);
      // Costs are to the far end of each link.
      offer(k, base + (1 - t) * l.long * price(k), null);
    }
    const first = new Set([s.link, s.link ^ 1]);
    const done = new Set<number>();
    while (heap.length) {
      const at = pop();
      if (at === END) break;
      if (done.has(at)) continue;
      done.add(at);
      const l = this.links[at];
      const [p, q] = [this.nodes[l.from], this.nodes[l.to]];
      for (const k of this.out[l.to]) {
        const next = this.links[k];
        if (!COST[by][next.kind]) continue;
        let turn = 0;
        if (k === (at ^ 1)) turn = by === 'walk' ? 0 : AROUND;
        else if (by !== 'walk') {
          const r = this.nodes[next.to];
          const [ax, ay, bx, by2] = [q[0] - p[0], q[1] - p[1], r[0] - q[0], r[1] - q[1]];
          // Up to 24 metres' worth for a sharp turn.
          turn = 12 * (1 - (ax * bx + ay * by2) / (l.long * next.long || 1));
        }
        const c = cost.get(at)! + turn;
        const g = goal(k);
        if (g >= 0) offer(END, c + g * next.long * price(k), at);
        if (!first.has(k)) offer(k, c + next.long * price(k), at);
      }
    }
    if (!cost.has(END)) return straight;
    const chain: number[] = [];
    for (let k = back.get(END); k !== undefined; k = back.get(k)) chain.push(k);
    chain.reverse();
    const line: Point[] = [a];
    const names: string[] = [];
    const sides: number[] = [];
    const add = (p: Point, name: string, side: number) => {
      const was = line.at(-1)!;
      if (Math.hypot(was[0] - p[0], was[1] - p[1]) < 0.3) return;
      line.push(p);
      names.push(name);
      sides.push(side);
    };
    add(s.at, '', 0);
    const tail = chain.at(-1)!;
    // Did the trip end on the link it began on, or on one after the last?
    const whole = chain.length === 1 && goal(tail) >= (tail === s.link ? s.t : 1 - s.t);
    for (const k of whole ? [] : chain) add(this.nodes[this.links[k].to], this.links[k].name, this.links[k].side);
    // The last stretch runs whichever way it was reached.
    const from = line.at(-1)!;
    const l = this.links[e.link];
    const [p, q] = [this.nodes[l.from], this.nodes[l.to]];
    const ahead = (q[0] - p[0]) * (e.at[0] - from[0]) + (q[1] - p[1]) * (e.at[1] - from[1]) >= 0;
    add(e.at, l.name, this.links[ahead ? e.link : e.link ^ 1].side);
    add(b, '', 0);
    if (line.length < 2) return straight;
    return { line, names, sides, found: true };
  }
}

export const lengthOf = (l: Point[]) => l.reduce((s, p, i) => (i ? s + Math.hypot(p[0] - l[i - 1][0], p[1] - l[i - 1][1]) : 0), 0);
