import { contains, signedArea } from './geometry.ts';
import type { Building, Cover, Point } from './types.ts';

/** Metres between points of the grid. */
export const COVER_STEP = 10;
export const BUILT = 1;
export const GRASS = 2;
export const SCRUB = 3;
export const WOOD = 4;
export const BARE = 5;
export const MARSH = 6;

/** Land cover in the colours of a map. */
export const MAP_COVER: Record<number, [number, number, number] | undefined> = { [GRASS]: [207, 226, 188], [SCRUB]: [203, 217, 178], [WOOD]: [182, 212, 160], [BARE]: [239, 229, 203], [MARSH]: [190, 217, 205] };

/** Two squares to a byte, then as text so it fits in a JSON file. */
export function packCover(cells: Uint8Array): string {
  let s = '';
  for (let i = 0; i < cells.length; i += 2) s += String.fromCharCode(cells[i] | ((cells[i + 1] ?? 0) << 4));
  return btoa(s);
}
export function unpackCover({ cells, size }: Cover): Uint8Array {
  const s = atob(cells);
  const out = new Uint8Array(size * size);
  for (let i = 0; i < out.length; i++) out[i] = (s.charCodeAt(i >> 1) >> (i & 1 ? 4 : 0)) & 15;
  return out;
}

/** What the land is covered with, by square. Everything is "built" where nobody knows. */
export class LandCover {
  readonly cells: Uint8Array;
  readonly size: number;
  constructor(cover: Cover | null) {
    this.size = cover?.size ?? 1;
    this.cells = cover ? unpackCover(cover) : new Uint8Array([BUILT]);
  }
  /** From above, a park on a roof looks like one on the ground. This takes them away from the streets underneath. */
  clearUnder(buildings: Building[]): this {
    const half = (this.size - 1) / 2;
    const [near, reach] = [[-12, 0, 12], 12];
    for (const { base = 0, rings: [ring] } of buildings) {
      if (base < 4 || Math.abs(signedArea(ring)) < 2000) continue;
      const [xs, ys] = [ring.map((p) => p[0]), ring.map((p) => p[1])];
      const cell = (v: number) => Math.min(this.size - 1, Math.max(0, Math.round(v / COVER_STEP + half)));
      for (let j = cell(Math.min(...ys) - reach); j <= cell(Math.max(...ys) + reach); j++) {
        for (let i = cell(Math.min(...xs) - reach); i <= cell(Math.max(...xs) + reach); i++) {
          const [e, n] = [(i - half) * COVER_STEP, (j - half) * COVER_STEP];
          if (near.some((x) => near.some((y) => contains(ring, e + x, n + y)))) this.cells[j * this.size + i] = BUILT;
        }
      }
    }
    return this;
  }
  /** Paves over bare patches that are known to be paved: round each point, out to a distance. */
  pave(spots: Point[], reach: number): this {
    const half = (this.size - 1) / 2;
    for (let k = 0; k < this.cells.length; k++) {
      if (this.cells[k] !== BARE) continue;
      const [e, n] = [((k % this.size) - half) * COVER_STEP, (Math.floor(k / this.size) - half) * COVER_STEP];
      if (spots.some((p) => Math.hypot(p[0] - e, p[1] - n) < reach)) this.cells[k] = BUILT;
    }
    return this;
  }
  at(east: number, north: number): number {
    const half = (this.size - 1) / 2;
    const [i, j] = [Math.round(east / COVER_STEP + half), Math.round(north / COVER_STEP + half)];
    return i < 0 || j < 0 || i >= this.size || j >= this.size ? BUILT : this.cells[j * this.size + i];
  }
}
