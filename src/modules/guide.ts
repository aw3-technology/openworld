import * as THREE from 'three';
import type { Point } from '../geo/types.ts';
import { moverMaterial } from '../scene/shapes.ts';
import { FIGURES, figureGeometry } from './figures.ts';
import type { Layer, Moment, Site } from './layer.ts';

const ARROWS = 60;
const GAP = 9;

/** Shows where to go: arrows along the street, and a beam of light over the spot. */
export class Guide implements Layer {
  object = new THREE.Group();
  private clock = { value: 0 };
  private beam: THREE.Mesh;
  private ring: THREE.Mesh;
  private person: THREE.Mesh;
  private arrows: THREE.InstancedMesh;
  private site: Site;
  private target: Point | null = null;

  constructor(site: Site) {
    this.site = site;
    const material = (fragment: string) =>
      new THREE.ShaderMaterial({
        transparent: true, depthWrite: false, side: THREE.DoubleSide, uniforms: { clock: this.clock },
        vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
        fragmentShader: `uniform float clock; varying vec2 vUv; void main() { ${fragment} }`,
      });
    this.beam = new THREE.Mesh(
      new THREE.CylinderGeometry(3.4, 3.4, 90, 36, 1, true).translate(0, 45, 0),
      material('float rise = 0.75 + 0.25 * sin(vUv.y * 60.0 - clock * 3.0); gl_FragColor = vec4(1.0, 0.72, 0.12, pow(1.0 - vUv.y, 2.6) * 0.62 * rise);'),
    );
    this.ring = new THREE.Mesh(
      new THREE.PlaneGeometry(12, 12).rotateX(-Math.PI / 2),
      material('float d = length(vUv - 0.5) * 2.0; float w = fract(clock * 0.5); float a = smoothstep(0.05, 0.0, abs(d - 0.56)) + smoothstep(0.08, 0.0, abs(d - 0.56 - w * 0.4)) * (1.0 - w) * 0.6; gl_FragColor = vec4(1.0, 0.75, 0.15, a);'),
    );
    this.person = new THREE.Mesh(figureGeometry(FIGURES[1], 0.021), moverMaterial(site.night, '#c2423a', { value: 0 }));
    this.person.castShadow = true;
    const chevron = new THREE.Shape([[-0.9, -1], [0.1, -1], [1.1, 0], [0.1, 1], [-0.9, 1], [0.1, 0]].map(([x, y]) => new THREE.Vector2(x, y)));
    this.arrows = new THREE.InstancedMesh(
      new THREE.ShapeGeometry(chevron).rotateX(-Math.PI / 2),
      new THREE.MeshBasicMaterial({ color: '#ffb81c', transparent: true, opacity: 0.85, depthWrite: false }), ARROWS,
    );
    this.arrows.frustumCulled = false;
    this.object.add(this.beam, this.ring, this.person, this.arrows);
    this.show(null);
  }

  show(target: Point | null, who = false) {
    this.target = target;
    this.object.visible = target !== null;
    this.person.visible = who;
    if (!target) return;
    const y = this.site.floor(...target);
    for (const m of [this.beam, this.ring, this.person]) m.position.set(target[0], y, -target[1]);
    this.ring.position.y += 0.35;
  }

  /** Lays arrows along a line, starting from its beginning. */
  along(line: Point[]) {
    const o = new THREE.Object3D();
    let n = 0;
    let next = GAP;
    let run = 0;
    for (let i = 1; i < line.length && n < ARROWS; i++) {
      const [a, b] = [line[i - 1], line[i]];
      const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
      const [de, dn] = [(b[0] - a[0]) / (len || 1), (b[1] - a[1]) / (len || 1)];
      for (; next <= run + len && n < ARROWS; next += GAP) {
        const t = next - run;
        const [e, m] = [a[0] + de * t, a[1] + dn * t];
        const rise = this.site.floor(e + de, m + dn) - this.site.floor(e - de, m - dn);
        o.position.set(e, this.site.floor(e, m) + 0.34, -m);
        o.rotation.set(0, Math.atan2(dn, de), Math.atan2(rise, 2), 'YXZ');
        o.updateMatrix();
        this.arrows.setMatrixAt(n++, o.matrix);
      }
      run += len;
    }
    this.arrows.count = n;
    this.arrows.instanceMatrix.needsUpdate = true;
  }

  update({ focus }: Moment) {
    if (!this.target) return;
    this.clock.value = (performance.now() / 1000) % 1000;
    if (this.person.visible) this.person.rotation.y = Math.atan2(-(focus.z + this.target[1]), focus.x - this.target[0]);
  }
}
