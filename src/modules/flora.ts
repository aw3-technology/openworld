import * as THREE from 'three';
import { lamplit } from '../scene/lamplight.ts';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { COVER_STEP, GRASS, type LandCover, MARSH, SCRUB, WOOD } from '../geo/cover.ts';
import { contains, Inside, square } from '../geo/geometry.ts';
import { SPECIES, speciesOf, type TreeForm } from '../geo/species.ts';
import type { OffStreet } from '../geo/street.ts';
import type { Area, Point, Road, StreetTrees } from '../geo/types.ts';
import { leaves } from '../scene/tree.ts';
import { paint, send, shared, still } from '../scene/shapes.ts';
import { hash } from '../sim/movers.ts';
import type { Round } from '../sim/posts.ts';
import type { Layer, Moment, Site } from './layer.ts';
import { Scatter, type Spot } from './scatter.ts';

const breeze = { time: { value: 0 }, wind: { value: 0.3 }, view: { value: 0 } };
/** Bends things in the wind, more the higher they stand. */
function sway(m: THREE.MeshStandardMaterial, give: number) {
  m.customProgramCacheKey = () => `sway-${give}`;
  m.onBeforeCompile = (s) => {
    lamplit(s);
    Object.assign(s.uniforms, { uBreeze: breeze.time, uWind: breeze.wind, uView: breeze.view });
    // Leaves between the camera and you thin out, so a street tree never hides the road.
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nuniform float uView;').replace('#include <clipping_planes_fragment>', `#include <clipping_planes_fragment>
      {
        float deep = vViewPosition.z, off = length(vViewPosition.xy) / max(deep, 0.05);
        float gone = max((1.0 - smoothstep(0.34, 0.75, off)) * (1.0 - smoothstep(uView * 0.9, uView + 0.8, deep)), 1.0 - smoothstep(0.5, 1.9, deep)) * step(0.6, uView);
        if (gone * 0.94 > fract(52.9829189 * fract(dot(floor(gl_FragCoord.xy), vec2(0.06711056, 0.00583715))))) discard;
      }`);
    // Bark keeps its own colour; only leaves take the tree's.
    s.vertexShader = s.vertexShader.replace('#include <color_vertex>', '#include <color_vertex>\n#ifdef USE_MAP\n if (uv.x < 0.03 && uv.y < 0.03) vColor.rgb = color.rgb;\n#endif');
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nuniform float uBreeze, uWind;').replace(
      '#include <begin_vertex>',
      `#include <begin_vertex>
      #ifdef USE_INSTANCING
        vec2 root = instanceMatrix[3].xz; float high = max(0.0, transformed.y) * ${give.toFixed(4)};
        float gust = sin(uBreeze * 0.9 + root.x * 0.03 + root.y * 0.024) * 0.6 + sin(uBreeze * 2.3 + root.x * 0.4 + transformed.y) * 0.3 + sin(uBreeze * 5.1 + transformed.x * 3.0 + transformed.z * 2.0) * 0.12;
        transformed.x += (gust + 0.35) * high * high * uWind;
        transformed.z += gust * high * high * uWind * 0.45;
      #endif`,
    );
  };
  return m;
}

/** Bark uses the solid corner of the leaf picture. */
function bark(g: THREE.BufferGeometry, color: string) {
  const flat = g.index ? g.toNonIndexed() : g;
  const uv = flat.getAttribute('uv');
  for (let i = 0; i < uv.count; i++) uv.setXY(i, 0.015, 0.015);
  return paint(flat, color);
}
/** Cards of leaves filling a crown whose outline is given by `reach` at each height from 0 to 1. */
function crown(cards: number, low: number, high: number, reach: (t: number) => number, size: number, seed: number, droop = 0) {
  return Array.from({ length: cards }, (_, i) => {
    const h = (k: number) => hash(i * k + seed);
    const t = h(4.3);
    const a = h(1.9) * Math.PI * 2;
    const out = Math.sqrt(0.2 + 0.8 * h(7.1)) * (0.84 + 0.3 * hash(Math.floor(a * 1.4) + Math.floor(t * 4) * 7 + seed));
    const [x, z] = [Math.cos(a) * reach(t) * out, Math.sin(a) * reach(t) * out];
    const s = size * (0.8 + h(3.7) * 0.5);
    const g = new THREE.PlaneGeometry(s, s * (1 + droop)).toNonIndexed();
    if (droop) g.rotateX((h(11.3) - 0.5) * 0.8).rotateY(h(13.7) * 6.3);
    else g.rotateX(h(11.3) * 6.3).rotateY(h(13.7) * 6.3);
    g.translate(x, low + (high - low) * t, z);
    // Light the crown as one soft shape rather than as separate cards.
    const n = new THREE.Vector3(x, (t - 0.42) * (high - low) * 0.9 + 0.5, z).normalize();
    const normal = g.getAttribute('normal');
    const uv = g.getAttribute('uv');
    for (let k = 0; k < normal.count; k++) {
      normal.setXYZ(k, n.x, n.y, n.z);
      uv.setXY(k, 0.07 + uv.getX(k) * 0.93, 0.07 + uv.getY(k) * 0.93);
    }
    return paint(g, '#ffffff', 0.62 + 0.95 * out * (0.7 + 0.3 * t));
  });
}
const trunk = (r: number, h: number, sides: number, color: string, top = 0.55) => bark(new THREE.CylinderGeometry(r * top, r, h, sides).translate(0, h / 2, 0), color);
const limbs = (count: number, from: number, long: number, tilt: number, r: number, color: string) =>
  Array.from({ length: count }, (_, i) => bark(new THREE.CylinderGeometry(r * 0.35, r, long, 5).translate(0, long / 2, 0).rotateZ(tilt * (0.8 + hash(i) * 0.4)).rotateY((i / count) * 6.28 + hash(i + 3)).translate(0, from, 0), color));

/** Palm fronds: strips that arch out and hang. */
function fronds(count: number, at: number, long: number, wide: number, arch: number, fan: boolean) {
  return Array.from({ length: count }, (_, i) => {
    const g = new THREE.PlaneGeometry(long, wide, 6, 2).rotateX(-Math.PI / 2).translate(long / 2, 0, 0);
    const p = g.getAttribute('position');
    const uv = g.getAttribute('uv');
    const lift = (hash(i * 2.1) * 1.5 - 0.35) * (fan ? 0.9 : 1);
    for (let k = 0; k < p.count; k++) {
      const t = p.getX(k) / long;
      const side = p.getZ(k) / (wide / 2);
      const spread = fan ? Math.min(1, 0.12 + t * 1.5) * (1 - Math.max(0, t - 0.8) * 2) : Math.sin(Math.min(1, t * 1.06 + 0.06) * Math.PI) ** 0.5;
      p.setXYZ(k, p.getX(k) * (1 - arch * t * 0.2), t * lift * long * 0.55 - t * t * long * arch - Math.abs(side) * wide * 0.16 * spread, side * (wide / 2) * spread);
      uv.setXY(k, 0.2 + uv.getX(k) * 0.7, 0.2 + uv.getY(k) * 0.7);
    }
    g.computeVertexNormals();
    const flat = g.rotateY((i / count) * Math.PI * 2 * 1.618 * 3).translate(0, at, 0).toNonIndexed();
    const n = flat.getAttribute('normal');
    for (let k = 0; k < n.count; k++) n.setY(k, Math.abs(n.getY(k)) + 0.4);
    return paint(flat, '#ffffff', 0.95 + hash(i * 3.3) * 0.6);
  });
}

/** Every form stands ten metres tall, and each tree scales it. `fine` is 1 up close. */
export function shape(form: TreeForm, fine: number): THREE.BufferGeometry {
  const n = (cards: number) => Math.max(fine < 0.1 ? 4 : 10, Math.round(cards * fine));
  const big = fine < 0.1 ? 2.7 : fine < 1 ? 1.9 : 1;
  const sides = fine < 0.1 ? 3 : fine < 1 ? 5 : 9;
  const oval = (t: number, wide: number, peak = 0.45) => wide * Math.sqrt(Math.max(0.03, 1 - ((t - peak) / (t < peak ? peak + 0.06 : 1.04 - peak)) ** 2));
  const parts: THREE.BufferGeometry[] = [];
  if (form === 'broad') parts.push(trunk(0.27, 4.4, sides, '#8a7c69'), ...limbs(fine < 1 ? 2 : 6, 3.4, 3.8, 0.6, 0.12, '#8a7c69'), ...crown(n(170), 3.3, 10, (t) => oval(t, 3.4), 1.55 * big, 1));
  if (form === 'dense') parts.push(trunk(0.26, 4, sides, '#7a7268'), ...limbs(fine < 1 ? 2 : 5, 3, 3.2, 0.5, 0.12, '#7a7268'), ...crown(n(230), 3.2, 10, (t) => oval(t, 3.7, 0.42), 1.35 * big, 5));
  if (form === 'column') parts.push(trunk(0.2, 6, sides, '#7d7366'), ...limbs(fine < 1 ? 1 : 6, 3, 3, 0.35, 0.07, '#7d7366'), ...crown(n(150), 2.3, 10.2, (t) => oval(t, 1.75, 0.32), 1.2 * big, 9));
  if (form === 'gum') {
    parts.push(trunk(0.24, 6.4, sides, '#b9aa95'), ...limbs(fine < 1 ? 2 : 6, 4.6, 3.6, 0.5, 0.1, '#b9aa95'));
    for (const [k, [x, y, z]] of [[0, 9, 0], [1.4, 7.7, 0.5], [-1.1, 7.2, 1], [-0.5, 7.9, -1.3], [0.9, 6.4, -1]].entries()) parts.push(...crown(n(34), y - 1.1, y + 1.2, (t) => oval(t, 1.35, 0.5), 1.05 * big, 20 + k * 40, 0.5).map((g) => g.translate(x, 0, z)));
  }
  if (form === 'blossom') parts.push(trunk(0.28, 3, sides, '#5d4a44'), ...limbs(fine < 1 ? 2 : 7, 2.4, 4.4, 0.7, 0.13, '#5d4a44'), ...crown(n(170), 3, 9.8, (t) => oval(t, 4.1, 0.5), 1.4 * big, 13));
  if (form === 'conifer') parts.push(trunk(0.27, 8, sides, '#6d5b4b', 0.2), ...crown(n(190), 1.4, 10.4, (t) => 0.35 + 2.7 * (1 - t) ** 0.8 * (0.75 + 0.25 * Math.cos(t * 26)), 1.25 * big, 17, 0.2));
  if (form === 'date') {
    parts.push(bark(new THREE.CylinderGeometry(0.27, 0.34, 7.4, sides + 3).translate(0, 3.7, 0), '#8b7a64'), bark(new THREE.SphereGeometry(0.52, 9, 6).scale(1, 0.9, 1).translate(0, 7.3, 0), '#77654c'));
    if (fine === 1) for (let i = 0; i < 12; i++) parts.push(bark(new THREE.CylinderGeometry(0.335 - i * 0.004, 0.29, 0.12, 12).translate(0, 0.7 + i * 0.54, 0), '#7a6a56'));
    parts.push(...fronds(fine < 1 ? 14 : 46, 7.6, 3.9, 0.95 * (fine < 1 ? 1.7 : 1), 0.5, false));
  }
  if (form === 'fan') parts.push(bark(new THREE.CylinderGeometry(0.13, 0.24, 9, sides).translate(0, 4.5, 0), '#9a8b76'), bark(new THREE.ConeGeometry(0.62, 1.5, 9).rotateX(Math.PI).translate(0, 8.1, 0), '#a08a62'), ...fronds(fine < 1 ? 10 : 30, 9, 1.75, 1.25, 0.32, true));
  return mergeGeometries(parts.map((g) => (g.index ? g.toNonIndexed() : g)));
}

/** Which look a tree has this month. South of the equator the seasons swap. */
export function leafColour(kind: number, month: number): { color: string; bare: boolean } {
  const s = SPECIES[kind];
  if (s.flower && month >= s.flower[1] && month <= s.flower[2]) return { color: s.flower[0], bare: false };
  if (s.autumn && (month >= 11 || month === 1)) return { color: s.autumn, bare: month === 1 };
  return { color: s.leaf, bare: false };
}

let leafMaterial: THREE.MeshStandardMaterial | null = null;
const foliage = () => sway(new THREE.MeshStandardMaterial({ map: leaves(), alphaTest: 0.32, vertexColors: true, roughness: 0.85, side: THREE.DoubleSide, envMapIntensity: 0.7 }), 0.075);
/** The leaves every tree shares. */
export const leafy = () => (leafMaterial ??= foliage());
/** A shrub about a metre tall. */
export const bush = (cards = 60) => mergeGeometries(crown(cards, 0.05, 1.15, (t) => 0.75 * Math.sqrt(1 - t * t * 0.9), 0.6, 31));

/** Where trees stand in the woods, clear of roads, paths and buildings. */
export function* wild(cover: LandCover, roads: Road[], areas: Area[], clear: (e: number, n: number) => boolean): Generator<void, Point[]> {
  const half = ((cover.size - 1) / 2) * COVER_STEP;
  const gap = 7.5;
  const spots: Point[] = [];
  /** Squares with trees in them or next door. Most roads are nowhere near any. */
  const wooded = new Set<number>();
  for (let y = -half; y < half; y += gap) for (let x = -half; x < half; x += gap) {
    if (x === -half) yield;
    const seed = x * 1.7 + y * 3.3;
    const [e, n] = [x + hash(seed) * gap, y + hash(seed + 0.5) * gap];
    const kind = cover.at(e, n);
    if (kind !== WOOD && !(kind === SCRUB && hash(seed + 0.9) < 0.12)) continue;
    spots.push([e, n]);
    for (const dx of [-1, 0, 1]) for (const dy of [-1, 0, 1]) wooded.add(square(e / 24 + dx, n / 24 + dy));
  }
  const used = new Set<number>();
  for (const r of roads) {
    yield;
    const reach = r.width / 2 + 1.6;
    for (let i = 1; i < r.points.length; i++) {
      const [a, b] = [r.points[i - 1], r.points[i]];
      const steps = Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / 2.5) || 1;
      for (let k = 0; k <= steps; k++) {
        const [e, n] = [a[0] + ((b[0] - a[0]) * k) / steps, a[1] + ((b[1] - a[1]) * k) / steps];
        if (!wooded.has(square(e / 24, n / 24))) continue;
        for (let x = -reach; x <= reach; x += 2.5) for (let y = -reach; y <= reach; y += 2.5) used.add(square((e + x) / 2.5, (n + y) / 2.5));
      }
    }
  }
  const water = new Inside(areas.filter((a) => a.kind === 'water').map((a) => a.ring));
  yield;
  return spots.filter(([e, n]) => !used.has(square(e / 2.5, n / 2.5)) && clear(e, n) && !water.has(e, n)).map(([e, n]) => [Math.round(e * 10) / 10, Math.round(n * 10) / 10]);
}

/** Every tree in a place, each in the shape and colour of its kind. */
export class Trees implements Layer {
  object = new THREE.Group();
  private pools: Scatter[] = [];
  /** Every trunk, for bumping into. */
  trunks: Round[] = [];

  /** Plants them, pausing now and then so the page can draw. */
  *plant(planted: StreetTrees | null, others: Point[], site: Site, month: number, few: boolean, woods: Point[] = [], open: (e: number, n: number) => boolean = () => true, streets?: OffStreet): Generator<void, this> {
    const taken = new Set<string>();
    const kinds = planted?.species.map(speciesOf) ?? [];
    const lists = new Map<TreeForm, Spot[]>();
    const put = (form: TreeForm, spot: Spot) => {
      if (!lists.has(form)) lists.set(form, []);
      lists.get(form)!.push(spot);
    };
    const grow = (e0: number, n0: number, kind: number, trunk: number, seed: number) => {
      if (!open(e0, n0)) return;
      // Surveys are a little out here and there. Trees just over the kerb go back beside it, and any further out are left off.
      const spot = streets ? streets.clear([e0, n0], 0.55, 2.4) : [e0, n0];
      if (!spot) return;
      const [e, n] = spot;
      const s = SPECIES[kind];
      const grown = trunk ? THREE.MathUtils.clamp(0.42 + trunk / 22, 0.42, 1.25) : 0.7 + hash(seed) * 0.4;
      const tint = new THREE.Color(leafColour(kind, month).color).multiplyScalar(0.86 + hash(seed + 0.4) * 0.26);
      const scale = (s.tall / 10) * grown * (0.88 + hash(seed + 0.2) * 0.24);
      this.trunks.push([e, n, Math.min(0.5, 0.17 * scale)]);
      put(s.form, { east: e, north: n, up: site.floor(e, n) - 0.05, turn: hash(seed + 0.7) * 6.28, scale, tint });
    };
    for (const [i, [e, n, k, width]] of (planted?.trees ?? []).entries()) {
      if (i % 100 === 0) yield;
      grow(e, n, kinds[k], width, i);
      for (const [x, y] of [[0, 0], [1, 0], [0, 1], [1, 1]]) taken.add(`${Math.floor(e / 5) + x},${Math.floor(n / 5) + y}`);
    }
    // Park trees come without a species, so they take turns at being the common ones.
    const usual = ['Platanus', 'Hesperocyparis', 'Eucalyptus', 'Ficus', 'Pinus', 'Magnolia', 'Ulmus'].map(speciesOf);
    for (const [i, [e, n]] of others.entries()) {
      if (i % 100 === 0) yield;
      if (!taken.has(`${Math.round(e / 5)},${Math.round(n / 5)}`)) grow(e, n, usual[Math.floor(hash(i * 1.7) * usual.length)], 0, i + 5e4);
    }
    // Woods nobody has counted the trees of. Monterey cypress and pine, blue gum and coast live oak are what grows wild here.
    const forest = ['Eucalyptus', 'Hesperocyparis', 'Hesperocyparis', 'Pinus', 'Eucalyptus', 'Quercus agrifolia'].map(speciesOf);
    for (const [i, [e, n]] of woods.entries()) {
      if (i % 100 === 0) yield;
      // Neighbours tend to be the same kind.
      const stand = hash(Math.floor(e / 70) * 3.1 + Math.floor(n / 70) * 7.7);
      if (!taken.has(`${Math.round(e / 5)},${Math.round(n / 5)}`)) grow(e, n, forest[Math.floor((hash(i * 1.3) < 0.7 ? stand : hash(i * 2.9)) * forest.length)], 0, i + 9e4);
    }
    const material = leafy();
    const [near, far] = few ? [38, 420] : [85, 1250];
    for (const [form, spots] of lists) {
      yield;
      this.pools.push(
        new Scatter(spots, [{ geometry: shared(`${form} 1`, () => shape(form, 1)), material }], { range: near, max: few ? 40 : 170, step: 9 }),
        new Scatter(spots, [{ geometry: shared(`${form} 0.13`, () => shape(form, 0.13)), material }], { range: Math.min(far, 310), from: near, max: few ? 500 : 1400, step: 9, shadow: !few }),
        // Beyond where shadows reach.
        new Scatter(spots, [{ geometry: shared(`${form} 0.06`, () => shape(form, 0.06)), material }], { range: far, from: 310, max: few ? 400 : 3600, step: 24, shadow: false }),
      );
    }
    this.object.add(...this.pools.map((p) => p.object));
    return this;
  }

  update(now: Moment) {
    breeze.view.value = now.focus.distanceTo(now.camera.position);
    breeze.time.value = (performance.now() / 1000) % 4000;
    breeze.wind.value += (Math.min(1.5, 0.12 + (now.weather?.wind ?? 8) / 45) - breeze.wind.value) * 0.03;
    for (const p of this.pools) p.update(now);
  }
}

/** A handful of blades or one flowering stem. */
function tuft(blades: number, high: number, wide: number, flower: boolean): THREE.BufferGeometry {
  const pos: number[] = [];
  const col: number[] = [];
  const nor: number[] = [];
  const put = (p: number[], shade: number, bloom: boolean) => {
    pos.push(...p);
    nor.push(0, 1, 0);
    // Blooms keep the spot's own colour; stems are always green.
    if (bloom) col.push(shade, shade, shade);
    else if (flower) col.push(0.1 * shade, 0.17 * shade, 0.045 * shade);
    else col.push(shade, shade, shade);
  };
  for (let i = 0; i < blades; i++) {
    const [a, r] = [hash(i * 3.1) * 6.28, hash(i * 1.7) * wide];
    const [x, z] = [Math.cos(a) * r, Math.sin(a) * r];
    const [dx, dz] = [Math.cos(a + 1.5) * 0.014, Math.sin(a + 1.5) * 0.014];
    const h = high * (0.6 + hash(i * 5.3) * 0.6);
    const lean = [x + Math.cos(a) * h * 0.35, z + Math.sin(a) * h * 0.35];
    put([x - dx, 0, z - dz], 0.7, false);
    put([x + dx, 0, z + dz], 0.7, false);
    put([lean[0], h, lean[1]], 1.15, false);
    if (!flower) continue;
    for (let k = 0; k < 5; k++) {
      const [p, q] = [(k / 5) * 6.28, ((k + 1) / 5) * 6.28];
      put([lean[0], h - 0.012, lean[1]], 0.6, true);
      put([lean[0] + Math.cos(p) * 0.045, h + 0.022, lean[1] + Math.sin(p) * 0.045], 1, true);
      put([lean[0] + Math.cos(q) * 0.045, h + 0.022, lean[1] + Math.sin(q) * 0.045], 1, true);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  return g;
}
/** California poppies, lavender, lily of the Nile, daisies and pride of Madeira. */
const BLOOMS = ['#ff8a12', '#8a6fc4', '#6d86dd', '#f7f4ea', '#6a55b8', '#e5507a'].map((c) => new THREE.Color(c));

/** Grass, flowers and shrubs underfoot in parks, planted only around the visitor. */
export class Meadow implements Layer {
  object = new THREE.Group();
  private meshes: THREE.InstancedMesh[];
  private greens: { ring: Point[]; box: [number, number, number, number] }[];
  private water: Inside;
  private open: (e: number, n: number) => boolean;
  private known = new Map<number, boolean>();
  private paths = new Map<number, { a: Point; b: Point; wide: number }[]>();
  private last = new THREE.Vector3(Infinity, 0, 0);
  /** Where something's lying on the grass, and how much room it needs. */
  private spread: (e: number, n: number, room: number) => boolean = () => false;
  private site: Site;
  private reach: number;

  private cover: LandCover;

  constructor(areas: Area[], roads: Road[], site: Site, few: boolean, cover: LandCover, open: (e: number, n: number) => boolean = () => true) {
    this.open = open;
    this.site = site;
    this.cover = cover;
    this.reach = few ? 13 : 26;
    this.water = new Inside(areas.filter((a) => a.kind === 'water').map((a) => a.ring));
    this.greens = areas.filter((a) => a.kind === 'green').map(({ ring }) => {
      const [xs, ys] = [ring.map((p) => p[0]), ring.map((p) => p[1])];
      return { ring, box: [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)] };
    });
    for (const r of roads) {
      const wide = r.width / 2 + 0.35;
      for (let i = 1; i < r.points.length; i++) {
        const [a, b] = [r.points[i - 1], r.points[i]];
        const steps = Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / 4) || 1;
        const piece = { a, b, wide };
        for (let k = 0; k <= steps; k++) {
          const [px, py] = [a[0] + ((b[0] - a[0]) * k) / steps, a[1] + ((b[1] - a[1]) * k) / steps];
          for (let x = -wide; x <= wide; x += wide) for (let y = -wide; y <= wide; y += wide) {
            const key = square((px + x) / 8, (py + y) / 8);
            const list = this.paths.get(key);
            if (!list) this.paths.set(key, [piece]);
            else if (!list.includes(piece)) list.push(piece);
          }
        }
      }
    }
    const plain = sway(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9, side: THREE.DoubleSide, envMapIntensity: 0.6 }), 0.9);
    const leafy = sway(new THREE.MeshStandardMaterial({ map: leaves(), alphaTest: 0.32, vertexColors: true, roughness: 0.85, side: THREE.DoubleSide, envMapIntensity: 0.6 }), 0.2);
    const shrub = bush();
    this.meshes = [[tuft(34, 0.115, 0.46, false), plain, 9000], [tuft(9, 0.34, 0.3, true), plain, 900], [shrub, leafy, 160]].map(([g, m, max]) => {
      const mesh = new THREE.InstancedMesh(g as THREE.BufferGeometry, m as THREE.Material, max as number);
      mesh.setColorAt(0, new THREE.Color());
      mesh.frustumCulled = false;
      mesh.receiveShadow = true;
      mesh.castShadow = g === shrub;
      this.object.add(still(mesh));
      return mesh;
    });
  }
  /** Flattens whatever grows under the blankets, and plants again when they're gone. */
  under(spread: (e: number, n: number, room: number) => boolean) {
    this.spread = spread;
    this.last.x = Infinity;
  }
  private onPath(e: number, n: number): boolean {
    return !!this.paths.get(square(e / 8, n / 8))?.some(({ a, b, wide }) => {
      const [dx, dy] = [b[0] - a[0], b[1] - a[1]];
      const t = Math.max(0, Math.min(1, ((e - a[0]) * dx + (n - a[1]) * dy) / (dx * dx + dy * dy || 1)));
      return Math.hypot(a[0] + dx * t - e, a[1] + dy * t - n) < wide;
    });
  }
  private green(i: number, j: number, size: number): boolean {
    const key = square(i, j);
    let yes = this.known.get(key);
    if (yes === undefined) {
      const [e, n] = [i * size, j * size];
      yes = (this.greens.some(({ ring, box }) => e > box[0] && e < box[2] && n > box[1] && n < box[3] && contains(ring, e, n)) || [GRASS, SCRUB, WOOD, MARSH].includes(this.cover.at(e, n))) && !this.site.built(e, n) && !this.site.pavement(e, n) && !this.onPath(e, n) && !this.water.has(e, n) && this.open(e, n);
      if (this.known.size > 60_000) this.known.clear();
      this.known.set(key, yes);
    }
    return yes;
  }
  update({ focus, camera }: Moment) {
    // Too small to see from the air.
    this.object.visible = camera.position.y - this.site.ground(focus.x, -focus.z) < 45;
    if (!this.object.visible || Math.hypot(focus.x - this.last.x, focus.z - this.last.z) < 2.5) return;
    this.last.copy(focus);
    const size = 0.52;
    const o = new THREE.Object3D();
    const counts = [0, 0, 0];
    const color = new THREE.Color();
    const put = (which: number, e: number, n: number, scale: number, seed: number) => {
      const mesh = this.meshes[which];
      if (counts[which] >= mesh.instanceMatrix.count) return;
      o.position.set(e, this.site.ground(e, n) + 0.06, -n);
      o.rotation.y = hash(seed) * 6.28;
      o.scale.setScalar(scale);
      o.updateMatrix();
      mesh.setMatrixAt(counts[which], o.matrix);
      mesh.setColorAt(counts[which]++, color);
    };
    const [ci, cj] = [Math.round(focus.x / size), Math.round(-focus.z / size)];
    const span = Math.ceil(this.reach / size);
    for (let i = ci - span; i <= ci + span; i++) {
      for (let j = cj - span; j <= cj + span; j++) {
        const seed = i * 12.9 + j * 78.2;
        const [e, n] = [(i + hash(seed) - 0.5) * size, (j + hash(seed + 1) - 0.5) * size];
        const d = Math.hypot(e - focus.x, n + focus.z);
        if (d > this.reach || !this.green(i, j, size) || this.spread(e, n, 0.12)) continue;
        // Beds of flowers and clumps of shrubs, with open lawn between them.
        const patch = hash(Math.floor(i / 9) * 3.7 + Math.floor(j / 9) * 9.1);
        const edge = Math.min(1, (this.reach - d) / 5);
        if (patch > 0.93 && hash(seed + 2) < 0.5) {
          color.copy(BLOOMS[Math.floor(patch * 1e4) % BLOOMS.length]);
          put(1, e, n, 0.8 + hash(seed + 3) * 0.5, seed);
        } else if (patch < 0.05 && hash(seed + 2) < 0.09 && !this.spread(e, n, 1.3)) {
          color.set('#7d9a55').multiplyScalar(0.8 + hash(seed + 4) * 0.4);
          put(2, e, n, 0.7 + hash(seed + 3) * 0.7, seed);
        }
        color.setRGB(0.17 + hash(seed + 5) * 0.06, 0.29 + hash(seed + 6) * 0.07, 0.075);
        put(0, e, n, edge * (0.75 + hash(seed + 7) * 0.5), seed);
      }
    }
    this.meshes.forEach((m, k) => {
      m.count = counts[k];
      m.visible = counts[k] > 0;
      if (!counts[k]) return;
      send(m.instanceMatrix, counts[k]);
      send(m.instanceColor, counts[k]);
    });
  }
}
