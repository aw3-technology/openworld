/** Everything search engines and shared links read: a page for each place, the sitemap and structured data. */
import { existsSync, readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { type About, aboutHtml, escape, type Landmark, titleOf } from '../src/about.ts';
import { TOURS } from '../src/play/tours.ts';
import type { Place } from '../src/geo/types.ts';

const SITE = 'https://openworld.one';
const root = new URL('../', import.meta.url);
const world = <T>(file: string): T => JSON.parse(readFileSync(new URL(`public/world/${file}.json`, root), 'utf8'));
const data = (graph: object[]) => `<script type="application/ld+json">${JSON.stringify({ '@context': 'https://schema.org', '@graph': graph }).replaceAll('<', '\\u003c')}</script>`;
const card = (image: string, alt: string) =>
  `<meta property="og:image" content="${SITE}${image}" />\n    <meta property="og:image:width" content="1200" />\n    <meta property="og:image:height" content="630" />\n    <meta property="og:image:alt" content="${escape(alt)}" />`;

const maker = { '@type': 'Organization', '@id': `${SITE}/#maker`, name: 'AW3 Technology', url: 'https://aw3.tech' };
const app = {
  '@type': 'WebApplication', '@id': `${SITE}/#app`, name: 'OpenWorld', url: `${SITE}/`, image: `${SITE}/og.jpg`,
  description: 'An open-source 3D replica of Earth that runs in your browser and is built by the people in it. The first city is San Francisco.',
  applicationCategory: 'GameApplication', operatingSystem: 'Any', browserRequirements: 'Requires WebGL 2',
  isAccessibleForFree: true, offers: { '@type': 'Offer', price: '0', priceCurrency: 'USD' },
  license: 'https://www.gnu.org/licenses/agpl-3.0.html', sameAs: ['https://github.com/aw3-technology/openworld'], publisher: { '@id': maker['@id'] },
};
const homeData = () => data([{ '@type': 'WebSite', '@id': `${SITE}/#site`, name: 'OpenWorld', alternateName: 'openworld.one', url: `${SITE}/`, publisher: { '@id': maker['@id'] } }, maker, app]);

const picture = (id: string) => (existsSync(new URL(`public/shots/places/${id}.jpg`, root)) ? `/shots/places/${id}.jpg` : '/og.jpg');

const small = (id: string) => (existsSync(new URL(`public/shots/places/${id}.webp`, root)) ? `/shots/places/${id}.webp` : picture(id));

/** Fills in the parts of a page that come from the world. */
export function fill(html: string): string {
  return html
    .replace('<!-- card -->', () => card('/og.jpg', 'OpenWorld, an open-source 3D replica of Earth'))
    .replace('<!-- data -->', homeData)
    .replace('<!-- places -->', () => {
      const about = world<Record<string, About>>('about');
      const items = world<Place[]>('index').map((p) => `<li><a href="/place/${p.id}"><img src="${small(p.id)}" alt="" width="640" height="336" loading="lazy" /><span>${escape(about[p.id].name)}</span></a></li>`);
      return `<section id="places" class="build places">\n        <h2>Places you can go</h2>\n        <p class="lead">These districts join up, so you can cross from one to the next without stopping.</p>\n        <ul>${items.join('\n          ')}</ul>\n        <p class="aside">Looking for something you know? See <a href="/see">landmarks and tours</a>.</p>\n      </section>`;
    });
}

function swap(html: string, from: RegExp | string, to: string): string {
  const out = html.replace(from, () => to);
  if (out === html) throw new Error(`A place's page has nowhere to put: ${to.slice(0, 80)}`);
  return out;
}

/** The home page, turned into a place's own. */
export function placePage(home: string, p: Place, a: About): string {
  const url = `${SITE}/place/${p.id}`;
  const [title, text] = [escape(titleOf(a)), escape(a.about)];
  let h = swap(home, /<title>.*?<\/title>/, `<title>${title}</title>`);
  h = swap(h, /<meta name="description"[^>]*>/, `<meta name="description" content="${text}" />`);
  h = swap(h, /<meta property="og:title"[^>]*>/, `<meta property="og:title" content="${title}" />`);
  h = swap(h, /<meta property="og:description"[^>]*>/, `<meta property="og:description" content="${text}" />`);
  h = swap(h, /<meta property="og:url"[^>]*>/, `<meta property="og:url" content="${url}" />`);
  h = swap(h, /<link rel="canonical"[^>]*>/, `<link rel="canonical" href="${url}" />`);
  h = swap(h, /<meta property="og:image" [\s\S]*?<meta property="og:image:alt"[^>]*>/, card(picture(p.id), `${p.name} in OpenWorld`));
  h = swap(h, /<script type="application\/ld\+json">.*?<\/script>/, data([
    { '@type': 'WebPage', '@id': url, url, name: a.title, description: a.about, isPartOf: { '@id': `${SITE}/#site` }, primaryImageOfPage: SITE + picture(p.id), about: { '@type': 'Place', name: p.name, geo: { '@type': 'GeoCoordinates', latitude: p.center[0], longitude: p.center[1] } } },
    { '@type': 'BreadcrumbList', itemListElement: [{ '@type': 'ListItem', position: 1, name: 'OpenWorld', item: `${SITE}/` }, { '@type': 'ListItem', position: 2, name: p.name, item: url }] },
  ]));
  h = swap(h, '<!-- name -->', escape(p.name));
  h = swap(h, '<!-- about -->', aboutHtml(p.id, a));
  // The home page is still here for going back to Earth, but it isn't what this page is about.
  h = swap(h, /(<main id="landing"[^>]*>)([\s\S]*?)(<\/main>)/, '');
  const [, open, inside, close] = /(<main id="landing"[^>]*>)([\s\S]*?)(<\/main>)/.exec(home)!;
  return swap(h, '<div id="visit"', `${open}<template>${inside}</template>${close}\n    <script>document.querySelector('#landing > template').replaceWith(document.querySelector('#landing > template').content)</script>\n\n    <div id="visit"`);
}

/** A page of writing, made from the shell of one that's already built. */
function article(shell: string, path: string, title: string, text: string, image: [src: string, alt: string], graph: object[], body: string): string {
  const url = `${SITE}/${path}`;
  let h = swap(shell, /<title>.*?<\/title>/, `<title>${escape(title)}: OpenWorld</title>`);
  h = swap(h, /<meta name="description"[^>]*>/, `<meta name="description" content="${escape(text)}" />`);
  h = swap(h, /<meta property="og:title"[^>]*>/, `<meta property="og:title" content="${escape(title)}" />`);
  h = swap(h, /<meta property="og:description"[^>]*>/, `<meta property="og:description" content="${escape(text)}" />`);
  h = swap(h, /<meta property="og:url"[^>]*>/, `<meta property="og:url" content="${url}" />`);
  h = swap(h, /<link rel="canonical"[^>]*>/, `<link rel="canonical" href="${url}" />\n    ${data(graph)}`);
  h = swap(h, /<meta property="og:image" [\s\S]*?<meta property="og:image:alt"[^>]*>/, card(...image));
  return swap(h, /<main>[\s\S]*?<\/main>/, `<main>\n${body}\n    </main>`);
}
const head = (h1: string) => `      <div class="page-head"><h1>${escape(h1)}</h1></div>`;
const trail = (...steps: [name: string, path: string][]) => ({ '@type': 'BreadcrumbList', itemListElement: steps.map(([name, path], i) => ({ '@type': 'ListItem', position: i + 1, name, item: `${SITE}/${path}` })) });
const slug = (tour: { name: string }) => tour.name.replace(/^Tour: /, '').toLowerCase().replace(/[^a-z]+/g, '-');

/** Landmarks and tours: a page for each, and one that lists them. Returns their addresses. */
function writeSights(dist: URL, shell: string, about: Record<string, About>): string[] {
  const landmarks: Landmark[] = JSON.parse(readFileSync(new URL('world/landmarks.json', root), 'utf8'));
  const out: string[] = [];
  const put = (path: string, html: string) => {
    writeFileSync(new URL(`${path}.html`, dist), html);
    out.push(path);
  };
  for (const dir of ['see/', 'tours/']) mkdirSync(new URL(dir, dist), { recursive: true });
  const small = (l: Landmark) => `<li><a href="/see/${l.id}"><img src="/shots/see/${l.id}.webp" alt="" width="640" height="336" loading="lazy" /><span>${escape(l.name)}</span></a></li>`;
  const tours = TOURS.map((t) => ({ ...t, path: `tours/${slug(t)}`, short: t.name.replace(/^Tour: /, '') }));

  const listed = landmarks.filter((l) => {
    const sight = about[l.place]?.sights.find((s) => s.page === l.id);
    if (!sight) {
      console.warn(`${l.id} isn't among the sights of ${l.place}, so it has no page.`);
      return false;
    }
    const place = about[l.place];
    const image = `/shots/see/${l.id}.jpg`;
    const others = landmarks.filter((o) => o !== l && o.place === l.place).concat(landmarks.filter((o) => o.place !== l.place && place.near.some((n) => n.id === o.place))).slice(0, 3);
    const text = `${l.line} See it in 3D in your browser, free, and walk, drive or fly around it.`;
    put(`see/${l.id}`, article(shell, `see/${l.id}`, `${l.name} in 3D`, text, [image, `${l.name} in OpenWorld`], [
      { '@type': 'WebPage', url: `${SITE}/see/${l.id}`, name: `${l.name} in 3D`, description: text, isPartOf: { '@id': `${SITE}/#site` }, primaryImageOfPage: SITE + image, about: { '@type': 'TouristAttraction', name: l.name.replace(/^The /, '') } },
      trail(['OpenWorld', ''], ['Landmarks', 'see'], [l.name, `see/${l.id}`]),
    ], `${head(`${l.name}, in 3D.`)}
      <article class="prose">
<img src="${image}" alt="${escape(l.name)}, drawn in 3D in OpenWorld" width="1200" height="630" />
<p class="lead">${escape(l.line)}</p>
${l.text.map((p) => `<p>${escape(p)}</p>`).join('\n')}
<p><a class="button" href="/place/${l.place}#at=${sight.at.join(',')},${sight.look}">Go there</a></p>
<h2>How real is it?</h2>
<p>Its position and outline come from open data. Some of its details are modelled by hand or guessed, so treat it as a likeness. It’s part of <a href="/place/${l.place}">${escape(place.name)}</a>.</p>
<h2>See next</h2>
<div class="places"><ul>${others.map(small).join('')}</ul></div>
      </article>`));
    return true;
  });

  for (const t of tours) {
    const text = `${t.about}. A free guided tour of San Francisco in 3D, in your browser.`;
    put(t.path, article(shell, t.path, `${t.short}: a San Francisco tour in 3D`, text, ['/shots/see/coit-tower.jpg', 'San Francisco in OpenWorld'], [trail(['OpenWorld', ''], ['Landmarks and tours', 'see'], [t.short, t.path])], `${head(`${t.short}.`)}
      <article class="prose">
<p class="lead">${escape(t.about)}. Follow it on foot in your browser, with a question to answer at each stop.</p>
<p><a class="button" href="/place/downtown-san-francisco#tour=${t.id}">Start the tour</a></p>
<h2>The stops</h2>
${t.stops.map((s) => `<h3>${escape(s.name[0].toUpperCase() + s.name.slice(1))}</h3>\n<p>${escape(s.tell)}</p>\n<details><summary>Answer</summary><p>${escape(s.ask[0][0])}. ${escape(s.ask[0][1].replace(/^(Yes|Right)[.,] /, '').replace(/^./, (c) => c.toUpperCase()))}</p></details>`).join('\n')}
      </article>`));
  }

  const text = 'San Francisco’s landmarks in 3D, from the Golden Gate Bridge to Alcatraz, and guided tours you can follow in your browser.';
  put('see', article(shell, 'see', 'San Francisco landmarks and tours in 3D', text, ['/shots/see/fort-point.jpg', 'The Golden Gate Bridge in OpenWorld'], [trail(['OpenWorld', ''], ['Landmarks and tours', 'see'])], `${head('San Francisco’s landmarks, in 3D.')}
      <article class="prose">
<p class="lead">Pick one to read about it, then go and stand in front of it.</p>
<div class="places"><ul>${listed.map(small).join('')}</ul></div>
<h2>Guided tours</h2>
<ul>${tours.map((t) => `<li><a href="/${t.path}">${escape(t.short)}</a>: ${escape(t.about[0].toLowerCase() + t.about.slice(1))}</li>`).join('')}</ul>
      </article>`));
  return out;
}

/** A plain list of what's here, for software that looks for one. */
const guide = (places: Place[], about: Record<string, About>) => `# OpenWorld

> OpenWorld (openworld.one) is an open-source 3D replica of Earth that runs in your browser and is built by the people in it. The first city is San Francisco. It's free, needs no account, and is made by AW3 Technology.

Not connected to other projects called OpenWorld.

## Start here

- [About](${SITE}/about): what it is, how it's made and common questions
- [Docs](${SITE}/docs): controls, importing a place, file formats and extending the code
- [Compare](${SITE}/compare): how it differs from Google Earth, Streets GL and World Explorer
- [Landmarks and tours](${SITE}/see)
- [Source code](https://github.com/aw3-technology/openworld): AGPL-3.0, with world data under ODbL

## Places

${places.map((p) => `- [${p.name}](${SITE}/place/${p.id}): ${about[p.id].about}`).join('\n')}
`;

/** Writes each place's page, the landmarks and the sitemap into the finished site. */
export function writePages(dist: URL, pages: string[]) {
  const home = readFileSync(new URL('index.html', dist), 'utf8');
  const about = world<Record<string, About>>('about');
  const places = world<Place[]>('index');
  mkdirSync(new URL('place/', dist), { recursive: true });
  for (const p of places) writeFileSync(new URL(`place/${p.id}.html`, dist), placePage(home, p, about[p.id]));
  const sights = writeSights(dist, readFileSync(new URL('about.html', dist), 'utf8'), about);
  writeFileSync(new URL('llms.txt', dist), guide(places, about));
  const all = ['', ...places.map((p) => `place/${p.id}`), ...sights, ...pages];
  writeFileSync(new URL('sitemap.xml', dist), `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${all.map((u) => `  <url><loc>${SITE}/${u}</loc></url>`).join('\n')}\n</urlset>\n`);
}
