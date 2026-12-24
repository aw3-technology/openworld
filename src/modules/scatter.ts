import * as THREE from 'three';
import type { Layer, Moment } from './layer.ts';

export interface Spot {
  east: number;
  north: number;
  up: number;
  /** Radians, counterclockwise from east. */
  turn?: number;
  scale?: number;
  tint?: THREE.Color;
  /** Taken away for now. */
  gone?: boolean;
}
export interface Part {
  geometry: THREE.BufferGeometry;
  material: THREE.Material;
}

/**
 * Thousands of copies of one thing, drawing only those near the visitor.
 * The list is only rebuilt after moving a fair way, so standing still is free.
 */
export class Scatter implements Layer {
  object = new THREE.Group();
  private cells = new Map<string, Spot[]>();
  private meshes: THREE.InstancedMesh[];
  private last = new THREE.Vector3(Infinity, 0, 0);
  private range: number;
  private max: number;

  constructor(spots: Spot[], parts: Part[], { range = 200, max = 400, shadow = true } = {}) {
    this.range = range;
    this.max = max;
    for (const s of spots) {
      const key = `${Math.floor(s.east / range)},${Math.floor(s.north / range)}`;
      const cell = this.cells.get(key);
      if (cell) cell.push(s);
      else this.cells.set(key, [s]);
    }
    this.meshes = parts.map(({ geometry, material }) => {
      const m = new THREE.InstancedMesh(geometry, material, Math.max(1, this.max));
      m.castShadow = shadow;
      m.receiveShadow = true;
      m.frustumCulled = false;
      m.count = 0;
      return m;
    });
    this.object.add(...this.meshes);
  }

  /** Puts a new one down, or shows a change right away. */
  add(s: Spot) {
    const key = `${Math.floor(s.east / this.range)},${Math.floor(s.north / this.range)}`;
    this.cells.set(key, [...(this.cells.get(key) ?? []), s]);
    this.refresh();
  }
  refresh() {
    this.last.x = Infinity;
  }

  update({ focus }: Pick<Moment, 'focus'>) {
    if (Math.hypot(focus.x - this.last.x, focus.z - this.last.z) < this.range / 10) return;
    this.last.copy(focus);
    const [e, n] = [focus.x, -focus.z];
    const [x, y] = [Math.floor(e / this.range), Math.floor(n / this.range)];
    let near: { s: Spot; d: number }[] = [];
    for (let i = x - 1; i <= x + 1; i++) {
      for (let j = y - 1; j <= y + 1; j++) {
        for (const s of this.cells.get(`${i},${j}`) ?? []) {
          if (s.gone) continue;
          const d = Math.hypot(s.east - e, s.north - n);
          if (d < this.range) near.push({ s, d });
        }
      }
    }
    if (near.length > this.max) near = near.sort((a, b) => a.d - b.d).slice(0, this.max);
    const o = new THREE.Object3D();
    near.forEach(({ s }, i) => {
      o.position.set(s.east, s.up, -s.north);
      o.rotation.y = s.turn ?? 0;
      o.scale.setScalar(s.scale ?? 1);
      o.updateMatrix();
      for (const m of this.meshes) {
        m.setMatrixAt(i, o.matrix);
        const coat = m.geometry.getAttribute('coat');
        // Paintwork takes the colour on its own, so tyres and glass stay as they are.
        if (s.tint && coat) coat.setXYZW(i, s.tint.r, s.tint.g, s.tint.b, 0);
        else if (s.tint) m.setColorAt(i, s.tint);
      }
    });
    for (const m of this.meshes) {
      m.count = near.length;
      m.visible = near.length > 0;
      m.instanceMatrix.needsUpdate = true;
      if (m.geometry.attributes.coat) m.geometry.attributes.coat.needsUpdate = true;
      if (m.instanceColor) m.instanceColor.needsUpdate = true;
    }
  }
}
