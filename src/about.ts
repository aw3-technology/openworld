import type { Point } from './geo/types.ts';

/** What a place says about itself, on its page and in its panel. Worked out when the world is published. */
export interface About {
  name: string;
  title: string;
  about: string;
  facts: string;
  /** Where to stand to see each sight, and which way to look, in degrees clockwise from north. */
  sights: { name: string; at: Point; look: number; page?: string }[];
  near: { id: string; name: string }[];
}

/** A sight with a page of its own, from world/landmarks.json. */
export interface Landmark {
  id: string;
  place: string;
  /** Its name on OpenStreetMap, which is also how world/about.json lists it. */
  building: string;
  name: string;
  line: string;
  /** The best side to see it from: degrees clockwise from north, and metres away. The nearest street will do if it's left out. */
  from?: [side: number, metres: number];
  text: string[];
}

export const homeTitle = 'OpenWorld: explore San Francisco in 3D, in your browser';
export const titleOf = (a: About) => `${a.title}: OpenWorld`;
export const escape = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);

export function aboutHtml(id: string, a: About): string {
  const list = (title: string, links: string[]) => (links.length ? `<h2>${title}</h2><ul>${links.map((l) => `<li>${l}</li>`).join('')}</ul>` : '');
  return `<p>${escape(a.about)}</p><p>${escape(a.facts)}</p>`
    + list('Go and see', a.sights.map((s) => `<a href="/place/${id}#at=${s.at.join(',')},${s.look}">${escape(s.name)}</a>${s.page ? `<a class="more" href="/see/${s.page}" aria-label="About ${escape(s.name)}">About</a>` : ''}`))
    + list('Nearby', a.near.map((n) => `<a href="/place/${n.id}">${escape(n.name)}</a>`));
}
