import * as THREE from 'three';
import type { Point } from '../geo/types.ts';
import { piece } from '../scene/shapes.ts';
import { box, cornice, drum, type Geo, gable, letters, type Made, type Tools } from './landmarks.ts';
import type { Sight } from './sights.ts';
import { arch, balusters, buildingOf, chance, every, flag, mass, middle, pane, pillar, sides, sidesOf, palm } from './walls.ts';

/** Union Square and the stores around it, the Metreon, and Temple Emanu-El. */
const PI = Math.PI;
const SF = 'San Francisco';
const HOME: [number, number] = [37.7936, -122.3975];
const PARK: [number, number] = [37.7729, -122.4612];

/** Lettering on a wall, `up` above sea level, facing `out`. */
function sign(group: THREE.Group, text: string, wide: number, high: number, at: Point, out: Point, up: number, night: { value: number }, day: string, lit: string) {
  const m = letters(text, wide, high, night, day, lit);
  m.position.set(at[0] + out[0] * 0.5, up, -at[1] - out[1] * 0.5);
  m.rotation.y = Math.atan2(out[0], -out[1]);
  group.add(m);
}

/** The Westin St. Francis of 1904: three grey stone wings side by side above Powell Street. */
function* stFrancis({ put, features, site }: Tools): Generator<void, Made> {
  const main = buildingOf(features, 'way/1091967971');
  if (!main) throw new Error('The St. Francis isn’t here.');
  const ring = main.rings[0];
  const mid = middle(ring);
  const base = site.ground(...mid);
  const [stone, light] = ['#a9a496', '#c9c3b3'];
  const top = main.height;
  const group = new THREE.Group();
  const g: Geo[] = [mass([ring], mid, -12, top, stone), mass([ring], mid, top, top + 0.6, light, 0.5)];
  g.push(...(yield* sidesOf(ring, mid, (len, i, at, out) => {
    const low = site.ground(...at) - base;
    const w: Geo[] = [box(len + 0.3, 0.7, 0.8, 0, low + 9.6, 0.3, light), ...cornice(len + 0.4, top - 1.6, 0.4, light, 1.5), box(len, 0.4, 0.5, 0, top - 9.4, 0.2, light)];
    if (len < 3) return w;
    const bays = every(len, 3.3, 0.9);
    bays.forEach((x, k) => {
      for (let f = 0; low + 11 + f * 3.7 + 2 < top - 2.4; f++) w.push(...pane(1.5, 2.1, x, low + 11 + f * 3.7, 0, light, i * 61 + k * 5 + f * 1.7));
      if (k % 2 === 0) w.push(...arch(2.3, 5.4, x, low + 1.6, 0.06, '#2c3840', light, '#c08a48'));
    });
    for (let y = low + 0.8; y < low + 9; y += 0.9) w.push(box(len, 0.08, 0.1, 0, y, 0.02, '#8f8a7d'));
    if (out[0] > 0.8 && len > 20) {
      // The Powell Street door: tall columns, red awnings and flags.
      for (const x of every(len, len / 9, 0.8)) w.push(...pillar(8.6, 0.55, x, low + 0.4, 0.95, light, 14));
      for (const x of [-9, 0, 9]) w.push(piece(new THREE.BoxGeometry(5, 0.12, 3).rotateX(0.22).translate(x, low + 4.6, 2.3), { color: '#7a1f2b' }), ...flag(6, x, low + 10, 1.6, x ? ['#d9b24a', '#7a1f2b'] : ['#b22234', '#ffffff', '#3c3b6e'], 3));
      sign(group, 'THE ST. FRANCIS', 17, 1.3, [at[0] + out[0], at[1] + out[1]], out, base + low + 8.9, site.night, '#d9b24a', '#ffdf9a');
    }
    return w;
  })));
  yield;
  group.add(put(g, mid, [1, 0]));
  return { object: group, instead: [main.id] };
}

/** Macy's glass front on Geary Street, with its great wreaths in December. */
function stores({ put, features, site }: Tools): Made {
  const group = new THREE.Group();
  const winter = [10, 11].includes(new Date().getMonth());
  const front = (id: string, face: Point, dress: (len: number, low: number, top: number, at: Point, out: Point) => Geo[]) => {
    const b = buildingOf(features, id);
    if (!b) return;
    const mid = middle(b.rings[0]);
    const base = site.ground(...mid);
    const g = sides(b.rings[0], mid, (len, _i, at, out) => (len > 12 && out[0] * face[0] + out[1] * face[1] > 0.9 ? dress(len, site.ground(...at) - base, b.height, at, out) : []));
    if (g.length) group.add(put(g, mid, [1, 0]));
  };
  const abs = (id: string, up: number) => site.ground(...middle(buildingOf(features, id)!.rings[0])) + up;
  front('way/32863633', [-0.157, 0.988], (len, low, top, at, out) => {
    const g: Geo[] = [box(len, top - low, 0.3, 0, (top + low) / 2, 0.2, '#e4e2da')];
    const wide = Math.min(46, len - 8);
    // Eight floors of glass over the square.
    g.push(piece(new THREE.PlaneGeometry(wide, top - low - 7).translate(0, (top + low) / 2 + 2, 0.45), { color: '#4b626e', shine: 0.85, glow: '#a07c4a' }));
    for (const x of every(wide, 2.4, 0)) g.push(box(0.14, top - low - 7, 0.3, x, (top + low) / 2 + 2, 0.5, '#d8dad8', 0.4));
    for (let y = low + 6; y < top - 1; y += 4.1) g.push(box(wide, 0.35, 0.34, 0, y, 0.5, '#d8dad8', 0.4));
    if (winter) for (const x of every(wide, 7, 1)) for (let y = low + 10; y < top - 4; y += 8.2) g.push(piece(new THREE.TorusGeometry(1.35, 0.4, 8, 22).translate(x, y, 0.95), { color: '#24573a', glow: '#3a6a3a' }), box(0.9, 0.5, 0.3, x, y - 1.3, 1.25, '#c22430', 0.3, '#ff4a3a'), ...Array.from({ length: 10 }, (_, k) => piece(new THREE.SphereGeometry(0.09, 5, 4).translate(x + Math.cos(k * 0.63) * 1.35, y + Math.sin(k * 0.63) * 1.35, 1.36), { color: '#ffe9b0', glow: '#ffdd88' })));
    g.push(box(len, 0.4, 3, 0, low + 5.2, 1.6, '#b9bcba', 0.3), box(len - 2, 3.8, 0.1, 0, low + 2.6, 0.46, '#38464d', 0.8, '#d8a860'));
    sign(group, "macy's", 15, 3.6, [at[0] + out[0] * 0.7, at[1] + out[1] * 0.7], out, abs('way/32863633', top - 3.4), site.night, '#c8202c', '#ff3a34');
    return g;
  });
  front('way/32863589', [0.157, -0.988], (len, low, top, at, out) => {
    const g: Geo[] = [...cornice(len, top - 0.8, 0.2, '#e9e5da')];
    for (const x of every(len, 5, 0.8)) for (const y of [low + 7, low + 13, low + 19]) if (y + 4 < top) g.push(box(2.6, 4.2, 0.2, x, y + 2, 0.1, '#46555d', 0.8, chance(x + y) > 0.4 ? '#a07c4a' : undefined), box(3, 0.24, 0.4, x, y - 0.2, 0.2, '#e9e5da'));
    sign(group, 'SAKS FIFTH AVENUE', 18, 1.3, at, out, abs('way/32863589', low + 5.6), site.night, '#23282b', '#fff0cc');
    return g;
  });
  front('way/35536963', [0.157, -0.988], (_len, low, _top, at, out) => {
    sign(group, 'TIFFANY & CO.', 11, 1.1, at, out, abs('way/35536963', low + 5.8), site.night, '#2c3a3a', '#d8fff8');
    return [0, 1, 2].map((k) => box(3, 0.16, 1.4, (k - 1) * 5.6, low + 4.4, 0.7, '#81d8d0'));
  });
  // Apple's doors: glass two floors high.
  front('way/332223480', [0.157, -0.988], (len, low, top) => [piece(new THREE.PlaneGeometry(len - 3, top - low - 2).translate(0, (top + low) / 2 - 0.4, 0.2), { color: '#7f97a1', shine: 0.95, glow: '#fff0d0' }), ...every(len, 6.4, 1.5).map((x) => box(0.08, top - low - 2, 0.5, x, (top + low) / 2 - 0.4, 0.3, '#cfd6d8', 0.7)), box(len + 0.6, 0.6, 3, 0, top - 0.3, 1.2, '#dcdedd', 0.4)]);
  return { object: group, of: ['way/32863633', 'way/32863589', 'way/35536963', 'way/332223480'] };
}

/** The square itself: palms, terraces, and in December the great tree. */
function square({ put, site }: Tools): Made {
  const group = new THREE.Group();
  const along: Point = [0.988, 0.153];
  const spot = (x: number, y: number): Point => [-880.5 + 0.988 * x - 0.153 * y, -629 + 0.153 * x + 0.988 * y];
  [[-36, -22], [-36, 22], [36, -22], [36, 22], [-24, -28], [24, -28], [-24, 28], [24, 28]].forEach(([x, y], k) => group.add(put(palm(k), spot(x, y), along)));
  let lights: THREE.Points | undefined;
  const month = new Date().getMonth();
  if (month === 11 || (month === 10 && new Date().getDate() > 20)) {
    const tree: Geo[] = [drum(0.5, 0.4, 3, 0, 1.5, 0, '#5b432c', 10), box(5, 0.7, 5, 0, 0.35, 0, '#8d1f28')];
    for (let i = 0; i < 13; i++) tree.push(piece(new THREE.ConeGeometry(5.6 - i * 0.41, 3.4, 18, 1, true).translate(0, 3.6 + i * 1.62, 0).rotateY(i), { color: i % 2 ? '#1d4a2c' : '#245636' }));
    for (let i = 0; i < 150; i++) {
      const t = (i + 0.5) / 150;
      const r = 5.7 * (1 - t) + 0.3;
      tree.push(piece(new THREE.SphereGeometry(0.2, 8, 6).translate(Math.cos(i * 2.4) * r, 2.9 + t * 21, Math.sin(i * 2.4) * r), { color: ['#c22430', '#d8b04a', '#e8e6df', '#2f6fb0'][i % 4], shine: 0.8 }));
    }
    for (let k = 0; k < 5; k++) tree.push(piece(new THREE.ConeGeometry(0.26, 1.5, 4).translate(0, 0.75, 0).rotateZ((k / 5) * PI * 2).translate(0, 25.6, 0), { color: '#ffe28a', shine: 0.6, glow: '#ffdf80' }));
    group.add(put(tree, spot(-15, 4), along));
    // Eleven hundred lights that glimmer.
    const [at, own]: [number[], number[]] = [[], []];
    for (let i = 0; i < 1100; i++) {
      const t = i / 1100;
      const r = 5.8 * (1 - t) + 0.25;
      at.push(Math.cos(i * 0.377) * r, 2.7 + t * 21.6, Math.sin(i * 0.377) * r);
      own.push(chance(i));
    }
    const g = new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(at, 3)).setAttribute('own', new THREE.Float32BufferAttribute(own, 1));
    const seconds = { value: 0 };
    lights = new THREE.Points(g, new THREE.ShaderMaterial({
      uniforms: { uSeconds: seconds, uNight: site.night }, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
      vertexShader: 'attribute float own; uniform float uSeconds; varying float vOn; void main() { vec4 e = modelViewMatrix * vec4(position, 1.0); gl_Position = projectionMatrix * e; gl_PointSize = clamp(140.0 / -e.z, 1.5, 9.0); vOn = 0.35 + 0.65 * pow(0.5 + 0.5 * sin(uSeconds * (1.0 + own * 2.0) + own * 60.0), 3.0); }',
      fragmentShader: 'uniform float uNight; varying float vOn; void main() { float r = length(gl_PointCoord - 0.5) * 2.0; gl_FragColor = vec4(vec3(1.0, 0.86, 0.55) * vOn * smoothstep(1.0, 0.1, r) * (0.25 + uNight), 1.0); }',
    }));
    group.add(put(lights, spot(-15, 4), along));
    lights.onBeforeRender = () => (seconds.value = (Date.now() / 1000) % 1000);
  }
  // Café tables under red umbrellas.
  for (let i = 0; i < 9; i++) group.add(put([drum(0.4, 0.4, 0.05, 0, 0.74, 0, '#d9dcdc', 14, 0.4), drum(0.04, 0.04, 2.5, 0, 1.25, 0, '#8d9294', 6, 0.5), piece(new THREE.ConeGeometry(1.4, 0.55, 8, 1, true).translate(0, 2.6, 0), { color: i % 3 ? '#a3241c' : '#f1ece0' }), piece(new THREE.ConeGeometry(1.38, 0.5, 8, 1, true).scale(-1, 1, 1).translate(0, 2.58, 0), { color: '#8d1f28' }), ...[0, 1, 2].flatMap((k) => [box(0.4, 0.05, 0.4, Math.cos(k * 2.1) * 0.85, 0.45, Math.sin(k * 2.1) * 0.85, '#3a3f41'), box(0.04, 0.45, 0.04, Math.cos(k * 2.1) * 0.85, 0.22, Math.sin(k * 2.1) * 0.85, '#3a3f41')])], spot(18 + (i % 3) * 4, -8 + Math.floor(i / 3) * 5), along));
  return { object: group };
}

/** The Metreon: brushed metal on Fourth Street, and a wall of glass looking over Yerba Buena Gardens. */
function metreon({ put, features, site }: Tools): Made {
  const b = buildingOf(features, 'way/24307421');
  if (!b) throw new Error('The Metreon isn’t here.');
  const ring = b.rings[0];
  const mid = middle(ring);
  const base = site.ground(...mid);
  const top = 26;
  const [metal, dark, pale] = ['#9aa1a5', '#4a5358', '#d5d9da'];
  const group = new THREE.Group();
  const g: Geo[] = [mass([ring], mid, -8, top, metal), mass([ring], mid, top, top + 0.9, pale, 0.4)];
  // Plant and film projection houses on the roof.
  for (const [e, n, w, h, d] of [[-500, -1030, 34, 6, 22], [-470, -1062, 22, 4, 18], [-535, -1005, 18, 5, 14]]) g.push(box(w, h, d, 0, top + h / 2, 0, '#8a9195').rotateY(PI / 4).translate(e - mid[0], 0, mid[1] - n));
  g.push(...sides(ring, mid, (len, i, at, out) => {
    const low = site.ground(...at) - base;
    const w: Geo[] = [];
    const garden = out[0] * 0.705 + out[1] * 0.709 > 0.45;
    if (garden) {
      // Glass from the lawn to the roof, floors glowing behind it.
      w.push(piece(new THREE.PlaneGeometry(len, top - low - 1.4).translate(0, (top + low) / 2, 0.3), { color: '#5d7884', shine: 0.92, glow: '#b98f58' }));
      for (const x of every(len, 1.9, 0)) w.push(box(0.1, top - low - 1, 0.36, x, (top + low) / 2, 0.4, pale, 0.5));
      for (let y = low + 5.6; y < top; y += 5.4) w.push(box(len, 0.7, 0.5, 0, y, 0.3, pale, 0.4));
      if (len > 12) w.push(box(len, 0.25, 4.4, 0, low + 5.4, 2.5, pale, 0.4), ...every(len, 6, 1).map((x) => drum(0.14, 0.14, 5.3, x, low + 2.7, 4.4, '#70797d', 8, 0.5)));
      return w;
    }
    // Panels in a running bond.
    for (let y = low + 6.4, r = 0; y < top - 1; y += 2.4, r++) {
      w.push(box(len, 0.06, 0.08, 0, y, 0.02, dark));
      for (const x of every(len, 4.6, 0)) if (len > 5) w.push(box(0.06, 2.4, 0.08, x + (r % 2) * 2.3 * (len > 9 ? 1 : 0), y + 1.2, 0.02, dark));
    }
    if (len > 6) {
      w.push(piece(new THREE.PlaneGeometry(len - 1, 4.6).translate(0, low + 2.7, 0.1), { color: '#3a474e', shine: 0.8, glow: '#d2a262' }), box(len, 0.5, 2.4, 0, low + 5.5, 1.1, pale, 0.4));
      for (const x of every(len, 3.4, 0.5)) w.push(box(0.16, 4.8, 0.24, x, low + 2.6, 0.16, pale, 0.4));
      if (len > 26) for (const x of every(len, 16, 5)) w.push(box(6.6, 9.4, 0.3, x + 1, low + 14.5, 0.2, ['#1f3a6b', '#8d1f28', '#1c5a50', '#5a2f6b'][(i + Math.round(x)) & 3], 0.4, '#3a3a4a'), box(6, 8.8, 0.1, x + 1, low + 14.5, 0.4, ['#3f6fc0', '#d2553f', '#3aa08c', '#a060c0'][(i + Math.round(x)) & 3], 0.5, ['#2a4a90', '#90301f', '#1f6a58', '#603080'][(i + Math.round(x)) & 3]));
    }
    return w;
  }));
  // Names over the corner of Fourth and Mission, and a round red mark on the roof edge.
  const face: Point = [-0.705, -0.709];
  const wall: Point = [-556.5, -1030.5];
  sign(group, 'METREON', 15, 3, wall, face, base + 21.5, site.night, '#f4f6f6', '#ffffff');
  sign(group, 'AMC THEATRES  IMAX', 13, 1.2, [-545.5, -1041.5], face, base + 8, site.night, '#f4f6f6', '#ffe9c0');
  const north: Point = [-0.709, 0.705];
  sign(group, 'METREON', 13, 2.6, [-548.5, -981.7], north, base + 21.5, site.night, '#f4f6f6', '#ffffff');
  const target = new THREE.Group();
  target.add(put([piece(new THREE.CylinderGeometry(3, 3, 0.35, 40).rotateX(PI / 2), { color: '#cc1f2c', glow: '#ff2a34' }), piece(new THREE.CylinderGeometry(2.05, 2.05, 0.4, 36).rotateX(PI / 2), { color: '#f7f7f5', glow: '#fff4f0' }), piece(new THREE.CylinderGeometry(1.05, 1.05, 0.46, 30).rotateX(PI / 2), { color: '#cc1f2c', glow: '#ff2a34' })], [0, 0], [1, 0], NaN));
  target.position.set(-532.5 + north[0] * 0.7, base + 21.3, 965.7 - north[1] * 0.7);
  target.rotation.y = Math.atan2(north[0], -north[1]);
  group.add(target);
  group.add(put(g, mid, [1, 0]));
  return { object: group, instead: [b.id] };
}

/** Temple Emanu-El, 1926: a dome of orange tiles 45 metres up, and a cloistered court before it. */
function emanuEl({ put, features, site }: Tools): Made {
  const [court, hall] = ['relation/3654752', 'way/1153003006'].map((id) => buildingOf(features, id));
  if (!court || !hall) throw new Error('Emanu-El isn’t here.');
  const [cream, trim, tile] = ['#e6d8b8', '#f2e8cf', '#b9643a'];
  const mid = middle(hall.rings[0]);
  const along: Point = [0.9985, 0.055];
  const group = new THREE.Group();
  const g: Geo[] = [];
  // The great hall: a cube with a deep arch in each face, and buttressed corners.
  g.push(box(27, 27, 27, 0, 9.5, 0, cream), ...[0, 1, 2].map((i) => box(27.6 + i * 0.5, 0.35, 27.6 + i * 0.5, 0, 22.4 + i * 0.35, 0, trim)));
  for (const [x, z] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) g.push(box(5, 29, 5, x * 12.4, 10.5, z * 12.4, cream), box(5.5, 0.5, 5.5, x * 12.4, 25, z * 12.4, trim), piece(new THREE.ConeGeometry(3.8, 2.4, 4).rotateY(PI / 4).translate(x * 12.4, 26.4, z * 12.4), { color: tile }));
  for (let s = 0; s < 4; s++) {
    const f: Geo[] = [...arch(12.6, 16, 0, 4.4, 13.6, '#31404a', trim, '#b98a4a'), piece(new THREE.TorusGeometry(6.9, 0.55, 6, 28, PI).translate(0, 14.1, 13.6), { color: trim })];
    // Coloured glass: fire on one side and water on the other.
    const hues = s % 2 ? ['#c9482e', '#e0912f', '#8d2f4b'] : ['#2f6fb0', '#3aa0a0', '#284a8a'];
    for (let i = -2; i <= 2; i++) f.push(box(0.24, 15.4 - Math.abs(i) * 1.6, 0.4, i * 2.3, 11.8 - Math.abs(i) * 0.8, 13.7, trim), piece(new THREE.PlaneGeometry(1.5, 9).translate(i * 2.2 + 1.1 * (i < 2 ? 1 : -1), 9.6, 13.72), { color: hues[(i + 2) % 3], shine: 0.5, glow: hues[(i + 2) % 3] }));
    f.push(box(12.6, 0.4, 0.5, 0, 14.2, 13.7, trim));
    g.push(...f.map((q) => q.rotateY((s * PI) / 2)));
  }
  g.push(drum(12.4, 12.2, 3.6, 0, 25.2, 0, cream, 40), drum(12.8, 12.8, 0.5, 0, 27.1, 0, trim, 40));
  for (let i = 0; i < 24; i++) g.push(piece(new THREE.PlaneGeometry(1.1, 1.9).translate(0, 25.3, 12.36).rotateY((i / 24) * PI * 2), { color: '#31404a', shine: 0.6, glow: '#c08a48' }));
  g.push(piece(new THREE.SphereGeometry(12.3, 48, 18, 0, PI * 2, 0, PI / 2).scale(1, 1.18, 1).translate(0, 27.3, 0), { color: tile, shine: 0.25 }));
  // Courses of tile, and ribs.
  for (let i = 1; i < 16; i++) {
    const a = (i / 16) * (PI / 2);
    g.push(piece(new THREE.TorusGeometry(12.32 * Math.cos(a), 0.06, 4, 44).rotateX(PI / 2).translate(0, 27.3 + 12.32 * 1.18 * Math.sin(a), 0), { color: '#9c5230' }));
  }
  g.push(drum(1.2, 1, 1.6, 0, 42.4, 0, trim, 12), piece(new THREE.SphereGeometry(1, 14, 8, 0, PI * 2, 0, PI / 2).translate(0, 43.2, 0), { color: tile, shine: 0.3 }), drum(0.08, 0.03, 2, 0, 45, 0, '#d8b04a', 6, 0.7));
  group.add(put(g, mid, along));

  // The wings and the cloister around the court, under low tiled roofs.
  const m2 = middle(court.rings[0]);
  const b2 = site.ground(...m2);
  const wings: Geo[] = [mass(court.rings, m2, -8, 9.4, cream), mass(court.rings, m2, 9.4, 9.8, trim, 0.4)];
  const wall = (inward: boolean) => (len: number, i: number, at: Point): Geo[] => {
    const low = site.ground(...at) - b2;
    const w: Geo[] = [piece(new THREE.BoxGeometry(len + 0.6, 0.24, 2.4).rotateX(0.42).translate(0, 9.9, -0.4), { color: tile }), ...cornice(len, 9.1, 0.1, trim, 0.5)];
    if (len < 3) return w;
    if (inward) for (const x of every(len, 4, 0.4)) w.push(...arch(2.9, 5, x, low + 0.2, 0.05, '#4a4034', trim, '#c08a48'), ...pillar(3.6, 0.22, x + 2, low + 0.2, 0.3, trim));
    else for (const x of every(len, 4.6, 1)) w.push(...arch(1.5, 3.6, x, low + 1.4, 0.03, '#31404a', trim, chance(i * 9 + x) > 0.4 ? '#8a6632' : undefined), ...pane(1.2, 1.5, x, low + 6, 0, trim, i * 5 + x));
    return w;
  };
  wings.push(...sides(court.rings[0], m2, wall(false)));
  for (const r of court.rings.slice(1)) wings.push(...sides(r, m2, wall(true), true));
  group.add(put(wings, m2, [1, 0]));
  // The court's fountain, and the gate on Arguello and Lake.
  const yard = court.rings[1] ? middle(court.rings[1]) : ([m2[0], m2[1] - 20] as Point);
  group.add(put([drum(2.6, 2.6, 0.6, 0, 0.3, 0, trim, 8), drum(2.3, 2.3, 0.08, 0, 0.62, 0, '#4d8391', 24, 0.9), drum(0.24, 0.2, 1.5, 0, 1.2, 0, trim, 10), drum(0.3, 0.95, 0.3, 0, 2, 0, trim, 16)], yard, along));
  const gate: Point = [115.4, 1566.6];
  group.add(put([box(13, 12.4, 2.6, 0, 5.2, 0, cream), ...arch(6.2, 9, 0, 0.2, 1.32, '#4a3520', trim, '#c08a48'), gable(14, 3.8, 1.6, 11.4, tile), ...[0, 1, 2, 3].map((i) => box(12 - i * 0.8, 0.22, 4 - i * 0.8, 0, i * 0.22, 3 - i * 0.4, '#b9b3a4')), ...balusters(5, 0.2, -1.4, trim)], gate, along));
  sign(group, 'EMANU-EL', 6.4, 0.9, [gate[0] + 0.055 * 0.95, gate[1] - 0.95], [0.055, -0.9985], site.ground(...gate) + 10.2, site.night, '#8a6a2c', '#ffdf9a');
  return { object: group, instead: [court.id, hall.id] };
}

export const GRAND: Sight[] = [
  { city: SF, from: HOME, at: [-990, -646], size: 70, make: stFrancis },
  { city: SF, from: HOME, at: [-860, -630], size: 170, make: stores },
  { city: SF, from: HOME, at: [-880, -629], size: 55, make: square },
  { city: SF, from: HOME, at: [-492, -1042], size: 105, make: metreon },
  { city: SF, from: PARK, at: [118, 1610], size: 62, make: emanuEl },
];
