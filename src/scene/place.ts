import * as THREE from 'three';
import { circle } from '../geo/geometry.ts';
import { slopeAt } from '../geo/terrain.ts';
import type { Building, Features, Place, Terrain } from '../geo/types.ts';
import { bridgeLanes, bridgeMeshes } from './bridge.ts';
import { at, flat, WATER_Y, type City, type Shape } from './build.ts';
import { facadeMaterial } from './facade.ts';
import { billows } from './noise.ts';
import { carShape, merge, moverMaterial, paint, personShape } from './shapes.ts';
import { Solids } from './solids.ts';
import { treeMaterial, treeShape } from './tree.ts';
import { bustle, carLanes, hash, poseAt, walkLanes, type Lane } from '../sim/movers.ts';
import { sunFrom } from '../sim/sun.ts';
import type { Weather } from '../sim/weather.ts';

const palette = (colors: string[]) => colors.map((c) => new THREE.Color(c));

const CARS = palette(['#f4f5f6', '#2b2f36', '#8b939c', '#c8ccd0', '#3a5f94', '#a6362f', '#e8b83a']);
const COATS = palette(['#36506e', '#8c4a3e', '#4d6b52', '#e0d6c4', '#2c2c31', '#b98a4a', '#7a6a8c']);
const CAR_RANGE = 700;
const WALKER_RANGE = 260;

const MAX_CARS = 500;
const MAX_WALKERS = 700;

function unpack(shape: Shape): THREE.BufferGeometry {
  const g = new THREE.BufferGeometry();
  for (const [name, a] of Object.entries(shape)) g.setAttribute(name, new THREE.BufferAttribute(a.array, a.size, a.normalized));
  return g;
}

export class PlaceScene {
  scene = new THREE.Scene();
  camera = new THREE.PerspectiveCamera(58, 1, 0.4, 5000);
  place: Place;
  /** Sun height above the horizon, in degrees. */
  sunAltitude = 0;
  private features: Features;
  private solids: Solids;
  private city: City;
  private terrain: Terrain;
  private buildingMeshes: THREE.Mesh[];
  private sun = new THREE.DirectionalLight('#ffffff', 3);
  private sky = new THREE.HemisphereLight('#ffffff', '#8a8f86', 1);
  private night = { value: 0 };
  private awake = { value: 1 };
  private dome = {
    top: { value: new THREE.Color() }, horizon: { value: new THREE.Color() },
    sun: { value: new THREE.Vector3() }, glow: { value: 1 }, stars: { value: 0 },
    noise: { value: billows() }, cloud: { value: 0 }, drift: { value: 0 }, cloudLight: { value: new THREE.Color() },
  };
  private cars: THREE.InstancedMesh;
  private people: THREE.InstancedMesh;
  private carLanes: Lane[];
  private walkLanes: Lane[];
  private rain: THREE.LineSegments;
  private rainFall = { value: 0 };
  private waves = { value: 0 };
  private chop = { value: 1 };
  private water: THREE.MeshStandardMaterial;

  constructor(place: Place, f: Features, terrain: Terrain, city: City) {
    this.place = place;
    this.terrain = terrain;
    this.features = f;
    this.solids = new Solids(place, f, terrain);
    this.city = city;

    this.scene.fog = new THREE.Fog('#ffffff', 100, 3000);
    this.addSky();
    this.water = this.waterMaterial();
    this.addGround();
    this.buildingMeshes = this.addBuildings();
    this.addTrees();
    this.addLamps();

    const bridges = f.bridges ?? [];
    for (const b of bridges) this.scene.add(...bridgeMeshes(b, (e, n) => this.ground(e, n), this.night));
    this.carLanes = [...carLanes(f.roads), ...bridgeLanes(bridges)];
    this.walkLanes = walkLanes(f.roads);
    this.cars = this.addInstances(carShape(), MAX_CARS);
    this.people = this.addInstances(personShape(), MAX_WALKERS);
    this.rain = this.addRain();

    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(4096, 4096);
    Object.assign(this.sun.shadow.camera, { left: -300, right: 300, top: 300, bottom: -300, near: 1, far: 1800 });
    this.sun.shadow.bias = -0.0004;
    this.sun.shadow.normalBias = 0.4;
    this.scene.add(this.sun, this.sun.target, this.sky);
  }

  ground(east: number, north: number): number {
    return this.solids.ground(east, north);
  }
  solidAt(east: number, north: number, height: number): Building | null {
    return this.solids.solidAt(east, north, height);
  }
  canStand(east: number, north: number): boolean {
    return this.solids.canStand(east, north);
  }

  private addBuildings(): THREE.Mesh[] {
    const material = facadeMaterial({ night: this.night, awake: this.awake, top: this.dome.top, horizon: this.dome.horizon });
    return this.city.buildings.map((b) => {
      const mesh = new THREE.Mesh(unpack(b.shape), material);
      mesh.castShadow = mesh.receiveShadow = true;
      mesh.userData.owners = b.owners;
      this.scene.add(mesh);
      return mesh;
    });
  }

  /** The bay: two layers of ripples, reflecting the sky more as you look across it. */
  private waterMaterial(): THREE.MeshStandardMaterial {
    const m = new THREE.MeshStandardMaterial({ color: '#16384a', roughness: 0.16 });
    m.onBeforeCompile = (s) => {
      Object.assign(s.uniforms, { uNoise: { value: billows() }, uTime: this.waves, uTop: this.dome.top, uHorizon: this.dome.horizon, uChop: this.chop });
      s.vertexShader = s.vertexShader
        .replace('#include <common>', '#include <common>\nvarying vec3 vSea;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\nvSea = position;');
      s.fragmentShader = s.fragmentShader
        .replace(
          '#include <common>',
          `#include <common>
          varying vec3 vSea; uniform sampler2D uNoise; uniform float uTime, uChop; uniform vec3 uTop, uHorizon;
          float swell(vec2 p) {
            return texture2D(uNoise, p / 61.0 + uTime * vec2(0.006, 0.004)).r + 0.6 * texture2D(uNoise, p / 23.0 - uTime * vec2(0.011, -0.007)).r + 0.3 * texture2D(uNoise, p.yx / 7.0 + uTime * vec2(0.03, 0.02)).r;
          }`,
        )
        .replace(
          '#include <normal_fragment_maps>',
          `vec2 q = vSea.xz; float far = length(vSea - cameraPosition); float e = 0.35 + far * 0.004;
          float h0 = swell(q);
          vec3 ripple = normalize(vec3(h0 - swell(q + vec2(e, 0.0)), e / (0.9 * uChop) , h0 - swell(q + vec2(0.0, e))));
          ripple = normalize(mix(ripple, vec3(0.0, 1.0, 0.0), smoothstep(300.0, 2600.0, far) * 0.8));
          normal = normalize((viewMatrix * vec4(ripple, 0.0)).xyz);`,
        )
        .replace(
          '#include <opaque_fragment>',
          `vec3 look = normalize(vSea - cameraPosition);
          vec3 up = reflect(look, ripple); up.y = abs(up.y);
          vec3 above = mix(uHorizon, uTop, pow(clamp(up.y, 0.0, 1.0), 0.5));
          float skim = 0.03 + 0.85 * pow(1.0 - max(dot(-look, ripple), 0.0), 4.0);
          outgoingLight = mix(reflectedLight.directDiffuse + reflectedLight.indirectDiffuse, above, skim) + reflectedLight.directSpecular * 0.7;
          #include <opaque_fragment>`,
        );
    };
    return m;
  }

  private addSky() {
    const material = new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      fog: false,
      uniforms: this.dome,
      vertexShader: 'varying vec3 vP; void main() { vP = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: `
        uniform vec3 top, horizon, sun, cloudLight; uniform float glow, stars, cloud, drift; uniform sampler2D noise; varying vec3 vP;
        float hash(vec3 p) { return fract(sin(dot(p, vec3(12.99, 78.23, 37.72))) * 43758.55); }
        void main() {
          vec3 d = normalize(vP);
          vec3 c = mix(horizon, top, pow(clamp(d.y, 0.0, 1.0), 0.55));
          float s = max(dot(d, sun), 0.0);
          // A low sun sets fire to its own side of the sky, and leaves the other side blue.
          float low = smoothstep(0.32, 0.0, sun.y) * glow;
          float towards = pow(max(dot(normalize(d.xz + 0.0001), normalize(sun.xz + 0.0001)), 0.0), 2.5);
          vec3 ember = mix(vec3(1.0, 0.46, 0.16), vec3(0.95, 0.40, 0.42), smoothstep(0.02, 0.42, d.y));
          c = mix(c, ember, low * towards * exp(-max(d.y, 0.0) * 4.2) * 0.85);
          c += vec3(1.0, 0.72, 0.42) * (pow(s, 8.0) * 0.18 + pow(s, 900.0) * 3.0) * glow;
          c += step(0.9985, hash(floor(d * 210.0))) * stars * smoothstep(0.02, 0.3, d.y) * 0.8;
          if (d.y > 0.01) {
            vec2 p = d.xz / (d.y + 0.16) * 0.11 + vec2(drift, drift * 0.4);
            float n = texture2D(noise, p).r * 0.6 + texture2D(noise, p * 2.7 + 0.3).r * 0.28 + texture2D(noise, p * 6.3).r * 0.12;
            float lit = n - texture2D(noise, p + sun.xz * 0.02).r * 0.6 - 0.2;
            float a = smoothstep(0.80 - cloud * 0.62, 1.0 - cloud * 0.55, n) * smoothstep(0.01, 0.16, d.y);
            vec3 near = mix(cloudLight, horizon * 1.05, smoothstep(0.5, 0.0, d.y) * 0.7) + vec3(1.0, 0.5, 0.25) * pow(s, 5.0) * glow * 0.35;
            near = mix(near, ember * 1.1, low * towards * exp(-d.y * 3.0) * 0.6);
            c = mix(c, near * (0.82 + 0.5 * clamp(lit + 0.2, 0.0, 0.5)), a * 0.92);
          }
          gl_FragColor = vec4(c, 1.0);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
    });
    const dome = new THREE.Mesh(new THREE.SphereGeometry(4000, 32, 24), material);
    dome.frustumCulled = false;
    dome.onBeforeRender = (_r, _s, camera) => dome.position.setFromMatrixPosition(camera.matrixWorld);
    this.scene.add(dome);
  }

  private addGround() {
    const { radius } = this.place;
    // Everything past the edge is blank: that part of Earth isn't built yet.
    const blank = new THREE.Mesh(
      new THREE.RingGeometry(radius, 7000, 128).rotateX(-Math.PI / 2),
      new THREE.MeshStandardMaterial({ color: '#eef3f8', roughness: 1 }),
    );
    blank.position.y = -0.05;
    const grid: number[] = [];
    for (let i = -5000; i <= 5000; i += 50) {
      const inside = Math.sqrt(Math.max(0, radius * radius - i * i));
      for (const s of [-1, 1]) grid.push(i, 0, s * inside, i, 0, s * 5000, s * inside, 0, i, s * 5000, 0, i);
    }
    const lines = new THREE.LineSegments(
      new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(grid, 3)),
      new THREE.LineBasicMaterial({ color: '#b5c6d8' }),
    );
    const water = new THREE.Mesh(flat([circle(radius)], WATER_Y), this.water);
    const bank = new THREE.Mesh(
      new THREE.CylinderGeometry(radius, radius, -WATER_Y, 128, 1, true).translate(0, WATER_Y / 2, 0),
      new THREE.MeshStandardMaterial({ color: '#dbe5ee', side: THREE.BackSide, roughness: 1 }),
    );

    const material = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95 });
    material.onBeforeCompile = (s) => {
      s.uniforms.uNoise = { value: billows() };
      s.vertexShader = s.vertexShader
        .replace('#include <common>', '#include <common>\nattribute float kind; varying float vKind; varying vec2 vGround;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\nvKind = kind; vGround = position.xz;');
      s.fragmentShader = s.fragmentShader
        .replace('#include <common>', '#include <common>\nvarying float vKind; varying vec2 vGround; uniform sampler2D uNoise;')
        .replace(
          '#include <color_fragment>',
          `#include <color_fragment>
          float coarse = texture2D(uNoise, vGround / 47.0).r - 0.5;
          float fine = texture2D(uNoise, vGround / 5.3).r - 0.5;
          if (vKind > 2.5) {
            float blade = texture2D(uNoise, vGround / vec2(2.3, 1.7)).r - 0.5;
            float closeUp = 1.0 - smoothstep(0.01, 0.05, fwidth(vGround.x));
            diffuseColor.rgb *= 1.0 + coarse * 0.5 + fine * 0.45 + blade * 0.3 * closeUp;
            diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(1.25, 1.08, 0.8), clamp(coarse + 0.4, 0.0, 1.0) * 0.6);
          } else if (vKind > 1.5) {
            vec2 t = vGround / 1.2; vec2 w = fwidth(t) + 0.0001;
            vec2 j = smoothstep(vec2(0.02) + w, vec2(0.0), min(fract(t), 1.0 - fract(t)));
            float shown = 1.0 - smoothstep(0.03, 0.2, max(w.x, w.y));
            float slab = fract(sin(dot(floor(t), vec2(12.98, 78.23))) * 43758.5);
            diffuseColor.rgb *= 1.0 + coarse * 0.2 + fine * 0.08 + ((slab - 0.5) * 0.09 - max(j.x, j.y) * 0.2) * shown;
          } else if (vKind > 0.5) {
            diffuseColor.rgb *= 1.0 + coarse * 0.3 + fine * 0.2;
          }`,
        );
    };
    const meshes = this.city.ground.map((g) => new THREE.Mesh(unpack(g), material));
    const sides = new THREE.Mesh(unpack(this.city.edges), new THREE.MeshStandardMaterial({ color: '#8d857a', roughness: 1, side: THREE.DoubleSide }));
    for (const m of [sides, water, blank, ...meshes]) m.receiveShadow = true;
    this.scene.add(blank, lines, water, bank, sides, ...meshes);
  }

  private addTrees() {
    const mesh = new THREE.InstancedMesh(treeShape(), treeMaterial(), Math.max(1, this.features.trees.length));
    mesh.count = this.features.trees.length;
    const o = new THREE.Object3D();
    this.features.trees.forEach((t, i) => {
      o.position.copy(at(t, this.ground(...t)));
      o.rotation.y = hash(i) * 6;
      o.scale.setScalar(0.75 + hash(i + 50) * 0.6);
      o.updateMatrix();
      mesh.setMatrixAt(i, o.matrix);
      mesh.setColorAt(i, new THREE.Color().setHSL(0.16 + 0.08 * hash(i + 9), 0.3, 0.62 + 0.3 * hash(i + 20)));
    });
    mesh.castShadow = mesh.receiveShadow = true;
    this.scene.add(mesh);
  }

  private addInstances(shape: THREE.BufferGeometry, max: number) {
    shape.setAttribute('coat', new THREE.InstancedBufferAttribute(new Float32Array(max * 3), 3));
    shape.setAttribute('stride', new THREE.InstancedBufferAttribute(new Float32Array(max), 1));
    const mesh = new THREE.InstancedMesh(shape, moverMaterial(this.night), max);
    mesh.castShadow = true;
    mesh.frustumCulled = false;
    this.scene.add(mesh);
    return mesh;
  }

  /** Lamps along both kerbs, kept clear of buildings and other streets. */
  private addLamps() {
    const { lamps: spots } = this.city;
    if (!spots.length) return;
    const dark = '#2f3a40';
    const shape = merge([
      paint(new THREE.CylinderGeometry(0.06, 0.1, 6.4, 8).translate(0, 3.2, 0), dark),
      paint(new THREE.CylinderGeometry(0.16, 0.2, 0.7, 8).translate(0, 0.35, 0), dark),
      paint(new THREE.BoxGeometry(1.7, 0.08, 0.08).translate(0.8, 6.35, 0), dark),
      paint(new THREE.BoxGeometry(0.6, 0.1, 0.26).translate(1.5, 6.32, 0), dark),
    ]);
    const poles = new THREE.InstancedMesh(shape, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.6 }), spots.length);
    const glowing = (fragmentShader: string) =>
      new THREE.ShaderMaterial({
        uniforms: { night: this.night },
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(position, 1.0); }',
        fragmentShader,
      });
    const bulbs = new THREE.InstancedMesh(
      new THREE.BoxGeometry(0.5, 0.06, 0.2).translate(1.5, 6.25, 0),
      glowing('uniform float night; void main() { gl_FragColor = vec4(1.0, 0.86, 0.62, night); }'),
      spots.length,
    );
    const pools = new THREE.InstancedMesh(
      new THREE.PlaneGeometry(17, 17).rotateX(-Math.PI / 2).translate(1.8, 0.4, 0),
      glowing('uniform float night; varying vec2 vUv; void main() { float d = 1.0 - min(1.0, length(vUv - 0.5) * 2.0); gl_FragColor = vec4(vec3(1.0, 0.72, 0.40) * d * d * 0.8 * night, 1.0); }'),
      spots.length,
    );
    const o = new THREE.Object3D();
    spots.forEach(({ p, turn }, i) => {
      o.position.copy(at(p, this.ground(...p)));
      o.rotation.set(0, turn, 0);
      o.updateMatrix();
      for (const m of [poles, bulbs]) m.setMatrixAt(i, o.matrix);
      // The light on the ground leans with the hill.
      const s = slopeAt(this.terrain, ...p);
      o.quaternion.premultiply(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), new THREE.Vector3(s[0], s[1], -s[2])));
      o.updateMatrix();
      pools.setMatrixAt(i, o.matrix);
    });
    poles.castShadow = true;
    this.scene.add(poles, bulbs, pools);
  }

  private addRain() {
    const pos: number[] = [];
    const tip: number[] = [];
    for (let i = 0; i < 5000; i++) {
      const p = [(hash(i) - 0.5) * 80, hash(i + 0.3) * 40, (hash(i + 0.7) - 0.5) * 80];
      pos.push(...p, ...p);
      tip.push(0, 1);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('tip', new THREE.Float32BufferAttribute(tip, 1));
    const m = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      uniforms: { fall: this.rainFall },
      vertexShader: `uniform float fall; attribute float tip;
        void main() { vec3 p = position; p.y = mod(p.y - fall * 16.0, 40.0) - 12.0 + tip * 0.55; gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0); }`,
      fragmentShader: 'void main() { gl_FragColor = vec4(0.8, 0.87, 0.95, 0.38); }',
    });
    const lines = new THREE.LineSegments(g, m);
    lines.frustumCulled = false;
    lines.visible = false;
    this.scene.add(lines);
    return lines;
  }

  /** Moves the world to a moment in time, under the given weather. */
  update(time: Date, localHour: number, weather: Weather | null, focus: THREE.Vector3) {
    const s = sunFrom(...this.place.center, time);
    this.sunAltitude = s.altitude;
    const day = THREE.MathUtils.smoothstep(s.altitude, -6, 12);
    const low = 1 - THREE.MathUtils.smoothstep(Math.abs(s.altitude), 2, 16);
    const cloud = weather?.cloud ?? 0.2;

    const dir = new THREE.Vector3(s.east, s.up, -s.north);
    this.dome.sun.value.copy(dir);
    this.dome.glow.value = (1 - cloud * 0.85) * THREE.MathUtils.smoothstep(s.altitude, -8, 1);
    this.dome.stars.value = (1 - THREE.MathUtils.smoothstep(s.altitude, -14, -5)) * (1 - cloud);
    const mix = (a: string, b: string, t: number) => new THREE.Color(a).lerp(new THREE.Color(b), t);
    this.dome.cloud.value = cloud;
    this.dome.drift.value = ((time.getTime() / 1000) * (2 + (weather?.wind ?? 8)) * 0.000004) % 1;
    this.dome.cloudLight.value.copy(mix('#232c40', '#f4f7fa', day).lerp(new THREE.Color('#eba08c'), low * 0.42 * (1 - cloud * 0.5))).multiplyScalar(1 - cloud * 0.22);
    const grey = mix('#2a3040', '#b9c4ce', day);
    this.dome.top.value.copy(mix('#0a1330', '#3f86d6', day).lerp(grey, cloud * 0.55));
    this.dome.horizon.value.copy(
      mix('#3d4668', '#cfe4f5', day).lerp(new THREE.Color('#e3a59a'), low * 0.5 * (1 - cloud * 0.6)).lerp(grey, cloud * 0.4),
    );

    // After dark the same light stands in for the moon.
    const up = s.altitude > -1;
    this.sun.color.set(up ? '#fff3e0' : '#9db6e8').lerp(new THREE.Color('#ff9d5c'), up ? low * 0.7 : 0);
    this.sun.intensity = up ? 3.4 * THREE.MathUtils.smoothstep(s.altitude, -1, 9) * (1 - cloud * 0.75) + 0.05 : 0.45 * (1 - cloud * 0.6);
    const from = up ? dir.clone() : new THREE.Vector3(0.45, 0.75, 0.35).normalize();
    from.y = Math.max(from.y, 0.06);
    this.sun.position.copy(focus).addScaledVector(from.normalize(), 700);
    this.sun.target.position.copy(focus);
    this.sky.color.copy(this.dome.top.value).lerp(new THREE.Color('#fff8ee'), 0.68);
    this.sky.groundColor.set('#8d8a80').multiplyScalar(0.35 + day * 0.65);
    this.sky.intensity = 0.8 + day * (0.95 + cloud * 0.75);
    this.awake.value = localHour < 5 ? 0.5 : localHour > 21 ? THREE.MathUtils.lerp(0.95, 0.65, (localHour - 21) / 3) : 0.95;
    this.night.value = 1 - THREE.MathUtils.smoothstep(s.altitude, -4, 6);

    const seen = THREE.MathUtils.clamp(weather?.visibility ?? 20_000, 150, 20_000);
    const fog = this.scene.fog as THREE.Fog;
    fog.color.copy(this.dome.horizon.value);
    fog.far = Math.min(3200, seen);
    fog.near = fog.far * 0.12;

    this.rain.visible = (weather?.rain ?? 0) > 0;
    this.rain.position.copy(this.camera.position);
    this.rainFall.value = (performance.now() / 1000) % 1000;
    this.waves.value = (performance.now() / 1000) % 3600;
    this.chop.value = 0.5 + Math.min(1.2, (weather?.wind ?? 8) / 25);

    const seconds = time.getTime() / 1000;
    const busy = bustle(localHour);
    this.move(this.cars, this.carLanes, CARS, CAR_RANGE, focus, seconds, busy, 0.25);
    this.move(this.people, this.walkLanes, COATS, WALKER_RANGE, focus, seconds, busy * ((weather?.rain ?? 0) > 0 ? 0.5 : 1), 0.1);
  }

  private pose = new THREE.Object3D();
  private move(mesh: THREE.InstancedMesh, lanes: Lane[], colors: THREE.Color[], range: number, focus: THREE.Vector3, seconds: number, busy: number, y: number) {
    const max = mesh.instanceMatrix.count;
    const stride = mesh.geometry.getAttribute('stride');
    const coat = mesh.geometry.getAttribute('coat');
    let n = 0;
    for (const l of lanes) {
      if (Math.hypot(l.middle[0] - focus.x, l.middle[1] + focus.z) - l.reach > range) continue;
      for (let i = 0; i < l.count && n < max; i++) {
        const p = poseAt(l, i, seconds, busy);
        if (!p) continue;
        const [de, dn] = [Math.cos(p.angle), Math.sin(p.angle)];
        const rise = p.up !== undefined ? 0 : (this.ground(p.east + de, p.north + dn) - this.ground(p.east - de, p.north - dn)) / 2;
        this.pose.position.set(p.east, y + (p.up ?? this.ground(p.east, p.north)), -p.north);
        this.pose.rotation.set(0, p.angle, mesh === this.cars ? Math.atan(rise) : 0, 'YXZ');
        this.pose.scale.setScalar(Math.max(0.001, p.scale));
        this.pose.updateMatrix();
        const c = colors[Math.floor(hash(l.seed * 3.7 + i) * colors.length)];
        coat.setXYZ(n, c.r, c.g, c.b);
        stride.setX(n, p.along);
        mesh.setMatrixAt(n++, this.pose.matrix);
      }
    }
    mesh.count = n;
    mesh.instanceMatrix.needsUpdate = stride.needsUpdate = coat.needsUpdate = true;
  }

  private ray = new THREE.Raycaster();
  pick(x: number, y: number): Building | null {
    this.ray.setFromCamera(new THREE.Vector2(x, y), this.camera);
    const hit = this.ray.intersectObjects(this.buildingMeshes)[0];
    if (!hit) return null;
    const owner = (hit.object.userData.owners as { end: number; index: number }[]).find((o) => hit.faceIndex! < o.end);
    return this.features.buildings[owner?.index ?? -1] ?? null;
  }
}
