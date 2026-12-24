import * as THREE from 'three';
import { toLocal } from '../geo/geometry.ts';
import type { Place } from '../geo/types.ts';
import { merge, paint } from '../scene/shapes.ts';
import type { Layer, Moment, Site } from './layer.ts';

type Spot = [east: number, north: number];

/** Things tall enough to see from every district, drawn in all of them. */
const MASTS: Record<string, { at: [number, number]; foot: number; make: () => Made }[]> = {
  'San Francisco': [{ at: [37.7552, -122.4528], foot: 254, make: sutro }],
};
interface Made {
  parts: THREE.BufferGeometry[];
  /** Red lights that warn aircraft: position, and whether it blinks. */
  beacons: { at: [number, number, number]; blinks: boolean }[];
}

const strut = (a: THREE.Vector3, b: THREE.Vector3, r: number, color: string, sides = 6) => {
  const d = b.clone().sub(a);
  const g = new THREE.CylinderGeometry(r, r, d.length(), sides);
  g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize()));
  return paint(g.translate((a.x + b.x) / 2, (a.y + b.y) / 2, (a.z + b.z) / 2), color);
};

/** Sutro Tower: three legs that lean in to a waist and out again, painted in bands so pilots see it. */
function sutro(): Made {
  const legs: [height: number, at: Spot][][] = [
    [[0, [-31, 5]], [169, [-16, 5]], [232, [-23, 5]]],
    [[0, [8.5, -19]], [169, [0, -5]], [232, [4, -11]]],
    [[0, [8.5, 28]], [169, [0, 14]], [232, [4, 20]]],
  ];
  const at = (leg: number, h: number): THREE.Vector3 => {
    const l = legs[leg];
    const i = h > l[1][0] ? 1 : 0;
    const t = (h - l[i][0]) / (l[i + 1][0] - l[i][0]);
    const [p, q] = [l[i][1], l[i + 1][1]];
    return new THREE.Vector3(p[0] + (q[0] - p[0]) * t, h, -(p[1] + (q[1] - p[1]) * t));
  };
  const parts: THREE.BufferGeometry[] = [];
  const beacons: Made['beacons'] = [];
  const band = (k: number) => (k % 2 ? '#e9e6e0' : '#c2492f');
  const levels = [0, 26, 52, 78, 104, 130, 156, 182, 208, 232];
  for (let leg = 0; leg < 3; leg++) {
    for (let k = 1; k < levels.length; k++) parts.push(strut(at(leg, levels[k - 1]), at(leg, levels[k]), 1.55, band(k), 10));
    const other = (leg + 1) % 3;
    levels.forEach((h, k) => {
      if (!k) return;
      // Deep trusses go round at three levels and slim ties at the rest.
      const deep = h === 52 || h === 156 || h === 232 ? 5 : 1.8;
      const [a, b] = [at(leg, h), at(other, h)];
      const down = new THREE.Vector3(0, -deep, 0);
      const color = band(k);
      parts.push(strut(a, b, 0.5, color), strut(a.clone().add(down), b.clone().add(down), 0.5, color));
      const bays = Math.round(a.distanceTo(b) / 5);
      for (let i = 0; i < bays; i++) {
        const [p, q] = [a.clone().lerp(b, i / bays), a.clone().lerp(b, (i + 1) / bays)];
        parts.push(i % 2 ? strut(p.add(down), q, 0.2, color, 4) : strut(p, q.add(down), 0.2, color, 4));
      }
      if (k > 1) {
        const [c, d] = [at(leg, levels[k - 1]), at(other, levels[k - 1])];
        parts.push(strut(c, b, 0.16, '#a9a49c', 4), strut(d, a, 0.16, '#a9a49c', 4));
      }
    });
    // The aerials, wrapped in white and red.
    const top = at(leg, 232);
    let y = 232;
    for (const [high, r, color] of [[20, 1.35, '#e9e6e0'], [16, 1.1, '#c2492f'], [16, 0.75, '#e9e6e0'], [14, 0.32, '#c2492f']] as const) {
      parts.push(paint(new THREE.CylinderGeometry(r, r, high, 10).translate(top.x, y + high / 2, top.z), color));
      y += high;
    }
    beacons.push({ at: [top.x, 299, top.z], blinks: true }, { at: at(leg, 169).toArray(), blinks: false }, { at: at(leg, 104).toArray(), blinks: false }, { at: at(leg, 232).toArray(), blinks: false });
  }
  return { parts, beacons };
}

export class Masts implements Layer {
  object = new THREE.Group();
  private blinking: THREE.Points[] = [];

  constructor(place: Place, site: Site) {
    for (const { at, foot, make } of MASTS[place.city ?? ''] ?? []) {
      const [e, n] = toLocal(place.center, ...at);
      const { parts, beacons } = make();
      const m = new THREE.Mesh(merge(parts), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.6, metalness: 0.15 }));
      m.castShadow = true;
      const group = new THREE.Group();
      group.add(m);
      for (const blinks of [true, false]) {
        const some = beacons.filter((b) => b.blinks === blinks);
        // Always at least a few pixels wide, because that's how they look from across the city.
        const material = new THREE.ShaderMaterial({
          transparent: true,
          depthWrite: false,
          blending: THREE.AdditiveBlending,
          uniforms: { on: { value: 0 } },
          vertexShader: 'void main() { vec4 p = modelViewMatrix * vec4(position, 1.0); gl_Position = projectionMatrix * p; gl_PointSize = clamp(2600.0 / -p.z, 5.0, 26.0); }',
          fragmentShader: 'uniform float on; void main() { float d = length(gl_PointCoord - 0.5) * 2.0; gl_FragColor = vec4(vec3(1.0, 0.1, 0.05) * 2.2, on * pow(max(0.0, 1.0 - d), 1.8)); }',
        });
        const points = new THREE.Points(new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(some.flatMap((b) => b.at), 3)), material);
        points.userData.blinks = blinks;
        this.blinking.push(points);
        group.add(points);
      }
      // Its feet stay on the ground where the ground has been built, and at their real height elsewhere.
      group.position.set(e, Math.hypot(e, n) < place.radius ? site.ground(e, n) : foot, -n);
      this.object.add(group);
    }
  }

  update(now: Moment) {
    const beat = now.seconds % 2 < 1 ? 1 : 0.08;
    for (const p of this.blinking) (p.material as THREE.ShaderMaterial).uniforms.on.value = (0.12 + now.night * 0.88) * (p.userData.blinks ? beat : 1);
  }
}
