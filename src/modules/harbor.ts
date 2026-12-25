import * as THREE from 'three';
import { lamplit } from '../scene/lamplight.ts';
import { toLocal } from '../geo/geometry.ts';
import type { Bridge, Place, Point } from '../geo/types.ts';
import { WATER_Y } from '../scene/build.ts';
import { cuboid, merge, piece } from '../scene/shapes.ts';
import type { Layer, Moment, Site } from './layer.ts';
import { letters } from './landmarks.ts';
import plan from './south-beach.json' with { type: 'json' };

/** South Beach Harbor, laid out from the map: seven docks and a guest dock behind a breakwater, beside the ballpark. */
const HOME: [number, number] = [37.7936, -122.3975];
const MIDDLE: Point = [1010, -1500];
/** The docks float, this high above sea level. */
const DECK = WATER_Y + 0.62;
/** Where ramps come down from the promenade. */
const RAMPS: [Point, Point][] = [[[861, -1362], [867.6, -1361.6]], [[862, -1441], [873, -1440.2]], [[865, -1505], [877.6, -1504.2]], [[874.5, -1606], [885.4, -1605.2]]];
const names = plan.docks as { name?: string; points: Point[] }[];
const fingers = plan.fingers as [number, number, number, number][];
const WIDTH = { dock: 2.6, finger: 1.3, ramp: 1.9 };

/** How a place's own frame is offset from the plan's, or nothing when the harbor isn't in it. */
function shift(place: Place): Point | null {
  if (place.city !== 'San Francisco') return null;
  const [e, n] = toLocal(place.center, ...HOME);
  return Math.hypot(MIDDLE[0] + e, MIDDLE[1] + n) + 280 < place.radius ? [e, n] : null;
}

/** Paving by Pier 40 that satellites mistake for sand. */
export function harborPaving(place: Place): Point[] {
  const by = shift(place);
  return by ? ([[840, -1372], [848, -1362], [852, -1344], [862, -1338]] as Point[]).map(([e, n]) => [e + by[0], n + by[1]]) : [];
}

/** The docks as decks, so you can walk out along them. */
export function harborDecks(place: Place, ground: (e: number, n: number) => number): Bridge[] {
  const by = shift(place);
  if (!by) return [];
  // Decks keep you back from their rails. There are none here.
  const deck = (name: string, points: [Point, number][], width: number): Bridge => ({ name, width: width + 1.6, decks: 1, points: points.map(([[e, n], up]) => [e + by[0], n + by[1], up]) });
  return [
    ...names.map((d) => deck(d.name ?? 'Dock', d.points.map((p) => [p, DECK]), WIDTH.dock)),
    ...fingers.map(([a, b, c, d]) => deck('Berth', [[[a, b], DECK], [[c, d], DECK]], WIDTH.finger)),
    ...RAMPS.map(([a, b]) => deck('Ramp', [[a, ground(a[0] + by[0], a[1] + by[1]) + 0.1], [b, DECK]], WIDTH.ramp)),
  ];
}

const chance = (n: number) => {
  const x = Math.sin(n * 57.31) * 43758.5453;
  return x - Math.floor(x);
};
const box = (w: number, h: number, d: number, x: number, y: number, z: number, color: string, shine = 0, glow?: string) => piece(cuboid(w, h, d, x, y, z), { color, shine, glow });
const rod = (a: [number, number, number], b: [number, number, number], r: number, color: string) => {
  const [p, q] = [new THREE.Vector3(...a), new THREE.Vector3(...b)];
  const g = new THREE.CylinderGeometry(r, r, p.distanceTo(q), 5).applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), q.clone().sub(p).normalize()));
  return piece(g.translate((p.x + q.x) / 2, (p.y + q.y) / 2, (p.z + q.z) / 2), { color, shine: 0.6 });
};
/** A hull with its bow towards x. Its topsides take the boat's own colour. */
function hull(long: number, wide: number, high: number): THREE.BufferGeometry[] {
  const n = 14;
  const half = (t: number) => (wide / 2) * Math.min(1, 0.78 + 0.5 * t) * (1 - Math.max(0, (t - 0.35) / 0.65) ** 2.3);
  const pos: number[] = [];
  const top: number[] = [];
  for (let i = 0; i < n; i++) {
    const [t, u] = [i / n, (i + 1) / n];
    const [x, y] = [(t - 0.5) * long, (u - 0.5) * long];
    const sheer = (q: number) => high * (1 + 0.28 * q * q);
    for (const s of [-1, 1]) {
      const [a, b] = [half(t) * s, half(u) * s];
      const quad = [[x, -0.5, a * 0.55], [y, -0.5, b * 0.5], [y, sheer(u), b], [x, sheer(t), a]];
      for (const k of s > 0 ? [0, 1, 2, 0, 2, 3] : [0, 2, 1, 0, 3, 2]) pos.push(...quad[k]);
    }
    const deck = [[x, sheer(t) - 0.06, -half(t)], [y, sheer(u) - 0.06, -half(u)], [y, sheer(u) - 0.06, half(u)], [x, sheer(t) - 0.06, half(t)]];
    for (const k of [0, 2, 1, 0, 3, 2]) top.push(...deck[k]);
  }
  const back = [[-long / 2, -0.5, -half(0) * 0.55], [-long / 2, -0.5, half(0) * 0.55], [-long / 2, high, half(0)], [-long / 2, high, -half(0)]];
  for (const k of [0, 1, 2, 0, 2, 3]) pos.push(...back[k]);
  const make = (p: number[]) => {
    const g = new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(p, 3));
    g.computeVertexNormals();
    return g;
  };
  return [piece(make(pos), { color: '#ffffff', coat: true, shine: 0.45 }), piece(make(top), { color: '#e9e4d8' })];
}

/** A sloop put to bed, with its sail under a blue cover. */
const sloop = () => merge([
  ...hull(10.6, 3.2, 1.05),
  box(4.2, 0.55, 1.9, 0.5, 1.4, 0, '#f3f1ea', 0.2), box(3, 0.22, 1.94, 0.6, 1.46, 0, '#26333c', 0.8), box(2.5, 0.08, 1.7, -3.2, 1.02, 0, '#a98458'), box(0.1, 1, 0.1, -3.4, 1.5, 0, '#c9ced1'),
  rod([1.4, 1.2, 0], [1.4, 14.2, 0], 0.075, '#d5d8da'), rod([1.4, 2.35, 0], [-3, 2.3, 0], 0.06, '#d5d8da'), rod([0.9, 2.52, 0], [-2.9, 2.44, 0], 0.17, '#27507d'),
  rod([1.4, 9.2, -1.05], [1.4, 9.2, 1.05], 0.03, '#d5d8da'),
  ...[[5.2, 1.35, 0], [-5.2, 1.1, 0], [1.2, 1.1, 1.5], [1.2, 1.1, -1.5]].map((p) => rod(p as [number, number, number], [1.4, 14, 0], 0.014, '#8b9094')),
]);
/** A motor cruiser with a flying bridge. */
const cruiser = () => merge([
  ...hull(11.6, 3.9, 1.35),
  box(5.6, 1.5, 3, 0, 2, 0, '#f5f4ef', 0.3), box(5.0, 0.62, 3.06, 0.2, 2.2, 0, '#1d2a33', 0.9, '#5a4424'), box(5.9, 0.14, 3.3, -0.2, 2.8, 0, '#f5f4ef'), box(0.12, 0.8, 2.6, 1.5, 3.2, 0, '#9fb9c4', 0.9), box(1.8, 0.6, 2, -0.4, 3.1, 0, '#e6ded0'),
  box(2.4, 0.1, 3, -4, 1.3, 0, '#a98458'), rod([-1.2, 2.8, 1.3], [-1.5, 4.6, 1.2], 0.05, '#c9ced1'), rod([-1.2, 2.8, -1.3], [-1.5, 4.6, -1.2], 0.05, '#c9ced1'), box(0.4, 0.12, 2.6, -1.5, 4.6, 0, '#f5f4ef'),
  ...[-1, 1].map((s) => rod([5.2, 2.3, s * 0.35], [0.6, 2.1, s * 1.8], 0.025, '#c9ced1')),
]);
/** An open launch under a canvas top. */
const launch = () => merge([...hull(7, 2.5, 0.85), box(1, 0.7, 1.7, 0.5, 1.1, 0, '#efece3', 0.2), box(0.1, 0.55, 1.8, 0.95, 1.65, 0, '#9fb9c4', 0.9), box(2.6, 0.1, 2, -0.8, 2.25, 0, '#2d5a73'), ...[[-2, 1], [-2, -1], [0.4, 1], [0.4, -1]].map(([x, z]) => rod([x, 0.9, z * 0.95], [x, 2.25, z * 0.95], 0.025, '#c9ced1')), box(0.5, 1.1, 0.5, -3.7, 0.7, 0, '#23272a', 0.4)]);

function paint(night: { value: number }) {
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.6 });
  m.onBeforeCompile = (s) => {
    lamplit(s);
    s.uniforms.uNight = night;
    s.vertexShader = s.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec4 part; attribute vec3 glow; varying vec3 vGlow; varying float vShine;')
      .replace('#include <color_vertex>', `vGlow = glow; vShine = part.w; vColor.rgb = color.rgb;
        #ifdef USE_INSTANCING_COLOR
          vColor.rgb *= mix(vec3(1.0), instanceColor, part.x);
        #endif`);
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vGlow; varying float vShine; uniform float uNight;')
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = mix(0.85, 0.15, vShine);')
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += vGlow * uNight;');
  };
  return m;
}

interface Berth { e: number; n: number; turn: number; scale: number; kind: number; color: THREE.Color; seed: number }

export class Harbor implements Layer {
  object = new THREE.Group();
  private fleets: { mesh: THREE.InstancedMesh; berths: Berth[] }[] = [];
  private last = -1;

  constructor(place: Place, site: Site, few: boolean) {
    const by = shift(place);
    if (!by) return;
    this.object.position.set(by[0], 0, -by[1]);
    const material = paint(site.night);
    const g: THREE.BufferGeometry[] = [];
    const plank = ['#a59780', '#9c8f79', '#ada088'];
    /** A slab from one spot to another. */
    const slab = (a: Point, b: Point, wide: number, up: number, up2: number, thick: number, color: string) => {
      const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
      g.push(piece(new THREE.BoxGeometry(Math.hypot(len, up2 - up), thick, wide).rotateZ(Math.atan2(up2 - up, len)).rotateY(Math.atan2(b[1] - a[1], b[0] - a[0])).translate((a[0] + b[0]) / 2, (up + up2) / 2 - thick / 2, -(a[1] + b[1]) / 2), { color }));
    };
    const pile = (e: number, n: number, high = 3.4) => g.push(piece(new THREE.CylinderGeometry(0.19, 0.19, high + 2, 8).translate(e, WATER_Y + high / 2 - 1, -n), { color: '#6f6251' }), piece(new THREE.ConeGeometry(0.24, 0.3, 8).translate(e, WATER_Y + high + 0.15, -n), { color: '#e8e6df' }));

    names.forEach((d, k) => {
      for (let i = 1; i < d.points.length; i++) {
        const [a, b] = [d.points[i - 1], d.points[i]];
        slab(a, b, WIDTH.dock, DECK, DECK, 0.5, plank[k % 3]);
        slab(a, b, WIDTH.dock + 0.16, DECK - 0.12, DECK - 0.12, 0.2, '#6c604f');
        const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
        const [x, y] = [(b[0] - a[0]) / len, (b[1] - a[1]) / len];
        for (let s = 6; s < len; s += 23.2) {
          pile(a[0] + x * s - y * 1.55, a[1] + y * s + x * 1.55);
          // A post with power, water and a little lamp.
          const p: Point = [a[0] + x * (s + 9) + y * 1.05, a[1] + y * (s + 9) - x * 1.05];
          g.push(box(0.26, 1, 0.26, p[0], DECK + 0.5, -p[1], '#dfe3e2'), box(0.3, 0.16, 0.3, p[0], DECK + 1.02, -p[1], '#fff3d2', 0, '#ffd28a'));
        }
      }
      if (d.name?.startsWith('Dock')) {
        const end = d.points.at(-1)!;
        for (const s of [-1, 1]) {
          const sign = letters(d.name.slice(5), 0.6, 0.75, site.night, '#f4f2ea', '#fff0c8');
          sign.position.set(end[0] + 3 + s * 0.09, DECK + 2.25, -end[1] + 1.1);
          sign.rotation.y = (s * Math.PI) / 2;
          this.object.add(sign);
        }
        g.push(box(0.12, 2.6, 0.12, end[0] + 3, DECK + 1.3, -end[1] + 1.1, '#5d666b'), box(0.1, 0.95, 0.95, end[0] + 3, DECK + 2.25, -end[1] + 1.1, '#1f4a6b'));
      }
    });
    const colors = ['#f7f7f4', '#f7f7f4', '#f7f7f4', '#1f3b63', '#f1ead9', '#7b2126', '#2d5b58', '#23282e'].map((c) => new THREE.Color(c));
    const berths: Berth[] = [];
    fingers.forEach(([a, b, c, d], k) => {
      slab([a, b], [c, d], WIDTH.finger, DECK, DECK, 0.42, plank[(k + 1) % 3]);
      const len = Math.hypot(c - a, d - b);
      const [x, y] = [(c - a) / len, (d - b) / len];
      for (const end of [-1, 1]) {
        pile((a + c) / 2 + (x * end * len) / 2, (b + d) / 2 + (y * end * len) / 2, 3);
        for (const side of [-1, 1]) {
          const seed = k * 4 + (end + 1) + (side + 1) / 2;
          // About one berth in five is empty: someone's out sailing.
          if (chance(seed) < (few ? 0.55 : 0.2)) continue;
          const kind = chance(seed + 500) < 0.62 ? 0 : chance(seed + 700) < 0.75 ? 1 : 2;
          const room = len / 2 - 1.6;
          const scale = Math.min(1.12, (room * (0.84 + 0.14 * chance(seed + 90))) / [10.6, 11.6, 7][kind]);
          const out = 1.5 + ([10.6, 11.6, 7][kind] * scale) / 2;
          const off = side * (0.95 + ([3.2, 3.9, 2.5][kind] * scale) / 2);
          berths.push({ e: (a + c) / 2 + x * end * out - y * off, n: (b + d) / 2 + y * end * out + x * off, turn: Math.atan2(-y * end, -x * end) + (chance(seed + 33) < 0.25 ? Math.PI : 0), scale, kind, color: colors[Math.floor(chance(seed + 12) * colors.length)], seed });
        }
      }
    });
    for (const [a, b] of RAMPS) {
      const top = site.ground(a[0] + by[0], a[1] + by[1]) + 0.1;
      slab(a, b, WIDTH.ramp, top, DECK, 0.16, '#8f979b');
      for (const s of [-1, 1]) for (const h of [0.5, 1.05]) slab([a[0], a[1] + s * 0.92], [b[0], b[1] + s * 0.92], 0.07, top + h, DECK + h, 0.07, '#c4cacd');
      // A gate at the top, left open.
      g.push(...[-1, 1].map((s) => box(0.16, 2.7, 0.16, a[0], top + 1.35, -a[1] + s * 1.15, '#1f4a6b')), box(0.2, 0.34, 2.6, a[0], top + 2.75, -a[1], '#1f4a6b'));
    }
    // Rough stone and a concrete cap keep the bay's chop out.
    const wall = plan.breakwater as Point[];
    let k = 0;
    for (let i = 1; i < wall.length; i++) {
      const [a, b] = [wall[i - 1], wall[i]];
      const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
      slab(a, b, 3.4, WATER_Y + 2.6, WATER_Y + 2.6, 3.6, '#a39d90');
      for (let s = 0; s < len; s += 1.7, k++) for (const side of [-1, 1]) {
        const off = side * (2 + chance(k + side) * 1.3);
        const r = 0.8 + chance(k * 3 + side) * 0.7;
        g.push(piece(new THREE.DodecahedronGeometry(r).rotateY(k).translate(a[0] + ((b[0] - a[0]) * s) / len - ((b[1] - a[1]) * off) / len, WATER_Y + 0.35 + chance(k + 9) * 0.5, -(a[1] + ((b[1] - a[1]) * s) / len + ((b[0] - a[0]) * off) / len)), { color: ['#77716a', '#8a8378', '#696560'][k % 3] }));
      }
    }
    for (const [p, c, lit] of [[wall[0], '#b8372d', '#ff4a36'], [wall.at(-1)!, '#2f7a4d', '#48ff8a']] as const) g.push(piece(new THREE.CylinderGeometry(0.32, 0.45, 4.2, 10).translate(p[0], WATER_Y + 4.6, -p[1]), { color: c }), piece(new THREE.SphereGeometry(0.34, 10, 8).translate(p[0], WATER_Y + 6.9, -p[1]), { color: '#f1efe6', glow: lit }));

    const mesh = new THREE.Mesh(merge(g), material);
    mesh.castShadow = mesh.receiveShadow = true;
    this.object.add(mesh);

    [sloop, cruiser, launch].forEach((shape, kind) => {
      const own = berths.filter((b) => b.kind === kind);
      if (!own.length) return;
      const fleet = new THREE.InstancedMesh(shape(), material, own.length);
      own.forEach((b, i) => fleet.setColorAt(i, b.color));
      fleet.castShadow = true;
      fleet.receiveShadow = true;
      this.fleets.push({ mesh: fleet, berths: own });
      this.object.add(fleet);
    });
    this.rock(0);
    for (const { mesh: m } of this.fleets) m.computeBoundingSphere();
  }

  /** Boats at their moorings rise, roll and nod a little, each in its own time. */
  private rock(seconds: number) {
    const [m, p, q, s, o] = [new THREE.Matrix4(), new THREE.Vector3(), new THREE.Quaternion(), new THREE.Vector3(), new THREE.Euler(0, 0, 0, 'YXZ')];
    for (const { mesh, berths } of this.fleets) {
      berths.forEach((b, i) => {
        o.set(Math.sin(seconds * 0.9 + b.seed) * 0.022, b.turn, Math.sin(seconds * 0.63 + b.seed * 2) * 0.009);
        m.compose(p.set(b.e, WATER_Y + 0.06 + Math.sin(seconds * 0.7 + b.seed * 1.7) * 0.05, -b.n), q.setFromEuler(o), s.setScalar(b.scale));
        mesh.setMatrixAt(i, m);
      });
      mesh.instanceMatrix.needsUpdate = true;
    }
  }

  update({ seconds, focus }: Moment) {
    if (!this.fleets.length || seconds - this.last < 0.05 && seconds >= this.last) return;
    // Too small to notice from across the city.
    if (Math.hypot(focus.x - this.object.position.x - MIDDLE[0], focus.z - this.object.position.z + MIDDLE[1]) > 520) return;
    this.last = seconds;
    this.rock(seconds);
  }
}
