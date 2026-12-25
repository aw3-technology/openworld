import { away, type Block, contains, Inside, square } from '../geo/geometry.ts';
import { groundAt } from '../geo/terrain.ts';
import type { Building, Features, Place, Terrain } from '../geo/types.ts';

export interface Solid {
  building: Building;
  /** Sea-level heights of its bottom and top. */
  bottom: number;
  top: number;
  box: [west: number, south: number, east: number, north: number];
}

/** What's in the way, and what's underfoot. Shared by walking and by building the city. */
export class Solids {
  list: Solid[];
  private grid = new Map<number, Solid[]>();
  private place: Place;
  /** Low walls, hedges and tables that aren't buildings. */
  blocks: Block[] = [];
  /** Dry land, piers included. */
  land: Inside;
  private terrain: Terrain;

  constructor(place: Place, features: Features, terrain: Terrain) {
    this.place = place;
    this.land = new Inside(features.land);
    this.terrain = terrain;
    this.list = features.buildings.map((building) => {
      const ring = building.rings[0];
      const xs = ring.map((p) => p[0]);
      const ys = ring.map((p) => p[1]);
      const ground = building.ground ?? this.ground(...ring[0]);
      const bottom = building.base > 0 ? ground + building.base : Math.min(ground, ...ring.map((p) => this.ground(...p))) - 0.3;
      return { building, bottom, top: ground + building.height, box: [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)] };
    });
    for (const s of this.list) {
      for (let x = Math.floor(s.box[0] / 30); x <= Math.floor(s.box[2] / 30); x++) {
        for (let y = Math.floor(s.box[1] / 30); y <= Math.floor(s.box[3] / 30); y++) {
          const key = square(x, y);
          if (!this.grid.has(key)) this.grid.set(key, []);
          this.grid.get(key)!.push(s);
        }
      }
    }
  }

  /** Height of the ground above sea level. */
  ground(east: number, north: number): number {
    return groundAt(this.terrain, east, north);
  }

  /** The building at a point, if any. Height is above sea level. */
  solidAt(east: number, north: number, height: number): Building | null {
    for (const { building: b, box, bottom, top } of this.grid.get(square(east / 30, north / 30)) ?? []) {
      if (east < box[0] || east > box[2] || north < box[1] || north > box[3]) continue;
      if (height < bottom || height > top) continue;
      if (contains(b.rings[0], east, north) && !b.rings.slice(1).some((h) => contains(h, east, north))) return b;
    }
    return null;
  }

  canStand(east: number, north: number): boolean {
    if (Math.hypot(east, north) > this.place.radius - 1) return false;
    return !this.solidAt(east, north, this.ground(east, north) + 1) && this.land.has(east, north) && !this.blocks.some((b) => away(b, east, north) < 0.15);
  }
}
