import * as THREE from 'three';

/**
 * Landmarks are made by moving and turning hundreds of thousands of corners. three.js takes each one through
 * several calls that allow for every kind of list. These do the same sums straight on the usual kind.
 */
const usual = (a: THREE.BufferAttribute) => a.itemSize === 3 && !a.normalized && a.array instanceof Float32Array && a.array.length === a.count * 3;
const { applyMatrix4, applyNormalMatrix } = THREE.BufferAttribute.prototype;

export function move(this: THREE.BufferAttribute, m: THREE.Matrix4) {
  if (!usual(this)) return applyMatrix4.call(this, m);
  const list = this.array as Float32Array;
  const [a, b, c, d, e, f, g, h, i, j, k, l, o, p, q, r] = m.elements;
  for (let n = 0; n < list.length; n += 3) {
    const x = list[n], y = list[n + 1], z = list[n + 2];
    const w = 1 / (d * x + h * y + l * z + r);
    list[n] = (a * x + e * y + i * z + o) * w;
    list[n + 1] = (b * x + f * y + j * z + p) * w;
    list[n + 2] = (c * x + g * y + k * z + q) * w;
  }
  return this;
}

export function turn(this: THREE.BufferAttribute, m: THREE.Matrix3) {
  if (!usual(this)) return applyNormalMatrix.call(this, m);
  const list = this.array as Float32Array;
  const [a, b, c, d, e, f, g, h, i] = m.elements;
  for (let n = 0; n < list.length; n += 3) {
    const x = list[n], y = list[n + 1], z = list[n + 2];
    const u = a * x + d * y + g * z;
    const v = b * x + e * y + h * z;
    const w = c * x + f * y + i * z;
    const s = 1 / (Math.sqrt(u * u + v * v + w * w) || 1);
    list[n] = u * s;
    list[n + 1] = v * s;
    list[n + 2] = w * s;
  }
  return this;
}

THREE.BufferAttribute.prototype.applyMatrix4 = move;
THREE.BufferAttribute.prototype.applyNormalMatrix = turn;

/** The same corners written out face by face, with no list of which is which. */
export function spread(g: THREE.BufferGeometry): THREE.BufferGeometry {
  if (!g.index) return g;
  if (Object.values(g.attributes).some((a) => !(a instanceof THREE.BufferAttribute) || !(a.array instanceof Float32Array))) return g.toNonIndexed();
  const order = g.index.array;
  const out = new THREE.BufferGeometry();
  for (const [name, from] of Object.entries(g.attributes)) {
    const size = from.itemSize;
    const list = from.array as Float32Array;
    const to = new Float32Array(order.length * size);
    if (size === 3) {
      for (let i = 0, k = 0; i < order.length; i++) {
        const at = order[i] * 3;
        to[k++] = list[at];
        to[k++] = list[at + 1];
        to[k++] = list[at + 2];
      }
    } else for (let i = 0, k = 0; i < order.length; i++) for (let c = 0; c < size; c++) to[k++] = list[order[i] * size + c];
    out.setAttribute(name, new THREE.BufferAttribute(to, size, from.normalized));
  }
  return out;
}
