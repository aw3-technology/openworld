import * as THREE from 'three';
import { lampMap, lamplit, underLamps, useLamps } from './lamplight.ts';
import { contains, Inside, square, toLocal } from '../geo/geometry.ts';
import { BARE, COVER_STEP, GRASS, type LandCover, MARSH, SCRUB, WOOD } from '../geo/cover.ts';
import { Masts } from '../modules/masts.ts';
import { grading } from '../geo/grade.ts';
import { slopeAt } from '../geo/terrain.ts';
import type { Bridge, Building, Details, Features, Place, Point, Shop, StreetTrees, Terrain } from '../geo/types.ts';
import { FIGURES } from '../modules/figures.ts';
import { Fogbank } from '../modules/fogbank.ts';
import { Beyond, type Far } from '../modules/beyond.ts';
import { cutOut, Horizon, shoreline, sketch } from '../modules/horizon.ts';
import { Landmarks } from '../modules/landmarks.ts';
import { realBeam } from '../modules/garage.ts';
import { Traffic } from '../modules/traffic.ts';
import type { Layer, Moment, Site } from '../modules/layer.ts';
import { Parked } from '../modules/parked.ts';
import { Props } from '../modules/props.ts';
import { Harbor, harborDecks, harborPaving } from '../modules/harbor.ts';
import { Shore } from '../modules/shore.ts';
import { openGround } from '../modules/sights.ts';
import { parkDeck, parkSitters, parkWalks } from '../modules/transitcenter.ts';
import { OffStreet } from '../geo/street.ts';
import { Signs } from '../modules/signs.ts';
import { Transit } from '../modules/transit.ts';
import { streetLayers } from '../modules/street.ts';
import { Dressing } from '../modules/dressing.ts';
import { Trim } from '../modules/trim.ts';
import { anyCar, CAR_KINDS, livery } from '../modules/cars.ts';
import { CAR_SHAPES, casting, crowdOf, sheltered, WALKER_SHAPES, type Warmth, warmthOf, whoIs } from '../modules/crowd.ts';
import { bridgeLanes, bridgeMeshes, bridgeWalks, Decks } from './bridge.ts';
import { at, WATER_Y, type City, type Coming, type Kerbs, type Laid, type Shape } from './build.ts';
import { Slopes } from './kerb.ts';
import { facadeMaterial } from './facade.ts';
import { SURFACE_GLSL, surfaces } from './materials.ts';
import { billows } from './noise.ts';
import { clock, discard, gaitShadow, merge, moverMaterial, paint, send, shared, still } from './shapes.ts';
import { lineUp, Queues } from '../modules/queues.ts';
import { Manners, type Passer } from '../sim/manners.ts';
import { Lawns } from '../modules/lawns.ts';
import { Folk } from '../modules/folk.ts';
import { CLUB } from '../modules/club.ts';
import { FERRY } from '../modules/ferry.ts';
import { Hall, HallWalk, type HallPlan, type Indoors } from './hall.ts';
import { Interior, lit, waitOn } from './interior.ts';
import { PLAZAS, Spots } from '../play/spots.ts';
import { SkatePlaza } from '../modules/skate.ts';
import { hillstonePatio, ORIGIN } from '../modules/hillstone.ts';
import type { Meal, Seat } from '../modules/meal.ts';
import { Heavens } from './heavens.ts';
import { depth, type Outline, Posts, type Round, row } from '../sim/posts.ts';
import { aside, Queue } from '../sim/queue.ts';
import { walkers } from '../sim/walkers.ts';
import { Solids, type Solid } from './solids.ts';
import { Fauna } from '../modules/fauna.ts';
import { lanesOf, roadTop } from '../modules/fronts.ts';
import { evenly } from '../modules/joints.ts';
import { Meadow, Trees, wild } from '../modules/flora.ts';
import { cross, crossings, drive, flows, inLanes } from '../sim/flow.ts';
import { bustle, hash, keepOff, poseAt, walkLanes, type Lane, type Pose } from '../sim/movers.ts';
import { aroundPole, direction, litPart, moonAt, siderealTime, type Vec } from '../sim/heavens.ts';
import { phases, SEA_GLSL, seaFor, swell } from '../sim/sea.ts';
import { sunFrom } from '../sim/sun.ts';
import type { Weather } from '../sim/weather.ts';

const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
const palette = (colors: string[]) => colors.map((c) => new THREE.Color(c));

const CARS = palette(['#f4f5f6', '#2b2f36', '#8b939c', '#c8ccd0', '#3a5f94', '#a6362f', '#e8b83a']);
const COATS = palette(['#36506e', '#8c4a3e', '#4d6b52', '#e0d6c4', '#2c2c31', '#b98a4a', '#7a6a8c']);
/** A line of traffic or people, and a way to go through everyone on it right now. */
type Stream = [Lane, (seconds: number, busy: number, each: (p: Pose, id: number) => void) => void];
const steady = (l: Lane): Stream => [l, (seconds, busy, each) => {
  for (let i = 0; i < l.count; i++) {
    const p = poseAt(l, i, seconds, busy);
    if (p) each(p, i);
  }
}];
/** Colours by name, read once. Never change what this returns. */
const shades = new Map<string, THREE.Color>();
const shade = (name: string) => shades.get(name) ?? shades.set(name, new THREE.Color(name)).get(name)!;
/** Shared by every district, because you and your car go from one to the next. */
const NIGHT = { value: 0 };
const CAR_RANGE = 700;
const WALKER_RANGE = 260;

/** How finely to draw what's within `to` metres, and how many of each kind at most. Any more get the next one down. */
const CAR_DETAIL = [{ to: 16, max: 4 }, { to: 70, max: 24 }, { to: CAR_RANGE, max: 120 }].map((d, i) => ({ shape: CAR_SHAPES[i], ...d }));
const LIVERY = CAR_KINDS.map((k) => { const c = livery(k); return c ? new THREE.Color(c) : null; });
const WALKER_DETAIL = [{ to: 20, max: 12 }, { to: 70, max: 36 }, { to: WALKER_RANGE, max: 90 }].map((d, i) => ({ shape: WALKER_SHAPES[i], ...d }));

/** Buildings laid out by hand. Add one here and people can walk into it. */
const HALLS: HallPlan[] = [FERRY, CLUB];
/** How far the nearest way in is. */
const nearDoor = (plan: HallPlan, east: number, north: number) => {
  const walk = new HallWalk(plan);
  return Math.min(...plan.doors.map((d) => { const [e, n] = walk.world(d.at); return Math.hypot(e - east, n - north); }));
};
const middle = (r: [number, number][]): [number, number] => [r.reduce((s, p) => s + p[0], 0) / r.length, r.reduce((s, p) => s + p[1], 0) / r.length];
function unpack(shape: Shape): THREE.BufferGeometry {
  const g = new THREE.BufferGeometry();
  for (const [name, a] of Object.entries(shape)) {
    const list = new THREE.BufferAttribute(a.array, a.size, a.normalized);
    if (name === 'index') g.setIndex(list);
    else g.setAttribute(name, list);
  }
  return g;
}

/** Grass, scrub, woodland and bare ground as the four channels of a small picture. */
function coverPicture({ cells, size }: LandCover, roads: Features['roads']): THREE.DataTexture {
  const data = new Uint8Array(size * size * 4);
  cells.forEach((v, i) => {
    const channel = v === GRASS || v === MARSH ? 0 : v === SCRUB ? 1 : v === WOOD ? 2 : v === BARE ? 3 : -1;
    if (channel >= 0) data[i * 4 + channel] = 255;
  });
  // Freeways run through rough grass and scrub, not paving, wherever the map has nothing to say.
  for (const r of roads) {
    if (r.kind !== 'major' || !r.oneway || !r.walk || r.walk[0] || r.walk[1]) continue;
    const reach = (r.width / 2 + 16) / COVER_STEP;
    for (let i = 1; i < r.points.length; i++) {
      const [a, b] = [r.points[i - 1], r.points[i]].map((p) => p.map((v) => v / COVER_STEP + (size - 1) / 2));
      const long = (b[0] - a[0]) ** 2 + (b[1] - a[1]) ** 2;
      const span = (k: 0 | 1) => [Math.max(0, Math.ceil(Math.min(a[k], b[k]) - reach)), Math.min(size - 1, Math.floor(Math.max(a[k], b[k]) + reach))];
      const [[x0, x1], [y0, y1]] = [span(0), span(1)];
      for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
        const t = long ? Math.max(0, Math.min(1, ((x - a[0]) * (b[0] - a[0]) + (y - a[1]) * (b[1] - a[1])) / long)) : 0;
        const at = (y * size + x) * 4;
        if (Math.hypot(a[0] + (b[0] - a[0]) * t - x, a[1] + (b[1] - a[1]) * t - y) > reach || data[at] + data[at + 1] + data[at + 2] + data[at + 3]) continue;
        data[at] = 160;
        data[at + 1] = 95;
      }
    }
  }
  const t = new THREE.DataTexture(data, size, size);
  t.magFilter = t.minFilter = THREE.LinearFilter;
  t.needsUpdate = true;
  return t;
}
/** California's hills are green after the winter rain and gold by summer. 0 is green. */
function dryness(latitude: number): number {
  const month = (new Date().getMonth() + (latitude < 0 ? 6 : 0)) % 12;
  return [0.05, 0, 0, 0.12, 0.4, 0.75, 0.95, 1, 1, 0.9, 0.55, 0.25][month];
}

export class PlaceScene {
  scene = new THREE.Scene();
  camera = new THREE.PerspectiveCamera(58, 1, 0.4, 15_000);
  place: Place;
  /** Sun height above the horizon, in degrees. */
  sunAltitude = 0;
  private far: Far | null;
  private features: Features;
  private solids: Solids;
  private city!: Kerbs;
  private cover: LandCover;
  private terrain: Terrain;
  private buildingMeshes!: THREE.Mesh[];
  private sun = new THREE.DirectionalLight('#ffffff', 3);
  private sky = new THREE.HemisphereLight('#ffffff', '#8a8f86', 1);
  private night = NIGHT;
  private awake = { value: 1 };
  private dome = {
    top: { value: new THREE.Color() }, horizon: { value: new THREE.Color() },
    sun: { value: new THREE.Vector3() }, glow: { value: 1 }, moon: { value: new THREE.Vector3(0, -1, 0) }, night: { value: 0 }, sheets: { value: new THREE.Vector4() }, flash: { value: 0 },
    noise: { value: billows() }, cloud: { value: 0 }, drift: { value: 0 }, cloudLight: { value: new THREE.Color() },
  };
  /** One pool per body style. */
  private cars!: THREE.InstancedMesh[];
  transit: Transit | null = null;
  parked: Parked | null = null;
  folk: Folk | null = null;
  private shops: Shop[] = [];
  /** Traffic keeps out of this circle, so it never drives through you. */
  yieldTo: (Outline & { speed: number; up: number; car: boolean }) | null = null;
  queue = new Queue();
  /** Trunks and lamp posts. */
  private posts = new Posts();
  /** Traffic close enough to touch, and how high up it is. */
  private moving: { round: Round; up: number }[] = [];
  private clock = 0;
  private layers: Layer[] = [];
  private pavements = new Map<number, number[]>();
  private corners = new Map<number, number[]>();
  private slopes!: Slopes;
  private patio: { seats: Seat[]; people: { role: string; at: Point; turn: number; up: number; place: string }[] } | null = null;
  private crockery: THREE.Material | null = null;
  private people!: THREE.InstancedMesh[];
  /** Lines of traffic, lines of people, and how each one says who's on it. */
  private carLanes!: Stream[];
  private walkLanes!: Stream[];
  private rain!: THREE.LineSegments;
  private rainFall = { value: 0 };
  private waves = { value: 0 };
  private chop = { value: 1 };
  private phase = { value: new THREE.Vector4() };
  /** Trough to crest, in metres. */
  private size = { value: 0.3 };
  private sea!: THREE.Mesh;
  private seaSeconds = 0;
  heavens = new Heavens();
  /** Chosen by the visitor. Null follows the real thing. */
  chosen: { moon: number | null; sea: number | null } = { moon: null, sea: null };
  private landmarks!: Landmarks;
  /** Ledges, rails and benches to skate on. */
  spots: Spots | null = null;
  private decks = new Decks([]);
  private trim: Trim | null = null;
  private dressing: Dressing | null = null;
  /** Moving cars within earshot. */
  traffic = 0;
  /** How bright lightning is right now, 0 to 1. */
  lightning = 0;
  private water!: THREE.MeshStandardMaterial;
  /** 0 is dry ground, 1 is standing water. */
  private wet = { value: 0 };
  /** Who walks here, for picking from at random. */
  private crowd: number[] = [];
  /** The same without children, who don't wait at the lights alone. */
  private grown: number[] = [];
  private warmth: Warmth = 'mild';
  /** Where you're looking from, so that people further off needn't be worked out. */
  private watched: Point = [0, 0];
  private manners = new Manners();
  private queues: Queues | null = null;
  private walkable: (east: number, north: number) => boolean = () => true;
  /** Every pavement people walk along, and the crossings they wait at. */
  private strolls: { along: Lane[]; lit: Stream[] } = { along: [], lit: [] };
  private mirror: THREE.PMREMGenerator | null = null;
  private skyScene = new THREE.Scene();
  private mirrored = '';
  private ambient: THREE.WebGLRenderTarget | null = null;

  /**
   * Builds a place, stopping for breath wherever `rest` says to, so the screen never freezes.
   * Given where you'll `start`, it leaves out landmarks you can't see from there. `finish` builds those.
   */
  static async make(rest: () => Promise<void>, ...[place, f, terrain, city, details, trees, far, cover, start]: [Place, Features, Terrain, Coming, Details | null, StreetTrees | null, Far | null, LandCover, Point?]): Promise<PlaceScene> {
    const work = grading(terrain, f);
    let step = work.next();
    for (; !step.done; step = work.next()) await rest();
    const world = new PlaceScene(place, f, step.value, far, cover);
    for (const wait of world.fill(f, city, details, trees, far, start)) {
      if (wait) await wait;
      await rest();
    }
    return world;
  }

  private constructor(place: Place, f: Features, terrain: Terrain, far: Far | null, cover: LandCover) {
    this.cover = cover.clearUnder(f.buildings).pave([...(PLAZAS[place.id]?.boxes ?? []).map((b) => b.at), ...harborPaving(place)], 16);
    this.place = place;
    this.far = far;
    this.terrain = terrain;
    this.features = f;
    this.solids = new Solids(place, f, terrain);
  }

  /** Everything in the place, a piece at a time. */
  /** Does what it can before the other threads are done, and hands back whichever part it has to wait for. */
  private *fill(f: Features, coming: Coming, details: Details | null, trees: StreetTrees | null, far: Far | null, start?: Point): Generator<Promise<unknown> | void> {
    const { place } = this;
    let signs: Signs | null = null;
    this.road = roadTop(f);
    this.spots = new Spots(place.id, details);
    if (place.id === 'downtown-san-francisco') {
      const { seats, people, blocks } = hillstonePatio;
      const base = this.ground(...ORIGIN) + 0.1;
      this.patio = { seats: seats.map((s) => ({ ...s, base })), people: people.map((p) => ({ ...p, up: base, place: 'Hillstone' })) };
      this.solids.blocks = blocks;
    }
    yield;

    this.scene.fog = new THREE.Fog('#ffffff', 100, 3000);
    this.addSky();
    this.water = this.waterMaterial();
    yield;

    const [e0, n0] = far ? toLocal(far.map.center, ...place.center) : [0, 0];
    const bridges: Bridge[] = [...(f.bridges ?? []), ...(far?.map.bridges ?? []).map((b) => ({
      ...b,
      points: b.points.map(([e, n, up]): [number, number, number] => [e - e0, n - n0, up]),
      supports: b.supports?.map((s) => ({ ...s, at: [s.at[0] - e0, s.at[1] - n0] as [number, number] })),
      arches: b.arches?.map((a) => a.map(([e, n]): Point => [e - e0, n - n0]) as [Point, Point]),
    }))];
    this.decks = new Decks([...bridges, ...harborDecks(place, this.ground.bind(this)), ...parkDeck(place)]);
    for (const b of bridges) {
      this.scene.add(...bridgeMeshes(b, (e, n) => this.ground(e, n), this.night));
      yield;
    }
    yield;
    const signals = details?.props.signal ?? [];
    this.carLanes = [...flows(f.roads, signals).map((l): Stream => [l, (s, busy, each) => drive(l, s, busy, each)]), ...bridgeLanes(bridges).map(steady)];
    yield;
    this.add(new Fogbank(place.radius, () => this.dome.horizon.value, matchMedia('(pointer: coarse)').matches ? 5 : 11));
    const site: Site = { ground: this.ground.bind(this), floor: this.floor.bind(this), pavement: this.pavement.bind(this), built: (e, n) => this.solids.solidAt(e, n, this.ground(e, n) + 1.5) !== null, night: this.night };
    const few = matchMedia('(pointer: coarse)').matches;
    const month = ((new Date().getMonth() + (place.center[0] < 0 ? 6 : 0)) % 12) + 1;
    const woods = yield* wild(this.cover, f.roads, f.areas, this.canStand.bind(this));
    yield;
    // These stand on the bare land, or far away.
    this.add(new Horizon(place, () => this.dome.horizon.value, !!far), new Masts(place, site));
    yield;
    if (far) this.add(new Beyond(place, far, () => this.dome.horizon.value, few));
    yield;

    yield coming.crowd;
    this.cars = [];
    for (const [detail, { shape, max }] of CAR_DETAIL.entries()) for (const kind of CAR_KINDS) {
      this.cars.push(this.addInstances(shared(`${kind} ${detail}`, () => shape(kind)), max));
      yield;
    }
    // Everyone close by is sculpted finely; further off, a sketch will do.
    this.people = [];
    for (const { shape, max } of WALKER_DETAIL) for (const figure of FIGURES) {
      this.people.push(this.addInstances(shared(`${FIGURES.indexOf(figure)} on foot ${max}`, () => shape(figure)), max, true));
      yield;
    }

    // Most landmarks stand on bare land too. The rest are built further down.
    this.landmarks = new Landmarks();
    const hidden = start && this.hiddenFrom(start);
    const landmarks = (later = hidden) => this.landmarks.build(place, f, site, { night: this.night, awake: this.awake, top: this.dome.top, horizon: this.dome.horizon }, () => this.city?.lamps ?? null, details?.shops, later);
    yield* landmarks();

    // Everything from here on may stand on a pavement.
    yield coming.kerbs.then((k) => { this.city = k; });
    const { city } = this;
    this.indexPavements();
    yield;
    this.addLamps();
    yield;
    const inRoad = lanesOf(f);
    const zebra = crossings(f.roads, signals, this.pavement.bind(this));
    yield;
    this.strolls = { along: [...bridgeWalks(bridges), ...parkWalks(place), ...walkLanes(keepOff(f.roads.filter((r) => r.kind === 'path'), (e, n) => inRoad(e, n) && !this.pavement(e, n), this.kerbside.bind(this))), ...zebra.open], lit: zebra.lit.map((l): Stream => [l, (s, busy, each) => cross(l, s, busy, each)]) };
    this.populate();
    yield;
    const grove = yield* new Trees().plant(trees, f.trees, site, month, few, woods, openGround(place), new OffStreet(f.roads));
    for (const t of grove.trunks) this.posts.add(t);
    for (const { p } of city.lamps) this.posts.add([...p, 0.13]);
    // Walls and barriers, as a row of posts too close to slip between.
    for (let i = 0; i < city.barriers.length; i += 4) {
      const [ax, ay, bx, by] = city.barriers.subarray(i, i + 4);
      const count = Math.max(1, Math.ceil(Math.hypot(bx - ax, by - ay) / 0.55));
      for (let k = 0; k <= count; k++) this.posts.add([ax + ((bx - ax) * k) / count, ay + ((by - ay) * k) / count, 0.24]);
    }
    this.add(grove);
    yield;
    const meadow = new Meadow(f.areas, f.roads, site, few, this.cover, openGround(place, 'bare'));
    this.add(meadow);
    yield;
    this.add(new Fauna(place, f, site, this.afloat.bind(this), this.waterAt.bind(this), few));
    yield;
    this.add(new Traffic(place.radius, this.afloat.bind(this), this.waterAt.bind(this), this.night, matchMedia('(pointer: coarse)').matches));
    yield;
    if (details) {
      this.transit = new Transit(inLanes(details.routes, f.roads), site);
      yield;
      const { hydrant = [], shelter = [], station = [], signal = [], stop = [] } = details.props;
      const clear = [...[...hydrant, ...shelter, ...station, ...signal, ...stop].map(([e, n]): [number, number] => [e, n]), ...details.routes.flatMap((r) => r.stops), ...f.roads.filter((r) => r.kind === 'crossing').flatMap((r) => r.points)];
      this.parked = yield* new Parked(site).fill(city.parking, clear, this.carLanes.map(([l]) => l));
      yield;
      this.shops = details.shops;
      this.folk = new Folk(f, details, city.parking, site, this.clear.bind(this), few, [...(this.patio?.people ?? []), ...parkSitters(place)]);
      yield;
      this.trim = new Trim();
      yield* this.trim.fill(f, site, details.shops.map((s) => s.at), few);
      yield;
      const props = new Props(details.props, site);
      for (const p of props.solid) this.posts.add(p);
      this.add(new Lawns(place, f, site, (e, n, room) => this.canStand(e, n) && this.posts.depth({ east: e, north: n, facing: 0, long: room, wide: room }) < 0, few, meadow.under.bind(meadow)));
      const { folk } = this;
      this.queues = new Queues(lineUp(details, site, (e, n, room) => this.canStand(e, n) && this.posts.depth({ east: e, north: n, facing: 0, long: room, wide: room }) < 0, (e, n) => folk.nearest(e, n, 0.7) !== null || folk.tables.some((t) => Math.hypot(t[0] - e, t[1] - n) < 1.35)), site, few);
      this.add(this.queues);
      yield;
      this.add(this.folk, this.transit, this.parked, props, this.trim);
      yield;
      signs = new Signs(details.shops, site, f.buildings);
      this.add(signs);
      yield;
      this.add(...streetLayers(f, details, site));
      if (this.spots?.plaza) this.add(new SkatePlaza(this.spots.plaza, site));
      yield;
    }
    this.dressing = new Dressing(this.solids.list, site, { night: this.night, awake: this.awake, top: this.dome.top, horizon: this.dome.horizon }, few);
    this.add(new Shore(place, f, site), new Harbor(place, site, few), this.dressing);
    yield;
    yield* landmarks();
    yield;
    this.add(this.landmarks);
    yield;
    yield coming.roads.then((r) => this.addGround(r));
    yield coming.houses.then((h) => { this.buildingMeshes = this.addBuildings(h); });
    const clear = () => {
      const instead = new Set(this.landmarks.instead);
      signs?.without([...instead]);
      const replaced = new Set(f.buildings.flatMap((b, i) => (instead.has(b.id.split('#')[0]) ? [i] : [])));
      this.trim?.strip(replaced);
      this.dressing?.strip(replaced);
      this.hide(new Set(this.solids.list.flatMap((s, i) => (instead.has(s.building.id.split('#')[0]) ? [i] : []))));
    };
    clear();
    if (hidden) this.unbuilt = { build: () => landmarks(() => false), clear };
    this.rain = this.addRain();

    // The world itself stays put. Left alone, it would make everything in it work out its place again every frame.
    still(this.scene);
    this.sun.castShadow = true;
    const fine = few ? 2048 : 4096;
    this.sun.shadow.mapSize.set(fine, fine);
    Object.assign(this.sun.shadow.camera, { left: -300, right: 300, top: 300, bottom: -300, near: 1, far: 1800 });
    this.sun.shadow.bias = -0.0004;
    this.sun.shadow.normalBias = 0.4;
    this.scene.add(this.sun, this.sun.target, this.sky);
    if (realBeam) {
      // Always there, since every surface is built for a fixed number of lights. By day it's simply dark.
      this.beam = new THREE.SpotLight('#fff1d6', 0, 70, 0.52, 0.85, 1.15);
      this.scene.add(this.beam, this.beam.target);
    }
  }

  get nightfall() {
    return this.night;
  }

  ground(east: number, north: number): number {
    return this.solids.ground(east, north);
  }
  /** The ground under something flying, which may be well past the edge of this district. */
  below(east: number, north: number): number {
    if (!this.far || Math.hypot(east, north) < this.place.radius) return this.ground(east, north);
    const { map, numbers } = this.far;
    const [e0, n0] = toLocal(map.center, ...this.place.center);
    const read = (g: { west: number; south: number; step: number; wide: number; high: number }, from: number, unit: number): number | null => {
      const [x, y] = [(east + e0 - g.west) / g.step, (north + n0 - g.south) / g.step];
      const [i, j] = [Math.floor(x), Math.floor(y)];
      if (i < 0 || j < 0 || i > g.wide - 2 || j > g.high - 2) return null;
      const at = from + j * g.wide + i;
      const h = [at, at + 1, at + g.wide, at + g.wide + 1].map((k) => numbers[k]);
      if (h.some((v) => v < 0)) return null;
      const [u, v] = [x - i, y - j];
      return ((h[0] * (1 - u) + h[1] * u) * (1 - v) + (h[2] * (1 - u) + h[3] * u) * v) * unit;
    };
    return Math.max(0, read(map, 0, 0.1) ?? read(map.around, map.wide * map.high, 1) ?? 0);
  }
  /** Whether there's anything to fly over here. Past the district that means the rest of the city and its hills. */
  airspace(east: number, north: number): boolean {
    if (Math.hypot(east, north) < this.place.radius - 4) return true;
    if (!this.far) return false;
    const { map } = this.far;
    const { west, south, step, wide, high } = map.around;
    const [e0, n0] = toLocal(map.center, ...this.place.center);
    const [x, y] = [east + e0 - west, north + n0 - south];
    return x > 1500 && y > 1500 && x < (wide - 1) * step - 1500 && y < (high - 1) * step - 1500;
  }
  /** Whether a spot is on a raised pavement. */
  pavement(east: number, north: number): boolean {
    const q = this.city.pavements;
    return (
      this.pavements.get(square(east / 12, north / 12))?.some((i) => {
        const [ax, ay, bx, by, nx, ny, deep] = [q[i], q[i + 1], q[i + 2], q[i + 3], q[i + 4], q[i + 5], q[i + 6]];
        const back = (east - ax) * nx + (north - ay) * ny;
        if (back < 0 || back > deep) return false;
        const along = (east - ax) * (bx - ax) + (north - ay) * (by - ay);
        return along >= 0 && along <= (bx - ax) ** 2 + (by - ay) ** 2;
      }) ?? false
    ) || this.rounded(east, north);
  }
  /** The middle of the nearest pavement that runs the same way, if there's one within a few metres. */
  private kerbside(east: number, north: number, angle: number): [number, number] | null {
    const q = this.city.pavements;
    let best: [number, number] | null = null;
    let least = 5;
    for (const de of [-6, 0, 6]) for (const dn of [-6, 0, 6]) for (const i of this.pavements.get(square((east + de) / 12, (north + dn) / 12)) ?? []) {
      const [ax, ay, bx, by, nx, ny, deep] = [q[i], q[i + 1], q[i + 2], q[i + 3], q[i + 4], q[i + 5], q[i + 6]];
      const long = Math.hypot(bx - ax, by - ay) || 1;
      if (deep < 1 || Math.abs(((bx - ax) * Math.cos(angle) + (by - ay) * Math.sin(angle)) / long) < 0.85) continue;
      const along = Math.max(0, Math.min(1, ((east - ax) * (bx - ax) + (north - ay) * (by - ay)) / (long * long)));
      const into = Math.min(deep * 0.5, 1.5);
      const at: [number, number] = [ax + (bx - ax) * along + nx * into, ay + (by - ay) * along + ny * into];
      const far = Math.hypot(at[0] - east, at[1] - north);
      if (far < least) [least, best] = [far, at];
    }
    return best;
  }
  /** Whether a spot is on the pavement inside a rounded corner. */
  private rounded(east: number, north: number): boolean {
    const q = this.city.corners;
    return this.corners.get(square(east / 12, north / 12))?.some((i) => {
      const [de, dn] = [east - q[i + 4], north - q[i + 5]];
      if (de * de + dn * dn > q[i + 6] ** 2) return false;
      // Between the two ends of the arc, seen from its middle.
      const [ax, ay, bx, by] = [q[i] - q[i + 4], q[i + 1] - q[i + 5], q[i + 2] - q[i + 4], q[i + 3] - q[i + 5]];
      const way = Math.sign(ax * by - ay * bx);
      return (ax * dn - ay * de) * way >= 0 && (de * by - dn * bx) * way >= 0;
    }) ?? false;
  }
  /** Height underfoot, on top of any pavement. */
  floor(east: number, north: number): number {
    return this.ground(east, north) + (this.pavement(east, north) ? this.slopes.height([east, north]) : Math.max(0.1, this.road(east, north)));
  }
  /** How high the road is drawn, set once there are roads. */
  private road: (east: number, north: number) => number = () => 0;
  private indexPavements() {
    const [c, r] = [this.city.corners, this.city.ramps];
    this.slopes = new Slopes(Array.from({ length: r.length / 4 }, (_, i) => ({ at: [r[i * 4], r[i * 4 + 1]], n: [r[i * 4 + 2], r[i * 4 + 3]] })));
    for (let i = 0; i < c.length; i += 7) {
      for (const key of new Set([-3, 0, 3].flatMap((x) => [-3, 0, 3].map((y) => square((c[i + 4] + x) / 12, (c[i + 5] + y) / 12))))) this.corners.set(key, [...(this.corners.get(key) ?? []), i]);
    }
    const q = this.city.pavements;
    for (let i = 0; i < q.length; i += 7) {
      const [ax, ay, bx, by, nx, ny, deep] = q.subarray(i, i + 7);
      const steps = Math.ceil(Math.hypot(bx - ax, by - ay) / 6) || 1;
      const seen = new Set<number>();
      for (let k = 0; k <= steps; k++) {
        for (const off of [0, deep / 2, deep]) seen.add(square((ax + ((bx - ax) * k) / steps + nx * off) / 12, (ay + ((by - ay) * k) / steps + ny * off) / 12));
      }
      for (const key of seen) {
        const list = this.pavements.get(key);
        if (list) list.push(i);
        else this.pavements.set(key, [i]);
      }
    }
  }
  add(...layers: Layer[]) {
    this.layers.push(...layers);
    this.scene.add(...layers.map((l) => l.object));
  }
  /** The surface that holds up something at this height: a bridge if it's on one, or else the ground. */
  under(east: number, north: number, height: number): number {
    const ground = this.ground(east, north);
    const deck = this.decks.at(east, north);
    return deck !== null && (deck > ground || !this.solids.land.has(east, north)) && height > deck - 2.5 ? deck : ground;
  }
  /** Whether someone at this height could step here. Nobody walks off the side of a bridge. */
  footing(east: number, north: number, height: number): boolean {
    const deck = this.decks.at(east, north);
    if (deck !== null && height > deck - 2.5) return !this.solids.solidAt(east, north, deck + 1);
    return height < this.ground(east, north) + 3 && this.clear(east, north);
  }
  solidAt(east: number, north: number, height: number): Building | null {
    return this.solids.solidAt(east, north, height);
  }
  /** The nearest free chair outdoors that you can order from, if there's one within reach. */
  seatNear(east: number, north: number, reach = 1.5): Seat | null {
    const near = (s: Seat) => Math.hypot(s.at[0] - east, s.at[1] - north);
    return this.patio?.seats.filter((s) => near(s) < reach).sort((a, b) => near(a) - near(b))[0] ?? null;
  }
  /** Sets a table outdoors, with someone to bring the food. */
  dine(seat: Seat): Meal {
    const meal = waitOn(seat, (this.crockery ??= lit(moverMaterial(this.night), 0.34, this.night)));
    meal.object.position.y = seat.base ?? this.ground(...seat.at);
    this.scene.add(meal.object);
    return meal;
  }
  private beam: THREE.SpotLight | null = null;
  /** Points your headlights, or puts them out. */
  shineAhead(from: THREE.Object3D | null, nose = 0, bright = 1) {
    if (!this.beam) return;
    this.beam.intensity = from ? this.night.value * 95 * bright : 0;
    if (!from || !this.beam.intensity) return;
    from.updateMatrixWorld();
    this.beam.position.set(nose, 0.95, 0).applyMatrix4(from.matrixWorld);
    this.beam.target.position.set(nose + 24, -1.1, 0).applyMatrix4(from.matrixWorld);
    this.beam.target.updateMatrixWorld();
  }
  /** How deep an outline is into a tree, a lamp post, a wall or moving traffic. Below nought it's clear of them. */
  touching(o: Outline, up: number, high = 0): number {
    return Math.max(...this.touches(o, up, high));
  }
  /** The same for things that stay put and for traffic, apart: a nudge from a car is no way through a wall. */
  touches(o: Outline, up: number, high = 0): [fixed: number, moving: number] {
    let most = -Infinity;
    for (const m of this.moving) if (Math.abs(m.up - up) < 2) most = Math.max(most, depth(o, m.round));
    return [Math.abs(up - this.ground(o.east, o.north)) < 4 ? this.posts.depth(o, high) : -Infinity, most];
  }
  /** Whether there's room here, counting parked cars. */
  clear(east: number, north: number): boolean {
    return this.canStand(east, north) && !this.parked?.hits(east, north);
  }
  canStand(east: number, north: number): boolean {
    return this.solids.canStand(east, north);
  }

  /** The building you could walk into from here, and the shop you'd be walking into. */
  doorway(east: number, north: number): { solid: Solid; shop: Shop | null } | null {
    const up = this.ground(east, north) + 1.2;
    for (let r = 0.6; r < 3; r += 0.6) {
      for (let k = 0; k < 16; k++) {
        const [e, n] = [east + Math.cos((k / 16) * 6.283) * r, north + Math.sin((k / 16) * 6.283) * r];
        const building = this.solids.solidAt(e, n, up);
        const solid = building && this.solids.list.find((s) => s.building === building);
        if (!solid || solid.top - solid.bottom < 2.8) continue;
        // Buildings laid out by hand have real doors, so you need to be at one.
        const plan = HALLS.find((h) => h.ids.includes(solid.building.id));
        if (plan) return nearDoor(plan, east, north) < 9 ? { solid, shop: null } : null;
        const shop = this.shops.map((s) => ({ s, d: Math.hypot(s.at[0] - east, s.at[1] - north) })).filter((x) => x.d < Math.max(3.4, x.s.width / 2 + 1.5)).sort((a, b) => a.d - b.d)[0]?.s ?? this.shops.find((s) => s.building === solid.building.id) ?? null;
        return { solid, shop };
      }
    }
    return null;
  }
  /** Stops drawing some buildings. Where they stood is still solid. */
  private hide(gone: Set<number>, keep?: { mesh: THREE.Mesh; from: number; was: Uint32Array }[]) {
    for (const mesh of this.buildingMeshes) {
      let start = 0;
      for (const o of mesh.userData.owners as { end: number; index: number }[]) {
        if (gone.has(o.index)) {
          // Corners are shared, so it's the faces that go: each closes up onto one corner.
          const faces = mesh.geometry.getIndex()!;
          const list = (faces.array as Uint32Array).subarray(start * 3, o.end * 3);
          keep?.push({ mesh, from: start * 3, was: list.slice() });
          list.fill(list[0]);
          faces.needsUpdate = true;
        }
        start = o.end;
      }
    }
  }
  private hidden: { mesh: THREE.Mesh; from: number; was: Uint32Array }[] = [];
  /** Takes the outside of a building away and puts its inside there. */
  enter({ solid, shop }: { solid: Solid; shop: Shop | null }, from: [number, number]): Indoors {
    const ring = solid.building.rings[0];
    const parts = this.solids.list.filter((s) => s === solid || (s.box[0] < solid.box[2] && s.box[2] > solid.box[0] && s.box[1] < solid.box[3] && s.box[3] > solid.box[1] && ((!!s.building.name && s.building.name === solid.building.name) || contains(ring, ...middle(s.building.rings[0])) || contains(s.building.rings[0], ...middle(ring)))) || (!!s.building.name && s.building.name === solid.building.name && Math.hypot(s.box[0] - solid.box[0], s.box[1] - solid.box[1]) < 90));
    const plan = HALLS.find((h) => h.ids.includes(solid.building.id));
    const inside = plan ? new Hall(plan, solid.building, from, this.hallFloor(plan)) : new Interior(solid, parts, from, this.beneath(solid, parts, from), shop);
    const gone = new Set(parts.map((p) => this.solids.list.indexOf(p)));
    this.hide(gone, this.hidden);
    this.trim?.open(gone);
    this.dressing?.open(gone);
    this.landmarks.open(parts.map((p) => p.building.id.split('#')[0]));
    this.scene.add(inside.object);
    this.within = inside;
    return inside;
  }
  /** The building you're in, which keeps the rain off. */
  private within: Indoors | null = null;
  /** The highest ground a building stands on, so the street never shows through its floor. */
  private hallFloor(plan: HallPlan): number {
    const walk = new HallWalk(plan);
    const [w, h] = plan.half;
    let top = -Infinity;
    for (let x = -w; x <= w; x += w / 24) for (let z = -h; z <= h; z += h / 8) top = Math.max(top, this.floor(...walk.world([x, z])));
    return top;
  }
  /** The same for every other building, while leaving it at least one floor. */
  private beneath(solid: Solid, parts: Solid[], from: [number, number]): number {
    let top = this.floor(...from);
    for (const { box: [w, s, e, n], building } of parts) {
      if (building.base > 0) continue;
      for (let i = 0; i <= 14; i++) for (let j = 0; j <= 14; j++) {
        const p: [number, number] = [w + ((e - w) * i) / 14, s + ((n - s) * j) / 14];
        if (contains(building.rings[0], ...p)) top = Math.max(top, this.floor(...p));
      }
      for (const p of building.rings[0]) top = Math.max(top, this.floor(...p));
    }
    return Math.max(this.floor(...from), Math.min(top, Math.max(solid.top, ...parts.map((p) => p.top)) - 3));
  }
  leave(inside: Indoors) {
    this.within = null;
    inside.dispose();
    for (const { mesh, from, was } of this.hidden) {
      const faces = mesh.geometry.getIndex()!;
      (faces.array as Uint32Array).set(was, from);
      faces.needsUpdate = true;
    }
    this.hidden = [];
    this.landmarks.open([]);
    this.trim?.open(new Set());
    this.dressing?.open(new Set());
  }

  /** Height of the water above sea level, waves and all. */
  waterAt(east: number, north: number): number {
    return WATER_Y + swell(east, north, this.seaSeconds, this.size.value);
  }
  get waveHeight() {
    return this.size.value;
  }
  /** Whether there's open water here. */
  afloat(east: number, north: number): boolean {
    return Math.hypot(east, north) < this.place.radius - 6 && !this.solids.land.has(east, north);
  }

  private lawns: Inside | null = null;
  /** Grass or bare earth, rather than something paved. */
  soft(east: number, north: number): boolean {
    return (this.lawns ??= new Inside(this.features.areas.filter((a) => a.kind === 'green').map((a) => a.ring))).has(east, north);
  }

  private addBuildings(buildings: City['buildings']): THREE.Mesh[] {
    const material = facadeMaterial({ night: this.night, awake: this.awake, top: this.dome.top, horizon: this.dome.horizon });
    return buildings.map((b) => {
      const mesh = new THREE.Mesh(unpack(b.shape), material);
      mesh.castShadow = mesh.receiveShadow = true;
      mesh.userData.owners = b.owners;
      this.scene.add(still(mesh));
      return mesh;
    });
  }

  /** The bay: two layers of ripples, reflecting the sky more as you look across it. */
  private waterMaterial(): THREE.MeshStandardMaterial {
    const m = new THREE.MeshStandardMaterial({ color: '#16384a', roughness: 0.16 });
    m.onBeforeCompile = (s) => {
      Object.assign(s.uniforms, { uNight: this.night, uSwell: this.size, uPhase: this.phase, uEdge: { value: shoreline(this.place) ? 1e6 : this.place.radius }, uNoise: { value: billows() }, uTime: this.waves, uTop: this.dome.top, uHorizon: this.dome.horizon, uChop: this.chop });
      s.vertexShader = s.vertexShader
        .replace('#include <common>', `#include <common>\nvarying vec3 vSea;${SEA_GLSL}`)
        .replace('#include <begin_vertex>', `#include <begin_vertex>
          vec2 spot = position.xz + modelMatrix[3].xz;
          transformed.y += seaWave(spot).y * smoothstep(420.0, 60.0, length(position.xz));
          vSea = vec3(spot.x, transformed.y + modelMatrix[3].y, spot.y);`);
      s.fragmentShader = s.fragmentShader
        .replace(
          '#include <common>',
          `#include <common>
          varying vec3 vSea; uniform sampler2D uNoise; uniform float uTime, uChop, uEdge, uNight;${SEA_GLSL} uniform vec3 uTop, uHorizon;
          float swell(vec2 p) {
            return texture2D(uNoise, p / 61.0 + uTime * vec2(0.006, 0.004)).r + 0.6 * texture2D(uNoise, p / 23.0 - uTime * vec2(0.011, -0.007)).r + 0.3 * texture2D(uNoise, p.yx / 7.0 + uTime * vec2(0.03, 0.02)).r;
          }`,
        )
        .replace(
          '#include <normal_fragment_maps>',
          `vec2 q = vSea.xz; if (length(q) > uEdge) discard; float far = length(vSea - cameraPosition); float e = 0.35 + far * 0.004;
          float h0 = swell(q);
          vec3 ripple = normalize(vec3(h0 - swell(q + vec2(e, 0.0)), e / (0.9 * uChop) , h0 - swell(q + vec2(0.0, e))));
          ripple = normalize(mix(ripple, vec3(0.0, 1.0, 0.0), smoothstep(300.0, 2600.0, far) * 0.8));
          vec3 wave = seaWave(q);
          ripple = normalize(ripple - vec3(wave.x, 0.0, wave.z) * smoothstep(1400.0, 100.0, far));
          normal = normalize((viewMatrix * vec4(ripple, 0.0)).xyz);
          // White water, only where big waves break.
          float torn = texture2D(uNoise, q / 9.0 + uTime * 0.01).r * 0.6 + texture2D(uNoise, q / 3.1).r * 0.4;
          float foam = smoothstep(0.55, 0.95, uSwell * 0.42) * smoothstep(0.35, 0.95, wave.y / max(uSwell * 0.5, 0.01)) * smoothstep(0.79, 0.87, torn);`,
        )
        .replace(
          '#include <opaque_fragment>',
          `vec3 look = normalize(vSea - cameraPosition);
          vec3 up = reflect(look, ripple); up.y = abs(up.y);
          vec3 above = mix(uHorizon, uTop, pow(clamp(up.y, 0.0, 1.0), 0.5));
          // Waves too small to draw scatter the light, so a low sun or moon leaves a path, not a blinding sheet.
          vec3 glint = reflectedLight.directSpecular * 0.7;
          float most = 5.0 * pow(0.1, uNight);
          glint *= most / (most + max(glint.r, max(glint.g, glint.b)));
          float skim = 0.03 + 0.85 * pow(1.0 - max(dot(-look, ripple), 0.0), 4.0);
          outgoingLight = mix(reflectedLight.directDiffuse + reflectedLight.indirectDiffuse, above, skim) + glint;
          outgoingLight = mix(outgoingLight, (uHorizon + reflectedLight.directDiffuse * 4.0) * 0.8, foam * 0.85);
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
        uniform vec3 top, horizon, sun, cloudLight, moon; uniform float glow, night, cloud, drift, flash; uniform vec4 sheets; uniform sampler2D noise; varying vec3 vP;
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
          // The moon, lit from wherever the sun really is. Drawn a little large, as it always seems.
          float edge = dot(d, moon);
          const float SIZE = 0.0125;
          if (edge > 0.0 && night > 0.0) {
            vec3 side = normalize(cross(vec3(0.0, 1.0, 0.0), moon)); vec3 over = cross(moon, side);
            vec2 q = vec2(dot(d, side), dot(d, over)) / SIZE;
            float r2 = dot(q, q);
            float inside = smoothstep(1.0, 0.9, r2);
            vec3 face = side * q.x + over * q.y - moon * sqrt(max(0.0, 1.0 - r2));
            float lit = smoothstep(-0.04, 0.16, dot(face, sun));
            float seas = 0.72 + 0.5 * texture2D(noise, q * 0.13 + 0.4).r - 0.25 * smoothstep(0.8, 0.88, texture2D(noise, q * 0.09 + 0.1).r);
            c = mix(c, vec3(1.0, 0.97, 0.9) * (lit * seas * 1.35 + 0.018), inside * (0.35 + 0.65 * night) * (lit * 0.98 + 0.02 * night));
            c += vec3(0.55, 0.65, 0.9) * (pow(edge, 700.0) * 0.22 + pow(edge, 40.0) * 0.035) * night * (0.5 - 0.5 * dot(sun, moon));
          }
          if (d.y > 0.01) {
            vec2 p = d.xz / (d.y + 0.16) * 0.11 + vec2(drift, drift * 0.4);
            float rim = smoothstep(0.01, 0.16, d.y);
            vec3 dusk = ember * 1.1; float fire = low * towards * exp(-d.y * 3.0);
            // High wisps, combed out by the wind.
            vec2 w = mat2(0.86, -0.5, 0.5, 0.86) * (p * 0.8 + 0.17); w += (texture2D(noise, p * 0.7).rg - 0.5) * 0.16;
            float hair = texture2D(noise, w * vec2(0.55, 3.4)).r * 0.55 + texture2D(noise, w * vec2(1.7, 9.0)).r * 0.3 + texture2D(noise, w * 0.8).r * 0.35;
            float a1 = smoothstep(1.05 - sheets.x * 0.12, 1.15 - sheets.x * 0.1, hair) * 0.7 * step(0.02, sheets.x);
            c = mix(c, mix(cloudLight * 1.02, dusk, fire * 0.85), a1 * rim);
            // Ripples at middle height, in patches.
            float cells = texture2D(noise, p * 6.5 + (texture2D(noise, p * 2.0).rg - 0.5) * 0.25).r * 0.7 + texture2D(noise, p * 15.0).r * 0.3;
            float field = texture2D(noise, p * 0.75 + 0.6).r;
            float a2 = smoothstep(0.765, 0.83, cells) * smoothstep(0.96 - sheets.y * 0.2, 1.02 - sheets.y * 0.17, field) * 0.85 * step(0.02, sheets.y);
            c = mix(c, mix(cloudLight * (0.86 + cells * 0.24), dusk, fire * 0.8), a2 * rim);
            // Puffs and banks low down.
            float n = texture2D(noise, p).r * 0.6 + texture2D(noise, p * 2.7 + 0.3).r * 0.28 + texture2D(noise, p * 6.3).r * 0.12;
            float lit = n - (texture2D(noise, p + sun.xz * 0.03).r * 0.6 + texture2D(noise, p * 2.7 + 0.3 + sun.xz * 0.05).r * 0.28) - 0.05;
            float bank = 0.93 - sheets.z * 0.33; float a = smoothstep(bank, bank + 0.028, n) * rim * step(0.02, sheets.z);
            float belly = smoothstep(bank, bank + 0.11, n);
            vec3 near = mix(cloudLight, horizon * 1.05, smoothstep(0.5, 0.0, d.y) * 0.6) * (0.92 - belly * 0.3 + clamp(lit, -0.12, 0.2) * 1.5) + vec3(1.0, 0.5, 0.25) * pow(s, 5.0) * glow * 0.35;
            near = mix(near, dusk, fire * 0.6);
            c = mix(c, near, a * 0.94);
            // One grey lid over everything.
            float lid = texture2D(noise, p * 0.6).r * 0.6 + texture2D(noise, p * 2.1 + 0.2).r * 0.4;
            c = mix(c, mix(cloudLight * 0.8, horizon, 0.45) * (0.72 + lid * 0.5) * (1.0 - sheets.w * 0.42), smoothstep(0.75, 1.0, sheets.z) * rim * 0.96);
            c += vec3(0.75, 0.8, 1.0) * flash * smoothstep(0.66, 0.88, lid) * rim;
          }
          gl_FragColor = vec4(c, 1.0);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
    });
    const dome = new THREE.Mesh(new THREE.SphereGeometry(4000, 32, 24), material);
    // Drawn last, so none of it is worked out behind buildings.
    dome.renderOrder = 1;
    dome.frustumCulled = false;
    // First of all, so the hills on the horizon can go over it.
    dome.renderOrder = -100;
    this.scene.add(this.heavens.object);
    dome.onBeforeRender = (_r, _s, camera) => dome.position.setFromMatrixPosition(camera.matrixWorld);
    this.scene.add(dome);
    const copy = new THREE.Mesh(dome.geometry, material);
    copy.frustumCulled = false;
    // What the ground throws back up.
    const floor = new THREE.Mesh(new THREE.CircleGeometry(3000, 24).rotateX(-Math.PI / 2).translate(0, -20, 0), this.bounce);
    this.skyScene.add(copy, floor);
  }

  private bounce = new THREE.MeshBasicMaterial();
  /** Lights everything from the live sky, redrawn only when the sky has changed. */
  reflectSky(renderer: THREE.WebGLRenderer) {
    const key = [this.sunAltitude.toFixed(0), this.dome.cloud.value.toFixed(1), this.dome.sheets.value.toArray().map((v) => v.toFixed(1)).join(), this.dome.sun.value.x.toFixed(1)].join();
    if (key === this.mirrored) return;
    this.mirrored = key;
    this.mirror ??= new THREE.PMREMGenerator(renderer);
    this.bounce.color.copy(this.dome.horizon.value).multiplyScalar(0.34);
    const glow = this.dome.glow.value;
    const old = this.ambient;
    // The sun itself is already a light, so only its haze belongs in here.
    this.dome.glow.value = glow * 0.35;
    // Shade in a real street is lit by walls as well as sky, so it's never pure blue.
    const blue = this.dome.top.value.clone();
    const grey = blue.r * 0.3 + blue.g * 0.59 + blue.b * 0.11;
    this.dome.top.value.lerp(new THREE.Color(grey * 1.12, grey, grey * 0.9), 0.62);
    const clear = renderer.autoClear;
    renderer.autoClear = true;
    this.ambient = this.mirror.fromScene(this.skyScene, 0.02, 1, 6000);
    renderer.autoClear = clear;
    this.dome.glow.value = glow;
    this.dome.top.value.copy(blue);
    this.scene.environment = this.ambient.texture;
    old?.dispose();
  }

  private unbuilt: { build: () => Generator<void>; clear: () => void } | null = null;
  /** Tells which spots are far off and out of sight behind buildings or hills. */
  private hiddenFrom(from: Point): (at: Point, size: number) => boolean {
    const eye = this.ground(...from) + 1.7;
    const blocked = (to: Point) => {
      const [de, dn] = [to[0] - from[0], to[1] - from[1]];
      const steps = Math.ceil(Math.hypot(de, dn) / 6);
      // Seeing its roof is enough to spoil the surprise.
      const rise = this.ground(...to) + 45 - eye;
      for (let i = 1; i < steps; i++) {
        const t = i / steps;
        const [e, n, up] = [from[0] + de * t, from[1] + dn * t, eye + rise * t];
        if (this.ground(e, n) > up || this.solids.solidAt(e, n, up)) return true;
      }
      return false;
    };
    return (at, size) => {
      const far = Math.hypot(at[0] - from[0], at[1] - from[1]);
      if (far - size < 400) return false;
      const side: Point = [((at[1] - from[1]) / far) * size, (-(at[0] - from[0]) / far) * size];
      return [-1, -0.5, 0, 0.5, 1].every((k) => blocked([at[0] + side[0] * k, at[1] + side[1] * k]));
    };
  }
  /** Builds what was left out at the start, once you're out and about. Stops if you leave. */
  async finish(rest: () => Promise<void>, renderer: THREE.WebGLRenderer, fancy: boolean, left: () => boolean) {
    if (!this.unbuilt) return;
    const { build, clear } = this.unbuilt;
    this.unbuilt = null;
    const fresh: THREE.Object3D[] = [];
    this.landmarks.show = (o) => void fresh.push(o);
    for (const _ of build()) {
      await rest();
      for (let o = fresh.shift(); o; o = fresh.shift()) {
        if (left()) return;
        const things: THREE.Mesh[] = [];
        o.updateMatrixWorld(true);
        o.traverseVisible((m) => (m as THREE.Mesh).geometry && !(m instanceof THREE.InstancedMesh && !m.count) && things.push(m as THREE.Mesh));
        await this.ready(things, rest, renderer, fancy);
        // Even if you've left by now, so that it's thrown away with the rest.
        this.landmarks.object.add(o);
      }
      if (left()) return;
    }
    this.landmarks.open();
    // Taking plain buildings away mustn't disturb the one you're in.
    while (this.within) await rest();
    if (!left()) clear();
  }

  private addGround(roads: Laid) {
    const { radius } = this.place;
    // Past the edge isn't built yet. Around the bay the land is a plain sketch and the water carries on.
    const land = shoreline(this.place);
    const outside = land ? new THREE.ShapeGeometry(cutOut(land, radius)) : new THREE.RingGeometry(radius, 7000, 128);
    const blank = new THREE.Mesh(outside.rotateX(-Math.PI / 2), sketch(land ? '#b9bcb2' : '#dfe5ea'));
    blank.visible = !this.far;
    blank.position.y = -0.05;
    // Rings that widen with distance, so waves are finest where you're looking from.
    const small = matchMedia('(pointer: coarse)').matches;
    const [around, growth] = small ? [80, 1.075] : [168, 1.043];
    const pos: number[] = [0, 0, 0];
    const index: number[] = [];
    let rings = 0;
    for (let r = 1.6; r < (this.far ? 13_000 : land ? 5000 : radius * 2.1); r *= growth, rings++) for (let k = 0; k < around; k++) pos.push(Math.cos((k / around) * Math.PI * 2) * r, 0, Math.sin((k / around) * Math.PI * 2) * r);
    for (let k = 0; k < around; k++) index.push(0, 1 + ((k + 1) % around), 1 + k);
    for (let i = 1; i < rings; i++) {
      for (let k = 0; k < around; k++) {
        const [p, q] = [1 + (i - 1) * around + k, 1 + (i - 1) * around + ((k + 1) % around)];
        index.push(p, q, p + around, q, q + around, p + around);
      }
    }
    const net = new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)).setIndex(index);
    net.setAttribute('normal', new THREE.Float32BufferAttribute(pos.map((_, i) => (i % 3 === 1 ? 1 : 0)), 3));
    const water = (this.sea = new THREE.Mesh(net, this.water));
    water.position.y = WATER_Y;
    water.frustumCulled = false;
    const bank = new THREE.Mesh(
      new THREE.CylinderGeometry(radius, radius, -WATER_Y, 128, 1, true).translate(0, WATER_Y / 2, 0),
      new THREE.MeshStandardMaterial({ color: '#dbe5ee', side: THREE.BackSide, roughness: 1 }),
    );

    const material = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95 });
    material.onBeforeCompile = (s) => {
      lamplit(s);
      Object.assign(s.uniforms, surfaces, { uNoise: { value: billows() }, uWet: this.wet, uCover: { value: coverPicture(this.cover, this.features.roads) }, uSpan: { value: this.cover.size * COVER_STEP }, uDry: { value: dryness(this.place.center[0]) } });
      s.vertexShader = s.vertexShader
        .replace('#include <common>', '#include <common>\nattribute float kind; varying float vKind; varying vec3 vGround; varying vec3 vUp;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\nvKind = kind; vGround = position; vUp = normal;');
      s.fragmentShader = s.fragmentShader
        .replace('#include <common>', `#include <common>\nvarying float vKind; varying vec3 vGround; varying vec3 vUp; uniform sampler2D uNoise, uCover; uniform float uWet, uSpan, uDry;\n${SURFACE_GLSL}`)
        .replace(
          '#include <color_fragment>',
          `#include <color_fragment>
          vec2 at = vGround.xz; bool earth = vKind > 4.5 && vKind < 5.5; float dryable = (vKind > 2.5 && vKind < 3.5) || earth ? 0.0 : 1.0;
          float coarse = texture2D(uNoise, at / 47.0).r - 0.5;
          float fine = texture2D(uNoise, at / 5.3).r - 0.5;
          float wide = texture2D(uNoise, at / 210.0).r - 0.5;
          // What grows here: grass, scrub, woodland and bare ground, with ragged edges.
          vec4 grows = vec4(0.0); float wildness = 0.0;
          if (earth || (vKind > 2.5 && vKind < 3.5)) {
            vec2 off = vec2(fine + coarse, texture2D(uNoise, at / 9.1 + 0.37).r - 0.5 + coarse) * 11.0;
            grows = texture2D(uCover, vec2(at.x + off.x, -at.y + off.y) / uSpan + 0.5);
            wildness = min(1.0, dot(grows, vec4(1.0)));
            // Nobody paves a hillside, whatever the map says.
            float bankside = earth ? smoothstep(0.955, 0.9, vUp.y + fine * 0.05) : 0.0;
            grows = mix(vec4(0.55, 0.35, 0.0, 0.1), grows, smoothstep(0.0, 0.35, wildness));
            wildness = max(wildness, bankside);
            if (earth) wildness = smoothstep(0.32, 0.6, wildness + fine * 0.25);
          }
          bool land = earth && wildness < 0.5; bool wild = (earth || (vKind > 2.5 && vKind < 3.5)) && !land;
          float stuff = land ? 1.0 : earth ? 2.0 : vKind > 2.5 ? 2.0 : vKind > 1.5 ? 1.0 : 0.0;
          float size = stuff > 1.5 ? 2.4 : 3.0;
          // Two sizes of the same scan, mixed unevenly, so the repeat never shows.
          vec2 turned = mat2(0.8, 0.6, -0.6, 0.8) * at / (size * 2.7);
          float blend = smoothstep(-0.12, 0.12, fine + coarse * 0.6);
          vec3 grain = mix(matColour(stuff, at / size), matColour(stuff, turned), blend * 0.6);
          vec3 bump = mix(matSurface(stuff, at / size), matSurface(stuff, turned), blend * 0.6);
          if (vKind > 7.5) {
            // A cast-iron cover with its raised squares.
            vec2 c = abs(fract(at / 0.09) - 0.5); float seen = 1.0 - smoothstep(0.2, 0.8, max(fwidth(at.x), fwidth(at.y)) / 0.09);
            diffuseColor.rgb *= (1.0 + coarse * 0.4) * mix(0.85, step(0.16, min(c.x, c.y)) * 0.5 + 0.6, seen);
          } else if (vKind > 6.5) {
            float bar = fract((at.x + at.y) / 0.1); float seen = 1.0 - smoothstep(0.2, 0.8, max(fwidth(at.x), fwidth(at.y)) / 0.07);
            diffuseColor.rgb *= mix(0.6, step(0.45, bar) * 0.85 + 0.12, seen);
          } else if (vKind > 5.5) {
            // Rows of domes to feel underfoot.
            vec2 c = fract(at / 0.075) - 0.5; float d = length(c); float seen = 1.0 - smoothstep(0.2, 0.8, max(fwidth(at.x), fwidth(at.y)) / 0.075);
            diffuseColor.rgb *= (0.92 + coarse * 0.35) * mix(1.0, 0.82 + 0.34 * smoothstep(0.36, 0.2, d) + 0.25 * c.y * step(d, 0.36), seen);
          } else if (wild) {
            vec3 lawn = vec3(0.108, 0.175, 0.052) * grain * (1.0 + coarse * 0.7 + wide * 0.5);
            vec3 meadow = mix(vec3(0.125, 0.165, 0.055), vec3(0.42, 0.32, 0.14), uDry * clamp(0.75 + coarse * 1.4 + wide, 0.0, 1.0)) * grain * (1.0 + coarse * 0.8);
            vec3 bush = mix(vec3(0.085, 0.105, 0.045), vec3(0.17, 0.15, 0.075), clamp(fine * 2.0 + 0.4 + coarse, 0.0, 1.0)) * grain;
            vec3 litter = mix(vec3(0.085, 0.062, 0.036), vec3(0.075, 0.095, 0.035), clamp(fine * 2.6 + coarse * 2.0 + 0.35, 0.0, 1.0)) * mix(vec3(1.0), grain, 0.8);
            float high = smoothstep(5.0, 16.0, vGround.y + coarse * 5.0);
            vec3 sand = mix(vec3(0.56, 0.44, 0.28), vec3(0.24, 0.185, 0.12), high) * (1.0 + coarse * 0.35 + fine * 0.2 + wide * 0.3) * mix(vec3(1.0), grain, 0.35);
            vec3 natural = (meadow * grows.r + bush * grows.g + litter * grows.b + sand * grows.a) / max(0.001, dot(grows, vec4(1.0)));
            // Parks stay lawns unless something else is known to grow there.
            diffuseColor.rgb = vKind < 3.5 ? mix(lawn, natural, clamp(grows.g + grows.b * 0.85 + grows.a, 0.0, 1.0)) : natural;
            // Too steep for soil.
            float cliff = smoothstep(0.86, 0.7, vUp.y + fine * 0.12);
            // Rock in tilted beds, broken by cracks, with scrub holding on where it can.
            vec2 face = vec2((at.x + at.y) * 0.7, vGround.y + (at.x - at.y) * 0.22);
            float beds = texture2D(uNoise, face * vec2(0.021, 0.16)).r - 0.5;
            float chips = texture2D(uNoise, face * vec2(0.13, 0.21) + 0.3).r;
            vec3 rock = mix(vec3(0.17, 0.135, 0.105), vec3(0.3, 0.255, 0.2), clamp(0.45 + beds * 1.8 + wide, 0.0, 1.0)) * (0.8 + (chips - 0.5) * 1.1) * matColour(5.0, face / 5.0);
            rock *= 1.0 - 0.45 * smoothstep(0.05, 0.0, abs(chips - 0.47));
            rock = mix(rock, bush, smoothstep(0.08, 0.3, coarse + fine * 0.7) * 0.75 * smoothstep(0.45, 0.75, vUp.y));
            diffuseColor.rgb = mix(diffuseColor.rgb, rock, cliff);
          } else if (vKind > 3.5 && vKind < 4.5) {
            // Kerbstones, a little lighter, with a joint every couple of metres.
            diffuseColor.rgb *= matColour(5.0, at / 1.7) * (1.0 + coarse * 0.3);
            bump = matSurface(5.0, at / 1.7);
          } else if (vKind > 1.5) {
            vec2 t = at / 1.5; vec2 w = fwidth(t) + 0.0001;
            vec2 j = smoothstep(vec2(0.008) + w, vec2(0.0), min(fract(t), 1.0 - fract(t)));
            float shown = 1.0 - smoothstep(0.03, 0.2, max(w.x, w.y));
            float slab = fract(sin(dot(floor(t), vec2(12.98, 78.23))) * 43758.5);
            float gum = smoothstep(0.985, 0.995, fract(sin(dot(floor(at * 5.0), vec2(39.34, 11.13))) * 24634.6)) * shown;
            diffuseColor.rgb *= grain * (1.0 + coarse * 0.24 + ((slab - 0.5) * 0.14 - max(j.x, j.y) * 0.4 - gum * 0.18) * shown);
          } else if (vKind > 0.5) {
            // Patches, tar-sealed cracks and the dark stripe where engines drip.
            float crack = texture2D(uNoise, at / 13.0).r;
            float tar = smoothstep(0.012, 0.0, abs(crack - 0.5)) * smoothstep(0.02, 0.12, wide + 0.05);
            float patchy = step(0.62, texture2D(uNoise, floor(at / 7.0) / 9.7).r) * 0.16;
            diffuseColor.rgb *= grain * (1.0 + coarse * 0.4 + fine * 0.15 - tar * 0.45 - patchy);
          } else {
            // Paint wears through to the road.
            diffuseColor.rgb *= mix(1.0, 0.55, smoothstep(0.05, 0.3, fine + coarse * 0.7)) * (0.7 + 0.3 * grain);
          }
          float puddle = uWet * smoothstep(0.05, 0.2, coarse + fine * 0.35) * dryable;
          diffuseColor.rgb *= 1.0 - uWet * 0.38 * dryable - puddle * 0.2;`,
        )
        .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
          roughnessFactor = mix(clamp(bump.z * 0.85 + 0.15, 0.3, 1.0), 0.32, uWet * dryable);
          roughnessFactor = mix(roughnessFactor, 0.04, puddle);
          if (wild) roughnessFactor = 1.0;`)
        .replace('#include <normal_fragment_maps>', `vec3 lift = normalize(vUp + vec3(bump.x, 0.0, bump.y) * (1.0 - puddle) * 0.9);
          normal = normalize((viewMatrix * vec4(lift, 0.0)).xyz);`)
        // Seen at a low angle, wet ground mirrors the dark foot of whatever's across the street, not the bright sky.
        .replace('#include <lights_fragment_end>', `#include <lights_fragment_end>
          float open = smoothstep(0.02, 0.75, abs(dot(normal, normalize(vViewPosition))));
          reflectedLight.indirectSpecular *= mix(1.0, mix(0.2, 1.0, open), uWet);`);
    };
    const meshes = [...roads.ground, ...this.city.ground].map((g) => new THREE.Mesh(unpack(g), material));
    const stone = underLamps(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, side: THREE.DoubleSide }));
    // Shores and the walls beside roads are rock and old concrete, so they get a surface to look at up close.
    const worn = (rough: number) => {
      const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, side: THREE.DoubleSide });
      m.onBeforeCompile = (s) => {
        lamplit(s);
        Object.assign(s.uniforms, surfaces, { uNoise: { value: billows() }, uRough: { value: rough } });
        s.vertexShader = s.vertexShader
          .replace('#include <common>', '#include <common>\nvarying vec3 vRock; varying vec3 vOut;')
          .replace('#include <begin_vertex>', '#include <begin_vertex>\nvRock = position; vOut = normal;');
        s.fragmentShader = s.fragmentShader
          .replace('#include <common>', `#include <common>\nvarying vec3 vRock, vOut; uniform sampler2D uNoise; uniform float uRough;\n${SURFACE_GLSL}
            float creases(vec2 p) { float a = texture2D(uNoise, p / 7.0).r, b = texture2D(uNoise, p / 2.3 + 0.4).r; return a * 0.6 + b * 0.4; }`)
          .replace('#include <color_fragment>', `#include <color_fragment>
            vec3 w = pow(abs(normalize(vOut)), vec3(4.0)); w /= w.x + w.y + w.z;
            vec3 r = vRock; r.y = r.y * 1.8 + r.x * 0.25;
            vec3 scan = matColour(5.0, r.zy / 4.0) * w.x + matColour(5.0, r.xz / 4.0) * w.y + matColour(5.0, r.xy / 4.0) * w.z;
            float crease = creases(r.zy) * w.x + creases(r.xz) * w.y + creases(r.xy) * w.z;
            float split = smoothstep(0.035, 0.0, abs(crease - 0.5));
            diffuseColor.rgb *= mix(vec3(1.0), mix(vec3(1.0), scan, 0.85) * (1.02 + (crease - 0.5) * 1.8) * (1.0 - split * 0.4), uRough);`)
          .replace('#include <normal_fragment_maps>', `vec3 dx = dFdx(vViewPosition), dy = dFdy(vViewPosition);
            float hx = dFdx(crease), hy = dFdy(crease);
            vec3 c1 = cross(dy, normal), c2 = cross(normal, dx); float area = dot(dx, c1);
            float seen = 1.0 - smoothstep(0.1, 0.6, max(length(dx), length(dy)));
            normal = normalize(abs(area) * normal - sign(area) * (hx * c1 + hy * c2) * 1.6 * uRough * seen);`);
      };
      return m;
    };
    const [shore, walls] = [worn(1), worn(0.22)];
    const sides = [...roads.edges.map((g) => new THREE.Mesh(unpack(g), shore)), ...this.city.edges.map((g, i) => new THREE.Mesh(unpack(g), i ? walls : stone))];
    for (const m of [...sides, water, blank, ...meshes]) m.receiveShadow = true;
    for (const m of [...sides, ...meshes]) still(m);
    this.scene.add(blank, water, ...sides, ...meshes);
    if (!land) this.scene.add(bank);
  }

  private addInstances(shape: THREE.BufferGeometry, max: number, people = false) {
    shape.setAttribute('coat', new THREE.InstancedBufferAttribute(new Float32Array(max * 4), 4));
    shape.setAttribute('stride', new THREE.InstancedBufferAttribute(new Float32Array(max), 1));
    const mesh = new THREE.InstancedMesh(shape, moverMaterial(this.night, undefined, undefined, undefined, undefined, 1, people), max);
    mesh.castShadow = true;
    if (people) mesh.customDepthMaterial = gaitShadow();
    mesh.frustumCulled = false;
    this.scene.add(still(mesh));
    return mesh;
  }

  private lampMap: THREE.DataTexture | null = null;
  /** Lamps along both kerbs, kept clear of buildings and other streets. */
  private addLamps() {
    const { lamps: spots } = this.city;
    if (!spots.length) return;
    this.lampMap = lampMap(spots, this.place.radius, this.ground.bind(this));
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
        polygonOffset: true,
        polygonOffsetFactor: -6,
        polygonOffsetUnits: -6,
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
      new THREE.PlaneGeometry(17, 17).rotateX(-Math.PI / 2).translate(1.8, 0.05, 0),
      glowing('uniform float night; varying vec2 vUv; void main() { float d = 1.0 - min(1.0, length(vUv - 0.5) * 2.0); gl_FragColor = vec4(vec3(1.0, 0.72, 0.40) * d * d * 0.42 * night, 1.0); }'),
      spots.length,
    );
    const o = new THREE.Object3D();
    spots.forEach(({ p, turn }, i) => {
      o.position.copy(at(p, this.floor(...p)));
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
    this.scene.add(still(poles), still(bulbs), still(pools));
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

  /**
   * Sends everything to the graphics card a few megabytes at a time before anyone sees it.
   * `fancy` says whether the page draws through its effects or straight to the screen.
   */
  async warm(rest: () => Promise<void>, renderer: THREE.WebGLRenderer, fancy: boolean, time: Date, hour: number, weather: Weather | null, focus: THREE.Vector3) {
    this.camera.position.copy(focus).add(new THREE.Vector3(0, 3, 8));
    this.camera.lookAt(focus);
    const now = this.shine(time, hour, weather, focus);
    this.reflectSky(renderer);
    for (const l of this.layers) {
      l.update?.(now);
      await rest();
    }
    const things: THREE.Mesh[] = [];
    this.scene.traverseVisible((o) => {
      if ((o as THREE.Mesh).geometry && !(o instanceof THREE.InstancedMesh && !o.count)) things.push(o as THREE.Mesh);
    });
    await this.ready(things, rest, renderer, fancy);
  }
  /** Makes shaders for these and sends their shapes to the graphics card, a handful at a time. */
  private async ready(things: THREE.Mesh[], rest: () => Promise<void>, renderer: THREE.WebGLRenderer, fancy: boolean) {
    const only = 31;
    const eye = this.camera.clone();
    eye.layers.set(only);
    const target = fancy ? new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType }) : null;
    const size = renderer.getSize(new THREE.Vector2());
    const shadows = renderer.shadowMap.autoUpdate;
    this.scene.updateMatrixWorld();
    const { children } = this.scene;
    const lights: THREE.Object3D[] = [];
    this.scene.traverseVisible((o) => {
      if (!(o as THREE.Light).isLight) return;
      // Lights count towards which shader each thing needs.
      o.layers.enable(only);
      lights.push(o);
    });
    /** Sets the rest of the city aside, so it isn't all looked through for each handful. */
    const alone = <T>(some: THREE.Object3D[], work: () => T): T => {
      this.scene.children = [...lights, ...some];
      renderer.setRenderTarget(target);
      try {
        return work();
      } finally {
        renderer.setRenderTarget(null);
        this.scene.children = children;
      }
    };
    const draw = (some: THREE.Mesh[]) => alone(some, () => {
      const culled = some.map((o) => o.frustumCulled);
      for (const o of some) {
        o.layers.enable(only);
        o.frustumCulled = false;
      }
      renderer.shadowMap.autoUpdate = false;
      if (!target) renderer.setViewport(0, 0, 1, 1);
      renderer.render(this.scene, eye);
      if (!target) renderer.setViewport(0, 0, size.x, size.y);
      renderer.shadowMap.autoUpdate = shadows;
      some.forEach((o, i) => {
        o.layers.disable(only);
        o.frustumCulled = culled[i];
      });
    });
    // Most shaders carry over from the last district. New ones are made by the graphics card on its own time.
    const making: Promise<unknown>[] = [];
    for (let i = 0; i < things.length; i += 24) {
      making.push(alone(things.slice(i, i + 24), () => renderer.compileAsync(this.scene, eye)));
      await rest();
    }
    await Promise.all(making);
    let batch: THREE.Mesh[] = [];
    let bytes = 0;
    for (const o of things) {
      batch.push(o);
      for (const a of Object.values(o.geometry.attributes)) bytes += (a as THREE.BufferAttribute).array?.byteLength ?? 0;
      if (bytes < 5e6 && batch.length < 12) continue;
      draw(batch);
      batch = [];
      bytes = 0;
      await rest();
    }
    if (batch.length) draw(batch);
    target?.dispose();
  }

  /** Decides who's out, which depends on the district and how warm it is, and sends them on their way. */
  private populate() {
    this.crowd = crowdOf(this.place.id, this.warmth);
    this.grown = this.crowd.filter((i) => !FIGURES[i].child);
    const cast = casting(this.crowd);
    const inRoad = lanesOf(this.features);
    this.walkable = (e, n) => this.canStand(e, n) && (!inRoad(e, n) || this.pavement(e, n));
    const ground = { height: this.ground.bind(this), stands: this.walkable, seen: (e: number, n: number) => (e - this.watched[0]) ** 2 + (n - this.watched[1]) ** 2 < (WALKER_RANGE + 2) ** 2 };
    this.walkLanes = [...this.strolls.along.map((l): Stream => [l, walkers(l, cast, ground)]), ...this.strolls.lit];
  }
  /** Moves the world to a moment in time, under the given weather. */
  update(time: Date, localHour: number, weather: Weather | null, focus: THREE.Vector3) {
    const now = this.shine(time, localHour, weather, focus);
    clock.value = now.seconds % 86400;
    const warmth = warmthOf(weather?.temperature ?? 16);
    if (warmth !== this.warmth) {
      this.warmth = warmth;
      this.populate();
    }
    if (this.transit) this.transit.you = this.yieldTo;
    for (const l of this.layers) l.update?.(now);
    const busy = bustle(localHour);
    this.queue.tick();
    this.moving.length = 0;
    const dt = THREE.MathUtils.clamp(now.seconds - this.clock, 0, 0.2);
    this.clock = now.seconds;
    for (const [e, n, angle, half] of this.transit?.close(focus.x, -focus.z, 25) ?? []) for (const round of row(e, n, angle, half, 1.3)) this.moving.push({ round, up: this.ground(e, n) });
    this.move(this.cars, this.carLanes, CARS, CAR_RANGE, focus, now.seconds, busy, 0.22, dt);
    this.move(this.people, this.walkLanes, COATS, WALKER_RANGE, focus, now.seconds, busy * ((weather?.rain ?? 0) > 0 ? 0.5 : 1), 0.1, dt);
  }
  /** Sets the sun, sky, sea and weather. */
  private shine(time: Date, localHour: number, weather: Weather | null, focus: THREE.Vector3): Moment {
    const s = sunFrom(...this.place.center, time);
    this.sunAltitude = s.altitude;
    const day = THREE.MathUtils.smoothstep(s.altitude, -6, 12);
    const low = 1 - THREE.MathUtils.smoothstep(Math.abs(s.altitude), 2, 16);
    const cloud = weather?.cloud ?? 0.2;

    const dir = new THREE.Vector3(s.east, s.up, -s.north);
    this.dome.sun.value.copy(dir);
    this.dome.glow.value = (1 - cloud * 0.85) * THREE.MathUtils.smoothstep(s.altitude, -8, 1);
    const [lat, lon] = this.place.center;
    const dark = 1 - THREE.MathUtils.smoothstep(s.altitude, -11, -2);
    this.dome.night.value = 1 - THREE.MathUtils.smoothstep(s.altitude, -8, 14);
    const facing = dir.toArray() as Vec;
    const { ra, dec } = moonAt(time);
    // A chosen phase puts the moon as far round from the sun as that phase would be.
    const moon = this.chosen.moon === null ? direction(ra, dec, lat, siderealTime(lon, time)) : aroundPole(facing, this.chosen.moon * Math.PI * 2, lat);
    this.dome.moon.value.set(...moon);
    const moonlight = THREE.MathUtils.smoothstep(moon[1], -0.02, 0.2) * litPart(facing, moon);
    this.dome.sheets.value.set(weather?.high ?? 0.1, weather?.middle ?? 0, weather?.low ?? 0.2, weather?.storm ? 1 : 0);
    const beat = Math.floor(time.getTime() / 4000);
    const into = (time.getTime() % 4000) / 1000;
    this.lightning = weather?.storm && hash(beat) < 0.3 ? Math.exp(-into * 5) * (0.6 + hash(beat + 0.5) * 0.4) : 0;
    this.dome.flash.value = calm ? this.lightning * 0.15 : this.lightning;
    this.heavens.update(lat, lon, time, dark * (1 - cloud * 0.92) * (1 - moonlight * 0.35), this.camera.position);
    const mix = (a: string, b: string, t: number) => shade(a).clone().lerp(shade(b), t);
    this.dome.cloud.value = cloud;
    this.dome.drift.value = ((time.getTime() / 1000) * (2 + (weather?.wind ?? 8)) * 0.000004) % 1;
    this.dome.cloudLight.value.copy(mix('#232c40', '#f4f7fa', day).lerp(shade('#eba08c'), low * 0.42 * (1 - cloud * 0.5))).multiplyScalar(1 - cloud * 0.22);
    const grey = mix('#2a3040', '#b9c4ce', day);
    this.dome.top.value.copy(mix('#070c1c', '#3f86d6', day).lerp(grey, cloud * 0.55));
    this.dome.horizon.value.copy(
      mix('#414858', '#cfe4f5', day).lerp(shade('#e3a59a'), low * 0.5 * (1 - cloud * 0.6)).lerp(grey, cloud * 0.4),
    );

    // After dark the same light stands in for the moon.
    const up = s.altitude > -1;
    this.sun.color.set(up ? '#fff3e0' : '#9db6e8').lerp(shade('#ff9d5c'), up ? low * 0.7 : 0);
    this.sun.intensity = up ? 3.4 * THREE.MathUtils.smoothstep(s.altitude, -1, 9) * (1 - cloud * 0.75) * 1.25 + 0.05 : (0.1 + 0.6 * moonlight) * (1 - cloud * 0.6);
    const from = up ? dir.clone() : moon[1] > 0.05 ? new THREE.Vector3(...moon) : new THREE.Vector3(0.45, 0.75, 0.35).normalize();
    from.y = Math.max(from.y, 0.06);
    from.normalize();
    // Moving in whole shadow pixels keeps the edges of shadows from crawling as you walk.
    const texel = 600 / this.sun.shadow.mapSize.x;
    const across = new THREE.Vector3(0, 1, 0).cross(from).normalize();
    const upward = from.clone().cross(across);
    const aim = this.sun.target.position.copy(focus);
    for (const axis of [across, upward]) aim.addScaledVector(axis, Math.round(focus.dot(axis) / texel) * texel - focus.dot(axis));
    this.sun.position.copy(aim).addScaledVector(from, 700);
    this.sky.color.copy(this.dome.top.value).lerp(shade('#fff8ee'), 0.68);
    this.sky.groundColor.set('#8d8a80').multiplyScalar(0.35 + day * 0.65);
    this.sky.intensity = 0.56 + day * 0.12 + this.dome.flash.value * 1.6;
    this.scene.environmentIntensity = 0.72 + day * (0.16 - cloud * 0.1);
    const wet = (weather?.rain ?? 0) > 0 ? 1 : 0;
    this.wet.value += (wet - this.wet.value) * 0.02;
    this.awake.value = localHour < 5 ? 0.5 : localHour > 21 ? THREE.MathUtils.lerp(0.95, 0.65, (localHour - 21) / 3) : 0.95;
    this.night.value = 1 - THREE.MathUtils.smoothstep(s.altitude, -4, 6);
    useLamps(this.lampMap, this.night.value);

    const seen = THREE.MathUtils.clamp(weather?.visibility ?? 20_000, 150, 20_000);
    const fog = this.scene.fog as THREE.Fog;
    fog.color.copy(this.dome.horizon.value);
    fog.far = Math.min(this.far ? 9000 : 3200, seen);
    fog.near = fog.far * 0.12;

    const { x, z } = this.camera.position;
    const roofed = this.within instanceof Hall ? this.within.roofed(x, -z) : !!this.within;
    this.rain.visible = (weather?.rain ?? 0) > 0 && !roofed;
    this.rain.position.copy(this.camera.position);
    this.rainFall.value = (performance.now() / 1000) % 1000;
    this.waves.value = (performance.now() / 1000) % 3600;
    this.chop.value = 0.5 + Math.min(1.2, (weather?.wind ?? 8) / 25);
    this.seaSeconds = time.getTime() / 1000;
    const rough = this.chosen.sea ?? seaFor(weather?.wind ?? 8);
    this.size.value += (rough - this.size.value) * 0.03;
    this.phase.value.set(...(phases(this.seaSeconds) as [number, number, number, number]));
    this.sea.position.set(this.camera.position.x, WATER_Y, this.camera.position.z);

    const seconds = time.getTime() / 1000;
    return { time, seconds, hour: localHour, weather, night: this.night.value, awake: this.awake.value, focus, camera: this.camera };
  }

  private pose = new THREE.Object3D();
  private view = new THREE.Frustum();
  private lens = new THREE.Matrix4();
  private around = new THREE.Sphere(new THREE.Vector3(), 18);
  private move(pools: THREE.InstancedMesh[], lanes: Stream[], colors: THREE.Color[], range: number, focus: THREE.Vector3, seconds: number, busy: number, y: number, dt: number) {
    const counts = pools.map(() => 0);
    this.watched = [focus.x, -focus.z];
    const driving = pools === this.cars;
    const detail: { to: number; max: number }[] = driving ? CAR_DETAIL : WALKER_DETAIL;
    const kinds = driving ? CAR_KINDS.length : FIGURES.length;
    if (driving) this.traffic = 0;
    this.camera.updateMatrixWorld();
    this.view.setFromProjectionMatrix(this.lens.multiplyMatrices(this.camera.projectionMatrix, this.camera.matrixWorldInverse));
    // Everyone near you on foot, who'll make room for each other before they're drawn.
    const close: (Passer & { draw: (p: Pose) => void })[] = [];
    for (const [l, all] of lanes) {
      if (Math.hypot(l.middle[0] - focus.x, l.middle[1] + focus.z) - l.reach > range) continue;
      const { yieldTo } = this;
      const near = (p: Pose, up: number, away: number) => {
        if (away < 25 && p.scale > 0.9 && !p.slips) for (const round of row(p.east, p.north, p.angle, 2.3, 0.9)) this.moving.push({ round, up });
      };
      const draw = (p: Pose, i: number) => {
        const away = Math.hypot(p.east - focus.x, p.north + focus.z);
        if (away > range) return;
        if (driving && away < 70) this.traffic += 1 - away / 70;
        if (!driving && yieldTo?.car && away < 40) {
          const by = aside(p, yieldTo);
          if (by) p = { ...p, east: p.east + Math.cos(yieldTo.facing) * by, north: p.north - Math.sin(yieldTo.facing) * by };
        }
        const up = p.up ?? this.ground(p.east, p.north);
        // Out of sight, with room for a shadow to reach back into view.
        this.around.center.set(p.east, up, -p.north);
        if (away > 40 && !this.view.intersectsSphere(this.around)) return;
        const kind = driving ? anyCar(hash(l.seed * 1.9 + i * 7)) : p.who === undefined ? whoIs(this.grown, hash(l.seed * 1.9 + i * 7), this.wet.value) : sheltered(p.who, hash(l.seed * 1.9 + i * 7), this.wet.value);
        let level = detail.findIndex((d) => away <= d.to);
        while (level < detail.length - 1 && counts[level * kinds + kind] >= detail[level].max) level++;
        const which = level * kinds + kind;
        // One that has closed up behind you would fill the picture.
        if (driving && yieldTo && Math.hypot(p.east - this.camera.position.x, p.north + this.camera.position.z) < 3 && this.camera.position.y < up + 2.6) return void near(p, up, away);
        if (driving && this.transit?.blocks(p.east, p.north)) return;
        if (driving) near(p, up, away);
        const n = counts[which];
        if (n >= pools[which].instanceMatrix.count) return;
        const [de, dn] = [Math.cos(p.angle), Math.sin(p.angle)];
        const rise = !driving || p.up !== undefined ? 0 : (this.ground(p.east + de, p.north + dn) - this.ground(p.east - de, p.north - dn)) / 2;
        this.pose.position.set(p.east, p.up !== undefined || driving ? up + y : this.floor(p.east, p.north), -p.north);
        this.pose.rotation.set(0, p.angle, driving ? Math.atan(rise) : 0, 'YXZ');
        const build = driving ? 1 : (0.94 + hash(l.seed + i * 3) * 0.12) * (FIGURES[kind].size ?? 1);
        // Up on the toes for a climb, and back on the heels coming down.
        if (!driving && away < 40) this.pose.rotation.z = -Math.max(-0.07, Math.min(0.11, (this.ground(p.east + de, p.north + dn) - this.ground(p.east - de, p.north - dn)) * 0.22));
        this.pose.scale.setScalar(Math.max(0.001, p.scale) * build);
        this.pose.updateMatrix();
        const c = (driving && LIVERY[kind]) || colors[Math.floor(hash(l.seed * 3.7 + i) * colors.length)];
        const { coat, stride } = pools[which].geometry.attributes;
        // Colours stop at 1, so there's room on top to say who they're talking to.
        coat.setXYZW(n, c.r + (p.chat === 1 ? 4 : 0), c.g + (p.chat === -1 ? 4 : 0), c.b, hash(l.seed * 5.3 + i));
        // Shorter legs take more steps, so feet stay where they land.
        stride.setX(n, driving || p.along < 0 ? p.along : (p.along / build) * (p.whole ? evenly(p.whole / build) : 1));
        pools[which].setMatrixAt(n, this.pose.matrix);
        counts[which]++;
      };
      // Traffic near you has to be worked out together, since each car waits for the one ahead.
      if (driving && yieldTo && Math.hypot(l.middle[0] - yieldTo.east, l.middle[1] - yieldTo.north) - l.reach < 60) {
        const cars: { pose: Pose; id: number }[] = [];
        all(seconds, busy, (pose, id) => cars.push({ pose, id }));
        // On a bridge, what's underneath is no concern of yours.
        if (!l.ups || cars.some((c) => Math.abs((c.pose.up ?? 0) - yieldTo.up) < 3)) this.queue.hold(l, cars, yieldTo, seconds, dt);
        for (const c of cars) draw(c.pose, c.id);
      } else if (driving) all(seconds, busy, draw);
      else all(seconds, busy, (pose, i) => {
        if (Math.hypot(pose.east - focus.x, pose.north + focus.z) > 26) draw(pose, i);
        else close.push({ pose, key: l.seed * 1024 + (pose.chat && i >= 500 ? i - 500 : i), draw: (p) => draw(p, i) });
      });
    }
    if (!driving) {
      const you = this.yieldTo && !this.yieldTo.car && Math.abs(this.yieldTo.up - this.ground(this.yieldTo.east, this.yieldTo.north)) < 3 ? this.yieldTo : null;
      this.queues?.near(focus.x, -focus.z, 26).forEach(({ at: [east, north], turn }, i) => close.push({ pose: { east, north, angle: turn, scale: 1, along: 0 }, key: -1 - i, draw: () => {} }));
      this.manners.step(close, you, dt, this.walkable);
      for (const { pose, draw } of close) {
        draw(pose);
        // You can't walk through someone who's standing still.
        if (you && pose.along <= 0 && pose.scale > 0.9 && Math.hypot(pose.east - you.east, pose.north - you.north) < 6) this.moving.push({ round: [pose.east, pose.north, 0.2], up: pose.up ?? this.ground(pose.east, pose.north) });
      }
    }
    pools.forEach((mesh, i) => {
      mesh.count = counts[i];
      mesh.visible = counts[i] > 0;
      if (!counts[i]) return;
      send(mesh.instanceMatrix, counts[i]);
      send(mesh.geometry.attributes.coat as THREE.BufferAttribute, counts[i]);
      send(mesh.geometry.attributes.stride as THREE.BufferAttribute, counts[i]);
    });
  }

  /** Frees everything on the graphics card. The place can't be used afterwards. */
  dispose() {
    const kept = new Set<THREE.Texture>([surfaces.uColour?.value, surfaces.uSurface?.value].filter(Boolean) as THREE.Texture[]);
    this.scene.traverse((o) => {
      if (o instanceof THREE.InstancedMesh) o.dispose();
      if (!(o instanceof THREE.Mesh || o instanceof THREE.LineSegments || o instanceof THREE.Points)) return;
      discard(o.geometry);
      for (const m of [o.material].flat() as (THREE.Material & { map?: THREE.Texture | null })[]) {
        if (m.userData.shared) continue;
        if (m.map && !kept.has(m.map)) m.map.dispose();
        m.dispose();
      }
    });
    this.sun.shadow.dispose();
    this.sun.dispose();
    this.ambient?.dispose();
    this.mirror?.dispose();
  }

  private ray = new THREE.Raycaster();
  pick(x: number, y: number): Building | null {
    this.ray.setFromCamera(new THREE.Vector2(x, y), this.camera);
    const hit = this.ray.intersectObjects([...this.buildingMeshes, this.landmarks.object])[0];
    if (!hit) return null;
    if (!hit.object.userData.owners) {
      // Made by hand, so show the tallest part of what it stands for.
      const ids = this.landmarks.whose(hit.object);
      return this.features.buildings.filter((b) => ids.includes(b.id.split('#')[0])).sort((a, b) => b.height - a.height)[0] ?? null;
    }
    const owner = (hit.object.userData.owners as { end: number; index: number }[]).find((o) => hit.faceIndex! < o.end);
    return this.features.buildings[owner?.index ?? -1] ?? null;
  }
}
