import * as THREE from 'three';
import { circle, toLocal } from '../geo/geometry.ts';
import type { Place, Point } from '../geo/types.ts';
import { hash } from '../sim/movers.ts';
import type { Layer, Moment } from './layer.ts';

const PI = Math.PI;
type Peak = [lat: number, lon: number, height: number];
/** Hills you can see from the city, as the line of their tops. Real positions and heights in metres. */
const RIDGES: { color: string; lights?: number; line: Peak[] }[] = [
  { color: '#6f7a86', line: [[37.93, -121.99, 300], [37.9, -121.95, 700], [37.8816, -121.9142, 1173], [37.86, -121.925, 850], [37.83, -121.94, 450], [37.8, -121.95, 300]] },
  { color: '#6b7152', lights: 0.5, line: [[37.96, -122.32, 90], [37.93, -122.3, 210], [37.905, -122.265, 400], [37.881, -122.235, 535], [37.862, -122.221, 530], [37.835, -122.19, 470], [37.8, -122.16, 400], [37.77, -122.13, 350], [37.73, -122.09, 300], [37.68, -122.05, 260]] },
  { color: '#566247', line: [[37.905, -122.66, 420], [37.924, -122.626, 780], [37.926, -122.612, 760], [37.9235, -122.5965, 784], [37.915, -122.58, 500], [37.905, -122.565, 300], [37.893, -122.54, 210], [37.88, -122.52, 150], [37.875, -122.505, 60]] },
  { color: '#66705a', line: [[37.89, -122.64, 200], [37.93, -122.56, 330], [37.95, -122.5, 210], [37.97, -122.45, 160], [37.98, -122.38, 90], [37.97, -122.3, 120], [37.95, -122.25, 200]] },
  { color: '#6f7352', line: [[37.845, -122.56, 160], [37.853, -122.53, 270], [37.858, -122.51, 260], [37.862, -122.495, 170], [37.865, -122.48, 40]] },
  { color: '#6a704d', line: [[37.905, -122.49, 200], [37.887, -122.47, 190], [37.873, -122.455, 70], [37.868, -122.448, 10]] },
  { color: '#777350', line: [[37.822, -122.545, 90], [37.826, -122.53, 160], [37.833, -122.515, 280], [37.836, -122.499, 245], [37.838, -122.487, 180], [37.8355, -122.479, 60], [37.834, -122.476, 5]] },
  { color: '#58663f', line: [[37.853, -122.45, 5], [37.857, -122.441, 110], [37.8609, -122.4326, 240], [37.864, -122.424, 130], [37.866, -122.416, 5]] },
  { color: '#6e7352', lights: 0.6, line: [[37.69, -122.47, 150], [37.6869, -122.4353, 400], [37.695, -122.41, 220], [37.705, -122.39, 40]] },
  { color: '#5f6c4c', lights: 0.8, line: [[37.72, -122.425, 40], [37.7383, -122.4545, 283], [37.7544, -122.4477, 281], [37.7583, -122.4575, 277], [37.766, -122.462, 150], [37.77, -122.47, 70]] },
  { color: '#5a6743', lights: 0.4, line: [[37.8075, -122.371, 5], [37.809, -122.3675, 85], [37.8105, -122.365, 103], [37.812, -122.3625, 60], [37.8128, -122.361, 5]] },
  { color: '#8d8a80', lights: 0.9, line: [[37.8145, -122.373, 5], [37.816, -122.374, 14], [37.822, -122.374, 16], [37.829, -122.374, 13], [37.8315, -122.373, 5]] },
];
/** The city's own shore, roughly, for the part that hasn't been built. */
const SHORE: [number, number][] = [[37.68, -122.5], [37.735, -122.508], [37.775, -122.514], [37.788, -122.506], [37.7875, -122.49], [37.793, -122.4835], [37.81, -122.4775], [37.8065, -122.462], [37.807, -122.447], [37.8062, -122.432], [37.8085, -122.42], [37.8, -122.41], [37.78, -122.395], [37.77, -122.386], [37.75, -122.381], [37.727, -122.363], [37.708, -122.392], [37.68, -122.388]];
const near = ({ center }: Place) => Math.hypot(center[0] - 37.79, center[1] + 122.4) < 0.2;
export const shoreline = (place: Place): Point[] | null => (near(place) ? SHORE.map(([lat, lon]) => toLocal(place.center, lat, lon)) : null);
/** That land, less the circle that has been built. */
export function cutOut(land: Point[], radius: number): THREE.Shape {
  // The circle can poke out past the shore, so it's a notch in the outline rather than a hole.
  const inside = land.map(([e, n]) => Math.hypot(e, n) < radius);
  const from = land.findIndex((_, i) => inside[(i + 1) % land.length] && !inside[i]);
  if (from < 0) {
    const s = new THREE.Shape(land.map(([e, n]) => new THREE.Vector2(e, n)));
    s.holes.push(new THREE.Path(circle(radius).map(([e, n]) => new THREE.Vector2(e, n))));
    return s;
  }
  const turned = [...land.slice(from + 1), ...land.slice(0, from + 1)];
  const to = turned.findIndex(([e, n]) => Math.hypot(e, n) >= radius);
  const cross = (a: Point, b: Point): Point => {
    let [lo, hi] = [0, 1];
    const at = (t: number): Point => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
    for (let i = 0; i < 24; i++) Math.hypot(...at((lo + hi) / 2)) > radius ? (lo = (lo + hi) / 2) : (hi = (lo + hi) / 2);
    return at(lo);
  };
  const entry = cross(land[from], turned[0]);
  const exit = cross(turned[to], turned[to - 1]);
  const [a0, a1] = [Math.atan2(entry[1], entry[0]), Math.atan2(exit[1], exit[0])];
  // Round the back of the circle, through the land.
  const back = ((a1 - a0) % (PI * 2) + PI * 2) % (PI * 2);
  const arc = Array.from({ length: 97 }, (_, i): Point => [Math.cos(a0 + (back * i) / 96) * radius, Math.sin(a0 + (back * i) / 96) * radius]);
  return new THREE.Shape([...arc, ...turned.slice(to)].map(([e, n]) => new THREE.Vector2(e, n)));
}
/** Flat ground with faint blocks drawn on it, for places nobody has built. */
export function sketch(color: string): THREE.Material {
  const m = new THREE.MeshStandardMaterial({ color, roughness: 1 });
  m.onBeforeCompile = (s) => {
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec2 vMap;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvMap = position.xz;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec2 vMap;').replace(
      '#include <color_fragment>',
      `#include <color_fragment>
      vec2 g = abs(fract(vMap / vec2(125.0, 90.0)) - 0.5) * vec2(125.0, 90.0);
      vec2 w = fwidth(vMap) + 0.01;
      float line = max(smoothstep(6.0 + w.x, 6.0, 62.5 - g.x), smoothstep(6.0 + w.y, 6.0, 45.0 - g.y));
      diffuseColor.rgb *= mix(1.0, 0.82, line * exp(-max(w.x, w.y) / 12.0));`,
    );
  };
  return m;
}
const ORANGE = '#c0492f';

/** The far side of the bay and the hills beyond, softened by the air in between. */
export class Horizon implements Layer {
  object = new THREE.Group();
  private u = { uHaze: { value: new THREE.Color() }, uSee: { value: 30000 }, uDay: { value: 1 } };

  /** With `real`, the hills and bridges are drawn from the city's own data, so only what's past it is left. */
  constructor(place: Place, haze: () => THREE.Color, real = false) {
    this.haze = haze;
    // Only for places around the bay.
    if (!near(place)) return;
    const at = ([lat, lon]: [number, number] | Peak) => toLocal(place.center, lat, lon);
    const add = (triangles: number[], color: string, lights = 0, foot = 0.15) => {
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(triangles, 3));
      const m = new THREE.Mesh(g, this.material(color, lights, foot));
      m.frustumCulled = false;
      m.renderOrder = -50 + this.object.children.length;
      this.object.add(m);
    };
    for (const { line, color, lights } of real ? RIDGES.slice(0, 1) : RIDGES) {
      const tops: [number, number, number][] = [];
      for (let i = 1; i < line.length; i++) {
        const [a, b] = [line[i - 1], line[i]];
        const [p, q] = [at(a), at(b)];
        const steps = 26;
        for (let k = i === 1 ? 0 : 1; k <= steps; k++) {
          const t = k / steps;
          const s = t * t * (3 - 2 * t);
          const rough = Math.sin(t * PI) * (hash(i * 71 + k) - 0.5) * 0.05 + Math.sin(t * PI * 3 + i) * 0.03;
          tops.push([p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t, Math.max(0, (a[2] + (b[2] - a[2]) * s) * (1 + rough))]);
        }
      }
      // Let each end run down to the water.
      tops.forEach((p, i) => (p[2] *= THREE.MathUtils.smoothstep(Math.min(i, tops.length - 1 - i) / 16, 0, 1)));
      const tri: number[] = [];
      for (let i = 1; i < tops.length; i++) {
        const [a, b] = [tops[i - 1], tops[i]];
        tri.push(a[0], 0, -a[1], b[0], 0, -b[1], b[0], b[2], -b[1], a[0], 0, -a[1], b[0], b[2], -b[1], a[0], a[2], -a[1]);
      }
      add(tri, color, lights, 0.75);
    }
    if (real) return;
    const solid = (parts: THREE.BufferGeometry[]) => parts.flatMap((g) => [...(g.index ? g.toNonIndexed() : g).getAttribute('position').array]);
    const beam = (a: THREE.Vector3, b: THREE.Vector3, w: number, h = w) => {
      const g = new THREE.BoxGeometry(w, h, a.distanceTo(b));
      const m = new THREE.Matrix4().lookAt(a, b, new THREE.Vector3(0, 1, 0)).setPosition(a.clone().add(b).multiplyScalar(0.5));
      return g.applyMatrix4(m);
    };
    const v = (p: [number, number], up: number) => new THREE.Vector3(p[0], up, -p[1]);

    // Golden Gate Bridge
    const [south, north] = [at([37.8145, -122.4777]), at([37.8257, -122.4792])];
    const on = (t: number): [number, number] => [south[0] + (north[0] - south[0]) * t, south[1] + (north[1] - south[1]) * t];
    const side: [number, number] = [(north[1] - south[1]) / 1280, -(north[0] - south[0]) / 1280];
    const bridge: THREE.BufferGeometry[] = [beam(v(on(-0.27), 67), v(on(1.27), 67), 27, 7.6)];
    for (const s of [-13.7, 13.7]) {
      const off = (t: number): [number, number] => [on(t)[0] + side[0] * s, on(t)[1] + side[1] * s];
      for (const t of [0, 1]) bridge.push(beam(v(off(t), 0), v([off(t)[0] + 0.01, off(t)[1]], 227), 8, 9));
      const cable = (t: number) => (t < 0 ? 227 + (t / 0.27) * 155 : t > 1 ? 227 - ((t - 1) / 0.27) * 155 : 84 + (2 * t - 1) ** 2 * 143);
      for (let i = 0; i < 44; i++) {
        const [a, b] = [-0.27 + (i / 44) * 1.54, -0.27 + ((i + 1) / 44) * 1.54];
        bridge.push(beam(v(off(a), cable(a)), v(off(b), cable(b)), 1.8));
        bridge.push(beam(v(off(a), 67), v([off(a)[0] + 0.01, off(a)[1]], cable(a)), 0.7));
      }
    }
    for (const t of [0, 1]) for (const y of [92, 128, 162, 194, 222]) bridge.push(beam(v([on(t)[0] + side[0] * 13, on(t)[1] + side[1] * 13], y), v([on(t)[0] - side[0] * 13, on(t)[1] - side[1] * 13], y), 7, 8));
    add(solid(bridge), ORANGE, 2);

    // Alcatraz: the rock, the cellhouse and the lighthouse
    const rock = at([37.8267, -122.423]);
    const spot = (g: THREE.BufferGeometry, x: number, y: number, z: number) => g.translate(0, y, 0).rotateY(0.75).translate(rock[0] + x, 0, -rock[1] + z);
    const island = new THREE.CylinderGeometry(0.62, 1, 1, 26, 3);
    const p = island.getAttribute('position');
    for (let i = 0; i < p.count; i++) {
      const k = 0.88 + hash(Math.round(Math.atan2(p.getZ(i), p.getX(i)) * 9)) * 0.24;
      p.setXYZ(i, p.getX(i) * 245 * k, (p.getY(i) + 0.5) * 33 * k, p.getZ(i) * 95 * k);
    }
    add(solid([spot(island, 0, 0, 0)]), '#6b6a52');
    add(solid([spot(new THREE.BoxGeometry(150, 17, 42), 0, 40, 0), spot(new THREE.BoxGeometry(60, 12, 20), -95, 30, 60), spot(new THREE.BoxGeometry(70, 15, 18), 90, 24, -70), spot(new THREE.CylinderGeometry(1.6, 2.6, 26, 10), 86, 52, -52), spot(new THREE.CylinderGeometry(3, 3, 29, 10), -120, 40, 78)]), '#c9c2b1', 0.7);

    // Sutro Tower
    const s = at([37.7552, -122.4528]);
    const legs = [0, 1, 2].map((i) => (i / 3) * PI * 2 + 0.4);
    const leg = (a: number, r: number, y: number) => new THREE.Vector3(s[0] + Math.cos(a) * r, y, -s[1] + Math.sin(a) * r);
    const wide = (y: number) => (y < 440 ? 23 - ((y - 254) / 186) * 14 : 9 + ((y - 440) / 60) * 6);
    const tower: THREE.BufferGeometry[] = [];
    for (const a of legs) {
      for (const [y0, y1] of [[254, 350], [350, 440], [440, 500], [500, 552]]) tower.push(beam(leg(a, wide(Math.min(500, y0)), y0), leg(a, wide(Math.min(500, y1)), y1), y1 > 500 ? 2 : 5));
      for (const y of [320, 380, 440, 500]) tower.push(beam(leg(a, wide(y), y), leg(a + (PI * 2) / 3, wide(y), y), 4));
    }
    add(solid(tower), '#a9564a', 1);
  }
  private haze: () => THREE.Color;

  private material(color: string, lights: number, foot: number): THREE.ShaderMaterial {
    return new THREE.ShaderMaterial({
      side: THREE.DoubleSide,
      // They go down first, in order, and write their depth so stars stay behind them.
      depthFunc: THREE.AlwaysDepth,
      uniforms: { ...this.u, uColor: { value: new THREE.Color(color) }, uLights: { value: lights }, uFoot: { value: foot } },
      vertexShader: `varying vec3 vAt; varying float vFar;
        void main() {
          vAt = position; vFar = distance(position, cameraPosition);
          gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.0);
          // Kept just inside the far edge of the view, however distant it really is.
          gl_Position.z = gl_Position.w * 0.99994;
        }`,
      fragmentShader: `uniform vec3 uColor, uHaze; uniform float uSee, uDay, uLights, uFoot; varying vec3 vAt; varying float vFar;
        float h(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
        void main() {
          float lit = 0.62 + 0.38 * smoothstep(0.0, 300.0, vAt.y) + (h(floor(vAt.xy / vec2(90.0, 25.0))) - 0.5) * 0.07;
          vec3 c = uColor * lit * mix(0.03, 1.0, uDay);
          float air = 1.0 - exp(-vFar * 1.7 / uSee);
          c = mix(c, uHaze, clamp(air + uFoot * exp(-max(vAt.y, 0.0) / 45.0), 0.0, 1.0));
          if (uLights > 0.0) {
            vec2 cell = vec2(vAt.x + vAt.z * 0.7, vAt.y) / (vFar * 0.0042);
            vec2 f = fract(cell) - 0.5;
            float on = step(1.0 - 0.3 * min(uLights, 1.0), h(floor(cell))) * smoothstep(0.24, 0.05, length(f)) * (uLights > 1.5 ? 1.0 : exp(-vAt.y / 130.0));
            c += (uLights > 1.5 ? vec3(1.0, 0.45, 0.2) * 0.35 : vec3(0.0)) * (1.0 - uDay) * (1.0 - air);
            c += vec3(1.0, 0.76, 0.45) * on * (1.0 - uDay) * (1.0 - air * 0.8);
          }
          gl_FragColor = vec4(c, 1.0);
        }`,
    });
  }

  update({ weather, night, camera }: Moment) {
    this.u.uHaze.value.copy(this.haze());
    this.u.uSee.value = Math.min(45_000, Math.max(300, weather?.visibility ?? 30_000));
    this.u.uDay.value = 1 - night;
    // From the pavement the far shore would only ever peek between buildings, but it's cheap enough to keep.
    this.object.visible = camera.position.y > -50 && this.u.uSee.value > 1500;
  }
}
