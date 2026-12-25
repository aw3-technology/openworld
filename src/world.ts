import { withPlaces } from './geo/venues.ts';
import type { About } from './about.ts';
import type { Records } from './geo/records.ts';
import type { Cover, Details, Features, Place, Shop, StreetTrees, Terrain } from './geo/types.ts';

async function json<T>(path: string): Promise<T> {
  const res = await fetch(path);
  if (!res.ok) throw new Error(`${path} answered ${res.status}`);
  return res.json() as Promise<T>;
}

export const loadPlaces = () => json<Place[]>('/world/index.json');
let about: Promise<Record<string, About> | null> | undefined;
/** What to say about each place. Asked for once. */
export const loadAbout = () => (about ??= json<Record<string, About>>('/world/about.json').catch(() => null));
export const loadTerrain = (id: string) => json<Terrain>(`/world/places/${encodeURIComponent(id)}/terrain.json`);
export const loadFeatures = (id: string) => json<Features>(`/world/places/${encodeURIComponent(id)}/features.json`);
/** Extra street life. Places can do without it. */
export async function loadDetails(id: string): Promise<Details | null> {
  const [details, places] = await Promise.all([
    json<Details>(`/world/places/${encodeURIComponent(id)}/details.json`).catch(() => null),
    json<Shop[]>(`/world/places/${encodeURIComponent(id)}/places.json`).catch(() => []),
  ]);
  return details && { ...details, shops: withPlaces(details.shops, places) };
}
/** Trees with a known species, where a city publishes them. */
export const loadTrees = (id: string) => json<StreetTrees>(`/world/places/${encodeURIComponent(id)}/trees.json`).catch(() => null);
/** What the land is covered with, from satellite pictures. */
export const loadCover = (id: string) => json<Cover>(`/world/places/${encodeURIComponent(id)}/cover.json`).catch(() => null);
/** What a city knows about its own buildings, where it says. */
export const loadRecords = (id: string) => json<Records>(`/world/places/${encodeURIComponent(id)}/records.json`).catch(() => null);
