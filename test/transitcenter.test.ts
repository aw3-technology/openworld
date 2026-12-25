import { readFileSync } from 'node:fs';
import { expect, test } from 'vitest';
import { LandCover } from '../src/geo/cover.ts';
import { gondola, parkDeck, parkSitters, parkWalks } from '../src/modules/transitcenter.ts';
import { Decks } from '../src/scene/bridge.ts';

const load = (id: string, file: string) => JSON.parse(readFileSync(`world/places/${id}/${file}.json`, 'utf8'));
const place = load('downtown-san-francisco', 'place');

test('the gondola lets you off on the park, and back on the street', () => {
  const decks = new Decks(parkDeck(place));
  const up = gondola(place, 84.6, -384.7, false)!;
  expect(decks.at(...up.to)).toBeCloseTo(up.up, 0);
  const down = gondola(place, ...up.to, true)!;
  expect(decks.at(...down.to)).toBeNull();
  // From the street under the landing there's nothing to board.
  expect(gondola(place, ...up.to, false)).toBeNull();
});

test('everyone in the park is on the roof, not in the air beside it', () => {
  const decks = new Decks(parkDeck(place));
  for (const l of parkWalks(place)) for (const p of l.points) expect(decks.at(...p), p.join()).not.toBeNull();
  for (const s of parkSitters(place)) expect(decks.at(...s.at), s.at.join()).not.toBeNull();
});

test('districts without the transit centre get none of it', () => {
  expect(parkDeck(load('west-portal', 'place'))).toEqual([]);
});

test('a park on a roof leaves no grass on the street below', () => {
  const { buildings } = load('downtown-san-francisco', 'features');
  const cover = new LandCover(load('downtown-san-francisco', 'cover'));
  const before = cover.at(54, -498);
  expect(cover.clearUnder(buildings).at(54, -498)).toBe(1);
  expect(before).not.toBe(1);
});
