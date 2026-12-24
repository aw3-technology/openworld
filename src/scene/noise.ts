import * as THREE from 'three';
import { hash } from '../sim/movers.ts';

let texture: THREE.DataTexture | null = null;

/** A tiling texture of rounded, cloud-like billows. Baked once, then shared. */
export function billows(): THREE.DataTexture {
  if (texture) return texture;
  const size = 512;
  const sum = new Float32Array(size * size);
  let weight = 0;
  for (const [cells, amount] of [[6, 1], [13, 0.55], [27, 0.3], [55, 0.16]]) {
    weight += amount;
    const px: number[] = [];
    const py: number[] = [];
    for (let i = 0; i < cells * cells; i++) {
      px.push(hash(i * 1.37 + cells));
      py.push(hash(i * 2.11 + cells * 3 + 0.5));
    }
    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        const gx = (x / size) * cells;
        const gy = (y / size) * cells;
        const cx = Math.floor(gx);
        const cy = Math.floor(gy);
        let near = 9;
        for (let oy = -1; oy <= 1; oy++) {
          for (let ox = -1; ox <= 1; ox++) {
            const k = ((cy + oy + cells) % cells) * cells + ((cx + ox + cells) % cells);
            const dx = cx + ox + px[k] - gx;
            const dy = cy + oy + py[k] - gy;
            near = Math.min(near, dx * dx + dy * dy);
          }
        }
        sum[y * size + x] += amount * Math.max(0, 1 - near);
      }
    }
  }
  const data = new Uint8Array(size * size * 4);
  sum.forEach((v, i) => data.fill(Math.round((v / weight) * 255), i * 4, i * 4 + 4));
  texture = new THREE.DataTexture(data, size, size);
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  texture.magFilter = THREE.LinearFilter;
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  texture.generateMipmaps = true;
  texture.needsUpdate = true;
  return texture;
}
