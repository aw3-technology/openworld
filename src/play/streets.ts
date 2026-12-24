import type { Point, Road } from '../geo/types.ts';

/** The street network, for finding the way from one place to another. */
export class Streets {
  nodes: Point[] = [];
  private links: { to: number; cost: number }[][] = [];
  private grid = new Map<string, number[]>();

  constructor(roads: Road[]) {
    const ids = new Map<string, number>();
    const node = (p: Point) => {
      const key = p.join();
      let i = ids.get(key);
      if (i === undefined) {
        ids.set(key, (i = this.nodes.push(p) - 1));
        this.links.push([]);
        const cell = `${Math.floor(p[0] / 60)},${Math.floor(p[1] / 60)}`;
        this.grid.set(cell, [...(this.grid.get(cell) ?? []), i]);
      }
      return i;
    };
    const COST: Partial<Record<Road['kind'], number>> = { major: 0.85, street: 1, service: 2.2, path: 3 };
    for (const r of roads) {
      const cost = COST[r.kind];
      if (!cost) continue;
      for (let i = 1; i < r.points.length; i++) {
        const [a, b] = [node(r.points[i - 1]), node(r.points[i])];
        const len = Math.hypot(r.points[i][0] - r.points[i - 1][0], r.points[i][1] - r.points[i - 1][1]);
        this.links[a].push({ to: b, cost: len * cost });
        this.links[b].push({ to: a, cost: len * cost * (r.oneway ? 3 : 1) });
      }
    }
  }

  nearest(p: Point): number {
    let best = -1;
    let least = Infinity;
    const [x, y] = [Math.floor(p[0] / 60), Math.floor(p[1] / 60)];
    for (let ring = 0; ring < 12 && best < 0; ring++) {
      for (let i = x - ring - 1; i <= x + ring + 1; i++) {
        for (let j = y - ring - 1; j <= y + ring + 1; j++) {
          for (const k of this.grid.get(`${i},${j}`) ?? []) {
            const d = Math.hypot(this.nodes[k][0] - p[0], this.nodes[k][1] - p[1]);
            if (d < least) [best, least] = [k, d];
          }
        }
      }
    }
    return best;
  }

  /** A good way from a to b, as a line on the map. Falls back to a straight one. */
  route(a: Point, b: Point): Point[] {
    const [from, to] = [this.nearest(a), this.nearest(b)];
    if (from < 0 || to < 0) return [a, b];
    const guess = (i: number) => Math.hypot(this.nodes[i][0] - this.nodes[to][0], this.nodes[i][1] - this.nodes[to][1]) * 0.85;
    const cost = new Map([[from, 0]]);
    const back = new Map<number, number>();
    const heap: [number, number][] = [[guess(from), from]];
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
    const done = new Set<number>();
    while (heap.length) {
      const at = pop();
      if (at === to) break;
      if (done.has(at)) continue;
      done.add(at);
      for (const l of this.links[at]) {
        const c = cost.get(at)! + l.cost;
        if (c >= (cost.get(l.to) ?? Infinity)) continue;
        cost.set(l.to, c);
        back.set(l.to, at);
        push([c + guess(l.to), l.to]);
      }
    }
    if (!back.has(to) && from !== to) return [a, b];
    const line: Point[] = [b];
    for (let i: number | undefined = to; i !== undefined; i = back.get(i)) line.push(this.nodes[i]);
    return [...line, a].reverse();
  }
}

export const lengthOf = (l: Point[]) => l.reduce((s, p, i) => (i ? s + Math.hypot(p[0] - l[i - 1][0], p[1] - l[i - 1][1]) : 0), 0);
