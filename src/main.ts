import '@fontsource-variable/gabarito';
import './style.css';
import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { N8AOPass } from 'n8ao';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { EARTH_AREA_KM2, toLatLon, toLocal } from './geo/geometry.ts';
import type { Building, Details, Features, Place, Point, RouteKind, StreetTrees, Terrain } from './geo/types.ts';
import { addQuarters } from './geo/presidio.ts';
import { addRecords, addStores, lowerSheds, recordOf } from './geo/records.ts';
import { levelQuay } from './play/spots.ts';
import { loadFar, type Far } from './modules/beyond.ts';
import { scoped } from './scope.ts';
import { aboutHtml, homeTitle, titleOf } from './about.ts';
import type { Ride } from './modules/transit.ts';
import type { Line } from './sim/transit.ts';
import type { City, Coming, Kerbs, Laid } from './scene/build.ts';
import { Clouds } from './scene/clouds.ts';
import { Globe } from './scene/globe.ts';
import { loadSurfaces } from './scene/materials.ts';
import { PlaceScene } from './scene/place.ts';
import { type Sculpted, takeIn } from './modules/figures.ts';
import { Walker, type Travel } from './scene/walker.ts';
import { play } from './ui/play.ts';
import { storyOf } from './ui/history.ts';
import { Sound } from './sound.ts';
import { store } from './ui/dom.ts';
import { CHOSEN, fetchWeather, type Weather } from './sim/weather.ts';
import { LandCover } from './geo/cover.ts';
import { loadAbout, loadCover, loadDetails, loadFeatures, loadPlaces, loadRecords, loadTerrain, loadTrees } from './world.ts';

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
const { smoothstep, lerp, clamp } = THREE.MathUtils;
const canvas = $<HTMLCanvasElement>('view');
const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;

function problem(text: string) {
  $('problem').textContent = text;
  $('problem').hidden = false;
}

/** Clocks are slow to set up and asked for every frame, so each is made once. */
const clocks = new Map<string, Intl.DateTimeFormat>();
function clock(timeZone: string, language: string | undefined, hour: '2-digit' | 'numeric') {
  const key = `${timeZone} ${hour}`;
  let c = clocks.get(key);
  if (!c) clocks.set(key, (c = new Intl.DateTimeFormat(language, { timeZone, hour, minute: '2-digit' })));
  return c;
}
let told = { zone: '', minute: NaN, value: 0 };
function localMinutes(place: Place, time: Date): number {
  const minute = Math.floor(time.getTime() / 60_000);
  if (told.minute === minute && told.zone === place.timezone) return told.value;
  const parts = clock(place.timezone, 'en-GB', '2-digit').formatToParts(time);
  const get = (type: string) => Number(parts.find((p) => p.type === type)!.value);
  told = { zone: place.timezone, minute, value: (get('hour') % 24) * 60 + get('minute') };
  return told.value;
}
const clockText = (place: Place, time: Date) =>
  clock(place.timezone, undefined, 'numeric').format(time);

const buildAway = (place: Place, features: Features, terrain: Terrain, details: Details | null): Coming => {
  let sent = Promise.resolve();
  const build = <T>(part: 'houses' | 'more houses' | 'roads' | 'kerbs') => new Promise<T>((done, fail) => {
    // It closes itself, once it has also kept a copy for next time.
    const worker = new Worker(new URL('./scene/build.worker.ts', import.meta.url), { type: 'module' });
    const failed = (why: string) => fail(new Error(`The city couldn’t be built: ${why}`));
    worker.onmessage = ({ data }) => {
      if (data.failed) failed(data.failed);
      // Copying the map over takes a moment, so each worker gets a frame of its own.
      else if (data.asks) sent = sent.then(nextFrame).then(() => worker.postMessage({ features, terrain, props: details?.props }));
      else done(data);
    };
    worker.onerror = (e) => {
      worker.terminate();
      failed(e.message);
    };
    worker.postMessage({ part, place });
  });
  const kerbs = build<Kerbs>('kerbs');
  const roads = build<Laid>('roads');
  const houses = Promise.all([build<Pick<City, 'buildings'>>('houses'), build<Pick<City, 'buildings'>>('more houses')]).then((made) => made.flatMap((m) => m.buildings));
  return { kerbs, roads, houses, crowd: gather() };
};

/** Soft shade in corners, and lights that glow after dark. Phones skip both to stay smooth. */
function afterglow(renderer: THREE.WebGLRenderer, scene: THREE.Scene, camera: THREE.PerspectiveCamera) {
  if (matchMedia('(pointer: coarse)').matches) return null;
  const composer = new EffectComposer(renderer, new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType }));
  const shade = new N8AOPass(scene, camera, 1, 1);
  Object.assign(shade.configuration, { aoRadius: 4, distanceFalloff: 1, intensity: 1.8, halfRes: true, gammaCorrection: false });
  // Stands in for the shading when that's switched off.
  const plain = new RenderPass(scene, camera);
  const bloom = new UnrealBloomPass(new THREE.Vector2(256, 256), 0.4, 0.55, 0.82);
  composer.addPass(shade);
  composer.addPass(plain);
  composer.addPass(bloom);
  composer.addPass(new OutputPass());
  /** Edges are smoothed only where the scene itself is drawn. Anywhere after that it costs time and changes nothing. */
  const smooth = (shaded: boolean) => {
    for (const [target, samples] of [[shade.beautyRenderTarget, shaded ? 4 : 0], [composer.renderTarget1, shaded ? 0 : 4], [composer.renderTarget2, shaded ? 0 : 4]] as const) {
      if (target.samples === samples) continue;
      target.samples = samples;
      target.dispose();
    }
  };
  return { composer, bloom, shade, plain, smooth };
}

/** Square kilometres built. Districts overlap, so it counts squares rather than adding up circles. */
function built(places: Place[]): number {
  const step = 0.002;
  const seen = new Map<string, number>();
  for (const p of places) {
    const reach = p.radius / 111_000 / Math.cos((p.center[0] * Math.PI) / 180) + step;
    for (let i = Math.floor((p.center[0] - reach) / step); i * step < p.center[0] + reach; i++) {
      for (let j = Math.floor((p.center[1] - reach) / step); j * step < p.center[1] + reach; j++) {
        if (Math.hypot(...toLocal(p.center, i * step, j * step)) < p.radius) seen.set(`${i},${j}`, (step * 111.2) ** 2 * Math.cos((i * step * Math.PI) / 180));
      }
    }
  }
  return [...seen.values()].reduce((a, b) => a + b, 0);
}

interface Ready {
  features: Features;
  terrain: Terrain;
  details: Details | null;
  trees: StreetTrees | null;
  city: Coming;
  far: Far | null;
  cover: LandCover;
}
let crowd: Promise<void> | null = null;
/** Has the cars and people sculpted on another thread, once for all districts. If that fails, they're made here when they're needed. */
const gather = () => (crowd ??= new Promise((done) => {
  const worker = new Worker(new URL('./scene/crowd.worker.ts', import.meta.url), { type: 'module' });
  worker.onmessage = ({ data }: { data: Sculpted[] | { failed: string } }) => {
    if ('failed' in data) console.warn('The crowd couldn’t be sculpted ahead of time.', data.failed);
    else takeIn(data);
    done();
  };
  worker.onerror = () => {
    worker.terminate();
    done();
  };
  worker.postMessage(null);
}));
/** Districts fetched and built, ready to step into. The last few are kept. */
const readied = new Map<string, Promise<Ready>>();
function prepare(place: Place): Promise<Ready> {
  let ready = readied.get(place.id);
  if (!ready) {
    // Needs nothing from the map, so it needn't wait for it.
    void gather();
    ready = (async () => {
      // What's far off is a big download that the other threads can do without.
      const distance = place.city ? loadFar(place.city) : null;
      const [features, terrain, details, trees, records, cover] = await Promise.all([loadFeatures(place.id), loadTerrain(place.id), loadDetails(place.id), loadTrees(place.id), loadRecords(place.id), loadCover(place.id)]);
      addRecords(features.buildings, records);
      lowerSheds(features.buildings);
      levelQuay(place.id, terrain);
      if (details) addStores(features.buildings, details.shops);
      addQuarters(place.center, features);
      const city = buildAway(place, features, terrain, details);
      // Whoever is waiting for it hears about it too.
      for (const part of [city.kerbs, city.roads, city.houses]) part.catch(() => readied.delete(place.id));
      return { features, terrain, details, trees, far: await distance, cover: new LandCover(cover), city };
    })();
    readied.set(place.id, ready);
    ready.catch(() => readied.delete(place.id));
    for (const id of readied.keys()) if (readied.size > 2 && id !== place.id) readied.delete(id);
  }
  return ready;
}

/** Frames stop in a hidden tab, so this doesn't wait for one for ever. */
const nextFrame = () => new Promise<void>((done) => {
  const late = setTimeout(done, 120);
  requestAnimationFrame(() => {
    clearTimeout(late);
    done();
  });
});
/** Lets the page answer and draw if it needs to, without waiting for the next frame when it doesn't. */
const moment = () => new Promise<void>((done) => {
  const { port1, port2 } = new MessageChannel();
  port1.onmessage = () => {
    port1.close();
    done();
  };
  port2.postMessage(null);
});
/** Pauses whenever `ms` have gone by since it last did. */
function breather(ms: number, pause = nextFrame) {
  let since = performance.now();
  return async () => {
    if (performance.now() - since < ms) return;
    await pause();
    since = performance.now();
  };
}

async function start() {
  document.body.dataset.mode = 'landing';
  const places = await loadPlaces();
  const wanted = location.pathname.match(/^\/place\/([^/]+)\/?$/)?.[1];
  /** Where you are, or would arrive. */
  let place = places.find((p) => p.id === wanted) ?? places[0];
  if (!place) throw new Error('No places');
  if (wanted && place.id !== wanted) {
    history.replaceState(null, '', '/');
    problem('That place hasn’t been built yet. Scroll down to see how to build it.');
  }

  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
  renderer.autoClear = false;
  // Asking each shader whether it worked makes the page wait for the graphics card.
  renderer.debug.checkShaderErrors = import.meta.env.DEV;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  // Shadows are drawn about thirty times a second, whatever the screen does.
  renderer.shadowMap.autoUpdate = false;
  let shadowed = 0;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;

  // A city's districts share one pin.
  const pinned = places.filter((p) => !p.city || p === places.find((q) => q.city === p.city));
  const globe = new Globe(pinned);
  const clouds = new Clouds();
  const painted = globe.load(renderer.capabilities.getMaxAnisotropy());
  // Coming straight to a place, you won't see the globe for a while, so the place goes first.
  if (wanted && place.id === wanted) {
    prepare(place).catch(() => {});
    painted.catch((e) => console.warn('The globe didn’t load.', e));
  } else await painted;
  /** The place itself, which arrives a little after the globe. */
  let city: { world: PlaceScene; walker: Walker; glow: ReturnType<typeof afterglow>; game?: ReturnType<typeof play>; sound?: Sound; pad?: (dt: number) => void; close: () => void } | null = null;

  let live: Weather | null = null;
  let weather: Weather | null = null;
  let weatherRead = false;
  const readWeather = async () => {
    live = (await fetchWeather(...place.center)) ?? live;
    weather = CHOSEN[$<HTMLSelectElement>('sky').value] ?? live;
    weatherRead = true;
    describe();
  };
  /** Milliseconds between the shown time and the real one. */
  let offset = 0;
  const shownTime = () => new Date(Date.now() + offset);

  $('count').textContent = pinned.length === 1 ? 'One city is built so far.' : `${pinned.length} places are built so far.`;
  const area = built(places);
  $('share').textContent =
    `That’s ${area.toFixed(0)} of Earth’s 510 million square kilometres, or ${((area / EARTH_AREA_KM2) * 100).toFixed(8)}%. The rest is waiting.`;
  $('arrive-name').textContent = place.name;
  $('place-name').textContent = place.name;
  const pin = $<HTMLButtonElement>('pin');
  pin.textContent = place.name;

  /** Names the page after where you are, and says what's there. */
  async function introduce() {
    const all = await loadAbout();
    const about = all?.[place.id];
    document.title = visiting() && about ? titleOf(about) : homeTitle;
    $('about-place').hidden = !about;
    if (about && $('about-text').dataset.place !== place.id) {
      $('about-text').innerHTML = aboutHtml(place.id, about);
      $('about-text').dataset.place = place.id;
    }
  }

  function describe() {
    const time = shownTime();
    const now = clockText(place, new Date());
    const sky = weather ? `${Math.round(weather.temperature)}°C and ${weather.summary}` : '';
    $('now').textContent = live
      ? `Right now in ${place.name} it’s ${now}, ${Math.round(live.temperature)}°C and ${live.summary}. The sun, sky and weather you see follow the real ones.`
      : `Right now in ${place.name} it’s ${now}. The sun and sky you see follow the real ones.`;
    $('live').textContent = `${now}${live ? `, ${Math.round(live.temperature)}°C and ${live.summary}` : ''} in ${place.name}`;
    $('live').hidden = false;
    $('conditions').textContent =
      `${clockText(place, time)}, ` + (sky || (weatherRead ? 'weather unavailable' : 'reading the weather'));
    for (const id of ['clock', 'sun']) {
      const slider = $<HTMLInputElement>(id);
      if (document.activeElement !== slider || !offset) slider.value = String(localMinutes(place, time));
      slider.setAttribute('aria-valuetext', clockText(place, time));
    }
    $('sun-time').textContent = clockText(place, time);
    $('reset-clock').hidden = $('reset-sun').hidden = Math.abs(offset) < 30_000;
  }
  describe();
  void readWeather();
  setInterval(describe, 5000);
  setInterval(readWeather, 15 * 60_000);

  $('sky').addEventListener('change', () => {
    weather = CHOSEN[$<HTMLSelectElement>('sky').value] ?? live;
    $('sky').blur();
    describe();
  });
  for (const id of ['clock', 'sun']) {
    $(id).addEventListener('input', () => {
      offset += (Number($<HTMLInputElement>(id).value) - localMinutes(place, shownTime())) * 60_000;
      describe();
    });
  }
  for (const id of ['reset-clock', 'reset-sun']) {
    $(id).addEventListener('click', () => {
      offset = 0;
      describe();
    });
  }

  // Turning the globe by hand

  let grab: number | null = null;
  addEventListener('pointerdown', (e) => {
    if (e.pointerType === 'mouse' && document.body.dataset.mode === 'landing' && !(e.target as Element).closest('a, button, input, .note, .build, .why, .foot, h1, p')) grab = e.clientX;
  });
  addEventListener('pointermove', (e) => {
    if (grab === null) return;
    globe.spin -= (e.clientX - grab) * 0.2;
    grab = e.clientX;
  });
  addEventListener('pointerup', () => (grab = null));

  // Drawing

  /** Share of full sharpness. Automatic drops it when frames come slowly. */
  let sharpness = 1;
  let fancy = true;
  /** Soft shade in corners. It costs more than anything else but sharpness, so it's the first to go. */
  let shaded = true;
  const quality = $<HTMLSelectElement>('quality');
  quality.value = store.get('quality', '');
  const slow = { frames: 0, spent: 0 };
  function pace(dt: number) {
    if (quality.value || document.hidden || dt > 0.4) return;
    slow.frames++;
    slow.spent += dt;
    if (slow.spent < 2.5) return;
    const fps = slow.frames / slow.spent;
    slow.frames = slow.spent = 0;
    if (fps > 34) return;
    if (shaded && city?.glow) shaded = false;
    else if (sharpness > 0.6) sharpness = Math.max(0.55, sharpness - (fps < 22 ? 0.2 : 0.1));
    else if (fancy) fancy = false;
    else return;
    resize();
  }
  function setQuality() {
    sharpness = quality.value === 'low' ? 0.6 : 1;
    fancy = quality.value !== 'low';
    shaded = true;
    store.set('quality', quality.value);
    quality.blur();
    resize();
  }
  quality.addEventListener('change', setQuality);
  sharpness = quality.value === 'low' ? 0.6 : 1;
  fancy = quality.value !== 'low';

  function resize() {
    // Frosted glass costs a blur every frame, so slower machines get plain panels.
    document.body.toggleAttribute('data-plain', !fancy);
    renderer.setPixelRatio(Math.min(devicePixelRatio, quality.value === 'high' ? 2 : 1.33) * sharpness);
    renderer.setSize(innerWidth, innerHeight, false);
    if (city?.glow) {
      const { shade, plain } = city.glow;
      shade.enabled = shaded;
      plain.enabled = !shaded;
      city.glow.smooth(shaded);
      shade.setQualityMode(quality.value === 'high' ? 'Medium' : 'Performance');
    }
    city?.glow?.composer.setPixelRatio(renderer.getPixelRatio());
    city?.glow?.composer.setSize(innerWidth, innerHeight);
  }
  addEventListener('resize', resize);
  resize();

  const arrive = document.querySelector<HTMLElement>('.arrive')!;
  /** Development only: fixes the camera, for checking views. */
  const debug: { eye?: [number, number, number]; at: [number, number, number] } = { at: [0, 0, 0] };
  const visiting = () => location.pathname.startsWith('/place/');
  document.body.toggleAttribute('data-waiting', visiting());
  // The ways in work from the first moment. Before the city is ready they show that it's on its way.
  let arriveNow: (() => void) | null = null;
  let leaveNow: (() => void) | null = null;
  const settle = () => {
    if (!arriveNow) document.body.toggleAttribute('data-waiting', visiting());
    else if (visiting()) arriveNow();
    else leaveNow?.();
  };
  const enter = (e: Event) => {
    if (e instanceof MouseEvent && (e.metaKey || e.ctrlKey || e.shiftKey)) return;
    e.preventDefault();
    history.pushState(null, '', `/place/${place.id}`);
    settle();
  };
  for (const way of [pin, ...document.querySelectorAll('.go')]) way.addEventListener('click', enter);
  addEventListener('popstate', settle);
  const opened = performance.now();
  let looked = 0;
  let wander = () => {};
  let eased = -1;
  let last = performance.now();
  renderer.setAnimationLoop((now) => {
    if (city && document.body.dataset.mode === 'visit') {
      pace((now - last) / 1000);
      if (now - looked > 400) {
        looked = now;
        wander();
      }
    }
    const dt = Math.min(0.05, (now - last) / 1000);
    last = now;
    const visit = document.body.dataset.mode === 'visit';
    const end = arrive.offsetTop + arrive.offsetHeight - innerHeight;
    // Until the city is ready, the way down stops in the clouds.
    const target = visit || (!city && visiting()) ? 1 : clamp(scrollY / end, 0, 1);
    const { world, walker, glow } = city ?? {};
    eased = eased < 0 || visit || calm ? target : lerp(eased, target, 1 - Math.exp(-dt * 7));
    // Nothing behind the page is visible once the last section covers it.
    document.body.toggleAttribute('data-past', !visit && scrollY > end + innerHeight + 40);
    if (!visit && scrollY > end + innerHeight - 50) {
      delete document.body.dataset.dark;
      pin.hidden = true;
      if (scrollY > end + innerHeight) return;
    }

    const rise = calm ? 1 : 1 - Math.pow(1 - clamp((now - opened) / 2400, 0, 1), 4);
    const time = shownTime();
    const aspect = innerWidth / innerHeight;
    if (!world) eased = Math.min(eased, 0.485);
    const approach = smoothstep(eased, 0.06, 0.52);
    const cover = smoothstep(eased, 0.36, 0.47) * (1 - smoothstep(eased, 0.52, 0.66));
    const inPlace = eased >= 0.495;
    renderer.clear();

    if (!inPlace || !world || !walker) {
      if (!calm && grab === null && eased < 0.05) globe.idle += dt;
      globe.update(place, approach, time, aspect, rise);
      renderer.render(globe.scene, globe.camera);
      const spot = eased < 0.36 ? globe.locate(place, innerWidth, innerHeight) : null;
      pin.hidden = !spot;
      if (spot) pin.style.transform = `translate(${spot.x + 8}px, ${spot.y + 8}px)`;
    } else {
      pin.hidden = true;
      if (visit) city?.pad?.(dt);
      walker.update(dt);
      if (visit) {
        city?.game?.update(dt);
        city?.sound?.update(dt, weather, localMinutes(place, time) / 60);
      }
      const q = smoothstep(eased, 0.5, 0.97);
      if (!visit && walker.travel !== 'walk') walker.setTravel('walk');
      const near = walker.cameraPosition();
      const camera = world.camera;
      const turn = walker.look + Math.PI + (1 - q) * 1.9;
      const out = 1500 * Math.pow(1 - q, 1.7);
      const sky = new THREE.Vector3(near.x + Math.sin(turn) * out, near.y + 820 * Math.pow(1 - q, 1.7), near.z - Math.cos(turn) * out);
      camera.position.copy(sky);
      camera.aspect = aspect;
      // The view widens with speed.
      const wider = calm || !visit || !walker.model ? 0 : Math.min(16, Math.max(0, Math.abs(walker.speed) - 12) * 0.2);
      camera.fov += (58 + wider - camera.fov) * (1 - Math.exp(-dt * 3));
      camera.near = q < 0.9 ? 2 : 0.3;
      camera.updateProjectionMatrix();
      camera.lookAt(new THREE.Vector3(0, 30, 0).lerp(walker.cameraTarget(), smoothstep(q, 0.1, 0.8)));
      const focus = new THREE.Vector3(0, 0, 0).lerp(walker.head, smoothstep(q, 0.3, 0.9));
      world.update(time, localMinutes(place, time) / 60, weather, focus);
      world.reflectSky(renderer);
      if (now - shadowed > 30 || calm) {
        renderer.shadowMap.needsUpdate = true;
        shadowed = now;
      }
      if (import.meta.env.DEV && debug.eye) {
        camera.position.set(...debug.eye);
        camera.near = 0.5;
        camera.updateProjectionMatrix();
        camera.lookAt(...debug.at);
      }
      if (glow && fancy) {
        glow.bloom.strength = lerp(0.62, 0.05, smoothstep(world.sunAltitude, -5, 7));
        // By day it's too faint to see.
        glow.bloom.enabled = glow.bloom.strength > 0.06;
        renderer.autoClear = true;
        glow.composer.render(dt);
        renderer.autoClear = false;
      } else renderer.render(world.scene, camera);
    }
    const altitude = world?.sunAltitude ?? 10;
    const dark = inPlace && altitude < 0;
    if (dark && cover < 0.5 && (visit || scrollY < end + innerHeight - 50)) document.body.dataset.dark = '';
    else delete document.body.dataset.dark;
    clouds.render(renderer, {
      cover,
      bank: (1 - smoothstep(eased, 0.03, 0.2)) * lerp(1, rise, 0.35),
      push: smoothstep(eased, 0, 0.66),
      light: 1 - smoothstep(eased, 0.44, 0.52) * (1 - smoothstep(altitude, -6, 6)),
      seconds: calm ? 0 : now / 1000,
    });
  });

  // The city is built on another thread, so the globe keeps turning meanwhile.
  const phone = matchMedia('(pointer: coarse)').matches;
  const surfacesReady = loadSurfaces(true, Math.min(phone ? 4 : 8, renderer.capabilities.getMaxAnisotropy()));
  let walker: Walker | null = null;
  let glow: ReturnType<typeof afterglow> | undefined;
  const chosen: PlaceScene['chosen'] = { moon: null, sea: null };
  // Lists that each district fills in for itself.
  const blank = new Map(['garage', 'line', 'builder-kind'].map((id) => [id, $(id).innerHTML]));

  let moving = false;
  /**
   * Opens a district. Coming from another one, you keep your place, your ride and your clothes.
   * `when` holds a finished district back until it's time to step in, or gives it up.
   */
  async function open(to: Place, at?: () => Point, when?: () => 'now' | 'wait' | 'never') {
    const [ready] = await Promise.all([prepare(to), surfacesReady]);
    // While you're walking about, the work fits in between frames.
    const rest = city ? breather(9) : breather(40, moment);
    const world = await PlaceScene.make(rest, to, ready.features, ready.terrain, ready.city, ready.details, ready.trees, ready.far, ready.cover);
    {
      // Shaders are made ready before the first look, which would otherwise stop everything for half a second.
      const from = at?.() ?? (city ? [0, 0] : to.spawn);
      // You may still be outside it.
      const inside = Math.min(1, (to.radius - 60) / (Math.hypot(...from) || 1));
      const [e, n] = [from[0] * inside, from[1] * inside];
      const time = shownTime();
      world.chosen = chosen;
      await world.warm(rest, renderer, (city ? !!glow : !phone) && fancy, time, localMinutes(to, time) / 60, weather, new THREE.Vector3(e, world.ground(e, n) + 1.6, -n));
    }
    // Its triangles are on the graphics card now, and coming back builds them afresh.
    readied.delete(to.id);
    for (let now = when?.() ?? 'now'; now !== 'now'; now = when!()) {
      if (now === 'never') return world.dispose();
      await nextFrame();
    }
    world.chosen = chosen;
    const before = city;
    // You kept moving while it was made.
    const spot = at?.();
    walker?.body.removeFromParent();
    if (before) {
      const { yieldTo } = before.world;
      before.close();
      world.yieldTo = yieldTo;
    }
    walker ??= new Walker(world, canvas);
    if (at) walker.move(world, spot!);
    if (glow) {
      glow.shade.scene = world.scene;
      glow.shade.camera = world.camera;
      glow.plain.scene = world.scene;
      glow.plain.camera = world.camera;
    } else if (glow === undefined) glow = afterglow(renderer, world.scene, world.camera);
    place = to;
    $('place-name').textContent = $('arrive-name').textContent = place.name;
    void introduce();
    const you = walker;
    const run = scoped(() => settleIn(world, you, ready));
    city = { ...run.value, close() {
      run.close();
      run.value.sound.end();
      for (const [id, html] of blank) $(id).innerHTML = html;
      for (const id of ['mission', 'maker', 'builder', 'talk', 'card', 'board']) $(id).hidden = true;
      for (const d of document.querySelectorAll('dialog')) d.close();
      // Kept a moment longer, so the next district can reuse its shaders instead of compiling them again.
      setTimeout(() => world.dispose(), 4000);
    } };
    resize();
    describe();
    if (import.meta.env.DEV) Object.assign(window, { openworld: { world, walker, globe, renderer, glow, debug, sound: city.sound, open, places } });
  }

  /** How far inside a district a spot is, in metres. Negative is outside. */
  const room = (p: Place, lat: number, lon: number) => p.radius - Math.hypot(...toLocal(p.center, lat, lon));
  const spotIn = (p: Place): Point => toLocal(p.center, ...toLatLon(place.center, [walker!.east, walker!.north]));
  /** Keeps the next district ready, and steps into it once it surrounds you better than this one. */
  wander = () => {
    if (moving || !city || !walker || !place.city) return;
    const [lat, lon] = toLatLon(place.center, [walker.east, walker.north]);
    const own = room(place, lat, lon);
    const speed = Math.max(walker.speed, walker.travel === 'fly' ? 40 : 0);
    // Too fast and high to be worth building what's below. It's built once you slow down or come lower.
    if (walker.model?.flight && speed > 120 && walker.up > 130) return;
    // At speed, what matters is where you'll be by the time the next district is ready.
    const soon = ahead(walker.speed > 20 ? 12 : 0);
    const [later, next] = [room(place, ...soon), nearest(...soon)];
    if (!next || next.room < 120) return;
    if (next.room > later - 260 - speed * 14) prepare(next.p).catch(() => {});
    if (next.room < later + 240 && Math.min(own, later) > 60) return;
    if (busy()) return;
    if (city.game?.busy) {
      if (own < 60) edge = `Finish or give up what you’re doing to carry on into ${next.p.name}.`;
      return;
    }
    void travel(next.p);
  };
  /** Where you'll be after some seconds of going straight on. */
  const ahead = (seconds: number) => {
    const { east, north, heading, speed } = walker!;
    return toLatLon(place.center, [east + Math.sin(heading) * speed * seconds, north + Math.cos(heading) * speed * seconds]);
  };
  /** The other district that surrounds a spot best. */
  const nearest = (lat: number, lon: number) => places.filter((p) => p !== place && p.city === place.city).map((p) => ({ p, room: room(p, lat, lon) })).sort((a, b) => b.room - a.room)[0];
  /** No time to change district. */
  const busy = () => !!(walker!.inside || walker!.ride || walker!.hailed || document.querySelector('dialog[open]'));
  /** Whether to step into a district that was made early. */
  const timely = (to: Place) => () => {
    if (dropped || busy() || city?.game?.busy) return 'never';
    const [lat, lon] = ahead(0);
    const [own, there, later] = [room(place, lat, lon), room(to, lat, lon), room(to, ...ahead(walker!.speed > 20 ? 6 : 0))];
    if (there > 40 && (there >= own || own < 60)) return 'now';
    // You may have turned away.
    return Math.max(there, later) < 40 ? 'never' : 'wait';
  };
  /** Set when you go somewhere else before the next district is needed. */
  let dropped = false;
  let going: Promise<void> | null = null;
  let edge = '';
  function travel(to: Place, at?: Point) {
    return (going = go(to, at).finally(() => (going = null)));
  }
  async function go(to: Place, at?: Point) {
    moving = true;
    dropped = false;
    try {
      await prepare(to);
      // A spot or mission in the address belongs to the district you're leaving.
      if (location.hash) history.replaceState(null, '', location.pathname + location.search);
      await open(to, () => at ?? spotIn(to), at ? undefined : timely(to));
      if (place !== to) return;
      if (visiting()) history.replaceState(null, '', `/place/${to.id}`);
      edge = '';
      announce(to.name);
    } catch (e) {
      console.error(e);
      edge = 'The next part of town didn’t load. Check your connection.';
    } finally {
      moving = false;
    }
  }
  /** Goes anywhere in the city, through whichever district surrounds the spot best. */
  async function jump(lat: number, lon: number, look?: number, up?: number) {
    const to = places.filter((p) => p.city === place.city).sort((a, b) => room(b, lat, lon) - room(a, lat, lon))[0];
    if (!to || !walker) return;
    if (moving) {
      dropped = true;
      await going;
      if (moving) return;
    }
    const you = walker;
    if (you.ride) you.alight();
    if (you.inside) you.goOut();
    if (to === place || room(place, lat, lon) > 260) return you.goTo(...toLocal(place.center, lat, lon), look, up);
    if (room(to, lat, lon) < 20) return void ($('hint').textContent = 'Nobody has built that part yet.');
    document.body.toggleAttribute('data-waiting', true);
    await travel(to, toLocal(to.center, lat, lon));
    document.body.toggleAttribute('data-waiting', false);
    if (place === to) you.goTo(...toLocal(to.center, lat, lon), look, up);
  }
  let titleTimer = 0;
  function announce(name: string) {
    const title = $('district');
    title.textContent = name;
    title.hidden = false;
    title.classList.remove('shown');
    void title.offsetWidth;
    title.classList.add('shown');
    clearTimeout(titleTimer);
    titleTimer = window.setTimeout(() => (title.hidden = true), 4200);
  }

  /** Connects the page to a district. Everything it listens to ends when you leave for the next one. */
  function settleIn(world: PlaceScene, walker: Walker, { features, details, far, cover }: Ready) {
  const eyes = $<HTMLInputElement>('eyes');
  eyes.checked = walker.ownEyes = store.get('eyes', false);
  eyes.addEventListener('change', () => {
    walker.ownEyes = eyes.checked;
    store.set('eyes', eyes.checked);
  });
  const loud = $<HTMLInputElement>('sound');
  loud.checked = store.get('sound', true);
  const sound = new Sound(world, walker, features, loud.checked);
  walker.skater.onPop = (down) => sound.board(down);
  loud.addEventListener('change', () => {
    sound.on = loud.checked;
    store.set('sound', loud.checked);
  });
  if (walker.active) sound.on = loud.checked;

  // Sea and sky

  for (const key of ['sea', 'moon'] as const) {
    $(key).addEventListener('change', () => {
      const { value } = $<HTMLSelectElement>(key);
      chosen[key] = value === '' ? null : Number(value);
      $(key).blur();
    });
  }
  world.heavens.figures.visible = $<HTMLInputElement>('lines').checked;
  $('lines').addEventListener('change', () => (world.heavens.figures.visible = $<HTMLInputElement>('lines').checked));

  // Visiting

  let hintTimer = 0;
  function hint(text: string, ms = 6000) {
    if ($('hint').textContent !== text) $('hint').textContent = text;
    clearTimeout(hintTimer);
    hintTimer = window.setTimeout(() => ($('hint').textContent = ''), ms);
  }
  function showCard(b: Building | null) {
    $('card').hidden = !b;
    if (!b) return;
    $('card-name').textContent = b.name ?? b.landmark?.name ?? 'Unnamed building';
    $('card-text').textContent = b.estimated
      ? `Nobody has recorded how tall this is, so its height here is a guess. ${recordOf(b)}`
      : `${Math.round(b.height)} metres tall. ${recordOf(b)}`;
    $('card-story').textContent = storyOf(b.name);
    $<HTMLAnchorElement>('card-link').href = `https://www.openstreetmap.org/${b.id.split('#')[0]}`;
    const [lat, lon] = toLatLon(place.center, b.rings[0][0]);
    $<HTMLAnchorElement>('card-street').href =
      `https://www.google.com/maps/@?api=1&map_action=pano&viewpoint=${lat.toFixed(6)},${lon.toFixed(6)}`;
  }
  $('close-card').addEventListener('click', () => showCard(null));
  walker.onPick = (x, y) => $('maker').hidden && showCard(world.pick((x / innerWidth) * 2 - 1, 1 - (y / innerHeight) * 2));
  walker.onEdge = () => hint(edge || (place.city && moving ? 'The next part of town is on its way.' : 'This is the edge of what’s been built.'), 2500);

  // Public transport

  const coarse = phone;
  const lines = $<HTMLSelectElement>('line');
  const board = $<HTMLButtonElement>('board');
  const { transit } = world;
  const lineName = (l: Line) => ({ cable: `${l.route.name}`, streetcar: `F streetcar ${l.route.name.replace(/^F /, '')}`, tram: `${l.route.name} train`, bus: `${l.route.name} bus`, ferry: `${l.route.name} ferry` })[l.route.kind];
  if (transit) {
    const groups: [RouteKind, string][] = [['cable', 'Cable cars'], ['streetcar', 'Streetcars'], ['tram', 'Muni trains'], ['bus', 'Buses'], ['ferry', 'Ferries']];
    for (const [kind, label] of groups) {
      const group = document.createElement('optgroup');
      group.label = label;
      transit.lines.forEach((l, i) => {
        if (l.route.kind === kind) group.append(new Option(lineName(l), String(i)));
      });
      if (group.childElementCount) lines.append(group);
    }
  }
  $('transit').hidden = !transit?.lines.length;
  let offered: Ride | null = null;
  function ride(to: Ride | null) {
    if (to) {
      walker.board(to);
      for (const m of modes) m.checked = false;
      hint(`You’re on the ${lineName(to.line)}. Drag to look around.`);
    } else if (walker.ride) {
      walker.alight();
      for (const m of modes) m.checked = m.value === walker.travel;
    }
    offered = null;
    offer();
  }
  /** Says what the ride button does right now, if anything. */
  function offer() {
    const text = walker.ride ? 'Get off' : offered ? `Ride the ${lineName(offered.line)}` : (game?.offer()?.text ?? '');
    board.hidden = !text;
    if (board.textContent !== text) board.textContent = text;
  }
  const act = () => {
    if (walker.ride || offered) ride(walker.ride ? null : offered);
    else game?.offer()?.act();
    offer();
  };
  board.addEventListener('click', act);
  lines.addEventListener('change', () => {
    const line = transit?.lines[Number(lines.value)];
    lines.value = '';
    lines.blur();
    if (!line || !transit) return;
    const next = transit.nearest(walker.east, walker.north, Infinity, (l) => l === line);
    if (next) ride(next);
    else hint('The next one hasn’t set off yet. Try again in a minute.');
  });
  walker.onArrive = () => {
    hint('That’s the end of the line.');
    go('walk');
  };
  setInterval(() => {
    if (!walker.active || walker.ride) return;
    offered = walker.travel === 'fly' || walker.model ? null : (transit?.nearest(walker.east, walker.north, 9) ?? null);
    offer();
  }, 250);

  let game: ReturnType<typeof play> | null = null;
  const modes = [...document.querySelectorAll<HTMLInputElement>('input[name="travel"]')];
  const sync = () => {
    for (const m of modes) m.checked = m.value === walker.travel;
  };
  const go = (travel: Travel) => {
    walker.setTravel(travel);
    if (walker.ride) ride(null);
    sync();
    offer();
    if (travel === 'drive') {
      game?.ontoStreet();
      hint(coarse ? 'Push the stick to drive and steer. All the way goes flat out.' : 'Steer with W A S D. Hold Shift to go flat out, and Space for the handbrake.');
    }
    if (travel === 'sail') hint(coarse ? 'Push the stick to steer your boat' : 'Steer your boat with W A S D. Hold Shift to go faster.');
    if (travel === 'fly') hint('Look where you want to go, then move forward');
  };
  for (const m of modes) {
    m.addEventListener('change', () => {
      go(m.value as Travel);
      m.blur();
    });
  }
  addEventListener('keydown', (e) => {
    if (!walker.active || e.metaKey || e.ctrlKey || e.altKey || (e.target as Element).closest?.('input:not([type=radio]), select, dialog')) return;
    const travel = ({ Digit1: 'walk', Digit2: 'bike', Digit3: 'drive', Digit4: 'sail', Digit5: 'fly' } as Record<string, Travel>)[e.code];
    if (travel) go(travel);
    if (e.code === 'KeyE' && !e.repeat) act();
    if (e.code === 'KeyH' && !e.repeat) sound.honk();
    if (e.code === 'KeyV' && !e.repeat) eyes.click();
    if (e.code === 'Escape') showCard(null);
  });

  game = play({ world, walker, place, features, details, cover, phone, hint, go, sync, far, districts: places.filter((p) => p.city && p.city === place.city), jump });
  if (walker.active) sync();

  let landingScroll = 0;
  function setMode(visit: boolean) {
    if (visit === (document.body.dataset.mode === 'visit')) return;
    if (visit) landingScroll = scrollY;
    document.body.dataset.mode = visit ? 'visit' : 'landing';
    void introduce();
    if (visit) {
      walker.active = true;
      sound.on = loud.checked;
      hint(matchMedia('(pointer: coarse)').matches ? 'Use the stick to walk and drag to look around' : 'Move with W A S D or the arrow keys. Drag to look, hold Shift to go faster.', 9000);
    } else {
      walker.release();
      sound.on = false;
      go('walk');
      offset = 0;
      for (const id of ['sky', 'sea', 'moon']) $<HTMLSelectElement>(id).value = '';
      chosen.moon = chosen.sea = null;
      weather = live;
      showCard(null);
      describe();
      scrollTo({ top: landingScroll, behavior: 'instant' });
    }
  }
  arriveNow = () => setMode(true);
  leaveNow = () => setMode(false);
  $('leave').addEventListener('click', () => {
    history.pushState(null, '', '/');
    setMode(false);
  });
  if (visiting()) setMode(true);
  delete document.body.dataset.waiting;

  const stick = $('stick');
  const knob = stick.firstElementChild as HTMLElement;
  const moveStick = (e: PointerEvent) => {
    const r = stick.getBoundingClientRect();
    let x = (e.clientX - r.left - r.width / 2) / (r.width / 2);
    let y = -(e.clientY - r.top - r.height / 2) / (r.height / 2);
    const far = Math.max(1, Math.hypot(x, y));
    [x, y] = [x / far, y / far];
    walker.stick = { x, y };
    knob.style.transform = `translate(${x * 2}rem, ${-y * 2}rem)`;
  };
  stick.addEventListener('pointerdown', (e) => {
    stick.setPointerCapture(e.pointerId);
    moveStick(e);
  });
  stick.addEventListener('pointermove', (e) => stick.hasPointerCapture(e.pointerId) && moveStick(e));
  for (const type of ['pointerup', 'pointercancel'] as const) {
    stick.addEventListener(type, () => {
      walker.stick = { x: 0, y: 0 };
      knob.style.transform = '';
    });
  }

  // Game controllers

  let before: boolean[] = [];
  let padUsed = false;
  const pad = (dt: number) => {
    const held = navigator.getGamepads?.().find((p) => p?.connected);
    if (!held) return;
    const dead = (v: number) => (Math.abs(v) < 0.14 ? 0 : v);
    const [x, y, lx, ly] = [0, 1, 2, 3].map((i) => dead(held.axes[i] ?? 0));
    const on = held.buttons.map((b) => b.pressed);
    const hit = (i: number) => on[i] && !before[i];
    // Triggers drive, the way racing games do it.
    const pedal = (held.buttons[7]?.value ?? 0) - (held.buttons[6]?.value ?? 0);
    if (x || y || pedal || padUsed) walker.stick = { x, y: walker.model && Math.abs(pedal) > 0.05 && !walker.model.flight ? pedal : -y };
    padUsed = !!(x || y || pedal);
    walker.turnView(lx * dt * 2.6, ly * dt * 1.8);
    if (walker.model?.flight) walker.lift = (on[5] ? 1 : 0) - (on[4] ? 1 : 0);
    walker.hurry = !!on[10] || (!walker.model && !!on[5]);
    if (walker.skating) for (const [i, id] of [[5, 'ollie'], [4, 'kickflip'], [15, 'heelflip'], [14, 'shove'], [12, 'tre'], [13, 'spin']] as const) if (hit(i)) walker.pop(id);
    walker.lifted = walker.skating && !!on[11];
    if (hit(0)) act();
    if (hit(3)) $('open-phone').click();
    if (hit(2)) $('open-map').click();
    if (hit(1)) document.querySelectorAll('dialog').forEach((d) => d.close());
    before = on;
  };

  for (const [id, lift] of [['up', 1], ['down', -1]] as const) {
    $(id).addEventListener('pointerdown', () => (walker.lift = lift));
    for (const type of ['pointerup', 'pointercancel', 'pointerleave']) $(id).addEventListener(type, () => (walker.lift = 0));
  }

  return { world, walker, glow: glow!, game, sound, pad };
  }

  await open(place);
  document.body.dataset.ready = '';
  // Now there's time, swap in the sharper surfaces.
  if (!phone && fancy) setTimeout(() => void loadSurfaces(false, Math.min(8, renderer.capabilities.getMaxAnisotropy())), 3000);
}

start().catch((e) => {
  console.error(e);
  problem(
    document.createElement('canvas').getContext('webgl2')
      ? 'The world didn’t load. Check your connection, then reload the page.'
      : 'OpenWorld needs WebGL 2. Turn on hardware acceleration in your browser settings, or try another browser.',
  );
});
