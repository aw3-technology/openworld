import * as THREE from 'three';
import { hash } from '../sim/movers.ts';
import type { Layer } from './layer.ts';

const VERT = `attribute float seed; uniform float t, heat; uniform vec3 from; uniform float kind; varying float vLife; varying float vSeed; varying float vKind;
void main() {
  float smoke = step(0.62, seed); vKind = kind > 0.5 ? 2.0 : smoke; vSeed = seed;
  float speed = kind > 0.5 ? 1.4 : mix(1.1, 0.24, smoke);
  float life = fract(t * speed * (0.8 + fract(seed * 7.3) * 0.4) + seed * 13.0); vLife = life;
  float a = seed * 91.0; float r = sqrt(fract(seed * 37.0));
  vec3 p; float size;
  if (kind > 0.5) {
    // Water: an arc from the nozzle to the base of the fire.
    p = mix(from, vec3(0.0, 0.6, 0.0), life) + vec3(0.0, sin(life * 3.14159) * (1.0 + length(from) * 0.13), 0.0);
    p += vec3(sin(a), cos(a * 1.7), cos(a)) * 0.35 * life * r; size = 0.16 + life * 0.3;
  } else if (smoke > 0.5) {
    p = vec3(cos(a) * r * (0.7 + life * 3.2) + life * life * 5.0, 1.5 + life * 15.0, sin(a) * r * (0.7 + life * 3.0)); size = (1.0 + life * 5.5);
  } else {
    p = vec3(cos(a) * r * 1.2 * (1.0 - life * 0.75) + sin(t * 5.0 + a) * 0.12, life * (1.6 + fract(seed * 17.0) * 2.6) * heat, sin(a) * r * 1.2 * (1.0 - life * 0.75)); size = (0.95 - life * 0.55) * (0.5 + heat * 0.5);
  }
  vec4 mv = modelViewMatrix * vec4(p, 1.0); gl_Position = projectionMatrix * mv; gl_PointSize = size * 760.0 / -mv.z;
}`;
const FRAG = `uniform float heat; varying float vLife, vSeed, vKind;
void main() {
  vec2 q = gl_PointCoord - 0.5; float d = length(q); float soft = smoothstep(0.5, 0.08, d);
  if (vKind > 1.5) { gl_FragColor = vec4(vec3(0.75, 0.87, 0.95), soft * 0.34); return; }
  if (vKind > 0.5) { gl_FragColor = vec4(vec3(mix(0.05, 0.3, vLife)), soft * 0.36 * smoothstep(0.0, 0.12, vLife) * (1.0 - vLife) * (0.3 + heat * 0.7)); return; }
  vec3 c = mix(vec3(3.2, 1.9, 0.55), vec3(2.2, 0.35, 0.03), smoothstep(0.0, 0.75, vLife));
  gl_FragColor = vec4(c, soft * (1.0 - vLife) * 0.75 * heat);
}`;

/** One fire, its smoke, and the water you put on it. */
export class Blaze implements Layer {
  object = new THREE.Group();
  private uniforms = { t: { value: 0 }, heat: { value: 0 }, from: { value: new THREE.Vector3() } };
  private water: THREE.Points;
  private floor: (e: number, n: number) => number;

  constructor(floor: (e: number, n: number) => number) {
    this.floor = floor;
    const cloud = (count: number, kind: number) => {
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(count * 3), 3));
      g.setAttribute('seed', new THREE.Float32BufferAttribute(Array.from({ length: count }, (_, i) => hash(i * 1.7 + kind)), 1));
      const p = new THREE.Points(g, new THREE.ShaderMaterial({ vertexShader: VERT, fragmentShader: FRAG, uniforms: { ...this.uniforms, kind: { value: kind } }, transparent: true, depthWrite: false }));
      p.frustumCulled = false;
      return p;
    };
    this.water = cloud(260, 1);
    this.object.add(cloud(420, 0), this.water);
    this.object.visible = false;
  }
  /** `heat` runs from 1 down to 0 as it goes out. `from` is where the hose is, if it's on. */
  show(at: [number, number] | null, heat = 1, from: THREE.Vector3 | null = null) {
    this.object.visible = !!at && heat > 0.02;
    if (!at) return;
    this.object.position.set(at[0], this.floor(...at), -at[1]);
    this.uniforms.heat.value = heat;
    this.water.visible = !!from;
    if (from) this.uniforms.from.value.copy(from).sub(this.object.position);
  }
  update() {
    this.uniforms.t.value = (performance.now() / 1000) % 900;
  }
}
