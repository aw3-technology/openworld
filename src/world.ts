import type { Details, Features, Place, Terrain } from './geo/types.ts';

async function json<T>(path: string): Promise<T> {
  const res = await fetch(path);
  if (!res.ok) throw new Error(`${path} answered ${res.status}`);
  return res.json() as Promise<T>;
}

export const loadPlaces = () => json<Place[]>('/world/index.json');
export const loadTerrain = (id: string) => json<Terrain>(`/world/places/${encodeURIComponent(id)}/terrain.json`);
export const loadFeatures = (id: string) => json<Features>(`/world/places/${encodeURIComponent(id)}/features.json`);
/** Extra street life. Places can do without it. */
export const loadDetails = (id: string) => json<Details>(`/world/places/${encodeURIComponent(id)}/details.json`).catch(() => null);
