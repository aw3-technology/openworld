import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import type { Details, PropKind } from '../geo/types.ts';
import { merge, moverMaterial, piece, shared } from '../scene/shapes.ts';
import { CYCLE, junctions } from '../sim/flow.ts';
import type { Round } from '../sim/posts.ts';
import type { Layer, Moment, Site } from './layer.ts';
import { Scatter, type Part, type Spot } from './scatter.ts';

const DEG = Math.PI / 180;
const box = (l: number, h: number, w: number, x: number, y: number, z = 0) => new THREE.BoxGeometry(l, h, w).translate(x, y, z);
const tube = (r: number, h: number, x: number, y: number, z = 0, sides = 10) => new THREE.CylinderGeometry(r, r, h, sides).translate(x, y + h / 2, z);

/** Models from public/props. `turn` lines the scan up so it faces +x. */
const SCANS: Partial<Record<PropKind | 'planter' | 'shrub', { file: string; turn: number; scale: number; range: number; max: number }>> = {
  hydrant: { file: 'fire_hydrant', turn: 0, scale: 0.95, range: 130, max: 30 },
  bench: { file: 'painted_wooden_bench', turn: Math.PI / 2, scale: 1, range: 170, max: 90 },
  bin: { file: 'metal_trash_can', turn: 0, scale: 1.05, range: 130, max: 40 },
};

/** Things simple enough to build here. All face +x. */
const BUILT: Partial<Record<PropKind, { shape: () => THREE.BufferGeometry; range: number; max: number }>> = {
  postbox: {
    range: 140, max: 30,
    shape: () => merge([
      piece(box(0.52, 0.78, 0.52, 0, 0.62), { color: '#1c3f86', shine: 0.6 }),
      piece(new THREE.CylinderGeometry(0.26, 0.26, 0.52, 20, 1, false, 0, Math.PI).rotateX(Math.PI / 2).rotateY(0).rotateZ(Math.PI / 2).translate(0, 1.01, 0), { color: '#1c3f86', shine: 0.6 }),
      piece(box(0.03, 0.16, 0.38, 0.262, 0.95), { color: '#173571', shine: 0.7 }),
      piece(box(0.012, 0.16, 0.3, 0.265, 0.62), { color: '#e9eaec' }),
      ...[-1, 1].flatMap((x) => [-1, 1].map((z) => piece(box(0.05, 0.24, 0.05, x * 0.2, 0.12, z * 0.2), { color: '#15306a' }))),
    ]),
  },
  rack: {
    range: 110, max: 60,
    shape: () => merge([piece(new THREE.TorusGeometry(0.38, 0.026, 8, 18, Math.PI).translate(0, 0.52, 0), { color: '#8f9498', shine: 0.7 }), ...[-1, 1].map((s) => piece(tube(0.026, 0.52, s * 0.38, 0), { color: '#8f9498', shine: 0.7 }))]),
  },
  shelter: {
    range: 260, max: 24,
    // Muni's shelters: glass, a wavy red roof and a lit map at one end.
    shape: () => {
      const wave = new THREE.PlaneGeometry(1.5, 4.4, 6, 22).rotateX(-Math.PI / 2);
      const p = wave.getAttribute('position');
      for (let i = 0; i < p.count; i++) p.setY(i, 2.62 + Math.sin(p.getZ(i) * 1.45) * 0.13 + p.getX(i) * 0.1);
      wave.computeVertexNormals();
      const under = wave.clone().toNonIndexed();
      const u = under.getAttribute('position');
      for (let i = 0; i < u.count; i += 3) {
        const [x, y, z] = [u.getX(i), u.getY(i), u.getZ(i)];
        u.setXYZ(i, u.getX(i + 1), u.getY(i + 1) - 0.05, u.getZ(i + 1));
        u.setXYZ(i + 1, x, y - 0.05, z);
        u.setY(i + 2, u.getY(i + 2) - 0.05);
      }
      under.computeVertexNormals();
      return merge([
        piece(wave, { color: '#c8322b', shine: 0.75 }),
        piece(under, { color: '#d8d2c6', glow: '#4d4030' }),
        ...[-2, 0, 2].map((z) => piece(tube(0.045, 2.6, -0.55, 0, z), { color: '#6d7276', shine: 0.6 })),
        piece(box(0.025, 1.7, 1.9, -0.55, 1.35, 1), { color: '#9fb4b8', shine: 1 }),
        piece(box(0.025, 1.7, 1.9, -0.55, 1.35, -1), { color: '#9fb4b8', shine: 1 }),
        piece(box(1.0, 1.75, 0.14, 0, 1.25, -2.15), { color: '#33373a', shine: 0.5 }),
        piece(box(0.86, 1.5, 0.16, 0, 1.28, -2.15), { color: '#e8dfc9', glow: '#5e564a' }),
        // The map of the city in it: water, a park, streets and the lines that run along them.
        ...([-1, 1] as const).flatMap((side) => ([
          [0.8, 0.24, 0, 1.87, '#7fa9bf', '#2b4250'], [0.3, 0.12, -0.2, 1.42, '#8aa77c', '#33442c'], [0.8, 0.2, 0, 0.67, '#2f4a63', '#152330'],
          ...[0, 1, 2, 3].map((k) => [0.8, 0.012, 0, 0.92 + k * 0.21, '#b8ad97', '#4a4438']), ...[0, 1, 2].map((k) => [0.012, 0.9, -0.24 + k * 0.24, 1.26, '#b8ad97', '#4a4438']),
          [0.8, 0.028, 0, 1.2, '#c8322b', '#7c1712'], [0.028, 0.9, 0.12, 1.26, '#2f73b5', '#163f6b'], [0.8, 0.028, 0, 1.62, '#d79a2b', '#7a5110'],
        ] as [number, number, number, number, string, string][]).map(([w, h, x, y, color, glow]) => piece(box(w, h, 0.006, x, y, -2.15 + side * 0.084), { color, glow }))),
        piece(box(0.36, 0.05, 2.6, -0.3, 0.48, 0.5), { color: '#b9bdbf', shine: 0.6 }),
        ...[-0.6, 1.6].map((z) => piece(tube(0.03, 0.48, -0.3, 0, z), { color: '#6d7276' })),
      ]);
    },
  },
  station: {
    range: 320, max: 14,
    // Stairs down to the train, with the operator's lit pylon.
    shape: () => merge([
      ...[-1, 1].map((s) => piece(box(5.6, 1.05, 0.16, 0, 0.52, s * 1.6), { color: '#8b8f92' })),
      piece(box(0.16, 1.05, 3.2, -2.75, 0.52), { color: '#8b8f92' }),
      ...[-1, 1].map((s) => piece(box(5.7, 0.07, 0.22, 0, 1.08, s * 1.6), { color: '#d8dadb', shine: 0.7 })),
      piece(box(5.3, 0.03, 3.0, 0, 0.03), { color: '#0c0d0e' }),
      ...[0, 1, 2, 3, 4, 5].map((k) => piece(box(0.3, 0.02, 2.9, 2.4 - k * 0.34, 0.06 - k * 0.0), { color: ['#8d8f90', '#707274', '#565859', '#3e4041', '#292b2c', '#191a1b'][k] })),
      piece(box(0.22, 3.4, 0.62, 2.9, 1.7, 1.9), { color: '#2a2d30', shine: 0.5 }),
      piece(box(0.24, 0.62, 0.64, 2.9, 2.95, 1.9), { color: '#1d6fc0', glow: '#2f86dd' }),
    ]),
  },
};

/** What you'd bump into: distances out from the kerb side and along, and how far round. */
const SOLID: Partial<Record<PropKind, Round[]>> = {
  hydrant: [[0, 0, 0.17]],
  postbox: [[0, 0, 0.3]],
  bin: [[0, 0, 0.26]],
  rack: [[-0.25, 0, 0.1], [0.25, 0, 0.1]],
  bench: [[0, -0.6, 0.25, 0.45], [0, 0, 0.25, 0.45], [0, 0.6, 0.25, 0.45]],
  stop: [[0, 0, 0.05]],
  signal: [[0, 0, 0.14]],
  shelter: [...Array.from({ length: 11 }, (_, i): Round => [-0.55, -2 + i * 0.4, 0.2]), [-0.2, -2.15, 0.2], [0.2, -2.15, 0.2]],
  station: [-1, 1].flatMap((s) => Array.from({ length: 13 }, (_, i): Round => [-2.7 + i * 0.45, s * 1.6, 0.23])),
};
function stopParts(night: { value: number }): Part[] {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 256;
  const c = canvas.getContext('2d')!;
  const eight = (r: number) => {
    c.beginPath();
    for (let k = 0; k < 8; k++) c.lineTo(128 + Math.cos((k + 0.5) * (Math.PI / 4)) * r, 128 + Math.sin((k + 0.5) * (Math.PI / 4)) * r);
    c.closePath();
    c.fill();
  };
  c.fillStyle = '#f4f2ee';
  eight(137);
  c.fillStyle = '#b3181d';
  eight(126);
  c.fillStyle = '#f4f2ee';
  c.font = '700 92px "Helvetica Neue", Arial, sans-serif';
  c.textAlign = 'center';
  c.textBaseline = 'middle';
  c.fillText('STOP', 128, 134, 214);
  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 4;
  return [
    { geometry: merge([piece(tube(0.03, 2.75, 0, 0), { color: '#8f9498', shine: 0.5 }), piece(new THREE.CylinderGeometry(0.39, 0.39, 0.012, 8).rotateY(Math.PI / 8).rotateZ(Math.PI / 2).translate(0.026, 2.42, 0), { color: '#8f9498' })]), material: still(night) },
    { geometry: new THREE.CircleGeometry(0.39, 8, Math.PI / 8).rotateY(Math.PI / 2).translate(0.035, 2.42, 0), material: new THREE.MeshStandardMaterial({ map, roughness: 0.45 }) },
  ];
}

/** The mover material for things that don't move. */
const still = (night: { value: number }) => moverMaterial(night, '#ffffff', { value: 0 });

/** Traffic lights whose colours follow world time. Crossing streets take turns. */
function signalParts(night: { value: number }, clock: { value: number }): Part[] {
  const head = (x: number, y: number, z: number) => [piece(box(0.26, 1.02, 0.34, x, y, z), { color: '#1b1d1f' }), ...[0.32, 0, -0.32].map((d) => piece(new THREE.CylinderGeometry(0.145, 0.145, 0.16, 12, 1, true, 0, Math.PI).rotateZ(Math.PI / 2).translate(x + 0.19, y + d, z), { color: '#1b1d1f' }))];
  const lamps: THREE.BufferGeometry[] = [];
  const which: number[] = [];
  for (const [y, z] of [[2.9, 0.28], [5.35, 3.6]]) {
    [0.32, 0, -0.32].forEach((d, k) => {
      const g = new THREE.CircleGeometry(0.115, 14).rotateY(Math.PI / 2).translate(0.142, y + d, z).toNonIndexed();
      lamps.push(g);
      for (let i = 0; i < g.getAttribute('position').count; i++) which.push(k);
    });
  }
  const glow = merge(lamps).setAttribute('lamp', new THREE.Float32BufferAttribute(which, 1));
  return [
    {
      geometry: merge([
        piece(new THREE.CylinderGeometry(0.07, 0.11, 5.6, 10).translate(0, 2.8, 0), { color: '#4b5054', shine: 0.4 }),
        piece(new THREE.CylinderGeometry(0.045, 0.07, 3.8, 8).rotateX(Math.PI / 2).translate(0, 5.35, 1.8), { color: '#4b5054', shine: 0.4 }),
        piece(new THREE.CylinderGeometry(0.17, 0.2, 0.35, 10).translate(0, 0.17, 0), { color: '#4b5054' }),
        ...head(0, 2.9, 0.28), ...head(0, 5.35, 3.6),
      ]),
      material: still(night),
    },
    {
      geometry: glow,
      material: new THREE.ShaderMaterial({
        uniforms: { clock },
        vertexShader: `attribute float lamp; uniform float clock; varying vec3 vC;
          void main() {
            vec2 d = normalize(vec2(instanceMatrix[0].x, instanceMatrix[0].z));
            // Streets at right angles land on opposite sides of this test.
            float side = step(0.0, cos(2.0 * atan(d.y, d.x) + 0.5));
            float t = mod(clock + side * ${(CYCLE.all / 2).toFixed(1)}, ${CYCLE.all.toFixed(1)});
            float now = t < ${CYCLE.green.toFixed(1)} ? 2.0 : t < ${(CYCLE.green + CYCLE.amber).toFixed(1)} ? 1.0 : 0.0;
            float on = 1.0 - step(0.5, abs(now - lamp));
            vec3 hue = lamp < 0.5 ? vec3(1.0, 0.07, 0.04) : lamp < 1.5 ? vec3(1.0, 0.55, 0.04) : vec3(0.05, 1.0, 0.45);
            vC = hue * mix(0.05, 2.6, on);
            gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(position, 1.0);
          }`,
        fragmentShader: 'varying vec3 vC; void main() { gl_FragColor = vec4(vC, 1.0);\n#include <tonemapping_fragment>\n#include <colorspace_fragment>\n}',
      }),
    },
  ];
}

const scans = new Map<string, Promise<Part[]>>();
/** Each model is fetched once, and shared by every district. */
async function scan(file: string, turn: number): Promise<Part[]> {
  let parts = scans.get(file);
  if (!parts) scans.set(file, (parts = open(file, turn)));
  parts.catch(() => scans.delete(file));
  return (await parts).map(({ geometry, material }, i) => ({ geometry: shared(`${file} ${i}`, () => geometry), material }));
}
async function open(file: string, turn: number): Promise<Part[]> {
  const { scene } = await new GLTFLoader().loadAsync(`/props/${file}.glb`);
  scene.updateMatrixWorld(true);
  const parts: Part[] = [];
  scene.traverse((m) => {
    if (!(m instanceof THREE.Mesh)) return;
    // The files store positions as small whole numbers, which can't hold metres.
    const g = m.geometry.clone();
    for (const name of ['position', 'normal']) {
      const from = g.getAttribute(name);
      const to = new Float32Array(from.count * 3);
      for (let i = 0; i < from.count; i++) to.set([from.getX(i), from.getY(i), from.getZ(i)], i * 3);
      g.setAttribute(name, new THREE.BufferAttribute(to, 3));
    }
    // Each file may hold a few versions side by side, so put each one on the spot itself.
    g.applyMatrix4(m.matrixWorld).rotateY(turn).computeBoundingBox();
    const box = g.boundingBox!;
    g.translate(-(box.min.x + box.max.x) / 2, -box.min.y, -(box.min.z + box.max.z) / 2);
    (m.material as THREE.Material).userData.shared = true;
    parts.push({ geometry: g, material: m.material });
  });
  return parts;
}

/** Street furniture, placed from a place's details.json. */
export class Props implements Layer {
  object = new THREE.Group();
  private pools: Scatter[] = [];
  private clock = { value: 0 };
  /** Everything here that stands in the way. */
  solid: Round[] = [];

  constructor(props: Details['props'], site: Site) {
    const spots = (list: [number, number, number][]): Spot[] => list.map(([east, north, turn]) => ({ east, north, up: site.floor(east, north), turn: (90 - turn) * DEG }));
    const add = (pool: Scatter) => {
      this.pools.push(pool);
      this.object.add(pool.object);
    };
    for (const [kind, list] of Object.entries(props) as [PropKind, [number, number, number][]][]) {
      for (const { east, north, turn = 0 } of SOLID[kind] ? (kind === 'signal' ? corners(list, site) : spots(list)) : []) {
        for (const [x, z, r, top] of SOLID[kind]!) this.solid.push([east + x * Math.cos(turn) + z * Math.sin(turn), north + x * Math.sin(turn) - z * Math.cos(turn), r, top]);
      }
      const made = BUILT[kind];
      const file = SCANS[kind];
      if (made) add(new Scatter(spots(list), [{ geometry: made.shape(), material: still(site.night) }], made));
      else if (file) {
        scan(file.file, file.turn).then((parts) => add(new Scatter(spots(list), parts.slice(0, 1), file))).catch((e) => console.warn(`The ${kind} model didn’t load.`, e));
      } else if (kind === 'stop') add(new Scatter(spots(list), stopParts(site.night), { range: 170, max: 40 }));
      else if (kind === 'signal') add(new Scatter(corners(list, site), signalParts(site.night, this.clock), { range: 330, max: 90 }));
    }
  }

  update(now: Moment) {
    this.clock.value = now.seconds % CYCLE.all;
    for (const p of this.pools) p.update(now);
  }
}

/** The map marks a crossing once. Real ones have a signal on each corner. */
function corners(all: [number, number, number][], site: Site): Spot[] {
  const out: Spot[] = [];
  for (const [e, n, turn] of junctions(all)) {
    for (const quarter of [0, 90, 180, 270]) {
      // Traffic heading this way sees the light on the far right corner.
      const way = (turn + quarter) * DEG;
      const [f, r] = [[Math.sin(way), Math.cos(way)], [Math.cos(way), -Math.sin(way)]];
      for (let d = 4.5; d < 15; d += 1.5) {
        const [east, north] = [e + (f[0] + r[0]) * d, n + (f[1] + r[1]) * d];
        if (!site.pavement(east, north)) continue;
        if (!out.some((s) => Math.hypot(s.east - east, s.north - north) < 3 && Math.abs(Math.cos((s.turn ?? 0) - (270 * DEG - way))) > 0.7)) {
          out.push({ east, north, up: site.floor(east, north), turn: 270 * DEG - way });
        }
        break;
      }
    }
  }
  return out;
}
