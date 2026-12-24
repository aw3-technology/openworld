import * as THREE from 'three';
import { modelOf, wayOf, type Model } from '../modules/garage.ts';
import type { Ride } from '../modules/transit.ts';
import type { RouteKind } from '../geo/types.ts';
import type { PlaceScene } from './place.ts';
import { FIGURES, figureGeometry } from '../modules/figures.ts';
import { moverMaterial } from './shapes.ts';

export type Travel = 'walk' | 'bike' | 'drive' | 'fly';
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
  private last = { bike: 'city', drive: 'hatch' };
  private vehicles = new Map<string, { mesh: THREE.Mesh; paint: { value: THREE.Vector4 } }>();
  private sit = { value: 0 };
  private roll = 0;
  /** Metres per second, when driving. */
  speed = 0;
  /** What you're riding, if anything. */
  ride: Ride | null = null;
  onArrive: () => void = () => {};
  private seat = new THREE.Vector3();
  private since = 10;

  constructor(world: PlaceScene, surface: HTMLElement) {
    this.world = world;
    [this.east, this.north] = world.place.spawn;
    this.look = this.facing = (world.place.heading * Math.PI) / 180;
    const person = new THREE.Mesh(figureGeometry(FIGURES[0], 0.015), moverMaterial({ value: 0 }, '#ffb300', this.stride, this.sit));
    person.castShadow = true;
    this.body.add(person);
    this.body.rotation.order = 'YXZ';
    world.scene.add(this.body);

    addEventListener('keydown', (e) => {
      if (!this.active || e.metaKey || e.ctrlKey || e.altKey) return;
      if ((e.target as Element).closest?.('input, textarea, select, dialog')) return;
      if (e.code in KEYS || e.code.startsWith('Shift')) {
        this.held.add(e.code);
        if (e.code in KEYS) e.preventDefault();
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

  release() {
    this.active = false;
    this.held.clear();
    this.stick = { x: 0, y: 0 };
  }

  setTravel(travel: Travel) {
    if (travel === this.travel) return;
    this.speed = 0;
    // Lift off clear of the ground, and land somewhere you can stand.
    if (travel === 'fly') this.up = Math.max(this.up, 12);
    else if (this.travel === 'fly') this.land();
    this.travel = travel;
    this.show(travel === 'bike' || travel === 'drive' ? modelOf(this.last[travel]) : null);
    if (this.model) this.facing = this.look;
  }

  /** Gets on or into something from the garage. */
  take(id: string, color?: THREE.Color) {
    const model = modelOf(id);
    const way = wayOf(model);
    this.last[way] = model.id;
    if (this.travel === way) this.show(model, color);
    else {
      this.setTravel(way);
      if (color) this.show(model, color);
    }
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
    this.sit.value = model?.rider ? model.rider.sit + (model.rider.sit ? model.rider.lean / 1.12 : 0) : 0;
    this.body.children[0].visible = !model || model.rider !== null;
    if (!model) return;
    let v = this.vehicles.get(model.id);
    if (!v) {
      const paint = { value: new THREE.Vector4() };
      const mesh = new THREE.Mesh(model.shape(), moverMaterial(this.world.nightfall, paint, { value: 0 }));
      mesh.castShadow = true;
      if (model.light) mesh.add(beacon(mesh.geometry));
      this.vehicles.set(model.id, (v = { mesh, paint }));
      this.body.add(mesh);
    }
    const c = color ?? new THREE.Color(model.color);
    v.paint.value.set(c.r, c.g, c.b, 0);
    v.mesh.visible = true;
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
    const top = model.top[this.held.has('ShiftLeft') || this.held.has('ShiftRight') ? 1 : 0];
    const brake = model.group === 'car' || model.group === 'service' ? 16 : 11;
    if (y > 0.05) this.speed += (this.speed < 0 ? brake : model.pull * (1 - Math.max(0, this.speed) / (top * y))) * dt;
    else if (y < -0.05) this.speed -= (this.speed > 0 ? brake : 4 * (1 + Math.min(0, this.speed) / (model.rider ? 2.5 : 6))) * dt;
    else this.speed *= Math.exp(-dt * 0.55);
    if (Math.abs(this.speed) < 0.05 && Math.abs(y) < 0.05) this.speed = 0;
    // Tight turns when slow, and only as hard as the tyres hold when fast.
    const wanted = (this.speed / model.wheelbase) * Math.tan(x * 0.6);
    const most = Math.min(2.4, 13 / Math.max(1, Math.abs(this.speed)));
    const turn = THREE.MathUtils.clamp(wanted, -most, most);
    const tilt = model.rider ? THREE.MathUtils.clamp(Math.atan((this.speed * turn) / 9.8), -0.6, 0.6) : -turn * this.speed * 0.004;
    this.roll += (tilt - this.roll) * Math.min(1, dt * 7);
    const facing = this.facing + turn * dt;
    const step = this.speed * dt;
    if (model.group === 'bike') this.stride.value += Math.max(0, Math.min(step, 5 * dt)) * 0.6;
    const [e, n] = [this.east + Math.sin(facing) * step, this.north + Math.cos(facing) * step];
    const [long, wide] = [model.size[0] - 0.3, model.size[1] - 0.1];
    const clear = (a: number) =>
      [[long, wide], [long, -wide], [-long, wide], [-long, -wide]].every(([f, r]) => this.world.clear(e + Math.sin(a) * f + Math.cos(a) * r, n + Math.cos(a) * f - Math.sin(a) * r));
    if (clear(facing)) [this.east, this.north, this.facing] = [e, n, facing];
    else if (clear(this.facing)) [this.east, this.north] = [e, n];
    else if (!this.wedged(long, wide)) this.speed *= -0.25;
    else {
      // Stuck inside something, perhaps after a change of vehicle, so let them out.
      this.land();
      this.speed = 0;
    }
    if (Math.hypot(e, n) > this.world.place.radius - 4) this.onEdge();
    this.since += dt;
    if (this.since > 1.2 && Math.abs(this.speed) > 0.5) {
      const behind = Math.atan2(Math.sin(this.facing - this.look), Math.cos(this.facing - this.look));
      this.look += behind * Math.min(1, dt * 2.4);
    }
  }

  private wedged(long: number, wide: number): boolean {
    const [f, r] = [[Math.sin(this.facing), Math.cos(this.facing)], [Math.cos(this.facing), -Math.sin(this.facing)]];
    return [[long, wide], [long, -wide], [-long, wide], [-long, -wide]].some(([a, b]) => !this.world.clear(this.east + f[0] * a + r[0] * b, this.north + f[1] * a + r[1] * b));
  }

  /** Puts you somewhere else, on the nearest spot you can stand. */
  goTo(east: number, north: number, look = this.look) {
    [this.east, this.north] = [east, north];
    this.look = this.facing = look;
    this.speed = 0;
    if (this.travel !== 'fly') this.land();
  }

  private land() {
    for (let r = 0; r < this.world.place.radius * 2; r += 2) {
      for (let k = 0; k < Math.max(1, r * 2); k++) {
        const a = (k / Math.max(1, r * 2)) * Math.PI * 2;
        const e = this.east + Math.cos(a) * r;
        const n = this.north + Math.sin(a) * r;
        if (this.world.clear(e, n)) {
          [this.east, this.north, this.up] = [e, n, 0];
          return;
        }
      }
    }
    [[this.east, this.north], this.up] = [this.world.place.spawn, 0];
  }

  /** Eases up and down kerbs instead of jumping. */
  private step = 0.1;
  private get floor() {
    return this.world.ground(this.east, this.north);
  }

  private free(e: number, n: number, up: number): boolean {
    if (this.travel !== 'fly') return this.world.clear(e, n);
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
    if (this.model) this.driving(this.model, this.active ? THREE.MathUtils.clamp(x, -1, 1) : 0, this.active ? THREE.MathUtils.clamp(y, -1, 1) : 0, dt);
    const amount = !this.model && this.active ? Math.min(1, Math.hypot(x, y)) : 0;
    if (amount > 0.05) {
      const fast = this.held.has('ShiftLeft') || this.held.has('ShiftRight');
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
      // Slide along a wall rather than stopping dead.
      if (this.free(e, n, this.up)) [this.east, this.north] = [e, n];
      else if (this.free(e, this.north, this.up)) this.east = e;
      else if (this.free(this.east, n, this.up)) this.north = n;
      // Flying holds its height while the hills go by underneath.
      if (this.travel === 'fly') this.up = Math.max(0.5, this.up + before - this.floor);
      if (Math.hypot(e, n) > this.world.place.radius - 1.5) this.onEdge();
      const turn = Math.atan2(Math.sin(way - this.facing), Math.cos(way - this.facing));
      this.facing += turn * Math.min(1, dt * 12);
    }
    this.step += (this.world.floor(this.east, this.north) - this.floor + (this.world.pavement(this.east, this.north) ? 0 : 0.1) - this.step) * Math.min(1, dt * 14);
    const lean = this.travel === 'fly' ? -1.1 * amount : 0;
    const rider = this.body.children[0];
    const [de, dn] = [Math.sin(this.facing) * 0.6, Math.cos(this.facing) * 0.6];
    const slope = Math.atan((this.world.ground(this.east + de, this.north + dn) - this.world.ground(this.east - de, this.north - dn)) / 1.2);
    this.body.position.set(this.east, this.floor + this.up + (this.travel === 'fly' ? 0 : this.step), -this.north);
    if (!this.model) this.roll = 0;
    this.body.rotation.set(this.roll, Math.PI / 2 - this.facing, this.model ? slope : lean);
    const sat = this.model?.rider;
    if (sat) {
      // Lean from the hips, which stay on the saddle.
      const hip = 0.9;
      rider.position.set(-sat.back - Math.sin(sat.lean) * hip, sat.up + hip - Math.cos(sat.lean) * hip, 0);
      rider.rotation.set(0, sat.sideways ? 1.2 : 0, -sat.lean);
    } else {
      rider.position.set(0, 0, 0);
      rider.rotation.set(0, 0, 0);
    }
    if (this.model?.light) {
      const on = Math.floor(performance.now() / 260) % 2;
      const lights = this.vehicles.get(this.model.id)!.mesh.children[0];
      lights.children.forEach((l, i) => ((l as THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>).material.color.set(i ? '#2a5cff' : '#ff2018').multiplyScalar(i === on ? 3.2 : 0.35)));
    }
  }

  get head() {
    if (this.ride) return this.seat.clone().add(new THREE.Vector3(0, this.ride.line.route.kind === 'ferry' ? 7 : 2.4, 0));
    return new THREE.Vector3(this.east, this.floor + this.up + 1.85, -this.north);
  }

  /** Where the camera belongs behind you, pulled in when a wall is in the way. */
  cameraPosition(): THREE.Vector3 {
    const head = this.head;
    const back = new THREE.Vector3(
      -Math.sin(this.look) * Math.cos(this.pitch),
      Math.sin(this.pitch),
      Math.cos(this.look) * Math.cos(this.pitch),
    );
    let reach = 1.2;
    const most = this.ride ? FOLLOW[this.ride.line.route.kind] : this.travel === 'fly' ? 11 : this.model ? 4.4 + this.model.size[0] * 1.5 : 4.6;
    for (let d = 1.2; d <= most; d += 0.2) {
      const p = head.clone().addScaledVector(back, d);
      if (this.world.solidAt(p.x, -p.z, p.y)) break;
      reach = d;
    }
    const p = head.clone().addScaledVector(back, reach);
    p.y = Math.max(p.y, this.world.ground(p.x, -p.z) + 0.5);
    return p;
  }

  /** The point the camera looks at. */
  cameraTarget(): THREE.Vector3 {
    return this.head.addScaledVector(new THREE.Vector3(Math.sin(this.look), 0, -Math.cos(this.look)), 1.5);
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
