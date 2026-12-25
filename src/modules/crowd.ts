import { CAR_KINDS, carGeometry, farCar, midCar, PARKED_KINDS } from './cars.ts';
import { farFigure, type Figure, FIGURES, figureGeometry } from './figures.ts';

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
