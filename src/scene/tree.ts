import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { hash } from '../sim/movers.ts';
import { paint } from './shapes.ts';

/** A sprig of leaves, with a solid corner for bark. */
function sprig(): THREE.CanvasTexture {
  const size = 512;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const c = canvas.getContext('2d')!;
  for (let i = 0; i < 420; i++) {
    const r = Math.sqrt(hash(i * 3.3)) * size * 0.46;
    const a = hash(i * 5.7) * Math.PI * 2;
    c.save();
    c.translate(size / 2 + Math.cos(a) * r, size / 2 + Math.sin(a) * r);
    c.rotate(hash(i * 9.1) * Math.PI * 2);
    const v = Math.round(150 + hash(i * 2.3) * 105);
    c.fillStyle = `rgb(${v},${v},${Math.round(v * 0.9)})`;
    c.beginPath();
    c.ellipse(0, 0, size * 0.03, size * 0.0135, 0, 0, Math.PI * 2);
    c.fill();
    c.restore();
  }
  c.fillStyle = '#fff';
  c.fillRect(0, size - 24, 24, 24);
  const t = new THREE.CanvasTexture(canvas);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

export function treeMaterial(): THREE.MeshStandardMaterial {
  return new THREE.MeshStandardMaterial({ map: sprig(), alphaTest: 0.32, vertexColors: true, roughness: 0.9, side: THREE.DoubleSide });
}

/** A street tree about seven metres tall: a trunk, a few limbs, and sprigs all through the crown. */
export function treeShape(): THREE.BufferGeometry {
  const bark = (g: THREE.BufferGeometry) => {
    const uv = g.getAttribute('uv');
    for (let i = 0; i < uv.count; i++) uv.setXY(i, 0.015, 0.015);
    return paint(g.index ? g.toNonIndexed() : g, '#5b4c3f');
  };
  const parts: THREE.BufferGeometry[] = [bark(new THREE.CylinderGeometry(0.1, 0.19, 3.2, 8).translate(0, 1.6, 0))];
  for (let i = 0; i < 4; i++) {
    parts.push(bark(new THREE.CylinderGeometry(0.03, 0.08, 2.4, 5).translate(0, 1.2, 0).rotateZ(0.55).rotateY(i * 1.6).translate(0, 2.8, 0)));
  }
  const heart = new THREE.Vector3(0, 4.7, 0);
  for (let i = 0; i < 150; i++) {
    const a = hash(i * 1.9) * Math.PI * 2;
    const y = hash(i * 4.3) * 2 - 1;
    const r = Math.cbrt(0.25 + 0.75 * hash(i * 7.1));
    const flat = Math.sqrt(1 - y * y);
    const lump = 0.86 + 0.28 * hash(Math.floor(a * 1.4) + Math.floor(y * 2) * 7);
    const at = new THREE.Vector3(Math.cos(a) * flat * 2.15 * r * lump, y * 1.95 * r * lump, Math.sin(a) * flat * 2.15 * r * lump);
    const s = 1.15 + hash(i * 3.7) * 0.7;
    const g = new THREE.PlaneGeometry(s, s).toNonIndexed();
    g.rotateX(hash(i * 11.3) * 6.3).rotateY(hash(i * 13.7) * 6.3).translate(at.x + heart.x, at.y + heart.y, at.z + heart.z);
    // Light the crown as one soft shape rather than as separate cards.
    const n = at.clone().normalize();
    n.y += 0.35;
    n.normalize();
    const normal = g.getAttribute('normal');
    for (let k = 0; k < normal.count; k++) normal.setXYZ(k, n.x, n.y, n.z);
    // Stay clear of the solid corner kept for bark.
    const uv = g.getAttribute('uv');
    for (let k = 0; k < uv.count; k++) uv.setXY(k, 0.07 + uv.getX(k) * 0.93, 0.07 + uv.getY(k) * 0.93);
    const depth = 0.42 + 0.58 * r * (0.72 + 0.28 * y);
    parts.push(paint(g, '#a3bf6c', depth));
  }
  return mergeGeometries(parts);
}
