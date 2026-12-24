import * as THREE from 'three';
import { billows } from '../scene/noise.ts';
import type { Layer, Moment } from './layer.ts';

/** Low fog that drifts in with the wind and leaves the hills and towers standing clear of it. */
export class Fogbank implements Layer {
  object = new THREE.Group();
  private u = { uNoise: { value: billows() }, uDrift: { value: new THREE.Vector2() }, uThick: { value: 0 }, uColour: { value: new THREE.Color() } };
  private colour: () => THREE.Color;
  private want = 0;

  constructor(radius: number, colour: () => THREE.Color, layers: number) {
    this.colour = colour;
    const shape = new THREE.CircleGeometry(radius * 1.9, 48).rotateX(-Math.PI / 2);
    for (let i = 0; i < layers; i++) {
      const height = i / (layers - 1);
      const m = new THREE.ShaderMaterial({
        transparent: true, depthWrite: false, side: THREE.DoubleSide,
        uniforms: { ...this.u, uHeight: { value: height }, uSeed: { value: i * 0.017 }, uEach: { value: 2.6 / layers }, uFar: { value: radius * 1.9 } },
        vertexShader: 'varying vec3 vP; void main() { vP = (modelMatrix * vec4(position, 1.0)).xyz; gl_Position = projectionMatrix * viewMatrix * vec4(vP, 1.0); }',
        fragmentShader: `
          uniform sampler2D uNoise; uniform vec2 uDrift; uniform float uThick, uHeight, uSeed, uEach, uFar; uniform vec3 uColour; varying vec3 vP;
          void main() {
            vec2 p = vP.xz / 2300.0 + uSeed + uDrift;
            float n = texture2D(uNoise, p).r * 0.62 + texture2D(uNoise, p * 3.1 - uDrift * 0.7).r * 0.27 + texture2D(uNoise, p * 9.0 + uDrift * 1.6).r * 0.11;
            // Thickest out west and low down, with a torn top.
            float west = smoothstep(1500.0, -2200.0, vP.x) * 0.16;
            float a = smoothstep(0.50 + uHeight * 0.26 - west, 0.78 + uHeight * 0.2 - west, n);
            float d = distance(vP, cameraPosition);
            // Fade up close, and when a sheet is seen edge-on, so no sheet ever shows as a line.
            a *= smoothstep(4.0, 130.0, d) * smoothstep(0.0, 0.07, abs(cameraPosition.y - vP.y) / d);
            a *= 1.0 - smoothstep(uFar * 0.6, uFar, length(vP.xz));
            gl_FragColor = vec4(uColour * (0.8 + 0.32 * uHeight + 0.16 * (n - 0.5)), clamp(a * uEach * uThick, 0.0, 0.9));
            #include <tonemapping_fragment>
            #include <colorspace_fragment>
          }`,
      });
      const sheet = new THREE.Mesh(shape, m);
      sheet.position.y = 26 + height * 92;
      sheet.renderOrder = 5 + i;
      this.object.add(sheet);
    }
  }

  update({ weather, seconds, camera }: Moment) {
    const fog = weather?.summary === 'fog' ? 1 : (weather?.visibility ?? 20_000) < 3000 ? 0.6 : 0;
    this.want += (fog - this.want) * 0.03;
    this.object.visible = this.want > 0.01;
    if (!this.object.visible) return;
    this.u.uThick.value = this.want;
    const from = ((weather?.windFrom ?? 270) * Math.PI) / 180;
    const far = ((seconds * (weather?.wind ?? 12)) / 3.6 / 2300) % 1000;
    this.u.uDrift.value.set(Math.sin(from) * far, -Math.cos(from) * far);
    this.u.uColour.value.copy(this.colour()).multiplyScalar(1.12);
    // Draw the far sheets first, whichever side the camera is on.
    this.object.children.forEach((s) => (s.renderOrder = 5 + (s.position.y < camera.position.y ? s.position.y : 400 - s.position.y)));
  }
}
