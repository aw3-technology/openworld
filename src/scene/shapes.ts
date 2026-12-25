import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

export function paint(g: THREE.BufferGeometry, color: string, shade = 1): THREE.BufferGeometry {
  const c = new THREE.Color(color).multiplyScalar(shade);
  const n = g.getAttribute('position').count;
  const data = new Float32Array(n * 3);
  for (let i = 0; i < data.length; i += 3) {
    data[i] = c.r;
    data[i + 1] = c.g;
    data[i + 2] = c.b;
  }
  g.setAttribute('color', new THREE.BufferAttribute(data, 3));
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

/**
 * Packs painted pieces that never move into about a third of the room. Colours and directions go into
 * single bytes, and a corner that comes up again within the next few is stored once.
 */
export function squeeze(g: THREE.BufferGeometry): THREE.BufferGeometry {
  const at = g.getAttribute('position').array as Float32Array;
  const n = at.length / 3;
  const bytes: [name: string, size: number, to: Int8Array | Uint8Array][] = [];
  for (const [name, a] of Object.entries(g.attributes)) {
    if (name === 'position') continue;
    const from = a.array;
    const signed = name === 'normal';
    const to = signed ? new Int8Array(from.length) : new Uint8Array(from.length);
    const top = signed ? 127 : 255;
    for (let i = 0; i < from.length; i++) to[i] = Math.max(signed ? -127 : 0, Math.min(top, Math.round(from[i] * top)));
    bytes.push([name, a.itemSize, to]);
  }
  const spots = new Float32Array(at.length);
  const index = new Uint32Array(n);
  let kept = 0;
  for (let i = 0; i < n; i++) {
    let found = -1;
    for (let k = kept - 1; k >= 0 && k >= kept - 5 && found < 0; k--) {
      let same = spots[k * 3] === at[i * 3] && spots[k * 3 + 1] === at[i * 3 + 1] && spots[k * 3 + 2] === at[i * 3 + 2];
      for (let b = 0; b < bytes.length && same; b++) {
        const [, size, to] = bytes[b];
        for (let c = 0; c < size && same; c++) same = to[k * size + c] === to[i * size + c];
      }
      if (same) found = k;
    }
    if (found < 0) {
      // Never ahead of what's still to be read, so it can go in the same list.
      for (let c = 0; c < 3; c++) spots[kept * 3 + c] = at[i * 3 + c];
      for (const [, size, to] of bytes) for (let c = 0; c < size; c++) to[kept * size + c] = to[i * size + c];
      found = kept++;
    }
    index[i] = found;
  }
  const out = new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(spots.slice(0, kept * 3), 3));
  for (const [name, size, to] of bytes) out.setAttribute(name, new THREE.BufferAttribute(to.slice(0, kept * size), size, true));
  return out.setIndex(new THREE.BufferAttribute(kept < 65536 ? new Uint16Array(index) : index, 1));
}

/** Sends only the first `count` copies to the graphics card, not the whole list. */
export function send(a: THREE.BufferAttribute | null | undefined, count: number) {
  if (!a) return;
  a.clearUpdateRanges();
  a.addUpdateRange(0, count * a.itemSize);
  a.needsUpdate = true;
}

/** For things that never move, so their place isn't worked out again every frame. */
export function still<T extends THREE.Object3D>(o: T): T {
  o.updateMatrix();
  o.matrixAutoUpdate = false;
  o.matrixWorldNeedsUpdate = true;
  return o;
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
  /** 0 is cloth, 1 is glass or polish. */
  shine?: number;
}

export function piece(g: THREE.BufferGeometry, o: Piece): THREE.BufferGeometry {
  const flat = paint(g.index ? g.toNonIndexed() : g, o.color);
  const n = flat.getAttribute('position').count;
  const glow = new THREE.Color(o.glow ?? '#000000');
  const part = new Float32Array(n * 4);
  const light = new Float32Array(n * 3);
  const [coat, swing, hinge, shine] = [o.coat ? 1 : 0, o.swing ?? 0, o.hinge ?? 0, o.shine ?? 0];
  for (let i = 0; i < n; i++) {
    part[i * 4] = coat;
    part[i * 4 + 1] = swing;
    part[i * 4 + 2] = hinge;
    part[i * 4 + 3] = shine;
    light[i * 3] = glow.r;
    light[i * 3 + 1] = glow.g;
    light[i * 3 + 2] = glow.b;
  }
  flat.setAttribute('part', new THREE.BufferAttribute(part, 4));
  flat.setAttribute('glow', new THREE.BufferAttribute(light, 3));
  return flat;
}

/** One material for everything that moves: coats, walking limbs and lights. */
export function moverMaterial(night: { value: number }, coat?: string | { value: THREE.Vector4 }, stride?: { value: number }, sit?: { value: number }, cloth = { value: 0.5 }): THREE.MeshStandardMaterial {
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.55, envMapIntensity: 1.2 });
  // Shells are open underneath, so both faces have to cast the shadow.
  m.shadowSide = THREE.DoubleSide;
  const solo = coat !== undefined;
  m.customProgramCacheKey = () => `mover-${solo}`;
  m.onBeforeCompile = (s) => {
    s.uniforms.uNight = night;
    if (solo) {
      if (typeof coat === 'string') {
        const c = new THREE.Color(coat);
        s.uniforms.coat = { value: new THREE.Vector4(c.r, c.g, c.b, 0.62) };
      } else s.uniforms.coat = coat!;
      s.uniforms.sit = sit ?? { value: 0 };
      s.uniforms.stride = stride!;
      s.uniforms.cloth = cloth;
    }
    const kind = solo ? 'uniform' : 'attribute';
    s.vertexShader = s.vertexShader
      .replace('#include <common>', `#include <common>\nattribute vec4 part; attribute vec3 glow; ${kind} vec4 coat; ${kind} float stride; ${solo ? 'uniform' : 'const'} float sit${solo ? '; uniform float cloth' : ' = 0.0'}; varying vec3 vGlow; varying float vShine;`)
      .replace('#include <color_vertex>', `#include <color_vertex>
        if (part.x > 2.5) {
          // Trousers: denim, charcoal, khaki or navy.
          float which = ${solo ? 'cloth' : 'fract(coat.w * 7.3)'};
          vColor.rgb = which < 0.35 ? vec3(0.050, 0.085, 0.155) : which < 0.6 ? vec3(0.030, 0.032, 0.036) : which < 0.8 ? vec3(0.245, 0.190, 0.125) : vec3(0.020, 0.027, 0.055);
        } else if (part.x > 1.5) vColor.rgb = mix(vec3(0.115, 0.055, 0.033), vec3(0.640, 0.395, 0.285), coat.w);
        else vColor.rgb *= mix(vec3(1.0), coat.rgb, part.x);
        vGlow = glow; vShine = part.w;`)
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        float beat = sin(stride * 4.2);
        float swing = beat * 0.42 * part.y;
        // Sitting down: thighs forward, and hands out to the bars.
        if (sit > 0.0) swing = abs(part.y) > 0.9 ? sit * 1.12 + swing * 0.55 : part.y == 0.0 ? 0.0 : sit * 0.72;
        if (abs(part.y) > 0.9 && transformed.y < 0.5) {
          // The knee folds as the leg comes forward.
          float bend = 0.95 * max(0.0, cos(stride * 4.2) * part.y) * step(0.001, stride);
          bend = max(bend, sit * 1.35 - swing * 0.25);
          float low = 0.5 - transformed.y; float fore = transformed.x;
          transformed.x = fore * cos(bend) - low * sin(bend);
          transformed.y = 0.5 - low * cos(bend) - fore * sin(bend);
        }
        float drop = transformed.y - part.z;
        if (part.y != 0.0) { transformed.x -= sin(swing) * drop; transformed.y = part.z + cos(swing) * drop; }`,
      );
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vGlow; varying float vShine; uniform float uNight;')
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = mix(0.85, 0.15, vShine);')
      .replace('#include <metalnessmap_fragment>', '#include <metalnessmap_fragment>\nmetalnessFactor = vShine * vShine * 0.18;')
      // Polish glints; it shouldn't dazzle, least of all by moonlight.
      .replace('#include <opaque_fragment>', 'outgoingLight -= max(reflectedLight.directSpecular - vec3(0.45 * pow(0.12, uNight)), vec3(0.0));\n#include <opaque_fragment>')
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += vGlow * uNight * 1.7;');
  };
  return m;
}
