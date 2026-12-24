import type { Features, Place } from './geo/types.ts';

async function json<T>(path: string): Promise<T> {
  const res = await fetch(path);
  if (!res.ok) throw new Error(`${path} answered ${res.status}`);
  return res.json() as Promise<T>;
}

export const loadPlaces = () => json<Place[]>('/world/index.json');
export const loadFeatures = (id: string) => json<Features>(`/world/places/${encodeURIComponent(id)}/features.json`);
