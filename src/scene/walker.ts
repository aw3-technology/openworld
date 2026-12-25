import * as THREE from 'three';
import { buildModel, modelOf, wayOf, type Model } from '../modules/garage.ts';
import type { Ride } from '../modules/transit.ts';
import type { Look } from '../ui/phone.ts';
import type { Point, RouteKind } from '../geo/types.ts';
import type { Seat } from '../modules/meal.ts';
import type { Indoors } from './hall.ts';
import { type Body, type Corners, Springs } from '../sim/springs.ts';
import type { PlaceScene } from './place.ts';
import { Rider } from '../modules/rider.ts';
import { Skater } from '../play/skater.ts';
import { PULL, TRICKS, type TrickId } from '../play/tricks.ts';
import { FIGURES, figureGeometry } from '../modules/figures.ts';
import { moverMaterial } from './shapes.ts';

export type Travel = 'walk' | 'bike' | 'drive' | 'sail' | 'fly';
/** Metres per second, then with Shift held. */
const SPEED: Record<'walk' | 'fly', [number, number]> = { walk: [3.2, 7], fly: [28, 80] };
const CEILING = 700;
/** Where you sit or stand on board: forward, up and to the right. Null keeps you out of sight. */
const SEATS: Record<RouteKind, [number, number, number] | null> = { cable: [2.6, 0.55, 1.1], streetcar: null, tram: null, bus: null, ferry: [-16.5, 3.0, 2.2] };
const FOLLOW: Record<RouteKind, number> = { cable: 9, streetcar: 15, tram: 21, bus: 14, ferry: 30 };

const KEYS: Record<string, [number, number]> = {
  KeyW: [0, 1], ArrowUp: [0, 1], KeyS: [0, -1], ArrowDown: [0, -1],
  KeyA: [-1, 0], ArrowLeft: [-1, 0], KeyD: [1, 0], ArrowRight: [1, 0],
};

/** You, in the world. Drag to look, keys or the on-screen stick to move. */
/** Hit something faster than this on a skateboard, in metres per second, and you come off. */
const BAIL = 5;

export class Walker {
  body = new THREE.Group();
  travel: Travel = 'walk';
  /** Height of your feet above the ground. */
  up = 0;
  east: number;
  north: number;
  /** Radians clockwise from north. */
  look: number;
  pitch = 0.16;
  active = false;
  stick = { x: 0, y: 0 };
  onEdge: () => void = () => {};
  onPick: (x: number, y: number) => void = () => {};
  private world: PlaceScene;
  private held = new Set<string>();
  private facing: number;
  private stride = { value: 0 };
  /** What you're riding or driving, and what you'd pick next time. */
  model: Model | null = null;
  private last = { bike: 'city', drive: 'hatch', sail: 'speedboat' };
  private vehicles = new Map<string, ReturnType<typeof buildModel>>();
  /** Up and down, from the on-screen buttons. */
  lift = 0;
  /** Held by a controller, like Shift. */
  hurry = false;
  private climbing = 0;
  /** How hard the engines are burning, from 0 to 1. */
  burn = 0;
  private rider = new Rider();
  /** How far the knees are bent at a table. */
  private sit = { value: 0 };
  /** How far you've rolled, how far the pedals have turned, how far the bars are over, and how far through a push you are. */
  private rolled = 0;
  private pedal = 0;
  private bars = 0;
  private kick: number | null = null;
  private coat = { value: new THREE.Vector4(1, 0.45, 0, 0.62) };
  private cloth = { value: 0.5 };
  private person: THREE.Mesh;
  private shape = '';
  /** A taxi is taking you along this line. */
  private trip: { line: Point[]; at: number; long: number; done: () => void } | null = null;
  private roll = 0;
  /** Metres per second, when driving. */
  speed = 0;
  /** What you're riding, if anything. */
  ride: Ride | null = null;
  onArrive: () => void = () => {};
  /** The building you're inside, if any. */
  inside: Indoors | null = null;
  /** Where you've sat down to eat, and where you were standing before. */
  seated: { seat: Seat; from: Point; eyes: boolean; still: boolean } | null = null;
  private seat = new THREE.Vector3();
  private since = 10;
  /** Looks this much lower, in metres, so buttons at the bottom of a phone don't hide what you're on. */
  sink = 0;
  /** See through your own eyes when you're on foot. */
  ownEyes = false;
  /** How high you've jumped, and how fast you're rising. */
  private hop = 0;
  private rising = 0;
  readonly skater = new Skater();
  /** Holding the nose of the board up, from a button or a controller. */
  lifted = false;

  private springs = new Springs();
  /** Set down afresh next time, instead of falling from where it last was. */
  private settled = false;
  /** Which way it's really going, which lags behind where it points when the tyres slip. */
  private heads = 0;
  /** How hard it's speeding up and cornering, for the springs. */
  private forces: [along: number, across: number] = [0, 0];
  /** The camera's height, which smooths out the bumps. */
  private eye = 0;

  constructor(world: PlaceScene, surface: HTMLElement) {
    this.world = world;
    [this.east, this.north] = world.place.spawn;
    this.look = this.facing = (world.place.heading * Math.PI) / 180;
    this.person = new THREE.Mesh(figureGeometry(FIGURES[0], 0.03), moverMaterial({ value: 0 }, this.coat, this.stride, this.sit, this.cloth));
    this.person.castShadow = true;
    // Helmets, which keep their own colours.
    this.person.userData.trim = moverMaterial({ value: 0 }, '#ffffff', { value: 0 });
    this.rider.dress(this.person);
    this.body.add(this.person);
    this.body.rotation.order = 'YXZ';
    world.scene.add(this.body);

    addEventListener('keydown', (e) => {
      if (!this.active || e.metaKey || e.ctrlKey || e.altKey) return;
      if ((e.target as Element).closest?.('input, textarea, select, dialog')) return;
      const trick = this.skating && (Object.keys(TRICKS) as TrickId[]).find((id) => TRICKS[id].key === e.code);
      if (trick) {
        e.preventDefault();
        if (!e.repeat) this.pop(trick);
        return;
      }
      if (e.code in KEYS || e.code.startsWith('Shift') || e.code === 'Space' || e.code === 'KeyC') {
        this.held.add(e.code);
        if (e.code === 'Space' && !e.repeat) this.jump();
        if (!e.code.startsWith('Shift')) e.preventDefault();
      }
    });
    addEventListener('keyup', (e) => this.held.delete(e.code));
    addEventListener('blur', () => this.held.clear());

    let drag: { id: number; x: number; y: number; far: number } | null = null;
    surface.addEventListener('pointerdown', (e) => {
      if (!this.active || drag) return;
      drag = { id: e.pointerId, x: e.clientX, y: e.clientY, far: 0 };
      surface.setPointerCapture(e.pointerId);
    });
    surface.addEventListener('pointermove', (e) => {
      if (drag?.id !== e.pointerId) return;
      const [dx, dy] = [e.clientX - drag.x, e.clientY - drag.y];
      this.since = 0;
      drag = { ...drag, x: e.clientX, y: e.clientY, far: drag.far + Math.hypot(dx, dy) };
      this.look -= dx * 0.005;
      this.pitch = THREE.MathUtils.clamp(this.pitch + dy * 0.004, -0.75, 1.3);
    });
    const end = (e: PointerEvent) => {
      if (drag?.id !== e.pointerId) return;
      if (e.type === 'pointerup' && drag.far < 6 && this.active) this.onPick(e.clientX, e.clientY);
      drag = null;
    };
    surface.addEventListener('pointerup', end);
    surface.addEventListener('pointercancel', end);
  }

  /** Steps into the next district, which measures from a different centre. */
  move(world: PlaceScene, [east, north]: Point) {
    this.world = world;
    [this.east, this.north] = [east, north];
    this.settled = false;
    world.scene.add(this.body);
    if (this.travel !== 'fly' && !this.model?.flight && !this.room(east, north)) this.land();
  }

  private get onFoot() {
    return this.travel === 'walk' && !this.model && !this.ride && !this.trip;
  }
  /** Sits down facing the table, looking through your own eyes. */
  sitDown(seat: Seat) {
    this.seated = { seat, from: [this.east, this.north], eyes: this.ownEyes, still: false };
    [this.east, this.north] = seat.at;
    this.look = this.facing = Math.PI / 2 - seat.turn;
    this.pitch = 0.42;
    this.ownEyes = true;
    this.sit.value = 1.3;
    this.hop = this.rising = 0;
  }
  standUp() {
    if (!this.seated) return;
    [this.east, this.north] = this.seated.from;
    this.ownEyes = this.seated.eyes;
    this.pitch = 0.16;
    this.sit.value = 0;
    this.person.position.set(0, 0, 0);
    this.seated = null;
  }
  jump() {
    if (this.seated) return this.standUp();
    if (this.onFoot && !this.rising) this.rising = 3.6;
    // Boards and bikes can hop. In a car, Space is the handbrake.
    if (this.sprung && !this.airborne && !this.skating && ['board', 'bike'].includes(this.model!.group)) this.springs.rise += 2.9;
  }
  /** On wheels, with weight and springs. */
  private get sprung(): boolean {
    return !!this.model && !this.model.flight && this.travel !== 'sail';
  }
  /** The space you take up on the ground, for traffic to mind. */
  get outline() {
    if (this.travel === 'fly' || this.travel === 'sail' || this.model?.flight || this.inside || this.ride || this.seated) return null;
    const [long, wide] = this.model ? this.model.size : [0.25, 0.25];
    return { east: this.east, north: this.north, facing: this.facing, long, wide, speed: this.speed, up: this.floor, car: !!this.model };
  }
  /** Sea-level height of what you're on. */
  get floorHeight(): number {
    return this.floor;
  }
  /** Off the ground: over a crest, or in the middle of a trick. */
  get airborne(): boolean {
    return (this.skating && this.skater.airborne) || (this.sprung && this.springs.air > 0.06);
  }
  /** How hard you just landed, in metres per second. Reading it clears it. */
  thump(): number {
    const { thud } = this.springs;
    this.springs.thud = 0;
    return this.sprung ? thud : 0;
  }
  /** How far the tyres are slipping sideways, in metres per second. */
  get skid(): number {
    return this.sprung && !this.airborne ? Math.abs(Math.sin(this.heads - this.facing) * this.speed) : 0;
  }
  private get shapeOfRide(): Body {
    const { size, wheelbase, group } = this.model!;
    const light = group === 'board' || group === 'bike' || group === 'motorcycle';
    return { long: wheelbase / 2, wide: light ? 0.3 : size[1] * 0.82, bounce: group === 'board' ? 4.5 : group === 'bike' ? 3.4 : light ? 2.4 : group === 'service' || size[0] > 2.75 ? 1.5 : 1.85 };
  }
  /** The road surface under each wheel. */
  private wheels({ long, wide }: Body): Corners {
    const [f, r] = [[Math.sin(this.facing), Math.cos(this.facing)], [Math.cos(this.facing), -Math.sin(this.facing)]];
    return [[1, -1], [1, 1], [-1, -1], [-1, 1]].map(([a, b]) => {
      const [e, n] = [this.east + f[0] * long * a + r[0] * wide * b, this.north + f[1] * long * a + r[1] * wide * b];
      const low = this.world.under(e, n, this.stood);
      if (low > this.world.ground(e, n) + 0.5) return low + 0.02;
      return this.world.floor(e, n);
    }) as Corners;
  }
  get skating() {
    return this.model?.id === 'skateboard' && !this.trip;
  }
  /** Jumps with the board and does a trick. */
  pop(id: TrickId) {
    if (!this.skating) return;
    this.kick = null;
    this.skater.pop(id);
  }
  private get fast() {
    // On a phone, the stick pushed right to its rim means flat out.
    return this.hurry || (!!this.model && Math.hypot(this.stick.x, this.stick.y) > 0.97) || this.held.has('ShiftLeft') || this.held.has('ShiftRight');
  }
  /** Looks about, for controllers. */
  turnView(x: number, y: number) {
    if (!x && !y) return;
    this.since = 0;
    this.look += x;
    this.pitch = THREE.MathUtils.clamp(this.pitch + y, -0.75, 1.3);
  }

  release() {
    this.active = false;
    this.held.clear();
    this.stick = { x: 0, y: 0 };
  }

  setTravel(travel: Travel) {
    if (travel !== 'drive') this.trip = null;
    if (travel !== 'walk') this.goOut();
    if (travel === this.travel) return;
    this.speed = 0;
    // Lift off clear of the ground, and land somewhere you can stand.
    if (travel === 'fly') this.up = Math.max(this.up, 12);
    const from = this.travel;
    this.travel = travel;
    this.climbing = 0;
    this.show(travel === 'walk' || travel === 'fly' ? null : modelOf(this.last[travel]));
    if (travel === 'sail' || ((from === 'fly' || from === 'sail') && travel !== 'fly')) this.land();
    if (this.model) this.facing = this.look;
  }

  /** Changes your clothes, hair and skin. */
  wear(l: Look) {
    const c = new THREE.Color(l.coat);
    this.coat.value.set(c.r, c.g, c.b, l.skin);
    this.cloth.value = l.trousers;
    const key = [l.hair, l.hairColor, l.top, l.legs, l.glasses].join();
    if (key === this.shape) return;
    this.shape = key;
    this.person.geometry.dispose();
    this.person.geometry = figureGeometry({ hair: l.hair, hairColor: l.hairColor, top: l.top, broad: 1, glasses: l.glasses, ...(l.legs !== 'trousers' && { legs: l.legs }) }, 0.015);
  }

  /** Sits back while a taxi drives along a route. */
  hail(line: Point[], done: () => void) {
    this.goOut();
    this.take('taxi');
    let long = 0;
    for (let i = 1; i < line.length; i++) long += Math.hypot(line[i][0] - line[i - 1][0], line[i][1] - line[i - 1][1]);
    this.trip = { line, at: 0, long, done };
    this.since = 10;
  }
  get hailed() {
    return this.trip !== null;
  }
  /** Jumps to the end of the ride. */
  skip() {
    if (this.trip) this.trip.at = this.trip.long;
  }
  private along(line: Point[], at: number): Point {
    for (let i = 1; i < line.length; i++) {
      const step = Math.hypot(line[i][0] - line[i - 1][0], line[i][1] - line[i - 1][1]);
      if (at <= step || i === line.length - 1) {
        const t = Math.min(1, at / (step || 1));
        return [line[i - 1][0] + (line[i][0] - line[i - 1][0]) * t, line[i - 1][1] + (line[i][1] - line[i - 1][1]) * t];
      }
      at -= step;
    }
    return line[0];
  }
  private passenger(dt: number) {
    const t = this.trip!;
    // Slow for corners and at both ends.
    const [a, b, c] = [0, 7, 16].map((d) => this.along(t.line, Math.min(t.long, t.at + d)));
    const bend = Math.abs(Math.sin(Math.atan2(c[0] - b[0], c[1] - b[1]) - Math.atan2(b[0] - a[0], b[1] - a[1])));
    const want = Math.min(15 - bend * 9, 3 + (t.long - t.at) * 0.5, 40);
    this.speed += THREE.MathUtils.clamp(want - this.speed, -9 * dt, 4.5 * dt);
    t.at += this.speed * dt;
    const p = this.along(t.line, t.at);
    const ahead = this.along(t.line, Math.min(t.long, t.at + 5));
    const way = Math.hypot(ahead[0] - p[0], ahead[1] - p[1]) > 0.5 ? Math.atan2(ahead[0] - p[0], ahead[1] - p[1]) : this.facing;
    this.facing += Math.atan2(Math.sin(way - this.facing), Math.cos(way - this.facing)) * Math.min(1, dt * 5);
    // Keep to the right-hand side.
    [this.east, this.north] = [p[0] + Math.cos(this.facing) * 1.6, p[1] - Math.sin(this.facing) * 1.6];
    this.since += dt;
    if (this.since > 1.2) this.look += Math.atan2(Math.sin(this.facing - this.look), Math.cos(this.facing - this.look)) * Math.min(1, dt * 2.4);
    if (t.at < t.long) return;
    this.trip = null;
    t.done();
  }

  /** Gets on or into something from the garage. */
  take(id: string, color?: THREE.Color) {
    const model = modelOf(id);
    const way = wayOf(model);
    if (way !== 'fly') this.last[way] = model.id;
    if (this.travel === way) this.show(model, color);
    else {
      this.setTravel(way);
      if (color || way === 'fly') this.show(model, color);
    }
    if (way === 'sail') this.land();
    if (!model.flight) return;
    this.facing = this.look;
    this.speed = model.flight.slowest * 1.3;
    this.up = Math.max(this.up, model.flight.start ?? (model.flight.slowest ? 170 : model.size[0] < 1 ? 6 : 45));
  }
  /** The way you're facing, in radians clockwise from north. */
  get heading() {
    return this.facing;
  }
  get paint(): THREE.Color {
    const p = this.model && this.vehicles.get(this.model.id)?.paint.value;
    return p ? new THREE.Color(p.x, p.y, p.z) : new THREE.Color();
  }

  private show(model: Model | null, color?: THREE.Color) {
    for (const v of this.vehicles.values()) v.mesh.visible = false;
    this.model = model;
    this.speed = 0;
    this.settled = false;
    this.heads = this.facing;
    this.rider.rest();
    this.bars = this.pedal = 0;
    this.kick = null;
    // Getting on or off on top of a ledge leaves you up there.
    const top = this.world.spots?.top(this.east, this.north) ?? 0;
    const up = this.high > top - 0.05 ? top : 0;
    this.skater.reset(model?.id === 'skateboard' ? up : 0);
    this.hop = model ? 0 : up;
    this.rising = 0;
    this.body.children[0].visible = !model || model.rider !== null;
    if (!model) return;
    let v = this.vehicles.get(model.id);
    if (!v) {
      v = buildModel(model, this.world.nightfall, { value: new THREE.Vector4() });
      if (model.light) v.mesh.add(beacon(v.mesh.geometry));
      this.vehicles.set(model.id, v);
      this.body.add(v.mesh);
    }
    const c = color ?? new THREE.Color(model.color);
    v.paint.value.set(c.r, c.g, c.b, 0);
    v.mesh.visible = true;
  }

  /** Goes in through the door nearest to you. */
  goIn(way: NonNullable<ReturnType<PlaceScene['doorway']>>) {
    this.setTravel('walk');
    this.inside = this.world.enter(way, [this.east, this.north]);
    const { door, inward } = this.inside;
    [this.east, this.north, this.up] = [door[0] + inward[0] * 1.3, door[1] + inward[1] * 1.3, 0];
    this.look = this.facing = Math.atan2(inward[0], inward[1]);
    this.inside.update(this.east, this.north, 0);
  }
  goOut() {
    if (!this.inside) return;
    this.standUp();
    const { door, inward } = this.inside;
    this.world.leave(this.inside);
    this.inside = null;
    [this.east, this.north] = [door[0] - inward[0] * 1.2, door[1] - inward[1] * 1.2];
    this.look = this.facing = Math.atan2(-inward[0], -inward[1]);
    this.land();
  }

  board(ride: Ride) {
    this.setTravel('walk');
    this.ride = ride;
    this.up = 0;
    this.pitch = 0.22;
    const seat = this.world.transit?.seat(ride);
    if (seat) this.look = seat.heading;
  }

  alight() {
    if (!this.ride) return;
    const heading = this.world.transit?.seat(this.ride)?.heading ?? this.look;
    this.ride = null;
    this.body.children[0].visible = true;
    // Step off on the right, onto the nearest place you can stand.
    this.east += Math.cos(heading) * 3;
    this.north -= Math.sin(heading) * 3;
    this.facing = heading;
    this.land();
  }

  /** Follows the vehicle. Returns false once the trip has ended. */
  private riding(ride: Ride, dt: number): boolean {
    const seat = this.world.transit?.seat(ride);
    if (!seat) return false;
    const spot = SEATS[ride.line.route.kind];
    const [f, u, r] = spot ?? [0, 1, 0];
    const h = seat.heading;
    this.seat.copy(seat.position);
    this.east = seat.position.x + Math.sin(h) * f + Math.cos(h) * r;
    this.north = -seat.position.z + Math.cos(h) * f - Math.sin(h) * r;
    // The view swings round with the vehicle unless you're looking about.
    const turned = Math.atan2(Math.sin(h - this.facing), Math.cos(h - this.facing));
    this.look += turned;
    this.facing = h;
    this.since += dt;
    this.body.position.set(this.east, seat.position.y + u, -this.north);
    this.body.rotation.set(0, Math.PI / 2 - h, 0);
    this.body.children[0].visible = spot !== null;
    return true;
  }

  /** One set of rules for everything on wheels: it grips, it rolls to a stop, and it won't go through walls. */
  private driving(model: Model, x: number, y: number, dt: number) {
    if (this.skating && this.skater.fallen) {
      [x, y] = [0, 0];
      this.speed *= Math.exp(-dt * 3.5);
    }
    const slide = this.skating && this.skater.along(this.speed, dt);
    if (slide && !this.room(...slide.at) && this.room(this.east, this.north)) {
      this.skater.stop();
      this.speed = 0;
    } else if (slide) {
      [this.east, this.north] = slide.at;
      this.facing += Math.atan2(Math.sin(slide.heading - this.facing), Math.cos(slide.heading - this.facing)) * Math.min(1, dt * 18);
      this.heads = this.facing;
      this.speed = slide.speed;
      this.forces = [0, 0];
      this.roll *= Math.exp(-dt * 8);
      this.follow(dt);
      return;
    }
    const top = model.top[this.fast ? 1 : 0];
    const legs = model.group === 'board' || model.group === 'bike';
    const brake = model.group === 'car' || model.group === 'service' ? 12 : 9;
    const was = this.speed;
    const flying = this.airborne;
    const handbrake = !legs && !flying && this.held.has('Space');
    if (flying) {
      // Nothing to push against up here.
      this.speed *= Math.exp(-dt * 0.02);
    } else {
      if (handbrake) this.speed -= Math.sign(this.speed) * Math.min(Math.abs(this.speed), 7.5 * dt);
      else if (y > 0.05) this.speed += (this.speed < 0 ? brake : this.speed > top * y ? -Math.min(3, (this.speed - top * y) * 0.6) : model.pull * (1 - Math.max(0, this.speed) / (top * y))) * dt;
      else if (y < -0.05) this.speed -= (this.speed > 0 ? brake : 4 * (1 + Math.min(0, this.speed) / (model.rider ? 2.5 : 6))) * dt;
      else this.speed *= Math.exp(-dt * (legs ? 0.28 : 0.2));
      // Hills pull you down and hold you back. Standing still, the brakes are on.
      const hill = -9.8 * Math.sin(this.springs.pitch) * (legs ? 0.45 : 1);
      if (Math.abs(this.speed) > 0.6 || Math.abs(y) > 0.05) this.speed += (y > 0.05 && this.speed < 4 ? Math.max(hill, -model.pull * 0.75) : hill) * dt;
      else this.speed = Math.abs(this.speed) < 0.3 ? 0 : this.speed * Math.exp(-dt * 4);
    }
    if (Math.abs(this.speed) < 0.05 && Math.abs(y) < 0.05) this.speed = 0;
    // Tight turns when slow, and only as hard as the tyres hold when fast.
    const wanted = (this.speed / model.wheelbase) * Math.tan(x * 0.6);
    const grip = model.group === 'service' || model.size[0] > 2.75 ? 7.5 : model.group === 'car' ? 9 + model.pull * 0.25 : 11;
    const most = Math.min(2.4, (handbrake ? 1.7 : 1) * (grip / Math.max(1, Math.abs(this.speed))));
    const turn = flying ? 0 : THREE.MathUtils.clamp(wanted, -most, most);
    if (dt > 0) this.forces = [flying ? 0 : THREE.MathUtils.clamp((this.speed - was) / dt, -12, 12), turn * this.speed];
    const tilt = model.rider && model.group !== 'car' ? THREE.MathUtils.clamp(Math.atan((this.speed * turn) / 9.8), -(model.rider.kicks ? 0.34 : 0.6), model.rider.kicks ? 0.34 : 0.6) : 0;
    this.roll += (tilt - this.roll) * Math.min(1, dt * 7);
    const facing = this.facing + turn * dt;
    const step = this.speed * dt;
    // Going one way while pointing another is a slide. Tyres pull it straight, unless they're locked.
    if (!flying) {
      const slip = Math.atan2(Math.sin(facing - this.heads), Math.cos(facing - this.heads));
      const kept = slip * Math.exp(-dt * (handbrake ? 1.5 : 60 / (4 + Math.abs(this.speed) * 0.14)));
      this.heads = facing - THREE.MathUtils.clamp(kept, -0.9, 0.9);
      this.speed *= Math.exp(-dt * Math.abs(kept) * 0.9);
    }
    const heads = Math.abs(this.speed) < 1 ? (this.heads = facing) : this.heads;
    this.rolled += handbrake ? step * 0.15 : step;
    // Nobody pedals faster than about 100 turns a minute, and they rest when coasting.
    if (model.group === 'bike' && y > 0.05) this.pedal += Math.min(step / 0.85, 10.5 * dt);
    // The bars barely move at speed; the lean does the work.
    this.bars += ((x * 0.62) / (1 + Math.abs(this.speed) * 0.35) - this.bars) * Math.min(1, dt * 8);
    if (model.rider?.kicks) {
      if (this.kick === null && y > 0.05 && this.speed >= 0 && this.speed < 3.4) this.kick = 0;
      if (this.kick !== null && (this.kick += dt / 0.85) >= 1) this.kick = null;
    }
    const [long, wide] = [model.size[0] - 0.3, model.size[1] - 0.1];
    let [e, n] = [this.east, this.north];
    // Something already touching a ledge can always get away from it.
    const ends = this.skating ? [0, long * (step < 0 ? -1 : 1)] : [-long, 0, long];
    const ledge = (a: number, x: number, y: number) => ends.some((f) => (this.skating ? [0] : [-wide, wide]).some((r) => this.ledge(x + Math.sin(a) * f + Math.cos(a) * r, y + Math.cos(a) * f - Math.sin(a) * r)));
    // Trees, lamp posts and traffic. If one's already touching you, you can still move away.
    const touch = (east: number, north: number, a: number) => this.world.touching({ east, north, facing: a, long, wide }, this.floor, this.high);
    let touched = this.trip ? Infinity : Math.max(0, touch(this.east, this.north, this.facing));
    const clear = (a: number, x = e, y = n) => (touched === Infinity || touch(x, y, a) <= touched) &&
      (!ledge(a, x, y) || ledge(this.facing, this.east, this.north)) &&
      [[long, wide], [long, -wide], [-long, wide], [-long, -wide]].every(([f, r]) => this.room(x + Math.sin(a) * f + Math.cos(a) * r, y + Math.cos(a) * f - Math.sin(a) * r));
    // Flat out, a frame covers metres, so it's taken a bit at a time. Nothing slips through a wall.
    const bits = Math.min(12, Math.max(1, Math.ceil(Math.abs(step) / 0.9)));
    for (let k = 0; k < bits; k++) {
      [e, n] = [this.east + (Math.sin(heads) * step) / bits, this.north + (Math.cos(heads) * step) / bits];
      if (clear(facing)) [this.east, this.north, this.facing] = [e, n, facing];
      else if (clear(this.facing)) [this.east, this.north] = [e, n];
      else if (this.scrape(heads, step / bits, clear)) continue;
      else if (!this.wedged(long, wide)) {
        this.springs.thud = Math.max(this.springs.thud, Math.abs(this.speed) * 0.4);
        const bail = this.skating && Math.abs(this.speed) > BAIL;
        this.speed *= bail ? 0 : -0.2;
        if (bail) this.skater.bail(true);
        this.heads = this.facing;
        break;
      } else {
        // Stuck inside something, perhaps after a change of vehicle, so let them out.
        this.land();
        this.speed = 0;
        this.settled = false;
        break;
      }
      if (this.stood > -Infinity) this.stood = this.world.under(this.east, this.north, this.stood);
      if (touched && touched !== Infinity) touched = Math.max(0, touch(this.east, this.north, this.facing));
    }
    if (Math.hypot(e, n) > this.world.place.radius - 4) this.onEdge();
    this.follow(dt);
  }
  /** The view swings round behind you, unless you've just looked about. */
  private follow(dt: number) {
    this.since += dt;
    if (this.since < 1.2 || Math.abs(this.speed) < 0.5) return;
    this.look += Math.atan2(Math.sin(this.facing - this.look), Math.cos(this.facing - this.look)) * Math.min(1, dt * 2.4);
  }

  /** Meeting a wall or a parked car at an angle turns you along it, at the cost of some speed. */
  private scrape(heads: number, step: number, clear: (a: number, x: number, y: number) => boolean): boolean {
    for (const by of [0.06, 0.14, 0.26, 0.42]) for (const side of [1, -1]) {
      // At full pace on a skateboard, only a glancing touch is survivable.
      if (by > 0.2 && this.skating && Math.abs(this.speed) > BAIL) return false;
      const way = heads + by * side * Math.sign(step || 1);
      const [x, y] = [this.east + Math.sin(way) * step, this.north + Math.cos(way) * step];
      const face = this.facing + by * side * Math.sign(step || 1) * 0.7;
      if (!clear(face, x, y)) continue;
      [this.east, this.north, this.facing, this.heads] = [x, y, face, way];
      if (Math.abs(this.speed) * by > 1.5) this.springs.thud = Math.max(this.springs.thud, Math.abs(this.speed) * by * 0.5);
      this.speed *= 1 - by * 0.9;
      return true;
    }
    return false;
  }
  private wedged(long: number, wide: number, east = this.east, north = this.north): boolean {
    const [f, r] = [[Math.sin(this.facing), Math.cos(this.facing)], [Math.cos(this.facing), -Math.sin(this.facing)]];
    return [[long, wide], [long, -wide], [-long, wide], [-long, -wide]].some(([a, b]) => !this.room(east + f[0] * a + r[0] * b, north + f[1] * a + r[1] * b));
  }

  /** Puts you somewhere else, on the nearest spot you can stand. `up` is for landing on a bridge. */
  goTo(east: number, north: number, look = this.look, up = -Infinity) {
    this.goOut();
    this.trip = null;
    this.stood = up;
    [this.east, this.north] = [east, north];
    this.look = this.facing = this.heads = look;
    this.settled = false;
    this.speed = 0;
    if (this.travel !== 'fly') this.land();
  }

  /** Somewhere this way of travelling can go. */
  private room(e: number, n: number): boolean {
    return this.travel === 'sail' ? this.world.afloat(e, n) : this.stood === -Infinity ? this.world.clear(e, n) : this.world.footing(e, n, this.stood);
  }
  /** Whether a ledge is in the way there. You have to jump to get on top. */
  private ledge(e: number, n: number): boolean {
    return (this.world.spots?.top(e, n) ?? 0) > this.high + 0.15;
  }
  /** How far off the ground you've jumped. */
  private get high() {
    return this.hop + this.skater.hop;
  }
  private land() {
    // Coming down over a bridge, or getting out on one, you stay on it.
    if (this.travel !== 'sail' && this.stood > -Infinity && this.world.under(this.east, this.north, this.stood) > this.world.ground(this.east, this.north) + 0.5 && this.room(this.east, this.north)) {
      this.up = 0;
      return;
    }
    this.stood = -Infinity;
    const wide = this.travel === 'sail' ? (this.model?.size[0] ?? 4) + 3 : 0;
    // A car needs room for all of it, or it would never get going.
    const car = this.sprung && this.model ? this.model.size : null;
    const [long, wideOf] = car ? [car[0], car[1]] : [0.2, 0.2];
    const fits = (e: number, n: number) => this.room(e, n) && (this.travel === 'sail' || this.world.touching({ east: e, north: n, facing: this.facing, long, wide: wideOf }, this.world.ground(e, n)) <= 0) && (!car || !this.wedged(car[0] - 0.3, car[1] - 0.1, e, n)) && (!wide || [[1, 0], [-1, 0], [0, 1], [0, -1]].every(([x, y]) => this.room(e + x * wide, n + y * wide)));
    for (let r = 0; r < this.world.place.radius * 2; r += Math.max(1.5, r * 0.05)) {
      const around = Math.max(1, Math.min(72, Math.round(r * 2)));
      for (let k = 0; k < around; k++) {
        const a = (k / around) * Math.PI * 2;
        const [e, n] = [this.east + Math.cos(a) * r, this.north + Math.sin(a) * r];
        if (!fits(e, n)) continue;
        [this.east, this.north, this.up] = [e, n, 0];
        return;
      }
    }
    [[this.east, this.north], this.up] = [this.world.place.spawn, 0];
  }

  /** Helicopters, planes, drones and blimps. */
  private piloting(model: Model, x: number, y: number, dt: number) {
    const { climb, slowest, pull = 16, bank = 0.85, ceiling = CEILING } = model.flight!;
    const fast = this.fast;
    const top = model.top[fast ? 1 : 0];
    const airborne = this.up > 0.6;
    const least = airborne ? slowest : 0;
    const want = y > 0.05 ? top * y : y < -0.05 ? (slowest ? least : -top * 0.35) : slowest ? Math.max(least, this.speed * 0.995) : 0;
    this.speed += THREE.MathUtils.clamp(want - this.speed, -model.pull * dt, model.pull * dt);
    const lift = THREE.MathUtils.clamp((this.held.has('Space') ? 1 : 0) - (this.held.has('KeyC') ? 1 : 0) + this.lift, -1, 1) * climb;
    // A plane needs speed under its wings before it leaves the water.
    const may = airborne || this.speed >= slowest ? lift : Math.min(0, lift);
    this.climbing += (may - this.climbing) * Math.min(1, dt * 2.2);
    const agile = slowest ? Math.min(0.9, pull / Math.max(12, this.speed)) : model.group === 'air' && model.size[0] > 20 ? 0.25 : 1.5;
    const turn = x * agile * (slowest && !airborne ? 0.6 : 1);
    this.facing += turn * dt;
    this.roll += (THREE.MathUtils.clamp((turn * Math.abs(this.speed)) / 14, -bank, bank) - this.roll) * Math.min(1, dt * 3);
    const before = this.floor;
    const [e, n] = [this.east + Math.sin(this.facing) * this.speed * dt, this.north + Math.cos(this.facing) * this.speed * dt];
    const reach = Math.min(12, model.size[0]) * Math.sign(this.speed || 1);
    const up = THREE.MathUtils.clamp(this.up + this.climbing * dt, 0, ceiling);
    if (up === ceiling) this.climbing = Math.min(0, this.climbing);
    this.burn += ((fast && y > 0.05 ? 1 : y > 0.05 ? 0.3 : 0.12) - this.burn) * Math.min(1, dt * 4);
    const nose: Point = [e + Math.sin(this.facing) * reach, n + Math.cos(this.facing) * reach];
    // Only buildings are in the way. The edge of the map isn't a wall to climb over.
    const open = ([a, b]: Point) => ![0.3, 1.6].some((h) => this.world.solidAt(a, b, this.floor + up + h));
    if (!this.world.airspace(...nose)) {
      // Turn back where the map ends.
      this.onEdge();
      const [home, away] = [Math.atan2(-this.east, -this.north), Math.hypot(this.east, this.north)];
      this.facing += Math.atan2(Math.sin(home - this.facing), Math.cos(home - this.facing)) * Math.min(1, dt * 1.6);
      if (Math.hypot(e, n) < away || this.world.airspace(e, n)) [this.east, this.north] = [e, n];
    } else if (open(nose) && open([e, n])) [this.east, this.north] = [e, n];
    else {
      // Rise over what's in the way instead of crashing into it.
      this.speed = slowest ? this.speed : this.speed * 0.9;
      this.climbing = climb * 1.6;
      this.up = Math.min(ceiling, this.up + climb * 1.6 * dt);
      return;
    }
    this.up = Math.max(0, up + before - this.floor);
    // The rest of the city is only a sketch until you're in it, so you cross it from above.
    const lowest = Math.hypot(this.east, this.north) > this.world.place.radius - 40 ? (this.floor < 1 ? 30 : 110) : 0;
    if (this.up < lowest) this.up = Math.min(lowest, this.up + Math.max(climb, 25, this.speed * 0.5) * dt);
    if (this.up === 0) this.climbing = Math.max(0, this.climbing);
    this.since += dt;
    if (this.since > 1.2 && Math.abs(this.speed) > 0.5) this.look += Math.atan2(Math.sin(this.facing - this.look), Math.cos(this.facing - this.look)) * Math.min(1, dt * 2.2);
  }

  /** Eases up and down kerbs instead of jumping. */
  private step = 0.1;
  private get floor() {
    if (this.inside) return this.inside.height;
    if (this.seated?.seat.base !== undefined) return this.seated.seat.base;
    if (this.travel === 'sail' || (this.model?.flight && this.world.afloat(this.east, this.north))) return this.world.waterAt(this.east, this.north);
    return this.travel === 'fly' ? this.world.below(this.east, this.north) : this.world.under(this.east, this.north, this.stood);
  }
  /** How high up you last stood, which tells the road over a bridge from the water below it. */
  private stood = -Infinity;

  /** On a bridge rather than on the ground. */
  get aloft(): boolean {
    return this.travel !== 'fly' && !this.inside && this.world.under(this.east, this.north, this.stood) > this.world.ground(this.east, this.north) + 0.5;
  }

  private free(e: number, n: number, up: number): boolean {
    if (this.inside) return this.inside.canGo([this.east, this.north], [e, n]);
    if (this.travel === 'walk') {
      const touch = (east: number, north: number) => this.world.touching({ east, north, facing: 0, long: 0.2, wide: 0.2 }, this.floor, this.high);
      const deep = touch(e, n);
      if (deep > 0 && deep > touch(this.east, this.north)) return false;
    }
    if (this.travel !== 'fly') return this.room(e, n) && (!this.ledge(e, n) || this.ledge(this.east, this.north));
    return Math.hypot(e, n) < this.world.place.radius - 1 && !this.world.solidAt(e, n, this.floor + up + 0.3) && !this.world.solidAt(e, n, this.floor + up + 1.6);
  }

  update(dt: number) {
    if (this.ride) {
      if (this.riding(this.ride, dt)) return;
      this.alight();
      this.onArrive();
    }
    let x = this.stick.x;
    let y = this.stick.y;
    for (const k of this.held) if (KEYS[k]) [x, y] = [x + KEYS[k][0], y + KEYS[k][1]];
    if (this.trip) this.passenger(dt);
    else if (this.model) this[this.model.flight ? 'piloting' : 'driving'](this.model, this.active ? THREE.MathUtils.clamp(x, -1, 1) : 0, this.active ? THREE.MathUtils.clamp(y, -1, 1) : 0, dt);
    const amount = !this.model && this.active ? Math.min(1, Math.hypot(x, y)) : 0;
    if (this.seated) {
      // Moving gets you up, once you've let go of the keys you walked over with.
      if (amount < 0.05) this.seated.still = true;
      else if (this.seated.still) this.standUp();
    } else if (amount > 0.05) {
      const fast = this.fast;
      let step = SPEED[this.travel === 'fly' ? 'fly' : 'walk'][fast ? 1 : 0] * amount * dt;
      if (this.travel !== 'fly') this.stride.value += Math.min(step, 5.5 * dt);
      const way = this.look + Math.atan2(x, y);
      if (this.travel === 'fly') {
        // Forward goes where you're looking, so looking down descends.
        const climb = -this.pitch * Math.cos(way - this.look);
        const next = THREE.MathUtils.clamp(this.up + Math.sin(climb) * step, 0.5, CEILING);
        if (this.free(this.east, this.north, next)) this.up = next;
        step *= Math.cos(climb);
      }
      const before = this.floor;
      const e = this.east + Math.sin(way) * step;
      const n = this.north + Math.cos(way) * step;
      // You fly face first, so walls are met an arm's length early, and you go up and over them.
      const reach = this.travel === 'fly' ? 2 : 0;
      if (reach && !this.free(e + Math.sin(way) * reach, n + Math.cos(way) * reach, this.up)) this.up = Math.min(CEILING, this.up + Math.max(14, step / dt) * dt);
      // Slide along a wall rather than stopping dead.
      else if (this.free(e, n, this.up)) [this.east, this.north] = [e, n];
      else if (this.free(e, this.north, this.up)) this.east = e;
      else if (this.free(this.east, n, this.up)) this.north = n;
      // Flying holds its height while the hills go by underneath.
      if (this.travel === 'fly') this.up = Math.max(0.5, this.up + before - this.floor);
      if (Math.hypot(e, n) > this.world.place.radius - 1.5) this.onEdge();
      const turn = Math.atan2(Math.sin(way - this.facing), Math.cos(way - this.facing));
      this.facing += turn * Math.min(1, dt * 12);
    }
    if (this.travel === 'sail' || this.inside) this.stood = -Infinity;
    else this.stood = this.floor + this.up;
    if (this.skating) this.skater.update(dt, [this.east, this.north], this.facing, this.speed, this.active && (this.lifted || this.held.has('KeyC')), this.world.spots);
    else if (!this.onFoot) this.hop = this.rising = 0;
    else {
      // You can jump up on to things, and step off them.
      const top = this.inside ? 0 : (this.world.spots?.top(this.east, this.north) ?? 0);
      const level = top > this.hop + 0.15 ? 0 : top;
      if (this.rising || this.hop > level) {
        this.hop = Math.max(level, this.hop + this.rising * dt);
        this.rising = this.hop > level ? this.rising - PULL * dt : 0;
      } else this.hop = level;
    }
    this.inside?.update(this.east, this.north, dt);
    if (this.inside || this.seated) this.step = 0.01;
    else this.step += (this.aloft ? 0.02 - this.step : this.world.floor(this.east, this.north) - this.floor - this.step) * Math.min(1, dt * 14);
    const lean = this.travel === 'fly' ? -1.1 * amount : 0;
    const [de, dn] = [Math.sin(this.facing) * 0.6, Math.cos(this.facing) * 0.6];
    const rise = (k: number) => (this.travel === 'fly' ? this.world.ground(this.east + de * k, this.north + dn * k) : this.world.under(this.east + de * k, this.north + dn * k, this.stood));
    const slope = Math.atan((rise(1) - rise(-1)) / 1.2);
    this.body.position.set(this.east, this.floor + this.up + this.high + (this.travel === 'fly' || this.travel === 'sail' ? 0 : this.step), -this.north);
    if (!this.model) this.roll = 0;
    let [rock, nose] = [this.roll, this.model ? slope : lean];
    if (this.sprung && dt > 0) {
      const shape = this.shapeOfRide;
      const under = this.wheels(shape);
      if (!this.settled || this.trip) {
        if (!this.settled) this.springs.rest(under, shape);
        this.settled = true;
      }
      const [along, across] = this.trip ? [0, 0] : this.forces;
      this.springs.update(under, shape, along, shape.wide > 0.35 ? across : 0, dt);
      const { y, pitch, roll } = this.springs;
      this.body.position.y = y + this.high;
      nose = pitch;
      // Two wheels lean by balancing, four by their springs.
      rock = shape.wide > 0.35 ? roll : this.roll;
      const seen = y + this.high * 0.6;
      this.eye += (seen - this.eye) * (Math.abs(seen - this.eye) > 4 ? 1 : Math.min(1, dt * 13));
    }
    if (this.model && this.travel === 'sail') {
      // Ride the waves, bow up at speed.
      const [long, wide] = [this.model.size[0] * 0.8, this.model.size[1]];
      const [f, r] = [[Math.sin(this.facing), Math.cos(this.facing)], [Math.cos(this.facing), -Math.sin(this.facing)]];
      const wave = (a: number, b: number) => this.world.waterAt(this.east + f[0] * a + r[0] * b, this.north + f[1] * a + r[1] * b);
      nose = Math.atan2(wave(long, 0) - wave(-long, 0), long * 2) + Math.min(0.1, Math.max(0, this.speed) * 0.005);
      rock = this.roll * 0.45 - Math.atan2(wave(0, wide) - wave(0, -wide), wide * 2) * 0.7;
    } else if (this.model?.flight) nose = this.model.flight.slowest ? Math.atan2(this.climbing, Math.max(20, this.speed)) : -this.speed * 0.006;
    const move = this.skating ? this.skater.pose() : null;
    this.body.position.y += move?.lift ?? 0;
    this.body.rotation.set(rock, Math.PI / 2 - this.facing + (move?.spin ?? 0), nose);
    if (this.model?.id === 'skateboard') {
      // The board turns about the middle of its deck.
      const { mesh } = this.vehicles.get('skateboard')!;
      mesh.rotation.set(move?.flip ?? 0, move?.shove ?? 0, move?.nose ?? 0, 'YZX');
      mesh.position.set(0, 0.105, 0).sub(new THREE.Vector3(0, 0.105, 0).applyEuler(mesh.rotation));
      const [ahead, right, turn] = this.skater.loose;
      mesh.position.x += ahead;
      mesh.position.z += right;
      mesh.rotation.y += turn;
    }
    if (this.model?.burners || this.model?.wheels) this.vehicles.get(this.model.id)!.fly(this.burn * 6, this.up < 30);
    if (this.model?.spin) this.vehicles.get(this.model.id)!.turn(performance.now() / 1000);
    const sat = this.model?.rider;
    if (this.model?.machine) {
      const v = this.vehicles.get(this.model.id)!;
      v.pose!(this.rolled, this.bars, this.pedal, this.sprung && this.model.size[1] > 0.5 ? this.springs.travel : undefined);
      v.grounded = !this.airborne;
    }
    const lamp = this.model?.machine && this.model.group !== 'board' ? this.model : null;
    this.world.shineAhead(lamp ? this.body : null, lamp?.size[0], lamp?.group === 'bike' ? 0.4 : 1);
    if (sat) {
      this.rider.sit(sat, { turn: this.pedal, steer: this.bars, push: this.kick, roll: this.roll, speed: Math.abs(this.speed), time: performance.now() / 1000, move, soak: this.skating ? this.skater.soak : 0, fall: this.skating ? this.skater.down : 0 });
    } else if (this.seated) this.person.position.set(0, this.seated.seat.up - 0.38, 0);
    if (this.model?.light) {
      const on = Math.floor(performance.now() / 260) % 2;
      const lights = this.vehicles.get(this.model.id)!.mesh.children.at(-1)!;
      lights.children.forEach((l, i) => ((l as THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>).material.color.set(i ? '#2a5cff' : '#ff2018').multiplyScalar(i === on ? 3.2 : 0.35)));
    }
  }

  get head() {
    if (this.ride) return this.seat.clone().add(new THREE.Vector3(0, this.ride.line.route.kind === 'ferry' ? 7 : 2.4, 0));
    return new THREE.Vector3(this.east, (this.sprung && this.settled ? this.eye : this.floor + this.up + this.hop) + (this.seated ? 1.26 + this.seated.seat.up : this.inside ? 1.6 : this.model ? this.model.size[0] < 0.35 ? 0.5 : Math.max(1.85, this.model.size[0] > 20 ? 11 : this.model.size[0] * 0.38) : 1.85), -this.north);
  }

  /** Where the camera belongs behind you, pulled in when a wall is in the way. */
  cameraPosition(): THREE.Vector3 {
    const head = this.head;
    const back = new THREE.Vector3(
      -Math.sin(this.look) * Math.cos(this.pitch),
      Math.sin(this.pitch),
      Math.cos(this.look) * Math.cos(this.pitch),
    );
    if (this.ownEyes && this.onFoot) {
      this.person.visible = false;
      return head;
    }
    let reach = this.inside ? 0.5 : 0.15;
    const most = this.ride ? FOLLOW[this.ride.line.route.kind] : this.model ? (this.model.size[0] < 0.35 ? 2.4 : 4.4) + this.model.size[0] * (this.model.wheels ? 2.5 : 1.5) : this.travel === 'fly' ? 11 : this.inside ? 3.4 : 4.6;
    for (let d = reach; d <= most; d += 0.2) {
      const p = head.clone().addScaledVector(back, d);
      if (this.inside ? this.inside.blocked(p.x, -p.z, p.y) : this.world.solidAt(p.x, -p.z, p.y)) break;
      reach = d;
    }
    // With your back to a wall there's no room behind you, so you see through your own eyes.
    if (!this.ride && !this.model) this.person.visible = !!this.inside || reach > 0.9;
    const p = head.clone().addScaledVector(back, reach);
    if (this.inside) p.y = Math.max(p.y, this.inside.height + 0.4);
    else p.y = Math.max(p.y, (this.travel === 'fly' ? this.world.below(p.x, -p.z) : this.world.ground(p.x, -p.z)) + 0.5, this.travel === 'sail' ? this.world.waterAt(p.x, -p.z) + 0.6 : -Infinity);
    return p;
  }

  /** The point the camera looks at. */
  cameraTarget(): THREE.Vector3 {
    if (this.ownEyes && this.onFoot) return this.head.add(new THREE.Vector3(Math.sin(this.look) * Math.cos(this.pitch), -Math.sin(this.pitch), -Math.cos(this.look) * Math.cos(this.pitch)));
    // On something small, look at the whole of it, wheels and all.
    const drop = this.model?.rider && !['boat', 'car'].includes(this.model.group) ? 0.75 + this.sink : 0;
    return this.head.addScaledVector(new THREE.Vector3(Math.sin(this.look), -drop / 1.5, -Math.cos(this.look)), 1.5);
  }
}

/** Red and blue lights for the roof. */
function beacon(shape: THREE.BufferGeometry): THREE.Group {
  shape.computeBoundingBox();
  const g = new THREE.Group();
  for (const s of [-1, 1]) {
    const m = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.13, 0.52), new THREE.MeshBasicMaterial());
    m.position.set(0.15, shape.boundingBox!.max.y + 0.05, s * 0.3);
    g.add(m);
  }
  return g;
}
