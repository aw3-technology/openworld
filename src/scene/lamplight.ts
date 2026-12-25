import * as THREE from 'three';
import type { Point } from '../geo/types.ts';

/**
 * Light from the street lamps on everything near them. Thousands of lamps are drawn once into a
 * small picture of the district from above, and every surface looks up how much light stands where it is.
 */
const TEXEL = 4;
const REACH = 26;
/** Where the lamp hangs, out over the road from its pole. */
const ARM = 1.5;

/** Which picture is in use, shared by every material. */
export const lamps = { uLamplight: { value: null as THREE.Texture | null }, uLampSpan: { value: 1 }, uLampNight: { value: 0 } };

export interface Lit { data: Float32Array; size: number }
/** How bright it is, and that times how high the lamps' ground is, for each spot on the map. */
export function spread(spots: { p: Point; turn: number }[], radius: number, ground: (e: number, n: number) => number): Lit {
  const size = Math.ceil((radius * 2) / TEXEL);
  const data = new Float32Array(size * size * 2);
  for (const { p, turn } of spots) {
    const [e, n] = [p[0] + Math.cos(turn) * ARM, p[1] + Math.sin(turn) * ARM];
    const up = ground(...p);
    const [x, y] = [e / TEXEL + size / 2 - 0.5, n / TEXEL + size / 2 - 0.5];
    const r = REACH / TEXEL;
    for (let j = Math.max(0, Math.ceil(y - r)); j <= Math.min(size - 1, y + r); j++) for (let i = Math.max(0, Math.ceil(x - r)); i <= Math.min(size - 1, x + r); i++) {
      const away = Math.hypot(i - x, j - y) * TEXEL;
      const light = Math.max(0, 1 - away / REACH) ** 2 / (1 + (away / 7) ** 2);
      const at = (j * size + i) * 2;
      data[at] += light;
      data[at + 1] += light * up;
    }
  }
  return { data, size };
}

export function lampMap(spots: { p: Point; turn: number }[], radius: number, ground: (e: number, n: number) => number): THREE.DataTexture {
  const { data, size } = spread(spots, radius, ground);
  const half = Uint16Array.from(data, (v) => THREE.DataUtils.toHalfFloat(v));
  const t = new THREE.DataTexture(half, size, size, THREE.RGFormat, THREE.HalfFloatType);
  t.minFilter = t.magFilter = THREE.LinearFilter;
  t.needsUpdate = true;
  return t;
}
export function useLamps(map: THREE.DataTexture | null, night: number) {
  lamps.uLamplight.value = map;
  lamps.uLampSpan.value = map ? map.image.width * TEXEL : 1;
  lamps.uLampNight.value = map ? night : 0;
}

/** Call inside a material's `onBeforeCompile`, and street lamps shine on it. */
export function lamplit(s: Pick<THREE.WebGLProgramParametersWithUniforms, 'uniforms' | 'fragmentShader'>) {
  Object.assign(s.uniforms, lamps);
  s.fragmentShader = s.fragmentShader
    .replace('#include <common>', '#include <common>\nuniform sampler2D uLamplight; uniform float uLampSpan, uLampNight;')
    .replace('#include <lights_fragment_end>', `#include <lights_fragment_end>
      if (uLampNight > 0.01) {
        vec3 spotAt = cameraPosition - vViewPosition * mat3(viewMatrix);
        vec3 facing = normal * mat3(viewMatrix);
        // Looked up a step out from the surface, so a wall is lit by the street it faces and not the one behind.
        vec2 lampAt = (spotAt.xz + facing.xz * 3.5) * vec2(1.0, -1.0) / uLampSpan + 0.5;
        vec2 lamp = texture2D(uLamplight, lampAt).rg;
        float above = spotAt.y - lamp.g / max(lamp.r, 0.001);
        // Lamps shine down. Only what bounces off the road climbs any higher.
        float falls = mix(0.3 * exp(-max(0.0, above - 6.0) / 9.0), 1.0, smoothstep(8.0, 3.5, above));
        float slant = 0.62 + 0.24 * facing.y;
        reflectedLight.directDiffuse += diffuseColor.rgb * vec3(1.0, 0.70, 0.40) * min(lamp.r, 1.6) * falls * slant * uLampNight * LAMP_STRENGTH;
      }`.replace('LAMP_STRENGTH', '0.9'));
}
/** A plain material with street lamps shining on it. */
export function underLamps<M extends THREE.Material>(m: M): M {
  m.customProgramCacheKey = () => 'under-lamps';
  m.onBeforeCompile = lamplit;
  return m;
}
