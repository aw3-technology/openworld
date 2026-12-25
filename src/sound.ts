import type { Features, Point } from './geo/types.ts';
import type { PlaceScene } from './scene/place.ts';
import type { Walker } from './scene/walker.ts';
import type { Weather } from './sim/weather.ts';

const clamp = (v: number, a = 0, b = 1) => Math.min(b, Math.max(a, v));

/** Everything you hear, made on the spot from noise and simple tones. No recordings. */
export class Sound {
  private world: PlaceScene;
  private walker: Walker;
  private ctx: AudioContext | null = null;
  /** The street, which gets muffled indoors, and sounds right beside you. */
  private street!: GainNode;
  private close!: GainNode;
  private muffle!: BiquadFilterNode;
  private white!: AudioBuffer;
  private brown!: AudioBuffer;
  private beds!: Record<'wind' | 'rain' | 'sea' | 'cars' | 'roll' | 'room', { gain: GainNode; filter: BiquadFilterNode }>;
  private engine!: { a: OscillatorNode; b: OscillatorNode; filter: BiquadFilterNode; gain: GainNode; chop: OscillatorNode; depth: GainNode };
  private pier: Point | null;
  private wanted: boolean;
  private last: Point = [0, 0];
  private stepped = 0;
  private near = 0;
  private due = { check: 0, bell: 0, gull: 2, horn: 6, lion: 1, bird: 3 };
  private flashed = false;
  private squeal = 0;

  constructor(world: PlaceScene, walker: Walker, features: Features, on: boolean) {
    this.world = world;
    this.walker = walker;
    this.wanted = on;
    this.pier = features.buildings.find((b) => /pier 39/i.test(b.name ?? ''))?.rings[0][0] ?? null;
    // Browsers only allow sound after you've pressed something.
    const wake = () => this.wanted && walker.active && this.start();
    addEventListener('pointerdown', wake);
    addEventListener('keydown', wake);
    document.addEventListener('visibilitychange', () => (document.hidden ? this.ctx?.suspend() : wake()));
  }
  /** Ends it for good. The next district makes its own. */
  end() {
    this.wanted = false;
    void this.ctx?.close();
    this.ctx = null;
  }
  set on(on: boolean) {
    this.wanted = on;
    if (on) this.start();
    else void this.ctx?.suspend();
  }
  private start() {
    if (this.ctx) return void this.ctx.resume();
    const c = (this.ctx = new AudioContext());
    const long = c.sampleRate * 6;
    this.white = c.createBuffer(1, long, c.sampleRate);
    this.brown = c.createBuffer(1, long, c.sampleRate);
    const [w, b] = [this.white.getChannelData(0), this.brown.getChannelData(0)];
    let sum = 0;
    for (let i = 0; i < long; i++) {
      w[i] = Math.random() * 2 - 1;
      sum = (sum + w[i] * 0.02) / 1.02;
      b[i] = sum * 3.5;
    }
    // Fade the end into the beginning, so the loop has no click.
    for (const d of [w, b]) for (let i = 0; i < 4000; i++) d[long - 4000 + i] = d[long - 4000 + i] * (1 - i / 4000) + d[i] * (i / 4000);
    const out = c.createDynamicsCompressor();
    out.connect(c.destination);
    this.muffle = new BiquadFilterNode(c, { type: 'lowpass', frequency: 18000 });
    this.street = new GainNode(c, { gain: 0.8 });
    this.close = new GainNode(c, { gain: 0.8 });
    this.street.connect(this.muffle).connect(out);
    this.close.connect(out);
    const bed = (noise: AudioBuffer, type: BiquadFilterType, frequency: number, Q: number, to: GainNode) => {
      const s = new AudioBufferSourceNode(c, { buffer: noise, loop: true });
      const filter = new BiquadFilterNode(c, { type, frequency, Q });
      const gain = new GainNode(c, { gain: 0 });
      s.connect(filter).connect(gain).connect(to);
      s.start(0, Math.random() * 5);
      return { gain, filter };
    };
    this.beds = {
      wind: bed(this.brown, 'bandpass', 420, 0.6, this.street), rain: bed(this.white, 'highpass', 2600, 0.3, this.street),
      sea: bed(this.brown, 'lowpass', 700, 0.4, this.street), cars: bed(this.brown, 'lowpass', 260, 0.3, this.street),
      roll: bed(this.white, 'bandpass', 900, 0.7, this.close), room: bed(this.brown, 'lowpass', 180, 0.3, this.close),
    };
    const [a, b2, chop] = [new OscillatorNode(c, { type: 'sawtooth', frequency: 60 }), new OscillatorNode(c, { type: 'square', frequency: 30 }), new OscillatorNode(c, { type: 'sine', frequency: 11 })];
    const filter = new BiquadFilterNode(c, { type: 'lowpass', frequency: 300 });
    const gain = new GainNode(c, { gain: 0 });
    const shape = new GainNode(c, { gain: 1 });
    const depth = new GainNode(c, { gain: 0 });
    a.connect(filter);
    b2.connect(filter);
    filter.connect(shape).connect(gain).connect(this.close);
    chop.connect(depth).connect(shape.gain);
    for (const o of [a, b2, chop]) o.start();
    this.engine = { a, b: b2, filter, gain, chop, depth };
  }

  private ease(p: AudioParam, to: number, t = 0.35) {
    p.setTargetAtTime(to, this.ctx!.currentTime, t);
  }
  /** A short burst of noise. */
  private puff(noise: AudioBuffer, type: BiquadFilterType, frequency: number, loud: number, long: number, to = this.street, Q = 0.7, wait = 0) {
    const c = this.ctx!;
    const at = c.currentTime + wait;
    const s = new AudioBufferSourceNode(c, { buffer: noise });
    const g = new GainNode(c, { gain: 0 });
    g.gain.setValueAtTime(0, at);
    g.gain.linearRampToValueAtTime(loud, at + Math.min(0.02, long / 5));
    g.gain.exponentialRampToValueAtTime(0.0001, at + long);
    s.connect(new BiquadFilterNode(c, { type, frequency, Q })).connect(g).connect(to);
    s.start(at, Math.random() * 4, long + 0.1);
  }
  /** One tone that can slide between pitches: seconds in, then hertz. */
  private tone(type: OscillatorType, pitch: [number, number][], loud: number, long: number, { wait = 0, soft = 0.01, cut = 20000, pan = 0, ring = false } = {}) {
    const c = this.ctx!;
    const at = c.currentTime + wait;
    const o = new OscillatorNode(c, { type, frequency: pitch[0][1] });
    for (const [t, f] of pitch) o.frequency.linearRampToValueAtTime(f, at + t);
    const g = new GainNode(c, { gain: 0 });
    g.gain.setValueAtTime(0, at);
    g.gain.linearRampToValueAtTime(loud, at + soft);
    if (ring) g.gain.exponentialRampToValueAtTime(0.0001, at + long);
    else {
      g.gain.setValueAtTime(loud, at + Math.max(soft, long - 0.12));
      g.gain.linearRampToValueAtTime(0, at + long);
    }
    o.connect(new BiquadFilterNode(c, { type: 'lowpass', frequency: cut })).connect(g).connect(new StereoPannerNode(c, { pan: clamp(pan, -1, 1) })).connect(this.street);
    o.start(at);
    o.stop(at + long + 0.05);
  }
  /** How far left or right something is from where you're looking. */
  private pan(e: number, n: number) {
    return Math.sin(Math.atan2(e - this.walker.east, n - this.walker.north) - this.walker.look) * 0.8;
  }

  private bell(loud: number, pan: number) {
    // Two quick rings and a third, the way a gripman does it.
    for (const wait of [0, 0.22, 0.6]) for (const [f, l] of [[830, 1], [1390, 0.5], [2210, 0.35], [3120, 0.15]]) this.tone('sine', [[0, f]], loud * l * 0.1, 1.5, { wait, soft: 0.003, pan, ring: true });
  }
  private gull(loud: number) {
    const pan = Math.random() * 1.6 - 0.8;
    const base = 900 + Math.random() * 350;
    for (let i = 0, n = 2 + Math.floor(Math.random() * 4); i < n; i++) this.tone('sawtooth', [[0, base], [0.09, base * 1.5], [0.32, base * 0.85]], loud * 0.035, 0.34, { wait: i * 0.4, soft: 0.04, cut: 2800, pan });
  }
  private bird() {
    const pan = Math.random() * 1.6 - 0.8;
    const base = 2600 + Math.random() * 1800;
    for (let i = 0, n = 2 + Math.floor(Math.random() * 5); i < n; i++) this.tone('sine', [[0, base], [0.05, base * (1.1 + Math.random() * 0.25)], [0.1, base * 0.95]], 0.016, 0.11, { wait: i * 0.15, soft: 0.02, pan });
  }
  private foghorn() {
    for (const [f, wait] of [[98, 0], [73, 2.3]]) for (const m of [1, 1.005, 2]) this.tone('sawtooth', [[0, f * m]], 0.06 / m, 2, { wait, soft: 0.25, cut: 330, pan: -0.3 });
  }
  private lion(loud: number, pan: number) {
    const base = 210 + Math.random() * 90;
    for (let i = 0, n = 3 + Math.floor(Math.random() * 5); i < n; i++) this.tone('sawtooth', [[0, base * 0.9], [0.06, base * 1.2], [0.2, base * 0.8]], loud * 0.09, 0.22, { wait: i * 0.29, soft: 0.03, cut: 900, pan });
  }
  private thunder() {
    const wait = 0.5 + Math.random() * 2.5;
    this.puff(this.brown, 'lowpass', 240, 1.1, 3.6, this.street, 0.5, wait);
    this.puff(this.brown, 'lowpass', 90, 1.2, 5.5, this.street, 0.5, wait + 0.35);
  }

  /** Whatever you're on, telling people you're there. */
  /** The tail of a skateboard hitting the ground, or all four wheels coming down. */
  board(down: boolean) {
    if (!this.ctx || this.ctx.state !== 'running') return;
    this.tone('square', [[0, down ? 150 : 310], [0.05, down ? 70 : 120]], down ? 0.12 : 0.09, 0.09, { cut: 1400 });
    if (down) this.tone('square', [[0, 190], [0.04, 80]], 0.08, 0.07, { cut: 1100, wait: 0.035 });
  }
  honk() {
    const { model } = this.walker;
    if (!this.ctx || this.ctx.state !== 'running' || !model) return;
    if (model.group === 'boat') this.tone('sawtooth', [[0, 148], [1.4, 146]], 0.16, 1.5, { soft: 0.08, cut: 700 });
    else if (model.group === 'bike' || model.group === 'board') for (const wait of [0, 0.16]) this.tone('sine', [[0, 2350], [0.5, 2330]], 0.07, 0.55, { wait });
    else if (!model.flight) for (const pitch of [415, 522]) this.tone('square', [[0, pitch], [0.4, pitch]], 0.045, 0.42, { cut: 1900 });
  }

  update(dt: number, weather: Weather | null, hour: number) {
    const c = this.ctx;
    if (!c || c.state !== 'running') return;
    const { world, walker } = this;
    const inside = !!walker.inside;
    const height = clamp(walker.up / 160);
    const wind = weather?.wind ?? 10;
    const { model } = walker;
    const quick = Math.abs(walker.speed);
    const day = hour > 6 && hour < 19.5;

    if ((this.due.check -= dt) < 0) {
      this.due.check = 0.6;
      // How close the water is, looking all round.
      this.near = 0;
      for (const [r, v] of [[8, 1], [35, 0.6], [80, 0.28]]) for (let a = 0; a < 6; a++) if (world.afloat(walker.east + Math.cos(a) * r, walker.north + Math.sin(a) * r)) this.near = Math.max(this.near, v);
      this.ease(this.muffle.frequency, inside ? 420 : 18000, 0.15);
      this.ease(this.street.gain, inside ? 0.35 : 0.8, 0.15);
      this.ease(this.beds.wind.gain.gain, 0.05 + clamp(wind / 60) * 0.55 + height * 0.35 + clamp(quick / 40) * 0.35);
      this.ease(this.beds.wind.filter.frequency, 300 + wind * 6 + quick * 9);
      this.ease(this.beds.rain.gain.gain, clamp((weather?.rain ?? 0) / 2.5) * 0.11 + ((weather?.rain ?? 0) > 0 ? 0.025 : 0));
      this.ease(this.beds.cars.gain.gain, (0.1 + clamp(world.traffic / 14) * 0.5) * (1 - height * 0.8));
      this.ease(this.beds.room.gain.gain, inside ? 0.12 : 0);
    }
    // Waves come and go every few seconds.
    const t = c.currentTime;
    this.ease(this.beds.sea.gain.gain, this.near * (0.16 + clamp(wind / 50) * 0.2) * (0.6 + 0.4 * Math.sin(t * 0.7) * Math.sin(t * 0.23 + 1)) * (1 - height * 0.7), 0.2);

    // What you're driving, riding or flying.
    const e = this.engine;
    const jet = !!model?.flight && !!model.wheels;
    const wheels = model?.group === 'bike' || model?.group === 'board';
    this.ease(this.beds.roll.gain.gain, model && !model.flight && model.group !== 'boat' ? clamp(quick / 14) * (wheels ? 0.05 : 0.035) : jet ? 0.1 + walker.burn * (model.burners ? 0.4 : 0.12) : 0, 0.1);
    this.ease(this.beds.roll.filter.frequency, jet ? 320 + walker.burn * 700 : 900, 0.1);
    const quiet = !model || wheels || model.id === 'sailboat' || model.id === 'kayak';
    this.ease(e.gain.gain, quiet ? 0 : model.flight ? 0.09 : 0.035 + clamp(quick / 30) * 0.045, 0.12);
    if (!quiet) {
      const small = model.size[0] < 0.6;
      const pitch = model.flight ? (small ? 210 : jet ? 150 : 72 + quick * 0.4) : 38 + ((quick * 7) % 55) + quick * 1.2 + (model.group === 'motorcycle' ? 38 : 0);
      this.ease(e.a.frequency, pitch, 0.08);
      this.ease(e.b.frequency, pitch * (small ? 1.02 : 0.5), 0.08);
      this.ease(e.filter.frequency, 230 + quick * 22 + (small ? 900 : 0), 0.1);
      this.ease(e.depth.gain, model.flight && !model.flight.slowest && !small ? 0.75 : 0.12);
    }

    // Someone you're holding up.
    if (world.queue.impatient) {
      world.queue.impatient = 0;
      const low = 340 + Math.random() * 120;
      for (const wait of [0, 0.3]) for (const pitch of [low, low * 1.26]) this.tone('square', [[0, pitch], [0.2, pitch]], 0.03, wait ? 0.5 : 0.18, { cut: 1500, wait });
    }

    // Landing, hitting something, and tyres that have let go.
    const thud = walker.thump();
    if (thud > 1.2) {
      const hard = clamp(thud / 9);
      this.puff(this.brown, 'lowpass', 160 + hard * 120, 0.25 + hard * 0.75, 0.22 + hard * 0.2, this.close);
      this.puff(this.white, 'bandpass', 900, hard * 0.16, 0.16, this.close, 0.9, 0.03);
    }
    if ((this.squeal -= dt) < 0 && walker.skid > 2.2 && !wheels) {
      this.squeal = 0.09;
      this.puff(this.white, 'bandpass', 1050 + Math.random() * 260, clamp((walker.skid - 1.5) / 9) * 0.2, 0.2, this.close, 9);
    }

    // Footsteps, by what's underfoot.
    if (walker.travel === 'walk' && !walker.ride) {
      const moved = Math.hypot(walker.east - this.last[0], walker.north - this.last[1]);
      if (moved < 3) this.stepped += moved;
      if (this.stepped > (moved / Math.max(dt, 0.001) > 4.5 ? 1.25 : 0.78)) {
        this.stepped = 0;
        const soft = !inside && !world.pavement(walker.east, walker.north) && world.soft(walker.east, walker.north);
        const wet = (weather?.rain ?? 0) > 0 && !inside;
        this.puff(this.white, 'bandpass', (soft ? 650 : inside ? 380 : 1100) * (0.9 + Math.random() * 0.2), soft ? 0.05 : 0.09, soft ? 0.13 : 0.075, this.close, soft ? 0.5 : 1.4);
        if (wet) this.puff(this.white, 'highpass', 3000, 0.03, 0.12, this.close);
      }
    }
    this.last = [walker.east, walker.north];

    // Things that happen now and then.
    for (const k of ['bell', 'gull', 'horn', 'lion', 'bird'] as const) this.due[k] -= dt;
    if (this.due.bell < 0) {
      this.due.bell = 1.5;
      const car = world.transit?.nearest(walker.east, walker.north, 90, (l) => l.route.kind === 'cable' || l.route.kind === 'streetcar');
      const at = car && world.transit!.seat(car);
      if (at) {
        const [ce, cn] = [at.position.x, -at.position.z];
        this.bell(clamp(1.1 - Math.hypot(ce - walker.east, cn - walker.north) / 100) * 0.8, this.pan(ce, cn));
        this.due.bell = 9 + Math.random() * 14;
      }
    }
    if (this.due.gull < 0) {
      this.due.gull = 4 + Math.random() * 11;
      if (this.near && day) this.gull(0.4 + this.near);
    }
    if (this.due.bird < 0) {
      this.due.bird = 3 + Math.random() * 7;
      if (day && !inside && !height && world.soft(walker.east, walker.north)) this.bird();
    }
    if (this.due.horn < 0) {
      this.due.horn = 28;
      if ((weather?.visibility ?? 3e4) < 16_000 || /fog/.test(weather?.summary ?? '')) this.foghorn();
    }
    if (this.due.lion < 0 && this.pier) {
      this.due.lion = 1.2 + Math.random() * 3;
      const far = Math.hypot(this.pier[0] - walker.east, this.pier[1] - walker.north);
      if (far < 260) this.lion(clamp(1.15 - far / 260), this.pan(...this.pier));
    }
    const flash = world.lightning > 0.45;
    if (flash && !this.flashed) this.thunder();
    this.flashed = flash;
  }
}
