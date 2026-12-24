import { contains } from './geometry.ts';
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

/** Adds what's on record to the buildings. A height somebody mapped by hand wins over a measured one. */
export function addRecords(buildings: Building[], records: Records | null): void {
  if (!records) return;
  for (const b of buildings) {
    const known = records.buildings[b.id];
    if (known) {
      const [height, year, use, storeys, units] = known;
      if (height && b.estimated && height > b.base + 0.5) {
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
