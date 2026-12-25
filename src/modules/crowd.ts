import { CAR_KINDS, carGeometry, farCar, midCar, PARKED_KINDS } from './cars.ts';
import { hash } from '../sim/movers.ts';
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
/** Who you'd meet in a district, each as often as they'd turn up: places in FIGURES, to pick from at random. */
export function crowdOf(place: string): number[] {
  const taste = TASTES[place] ?? (() => 1);
  return FIGURES.flatMap((f, i) => {
    if (f.with === 'umbrella') return [];
    const often = f.with === 'wheelchair' || f.with === 'white cane' || f.with === 'frame' || f.with === 'guide dog' ? 3 : f.with === 'pushchair' || f.with === 'baby' || f.child ? 6 : 13;
    return Array<number>(Math.max(1, Math.round(often * taste(f)))).fill(i);
  });
}
/** Who someone is, given a number from 0 to 1 that's always theirs. In the wet, umbrellas go up one by one. */
export function whoIs(crowd: number[], roll: number, wet: number): number {
  const who = crowd[Math.floor(roll * crowd.length)];
  return wet > 0.1 + hash(roll * 913) * 0.8 ? (SHELTERED.get(who) ?? who) : who;
}
