import * as THREE from 'three';
import type { Point } from '../geo/types.ts';
import { UN_PLAZA } from '../play/spots.ts';
import { cuboid, merge, moverMaterial, piece } from '../scene/shapes.ts';
import type { Layer, Site } from './layer.ts';

const STEEL = { color: '#c3c8cc', shine: 0.85 };

/** The ledges, blocks and rails at UN Plaza. */
export class SkatePlaza implements Layer {
  object: THREE.Mesh;

  constructor(site: Site) {
    // The same height as a board's wheels.
    const floor = (e: number, n: number) => site.floor(e, n) + (site.pavement(e, n) ? 0 : 0.155);
    const parts: THREE.BufferGeometry[] = [];
    const box = (w: number, h: number, d: number, x: number, y: number, z: number, look: Parameters<typeof piece>[1]) => piece(cuboid(w, h, d, x, y, z), look);
    for (const { at, along, long, wide, h, color } of UN_PLAZA.boxes) {
      const up = floor(...at);
      parts.push(...[
        box(long * 2 - 0.03, h - 0.015 + 0.3, wide * 2 - 0.03, 0, (h - 0.015 - 0.3) / 2, 0, { color: color ?? '#8b8e90', shine: 0.25 }),
        // Waxed steel along the edges.
        ...[-1, 1].map((k) => box(long * 2, 0.05, 0.05, 0, h - 0.025, k * (wide - 0.025), STEEL)),
        box(long * 2 - 0.06, 0.02, wide * 2 - 0.1, 0, h - 0.01, 0, { color: color ?? '#a3a5a4', shine: 0.35 }),
      ].map((g) => g.rotateY(Math.atan2(along[1], along[0])).translate(at[0], up, -at[1])));
    }
    for (const { a, b, h } of UN_PLAZA.rails) {
      const long = Math.hypot(b[0] - a[0], b[1] - a[1]);
      const mid: Point = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
      parts.push(...[
        box(long, 0.05, 0.07, 0, h - 0.025, 0, STEEL),
        ...[-1, 1].flatMap((k) => [box(0.06, h, 0.06, k * (long / 2 - 0.35), h / 2 - 0.03, 0, STEEL), box(0.36, 0.015, 0.36, k * (long / 2 - 0.35), 0.008, 0, STEEL)]),
      ].map((g) => g.rotateY(Math.atan2(b[1] - a[1], b[0] - a[0])).translate(mid[0], floor(...mid), -mid[1])));
    }
    this.object = new THREE.Mesh(merge(parts), moverMaterial(site.night, '#ffffff', { value: 0 }));
    this.object.castShadow = this.object.receiveShadow = true;
  }
}
