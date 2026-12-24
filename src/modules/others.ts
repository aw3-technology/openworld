import * as THREE from 'three';
import type { Visitor } from '../net/shared.ts';
import { moverMaterial } from '../scene/shapes.ts';
import { figureGeometry } from './figures.ts';
import { type Pose, Rider } from './rider.ts';
import { buildModel, GARAGE, modelOf } from './garage.ts';
import type { Layer } from './layer.ts';

/** A line of text that floats and always faces you. */
export function label(text: string, back = '#fbfdff', ink = '#1a1a1a'): THREE.Sprite {
  const c = document.createElement('canvas');
  const g = c.getContext('2d')!;
  const font = '700 44px Gabarito Variable, Gabarito, sans-serif';
  g.font = font;
  // Break long lines so a message stays readable.
  const lines: string[] = [];
  let line = '';
  for (const w of text.split(' ')) {
    if (line && g.measureText(`${line} ${w}`).width > 620) {
      lines.push(line);
      line = w;
    } else line = line ? `${line} ${w}` : w;
  }
  lines.push(line);
  c.width = Math.min(760, Math.max(...lines.map((l) => g.measureText(l).width)) + 52);
  c.height = lines.length * 54 + 26;
  g.font = font;
  g.fillStyle = back;
  g.beginPath();
  g.roundRect(0, 0, c.width, c.height, 26);
  g.fill();
  g.fillStyle = ink;
  g.textBaseline = 'middle';
  lines.forEach((l, i) => g.fillText(l, 26, 42 + i * 54, c.width - 52));
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: t, depthWrite: false, toneMapped: false, fog: false }));
  s.scale.set(c.width / 190, c.height / 190, 1);
  s.center.set(0.5, 0);
  return s;
}
const drop = (s: THREE.Sprite | null) => {
  s?.removeFromParent();
  s?.material.map?.dispose();
  s?.material.dispose();
};

interface Guest {
  body: THREE.Group;
  person: THREE.Mesh;
  vehicle: ReturnType<typeof buildModel> | null;
  key: string;
  stride: { value: number };
  rider: Rider | null;
  pose?: Pose;
  rolled: number;
  to: Visitor;
  speed: number;
  bubble: THREE.Sprite | null;
  until: number;
  high: number;
}

/** Everyone else who's here right now. */
export class Others implements Layer {
  object = new THREE.Group();
  private guests = new Map<string, Guest>();
  private base: (v: Visitor) => number;
  private night: { value: number };

  constructor(base: (v: Visitor) => number, night: { value: number }) {
    this.base = base;
    this.night = night;
  }
  get count() {
    return this.guests.size;
  }
  see(list: Visitor[]) {
    const now = new Set(list.map((v) => v.id));
    for (const [id, g] of this.guests) if (!now.has(id)) {
      this.dress(g, null);
      g.body.removeFromParent();
      this.guests.delete(id);
    }
    for (const v of list) {
      let g = this.guests.get(v.id);
      if (!g) {
        g = { body: new THREE.Group(), person: new THREE.Mesh(), vehicle: null, key: '', stride: { value: 0 }, rider: null, rolled: 0, to: v, speed: 0, bubble: null, until: 0, high: 2 };
        g.body.position.set(v.east, this.base(v) + v.up, -v.north);
        this.guests.set(v.id, g);
        this.object.add(g.body);
      }
      const key = JSON.stringify([v.look, v.model, v.name]);
      if (key !== g.key) {
        g.key = key;
        this.dress(g, v);
      }
      g.speed = Math.min(60, Math.hypot(v.east - g.to.east, v.north - g.to.north) / 3);
      g.to = v;
    }
  }
  private dress(g: Guest, v: Visitor | null) {
    for (const child of [...g.body.children]) {
      if (child instanceof THREE.Sprite) drop(child);
      else {
        (child as THREE.Mesh).geometry?.dispose();
        child.removeFromParent();
      }
    }
    g.bubble = null;
    if (!v) return;
    const c = new THREE.Color(v.look.coat);
    const model = v.model && GARAGE.some((m) => m.id === v.model) ? modelOf(v.model) : null;
    const shape = figureGeometry({ ...v.look, legs: v.look.legs === 'trousers' ? undefined : v.look.legs, broad: 1 }, 0.026);
    g.person = new THREE.Mesh(shape, moverMaterial({ value: 0 }, { value: new THREE.Vector4(c.r, c.g, c.b, v.look.skin) }, g.stride, { value: 0 }, { value: v.look.trousers }));
    g.person.castShadow = true;
    g.person.visible = !model || model.rider !== null;
    g.rider = null;
    if (model?.rider) {
      g.person.userData.trim = moverMaterial({ value: 0 }, '#ffffff', { value: 0 });
      g.rider = new Rider();
      g.rider.dress(g.person);
      g.pose = model.rider;
    }
    g.body.add(g.person);
    g.vehicle = null;
    if (model) {
      const paint = new THREE.Color(model.color);
      g.vehicle = buildModel(model, this.night, { value: new THREE.Vector4(paint.r, paint.g, paint.b, 0) });
      g.body.add(g.vehicle.mesh);
    }
    g.high = model ? Math.max(2.2, model.size[0] * 0.7) : 1.98;
    const tag = label(v.name);
    tag.position.y = g.high;
    g.body.add(tag);
  }
  /** Shows what somebody said above their head for a few seconds. */
  speak(id: string, text: string) {
    const g = this.guests.get(id);
    if (!g) return;
    drop(g.bubble);
    g.bubble = label(text, '#ffc42e');
    g.bubble.position.y = g.high + 0.48;
    g.body.add(g.bubble);
    g.until = performance.now() + 4000 + text.length * 70;
  }
  /** Whoever is nearest, for finding out more about them. */
  nearest(e: number, n: number, reach: number): Visitor | null {
    return [...this.guests.values()].map((g) => ({ v: g.to, d: Math.hypot(g.body.position.x - e, g.body.position.z + n) })).filter((x) => x.d < reach).sort((a, b) => a.d - b.d)[0]?.v ?? null;
  }
  private last = performance.now();
  update() {
    const now = performance.now();
    const dt = Math.min(0.1, (now - this.last) / 1000);
    this.last = now;
    for (const g of this.guests.values()) {
      const { x, z } = g.body.position;
      const [dx, dz] = [g.to.east - x, -g.to.north - z];
      const far = Math.hypot(dx, dz);
      // Positions arrive every few seconds, so glide between them.
      const step = far > 250 ? far : Math.min(far, Math.max(g.speed, far * 0.45) * dt);
      if (far > 0.02) {
        g.body.position.x += (dx / far) * step;
        g.body.position.z += (dz / far) * step;
      }
      if (!g.vehicle) g.stride.value = step > 0.001 ? g.stride.value + Math.min(step, 5.5 * dt) : 0;
      const up = this.base({ ...g.to, east: g.body.position.x, north: -g.body.position.z }) + g.to.up;
      g.body.position.y += (up - g.body.position.y) * Math.min(1, dt * 6);
      const want = far > 0.4 ? Math.atan2(-dz, dx) : Math.PI / 2 - g.to.turn;
      const off = want - g.body.rotation.y;
      g.body.rotation.y += Math.atan2(Math.sin(off), Math.cos(off)) * Math.min(1, dt * 6);
      g.vehicle?.turn(now / 1000);
      if (g.rider && g.pose) {
        g.rolled += step;
        const turn = g.rolled / 0.85;
        g.vehicle?.pose?.(g.rolled, 0, turn);
        g.rider.sit(g.pose, { turn, speed: step / Math.max(dt, 0.001), time: now / 1000 });
      }
      if (g.bubble && now > g.until) {
        drop(g.bubble);
        g.bubble = null;
      }
    }
  }
}
