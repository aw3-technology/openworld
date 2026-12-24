import * as THREE from 'three';
import { billows } from './noise.ts';

export interface CloudState {
  /** Closes clouds over the whole screen, 0 to 1. */
  cover: number;
  /** Rests a bank of cloud along the bottom, 0 to 1. */
  bank: number;
  /** Moves the viewer through them. */
  push: number;
  /** 1 by day, 0 by night. */
  light: number;
  seconds: number;
}

/** Clouds drawn over the finished picture. */
export class Clouds {
  private scene = new THREE.Scene();
  private camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  private u = {
    noise: { value: billows() }, aspect: { value: 1 },
    cover: { value: 0 }, bank: { value: 0 }, push: { value: 0 }, light: { value: 1 }, seconds: { value: 0 },
  };

  constructor() {
    const material = new THREE.ShaderMaterial({
      uniforms: this.u,
      transparent: true,
      depthTest: false,
      depthWrite: false,
      toneMapped: false,
      vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }',
      fragmentShader: `
        uniform sampler2D noise; uniform float cover, bank, push, light, seconds, aspect;
        varying vec2 vUv;
        float puff(vec2 p) {
          return texture2D(noise, p).r * 0.62 + texture2D(noise, p * 2.3 + 0.37).r * 0.26 + texture2D(noise, p * 5.1 + 0.71).r * 0.12;
        }
        vec4 layer(float scale, float drift, float height, float thick) {
          vec2 p = (vUv - 0.5) * vec2(max(aspect, 0.7), 1.0) * scale / (1.0 + push * 1.8) + vec2(seconds * drift, scale);
          float d = puff(p);
          float shade = d - puff(p + vec2(-0.012, 0.03) * scale * 2.0);
          float floorLine = height + (d - 0.5) * 0.55;
          float a = max(bank * smoothstep(floorLine + 0.05, floorLine - 0.05, vUv.y), smoothstep(1.0 - thick, 1.12 - thick, d));
          float up = smoothstep(-0.10, 0.07, shade);
          vec3 warm = mix(vec3(0.70, 0.71, 0.90), vec3(1.0, 0.95, 0.90), up);
          vec3 sunny = mix(vec3(0.93, 0.68, 0.70), vec3(1.0, 0.93, 0.84), up);
          vec3 c = mix(warm, sunny, smoothstep(0.35, 1.05, vUv.x) * 0.85);
          c = mix(c, mix(vec3(0.74, 0.83, 0.95), vec3(0.985, 0.992, 1.0), up), max(cover, 1.0 - bank));
          return vec4(c, a);
        }
        void main() {
          vec4 back = layer(0.42, 0.0015, 0.20, cover * 0.95);
          vec4 front = layer(0.27, 0.0028, 0.09, cover * 1.0);
          back.rgb *= vec3(0.93, 0.96, 1.0);
          float a = front.a + back.a * (1.0 - front.a);
          vec3 c = mix(back.rgb, front.rgb, front.a);
          float solid = smoothstep(0.8, 1.0, cover);
          gl_FragColor = vec4(c * mix(vec3(0.20, 0.25, 0.38), vec3(1.0), light), max(a, solid));
        }`,
    });
    this.scene.add(new THREE.Mesh(new THREE.PlaneGeometry(2, 2), material));
  }

  render(renderer: THREE.WebGLRenderer, s: CloudState) {
    if (s.cover <= 0.001 && s.bank <= 0.001) return;
    for (const k of ['cover', 'bank', 'push', 'light', 'seconds'] as const) this.u[k].value = s[k];
    const size = renderer.getSize(new THREE.Vector2());
    this.u.aspect.value = size.x / size.y;
    renderer.render(this.scene, this.camera);
  }
}
