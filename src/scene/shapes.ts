import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

export function paint(g: THREE.BufferGeometry, color: string, shade = 1): THREE.BufferGeometry {
  const c = new THREE.Color(color).multiplyScalar(shade);
  const n = g.getAttribute('position').count;
  const data = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) c.toArray(data, i * 3);
  g.setAttribute('color', new THREE.Float32BufferAttribute(data, 3));
  return g;
}

export function merge(list: THREE.BufferGeometry[]): THREE.BufferGeometry {
  return mergeGeometries(
    list.map((g) => {
      const flat = g.index ? g.toNonIndexed() : g;
      flat.deleteAttribute('uv');
      return flat;
    }),
  );
}

interface Piece {
  color: string;
  /** Takes the owner's coat or paint colour. */
  coat?: boolean;
  /** Lights up after dark. */
  glow?: string;
  /** Swings while walking: sign sets which way, height sets the hinge. */
  swing?: number;
  hinge?: number;
}

function piece(g: THREE.BufferGeometry, o: Piece): THREE.BufferGeometry {
  const flat = paint(g.index ? g.toNonIndexed() : g, o.color);
  const n = flat.getAttribute('position').count;
  const glow = new THREE.Color(o.glow ?? '#000000');
  const part = new Float32Array(n * 3);
  const light = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) {
    part.set([o.coat ? 1 : 0, o.swing ?? 0, o.hinge ?? 0], i * 3);
    glow.toArray(light, i * 3);
  }
  flat.setAttribute('part', new THREE.Float32BufferAttribute(part, 3));
  flat.setAttribute('glow', new THREE.Float32BufferAttribute(light, 3));
  return flat;
}

/** A person facing +x, about 1.75 metres tall. */
export function personShape(): THREE.BufferGeometry {
  const limb = (r: number, len: number) => new THREE.CapsuleGeometry(r, len, 2, 7);
  const legs = [-1, 1].flatMap((s) => [
    piece(limb(0.066, 0.72).translate(0, 0.47, s * 0.082), { color: '#343b4a', swing: s, hinge: 0.9 }),
    piece(new THREE.BoxGeometry(0.25, 0.08, 0.09).translate(0.05, 0.045, s * 0.082), { color: '#ece9e2', swing: s, hinge: 0.9 }),
  ]);
  const arms = [-1, 1].flatMap((s) => [
    piece(limb(0.046, 0.5).rotateX(-s * 0.07).translate(0, 1.13, s * 0.2), { color: '#e8e8e8', coat: true, swing: -s * 0.8, hinge: 1.38 }),
    piece(new THREE.SphereGeometry(0.045, 7, 5).translate(0, 0.81, s * 0.222), { color: '#b98a6a', swing: -s * 0.8, hinge: 1.38 }),
  ]);
  return merge([
    ...legs,
    ...arms,
    piece(new THREE.LatheGeometry([[0, 0.8], [0.135, 0.8], [0.15, 0.88], [0.145, 1.0], [0.16, 1.18], [0.185, 1.33], [0.175, 1.41], [0.12, 1.46], [0.06, 1.49], [0, 1.49]].map(([x, y]) => new THREE.Vector2(x, y)), 14).scale(0.62, 1, 1), { color: '#ffffff', coat: true }),
    piece(new THREE.CylinderGeometry(0.06, 0.07, 0.12, 7).translate(0, 1.49, 0), { color: '#b98a6a' }),
    piece(new THREE.SphereGeometry(0.115, 11, 8).scale(1, 1.18, 0.92).translate(0.01, 1.63, 0), { color: '#c49676' }),
    piece(new THREE.SphereGeometry(0.128, 11, 6, 0, Math.PI * 2, 0, Math.PI * 0.55).scale(1, 1.1, 0.95).translate(-0.02, 1.65, 0), { color: '#33271f' }),
  ]);
}

/** A saloon car facing +x. */
export function carShape(): THREE.BufferGeometry {
  const side = (points: [number, number][], width: number) =>
    new THREE.ExtrudeGeometry(new THREE.Shape(points.map((p) => new THREE.Vector2(...p))), {
      depth: width - 0.12, bevelEnabled: true, bevelSize: 0.06, bevelThickness: 0.06, bevelSegments: 1,
    }).translate(0, 0, -(width - 0.12) / 2);
  const body = side([[-2.2, 0.35], [2.15, 0.35], [2.2, 0.62], [1.95, 0.82], [0.95, 0.95], [-1.6, 0.98], [-2.2, 0.9]], 1.82);
  const cabin = side([[-1.55, 0.95], [0.95, 0.95], [0.25, 1.42], [-0.95, 1.45]], 1.56);
  const roof = side([[-0.92, 1.42], [0.2, 1.4], [0.16, 1.47], [-0.88, 1.5]], 1.5);
  const wheels = [[1.35, 1], [1.35, -1], [-1.35, 1], [-1.35, -1]].flatMap(([x, z]) => [
    piece(new THREE.CylinderGeometry(0.33, 0.33, 0.22, 14).rotateX(Math.PI / 2).translate(x, 0.33, z * 0.84), { color: '#1b1c1f' }),
    piece(new THREE.CylinderGeometry(0.19, 0.19, 0.24, 8).rotateX(Math.PI / 2).translate(x, 0.33, z * 0.84), { color: '#a4a9ae' }),
  ]);
  const lights = [-1, 1].flatMap((z) => [
    piece(new THREE.BoxGeometry(0.08, 0.13, 0.36).translate(2.2, 0.68, z * 0.62), { color: '#f3f3ee', glow: '#fff2d0' }),
    piece(new THREE.BoxGeometry(0.08, 0.13, 0.36).translate(-2.25, 0.78, z * 0.62), { color: '#7d1f1c', glow: '#ff2a18' }),
  ]);
  return merge([
    piece(body, { color: '#ffffff', coat: true }),
    piece(cabin, { color: '#222a31' }),
    piece(roof, { color: '#ffffff', coat: true }),
    ...wheels,
    ...lights,
  ]);
}

/** A city bike facing +x. */
export function bikeShape(): THREE.BufferGeometry {
  const tube = (a: [number, number], b: [number, number], r = 0.025, color = '#f4f5f6') => {
    const d = new THREE.Vector3(b[0] - a[0], b[1] - a[1], 0);
    const g = new THREE.CylinderGeometry(r, r, d.length(), 7);
    g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.clone().normalize()));
    return paint(g.translate((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, 0), color);
  };
  const wheel = (x: number) => [
    paint(new THREE.TorusGeometry(0.33, 0.028, 6, 26).translate(x, 0.36, 0), '#1c1d20'),
    ...[0, 1, 2].map((k) => paint(new THREE.CylinderGeometry(0.006, 0.006, 0.64, 4).rotateZ((k * Math.PI) / 3).translate(x, 0.36, 0), '#b9bec3')),
  ];
  return merge([
    ...wheel(0.56), ...wheel(-0.52),
    tube([-0.52, 0.36], [-0.08, 0.34]), tube([-0.08, 0.34], [-0.2, 0.86]), tube([-0.52, 0.36], [-0.17, 0.72]),
    tube([-0.08, 0.34], [0.38, 0.78], 0.04), tube([0.56, 0.36], [0.34, 1.02]),
    paint(new THREE.CylinderGeometry(0.018, 0.018, 0.56, 6).rotateX(Math.PI / 2).translate(0.3, 1.04, 0), '#26282c'),
    paint(new THREE.BoxGeometry(0.27, 0.05, 0.15).translate(-0.21, 0.89, 0), '#26282c'),
    paint(new THREE.BoxGeometry(0.28, 0.2, 0.32).translate(0.56, 0.92, 0), '#3b4046'),
  ]);
}

/** One material for everything that moves: coats, walking limbs and lights. */
export function moverMaterial(night: { value: number }, coat?: string, stride?: { value: number }): THREE.MeshStandardMaterial {
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.55 });
  const solo = coat !== undefined;
  m.customProgramCacheKey = () => `mover-${solo}`;
  m.onBeforeCompile = (s) => {
    s.uniforms.uNight = night;
    if (solo) {
      s.uniforms.coat = { value: new THREE.Color(coat) };
      s.uniforms.stride = stride!;
    }
    const kind = solo ? 'uniform' : 'attribute';
    s.vertexShader = s.vertexShader
      .replace('#include <common>', `#include <common>\nattribute vec3 part; attribute vec3 glow; ${kind} vec3 coat; ${kind} float stride; varying vec3 vGlow;`)
      .replace('#include <color_vertex>', '#include <color_vertex>\nvColor.rgb *= mix(vec3(1.0), coat, part.x); vGlow = glow;')
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        float swing = sin(stride * 4.2) * 0.42 * part.y;
        float drop = transformed.y - part.z;
        if (part.y != 0.0) { transformed.x -= sin(swing) * drop; transformed.y = part.z + cos(swing) * drop; }`,
      );
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vGlow; uniform float uNight;')
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += vGlow * uNight * 2.5;');
  };
  return m;
}
