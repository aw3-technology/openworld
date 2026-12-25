/** Works out what each place's page says, from world/about.json and the place's own files. */
import { existsSync, readFileSync } from 'node:fs';
import type { About, Landmark } from '../src/about.ts';
import { signedArea, toLocal } from '../src/geo/geometry.ts';
import type { Features, Place, Point, StreetTrees } from '../src/geo/types.ts';

type Written = Record<string, { title?: string; about?: string; sights?: string[] }>;

const count = (n: number) => (n >= 1000 ? `About ${(Math.floor(n / 100) * 100).toLocaleString('en-US')}` : n >= 20 ? `About ${Math.floor(n / 10) * 10}` : `${n}`);

/** The spot on a street or path nearest to `goal`, and at least `back` metres from the middle of a building. */
function viewpoint(f: Features, middle: Point, back: number, goal = middle): Point {
  let best: Point = [middle[0], middle[1] - back];
  let least = Infinity;
  for (const road of f.roads) {
    for (let i = 1; i < road.points.length; i++) {
      const [a, b] = [road.points[i - 1], road.points[i]];
      const steps = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / 5));
      for (let s = 0; s <= steps; s++) {
        const p: Point = [a[0] + ((b[0] - a[0]) * s) / steps, a[1] + ((b[1] - a[1]) * s) / steps];
        const d = Math.hypot(p[0] - goal[0], p[1] - goal[1]);
        if (d < least && Math.hypot(p[0] - middle[0], p[1] - middle[1]) >= back) [best, least] = [p, d];
      }
    }
  }
  return best;
}

export function buildAbout(places: Place[], root: URL): Record<string, About> {
  const written: Written = JSON.parse(readFileSync(new URL('about.json', root), 'utf8'));
  const pages: Landmark[] = JSON.parse(readFileSync(new URL('landmarks.json', root), 'utf8'));
  const all: Record<string, About> = {};
  for (const p of places) {
    const read = <T>(file: string): T | null => {
      const url = new URL(`places/${p.id}/${file}.json`, root);
      return existsSync(url) ? JSON.parse(readFileSync(url, 'utf8')) : null;
    };
    const f = read<Features>('features')!;
    const trees = read<StreetTrees>('trees')?.trees.length ?? 0;
    const own = written[p.id] ?? {};
    const city = p.city ?? p.region;
    const sights = (own.sights ?? []).flatMap((name) => {
      const size = (r: Point[]) => Math.abs(signedArea(r));
      const [b] = f.buildings.filter((x) => x.name === name).sort((x, y) => size(y.rings[0]) - size(x.rings[0]));
      if (!b) {
        console.warn(`${p.id}: nothing is called “${name}” any more, so its page leaves it out.`);
        return [];
      }
      const ring = b.rings[0];
      const middle: Point = [ring.reduce((s, q) => s + q[0], 0) / ring.length, ring.reduce((s, q) => s + q[1], 0) / ring.length];
      const landmark = pages.find((l) => l.place === p.id && l.building === name);
      const reach = Math.max(...ring.map((q) => Math.hypot(q[0] - middle[0], q[1] - middle[1])));
      const back = reach + 8 + Math.min(60, b.height * 0.5);
      let at = viewpoint(f, middle, back);
      if (landmark?.from) {
        const [side, metres] = [(landmark.from[0] * Math.PI) / 180, landmark.from[1]];
        at = viewpoint(f, middle, reach + 8, [middle[0] + Math.sin(side) * metres, middle[1] + Math.cos(side) * metres]);
      }
      const look = Math.round((Math.atan2(middle[0] - at[0], middle[1] - at[1]) * 180) / Math.PI);
      return [{ name: name.replaceAll("'", '’'), at: at.map(Math.round) as Point, look, ...(landmark && { page: landmark.id }) }];
    });
    const near = places
      .filter((q) => q !== p && q.city && q.city === p.city)
      .map((q) => ({ id: q.id, name: q.name, far: Math.hypot(...toLocal(p.center, ...q.center)) }))
      .sort((a, b) => a.far - b.far).slice(0, 4).map(({ id, name }) => ({ id, name }));
    all[p.id] = {
      name: p.name,
      title: own.title ?? (p.name.includes(city) ? `${p.name} in 3D` : `${p.name}, ${city}, in 3D`),
      about: own.about ?? `${p.name}, ${p.region}, rebuilt in 3D from open map data.`,
      facts: `${count(f.buildings.length)} buildings${trees >= 20 ? ` and ${count(trees).toLowerCase()} street trees` : ''}, placed from open data. Walk, drive, sail or fly around them free in your browser.`,
      sights, near,
    };
  }
  return all;
}
