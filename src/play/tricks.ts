/** What a skater can do. Everything is seen by someone riding left foot first. */
export interface Trick {
  name: string;
  key: string;
  points: number;
  /** Turns of the board about its length: below 0 it rolls towards your heels. */
  flip: number;
  /** Turns of the board on the flat: below 0 the tail goes behind you. */
  shove: number;
  /** Turns of you and the board together. */
  spin: number;
}
export const TRICKS = {
  ollie: { name: 'Ollie', key: 'Space', points: 50, flip: 0, shove: 0, spin: 0 },
  kickflip: { name: 'Kickflip', key: 'KeyK', points: 150, flip: -1, shove: 0, spin: 0 },
  heelflip: { name: 'Heelflip', key: 'KeyL', points: 150, flip: 1, shove: 0, spin: 0 },
  shove: { name: 'Pop shove-it', key: 'KeyO', points: 120, flip: 0, shove: -0.5, spin: 0 },
  tre: { name: '360 flip', key: 'KeyI', points: 300, flip: -1, shove: -1, spin: 0 },
  spin: { name: '360 spin', key: 'KeyU', points: 250, flip: 0, shove: 0, spin: 1 },
} satisfies Record<string, Trick>;
export type TrickId = keyof typeof TRICKS;

/** How fast you leave the ground, in metres per second, and what pulls you back. */
export const POP = 3.9;
export const PULL = 9.8;

const ease = (a: number, b: number, t: number) => {
  const k = Math.max(0, Math.min(1, (t - a) / (b - a)));
  return k * k * (3 - 2 * k);
};
/** Up and back down again between a and b. */
const bump = (a: number, b: number, t: number) => (t <= a || t >= b ? 0 : Math.sin(((t - a) / (b - a)) * Math.PI));

export interface Move {
  flip: number;
  shove: number;
  spin: number;
  /** The nose comes up as the tail hits the ground. */
  nose: number;
  /** How far the feet are above the deck, and how far the front one kicks out to the right. */
  clear: number;
  out: number;
  /** How far the knees are bent, and the arms lifted. */
  tuck: number;
  /** How far the middle of the board is above where it would roll. */
  lift: number;
}
export const still: Move = { flip: 0, shove: 0, spin: 0, nose: 0, clear: 0, out: 0, tuck: 0, lift: 0 };
/** Where everything is at `t`, from 0 as you leave the ground to 1 as you land. Angles are in radians. */
export function motion(id: TrickId, t: number): Move {
  const { flip, shove, spin }: Trick = TRICKS[id];
  const round = ease(0.12, 0.76, t) * Math.PI * 2;
  const loose = flip || shove ? bump(0.06, 0.86, t) : 0;
  return {
    flip: flip * round, shove: shove * round, spin: spin * ease(0.02, 0.96, t) * Math.PI * 2,
    nose: 0.55 * bump(-0.12, 0.36, t),
    clear: 0.24 * loose, out: Math.sign(flip) * 0.2 * bump(0.08, 0.5, t),
    tuck: bump(0, 1, t), lift: 0,
  };
}

/** Tricks landed one after another, without stopping for long, count for more. */
export class Combo {
  names: string[] = [];
  private sum = 0;
  private left = 0;
  get points() {
    return this.sum * this.names.length;
  }
  add(name: string, points: number) {
    // The same trick again is worth half.
    this.sum += this.names.includes(name) ? points / 2 : points;
    this.names.push(name);
    this.left = 2.2;
  }
  /** Loses the lot. */
  clear() {
    [this.names, this.sum] = [[], 0];
  }
  /** Returns the points once the run of tricks is over. */
  update(dt: number, busy: boolean): number {
    if (!this.names.length || busy || (this.left -= dt) > 0) return 0;
    const { points } = this;
    [this.names, this.sum] = [[], 0];
    return points;
  }
}
