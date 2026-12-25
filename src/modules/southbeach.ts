import * as THREE from 'three';
import type { Point } from '../geo/types.ts';
import { piece } from '../scene/shapes.ts';
import { box, drum, gable, type Geo, letters, type Made, type Tools } from './landmarks.ts';
import { House, looks, picture, type Wall } from './northbeach.ts';
import type { Sight } from './sights.ts';
import { arch, chance, every, flag, mass, middle, pane, ringOf, sides } from './walls.ts';

/**
 * South Beach's waterfront: the Hi Dive under the Bay Bridge, Red's and Frankie's Java Houses, Pier 40, and the
 * harbor building where the South Beach Yacht Club meets. Outlines come from OpenStreetMap. Shapes and colours were
 * worked out by eye from photographs, and heights are judged from them too.
 */
const PI = Math.PI;
const SF = 'San Francisco';
const HOME: [number, number] = [37.7936, -122.3975];
const STEEL = '#3a3f42';

/** Where the pavement meets a wall. Floors are level, so doors and windows don't climb with the ground behind. */
const foot = (w: Wall) => Math.min(w.low, 0.25);

/** Overlapping boards, as thin shadow lines along a wall. */
const boards = (length: number, low: number, high: number, color: string, z = 0.03, gap = 0.24): Geo[] =>
  Array.from({ length: Math.max(0, Math.floor((high - low) / gap)) }, (_, i) => box(length, 0.025, 0.03, 0, low + (i + 1) * gap, z, color));
/** A window in two halves with a painted surround. */
const sash = (w: number, h: number, x: number, y: number, z: number, frame: string, glow = '#c9914e'): Geo[] => [
  box(w + 0.34, h + 0.34, 0.1, x, y + h / 2, z, frame),
  piece(new THREE.PlaneGeometry(w, h).translate(x, y + h / 2, z + 0.07), { color: '#38444a', shine: 0.8, glow }),
  box(0.12, h, 0.06, x, y + h / 2, z + 0.08, frame), box(w, 0.05, 0.05, x, y + h * 0.55, z + 0.08, '#e9e7df'),
];
const beam = (a: [number, number, number], b: [number, number, number], r: number, color: string, shine = 0.4): Geo => {
  const [p, q] = [new THREE.Vector3(...a), new THREE.Vector3(...b)];
  const g = new THREE.CylinderGeometry(r, r, p.distanceTo(q), 6).applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), q.clone().sub(p).normalize()));
  return piece(g.translate((p.x + q.x) / 2, (p.y + q.y) / 2, (p.z + q.z) / 2), { color, shine });
};
const table = (x: number, y: number, z: number, top: string, high = 0.74): Geo[] => [drum(0.4, 0.4, 0.05, x, y + high, z, top, 14), drum(0.04, 0.04, high, x, y + high / 2, z, STEEL, 6), drum(0.24, 0.24, 0.03, x, y + 0.02, z, STEEL, 10)];
const stool = (x: number, y: number, z: number, high = 0.48): Geo[] => [box(0.32, 0.04, 0.32, x, y + high, z, '#aeb4b6', 0.5), ...[-1, 1].flatMap((a) => [-1, 1].map((b) => beam([x + a * 0.18, y, z + b * 0.18], [x + a * 0.12, y + high, z + b * 0.12], 0.018, '#aeb4b6')))];

/** An octopus on the weatherboards, its arms curling away towards the windows. Our own drawing, not a copy of the mural. */
function octopus(g: CanvasRenderingContext2D, w: number, h: number) {
  g.fillStyle = '#f1f0ea';
  g.fillRect(0, 0, w, h);
  [g.lineCap, g.lineJoin] = ['round', 'round'];
  const u = h / 100;
  g.save();
  g.translate(-7 * u, -9 * u);
  g.scale(1.13, 1.13);
  /** An arm that thins as it goes, pale and spotted with suckers along one edge. */
  const arm = (p: number[], thick: number, curl: number, side: number) => {
    const path = new THREE.CubicBezierCurve(...([0, 2, 4, 6].map((i) => new THREE.Vector2(p[i] * u, p[i + 1] * u)) as [THREE.Vector2, THREE.Vector2, THREE.Vector2, THREE.Vector2])).getPoints(50);
    // The tip winds in on itself.
    const [a, b] = [path[48], path[50]];
    let turn = Math.atan2(b.y - a.y, b.x - a.x);
    for (let i = 0; i < 46; i++) {
      turn += curl * (0.07 + i * 0.0055);
      const e = path[path.length - 1];
      path.push(new THREE.Vector2(e.x + Math.cos(turn) * u * 1.5, e.y + Math.sin(turn) * u * 1.5));
    }
    const width = (i: number) => thick * u * (1 - i / path.length) ** 0.8 + u * 0.9;
    const stroke = (grow: number, off: number, color: string) => path.forEach((q, i) => {
      if (!i) return;
      const o = path[i - 1];
      const d = Math.hypot(q.x - o.x, q.y - o.y) || 1;
      const s = (off * side * width(i)) / d;
      g.strokeStyle = color;
      g.lineWidth = width(i) * grow;
      g.beginPath();
      g.moveTo(o.x - (q.y - o.y) * s, o.y + (q.x - o.x) * s);
      g.lineTo(q.x - (q.y - o.y) * s, q.y + (q.x - o.x) * s);
      g.stroke();
    });
    stroke(1.16, 0, '#4a2018');
    stroke(1, 0, '#c4532a');
    stroke(0.42, 0.28, '#b9aeb0');
    stroke(0.14, -0.26, '#e88a4c');
    let since = 0;
    path.forEach((q, i) => {
      if (!i) return;
      const o = path[i - 1];
      const d = Math.hypot(q.x - o.x, q.y - o.y) || 1;
      since += d;
      if (since < width(i) * 0.62) return;
      since = 0;
      const s = (0.28 * side * width(i)) / d;
      const [x, y] = [q.x - (q.y - o.y) * s, q.y + (q.x - o.x) * s];
      for (const [r, c] of [[0.2, '#f6f3ee'], [0.1, '#4a3c40']] as const) {
        g.fillStyle = c;
        g.beginPath();
        g.arc(x, y, width(i) * r, 0, 7);
        g.fill();
      }
    });
  };
  arm([62, 66, 30, 78, 4, 60, 18, 30], 13, 1, -1);
  arm([84, 70, 100, 92, 126, 88, 128, 66], 11, -1, 1);
  arm([88, 60, 106, 60, 108, 40, 121, 37], 10, -1, -1);
  arm([74, 72, 60, 98, 30, 96, 14, 84], 12, 1, -1);
  arm([80, 58, 96, 44, 84, 28, 92, 14], 9, 1, 1);
  arm([78, 72, 84, 98, 60, 100, 50, 92], 10, 1, 1);
  // The head, leaning back, with one gold eye.
  g.save();
  g.translate(58 * u, 48 * u);
  g.rotate(-0.42);
  const skin = g.createRadialGradient(-6 * u, -8 * u, 2 * u, 0, 0, 34 * u);
  skin.addColorStop(0, '#ee8447');
  skin.addColorStop(0.6, '#c8552b');
  skin.addColorStop(1, '#7c2f1c');
  g.fillStyle = skin;
  g.strokeStyle = '#4a2018';
  g.lineWidth = u;
  g.beginPath();
  g.moveTo(26 * u, 18 * u);
  g.bezierCurveTo(6 * u, 26 * u, -34 * u, 20 * u, -34 * u, -2 * u);
  g.bezierCurveTo(-34 * u, -24 * u, 2 * u, -26 * u, 18 * u, -10 * u);
  g.bezierCurveTo(30 * u, -4 * u, 36 * u, 8 * u, 26 * u, 18 * u);
  g.fill();
  g.stroke();
  g.restore();
  for (const [r, c] of [[6.4, '#8d3a20'], [4.6, '#f0d9a0'], [2.7, '#1f1a1a']] as const) {
    g.fillStyle = c;
    g.beginPath();
    g.ellipse(76 * u, 42 * u, r * u, r * 0.82 * u, -0.2, 0, 7);
    g.fill();
  }
  g.restore();
  // Board joints show through the paint.
  g.fillStyle = 'rgba(40,40,44,0.32)';
  for (let y = 0; y < h; y += h / 15) g.fillRect(0, y, w, Math.max(1, h / 220));
}

/** Frankie's Java House at Pier 40: white weatherboards, bright blue trim, and an octopus down the long wall. */
function frankies(t: Tools): Made {
  const { night } = t.site;
  const h = new House(t, 'way/148551355');
  const [white, blue] = ['#eeede6', '#1f5fb8'];
  const top = 4.3;
  h.solid(-1.5, top, white).solid(top - 0.02, top + 0.02, '#8e8f8b', -0.3);
  // The long wall bends very slightly on the map, but it's one straight run of boards.
  const mural = h.facing(-0.7, -0.7);
  const name = h.facing(-1, 0);
  h.walls((w) => {
    const y = foot(w);
    const g: Geo[] = [box(w.length + 0.12, 0.34, 0.2, 0, top - 0.12, 0.06, blue), box(w.length, 0.3, 0.08, 0, y + 0.12, 0.04, '#8d8b84'), ...[-1, 1].filter((s) => !looks(w, -0.86, -0.5, 0.97) || s > 0 === w.length < 5).map((s) => box(0.2, top - y, 0.12, s * (w.length / 2 - 0.08), (top + y) / 2, 0.04, blue)), ...boards(w.length, y + 0.3, top - 0.3, '#c9c8c0')];
    if (looks(w, -0.86, -0.5, 0.97)) {
      if (w.length < 5) g.push(...[-0.95, 0.95].flatMap((x) => sash(1.25, 1.75, x, y + 1.15, 0.06, blue)));
      // Caged lamps above.
      g.push(...every(w.length, 2.4, 0.4).flatMap((x) => [box(0.1, 0.1, 0.3, x, top - 0.62, 0.18, '#7c8285'), piece(new THREE.CylinderGeometry(0.09, 0.07, 0.24, 8).translate(x, top - 0.78, 0.32), { color: '#e8e4d6', glow: '#ffdf9c' })]));
    } else if (looks(w, -1, 0, 0.98) && w.length > 5) {
      g.push(...sash(1.3, 1.75, -2.5, y + 1.15, 0.06, blue), box(1.34, 2.5, 0.14, -0.7, y + 1.25, 0.04, blue), box(0.98, 2.2, 0.1, -0.7, y + 1.1, 0.09, '#123a78'), piece(new THREE.PlaneGeometry(0.62, 1).translate(-0.7, y + 1.5, 0.15), { color: '#3b474c', shine: 0.8, glow: '#d9a05a' }));
      // The window where you order, with a flower box under it.
      g.push(...sash(1.9, 1.35, 1.95, y + 1.35, 0.06, blue), box(2.1, 0.26, 0.3, 1.95, y + 1.05, 0.2, '#9a6b3f'), ...every(2, 0.22, 0.05).map((x, i) => piece(new THREE.IcosahedronGeometry(0.13, 0).translate(1.95 + x, y + 1.24, 0.22), { color: ['#4f7a3a', '#d8573a', '#6a8f45'][i % 3] })));
    } else if (w.length > 4) {
      // Big windows over the boats.
      for (const x of every(w.length, 3, 0.7)) g.push(...sash(2, 1.5, x, y + 1.2, 0.06, blue));
    }
    return g;
  });
  h.hang(picture(mural.length - 0.5, top - mural.low - 0.6, night, octopus, { lit: 0.3, detail: 150 }), mural, 0, (top + mural.low) / 2 - 0.02, 0.075);
  h.hang(letters("FRANKIE'S", 2.5, 0.52, night, '#17448c', '#9cc4ff'), name, 0.7, top - 0.58, 0.14);
  const out = (w: Wall, x: number, z: number, g: Geo[]) => {
    const [e, n] = [w.at[0] - w.out[1] * x + w.out[0] * z, w.at[1] + w.out[0] * x + w.out[1] * z];
    const up = t.site.ground(e, n) - h.base;
    h.add(...g.map((q) => q.translate(e - h.mid[0], up, h.mid[1] - n)));
  };
  // Tables on both patios.
  for (const [x, z] of [[-1.6, 1.5], [0.4, 1.8], [2.3, 1.5]]) out(mural, x, z, [...table(0, 0, 0, '#8a8379', 1.05), ...stool(0.65, 0, 0.1, 0.74), ...stool(-0.6, 0, 0.3, 0.74)]);
  for (const [x, z] of [[-2.4, 3.2], [0.6, 3.4], [2.8, 2.6]]) out(name, x, z, [...table(0, 0, 0, '#8a8379'), ...stool(0.7, 0, 0), ...stool(-0.7, 0, 0.1), ...stool(0, 0, 0.75)]);
  // The kitchen's steel vent.
  h.add(drum(0.42, 0.42, 1, 2.2, top + 0.5, 1.4, '#b9c0c3', 16, 0.75), drum(0.5, 0.5, 0.12, 2.2, top + 1.02, 1.4, '#a5adb0', 16, 0.7));
  return h.done();
}

/** The Hi Dive at Pier 28½: a sage green box from 1935 with its door cut across the corner, and a gabled room beside it. */
function hiDive(t: Tools): Made {
  const { night } = t.site;
  const h = new House(t, 'way/104600008');
  const [green, brown, panel] = ['#8fb296', '#7d4a3d', '#6b372b'];
  const bar: Point[] = [[878.5, -670.9], [879.11, -662.5], [887.28, -662.5], [886.5, -672.9], [879.8, -672.4]];
  const room: Point[] = [[879.11, -662.5], [879.8, -653], [887.9, -654.2], [887.28, -662.5]];
  const [top, eave, rise] = [4.75, 3.15, 1.75];
  h.add(mass([bar], h.mid, -1.5, top, green), mass([bar], h.mid, top - 0.1, top + 0.24, brown, 0.75), mass([bar], h.mid, top + 0.24, top + 0.3, '#5d5650', 0.55), mass([room], h.mid, -1.5, eave, green));
  const walls = (ring: Point[], dress: (w: Wall) => Geo[]) => h.add(...sides(ring, h.mid, (length, _i, at, out) => dress({ at, out, length, low: t.site.ground(at[0] + out[0], at[1] + out[1]) - h.base })));
  walls(bar, (w) => {
    if (looks(w, 0, 1, 0.9)) return [];
    const y = foot(w);
    const g: Geo[] = [box(w.length, 0.2, 0.08, 0, 3.02, 0.04, brown)];
    // Coloured bulbs strung along the eaves.
    for (const [k, x] of every(w.length + 0.4, 0.5, 0).entries()) g.push(piece(new THREE.SphereGeometry(0.035, 6, 5).translate(x, top + 0.25, 0.62), { color: ['#d8403a', '#3f8f4f', '#3a6fc0', '#e8b83c'][k % 4], glow: ['#ff5a48', '#5cff7c', '#5c9cff', '#ffd45c'][k % 4] }));
    if (w.length < 3) {
      // The corner door, deep in a brown surround, under its awning.
      g.push(...[-1, 1].map((s) => box(0.42, 2.75 - y, 0.3, s * 0.76, (2.75 + y) / 2, 0.1, brown)), box(1.94, 0.3, 0.3, 0, 2.62, 0.1, brown), box(1.1, 2.4 - y, 0.08, 0, (2.4 + y) / 2, 0.03, '#5b6280'));
      g.push(piece(new THREE.CircleGeometry(0.25, 20).translate(0, y + 1.72, 0.09), { color: '#2b3338', shine: 0.8, glow: '#e0a860' }), piece(new THREE.TorusGeometry(0.26, 0.03, 6, 20).translate(0, y + 1.72, 0.09), { color: '#c9a35a', shine: 0.7 }), box(0.05, 0.5, 0.06, -0.4, y + 1.15, 0.12, '#c9a35a', 0.7));
      g.push(piece(new THREE.BoxGeometry(2.5, 0.05, 1.05).rotateX(0.5).translate(0, 2.98, 0.5), { color: '#69403a' }), box(2.5, 0.26, 0.05, 0, 2.6, 0.95, '#69403a'));
    } else if (looks(w, -1, 0)) {
      g.push(...pane(1.9, 1.4, -0.6, y + 1.05, 0.04, brown, 0, '#33403f'), box(0.62, 1.05, 0.1, 1.55, y + 1.55, 0.06, '#d9dcda'), piece(new THREE.PlaneGeometry(0.48, 0.88).translate(1.55, y + 1.55, 0.12), { color: '#3f4650', glow: '#8a8266' }));
      // A martini in neon.
      const neon = (a: Point, b: Point) => g.push(piece(beam([a[0], a[1], 0.16], [b[0], b[1], 0.16], 0.025, '#e8623c'), { color: '#e8623c', glow: '#ff5a2c' }));
      for (const [a, b] of [[[2.05, 4.3], [2.85, 4.3]], [[2.05, 4.3], [2.45, 3.85]], [[2.85, 4.3], [2.45, 3.85]], [[2.45, 3.85], [2.45, 3.5]], [[2.2, 3.5], [2.7, 3.5]], [[2.4, 3.98], [2.72, 4.52]]] as [Point, Point][]) neon(a, b);
    } else if (looks(w, 1, 0)) for (const x of every(w.length, 2.4, 0.6)) g.push(...pane(1.3, 1, x, y + 1.3, 0.04, brown, x));
    return g;
  });
  walls(room, (w) => {
    if (looks(w, 0, -1, 0.9)) return [];
    const y = foot(w);
    if (looks(w, 1, 0)) {
      // The dining room over the water: brown boards and a row of white windows.
      return [box(w.length, eave - y, 0.2, 0, (eave + y) / 2, 0.1, panel), ...every(w.length, 1.35, 0.3).flatMap((x) => [...pane(1, 1, x, y + 1.25, 0.2, '#ece9e0', x)]), ...boards(w.length, y, y + 1.1, '#4f281f', 0.22, 0.2)];
    }
    const g: Geo[] = [box(w.length, 0.16, 0.08, 0, y + 0.95, 0.04, brown)];
    for (const x of every(w.length, 1.9, 0.8)) g.push(...pane(0.85, 1, x, y + 1.55, 0.04, brown, x * 3));
    return g;
  });
  // The gable faces the street.
  const c = middle(room);
  const lean = Math.atan2(rise, 4.75);
  const roof = [gable(8.1, 9.5, rise, eave, green), ...[-1, 1].map((s) => piece(new THREE.BoxGeometry(9, 0.14, 5.55).rotateX(s * lean).translate(0, eave + rise / 2 + 0.06, s * 2.5), { color: '#6d665e' })), ...[-1, 1].map((s) => piece(new THREE.BoxGeometry(0.1, 0.24, 5.55).rotateX(s * lean).translate(-4.5, eave + rise / 2 + 0.02, s * 2.5), { color: '#cfc8b8' })), box(0.06, 0.55, 0.45, -4.09, eave + 0.95, 0, brown)];
  h.add(...roof.map((g) => g.rotateY(0.07).translate(c[0] - h.mid[0], 0, h.mid[1] - c[1])));
  const street: Wall = { at: [878.8, -666.7], out: [-0.997, 0.073], length: 8.4, low: 0 };
  const south: Wall = { at: [883.15, -672.65], out: [-0.074, -0.997], length: 6.7, low: 0 };
  const water: Wall = { at: [886.9, -667.7], out: [0.997, -0.075], length: 10.4, low: 0 };
  const corner: Wall = { at: [879.15, -671.65], out: [-0.756, -0.655], length: 2, low: 0 };
  h.hang(letters('HI DIVE', 2.3, 0.9, night, '#23282a', '#6b7f74'), street, 0.2, 3.85, 0.1);
  h.hang(letters('OPEN', 0.85, 0.32, night, '#d9532f', '#ff5a2c'), street, 2.45, 3.32, 0.16);
  h.hang(letters('HI DIVE', 2.3, 0.9, night, '#23282a', '#6b7f74'), south, -1.3, 3.85, 0.1);
  h.hang(letters('HI DIVE', 2.6, 0.8, night, '#f0eee4', '#fff0c8'), water, 1.2, 3.85, 0.1);
  // The old lit clock over the door.
  h.add(...[piece(new THREE.CylinderGeometry(0.72, 0.72, 0.24, 28).rotateX(PI / 2), { color: '#262626' })].map((g) => g.rotateY(Math.atan2(corner.out[0], -corner.out[1])).translate(corner.at[0] + corner.out[0] * 0.14 - h.mid[0], 3.86, h.mid[1] - corner.at[1] - corner.out[1] * 0.14)));
  h.hang(picture(1.34, 1.34, night, (g, w) => {
    g.translate(w / 2, w / 2);
    const disc = (r: number, color: string) => {
      g.fillStyle = color;
      g.beginPath();
      g.arc(0, 0, w * r, 0, 7);
      g.fill();
    };
    disc(0.5, '#e2683c');
    disc(0.31, '#f4efdf');
    [g.textAlign, g.textBaseline] = ['center', 'middle'];
    g.fillStyle = '#f8ecd2';
    g.font = `800 ${w * 0.15}px Gabarito Variable, Gabarito, sans-serif`;
    for (const [word, s] of [['BELFAST', 1], ['WATER', -1]] as const) [...word].forEach((x, i) => {
      g.save();
      g.rotate((i - (word.length - 1) / 2) * 0.36 * s);
      g.fillText(x, 0, -w * 0.4 * s);
      g.restore();
    });
    g.fillStyle = '#2b2b2b';
    for (let i = 0; i < 12; i++) {
      g.save();
      g.rotate((i / 6) * PI);
      g.fillRect(-w * 0.008, -w * 0.28, w * 0.016, w * 0.05);
      g.restore();
    }
    for (const [turn, long] of [[3.4, 0.16], [5.6, 0.23]]) {
      g.save();
      g.rotate(turn);
      g.fillRect(-w * 0.012, -w * long, w * 0.024, w * long);
      g.restore();
    }
  }, { lit: 0.45, clear: true, detail: 220 }), corner, 0, 3.86, 0.27);
  return h.done();
}

/** Red's Java House at Pier 30: a cream shack with red windows and its name along the roof. */
function reds(t: Tools): Made {
  const { night } = t.site;
  const h = new House(t, 'way/124659443');
  const [cream, red] = ['#f0dfcd', '#a3201f'];
  h.solid(-1.5, 3, cream).solid(2.95, 3.12, '#e6ddd0', 0.55).solid(3.12, 3.34, '#4b4540', 0.4).solid(3.34, 3.6, '#4b4540', -0.6);
  h.walls((w) => {
    const y = foot(w);
    const g = boards(w.length, y + 0.1, 2.95, '#cdb9a6');
    if (looks(w, -1, 0) && w.length > 5) {
      g.push(...[-2.35, 2.35].flatMap((x) => sash(1.35, 1.15, x, y + 1.15, 0.06, red)), box(2.2, 2.35, 0.12, 0, y + 1.15, 0.04, '#f4efe6'), box(0.95, 2.1, 0.1, -0.35, y + 1.05, 0.08, '#2a2523'));
      // One door stands open.
      g.push(...[box(0.9, 2.1, 0.06, 0.45, 0, 0, '#f4efe6'), piece(new THREE.PlaneGeometry(0.6, 0.8).translate(0.45, 0.45, 0.04), { color: '#4a565b', shine: 0.7 }), piece(new THREE.PlaneGeometry(0.6, 0.7).translate(0.45, -0.55, 0.04), { color: '#f0e3b0' })].map((q) => q.rotateY(-0.35).translate(0.15, y + 1.05, 0.14)));
    } else if (w.length > 5) for (const x of every(w.length, 2.6, 0.8)) g.push(...sash(1.3, 1, x, y + 1.25, 0.06, red));
    return g;
  });
  const front = h.facing(-1, 0);
  const sign = picture(6.2, 0.9, night, (g, w, y) => {
    g.fillStyle = '#f5f3ec';
    g.fillRect(0, 0, w, y);
    g.fillStyle = '#8f1f22';
    g.textBaseline = 'middle';
    g.font = `italic 700 ${y * 0.86}px "Snell Roundhand", "Brush Script MT", cursive`;
    g.fillText('Red’s', w * 0.06, y * 0.5, w * 0.27);
    g.font = `800 ${y * 0.7}px Gabarito Variable, Gabarito, sans-serif`;
    g.fillText('JAVA HOUSE', w * 0.37, y * 0.54, w * 0.57);
  }, { lit: 0.5, detail: 160 });
  const back = new THREE.Mesh(new THREE.BoxGeometry(6.3, 0.98, 0.12), new THREE.MeshStandardMaterial({ color: '#e9e6dd', roughness: 0.8 }));
  back.castShadow = true;
  h.hang(back, front, 0, 3.72, 0.2).hang(sign, front, 0, 3.72, 0.275);
  // Boards on the pavement with today's specials.
  for (const [x, words, color, ink] of [[-1.9, ['Red’s', 'BURGER', '& BEER'], '#e8b87c', '#7d1f1c'], [2, ['BAR &', 'PATIO', 'OPEN'], '#2b2d2e', '#f2efe4']] as [number, string[], string, string][]) {
    const card = picture(0.62, 1.05, night, (g, w, y) => {
      g.fillStyle = color;
      g.fillRect(0, 0, w, y);
      g.fillStyle = ink;
      [g.textAlign, g.textBaseline] = ['center', 'middle'];
      g.font = `800 ${w * 0.25}px Gabarito Variable, Gabarito, sans-serif`;
      words.forEach((s, i) => g.fillText(s, w / 2, y * (0.22 + i * 0.28), w * 0.88));
    }, { lit: 0.1, detail: 200 });
    card.rotation.x = -0.14;
    const stand = new THREE.Group().add(card);
    h.hang(stand, front, x, front.low + 0.56, 1.25);
  }
  return h.done();
}

/** Pier 40: a long, low white shed with roll-up doors down both sides, over the boats. */
function pier40(t: Tools): Made {
  const id = 'way/104599990';
  const ring = ringOf(t.features, id)?.[0];
  if (!ring) throw new Error('Pier 40 isn’t here.');
  const mid = middle(ring);
  const along: Point = [0.9969, 0.0791];
  const [wall, trim, eave] = ['#dcd9cf', '#75838a', 6.2];
  const g: Geo[] = [box(128.6, eave + 1.5, 32, 0, eave / 2 - 0.75, 0, wall), gable(129.6, 33.4, 2.5, eave, wall)];
  const lean = Math.atan2(2.5, 16.7);
  for (const s of [-1, 1]) {
    g.push(piece(new THREE.BoxGeometry(130, 0.16, 17.1).rotateX(s * lean).translate(0, eave + 1.32, s * 8.35), { color: '#a9afb0' }));
    for (const x of every(129, 6.4, 1)) {
      g.push(piece(new THREE.BoxGeometry(2.6, 0.08, 4).rotateX(s * lean).translate(x, eave + 1.46, s * 8.35), { color: '#c9d5d8', shine: 0.7, glow: '#6b5a38' }));
      const side = [box(4.2, 4.2, 0.12, x, 2.1, 16.02, trim), ...Array.from({ length: 6 }, (_, i) => box(4.2, 0.04, 0.06, x, 0.6 + i * 0.62, 16.1, '#5d6a70')), box(0.4, eave, 0.24, x + 3.2, eave / 2, 16.06, '#c8c5ba'), box(4.2, 0.8, 0.1, x, 5.1, 16.02, '#52626a', 0.7, chance(x + s) > 0.5 ? '#8a6632' : undefined)];
      g.push(...side.map((q) => (s < 0 ? q.rotateY(PI) : q)));
    }
  }
  for (const s of [-1, 1]) g.push(...[box(7, 4.8, 0.14, 0, 2.4, 64.34, trim), ...[-9, 9].map((x) => box(3, 1.8, 0.12, x, 3, 64.34, '#52626a', 0.7, '#8a6632'))].map((q) => q.rotateY((s * PI) / 2)));
  const group = new THREE.Group();
  group.add(t.put(g, mid, along));
  const name = letters('PIER 40', 6.4, 1.3, t.site.night, '#2f3f48', '#ffe3ac');
  name.position.set(-64.95, 6.3, 0);
  name.rotation.y = -PI / 2;
  group.add(t.put(new THREE.Group().add(name), mid, along));
  return { object: group, instead: [id] };
}

/** How a finger pier lies: the south wall of its shed from the street to the bay, how wide it is, and its front. */
interface Finger { id: string; name: string; from: Point; to: Point; wide: number; front: { at: Point; out: Point; length: number } }
/**
 * One of the old finger piers: a long shed with a low roof and a run of cargo doors, behind a pale stucco front with
 * a curved parapet over a great arch.
 */
const fingerPier = ({ id, name, from, to, wide, front }: Finger) => function* (t: Tools): Generator<void, Made> {
  const ring = ringOf(t.features, id)?.[0];
  if (!ring) throw new Error(`${name} isn’t here.`);
  const [stucco, shade, trim] = ['#e4dccb', '#cfc5b0', '#5f6f73'];
  const long = Math.hypot(to[0] - from[0], to[1] - from[1]);
  const along: Point = [(to[0] - from[0]) / long, (to[1] - from[1]) / long];
  const [eave, rise] = [7.6, 2.8];
  const mid: Point = [(from[0] + to[0]) / 2 - (along[1] * wide) / 2, (from[1] + to[1]) / 2 + (along[0] * wide) / 2];
  // Everything counts from the pavement at the front.
  const base = t.site.ground(front.at[0] + front.out[0] * 3, front.at[1] + front.out[1] * 3);
  const g: Geo[] = [box(long, eave + 3, wide, 0, eave / 2 - 1.5, 0, shade), gable(long, wide + 1.2, rise, eave, shade)];
  const lean = Math.atan2(rise, wide / 2 + 0.6);
  for (const s of [-1, 1]) {
    g.push(piece(new THREE.BoxGeometry(long + 0.6, 0.18, Math.hypot(rise, wide / 2 + 0.6) + 0.2).rotateX(s * lean).translate(0, eave + rise / 2 + 0.08, s * (wide / 4 + 0.3)), { color: '#8d8f8c' }));
    for (const [k, x] of every(long, 7.2, 1.5).entries()) {
      const bay = [box(4.6, 4.6, 0.12, x, 2.3, wide / 2 + 0.03, trim), ...[1.1, 2.3, 3.5].map((y) => box(4.6, 0.05, 0.05, x, y, wide / 2 + 0.11, '#4b595d')), box(4.6, 1.1, 0.1, x, 5.9, wide / 2 + 0.03, '#48575d', 0.7, chance(k * 3 + s) > 0.6 ? '#8a6632' : undefined), ...[-1.15, 0, 1.15].map((d) => box(0.07, 1.1, 0.06, x + d, 5.9, wide / 2 + 0.1, shade)), box(0.35, eave, 0.2, x + 3.6, eave / 2, wide / 2 + 0.06, stucco)];
      g.push(...bay.map((q) => (s < 0 ? q.rotateY(PI) : q)));
    }
  }
  const group = new THREE.Group();
  const lift = base - t.site.ground(...mid);
  group.add(t.put(g, mid, along, lift));
  yield;
  // The front, with x along it and z towards the street. Offices fill the map's outline behind.
  const w = front.length;
  const f: Geo[] = [box(w, 11.5, 0.9, 0, 3.75, -0.45, stucco), box(w + 0.4, 0.35, 1.5, 0, 9.55, -0.35, '#a8573c'), box(w, 0.9, 0.16, 0, 0.45, 0.05, shade)];
  const s = new THREE.Shape();
  s.moveTo(-9, 0).lineTo(9, 0).lineTo(9, 10.4).lineTo(7.6, 10.4).quadraticCurveTo(7, 12.6, 4.4, 12.6).quadraticCurveTo(3.6, 14.4, 0, 14.5).quadraticCurveTo(-3.6, 14.4, -4.4, 12.6).quadraticCurveTo(-7, 12.6, -7.6, 10.4).lineTo(-9, 10.4).lineTo(-9, 0);
  const way = new THREE.Path();
  way.moveTo(-4.2, 0).lineTo(4.2, 0).lineTo(4.2, 4.6).absarc(0, 4.6, 4.2, 0, PI, false).lineTo(-4.2, 0);
  s.holes.push(way);
  f.push(piece(new THREE.ExtrudeGeometry(s, { depth: 1.1, bevelEnabled: false, curveSegments: 20 }), { color: stucco }), piece(new THREE.TorusGeometry(4.45, 0.24, 6, 28, PI).translate(0, 4.6, 1.12), { color: shade }));
  // Big doors set back in the arch, under a fan of glass.
  f.push(box(8.4, 4.6, 0.1, 0, 2.3, 0.1, trim), box(0.12, 4.6, 0.1, 0, 2.3, 0.18, '#3e4a4e'), ...[-2.1, 2.1].flatMap((x) => [box(3.4, 1.7, 0.06, x, 1.2, 0.17, '#536165'), box(3.4, 1.7, 0.06, x, 3.3, 0.17, '#536165')]), piece(new THREE.CircleGeometry(4.2, 28, 0, PI).translate(0, 4.6, 0.12), { color: '#4a5a62', shine: 0.7, glow: '#a8783c' }), ...[1, 2, 3, 4].map((k) => box(0.1, 4.2, 0.1, 0, 2.1, 0, stucco).rotateZ(-PI / 2 + (k * PI) / 5).translate(0, 4.6, 0.18)));
  for (const x of every(w, 4.2, 1.2)) if (Math.abs(x) > 11) {
    f.push(...arch(1.9, 3, x, 1, 0.03, '#34434a', shade, chance(x) > 0.5 ? '#a8783c' : undefined), ...pane(1.5, 1.7, x, 6.2, 0.02, shade, x));
  }
  f.push(...flag(6.5, 0, 14.4, 0.4, ['#b22d35', '#f2f0ea', '#b22d35', '#f2f0ea', '#b22d35'], 1.8), box(0.76, 0.62, 0.05, 0.44, 20.34, 0.42, '#27407c'));
  const face: Point = [-front.out[1], front.out[0]];
  const up = base - t.site.ground(...front.at);
  group.add(t.put(f, front.at, face, up));
  const label = letters(name.toUpperCase(), 6.2, 1.25, t.site.night, '#3a4a50', '#ffe3ac');
  label.position.set(0, 10.6, 1.14);
  group.add(t.put(new THREE.Group().add(label), front.at, face, up), t.put([mass([ring], front.at, -2, eave - 0.1, stucco), ...sides(ring, front.at, (length, i, at, out) => {
    // Two rows of office windows wherever the building runs on past its front.
    if (length < 8 || Math.hypot(at[0] - front.at[0], at[1] - front.at[1]) < w / 2 || out[0] * front.out[0] + out[1] * front.out[1] < 0.9) return [];
    return [box(length + 0.3, 0.35, 0.8, 0, eave, 0.1, '#a8573c'), ...every(length, 3.6, 1).flatMap((x) => [...arch(1.7, 2.7, x, 0.8, 0.03, '#34434a', shade), ...pane(1.4, 1.6, x, 5.1, 0.02, shade, i + x)])];
  })], front.at, [1, 0], up));
  return { object: group, instead: [id] };
};
const pier26 = fingerPier({ id: 'way/104599978', name: 'Pier 26', from: [863.9, -541.8], to: [1082.7, -474.1], wide: 47.5, front: { at: [858.7, -517.6], out: [-0.977, -0.215], length: 50 } });
const pier28 = fingerPier({ id: 'way/104599994', name: 'Pier 28', from: [884.9, -643.7], to: [1082.3, -601.2], wide: 34, front: { at: [881.4, -626.8], out: [-0.98, -0.198], length: 34.4 } });
const pier38 = fingerPier({ id: 'way/104599982', name: 'Pier 38', from: [850.7, -1245.3], to: [1127, -1224.9], wide: 36.5, front: { at: [837.8, -1227.9], out: [-0.998, 0.053], length: 34 } });

/** The low plaster block by the harbor gate and the Bike Hut, one storey each. Their finish is a guess. */
function small(t: Tools): Made {
  const group = new THREE.Group();
  const instead: string[] = [];
  for (const [id, wall, roof] of [['way/288648573', '#d6d2c6', '#7d868a'], ['way/572156641', '#c9cfcb', '#6f7a7e']]) {
    const ring = ringOf(t.features, id)?.[0];
    if (!ring) continue;
    const mid = middle(ring);
    group.add(t.put([mass([ring], mid, -1, 3.1, wall), mass([ring], mid, 3.1, 3.35, roof, 0.45), ...sides(ring, mid, (length, i) => (length > 4 ? [box(1.1, 2.2, 0.08, length * 0.2, 1.1, 0.03, '#6f7579'), ...pane(1.2, 0.9, -length * 0.2, 1.3, 0.02, '#e6e4dc', i)] : []))], mid, [1, 0]));
    instead.push(id);
  }
  return { object: group, instead };
}

/**
 * The South Beach Harbor building, home of the South Beach Yacht Club. Upstairs is glass and dark wood behind a long
 * deck, under one tilted roof that opens towards the boats. Slatted wooden screens bow out along the street side.
 * Along it, x runs north and z runs towards the water.
 */
function harborBuilding(t: Tools): Made {
  const id = 'way/149167938';
  const ring = ringOf(t.features, id)?.[0];
  if (!ring) throw new Error('The harbor building isn’t here.');
  const { night } = t.site;
  const mid = middle(ring);
  const along: Point = [-0.0733, 0.9973];
  const [plaster, wood, glass, DECK] = ['#dad6ca', ['#684a3b', '#734f3e', '#5c4134', '#705545'], '#4a5f6a', 3.55];
  const g: Geo[] = [];
  /** A shape seen from the end, [towards the water, up], drawn out along the building. */
  const drawn = (outline: Point[], from: number, to: number, look: Parameters<typeof piece>[1]) => piece(new THREE.ExtrudeGeometry(new THREE.Shape(outline.map(([z, y]) => new THREE.Vector2(-z, y))), { depth: to - from, bevelEnabled: false }).rotateY(PI / 2).translate(from, 0, 0), look);
  const roof = (z: number) => 6.9 + (z + 6.6) * 0.17;
  // Downstairs: pale plaster, plain grey doors and one yellow one.
  g.push(box(49.5, DECK + 1.3, 9.8, 0, (DECK - 1.7) / 2, -0.7, plaster));
  for (const [x, w, c] of [[-22, 1.1, '#6f7579'], [-20.4, 1.1, '#6f7579'], [-10.5, 1.1, '#6f7579'], [-4.6, 1.5, '#6f7579'], [2.5, 2.2, '#c79a35'], [9, 1.1, '#6f7579'], [14.5, 1.1, '#6f7579'], [20.5, 2.6, '#6f7579']] as [number, number, string][]) g.push(box(w, 2.3, 0.1, x, 1.15, 4.22, c), box(w + 0.2, 0.1, 0.14, x, 2.36, 4.22, STEEL));
  for (const x of [-21, -15, -7, 1, 8, 17]) g.push(box(1.2, 2.3, 0.1, x, 1.15, -5.62, '#6f7579'));
  g.push(box(0.1, 2.5, 5.4, -24.8, 1.25, -0.4, '#2b3338', 0.7, '#8a6632'));
  for (const x of [-16.6, -14.9, -13.2]) g.push(...pane(1.35, 1.1, x, 1.2, 4.2, '#e6e4dc', x));
  for (const x of every(50, 6.2, 0.6)) g.push(box(0.22, DECK + 1.2, 0.22, x, DECK / 2 - 0.6, 6, STEEL));
  // The deck, edged in weathered boards.
  g.push(box(52, 0.26, 12.7, 0, DECK - 0.13, 0, '#8b7a69'));
  for (let i = 0; i < 6; i++) {
    const y = DECK - 0.62 + i * 0.19;
    g.push(box(52.2, 0.15, 0.06, 0, y, 6.42, wood[i % 4]), box(0.06, 0.15, 12.8, -26.1, y, 0, wood[(i + 1) % 4]), box(0.06, 0.15, 12.8, 26.1, y, 0, wood[(i + 2) % 4]));
  }
  for (const y of [0.62, 0.8, 1.08]) g.push(box(51.8, y > 1 ? 0.06 : 0.025, y > 1 ? 0.07 : 0.025, 0, DECK + y, 6.3, '#868d90', 0.5));
  for (const x of every(52, 1.75, 0.1)) g.push(box(0.05, 1.05, 0.05, x, DECK + 0.55, 6.3, '#6d7478', 0.4));
  // Upstairs: the club's glass at the south end, wood along the rest.
  const cut = (z0: number, z1: number, y0: number): Point[] => [[z0, y0], [z1, y0], [z1, roof(z1) - 0.2], [z0, roof(z0) - 0.2]];
  g.push(drawn(cut(-5.4, 3.2, DECK), -24.6, -3.4, { color: glass, shine: 0.9, glow: '#b98a4c' }), drawn(cut(-5.4, 3.3, DECK), -3.4, 24.6, { color: wood[0] }));
  for (let i = 0; i < 19; i++) g.push(box(28, 0.03, 0.05, 10.6, DECK + 0.3 + i * 0.25, 3.32, '#432a20'));
  for (let i = 0; i <= 12; i++) g.push(box(i % 3 ? 0.07 : 0.2, roof(3.2) - DECK - 0.2, i % 3 ? 0.1 : 0.22, -24.6 + i * 1.767, (roof(3.2) + DECK - 0.2) / 2, 3.26, STEEL));
  for (const y of [DECK + 0.1, DECK + 2.5, DECK + 3.35]) g.push(box(21.2, 0.1, 0.12, -14, y, 3.27, STEEL));
  for (let z = -5.2; z < 3.3; z += 1.42) g.push(box(0.12, roof(z) - DECK - 0.2, 0.08, -24.64, (roof(z) + DECK - 0.2) / 2, z, STEEL));
  g.push(box(0.12, 0.1, 8.6, -24.66, DECK + 2.5, -1.1, STEEL));
  // Folding doors stand open to the deck, and the harbor office has windows of its own.
  g.push(box(3.4, 2.3, 0.1, -17, DECK + 1.25, 3.24, '#1d2326', 0.2, '#a8743a'), ...[-18.8, -18.55, -15.45, -15.2].map((x) => box(0.06, 2.3, 0.7, x, DECK + 1.25, 3.6, STEEL)));
  for (const x of [15.4, 17.3, 19.2, 21.1]) g.push(...pane(1.6, 2.2, x, DECK + 0.7, 3.3, STEEL, x, glass));
  // A shade of thin blades over the club's doors.
  for (let i = 0; i < 7; i++) g.push(box(22, 0.04, 0.13, -14, DECK + 2.86, 3.6 + i * 0.22, '#7a8286', 0.4));
  // One tilted roof: grey metal on top, pale boards beneath, dark ribs reaching out to the edge.
  const plane = (low: number, high: number, z0: number, z1: number): Point[] => [[z0, roof(z0) + low], [z1, roof(z1) + low], [z1, roof(z1) + high], [z0, roof(z0) + high]];
  g.push(drawn(plane(-0.05, 0.1, -6.5, 7.1), -27.3, 26.9, { color: '#d3c9b2' }), drawn(plane(0.1, 0.4, -6.7, 7.4), -27.6, 27.2, { color: '#7d868a', shine: 0.35 }));
  for (const x of every(54, 1.1, 0.2)) g.push(drawn(plane(0.4, 0.46, -6.7, 7.4), x - 0.24, x - 0.19, { color: '#6b7478', shine: 0.35 }));
  for (const x of every(51, 5.4, 0.4)) g.push(drawn([[3.2, roof(3.2) - 0.42], [7, roof(7) - 0.16], [7, roof(7) - 0.04], [3.2, roof(3.2) - 0.04]], x - 0.09, x + 0.09, { color: STEEL }));
  // Skylights and fans halfway along.
  g.push(drawn(plane(0.4, 1, -3.5, 3.4), 0, 3.4, { color: '#a4abad' }), box(1.7, 1.1, 1.5, 5.1, roof(-2) + 0.9, -2, '#b9bfc0', 0.4), box(1.4, 0.8, 1.2, -1.9, roof(-2.6) + 0.8, -2.6, '#b9bfc0', 0.4));
  // The street side's two screens, bowed like a hull and rising to a point as they go south.
  for (const [from, to, off] of [[-26.6, -0.4, 0], [-2.4, 26, 0.7]]) {
    const n = 7;
    const bow = (x: number) => -6.55 - off - 1.25 * (1 - (x / 27) ** 2);
    for (let k = 0; k < n; k++) {
      const [a, b] = [from + ((to - from) * k) / n, from + ((to - from) * (k + 1)) / n];
      const high = 8.9 - (2.6 * (k + 0.5)) / n;
      const turn = -Math.atan2(bow(b) - bow(a), b - a);
      for (let y = 2.75, r = 0; y < high; y += 0.3, r++) g.push(box(Math.hypot(b - a, bow(b) - bow(a)) + 0.02, 0.17, 0.07, 0, y, 0, wood[(r * 3 + k) % 4]).rotateY(turn).translate((a + b) / 2, 0, (bow(a) + bow(b)) / 2));
      g.push(box(0.1, high - 2.6, 0.14, a + 0.1, (high + 2.6) / 2, bow(a) + 0.14, STEEL));
    }
  }
  // Steel stairs down from the south end of the deck, towards the water.
  for (let i = 0; i < 20; i++) g.push(box(1.7, 0.06, 0.34, -27.2, DECK - 0.09 - i * 0.18, -1.6 + i * 0.32, '#596064'));
  g.push(box(1.9, 0.2, 3.2, -27.1, DECK - 0.1, -3.3, '#8b7a69'), beam([-27.1, 0, -4.6], [-27.1, DECK, -4.6], 0.1, STEEL));
  for (const x of [-28.08, -26.3]) {
    g.push(box(0.09, 0.3, 7.35, 0, 0, 0, STEEL).rotateX(Math.atan2(0.18, 0.32)).translate(x, DECK - 1.88, 1.44));
    for (const y of [0.55, 1]) g.push(beam([x, DECK + y, -1.7], [x, y - 0.05, 4.6], 0.03, '#6d7478'), ...(x < -28 ? [beam([x, DECK + y, -4.9], [x, DECK + y, -1.7], 0.03, '#6d7478')] : []));
    for (let i = 0; i <= 5; i++) g.push(beam([x, DECK - i * 0.71, -1.7 + i * 1.26], [x, DECK + 1 - i * 0.71, -1.7 + i * 1.26], 0.025, '#6d7478'));
  }
  // Tables out on the deck.
  for (const x of [-23.4, -20.6, -12.6, -9.8, -7]) g.push(...table(x, DECK, 4.9, '#2b2e30'), ...stool(x - 0.7, DECK, 4.9), ...stool(x + 0.7, DECK, 5));
  // The flagpole, dressed like a mast.
  g.push(...flag(13.5, -24.5, 0, 8.6, Array.from({ length: 13 }, (_, i) => (i % 2 ? '#f2f0ea' : '#b22d35')), 1.9), box(0.76, 0.6, 0.06, -24.06, 12.95, 8.6, '#27407c'), box(3.4, 0.07, 0.07, -24.5, 10.6, 8.6, '#d9dcdc', 0.5), beam([-22.8, 10.6, 8.6], [-24.5, 13.2, 8.6], 0.015, '#9aa0a2'), beam([-26.2, 10.6, 8.6], [-24.5, 13.2, 8.6], 0.015, '#9aa0a2'));
  // California's flag on one arm and a blue pennant on the other.
  g.push(box(1.4, 0.72, 0.03, -22.1, 10.1, 8.6, '#f4f1e8'), box(1.4, 0.14, 0.035, -22.1, 9.72, 8.6, '#b8372f'), box(0.42, 0.22, 0.04, -22.1, 10.12, 8.6, '#7a4f33'), box(0.13, 0.13, 0.04, -22.62, 10.32, 8.6, '#b8372f'), piece(new THREE.ConeGeometry(0.32, 1.1, 3).rotateZ(-PI / 2).scale(1, 1, 0.06).translate(-25.6, 10.2, 8.6), { color: '#27509a' }));
  const signs = new THREE.Group();
  const sign = (text: string, wide: number, high: number, x: number, y: number, z: number, turn = 0) => {
    const m = letters(text, wide, high, night, '#e9e7e0', '#fff0cc');
    m.position.set(x, y, z);
    m.rotation.y = turn;
    signs.add(m);
  };
  sign('SOUTH BEACH', 4.4, 0.64, -0.6, DECK + 2.2, 3.42);
  sign('YACHT CLUB', 3.9, 0.64, -0.85, DECK + 1.55, 3.42);
  // The harbor's own name, on the end that faces the lawn.
  const end = letters('SOUTH BEACH HARBOR', 7.4, 0.62, night, '#33424a', '#ffe3ac');
  end.position.set(24.82, 2.5, -0.7);
  end.rotation.y = PI / 2;
  signs.add(end);
  const group = new THREE.Group();
  group.add(t.put(g, mid, along), t.put(signs, mid, along));
  return { object: group, instead: [id] };
}

const SPIRAL: Point = [836, -1461];
const TOWER: Point = [833, -1402];

/** The blue playground with a pale spiral, and the tall red steel sculpture on the lawn beside King Street. */
function park(t: Tools): Made {
  const group = new THREE.Group();
  // Follows the lawn's own slight slope by sitting just proud of its highest edge.
  const high = Math.max(...Array.from({ length: 16 }, (_, i) => t.site.ground(SPIRAL[0] + Math.cos((i / 8) * PI) * 11.6, SPIRAL[1] + Math.sin((i / 8) * PI) * 11.6))) - t.site.ground(...SPIRAL);
  const y = high + 0.08;
  const g: Geo[] = [drum(12, 11.9, 1, 0, y - 0.46, 0, '#c9c5b8', 48), drum(11.2, 11.2, 0.1, 0, y + 0.02, 0, '#3f7fa8', 48)];
  for (let i = 0; i < 90; i++) {
    const [a, r] = [i * 0.17, 1 + i * 0.082];
    g.push(box(r * 0.17 + 0.25, 0.03, 0.42, 0, y + 0.08, r, '#dfe6e2').rotateY(a));
  }
  // Low things to climb on.
  for (const [x, z, r, c] of [[4.4, -7, 0.8, '#d2553f'], [-6.4, 5.4, 0.6, '#e8b63a'], [-7.4, -3.6, 0.7, '#5fae9a']] as [number, number, number, string][]) g.push(piece(new THREE.SphereGeometry(r, 16, 8, 0, PI * 2, 0, PI / 2).translate(x, y + 0.06, z), { color: c }));
  group.add(t.put(g, SPIRAL, [1, 0]));
  // Three legs of red steel meeting high up, with a crown that catches the wind.
  const red = '#c5281f';
  const s: Geo[] = [];
  for (let i = 0; i < 3; i++) {
    const a = (i / 3) * PI * 2 + 0.4;
    const [c, d] = [Math.cos(a), Math.sin(a)];
    s.push(beam([c * 4.6, -0.6, d * 4.6], [-c * 0.7, 15.5, -d * 0.7], 0.27, red, 0.3), drum(0.6, 0.6, 0.3, c * 4.6, 0.1, d * 4.6, '#8f8b82', 12));
  }
  s.push(beam([0, 12, 0], [0, 18.4, 0], 0.2, red, 0.3), piece(new THREE.TorusGeometry(1.7, 0.2, 8, 24, PI * 1.55).rotateX(0.35).translate(0, 18.6, 0), { color: red, shine: 0.3 }), beam([-2.6, 17.6, 0.4], [2.7, 19.7, -0.4], 0.17, red, 0.3), beam([0.3, 17.4, -2.2], [-0.3, 19.6, 2.2], 0.17, red, 0.3));
  group.add(t.put(s, TOWER, [1, 0]));
  return { object: group };
}

export const SOUTH_BEACH: Sight[] = [
  { city: SF, from: HOME, at: [883, -663], size: 26, make: hiDive },
  { city: SF, from: HOME, at: [897, -709], size: 26, make: reds },
  { city: SF, from: HOME, at: [854, -1354], size: 26, make: frankies },
  { city: SF, from: HOME, at: [968, -484], size: 130, make: pier26 },
  { city: SF, from: HOME, at: [980, -606], size: 115, make: pier28 },
  { city: SF, from: HOME, at: [980, -1243], size: 160, make: pier38 },
  { city: SF, from: HOME, at: [985, -1319], size: 80, make: pier40 },
  { city: SF, from: HOME, at: [858, -1380], size: 90, make: small },
  { city: SF, from: HOME, at: [845, -1514], size: 45, clear: [[845, -1514, 10], [847, -1530, 10], [849, -1546, 11], [844, -1498, 9]], make: harborBuilding },
  { city: SF, from: HOME, at: [836, -1435], size: 60, clear: [[...SPIRAL, 13], [...TOWER, 7]], bare: [[...SPIRAL, 12.4]], make: park },
];
