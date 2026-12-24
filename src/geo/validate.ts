import type { AreaKind, Features, Place, RoadKind } from './types.ts';

const ROADS: RoadKind[] = ['major', 'street', 'service', 'path', 'crossing', 'rail'];
const AREAS: AreaKind[] = ['green', 'plaza', 'water'];

/** Everything wrong with a contributed place, in plain words. Empty means it can go live. */
export function validatePlace(folder: string, place: Place, f: Features): string[] {
  const problems: string[] = [];
  const need = (ok: unknown, message: string) => {
    if (!ok) problems.push(message);
  };
  need(/^[a-z0-9]+(-[a-z0-9]+)*$/.test(folder), 'folder name must be lowercase words joined by hyphens');
  need(place.id === folder, `id "${place.id}" must match the folder name`);
  need(place.name?.trim() && place.region?.trim(), 'name and region are required');
  const [lat, lon] = place.center ?? [];
  need(Math.abs(lat) <= 85 && Math.abs(lon) <= 180, 'center must be [latitude, longitude]');
  need(place.radius >= 50 && place.radius <= 1000, 'radius must be 50 to 1000 metres');
  need(place.license === 'ODbL-1.0', 'license must be ODbL-1.0');
  need(place.builders?.length && place.sources?.length, 'builders and sources are required');
  try {
    new Intl.DateTimeFormat('en', { timeZone: place.timezone });
  } catch {
    problems.push(`timezone "${place.timezone}" is not a known time zone`);
  }
  const keys = ['land', 'areas', 'roads', 'buildings', 'trees'] as const;
  for (const k of keys) need(Array.isArray(f[k]), `features.json needs a "${k}" list`);
  if (keys.some((k) => !Array.isArray(f[k]))) return problems;

  const limit = place.radius + 500;
  const good = (pts: unknown, min: number) =>
    Array.isArray(pts) &&
    pts.length >= min &&
    pts.every((p) => Array.isArray(p) && Number.isFinite(p[0]) && Number.isFinite(p[1]) && Math.hypot(p[0], p[1]) <= limit);
  need(good([place.spawn], 1) && Math.hypot(...place.spawn) < place.radius, 'spawn must be inside the place');
  need(f.land.length && f.land.every((r) => good(r, 3)), 'land has a bad outline');
  need(f.areas.every((r) => AREAS.includes(r.kind) && good(r.ring, 3)), 'an area has a bad kind or outline');
  need(good(f.trees, 0), 'a tree has a bad position');
  f.roads.forEach((r, i) => need(ROADS.includes(r.kind) && good(r.points, 2) && r.width > 0 && r.width < 60, `road ${i} has a bad kind, points or width`));
  for (const b of f.buildings) {
    need(b.rings?.length && b.rings.every((r) => good(r, 3)), `building ${b.id} has a bad outline`);
    need(b.height > b.base && b.base >= 0 && b.height < 1000, `building ${b.id} has an impossible height`);
    need(b.spire === undefined || (b.spire > 0 && b.spire <= b.height - b.base + 0.01), `building ${b.id} has a spire taller than itself`);
    need(b.facade === undefined || ['windows', 'glass', 'bands'].includes(b.facade), `building ${b.id} has an unknown facade`);
    need(b.color === undefined || /^#[0-9a-f]{6}$/i.test(b.color), `building ${b.id} needs a colour like #a1b2c3`);
  }
  return problems;
}
