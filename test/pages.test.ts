import { readFileSync } from 'node:fs';
import { expect, test } from 'vitest';
import { buildAbout } from '../scripts/build-about.ts';
import { aboutHtml, type Landmark } from '../src/about.ts';
import type { Place } from '../src/geo/types.ts';

const root = new URL('../world/', import.meta.url);
const read = <T>(file: string): T => JSON.parse(readFileSync(new URL(file, root), 'utf8'));
const written = read<Record<string, { about?: string; sights?: string[] }>>('about.json');
const places = Object.keys(written).map((id) => read<Place>(`places/${id}/place.json`));
const about = buildAbout(places, root);

test('every sight is on the map, and every landmark has a page to go with it', () => {
  for (const [id, own] of Object.entries(written)) expect(about[id].sights, id).toHaveLength(own.sights?.length ?? 0);
  for (const l of read<Landmark[]>('landmarks.json')) expect(about[l.place].sights.some((s) => s.page === l.id), l.id).toBe(true);
}, 60_000);

test('no two places say the same thing', () => {
  for (const key of ['title', 'about'] as const) expect(new Set(Object.values(about).map((a) => a[key])).size).toBe(places.length);
});

test('names from the map can’t add markup to a page', () => {
  const html = aboutHtml('x', { name: '', title: '', about: '<script>', facts: '', sights: [{ name: '<img src=x>', at: [0, 0], look: 0 }], near: [] });
  expect(html).not.toMatch(/<script|<img/);
});
