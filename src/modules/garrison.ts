import * as THREE from 'three';
import { STYLES, type Style } from '../geo/presidio.ts';
import type { Building, Point } from '../geo/types.ts';
import { piece } from '../scene/shapes.ts';
import { type Roof, roofOver } from '../scene/roof.ts';
import { type Front, frontsOn, inBlocks, onWall } from './fronts.ts';
import { box, type Geo, type Made, type Tools } from './landmarks.ts';
import type { Sight } from './sights.ts';
import { arch, chance, every, middle, pane } from './walls.ts';

/** What the Presidio's buildings wear: long white verandas, dormers, brick chimneys, porches and arcades. */
const PI = Math.PI;
const GATE: [number, number] = [37.8062, -122.4726];
const TRIM = '#f1eee5';
const BRICK = '#99573f';

/** A shed roof out from a wall at z = 0, from height y down to its edge `deep` metres away. */
const shed = (length: number, deep: number, y: number, drop: number, color: string): Geo[] => {
  const pitch = Math.atan2(drop, deep);
  return [piece(new THREE.BoxGeometry(length, 0.14, Math.hypot(deep, drop)).translate(0, 0, Math.hypot(deep, drop) / 2).rotateX(pitch).translate(0, y, 0), { color }), box(length, 0.22, 0.1, 0, y - drop - 0.06, deep, TRIM)];
};
/** Handrails between posts, with thin uprights. */
const rail = (from: number, to: number, y: number, z: number): Geo[] => {
  const w = to - from;
  return w < 0.5 ? [] : [box(w, 0.07, 0.07, (from + to) / 2, y + 0.92, z, TRIM), box(w, 0.06, 0.06, (from + to) / 2, y + 0.14, z, TRIM), ...every(w, 0.42, 0).map((x) => box(0.035, 0.78, 0.035, (from + to) / 2 + x, y + 0.53, z, TRIM))];
};
const steps = (w: number, high: number, z: number): Geo[] => {
  const n = Math.max(1, Math.round(high / 0.18));
  return Array.from({ length: n }, (_, k) => box(w, (high * (n - k)) / n, 0.3, 0, (high * (n - k)) / n / 2, z + 0.15 + k * 0.3, '#a9a59a'));
};
const door = (x: number, y: number, color: string): Geo[] => [box(1.5, 2.6, 0.12, x, y + 1.3, 0.06, TRIM), box(1.02, 2.15, 0.1, x, y + 1.08, 0.1, color), box(1.02, 0.3, 0.08, x, y + 2.36, 0.1, '#39454a', 0.7, '#d59a4e')];

/** A long porch the length of a barracks, with a stair in the middle. */
function veranda(length: number, y: number, deep: number, roof: string, storey = 3.1): Geo[] {
  const g: Geo[] = [box(length, 0.2, deep, 0, y - 0.1, deep / 2, '#8d8a82'), box(length, y, 0.1, 0, y / 2 - 0.1, deep - 0.05, '#6d5148'), ...shed(length + 0.5, deep + 0.35, y + storey + 0.75, 0.7, roof), box(length, 0.26, 0.2, 0, y + storey - 0.1, deep - 0.12, TRIM)];
  const posts = every(length, 3.3, 0.1);
  const all = [-length / 2 + 0.1, ...posts.map((x) => x), length / 2 - 0.1];
  for (const x of all) g.push(box(0.17, storey, 0.17, x, y + storey / 2, deep - 0.12, TRIM), box(0.3, 0.14, 0.3, x, y + storey - 0.24, deep - 0.12, TRIM));
  g.push(...rail(-length / 2, -1.6, y, deep - 0.12), ...rail(1.6, length / 2, y, deep - 0.12), ...steps(3, y, deep), ...door(0, y, '#5a3a2a'));
  return g;
}
/** A window in the roof with a little hipped roof of its own. `z` is how far in from the wall. */
function dormer(x: number, z: number, w: number, y: number, back: number, roof: string, seed: number): Geo[] {
  const h = 1.5;
  const cap = new THREE.ConeGeometry(1, 1, 4, 1).rotateY(PI / 4).scale((w + 0.7) * 0.71, 0.75, (back + 0.5) * 0.71);
  return [
    box(w, h, back, x, y + h / 2, z - back / 2, TRIM), box(w + 0.5, 0.12, back + 0.4, x, y + h + 0.04, z - back / 2, TRIM), piece(cap.translate(x, y + h + 0.47, z - back / 2), { color: roof }),
    ...(w > 2 ? [-w / 4, w / 4] : [0]).flatMap((d) => pane(w > 2 ? w * 0.36 : w * 0.6, 0.95, x + d, y + 0.34, z, TRIM, seed + d)),
  ];
}
const chimney = (x: number, y: number, z: number, h: number, w = 0.8, d = 0.6): Geo[] => [box(w, h, d, x, y + h / 2, z, BRICK), box(w + 0.16, 0.2, d + 0.16, x, y + h - 0.12, z, '#6a372d'), ...[-0.18, 0.18].map((s) => box(0.2, 0.3, 0.2, x + s, y + h + 0.12, z, '#a8674c'))];

interface Seat { roof: Roof; top: number }
function garrison({ features, site, stone }: Tools): Made {
  const pieces: { at: Point; geos: Geo[] }[] = [];
  const seats = new Map<Building, Seat | null>();
  const seat = (b: Building): Seat | null => {
    let s = seats.get(b);
    if (s === undefined) {
      const ground = b.ground ?? site.ground(...middle(b.rings[0]));
      const bottom = Math.min(ground, ...b.rings[0].map((p) => site.ground(...p))) - 0.3;
      const roof = roofOver(b, bottom, ground + b.height);
      seats.set(b, (s = roof && { roof, top: ground + b.height }));
    }
    return s;
  };
  const all: [number, number, number, number] = [-1200, -2100, 2250, 300];
  const is = (b: Building, ...styles: Style[]) => !!b.quarters && styles.includes(b.quarters);
  // Streets and lanes by the 40 m square they cross, so a porch never stands in one.
  const lanes = new Map<string, { a: Point; b: Point; half: number }[]>();
  const square = (e: number, n: number) => `${Math.floor(e / 40)},${Math.floor(n / 40)}`;
  for (const r of features.roads) {
    if (!['street', 'major', 'service'].includes(r.kind)) continue;
    for (const [i, b] of r.points.entries()) {
      if (!i) continue;
      const a = r.points[i - 1];
      const n = Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / 10) || 1;
      const lane = { a, b, half: r.width / 2 };
      const near = new Set<string>();
      for (let k = 0; k <= n; k++) for (const x of [-12, 0, 12]) for (const y of [-12, 0, 12]) near.add(square(a[0] + ((b[0] - a[0]) * k) / n + x, a[1] + ((b[1] - a[1]) * k) / n + y));
      for (const q of near) lanes.set(q, [...(lanes.get(q) ?? []), lane]);
    }
  }
  const inLane = (e: number, n: number) => (lanes.get(square(e, n)) ?? []).some(({ a, b, half }) => {
    const [dx, dy] = [b[0] - a[0], b[1] - a[1]];
    const t = Math.max(0, Math.min(1, ((e - a[0]) * dx + (n - a[1]) * dy) / (dx * dx + dy * dy || 1)));
    return Math.hypot(a[0] + dx * t - e, a[1] + dy * t - n) < half + 0.3;
  });
  /** Whether there's room in front of a wall for something `deep` metres out and `wide` metres along. */
  const room = (f: Pick<Front, 'at' | 'out' | 'length'>, deep: number, wide = f.length) => {
    const n = Math.max(2, Math.ceil(wide / 2));
    for (let i = 0; i <= n; i++) for (const off of [0.8, deep / 2 + 0.4, deep]) {
      const t = (i / n - 0.5) * wide;
      const [e, m] = [f.at[0] + f.out[0] * off - f.out[1] * t, f.at[1] + f.out[1] * off + f.out[0] * t];
      if (inLane(e, m) || site.pavement(e, m) || (Math.abs(t) < wide * 0.42 && site.built(e, m))) return false;
    }
    return true;
  };

  // Montgomery Street: a veranda along each barracks, and dormers all the way down the roof.
  for (const f of frontsOn(features, { 'Montgomery Street': 60 }, all, 9)) {
    const s = is(f.building, 'barracks') && seat(f.building);
    if (!s) continue;
    const up = site.ground(...f.at);
    const { roof } = STYLES.barracks;
    const eaves = s.roof.eaves - up;
    const g: Geo[] = [];
    if (room(f, 3.4)) g.push(...veranda(f.length - 0.2, 0.75, 2.5, roof));
    g.push(box(f.length + 0.4, 0.4, 0.5, 0, eaves - 0.3, 0.2, TRIM), ...every(f.length, 0.9, 0.2).map((x) => box(0.14, 0.24, 0.42, x, eaves - 0.58, 0.22, TRIM)));
    for (const x of every(f.length, 9, 0.5)) g.push(...dormer(x, -1.7, 3, eaves + 1.7 * s.roof.pitch - 0.3, 3.4, roof, f.seed + x));
    pieces.push({ at: f.at, geos: onWall(g, f, up) });
  }
  // Houses take one porch each, on the longest wall that looks at a street.
  const homes = new Map<Building, Front>();
  const reach = Object.fromEntries([...new Set(features.roads.map((r) => r.name).filter((n): n is string => !!n))].map((n) => [n, 34]));
  for (const f of frontsOn(features, reach, all, 4.5)) {
    if (!is(f.building, 'timber', 'georgian', 'villa', 'later', 'hall', 'sheds') || f.building.height < 4.5) continue;
    if ((homes.get(f.building)?.length ?? 0) < f.length) homes.set(f.building, f);
  }
  const DOORS = ['#2f4a3c', '#5a3a2a', '#26384e', '#6e2a26'];
  for (const [b, f] of homes) {
    const s = seat(b);
    const style = b.quarters!;
    const up = site.ground(f.at[0] + f.out[0], f.at[1] + f.out[1]);
    if (!s || Math.abs(up - site.ground(...f.at)) > 1.2 || !room(f, 3.6, style === 'timber' ? Math.min(f.length - 0.4, 15) : 3.6)) continue;
    const { roof } = STYLES[style];
    const eaves = s.roof.eaves - up;
    if (eaves < 3) continue;
    const g: Geo[] = [];
    const paint = DOORS[f.seed % 4];
    if (style === 'timber') {
      const w = Math.min(f.length - 0.4, 15);
      const storey = Math.min(2.7, eaves - 1.2);
      g.push(...veranda(w, 0.7, 2.3, roof, storey), ...every(w, 3.3, 0.1).flatMap((x) => [-1, 1].map((k) => piece(new THREE.BoxGeometry(0.08, 0.7, 0.08).rotateZ(k * 0.8).translate(x + k * 0.24, 0.7 + storey - 0.42, 2.18), { color: TRIM }))));
      if (eaves > 5.5) for (const x of f.length > 13 ? [-f.length / 4, f.length / 4] : [0]) g.push(...dormer(x, -1.1, 1.5, eaves + 1.1 * s.roof.pitch - 0.35, 2, roof, f.seed + x));
    } else if (style === 'georgian' || style === 'villa') {
      // A small white portico with a balcony over the door.
      g.push(box(3.2, 0.5, 2, 0, 0.25, 1, '#b9b4a8'), ...steps(2.2, 0.5, 2), ...door(0, 0.5, paint), box(3.4, 0.34, 2.1, 0, 3.35, 1.05, TRIM), ...[-1.4, 1.4].flatMap((x) => [piece(new THREE.CylinderGeometry(0.13, 0.16, 2.7, 10).translate(x, 1.85, 1.75), { color: TRIM })]), ...rail(-1.6, 1.6, 3.5, 1.95));
      if (style === 'georgian') for (const x of every(f.length, 2.6, 0.7)) g.push(box(1.35, 0.24, 0.1, x, eaves - 0.28, 0.06, TRIM));
      else g.push(...dormer(0, -1.4, 3.2, eaves + 1.4 * s.roof.pitch - 0.35, 2.8, roof, f.seed));
    } else if (style === 'later') g.push(box(2.2, 0.16, 1.4, 0, 2.75, 0.7, '#8f8672'), box(2, 0.16, 1.4, 0, 0.08, 0.7, '#a9a59a'), ...[-0.95, 0.95].map((x) => box(0.12, 2.6, 0.12, x, 1.4, 1.3, TRIM)), ...door(0, 0.14, paint));
    else {
      g.push(...door(0, 0.2, paint), box(1.9, 0.2, 1.1, 0, 0.1, 0.55, '#a9a59a'), ...shed(2.3, 1.3, 3.3, 0.45, roof));
      if (style === 'hall') for (const x of every(f.length, 4, 1.4)) if (Math.abs(x) > 1.8) g.push(box(1.5, 0.16, 0.3, x, 0.95, 0.1, TRIM));
    }
    pieces.push({ at: f.at, geos: onWall(g, f, up) });
  }
  // Chimneys, and the vents along the stables' ridges.
  for (const b of features.buildings) {
    if (!is(b, 'barracks', 'timber', 'georgian', 'villa', 'stables')) continue;
    const s = seat(b);
    const w = s?.roof.wings[0];
    if (!s || !w || b.height < 5) continue;
    const g: Geo[] = [];
    const [l, d] = w.half;
    const ridge = s.roof.eaves + d * s.roof.pitch;
    const base = site.ground(...w.at);
    const seed = chance(w.at[0]);
    if (b.quarters === 'stables') g.push(box(l * 1.7, 0.9, 1.6, 0, ridge - base + 0.2, 0, TRIM), ...[-1, 1].map((k) => piece(new THREE.BoxGeometry(l * 1.74, 0.1, 1.25).rotateX(k * 0.45).translate(0, ridge - base + 0.85, k * 0.52), { color: STYLES.stables.roof })), ...every(l * 1.7, 2.4, 0.4).flatMap((x) => [-0.82, 0.82].map((z) => box(1.5, 0.5, 0.04, x, ridge - base + 0.2, z, '#4a5458'))));
    else if (b.quarters === 'georgian') for (const x of [-l + 0.4, l - 0.4]) g.push(...chimney(x, 0, 0, ridge - base + 1.4, 0.8, 1.5));
    else if (l > 3) for (const x of l > 18 ? [-l * 0.55, 0, l * 0.55] : l > 7 ? [-l * 0.35, l * 0.35] : [l * (seed - 0.5)]) g.push(...chimney(x, ridge - base - 1.6, 0.5, 2.9));
    const turn = Math.atan2(w.along[1], w.along[0]);
    pieces.push({ at: w.at, geos: g.map((x) => x.rotateY(turn).translate(w.at[0], base, -w.at[1])) });
  }
  // Fort Winfield Scott: arcades looking in on the great oval, under curved Mission parapets.
  const oval: Point = [-175, -480];
  for (const b of features.buildings) {
    if (!is(b, 'mission') || b.height < 9) continue;
    const s = seat(b);
    const ring = b.rings[0];
    const best = ring.map((p, i) => ({ p, q: ring[(i + 1) % ring.length] })).map(({ p, q }) => {
      const at: Point = [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2];
      const length = Math.hypot(q[0] - p[0], q[1] - p[1]);
      let out: Point = [(q[1] - p[1]) / length, (p[0] - q[0]) / length];
      const to: Point = [oval[0] - at[0], oval[1] - at[1]];
      if (out[0] * to[0] + out[1] * to[1] < 0) out = [-out[0], -out[1]];
      return { building: b, at, out, length, seed: Math.round(at[0] * 7), street: '', far: Math.hypot(...to) };
    }).filter((e) => e.length > 14 && ((oval[0] - e.at[0]) * e.out[0] + (oval[1] - e.at[1]) * e.out[1]) / e.far > 0.6).sort((a, c) => a.far - c.far)[0];
    if (!s || !best || best.far > 330) continue;
    const up = site.ground(best.at[0] + best.out[0] * 2, best.at[1] + best.out[1] * 2);
    if (!room(best, 4)) continue;
    const { color, roof } = STYLES.mission;
    const g: Geo[] = [box(best.length, 0.3, 3.2, 0, 0.1, 1.6, '#a9a08e'), ...shed(best.length + 0.5, 3.6, 4.7, 0.9, roof)];
    const bays = every(best.length, 4, 0.2);
    const gap = bays.length > 1 ? bays[1] - bays[0] : 4;
    const front = new THREE.Shape([new THREE.Vector2(-best.length / 2, 0), new THREE.Vector2(best.length / 2, 0), new THREE.Vector2(best.length / 2, 3.85), new THREE.Vector2(-best.length / 2, 3.85)]);
    for (const x of bays) {
      const r = gap / 2 - 0.42;
      const hole = new THREE.Path();
      hole.moveTo(x - r, 0.25).lineTo(x + r, 0.25).lineTo(x + r, 1.6).absellipse(x, 1.6, r, 1.75, 0, PI, false).lineTo(x - r, 0.25);
      front.holes.push(hole);
    }
    g.push(piece(new THREE.ExtrudeGeometry(front, { depth: 0.4, bevelEnabled: false, curveSegments: 8 }).translate(0, 0, 2.8), { color }), ...arch(1.7, 2.8, 0, 0.25, 0.06, '#4a2d1e', TRIM, '#d8a050'));
    const eaves = s.roof.eaves - up;
    const crown = new THREE.Shape();
    crown.moveTo(-4, 0).lineTo(4, 0).lineTo(4, 1.1).quadraticCurveTo(3.6, 2, 2.6, 2).quadraticCurveTo(2.2, 3.5, 0, 3.6).quadraticCurveTo(-2.2, 3.5, -2.6, 2).quadraticCurveTo(-3.6, 2, -4, 1.1).lineTo(-4, 0);
    g.push(piece(new THREE.ExtrudeGeometry(crown, { depth: 0.45, bevelEnabled: false, curveSegments: 8 }).translate(0, eaves - 0.4, 0.1), { color }), piece(new THREE.CylinderGeometry(0.55, 0.55, 0.08, 20).rotateX(PI / 2).translate(0, eaves + 1.4, 0.58), { color: '#4a4238' }));
    pieces.push({ at: best.at, geos: onWall(g, best, up) });
  }
  return { object: inBlocks(pieces, stone) };
}

export const GARRISON: Sight[] = [{ city: 'San Francisco', from: GATE, at: [900, -800], size: 1240, make: garrison }];
