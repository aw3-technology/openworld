import '@fontsource-variable/gabarito';
import './style.css';
import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { N8AOPass } from 'n8ao';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { EARTH_AREA_KM2, toLatLon } from './geo/geometry.ts';
import type { Building, Features, Place, RouteKind, Terrain } from './geo/types.ts';
import type { Ride } from './modules/transit.ts';
import type { Line } from './sim/transit.ts';
import type { City } from './scene/build.ts';
import { Clouds } from './scene/clouds.ts';
import { Globe } from './scene/globe.ts';
import { loadSurfaces } from './scene/materials.ts';
import { PlaceScene } from './scene/place.ts';
import { Walker, type Travel } from './scene/walker.ts';
import { play } from './ui/play.ts';
import { storyOf } from './ui/history.ts';
import { Sound } from './sound.ts';
import { store } from './ui/dom.ts';
import { CHOSEN, fetchWeather, type Weather } from './sim/weather.ts';
import { loadDetails, loadFeatures, loadPlaces, loadTerrain, loadTrees } from './world.ts';

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
const { smoothstep, lerp, clamp } = THREE.MathUtils;
const canvas = $<HTMLCanvasElement>('view');
const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;

function problem(text: string) {
  $('problem').textContent = text;
  $('problem').hidden = false;
}

function localMinutes(place: Place, time: Date): number {
  const parts = new Intl.DateTimeFormat('en-GB', { timeZone: place.timezone, hour: '2-digit', minute: '2-digit' }).formatToParts(time);
  const get = (type: string) => Number(parts.find((p) => p.type === type)!.value);
  return (get('hour') % 24) * 60 + get('minute');
}
const clockText = (place: Place, time: Date) =>
  new Intl.DateTimeFormat(undefined, { timeZone: place.timezone, hour: 'numeric', minute: '2-digit' }).format(time);

const buildAway = (place: Place, features: Features, terrain: Terrain) =>
  new Promise<City>((done, fail) => {
    const worker = new Worker(new URL('./scene/build.worker.ts', import.meta.url), { type: 'module' });
    worker.onmessage = (e) => {
      worker.terminate();
      done(e.data);
    };
    worker.onerror = (e) => fail(new Error(`The city couldn’t be built: ${e.message}`));
    worker.postMessage({ place, features, terrain });
  });

/** Soft shade in corners, and lights that glow after dark. Phones skip both to stay smooth. */
function afterglow(renderer: THREE.WebGLRenderer, world: PlaceScene) {
  if (matchMedia('(pointer: coarse)').matches) return null;
  const composer = new EffectComposer(renderer, new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, samples: 4 }));
  const shade = new N8AOPass(world.scene, world.camera, 1, 1);
  Object.assign(shade.configuration, { aoRadius: 4, distanceFalloff: 1, intensity: 1.8, halfRes: true, gammaCorrection: false });
  shade.setQualityMode('Medium');
  const bloom = new UnrealBloomPass(new THREE.Vector2(256, 256), 0.4, 0.55, 0.82);
  composer.addPass(shade);
  composer.addPass(bloom);
  composer.addPass(new OutputPass());
  return { composer, bloom };
}

async function start() {
  document.body.dataset.mode = 'landing';
  const places = await loadPlaces();
  const wanted = location.pathname.match(/^\/place\/([^/]+)\/?$/)?.[1];
  const place = places.find((p) => p.id === wanted) ?? places[0];
  if (!place) throw new Error('No places');
  if (wanted && place.id !== wanted) {
    history.replaceState(null, '', '/');
    problem('That place hasn’t been built yet. Scroll down to see how to build it.');
  }

  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
  renderer.autoClear = false;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;

  const globe = new Globe(places);
  const clouds = new Clouds();
  await globe.load(renderer.capabilities.getMaxAnisotropy());
  /** The place itself, which arrives a little after the globe. */
  let city: { world: PlaceScene; walker: Walker; glow: ReturnType<typeof afterglow>; game?: ReturnType<typeof play>; sound?: Sound; pad?: (dt: number) => void } | null = null;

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

  const area = places.reduce((sum, p) => sum + Math.PI * (p.radius / 1000) ** 2, 0);
  $('count').textContent = places.length === 1 ? 'One place is built so far.' : `${places.length} places are built so far.`;
  $('share').textContent =
    `That’s ${area.toFixed(1)} of Earth’s 510 million square kilometres, or ${((area / EARTH_AREA_KM2) * 100).toFixed(8)}%. The rest is waiting.`;
  $('arrive-name').textContent = place.name;
  $('place-name').textContent = place.name;
  const pin = $<HTMLButtonElement>('pin');
  pin.textContent = place.name;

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
  const quality = $<HTMLSelectElement>('quality');
  quality.value = store.get('quality', '');
  const slow = { frames: 0, spent: 0 };
  function pace(dt: number) {
    if (quality.value || document.hidden || dt > 0.4) return;
    slow.frames++;
    slow.spent += dt;
    if (slow.spent < 4) return;
    const fps = slow.frames / slow.spent;
    slow.frames = slow.spent = 0;
    if (fps > 34) return;
    if (sharpness > 0.6) sharpness = Math.max(0.55, sharpness - 0.2);
    else if (fancy) fancy = false;
    else return;
    resize();
  }
  function setQuality() {
    sharpness = quality.value === 'low' ? 0.6 : 1;
    fancy = quality.value !== 'low';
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
    renderer.setPixelRatio(Math.min(devicePixelRatio, innerWidth < 800 ? 1.75 : 2) * sharpness);
    renderer.setSize(innerWidth, innerHeight, false);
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
  let eased = -1;
  let last = performance.now();
  renderer.setAnimationLoop((now) => {
    if (city && document.body.dataset.mode === 'visit') pace((now - last) / 1000);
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
      if (!calm && grab === null && eased < 0.05) globe.spin -= dt * 0.8;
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
      camera.near = q < 0.9 ? 2 : 0.3;
      camera.updateProjectionMatrix();
      camera.lookAt(new THREE.Vector3(0, 30, 0).lerp(walker.cameraTarget(), smoothstep(q, 0.1, 0.8)));
      const focus = new THREE.Vector3(0, 0, 0).lerp(walker.head, smoothstep(q, 0.3, 0.9));
      world.update(time, localMinutes(place, time) / 60, weather, focus);
      world.reflectSky(renderer);
      if (import.meta.env.DEV && debug.eye) {
        camera.position.set(...debug.eye);
        camera.near = 0.5;
        camera.updateProjectionMatrix();
        camera.lookAt(...debug.at);
      }
      if (glow && fancy) {
        glow.bloom.strength = lerp(0.62, 0.05, smoothstep(world.sunAltitude, -5, 7));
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
  const [features, terrain, details, trees] = await Promise.all([
    loadFeatures(place.id),
    loadTerrain(place.id),
    loadDetails(place.id),
    loadTrees(place.id),
    loadSurfaces(phone, Math.min(8, renderer.capabilities.getMaxAnisotropy())),
  ]);
  const world = new PlaceScene(place, features, terrain, await buildAway(place, features, terrain), details, trees);
  const walker = new Walker(world, canvas);
  const glow = afterglow(renderer, world);
  const loud = $<HTMLInputElement>('sound');
  loud.checked = store.get('sound', true);
  const sound = new Sound(world, walker, features, loud.checked);
  loud.addEventListener('change', () => {
    sound.on = loud.checked;
    store.set('sound', loud.checked);
  });
  city = { world, walker, glow, sound };
  resize();

  // Sea and sky

  for (const key of ['sea', 'moon'] as const) {
    $(key).addEventListener('change', () => {
      const { value } = $<HTMLSelectElement>(key);
      world.chosen[key] = value === '' ? null : Number(value);
      $(key).blur();
    });
  }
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
    $('card-name').textContent = b.name ?? 'Unnamed building';
    $('card-text').textContent = b.estimated
      ? 'Nobody has recorded how tall this is, so its height here is a guess.'
      : `${Math.round(b.height)} metres tall.`;
    $('card-story').textContent = storyOf(b.name);
    $<HTMLAnchorElement>('card-link').href = `https://www.openstreetmap.org/${b.id.split('#')[0]}`;
    const [lat, lon] = toLatLon(place.center, b.rings[0][0]);
    $<HTMLAnchorElement>('card-street').href =
      `https://www.google.com/maps/@?api=1&map_action=pano&viewpoint=${lat.toFixed(6)},${lon.toFixed(6)}`;
  }
  $('close-card').addEventListener('click', () => showCard(null));
  walker.onPick = (x, y) => $('maker').hidden && showCard(world.pick((x / innerWidth) * 2 - 1, 1 - (y / innerHeight) * 2));
  walker.onEdge = () => hint('This is the edge of what’s been built.', 2500);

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
    if (travel === 'drive') hint(coarse ? 'Push the stick to drive and steer' : 'Drive with W and S, steer with A and D. Hold Shift to go faster.');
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
    if (e.code === 'Escape') showCard(null);
  });

  game = play({ world, walker, place, features, details, phone, hint, go, sync });
  city.game = game;

  let landingScroll = 0;
  function setMode(visit: boolean) {
    if (visit === (document.body.dataset.mode === 'visit')) return;
    if (visit) landingScroll = scrollY;
    document.body.dataset.mode = visit ? 'visit' : 'landing';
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
      world.chosen = { moon: null, sea: null };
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
  city.pad = (dt) => {
    const pad = navigator.getGamepads?.().find((p) => p?.connected);
    if (!pad) return;
    const dead = (v: number) => (Math.abs(v) < 0.14 ? 0 : v);
    const [x, y, lx, ly] = [0, 1, 2, 3].map((i) => dead(pad.axes[i] ?? 0));
    const on = pad.buttons.map((b) => b.pressed);
    const hit = (i: number) => on[i] && !before[i];
    // Triggers drive, the way racing games do it.
    const pedal = (pad.buttons[7]?.value ?? 0) - (pad.buttons[6]?.value ?? 0);
    if (x || y || pedal || padUsed) walker.stick = { x, y: walker.model && Math.abs(pedal) > 0.05 && !walker.model.flight ? pedal : -y };
    padUsed = !!(x || y || pedal);
    walker.turnView(lx * dt * 2.6, ly * dt * 1.8);
    if (walker.model?.flight) walker.lift = (on[5] ? 1 : 0) - (on[4] ? 1 : 0);
    walker.hurry = !!on[10] || (!walker.model && !!on[5]);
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

  if (import.meta.env.DEV) Object.assign(window, { openworld: { world, walker, globe, renderer, glow, debug, sound } });
  document.body.dataset.ready = '';
}

start().catch((e) => {
  console.error(e);
  problem(
    document.createElement('canvas').getContext('webgl2')
      ? 'The world didn’t load. Check your connection, then reload the page.'
      : 'OpenWorld needs WebGL 2. Turn on hardware acceleration in your browser settings, or try another browser.',
  );
});
