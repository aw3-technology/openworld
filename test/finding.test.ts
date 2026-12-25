import { readFileSync } from 'node:fs';
import { expect, test } from 'vitest';
import { toLatLon, toLocal } from '../src/geo/geometry.ts';
import { groundAt } from '../src/geo/terrain.ts';
import type { Details, Features, Place, Point, Road, Terrain } from '../src/geo/types.ts';
import { cityGround } from '../src/play/city-streets.ts';
import { measure, pointAt } from '../src/play/directions.ts';
import { around, climbOf, compass, corners, meant, ofKind, position, side, spoken, streetName } from '../src/play/finding.ts';
import { Streets } from '../src/play/streets.ts';

const read = <T>(n: string): T => JSON.parse(readFileSync(new URL(`../world/places/downtown-san-francisco/${n}.json`, import.meta.url), 'utf8'));
const [place, features, details, terrain] = [read<Place>('place'), read<Features>('features'), read<Details>('details'), read<Terrain>('terrain')];
const ground = (e: number, n: number) => groundAt(terrain, e, n);
const all = { spots: details.shops, props: details.props };
const at = (p: Point, q: Point) => Math.hypot(p[0] - q[0], p[1] - q[1]);

test('street names match however they’re written', () => {
  expect(streetName('Third St')).toBe('3rd street');
  expect(streetName('St Marys Ave')).toBe('st marys avenue');
  expect(streetName('Van Ness')).toBe('van ness');
});

test('two streets find the corner where they cross', () => {
  const ask = (text: string) => meant(text, { roads: features.roads, places: all, center: place.center, here: [0, 0] });
  const [corner] = ask('columbus and broadway');
  expect(corner.name).toBe('Columbus Avenue and Broadway');
  const [lat, lon] = toLatLon(place.center, corner.at);
  expect(lat).toBeCloseTo(37.7978, 2);
  expect(lon).toBeCloseTo(-122.4066, 2);
  expect(at(ask('Broadway & Columbus Ave')[0].at, corner.at)).toBeLessThan(40);
  // Side by side, so they never meet.
  expect(ask('Pine and Bush')).toEqual([]);
  expect(ask('and Bush')).toEqual([]);
});

test('corners need whole words and count a divided road once', () => {
  const road = (name: string, ...points: Point[]): Road => ({ kind: 'street', width: 8, name, points });
  const roads = [road('Bay Street', [0, 0], [100, 0]), road('Bayshore Boulevard', [0, 50], [100, 50]), road('Main Street', [50, -50], [100, 0]), road('Main Street', [120, -50], [100, 2]), road('Main Street', [100, 50], [100, 90])];
  expect(corners(roads, 'bay', 'main', [0, 0])).toHaveLength(1);
});

test('kinds of place come nearest first', () => {
  const here: Point = [-700, 300];
  const cafes = ofKind(all, 'nearest coffee', here);
  expect(cafes.length).toBeGreaterThan(20);
  for (let i = 1; i < cafes.length; i++) expect(at(cafes[i].at, here)).toBeGreaterThanOrEqual(at(cafes[i - 1].at, here));
  expect(ofKind(all, 'sushi', here).length).toBeGreaterThan(0);
  expect(ofKind(all, 'benches near me', here)[0].name).toBe('Bench');
  expect(ofKind(all, 'coit tower', here)).toEqual([]);
  expect(ofKind(all, 's', here)).toEqual([]);
});

test('positions are read, and only near by', () => {
  const [lat, lon] = toLatLon(place.center, [500, -250]);
  const p = position(`${lat}, ${lon}`, place.center)!;
  expect(at(p.at, [500, -250])).toBeLessThan(1);
  expect(position('51.5, -0.12', place.center)).toBeNull();
  expect(position('101 California', place.center)).toBeNull();
});

test('directions are given from where you’re looking', () => {
  expect(compass(-Math.PI / 2)).toBe('west');
  expect(side([0, 0], 0, [10, 0])).toBe('on your right');
  expect(side([0, 0], Math.PI, [10, 0])).toBe('on your left');
  expect(side([0, 0], Math.PI / 2, [-10, 0])).toBe('behind you');
});

test('it says which street you’re on and what’s near', () => {
  const [corner] = corners(features.roads, 'Columbus', 'Broadway', [0, 0]);
  const said = around({ features, details, here: corner.at, look: 0, ground });
  expect(said).toMatch(/^You’re on (Columbus Avenue|Broadway), at the corner of .+, facing north/);
  expect(said).not.toContain('Muni');
  expect(said.split('. ').length).toBeGreaterThan(3);
  expect(around({ features, details, here: [90_000, 0], look: 0, ground: () => 0 })).toBe('You’re facing north. Nothing with a name is close by.');
});

test('tracks aren’t streets', () => {
  const track: Road = { kind: 'rail', name: 'Muni F', width: 3, points: [[0, 0], [0, 50]] };
  const street: Road = { kind: 'street', name: 'Main Street', width: 8, points: [[0, 0], [50, 0]] };
  expect(around({ features: { ...features, roads: [track, street], buildings: [] }, details: null, here: [1, 1], look: 0, ground: () => 0 })).toMatch(/^You’re on Main Street, facing north\./);
});

test('avoiding hills climbs less', () => {
  const streets = new Streets(features.roads);
  const climb = (line: Point[]) => climbOf(line, measure(line), pointAt, ground);
  const [a, b] = [corners(features.roads, 'Powell', 'Post', [0, 0])[0].at, corners(features.roads, 'Columbus', 'Union', [0, 0])[0].at];
  const [over, round] = [streets.way(a, b, 'walk'), streets.way(a, b, 'walk', undefined, ground)];
  expect(round.found).toBe(true);
  expect(climb(round.line).up).toBeLessThan(climb(over.line).up);
  expect(climb(over.line).steepest).toBeGreaterThan(0.17);
  expect(climb(round.line).steepest).toBeLessThan(0.14);
  expect(measure(round.line).at(-1)!).toBeLessThan(measure(over.line).at(-1)! * 2);
});

test('distances are spoken in full', () => {
  expect(spoken('In 300 ft, turn left')).toBe('In 300 feet, turn left');
  expect(spoken('1.0 mi, about 21 min')).toBe('1 mile, about 21 minutes');
});

test('numbered streets cross in the Mission', () => {
  const there = (n: string) => JSON.parse(readFileSync(new URL(`../world/places/mission/${n}.json`, import.meta.url), 'utf8'));
  const { center } = there('place') as Place;
  const [c] = corners((there('features') as Features).roads, '18th', 'Valencia', [0, 0]);
  const [lat, lon] = toLatLon(center, c.at);
  expect(lat).toBeCloseTo(37.7617, 2);
  expect(lon).toBeCloseTo(-122.4214, 2);
});

test('parks, views and toilets are found by what they are', () => {
  const list: { name: string; kind: string; at: Point }[] = JSON.parse(readFileSync(new URL('../world/cities/san-francisco-spots.json', import.meta.url), 'utf8'));
  const spots = list.map((s) => ({ ...s, at: toLocal(place.center, ...s.at) }));
  const first = (text: string, here: Point) => ofKind({ spots }, text, here)[0];
  const twin = toLocal(place.center, 37.7544, -122.4477);
  expect(first('nearest hill', twin).name).toMatch(/Peak/);
  expect(first('beaches', toLocal(place.center, 37.7936, -122.4837)).name).toMatch(/Baker Beach/);
  expect(first('parks', toLocal(place.center, 37.7597, -122.4270)).name).toMatch(/Dolores/);
  for (const word of ['view', 'restroom', 'wc', 'playgrounds', 'water']) expect(first(word, twin), word).toBeDefined();
});

test('the city’s ground is read between its points', () => {
  const map = { center: place.center, west: -50, south: -50, step: 50, wide: 3, high: 3 };
  const ground = cityGround(map, [0, 0, 0, 0, 100, 200, 0, 0, 0], place.center);
  expect(ground(0, 0)).toBeCloseTo(10);
  expect(ground(25, 0)).toBeCloseTo(15);
  expect(ground(0, 25)).toBeCloseTo(5);
  expect(ground(9000, 0)).toBeCloseTo(20, 0);
});
