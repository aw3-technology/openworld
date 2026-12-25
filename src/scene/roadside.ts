import * as THREE from 'three';
import type { Point } from '../geo/types.ts';
import { hash } from '../sim/movers.ts';
import type { Kerb } from './kerb.ts';
import { paint } from './shapes.ts';
import type { Solids } from './solids.ts';

const STEP = 3;
type Look = 'median' | 'rail' | 'wall' | 'fence';
interface Post {
  p: Point;
  n: Point;
  ground: number;
  /** For walls, how high the bank behind stands, and how far back it meets the hill. */
  top: number;
}
/** One length of something, from post to post. */
interface Run { look: Look; posts: Post[]; seed: number }

const BEHIND = 3.4;
const CONCRETE = ['#a8a39a', '#b4ada0', '#99958d'];
const BANK = '#4d5636';

/**
 * What stands beside a road where the ground drops, climbs or meets traffic coming the other way:
 * barriers down the middle of a freeway, guard rails, retaining walls and railings.
 */
export function roadside(kerbs: Kerb[], solids: Solids, onStreet: (p: Point, slack: number) => boolean, afoot: (p: Point, slack: number) => boolean = () => false): { shapes: THREE.BufferGeometry[]; lines: number[][] } {
  const runs: Run[] = [];
  const taken = new Set<string>();
  for (const [i, k] of kerbs.entries()) {
    const deep = k.deep ?? 3;
    const len = Math.hypot(k.b[0] - k.a[0], k.b[1] - k.a[1]);
    if (len < STEP) continue;
    const steps = Math.max(1, Math.round(len / STEP));
    const at = (t: number, off: number): Point => [k.a[0] + (k.b[0] - k.a[0]) * t + k.n[0] * off, k.a[1] + (k.b[1] - k.a[1]) * t + k.n[1] * off];
    let run: Run | null = null;
    const end = () => {
      if (run && run.posts.length > 2) runs.push(run);
      run = null;
    };
    for (let s = 0; s <= steps; s++) {
      const t = s / steps;
      const h = (off: number) => solids.ground(...at(t, off));
      const base = h(deep);
      let look: Look | null = null;
      let off = deep + 0.18;
      let top = 0;
      const clear = (from: number, to: number) => {
        for (let o = from; o <= to; o += 0.8) if (onStreet(at(t, o), 0.2) || afoot(at(t, o), 1.7) || !solids.canStand(...at(t, o))) return false;
        return true;
      };
      if (k.fast) {
        // Another carriageway just across means there's a barrier in between.
        let across = 0;
        for (let o = 0.8; o < 9 && !across; o += 0.4) if (onStreet(at(t, o), 0)) across = o;
        if (across) {
          off = Math.max(0.35, across / 2);
          const spot = at(t, off).map((v) => Math.round(v / 2.4)).join();
          if (across > 1.1 && !taken.has(spot)) look = 'median';
          taken.add(spot);
        } else if (base - h(deep + 5) > 1.1) [look, off] = ['rail', 0.3];
        if (look && afoot(at(t, off), 1.7)) look = null;
      } else if (clear(deep + 0.4, deep + BEHIND)) {
        const rise = h(deep + BEHIND) - base;
        // Once begun, they carry on through shallower stretches instead of stopping and starting.
        const on = (run as Run | null)?.look;
        if (rise > (on === 'wall' ? 0.5 : 1.05)) [look, top] = ['wall', h(deep + BEHIND)];
        else if (rise < (on === 'fence' ? -0.8 : -1.5)) look = 'fence';
      }
      const now = run as Run | null;
      if (!look || (now && now.look !== look)) end();
      if (!look) continue;
      run ??= { look, posts: [], seed: i };
      const p = at(t, off);
      (run as Run).posts.push({ p, n: k.n, ground: solids.ground(...p), top });
    }
    end();
  }
  const shapes: THREE.BufferGeometry[] = [];
  const lines: number[][] = [];
  for (const r of chained(runs)) {
    even(r);
    shapes.push(...build(r));
    const first = r.posts[0];
    let from = first.p;
    r.posts.forEach(({ p }, i) => {
      if (i && (i % 3 === 0 || i === r.posts.length - 1)) {
        lines.push([...from, ...p]);
        from = p;
      }
    });
  }
  return { shapes, lines };
}

/** Joins runs that carry on from one another, so a barrier follows a bend in one piece. */
export function chained(runs: Run[]): Run[] {
  const left = new Set(runs);
  const out: Run[] = [];
  const near = (a: Post, b: Post) => Math.hypot(a.p[0] - b.p[0], a.p[1] - b.p[1]) < 4.5 && a.n[0] * b.n[0] + a.n[1] * b.n[1] > 0.7;
  const cells = new Map<string, Run[]>();
  const cell = (p: Point, i = 0, j = 0) => `${Math.floor(p[0] / 5) + i},${Math.floor(p[1] / 5) + j}`;
  for (const r of runs) for (const end of [r.posts[0], r.posts.at(-1)!]) cells.set(cell(end.p), [...(cells.get(cell(end.p)) ?? []), r]);
  const about = (p: Post) => [-1, 0, 1].flatMap((i) => [-1, 0, 1].flatMap((j) => cells.get(cell(p.p, i, j)) ?? []));
  for (const r of runs) {
    if (!left.delete(r)) continue;
    let posts = r.posts;
    for (let more = true; more;) {
      more = false;
      for (const o of about(posts.at(-1)!)) {
        if (o.look !== r.look || !left.has(o) || !near(posts.at(-1)!, o.posts[0])) continue;
        posts = [...posts, ...o.posts];
        more = left.delete(o);
        break;
      }
      for (const o of about(posts[0])) {
        if (o.look !== r.look || !left.has(o) || !near(o.posts.at(-1)!, posts[0])) continue;
        posts = [...o.posts, ...posts];
        more = left.delete(o);
        break;
      }
    }
    out.push({ ...r, posts: posts.filter((p, i) => !i || Math.hypot(p.p[0] - posts[i - 1].p[0], p.p[1] - posts[i - 1].p[1]) > 0.6) });
  }
  return out.filter((r) => r.posts.length > 2);
}
/** Takes the wobbles out of a line, keeping its ends where they are. */
function even(r: Run) {
  const reach = r.look === 'median' ? 4 : 1;
  const { posts } = r;
  r.posts = posts.map((post, i) => {
    const k = Math.min(reach, i, posts.length - 1 - i);
    if (!k) return post;
    const near = posts.slice(i - k, i + k + 1);
    const mean = (of: (p: Post) => number) => near.reduce((s, p) => s + of(p), 0) / near.length;
    const n: Point = [mean((p) => p.n[0]), mean((p) => p.n[1])];
    const l = Math.hypot(...n) || 1;
    return { p: [mean((p) => p.p[0]), mean((p) => p.p[1])], n: [n[0] / l, n[1] / l], ground: mean((p) => p.ground), top: mean((p) => p.top) };
  });
}

/** Carries an outline along a line of posts. Each point is how far out and how far up. */
function carry(posts: Post[], outline: (i: number) => Point[], color: string, shade = 1): THREE.BufferGeometry {
  const pos: number[] = [];
  const spot = (i: number, [out, up]: Point) => {
    const { p, n, ground } = posts[i];
    return [p[0] + n[0] * out, ground + up, -(p[1] + n[1] * out)];
  };
  const quad = (a: number[], b: number[], c: number[], d: number[]) => pos.push(...a, ...b, ...c, ...a, ...c, ...d);
  for (let i = 1; i < posts.length; i++) {
    const [u, v] = [outline(i - 1), outline(i)];
    for (let k = 1; k < u.length; k++) quad(spot(i - 1, u[k - 1]), spot(i, v[k - 1]), spot(i, v[k]), spot(i - 1, u[k]));
  }
  // The two ends.
  for (const i of [0, posts.length - 1]) {
    const o = outline(i);
    for (let k = 2; k < o.length; k++) pos.push(...spot(i, o[0]), ...spot(i, o[k - 1]), ...spot(i, o[k]));
  }
  const g = new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.computeVertexNormals();
  return paint(g, color, shade);
}
function stake({ p, ground }: Post, wide: number, from: number, to: number, color: string): THREE.BufferGeometry {
  const g = new THREE.BoxGeometry(wide, to - from, wide).toNonIndexed().translate(p[0], ground + (from + to) / 2, -p[1]);
  g.deleteAttribute('uv');
  return paint(g, color);
}

function build({ look, posts, seed }: Run): THREE.BufferGeometry[] {
  if (look === 'median') return [carry(posts, () => [[-0.31, -0.6], [-0.31, 0.32], [-0.17, 0.55], [-0.1, 1.05], [0.1, 1.05], [0.17, 0.55], [0.31, 0.32], [0.31, -0.6]], '#b3afa6')];
  if (look === 'rail') {
    const beam = (y: number, out: number): Point[] => [[out, y - 0.16], [out - 0.05, y - 0.09], [out, y], [out - 0.05, y + 0.09], [out, y + 0.16], [out + 0.03, y + 0.16], [out + 0.03, y - 0.16]];
    return [carry(posts, () => beam(0.85, -0.1), '#a9adb0'), ...posts.map((p) => stake(p, 0.13, -0.3, 0.98, '#6d5c49'))];
  }
  if (look === 'fence') {
    const pipe = (y: number): Point[] => [[-0.025, y - 0.025], [-0.025, y + 0.025], [0.025, y + 0.025], [0.025, y - 0.025], [-0.025, y - 0.025]];
    return [...[1.3, 0.85, 0.5].map((y) => carry(posts, () => pipe(y), '#3c4344')), ...posts.map((p) => stake(p, 0.06, -0.4, 1.32, '#3c4344'))];
  }
  // A wall steps with the hill behind it, evened out so its top runs smoothly.
  const heights = posts.map((_, i) => {
    const near = posts.slice(Math.max(0, i - 2), i + 3);
    const rise = near.reduce((s, q) => s + q.top - q.ground, 0) / near.length;
    return Math.max(0.7, Math.min(3.4, rise * 0.92 + 0.15));
  });
  const color = CONCRETE[Math.floor(hash(seed * 1.3) * CONCRETE.length)];
  return [
    carry(posts, (i) => [[0, -0.5], [0.05, heights[i]], [0.4, heights[i]], [0.4, -0.5]], color, 0.92),
    carry(posts, (i) => [[-0.07, heights[i] - 0.02], [-0.07, heights[i] + 0.12], [0.46, heights[i] + 0.12], [0.46, heights[i] - 0.02]], color, 1.1),
    // Earth filled in behind, back to the slope.
    carry(posts, (i) => [[0.4, heights[i] - 0.05], [BEHIND + 0.5, Math.max(heights[i] - 0.1, posts[i].top - posts[i].ground + 0.05)]], BANK),
  ];
}
