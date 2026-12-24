import * as THREE from 'three';
import { hash } from '../sim/movers.ts';

let shared: THREE.CanvasTexture | null = null;
/** A sprig of leaves, with a solid corner for bark. Drawn once, then shared. */
export function leaves(): THREE.CanvasTexture {
  if (shared) return shared;
  const size = 512;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const c = canvas.getContext('2d')!;
  for (let i = 0; i < 560; i++) {
    const r = Math.sqrt(hash(i * 3.3)) * size * 0.46;
    const a = hash(i * 5.7) * Math.PI * 2;
    c.save();
    c.translate(size / 2 + Math.cos(a) * r, size / 2 + Math.sin(a) * r);
    c.rotate(hash(i * 9.1) * Math.PI * 2);
    const v = Math.round(150 + hash(i * 2.3) * 105);
    c.fillStyle = `rgb(${v},${v},${Math.round(v * 0.9)})`;
    c.beginPath();
    c.ellipse(0, 0, size * 0.024, size * 0.0115, 0, 0, Math.PI * 2);
    c.fill();
    c.restore();
  }
  c.fillStyle = '#fff';
  c.fillRect(0, size - 24, 24, 24);
  const t = new THREE.CanvasTexture(canvas);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return (shared = t);
}

