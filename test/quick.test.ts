import * as THREE from 'three';
import { expect, test } from 'vitest';

// Taken before the quick versions replace them.
const { applyMatrix4, applyNormalMatrix } = THREE.BufferAttribute.prototype;
const { move, spread, turn } = await import('../src/scene/quick.ts');

const shapes = () => [new THREE.BoxGeometry(1.3, 2.7, 0.4), new THREE.SphereGeometry(3.1, 17, 9), new THREE.ConeGeometry(0.7, 5, 11), new THREE.IcosahedronGeometry(2, 1)];
const moves = [
  new THREE.Matrix4().makeRotationY(1.234).setPosition(812.7, 3.3, -1450.2),
  new THREE.Matrix4().compose(new THREE.Vector3(-3, 0.1, 9), new THREE.Quaternion(0.1, 0.7, -0.3, 0.4).normalize(), new THREE.Vector3(1.7, -0.4, 22)),
  new THREE.Matrix4().makeScale(1, 0, 1),
];

test('moves and turns corners exactly as three.js does', () => {
  for (const m of moves) for (const [i, a] of shapes().entries()) {
    const b = shapes()[i];
    const n = new THREE.Matrix3().getNormalMatrix(m);
    move.call(a.attributes.position as THREE.BufferAttribute, m);
    applyMatrix4.call(b.attributes.position as THREE.BufferAttribute, m);
    turn.call(a.attributes.normal as THREE.BufferAttribute, n);
    applyNormalMatrix.call(b.attributes.normal as THREE.BufferAttribute, n);
    for (const k of ['position', 'normal']) expect(a.attributes[k].array).toEqual(b.attributes[k].array);
  }
});

test('leaves packed lists to three.js', () => {
  const packed = () => new THREE.BufferAttribute(new Int8Array([127, 0, 0, 0, -127, 0]), 3, true);
  const [a, b, n] = [packed(), packed(), new THREE.Matrix3().getNormalMatrix(moves[0])];
  turn.call(a, n);
  applyNormalMatrix.call(b, n);
  expect(a.array).toEqual(b.array);
});

test('spreads corners out as three.js does', () => {
  for (const g of shapes().filter((s) => s.index)) {
    const [a, b] = [spread(g), g.toNonIndexed()];
    expect(a.index).toBeNull();
    for (const k of Object.keys(b.attributes)) expect(a.attributes[k].array).toEqual(b.attributes[k].array);
  }
});
