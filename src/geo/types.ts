/** Metres east and north of the place's centre. */
export type Point = [east: number, north: number];
export type Ring = Point[];

export interface Place {
  id: string;
  name: string;
  region: string;
  /** Latitude, longitude. */
  center: [number, number];
  /** Metres. Everything in the place sits inside this circle. */
  radius: number;
  timezone: string;
  spawn: Point;
  /** Direction faced on arrival, in degrees clockwise from north. */
  heading: number;
  builders: string[];
  license: string;
  sources: string[];
}

/** Punched windows, curtain wall, or long bands of glass. */
export type Facade = 'windows' | 'glass' | 'bands';

export interface Building {
  /** OpenStreetMap reference, e.g. "way/123". */
  id: string;
  name?: string;
  height: number;
  base: number;
  /** True when the source had no height and the importer guessed. */
  estimated?: boolean;
  color?: string;
  facade?: Facade;
  /** Metres at the top that taper to a point. */
  spire?: number;
  /** Outer ring first, then holes. Rings are not closed. */
  rings: Ring[];
}

export type RoadKind = 'major' | 'street' | 'service' | 'path' | 'crossing' | 'rail';
export interface Road {
  kind: RoadKind;
  name?: string;
  width: number;
  oneway?: boolean;
  points: Point[];
}

export type AreaKind = 'green' | 'plaza' | 'water';
export interface Area {
  kind: AreaKind;
  ring: Ring;
}

export interface Features {
  land: Ring[];
  areas: Area[];
  roads: Road[];
  buildings: Building[];
  trees: Point[];
}
