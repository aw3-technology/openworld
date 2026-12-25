import * as THREE from 'three';
import { expect, test } from 'vitest';
import { merge, piece, squeeze } from '../src/scene/shapes.ts';

test('packing painted pieces keeps every face, colour and light where it was', () => {
  const loose = merge([piece(new THREE.BoxGeometry(2, 3, 4).translate(5, 0, 0), { color: '#a5583f', shine: 0.6 }), piece(new THREE.SphereGeometry(1, 12, 8), { color: '#ffffff', glow: '#ffd890' })]);
  const tight = squeeze(loose.clone());
  const index = tight.getIndex()!;
  expect(index.count).toBe(loose.getAttribute('position').count);
  for (const name of ['position', 'normal', 'color', 'part', 'glow']) {
    const [a, b] = [loose.getAttribute(name), tight.getAttribute(name)];
    for (let i = 0; i < index.count; i++) for (let c = 0; c < a.itemSize; c++) expect(b.getComponent(index.getX(i), c)).toBeCloseTo(a.getComponent(i, c), 1.9);
  }
  const room = (g: THREE.BufferGeometry) => Object.values(g.attributes).reduce((s, a) => s + a.array.byteLength, g.getIndex()?.array.byteLength ?? 0);
  expect(room(tight)).toBeLessThan(room(loose) / 2.5);
});
