import type { Pose } from './movers.ts';

/** Someone near enough to see how they walk. Two who share a key are out together. */
export interface Passer { pose: Pose; key: number }
export interface You { east: number; north: number; speed: number }
interface Party { key: number; members: Passer[]; east: number; north: number; angle: number; half: number; walking: boolean; held: boolean }

/** Metres someone can be moved off their line. */
const MOST = 1.1;
/** Metres between shoulders in passing. */
const GAP = 0.18;
const smooth = (t: number) => { const c = Math.max(0, Math.min(1, t)); return c * c * (3 - 2 * c); };

/**
 * People making room for each other and for you. Walks are worked out from the time alone,
 * so this only eases each person to one side of their line as someone comes near, and back again after.
 */
export class Manners {
  private off = new Map<number, number>();

  /** Moves everyone given to where they really walk. `open` says whether a spot is fit to walk on. */
  step(people: Passer[], you: You | null, dt: number, open: (east: number, north: number) => boolean) {
    const parties = new Map<number, Party>();
    for (const p of people) {
      const had = parties.get(p.key);
      if (had) had.members.push(p);
      else parties.set(p.key, { key: p.key, members: [p], east: 0, north: 0, angle: p.pose.angle, half: 0, walking: p.pose.along > 0, held: p.pose.up !== undefined });
    }
    const all = [...parties.values()];
    for (const a of all) {
      const n = a.members.length;
      for (const { pose } of a.members) [a.east, a.north] = [a.east + pose.east / n, a.north + pose.north / n];
      a.half = 0.27 + (n > 1 ? Math.hypot(a.members[0].pose.east - a.east, a.members[0].pose.north - a.north) : 0);
    }
    const next = new Map<number, number>();
    for (const a of all) {
      const was = this.off.get(a.key) ?? 0;
      let now = was;
      const [c, s] = [Math.cos(a.angle), Math.sin(a.angle)];
      if (a.walking) {
        // The furthest they need to go to the left, and to the right.
        let [left, right, hurry] = [0, 0, 0.9];
        const pass = (east: number, north: number, half: number, share: number, sight: number) => {
          const [de, dn] = [east - a.east, north - a.north];
          const [ahead, aside] = [de * c + dn * s, dn * c - de * s];
          const clear = a.half + half + GAP;
          if (ahead > sight || ahead < -1.5 || Math.abs(aside) >= clear) return;
          const near = ahead > 0 ? smooth((sight - ahead) / (sight - 1)) : smooth(ahead + 1.5);
          // Right down the middle, they keep right, unless they've already begun to go left.
          const goLeft = Math.abs(aside) < 0.25 && Math.abs(was) > 0.12 ? was > 0 : aside < -0.02;
          const by = (clear + (goLeft ? aside : -aside)) * share * near;
          if (goLeft) left = Math.max(left, by);
          else right = Math.max(right, by);
        };
        for (const b of all) {
          if (b === a) continue;
          // Whoever's standing still has already moved over as far as they're going to.
          const o = b.walking ? 0 : this.off.get(b.key) ?? 0;
          pass(b.east - Math.sin(b.angle) * o, b.north + Math.cos(b.angle) * o, b.half, b.walking ? 0.5 : 1, 3.6);
        }
        if (you) {
          const before = left + right;
          pass(you.east, you.north, 0.32, 1, 3.6 + Math.min(5, Math.abs(you.speed)) * 0.8);
          if (left + right !== before) hurry = 1.7;
        }
        const limit = a.held ? 0.45 : MOST;
        const fits = (by: number) => a.held || open(a.east - s * (by + Math.sign(by) * a.half), a.north + c * (by + Math.sign(by) * a.half));
        let want = Math.max(-limit, Math.min(limit, left - right));
        if (Math.abs(want) > 0.05 && !fits(want)) want = fits(-want) ? -want : fits(want / 2) ? want / 2 : 0;
        now += Math.max(-hurry * dt, Math.min(hurry * dt, (want - was) * Math.min(1, dt * 5)));
      }
      if (now) next.set(a.key, now);
      const drift = dt > 0 ? (now - was) / dt : 0;
      for (const m of a.members) m.pose = { ...m.pose, east: m.pose.east - s * now, north: m.pose.north + c * now, angle: m.pose.angle + Math.atan2(drift, 1.3) * 0.7 };
    }
    this.off = next;
  }
}
