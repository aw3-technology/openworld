import { stroll } from './flow.ts';
import { hash, type Lane, type Pose } from './movers.ts';

/** What someone on foot is like, as far as walking goes. */
export interface Gait {
  /** Their place in the list of figures. */
  who: number;
  /** 1 is an ordinary walk. */
  pace: number;
  /** Someone walking beside them, by their place in the list. */
  beside?: number;
}
/** Decides who the i-th person on a lane is. It has to give the same answer every time. */
export type Casting = (seed: number, i: number) => Gait;
export interface Ground {
  height(east: number, north: number): number;
  /** Whether someone could stop here without being in the way of cars. */
  stands(east: number, north: number): boolean;
  /** Whether anyone would see someone here. */
  seen?(east: number, north: number): boolean;
}

/** Metres between the places a lane's slope is measured. */
const STEP = 2;
const PICKUP = 0.6;
const LIFT = 0.25;

/** How fast people take a slope, against walking on the flat: slower uphill, and carefully down steep ones. */
export const climb = (slope: number): number => Math.max(0.42, Math.min(1.04, 1.12 * Math.exp(-2.6 * Math.abs(slope + 0.04))));

function spot(l: Lane, at: number) {
  let [lo, hi] = [1, l.lengths.length - 1];
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (l.lengths[mid] < at) lo = mid + 1;
    else hi = mid;
  }
  const [a, b] = [l.points[lo - 1], l.points[lo]];
  const t = Math.max(0, Math.min(1, (at - l.lengths[lo - 1]) / (l.lengths[lo] - l.lengths[lo - 1] || 1)));
  return { east: a[0] + (b[0] - a[0]) * t, north: a[1] + (b[1] - a[1]) * t, angle: Math.atan2(b[1] - a[1], b[0] - a[0]), ...(l.ups && { up: l.ups[lo - 1] + (l.ups[lo] - l.ups[lo - 1]) * t }) };
}
/** Where they are, facing smoothly round corners. */
function placed(l: Lane, at: number, here = spot(l, at)) {
  const [on, back] = [spot(l, Math.min(l.total, at + 0.7)), spot(l, Math.max(0, at - 0.7))];
  const [de, dn] = [on.east - back.east, on.north - back.north];
  return de || dn ? { ...here, angle: Math.atan2(dn, de) } : here;
}

interface Person extends Gait {
  /** Seconds from one end to the other, and how far into it they are at time nought. */
  round: number;
  offset: number;
  /** Metres to the side of the middle of the lane. */
  side: number;
  /** Where they stop for a while, and for how long. */
  halt: { at: number; when: number; speed: number; long: number; turn: number } | null;
}

/**
 * Everyone on one stretch of pavement. Where they are depends only on the time, so all visitors see
 * the same people, but each has their own pace, slows on hills, and may stop for a moment on the way.
 */
export function walkers(l: Lane, cast: Casting, ground: Ground): (seconds: number, busy: number, each: (p: Pose, id: number) => void) => void {
  let people: Person[] | null = null;
  // Seconds taken to reach each place at an ordinary walk.
  let clock: Float32Array;
  const span = l.total / Math.max(1, Math.ceil(l.total / STEP));
  const settle = () => {
    const n = Math.max(1, Math.ceil(l.total / STEP));
    clock = new Float32Array(n + 1);
    const high = (at: number) => { const p = spot(l, at); return p.up ?? ground.height(p.east, p.north); };
    let was = high(0);
    for (let k = 1; k <= n; k++) {
      const now = high(k * span);
      clock[k] = clock[k - 1] + span / (l.speed * climb((now - was) / span));
      was = now;
    }
    people = Array.from({ length: l.count }, (_, i): Person => {
      const gait = cast(l.seed, i);
      const r = (n: number) => hash(l.seed * 2.3 + i * 17 + n);
      let halt: Person['halt'] = null;
      if (l.total > 30 && r(1) < 0.4) for (let k = 0; k < 4 && !halt; k++) {
        const at = l.total * (0.15 + 0.7 * r(2 + k));
        const p = spot(l, at);
        if (p.up === undefined && !ground.stands(p.east, p.north)) continue;
        const j = Math.min(n - 1, Math.floor(at / span));
        const slow = clock[j + 1] - clock[j];
        halt = { at, when: (clock[j] + slow * (at / span - j)) / gait.pace, speed: (span / slow) * gait.pace, long: 5 + 16 * r(7), turn: (r(8) - 0.5) * 2.2 };
      }
      const round = clock[n] / gait.pace + (halt?.long ?? 0);
      return { ...gait, round, offset: ((i + hash(l.seed + i) * 0.6) / l.count) * round, side: (r(9) - 0.5) * 0.7, halt };
    });
  };
  /** How far along the lane a walker without stops would be. */
  const reached = (t: number) => {
    let [lo, hi] = [1, clock.length - 1];
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (clock[mid] < t) lo = mid + 1;
      else hi = mid;
    }
    return (lo - 1 + Math.min(1, (t - clock[lo - 1]) / (clock[lo] - clock[lo - 1]))) * span;
  };

  return (seconds, busy, each) => {
    if (!people) settle();
    for (let i = 0; i < l.count; i++) {
      if (hash(l.seed * 31 + i) > busy) continue;
      const w = people![i];
      const t = (((seconds + w.offset) % w.round) + w.round) % w.round;
      let at: number, along: number, whole: number | undefined, turned = 0;
      const h = w.halt;
      if (!h) at = along = reached(t * w.pace);
      else {
        // Slowing down and picking up again are the mirror image of each other.
        const [before, after] = [h.when + PICKUP / 2 - t, t - (h.when + h.long - PICKUP / 2)];
        if (before > PICKUP) [at, whole] = [reached(t * w.pace), h.at];
        else if (before > 0) [at, whole] = [h.at - (h.speed * before * before) / (2 * PICKUP), h.at];
        else if (after < 0) at = h.at;
        else if (after < PICKUP) at = h.at + (h.speed * after * after) / (2 * PICKUP);
        else at = reached((t - h.long) * w.pace);
        along = before > 0 ? at : Math.max(0.001, at - h.at);
        if (before <= 0 && after < 0) {
          const [down, off] = [-before, -after];
          // One foot comes down, and later goes up again.
          along = down < LIFT ? stroll(1, 1, 1 + PICKUP + LIFT + down).along : off < LIFT ? stroll(1, 1, LIFT - off).along : 0;
          const ease = Math.max(0, Math.min(1, (down - LIFT) / 1.2, (off - LIFT) / 1.2));
          turned = h.turn * ease * ease * (3 - 2 * ease);
        }
      }
      const here = spot(l, at);
      if (ground.seen && !ground.seen(here.east, here.north)) continue;
      const p = placed(l, at, here);
      const scale = Math.max(0, Math.min(1, at / 0.5, (l.total - at) / 0.5));
      const [s, c] = [Math.sin(p.angle), Math.cos(p.angle)];
      const pose = (side: number, more: Partial<Pose>): Pose => ({ ...p, east: p.east - s * side, north: p.north + c * side, angle: p.angle + turned, scale, along, whole, who: w.who, ...more });
      if (w.beside === undefined) each(pose(w.side, {}), i);
      else {
        // Side by side, each turning to the other while they talk.
        const apart = 0.33;
        each(pose(w.side * 0.5 - apart, { angle: p.angle + Math.abs(turned) * 0.6, chat: -1 }), i);
        each(pose(w.side * 0.5 + apart, { angle: p.angle - Math.abs(turned) * 0.6, chat: 1, who: w.beside }), i + 500);
      }
    }
  };
}
