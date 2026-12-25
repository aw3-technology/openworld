import type { Point } from '../geo/types.ts';
import type { Rail, Spots } from './spots.ts';
import { motion, POP, PULL, still, TRICKS, type Move, type TrickId } from './tricks.ts';

/** Seconds you can balance on two wheels. */
const BALANCE = 4.5;
/** Seconds a fall takes, back on the board and all. */
const FALL = 2.1;
const ease = (a: number, b: number, t: number) => {
  const k = Math.max(0, Math.min(1, (t - a) / (b - a)));
  return k * k * (3 - 2 * k);
};
const toward = (from: number, to: number, by: number) => from + (to - from) * Math.min(1, by);

/** What the board is doing: in the air, sliding along an edge, or up on two wheels. */
export class Skater {
  /** How high the board is above the ground, and how fast it's rising. */
  hop = 0;
  rising = 0;
  private flying = false;
  private trick: TrickId | null = null;
  private slide: { rail: Rail; s: number; way: 1 | -1; name: string; far: number } | null = null;
  private manual: number | null = null;
  /** You have to let go before you can lift the nose again. */
  private spent = false;
  private landed = 10;
  /** Seconds since you came off, and whether you'd hit something. */
  private fell: number | null = null;
  private hit = false;
  /** The nose lifted, and you turned across a rail, easing in and out. */
  private tip = 0;
  private turn = 0;
  private across = 0;
  /** Told when the board leaves the ground or comes down, and what you've landed. */
  onPop: (down: boolean) => void = () => {};
  onTrick: (name: string, points: number) => void = () => {};
  onBail: (hit: boolean) => void = () => {};

  get airborne() {
    return this.flying;
  }
  get grinding() {
    return this.slide !== null;
  }
  /** In the middle of something, so a run of tricks isn't over. */
  get busy() {
    return this.flying || this.slide !== null || this.manual !== null;
  }
  get fallen() {
    return this.fell !== null;
  }
  /** How far down on the ground you are, from 0 to 1. */
  get down() {
    return this.fell === null ? 0 : ease(0, 0.32, this.fell) - ease(1.35, FALL, this.fell);
  }
  /** Where the board has gone without you: ahead, to the right, and turned. */
  get loose(): [number, number, number] {
    if (this.fell === null) return [0, 0, 0];
    const away = ease(0, 0.7, this.fell) - ease(1.3, FALL - 0.1, this.fell);
    return this.hit ? [-0.1 * away, 0.6 * away, 0.9 * away] : [1.3 * away, 0, 0.25 * away];
  }
  /** Knees giving after a landing, from 0 to 1. */
  get soak() {
    return this.landed < 0.32 ? Math.sin((this.landed / 0.32) * Math.PI) : 0;
  }
  private get through() {
    return Math.max(0, Math.min(1, (POP - this.rising) / (POP * 2)));
  }

  reset(hop = 0) {
    this.hop = hop;
    this.rising = this.tip = this.turn = this.across = 0;
    this.flying = false;
    this.trick = this.slide = this.manual = this.fell = null;
    this.landed = 10;
  }

  /** Comes off the board. Whatever you were in the middle of doesn't count. */
  bail(hit: boolean) {
    if (this.fell !== null) return;
    if (this.slide) this.flying = true;
    this.trick = this.slide = this.manual = null;
    this.across = 0;
    this.fell = 0;
    this.hit = hit;
    this.onPop(true);
    this.onBail(hit);
  }

  /** Jumps with the board and does a trick. An ollie can still turn into something else on the way up. */
  pop(id: TrickId) {
    if (this.fell !== null) return;
    if (this.flying) {
      if (this.trick === 'ollie' && this.through <= 0.3) this.trick = id;
      return;
    }
    this.finish();
    this.trick = id;
    this.rising = POP;
    this.flying = true;
    this.onPop(false);
  }

  /** Counts up a slide or a manual that's just ended. */
  private finish() {
    if (this.slide) {
      const { name, far } = this.slide;
      this.slide = null;
      this.across = 0;
      this.onTrick(name, 100 + Math.round(far * 5) * 10);
    }
    if (this.manual !== null) {
      if (this.manual > 0.4) this.onTrick('Manual', Math.round(this.manual * 10) * 10);
      this.manual = null;
    }
  }
  private touch(level: number) {
    const done = this.trick;
    [this.hop, this.rising, this.flying, this.trick] = [level, 0, false, null];
    this.landed = 0;
    this.onPop(true);
    if (done) this.onTrick(TRICKS[done].name, TRICKS[done].points);
  }

  /** Knocked off a rail by something in the way. */
  stop() {
    if (!this.slide) return;
    this.finish();
    this.flying = true;
    this.rising = 0;
  }

  /** Slides along an edge, and says where that puts you. Null when you're not on one. */
  along(speed: number, dt: number): { at: Point; heading: number; speed: number } | null {
    const g = this.slide;
    if (!g) return null;
    const { a, b, h } = g.rail;
    const [x, y] = [b[0] - a[0], b[1] - a[1]];
    const long = Math.hypot(x, y);
    const now = Math.max(0, speed - 0.6 * dt);
    g.s += now * dt * g.way;
    g.far += now * dt;
    const at: Point = [a[0] + (x / long) * g.s, a[1] + (y / long) * g.s];
    if (g.s < 0 || g.s > long || now < 0.7) {
      this.finish();
      // A little hop off the end.
      [this.hop, this.rising, this.flying] = [h, 0.6, true];
    }
    return { at, heading: Math.atan2(x * g.way, y * g.way), speed: now };
  }

  /** `hold` lifts the nose. `under` says how high the thing beneath you is. */
  update(dt: number, [e, n]: Point, heading: number, speed: number, hold: boolean, spots: Spots | null) {
    this.landed += dt;
    if (!hold) this.spent = false;
    if (this.fell !== null) {
      hold = false;
      this.spent = true;
      if ((this.fell += dt) >= FALL) this.fell = null;
    }
    if (!this.slide) {
      const under = spots?.top(e, n) ?? 0;
      const level = under > this.hop + 0.15 ? 0 : under;
      if (!this.flying && this.hop > level + 0.01) this.flying = true;
      if (this.flying) {
        const was = this.hop;
        this.hop += this.rising * dt - (PULL * dt * dt) / 2;
        this.rising -= PULL * dt;
        const edge = this.trick && this.rising < 0 && Math.abs(speed) > 1 ? spots?.edge(e, n, speed < 0 ? heading + Math.PI : heading, (h) => was >= h - 0.05 && this.hop <= h + 0.08) : null;
        // Straight across an edge isn't a slide.
        if (edge && edge.angle < 1.25) {
          const { rail, s, way, angle } = edge;
          this.touch(rail.h);
          this.across = angle > 0.5 ? 1 : 0;
          this.slide = { rail, s, way, far: 0, name: this.across ? 'Boardslide' : hold ? '5-0 grind' : '50-50 grind' };
          this.spent = hold;
        } else if (this.hop <= level) this.touch(level);
      } else this.hop = level;
    }
    // Hold it too long and you go over backwards.
    if (this.manual !== null && this.manual > BALANCE) this.bail(false);
    else if (this.manual !== null && (!hold || this.flying || this.slide || speed < 0.8)) {
      this.spent = hold;
      this.finish();
    } else if (hold && !this.spent && !this.flying && !this.slide && speed > 1) this.manual = (this.manual ?? 0) + dt;
    this.tip = toward(this.tip, this.manual !== null ? 0.3 + Math.sin(this.manual * 5) * (0.035 + 0.11 * (this.manual / BALANCE) ** 3) : this.slide?.name === '5-0 grind' ? 0.27 : 0, dt * 14);
    this.turn = toward(this.turn, this.across * (Math.PI / 2), dt * 16);
  }

  /** How the board and rider are held, or null when just rolling. */
  pose(): Move | null {
    if (!this.busy && this.tip < 0.005 && this.turn < 0.005) return null;
    const m = this.trick ? motion(this.trick, this.through) : { ...still };
    // Up on the back wheels, the middle of the deck rises.
    m.lift = 0.215 * Math.sin(this.tip) - (this.slide ? 0.03 : 0) - this.turn * 0.03;
    m.nose += this.tip;
    m.spin += this.turn;
    if (!this.trick) m.tuck = this.slide ? 0.5 : this.flying ? 0.35 : Math.min(1, this.tip * 1.2);
    return m;
  }
}
