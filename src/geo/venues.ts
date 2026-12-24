import type { Shop } from './types.ts';

const plain = (s: string) => s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace(/^the /, '').replace(/[^a-z0-9]/g, '');
/** Puts places with a building to themselves in with the shops. Some are on the map both ways, and the building wins. */
export function withPlaces(shops: Shop[], places: Shop[]): Shop[] {
  const named = new Map<string, Shop[]>();
  for (const p of places) named.set(plain(p.name), [...(named.get(plain(p.name)) ?? []), p]);
  return [...shops.filter((s) => !named.get(plain(s.name))?.some((p) => Math.hypot(p.at[0] - s.at[0], p.at[1] - s.at[1]) < 60)), ...places];
}
