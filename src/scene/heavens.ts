import * as THREE from 'three';
import { CONSTELLATIONS, direction, siderealTime, STARS } from '../sim/heavens.ts';
import { hash } from '../sim/movers.ts';

const FAR = 3900;
const HOUR = Math.PI / 12;
const DEG = Math.PI / 180;
/** Fixed to the stars: the pole is y, and the start of right ascension is x. */
const onSphere = ([ra, dec]: number[]) => new THREE.Vector3(Math.cos(dec * DEG) * Math.cos(ra * HOUR), Math.sin(dec * DEG), -Math.cos(dec * DEG) * Math.sin(ra * HOUR)).multiplyScalar(FAR);

/** The night sky. The bright stars are the real ones; the faint ones between them are filled in. */
export class Heavens {
  object = new THREE.Group();
  /** Lines and names of the constellations. */
  figures = new THREE.Group();
  private seen = { value: 0 };
  private labels: THREE.SpriteMaterial[] = [];
  private lines: THREE.LineBasicMaterial;

  constructor() {
    const spots: number[] = [];
    const bright: number[] = [];
    for (const s of STARS) {
      spots.push(...onSphere(s).toArray());
      bright.push(s[2]);
    }
    for (let i = 0; i < 2600; i++) {
      // Thicker along the Milky Way.
      const band = hash(i + 0.5) < 0.45;
      const [a, z] = [hash(i) * Math.PI * 2, band ? (hash(i + 0.2) + hash(i + 0.4) + hash(i + 0.6) - 1.5) * 0.28 : hash(i + 0.2) * 2 - 1];
      const r = Math.sqrt(1 - z * z);
      const v = new THREE.Vector3(r * Math.cos(a), z, r * Math.sin(a));
      if (band) v.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), onSphere([12.857, 27.13]).normalize()));
      spots.push(...v.multiplyScalar(FAR).toArray());
      bright.push(3.9 + hash(i + 0.8) * 2);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(spots, 3));
    g.setAttribute('magnitude', new THREE.Float32BufferAttribute(bright, 1));
    const stars = new THREE.Points(g, new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: { seen: this.seen },
      vertexShader: `attribute float magnitude; varying float vShine; uniform float seen;
        void main() {
          vec4 w = modelMatrix * vec4(position, 1.0);
          float up = normalize(w.xyz - cameraPosition).y;
          vShine = seen * smoothstep(0.0, 0.22, up) * clamp(1.15 - magnitude * 0.17, 0.12, 1.4);
          gl_Position = projectionMatrix * viewMatrix * w;
          gl_PointSize = clamp(5.6 - magnitude * 0.85, 1.5, 7.0);
        }`,
      fragmentShader: `varying float vShine; void main() { float d = length(gl_PointCoord - 0.5) * 2.0; gl_FragColor = vec4(vec3(0.93, 0.96, 1.0) * vShine * smoothstep(1.0, 0.1, d), 1.0); }`,
    }));
    const pos = CONSTELLATIONS.flatMap((c) => c.lines.flatMap(([a, b]) => {
      // Stop short of each star, so the line points at it without covering it.
      const [p, q] = [onSphere(a), onSphere(b)];
      const gap = Math.min(0.3, 55 / p.distanceTo(q));
      return [...p.clone().lerp(q, gap).toArray(), ...q.clone().lerp(p, gap).toArray()];
    }));
    this.lines = new THREE.LineBasicMaterial({ color: '#8fb6ff', transparent: true, depthWrite: false, fog: false });
    this.figures.add(new THREE.LineSegments(new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)), this.lines));
    for (const c of CONSTELLATIONS) {
      const canvas = document.createElement('canvas');
      canvas.width = 512;
      canvas.height = 64;
      const x = canvas.getContext('2d')!;
      x.font = '600 38px "Gabarito Variable", sans-serif';
      x.textAlign = 'center';
      x.fillStyle = '#c6d9ff';
      x.fillText(c.name, 256, 44);
      const map = new THREE.CanvasTexture(canvas);
      map.colorSpace = THREE.SRGBColorSpace;
      const m = new THREE.SpriteMaterial({ map, transparent: true, depthWrite: false, fog: false });
      const s = new THREE.Sprite(m);
      const middle = c.lines.flat().reduce((sum, star) => sum.add(onSphere(star)), new THREE.Vector3()).normalize();
      s.position.copy(middle.multiplyScalar(FAR * 0.98));
      s.scale.set(760, 95, 1);
      this.labels.push(m);
      this.figures.add(s);
    }
    this.figures.visible = false;
    this.object.add(stars, this.figures);
    this.object.matrixAutoUpdate = false;
    this.object.traverse((o) => (o.frustumCulled = false));
  }

  update(lat: number, lon: number, time: Date, seen: number, camera: THREE.Vector3) {
    this.object.visible = seen > 0.01;
    if (!this.object.visible) return;
    this.seen.value = seen;
    this.lines.opacity = seen * 0.55;
    for (const l of this.labels) l.opacity = seen * 0.8;
    const turn = siderealTime(lon, time);
    const axis = (ra: number, dec: number) => new THREE.Vector3(...direction(ra, dec, lat, turn));
    this.object.matrix.makeBasis(axis(0, 0), axis(0, Math.PI / 2), axis(-Math.PI / 2, 0)).setPosition(camera);
    this.object.matrixWorldNeedsUpdate = true;
  }
}
