import type { Building, Facade } from '../geo/types.ts';
import { hash } from '../sim/movers.ts';

/** Height of a storey, in metres. */
export const FLOOR = 3.6;

export const FACADES: Record<Facade, { style: number; colors: string[] }> = {
  windows: { style: 0, colors: ['#8d5040', '#b9a88e', '#7c4638', '#a8937a', '#9d968a', '#94694f', '#b7b0a2'] },
  glass: { style: 1, colors: ['#8b9298', '#6f767c', '#a3a8ab', '#5c636a'] },
  bands: { style: 2, colors: ['#a9a297', '#96928a', '#b8b1a4', '#85817a', '#9c8f80'] },
};
/** Painted stucco and timber, for buildings a few floors high. */
const PAINTED = ['#c9bfa9', '#b8b6ae', '#d0cabd', '#a9b3b5', '#bba98f', '#b0b59f', '#c4a894', '#9fa6ae', '#cfc4a4', '#a8695a'];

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

/** Its recorded colour, or one that suits it. */
export function colorOf(b: Building, i: number): string {
  const { key, low, facade } = look(b, i);
  const colors = low && facade === 'windows' && hash(key + 7) < 0.8 ? PAINTED : FACADES[facade].colors;
  return b.color ?? colors[Math.floor(hash(key + 3) * colors.length)];
}
