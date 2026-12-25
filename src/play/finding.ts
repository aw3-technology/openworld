import { toLocal } from '../geo/geometry.ts';
import type { Details, Features, Point, PropKind, Road, Shop } from '../geo/types.ts';
import type { Found } from '../ui/map.ts';
import { distance } from './directions.ts';

const plain = (s: string) => s.normalize('NFD').replace(/\p{M}/gu, '').replace(/[’'.]/g, '').toLowerCase().trim();
const away = (a: Point, b: Point) => Math.hypot(a[0] - b[0], a[1] - b[1]);

// Streets, however people write them

const SHORT: Record<string, string> = { st: 'street', ave: 'avenue', av: 'avenue', blvd: 'boulevard', dr: 'drive', rd: 'road', ln: 'lane', pl: 'place', ct: 'court', ter: 'terrace', hwy: 'highway', aly: 'alley', sq: 'square' };
const COUNTED: Record<string, string> = { first: '1st', second: '2nd', third: '3rd', fourth: '4th', fifth: '5th', sixth: '6th', seventh: '7th', eighth: '8th', ninth: '9th', tenth: '10th', eleventh: '11th', twelfth: '12th' };
/** "Third St" and "3rd Street" come out the same. */
export function streetName(s: string): string {
  const words = plain(s).split(/\s+/);
  return words.map((w, i) => COUNTED[w] ?? (i && i === words.length - 1 ? (SHORT[w] ?? w) : w)).join(' ');
}

/** How close two streets' points have to be to count as one corner, in metres. */
const MEET = 3;
/** Where any street that starts with `a` meets one that starts with `b`, nearest first. */
export function corners(roads: Road[], a: string, b: string, here: Point): Found[] {
  const [p, q] = [streetName(a), streetName(b)];
  if (!p || !q) return [];
  const known = new Map<string, string>();
  const called = (r: Road, start: string) => {
    if (!r.name || r.kind === 'rail' || r.kind === 'crossing') return false;
    let name = known.get(r.name);
    if (name === undefined) known.set(r.name, (name = streetName(r.name)));
    // Whole words, so "1st" isn't found inside "11st" and "Bay" doesn't find "Bayshore" once you've gone on.
    return name === start || name.startsWith(`${start} `);
  };
  const squares = new Map<string, { at: Point; name: string }[]>();
  for (const r of roads) {
    if (!called(r, p)) continue;
    for (const at of r.points) {
      const key = `${Math.floor(at[0] / MEET)},${Math.floor(at[1] / MEET)}`;
      const list = squares.get(key);
      if (list) list.push({ at, name: r.name! });
      else squares.set(key, [{ at, name: r.name! }]);
    }
  }
  const out: Found[] = [];
  for (const r of roads) {
    if (!called(r, q)) continue;
    for (const at of r.points) {
      const [x, y] = [Math.floor(at[0] / MEET), Math.floor(at[1] / MEET)];
      for (let i = x - 1; i <= x + 1; i++) for (let j = y - 1; j <= y + 1; j++) for (const o of squares.get(`${i},${j}`) ?? []) {
        if (o.name === r.name || away(o.at, at) > MEET) continue;
        const name = `${o.name} and ${r.name}`;
        // Both sides of a divided road are one corner.
        if (!out.some((f) => f.name === name && away(f.at, at) < 60)) out.push({ name, kind: 'Corner', at: [at[0], at[1]] });
      }
    }
  }
  return out.sort((f, g) => away(f.at, here) - away(g.at, here));
}

// Kinds of place

/** Anywhere the map can find by what it is. */
export type Spot = Pick<Shop, 'name' | 'kind' | 'sells' | 'at'>;
const only = (...kinds: string[]) => (s: Spot) => kinds.includes(s.kind);
const KINDS: [RegExp, (s: Spot) => boolean][] = [
  [/^(coffee|cafes?|coffee shops?|espresso)$/, (s) => s.kind === 'cafe' && s.sells !== 'bubble_tea'],
  [/^(food|restaurants?|dinner|lunch|somewhere to eat|places? to eat)$/, (s) => s.kind === 'restaurant'],
  [/^(fast food|takeaways?|takeout)$/, (s) => s.kind === 'fast_food'],
  [/^(bars?|pubs?|drinks?|beer|cocktails?)$/, (s) => s.kind === 'bar' || s.kind === 'pub'],
  [/^(pharmacy|pharmacies|chemists?|drug ?stores?)$/, (s) => s.kind === 'pharmacy' || s.sells === 'chemist'],
  [/^(banks?|atms?|cash)$/, (s) => s.kind === 'bank'],
  [/^(cinemas?|movies?|movie theat(?:er|re)s?|films?)$/, (s) => s.kind === 'cinema'],
  [/^(theat(?:er|re)s?|shows?)$/, (s) => s.kind === 'theatre'],
  [/^(ice creams?|gelato)$/, (s) => s.kind === 'ice_cream' || s.sells === 'ice_cream'],
  [/^(groceries|grocery|grocery stores?|supermarkets?)$/, (s) => /^(supermarket|grocery|greengrocer|convenience)$/.test(s.sells ?? '')],
  [/^(book ?shops?|book ?stores?)$/, (s) => s.sells === 'books'],
  [/^(bakery|bakeries|bread)$/, (s) => s.sells === 'bakery' || s.sells === 'pastry'],
  [/^(bike shops?|bicycles?)$/, (s) => s.sells === 'bicycle'],
  [/^(flowers?|florists?)$/, (s) => s.sells === 'florist'],
  [/^(parks?|green spaces?)$/, only('park', 'nature_reserve')],
  [/^(gardens?|community gardens?)$/, only('garden')],
  [/^(playgrounds?|play areas?)$/, only('playground')],
  [/^(dog parks?|dog runs?)$/, only('dog_park')],
  [/^(beach|beaches)$/, only('beach')],
  [/^(views?|viewpoints?|view points?|lookouts?|overlooks?|vistas?|vista points?|photo spots?)$/, only('viewpoint')],
  [/^(hills?|peaks?|hill ?tops?|summits?|mountains?)$/, only('peak')],
  [/^(public )?(toilets?|restrooms?|bathrooms?|washrooms?|wc)$/, only('toilets')],
  [/^(water|drinking water|(water|drinking) fountains?)$/, only('drinking_water')],
  [/^(hotels?|hostels?|motels?|places? to stay)$/, only('hotel', 'hostel', 'motel')],
  [/^(museums?)$/, only('museum')],
  [/^(gallery|galleries|art)$/, (s) => s.kind === 'gallery' || s.sells === 'art'],
  [/^(library|libraries)$/, only('library')],
  [/^(church|churches|temples?|mosques?|synagogues?|places? of worship)$/, only('place_of_worship')],
  [/^(post offices?)$/, only('post_office')],
  [/^(hospitals?)$/, only('hospital')],
  [/^(gyms?|fitness)$/, only('fitness_centre', 'sports_centre')],
  [/^(gas|gas stations?|petrol|petrol stations?)$/, only('fuel')],
  [/^(live music|music venues?|concerts?)$/, only('music_venue')],
  [/^(clubs?|night ?clubs?|dancing)$/, only('nightclub')],
];
const THINGS: [RegExp, PropKind, string][] = [
  [/^(bench|benches|seats?|somewhere to sit)$/, 'bench', 'Bench'],
  [/^(bus stops?|stops?)$/, 'stop', 'Stop'],
  [/^(bike racks?|bike parking)$/, 'rack', 'Bike rack'],
  [/^(post ?box|post ?boxes|mail ?box|mail ?boxes)$/, 'postbox', 'Mailbox'],
  [/^(stations?|bart|muni metro|subway)$/, 'station', 'Station entrance'],
];
const label = (s: string) => s.replaceAll('_', ' ').replace(/^./, (l) => l.toUpperCase());
const TITLES: Record<string, string> = { cafe: 'café', peak: 'hilltop', toilets: 'toilet', place_of_worship: 'place of worship', fuel: 'gas station', fitness_centre: 'gym', sports_centre: 'sports centre', dog_park: 'dog park' };
export const kindOf = (s: Spot) => label(TITLES[s.kind] ?? (s.kind === 'shop' && s.sells ? s.sells : s.kind));

export interface Places {
  spots: Spot[];
  props?: Details['props'];
}
/** Shops, food, parks and street furniture of one kind, nearest first. Empty unless the words name a kind. */
export function ofKind({ spots, props }: Places, text: string, here: Point): Found[] {
  const q = plain(text).replace(/^(?:the )?(?:nearest|closest) /, '').replace(/ (?:near|around|by) (?:me|here)$| nearby$/, '');
  if (q.length < 2) return [];
  const thing = THINGS.find(([words]) => words.test(q));
  const by = (f: Found, g: Found) => away(f.at, here) - away(g.at, here);
  if (thing) return (props?.[thing[1]] ?? []).map(([e, n]): Found => ({ name: thing[2], kind: '', at: [e, n] })).sort(by);
  const one = q.replace(/s$/, '');
  const is = KINDS.find(([words]) => words.test(q))?.[1] ?? ((s: Spot) => q.length > 2 && !!s.sells && s.sells.replaceAll('_', ' ').replace(/s$/, '') === one);
  return spots.filter(is).map((s) => ({ name: s.name, kind: kindOf(s), at: s.at })).sort(by);
}

/** A latitude and longitude, if that's what was typed and it's within a day's drive. */
export function position(text: string, center: [number, number]): Found | null {
  const m = /^\s*(-?\d{1,2}(?:\.\d+)?)\s*°?\s*[,\s]\s*(-?\d{1,3}(?:\.\d+)?)\s*°?\s*$/.exec(text);
  if (!m) return null;
  const [lat, lon] = [Number(m[1]), Number(m[2])];
  if (Math.abs(lat) > 90 || Math.abs(lon) > 180) return null;
  const at = toLocal(center, lat, lon);
  return Math.hypot(...at) < 40_000 ? { name: `${lat.toFixed(5)}, ${lon.toFixed(5)}`, kind: 'Position', at } : null;
}

/** Everything the words could mean besides a name: a position, a corner or a kind of place. */
export function meant(text: string, { roads, places, center, here }: { roads: Road[]; places: Places; center: [number, number]; here: Point }): Found[] {
  const spot = position(text, center);
  if (spot) return [spot];
  const cross = /^\s*(.+?)(?:\s+(?:and|at|n)\s+|\s*[&@/+]\s*)(.+?)\s*$/i.exec(text);
  return cross ? corners(roads, cross[1], cross[2], here) : ofKind(places, text, here);
}

// What's around you

const POINTS = ['north', 'north-east', 'east', 'south-east', 'south', 'south-west', 'west', 'north-west'];
export const compass = (look: number) => POINTS[((Math.round(look / (Math.PI / 4)) % 8) + 8) % 8];
/** Which way something is, from someone looking along `look`. */
export function side(from: Point, look: number, to: Point): string {
  const turn = Math.atan2(to[0] - from[0], to[1] - from[1]) - look;
  const a = Math.atan2(Math.sin(turn), Math.cos(turn));
  const size = Math.abs(a);
  const hand = a > 0 ? 'right' : 'left';
  return size < 0.35 ? 'straight ahead' : size < 1.1 ? `ahead on your ${hand}` : size < 2.05 ? `on your ${hand}` : size < 2.8 ? `behind you on the ${hand}` : 'behind you';
}
function closest(line: Point[], p: Point): Point {
  let best = line[0];
  for (let i = 1; i < line.length; i++) {
    const [a, b] = [line[i - 1], line[i]];
    const [x, y] = [b[0] - a[0], b[1] - a[1]];
    const t = Math.min(1, Math.max(0, ((p[0] - a[0]) * x + (p[1] - a[1]) * y) / (x * x + y * y || 1)));
    const at: Point = [a[0] + x * t, a[1] + y * t];
    if (away(at, p) < away(best, p)) best = at;
  }
  return best;
}
/** The street you're on and what's near, in a few plain sentences. */
export function around({ features, details, here, look, ground }: { features: Features; details: Details | null; here: Point; look: number; ground: (e: number, n: number) => number }): string {
  // Tracks and crossings have names too, but nobody says they're on one.
  const roads = features.roads.filter((r) => r.name && r.points.length > 1 && r.kind !== 'rail' && r.kind !== 'crossing');
  let street: { name: string; off: number } | null = null;
  for (const r of roads) {
    const off = away(closest(r.points, here), here) - r.width / 2;
    if (off < 25 && (!street || off < street.off)) street = { name: r.name!, off };
  }
  const said: string[] = [];
  let first = `facing ${compass(look)}`;
  if (street) {
    // The nearest street that shares a point with this one.
    const mine = roads.filter((r) => r.name === street.name).flatMap((r) => r.points).filter((p) => away(p, here) < 160);
    let cross: { name: string; at: Point } | null = null;
    for (const r of roads) {
      if (r.name === street.name) continue;
      for (const p of r.points) if (away(p, here) < (cross ? away(cross.at, here) : 160) && mine.some((m) => away(m, p) < MEET)) cross = { name: r.name!, at: p };
    }
    first = `on ${street.name}, ${cross ? `${away(cross.at, here) < 18 ? 'at the corner of' : 'near'} ${cross.name}, ` : ''}${first}`;
  }
  const rise = (ground(here[0] + Math.sin(look) * 20, here[1] + Math.cos(look) * 20) - ground(...here)) / 20;
  const slope = Math.abs(rise) < 0.03 ? '' : `${Math.abs(rise) > 0.12 ? ' steeply' : ''} ${rise > 0 ? 'uphill' : 'downhill'}`;
  said.push(`You’re ${first}${slope && `, looking${slope}`}.`);

  const near = new Map<string, Point>();
  const add = (name: string | undefined, at: Point) => {
    if (!name || away(at, here) > 90) return;
    const was = near.get(name);
    if (!was || away(at, here) < away(was, here)) near.set(name, at);
  };
  for (const s of details?.shops ?? []) add(s.name, s.at);
  for (const b of features.buildings) if (b.name && away(b.rings[0][0], here) < 400) add(b.name, closest([...b.rings[0], b.rings[0][0]], here));
  const list = [...near].sort((a, b) => away(a[1], here) - away(b[1], here)).slice(0, 4);
  for (const [name, at] of list) said.push(`${name} is ${away(at, here) < 6 ? 'right beside you' : `${distance(away(at, here))} away, ${side(here, look, at)}`}.`);
  if (!list.length) said.push('Nothing with a name is close by.');
  return said.join(' ');
}

// Before you set off

export interface Climb {
  /** Metres uphill in all. */
  up: number;
  /** The steepest stretch, as a fraction, up or down. */
  steepest: number;
}
/** How hilly a line is, going by the ground every ten metres. */
export function climbOf(line: Point[], sums: number[], pointAt: (line: Point[], sums: number[], at: number) => Point, ground: (e: number, n: number) => number): Climb {
  const STEP = 10;
  const heights: number[] = [];
  for (let d = 0; d <= sums.at(-1)!; d += STEP) heights.push(ground(...pointAt(line, sums, d)));
  let [up, low, steepest] = [0, heights[0] ?? 0, 0];
  heights.forEach((h, i) => {
    // Small bumps aren't a climb.
    if (h < low) low = h;
    else if (h - low > 1) [up, low] = [up + h - low, h];
    if (i >= 3) steepest = Math.max(steepest, Math.abs(h - heights[i - 3]) / (3 * STEP));
  });
  return { up, steepest };
}
/** What hills add to a stretch of street, for people who'd rather go round. Twice as steep counts for four times as much. */
export function steepness(a: Point, b: Point, ground: (e: number, n: number) => number): number {
  const long = away(a, b);
  const parts = Math.max(1, Math.round(long / 20));
  let [cost, was] = [0, ground(...a)];
  for (let i = 1; i <= parts; i++) {
    const h = ground(a[0] + ((b[0] - a[0]) * i) / parts, a[1] + ((b[1] - a[1]) * i) / parts);
    const grade = Math.max(0, Math.abs(h - was) / Math.max(long / parts, 12) - 0.04);
    cost += grade * grade * 400;
    was = h;
  }
  return 1 + cost / parts;
}

/** Text as it should be spoken. */
export const spoken = (s: string) => s.replace(/(\d) ft\b/g, '$1 feet').replace(/\b1\.0 mi\b/g, '1 mile').replace(/(\d) mi\b/g, '$1 miles').replace(/(\d) min\b/g, '$1 minutes').replace(/\b1 minutes/g, '1 minute');
