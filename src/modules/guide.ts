import * as THREE from 'three';
import type { Point } from '../geo/types.ts';
import { merge, moverMaterial } from '../scene/shapes.ts';
import { pointAt } from '../play/directions.ts';
import { FIGURES, figureGeometry } from './figures.ts';
import type { Layer, Moment, Site } from './layer.ts';

const ARROWS = 80;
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

  private sign: THREE.Mesh;
  private under: (e: number, n: number, height: number) => number;

  constructor(site: Site, under: (e: number, n: number, height: number) => number) {
    this.site = site;
    this.under = under;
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
    this.person = new THREE.Mesh(figureGeometry(FIGURES[1], 0.021), moverMaterial(site.night, '#c2423a', { value: 0 }, { value: 0 }));
    this.person.castShadow = true;
    const chevron = new THREE.Shape([[-0.9, -1], [0.1, -1], [1.1, 0], [0.1, 1], [-0.9, 1], [0.1, 0]].map(([x, y]) => new THREE.Vector2(x, y)));
    this.arrows = new THREE.InstancedMesh(
      new THREE.ShapeGeometry(chevron).rotateX(-Math.PI / 2),
      new THREE.MeshBasicMaterial({ color: '#ffb81c', transparent: true, opacity: 0.85, depthWrite: false }), ARROWS,
    );
    this.arrows.frustumCulled = false;
    // Three big chevrons, seen from both sides and through the haze.
    const turn = merge([-2.2, 0, 2.2].map((x) => new THREE.ShapeGeometry(chevron).scale(1.25, 1.25, 1).translate(x, 0, 0)));
    this.sign = new THREE.Mesh(turn, new THREE.MeshBasicMaterial({ color: '#ffb81c', side: THREE.DoubleSide, transparent: true, opacity: 0.94, fog: false }));
    this.sign.visible = false;
    this.object.add(this.beam, this.ring, this.person, this.arrows, this.sign);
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

  /**
   * Lays arrows along a line, from `from` metres along it. `sides` keeps them in your lane,
   * and `height` is how high up you are, so they stay on a bridge if that's where the road goes.
   */
  along(line: Point[], sums: number[], from = 0, sides: (at: number) => number = () => 0, gap = GAP, height = -Infinity) {
    const o = new THREE.Object3D();
    const total = sums.at(-1) ?? 0;
    let n = 0;
    // Arrows stay put on the ground as you pass them.
    for (let at = Math.ceil((from + gap * 0.7) / gap) * gap; at < total - 2 && n < ARROWS; at += gap) {
      const [p, q] = [pointAt(line, sums, at - 2.5), pointAt(line, sums, at + 2.5)];
      const long = Math.hypot(q[0] - p[0], q[1] - p[1]);
      if (long < 0.5) continue;
      const [de, dn] = [(q[0] - p[0]) / long, (q[1] - p[1]) / long];
      const side = sides(at);
      const [e, m] = [(p[0] + q[0]) / 2 + dn * side, (p[1] + q[1]) / 2 - de * side];
      const top = (a: number, b: number) => {
        const deck = this.under(a, b, height + 1);
        return deck > this.site.ground(a, b) + 0.5 ? deck : this.site.floor(a, b);
      };
      const here = top(e, m);
      height = here;
      o.position.set(e, here + 0.34, -m);
      o.rotation.set(0, Math.atan2(dn, de), Math.atan2(top(e + de, m + dn) - top(e - de, m - dn), 2), 'YXZ');
      o.scale.setScalar(gap > GAP ? 1.35 : 1);
      o.updateMatrix();
      this.arrows.setMatrixAt(n++, o.matrix);
    }
    this.arrows.count = n;
    this.arrows.instanceMatrix.needsUpdate = true;
  }
  /** Stands a sign over the next turn. `heading` is the way you'll be coming from it, and `angle` how far to turn. */
  corner(at: Point | null, heading = 0, angle = 0, height = -Infinity) {
    this.sign.visible = at !== null;
    if (!at) return;
    const [e, n] = [at[0] + Math.sin(heading) * 7, at[1] + Math.cos(heading) * 7];
    this.sign.position.set(e, this.under(e, n, height + 1) + 5.4, -n);
    this.sign.rotation.set(0, -heading, 0);
    this.sign.scale.set(Math.sign(angle) || 1, 1, 1);
  }

  update({ focus }: Moment) {
    if (!this.target) return;
    this.clock.value = (performance.now() / 1000) % 1000;
    if (this.person.visible) this.person.rotation.y = Math.atan2(-(focus.z + this.target[1]), focus.x - this.target[0]);
  }
}
