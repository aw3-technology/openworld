import { STYLES } from '../geo/presidio.ts';
import type { Building, Facade } from '../geo/types.ts';
import { hash } from '../sim/movers.ts';

/** Height of a storey, in metres. */
export const FLOOR = 3.6;

export const FACADES: Record<Facade, { style: number; colors: string[] }> = {
  windows: { style: 0, colors: ['#8d5040', '#b9a88e', '#7c4638', '#a8937a', '#9d968a', '#94694f', '#b7b0a2'] },
  glass: { style: 1, colors: ['#8b9298', '#6f767c', '#a3a8ab', '#5c636a'] },
  bands: { style: 2, colors: ['#a9a297', '#96928a', '#b8b1a4', '#85817a', '#9c8f80'] },
  works: { style: 3, colors: ['#8a4c3c', '#7b4436', '#a39c90', '#b5aea1', '#93573f', '#8c8a85'] },
};

/** When it was built decides its windows, trim and paint. Zero is when nobody knows. */
export const ERA = { unknown: 0, victorian: 1, edwardian: 2, stucco: 3, postwar: 4, modern: 5 } as const;
export function eraOf(year?: number): number {
  if (!year) return ERA.unknown;
  return year < 1906 ? ERA.victorian : year < 1920 ? ERA.edwardian : year < 1946 ? ERA.stucco : year < 1982 ? ERA.postwar : ERA.modern;
}
/** Paint for buildings a few floors high, by when they were built. */
const PAINTED: string[][] = [
  ['#c9bfa9', '#b8b6ae', '#d0cabd', '#a9b3b5', '#bba98f', '#b0b59f', '#c4a894', '#9fa6ae', '#cfc4a4', '#a8695a'],
  ['#c7b98f', '#8fa3a0', '#d3cbb8', '#7f8fa3', '#b98d7a', '#9aa583', '#cbb0a0', '#6f7f78', '#d8c79a', '#a37a86', '#b9c0bd', '#8c5a4c'],
  ['#cfc6b3', '#b9b7ad', '#a7b0a6', '#c8b498', '#9da6ad', '#d6d0c2', '#b49a84', '#c2bda9'],
  ['#dccfb4', '#d9bfa6', '#d8c9bd', '#c9d0c0', '#e0d8c2', '#d3b9ad', '#c6cbce', '#dccd9f', '#d5d0c6', '#c4b39a'],
  ['#c4bdb0', '#b3aea4', '#cdc8bd', '#a99f90', '#bfb7a2', '#9fa3a2', '#c9bba3'],
  ['#8e908f', '#c9c7c1', '#6d6f70', '#a5806a', '#d6d3cb', '#7e8a90', '#94897b'],
];

/** The same number for the same building everywhere, so it looks alike from every district and from afar. */
function keyOf(b: Building, i: number): number {
  const text = b.name || b.id;
  return text ? [...text].reduce((n, c) => (n * 31 + c.charCodeAt(0)) % 9973, 7) : i;
}
const pick = (key: number, chances: [Facade, number][]): Facade => {
  let left = hash(key);
  for (const [f, chance] of chances) if ((left -= chance) < 0) return f;
  return chances.at(-1)![0];
};

export interface Dress {
  key: number;
  era: number;
  tall: boolean;
  low: boolean;
  facade: Facade;
  /** Shopfronts along the ground floor. */
  shops: boolean;
  bays: boolean;
  /** Somebody lives here, as far as anyone knows. */
  home: boolean;
}

/** How a building is dressed when the map doesn't say. Shared, so trim matches the walls it sits on. */
export function look(b: Building, i: number): Dress {
  // Parts of one named building share a look.
  const key = keyOf(b, i);
  // Walls of boards, brick and stucco each belong to a time, which settles their windows.
  const era = b.quarters ? { boards: ERA.victorian, brick: ERA.edwardian, stucco: ERA.stucco }[STYLES[b.quarters].walls] : eraOf(b.year);
  const tall = b.height > 45;
  const low = b.height < 17 && !b.name;
  const home = !b.use || b.use === 'home' || b.use === 'flats' || b.use === 'mixed';
  const guess = (): Facade => {
    if (b.use === 'industrial' && !tall) return 'works';
    if (era === ERA.unknown) return tall ? pick(key, [['glass', 0.5], ['bands', 0.5]]) : pick(key, [['windows', low ? 0.92 : 0.65], ['bands', 0.35]]);
    // Steel and glass came late, so anything from before the war has windows cut into a wall.
    if (era <= ERA.stucco) return 'windows';
    if (home) return era === ERA.modern && !low ? pick(key, [['windows', 0.45], ['glass', 0.35], ['bands', 0.2]]) : pick(key, [['windows', low ? 0.96 : 0.7], ['bands', 0.3]]);
    if (era === ERA.postwar) return pick(key, tall ? [['bands', 0.7], ['glass', 0.3]] : [['bands', 0.6], ['windows', 0.4]]);
    return pick(key, tall ? [['glass', 0.85], ['bands', 0.15]] : [['glass', 0.5], ['windows', 0.3], ['bands', 0.2]]);
  };
  const facade = b.quarters ? 'windows' : b.facade ?? guess();
  const grounded = b.base <= 0;
  const open = b.use === 'shop' || b.use === 'commercial' ? 0.9 : b.use === 'mixed' ? 0.75 : b.use === 'hotel' ? 0.7 : b.use === 'office' ? 0.6
    : b.use === 'home' ? 0 : b.use === 'flats' ? (low ? 0.06 : 0.3) : b.use ? 0.12 : b.height > 20 ? 0.8 : 0.3;
  const shops = !b.quarters && grounded && b.height > 5 && (b.store === true || hash(key + 11) < open);
  const jut = [0.7, 0.86, 0.8, 0.42, 0.08, 0.2][era];
  return { key, era, tall, low, facade, shops, home, bays: !b.quarters && low && home && facade === 'windows' && grounded && hash(key + 31) < jut };
}

/** Its recorded colour, or one that suits it. */
export function colorOf(b: Building, i: number): string {
  if (b.quarters) return STYLES[b.quarters].color;
  const { key, era, low, facade, home } = look(b, i);
  const painted = low && facade === 'windows' && (era ? home || hash(key + 7) < 0.5 : hash(key + 7) < 0.8);
  const colors = painted ? PAINTED[era] : FACADES[facade].colors;
  return b.color ?? colors[Math.floor(hash(key + 3) * colors.length)];
}
