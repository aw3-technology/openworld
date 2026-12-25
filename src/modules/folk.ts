import * as THREE from 'three';
import type { Details, Features, Point, Shop } from '../geo/types.ts';
import { merge, moverMaterial, piece } from '../scene/shapes.ts';
import { hash } from '../sim/movers.ts';
import { taken } from '../play/spots.ts';
import { farFigure, figureGeometry, seated } from './figures.ts';
import type { Layer, Moment, Site } from './layer.ts';
import { ROLES, type Role } from './roles.ts';
import { Scatter, type Spot } from './scatter.ts';

export interface Someone {
  role: Role;
  seed: number;
  at: Point;
  /** Where they work, when it has a name. */
  place?: string;
}
interface Stand extends Someone {
  turn: number;
  sit: boolean;
  /** Height of their floor, where it isn't the ground. */
  up?: number;
}

const box = (w: number, h: number, d: number, x: number, y: number, z: number, color: string, shine = 0.1) => piece(new THREE.BoxGeometry(w, h, d).translate(x, y, z), { color, shine });
const tube = (r: number, h: number, x: number, y: number, z: number, color: string, r2 = r) => piece(new THREE.CylinderGeometry(r2, r, h, 10).translate(x, y, z), { color, shine: 0.2 });

/** A café table with two chairs facing each other along x. */
export function cafeTable(): THREE.BufferGeometry {
  const chair = (s: number) => [box(0.42, 0.04, 0.42, s * 0.72, 0.46, 0, '#7a5a3c'), box(0.04, 0.44, 0.42, s * 0.92, 0.7, 0, '#7a5a3c'), ...[-1, 1].flatMap((a) => [-1, 1].map((b) => tube(0.014, 0.46, s * 0.72 + a * 0.18, 0.23, b * 0.18, '#26282b')))];
  return merge([tube(0.36, 0.035, 0, 0.74, 0, '#e9e4da'), tube(0.03, 0.72, 0, 0.37, 0, '#26282b'), tube(0.22, 0.03, 0, 0.015, 0, '#26282b'), ...chair(1), ...chair(-1), ...[-1, 1].flatMap((s) => [tube(0.11, 0.015, s * 0.19, 0.765, 0, '#fbfaf7'), tube(0.035, 0.09, s * 0.12, 0.8, 0.15, '#fbfaf7', 0.042)])]);
}
export const parasol = (color: string, coat = false) => merge([tube(0.025, 2.4, 0, 1.2, 0, '#c9c1b3'), piece(new THREE.ConeGeometry(1.45, 0.42, 8).translate(0, 2.45, 0), { color, coat })]);
export const cone = () => merge([box(0.36, 0.03, 0.36, 0, 0.015, 0, '#1d1e20'), piece(new THREE.CylinderGeometry(0.03, 0.14, 0.68, 12).translate(0, 0.37, 0), { color: '#f0561d', shine: 0.3 }), piece(new THREE.CylinderGeometry(0.075, 0.102, 0.15, 12).translate(0, 0.42, 0), { color: '#f7f7f4', shine: 0.7 })]);
/** The hole, its barrier and a pile of what came out of it. */
const roadworks = () => merge([box(3.2, 0.03, 1.5, 0, 0.0, 0, '#1b1a19'), ...[-1, 1].flatMap((s) => [box(3.6, 0.2, 0.04, 0, 0.92, s * 1.05, '#f0561d', 0.4), box(3.6, 0.2, 0.04, 0, 0.55, s * 1.05, '#f7f7f4', 0.4), box(0.06, 1.05, 0.4, -1.7, 0.52, s * 1.05, '#d9d9d5'), box(0.06, 1.05, 0.4, 1.7, 0.52, s * 1.05, '#d9d9d5')]), piece(new THREE.SphereGeometry(0.7, 9, 6).scale(1.2, 0.55, 0.9).translate(-2.7, 0.05, 0), { color: '#4b4139' }), box(1.3, 0.9, 0.8, 2.9, 0.55, 0, '#e5b52c', 0.5), box(0.4, 0.3, 0.5, 2.9, 1.1, 0, '#2a2c2f')]);
export const stall = (color: string, coat = false) => {
  const goods = ['#d8452e', '#f0a02a', '#6fa53a', '#8e4a8a', '#e6d24a', '#c9772f'];
  return merge([...[-1, 1].flatMap((a) => [-1, 1].map((b) => tube(0.025, 2.35, a * 1.4, 1.17, b * 1.1, '#e3e3df'))), piece(new THREE.ConeGeometry(2.15, 0.7, 4).rotateY(Math.PI / 4).scale(1, 1, 0.8).translate(0, 2.65, 0), { color, coat }), box(2.7, 0.06, 0.95, 0, 0.8, 0.55, '#8a6a45'), box(2.7, 0.78, 0.03, 0, 0.4, 1.02, color),
    ...goods.flatMap((c, i) => Array.from({ length: 7 }, (_, k) => piece(new THREE.IcosahedronGeometry(0.075, 1).translate(-1.12 + i * 0.45 + (hash(k + i) - 0.5) * 0.28, 0.9 + hash(k * 3) * 0.05, 0.55 + (hash(k * 5 + i) - 0.5) * 0.6), { color: c, shine: 0.3 })))]);
};
const guitar = () => merge([piece(new THREE.CylinderGeometry(0.2, 0.2, 0.09, 14).rotateX(Math.PI / 2).translate(0.02, 0, 0), { color: '#b8773a', shine: 0.6 }), piece(new THREE.CylinderGeometry(0.15, 0.15, 0.09, 14).rotateX(Math.PI / 2).translate(0.24, 0.02, 0), { color: '#b8773a', shine: 0.6 }), box(0.6, 0.05, 0.03, 0.62, 0.04, 0.02, '#3a2416'), piece(new THREE.CylinderGeometry(0.05, 0.05, 0.01, 12).rotateX(Math.PI / 2).translate(0.1, 0, 0.05), { color: '#17100b' })]);

/** Places San Franciscans really do line up for. */
export const FAMOUS = /^(tartine bakery|bi-rite creamery|swan oyster depot|arsicault bakery|golden boy pizza|mama's on washington square|good mong kok bakery|la taqueria|saigon sandwich|salt & straw|devil's teeth baking company|house of prime rib)/i;
const EATS = /^(restaurant|cafe|bar|pub|fast_food|ice_cream)$/;
export const isFood = (s: Shop) => EATS.test(s.kind) || /^(bakery|coffee|deli|pastry|tea)$/.test(s.sells ?? '');

/** People at work and at rest, each standing somewhere that makes sense. */
export class Folk implements Layer {
  object = new THREE.Group();
  private pools: Scatter[] = [];
  private crowd: Stand[] = [];
  /** Where the tables on the pavement are. */
  tables: Point[] = [];
  private market: THREE.Group | null = null;
  private grid = new Map<string, Stand[]>();

  constructor(f: Features, details: Details, kerbs: Float32Array, site: Site, clear: (e: number, n: number) => boolean, few: boolean, diners: { role: string; at: Point; turn: number; up: number; place: string }[] = []) {
    const props = new Map<string, Spot[]>();
    const put = (what: string, e: number, n: number, turn: number) => {
      if (!props.has(what)) props.set(what, []);
      props.get(what)!.push({ east: e, north: n, up: site.floor(e, n), turn });
    };
    const stand = (role: string, e: number, n: number, turn: number, sit = false, place?: string) => this.crowd.push({ role: ROLES[role], seed: this.crowd.length * 3.1 + 7, at: [e, n], turn, sit, place });

    for (const d of diners) this.crowd.push({ ...d, role: ROLES[d.role], seed: this.crowd.length * 3.1 + 7, sit: true });
    // Tables outside places that really serve food, wherever there's pavement for them.
    details.shops.forEach((s, i) => {
      const a = Math.PI / 2 - (s.turn * Math.PI) / 180;
      const at = (out: number, along: number): Point => [s.at[0] + Math.cos(a) * out - Math.sin(a) * along, s.at[1] + Math.sin(a) * out + Math.cos(a) * along];
      // Where there's always a line, it needs the room.
      if (isFood(s) && !FAMOUS.test(s.name) && hash(i * 1.7) < 0.42) {
        const tables = s.width > 6 ? [-1.9, 1.9] : [1.5];
        for (const along of tables) {
          const p = at(1.15, along);
          if (!clear(...p) || !site.pavement(...p)) continue;
          put('table', p[0], p[1], a + Math.PI / 2);
          this.tables.push(p);
          if (hash(i * 3 + along) < 0.5) put(hash(i) < 0.5 ? 'red' : 'green', p[0], p[1], 0);
          for (const side of [-1, 1]) {
            if (hash(i * 5 + along + side * 2) > 0.7) continue;
            const q: Point = [p[0] - Math.sin(a) * 0.72 * side, p[1] + Math.cos(a) * 0.72 * side];
            stand(hash(i * 7 + side) < 0.5 ? 'diner' : 'guest', q[0], q[1], a + (side > 0 ? -Math.PI / 2 : Math.PI / 2), true, s.name);
          }
        }
        if (hash(i * 9.1) < 0.4) {
          const p = at(0.9, 0);
          if (clear(...p)) stand(hash(i) < 0.3 ? 'chef' : 'waiter', p[0], p[1], a, false, s.name);
        }
      }
    });

    // Crews digging up the kerbside, as there always are.
    for (let i = 0; i < kerbs.length; i += 7) {
      if (hash(i * 0.37) > 0.013) continue;
      const [ax, ay, bx, by, nx, ny] = kerbs.subarray(i, i + 6);
      if (Math.hypot(bx - ax, by - ay) < 14) continue;
      const [mx, my] = [(ax + bx) / 2 - nx * 1.5, (ay + by) / 2 - ny * 1.5];
      const turn = Math.atan2(by - ay, bx - ax);
      const [c, s] = [Math.cos(turn), Math.sin(turn)];
      put('works', mx, my, turn);
      for (const k of [-6, -4.6, 4.8, 6.2]) put('cone', mx + c * k - nx * 0.7, my + s * k - ny * 0.7, 0);
      stand('worker', mx + c * 1.2 + nx * 2.2, my + s * 1.2 + ny * 2.2, turn - Math.PI / 2);
      stand(hash(i) < 0.5 ? 'worker' : 'builder', mx - c * 3.6, my - s * 3.6, turn);
    }
    // Officers at busy corners, crews outside their own stations, medics outside hospitals.
    (details.props.signal ?? []).forEach(([e, n, t], i) => {
      if (hash(i * 2.9) < 0.045) stand('officer', e + 0.8, n + 0.8, (t * Math.PI) / 180);
    });
    for (const b of f.buildings) {
      const kind = /fire station/i.test(b.name ?? '') ? 'firefighter' : /police/i.test(b.name ?? '') ? 'officer' : /hospital|medical cent/i.test(b.name ?? '') ? 'medic' : null;
      if (!kind) continue;
      // The first open spots just outside its walls.
      let made = 0;
      for (const [i, p] of b.rings[0].entries()) {
        const q = b.rings[0][(i + 1) % b.rings[0].length];
        const long = Math.hypot(q[0] - p[0], q[1] - p[1]);
        if (long < 5) continue;
        for (const side of [1, -1]) {
          const e = (p[0] + q[0]) / 2 + (side * (q[1] - p[1]) * 1.6) / long;
          const n = (p[1] + q[1]) / 2 - (side * (q[0] - p[0]) * 1.6) / long;
          if (made < 3 && clear(e, n)) {
            stand(kind, e, n, Math.atan2(-side * (q[0] - p[0]), side * (q[1] - p[1])), false, b.name);
            made++;
          }
        }
      }
    }
    // Buskers and neighbours in the squares; someone on many of the benches.
    f.areas.filter((a) => a.kind !== 'water').forEach((a, i) => {
      const e = a.ring.reduce((s, p) => s + p[0], 0) / a.ring.length;
      const n = a.ring.reduce((s, p) => s + p[1], 0) / a.ring.length;
      if (!clear(e, n) || hash(i * 4.7) > 0.3) return;
      const turn = hash(i) * 6.28;
      const who = ['musician', 'elder', 'guest', 'courier'][Math.floor(hash(i * 1.3) * 4)];
      stand(who, e, n, turn);
      if (who === 'musician') props.set('guitar', [...(props.get('guitar') ?? []), { east: e + Math.cos(turn) * 0.24, north: n + Math.sin(turn) * 0.24, up: site.floor(e, n) + 1.08, turn: turn - Math.PI / 2 }]);
    });
    (details.props.bench ?? []).forEach(([e, n, t], i) => {
      if (taken(i)) stand(['elder', 'guest', 'office', 'diner'][i % 4], e, n, Math.PI / 2 - (t * Math.PI) / 180, true);
    });
    // Skippers along the waterfront, by the ferry landings.
    for (const r of details.routes) if (r.kind === 'ferry') for (const p of r.stops) {
      for (let k = 0; k < 40; k++) {
        const q: Point = [p[0] + Math.cos(k * 2.4) * k * 0.8, p[1] + Math.sin(k * 2.4) * k * 0.8];
        if (!clear(...q) || this.crowd.some((c) => c.role.id === 'skipper' && Math.hypot(c.at[0] - q[0], c.at[1] - q[1]) < 60)) continue;
        stand('skipper', q[0], q[1], k);
        break;
      }
    }

    // The Ferry Plaza farmers market really runs on Tuesday, Thursday and Saturday, 10 or 8 till 2.
    const ferry = f.buildings.find((b) => /^(san francisco )?ferry building/i.test(b.name ?? ''));
    if (ferry) {
      this.market = new THREE.Group();
      const [mx, my] = [ferry.rings[0].reduce((s, p) => s + p[0], 0) / ferry.rings[0].length, ferry.rings[0].reduce((s, p) => s + p[1], 0) / ferry.rings[0].length];
      const long = ferry.rings[0].map((p, i, r) => ({ p, q: r[(i + 1) % r.length] })).sort((a, b) => Math.hypot(b.q[0] - b.p[0], b.q[1] - b.p[1]) - Math.hypot(a.q[0] - a.p[0], a.q[1] - a.p[1]))[0];
      const turn = Math.atan2(long.q[1] - long.p[1], long.q[0] - long.p[0]);
      const spots: Spot[][] = [[], [], []];
      for (let k = -9; k <= 9; k++) {
        for (const out of [30, 37, -30, -37]) {
          const [e, n] = [mx + Math.cos(turn) * k * 5 - Math.sin(turn) * out, my + Math.sin(turn) * k * 5 + Math.cos(turn) * out];
          if (clear(e, n) && clear(e + 2, n) && clear(e, n + 2) && spots.flat().length < 26) spots[Math.abs(k) % 3].push({ east: e, north: n, up: site.floor(e, n), turn: turn + (Math.abs(out) > 33 ? Math.PI : 0) });
        }
      }
      ['#f4f1ea', '#3f7f5a', '#c0493a'].forEach((c, i) => {
        const pool = new Scatter(spots[i], [{ geometry: stall(c), material: this.material }], { range: 420, max: 26 });
        this.stalls.push(pool);
        this.market!.add(pool.object);
      });
      this.object.add(this.market);
    }

    const shapes: Record<string, [() => THREE.BufferGeometry, number]> = { table: [cafeTable, 130], red: [() => parasol('#b8432f'), 200], green: [() => parasol('#2f6b52'), 200], cone: [cone, 200], works: [roadworks, 260], guitar: [guitar, 90] };
    for (const [what, spots] of props) {
      const pool = new Scatter(spots, [{ geometry: shapes[what][0](), material: this.material }], { range: shapes[what][1], max: 160 });
      this.pools.push(pool);
      this.object.add(pool.object);
    }
    for (const s of this.crowd) {
      const key = `${Math.floor(s.at[0] / 12)},${Math.floor(s.at[1] / 12)}`;
      this.grid.set(key, [...(this.grid.get(key) ?? []), s]);
    }

    // Sculpting people takes a moment, so they arrive one kind at a time once the city's open.
    const kinds = [...new Set(this.crowd.map((s) => `${s.role.id},${s.sit}`))];
    const next = () => {
      const kind = kinds.shift();
      if (!kind) return;
      const [id, sit] = kind.split(',');
      const role = ROLES[id];
      const tint = new THREE.Color(role.coat);
      const spots = this.crowd.filter((s) => s.role.id === id && String(s.sit) === sit).map((s): Spot => ({ east: s.at[0], north: s.at[1], up: s.up ?? site.floor(...s.at), turn: s.turn, scale: 0.94 + hash(s.seed) * 0.12, tint, tone: hash(s.seed * 1.9) }));
      for (const [cell, from, range, max] of few ? [[0.05, 0, 40, 24], [0, 40, 90, 40]] : [[0.021, 0, 20, 24], [0.05, 20, 75, 40], [0, 75, 190, 90]]) {
        const g = cell ? figureGeometry(role.figure, cell) : farFigure(role.figure);
        const pool = new Scatter(spots, [{ geometry: withCoat(sit === 'true' ? seated(g) : g, max), material: this.material }], { from, range, max, step: 5, shadow: true });
        this.pools.push(pool);
        this.object.add(pool.object);
      }
      setTimeout(next, 120);
    };
    setTimeout(next, 1500);
  }
  private material = moverMaterial({ value: 0 }, undefined, undefined, undefined, undefined, 1, true);
  private stalls: Scatter[] = [];
  private asked = -Infinity;
  private day = '';

  /** Whoever is close enough to talk to. */
  nearest(e: number, n: number, reach = 2.6): Someone | null {
    let best: Stand | null = null;
    let least = reach;
    const [x, y] = [Math.floor(e / 12), Math.floor(n / 12)];
    for (let i = x - 1; i <= x + 1; i++) for (let j = y - 1; j <= y + 1; j++) for (const s of this.grid.get(`${i},${j}`) ?? []) {
      const d = Math.hypot(s.at[0] - e, s.at[1] - n);
      if (d < least) [best, least] = [s, d];
    }
    return best;
  }

  update(now: Moment) {
    for (const p of this.pools) p.update(now);
    if (!this.market) return;
    // Which day it is hardly needs asking sixty times a second.
    if (Math.abs(now.seconds - this.asked) > 60) [this.asked, this.day] = [now.seconds, now.time.toLocaleDateString('en-US', { weekday: 'short', timeZone: 'America/Los_Angeles' })];
    const { day } = this;
    this.market.visible = now.hour < 14 && ((day === 'Sat' && now.hour >= 8) || (/Tue|Thu/.test(day) && now.hour >= 10));
    if (this.market.visible) for (const p of this.stalls) p.update(now);
  }
}

/** Gives a shape the per-copy colours the shared material reads. */
export function withCoat(g: THREE.BufferGeometry, max: number): THREE.BufferGeometry {
  g.setAttribute('coat', new THREE.InstancedBufferAttribute(new Float32Array(max * 4).fill(1), 4));
  g.setAttribute('stride', new THREE.InstancedBufferAttribute(new Float32Array(max), 1));
  return g;
}
