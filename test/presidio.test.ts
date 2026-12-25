import { readFileSync } from 'node:fs';
import { beforeAll, describe, expect, it } from 'vitest';
import { contains } from '../src/geo/geometry.ts';
import { addQuarters, STYLES } from '../src/geo/presidio.ts';
import type { Building, Features, Place, Point } from '../src/geo/types.ts';
import { roofOver, slopes, wings } from '../src/scene/roof.ts';

const read = <T>(id: string, file: string): T => JSON.parse(readFileSync(new URL(`../world/places/${id}/${file}`, import.meta.url), 'utf8'));
const L: Point[] = [[0, 0], [30, 0], [30, 10], [10, 10], [10, 28], [0, 28]];

describe('roofs', () => {
  it('runs one ridge down each wing of an L, right into the corner', () => {
    const found = wings(L)!;
    expect(found).toHaveLength(2);
    expect(found.map((w) => w.half.map((v) => v * 2)).sort((a, b) => b[0] - a[0])).toEqual([[30, 10], [28, 10]]);
  });
  it('leaves round buildings alone', () => {
    expect(wings(Array.from({ length: 30 }, (_, i): Point => [Math.cos(i / 4.775) * 20, Math.sin(i / 4.775) * 20]))).toBeNull();
  });
  it.each([true, false])('faces every slope up and every end outwards (gabled: %s)', (gabled) => {
    const turned = L.map(([x, y]): Point => [x * 0.8 - y * 0.6, x * 0.6 + y * 0.8]);
    const { roof, ends } = slopes({ wings: wings(turned)!, eaves: 6, pitch: 0.5 }, gabled);
    const normals = (list: [number, number, number][]) => Array.from({ length: list.length / 3 }, (_, i) => {
      const [a, b, c] = list.slice(i * 3, i * 3 + 3);
      const [u, v] = [b.map((n, k) => n - a[k]), c.map((n, k) => n - a[k])];
      return { n: [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]], at: [0, 1, 2].map((k) => (a[k] + b[k] + c[k]) / 3) };
    }).filter(({ n }) => Math.hypot(...n) > 1e-6);
    expect(normals(roof).every(({ n }) => n[1] > 0)).toBe(true);
    expect(ends.length > 0).toBe(gabled);
    // A step out from the end of a wing is outside the house, unless that end runs into the other wing.
    const outside = normals(ends).filter(({ n, at }) => !contains(turned, at[0] + n[0] * 0.02, -(at[2] + n[2] * 0.02)));
    expect(outside.length).toBe(normals(ends).length);
  });
});

describe('the Presidio', () => {
  let buildings: Building[];
  beforeAll(() => {
    const features = read<Features>('golden-gate', 'features.json');
    addQuarters(read<Place>('golden-gate', 'place.json').center, features);
    buildings = features.buildings;
  });
  const of = (id: string) => buildings.find((b) => b.id === id)!;
  it('builds Montgomery Street in brick, and leaves the city and the forts alone', () => {
    expect(of('way/288340246').quarters).toBe('barracks');
    expect(of('relation/5504536').quarters).toBeUndefined();
    expect(of('way/288371295').quarters).toBeUndefined();
    expect(buildings.filter((b) => b.name?.startsWith('Battery') && b.quarters)).toEqual([]);
  });
  it('puts a pitched roof on nearly all of it, inside the height on record', () => {
    const post = buildings.filter((b) => b.quarters);
    expect(post.length).toBeGreaterThan(500);
    const roofs = post.map((b) => ({ b, roof: roofOver(b, 0, b.height) }));
    const flat = roofs.filter((r) => !r.roof);
    expect(flat.length / post.length, flat.slice(0, 5).map((r) => r.b.id).join()).toBeLessThan(0.12);
    for (const { b, roof } of roofs) if (roof) expect(roof.eaves + Math.max(...roof.wings.map((w) => w.half[1])) * roof.pitch, b.id).toBeCloseTo(b.height, 3);
  });
  it('uses every style', () => {
    for (const s of Object.keys(STYLES)) expect(buildings.some((b) => b.quarters === s), s).toBe(true);
  });
  it('marks the same buildings from the Marina', () => {
    const marina = read<Features>('marina', 'features.json');
    addQuarters(read<Place>('marina', 'place.json').center, marina);
    const both = marina.buildings.filter((b) => b.quarters && of(b.id));
    expect(both.length).toBeGreaterThan(20);
    expect(both.filter((b) => of(b.id).quarters !== b.quarters).length / both.length).toBeLessThan(0.05);
  });
});
