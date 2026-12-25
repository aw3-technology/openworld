import type { Point } from '../geo/types.ts';

export type Way = 'walk' | 'bike' | 'drive' | 'sail' | 'fly' | 'ride';
/** Go somewhere, perhaps in a certain way or before time runs out. */
export interface GoStep {
  do: 'go';
  text: string;
  at: Point;
  by?: Way;
  /** Seconds allowed. */
  within?: number;
  /** Someone is waiting there. */
  who?: boolean;
  /** Seconds to stay there before the step is done. */
  stay?: number;
  /** Something's on fire there, and staying puts it out. */
  fire?: boolean;
}
/** Decide something. Every answer moves the story on, and each gets its own reply. */
export interface ChooseStep {
  do: 'choose';
  text: string;
  options: { label: string; reply: string }[];
}
/** Do something on a skateboard: land a certain trick, or score enough in one run of them. */
export interface SkateStep {
  do: 'skate';
  text: string;
  /** Any one of these will do. */
  land?: string[];
  points?: number;
}
export type Step = GoStep | ChooseStep | SkateStep;
export interface Mission {
  v: 1;
  place: string;
  title: string;
  by?: string;
  /** Shown when it's finished. */
  done?: string;
  /** Which car to use, for jobs that come with one. */
  car?: 'taxi' | 'police' | 'fire' | 'ambulance' | 'pickup' | 'speedboat' | 'helicopter' | 'skateboard';
  steps: Step[];
}

export const REACH: Record<Way | 'any', number> = { walk: 7, bike: 9, drive: 13, sail: 26, fly: 30, ride: 45, any: 10 };
const WAYS: Way[] = ['walk', 'bike', 'drive', 'sail', 'fly', 'ride'];
const LIMIT = { steps: 40, text: 240, title: 80, options: 4 };

/** Reads a mission somebody made. Anything out of place makes it null, since links come from anywhere. */
export function readMission(raw: unknown): Mission | null {
  const text = (v: unknown, most: number) => typeof v === 'string' && v.trim().length > 0 && v.length <= most;
  const m = raw as Mission;
  if (typeof m !== 'object' || !m || m.v !== 1 || !text(m.title, LIMIT.title) || !text(m.place, 80)) return null;
  if (!Array.isArray(m.steps) || !m.steps.length || m.steps.length > LIMIT.steps) return null;
  if ((m.by !== undefined && !text(m.by, 60)) || (m.done !== undefined && !text(m.done, LIMIT.text))) return null;
  const steps: Step[] = [];
  for (const s of m.steps) {
    if (!s || !text(s.text, LIMIT.text)) return null;
    if (s.do === 'go') {
      if (!Array.isArray(s.at) || s.at.length !== 2 || !s.at.every((n) => Number.isFinite(n) && Math.abs(n) < 5000)) return null;
      if (s.by !== undefined && !WAYS.includes(s.by)) return null;
      if (s.within !== undefined && !(s.within >= 5 && s.within <= 7200)) return null;
      if (s.stay !== undefined && !(s.stay >= 1 && s.stay <= 600)) return null;
      steps.push({ do: 'go', text: s.text, at: [s.at[0], s.at[1]], ...(s.by && { by: s.by }), ...(s.within && { within: s.within }), ...(s.who === true && { who: true }), ...(s.stay && { stay: s.stay }), ...(s.fire === true && { fire: true }) });
    } else if (s.do === 'choose') {
      if (!Array.isArray(s.options) || s.options.length < 2 || s.options.length > LIMIT.options) return null;
      if (!s.options.every((o) => text(o?.label, 80) && text(o?.reply, LIMIT.text))) return null;
      steps.push({ do: 'choose', text: s.text, options: s.options.map(({ label, reply }) => ({ label, reply })) });
    } else if (s.do === 'skate') {
      if (s.land !== undefined && !(Array.isArray(s.land) && s.land.length > 0 && s.land.length <= 12 && s.land.every((n) => text(n, 40)))) return null;
      if (s.points !== undefined && !(s.points >= 50 && s.points <= 100_000)) return null;
      if (!s.land === !s.points) return null;
      steps.push({ do: 'skate', text: s.text, ...(s.land && { land: [...s.land] }), ...(s.points && { points: s.points }) });
    } else return null;
  }
  return { v: 1, place: m.place, title: m.title, ...(m.by && { by: m.by }), ...(m.done && { done: m.done }), steps };
}

/** Packs a mission into a link, so sharing one needs no account and no server. */
export function toLink(m: Mission): string {
  const bytes = new TextEncoder().encode(JSON.stringify(m));
  return btoa(String.fromCharCode(...bytes)).replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/, '');
}
export function fromLink(s: string): Mission | null {
  try {
    if (s.length > 30_000) return null;
    const bytes = Uint8Array.from(atob(s.replaceAll('-', '+').replaceAll('_', '/')), (c) => c.charCodeAt(0));
    return readMission(JSON.parse(new TextDecoder().decode(bytes)));
  } catch {
    return null;
  }
}

/** What the player is doing this instant. */
export interface Player {
  at: Point;
  way: Way;
  /** Metres per second. */
  speed: number;
}
export type Progress = 'playing' | 'failed' | 'finished';

/** Plays a mission from start to finish. It knows nothing about drawing. */
export class Run {
  mission: Mission;
  index = 0;
  state: Progress = 'playing';
  /** Seconds left on this step, or null when there's no hurry. */
  left: number | null = null;
  seconds = 0;
  /** Seconds spent where this step wants you. */
  stayed = 0;

  constructor(mission: Mission) {
    this.mission = mission;
    this.enter();
  }
  get step(): Step {
    return this.mission.steps[Math.min(this.index, this.mission.steps.length - 1)];
  }
  private enter() {
    this.stayed = 0;
    this.left = this.step.do === 'go' ? (this.step.within ?? null) : null;
  }
  private advance() {
    this.index++;
    if (this.index >= this.mission.steps.length) this.state = 'finished';
    else this.enter();
  }
  /** True when this moved the mission on. */
  update(p: Player, dt: number): boolean {
    if (this.state !== 'playing') return false;
    this.seconds += dt;
    const s = this.step;
    if (s.do !== 'go') return false;
    const far = Math.hypot(p.at[0] - s.at[0], p.at[1] - s.at[1]);
    const right = !s.by || s.by === p.way;
    // Whoever is waiting for you needs you to stop.
    if (right && far < REACH[s.by ?? 'any'] && (!s.who || p.way !== 'drive' || Math.abs(p.speed) < 2)) {
      if (s.stay && (this.stayed += dt) < s.stay) return false;
      this.advance();
      return true;
    }
    if (this.left !== null && (this.left -= dt) <= 0) {
      this.left = 0;
      this.state = 'failed';
      return true;
    }
    return false;
  }
  /** Tells it about a trick you've landed, or the points from a run that's over. True when that moves the mission on. */
  skated(what: string | number): boolean {
    const s = this.step;
    if (this.state !== 'playing' || s.do !== 'skate') return false;
    if (typeof what === 'string' ? !s.land?.includes(what) : !s.points || what < s.points) return false;
    this.advance();
    return true;
  }
  choose(k: number): string | null {
    const s = this.step;
    if (this.state !== 'playing' || s.do !== 'choose' || !s.options[k]) return null;
    this.advance();
    return s.options[k].reply;
  }
}
