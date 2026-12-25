import { CYCLE, phase, placed } from './flow.ts';
import type { Lane, Pose } from './movers.ts';
import type { Outline } from './posts.ts';

/** Room a driver leaves, bumper to bumper. */
const GAP = 1.6;
const HALF = 2.4;
const BRAKE = 7;
/** Seconds an oncoming driver sits nose to nose with you before steering round. */
const PATIENCE = 2;
interface Late {
  at: number;
  speed: number;
  /** Seconds spent waiting for you. */
  waited: number;
  /** From 0 to 1, how far they've pulled out to go round you. */
  round: number;
  seen: number;
}
interface Lights {
  stops?: { at: number; half: number }[];
}

/**
 * Traffic runs to a timetable that everyone shares, which knows nothing of you. Cars you get in
 * the way of fall behind it: they brake, queue, and once the road is clear they catch up again.
 */
export class Queue {
  private late = new Map<string, Late>();
  private frame = 0;
  /** Drivers who have waited long enough to use the horn, since you last asked. */
  impatient = 0;

  /** Call once a frame, before any lanes. */
  tick() {
    this.frame++;
    for (const [k, c] of this.late) if (c.seen < this.frame - 2) this.late.delete(k);
  }
  /** Moves the cars on one lane to where they really are. */
  hold(lane: Lane & Lights, cars: { pose: Pose; id: number }[], you: Outline, seconds: number, dt: number) {
    cars.sort((a, b) => b.pose.along - a.pose.along);
    let ahead = Infinity;
    let aheadLate = false;
    for (const { pose, id } of cars) {
      const key = `${lane.seed}:${id}`;
      const was = this.late.get(key);
      const at = was ? Math.min(was.at, pose.along) : pose.along;
      const now = was ? placed(lane, at) : pose;
      // Where you are, seen from the driver's seat.
      const [de, dn] = [you.east - now.east, you.north - now.north];
      const [c, s] = [Math.cos(now.angle), Math.sin(now.angle)];
      const [f, r] = [de * c + dn * s, dn * c - de * s];
      const turn = Math.PI / 2 - you.facing - now.angle;
      const [long, wide] = [Math.abs(Math.cos(turn)) * you.long + Math.abs(Math.sin(turn)) * you.wide, Math.abs(Math.sin(turn)) * you.long + Math.abs(Math.cos(turn)) * you.wide];
      let room = Infinity;
      if (f > 0 && f < 32 && Math.abs(r) < wide + 1.15) room = f - long - HALF - GAP;
      const mine = room < 14;
      // Facing each other, neither of you could ever go first, so they pull out and creep past.
      let round = was?.round ?? 0;
      const passed = f < -long - HALF - 0.5 || Math.cos(turn) > -0.3;
      if (mine && !passed && (was?.waited ?? 0) > PATIENCE) round = Math.max(round, 0.01);
      if (round) round = Math.max(0, Math.min(1, round + (passed ? -dt : dt) / 1.1));
      if (round) room = passed ? room : Infinity;
      if (aheadLate) room = Math.min(room, ahead - at - HALF * 2 - GAP);
      if (!was && room > 14) {
        [ahead, aheadLate] = [at, false];
        continue;
      }
      const speed = was?.speed ?? lane.speed * 0.8;
      // Running late is no reason to jump a red light.
      for (const stop of lane.stops ?? []) {
        if (stop.at > at - 0.3 && stop.at - at < 30 && phase(seconds, stop.half) >= CYCLE.green) room = Math.min(room, stop.at - at);
      }
      const most = Math.min(speed + 3 * dt, round && !passed ? 3.5 : lane.speed * 1.25, Math.sqrt(2 * BRAKE * Math.max(0, room - 0.1)));
      const next = Math.min(pose.along, at + most * dt);
      const waited = mine && most < 0.4 ? (was?.waited ?? 0) + dt : 0;
      if (waited > 4 && (was?.waited ?? 0) <= 4) this.impatient++;
      if (next >= pose.along - 0.05 && room > 14 && !round) this.late.delete(key);
      else this.late.set(key, { at: next, speed: Math.max(0, most), waited, round, seen: this.frame });
      Object.assign(pose, placed(lane, next), { along: next });
      if (round) {
        const by = (r < 0 ? 1 : -1) * Math.max(0, wide + 1.4 - Math.abs(r)) * round * round * (3 - 2 * round);
        Object.assign(pose, { east: pose.east - s * by, north: pose.north + c * by, slips: true });
      }
      [ahead, aheadLate] = [next, true];
    }
  }
}

/** Steps people aside from a moving vehicle, towards whichever side they're already on. */
export function aside(p: { east: number; north: number }, you: Outline & { speed: number }): number {
  const [de, dn] = [p.east - you.east, p.north - you.north];
  const [s, c] = [Math.sin(you.facing), Math.cos(you.facing)];
  const way = you.speed < 0 ? -1 : 1;
  const [f, r] = [(de * s + dn * c) * way, de * c - dn * s];
  const space = you.wide + 0.75;
  const far = you.long + 4 + Math.abs(you.speed) * 0.9;
  if (Math.abs(r) >= space || f > far || f < -you.long - 1.5) return 0;
  const near = f > 0 ? Math.min(1, (far - f) / (far - you.long - 1)) : Math.min(1, (f + you.long + 1.5) / 1.5);
  return (r < 0 ? -1 : 1) * (space - Math.abs(r)) * near * near * (3 - 2 * near);
}
