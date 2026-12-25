import * as THREE from 'three';
import { feature } from 'topojson-client';
import type { GeometryCollection, Topology } from 'topojson-specification';
import type { Place } from '../geo/types.ts';
import { subsolarPoint } from '../sim/sun.ts';

const RAD = Math.PI / 180;

export function onSphere(lat: number, lon: number, r = 1): THREE.Vector3 {
  return new THREE.Vector3(
    Math.cos(lat * RAD) * Math.sin(lon * RAD) * r,
    Math.sin(lat * RAD) * r,
    Math.cos(lat * RAD) * Math.cos(lon * RAD) * r,
  );
}

async function paintEarth(): Promise<HTMLCanvasElement> {
  const topo = (await import('world-atlas/land-50m.json')).default as unknown as Topology<{ land: GeometryCollection }>;
  const canvas = document.createElement('canvas');
  const w = (canvas.width = 4096);
  const h = (canvas.height = 2048);
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#3f7fcb';
  ctx.fillRect(0, 0, w, h);
  const path = new Path2D();
  for (const f of feature(topo, topo.objects.land).features) {
    const g = f.geometry;
    const polygons = g.type === 'Polygon' ? [g.coordinates] : g.type === 'MultiPolygon' ? g.coordinates : [];
    for (const ring of polygons.flat()) {
      // Unroll rings that cross the date line, and close Antarctica over the pole.
      let turn = 0;
      const pts = ring.map(([lon, lat], i) => {
        if (i) turn -= Math.round((lon - ring[i - 1][0]) / 360) * 360;
        return [lon + turn, lat];
      });
      if (turn) pts.push([pts.at(-1)![0], -95], [pts[0][0], -95]);
      const lons = pts.map((q) => q[0]);
      for (const shift of [-360, 0, 360]) {
        if (Math.max(...lons) + shift < -180 || Math.min(...lons) + shift > 180) continue;
        pts.forEach(([lon, lat], i) => {
          const x = ((lon + shift + 180) / 360) * w;
          const y = ((90 - lat) / 180) * h;
          if (i) path.lineTo(x, y);
          else path.moveTo(x, y);
        });
        path.closePath();
      }
    }
  }
  // Shallow water, then blank land waiting to be built.
  ctx.lineJoin = 'round';
  for (const [width, color] of [[34, '#4b8bd4'], [18, '#5f9cde'], [7, '#86b8ea']] as const) {
    ctx.strokeStyle = color;
    ctx.lineWidth = width;
    ctx.stroke(path);
  }
  ctx.fillStyle = '#f6f9fc';
  ctx.fill(path, 'evenodd');
  ctx.save();
  ctx.clip(path, 'evenodd');
  ctx.strokeStyle = '#d3dfeb';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  for (let lon = 0; lon < 360; lon += 5) {
    ctx.moveTo((lon / 360) * w, 0);
    ctx.lineTo((lon / 360) * w, h);
  }
  for (let lat = 5; lat < 180; lat += 5) {
    ctx.moveTo(0, (lat / 180) * h);
    ctx.lineTo(w, (lat / 180) * h);
  }
  ctx.stroke();
  ctx.restore();
  return canvas;
}

/** The sky behind the Earth: deep overhead, warm where the sun sits low. */
function sky(descent: { value: number }) {
  const mesh = new THREE.Mesh(
    new THREE.PlaneGeometry(2, 2),
    new THREE.ShaderMaterial({
      depthTest: false,
      depthWrite: false,
      uniforms: { descent },
      vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }',
      fragmentShader: `
        uniform float descent; varying vec2 vUv;
        void main() {
          float y = vUv.y;
          vec3 c = mix(vec3(1.0, 0.80, 0.66), vec3(0.72, 0.85, 0.98), smoothstep(0.08, 0.46, y));
          c = mix(c, vec3(0.30, 0.56, 0.90), smoothstep(0.34, 1.08, y));
          float d = length((vUv - vec2(0.98, 0.30)) * vec2(1.25, 1.0));
          c += vec3(1.0, 0.62, 0.34) * exp(-d * d * 7.0) * 0.42;
          c = mix(c, vec3(0.62, 0.79, 0.96), descent);
          float grain = fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233))) * 43758.5453) - 0.5;
          gl_FragColor = vec4(c + grain / 160.0, 1.0);
        }`,
    }),
  );
  mesh.frustumCulled = false;
  mesh.renderOrder = -2;
  return mesh;
}

/** Air glowing around the edge of the planet, brightest towards the sun. */
function atmosphere(descent: { value: number }) {
  const mesh = new THREE.Mesh(
    new THREE.PlaneGeometry(3.4, 3.4),
    new THREE.ShaderMaterial({
      transparent: true,
      depthTest: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      uniforms: { descent },
      vertexShader: 'varying vec2 vP; void main() { vP = position.xy; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: `
        uniform float descent; varying vec2 vP;
        void main() {
          float r = length(vP);
          float lit = 0.45 + 0.55 * dot(normalize(vP), normalize(vec2(0.8, 0.35)));
          float a = exp(-max(r - 1.0, 0.0) * 8.5) * smoothstep(1.7, 1.2, r);
          vec3 c = mix(vec3(0.42, 0.70, 1.0), vec3(1.0, 0.88, 0.74), lit * 0.7);
          gl_FragColor = vec4(c * a * (0.10 + lit * 0.42) * (1.0 - descent), 1.0);
        }`,
    }),
  );
  mesh.renderOrder = -1;
  return mesh;
}

/** The same direction, as degrees between -180 and 180. */
export const shortWay = (degrees: number) => THREE.MathUtils.euclideanModulo(degrees + 180, 360) - 180;

export class Globe {
  scene = new THREE.Scene();
  camera = new THREE.PerspectiveCamera(32, 1, 0.005, 50);
  private earth = new THREE.Group();
  private uniforms = { map: { value: new THREE.Texture() }, sun: { value: new THREE.Vector3(0, 0, 1) }, descent: { value: 0 } };
  private pins: THREE.Mesh[] = [];
  private descent = { value: 0 };
  private halo = atmosphere(this.descent);
  /** Added by dragging, in degrees of longitude. */
  spin = 0;
  /** Seconds spent idling. The globe sways to and fro, so the place on show never goes out of view. */
  idle = 0;

  constructor(places: Place[]) {
    this.scene.add(sky(this.descent), this.halo);
    const geometry = new THREE.SphereGeometry(1, 128, 96).rotateY(-Math.PI / 2);
    const material = new THREE.ShaderMaterial({
      uniforms: this.uniforms,
      vertexShader: `
        varying vec2 vUv; varying vec3 vN; varying vec3 vView;
        void main() {
          vUv = uv; vN = normal;
          vec4 p = modelViewMatrix * vec4(position, 1.0);
          vView = normalize(normalMatrix * normal);
          gl_Position = projectionMatrix * p;
        }`,
      fragmentShader: `
        uniform sampler2D map; uniform vec3 sun; uniform float descent;
        varying vec2 vUv; varying vec3 vN; varying vec3 vView;
        void main() {
          vec3 day = texture2D(map, vUv).rgb;
          vec3 v = normalize(vView);
          // Real daylight sets the colour; a low sun on the right gives the planet its form.
          float lit = smoothstep(-0.12, 0.2, dot(normalize(vN), sun));
          vec3 c = mix(day * vec3(0.52, 0.60, 0.86), day, lit);
          vec3 key = normalize(vec3(0.72, 0.30, 0.62));
          float form = smoothstep(-0.25, 0.95, dot(v, key));
          float shaped = 1.0 - descent;
          c *= mix(vec3(1.0), mix(vec3(0.34, 0.42, 0.72), vec3(1.06, 1.02, 0.97), form), shaped);
          float sea = smoothstep(0.12, 0.4, day.b - day.r);
          vec3 h = normalize(key + vec3(0.0, 0.0, 1.0));
          float glint = pow(max(dot(v, h), 0.0), 38.0) * 0.34 + pow(max(dot(v, h), 0.0), 7.0) * 0.10;
          c += vec3(1.0, 0.86, 0.70) * glint * sea * shaped;
          float rim = pow(1.0 - max(v.z, 0.0), 2.6);
          vec3 air = mix(vec3(0.34, 0.56, 0.95), vec3(1.0, 0.93, 0.86), form);
          gl_FragColor = vec4(mix(c, air, rim * 0.7 * mix(0.6, 1.0, shaped)), 1.0);
          #include <colorspace_fragment>
        }`,
    });
    this.earth.add(new THREE.Mesh(geometry, material));
    for (const p of places) {
      const pin = new THREE.Mesh(
        new THREE.SphereGeometry(1, 20, 14),
        new THREE.MeshBasicMaterial({ color: '#ffc42e', toneMapped: false }),
      );
      pin.position.copy(onSphere(...p.center));
      this.earth.add(pin);
      this.pins.push(pin);
    }
    this.scene.add(this.earth);
  }

  async load(anisotropy: number) {
    const map = new THREE.CanvasTexture(await paintEarth());
    map.colorSpace = THREE.SRGBColorSpace;
    map.anisotropy = anisotropy;
    this.uniforms.map.value = map;
  }

  /** approach: 0 is the whole Earth, 1 is just above the place. */
  update(place: Place, approach: number, time: Date, aspect: number, rise = 1) {
    const [lat, lon] = place.center;
    const settle = THREE.MathUtils.smoothstep(approach, 0, 0.55);
    // However far it's been dragged, the way down is never more than half a turn.
    if (!settle) this.spin = shortWay(this.spin);
    this.descent.value = this.uniforms.descent.value = settle;
    const view = {
      lat: THREE.MathUtils.lerp(Math.max(-25, Math.min(25, lat * 0.6)), lat, settle),
      lon: lon + (18 + this.spin - 14 * Math.sin(this.idle * 0.05)) * (1 - settle),
    };
    this.earth.rotation.set(view.lat * RAD, -view.lon * RAD, 0, 'XYZ');
    const wide = aspect > 1;
    const far = wide ? 3.9 : 5.6;
    const height = far * Math.pow(0.035 / (far - 1), approach) - Math.pow(0.035 / (far - 1), approach);
    const distance = 1 + height;
    this.camera.aspect = aspect;
    this.camera.position.set(0, 0, distance);
    this.camera.updateProjectionMatrix();
    // Off-centre framing leaves room for the headline, and closes as we descend.
    const shift = (1 - settle) * distance * 0.17;
    this.camera.position.x = wide ? -shift * 1.05 : 0;
    this.camera.position.y = wide ? -shift * 0.12 : -shift * 0.6;
    this.camera.position.y += (1 - rise) * 0.75;
    const sun = subsolarPoint(time);
    this.uniforms.sun.value.copy(onSphere(sun.lat, sun.lon));
    for (const pin of this.pins) pin.scale.setScalar(0.0065 * height);
  }

  /** Where a place sits on screen, in pixels, or null when it's round the back. */
  locate(place: Place, width: number, height: number): { x: number; y: number } | null {
    this.earth.updateMatrixWorld();
    this.camera.updateMatrixWorld();
    const p = onSphere(...place.center).applyMatrix4(this.earth.matrixWorld);
    const toCamera = this.camera.position.clone().sub(p).normalize();
    if (toCamera.dot(p) < 0.12) return null;
    p.project(this.camera);
    return { x: ((p.x + 1) / 2) * width, y: ((1 - p.y) / 2) * height };
  }
}
