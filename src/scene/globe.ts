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

export class Globe {
  scene = new THREE.Scene();
  camera = new THREE.PerspectiveCamera(32, 1, 0.005, 50);
  private earth = new THREE.Group();
  private uniforms = { map: { value: new THREE.Texture() }, sun: { value: new THREE.Vector3(0, 0, 1) } };
  private pins: THREE.Mesh[] = [];
  /** Added by dragging, in degrees of longitude. */
  spin = 0;

  constructor(places: Place[]) {
    this.scene.background = new THREE.Color('#a9cdf0');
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
        uniform sampler2D map; uniform vec3 sun;
        varying vec2 vUv; varying vec3 vN; varying vec3 vView;
        void main() {
          vec3 day = texture2D(map, vUv).rgb;
          float lit = smoothstep(-0.12, 0.2, dot(normalize(vN), sun));
          vec3 night = day * vec3(0.50, 0.58, 0.80);
          float rim = pow(1.0 - max(normalize(vView).z, 0.0), 3.0);
          vec3 c = mix(night, day, lit);
          gl_FragColor = vec4(mix(c, vec3(0.80, 0.90, 1.0), rim * 0.75), 1.0);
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
  update(place: Place, approach: number, time: Date, aspect: number) {
    const [lat, lon] = place.center;
    const settle = THREE.MathUtils.smoothstep(approach, 0, 0.55);
    const view = {
      lat: THREE.MathUtils.lerp(Math.max(-25, Math.min(25, lat * 0.6)), lat, settle),
      lon: lon + (18 + this.spin) * (1 - settle),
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
