/** Something round standing in the way, seen from above. Low things say how high they are, so you can jump over. */
export type Round = [east: number, north: number, radius: number, top?: number];
/** The outline of whoever is moving: half its length and half its width, about its middle. */
export interface Outline {
  east: number;
  north: number;
  /** Clockwise from north, in radians. */
  facing: number;
  long: number;
  wide: number;
}

/** How deep a round thing reaches into an outline, in metres. Below nought, they don't touch. */
export function depth({ east, north, facing, long, wide }: Outline, [e, n, radius]: Round): number {
  const [de, dn] = [e - east, n - north];
  const [s, c] = [Math.sin(facing), Math.cos(facing)];
  const x = Math.abs(de * s + dn * c) - long;
  const y = Math.abs(de * c - dn * s) - wide;
  return x > 0 || y > 0 ? radius - Math.hypot(Math.max(0, x), Math.max(0, y)) : radius + Math.min(-x, -y);
}
/** A long thing, such as a car, as a row of round ones. The angle is counterclockwise from east. */
export function row(east: number, north: number, angle: number, long: number, wide: number): Round[] {
  const reach = Math.max(0, long - wide);
  const count = Math.max(1, Math.ceil(reach / wide) + 1);
  return Array.from({ length: count }, (_, i) => {
    const at = count === 1 ? 0 : (i / (count - 1)) * 2 * reach - reach;
    return [east + Math.cos(angle) * at, north + Math.sin(angle) * at, wide];
  });
}

const CELL = 8;
/** Tree trunks, lamp posts and whatever else stands still, quick to look up. */
export class Posts {
  private cells = new Map<string, Round[]>();
  add(post: Round) {
    const key = `${Math.floor(post[0] / CELL)},${Math.floor(post[1] / CELL)}`;
    const list = this.cells.get(key);
    if (list) list.push(post);
    else this.cells.set(key, [post]);
  }
  /** The deepest any of them reaches into an outline that's `high` off the ground. */
  depth(o: Outline, high = 0): number {
    const reach = Math.hypot(o.long, o.wide) + 1;
    let most = -Infinity;
    for (let x = Math.floor((o.east - reach) / CELL); x <= Math.floor((o.east + reach) / CELL); x++) {
      for (let y = Math.floor((o.north - reach) / CELL); y <= Math.floor((o.north + reach) / CELL); y++) {
        for (const p of this.cells.get(`${x},${y}`) ?? []) if (high < (p[3] ?? Infinity) - 0.2) most = Math.max(most, depth(o, p));
      }
    }
    return most;
  }
}
