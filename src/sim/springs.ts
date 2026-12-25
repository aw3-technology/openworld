/**
 * What holds a vehicle up. Four springs push on a body that has weight, so it squats when it pulls
 * away, dives when it brakes, leans out of corners, leaves the ground over a crest and lands with a bump.
 */
export interface Body {
  /** Half the distance between the axles, and between the wheels, in metres. */
  long: number;
  wide: number;
  /** How stiffly it's sprung: bounces a second. */
  bounce: number;
}
/** Front left, front right, back left, back right. */
export type Corners = [number, number, number, number];
const FRONT = [1, 1, -1, -1];
const RIGHT = [-1, 1, -1, 1];
const G = 9.81;
const STEP = 1 / 240;

export class Springs {
  /** Height of the body's own ground line, how fast it's rising, and its tilt: nose up and right side down are positive. */
  y = 0;
  rise = 0;
  pitch = 0;
  roll = 0;
  private pitching = 0;
  private rolling = 0;
  private was: Corners | null = null;
  /** How far each wheel is above where the body would have it. */
  travel: Corners = [0, 0, 0, 0];
  /** Seconds since any wheel last touched the ground. */
  air = 0;
  /** How hard the last landing was, in metres per second. Cleared by whoever reads it. */
  thud = 0;

  /** Sets it down at rest. */
  rest(ground: Corners, { long, wide }: Body) {
    const [a, b, c, d] = ground;
    this.y = (a + b + c + d) / 4;
    this.pitch = Math.atan((a + b - c - d) / (4 * long));
    this.roll = Math.atan((a + c - b - d) / (4 * wide));
    this.rise = this.pitching = this.rolling = this.air = this.thud = 0;
    this.was = [...ground];
  }

  /** `along` is how hard it's speeding up, and `across` how hard it's turning right, in metres per second squared. */
  update(ground: Corners, body: Body, along: number, across: number, dt: number) {
    if (!this.was || ground.some((h, i) => Math.abs(h - this.was![i]) > 6)) return this.rest(ground, body);
    const { long, wide, bounce } = body;
    const stiff = (bounce * Math.PI * 2) ** 2 / 4;
    const damp = (0.5 * bounce * Math.PI * 4) / 4;
    const steps = Math.max(1, Math.ceil(dt / STEP));
    const h = dt / steps;
    const speeds = ground.map((g, i) => (g - this.was![i]) / dt);
    for (let s = 1; s <= steps; s++) {
      let [push, tip, lean, touching] = [0, 0, 0, 0];
      for (let i = 0; i < 4; i++) {
        const under = this.was[i] + ((ground[i] - this.was[i]) * s) / steps;
        const corner = this.y + FRONT[i] * long * Math.sin(this.pitch) - RIGHT[i] * wide * Math.sin(this.roll);
        const moving = this.rise + FRONT[i] * long * this.pitching - RIGHT[i] * wide * this.rolling;
        const squeeze = under - corner;
        this.travel[i] = squeeze;
        let force = G / 4 + squeeze * stiff + (speeds[i] - moving) * damp;
        // The last of the travel is much stiffer, which is what you feel when it bottoms out.
        if (squeeze > 0.12) force += (squeeze - 0.12) * stiff * 7;
        if (squeeze * stiff + G / 4 <= 0 || force <= 0) continue;
        force = Math.min(force, 45);
        touching++;
        push += force;
        tip += FRONT[i] * force;
        lean -= RIGHT[i] * force;
      }
      if (touching) {
        if (this.air > 0.12) this.thud = Math.max(this.thud, (speeds[0] + speeds[1] + speeds[2] + speeds[3]) / 4 - this.rise);
        this.air = 0;
      } else this.air += h;
      const held = touching / 4;
      const turnover = 0.85 * long * long;
      const rollover = 1.05 * wide * wide;
      const set = (bounce * Math.PI * 2) ** 2 / 0.85;
      this.rise += (push - G) * h;
      this.pitching += ((tip * long) / turnover + held * along * 0.0045 * set - (touching ? 0 : 0.22)) * h;
      this.rolling += ((lean * wide) / rollover - held * across * 0.0042 * set) * h;
      this.pitching *= 1 - 0.35 * h;
      this.rolling *= 1 - (touching ? 1.5 : 2.5) * h;
      this.y += this.rise * h;
      this.pitch = Math.max(-0.9, Math.min(0.9, this.pitch + this.pitching * h));
      this.roll = Math.max(-0.7, Math.min(0.7, this.roll + this.rolling * h));
    }
    this.was = [...ground];
    // Never through the road, however hard it lands.
    const low = Math.max(...ground.map((g, i) => g - 0.2 - (this.y + FRONT[i] * long * Math.sin(this.pitch) - RIGHT[i] * wide * Math.sin(this.roll))));
    if (low > 0) {
      this.y += low;
      this.rise = Math.max(this.rise, (speeds[0] + speeds[1] + speeds[2] + speeds[3]) / 4);
    }
  }
}
