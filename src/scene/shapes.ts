import * as THREE from 'three';
import { lamplit } from './lamplight.ts';
import { EYE, LIFTED } from '../modules/joints.ts';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { spread } from './quick.ts';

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
      const flat = spread(g);
      flat.deleteAttribute('uv');
      return flat;
    }),
  );
}

const unit = new THREE.BoxGeometry(1, 1, 1).toNonIndexed();
/** A box, ready to paint. Landmarks are made of tens of thousands, and stretching one that exists is far quicker than making each afresh. */
export function cuboid(w: number, h: number, d: number, x: number, y: number, z: number): THREE.BufferGeometry {
  const at = (unit.attributes.position.array as Float32Array).slice();
  for (let i = 0; i < at.length; i += 3) {
    at[i] = at[i] * w + x;
    at[i + 1] = at[i + 1] * h + y;
    at[i + 2] = at[i + 2] * d + z;
  }
  return new THREE.BufferGeometry()
    .setAttribute('position', new THREE.BufferAttribute(at, 3))
    .setAttribute('normal', unit.attributes.normal.clone())
    .setAttribute('uv', unit.attributes.uv.clone());
}

const made = new Map<string, THREE.BufferGeometry>();
/** Something every district has, like its cars and trees. It's shaped and sent to the graphics card once, and each district borrows it. */
export function shared(name: string, make: () => THREE.BufferGeometry): THREE.BufferGeometry {
  let own = made.get(name);
  if (!own) made.set(name, (own = make()));
  const g = new THREE.BufferGeometry().setIndex(own.index);
  for (const [k, a] of Object.entries(own.attributes)) g.setAttribute(k, a);
  g.userData.borrowed = Object.keys(own.attributes);
  return g;
}
/** Clears a shape away, leaving behind whatever was only borrowed. */
export function discard(g: THREE.BufferGeometry) {
  if (g.userData.borrowed) {
    for (const k of g.userData.borrowed as string[]) g.deleteAttribute(k);
    g.setIndex(null);
  }
  g.dispose();
}

/**
 * Packs painted pieces that never move into about a third of the room. Colours and directions go into
 * single bytes, and a corner that comes up again within the next few is stored once.
 */
export function squeeze(g: THREE.BufferGeometry): THREE.BufferGeometry {
  const at = g.getAttribute('position').array as Float32Array;
  const n = at.length / 3;
  const names: string[] = [];
  // What each corner has besides its place, list by list.
  const sizes: number[] = [];
  const lists: (Int8Array | Uint8Array)[] = [];
  for (const [name, a] of Object.entries(g.attributes)) {
    if (name === 'position') continue;
    const from = a.array;
    const signed = name === 'normal';
    const to = signed ? new Int8Array(from.length) : new Uint8Array(from.length);
    const top = signed ? 127 : 255;
    const least = signed ? -127 : 0;
    for (let i = 0; i < from.length; i++) {
      const v = Math.round(from[i] * top);
      to[i] = v > top ? top : v < least ? least : v;
    }
    names.push(name);
    sizes.push(a.itemSize);
    lists.push(to);
  }
  const spots = new Float32Array(at.length);
  const index = new Uint32Array(n);
  let kept = 0;
  for (let i = 0; i < n; i++) {
    let found = -1;
    const x = at[i * 3];
    const y = at[i * 3 + 1];
    const z = at[i * 3 + 2];
    for (let k = kept - 1; k >= 0 && k >= kept - 5 && found < 0; k--) {
      if (spots[k * 3] !== x || spots[k * 3 + 1] !== y || spots[k * 3 + 2] !== z) continue;
      let same = true;
      for (let b = 0; b < lists.length && same; b++) {
        const to = lists[b];
        const size = sizes[b];
        for (let c = 0; c < size && same; c++) same = to[k * size + c] === to[i * size + c];
      }
      if (same) found = k;
    }
    if (found < 0) {
      // Never ahead of what's still to be read, so it can go in the same list.
      spots[kept * 3] = x;
      spots[kept * 3 + 1] = y;
      spots[kept * 3 + 2] = z;
      for (let b = 0; b < lists.length; b++) {
        const to = lists[b];
        const size = sizes[b];
        for (let c = 0; c < size; c++) to[kept * size + c] = to[i * size + c];
      }
      found = kept++;
    }
    index[i] = found;
  }
  const out = new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(spots.slice(0, kept * 3), 3));
  names.forEach((name, b) => out.setAttribute(name, new THREE.BufferAttribute(lists[b].slice(0, kept * sizes[b]), sizes[b], true)));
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
  const flat = paint(spread(g), o.color);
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

/** What's behind a window: rows of seats, front to back, and who's in them. */
export interface Room {
  /** Where the front seats' backs are, how many rows follow, and how far the seats are from the middle. */
  first: number;
  rows: number;
  aside: number;
  /** Half the width inside, the bottom of the windows, and the roof. */
  half: number;
  belt: number;
  roof: number;
  /** Chance of someone in each seat besides the driver. Below zero, nobody drives. */
  crowd: number;
  /** No windows behind the last row. */
  blind?: boolean;
  /** Lamps inside, on after dark. */
  lit?: boolean;
}
/** A window you can see through. The room behind it is worked out by the material, so it costs no triangles. */
export function pane(g: THREE.BufferGeometry, m: Room): THREE.BufferGeometry {
  const flat = piece(g, { color: '#000000', shine: 2 });
  const n = flat.getAttribute('position').count;
  const [color, glow, part] = [flat.getAttribute('color'), flat.getAttribute('glow'), flat.getAttribute('part')];
  for (let i = 0; i < n; i++) {
    color.setXYZ(i, m.half * (m.blind ? -1 : 1), m.roof, m.crowd + (m.lit ? 4 : 0));
    glow.setXYZ(i, m.first, m.rows, m.aside);
    part.setZ(i, m.belt);
  }
  return flat;
}
const ROW = 0.86;
const ROOM = `
  varying vec3 vSpot; varying vec3 vRay; varying vec4 vRoom; varying vec2 vWho; uniform float uAboard;
  float roomHash(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233)) + vWho.x * 37.7) * 43758.5453); }
  // How far along the ray an egg shape is, or a very long way if it's missed.
  float egg(vec3 p, vec3 d, vec3 r, out vec3 n) {
    vec3 o = p / r, q = d / r; float a = dot(q, q), b = dot(o, q), c = dot(o, o) - 1.0, h = b * b - a * c;
    n = vec3(0.0, 1.0, 0.0); if (h < 0.0) return 1e4;
    float t = (-b - sqrt(h)) / a; if (t < 0.0) return 1e4;
    n = normalize((p + d * t) / (r * r)); return t;
  }
  vec3 room(vec3 p, vec3 d) {
    float halfW = abs(vRoom.x), roof = vRoom.y, belt = vRoom.w, crowd = vRoom.z > 2.5 ? vRoom.z - 4.0 : vRoom.z;
    float first = vGlow.x, rows = vGlow.y, back = first - (rows - 1.0) * ${ROW} - 0.75;
    vec3 far = vec3(d.x > 0.0 ? first + 1.7 : back, d.y > 0.0 ? roof : belt - 0.75, d.z > 0.0 ? halfW : -halfW);
    vec3 tt = max((far - p) * (step(0.0, d) * 2.0 - 1.0) / (abs(d) + 1e-4), vec3(0.0));
    float t = min(tt.x, min(tt.y, tt.z)); vec3 e = p + d * t;
    vec3 outside = mix(vec3(0.20, 0.21, 0.22), vec3(0.62, 0.68, 0.74), smoothstep(-0.12, 0.2, d.y));
    // With the lamps on inside, it's dark beyond the far windows.
    if (vRoom.z > 2.5) outside = mix(outside, vec3(0.13, 0.11, 0.085), uNight);
    vec3 col = tt.y <= t ? (d.y > 0.0 ? vec3(0.30, 0.29, 0.27) : vec3(0.03)) : e.y > belt ? outside : vec3(0.05);
    if (vRoom.x < 0.0 && tt.x <= t && d.x < 0.0) col = vec3(0.07);
    float way = d.x > 0.0 ? -1.0 : 1.0; float row = floor((first - p.x) / ${ROW} + 0.5) - way; vec3 n;
    for (int k = 0; k < 5; k++, row += way) {
      if (row < -0.5 || row > rows - 0.5) continue;
      for (float s = -1.0; s < 2.0; s += 2.0) {
        vec3 o = p - vec3(first - row * ${ROW}, belt, s * vGlow.z); float u;
        vec3 cloth = vRoom.z > 2.5 ? vec3(0.05, 0.10, 0.24) : vec3(0.075, 0.072, 0.07);
        u = egg(o - vec3(0.0, -0.16, 0.0), d, vec3(0.09, 0.36, 0.25), n); if (u < t) { t = u; col = cloth * (0.7 + 0.6 * n.y); }
        u = egg(o - vec3(-0.02, 0.23, 0.0), d, vec3(0.05, 0.095, 0.13), n); if (u < t) { t = u; col = cloth * (0.7 + 0.6 * n.y); }
        bool wheel = row < 0.5 && s < 0.0; float luck = roomHash(vec2(row, s));
        if (uAboard < 0.5 || (wheel ? crowd < 0.0 : luck > abs(crowd))) continue;
        float who = roomHash(vec2(row + 3.1, s * 2.7));
        vec3 shirt = who < 0.2 ? vec3(0.55, 0.10, 0.08) : who < 0.4 ? vec3(0.10, 0.20, 0.42) : who < 0.55 ? vec3(0.62) : who < 0.7 ? vec3(0.08, 0.26, 0.18) : who < 0.85 ? vec3(0.60, 0.40, 0.08) : vec3(0.07);
        vec3 skin = mix(vec3(0.17, 0.085, 0.05), vec3(0.66, 0.42, 0.31), fract(who * 7.3));
        float head = min(0.33, roof - belt - 0.17);
        u = egg(o - vec3(0.14, head - 0.44, 0.0), d, vec3(0.13, 0.32, 0.22), n); if (u < t) { t = u; col = shirt * (0.65 + 0.45 * n.y); }
        u = egg(o - vec3(0.17, head, 0.0), d, vec3(0.1, 0.125, 0.083), n); if (u < t) { t = u; col = (n.y > 0.35 || n.x < -0.25 ? vec3(0.05, 0.032, 0.02) : skin) * (0.8 + 0.3 * n.y); }
      }
    }
    // The dashboard, and the wheel in front of the driver.
    if (vRoom.x < 0.0 || rows < 4.5) {
      float u = egg(p - vec3(first + 1.12, belt - 0.1, 0.0), d, vec3(0.42, 0.14, halfW * 1.1), n); if (u < t) { t = u; col = vec3(0.055) * (0.7 + 0.6 * n.y); }
      vec3 face = normalize(vec3(-0.92, 0.39, 0.0)); vec3 o = vec3(first + 0.62, belt - 0.03, -vGlow.z) - p;
      u = dot(o, face) / dot(d, face); float ring = length(d * u - o);
      if (u > 0.0 && u < t && (abs(ring - 0.17) < 0.016 || ring < 0.05)) col = vec3(0.025);
    }
    return col;
  }`;

/** Seconds, for anything that moves by itself in the shader. */
export const clock = { value: 0 };
/** The rhythm of a walk. Wings hang their own movement on this line. */
export const BEAT = 'float beat = sin(gone * 4.2);';
/** How legs, arms and bodies move with each metre walked, and how eyes blink. Needs `part`, `stride`, `sit` and `who`. */
const GAIT = `
        // Far below nought means standing, with one foot on its way up or down.
        float raised = stride < ${LIFTED}.0 ? ${LIFTED}.0 - stride : 0.0;
        float gone = raised > 0.0 ? 0.0 : stride;
        ${BEAT}
        float swing = beat * 0.42 * part.y;
        // Sitting down: thighs forward, and hands out to the bars.
        if (sit > 0.0) swing = abs(part.y) > 0.9 ? sit * 1.12 + swing * 0.55 : part.y == 0.0 ? 0.0 : sit * 0.72;
        #ifdef PEOPLE
        // Some swing their arms more than others.
        else if (part.z > 1.3 && part.z < 1.5) swing *= 0.65 + 0.6 * fract(coat.w * 5.1);
        #endif
        if (abs(part.y) > 0.9 && transformed.y < 0.5) {
          // The knee folds as the leg comes forward.
          float bend = 0.95 * (raised > 0.0 ? raised * max(0.0, part.y) : max(0.0, cos(gone * 4.2) * part.y) * step(0.001, gone));
          bend = max(bend, sit * 1.35 - swing * 0.25);
          float low = 0.5 - transformed.y; float fore = transformed.x;
          transformed.x = fore * cos(bend) - low * sin(bend);
          transformed.y = 0.5 - low * cos(bend) - fore * sin(bend);
        }
        #ifdef PEOPLE
        // Lids: down for a moment, then up.
        if ((part.z > 1.65 && part.z < 1.75) || (part.z > 2.75 && part.z < 2.85)) {
          float shut = -0.92 * step(fract(uClock * (0.19 + 0.08 * coat.w) + coat.w * 17.3), 0.028);
          vec2 eye = vec2(${EYE.x} + part.y, part.z > 2.0 ? ${(EYE.y - 0.38).toFixed(4)} : ${EYE.y});
          transformed.xy = eye + mat2(cos(shut), sin(shut), -sin(shut), cos(shut)) * (transformed.xy - eye);
        }
        if (part.z > 3.5 && part.w < 1.5) {
          vec2 hub = vec2(-0.02, 0.302); float roll = -gone / 0.3;
          transformed.xy = hub + mat2(cos(roll), sin(roll), -sin(roll), cos(roll)) * (transformed.xy - hub);
        } else
        #endif
        if (part.y != 0.0 && !(part.z > 1.55 && part.z < 2.9)) { float drop = transformed.y - part.z; transformed.x -= sin(swing) * drop; transformed.y = part.z + cos(swing) * drop; }
        #ifdef PEOPLE
        // Long hair and scarf ends swing a little behind the step, and never hang quite still.
        if (part.z > 1.55 && part.z < 1.65 && part.x < 0.5 && position.x < -0.02 && position.y < 1.6) {
          float hang = (1.6 - position.y) / 0.25;
          transformed.z += hang * hang * (0.016 * sin(gone * 4.2 - 0.7) + 0.004 * sin(uClock * 1.7 + coat.w * 40.0));
          transformed.x -= hang * hang * 0.008 * (0.5 - 0.5 * cos(gone * 8.4 - 0.7));
        }
        if (part.z > 0.85 && part.z < 2.5 && sit == 0.0) {
          // Bodies sink as the legs part, lean over the foot that's down, and shoulders turn against the hips.
          transformed.y -= 0.045 * beat * beat;
          transformed.z += 0.016 * cos(gone * 4.2) * smoothstep(0.1, 0.9, transformed.y);
          if (part.z > 1.3 && part.z < 2.5 && !(part.z > 1.55 && part.z < 1.75)) {
            float twist = beat * 0.09 * smoothstep(0.95, 1.4, position.y);
            transformed.x -= transformed.z * twist;
          }
        }
        #endif`;

/** Shadows that walk along with the people who cast them. */
export function gaitShadow(): THREE.MeshDepthMaterial {
  const m = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking });
  m.defines = { PEOPLE: '' };
  m.customProgramCacheKey = () => 'gait-shadow';
  m.onBeforeCompile = (s) => {
    s.uniforms.uClock = clock;
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec4 part; attribute vec4 coat; attribute float stride; const float sit = 0.0; uniform float uClock;').replace('#include <begin_vertex>', `#include <begin_vertex>${GAIT}`);
  };
  return m;
}

/** One material for everything that moves: coats, walking limbs and lights. */
export function moverMaterial(night: { value: number }, coat?: string | { value: THREE.Vector4 }, stride?: { value: number }, sit?: { value: number }, cloth = { value: 0.5 }, aboard = 1, people = !!sit): THREE.MeshStandardMaterial {
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.55, envMapIntensity: 1.2 });
  // Shells are open underneath, so both faces have to cast the shadow.
  m.shadowSide = THREE.DoubleSide;
  const solo = coat !== undefined;
  if (people) m.defines = { ...m.defines, PEOPLE: '' };
  m.customProgramCacheKey = () => `mover-${solo}-${people}`;
  m.onBeforeCompile = (s) => {
    lamplit(s);
    s.uniforms.uNight = night;
    s.uniforms.uAboard = { value: aboard };
    s.uniforms.uClock = clock;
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
      .replace('#include <common>', `#include <common>\nattribute vec4 part; attribute vec3 glow; uniform float uClock; ${kind} vec4 coat; ${kind} float stride; ${solo ? 'uniform' : 'const'} float sit${solo ? '; uniform float cloth' : ' = 0.0'}; varying vec3 vGlow; varying float vShine; varying vec3 vSpot; varying vec3 vRay; varying vec4 vRoom; varying vec2 vWho;`)
      .replace('#include <color_vertex>', `#include <color_vertex>
        if (part.x > 2.5) {
          // Trousers: denim, charcoal, khaki or navy.
          float which = ${solo ? 'cloth' : 'fract(coat.w * 7.3)'};
          vColor.rgb = which < 0.35 ? vec3(0.050, 0.085, 0.155) : which < 0.6 ? vec3(0.030, 0.032, 0.036) : which < 0.8 ? vec3(0.245, 0.190, 0.125) : vec3(0.020, 0.027, 0.055);
          vColor.rgb *= color.rgb;
        } else if (part.x > 1.5) vColor.rgb = color.rgb * mix(vec3(0.115, 0.055, 0.033), vec3(0.640, 0.395, 0.285), coat.w);
        else vColor.rgb *= mix(vec3(1.0), coat.rgb - step(2.0, coat.rgb) * 4.0, part.x);
        vGlow = glow; vShine = part.w; vSpot = position; vRay = vec3(0.0); vRoom = vec4(0.0); vWho = vec2(coat.w, 0.0);
        if (part.w > 1.5) {
          // Look at the window from the car's own point of view.
          mat4 there = modelMatrix;
          #ifdef USE_INSTANCING
            there = modelMatrix * instanceMatrix;
          #endif
          vRoom = vec4(color.rgb, part.z);
          vRay = position - (cameraPosition - there[3].xyz) * mat3(there) / dot(there[0].xyz, there[0].xyz);
        }`)
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        ${GAIT}
        if (part.w < 1.5 && glance != 0.0) { transformed.x -= part.y; transformed.xz = mat2(cos(glance), sin(glance), -sin(glance), cos(glance)) * transformed.xz; transformed.x += part.y; }`,
      )
      .replace(
        '#include <beginnormal_vertex>',
        `float glance = 0.0;
        #ifdef PEOPLE
        if ((part.z > 1.55 && part.z < 1.75) || (part.z > 2.65 && part.z < 2.85)) {
          mat4 there = modelMatrix;
          #ifdef USE_INSTANCING
            there = modelMatrix * instanceMatrix;
          #endif
          // Eyes wander to one side and back, each to their own time; someone close by is worth a look.
          float who = coat.w * 61.7; float t = uClock * 0.21 + who;
          float turn = fract(sin(floor(t) * 12.9898 + who) * 43758.5453) * 2.0 - 1.0;
          float next = fract(sin((floor(t) + 1.0) * 12.9898 + who) * 43758.5453) * 2.0 - 1.0;
          glance = mix(turn * turn * turn, next * next * next, smoothstep(0.82, 1.0, fract(t))) * 0.75;
          // Two people talking take turns to look across.
          float chat = coat.r > 2.0 ? 1.0 : coat.g > 2.0 ? -1.0 : 0.0;
          if (chat != 0.0) glance = mix(glance * 0.4, chat * 0.85, smoothstep(-0.25, 0.35, sin(uClock * 0.55 + chat * 0.9 + coat.b * 9.0)));
          vec3 to = (cameraPosition - there[3].xyz) * mat3(there);
          float way = atan(to.z, to.x);
          float near = smoothstep(5.5, 3.2, distance(cameraPosition.xz, there[3].xz)) * smoothstep(1.35, 0.95, abs(way));
          glance = mix(glance, clamp(way, -0.95, 0.95), near * 0.9);
        }
        #endif
        #include <beginnormal_vertex>
        if (glance != 0.0) objectNormal.xz = mat2(cos(glance), sin(glance), -sin(glance), cos(glance)) * objectNormal.xz;`,
      );
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vGlow; varying float vShine; uniform float uNight;' + ROOM)
      .replace('#include <color_fragment>', 'if (vShine > 1.5) diffuseColor.rgb = room(vSpot, normalize(vRay)) * vec3(0.44, 0.47, 0.47);\nelse { \n#include <color_fragment>\n}')
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = vShine > 1.5 ? 0.05 : mix(0.85, 0.15, vShine);')
      .replace('#include <metalnessmap_fragment>', '#include <metalnessmap_fragment>\nmetalnessFactor = vShine > 1.5 ? 0.0 : vShine * vShine * 0.18;')
      // Polish glints; it shouldn't dazzle, least of all by moonlight.
      // Hair, skin and cloth scatter light; they don't whiten in low sun.
      .replace('#include <opaque_fragment>', '#ifdef PEOPLE\nvec3 bare = (reflectedLight.directSpecular + reflectedLight.indirectSpecular) * 0.75 * (1.0 - smoothstep(0.2, 0.5, vShine));\nreflectedLight.directSpecular *= 1.0 - 0.75 * (1.0 - smoothstep(0.2, 0.5, vShine));\noutgoingLight -= bare;\n#endif\noutgoingLight -= max(reflectedLight.directSpecular - vec3(0.45 * pow(0.12, uNight)), vec3(0.0));\n#include <opaque_fragment>')
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += vShine > 1.5 ? (vRoom.z > 2.5 ? diffuseColor.rgb * vec3(1.0, 0.9, 0.72) * uNight * 0.9 : vec3(0.0)) : vGlow * uNight * 1.7;');
  };
  return m;
}
