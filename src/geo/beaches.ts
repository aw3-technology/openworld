/** A beach the open ocean breaks on. The sea is on your left as you go from one end to the other. */
export interface Beach {
  city: string;
  from: [number, number];
  to: [number, number];
  /** Height of the breakers in metres. */
  surf: number;
  /** A seawall along the road, between these two shares of the way. */
  wall?: { road: RegExp; from: number; to: number };
  /** Rings for bonfires, between these two shares of the way. */
  fires?: [number, number];
  surfers?: number;
}
export const BEACHES: Beach[] = [
  { city: 'San Francisco', from: [37.735, -122.5072], to: [37.7762, -122.5136], surf: 1.7, wall: { road: /^(Upper )?Great Highway/, from: 0.72, to: 0.985 }, fires: [0.62, 0.74], surfers: 9 },
  { city: 'San Francisco', from: [37.8288, -122.5352], to: [37.8328, -122.5398], surf: 1.5, surfers: 4 },
  { city: 'San Francisco', from: [37.7902, -122.4853], to: [37.7974, -122.4797], surf: 0.7 },
];
