import { contains, signedArea } from './geometry.ts';
import type { Building, Point, Shop } from './types.ts';

/** What a building is for, in the assessor's codes. */
export const USES = {
  SRES: 'home',
  MRES: 'flats',
  COMH: 'hotel',
  COMO: 'office',
  COMR: 'shop',
  COMM: 'commercial',
  IND: 'industrial',
  GOVT: 'public',
  MISC: 'mixed',
} as const;
export type Use = keyof typeof USES;

/** An official city landmark. */
export interface Landmark {
  name: string;
  number: number;
  year?: number;
  style?: string;
  by?: string;
}

/** What a city knows about its buildings, from records.json. A place works without it. */
export interface Records {
  source: string;
  /** By building: measured height in metres, year built, use, storeys and homes. Zero or empty when unknown. */
  buildings: Record<string, [height: number, year: number, use: Use | '', storeys: number, units: number]>;
  landmarks: Record<string, Landmark>;
}

/** How much of one building stands under others, from 0 to 1. */
function covered(b: Building, others: Building[]): number {
  const ring = b.rings[0];
  const span = (r: Point[], k: number): Point => [Math.min(...r.map((p) => p[k])), Math.max(...r.map((p) => p[k]))];
  const [[x0, x1], [y0, y1]] = [span(ring, 0), span(ring, 1)];
  const near = others.filter(({ rings: [o] }) => {
    const [[a0, a1], [b0, b1]] = [span(o, 0), span(o, 1)];
    return o !== ring && a0 < x1 && a1 > x0 && b0 < y1 && b1 > y0;
  });
  if (!near.length) return 0;
  const N = 12;
  let [all, under] = [0, 0];
  for (let i = 0; i < N * N; i++) {
    const [x, y] = [x0 + (((i % N) + 0.5) / N) * (x1 - x0), y0 + ((Math.floor(i / N) + 0.5) / N) * (y1 - y0)];
    if (!contains(ring, x, y)) continue;
    all++;
    if (near.some((o) => contains(o.rings[0], x, y))) under++;
  }
  return all ? under / all : 0;
}

/** Adds what's on record to the buildings. A height somebody mapped by hand wins over a measured one. */
export function addRecords(buildings: Building[], records: Records | null): void {
  if (!records) return;
  const mapped = buildings.filter((b) => !b.estimated && b.height > 20);
  for (const b of buildings) {
    const known = records.buildings[b.id];
    if (known) {
      const [height, year, use, storeys, units] = known;
      // A measurement covers a whole site, so by a tower it's the tower's, not that of the hall round its foot.
      const tower = b.estimated && height > b.height + 15 && covered(b, mapped.filter((o) => o.height > height - 4)) > 0.5;
      if (height && b.estimated && height > b.base + 0.5 && !tower) {
        b.height = height;
        if (b.spire) b.spire = Math.min(b.spire, height - b.base);
        delete b.estimated;
      }
      if (year) b.year = year;
      if (use) b.use = USES[use];
      if (storeys) b.storeys = storeys;
      if (units) b.units = units;
    }
    const mark = records.landmarks[b.id];
    if (mark) b.landmark = mark;
  }
}

/** How high a kiosk or a garden shed is when nobody has measured it. */
const SHED = 3.2;
/** Small buildings standing on their own are kiosks and sheds, not three-storey houses. */
export function lowerSheds(buildings: Building[]): void {
  const cells = new Map<string, Building[]>();
  const box = new Map<Building, number[]>();
  const keys = ([w, s, e, n]: number[]) => {
    const out: string[] = [];
    for (let x = Math.floor(w / 40); x <= Math.floor(e / 40); x++) for (let y = Math.floor(s / 40); y <= Math.floor(n / 40); y++) out.push(`${x},${y}`);
    return out;
  };
  for (const b of buildings) {
    let [w, s, e, n] = [Infinity, Infinity, -Infinity, -Infinity];
    for (const [x, y] of b.rings[0]) [w, s, e, n] = [Math.min(w, x), Math.min(s, y), Math.max(e, x), Math.max(n, y)];
    // A step of room all round.
    const mine = [w - 0.6, s - 0.6, e + 0.6, n + 0.6];
    box.set(b, mine);
    for (const key of keys(mine)) cells.get(key)?.push(b) ?? cells.set(key, [b]);
  }
  for (const b of buildings) {
    if (!b.estimated || b.base || b.height <= SHED || Math.abs(signedArea(b.rings[0])) > 25) continue;
    const mine = box.get(b)!;
    const joined = keys(mine).some((key) => cells.get(key)!.some((o) => {
      const its = box.get(o)!;
      return o !== b && mine[0] < its[2] && its[0] < mine[2] && mine[1] < its[3] && its[1] < mine[3];
    }));
    if (joined) continue;
    b.height = SHED;
    delete b.spire;
  }
}

/** Marks the buildings that real shops trade from, so they get shopfronts. */
export function addStores(buildings: Building[], shops: Shop[]): void {
  const cells = new Map<string, Building[]>();
  for (const b of buildings) {
    if (b.base > 0) continue;
    const [xs, ys] = [0, 1].map((k) => b.rings[0].map((p) => Math.floor(p[k] / 40)));
    for (let x = Math.min(...xs); x <= Math.max(...xs); x++) for (let y = Math.min(...ys); y <= Math.max(...ys); y++) {
      const key = `${x},${y}`;
      cells.get(key)?.push(b) ?? cells.set(key, [b]);
    }
  }
  for (const s of shops) {
    // Signs hang on the wall facing out, so the shop is a step behind them.
    const turn = (s.turn * Math.PI) / 180;
    const [e, n]: Point = [s.at[0] - Math.sin(turn) * 1.5, s.at[1] - Math.cos(turn) * 1.5];
    const b = cells.get(`${Math.floor(e / 40)},${Math.floor(n / 40)}`)?.find((x) => contains(x.rings[0], e, n));
    if (b) b.store = true;
  }
}

const WORDS: Record<NonNullable<Building['use']>, string> = { home: 'House', flats: 'Flats', hotel: 'Hotel', office: 'Offices', shop: 'Shops', commercial: 'Commercial', industrial: 'Industrial', public: 'Public building', mixed: 'Mixed use' };
/** What's on record about a building, in a line or two. Empty when nothing is. */
export function recordOf(b: Building): string {
  const facts = [b.use && WORDS[b.use], b.year && `built ${b.year === 1900 ? 'around 1900' : `in ${b.year}`}`, b.units && b.units > 1 ? `${b.units} homes` : ''].filter(Boolean).join(', ');
  const m = b.landmark;
  const mark = m ? `San Francisco Landmark ${m.number}${m.name === b.name ? '' : `, ${m.name}`}.${m.style ? ` Style: ${m.style}.` : ''}${m.by ? ` Designed by ${m.by.replace(/\.$/, '')}.` : ''}` : '';
  return [facts && `${facts[0].toUpperCase()}${facts.slice(1)}.`, mark].filter(Boolean).join(' ');
}
