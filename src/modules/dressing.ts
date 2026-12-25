import * as THREE from 'three';
import { signedArea } from '../geo/geometry.ts';
import type { Building, Point } from '../geo/types.ts';
import type { FacadeUniforms } from '../scene/facade.ts';
import { colorOf, ERA, FLOOR, look } from '../scene/look.ts';
import { still } from '../scene/shapes.ts';
import type { Layer, Moment, Site } from './layer.ts';
import { grown, type Look, Shell, shellMaterial, type ShellUniforms } from './shell.ts';

/** Bays are fitted to each wall from this, just as they are where the windows are drawn. */
const BAY = 3.1;
/** Buildings this high are worth dressing, in metres. */
export const TALL = 32;
const CELL = 150;

/** The same sum the wall shader does, so both choose alike. */
const wHash = (x: number, y: number, z: number) => {
  const fract = (v: number) => v - Math.floor(v);
  let [a, b, c] = [fract(x * 0.1031), fract(y * 0.103), fract(z * 0.0973)];
  const d = a * (b + 33.33) + b * (a + 33.33) + c * (c + 33.33);
  [a, b, c] = [a + d, b + d, c + d];
  return fract((a + b) * c);
};
const tone = (color: string, by: number) => `#${new THREE.Color(color).multiplyScalar(by).getHexString()}`;

export interface Standing { building: Building; bottom: number; top: number }

/**
 * What stands out from an ordinary tower's walls: fins between panes, floors that jut past long windows, piers,
 * ledges and the canopy over the door. The walls themselves only have them drawn on. Exported for the tests.
 */
export function dress(s: Shell, { building: b, bottom, top }: Standing, index: number, pavement: (e: number, n: number) => boolean = () => false) {
  const { key, era, facade } = look(b, index);
  const ring = signedArea(b.rings[0]) > 0 ? b.rings[0] : [...b.rings[0]].reverse();
  const color = colorOf(b, index);
  const pick = wHash(key + 1, 5, 2);
  const floors = Math.max(1, Math.round((top - bottom) / FLOOR));
  const storey = (top - bottom) / floors;
  const grounded = b.base <= 0;
  const low = grounded ? 2 : 0;
  const [from, to] = [bottom + low * storey, bottom + (floors - 0.34) * storey];
  const stone: Look = { wall: color };
  const metal: Look = { wall: pick < 0.5 ? '#adb0b3' : '#585b5e', shine: 0.5 };

  /** Something upright at each line between bays. */
  const uprights = (wide: number, deep: number, what: Look) => {
    let run = 0;
    ring.forEach((p, i) => {
      const q = ring[(i + 1) % ring.length];
      const long = Math.hypot(q[0] - p[0], q[1] - p[1]);
      if (long < 0.01) return;
      const bays = long < 2 ? long / BAY : Math.max(1, Math.round(long / BAY));
      const start = long < 2 ? run : Math.ceil(run);
      run = start + bays;
      const [dx, dy] = [(q[0] - p[0]) / long, (q[1] - p[1]) / long];
      for (let k = Math.ceil(start); k <= run + 1e-6; k++) {
        // Corners get one from each side, pulled in so they meet.
        const at = Math.min(long - wide / 2, Math.max(wide / 2, ((k - start) / bays) * long));
        const spot = (along: number, out: number, y: number): [number, number, number] => [p[0] + dx * along + dy * out, y, -(p[1] + dy * along - dx * out)];
        const [a, z] = [at - wide / 2, at + wide / 2];
        s.quad(spot(a, deep, from), spot(z, deep, from), spot(z, deep, to), spot(a, deep, to), what);
        s.quad(spot(a, 0, from), spot(a, deep, from), spot(a, deep, to), spot(a, 0, to), what);
        s.quad(spot(z, deep, from), spot(z, 0, from), spot(z, 0, to), spot(z, deep, to), what);
      }
    });
  };
  const eachFloor = (at: number, out: number, tall: number, what: Look) => {
    for (let k = low; k < floors - 0.5; k++) s.ledge(ring, bottom + (k + at) * storey, out, tall, what);
  };

  if (facade === 'glass') {
    if (pick < 0.7) uprights(0.09, 0.24, metal);
    if (pick > 0.35) eachFloor(0.13, 0.14, 0.16, metal);
  } else if (facade === 'bands' && pick < 0.5) {
    // The solid bands stand forward of the glass.
    eachFloor(-0.16, 0.24, storey * 0.5, stone);
  } else if (facade === 'bands') uprights(BAY * 0.34, 0.42, stone);
  else {
    const old = era === ERA.unknown ? pick < 0.6 : era <= ERA.stucco;
    if (!old) eachFloor(-0.03, 0.08, 0.14, stone);
    else {
      const pale: Look = { wall: tone(color, 1.12) };
      for (const k of [low, floors - 3]) if (k > 0) s.ledge(ring, bottom + k * storey - 0.2, 0.35, 0.4, pale);
      s.ledge(ring, top - 0.75, 0.55, 0.3, pale);
      s.ledge(ring, top - 0.45, 0.95, 0.45, pale);
    }
  }
  // A kerb of the same stone or metal finishes the top.
  if (facade !== 'windows') s.ledge(ring, top - 0.3, facade === 'glass' ? 0.26 : 0.45, 0.32, facade === 'glass' ? metal : stone);
  if (!grounded) return;
  s.ledge(ring, bottom + low * storey - 0.35, 0.3, 0.5, facade === 'glass' ? metal : stone);

  // The way in, on its longest wall beside a pavement.
  let best: { at: Point; d: Point; long: number } | null = null;
  ring.forEach((p, i) => {
    const q = ring[(i + 1) % ring.length];
    const long = Math.hypot(q[0] - p[0], q[1] - p[1]);
    if (long < 9 || (best && best.long >= long)) return;
    const d: Point = [(q[0] - p[0]) / long, (q[1] - p[1]) / long];
    const at: Point = [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2];
    if (pavement(at[0] + d[1] * 1.6, at[1] - d[0] * 1.6)) best = { at, d, long };
  });
  if (!best) return;
  const { at, d } = best as { at: Point; d: Point };
  const spot = (along: number, out: number): Point => [at[0] + d[0] * along + d[1] * out, at[1] + d[1] * along - d[0] * out];
  const roof = [spot(-3.4, 2.3), spot(3.4, 2.3), spot(3.4, 0), spot(-3.4, 0)];
  const y = bottom + Math.min(4.4, storey * 1.25);
  s.skin([[roof, y], [roof, y + 0.28]], metal, { bay: 1e6 });
  s.cap(roof, y + 0.28, metal);
  s.cap(grown(roof, -0.12), y - 0.005, { wall: '#c9c2b4', glass: '#ffe0b0', pane: [0, 1, 0, 1], lit: 0.5, mirror: 0.05, kind: 'steady' }, true);
}

/** Dresses the ordinary towers around you, a block at a time as you come near. */
export class Dressing implements Layer {
  object = still(new THREE.Group());
  private cells = new Map<string, { at: Point; list: number[]; mesh: THREE.Mesh | null; old: boolean }>();
  private clock = { value: 0 };
  private see = { value: 30_000 };
  private material: THREE.Material;
  private gone = new Set<number>();
  private inside = new Set<number>();
  private range: number;
  private towers: Standing[];
  private site: Site;

  constructor(towers: Standing[], site: Site, uniforms: FacadeUniforms, few: boolean) {
    [this.towers, this.site, this.range] = [towers, site, few ? 260 : 620];
    this.material = shellMaterial({ ...uniforms, clock: this.clock, see: this.see } satisfies ShellUniforms);
    towers.forEach(({ building: b, top, bottom }, i) => {
      if (top - bottom < TALL || b.spire || b.quarters || b.height < TALL) return;
      const [x, y] = b.rings[0][0].map((v) => Math.floor(v / CELL));
      const key = `${x},${y}`;
      const cell = this.cells.get(key);
      if (cell) cell.list.push(i);
      else this.cells.set(key, { at: [(x + 0.5) * CELL, (y + 0.5) * CELL], list: [i], mesh: null, old: false });
    });
  }
  /** Buildings something else stands in for. */
  strip(gone: Set<number>) {
    for (const c of this.cells.values()) if (c.list.some((i) => gone.has(i) !== this.gone.has(i))) c.old = true;
    this.gone = gone;
  }
  /** Undresses the ones you've gone into, and dresses the rest again. */
  open(inside: Set<number>) {
    for (const c of this.cells.values()) if (c.list.some((i) => inside.has(i) !== this.inside.has(i))) c.old = true;
    this.inside = inside;
    for (const c of this.cells.values()) if (c.mesh && c.old) this.make(c);
  }
  private make(c: { list: number[]; mesh: THREE.Mesh | null; old: boolean }) {
    this.drop(c);
    const s = new Shell();
    for (const i of c.list) if (!this.gone.has(i) && !this.inside.has(i)) dress(s, this.towers[i], i, this.site.pavement.bind(this.site));
    c.mesh = still(new THREE.Mesh(s.build(), this.material));
    c.mesh.receiveShadow = true;
    c.old = false;
    this.object.add(c.mesh);
  }
  private drop(c: { mesh: THREE.Mesh | null }) {
    if (!c.mesh) return;
    this.object.remove(c.mesh);
    c.mesh.geometry.dispose();
    c.mesh = null;
  }
  update({ focus, seconds }: Moment) {
    this.clock.value = seconds % 3600;
    let next: { c: Parameters<Dressing['make']>[0]; far: number } | null = null;
    for (const c of this.cells.values()) {
      const far = Math.hypot(c.at[0] - focus.x, c.at[1] + focus.z);
      if (c.mesh) c.mesh.visible = far < this.range * 1.1;
      if (far > this.range * 1.6) this.drop(c);
      else if (far < this.range && (!c.mesh || c.old) && (!next || far < next.far)) next = { c, far };
    }
    // Only one block a frame, nearest first.
    if (next) this.make(next.c);
  }
}
