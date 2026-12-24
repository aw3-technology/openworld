import type { Building, Facade } from '../geo/types.ts';
import { hash } from '../sim/movers.ts';

/** Height of a storey, in metres. */
export const FLOOR = 3.6;

/** How a building is dressed when the map doesn't say. Shared, so trim matches the walls it sits on. */
export function look(b: Building, i: number): { key: number; tall: boolean; low: boolean; facade: Facade; shops: boolean; bays: boolean } {
  // Parts of one named building share a look.
  const key = b.name ? [...b.name].reduce((n, c) => (n * 31 + c.charCodeAt(0)) % 9973, 7) : i;
  const tall = b.height > 45;
  const low = b.height < 17 && !b.name;
  const facade = b.facade ?? (tall ? (hash(key) < 0.5 ? 'glass' : 'bands') : hash(key) < (low ? 0.92 : 0.65) ? 'windows' : 'bands');
  const grounded = b.base <= 0;
  const shops = grounded && b.height > 5 && (b.height > 20 ? hash(key + 11) < 0.8 : hash(key + 11) < 0.3);
  return { key, tall, low, facade, shops, bays: low && facade === 'windows' && grounded && hash(key + 31) < 0.7 };
}
