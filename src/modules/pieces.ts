import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import type { Built, Piece } from '../net/shared.ts';
import { merge, moverMaterial, piece } from '../scene/shapes.ts';
import { hash } from '../sim/movers.ts';
import { cafeTable, parasol, stall, withCoat, cone } from './folk.ts';
import { shape } from './flora.ts';
import type { Layer, Moment } from './layer.ts';
import { label } from './others.ts';
import { Scatter, type Spot } from './scatter.ts';

const box = (w: number, h: number, d: number, x: number, y: number, z: number, color = '#ffffff', coat = false, glow?: string) => piece(new THREE.BoxGeometry(w, h, d).translate(x, y, z), { color, coat, shine: 0.15, glow });
const rod = (r: number, h: number, x: number, y: number, z: number, color: string, r2 = r) => piece(new THREE.CylinderGeometry(r2, r, h, 12).translate(x, y, z), { color, shine: 0.3 });
/** A tree from the city's own shapes, with leaves that take the chosen colour. */
const tree = (form: Parameters<typeof shape>[0], tall: number) => {
  const g = shape(form, 0.5).scale(tall / 10, tall / 10, tall / 10);
  const uv = g.getAttribute('uv');
  const n = uv.count;
  const part = new Float32Array(n * 4);
  for (let i = 0; i < n; i++) part[i * 4] = uv.getX(i) < 0.03 && uv.getY(i) < 0.03 ? 0 : 1;
  g.setAttribute('part', new THREE.BufferAttribute(part, 4));
  g.setAttribute('glow', new THREE.BufferAttribute(new Float32Array(n * 3), 3));
  return g;
};

/** Everything people can build with. White parts take the colour they choose. */
export const PIECES: Record<string, { name: string; color: string; make(): THREE.BufferGeometry; leafy?: boolean }> = {
  bench: { name: 'Bench', color: '#8a5a34', make: () => merge([box(0.5, 0.06, 1.8, 0, 0.46, 0, '#ffffff', true), box(0.06, 0.4, 1.8, -0.24, 0.75, 0, '#ffffff', true), ...[-0.7, 0.7].flatMap((z) => [box(0.46, 0.44, 0.06, 0, 0.22, z, '#2b2e33')])]) },
  table: { name: 'Café table', color: '#7a5a3c', make: cafeTable },
  parasol: { name: 'Parasol', color: '#b8432f', make: () => parasol('#ffffff', true) },
  stall: { name: 'Market stall', color: '#3f7f5a', make: () => stall('#ffffff', true) },
  lamp: { name: 'Street lamp', color: '#26282b', make: () => merge([rod(0.07, 3.6, 0, 1.8, 0, '#ffffff', 0.05), rod(0.18, 0.3, 0, 0.15, 0, '#ffffff'), piece(new THREE.SphereGeometry(0.22, 14, 10).translate(0, 3.75, 0), { color: '#fff4dc', glow: '#ffd9a0' })]) },
  planter: { name: 'Planter', color: '#b8673f', make: () => merge([box(0.7, 0.5, 1.5, 0, 0.25, 0, '#ffffff', true), ...Array.from({ length: 40 }, (_, i) => piece(new THREE.SphereGeometry(0.07 + hash(i) * 0.07, 5, 4).translate((hash(i * 3) - 0.5) * 0.6, 0.52 + hash(i * 7) * 0.25, (hash(i * 5) - 0.5) * 1.4), { color: ['#4f7f3f', '#6c9a4b', '#e0567a', '#f2c03c', '#4f7f3f'][i % 5] }))]) },
  tree: { name: 'Shade tree', color: '#7fa04c', leafy: true, make: () => tree('broad', 8) },
  palm: { name: 'Palm', color: '#86a055', leafy: true, make: () => tree('date', 9) },
  conifer: { name: 'Cypress', color: '#5f7c4c', leafy: true, make: () => tree('conifer', 9) },
  blossom: { name: 'Blossom tree', color: '#f7b9cf', leafy: true, make: () => tree('blossom', 6) },
  fence: { name: 'Fence', color: '#efece5', make: () => merge([...[0.35, 0.85].map((y) => box(0.05, 0.09, 2.4, 0, y, 0, '#ffffff', true)), ...Array.from({ length: 9 }, (_, i) => box(0.04, 1.1, 0.12, 0.04, 0.55, -1.12 + i * 0.28, '#ffffff', true))]) },
  arch: { name: 'Archway', color: '#d8d0c0', make: () => merge([box(0.6, 3, 0.6, 0, 1.5, -1.6, '#ffffff', true), box(0.6, 3, 0.6, 0, 1.5, 1.6, '#ffffff', true), piece(new THREE.TorusGeometry(1.6, 0.3, 10, 20, Math.PI).rotateY(Math.PI / 2).translate(0, 3, 0), { color: '#ffffff', coat: true })]) },
  block: { name: 'Block', color: '#c0493a', make: () => box(1, 1, 1, 0, 0.5, 0, '#ffffff', true) },
  ball: { name: 'Ball', color: '#2f6db8', make: () => piece(new THREE.SphereGeometry(0.5, 24, 16).translate(0, 0.5, 0), { color: '#ffffff', coat: true, shine: 0.6 }) },
  cone: { name: 'Traffic cone', color: '#f0561d', make: cone },
  ramp: { name: 'Skate ramp', color: '#b08a5c', make: () => {
    const s = new THREE.Shape([new THREE.Vector2(-1.5, 0), new THREE.Vector2(1.5, 0), new THREE.Vector2(1.5, 0.9)]);
    return piece(new THREE.ExtrudeGeometry(s, { depth: 2, bevelEnabled: false }).translate(0, 0, -1), { color: '#ffffff', coat: true });
  } },
  flag: { name: 'Flag', color: '#ffc42e', make: () => merge([rod(0.035, 4.5, 0, 2.25, 0, '#d9dde0'), box(1.5, 0.95, 0.02, 0.77, 3.95, 0, '#ffffff', true)]) },
  art: { name: 'Sculpture', color: '#c0493a', make: () => merge([box(1.2, 0.4, 1.2, 0, 0.2, 0, '#d8d4ca'), piece(new THREE.TorusKnotGeometry(0.55, 0.16, 90, 12).translate(0, 1.35, 0), { color: '#ffffff', coat: true, shine: 0.8 })]) },
};

/** What people have built here. */
export class Pieces implements Layer {
  object = new THREE.Group();
  private pools = new Map<string, Scatter>();
  private spots = new Map<string, { kind: string; spot: Spot; piece: Piece }>();
  private marks = new THREE.Group();
  private uploads = new Map<string, THREE.Object3D>();
  private floor: (e: number, n: number) => number;
  private hard: THREE.Material;
  private leaf: () => THREE.Material;

  constructor(floor: (e: number, n: number) => number, night: { value: number }, leaf: () => THREE.Material) {
    this.floor = floor;
    this.hard = moverMaterial(night);
    this.leaf = leaf;
    this.marks.visible = false;
    this.object.add(this.marks);
  }
  private spotOf(p: Piece): Spot {
    return { east: p.east, north: p.north, up: this.floor(p.east, p.north) + p.up, turn: p.turn, scale: p.size, tint: new THREE.Color(p.color) };
  }
  add(p: Piece) {
    if (!PIECES[p.kind]) return;
    let pool = this.pools.get(p.kind);
    if (!pool) {
      const { make, leafy } = PIECES[p.kind];
      const made = make();
      pool = new Scatter([], [{ geometry: leafy ? made : withCoat(made, 300), material: leafy ? this.leaf() : this.hard }], { range: 320, max: 300, step: 8 });
      this.pools.set(p.kind, pool);
      this.object.add(pool.object);
    }
    const spot = this.spotOf(p);
    this.spots.set(p.id, { kind: p.kind, spot, piece: p });
    pool.add(spot);
  }
  change(p: Piece) {
    const at = this.spots.get(p.id);
    if (!at) return;
    Object.assign(at.spot, this.spotOf(p), { matrix: undefined });
    at.piece = p;
    this.pools.get(at.kind)!.refresh();
  }
  remove(id: string) {
    const at = this.spots.get(id);
    if (!at) return;
    at.spot.gone = true;
    this.spots.delete(id);
    this.pools.get(at.kind)!.refresh();
  }
  nearest(e: number, n: number, reach: number, mine?: boolean): Piece | null {
    return [...this.spots.values()].filter((s) => mine === undefined || s.piece.mine === mine).map((s) => ({ p: s.piece, d: Math.hypot(s.piece.east - e, s.piece.north - n) })).filter((x) => x.d < reach).sort((a, b) => a.d - b.d)[0]?.p ?? null;
  }
  /** Outlines claimed blocks and pins notes, while you're building. */
  mark(b: Built, size: number) {
    for (const o of [...this.marks.children]) {
      o.removeFromParent();
      if (o instanceof THREE.Sprite) {
        o.material.map?.dispose();
        o.material.dispose();
      } else (o as THREE.Line).geometry.dispose();
    }
    for (const c of b.claims) {
      const pts: THREE.Vector3[] = [];
      for (let i = 0; i <= 40; i++) {
        const t = (i / 10) % 4;
        const k = t - Math.floor(t);
        const [x, y] = [[k, 0], [1, k], [1 - k, 1], [0, 1 - k]][Math.floor(t)];
        const [e, n] = [(c.x + x) * size, (c.y + y) * size];
        pts.push(new THREE.Vector3(e, this.floor(e, n) + 0.35, -n));
      }
      this.marks.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), new THREE.LineBasicMaterial({ color: c.mine ? '#ffc42e' : '#2f6db8' })));
      const tag = label(c.mine ? 'Your block' : `${c.by}’s block`, c.mine ? '#ffc42e' : '#dcebf9');
      const [e, n] = [(c.x + 0.5) * size, (c.y + 0.5) * size];
      tag.position.set(e, this.floor(e, n) + 5, -n);
      this.marks.add(tag);
    }
    for (const f of b.flags) {
      const tag = label(f.text, '#c0392b', '#ffffff');
      tag.position.set(f.east, this.floor(f.east, f.north) + 2.6, -f.north);
      this.marks.add(tag);
    }
  }
  set marking(on: boolean) {
    this.marks.visible = on;
  }
  /** Opens a model someone sent, sized as they asked. */
  async show(id: string, file: ArrayBuffer, at: { east: number; north: number; turn: number; size: number }) {
    if (this.uploads.has(id)) return;
    const { scene } = await new GLTFLoader().parseAsync(file, '');
    scene.position.set(at.east, this.floor(at.east, at.north), -at.north);
    scene.rotation.y = at.turn;
    scene.scale.setScalar(at.size);
    const extra: THREE.Object3D[] = [];
    scene.traverse((o) => {
      if (o instanceof THREE.Light || o instanceof THREE.Camera) extra.push(o);
      if (o instanceof THREE.Mesh) o.castShadow = o.receiveShadow = true;
    });
    for (const o of extra) o.removeFromParent();
    this.uploads.set(id, scene);
    this.object.add(scene);
  }
  update(now: Moment) {
    for (const p of this.pools.values()) p.update(now);
    for (const o of this.uploads.values()) o.visible = Math.hypot(o.position.x - now.focus.x, o.position.z - now.focus.z) < 900;
  }
}
