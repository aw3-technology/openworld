import type { Style } from './presidio.ts';
import type { Landmark, USES, Use } from './records.ts';

/** Metres east and north of the place's centre. */
export type Point = [east: number, north: number];
export type Ring = Point[];

export interface Place {
  id: string;
  name: string;
  region: string;
  /** Set when this is one district of a bigger city. Neighbours with the same city join up. */
  city?: string;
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
  /** Changes whenever any of the place's files do. Filled in when the world is published. */
  made?: string;
}

/** Punched windows, curtain wall, long bands of glass, or a workshop's big steel windows. */
export type Facade = 'windows' | 'glass' | 'bands' | 'works';

export interface Building {
  /** OpenStreetMap reference, e.g. "way/123". */
  id: string;
  name?: string;
  /** Metres above the building's own ground level. */
  height: number;
  base: number;
  /** Height above sea level of the ground it stands on. Shared by all its parts. */
  ground?: number;
  /** True when the source had no height and the importer guessed. */
  estimated?: boolean;
  color?: string;
  facade?: Facade;
  /** From the city's own records, where it publishes them. */
  year?: number;
  use?: (typeof USES)[Use];
  storeys?: number;
  units?: number;
  /** A real shop from the map trades here. Worked out on arrival. */
  store?: boolean;
  landmark?: Landmark;
  /** How the army built it, in the Presidio. Worked out on arrival. */
  quarters?: Style;
  /** Metres at the top that taper to a point. */
  spire?: number;
  /** Outer ring first, then holes. Rings are not closed. */
  rings: Ring[];
}

export type RoadKind = 'major' | 'street' | 'service' | 'path' | 'crossing' | 'rail';
export interface Road {
  kind: RoadKind;
  name?: string;
  /** Metres from kerb to kerb. */
  width: number;
  oneway?: boolean;
  points: Point[];
  /** Lanes running the way it's drawn, and against it. */
  lanes?: [ahead: number, back: number];
  /** A lane down the middle for turning left from either way. */
  turn?: boolean;
  /** Bike lanes on the left and right, 1 where there is one. */
  bike?: [left: number, right: number];
  /** Where cars may stand: side (-1 left, 1 right), from and to in metres along, and how far they stick out. */
  park?: [side: -1 | 1, from: number, to: number, deep: number][];
  /** Width of the pavement on the left and right, or 0 where there isn't one. */
  walk?: [left: number, right: number];
  /** A quiet street with no lines painted on it. */
  plain?: boolean;
}

export type AreaKind = 'green' | 'plaza' | 'water';
export interface Area {
  kind: AreaKind;
  ring: Ring;
}

/** Ground heights on a square grid centred on the place, south-west corner first. */
export interface Terrain {
  /** Metres between points. */
  step: number;
  /** Points along each side. */
  size: number;
  /** Tenths of a metre above sea level. */
  heights: number[];
  /** Where roads are cut into it. Worked out on arrival. */
  grade?: import('./grade.ts').Grade;
}

/** A road held up in the air. */
export interface Bridge {
  name: string;
  width: number;
  /** Decks stacked on top of each other. The points give the top one. */
  decks: number;
  /** East, north, and height above sea level. */
  points: [east: number, north: number, up: number][];
  /** Suspension towers and anchorages, in order. Cables hang between their tops. */
  supports?: { at: Point; top: number; anchor?: boolean; /** The map already has this tower, so only the cables are added. */ drawn?: boolean }[];
  /** Of the steel. Grey unless it says otherwise. */
  color?: string;
  /** Width of the footpath down each side. Without one, all the traffic runs one way. */
  walk?: number;
  /** Lights strung along its cables after dark. */
  strung?: boolean;
  /** "deco" towers step in as they rise, with a truss under the road. */
  style?: 'deco';
  /** Steel arches holding up the road, each from one foot to the other. */
  arches?: [Point, Point][];
}

export interface Features {
  land: Ring[];
  areas: Area[];
  roads: Road[];
  buildings: Building[];
  trees: Point[];
  /** Hand-placed, from the place's extras.json. */
  bridges?: Bridge[];
}

export type PropKind = 'hydrant' | 'bench' | 'bin' | 'postbox' | 'rack' | 'shelter' | 'stop' | 'signal' | 'station';
export type RouteKind = 'cable' | 'streetcar' | 'tram' | 'bus' | 'ferry';
export interface Route {
  kind: RouteKind;
  name: string;
  /** The number or letter on the front. */
  ref: string;
  color?: string;
  points: Point[];
  stops: Point[];
}

export interface Shop {
  name: string;
  kind: string;
  /** What a shop sells or a restaurant cooks, in OpenStreetMap's words. */
  sells?: string;
  at: Point;
  /** The way the shopfront faces, in degrees clockwise from north. */
  turn: number;
  width: number;
  /** The building it fills, for places that have one to themselves. */
  building?: string;
  /** How tall that building is, in metres. */
  height?: number;
  /** Made by hand, with its own sign. */
  signed?: boolean;
}
/** Street life from details.json. A place works without it. */
export interface Details {
  /** East, north, and the way it faces in degrees clockwise from north. */
  props: Partial<Record<PropKind, [east: number, north: number, turn: number][]>>;
  shops: Shop[];
  routes: Route[];
}

/** A whole city seen from a distance. Heights and buildings sit beside it in beyond.bin. */
export interface Sight {
  name: string;
  at: Point;
  face: Point;
  /** Height above the sea, for standing on a bridge. */
  up?: number;
}
export interface Beyond {
  /** Latitude and longitude that everything here is measured from. */
  center: [number, number];
  /** A square grid of ground heights, from the south-west corner. */
  west: number;
  south: number;
  step: number;
  wide: number;
  high: number;
  /** A coarser grid for the hills around the city. */
  around: { step: number; west: number; south: number; wide: number; high: number };
  /** Bridges between districts, seen from all of them. */
  bridges: Bridge[];
  /** Famous spots: where to stand, and which way to face. All in metres from the centre. */
  sights: Sight[];
  /** Metres to a pixel of the pictures. */
  pixel: number;
  /** Buildings by neighbourhood, biggest first, so distant ones can leave out the rest. */
  tiles: { middle: Point; from: number; count: number }[];
}

/** What the land is covered with, from cover.json. A place works without it. */
export interface Cover {
  source: string;
  /** Points along each side of the square, ten metres apart, from the south-west corner. */
  size: number;
  /** See packCover. */
  cells: string;
}

/** Trees with a known species, from trees.json. A place works without it. */
export interface StreetTrees {
  source: string;
  /** Scientific names. */
  species: string[];
  /** East, north, index into species, and trunk width in inches, or 0 when unknown. */
  trees: [east: number, north: number, species: number, trunk: number][];
}
