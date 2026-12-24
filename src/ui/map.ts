import { COVER_STEP, type LandCover, MAP_COVER } from '../geo/cover.ts';
import { toLocal } from '../geo/geometry.ts';
import type { Beyond, Details, Features, Place, Point } from '../geo/types.ts';

/** Shapes sorted into squares, each made into a path the first time it's in view. */
class Sheets {
  private squares = new Map<string, { lines: ArrayLike<number>[][]; box: [number, number, number, number]; path: Path2D | null }>();
  private closed: boolean;
  private spare: number;

  constructor(lines: ArrayLike<number>[][], closed: boolean, spare: number) {
    this.closed = closed;
    this.spare = spare;
    for (const l of lines) {
      if (!l.length) continue;
      const key = `${Math.floor(l[0][0] / 400)},${Math.floor(l[0][1] / 400)}`;
      let s = this.squares.get(key);
      if (!s) this.squares.set(key, (s = { lines: [], box: [Infinity, Infinity, -Infinity, -Infinity], path: null }));
      s.lines.push(l);
      for (const p of l) s.box = [Math.min(s.box[0], p[0]), Math.min(s.box[1], p[1]), Math.max(s.box[2], p[0]), Math.max(s.box[3], p[1])];
    }
  }
  *near([e, n]: Point, reach: number): Generator<Path2D> {
    const r = reach + this.spare;
    for (const s of this.squares.values()) {
      if (s.box[0] > e + r || s.box[2] < e - r || s.box[1] > n + r || s.box[3] < n - r) continue;
      if (!s.path) {
        s.path = new Path2D();
        for (const l of s.lines) {
          for (let i = 0; i < l.length; i++) i ? s.path.lineTo(l[i][0], -l[i][1]) : s.path.moveTo(l[i][0], -l[i][1]);
          if (this.closed) s.path.closePath();
        }
      }
      yield s.path;
    }
  }
}

/** Draws a place from above, from the same data the 3D city is built from. */
export class Chart {
  private layers: { sheets: Sheets; fill?: string; stroke?: string; width?: number }[] = [];
  private place: Place;
  /** The rest of the city, once its picture has loaded. */
  private around: { picture: ImageBitmap; west: number; north: number; pixel: number; names: { name: string; at: Point }[]; bridges: Point[][] } | null = null;

  private cover: HTMLCanvasElement | null = null;

  constructor(place: Place, f: Features, details: Details | null, cover: LandCover) {
    this.place = place;
    if (cover.size > 1) {
      // Woods, grass and sand, as a small picture stretched under the streets.
      const c = (this.cover = document.createElement('canvas'));
      c.width = c.height = cover.size;
      const pixels = c.getContext('2d')!.createImageData(cover.size, cover.size);
      cover.cells.forEach((v, i) => {
        const tint = MAP_COVER[v];
        if (!tint) return;
        const at = ((cover.size - 1 - Math.floor(i / cover.size)) * cover.size + (i % cover.size)) * 4;
        pixels.data.set([...tint, 255], at);
      });
      c.getContext('2d')!.putImageData(pixels, 0, 0);
    }
    const layer = (lines: ArrayLike<number>[][], closed: boolean, look: { fill?: string; stroke?: string; width?: number }) => this.layers.push({ sheets: new Sheets(lines, closed, (look.width ?? 0) / 2), ...look });
    layer(f.land, true, { fill: '#eef0ee' });
    for (const [kind, fill] of [['plaza', '#e2dfd6'], ['green', '#b9d8a4'], ['water', '#8fbfe6']] as const) layer(f.areas.filter((a) => a.kind === kind).map((a) => a.ring), true, { fill });
    layer(f.buildings.map((b) => b.rings[0]), true, { fill: '#d3d6d8' });
    for (const [kind, stroke] of [['path', '#e8e2d2'], ['street', '#ffffff'], ['major', '#ffe39a']] as const) {
      const byWidth = new Map<number, Point[][]>();
      for (const r of f.roads) {
        if (r.kind !== kind) continue;
        const w = Math.max(3, Math.round(r.width));
        if (!byWidth.has(w)) byWidth.set(w, []);
        byWidth.get(w)!.push(r.points);
      }
      for (const [width, lines] of byWidth) layer(lines, false, { stroke, width });
    }
    layer((f.bridges ?? []).map((b) => b.points), false, { stroke: '#ffe39a', width: 16 });
    layer((details?.routes ?? []).filter((r) => r.kind === 'cable').map((r) => r.points), false, { stroke: '#b3372f', width: 2.5 });
  }

  /** Adds the whole city around this district. */
  async surround(url: string, map: Beyond, districts: Place[]) {
    if (this.around) return;
    const [e0, n0] = toLocal(map.center, ...this.place.center);
    const r = await fetch(url);
    if (!r.ok) return;
    this.around = {
      picture: await createImageBitmap(await r.blob()),
      west: map.west - e0,
      north: map.south + (map.high - 1) * map.step - n0,
      pixel: map.pixel,
      names: [this.place, ...districts.filter((p) => p.id !== this.place.id)].map((p) => ({ name: p.name, at: toLocal(this.place.center, ...p.center) })),
      bridges: map.bridges.map((b) => b.points.map(([e, n]): Point => [e - e0, n - n0])),
    };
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
    const { around } = this;
    if (around) {
      c.fillRect(-60_000, -60_000, 120_000, 120_000);
      const { picture: p, pixel } = around;
      c.drawImage(p, around.west, -around.north, p.width * pixel, p.height * pixel);
    }
    c.beginPath();
    c.arc(0, 0, this.place.radius, 0, Math.PI * 2);
    c.fill();
    c.save();
    if (around) c.clip();
    const reach = Math.hypot(width, height) / 2 / scale;
    for (const [i, l] of this.layers.entries()) {
      if (i === 1 && this.cover) {
        const side = this.cover.width * COVER_STEP;
        c.drawImage(this.cover, -side / 2, -side / 2, side, side);
      }
      for (const path of l.sheets.near(middle, reach)) {
        if (l.fill) {
          c.fillStyle = l.fill;
          c.fill(path);
        } else {
          c.strokeStyle = l.stroke!;
          c.lineWidth = l.width!;
          c.stroke(path);
        }
      }
    }
    c.restore();
    if (!around) return;
    c.strokeStyle = '#ffe08a';
    c.lineWidth = Math.max(20, 2 / scale);
    for (const b of around.bridges) {
      c.beginPath();
      for (const [e, n] of b) c.lineTo(e, -n);
      c.stroke();
    }
    if (scale / (devicePixelRatio || 1) > 0.32) return;
    // Seen from far enough, each district says its name.
    const size = (13 * Math.min(2, devicePixelRatio || 1)) / scale;
    c.font = `700 ${size}px Gilroy, system-ui, sans-serif`;
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    c.lineWidth = size * 0.28;
    c.strokeStyle = 'rgb(255 255 255 / 0.9)';
    c.fillStyle = '#1b2230';
    const said: [number, number, number, number][] = [];
    for (const { name, at } of around.names) {
      const lines = name.split(/ and /);
      const [wide, tall] = [Math.max(...lines.map((l) => c.measureText(l).width)) / 2 + size, (lines.length * size) / 1.7];
      // Never one name on top of another. Zooming in makes room for the rest.
      if (said.some(([e, n, w, h]) => Math.abs(e - at[0]) < w + wide && Math.abs(n - at[1]) < h + tall)) continue;
      said.push([...at, wide, tall]);
      lines.forEach((l, i) => {
        const text = i ? `and ${l}` : l;
        const y = -at[1] + (i - (lines.length - 1) / 2) * size * 1.15;
        c.strokeText(text, at[0], y);
        c.fillText(text, at[0], y);
      });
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
  for (const s of details?.shops ?? []) add(s.name, s.kind.replaceAll('_', ' ').replace(/^./, (l) => l.toUpperCase()), s.at);
  for (const b of f.buildings) add(b.name, 'Building', b.rings[0][0]);
  for (const r of f.roads) add(r.name, 'Street', r.points[Math.floor(r.points.length / 2)]);
  for (const b of f.bridges ?? []) add(b.name, 'Bridge', [b.points[0][0], b.points[0][1]]);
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
