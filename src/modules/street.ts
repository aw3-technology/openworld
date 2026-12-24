import * as THREE from 'three';
import type { Details, Features, Point, Road } from '../geo/types.ts';
import { merge, moverMaterial, piece } from '../scene/shapes.ts';
import type { Layer, Moment, Site } from './layer.ts';
import { Scatter, type Spot } from './scatter.ts';

const [COLS, ROWS, POLES] = [4, 24, 48];
const SHORT: [RegExp, string][] = [[/ Street$/, ' ST'], [/ Avenue$/, ' AVE'], [/ Boulevard$/, ' BLVD'], [/ Alley$/, ' ALY'], [/ Place$/, ' PL'], [/ Court$/, ' CT'], [/ Lane$/, ' LN'], [/ Drive$/, ' DR'], [/ Terrace$/, ' TER'], [/ Road$/, ' RD'], [/^The /, '']];
export const shortName = (name: string) => SHORT.reduce((s, [r, to]) => s.replace(r, to), name).toUpperCase();

export interface Corner {
  at: Point;
  streets: { name: string; along: Point }[];
}
/** Everywhere two streets with different names meet. */
export function cornersOf(roads: Road[]): Corner[] {
  const seen = new Map<string, Corner>();
  for (const r of roads) {
    if (!r.name || (r.kind !== 'major' && r.kind !== 'street')) continue;
    r.points.forEach((p, i) => {
      const key = p.join();
      const c = seen.get(key) ?? { at: p, streets: [] };
      seen.set(key, c);
      if (c.streets.some((s) => s.name === r.name)) return;
      const o = r.points[i + 1] ?? r.points[i - 1];
      const len = Math.hypot(o[0] - p[0], o[1] - p[1]) || 1;
      c.streets.push({ name: r.name!, along: [(o[0] - p[0]) / len, (o[1] - p[1]) / len] });
    });
  }
  // Wide streets are drawn as two, which would put up two signs.
  const out: Corner[] = [];
  const near = new Map<string, Corner[]>();
  for (const c of seen.values()) {
    if (c.streets.length < 2) continue;
    const key = c.streets.map((s) => s.name).sort().join('|');
    const twins = near.get(key) ?? [];
    if (twins.some((t) => Math.hypot(t.at[0] - c.at[0], t.at[1] - c.at[1]) < 45)) continue;
    near.set(key, [...twins, c]);
    out.push(c);
  }
  return out;
}

/** Street name signs. The names are painted on one shared image as you come near. */
class NameSigns implements Layer {
  object = new THREE.Group();
  private corners: { c: Corner; at: Point; up: number }[] = [];
  private blades: THREE.InstancedMesh;
  private posts: THREE.InstancedMesh;
  private canvas = document.createElement('canvas');
  private texture: THREE.CanvasTexture;
  private last = new THREE.Vector3(Infinity, 0, 0);
  private held: string[] = [];

  constructor(roads: Road[], site: Site) {
    for (const c of cornersOf(roads)) {
      search: for (let d = 5; d < 16; d += 1) {
        for (const a of [0.8, 2.37, 3.94, 5.5]) {
          const at: Point = [c.at[0] + Math.cos(a) * d, c.at[1] + Math.sin(a) * d];
          if (!site.pavement(...at)) continue;
          this.corners.push({ c, at, up: site.floor(...at) });
          break search;
        }
      }
    }
    this.canvas.width = 256 * COLS;
    this.canvas.height = 48 * ROWS;
    this.texture = new THREE.CanvasTexture(this.canvas);
    this.texture.colorSpace = THREE.SRGBColorSpace;
    this.texture.anisotropy = 8;
    const slots = POLES * 2;
    const blade = new THREE.BoxGeometry(1.25, 0.234, 0.02).translate(0.66, 0, 0);
    blade.setAttribute('slot', new THREE.InstancedBufferAttribute(Float32Array.from({ length: slots }, (_, i) => i), 1));
    const face = new THREE.MeshStandardMaterial({ map: this.texture, roughness: 0.4 });
    face.onBeforeCompile = (s) => {
      s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute float slot;').replace('#include <uv_vertex>', `#include <uv_vertex>
        vMapUv = (vec2(mod(slot, ${COLS}.0), floor(slot / ${COLS}.0)) + mix(vec2(0.01, 0.03), uv, step(0.5, abs(normal.z)))) / vec2(${COLS}.0, ${ROWS}.0);`);
    };
    this.blades = new THREE.InstancedMesh(blade, face, slots);
    this.posts = new THREE.InstancedMesh(merge([piece(new THREE.CylinderGeometry(0.035, 0.04, 3.3, 8).translate(0, 1.65, 0), { color: '#7f8589', shine: 0.5 })]), moverMaterial(site.night, '#ffffff', { value: 0 }), POLES);
    for (const m of [this.blades, this.posts]) {
      m.frustumCulled = false;
      m.castShadow = true;
      m.count = 0;
      this.object.add(m);
    }
  }
  private paint(slot: number, name: string) {
    const g = this.canvas.getContext('2d')!;
    const [x, y] = [(slot % COLS) * 256, (ROWS - 1 - Math.floor(slot / COLS)) * 48];
    g.fillStyle = '#f5f5f0';
    g.fillRect(x, y, 256, 48);
    g.strokeStyle = g.fillStyle = '#16181a';
    g.lineWidth = 2;
    g.strokeRect(x + 4, y + 4, 248, 40);
    g.font = '700 30px "Helvetica Neue", Arial, sans-serif';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText(shortName(name), x + 128, y + 26, 232);
  }
  update({ focus }: Moment) {
    if (Math.hypot(focus.x - this.last.x, focus.z - this.last.z) < 12) return;
    this.last.copy(focus);
    const near = this.corners
      .map((k) => ({ k, d: Math.hypot(k.at[0] - focus.x, k.at[1] + focus.z) }))
      .filter((n) => n.d < 160)
      .sort((a, b) => a.d - b.d)
      .slice(0, POLES);
    const o = new THREE.Object3D();
    let painted = false;
    near.forEach(({ k }, i) => {
      o.position.set(k.at[0], k.up, -k.at[1]);
      o.rotation.y = 0;
      o.updateMatrix();
      this.posts.setMatrixAt(i, o.matrix);
      for (const j of [0, 1]) {
        const { name, along } = k.c.streets[j];
        const slot = i * 2 + j;
        if (this.held[slot] !== name) {
          this.held[slot] = name;
          this.paint(slot, name);
          painted = true;
        }
        o.position.y = k.up + 2.95 + j * 0.27;
        o.rotation.y = Math.atan2(along[1], along[0]);
        o.updateMatrix();
        this.blades.setMatrixAt(slot, o.matrix);
      }
    });
    this.posts.count = near.length;
    this.blades.count = near.length * 2;
    this.posts.instanceMatrix.needsUpdate = this.blades.instanceMatrix.needsUpdate = true;
    if (painted) this.texture.needsUpdate = true;
  }
}

/** Buses in the city that run off overhead wires. */
const TROLLEY = /^(1|2|3|5|5R|6|14|21|22|24|30|31|33|41|45|49)$/;
const along = (line: Point[], every: number): { at: Point; dir: Point }[] => {
  const out: { at: Point; dir: Point }[] = [];
  for (let i = 1, carry = 0; i < line.length; i++) {
    const [a, b] = [line[i - 1], line[i]];
    const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (!len) continue;
    const dir: Point = [(b[0] - a[0]) / len, (b[1] - a[1]) / len];
    let d = carry;
    for (; d < len; d += every) out.push({ at: [a[0] + dir[0] * d, a[1] + dir[1] * d], dir });
    carry = d - len;
  }
  return out;
};

/** Wires over the trolleybuses and streetcars, the poles that hold them, and the slot the cable cars grip through. */
class Lines implements Layer {
  object = new THREE.Group();
  private poles: Scatter;

  constructor(f: Features, details: Details, site: Site) {
    const wires: number[] = [];
    const slot: number[] = [];
    const poles: Spot[] = [];
    const cable = new Set<string>();
    const cell = (p: Point) => `${Math.round(p[0] / 6)},${Math.round(p[1] / 6)}`;
    for (const r of details.routes) {
      if (r.kind === 'cable') for (const { at: [e, n] } of along(r.points, 5)) for (const x of [-6, 0, 6]) for (const y of [-6, 0, 6]) cable.add(cell([e + x, n + y]));
    }
    const rails = f.roads.filter((r) => r.kind === 'rail').map((r) => r.points);
    const done = new Set<string>();
    const wire = (line: Point[], pair: boolean) => {
      const steps = along(line, 12);
      for (let i = 1; i < steps.length; i++) {
        const [a, b] = [steps[i - 1], steps[i]];
        // Routes that share a street share its wires.
        const key = `${Math.round(a.at[0] / 5)},${Math.round(a.at[1] / 5)}`;
        if (done.has(key)) continue;
        done.add(key);
        for (const s of pair ? [-0.3, 0.3] : [0]) {
          for (const { at, dir } of [a, b]) {
            const [e, n] = [at[0] + dir[1] * s, at[1] - dir[0] * s];
            wires.push(e, site.ground(e, n) + 5.7, -n);
          }
        }
        if (i % 3) continue;
        // A wire across the street between two poles.
        const ends = [1, -1].map((s) => {
          for (let d = 3.5; d < 15; d += 0.8) {
            const p: Point = [a.at[0] + a.dir[1] * d * s, a.at[1] - a.dir[0] * d * s];
            if (site.pavement(...p)) return p;
          }
          return null;
        });
        if (!ends[0] || !ends[1]) continue;
        for (const p of ends as Point[]) wires.push(p[0], site.ground(...p) + 6.5, -p[1], a.at[0], site.ground(...a.at) + 5.75, -a.at[1]);
        for (const p of ends as Point[]) if (!poles.some((o) => Math.hypot(o.east - p[0], o.north - p[1]) < 9)) poles.push({ east: p[0], north: p[1], up: site.floor(...p) });
      }
    };
    for (const line of rails) {
      const middle = line[Math.floor(line.length / 2)];
      if (!cable.has(cell(middle))) {
        wire(line, false);
        continue;
      }
      const steps = along(line, 4);
      for (let i = 1; i < steps.length; i++) {
        const [a, b] = [steps[i - 1], steps[i]];
        for (const [half, up] of [[0.17, 0.352], [0.028, 0.362]]) {
          const c = [[a, -half], [a, half], [b, half], [b, -half]] as const;
          const q = c.map(([{ at, dir }, s]) => {
            const [e, n] = [at[0] + dir[1] * s, at[1] - dir[0] * s];
            return [e, site.ground(e, n) + up, -n, half < 0.1 ? 0.008 : 0.11];
          });
          for (const k of [0, 1, 2, 0, 2, 3]) slot.push(...q[k]);
        }
      }
    }
    for (const r of details.routes) if (r.kind === 'streetcar' || (r.kind === 'bus' && TROLLEY.test(r.ref))) wire(r.points, r.kind === 'bus');

    const thin = new THREE.LineBasicMaterial({ color: '#17191c', transparent: true, depthWrite: false });
    thin.onBeforeCompile = (s) => {
      s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying float vFar;').replace('#include <fog_vertex>', '#include <fog_vertex>\nvFar = -mvPosition.z;');
      // A line can't get thinner than a pixel, so far ones fade out instead.
      s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vFar;').replace('#include <opaque_fragment>', 'diffuseColor.a *= 0.85 * smoothstep(230.0, 20.0, vFar);\n#include <opaque_fragment>');
    };
    const lines = new THREE.LineSegments(new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(wires, 3)), thin);
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(slot.filter((_, i) => i % 4 < 3), 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(slot.filter((_, i) => i % 4 === 3).flatMap((v) => [v, v, v]), 3));
    g.computeVertexNormals();
    const steel = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.35, metalness: 0.5, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }));
    steel.receiveShadow = true;
    this.poles = new Scatter(poles, [{ geometry: merge([piece(new THREE.CylinderGeometry(0.075, 0.12, 7, 10).translate(0, 3.5, 0), { color: '#3c4a44', shine: 0.3 }), piece(new THREE.CylinderGeometry(0.2, 0.24, 0.7, 10).translate(0, 0.35, 0), { color: '#3c4a44', shine: 0.3 })]), material: moverMaterial(site.night, '#ffffff', { value: 0 }) }], { range: 230, max: 90 });
    this.object.add(steel, lines, this.poles.object);
  }
  update(now: Moment) {
    this.poles.update(now);
  }
}

export const streetLayers = (f: Features, details: Details, site: Site): Layer[] => [new NameSigns(f.roads, site), new Lines(f, details, site)];
