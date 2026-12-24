import * as THREE from 'three';
import { toLocal } from '../geo/geometry.ts';
import type { Beyond as Map, Place } from '../geo/types.ts';
import { LIT_ROOMS } from '../scene/facade.ts';
import type { Layer, Moment } from './layer.ts';

/** What arrives over the network, ready to draw. One copy serves every district. */
export interface Far {
  map: Map;
  numbers: Int16Array;
  picture: ImageBitmap;
  /** Where the street lamps are. */
  lamps: ImageBitmap;
}
const cache = new globalThis.Map<string, Promise<Far | null>>();
/** The folder a city's files live in. */
export const cityId = (city: string) => city.toLowerCase().replace(/[^a-z0-9]+/g, '-');
/** Loads the city as seen from afar. Places work without it. */
export function loadFar(city: string): Promise<Far | null> {
  const id = cityId(city);
  let far = cache.get(id);
  if (!far) {
    const from = `/world/cities/${id}`;
    const get = async (name: string) => {
      const r = await fetch(`${from}/${name}`);
      if (!r.ok) throw new Error(`${name} answered ${r.status}`);
      return r;
    };
    const image = (name: string) => get(name).then((r) => r.blob()).then((b) => createImageBitmap(b, { imageOrientation: 'flipY', premultiplyAlpha: 'none' }));
    far = Promise.all([
      get('beyond.json').then((r) => r.json() as Promise<Map>),
      get('beyond.bin').then((r) => new Response(r.body!.pipeThrough(new DecompressionStream('gzip'))).arrayBuffer()),
      image('ground.webp'),
      image('lamps.webp'),
    ]).then(([map, bytes, picture, lamps]) => ({ map, numbers: new Int16Array(bytes), picture, lamps })).catch((e) => {
      console.warn('The rest of the city couldn’t be loaded.', e);
      cache.delete(id);
      return null;
    });
    cache.set(id, far);
  }
  return far;
}

/** Beyond this, distances are squeezed so the far hills stay inside the view. What you see doesn't change. */
const SQUEEZE = `
  uniform vec2 uShift; uniform float uHole;
  varying float vAway; varying vec3 vReal;
  vec3 squeeze(vec3 p) {
    vec3 d = p - cameraPosition; float far = length(d);
    vAway = far; vReal = p;
    float near = far < 8000.0 ? far : 8000.0 + (far - 8000.0) * 0.13;
    return cameraPosition + d * (near / max(far, 0.001));
  }`;
const AIR = `
  varying float vAway; varying vec3 vReal; uniform vec3 uHaze; uniform float uSee, uNightly, uHole, uAwake; uniform sampler2D uLamps;
  float speck(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
  ${LIT_ROOMS}
  vec3 air(vec3 c) { return mix(c, uHaze, 1.0 - exp(-vAway * 1.7 / uSee)); }`;

/** The rest of the city and the hills around it, wherever you're standing. */
export class Beyond implements Layer {
  object = new THREE.Group();
  private u = {
    uShift: { value: new THREE.Vector2() },
    uHaze: { value: new THREE.Color() },
    uSee: { value: 30000 },
    uNightly: { value: 0 },
    uAwake: { value: 1 },
    uLamps: { value: null as THREE.Texture | null },
    /** The part that's built properly, left out of here. */
    uHole: { value: 0 },
  };
  private tiles: { mesh: THREE.Mesh<THREE.InstancedBufferGeometry>; middle: [number, number]; count: number }[] = [];
  private few: boolean;
  private haze: () => THREE.Color;

  constructor(place: Place, { map, numbers, picture, lamps }: Far, haze: () => THREE.Color, few: boolean) {
    this.few = few;
    this.haze = haze;
    const [e0, n0] = toLocal(map.center, ...place.center);
    // Everything here is drawn in the city's own frame, moved so this place is at the middle.
    this.object.position.set(-e0, 0, n0);
    this.u.uShift.value.set(-e0, n0);
    this.u.uHole.value = place.radius;

    const inner = map.wide * map.high;
    const outer = map.around.wide * map.around.high;
    const show = (image: ImageBitmap) => {
      const t = new THREE.Texture(image);
      t.flipY = false;
      t.colorSpace = THREE.SRGBColorSpace;
      t.anisotropy = 8;
      t.generateMipmaps = true;
      t.needsUpdate = true;
      return t;
    };
    const texture = show(picture);
    this.u.uLamps.value = show(lamps);
    this.object.add(this.ground(map, numbers.subarray(0, inner), 0.1, this.streets(texture)));
    this.object.add(this.ground(map.around, numbers.subarray(inner, inner + outer), 1, this.hills()));

    const box = new THREE.BoxGeometry(1, 1, 1).translate(0, 0.5, 0);
    // Nobody looks at the underside.
    box.setIndex([...box.index!.array].filter((_, i) => i < 18 || i >= 24));
    const material = this.blocks();
    for (const t of map.tiles) {
      const g = new THREE.InstancedBufferGeometry();
      g.index = box.index;
      g.setAttribute('position', box.getAttribute('position'));
      g.setAttribute('normal', box.getAttribute('normal'));
      const from = inner + outer + t.from * 8;
      const own = new THREE.InstancedInterleavedBuffer(numbers.subarray(from, from + t.count * 8), 8, 1);
      g.setAttribute('spot', new THREE.InterleavedBufferAttribute(own, 4, 0));
      g.setAttribute('rest', new THREE.InterleavedBufferAttribute(own, 4, 4));
      g.instanceCount = t.count;
      g.boundingSphere = new THREE.Sphere(new THREE.Vector3(t.middle[0], 60, -t.middle[1]), 620);
      const mesh = new THREE.Mesh(g, material);
      this.tiles.push({ mesh, middle: [t.middle[0] - e0, t.middle[1] - n0], count: t.count });
      this.object.add(mesh);
    }
  }

  private ground(grid: { west: number; south: number; step: number; wide: number; high: number }, heights: Int16Array, unit: number, material: THREE.Material): THREE.Mesh {
    const { west, south, step, wide, high } = grid;
    const pos = new Float32Array(wide * high * 3);
    const uv = new Float32Array(wide * high * 2);
    for (let j = 0, i = 0; j < high; j++) for (let k = 0; k < wide; k++, i++) {
      const h = heights[i] * unit;
      // Water runs under the sea, so shores slope down into it.
      pos.set([west + k * step, h > 0 ? h : unit === 1 ? -9 : 0, -(south + j * step)], i * 3);
      uv.set([k / (wide - 1), j / (high - 1)], i * 2);
    }
    const index: number[] = [];
    for (let j = 0; j < high - 1; j++) for (let k = 0; k < wide - 1; k++) {
      const a = j * wide + k;
      const c = [a, a + 1, a + wide + 1, a + wide].map((i) => heights[i]);
      // Skip open water, and anything the other grid covers. Negative means it's not ours.
      if (unit === 1 ? c.every((h) => h <= 0) : c.some((h) => h < 0)) continue;
      index.push(a, a + 1, a + wide + 1, a, a + wide + 1, a + wide);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    g.setIndex(index);
    g.computeVertexNormals();
    const mesh = new THREE.Mesh(g, material);
    mesh.frustumCulled = false;
    return mesh;
  }

  private dress(m: THREE.MeshLambertMaterial, name: string, vertex: [string, string], color: string, glow: string) {
    m.fog = false;
    m.customProgramCacheKey = () => `beyond-${name}`;
    m.onBeforeCompile = (s) => {
      Object.assign(s.uniforms, this.u);
      s.vertexShader = s.vertexShader
        .replace('#include <common>', `#include <common>\n${SQUEEZE}\n${vertex[0]}`)
        .replace('#include <begin_vertex>', `#include <begin_vertex>\n${vertex[1]}\ntransformed = squeeze(transformed + vec3(uShift.x, 0.0, uShift.y)) - vec3(uShift.x, 0.0, uShift.y);`);
      if (name === 'blocks') s.vertexShader = s.vertexShader.replace('#include <beginnormal_vertex>', 'float turn = rest.x / 10000.0; vec3 objectNormal = vec3(normal.x * cos(turn) + normal.z * sin(turn), normal.y, normal.z * cos(turn) - normal.x * sin(turn)); vSide = normal;');
      s.fragmentShader = s.fragmentShader
        .replace('#include <common>', `#include <common>\n${AIR}\n${vertex[0].replace(/attribute[^;]*;/g, '')}`)
        .replace('#include <color_fragment>', `#include <color_fragment>\n${color}`)
        .replace('#include <opaque_fragment>', `${glow}\noutgoingLight = air(outgoingLight);\n#include <opaque_fragment>`);
    };
    return m;
  }
  private streets(map: THREE.Texture) {
    return this.dress(new THREE.MeshLambertMaterial({ map, alphaTest: 0.5, polygonOffset: true, polygonOffsetFactor: 2, polygonOffsetUnits: 2 }), 'streets', ['', ''], 'if (length(vReal.xz) < uHole) discard;',
      `outgoingLight += vec3(1.0, 0.66, 0.34) * texture2D(uLamps, vMapUv).r * uNightly * 0.85;`);
  }
  private hills() {
    return this.dress(new THREE.MeshLambertMaterial({ color: '#ffffff' }), 'hills', ['varying float vSlope;', 'vSlope = normal.y;'],
      `if (length(vReal.xz) < uHole) discard;
       float patchy = speck(floor(vReal.xz / 260.0)) * 0.5 + speck(floor(vReal.xz / 90.0)) * 0.3 + sin(vReal.x * 0.0031 + sin(vReal.z * 0.0023) * 2.0) * 0.25;
       vec3 grass = mix(vec3(0.215, 0.195, 0.095), vec3(0.120, 0.135, 0.060), smoothstep(0.1, 0.9, patchy));
       vec3 wood = vec3(0.040, 0.062, 0.030);
       vec3 land = mix(grass, wood, smoothstep(0.45, 0.8, patchy + (1.0 - vSlope) * 2.2));
       float urban = smoothstep(95.0, 25.0, vReal.y) * smoothstep(0.93, 0.985, vSlope);
       vec3 roofs = mix(vec3(0.20, 0.19, 0.175), vec3(0.36, 0.345, 0.32), speck(floor(vReal.xz / 38.0)));
       roofs = mix(roofs, wood, step(0.7, speck(floor(vReal.xz / 55.0) + 7.0)) * 0.8);
       diffuseColor.rgb = mix(land, roofs, urban);
       if (vReal.y < 1.0) diffuseColor.rgb = vec3(0.17, 0.15, 0.115);`,
      `vec2 lamp = vReal.xz / 70.0; float blur = smoothstep(0.15, 0.6, max(fwidth(lamp.x), fwidth(lamp.y)));
       float on = step(0.6, speck(floor(lamp))) * smoothstep(0.3, 0.05, length(fract(lamp) - 0.5));
       outgoingLight += vec3(1.0, 0.7, 0.42) * smoothstep(240.0, 20.0, vReal.y) * uNightly * mix(on * 0.9, 0.035 + 0.05 * speck(floor(vReal.xz / 420.0)), blur);`);
  }
  private blocks() {
    return this.dress(new THREE.MeshLambertMaterial({ color: '#ffffff' }), 'blocks', [
      'attribute vec4 spot; attribute vec4 rest; varying vec3 vSide; varying vec3 vPaint; varying float vSeed; varying vec3 vWall;',
      `float a = rest.x / 10000.0; vec2 size = spot.zw / 10.0; vec2 at = spot.xy / 2.0;
       float low = rest.y / 10.0, top = rest.z / 10.0;
       vec2 q = position.xz * size;
       transformed = vec3(at.x + q.x * cos(a) + q.y * sin(a), mix(low, top, position.y), -at.y + q.y * cos(a) - q.x * sin(a));
       // Drawn properly where you are.
       if (length(vec2(at.x + uShift.x, -at.y + uShift.y)) < uHole) transformed = vec3(0.0, -99999.0, 0.0);
       float p = rest.w < 0.0 ? rest.w + 65536.0 : rest.w;
       vPaint = pow(vec3(floor(p / 2048.0) / 31.0, floor(mod(p, 2048.0) / 32.0) / 63.0, mod(p, 32.0) / 31.0), vec3(2.2));
       vSeed = fract(at.x * 0.137 + at.y * 0.311);
       vWall = vec3(abs(normal.x) > 0.5 ? q.y : q.x, transformed.y - low, top - low);`],
      `vec2 pane = vWall.xy / vec2(3.1, 3.6); vec2 w = fract(pane); vec2 px = fwidth(pane);
       float far = smoothstep(0.3, 0.95, max(px.x, px.y));
       float hole = step(0.28, w.x) * step(w.x, 0.76) * step(0.25, w.y) * step(w.y, 0.78);
       float wall = step(vSide.y, 0.5);
       vec3 roof = mix(vec3(0.27), vec3(0.46, 0.45, 0.43), vSeed);
       diffuseColor.rgb = mix(roof, vPaint * mix(mix(1.0, 0.22, hole), 0.8, far), wall);`,
      `float seed = floor(vSeed * 971.0); float home = step(vWall.z, 26.0);
       // Offices light whole floors, homes one window at a time, as they do close up.
       float chance = home > 0.5 ? 0.42 : mix(0.10, 0.78, step(0.74, wHash(vec3(floor(pane.y / 2.0), seed, 11.0))));
       if (home < 0.5) chance = mix(chance, 0.28, smoothstep(0.35, 0.9, px.y));
       vec2 room = vec2(pane.x / (home > 0.5 ? 1.0 : 3.0), pane.y);
       float lit = litRooms(room + 0.0001, fwidth(room), seed, chance * uAwake) * wall;
       vec3 warm = mix(vec3(1.0, 0.60, 0.28), vec3(1.0, 0.80, 0.54), home > 0.5 ? vSeed * 0.7 : 0.8);
       outgoingLight += warm * uNightly * lit * mix(hole, 0.40, far) * 0.95;`);
  }

  update({ weather, night, focus, camera, awake }: Moment) {
    this.u.uHaze.value.copy(this.haze());
    this.u.uSee.value = Math.min(45_000, Math.max(200, weather?.visibility ?? 30_000));
    this.u.uNightly.value = night;
    this.u.uAwake.value = awake;
    const spread = this.few ? 0.45 : 1;
    // From higher up more of it is in view.
    const reach = 1 + Math.min(1, Math.max(0, camera.position.y - 40) / 400);
    for (const { mesh, middle, count } of this.tiles) {
      const away = Math.hypot(middle[0] - focus.x, middle[1] + focus.z) / reach;
      const share = away < 1800 ? 1 : away < 3200 ? 0.6 : away < 5200 ? 0.3 : 0.14;
      mesh.geometry.instanceCount = Math.ceil(count * share * spread);
      mesh.visible = away - 600 < this.u.uSee.value;
    }
  }
}
