import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { brotliCompressSync, constants } from 'node:zlib';
import type { BufferGeometry } from 'three';
import { expect, test } from 'vitest';
import { farFigure, figureGeometry, FIGURES } from '../src/modules/figures.ts';
import { CAR_KINDS, carGeometry, farCar } from '../src/modules/vehicles.ts';

/** There can be hundreds of these on screen, so a few extra triangles each add up fast. */
const triangles = (g: BufferGeometry) => (g.index ?? g.getAttribute('position')).count / 3;

test('people stay cheap to draw', () => {
  for (const f of FIGURES) {
    expect(triangles(farFigure(f))).toBeLessThan(260);
    expect(triangles(figureGeometry(f, 0.05))).toBeLessThan(4000);
  }
}, 60_000);

test('cars stay cheap to draw', () => {
  for (const kind of CAR_KINDS) {
    expect(triangles(farCar(kind))).toBeLessThan(600);
    expect(triangles(carGeometry(kind))).toBeLessThan(3500);
  }
});

test('no district is too much to download', () => {
  for (const id of readdirSync('world/places')) {
    const folder = `world/places/${id}`;
    if (!existsSync(`${folder}/features.json`)) continue;
    const size = readdirSync(folder).filter((f) => f.endsWith('.json')).reduce((sum, f) => sum + brotliCompressSync(readFileSync(`${folder}/${f}`), { params: { [constants.BROTLI_PARAM_QUALITY]: 4 } }).length, 0);
    expect(size / 1e6, `${id}, in megabytes`).toBeLessThan(3);
  }
}, 120_000);
