import * as THREE from 'three';
import type { Features, Point } from '../geo/types.ts';
import { merge, piece } from '../scene/shapes.ts';
import { around, box, cornice, drum, gable, type Geo, lancet, letters, type Made, type Tools } from './landmarks.ts';
import { column, lathe, type Sight, slab } from './sights.ts';

/** More of San Francisco's landmarks, each given in the frame of one spot on the globe. */

const PI = Math.PI;
const SF = 'San Francisco';
const PARK: [number, number] = [37.7729, -122.4612];
const WEST: [number, number] = [37.781, -122.4988];
const CIVIC: [number, number] = [37.7747, -122.4282];
const POTRERO: [number, number] = [37.7603, -122.3918];

const chance = (n: number) => {
  const x = Math.sin(n * 127.1) * 43758.5453;
  return x - Math.floor(x);
};
const facing = (degrees: number): Point => [Math.cos((degrees * PI) / 180), Math.sin((degrees * PI) / 180)];
const find = (f: Features, id: string) => {
  const b = f.buildings.find((x) => x.id.split('#')[0] === id);
  if (!b) throw new Error(`${id} isn’t on the map`);
  return b;
};

// Shapes that follow an outline on the map. They're laid out east and north of `at`, not yet turned.

/** The outline running anticlockwise, so its walls face outwards. */
function outward(ring: Point[]): Point[] {
  const area = ring.reduce((s, [x, y], i) => s + x * ring[(i + 1) % ring.length][1] - ring[(i + 1) % ring.length][0] * y, 0);
  return area > 0 ? ring : [...ring].reverse();
}
/** The same outline, pushed out by some metres. */
function grown(ring: Point[], by: number): Point[] {
  return ring.map((p, i) => {
    const a = ring[(i + ring.length - 1) % ring.length];
    const b = ring[(i + 1) % ring.length];
    const [ux, uy] = [p[0] - a[0], p[1] - a[1]];
    const [vx, vy] = [b[0] - p[0], b[1] - p[1]];
    const [lu, lv] = [Math.hypot(ux, uy) || 1, Math.hypot(vx, vy) || 1];
    const [nx, ny] = [uy / lu + vy / lv, -ux / lu - vx / lv];
    const k = (2 * by) / Math.max(1, nx * nx + ny * ny);
    return [p[0] + nx * k, p[1] + ny * k];
  });
}
/** A skin stretched over outlines at rising heights. */
function skin(levels: [Point[], number][], color: string, at: Point, { closed = true, shine = 0, glow = undefined as string | undefined } = {}): Geo {
  const v: number[] = [];
  for (let l = 1; l < levels.length; l++) {
    const [[low, y0], [high, y1]] = [levels[l - 1], levels[l]];
    for (let i = 0; i < low.length - (closed ? 0 : 1); i++) {
      const j = (i + 1) % low.length;
      const [a, b, c, d] = [[low[i], y0], [low[j], y0], [high[j], y1], [high[i], y1]].map(([p, y]) => [(p as Point)[0] - at[0], y as number, at[1] - (p as Point)[1]]);
      v.push(...a, ...b, ...c, ...a, ...c, ...d);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(v, 3));
  g.computeVertexNormals();
  return piece(g, { color, shine, glow });
}
/** An outline with its holes cut out, raised from one height to another. */
function block([ring, ...holes]: Point[][], low: number, high: number, color: string, at: Point): Geo {
  const flat = (r: Point[]) => r.map(([e, n]) => new THREE.Vector2(e - at[0], n - at[1]));
  const s = new THREE.Shape(flat(ring));
  s.holes.push(...holes.map((h) => new THREE.Path(flat(h))));
  return piece(new THREE.ExtrudeGeometry(s, { depth: high - low, bevelEnabled: false }).rotateX(-PI / 2).translate(0, low, 0), { color });
}
/** Things repeated along every wall of an outline. Each is made with x along the wall and z out of it. */
function along(ring: Point[], at: Point, step: number, make: (bay: number, seed: number, wall: number) => Geo[], { min = step * 0.8, only = (_: number, _length: number): boolean => true } = {}): Geo[] {
  return ring.flatMap((p, i) => {
    const q = ring[(i + 1) % ring.length];
    const length = Math.hypot(q[0] - p[0], q[1] - p[1]);
    if (length < min || !only(i, length)) return [];
    const n = Math.max(1, Math.round(length / step));
    const turn = Math.atan2(q[1] - p[1], q[0] - p[0]);
    return Array.from({ length: n }, (_, k) => {
      const t = (k + 0.5) / n;
      return make(length / n, i * 57 + k, i).map((g) => g.rotateY(turn).translate(p[0] + (q[0] - p[0]) * t - at[0], 0, at[1] - p[1] - (q[1] - p[1]) * t));
    }).flat();
  });
}
/** Mouldings round the top of an outline. */
const crown = (ring: Point[], y: number, color: string, at: Point, big = 1): Geo[] => [
  skin([[grown(ring, 0.02), y - 0.7 * big], [grown(ring, 0.25 * big), y - 0.6 * big], [grown(ring, 0.3 * big), y - 0.2 * big], [grown(ring, 0.8 * big), y], [grown(ring, 0.8 * big), y + 0.35 * big], [grown(ring, -0.4), y + 0.45 * big]], color, at),
];

/** A roof that sweeps up at the eaves and curls at its corners. */
function swept(w: number, d: number, topW: number, topD: number, rise: number, curl: number, y: number, color: string): Geo[] {
  const rows = 6;
  const per = 8;
  const ring = (t: number): THREE.Vector3[] => {
    const [hw, hd] = [(w + (topW - w) * t) / 2, (d + (topD - d) * t) / 2];
    const list: THREE.Vector3[] = [];
    for (let side = 0; side < 4; side++) {
      for (let k = 0; k < per; k++) {
        const s = (k / per) * 2 - 1;
        const [x, z] = [[s, 1], [1, -s], [-s, -1], [-1, s]][side];
        list.push(new THREE.Vector3(x * hw, y + rise * t ** 1.45 + curl * (1 - t) ** 2 * Math.abs(s) ** 3, z * hd));
      }
    }
    return list;
  };
  const v: number[] = [];
  const quad = (a: THREE.Vector3, b: THREE.Vector3, c: THREE.Vector3, e: THREE.Vector3) => v.push(...a, ...b, ...c, ...a, ...c, ...e);
  for (let r = 0; r < rows; r++) {
    const [lo, hi] = [ring(r / rows), ring((r + 1) / rows)];
    for (let i = 0; i < lo.length; i++) quad(lo[i], lo[(i + 1) % lo.length], hi[(i + 1) % lo.length], hi[i]);
  }
  // Its underside, and the thickness of its edge.
  const under: number[] = [];
  const [edge, middle] = [ring(0), ring(0.75)];
  for (let i = 0; i < edge.length; i++) {
    const j = (i + 1) % edge.length;
    const drop = (p: THREE.Vector3, by: number) => new THREE.Vector3(p.x, p.y - by, p.z);
    quad(drop(edge[i], 0.18), drop(edge[j], 0.18), edge[j], edge[i]);
    const [a, b] = [drop(edge[i], 0.18), drop(edge[j], 0.18)];
    const [c, e] = [new THREE.Vector3(middle[j].x, y + 0.1, middle[j].z), new THREE.Vector3(middle[i].x, y + 0.1, middle[i].z)];
    under.push(...a, ...c, ...b, ...a, ...e, ...c);
  }
  return ([[v, color], [under, '#8d3a28']] as const).map(([list, c]) => {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(list, 3));
    g.computeVertexNormals();
    return piece(g, { color: c });
  });
}

/** A painted board that lights up after dark. */
function board(w: number, h: number, night: { value: number }, draw: (g: CanvasRenderingContext2D, w: number, h: number) => void, lit = 0.9): THREE.Mesh {
  const c = document.createElement('canvas');
  const scale = Math.min(110, 1000 / Math.max(w, h));
  [c.width, c.height] = [Math.round(w * scale), Math.round(h * scale)];
  draw(c.getContext('2d')!, c.width, c.height);
  const map = new THREE.CanvasTexture(c);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 8;
  const m = new THREE.MeshStandardMaterial({ map, emissiveMap: map, emissive: '#ffffff', roughness: 0.6 });
  m.onBeforeRender = () => (m.emissiveIntensity = night.value * lit);
  return new THREE.Mesh(new THREE.PlaneGeometry(w, h), m);
}

// Golden Gate Park

const TOWER = [69, 72, 68, 73, 70, 71].map((n) => `way/14187500${n}`).concat('way/1418972817', 'way/1418972816');

/** Herzog & de Meuron's museum: a long, low body in dimpled copper, and a tower that twists as it climbs. */
function deYoung({ put, site, features }: Tools): Made {
  const at: Point = [-659, -155.6];
  const b = find(features, 'relation/1652482');
  const [ring, ...holes] = b.rings.map(outward);
  const HIGH = 12;
  const copper = ['#7c6452', '#745d4d', '#846a55', '#6f5d50', '#7b6a5a'];
  const glass = { color: '#1f2a30', shine: 0.85, glow: '#8a6a38' };
  const g: Geo[] = [
    block([ring, ...holes], -6, HIGH, '#77614f', at),
    // The roof spreads past the walls as one thin copper sheet.
    block([grown(ring, 1.1), ...holes], HIGH, HIGH + 0.7, '#6b5848', at),
    // Stamped and punched panels, no two quite alike.
    ...along(ring, at, 2.5, (bay, s) => [0, 1, 2, 3].map((k) => box(bay - 0.07, HIGH / 4 - 0.07, 0.14, 0, HIGH * ((k + 0.5) / 4), 0.05 + chance(s + k * 9) * 0.05, copper[Math.floor(chance(s * 3 + k * 17) * 5)], 0.18))),
    // Long windows at the foot of the walls.
    ...along(ring, at, 6, (bay, s) => (chance(s * 1.7) < 0.42 ? [piece(new THREE.BoxGeometry(bay - 0.1, 3, 0.1).translate(0, 1.9, 0.2), glass), box(bay, 0.14, 0.2, 0, 3.45, 0.22, '#3b332d'), box(0.08, 3, 0.16, 0, 1.9, 0.24, '#3b332d')] : [])),
    // The way in is a break in the copper, facing the concourse.
    ...along(ring, at, 20, (bay) => [piece(new THREE.BoxGeometry(bay - 1.4, 5.4, 0.2).translate(0, 2.7, 0.3), { ...glass, glow: '#c89a54' }), box(bay, 0.5, 3.4, 0, 5.7, 1.6, '#5d4c3f'), ...[-3, -1, 1, 3].map((x) => box(0.1, 5.4, 0.25, x, 2.7, 0.35, '#3b332d'))], { min: 9, only: (i) => Math.hypot(ring[i][0] + 614.2, ring[i][1] + 166.5) < 1 || Math.hypot(ring[i][0] + 622.4, ring[i][1] + 174) < 1 }).filter((_, i) => i < 7),
    // Glass round the fern courts.
    ...holes.flatMap((h) => along([...h].reverse(), at, 3, (bay) => [piece(new THREE.BoxGeometry(bay - 0.08, HIGH - 1.4, 0.1).translate(0, (HIGH - 1.4) / 2, 0.1), glass), box(0.1, HIGH, 0.2, bay / 2, HIGH / 2, 0.12, '#3b332d')], { min: 1.5 })),
    ...holes.map((h) => slab(h, -5, 0.1, '#56683c', at)),
  ];
  // Each floor of the tower turns a little further, from the museum's own line to the city's.
  const floors: [Point[], number, number][] = TOWER.map((id) => {
    const part = find(features, id);
    const r = outward(part.rings[0]);
    // Starts every floor at its northern corner.
    const first = r.reduce((m, p, i) => (p[1] > r[m][1] ? i : m), 0);
    return [[...r.slice(first), ...r.slice(0, first)], part.base ?? 13, part.height];
  });
  const up = (h: number) => HIGH + ((h - 13) / 38) * (43.9 - HIGH);
  floors.forEach(([r, low, high], i) => {
    const next = floors[i + 1]?.[0] ?? r;
    const last = i === floors.length - 1;
    const steps = 4;
    const mix = (t: number): Point[] => r.map((p, k) => [p[0] + (next[k][0] - p[0]) * t, p[1] + (next[k][1] - p[1]) * t]);
    for (let s = 0; s < steps; s++) {
      const [y0, y1] = [up(low + ((high - low) * s) / steps), up(low + ((high - low) * (s + 1)) / steps)];
      const view = last && s > 0 && s < 3;
      g.push(skin([[mix(s / steps), y0], [mix((s + 1) / steps), y1 - 0.08]], view ? glass.color : copper[(i * 3 + s) % 5], at, view ? { shine: 0.85, glow: '#c89a54' } : { shine: 0.18 }));
      g.push(skin([[grown(mix((s + 1) / steps), -0.12), y1 - 0.08], [grown(mix((s + 1) / steps), -0.12), y1]], '#4d4037', at));
      if (view) g.push(...along(mix(s / steps), at, 2.6, (bay) => [box(0.12, y1 - y0, 0.2, bay / 2, (y0 + y1) / 2, 0.02, '#3b332d')]));
    }
  });
  const top = floors[floors.length - 1][0];
  g.push(slab(grown(top, 0.3), 43.6, 44.1, '#5d4c3f', at));
  return { object: put(g, at, [1, 0], (b.ground ?? 75.4) - site.ground(...at)), instead: ['relation/1652482', ...TOWER] };
}

/** Renzo Piano's museum under one square of park, lifted up and swelling over the domes inside. */
function academy({ put, site, features }: Tools): Made {
  const at: Point = [-430.9, -341.1];
  const b = find(features, 'way/28695389');
  const stone = '#cdc6b6';
  const steel = '#dfe2e2';
  const glass = { color: '#33454c', shine: 0.85, glow: '#a98448' };
  const g: Geo[] = [box(136, 16, 82, 0, 2.3, 0, stone), box(152, 6.2, 96, 0, -3, 0, '#b9b3a6')];
  // The glass canopy all round, full of solar cells, on thin steel posts.
  const [W, D] = [80.4, 51.5];
  for (const s of [-1, 1]) {
    g.push(piece(new THREE.BoxGeometry(W * 2, 0.16, 11).translate(0, 10.9, s * (D - 5.5)), { color: '#4b5a66', shine: 0.6 }), piece(new THREE.BoxGeometry(12, 0.16, D * 2 - 22).translate(s * (W - 6), 10.9, 0), { color: '#4b5a66', shine: 0.6 }));
    g.push(box(W * 2, 0.35, 0.3, 0, 10.9, s * D, steel), box(0.3, 0.35, D * 2, s * W, 10.9, 0, steel));
    for (let x = -76; x <= 76; x += 8) g.push(drum(0.13, 0.1, 10.8, x, 5.4, s * (D - 1.6), steel, 6), box(0.12, 0.3, 11, x, 10.6, s * (D - 5.5), steel));
    for (let z = -40; z <= 40; z += 8) g.push(drum(0.13, 0.1, 10.8, s * (W - 1.6), 5.4, z, steel, 6), box(12, 0.3, 0.12, s * (W - 6), 10.6, z, steel));
    for (let x = -78; x <= 78; x += 1.6) g.push(box(0.06, 0.05, 11, x, 11.02, s * (D - 5.5), '#8f9ba3'));
  }
  // The old stone halls at each side of a hall of glass.
  const front = (z: 1 | -1) => {
    const f: Geo[] = [piece(new THREE.BoxGeometry(37, 9.6, 0.4).translate(0, 4.9, 41.1), glass)];
    for (let x = -18.5; x <= 18.5; x += 2.3) f.push(box(0.09, 9.6, 0.2, x, 4.9, 41.4, steel));
    for (const y of [2.8, 5.2, 7.6]) f.push(box(37, 0.08, 0.2, 0, y, 41.4, steel));
    f.push(box(7, 3, 0.8, 0, 1.6, 41.5, '#25323a', 0.7));
    for (const s of [-1, 1]) {
      f.push(box(45, 0.7, 0.5, s * 43, 9.6, 41.2, '#bdb5a3'), box(45, 1, 0.5, s * 43, 0.6, 41.2, '#bdb5a3'));
      for (let i = 0; i < 6; i++) f.push(box(1.3, 8, 0.6, s * (22.6 + i * 8.1), 5, 41.2, '#d8d2c4'), box(4.4, 6, 0.2, s * (26.6 + i * 8), 5, 41.05, i % 2 ? '#b5ad9c' : '#5f7a4e'));
      f.push(box(1.7, 6, 0.1, s * 21, 5, 41.8, s > 0 ? '#c33a2c' : '#2f6c9c', 0, s > 0 ? '#401008' : '#0c2434'));
    }
    for (let i = 0; i < 6; i++) f.push(box(40 - i, 0.2, 6 - i * 0.8, 0, -0.9 + i * 0.18, 44 - i * 0.4, '#c4beb1'));
    return z > 0 ? f : f.map((x) => x.rotateY(PI));
  };
  g.push(...front(1), ...front(-1));
  for (const s of [-1, 1]) {
    g.push(piece(new THREE.BoxGeometry(0.4, 9, 74).translate(s * 68.1, 4.8, 0), glass));
    for (let z = -37; z <= 37; z += 3.1) g.push(box(0.2, 9, 0.1, s * 68.4, 4.8, z, steel));
  }

  // The living roof: seven hills, two of them the planetarium and the rainforest.
  const hills = [[-33, 0, 19, 8.2], [33, 0, 19, 8.2], [0, -26, 13, 3.6], [0, 27, 12, 3], [-57, 24, 10, 2.2], [58, -24, 10, 2.4], [57, 24, 9, 1.8]];
  const rise = (x: number, z: number) => {
    let h = 11.2;
    for (const [cx, cz, r, up] of hills) {
      const d = Math.hypot(x - cx, z - cz) / r;
      if (d < 1) h += up * (0.5 + 0.5 * Math.cos(d * PI)) ** 0.75;
    }
    return h;
  };
  const turf = new THREE.PlaneGeometry(140, 86, 84, 52).rotateX(-PI / 2);
  const p = turf.getAttribute('position');
  for (let i = 0; i < p.count; i++) p.setY(i, rise(p.getX(i), p.getZ(i)));
  const green = turf.toNonIndexed();
  green.computeVertexNormals();
  const lawn = piece(green, { color: '#6f7f45' });
  const [tint, where] = [lawn.getAttribute('color'), lawn.getAttribute('position')];
  const shades = ['#6f7f45', '#7f8a4c', '#8d8a50', '#5f7440', '#94874f'].map((c) => new THREE.Color(c));
  for (let i = 0; i < tint.count; i += 3) {
    const c = shades[Math.floor(chance(Math.floor(where.getX(i) / 3) * 13 + Math.floor(where.getZ(i) / 3) * 71 + 3) * 5)];
    for (let k = 0; k < 3; k++) tint.setXYZ(i + k, c.r, c.g, c.b);
  }
  g.push(lawn, box(141, 0.9, 0.5, 0, 11.1, 43.1, '#c9c3b5'), box(141, 0.9, 0.5, 0, 11.1, -43.1, '#c9c3b5'), box(0.5, 0.9, 86, 70.3, 11.1, 0, '#c9c3b5'), box(0.5, 0.9, 86, -70.3, 11.1, 0, '#c9c3b5'));
  // Round skylights over the two big hills, which open to let the heat out.
  for (const cx of [-33, 33]) {
    [[3.4, 6], [7, 11], [10.6, 16]].forEach(([r, n], ringOf) => {
      for (let i = 0; i < n; i++) {
        const a = ((i + ringOf * 0.5) / n) * PI * 2;
        const [x, z] = [cx + Math.cos(a) * r, Math.sin(a) * r];
        const e = 0.3;
        const normal = new THREE.Vector3((rise(x - e, z) - rise(x + e, z)) / (2 * e), 1, (rise(x, z - e) - rise(x, z + e)) / (2 * e)).normalize();
        const turn = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), normal);
        for (const m of [drum(0.95, 0.95, 0.5, 0, 0.1, 0, steel, 14), drum(0.8, 0.8, 0.56, 0, 0.12, 0, '#2c3d45', 14, 0.9)]) g.push(m.applyQuaternion(turn).translate(x, rise(x, z), z));
      }
    });
  }
  // The glass roof over the piazza in the middle.
  g.push(piece(new THREE.BoxGeometry(21, 0.3, 27).translate(0, 11.5, 0), { color: '#5d7480', shine: 0.9, glow: '#6a5330' }));
  for (let i = -4; i <= 4; i++) g.push(box(0.12, 0.2, 27, i * 2.6, 11.75, 0, steel), box(21, 0.2, 0.12, 0, 11.75, i * 3.3, steel));
  return { object: put(g, at, facing(222), (b.ground ?? 75.6) + 0.9 - site.ground(...at)), instead: ['way/28695389'] };
}

/** Rows of pollarded planes and elms round three fountains, in the bowl between the museums. */
function concourse({ put, site, features, stone }: Tools): Made {
  const group = new THREE.Group();
  const at: Point = [-555, -250];
  const u = facing(42);
  const spot = (x: number, z: number): Point => [at[0] + u[0] * x + u[1] * z, at[1] + u[1] * x - u[0] * z];
  const rock = '#c9c0ac';
  const water = '#cfe3ea';
  const fountains: [Point, number][] = [[[-554.8, -250], 10.4], [[-518.4, -217.7], 4.2], [[-591.2, -282.5], 4.2]];
  fountains.forEach(([p, r], i) => {
    const big = i === 0;
    const g: Geo[] = [lathe([[r + 0.7, -0.3], [r + 0.7, 0.55], [r - 0.1, 0.55], [r - 0.1, -0.2]], rock, 40), lathe([[0, 0.1], [r, 0.1]], '#5f93a6', 40, 0.8).scale(1, 1, -1)];
    const s = big ? 1.5 : 1;
    g.push(lathe([[1.3 * s, 0], [1.1 * s, 0.7 * s], [0.5 * s, 1 * s], [0.4 * s, 1.7 * s], [1.6 * s, 2.1 * s], [1.7 * s, 2.3 * s], [0.3 * s, 2.2 * s], [0.25 * s, 3 * s], [0, 3.2 * s]], rock, 20));
    for (let k = 0; k < (big ? 14 : 8); k++) {
      const a = (k / (big ? 14 : 8)) * PI * 2;
      const arc = new THREE.QuadraticBezierCurve3(new THREE.Vector3(r * 0.82, 0.1, 0), new THREE.Vector3(r * 0.6, big ? 4.6 : 2.4, 0), new THREE.Vector3(r * 0.28, 0.1, 0));
      g.push(piece(new THREE.TubeGeometry(arc, 10, 0.05, 4), { color: water, shine: 0.7 }).rotateY(a));
    }
    group.add(put(g, p, u));
  });

  // Cut back to the knuckle every winter, so their limbs end in fists.
  const paths = features.roads.flatMap((r) => r.points.slice(1).map((q, i) => ({ a: r.points[i], b: q, w: r.width / 2 })));
  const clear = (p: Point, by: number) => paths.every(({ a, b, w }) => {
    const [dx, dy] = [b[0] - a[0], b[1] - a[1]];
    const t = Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / (dx * dx + dy * dy || 1)));
    return Math.hypot(p[0] - a[0] - dx * t, p[1] - a[1] - dy * t) > w + by;
  });
  const kinds = [0, 1, 2].map((kind) => {
    const bark = '#8f8674';
    const parts: Geo[] = [drum(0.27, 0.2, 2.3, 0, 1.15, 0, bark, 7)];
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * PI * 2 + chance(kind * 7 + i) * 0.7;
      const reach = 1.3 + chance(kind * 11 + i) * 0.8;
      const high = 3.2 + chance(kind * 5 + i) * 0.7;
      const limb = new THREE.QuadraticBezierCurve3(new THREE.Vector3(0, 2.1, 0), new THREE.Vector3(reach * 0.75, 2.3, 0), new THREE.Vector3(reach, high, 0));
      parts.push(piece(new THREE.TubeGeometry(limb, 4, 0.1, 5), { color: bark }).rotateY(a));
      const tuft = (r: number, y: number, color: string) => piece(new THREE.IcosahedronGeometry(r, 1).scale(1, 0.72, 1).translate(Math.cos(a) * reach, high + y, -Math.sin(a) * reach), { color });
      parts.push(tuft(0.2, 0, bark), tuft(0.92, 0.45, ['#6d8240', '#7a8c48', '#627a3c'][(i + kind) % 3]));
    }
    return merge(parts);
  });
  const trees: [Point, number][] = [];
  for (let x = -72; x <= 76; x += 6.6) {
    for (let z = -33; z <= 33; z += 6.6) {
      const p = spot(x, z);
      if (Math.hypot(x / 82, z / 37) > 1.06 || !clear(p, 0.9) || site.built(...p)) continue;
      if (fountains.some(([f, r]) => Math.hypot(f[0] - p[0], f[1] - p[1]) < r + 2.8)) continue;
      trees.push([p, trees.length]);
    }
  }
  const frame = new THREE.Matrix4();
  kinds.forEach((shape, kind) => {
    const own = trees.filter(([, i]) => i % 3 === kind);
    const m = new THREE.InstancedMesh(shape, stone, own.length);
    own.forEach(([[e, n], i], k) => {
      const s = 0.88 + chance(i * 3.3) * 0.3;
      frame.makeRotationY(chance(i) * PI * 2).scale(new THREE.Vector3(s, s, s)).setPosition(e - at[0], site.ground(e, n) - site.ground(...at) - 0.05, at[1] - n);
      m.setMatrixAt(k, frame);
    });
    m.castShadow = m.receiveShadow = true;
    m.computeBoundingSphere();
    group.add(put(m, at, [1, 0]));
  });
  return { object: group };
}

/** The bandshell Claus Spreckels gave the city in 1900, in sandstone from Colusa. */
function templeOfMusic({ put, site }: Tools): Made {
  const at: Point = [-649, -336];
  const sand = '#cdbd9d';
  const dark = '#b5a383';
  const H = 21.9;
  const w = 17.8;
  const g: Geo[] = [];
  // A great arch, and behind it a coffered half dome that throws the music forward.
  const R = 6.2;
  const spring = 9.6;
  const face = new THREE.Shape([new THREE.Vector2(-w / 2, 0), new THREE.Vector2(w / 2, 0), new THREE.Vector2(w / 2, H - 3.4), new THREE.Vector2(-w / 2, H - 3.4)]);
  const hole = new THREE.Path();
  hole.moveTo(-R, 1.5).lineTo(R, 1.5).lineTo(R, spring).absarc(0, spring, R, 0, PI, false).lineTo(-R, 1.5);
  face.holes.push(hole);
  g.push(
    piece(new THREE.ExtrudeGeometry(face, { depth: 2, bevelEnabled: false, curveSegments: 24 }).translate(0, 0, 2), { color: sand }),
    piece(new THREE.CylinderGeometry(R, R, spring - 1.5, 28, 1, true, PI / 2, PI).scale(-1, 1, 1).translate(0, (spring + 1.5) / 2, 2), { color: '#c4b492' }),
    piece(new THREE.SphereGeometry(R, 28, 12, 0, PI, 0, PI / 2).scale(-1, 1, 1).translate(0, spring, 2), { color: '#c4b492' }),
    box(w, H - 3.4, 1, 0, (H - 3.4) / 2, -6.4, sand), box(2.2, H - 3.4, 8, -w / 2 + 1.1, (H - 3.4) / 2, -1.6, sand), box(2.2, H - 3.4, 8, w / 2 - 1.1, (H - 3.4) / 2, -1.6, sand), box(w, 1, 8.6, 0, H - 3.8, -1.4, sand),
    box(w, 1.5, 11, 0, 0.75, 0, dark), piece(new THREE.CylinderGeometry(6.6, 6.9, 1.5, 30, 1, false, -PI / 2, PI).translate(0, 0.75, 4), { color: dark }),
    piece(new THREE.TorusGeometry(R + 0.35, 0.35, 6, 32, PI).translate(0, spring, 4), { color: dark }),
    box(w + 0.6, 2.2, 9.6, 0, H - 1.6, -1, sand),
  );
  for (const m of cornice(w + 0.6, H - 3.4, 4, dark, 1.3)) g.push(m);
  g.push(...cornice(w + 0.6, H - 0.7, 3.9, dark, 0.8));
  for (let row = 0; row < 4; row++) {
    const lift = 0.2 + row * 0.33;
    for (let i = 0; i < 9; i++) {
      const a = PI + ((i + 0.5) / 9) * PI;
      const size = 1.45 * Math.cos(lift);
      const coffer = piece(new THREE.BoxGeometry(size, 1.35, 0.1), { color: '#9f8d6c' });
      coffer.applyMatrix4(new THREE.Matrix4().lookAt(new THREE.Vector3(), new THREE.Vector3(Math.cos(a) * Math.cos(lift), Math.sin(lift), Math.sin(a) * Math.cos(lift)), new THREE.Vector3(0, 1, 0)));
      g.push(coffer.translate(Math.cos(a) * Math.cos(lift) * (R - 0.06), spring + Math.sin(lift) * (R - 0.06), 2 + Math.sin(a) * Math.cos(lift) * (R - 0.06)));
    }
  }
  for (const s of [-1, 1]) {
    // Paired columns by the arch, and winged figures in its corners.
    for (const x of [6.95, 8.3]) g.push(...column(H - 4.9, 0.55, s * x, 4.7, 1.5, sand, 14));
    g.push(piece(new THREE.CapsuleGeometry(0.42, 2.4, 4, 8).rotateZ(s * 0.7).translate(s * 5.7, 14.9, 4.2), { color: dark }), piece(new THREE.ConeGeometry(0.8, 2.6, 6).scale(1, 1, 0.3).rotateZ(s * 2.2).translate(s * 6.7, 16, 4.15), { color: dark }));
    // The colonnades either side.
    const mid = s * (w / 2 + 8.8);
    g.push(box(17.6, 1.1, 7.2, mid, 0.55, -0.6, dark), box(17.6, 1.5, 6.4, mid, 9.3, -0.6, sand), ...cornice(17.6, 9.9, 2.6, dark, 0.7).map((m) => m.translate(mid, 0, 0)), box(17.6, 0.9, 5.6, mid, 11.2, -0.6, sand));
    for (let i = 0; i < 8; i++) for (const z of [1.8, -3]) g.push(...column(7.5, 0.4, s * (w / 2 + 1.3 + i * 2.15), z, 1.1, sand, 12));
    g.push(box(3.4, 11.4, 7.4, s * (w / 2 + 17.6), 5.7, -0.6, sand), box(4, 0.6, 8, s * (w / 2 + 17.6), 11.6, -0.6, dark));
  }
  const low = Math.min(...[[-633, -355], [-652, -327], [-667, -315]].map(([e, n]) => site.ground(e, n)));
  g.push(box(56, 4, 11, 0, -2, 0, dark));
  return { object: put(g, at, facing(132), low + 0.5 - site.ground(...at)), instead: ['way/30896932'] };
}

/** The oldest public Japanese garden in America: its pagoda, gates, tea house and drum bridge. */
function teaGarden({ put, site }: Tools): Made {
  const group = new THREE.Group();
  const red = '#b2402b';
  const wood = '#6b4a34';
  const roof = '#4c453e';
  const cream = '#e4dcc8';

  // Five storeys, brought here from the 1915 fair.
  const tiers: Geo[] = [box(6, 0.8, 6, 0, 0.4, 0, '#8f8b82')];
  for (let i = 0; i < 5; i++) {
    const y = 0.8 + i * 2.5;
    const half = 1.75 - i * 0.17;
    const eave = 7.4 - i * 0.55;
    tiers.push(box(half * 2, 1.9, half * 2, 0, y + 0.95, 0, cream), ...around([box(half * 0.7, 1.4, 0.1, 0, y + 0.8, half, red), box(half * 2 + 0.2, 0.16, 0.16, 0, y + 1.8, half + 0.05, red), box(half * 2 + 0.9, 0.09, 0.09, 0, y + 0.6, half + 0.45, red), box(half * 2 + 0.9, 0.09, 0.09, 0, y + 0.25, half + 0.45, red)]));
    tiers.push(...around([box(0.22, 1.9, 0.22, half, y + 0.95, half, red)]), box(half * 2 + 1.1, 0.12, half * 2 + 1.1, 0, y, 0, wood));
    tiers.push(...swept(eave, eave, i === 4 ? 0.4 : half * 1.7, i === 4 ? 0.4 : half * 1.7, i === 4 ? 1.7 : 0.75, 0.42, y + 1.9, roof));
  }
  tiers.push(drum(0.07, 0.04, 3.4, 0, 16.2, 0, '#a07a3c', 6), ...Array.from({ length: 7 }, (_, i) => piece(new THREE.TorusGeometry(0.3 - i * 0.025, 0.05, 4, 12).rotateX(PI / 2).translate(0, 15.4 + i * 0.3, 0), { color: '#a07a3c' })));
  group.add(put(tiers, [-810.5, -309.6], facing(68)));

  /** A roofed gate, with a balcony and an upper room if it's a tall one. */
  const gate = (w: number, d: number, tall: boolean, paint: string): Geo[] => {
    const g: Geo[] = [];
    const posts = (y: number, h: number, k: number) => [-1, 0, 1].flatMap((x) => [-1, 1].map((z) => drum(0.2, 0.18, h, x === 0 ? (z * w) / 6 : (x * w * k) / 2, y + h / 2, (z * d * k) / 2, paint, 10)));
    g.push(...posts(0, 3.6, 0.8), box(w * 0.9, 0.3, 0.3, 0, 3.2, d * 0.4, paint), box(w * 0.9, 0.3, 0.3, 0, 3.2, -d * 0.4, paint), box(w * 0.86, 0.24, d * 0.9, 0, 3.65, 0, paint));
    if (tall) {
      g.push(box(w * 1.08, 0.16, d * 1.08, 0, 3.95, 0, wood), box(w * 0.7, 2, d * 0.62, 0, 5, 0, cream), ...posts(4, 2.1, 0.72));
      for (const z of [-1, 1]) g.push(...[4.3, 4.65].map((y) => box(w * 1.06, 0.08, 0.08, 0, y, z * d * 0.53, paint)), box(w * 0.24, 1.6, 0.1, 0, 4.9, z * d * 0.315, paint));
      for (const x of [-1, 1]) g.push(...[4.3, 4.65].map((y) => box(0.08, 0.08, d * 1.06, x * w * 0.53, y, 0, paint)));
    }
    const y = tall ? 6.1 : 3.8;
    g.push(...swept(w * 1.5, d * 1.6, w * 0.75, 0.3, tall ? 2.3 : 1.8, 0.5, y, roof), box(w * 0.86, 0.32, 0.4, 0, y + (tall ? 2.4 : 1.9), 0, '#3a342f'));
    for (const x of [-1, 1]) g.push(box(0.3, 0.6, 0.45, x * w * 0.42, y + (tall ? 2.65 : 2.1), 0, '#3a342f'));
    return g;
  };
  group.add(put(gate(5.4, 4, true, red), [-801.9, -325.6], facing(-24)), put(gate(4.6, 3.6, false, wood), [-757.2, -352.8], facing(45)), put(gate(5.8, 4, true, wood), [-736.5, -296.5], facing(-45)));

  // The tea house is open on every side.
  const house = (w: number, d: number): Geo[] => [
    box(w, 0.4, d, 0, 0.2, 0, wood), ...swept(w * 1.35, d * 1.35, w * 0.45, 0.3, 1.9, 0.3, 3, '#5a4c3e'),
    ...[-1, 0, 1].flatMap((x) => [-1, 1].map((z) => box(0.18, 2.7, 0.18, (x * w * 0.94) / 2, 1.7, (z * d * 0.94) / 2, wood))),
    box(w * 0.6, 1.1, 0.2, 0, 0.9, -d * 0.45, cream), ...[-0.25, 0.25].flatMap((x) => [box(1.2, 0.08, 0.7, x * w, 1.1, 0.4, '#8c6644'), box(1.2, 0.08, 0.3, x * w, 0.8, 1.3, '#8c6644')]),
  ];
  group.add(put(house(8, 7.4), [-759.6, -278.4], facing(43)), put(house(6.1, 5), [-757.7, -263.2], facing(40)));

  // The drum bridge and its reflection make a full circle.
  const bridge: Geo[] = [];
  const [r, wide] = [3.1, 1.9];
  for (let i = 0; i < 26; i++) {
    const a = PI * (0.04 + (0.92 * (i + 0.5)) / 26);
    bridge.push(box(0.36, 0.12, wide, 0, r, 0, wood).rotateZ(a - PI / 2));
    if (i % 4 === 1) for (const z of [-1, 1]) bridge.push(box(0.1, 0.8, 0.1, 0, r + 0.4, (z * wide) / 2, wood).rotateZ(a - PI / 2));
  }
  for (const z of [-1, -0.33, 0.33, 1]) bridge.push(piece(new THREE.TorusGeometry(r - 0.16, 0.15, 5, 28, PI).translate(0, 0, (z * wide) / 2), { color: '#5a3e2d' }));
  for (const z of [-1, 1]) bridge.push(piece(new THREE.TorusGeometry(r + 0.82, 0.06, 5, 28, PI).translate(0, 0, (z * wide) / 2), { color: wood }), piece(new THREE.TorusGeometry(r + 0.5, 0.04, 5, 28, PI).translate(0, 0, (z * wide) / 2), { color: wood }));
  bridge.push(lathe([[0, 0], [1, 0]], '#33463f', 28, 0.9).scale(5, 1, -3.4).translate(0, 0.1, 0));
  for (let i = 0; i < 20; i++) {
    const a = (i / 20) * PI * 2;
    if (Math.abs(Math.sin(a)) < 0.3) continue;
    bridge.push(piece(new THREE.IcosahedronGeometry(0.45 + chance(i) * 0.35, 0).scale(1.2, 0.7, 1).translate(Math.cos(a) * 5.1, 0.1, Math.sin(a) * 3.5), { color: ['#857f74', '#77736b', '#918a7c'][i % 3] }));
  }
  group.add(put(bridge, [-786, -285], [1, 0], 0.05));
  // Stone lanterns by the paths.
  const lantern: Geo[] = [drum(0.32, 0.26, 0.25, 0, 0.12, 0, '#8f8b82', 6), drum(0.13, 0.13, 0.9, 0, 0.7, 0, '#8f8b82', 8), drum(0.32, 0.32, 0.12, 0, 1.2, 0, '#8f8b82', 6), piece(new THREE.BoxGeometry(0.34, 0.34, 0.34).translate(0, 1.42, 0), { color: '#c9b98e', glow: '#e8a850' }), drum(0.5, 0.08, 0.3, 0, 1.74, 0, '#7f7b73', 6)];
  for (const p of [[-762.6, -272], [-779, -287.6], [-795.4, -294.2], [-804.5, -300], [-799.6, -318.6], [-744, -296.4]] as Point[]) if (!site.built(...p)) group.add(put(lantern.map((x) => x.clone()), p, [1, 0]));
  return { object: group, instead: ['way/34220947', 'way/34220963', 'way/34221099', 'way/136888944', 'way/136888948', 'way/494967002'] };
}

// Lands End

/** A copy, in three quarter size, of the Palais de la Légion d'Honneur in Paris. */
function legion({ put, site, features }: Tools): Made {
  const group = new THREE.Group();
  const stone = '#d5cdbc';
  const dark = '#c1b8a5';
  const at: Point = [-138, 422];
  const u = facing(131);
  // Everything stands on one level terrace.
  const court = [-18, -9, 0, 9, 18].flatMap((x) => [0, 9, 18, 27, 36, 45, 54].map((back): Point => [at[0] + u[0] * x - u[1] * back, at[1] + u[1] * x + u[0] * back]));
  const floor = Math.max(...court.map((p) => site.ground(...p))) + 0.5;
  const raise = floor - site.ground(...at);
  const ring = (id: string) => outward(find(features, id).rings[0]);
  const g: Geo[] = [];
  for (const id of ['way/1540337302', 'way/1540337303', 'way/1540337304']) {
    const r = ring(id);
    g.push(slab(r, -9, 15.5, stone, at), ...crown(r, 13.6, dark, at, 1), ...crown(r, 15.6, stone, at, 0.5));
    // Blank walls, dressed with pilasters and sunk panels.
    g.push(...along(r, at, 4.6, (bay, s) => [box(0.8, 11.4, 0.35, -bay / 2, 6.7, 0.1, stone), box(bay - 1.7, 1.4, 0.16, 0, 11.2, 0.08, dark), box(bay - 1.7, 7, 0.12, 0, 5.6, 0.05, s % 2 ? '#cbc2b0' : '#c7beab'), box(bay, 0.9, 0.4, 0, 0.45, 0.14, dark)], { min: 5 }));
  }
  // Columns run round the court and across the front.
  const stood: Point[] = [];
  for (const id of ['way/1540327029', 'way/1540327030']) {
    const r = ring(id);
    g.push(slab(r, 8.6, 10.3, stone, at), ...crown(r, 10.4, dark, at, 0.6));
    r.forEach((p, i) => {
      const q = r[(i + 1) % r.length];
      const length = Math.hypot(q[0] - p[0], q[1] - p[1]);
      if (length < 7) return;
      const n = Math.round(length / 3);
      for (let k = 0; k <= n; k++) {
        const [dx, dy] = [(q[0] - p[0]) / length, (q[1] - p[1]) / length];
        const t = 0.7 + ((length - 1.4) * k) / n;
        const c: Point = [p[0] + dx * t - dy * 0.7, p[1] + dy * t + dx * 0.7];
        if (stood.some((o) => Math.hypot(o[0] - c[0], o[1] - c[1]) < 1.7)) continue;
        stood.push(c);
        g.push(...column(8.6, 0.48, c[0] - at[0], at[1] - c[1], 0, stone, 14));
      }
    });
  }
  // The round room at the back, under a shallow dome.
  g.push(lathe([[7, -8], [7, 16.4], [7.6, 16.6], [7.6, 17.2], [6.4, 17.3], [6, 18.6], [4.6, 19.8], [2.4, 20.6], [0, 20.9]], stone, 40).translate(-202.9 - at[0], 0, at[1] - 366));
  group.add(put(g, at, [1, 0], raise));

  // From here on, x runs across the front and z out towards the drive.
  const f: Geo[] = [box(62, 9, 92, 0, -4.55, -43, '#bfb8aa')];
  const arch = (depth: number): Geo[] => {
    const s = new THREE.Shape([new THREE.Vector2(-5, 0), new THREE.Vector2(5, 0), new THREE.Vector2(5, 13.2), new THREE.Vector2(-5, 13.2)]);
    const hole = new THREE.Path();
    hole.moveTo(-2.7, 0).lineTo(2.7, 0).lineTo(2.7, 7.6).absarc(0, 7.6, 2.7, 0, PI, false).lineTo(-2.7, 0);
    s.holes.push(hole);
    return [piece(new THREE.ExtrudeGeometry(s, { depth, bevelEnabled: false, curveSegments: 16 }), { color: stone })];
  };
  f.push(...arch(6.5).map((x) => x.translate(0, 0, -5.2)), box(10.4, 2.6, 7, 0, 14.4, -2, stone), ...cornice(10.4, 12.9, 1.3, dark, 0.8), ...cornice(10.4, 15.4, 1.4, dark, 0.6), piece(new THREE.TorusGeometry(2.95, 0.28, 6, 24, PI).translate(0, 7.6, 1.3), { color: dark }));
  for (const s of [-1, 1]) f.push(...column(12.4, 0.5, s * 4.1, 1.8, 0, stone, 14), box(1.5, 2.2, 0.3, s * 3.6, 11, 1.35, dark));
  // Steps down to the drive.
  for (let i = 0; i < 16; i++) f.push(box(22 + i * 0.5, 0.17, 0.42 + 0.4, 0, -0.1 - i * 0.17, 3.3 + i * 0.4, '#cbc4b5'));
  for (const s of [-1, 1]) {
    f.push(box(18.5, 0.25, 0.5, s * 21, 1, 2.6, stone), ...Array.from({ length: 24 }, (_, i) => drum(0.11, 0.09, 0.85, s * (12.2 + i * 0.76), 0.45, 2.6, stone, 6)));
    // A stone lion each side.
    f.push(box(1.6, 1.4, 3.4, s * 12.6, 0.7, 4, dark), piece(new THREE.CapsuleGeometry(0.55, 1.7, 4, 9).rotateX(PI / 2).translate(s * 12.6, 1.95, 3.9), { color: stone }), piece(new THREE.SphereGeometry(0.6, 10, 8).translate(s * 12.6, 2.6, 5), { color: stone }), piece(new THREE.CapsuleGeometry(0.18, 0.9, 3, 6).rotateX(PI / 2).translate(s * 12.3, 1.6, 5.2), { color: stone }), piece(new THREE.CapsuleGeometry(0.18, 0.9, 3, 6).rotateX(PI / 2).translate(s * 12.9, 1.6, 5.2), { color: stone }));
  }
  // Rodin's Thinker, in the middle of the court.
  const bronze = '#3f4a3e';
  const limb = (a: number[], b: number[], r: number) => {
    const [p, q] = [new THREE.Vector3(...a), new THREE.Vector3(...b)];
    return piece(new THREE.CapsuleGeometry(r, p.distanceTo(q), 3, 8).applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), q.clone().sub(p).normalize())).translate((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2), { color: bronze, shine: 0.35 });
  };
  const thinker: Geo[] = [
    box(2.2, 0.4, 2.4, 0, 0.2, 0, dark), box(1.6, 1.6, 1.8, 0, 1.2, 0, stone), piece(new THREE.DodecahedronGeometry(0.62).scale(1, 0.8, 1).translate(0, 2.4, -0.25), { color: bronze, shine: 0.3 }),
    limb([0, 2.9, -0.2], [0, 3.6, 0.22], 0.34), limb([0.2, 2.95, 0], [0.26, 3, 0.75], 0.17), limb([-0.2, 2.95, 0], [-0.26, 2.95, 0.7], 0.17), limb([0.26, 3, 0.75], [0.24, 2.2, 0.55], 0.13), limb([-0.26, 2.95, 0.7], [-0.26, 2.15, 0.8], 0.13),
    limb([0.38, 3.75, 0.25], [-0.16, 3.2, 0.7], 0.12), limb([-0.16, 3.2, 0.7], [0, 3.8, 0.66], 0.1), limb([-0.38, 3.75, 0.25], [-0.32, 3.15, 0.6], 0.12), piece(new THREE.SphereGeometry(0.24, 10, 8).translate(0, 4.05, 0.52), { color: bronze, shine: 0.35 }),
  ];
  f.push(...thinker.map((x) => x.translate(0, 0, -14)));
  group.add(put(f, at, u, raise));
  const words = letters('HONNEUR ET PATRIE', 7, 0.7, site.night, '#8d8474', '#3a3428');
  words.position.set(0, 14.4, 1.62);
  const sign = new THREE.Group();
  sign.add(words);
  group.add(put(sign, at, u, raise));
  return { object: group, instead: ['way/1410202318', 'way/1410202325', 'way/1540327029', 'way/1540327030', 'way/1540333313', 'way/1540333314', 'way/1540337302', 'way/1540337303', 'way/1540337304', 'way/1540337305'] };
}

// The Mission and the Castro

/** The adobe mission of 1791, the oldest building in the city, and the basilica that grew up next to it. */
function missionDolores({ put, site, features }: Tools): Made {
  const group = new THREE.Group();
  const white = '#ece7dc';
  const tile = '#9a5238';
  const beam = '#4b3426';

  // The old mission. It faces Dolores Street.
  const old = find(features, 'way/256442765');
  const g: Geo[] = [box(11.4, 12, 45, 0, 0.6, -22.8, white), gable(46.6, 14, 3.9, 6.5, tile).rotateY(PI / 2).translate(0, 0, -22.4), gable(0.5, 11.4, 3.2, 6.55, white).rotateY(PI / 2).translate(0, 0, 0.1)];
  // Rows of clay tiles down the roof.
  for (const s of [-1, 1]) for (let i = 0; i < 46; i++) g.push(piece(new THREE.CylinderGeometry(0.16, 0.16, 7.7, 5, 1, true, 0, PI).rotateY(PI / 2), { color: i % 3 ? '#a45c40' : '#8d4a32' }).rotateZ(s * (PI / 2 - Math.atan2(3.9, 7))).translate(s * 3.45, 8.5, 0.4 - i));
  g.push(box(12.6, 1, 2.6, 0, 0.1, 1, '#c9c2b4'), box(12, 0.3, 1.7, 0, 4.5, 1, beam), box(12, 0.1, 0.1, 0, 5.4, 1.8, beam), ...Array.from({ length: 34 }, (_, i) => box(0.06, 0.85, 0.06, -5.9 + i * 0.358, 4.98, 1.8, beam)));
  for (const s of [-1, 1]) {
    for (const x of [2.6, 4.6]) g.push(lathe([[0.72, 0], [0.72, 0.7], [0.52, 0.8], [0.48, 3.7], [0.66, 3.9], [0.66, 4.35]], white, 16).translate(s * x, 0.4, 0.9));
    for (const x of [1.5, 3.4, 5.2]) g.push(lathe([[0.32, 4.7], [0.26, 4.8], [0.24, 6.3], [0.34, 6.6]], white, 12).translate(s * x, 0, 0.6));
    g.push(piece(new THREE.BoxGeometry(8, 0.2, 1.9).rotateZ(-s * Math.atan2(3.9, 7)).translate(s * 3.5, 8.42, 1), { color: beam }));
  }
  g.push(...lancet(2.5, 3.7, 0, 0.6, 0.2, '#3a2a18', '#2c1d14'), piece(new THREE.TorusGeometry(1.35, 0.2, 6, 18, PI).translate(0, 2.7, 0.3), { color: white }));
  for (const [x, y] of [[-1.7, 6.1], [1.7, 6.1], [0, 7.1]]) g.push(piece(new THREE.CircleGeometry(0.5, 14).translate(x, y + 0.8, 0.4), { color: '#241a14' }), box(1, 0.9, 0.05, x, y + 0.36, 0.38, '#241a14'), lathe([[0.32, 0], [0.26, 0.2], [0.18, 0.5], [0, 0.6]], '#8a6b3a', 10, 0.4).translate(x, y + 0.3, 0.45));
  g.push(box(0.16, 2.1, 0.16, 0, 11.4, 0.4, beam), box(1.1, 0.16, 0.16, 0, 11.7, 0.4, beam));
  const door: Point = [144.6, -1163.8];
  group.add(put(g, door, facing(98), (old.ground ?? 24.6) - site.ground(...door)));

  // The basilica, finished in 1918 and dressed in the Spanish style in 1926.
  const big = find(features, 'way/256442760');
  const cream = '#dccfb8';
  const pale = '#e8dfcd';
  const carved = '#cdb99a';
  const jade = '#4f8f83';
  const at: Point = [138.9, -1144];
  const ring = outward(big.rings[0]);
  const base = (big.ground ?? 25.1) - site.ground(...at);
  const body: Geo[] = [slab(ring, -4, 13, cream, at), ...crown(ring, 13, pale, at, 0.8), ...along(ring, at, 5.2, (bay) => [...lancet(1.7, 6, 0, 4.4, 0.05), box(0.9, 12, 0.7, -bay / 2, 6, 0.2, cream)], { min: 9, only: (i) => ring[i][0] < 134 })];
  group.add(put(body, at, [1, 0], base));
  const n: Geo[] = [gable(48, 21, 5.6, 13.2, tile).rotateY(PI / 2).translate(0, 0, -31)];
  /** A bell tower: a plain shaft, then open belfries under a tiled dome. */
  const tower = (x: number, shaft: number, floors: number) => {
    const w = 6.4;
    const t: Geo[] = [box(w, shaft + 3, w, 0, shaft / 2 - 1.5, 0, cream), ...around([...lancet(1, 3, 0, shaft * 0.5, w / 2), box(w + 0.4, 0.5, 0.5, 0, shaft * 0.36, w / 2, pale), ...lancet(1.8, 4.2, 0, 0.8, w / 2, '#4a3a22', '#33241a')])];
    let y = shaft;
    for (let f = 0; f < floors; f++) {
      const half = 2.7 - f * 0.5;
      const h = 5.6 - f * 0.5;
      t.push(box(half * 2 + 1.3, 0.7, half * 2 + 1.3, 0, y + 0.35, 0, pale), box(half * 2 + 0.7, 0.5, half * 2 + 0.7, 0, y + 0.9, 0, carved));
      // Four piers with the sky between them, and a bell.
      t.push(...around([box(half * 0.62, h, half * 0.62, half * 0.7, y + 1 + h / 2, half * 0.7, cream), ...column(h, 0.2, half * 0.55, half + 0.15, y + 1, pale, 8), ...column(h, 0.2, -half * 0.55, half + 0.15, y + 1, pale, 8), box(half * 2, h * 0.24, half * 0.6, 0, y + 1 + h * 0.88, half * 0.7, cream), drum(0.22, 0.05, 1.3, half, y + h + 2.2, half, carved, 6)]));
      t.push(lathe([[0.75, 0], [0.6, 0.35], [0.4, 1], [0, 1.2]], '#6b5a34', 12, 0.4).translate(0, y + h * 0.5, 0));
      y += h + 1;
    }
    const r = 2.6 - floors * 0.45;
    t.push(box(r * 2.4, 0.6, r * 2.4, 0, y + 0.3, 0, pale), drum(r, r, 0.9, 0, y + 1, 0, cream, 16), lathe([[r * 1.05, 0], [r, r * 0.5], [r * 0.7, r * 0.95], [0.3, r * 1.2], [0.25, r * 1.6], [0, r * 1.7]], jade, 20, 0.3).translate(0, y + 1.4, 0), box(0.12, 1.6, 0.12, 0, y + r * 1.7 + 2, 0, '#5a5a58'), box(0.8, 0.12, 0.12, 0, y + r * 1.7 + 2.2, 0, '#5a5a58'));
    return t.map((m) => m.translate(x, 0, -3));
  };
  n.push(...tower(-9.2, 17.5, 1), ...tower(9.2, 21, 3));
  // Between the towers, a front as busy as an altarpiece.
  const gablet = new THREE.Shape();
  gablet.moveTo(-6, 0).lineTo(6, 0).lineTo(6, 14.6).quadraticCurveTo(4.6, 14.8, 4.4, 16.6).quadraticCurveTo(2.6, 16.8, 2.2, 19.4).lineTo(0, 21.4).lineTo(-2.2, 19.4).quadraticCurveTo(-2.6, 16.8, -4.4, 16.6).quadraticCurveTo(-4.6, 14.8, -6, 14.6);
  n.push(piece(new THREE.ExtrudeGeometry(gablet, { depth: 1.6, bevelEnabled: false, curveSegments: 8 }).translate(0, 0, -1.6), { color: cream }));
  n.push(...lancet(3.4, 5.6, 0, 7.4, 0.05), ...lancet(2.6, 4.2, 0, 0.6, 0.5, '#4a3a22', '#33241a'), ...[-4.1, 4.1].flatMap((x) => lancet(1.7, 3.2, x, 0.6, 0.1, '#4a3a22', '#33241a')), piece(new THREE.TorusGeometry(2.1, 0.32, 6, 24).scale(1, 1.45, 1).translate(0, 10.2, 0.2), { color: carved }));
  for (const s of [-1, 1]) {
    for (const x of [2.5, 5.4]) n.push(...column(6, 0.26, s * x, 0.5, 0.5, pale, 10), ...column(6.4, 0.24, s * x, 0.4, 7.2, pale, 10), drum(0.3, 0.05, 1.8, s * x, 15.2 + (x < 3 ? 1.6 : 0), 0.3, carved, 6));
    for (let i = 0; i < 9; i++) n.push(piece(new THREE.TorusGeometry(0.34 + chance(i) * 0.2, 0.12, 5, 10).translate(s * (3.6 + chance(i * 3) * 1), 7.6 + i * 0.95, 0.12), { color: i % 2 ? carved : pale }));
    for (let i = 0; i < 5; i++) n.push(piece(new THREE.SphereGeometry(0.3, 8, 6).scale(1, 1.3, 0.6).translate(s * (0.5 + i * 0.42), 15.4 + (4 - i) * 0.8, 0.15), { color: carved }));
  }
  n.push(box(12.4, 0.6, 1.3, 0, 6.8, 0.2, pale), box(12.4, 0.5, 1, 0, 14, 0.1, pale), box(3.4, 2.2, 0.3, 0, 16, 0.1, carved), box(0.14, 1.8, 0.14, 0, 22.2, -0.8, '#5a5a58'), box(0.9, 0.14, 0.14, 0, 22.5, -0.8, '#5a5a58'));
  for (let i = 0; i < 6; i++) n.push(box(17 - i * 0.6, 0.22, 4 - i * 0.6, 0, -0.75 + i * 0.22, 2 - i * 0.3, '#a89d90'));
  group.add(put(n, at, facing(95), base));
  return { object: group, instead: ['way/256442760', 'way/256442765'] };
}

/** Timothy Pflueger's picture palace of 1922, with its neon blade and marquee. */
function castro({ put, site, features }: Tools): Made {
  const group = new THREE.Group();
  const cream = '#e6dccb';
  const pale = '#f1eadd';
  const rose = '#cfae98';
  const front = find(features, 'way/1237048318');
  const at: Point = [-598.35, -1410.4];
  const base = (front.ground ?? 42.7) - site.ground(...at);
  const hall: Geo[] = [];
  for (const id of ['way/1237048318', 'way/1237048319']) {
    const r = outward(find(features, id).rings[0]);
    hall.push(slab(r, -3, 14.6, '#d8cdbb', at), ...crown(r, 14.7, cream, at, 0.5));
  }
  hall.push(gable(26, 25, 3.4, 14.8, '#8a7f72').translate(-566 - at[0], 0, at[1] + 1407.8));
  group.add(put(hall, at, [1, 0], base));

  const g: Geo[] = [];
  const middle = 1.2;
  // The tall centre rises to a curling top, like a mission church.
  const s = new THREE.Shape();
  s.moveTo(-7.4, 0).lineTo(7.4, 0).lineTo(7.4, 15.4).quadraticCurveTo(5.4, 15.4, 5.2, 17.4).quadraticCurveTo(3.4, 17.3, 3, 18.8).quadraticCurveTo(2, 20.4, 0, 20.5).quadraticCurveTo(-2, 20.4, -3, 18.8).quadraticCurveTo(-3.4, 17.3, -5.2, 17.4).quadraticCurveTo(-5.4, 15.4, -7.4, 15.4);
  const window = new THREE.Path();
  window.moveTo(-2.5, 6.8).lineTo(2.5, 6.8).lineTo(2.5, 12).absarc(0, 12, 2.5, 0, PI, false).lineTo(-2.5, 6.8);
  const entry = new THREE.Path([new THREE.Vector2(-6.4, 0.1), new THREE.Vector2(6.4, 0.1), new THREE.Vector2(6.4, 3.6), new THREE.Vector2(-6.4, 3.6)]);
  s.holes.push(window, entry);
  g.push(piece(new THREE.ExtrudeGeometry(s, { depth: 1.3, bevelEnabled: false, curveSegments: 12 }).translate(0, 0, -0.2), { color: pale }), piece(new THREE.PlaneGeometry(5.2, 8).translate(0, 10.7, 0.1), { color: '#2a3238', shine: 0.7, glow: '#a97c40' }));
  for (let i = -2; i <= 2; i++) g.push(box(0.12, 7.4, 0.12, i * 0.84, 10.3, 0.25, '#4a4038'));
  for (let y = 7.6; y < 14; y += 1.1) g.push(box(5, 0.1, 0.12, 0, y, 0.25, '#4a4038'));
  g.push(piece(new THREE.TorusGeometry(2.85, 0.32, 6, 22, PI).translate(0, 12, 1.1), { color: rose }), box(6.6, 0.5, 0.7, 0, 6.5, 1.2, rose), ...cornice(15, 5.6, 0.9, pale, 0.6), box(3.4, 0.4, 0.5, 0, 16, 1.2, rose), piece(new THREE.SphereGeometry(0.9, 12, 8).scale(1, 1.2, 0.4).translate(0, 17.8, 1.1), { color: rose }));
  for (const k of [-1, 1]) {
    // Pilasters full of plaster fruit and scrolls.
    for (const x of [3.9, 6.6]) g.push(box(0.9, 9.4, 0.4, k * x, 10.8, 1.2, cream), ...Array.from({ length: 9 }, (_, i) => piece(new THREE.SphereGeometry(0.27, 7, 5).scale(1.1, 1, 0.6).translate(k * x, 6.7 + i * 1.02, 1.45), { color: i % 2 ? rose : pale })), lathe([[0.45, 0], [0.2, 0.5], [0.42, 1], [0, 1.6]], rose, 10).translate(k * x, x > 5 ? 15.6 : 17.4, 0.7));
    g.push(piece(new THREE.TorusGeometry(0.7, 0.2, 5, 14).translate(k * 5.2, 14.6, 1.15), { color: rose }), box(1.1, 3.4, 0.15, k * 5.25, 10.6, 1.12, rose), piece(new THREE.CircleGeometry(0.55, 14).translate(k * 5.25, 12.3, 1.22), { color: rose }));
    // Plainer wings with shops below.
    const w = k > 0 ? 7 : 6.4;
    const x = k * (7.4 + w / 2);
    g.push(box(w, 13.8, 0.8, x, 6.9, 0.2, cream), ...cornice(w, 13.4, 0.6, pale, 0.8).map((m) => m.translate(x, 0, 0)), ...[-1.6, 1.6].flatMap((o) => lancet(1.4, 3.4, x + o, 7.2, 0.62)), piece(new THREE.BoxGeometry(w - 1, 2.6, 0.2).translate(x, 1.6, 0.65), { color: '#2a3238', shine: 0.8, glow: '#b98a4a' }), piece(new THREE.BoxGeometry(w - 0.6, 0.1, 1.7).rotateX(0.5).translate(x, 3.4, 1.3), { color: k > 0 ? '#7a3040' : '#2f5f94' }));
  }
  // Under the marquee: tiled walls, the ticket booth and a row of doors.
  g.push(box(12.8, 3.6, 0.3, 0, 1.9, -0.2, '#3d2620'), ...[-4.6, -2.8, 2.8, 4.6].map((x) => piece(new THREE.BoxGeometry(1.4, 2.5, 0.12).translate(x, 1.4, 0), { color: '#6b3a22', shine: 0.5, glow: '#a06a30' })), drum(0.95, 0.95, 1.1, 0, 0.7, 1.4, '#8c3b2a', 8), piece(new THREE.CylinderGeometry(0.9, 0.9, 1.2, 8).translate(0, 1.85, 1.4), { color: '#3a4a50', shine: 0.8, glow: '#e0a850' }), drum(1.1, 0.7, 0.4, 0, 2.65, 1.4, '#c99a3a', 8));
  g.push(box(12, 0.3, 4, 0, 3.7, 2.6, '#6d2a22'), box(11.9, 1.9, 3.8, 0, 4.8, 2.6, '#8f3427'));
  for (let i = 0; i < 9; i++) for (let j = 0; j < 3; j++) g.push(piece(new THREE.SphereGeometry(0.08, 5, 4).translate(-5.2 + i * 1.3, 3.5, 1.3 + j * 1.2), { color: '#fff1cf', glow: '#ffd68a' }));
  // The blade itself.
  const blade = -4.7;
  g.push(box(0.7, 11.8, 1.9, blade, 12.4, 2.3, '#c4552c'), drum(0.5, 0.1, 1.2, blade, 18.8, 2.3, '#e0a83a', 6), ...[8, 12.5, 17].map((y) => box(0.12, 0.12, 1.4, blade, y, 1.1, '#55504a')));
  const f = new THREE.Group();
  const body = put(g, at, [1, 0]);
  body.position.set(0, 0, 0);
  f.add(body);
  const add = (m: THREE.Object3D, x: number, y: number, z: number, turn = 0) => {
    m.position.set(x, y, z);
    m.rotation.y = turn;
    f.add(m);
  };
  const upright = (c: CanvasRenderingContext2D, w: number, h: number) => {
    c.fillStyle = '#c23a26';
    c.fillRect(0, 0, w, h);
    c.strokeStyle = '#f0b640';
    c.lineWidth = w * 0.09;
    c.strokeRect(w * 0.06, w * 0.06, w * 0.88, h - w * 0.12);
    c.fillStyle = '#fff6e4';
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    c.font = `800 ${w * 0.95}px Gabarito Variable, Gabarito, sans-serif`;
    [...'CASTRO'].forEach((l, i) => c.fillText(l, w / 2, h * (0.105 + i * 0.16)));
  };
  for (const k of [-1, 1]) add(board(1.8, 11.6, site.night, upright, 1.3), blade + k * 0.37, 12.4, 2.3, (k * PI) / 2);
  const marquee = (text: string[]) => (c: CanvasRenderingContext2D, w: number, h: number) => {
    c.fillStyle = '#9c3326';
    c.fillRect(0, 0, w, h);
    // A border of diamonds.
    const n = Math.round(w / (h * 0.14));
    for (let i = 0; i < n; i++) {
      for (const y of [0.07, 0.93]) {
        c.fillStyle = ['#f0b640', '#2f8f9a', '#f3e6c8'][i % 3];
        c.beginPath();
        const [x, r] = [((i + 0.5) / n) * w, h * 0.06];
        c.moveTo(x, h * y - r);
        c.lineTo(x + r, h * y);
        c.lineTo(x, h * y + r);
        c.lineTo(x - r, h * y);
        c.fill();
      }
    }
    c.fillStyle = '#fbf5e6';
    c.fillRect(w * 0.03, h * 0.17, w * 0.94, h * 0.66);
    c.fillStyle = '#26201c';
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    c.font = `700 ${(h * 0.6) / text.length}px Gabarito Variable, Gabarito, sans-serif`;
    text.forEach((t, i) => c.fillText(t, w / 2, h * (0.19 + (0.64 * (i + 0.5)) / text.length), w * 0.9));
  };
  add(board(11.9, 1.9, site.night, marquee(['WELCOME TO THE CASTRO', 'MOVIES AND MUSIC SINCE 1922'])), 0, 4.8, 4.53);
  for (const k of [-1, 1]) add(board(3.8, 1.9, site.night, marquee(['THE CASTRO'])), k * 5.98, 4.8, 2.6, (k * PI) / 2);
  const crest = letters('CASTRO', 4, 0.95, site.night, '#f4e8cc', '#ffb35a');
  f.add(box3(4.8, 1.3, 0.3, 0, 6.4, 4.2, '#8f3427', body));
  add(crest, 0, 6.4, 4.4);
  // The middle of the front stands a little south of the building's own, and just proud of its wall.
  f.children.forEach((c) => {
    c.position.x += middle;
    c.position.z += 0.6;
  });
  group.add(put(f, at, facing(274), base));
  return { object: group, instead: ['way/1237048318', 'way/1237048319', 'way/99776277', 'way/1206216223'] };
}
/** A single box in the same stuff as another part. */
function box3(w: number, h: number, d: number, x: number, y: number, z: number, color: string, like: THREE.Object3D): THREE.Mesh {
  return new THREE.Mesh(merge([box(w, h, d, x, y, z, color)]), (like as THREE.Mesh).material);
}

// Mission Bay

/** The Warriors' arena: white panels wound round a drum, glass facing the bay, and five mirrored spheres. */
function chaseCenter({ put, site, features }: Tools): Made {
  const group = new THREE.Group();
  const b = find(features, 'way/579646390');
  const map = outward(b.rings[0]);
  const at: Point = [387, 842];
  // The same outline in even steps round the middle, so bands wrap it smoothly.
  const steps = 96;
  const reach = (a: number): number => {
    const [dx, dy] = [Math.cos(a), Math.sin(a)];
    let far = 0;
    map.forEach((p, i) => {
      const q = map[(i + 1) % map.length];
      const [px, py, ex, ey] = [p[0] - at[0], p[1] - at[1], q[0] - p[0], q[1] - p[1]];
      const cross = dx * ey - dy * ex;
      if (Math.abs(cross) < 1e-9) return;
      const t = (px * ey - py * ex) / cross;
      const s = (px * dy - py * dx) / cross;
      if (t > 0 && s >= 0 && s <= 1) far = Math.max(far, t);
    });
    return far;
  };
  const raw = Array.from({ length: steps }, (_, i) => reach((i / steps) * PI * 2));
  const smooth = raw.map((_, i) => [-2, -1, 0, 1, 2].reduce((s, k) => s + raw[(i + k + steps) % steps], 0) / 5);
  const ring = (out: number, scale = 1): Point[] => smooth.map((r, i) => [at[0] + Math.cos((i / steps) * PI * 2) * (r * scale + out), at[1] + Math.sin((i / steps) * PI * 2) * (r * scale + out)]);
  /** Part of the way round, by compass-free degrees anticlockwise from east. */
  const part = (r: Point[], from: number, to: number): Point[] => {
    const [a, z] = [Math.round((from / 360) * steps), Math.round((to / 360) * steps)];
    return Array.from({ length: z - a + 1 }, (_, i) => r[(((a + i) % steps) + steps) % steps]);
  };
  const white = '#e9ebec';
  const seam = '#c3c8ca';
  const glass = { shine: 0.9, glow: '#7d6a44' };
  const g: Geo[] = [slab(ring(-1.5), -3, 30, '#8d9296', at), skin([[ring(-0.2), -3], [ring(-0.2), 7.4]], '#4b423c', at)];
  // The panels lean out, band over band.
  const bands: [number, number, number][] = [[7.4, 15.4, 0.2], [16, 23.6, 0.9], [24.2, 31.6, 1.5]];
  const [open, shut] = [-62, 34];
  for (const [lo, hi, out] of bands) {
    const wall = [[part(ring(out), shut, 360 + open), lo], [part(ring(out + 1.5), shut, 360 + open), hi]] as [Point[], number][];
    g.push(skin(wall, white, at, { closed: false }), skin([[part(ring(out + 1.5), shut, 360 + open), hi], [part(ring(out - 0.8), shut, 360 + open), hi + 0.4]], seam, at, { closed: false }), skin([[part(ring(out - 0.8), shut, 360 + open), lo - 0.1], [part(ring(out), shut, 360 + open), lo]], seam, at, { closed: false }));
    // The joints between panels.
    for (const t of [0.33, 0.66]) {
      const y = lo + (hi - lo) * t;
      g.push(skin([[part(ring(out + 1.5 * t + 0.04), shut, 360 + open), y], [part(ring(out + 1.5 * t + 0.06), shut, 360 + open), y + 0.09]], seam, at, { closed: false }));
    }
    const [low, high] = [part(ring(out + 0.05), shut, 360 + open), part(ring(out + 1.55), shut, 360 + open)];
    for (let i = 0; i < low.length; i++) {
      const [dx, dy] = [low[i][0] - at[0], low[i][1] - at[1]];
      const l = Math.hypot(dx, dy);
      const side: Point = [(-dy / l) * 0.06, (dx / l) * 0.06];
      g.push(skin([[[[low[i][0] - side[0], low[i][1] - side[1]], [low[i][0] + side[0], low[i][1] + side[1]]], lo], [[[high[i][0] - side[0], high[i][1] - side[1]], [high[i][0] + side[0], high[i][1] + side[1]]], hi]], seam, at, { closed: false }));
    }
  }
  // Glass towards the bay, leaning the same way.
  const pane = (from: number, to: number, lo: number, hi: number, out: number, lean: number) => {
    const [low, high] = [part(ring(out), from, to), part(ring(out + lean), from, to)];
    g.push(skin([[low, lo], [high, hi]], '#3c6078', at, { ...glass, closed: false }), skin([[high, hi], [part(ring(-3), from, to), hi + 0.1]], '#9aa2a6', at, { closed: false }));
    const rows = Math.round((hi - lo) / 1.7);
    for (let k = 0; k <= rows; k++) {
      const t = k / rows;
      g.push(skin([[part(ring(out + lean * t + 0.06), from, to), lo + (hi - lo) * t], [part(ring(out + lean * t + 0.08), from, to), lo + (hi - lo) * t + 0.1]], '#aebbc2', at, { closed: false }));
    }
    for (let i = 0; i < low.length * 2 - 1; i++) {
      const mid = (r: Point[]): Point => (i % 2 ? [(r[(i - 1) / 2][0] + r[(i + 1) / 2][0]) / 2, (r[(i - 1) / 2][1] + r[(i + 1) / 2][1]) / 2] : r[i / 2]);
      const [p, q] = [mid(low), mid(high)];
      const l = Math.hypot(p[0] - at[0], p[1] - at[1]);
      const [nx, ny] = [(p[0] - at[0]) / l, (p[1] - at[1]) / l];
      const edge = (c: Point): Point[] => [[c[0] + nx * 0.1 + ny * 0.06, c[1] + ny * 0.1 - nx * 0.06], [c[0] + nx * 0.1 - ny * 0.06, c[1] + ny * 0.1 + nx * 0.06]];
      g.push(skin([[edge(p), lo], [edge(q), hi]], '#aebbc2', at, { closed: false }));
    }
  };
  pane(open, shut, 0, 27.5, 0.4, 3);
  // Above it, a deck open to the air under a roof lined with wood.
  const visor = (from: number, to: number) => {
    g.push(skin([[part(ring(3.6), from, to), 32.4], [part(ring(4.6), from, to), 37.6]], white, at, { closed: false }), skin([[part(ring(-6), from, to), 33.4], [part(ring(3.6), from, to), 32.4]], '#a56b3c', at, { closed: false }));
    for (const p of part(ring(1), from + 6, to - 6).filter((_, i) => i % 3 === 0)) g.push(drum(0.45, 0.45, 5.6, p[0] - at[0], 30.2, at[1] - p[1], '#d7dadb', 10));
  };
  visor(open, shut);
  // The roof, stepping up to the visor.
  g.push(skin([[ring(-1.6), 30], [ring(-1.6), 33.4], [ring(-3), 34], [ring(0, 0.8), 35.8], [ring(0, 0.45), 37], [ring(0, 0.02), 37.4]], '#d5d8d9', at), skin([[part(ring(4.6), open, shut), 37.6], [part(ring(0, 0.72), open, shut), 36.4]], white, at, { closed: false }));
  // Close the ends of the visor.
  for (const a of [open, shut]) {
    const p = (r: Point[]) => part(r, a, a)[0];
    const corners = [[p(ring(-6)), 33.4], [p(ring(3.6)), 32.4], [p(ring(4.6)), 37.6], [p(ring(0, 0.72)), 36.4]] as [Point, number][];
    for (const list of [corners, [...corners].reverse()]) g.push(skin([[[list[0][0], list[1][0]], 0], [[list[3][0], list[2][0]], 0]], white, at, { closed: false }));
    const last = g.slice(-2);
    [corners, [...corners].reverse()].forEach((list, k) => {
      const pos = last[k].getAttribute('position');
      [list[0], list[1], list[2], list[0], list[2], list[3]].forEach(([q, y], i) => pos.setXYZ(i, q[0] - at[0], y, at[1] - q[1]));
      last[k].computeVertexNormals();
    });
  }
  // A lower glass hall on the plaza side.
  pane(140, 196, 0, 15, 1.4, 1);
  const base = (b.ground ?? 3.8) - site.ground(...at);
  group.add(put(g, at, [1, 0], base));

  // The name, once over the bay and once over the plaza.
  const name = (angle: number, y: number, out: number, width: number, ink: string) => {
    const tall = width * 0.085;
    const one = letters('CHASE', width * 0.38, tall, site.night, ink, '#ffffff');
    const two = letters('CENTER', width * 0.45, tall, site.night, ink, '#ffffff');
    const badge = new THREE.Shape(Array.from({ length: 8 }, (_, i) => new THREE.Vector2(Math.cos(((i + 0.5) / 8) * PI * 2), Math.sin(((i + 0.5) / 8) * PI * 2)).multiplyScalar(tall * 0.62)));
    badge.holes.push(new THREE.Path([[-1, -1], [-1, 1], [1, 1], [1, -1]].map(([x, z]) => new THREE.Vector2(x, z).multiplyScalar(tall * 0.2))));
    const logo = new THREE.Mesh(new THREE.ShapeGeometry(badge), new THREE.MeshStandardMaterial({ color: '#1f6fd0', emissive: '#1f6fd0', emissiveIntensity: 0.25 }));
    // Each word turns a little, to follow the curve of the wall.
    for (const [o, x] of [[one, -0.31], [logo, -0.035], [two, 0.275]] as const) {
      const far = smooth[Math.round((((angle + 360) % 360) / 360) * steps) % steps];
      const a = (angle * PI) / 180 + (x * width) / far;
      const spot = (turn: number): Point => {
        const i = ((turn / (PI * 2)) * steps + steps) % steps;
        const r = THREE.MathUtils.lerp(smooth[Math.floor(i)], smooth[(Math.floor(i) + 1) % steps], i % 1) + out;
        return [at[0] + Math.cos(turn) * r, at[1] + Math.sin(turn) * r];
      };
      const half = (o === logo ? 0.05 : 0.2) * (width / far);
      const [from, to, p] = [spot(a - half), spot(a + half), spot(a)];
      const long = Math.hypot(to[0] - from[0], to[1] - from[1]);
      group.add(put(o, p, [(to[0] - from[0]) / long, (to[1] - from[1]) / long], (b.ground ?? 3.8) + y - site.ground(...p)));
    }
  };
  name(-16, 21, 3.4, 27, '#f2f4f5');
  name(166, 19.5, 2.2, 24, '#3f4a52');

  // Olafur Eliasson's Seeing Spheres, in a ring, each turned to the others.
  const mirror = new THREE.MeshStandardMaterial({ color: '#dfe4e8', metalness: 1, roughness: 0.06, envMapIntensity: 1.3 });
  const middle: Point = [473.5, 779];
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * PI * 2 + 0.3;
    const p: Point = [middle[0] + Math.cos(a) * 8.2, middle[1] + Math.sin(a) * 8.2];
    const ball = new THREE.Mesh(new THREE.SphereGeometry(2.4, 40, 28), mirror);
    ball.castShadow = true;
    group.add(put(ball, p, [1, 0], 2.35));
  }
  return { object: group, instead: ['way/579646390'] };
}

export const ICONS: Sight[] = [
  { city: SF, from: PARK, at: [-659, -155.6], size: 90, make: deYoung },
  { city: SF, from: PARK, at: [-430.9, -341.1], size: 98, make: academy },
  { city: SF, from: PARK, at: [-555, -250], size: 90, make: concourse },
  { city: SF, from: PARK, at: [-649, -336], size: 32, make: templeOfMusic },
  { city: SF, from: PARK, at: [-775, -305], size: 60, make: teaGarden, clear: [[-810.5, -309.6, 12], [-786, -285, 8], [-801.9, -325.6, 7], [-757.2, -352.8, 6], [-736.5, -296.5, 7], [-759.6, -278.4, 8], [-757.7, -263.2, 7]] },
  { city: SF, from: WEST, at: [-160, 403], size: 75, make: legion },
  { city: SF, from: CIVIC, at: [115, -1155], size: 50, make: missionDolores },
  { city: SF, from: CIVIC, at: [-580, -1409], size: 35, make: castro, clear: [[-603, -1411, 9]] },
  { city: SF, from: POTRERO, at: [387, 842], size: 105, make: chaseCenter },
];
