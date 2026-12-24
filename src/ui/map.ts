import type { Details, Features, Place, Point } from '../geo/types.ts';

/** Draws a place from above, from the same data the 3D city is built from. */
export class Chart {
  private layers: { path: Path2D; fill?: string; stroke?: string; width?: number }[] = [];
  private place: Place;

  constructor(place: Place, f: Features, details: Details | null) {
    this.place = place;
    const shape = (rings: Point[][], into = new Path2D()) => {
      for (const r of rings) {
        r.forEach(([e, n], i) => (i ? into.lineTo(e, -n) : into.moveTo(e, -n)));
        into.closePath();
      }
      return into;
    };
    this.layers.push({ path: shape(f.land), fill: '#eef0ee' });
    for (const [kind, fill] of [['plaza', '#e2dfd6'], ['green', '#b9d8a4'], ['water', '#8fbfe6']] as const) {
      const path = new Path2D();
      for (const a of f.areas) if (a.kind === kind) shape([a.ring], path);
      this.layers.push({ path, fill });
    }
    const buildings = new Path2D();
    for (const b of f.buildings) shape([b.rings[0]], buildings);
    this.layers.push({ path: buildings, fill: '#d3d6d8' });
    const line = (points: ArrayLike<number>[], into: Path2D) => points.forEach((p, i) => (i ? into.lineTo(p[0], -p[1]) : into.moveTo(p[0], -p[1])));
    for (const [kind, stroke] of [['path', '#e8e2d2'], ['street', '#ffffff'], ['major', '#ffe39a']] as const) {
      const byWidth = new Map<number, Path2D>();
      for (const r of f.roads) {
        if (r.kind !== kind) continue;
        const w = Math.max(3, Math.round(r.width));
        if (!byWidth.has(w)) byWidth.set(w, new Path2D());
        line(r.points, byWidth.get(w)!);
      }
      for (const [width, path] of byWidth) this.layers.push({ path, stroke, width });
    }
    const bridges = new Path2D();
    for (const b of f.bridges ?? []) line(b.points, bridges);
    this.layers.push({ path: bridges, stroke: '#ffe39a', width: 16 });
    const tracks = new Path2D();
    for (const r of details?.routes ?? []) if (r.kind === 'cable') line(r.points, tracks);
    this.layers.push({ path: tracks, stroke: '#b3372f', width: 2.5 });
  }

  /** Draws the map with `middle` at the centre of the canvas. `scale` is pixels per metre. */
  draw(c: CanvasRenderingContext2D, middle: Point, scale: number, turn = 0) {
    const { width, height } = c.canvas;
    c.setTransform(1, 0, 0, 1, 0, 0);
    c.fillStyle = '#dfe7ee';
    c.fillRect(0, 0, width, height);
    this.frame(c, middle, scale, turn);
    c.lineCap = c.lineJoin = 'round';
    c.fillStyle = '#9cc6ea';
    c.beginPath();
    c.arc(0, 0, this.place.radius, 0, Math.PI * 2);
    c.fill();
    for (const l of this.layers) {
      if (l.fill) {
        c.fillStyle = l.fill;
        c.fill(l.path);
      } else {
        c.strokeStyle = l.stroke!;
        c.lineWidth = l.width!;
        c.stroke(l.path);
      }
    }
  }
  frame(c: CanvasRenderingContext2D, middle: Point, scale: number, turn = 0) {
    c.setTransform(1, 0, 0, 1, c.canvas.width / 2, c.canvas.height / 2);
    c.rotate(turn);
    c.scale(scale, scale);
    c.translate(-middle[0], middle[1]);
  }
}

export interface Marks {
  here: Point;
  /** Radians clockwise from north. */
  look: number;
  target: Point | null;
  route: Point[];
  pins?: Point[];
}

/** Draws you, your route and your target. `u` is one screen pixel in metres. */
export function drawMarks(c: CanvasRenderingContext2D, m: Marks, u: number) {
  if (m.route.length > 1) {
    c.lineCap = c.lineJoin = 'round';
    c.beginPath();
    m.route.forEach(([e, n], i) => (i ? c.lineTo(e, -n) : c.moveTo(e, -n)));
    c.strokeStyle = '#1a1a1a';
    c.lineWidth = 7 * u;
    c.stroke();
    c.strokeStyle = '#ffb81c';
    c.lineWidth = 4 * u;
    c.stroke();
  }
  const dot = ([e, n]: Point, r: number, fill: string) => {
    c.beginPath();
    c.arc(e, -n, r * u, 0, Math.PI * 2);
    c.fillStyle = fill;
    c.fill();
    c.strokeStyle = '#1a1a1a';
    c.lineWidth = 2 * u;
    c.stroke();
  };
  for (const p of m.pins ?? []) dot(p, 6, '#fff');
  if (m.target) dot(m.target, 8, '#ffc42e');
  c.save();
  c.translate(m.here[0], -m.here[1]);
  c.rotate(m.look);
  c.beginPath();
  for (const [x, y] of [[0, -11], [8, 9], [0, 4], [-8, 9]]) c.lineTo(x * u, y * u);
  c.closePath();
  c.fillStyle = '#2f6db8';
  c.fill();
  c.strokeStyle = '#fff';
  c.lineWidth = 2.5 * u;
  c.stroke();
  c.restore();
}

/** The small round map. The city under it is redrawn only after you've gone some way. */
export class Minimap {
  private chart: Chart;
  private c: CanvasRenderingContext2D;
  private sheet = document.createElement('canvas');
  private at: Point | null = null;
  private readonly span = 900;
  private readonly detail = 1.6;

  constructor(chart: Chart, canvas: HTMLCanvasElement) {
    this.chart = chart;
    canvas.width = canvas.height = 340;
    this.c = canvas.getContext('2d')!;
    this.sheet.width = this.sheet.height = this.span * this.detail;
  }
  /** Turns with you, so ahead is always up. */
  draw(m: Marks, metres: number) {
    if (!this.at || Math.hypot(m.here[0] - this.at[0], m.here[1] - this.at[1]) > this.span / 2 - metres * 1.45) {
      this.at = [...m.here];
      this.chart.draw(this.sheet.getContext('2d')!, this.at, this.detail);
    }
    const { c } = this;
    const scale = c.canvas.width / 2 / metres;
    this.chart.frame(c, m.here, scale, -m.look);
    c.drawImage(this.sheet, this.at[0] - this.span / 2, -this.at[1] - this.span / 2, this.span, this.span);
    drawMarks(c, { ...m, target: null }, 1.9 / scale);
    if (!m.target) return;
    // A target off the edge waits on the rim.
    const [de, dn] = [m.target[0] - m.here[0], m.target[1] - m.here[1]];
    const far = Math.min(1, (metres * 0.88) / (Math.hypot(de, dn) || 1));
    const at: Point = [m.here[0] + de * far, m.here[1] + dn * far];
    c.beginPath();
    c.arc(at[0], -at[1], 13 / scale, 0, Math.PI * 2);
    c.fillStyle = '#ffc42e';
    c.fill();
    c.strokeStyle = '#1a1a1a';
    c.lineWidth = 4 / scale;
    c.stroke();
  }
}

export interface Found {
  name: string;
  kind: string;
  at: Point;
}

/** Everything with a name, for searching. */
export function gazetteer(f: Features, details: Details | null): Found[] {
  const seen = new Map<string, Found>();
  const add = (name: string | undefined, kind: string, at: Point) => {
    if (name && !seen.has(name)) seen.set(name, { name, kind, at });
  };
  for (const b of f.buildings) add(b.name, 'Building', b.rings[0][0]);
  for (const r of f.roads) add(r.name, 'Street', r.points[Math.floor(r.points.length / 2)]);
  for (const b of f.bridges ?? []) add(b.name, 'Bridge', [b.points[0][0], b.points[0][1]]);
  for (const s of details?.shops ?? []) add(s.name, s.kind.replaceAll('_', ' ').replace(/^./, (l) => l.toUpperCase()), s.at);
  return [...seen.values()];
}

const plain = (s: string) => s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
export function search(list: Found[], text: string, most = 8): Found[] {
  const q = plain(text).trim();
  if (!q) return [];
  return list
    .map((f) => {
      const name = plain(f.name);
      const i = name.indexOf(q);
      return { f, rank: i < 0 ? Infinity : (i === 0 ? 0 : name[i - 1] === ' ' ? 1 : 2) + name.length / 1000 };
    })
    .filter((r) => r.rank < Infinity)
    .sort((a, b) => a.rank - b.rank)
    .slice(0, most)
    .map((r) => r.f);
}

/** The places worth finding on foot: landmarks, and anything that stands out. */
export function sights(f: Features): Found[] {
  const seen = new Map<string, Found>();
  const known = /church|cathedral|synagogue|mosque|temple|museum|theat(er|re)|ferry building|coit|pyramid|city hall|library|bookstore|playhouse|opera|ballpark|stadium|aquarium|observatory/i;
  for (const b of [...f.buildings].sort((x, y) => y.height - x.height)) {
    if (!b.name || seen.has(b.name)) continue;
    if (known.test(b.name) || b.height > 170) {
      const r = b.rings[0];
      seen.set(b.name, { name: b.name, kind: 'Sight', at: [r.reduce((s, p) => s + p[0], 0) / r.length, r.reduce((s, p) => s + p[1], 0) / r.length] });
    }
  }
  return [...seen.values()];
}
