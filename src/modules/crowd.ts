import { CAR_KINDS, carGeometry, farCar, midCar, PARKED_KINDS } from './cars.ts';
import { hash } from '../sim/movers.ts';
import type { Casting } from '../sim/walkers.ts';
import { farFigure, type Figure, FIGURES, figureGeometry, SHELTERED } from './figures.ts';

/** Cars and people from finest to plainest. */
export const CAR_SHAPES = [carGeometry, midCar, farCar];
export const WALKER_SHAPES = [(f: Figure) => figureGeometry(f, 0.021), (f: Figure) => figureGeometry(f, 0.05), farFigure];

/** Sculpts everyone and everything that all districts share. */
export function sculptAll() {
  for (const shape of CAR_SHAPES) for (const kind of new Set([...CAR_KINDS, ...PARKED_KINDS])) shape(kind);
  for (const shape of WALKER_SHAPES) for (const figure of FIGURES) shape(figure);
  // You, before you've chosen what to wear.
  figureGeometry(FIGURES[0], 0.03);
}

type Taste = (f: Figure) => number;
const offices: Taste = (f) => (f.top === 'suit' ? 3 : f.top === 'coat' ? 1.5 : f.child || f.top === 'tank' ? 0.3 : 1);
const streetwear: Taste = (f) => (f.top === 'hoodie' || f.top === 'tee' || f.hair === 'beanie' ? 1.9 : f.top === 'suit' ? 0.25 : 1);
const outdoors: Taste = (f) => (f.child || f.with === 'baby' || f.with === 'pushchair' ? 1.8 : f.top === 'tank' ? 2.4 : f.hair === 'cap' ? 1.6 : f.top === 'suit' ? 0.1 : 1);
/** The west side and the headlands, where the fog comes in and everyone brings a layer. */
const windy: Taste = (f) => (f.child ? 1 : f.top === 'jacket' || f.top === 'coat' || f.top === 'hoodie' ? 1.8 : f.top === 'suit' ? 0.1 : f.top === 'tank' ? 0.1 : 0.5);
const families: Taste = (f) => (f.child || f.old || f.with === 'baby' || f.with === 'pushchair' ? 1.9 : f.top === 'suit' ? 0.4 : 1);
const TASTES: Record<string, Taste> = {
  'downtown-san-francisco': offices, 'civic-center': offices, mission: streetwear, potrero: streetwear,
  marina: outdoors, 'golden-gate-park': outdoors, 'lake-merced': outdoors,
  'ocean-beach': windy, 'lands-end': windy, 'twin-peaks': windy, 'golden-gate': windy, 'marin-headlands': windy, 'rodeo-beach': windy, alcatraz: windy, 'treasure-island': windy,
  'west-portal': families, excelsior: families, bayview: families, 'visitacion-valley': families,
};
/** What the temperature does to a wardrobe: layers when it's cold, shorts and short sleeves when it's hot. */
export type Warmth = 'cold' | 'mild' | 'hot';
export const warmthOf = (celsius: number): Warmth => (celsius < 12.5 ? 'cold' : celsius > 21 ? 'hot' : 'mild');
const wears = (f: Figure, warmth: Warmth): number => {
  const [layers, light] = [f.top === 'coat' || f.top === 'jacket' || f.hair === 'beanie' || f.hair === 'scarf', f.top === 'tank' || f.top === 'tee' || f.top === 'dress'];
  if (warmth === 'cold') return f.top === 'tank' ? 0 : layers ? 1.9 : light ? 0.35 : 1;
  if (warmth === 'hot') return f.top === 'tank' ? 2.6 : light ? 1.7 : f.hair === 'beanie' ? 0 : f.top === 'coat' && !f.old ? 0.1 : layers ? 0.4 : 1;
  return 1;
};
/** Who you'd meet in a district, each as often as they'd turn up: places in FIGURES, to pick from at random. */
export function crowdOf(place: string, warmth: Warmth = 'mild'): number[] {
  const taste = TASTES[place] ?? (() => 1);
  return FIGURES.flatMap((f, i) => {
    if (f.with === 'umbrella') return [];
    const often = f.with === 'wheelchair' || f.with === 'white cane' || f.with === 'frame' || f.with === 'guide dog' ? 3 : f.with === 'pushchair' || f.with === 'baby' || f.child ? 6 : 13;
    const wear = wears(f, warmth);
    return Array<number>(wear && Math.max(1, Math.round(often * taste(f) * wear))).fill(i);
  });
}
/** In the wet, umbrellas go up one by one. `roll` is a number from 0 to 1 that's always theirs. */
export const sheltered = (who: number, roll: number, wet: number): number => (wet > 0.1 + hash(roll * 913) * 0.8 ? (SHELTERED.get(who) ?? who) : who);
/** Who someone is, by their own number. */
export const whoIs = (crowd: number[], roll: number, wet: number): number => sheltered(crowd[Math.floor(roll * crowd.length)], roll, wet);

/** An ordinary walk is 1. Age, a load, and somewhere to be all change it. */
export function paceOf(f: Figure): number {
  if (f.with === 'frame') return 0.5;
  if (f.with === 'white cane' || f.cane) return 0.72;
  if (f.old) return 0.78;
  if (f.child) return 0.9;
  if (f.with === 'pushchair' || f.with === 'baby' || f.with === 'guide dog') return 0.92;
  if (f.top === 'suit' || f.with === 'headphones') return 1.14;
  return f.heavy && f.heavy > 0.5 ? 0.92 : 1;
}
/** Who's walking where: some alone, some two by two, and children always with a grown-up. */
export function casting(crowd: number[]): Casting {
  const adults = crowd.filter((i) => !FIGURES[i].child);
  const children = FIGURES.flatMap((f, i) => (f.child ? [i] : []));
  // Those with both hands or a whole side taken up walk on their own, or on the outside.
  const roomy = adults.filter((i) => !['wheelchair', 'white cane', 'frame', 'guide dog', 'pushchair'].includes(FIGURES[i].with ?? ''));
  return (seed, i) => {
    let who = whoIs(crowd, hash(seed * 1.9 + i * 7), 0);
    const [chance, pick] = [hash(seed * 4.1 + i * 3), hash(seed * 6.7 + i * 11)];
    const own = 0.94 + hash(seed * 8.3 + i) * 0.14;
    let beside: number | undefined;
    if (FIGURES[who].child) [beside, who] = [who, roomy[Math.floor(pick * roomy.length)]];
    else if (roomy.includes(who) && chance < 0.3) beside = chance < 0.07 ? children[Math.floor(pick * children.length)] : roomy[Math.floor(pick * roomy.length)];
    return { who, beside, pace: own * Math.min(paceOf(FIGURES[who]), beside === undefined ? 2 : paceOf(FIGURES[beside])) };
  };
}
