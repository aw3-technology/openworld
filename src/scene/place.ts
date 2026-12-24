import * as THREE from 'three';
import { circle, contains, signedArea } from '../geo/geometry.ts';
import type { Building, Facade, Features, Place, Point, Ring, RoadKind } from '../geo/types.ts';
import { billows } from './noise.ts';
import { carShape, merge, moverMaterial, paint, personShape } from './shapes.ts';
import { bustle, carLanes, hash, poseAt, walkLanes, type Lane } from '../sim/movers.ts';
import { sunFrom } from '../sim/sun.ts';
import type { Weather } from '../sim/weather.ts';

const palette = (colors: string[]) => colors.map((c) => new THREE.Color(c));

const FACADES: Record<Facade, { style: number; colors: string[] }> = {
  windows: { style: 0, colors: ['#b06a50', '#e2d5c0', '#9c5a45', '#d9c3a2', '#cbbfae', '#b98a6c'] },
  glass: { style: 1, colors: ['#8fa3b3', '#a9b6bf', '#7c8f9f', '#b8bfc2'] },
  bands: { style: 2, colors: ['#dcd7cd', '#c9c5bc', '#e6e0d4', '#b9b4ab'] },
};
const CARS = palette(['#f4f5f6', '#2b2f36', '#8b939c', '#c8ccd0', '#3a5f94', '#a6362f', '#e8b83a']);
const COATS = palette(['#36506e', '#8c4a3e', '#4d6b52', '#e0d6c4', '#2c2c31', '#b98a4a', '#7a6a8c']);
const CAR_RANGE = 700;
const WALKER_RANGE = 260;

/** Surface patterns, drawn in the ground shader. */
const PLAIN = 0;
const ASPHALT = 1;
const PAVING = 2;
const GRASS = 3;
const ROAD: Record<RoadKind, { color: string; y: number }> = {
  path: { color: '#cdc6b9', y: 0.1 },
  service: { color: '#7d8187', y: 0.15 },
  street: { color: '#61666d', y: 0.2 },
  major: { color: '#595e66', y: 0.25 },
  rail: { color: '#474c53', y: 0.33 },
  crossing: { color: '#f1efe9', y: 0.31 },
};
const MAX_CARS = 500;
const MAX_WALKERS = 700;

const WATER_Y = -1.6;
/** Places use east and north; the scene uses x east, z south. */
const at = (p: Point, y: number) => new THREE.Vector3(p[0], y, -p[1]);

function flat(rings: Ring[], y: number): THREE.BufferGeometry {
  const loops = rings.map((r, i) => {
    const ccw = signedArea(r) > 0;
    return (i === 0) === ccw ? r : [...r].reverse();
  });
  const v = loops.map((r) => r.map((p) => new THREE.Vector2(p[0], p[1])));
  const faces = THREE.ShapeUtils.triangulateShape(v[0], v.slice(1));
  const pts = v.flat();
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pts.flatMap((p) => [p.x, y, -p.y]), 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(pts.flatMap(() => [0, 1, 0]), 3));
  g.setIndex(faces.flat());
  return g;
}

const BAY = 3.1;
const FLOOR = 3.6;

/** Walls carry bay, floor, seed and style, fitted so windows never get cut at a corner. */
function walls(rings: Ring[], bottom: number, top: number, seed: number, style = 0) {
  const pos: number[] = [];
  const nor: number[] = [];
  const wall: number[] = [];
  const floors = Math.max(1, Math.round((top - bottom) / FLOOR));
  rings.forEach((ring, k) => {
    const r = (signedArea(ring) > 0) === (k === 0) ? ring : [...ring].reverse();
    let run = 0;
    r.forEach((a, i) => {
      const b = r[(i + 1) % r.length];
      const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
      if (len < 0.01) return;
      const n = [(b[1] - a[1]) / len, 0, (b[0] - a[0]) / len];
      // Curves are many short segments, so windows run on across them.
      const bays = len < 2 ? len / BAY : Math.max(1, Math.round(len / BAY));
      const start = len < 2 ? run : Math.ceil(run);
      run = start + bays;
      const quad: [Point, number, number, number][] = [
        [a, bottom, start, 0], [b, bottom, run, 0], [b, top, run, floors],
        [a, bottom, start, 0], [b, top, run, floors], [a, top, start, floors],
      ];
      for (const [p, y, u, v] of quad) {
        pos.push(p[0], y, -p[1]);
        nor.push(...n);
        wall.push(u, v, bottom > 0.5 ? -seed : seed, style);
      }
    });
  });
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('wall', new THREE.Float32BufferAttribute(wall, 4));
  return g;
}

/** Walls that lean in to meet at a point. */
function taper(ring: Ring, bottom: number, top: number, seed: number, style: number) {
  const g = walls([ring], bottom, top, seed, style);
  const p = g.getAttribute('position');
  const wall = g.getAttribute('wall');
  const middle = ring.reduce((m, q) => [m[0] + q[0] / ring.length, m[1] + q[1] / ring.length], [0, 0]);
  for (let i = 0; i < p.count; i++) {
    if (p.getY(i) > bottom + 0.001) p.setXYZ(i, middle[0], top, -middle[1]);
    // Short roofs are plain; a tall one is a tower with floors.
    if (top - bottom < 30) wall.setX(i, -1);
  }
  g.computeVertexNormals();
  return g;
}

/** Short bars laid across a line: dashes when long, zebra stripes when wide. */
function bars(points: Point[], y: number, length: number, gap: number, width: number, offset = 0): THREE.BufferGeometry | null {
  const pos: number[] = [];
  let next = gap;
  let run = 0;
  for (let i = 1; i < points.length; i++) {
    const [a, b] = [points[i - 1], points[i]];
    const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
    const d: Point = [(b[0] - a[0]) / len, (b[1] - a[1]) / len];
    for (; next + length <= run + len; next += length + gap) {
      const s = next - run;
      if (s < 0) continue;
      const c = (along: number, side: number) => {
        const w = offset + (side * width) / 2;
        return [a[0] + d[0] * along + d[1] * w, y, -(a[1] + d[1] * along - d[0] * w)];
      };
      const [p, q, r, t] = [c(s, -1), c(s, 1), c(s + length, 1), c(s + length, -1)];
      pos.push(...p, ...q, ...r, ...p, ...r, ...t);
    }
    run += len;
  }
  if (!pos.length) return null;
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(pos.map((_, i) => (i % 3 === 1 ? 1 : 0)), 3));
  return g;
}

function surface(g: THREE.BufferGeometry, kind: number): THREE.BufferGeometry {
  const n = g.getAttribute('position').count;
  g.setAttribute('kind', new THREE.Float32BufferAttribute(new Float32Array(n).fill(kind), 1));
  return g;
}

function ribbon(points: Point[], width: number, y: number): THREE.BufferGeometry {
  const pos: number[] = [];
  const h = width / 2;
  const tri = (a: Point, b: Point, c: Point) => pos.push(a[0], y, -a[1], b[0], y, -b[1], c[0], y, -c[1]);
  for (let i = 1; i < points.length; i++) {
    const [a, b] = [points[i - 1], points[i]];
    const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (len < 0.01) continue;
    const n: Point = [(-(b[1] - a[1]) / len) * h, ((b[0] - a[0]) / len) * h];
    const [al, ar, bl, br]: Point[] = [
      [a[0] + n[0], a[1] + n[1]], [a[0] - n[0], a[1] - n[1]],
      [b[0] + n[0], b[1] + n[1]], [b[0] - n[0], b[1] - n[1]],
    ];
    tri(ar, br, bl);
    tri(ar, bl, al);
  }
  // Round joints hide the gaps where segments and streets meet.
  for (const p of points) {
    for (let k = 0; k < 10; k++) {
      const [s, e] = [(k / 10) * Math.PI * 2, ((k + 1) / 10) * Math.PI * 2];
      tri(p, [p[0] + Math.cos(s) * h, p[1] + Math.sin(s) * h], [p[0] + Math.cos(e) * h, p[1] + Math.sin(e) * h]);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(pos.map((_, i) => (i % 3 === 1 ? 1 : 0)), 3));
  return g;
}

interface Solid {
  building: Building;
  box: [number, number, number, number];
}

export class PlaceScene {
  scene = new THREE.Scene();
  camera = new THREE.PerspectiveCamera(58, 1, 0.4, 5000);
  place: Place;
  /** Sun height above the horizon, in degrees. */
  sunAltitude = 0;
  private features: Features;
  private solids: Solid[];
  private grid = new Map<string, Solid[]>();
  private buildingMesh: THREE.Mesh;
  private faceOwners: { end: number; building: Building }[] = [];
  private sun = new THREE.DirectionalLight('#ffffff', 3);
  private sky = new THREE.HemisphereLight('#ffffff', '#8a8f86', 1);
  private night = { value: 0 };
  private dome = {
    top: { value: new THREE.Color() }, horizon: { value: new THREE.Color() },
    sun: { value: new THREE.Vector3() }, glow: { value: 1 }, stars: { value: 0 },
    noise: { value: billows() }, cloud: { value: 0 }, drift: { value: 0 }, cloudLight: { value: new THREE.Color() },
  };
  private cars: THREE.InstancedMesh;
  private people: THREE.InstancedMesh;
  private carLanes: Lane[];
  private walkLanes: Lane[];
  private rain: THREE.LineSegments;
  private rainFall = { value: 0 };
  private water: THREE.MeshStandardMaterial;

  constructor(place: Place, f: Features) {
    this.place = place;
    this.features = f;
    this.solids = f.buildings.map((building) => {
      const xs = building.rings[0].map((p) => p[0]);
      const ys = building.rings[0].map((p) => p[1]);
      return { building, box: [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)] };
    });
    for (const s of this.solids) {
      for (let x = Math.floor(s.box[0] / 30); x <= Math.floor(s.box[2] / 30); x++) {
        for (let y = Math.floor(s.box[1] / 30); y <= Math.floor(s.box[3] / 30); y++) {
          const key = `${x},${y}`;
          if (!this.grid.has(key)) this.grid.set(key, []);
          this.grid.get(key)!.push(s);
        }
      }
    }

    this.scene.fog = new THREE.Fog('#ffffff', 100, 3000);
    this.addSky();
    this.water = new THREE.MeshStandardMaterial({ color: '#3f78ad', roughness: 0.25, metalness: 0.1 });
    this.addGround();
    this.buildingMesh = this.addBuildings();
    this.addTrees();
    this.addLamps();

    this.carLanes = carLanes(f.roads);
    this.walkLanes = walkLanes(f.roads);
    this.cars = this.addInstances(carShape(), MAX_CARS);
    this.people = this.addInstances(personShape(), MAX_WALKERS);
    this.rain = this.addRain();

    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(4096, 4096);
    Object.assign(this.sun.shadow.camera, { left: -300, right: 300, top: 300, bottom: -300, near: 1, far: 1400 });
    this.sun.shadow.bias = -0.0004;
    this.sun.shadow.normalBias = 0.4;
    this.scene.add(this.sun, this.sun.target, this.sky);
  }

  private addSky() {
    const material = new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      fog: false,
      uniforms: this.dome,
      vertexShader: 'varying vec3 vP; void main() { vP = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: `
        uniform vec3 top, horizon, sun, cloudLight; uniform float glow, stars, cloud, drift; uniform sampler2D noise; varying vec3 vP;
        float hash(vec3 p) { return fract(sin(dot(p, vec3(12.99, 78.23, 37.72))) * 43758.55); }
        void main() {
          vec3 d = normalize(vP);
          vec3 c = mix(horizon, top, pow(clamp(d.y, 0.0, 1.0), 0.55));
          float s = max(dot(d, sun), 0.0);
          c += vec3(1.0, 0.72, 0.42) * (pow(s, 8.0) * 0.18 + pow(s, 900.0) * 3.0) * glow;
          c += step(0.9985, hash(floor(d * 210.0))) * stars * smoothstep(0.02, 0.3, d.y) * 0.8;
          if (d.y > 0.01) {
            vec2 p = d.xz / (d.y + 0.16) * 0.11 + vec2(drift, drift * 0.4);
            float n = texture2D(noise, p).r * 0.6 + texture2D(noise, p * 2.7 + 0.3).r * 0.28 + texture2D(noise, p * 6.3).r * 0.12;
            float lit = n - texture2D(noise, p + sun.xz * 0.02).r * 0.6 - 0.2;
            float a = smoothstep(0.80 - cloud * 0.62, 1.0 - cloud * 0.55, n) * smoothstep(0.01, 0.16, d.y);
            c = mix(c, cloudLight * (0.82 + 0.5 * clamp(lit + 0.2, 0.0, 0.5)), a * 0.92);
          }
          gl_FragColor = vec4(c, 1.0);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
    });
    const dome = new THREE.Mesh(new THREE.SphereGeometry(4000, 32, 24), material);
    dome.frustumCulled = false;
    dome.onBeforeRender = (_r, _s, camera) => dome.position.setFromMatrixPosition(camera.matrixWorld);
    this.scene.add(dome);
  }

  private addGround() {
    const { radius } = this.place;
    // Everything past the edge is blank: that part of Earth isn't built yet.
    const blank = new THREE.Mesh(
      new THREE.RingGeometry(radius, 6000, 128).rotateX(-Math.PI / 2),
      new THREE.MeshStandardMaterial({ color: '#eef3f8', roughness: 1 }),
    );
    blank.position.y = -0.05;
    const grid: number[] = [];
    for (let i = -3000; i <= 3000; i += 50) {
      const inside = Math.sqrt(Math.max(0, radius * radius - i * i));
      for (const s of [-1, 1]) grid.push(i, 0, s * inside, i, 0, s * 3000, s * inside, 0, i, s * 3000, 0, i);
    }
    const lines = new THREE.LineSegments(
      new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(grid, 3)),
      new THREE.LineBasicMaterial({ color: '#b5c6d8' }),
    );
    const water = new THREE.Mesh(flat([circle(radius)], WATER_Y), this.water);
    const bank = new THREE.Mesh(
      new THREE.CylinderGeometry(radius, radius, -WATER_Y, 128, 1, true).translate(0, WATER_Y / 2, 0),
      new THREE.MeshStandardMaterial({ color: '#dbe5ee', side: THREE.BackSide, roughness: 1 }),
    );

    const ground: THREE.BufferGeometry[] = [];
    const add = (g: THREE.BufferGeometry | null, color: string, kind: number) => {
      if (g) ground.push(surface(paint(g, color), kind));
    };
    for (const ring of this.features.land) {
      add(flat([ring], 0), '#bdb7ab', PAVING);
      const quay = walls([ring], WATER_Y - 0.5, 0, 0);
      quay.deleteAttribute('wall');
      add(quay, '#8d8a83', PLAIN);
    }
    const area = { plaza: ['#cfc6b6', 0.05, PAVING], green: ['#7fa35c', 0.07, GRASS], water: ['#4a86bb', 0.09, PLAIN] } as const;
    for (const a of this.features.areas) add(flat([a.ring], area[a.kind][1]), area[a.kind][0], area[a.kind][2]);
    for (const r of this.features.roads) {
      const { color, y } = ROAD[r.kind];
      if (r.kind === 'crossing') {
        add(bars(r.points, y, 0.55, 0.6, r.width), color, PLAIN);
        continue;
      }
      if (r.kind === 'rail') {
        for (const side of [-0.72, 0.72]) add(bars(r.points, y, 4, 0.01, 0.12, side), '#a9aeb4', PLAIN);
        continue;
      }
      add(ribbon(r.points, r.width, y), color, r.kind === 'path' ? PAVING : ASPHALT);
      if (r.kind === 'major' || r.kind === 'street') {
        const lanes = Math.max(1, Math.round(r.width / 3.4));
        for (let k = 1; k < lanes; k++) {
          const middle = !r.oneway && k === Math.round(lanes / 2);
          const offset = (k / lanes - 0.5) * r.width;
          add(bars(r.points, y + 0.03, middle ? 5 : 3, middle ? 0.01 : 5, 0.14, offset), middle ? '#e0b13c' : '#e9e9e4', PLAIN);
        }
      }
    }
    const material = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95 });
    material.onBeforeCompile = (s) => {
      s.uniforms.uNoise = { value: billows() };
      s.vertexShader = s.vertexShader
        .replace('#include <common>', '#include <common>\nattribute float kind; varying float vKind; varying vec2 vGround;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\nvKind = kind; vGround = position.xz;');
      s.fragmentShader = s.fragmentShader
        .replace('#include <common>', '#include <common>\nvarying float vKind; varying vec2 vGround; uniform sampler2D uNoise;')
        .replace(
          '#include <color_fragment>',
          `#include <color_fragment>
          float coarse = texture2D(uNoise, vGround / 47.0).r - 0.5;
          float fine = texture2D(uNoise, vGround / 5.3).r - 0.5;
          if (vKind > 2.5) {
            diffuseColor.rgb *= 1.0 + coarse * 0.5 + fine * 0.45;
          } else if (vKind > 1.5) {
            vec2 t = vGround / 1.5; vec2 w = fwidth(t) + 0.0001;
            vec2 j = smoothstep(vec2(0.02) + w, vec2(0.0), min(fract(t), 1.0 - fract(t)));
            float shown = 1.0 - smoothstep(0.1, 0.45, max(w.x, w.y));
            float slab = fract(sin(dot(floor(t), vec2(12.98, 78.23))) * 43758.5);
            diffuseColor.rgb *= 1.0 + coarse * 0.2 + fine * 0.08 + ((slab - 0.5) * 0.09 - max(j.x, j.y) * 0.28) * shown;
          } else if (vKind > 0.5) {
            diffuseColor.rgb *= 1.0 + coarse * 0.3 + fine * 0.2;
          }`,
        );
    };
    const mesh = new THREE.Mesh(merge(ground), material);
    for (const m of [mesh, water, blank]) m.receiveShadow = true;
    this.scene.add(blank, lines, water, bank, mesh);
  }

  private addBuildings() {
    const parts: THREE.BufferGeometry[] = [];
    let faces = 0;
    this.features.buildings.forEach((b, i) => {
// Parts of one named building share a look.
      const key = b.name ? [...b.name].reduce((n, c) => (n * 31 + c.charCodeAt(0)) % 9973, 7) : i;
      const facade = b.facade ?? (b.height > 45 ? (hash(key) < 0.55 ? 'glass' : 'bands') : hash(key) < 0.6 ? 'windows' : 'bands');
      const { style, colors } = FACADES[facade];
      const color = b.color ?? colors[Math.floor(hash(key + 3) * colors.length)];
      const eaves = b.height - (b.spire ?? 0);
      const pieces: THREE.BufferGeometry[] = [];
      if (eaves - b.base > 0.1) pieces.push(paint(walls(b.rings, b.base, eaves, i + 1, style), color));
      if (b.spire) pieces.push(paint(taper(b.rings[0], eaves, b.height, i + 1, style), color));
      for (const y of [...(b.spire ? [] : [b.height]), ...(b.base > 0 ? [b.base] : [])]) {
        const cap = flat(b.rings, y).toNonIndexed();
        const n = cap.getAttribute('position').count;
        cap.setAttribute('wall', new THREE.Float32BufferAttribute(Array.from({ length: n }, () => [-1, 0, 0, 0]).flat(), 4));
        pieces.push(paint(cap, color, 0.88));
      }
      for (const p of pieces) faces += p.getAttribute('position').count / 3;
      parts.push(...pieces);
      this.faceOwners.push({ end: faces, building: b });
    });
    const material = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85, side: THREE.DoubleSide });
    material.onBeforeCompile = (s) => {
      Object.assign(s.uniforms, { uNight: this.night, uTop: this.dome.top, uHorizon: this.dome.horizon });
      s.vertexShader = s.vertexShader
        .replace('#include <common>', '#include <common>\nattribute vec4 wall; varying vec4 vWall;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\nvWall = wall;');
      s.fragmentShader = s.fragmentShader
        .replace(
          '#include <common>',
          `#include <common>
          varying vec4 vWall; uniform float uNight; uniform vec3 uTop, uHorizon;
          float wHash(vec3 p) { return fract(sin(dot(p, vec3(127.1, 311.7, 74.7))) * 43758.5453); }
          float band(float x, float a, float b, float w) { return smoothstep(a - w, a + w, x) * (1.0 - smoothstep(b - w, b + w, x)); }`,
        )
        .replace(
          '#include <color_fragment>',
          `#include <color_fragment>
          float pane = 0.0; vec3 lamp = vec3(0.0);
          if (vWall.x >= 0.0) {
            vec2 g = vWall.xy; vec2 f = fract(g); vec2 cell = floor(g + 0.0001); vec2 w = fwidth(g) + 0.001;
            float seed = abs(vWall.z);
            float shown = 1.0 - smoothstep(0.35, 0.95, max(w.x, w.y));
            float on, average;
            if (cell.y < 0.5 && vWall.z > 0.0) {
              // Street level: wide shop windows under a coloured fascia, with a door now and then.
              float shop = floor(cell.x / 3.0);
              float door = step(0.8, wHash(vec3(cell.x, 9.0, seed)));
              float glass = band(f.x, 0.05, 0.95, w.x) * band(f.y, mix(0.14, 0.02, door), 0.70, w.y);
              float mullion = door * band(f.x, 0.48, 0.52, w.x);
              vec3 sign = 0.5 + 0.5 * cos(6.283 * (wHash(vec3(shop, 4.0, seed)) + vec3(0.0, 0.33, 0.6)));
              float fascia = band(f.y, 0.75, 0.92, w.y);
              diffuseColor.rgb = mix(diffuseColor.rgb, mix(vec3(0.16), sign * 0.45, 0.6), fascia * 0.9);
              pane = glass * (1.0 - mullion);
              average = 0.6; on = step(0.25, wHash(vec3(shop, 2.0, seed)));
              float inside = 0.55 + 0.45 * wHash(vec3(floor(g.x * 7.0), floor(f.y * 5.0), seed));
              lamp = vec3(1.0, 0.76, 0.46) * on * inside * mix(1.0, 0.75, f.y);
            } else {
              vec4 e = vWall.w < 0.5 ? vec4(0.26, 0.74, 0.22, 0.80) : vWall.w < 1.5 ? vec4(0.04, 0.96, 0.10, 0.97) : vec4(0.0, 1.0, 0.34, 0.86);
              float glass = band(f.x, e.x, e.y, w.x) * band(f.y, e.z, e.w, w.y);
              if (vWall.w > 1.5) glass *= 1.0 - band(f.x, 0.47, 0.53, w.x) * 0.6;
              if (vWall.w < 0.5) {
                float trim = band(f.x, 0.21, 0.79, w.x) * band(f.y, 0.15, 0.85, w.y) * (1.0 - glass);
                diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.86, 0.84, 0.79), trim * 0.65 * shown);
              }
              diffuseColor.rgb *= 1.0 - band(f.y, 0.0, 0.05, w.y) * 0.16 * shown;
              average = (e.y - e.x) * (e.w - e.z);
              pane = glass;
              float r = wHash(vec3(cell, seed));
              on = step(0.66, r);
              lamp = mix(vec3(1.0, 0.66, 0.34), vec3(0.85, 0.92, 1.0), step(0.93, r) * 0.7) * on * (0.45 + 0.55 * wHash(vec3(cell.yx, seed)));
              lamp = mix(vec3(1.0, 0.72, 0.42) * 0.22, lamp, shown);
            }
            pane = mix(average, pane, shown);
            lamp *= pane;
            diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.10, 0.14, 0.18), pane * 0.92);
          }`,
        )
        .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = mix(roughnessFactor, 0.18, pane);')
        .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += lamp * uNight * 0.8;')
        .replace(
          '#include <opaque_fragment>',
          `vec3 eye = normalize(vViewPosition);
          vec3 bounce = inverseTransformDirection(reflect(-eye, normal), viewMatrix);
          vec3 seen = mix(uHorizon, uTop, pow(clamp(bounce.y, 0.0, 1.0), 0.55)) * mix(0.35, 1.0, smoothstep(-0.25, 0.1, bounce.y));
          float mirror = 0.28 + 0.6 * pow(1.0 - max(dot(eye, normal), 0.0), 3.0);
          outgoingLight = mix(outgoingLight, seen + totalEmissiveRadiance, pane * mirror);
          #include <opaque_fragment>`,
        );
    };
    const mesh = new THREE.Mesh(parts.length ? merge(parts) : new THREE.BufferGeometry(), material);
    mesh.castShadow = mesh.receiveShadow = true;
    this.scene.add(mesh);
    return mesh;
  }

  private addTrees() {
    const blobs = [[0, 5.1, 0, 1.9], [1.2, 4.5, 0.5, 1.35], [-1.0, 4.6, 0.9, 1.4], [0.1, 4.4, -1.3, 1.4], [0.3, 6.5, 0.2, 1.25]];
    const crown = merge(
      blobs.map(([x, y, z, r], i) => {
        const g = new THREE.IcosahedronGeometry(r, 1);
        const p = g.getAttribute('position');
        for (let k = 0; k < p.count; k++) {
          const v = new THREE.Vector3().fromBufferAttribute(p, k);
          const bump = 0.86 + 0.28 * hash(Math.round(v.x * 40) + Math.round(v.y * 40) * 7 + Math.round(v.z * 40) * 13 + i);
          p.setXYZ(k, v.x * bump + x, v.y * bump + y, v.z * bump + z);
        }
        g.computeVertexNormals();
        return paint(g, '#6b9150', 0.82 + i * 0.07);
      }),
    );
    const trunk = paint(new THREE.CylinderGeometry(0.13, 0.22, 4, 7).translate(0, 2, 0), '#6d5846');
    const mesh = new THREE.InstancedMesh(
      merge([crown, trunk]),
      new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, flatShading: true }),
      Math.max(1, this.features.trees.length),
    );
    mesh.count = this.features.trees.length;
    const o = new THREE.Object3D();
    this.features.trees.forEach((t, i) => {
      o.position.copy(at(t, 0));
      o.rotation.y = hash(i) * 6;
      o.scale.setScalar(0.75 + hash(i + 50) * 0.6);
      o.updateMatrix();
      mesh.setMatrixAt(i, o.matrix);
      mesh.setColorAt(i, new THREE.Color().setHSL(0.1, 0.25 * hash(i + 9), 0.78 + 0.2 * hash(i + 20)));
    });
    mesh.castShadow = mesh.receiveShadow = true;
    this.scene.add(mesh);
  }

  private addInstances(shape: THREE.BufferGeometry, max: number) {
    shape.setAttribute('coat', new THREE.InstancedBufferAttribute(new Float32Array(max * 3), 3));
    shape.setAttribute('stride', new THREE.InstancedBufferAttribute(new Float32Array(max), 1));
    const mesh = new THREE.InstancedMesh(shape, moverMaterial(this.night), max);
    mesh.castShadow = true;
    mesh.frustumCulled = false;
    this.scene.add(mesh);
    return mesh;
  }

  /** Lamps along both kerbs, kept clear of buildings and other streets. */
  private addLamps() {
    const streets = this.features.roads.filter((r) => r.kind === 'major' || r.kind === 'street' || r.kind === 'service');
    const nearRoad = (p: Point) =>
      streets.some((r) =>
        r.points.some((b, i) => {
          if (!i) return false;
          const a = r.points[i - 1];
          const d = [b[0] - a[0], b[1] - a[1]];
          const t = THREE.MathUtils.clamp(((p[0] - a[0]) * d[0] + (p[1] - a[1]) * d[1]) / (d[0] ** 2 + d[1] ** 2 || 1), 0, 1);
          return Math.hypot(a[0] + d[0] * t - p[0], a[1] + d[1] * t - p[1]) < r.width / 2 + 0.4;
        }),
      );
    const spots: { p: Point; turn: number }[] = [];
    for (const r of streets) {
      if (r.kind === 'service') continue;
      let next = 12;
      let run = 0;
      for (let i = 1; i < r.points.length; i++) {
        const [a, b] = [r.points[i - 1], r.points[i]];
        const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
        for (; next < run + len; next += 26) {
          const t = (next - run) / len;
          for (const side of [-1, 1]) {
            const off = (r.width / 2 + 0.9) * side;
            const n = [(b[1] - a[1]) / len, -(b[0] - a[0]) / len];
            const p: Point = [a[0] + (b[0] - a[0]) * t + n[0] * off, a[1] + (b[1] - a[1]) * t + n[1] * off];
            if (!this.canStand(...p) || spots.some((s) => Math.hypot(s.p[0] - p[0], s.p[1] - p[1]) < 14) || nearRoad(p)) continue;
            spots.push({ p, turn: Math.atan2(-n[1] * side, -n[0] * side) });
          }
        }
        run += len;
      }
    }
    if (!spots.length) return;
    const dark = '#2f3a40';
    const shape = merge([
      paint(new THREE.CylinderGeometry(0.06, 0.1, 6.4, 8).translate(0, 3.2, 0), dark),
      paint(new THREE.CylinderGeometry(0.16, 0.2, 0.7, 8).translate(0, 0.35, 0), dark),
      paint(new THREE.BoxGeometry(1.7, 0.08, 0.08).translate(0.8, 6.35, 0), dark),
      paint(new THREE.BoxGeometry(0.6, 0.1, 0.26).translate(1.5, 6.32, 0), dark),
    ]);
    const poles = new THREE.InstancedMesh(shape, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.6 }), spots.length);
    const glowing = (fragmentShader: string) =>
      new THREE.ShaderMaterial({
        uniforms: { night: this.night },
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(position, 1.0); }',
        fragmentShader,
      });
    const bulbs = new THREE.InstancedMesh(
      new THREE.BoxGeometry(0.5, 0.06, 0.2).translate(1.5, 6.25, 0),
      glowing('uniform float night; void main() { gl_FragColor = vec4(1.0, 0.86, 0.62, night); }'),
      spots.length,
    );
    const pools = new THREE.InstancedMesh(
      new THREE.PlaneGeometry(17, 17).rotateX(-Math.PI / 2).translate(1.8, 0.4, 0),
      glowing('uniform float night; varying vec2 vUv; void main() { float d = 1.0 - min(1.0, length(vUv - 0.5) * 2.0); gl_FragColor = vec4(vec3(1.0, 0.72, 0.40) * d * d * 0.8 * night, 1.0); }'),
      spots.length,
    );
    const o = new THREE.Object3D();
    spots.forEach(({ p, turn }, i) => {
      o.position.copy(at(p, 0));
      o.rotation.y = turn;
      o.updateMatrix();
      for (const m of [poles, bulbs, pools]) m.setMatrixAt(i, o.matrix);
    });
    poles.castShadow = true;
    this.scene.add(poles, bulbs, pools);
  }

  private addRain() {
    const pos: number[] = [];
    const tip: number[] = [];
    for (let i = 0; i < 5000; i++) {
      const p = [(hash(i) - 0.5) * 80, hash(i + 0.3) * 40, (hash(i + 0.7) - 0.5) * 80];
      pos.push(...p, ...p);
      tip.push(0, 1);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('tip', new THREE.Float32BufferAttribute(tip, 1));
    const m = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      uniforms: { fall: this.rainFall },
      vertexShader: `uniform float fall; attribute float tip;
        void main() { vec3 p = position; p.y = mod(p.y - fall * 16.0, 40.0) - 12.0 + tip * 0.55; gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0); }`,
      fragmentShader: 'void main() { gl_FragColor = vec4(0.8, 0.87, 0.95, 0.38); }',
    });
    const lines = new THREE.LineSegments(g, m);
    lines.frustumCulled = false;
    lines.visible = false;
    this.scene.add(lines);
    return lines;
  }

  /** Moves the world to a moment in time, under the given weather. */
  update(time: Date, localHour: number, weather: Weather | null, focus: THREE.Vector3) {
    const s = sunFrom(...this.place.center, time);
    this.sunAltitude = s.altitude;
    const day = THREE.MathUtils.smoothstep(s.altitude, -6, 12);
    const low = 1 - THREE.MathUtils.smoothstep(Math.abs(s.altitude), 2, 16);
    const cloud = weather?.cloud ?? 0.2;

    const dir = new THREE.Vector3(s.east, s.up, -s.north);
    this.dome.sun.value.copy(dir);
    this.dome.glow.value = (1 - cloud * 0.85) * THREE.MathUtils.smoothstep(s.altitude, -8, 1);
    this.dome.stars.value = (1 - THREE.MathUtils.smoothstep(s.altitude, -14, -5)) * (1 - cloud);
    const mix = (a: string, b: string, t: number) => new THREE.Color(a).lerp(new THREE.Color(b), t);
    this.dome.cloud.value = cloud;
    this.dome.drift.value = ((time.getTime() / 1000) * (2 + (weather?.wind ?? 8)) * 0.000004) % 1;
    this.dome.cloudLight.value.copy(mix('#232c40', '#f4f7fa', day).lerp(new THREE.Color('#f5a878'), low * 0.55)).multiplyScalar(1 - cloud * 0.22);
    const grey = mix('#2a3040', '#b9c4ce', day);
    this.dome.top.value.copy(mix('#0a1330', '#3f86d6', day).lerp(grey, cloud * 0.75));
    this.dome.horizon.value.copy(
      mix('#3d4668', '#cfe4f5', day).lerp(new THREE.Color('#f2a36b'), low * 0.65 * (1 - cloud * 0.7)).lerp(grey, cloud * 0.6),
    );

    // After dark the same light stands in for the moon.
    const up = s.altitude > -1;
    this.sun.color.set(up ? '#fff3e0' : '#9db6e8').lerp(new THREE.Color('#ff9d5c'), up ? low * 0.7 : 0);
    this.sun.intensity = up ? 3.4 * THREE.MathUtils.smoothstep(s.altitude, -1, 9) * (1 - cloud * 0.75) + 0.05 : 0.45 * (1 - cloud * 0.6);
    const from = up ? dir.clone() : new THREE.Vector3(0.45, 0.75, 0.35).normalize();
    from.y = Math.max(from.y, 0.06);
    this.sun.position.copy(focus).addScaledVector(from.normalize(), 700);
    this.sun.target.position.copy(focus);
    this.sky.color.copy(this.dome.top.value).lerp(new THREE.Color('#ffffff'), 0.45);
    this.sky.groundColor.set('#8d8a80').multiplyScalar(0.35 + day * 0.65);
    this.sky.intensity = 1.5 - day * 0.75 + day * (0.9 + cloud * 0.7);
    this.night.value = 1 - THREE.MathUtils.smoothstep(s.altitude, -4, 6);

    const seen = THREE.MathUtils.clamp(weather?.visibility ?? 20_000, 150, 20_000);
    const fog = this.scene.fog as THREE.Fog;
    fog.color.copy(this.dome.horizon.value);
    fog.far = Math.min(3200, seen);
    fog.near = fog.far * 0.12;

    this.rain.visible = (weather?.rain ?? 0) > 0;
    this.rain.position.set(this.camera.position.x, 0, this.camera.position.z);
    this.rainFall.value = (performance.now() / 1000) % 1000;
    this.water.roughness = 0.2 + Math.min(0.4, (weather?.wind ?? 8) / 80);

    const seconds = time.getTime() / 1000;
    const busy = bustle(localHour);
    this.move(this.cars, this.carLanes, CARS, CAR_RANGE, focus, seconds, busy, 0.25);
    this.move(this.people, this.walkLanes, COATS, WALKER_RANGE, focus, seconds, busy * ((weather?.rain ?? 0) > 0 ? 0.5 : 1), 0.1);
  }

  private pose = new THREE.Object3D();
  private move(mesh: THREE.InstancedMesh, lanes: Lane[], colors: THREE.Color[], range: number, focus: THREE.Vector3, seconds: number, busy: number, y: number) {
    const max = mesh.instanceMatrix.count;
    const stride = mesh.geometry.getAttribute('stride');
    const coat = mesh.geometry.getAttribute('coat');
    let n = 0;
    for (const l of lanes) {
      if (Math.hypot(l.middle[0] - focus.x, l.middle[1] + focus.z) - l.reach > range) continue;
      for (let i = 0; i < l.count && n < max; i++) {
        const p = poseAt(l, i, seconds, busy);
        if (!p) continue;
        this.pose.position.set(p.east, y, -p.north);
        this.pose.rotation.y = p.angle;
        this.pose.scale.setScalar(Math.max(0.001, p.scale));
        this.pose.updateMatrix();
        const c = colors[Math.floor(hash(l.seed * 3.7 + i) * colors.length)];
        coat.setXYZ(n, c.r, c.g, c.b);
        stride.setX(n, p.along);
        mesh.setMatrixAt(n++, this.pose.matrix);
      }
    }
    mesh.count = n;
    mesh.instanceMatrix.needsUpdate = stride.needsUpdate = coat.needsUpdate = true;
  }

  /** The solid at a point, if any, below the given height. */
  solidAt(east: number, north: number, height: number): Building | null {
    for (const { building: b, box } of this.grid.get(`${Math.floor(east / 30)},${Math.floor(north / 30)}`) ?? []) {
      if (east < box[0] || east > box[2] || north < box[1] || north > box[3]) continue;
      if (height < b.base || height > b.height) continue;
      if (contains(b.rings[0], east, north) && !b.rings.slice(1).some((h) => contains(h, east, north))) return b;
    }
    return null;
  }

  canStand(east: number, north: number): boolean {
    if (Math.hypot(east, north) > this.place.radius - 1) return false;
    return !this.solidAt(east, north, 1) && this.features.land.some((r) => contains(r, east, north));
  }

  private ray = new THREE.Raycaster();
  pick(x: number, y: number): Building | null {
    this.ray.setFromCamera(new THREE.Vector2(x, y), this.camera);
    const hit = this.ray.intersectObject(this.buildingMesh)[0];
    if (!hit) return null;
    return this.faceOwners.find((o) => hit.faceIndex! < o.end)?.building ?? null;
  }
}
