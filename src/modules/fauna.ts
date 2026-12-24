import * as THREE from 'three';
import type { Features, Place, Point } from '../geo/types.ts';
import { mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
import { merge, moverMaterial, piece, send, still as fixed } from '../scene/shapes.ts';
import { hash } from '../sim/movers.ts';
import { blob, skin, type Blob, type V } from './figures.ts';
import type { Layer, Moment, Site } from './layer.ts';

/** Colours only; none of these wear a coat. */
const b = (a: V, c: V, ra: number, rb: number, color: string, shine = 0): Blob => blob(a, c, ra, rb, 0, color, shine);
const EYE = '#0f0c0a';

/** A bird on the ground, `size` metres long, facing +x. */
function bird(size: number, back: string, head: string, belly: string, beak: string, legs: string): THREE.BufferGeometry {
  const g = merge([
    skin([
      b([-0.3, 0.42, 0], [0.12, 0.46, 0], 0.13, 0.17, back), b([-0.05, 0.36, 0], [0.16, 0.42, 0], 0.13, 0.14, belly), b([-0.62, 0.36, 0], [-0.36, 0.42, 0], 0.045, 0.09, back),
      b([0.2, 0.5, 0], [0.3, 0.7, 0], 0.1, 0.075, head), b([0.33, 0.74, 0], [0.35, 0.74, 0], 0.088, 0.08, head), ...[-1, 1].map((s) => b([0.38, 0.77, s * 0.07], [0.385, 0.77, s * 0.07], 0.016, 0.016, EYE, 1)),
    ], 0.046, 0.012),
    piece(new THREE.ConeGeometry(0.03, 0.15, 6).rotateZ(-Math.PI / 2 - 0.15).translate(0.49, 0.72, 0), { color: beak }),
    ...[-1, 1].flatMap((s) => [piece(new THREE.CylinderGeometry(0.014, 0.014, 0.28, 5).translate(0.0, 0.14, s * 0.07), { color: legs }), piece(new THREE.BoxGeometry(0.13, 0.012, 0.09).translate(0.04, 0.006, s * 0.07), { color: legs })]),
  ]);
  return g.scale(size, size, size);
}
/** The same bird in the air. Wings lie flat, and the material beats them. */
function flyer(span: number, body: string, wing: string, tip: string, beak: string): THREE.BufferGeometry {
  const s = span / 2;
  const plate = (z0: number, z1: number, c0: number, c1: number, x0: number, x1: number, color: string) => {
    const pos: number[] = [];
    for (const m of [1, -1]) {
      const p = [[x0 + c0 / 2, z0], [x1 + c1 / 2, z1], [x1 - c1 / 2, z1], [x0 - c0 / 2, z0]].map(([x, z]) => [x, 0, z * m]);
      const [a, q, c, d] = p;
      pos.push(...[a, q, c, a, c, d, c, q, a, d, c, a].flat());
    }
    const g = new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.computeVertexNormals();
    return piece(g, { color });
  };
  return merge([
    skin([b([-s * 0.32, 0, 0], [s * 0.3, 0, 0], s * 0.06, s * 0.1, body), b([s * 0.3, 0.01, 0], [s * 0.42, 0.02, 0], s * 0.085, s * 0.07, body)], s * 0.055, s * 0.03),
    piece(new THREE.ConeGeometry(s * 0.025, s * 0.16, 5).rotateZ(-Math.PI / 2).translate(s * 0.54, 0.01, 0), { color: beak }),
    plate(0, s * 0.52, s * 0.36, s * 0.3, s * 0.04, s * 0.1, wing), plate(s * 0.52, s, s * 0.3, s * 0.05, s * 0.1, -s * 0.12, tip), plate(0, s * 0.12, s * 0.16, s * 0.24, -s * 0.36, -s * 0.44, wing),
  ]);
}
function dog(coat: string, chest: string, ears: 'up' | 'down', size: number): THREE.BufferGeometry {
  const body = skin([
    b([-0.3, 0.5, 0], [0.22, 0.52, 0], 0.115, 0.145, coat), b([0.2, 0.47, 0], [0.24, 0.5, 0], 0.13, 0.13, chest), b([0.26, 0.6, 0], [0.42, 0.76, 0], 0.085, 0.075, coat), b([0.46, 0.8, 0], [0.48, 0.8, 0], 0.095, 0.09, coat), b([0.52, 0.76, 0], [0.64, 0.745, 0], 0.056, 0.042, chest),
    b([0.68, 0.76, 0], [0.685, 0.76, 0], 0.02, 0.02, EYE, 0.8), ...[-1, 1].flatMap((s) => [b([0.545, 0.825, s * 0.05], [0.55, 0.825, s * 0.05], 0.013, 0.013, EYE, 1), ears === 'up' ? b([0.42, 0.87, s * 0.06], [0.4, 0.97, s * 0.075], 0.035, 0.012, coat) : b([0.42, 0.85, s * 0.085], [0.42, 0.7, s * 0.11], 0.036, 0.03, coat)]),
    b([-0.38, 0.56, 0], [-0.58, 0.76, 0], 0.036, 0.022, coat),
  ], 0.034, 0.012);
  // Diagonal legs move together, as in a trot.
  const legs = [[0.17, 1, 1], [0.17, -1, -1], [-0.3, 1, -1], [-0.3, -1, 1]].map(([x, z, swing]) => skin([b([x, 0.46, z * 0.075], [x - 0.01, 0.06, z * 0.075], 0.05, 0.026, coat), b([x, 0.03, z * 0.075], [x + 0.045, 0.026, z * 0.075], 0.027, 0.024, chest)], 0.02, 0.008, 1, swing * 0.8, 0.46));
  return merge([body, ...legs]).scale(size, size, size);
}
const sealion = () => skin([
  b([-0.85, 0.17, 0], [0.1, 0.27, 0], 0.13, 0.27, '#4a3527', 0.5), b([0.1, 0.3, 0], [0.5, 0.62, 0], 0.26, 0.17, '#553d2c', 0.5), b([0.5, 0.65, 0], [0.63, 0.95, 0], 0.16, 0.115, '#5a4130', 0.5), b([0.66, 1.0, 0], [0.7, 1.01, 0], 0.115, 0.105, '#5a4130', 0.5), b([0.78, 1.0, 0], [0.87, 1.0, 0], 0.06, 0.045, '#3c2b20', 0.5),
  ...[-1, 1].flatMap((s) => [b([0.36, 0.3, s * 0.2], [0.42, 0.04, s * 0.46], 0.075, 0.03, '#30221a', 0.4), b([-0.9, 0.1, s * 0.06], [-1.18, 0.05, s * 0.2], 0.055, 0.025, '#30221a', 0.4), b([0.755, 1.045, s * 0.07], [0.758, 1.045, s * 0.07], 0.018, 0.018, EYE, 1)]),
], 0.062, 0.022);

/** Beats wings: everything away from the middle goes up and down. */
function wingMaterial(): THREE.Material {
  const m = moverMaterial({ value: 0 });
  const base = m.onBeforeCompile;
  m.customProgramCacheKey = () => 'wings';
  m.onBeforeCompile = (s, r) => {
    base.call(m, s, r);
    s.vertexShader = s.vertexShader.replace('float beat = sin(stride * 4.2);', 'float beat = sin(stride * 4.2);\n        transformed.y += abs(transformed.z) * sin(stride) * coat.w;');
  };
  return m;
}

interface Animal {
  mesh: THREE.InstancedMesh;
  /** Sets the pose of one of them, or returns false when it isn't there. */
  pose(i: number, now: Moment, o: THREE.Object3D): { stride: number; beat?: number } | false;
  count: number;
}

/** The animals you'd really meet in San Francisco. */
export class Fauna implements Layer {
  object = new THREE.Group();
  private animals: Animal[] = [];

  constructor(place: Place, f: Features, site: Site, afloat: (e: number, n: number) => boolean, waterAt: (e: number, n: number) => number, few: boolean) {
    const add = (made: THREE.BufferGeometry, count: number, material: THREE.Material, pose: Animal['pose']) => {
      const shape = mergeVertices(made);
      shape.setAttribute('coat', new THREE.InstancedBufferAttribute(new Float32Array(count * 4).fill(1), 4));
      shape.setAttribute('stride', new THREE.InstancedBufferAttribute(new Float32Array(count), 1));
      const mesh = new THREE.InstancedMesh(shape, material, count);
      mesh.castShadow = true;
      mesh.frustumCulled = false;
      this.object.add(fixed(mesh));
      this.animals.push({ mesh, count, pose });
    };
    const still = moverMaterial({ value: 0 });
    const wings = wingMaterial();
    const share = few ? 0.5 : 1;

    // Flocks settle in squares and parks, and shuffle about looking for crumbs.
    const middle = (r: Point[]): Point => [r.reduce((s, p) => s + p[0], 0) / r.length, r.reduce((s, p) => s + p[1], 0) / r.length];
    const open = f.areas.filter((a) => a.kind !== 'water').map((a) => middle(a.ring)).filter((p) => Math.hypot(...p) < place.radius - 40);
    const flocks = open.filter((_, i) => hash(i * 3.3) < 0.55);
    /** Picks the flocks around the visitor, so the birds on hand are always the near ones. */
    let near: Point[] = [];
    let checked = new THREE.Vector3(Infinity, 0, 0);
    const around = (now: Moment) => {
      if (Math.hypot(now.focus.x - checked.x, now.focus.z - checked.z) > 15) {
        checked = now.focus.clone();
        near = flocks.map((p) => ({ p, d: Math.hypot(p[0] - now.focus.x, p[1] + now.focus.z) })).filter((x) => x.d < 170).sort((x, y) => x.d - y.d).slice(0, 6).map((x) => x.p);
      }
      return near;
    };
    const peck = (each: number): Animal['pose'] => (i, now, o) => {
      const flock = around(now)[Math.floor(i / each)];
      if (!flock || now.night > 0.85) return false;
      const seed = i * 7.7 + flock[0];
      const step = Math.floor(now.seconds / 6 + hash(seed) * 6);
      const into = ((now.seconds / 6 + hash(seed) * 6) % 1) * 6;
      const spot = (k: number): Point => [flock[0] + (hash(seed + k * 1.3) + hash(seed + 5) - 1) * 6, flock[1] + (hash(seed + k * 2.1 + 9) + hash(seed + 6) - 1) * 6];
      const [p, q] = [spot(step), spot(step + 1)];
      const t = Math.min(1, into / 3.2);
      const [e, n] = [p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t];
      const pecking = into > 3.2 ? Math.max(0, Math.sin(into * 7 + seed)) * 0.65 : Math.abs(Math.sin(into * 9)) * 0.08;
      o.position.set(e, site.floor(e, n) + 0.02, -n);
      o.rotation.set(0, Math.atan2(q[1] - p[1], q[0] - p[0]), -pecking, 'YXZ');
      return { stride: 0 };
    };
    add(bird(0.36, '#7f8791', '#4c5a63', '#8c949c', '#2b2b2b', '#c4574b'), Math.round(90 * share), still, peck(15));
    add(bird(0.33, '#c9c4bc', '#e9e6df', '#dedad2', '#2b2b2b', '#c4574b'), Math.round(18 * share), still, peck(3));

    // Gulls ride the wind along the waterfront.
    const shore: Point[] = [];
    for (let i = 0; shore.length < 26 && i < 3000; i++) {
      const [r, a] = [Math.sqrt(hash(i)) * place.radius * 0.95, hash(i + 0.5) * 6.28];
      const p: Point = [Math.cos(a) * r, Math.sin(a) * r];
      if (afloat(...p) && [[60, 0], [-60, 0], [0, 60], [0, -60]].some(([x, y]) => !afloat(p[0] + x, p[1] + y))) shore.push(p);
    }
    const soar = (homes: Point[], each: number, low: number, high: number, wide: number, pace: number, flap: number, awake = 0.9): Animal['pose'] => (i, now, o) => {
      const home = homes[Math.floor(i / each)];
      if (!home || now.night > awake || (now.weather?.storm ?? false) || Math.hypot(home[0] - now.focus.x, home[1] + now.focus.z) > 700) return false;
      const seed = i * 3.7;
      const r = wide * (0.5 + hash(seed) * 0.8);
      const way = hash(seed + 1) < 0.5 ? 1 : -1;
      const a = ((now.seconds * pace) / r + hash(seed + 2) * 6.28) * way;
      const wander = Math.sin(now.seconds * 0.05 + seed) * wide * 0.5;
      const [e, n] = [home[0] + Math.cos(a) * r + wander, home[1] + Math.sin(a) * r * 0.7];
      const lift = Math.sin(now.seconds * 0.23 + seed * 2);
      o.position.set(e, Math.max(0, site.ground(e, n)) + low + (high - low) * hash(seed + 3) + lift * 2.5, -n);
      o.rotation.set(-way * 0.32, a + (way * Math.PI) / 2, lift * 0.1, 'YXZ');
      // Flap for a while, then glide.
      const gliding = Math.sin(now.seconds * 0.6 + seed) > 0.1 && flap < 12;
      return { stride: (now.seconds * flap + seed) % 6283, beat: gliding ? 0.1 : 0.5 };
    };
    add(flyer(1.35, '#f3f4f3', '#c3c9ce', '#33383c', '#e8b22f'), Math.round(78 * share), wings, soar(shore, 3, 5, 26, 26, 8, 9));
    add(flyer(2.0, '#6d5b49', '#5b4c3e', '#2f2a26', '#b98d54'), Math.round(10 * share), wings, soar(shore.slice(4, 6), 5, 4, 12, 45, 9, 5));
    // The wild parrots of Telegraph Hill, wherever the place has one.
    const hill = f.buildings.find((x) => /coit tower/i.test(x.name ?? ''))?.rings[0][0];
    if (hill) add(flyer(0.5, '#3da83a', '#2f9431', '#2a6fb0', '#e9ddc0'), 24, wings, soar([hill], 24, 14, 24, 32, 11, 22, 0.4));
    // Crows over the rooftops downtown.
    add(flyer(0.95, '#17181b', '#1d1f23', '#141518', '#1a1a1a'), Math.round(12 * share), wings, soar(open.slice(0, 40).filter((_, i) => i % 10 === 0), 3, 22, 45, 30, 9, 11));

    // Dogs out for a walk on their usual paths.
    const paths = f.roads.filter((r) => r.kind === 'path' && r.points.length > 1);
    const walks = paths.map((r) => {
      const at = [0];
      for (let i = 1; i < r.points.length; i++) at.push(at[i - 1] + Math.hypot(r.points[i][0] - r.points[i - 1][0], r.points[i][1] - r.points[i - 1][1]));
      return { points: r.points, at, long: at.at(-1)! };
    }).filter((w, i) => w.long > 45 && hash(i * 1.9) < 0.2);
    let close: typeof walks = [];
    let asked = new THREE.Vector3(Infinity, 0, 0);
    const kinds: [string, string, 'up' | 'down', number][] = [['#c99a5b', '#e6cfa6', 'down', 0.95], ['#2a2522', '#a5673a', 'up', 0.95], ['#efe7da', '#ffffff', 'up', 0.6], ['#5b4030', '#7a5a45', 'down', 0.72]];
    kinds.forEach(([coat, chest, ears, size], which) => {
      add(dog(coat, chest, ears, size), 10, still, (i, now, o) => {
        if (Math.hypot(now.focus.x - asked.x, now.focus.z - asked.z) > 20) {
          asked = now.focus.clone();
          close = walks.map((w) => ({ w, d: Math.hypot(w.points[0][0] - now.focus.x, w.points[0][1] + now.focus.z) })).filter((x) => x.d < 200).sort((x, y) => x.d - y.d).slice(0, 40).map((x) => x.w);
        }
        const w = close[i * 4 + which];
        if (!w || now.night > 0.9 || now.hour < 6) return false;
        const pace = 1.35;
        const far = (now.seconds * pace + hash(w.long) * 400) % (w.long * 2);
        const back = far > w.long;
        const d = back ? w.long * 2 - far : far;
        let k = 1;
        while (k < w.at.length - 1 && w.at[k] < d) k++;
        const [p, q] = [w.points[k - 1], w.points[k]];
        const t = (d - w.at[k - 1]) / (w.at[k] - w.at[k - 1] || 1);
        const way = Math.atan2(q[1] - p[1], q[0] - p[0]) + (back ? Math.PI : 0);
        const side = Math.sin(now.seconds * 0.3 + i) * 0.4 + 0.5;
        const [e, n] = [p[0] + (q[0] - p[0]) * t - Math.sin(way) * side, p[1] + (q[1] - p[1]) * t + Math.cos(way) * side];
        o.position.set(e, site.floor(e, n) + 0.02, -n);
        o.rotation.set(0, way + Math.sin(now.seconds * 0.7 + i) * 0.12, 0, 'YXZ');
        return { stride: (far * 2.4) % 6283 };
      });
    });

    // Sea lions haul out on floating docks beside the pier, as they have since 1990.
    const pier = f.buildings.find((x) => /pier 39/i.test(x.name ?? ''))?.rings[0][0];
    const docks: Point[] = [];
    if (pier) {
      for (let r = 40; r < 260 && docks.length < 9; r += 12) {
        for (let k = 0; k < 24 && docks.length < 9; k++) {
          const p: Point = [pier[0] + Math.cos((k / 24) * 6.28) * r, pier[1] + Math.sin((k / 24) * 6.28) * r];
          if ([[0, 0], [7, 0], [-7, 0], [0, 7], [0, -7]].every(([x, y]) => afloat(p[0] + x, p[1] + y)) && docks.every((d) => Math.hypot(d[0] - p[0], d[1] - p[1]) > 11) && (!docks.length || Math.hypot(docks[0][0] - p[0], docks[0][1] - p[1]) < 42)) docks.push(p);
        }
      }
    }
    if (docks.length) {
      const raft = merge([piece(new THREE.BoxGeometry(6, 0.35, 4.4).translate(0, 0.18, 0), { color: '#8a7355' }), piece(new THREE.BoxGeometry(5.8, 0.5, 4.1).translate(0, -0.2, 0), { color: '#4b4238' })]);
      add(raft, docks.length, still, (i, _now, o) => {
        o.position.set(docks[i][0], waterAt(...docks[i]) * 0.5 - 0.65, -docks[i][1]);
        o.rotation.set(0, i * 0.2, 0);
        return { stride: 0 };
      });
      add(sealion(), docks.length * 5, still, (i, now, o) => {
        const [e, n] = docks[Math.floor(i / 5)];
        const seed = i * 5.1;
        const stir = Math.max(0, Math.sin(now.seconds * 0.35 + seed)) ** 6;
        o.position.set(e + (hash(seed) - 0.5) * 4.4, waterAt(e, n) * 0.5 - 0.3, -n + (hash(seed + 1) - 0.5) * 3);
        o.rotation.set(0, hash(seed + 2) * 6.28 + stir * 0.4, stir * Math.sin(now.seconds * 6) * 0.05);
        o.scale.setScalar(0.8 + hash(seed + 3) * 0.5);
        return { stride: 0 };
      });
    }
    // Harbour seals put their heads up to look at you.
    const calm = shore.filter((_, i) => i % 3 === 0);
    add(skin([b([0, 0, 0], [0.02, 0.05, 0], 0.15, 0.14, '#6b6a66', 0.7), b([0.12, 0.03, 0], [0.17, 0.02, 0], 0.075, 0.06, '#7d7b75', 0.7), ...[-1, 1].map((s) => b([0.1, 0.1, s * 0.08], [0.105, 0.1, s * 0.08], 0.022, 0.022, EYE, 1))], 0.035, 0.015), calm.length, still, (i, now, o) => {
      const [e, n] = calm[i];
      const up = Math.sin(now.seconds * 0.11 + i * 2.2);
      if (up < 0.2) return false;
      const drift = now.seconds * 0.02 + i;
      const [x, y] = [e + Math.cos(drift) * 8, n + Math.sin(drift) * 8];
      o.position.set(x, waterAt(x, y) - 0.12 + Math.min(0.14, (up - 0.2) * 0.4), -y);
      o.rotation.set(0, now.seconds * 0.1 + i, 0);
      return { stride: 0 };
    });
  }

  private o = new THREE.Object3D();
  update(now: Moment) {
    for (const { mesh, count, pose } of this.animals) {
      const { coat, stride } = mesh.geometry.attributes;
      let n = 0;
      for (let i = 0; i < count; i++) {
        this.o.scale.setScalar(1);
        const p = pose(i, now, this.o);
        if (!p) continue;
        this.o.updateMatrix();
        mesh.setMatrixAt(n, this.o.matrix);
        stride.setX(n, p.stride);
        if (p.beat !== undefined) coat.setW(n, p.beat);
        n++;
      }
      mesh.count = n;
      mesh.visible = n > 0;
      if (!n) continue;
      for (const a of [mesh.instanceMatrix, stride, coat]) send(a as THREE.BufferAttribute, n);
    }
  }
}
