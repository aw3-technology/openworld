import * as THREE from 'three';
import type { PlaceScene } from './place.ts';
import { bikeShape, moverMaterial, personShape } from './shapes.ts';

export type Travel = 'walk' | 'bike' | 'fly';
/** Metres per second, then with Shift held. */
const SPEED: Record<Travel, [number, number]> = { walk: [3.2, 7], bike: [7.5, 13], fly: [28, 80] };
const CEILING = 700;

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
  private bike: THREE.Mesh;

  constructor(world: PlaceScene, surface: HTMLElement) {
    this.world = world;
    [this.east, this.north] = world.place.spawn;
    this.look = this.facing = (world.place.heading * Math.PI) / 180;
    const person = new THREE.Mesh(personShape(), moverMaterial({ value: 0 }, '#ffb300', this.stride));
    this.bike = new THREE.Mesh(bikeShape(), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.4 }));
    this.bike.visible = false;
    this.body.add(person, this.bike);
    for (const m of [person, this.bike]) m.castShadow = true;
    this.body.rotation.order = 'YXZ';
    world.scene.add(this.body);

    addEventListener('keydown', (e) => {
      if (!this.active || e.metaKey || e.ctrlKey || e.altKey) return;
      if (e.target instanceof HTMLInputElement) return;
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
    // Lift off clear of the ground, and land somewhere you can stand.
    if (travel === 'fly') this.up = Math.max(this.up, 12);
    else if (this.travel === 'fly') this.land();
    this.travel = travel;
    this.bike.visible = travel === 'bike';
  }

  private land() {
    for (let r = 0; r < this.world.place.radius * 2; r += 2) {
      for (let k = 0; k < Math.max(1, r * 2); k++) {
        const a = (k / Math.max(1, r * 2)) * Math.PI * 2;
        const e = this.east + Math.cos(a) * r;
        const n = this.north + Math.sin(a) * r;
        if (this.world.canStand(e, n)) {
          [this.east, this.north, this.up] = [e, n, 0];
          return;
        }
      }
    }
    [[this.east, this.north], this.up] = [this.world.place.spawn, 0];
  }

  private get floor() {
    return this.world.ground(this.east, this.north);
  }

  private free(e: number, n: number, up: number): boolean {
    if (this.travel !== 'fly') return this.world.canStand(e, n);
    return Math.hypot(e, n) < this.world.place.radius - 1 && !this.world.solidAt(e, n, this.floor + up + 0.3) && !this.world.solidAt(e, n, this.floor + up + 1.6);
  }

  update(dt: number) {
    let x = this.stick.x;
    let y = this.stick.y;
    for (const k of this.held) if (KEYS[k]) [x, y] = [x + KEYS[k][0], y + KEYS[k][1]];
    const amount = this.active ? Math.min(1, Math.hypot(x, y)) : 0;
    if (amount > 0.05) {
      const fast = this.held.has('ShiftLeft') || this.held.has('ShiftRight');
      let step = SPEED[this.travel][fast ? 1 : 0] * amount * dt;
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
    const lean = this.travel === 'fly' ? -1.1 * amount : 0;
    const rider = this.body.children[0];
    const [de, dn] = [Math.sin(this.facing) * 0.6, Math.cos(this.facing) * 0.6];
    const slope = Math.atan((this.world.ground(this.east + de, this.north + dn) - this.world.ground(this.east - de, this.north - dn)) / 1.2);
    this.body.position.set(this.east, this.floor + this.up + 0.12, -this.north);
    this.body.rotation.set(0, Math.PI / 2 - this.facing, this.travel === 'bike' ? slope : lean);
    rider.position.set(this.travel === 'bike' ? -0.3 : 0, this.travel === 'bike' ? 0.14 : 0, 0);
    rider.rotation.z = this.travel === 'bike' ? -0.26 : 0;
  }

  get head() {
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
    const most = this.travel === 'fly' ? 11 : this.travel === 'bike' ? 5.5 : 4.6;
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
