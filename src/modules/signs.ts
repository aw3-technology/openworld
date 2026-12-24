import * as THREE from 'three';
import type { Details } from '../geo/types.ts';
import { hash } from '../sim/movers.ts';
import type { Layer, Moment, Site } from './layer.ts';

const [COLS, ROWS] = [4, 32];
const SLOTS = COLS * ROWS;
const RANGE = 130;
const BOARDS = ['#17191c', '#f3efe6', '#7d1f22', '#1c3a2e', '#1d2f52', '#e9e4d8', '#2b2320', '#b5452c', '#0f4c5c', '#d9a441'];
const FONTS = ['700 40px "Gabarito Variable"', '600 38px Georgia, serif', '700 36px "Helvetica Neue", Arial', '700 38px Futura, "Trebuchet MS"', 'italic 600 40px Georgia, serif', '800 36px "Avenir Next", Arial'];
const CLOTH = ['#7b2326', '#1f4a3a', '#22365c', '#2a2a2c', '#a5552e', '#d8cdb6'];

type Shop = Details['shops'][number];

/** Real shop names on their buildings. Only the nearest are drawn, all on one shared image. */
export class Signs implements Layer {
  object = new THREE.Group();
  private shops: { s: Shop; up: number }[];
  private slots: (number | null)[] = Array(SLOTS).fill(null);
  private last = new THREE.Vector3(Infinity, 0, 0);
  private canvas = document.createElement('canvas');
  private texture: THREE.CanvasTexture;
  private boards: THREE.InstancedMesh;
  private awnings: THREE.InstancedMesh;

  constructor(shops: Shop[], site: Site) {
    this.shops = shops.map((s) => {
      const a = (s.turn * Math.PI) / 180;
      return { s, up: site.floor(s.at[0] + Math.sin(a) * 1.5, s.at[1] + Math.cos(a) * 1.5) };
    });
    this.canvas.width = 512 * COLS;
    this.canvas.height = 64 * ROWS;
    this.texture = new THREE.CanvasTexture(this.canvas);
    this.texture.colorSpace = THREE.SRGBColorSpace;
    this.texture.anisotropy = 8;

    const board = new THREE.BoxGeometry(1, 1, 1).translate(0, 0, 0.5);
    board.setAttribute('slot', new THREE.InstancedBufferAttribute(Float32Array.from({ length: SLOTS }, (_, i) => i), 1));
    const face = new THREE.MeshStandardMaterial({ map: this.texture, roughness: 0.5 });
    face.onBeforeCompile = (s) => {
      s.uniforms.uNight = site.night;
      s.vertexShader = s.vertexShader
        .replace('#include <common>', '#include <common>\nattribute float slot; varying float vFront;')
        .replace('#include <uv_vertex>', `#include <uv_vertex>
          vFront = step(0.5, normal.z);
          vec2 inset = mix(vec2(0.01, 0.06), uv, vFront);
          vMapUv = (vec2(mod(slot, ${COLS}.0), floor(slot / ${COLS}.0)) + inset) / vec2(${COLS}.0, ${ROWS}.0);`);
      s.fragmentShader = s.fragmentShader
        .replace('#include <common>', '#include <common>\nuniform float uNight; varying float vFront;')
        .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += diffuseColor.rgb * uNight * vFront * 0.85;');
    };
    this.boards = new THREE.InstancedMesh(board, face, SLOTS);

    // A sloped cloth with a short hanging edge.
    const cloth = new THREE.BufferGeometry();
    const v = [[-0.5, 0, 0], [0.5, 0, 0], [0.5, -0.55, 1], [-0.5, -0.55, 1], [0.5, -0.78, 1], [-0.5, -0.78, 1]];
    const tris = [[0, 3, 2], [0, 2, 1], [3, 5, 4], [3, 4, 2]];
    cloth.setAttribute('position', new THREE.Float32BufferAttribute([...tris.flat().flatMap((i) => v[i]), 0, 0, 0, 0, 0, 0, 0, 0, 0].slice(0, 36), 3));
    cloth.computeVertexNormals();
    this.awnings = new THREE.InstancedMesh(cloth, new THREE.MeshStandardMaterial({ roughness: 0.95, side: THREE.DoubleSide }), SLOTS);
    for (const m of [this.boards, this.awnings]) {
      m.castShadow = m.receiveShadow = true;
      m.frustumCulled = false;
      for (let i = 0; i < SLOTS; i++) m.setMatrixAt(i, new THREE.Matrix4().makeScale(0, 0, 0));
    }
    this.object.add(this.boards, this.awnings);
  }

  private paint(slot: number, { name }: Shop, seed: number) {
    const c = this.canvas.getContext('2d')!;
    // The first row of slots is at the bottom of the image.
    const [x, y] = [(slot % COLS) * 512, (ROWS - 1 - Math.floor(slot / COLS)) * 64];
    const ground = BOARDS[Math.floor(hash(seed) * BOARDS.length)];
    const pale = new THREE.Color(ground).getHSL({ h: 0, s: 0, l: 0 }).l > 0.5;
    c.save();
    c.beginPath();
    c.rect(x, y, 512, 64);
    c.clip();
    c.fillStyle = ground;
    c.fillRect(x, y, 512, 64);
    c.fillStyle = pale ? '#26221e' : hash(seed + 5) < 0.25 ? '#f0c869' : '#f7f3ea';
    c.font = FONTS[Math.floor(hash(seed + 2) * FONTS.length)];
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    c.fillText(name, x + 256, y + 34, 484);
    c.restore();
  }

  update({ focus }: Moment) {
    if (Math.hypot(focus.x - this.last.x, focus.z - this.last.z) < 14) return;
    this.last.copy(focus);
    const near = this.shops
      .map(({ s }, i) => ({ i, d: Math.hypot(s.at[0] - focus.x, s.at[1] + focus.z) }))
      .filter((n) => n.d < RANGE)
      .sort((a, b) => a.d - b.d)
      .slice(0, SLOTS);
    const wanted = new Set(near.map((n) => n.i));
    const held = new Set(this.slots.filter((i) => i !== null && wanted.has(i)));
    const free = this.slots.flatMap((i, slot) => (i === null || !wanted.has(i) ? [slot] : []));
    const o = new THREE.Object3D();
    const hide = new THREE.Matrix4().makeScale(0, 0, 0);
    for (const slot of free) {
      if (this.slots[slot] === null) continue;
      this.slots[slot] = null;
      this.boards.setMatrixAt(slot, hide);
      this.awnings.setMatrixAt(slot, hide);
    }
    let painted = false;
    for (const { i } of near) {
      if (held.has(i)) continue;
      const slot = free.pop()!;
      const { s, up } = this.shops[i];
      this.slots[slot] = i;
      this.paint(slot, s, i + 1);
      painted = true;
      const a = (s.turn * Math.PI) / 180;
      const wide = Math.max(1.6, Math.min(s.width * 0.92, 1.2 + s.name.length * 0.2));
      o.position.set(s.at[0], up + 3.1, -s.at[1]);
      o.rotation.set(0, Math.PI - a, 0);
      o.scale.set(wide, wide / 8 + 0.12, 0.14);
      o.updateMatrix();
      this.boards.setMatrixAt(slot, o.matrix);
      const covered = s.kind !== 'bank' && hash(i + 40) < 0.42;
      o.position.y = up + 2.78;
      o.scale.set(covered ? wide + 0.2 : 0, covered ? 1 : 0, covered ? 1.15 : 0);
      o.updateMatrix();
      this.awnings.setMatrixAt(slot, o.matrix);
      this.awnings.setColorAt(slot, new THREE.Color(CLOTH[Math.floor(hash(i + 60) * CLOTH.length)]));
    }
    if (painted) this.texture.needsUpdate = true;
    this.boards.instanceMatrix.needsUpdate = this.awnings.instanceMatrix.needsUpdate = true;
    if (this.awnings.instanceColor) this.awnings.instanceColor.needsUpdate = true;
  }
}
