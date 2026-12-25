import { expect, test } from 'vitest';
import { addRecords, addStores, lowerSheds, recordOf, type Records } from '../src/geo/records.ts';
import type { Building } from '../src/geo/types.ts';
import { colorOf, ERA, eraOf, look } from '../src/scene/look.ts';

const ring: Building['rings'] = [[[0, 0], [10, 0], [10, 10], [0, 10]]];
const make = (over: Partial<Building> = {}): Building => ({ id: 'way/1', height: 9, base: 0, rings: ring, ...over });
const records = (row: Records['buildings'][string]): Records => ({ source: '', buildings: { 'way/1': row }, landmarks: {} });

test('a measured height replaces a guess, but not one somebody mapped', () => {
  const [guess, mapped] = [make({ estimated: true }), make({ height: 12 })];
  addRecords([guess], records([6.4, 1908, 'SRES', 2, 1]));
  addRecords([mapped], records([6.4, 1908, 'SRES', 2, 1]));
  expect([guess.height, guess.estimated, guess.year, guess.use]).toEqual([6.4, undefined, 1908, 'home']);
  expect(mapped.height).toBe(12);
});

test('the hall round the foot of a tower is not given the height of the tower', () => {
  const tower = make({ id: 'way/2', height: 171, rings: [[[1, 1], [9, 1], [9, 9], [1, 9]]] });
  const [hall, alone] = [make({ estimated: true }), make({ estimated: true })];
  addRecords([hall, tower], records([161, 1983, 'COMO', 41, 0]));
  addRecords([alone], records([161, 1983, 'COMO', 41, 0]));
  expect(hall.height).toBe(9);
  expect(alone.height).toBe(161);
});

test('a building looks the same in every district, whatever its place in the list', () => {
  const b = make({ year: 1895, use: 'home' });
  expect(look(b, 3)).toEqual(look(b, 900));
  expect(colorOf(b, 3)).toBe(colorOf(b, 900));
});

test('nothing built before the war is a glass tower', () => {
  for (let i = 0; i < 200; i++) expect(look(make({ id: `way/${i}`, height: 90, year: 1927, use: 'office' }), i).facade).toBe('windows');
  expect(eraOf(1905)).toBe(ERA.victorian);
  expect(eraOf(undefined)).toBe(ERA.unknown);
});

test('homes have no shopfronts unless a real shop is there', () => {
  const homes = Array.from({ length: 100 }, (_, i) => make({ id: `way/${i}`, use: 'home', year: 1910 }));
  expect(homes.some((b, i) => look(b, i).shops)).toBe(false);
  const b = make({ use: 'home' });
  addStores([b], [{ name: 'Corner shop', kind: 'shop', at: [10.2, 5], turn: 90, width: 5 }]);
  expect(look(b, 0).shops).toBe(true);
});

test('says what is on record in plain words', () => {
  expect(recordOf(make({ year: 1900, use: 'flats', units: 6 }))).toBe('Flats, built around 1900, 6 homes.');
  expect(recordOf(make())).toBe('');
  expect(recordOf(make({ landmark: { name: 'Coit Tower', number: 165, style: 'Moderne', by: 'Arthur Brown, Jr.' } }))).toBe('San Francisco Landmark 165, Coit Tower. Style: Moderne. Designed by Arthur Brown, Jr.');
});

test('a kiosk on its own is low, but a small part of something bigger keeps its height', () => {
  const small = (e: number): Building['rings'] => [[[e, 0], [e + 4, 0], [e + 4, 4], [e, 4]]];
  const [kiosk, porch, house, known] = [make({ rings: small(50), estimated: true }), make({ rings: small(10), estimated: true }), make({ estimated: true }), make({ rings: small(80) })];
  lowerSheds([kiosk, porch, house, known]);
  expect([kiosk.height, porch.height, house.height, known.height]).toEqual([3.2, 9, 9, 9]);
});
