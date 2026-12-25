import * as THREE from 'three';
import type { Details, Point, Shop } from '../geo/types.ts';
import { hash } from '../sim/movers.ts';
import { moverMaterial } from '../scene/shapes.ts';
import { farFigure, FIGURES, figureGeometry } from './figures.ts';
import { FAMOUS, withCoat } from './folk.ts';
import type { Layer, Moment, Site } from './layer.ts';
import { Scatter, type Spot } from './scatter.ts';

/** People who might stand in a line, by their place in the list of figures. */
const WAITERS = [0, 1, 2, 3, 5, 6, 7, 9, 10, 14, 19];
const COATS = ['#36506e', '#a8483f', '#4d7a5a', '#d9cfbd', '#2c2c31', '#c08a3a', '#6d5a86', '#4f8a9a', '#8a6a50'].map((c) => new THREE.Color(c));

export type Line = 'bus' | 'bakery' | 'coffee' | 'ice cream' | 'food';
export interface Waiting { at: Point; turn: number; who: number; line: Line; keen: number }

const hump = (hour: number, from: number, to: number) => Math.max(0, Math.min(1, (hour - from) / 0.75, (to - hour) / 0.75));
/** How long the lines are, from 0 to 1, by the hour and whether it's raining. */
export function eager(line: Line, hour: number, rain: number): number {
  const dry = rain > 0 ? 0.45 : 1;
  switch (line) {
    case 'bus': return Math.max(hump(hour, 6.5, 9.75), hump(hour, 15.5, 19), 0.5 * hump(hour, 5.5, 23.5));
    case 'bakery': return Math.max(hump(hour, 7.5, 12.5), 0.5 * hump(hour, 12, 16)) * dry;
    case 'coffee': return Math.max(hump(hour, 6.75, 10.5), 0.4 * hump(hour, 10, 16.5)) * dry;
    case 'ice cream': return Math.max(hump(hour, 13, 22), 0.4 * hump(hour, 11.5, 14)) * dry * dry;
    case 'food': return Math.max(hump(hour, 11.5, 14.25), hump(hour, 17.75, 20.75), 0.25 * hump(hour, 11, 21)) * dry;
  }
}
const lineAt = (s: Shop): Line | null => {
  if (/creamery|salt & straw/i.test(s.name) || s.kind === 'ice_cream' || s.sells === 'ice_cream') return 'ice cream';
  if (s.sells === 'bakery' || /bakery|p[aâ]tisserie/i.test(s.name)) return 'bakery';
  if (/coffee/.test(s.sells ?? '') || s.kind === 'cafe') return 'coffee';
  return FAMOUS.test(s.name) || s.kind === 'fast_food' ? 'food' : null;
};

/** Puts people in line outside shops and at bus shelters, wherever there's pavement to stand on. */
export function lineUp(details: Details, site: Site, open: (e: number, n: number, room: number) => boolean, busy: (e: number, n: number) => boolean): Waiting[] {
  const out: Waiting[] = [];
  const cells = new Map<string, Point[]>();
  const taken = (e: number, n: number) => {
    const [x, y] = [Math.floor(e / 4), Math.floor(n / 4)];
    for (let i = x - 1; i <= x + 1; i++) for (let j = y - 1; j <= y + 1; j++) if (cells.get(`${i},${j}`)?.some((p) => Math.hypot(p[0] - e, p[1] - n) < 0.6)) return true;
    return busy(e, n);
  };
  const stand = (e: number, n: number, turn: number, line: Line, seed: number, keen: number): boolean => {
    if (!site.pavement(e, n) || !open(e, n, 0.3) || taken(e, n)) return false;
    const key = `${Math.floor(e / 4)},${Math.floor(n / 4)}`;
    cells.set(key, [...(cells.get(key) ?? []), [e, n]]);
    out.push({ at: [e, n], turn: turn + (hash(seed * 1.7) - 0.5) * 0.5, who: WAITERS[Math.floor(hash(seed * 2.9) * WAITERS.length)], line, keen });
    return true;
  };
  details.shops.forEach((s, i) => {
    const line = lineAt(s);
    const famous = FAMOUS.test(s.name);
    if (!line || (!famous && hash(i * 5.3) > (line === 'bakery' || line === 'ice cream' ? 0.6 : 0.3))) return;
    const a = Math.PI / 2 - (s.turn * Math.PI) / 180;
    const [along, out] = [[-Math.sin(a), Math.cos(a)], [Math.cos(a), Math.sin(a)]];
    const long = famous ? 9 : 2 + Math.floor(hash(i * 3.7) * 3);
    // Whichever way along the front has room for more of them.
    const place = (side: number, k: number): Point => {
      const [d, off] = [0.9 + k * 0.78, 0.75 + (hash(i * 9 + k) - 0.5) * 0.24];
      return [s.at[0] + along[0] * d * side + out[0] * off, s.at[1] + along[1] * d * side + out[1] * off];
    };
    const room = (side: number) => { let k = 0; while (k < long && site.pavement(...place(side, k)) && open(...place(side, k), 0.3) && !taken(...place(side, k))) k++; return k; };
    const [one, two] = [room(1), room(-1)];
    const side = one >= two ? 1 : -1;
    for (let k = 0; k < Math.max(one, two); k++) {
      if (!stand(...place(side, k), Math.atan2(-along[1] * side, -along[0] * side), line, i * 31 + k, (k + 0.3) / long)) break;
    }
  });
  (details.props.shelter ?? []).forEach(([e, n, t], i) => {
    const a = Math.PI / 2 - (t * Math.PI) / 180;
    const many = Math.floor(hash(i * 7.1) * 6);
    // The first ones get the roof, and the rest wait by its open end.
    for (let k = 0; k < many; k++) {
      const [x, z] = [0.25 + hash(i * 11 + k) * 0.3, k < 3 ? -1.2 + k * 1.25 + (hash(i + k * 3) - 0.5) * 0.3 : 2.9 + (k - 3) * 0.85];
      stand(e + x * Math.cos(a) + z * Math.sin(a), n + x * Math.sin(a) - z * Math.cos(a), a + (hash(i * 13 + k) - 0.5) * 1.6, 'bus', i * 17 + k + 5000, (k + hash(i * 3 + k)) / 6);
    }
  });
  return out;
}

/** People waiting: for bread, for coffee, for the bus. */
export class Queues implements Layer {
  object = new THREE.Group();
  private pools: Scatter[] = [];
  private spots: { spot: Spot; w: Waiting }[] = [];
  private cells = new Map<string, { spot: Spot; w: Waiting }[]>();
  private state = '';

  constructor(all: Waiting[], site: Site, few: boolean) {
    const by = new Map<number, Spot[]>();
    all.forEach((w, i) => {
      const spot: Spot = { east: w.at[0], north: w.at[1], up: site.floor(...w.at), turn: w.turn, scale: (0.95 + hash(i * 3) * 0.1) * (FIGURES[w.who].size ?? 1), tint: COATS[Math.floor(hash(i * 7.3) * COATS.length)], tone: hash(i * 1.9), gone: true };
      by.set(w.who, [...(by.get(w.who) ?? []), spot]);
      this.spots.push({ spot, w });
      const key = `${Math.floor(w.at[0] / 16)},${Math.floor(w.at[1] / 16)}`;
      this.cells.set(key, [...(this.cells.get(key) ?? []), { spot, w }]);
    });
    const material = moverMaterial({ value: 0 }, undefined, undefined, undefined, undefined, 1, true);
    const left = [...by];
    const next = () => {
      const one = left.shift();
      if (!one) return;
      const [who, spots] = one;
      for (const [cell, from, range, max] of few ? [[0.05, 0, 40, 12], [0, 40, 90, 24]] : [[0.021, 0, 20, 12], [0.05, 20, 75, 24], [0, 75, 190, 60]]) {
        const pool = new Scatter(spots, [{ geometry: withCoat(cell ? figureGeometry(FIGURES[who], cell) : farFigure(FIGURES[who]), max), material }], { from, range, max, step: 5, shadow: true });
        this.pools.push(pool);
        this.object.add(pool.object);
      }
      setTimeout(next, 90);
    };
    setTimeout(next, 1800);
  }
  /** Everyone waiting within reach, so walkers can go round them. */
  near(e: number, n: number, reach: number): Waiting[] {
    const out: Waiting[] = [];
    for (let i = Math.floor((e - reach) / 16); i <= Math.floor((e + reach) / 16); i++) for (let j = Math.floor((n - reach) / 16); j <= Math.floor((n + reach) / 16); j++) {
      for (const { spot, w } of this.cells.get(`${i},${j}`) ?? []) if (!spot.gone && Math.hypot(w.at[0] - e, w.at[1] - n) < reach) out.push(w);
    }
    return out;
  }
  update(now: Moment) {
    const rain = now.weather?.rain ?? 0;
    // Lines grow and shrink every few minutes, not every frame.
    const state = `${Math.floor(now.hour * 12)},${rain > 0}`;
    if (state !== this.state) {
      this.state = state;
      for (const { spot, w } of this.spots) spot.gone = w.keen >= eager(w.line, now.hour, rain);
      for (const p of this.pools) p.refresh();
    }
    for (const p of this.pools) p.update(now);
  }
}
