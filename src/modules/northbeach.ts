import * as THREE from 'three';
import { contains } from '../geo/geometry.ts';
import type { Point, Shop } from '../geo/types.ts';
import { merge, piece } from '../scene/shapes.ts';
import { bush, leafy } from './flora.ts';
import { blocksOf, inBlocks } from './fronts.ts';
import { box, collar, cornice, drum, gable, type Geo, lancet, letters, type Made, type Tools } from './landmarks.ts';
import MAP from './north-beach.json' with { type: 'json' };
import { Scatter, type Spot } from './scatter.ts';
import { lathe, type Sight } from './sights.ts';
import { arch, buildingOf, chance, every, mass, middle, pane, pillar, sides } from './walls.ts';

/**
 * North Beach: the corner of Broadway and Columbus, the churches, Washington Square, and the stairs and gardens of
 * Telegraph Hill. Shapes and colours come from freely licensed photographs, and positions from OpenStreetMap.
 */
const PI = Math.PI;
const SF = 'San Francisco';
const HOME: [number, number] = [37.7936, -122.3975];
const DARK = '#23262a';

export interface Wall {
  /** Middle of the wall, and the way it faces. */
  at: Point;
  out: Point;
  length: number;
  /** Height of the pavement in front, from the bottom of the building. */
  low: number;
}
type Dress = (w: Wall, i: number) => Geo[];

/** A building from the map, redrawn on its own outline. Heights count from the ground at its middle. */
export class House {
  group = new THREE.Group();
  id: string;
  ring: Point[];
  mid: Point;
  base: number;
  top: number;
  private rings: Point[][];
  private geos: Geo[] = [];
  private t: Tools;

  constructor(t: Tools, id: string) {
    const b = buildingOf(t.features, id);
    if (!b) throw new Error(`${id} isn’t on the map.`);
    this.t = t;
    this.id = id;
    this.rings = b.rings;
    this.ring = b.rings[0];
    this.mid = middle(this.ring);
    this.base = t.site.ground(...this.mid);
    this.top = (b.ground ?? this.base) + b.height - this.base;
  }
  add(...g: Geo[]): this {
    this.geos.push(...g);
    return this;
  }
  solid(low: number, high: number, color: string, grow = 0): this {
    return this.add(mass(this.rings, this.mid, low, high, color, grow));
  }
  walls(dress: Dress): this {
    return this.add(...sides(this.ring, this.mid, (length, i, at, out) => dress({ at, out, length, low: this.low(at, out) }, i)));
  }
  private low = (at: Point, out: Point) => this.t.site.ground(at[0] + out[0], at[1] + out[1]) - this.base;
  /** The longest wall that faces roughly this way. */
  facing(east: number, north: number): Wall {
    let best: Wall | null = null;
    sides(this.ring, this.mid, (length, _, at, out) => {
      if ((out[0] * east + out[1] * north) / Math.hypot(east, north) > 0.8 && (!best || length > best.length)) best = { at, out, length, low: this.low(at, out) };
      return [];
    });
    if (!best) throw new Error(`${this.id} has no wall that way.`);
    return best;
  }
  /** Hangs something on a wall: x along it, y up from the bottom of the building, z out. */
  hang(o: THREE.Object3D, { at, out }: Wall, x: number, y: number, z: number, turn = 0): this {
    o.rotation.y = Math.atan2(out[0], -out[1]) + turn;
    o.position.set(at[0] - out[1] * x + out[0] * z, this.base + y, -(at[1] + out[0] * x + out[1] * z));
    this.group.add(o);
    return this;
  }
  done(more: Partial<Made> = {}): Made {
    for (const g of this.geos) g.translate(this.mid[0], this.base, -this.mid[1]);
    this.group.add(inBlocks([{ at: this.mid, geos: this.geos }], this.t.stone));
    return { object: this.group, instead: [this.id], ...more };
  }
}
export const looks = (w: Wall, east: number, north: number, least = 0.8) => (w.out[0] * east + w.out[1] * north) / Math.hypot(east, north) > least;

/** A painted or printed panel. `lit` is how brightly it shows after dark. */
export function picture(wide: number, high: number, night: { value: number }, draw: (g: CanvasRenderingContext2D, w: number, h: number) => void, { lit = 0.12, clear = false, detail = 64 } = {}): THREE.Mesh {
  const c = document.createElement('canvas');
  const scale = Math.min(detail, 1024 / Math.max(wide, high));
  [c.width, c.height] = [Math.round(wide * scale), Math.round(high * scale)];
  const g = c.getContext('2d')!;
  draw(g, c.width, c.height);
  const map = new THREE.CanvasTexture(c);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 8;
  const m = new THREE.MeshStandardMaterial({ map, emissiveMap: map, emissive: '#ffffff', roughness: 0.75, transparent: clear, alphaTest: clear ? 0.1 : 0 });
  m.onBeforeRender = () => (m.emissiveIntensity = night.value * lit);
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(wide, high), m);
  mesh.receiveShadow = true;
  return mesh;
}
/** Words on a board. */
const board = (text: string, wide: number, high: number, night: { value: number }, back: string, color: string, { font = 'Georgia, serif', lit = 0.7, weight = 700 } = {}) =>
  picture(wide, high, night, (g, w, h) => {
    g.fillStyle = back;
    g.fillRect(0, 0, w, h);
    g.fillStyle = color;
    [g.textAlign, g.textBaseline] = ['center', 'middle'];
    let size = h * 0.74;
    g.font = `${weight} ${size}px ${font}`;
    size = Math.min(size, (size * w * 0.94) / g.measureText(text).width);
    g.font = `${weight} ${size}px ${font}`;
    g.fillText(text, w / 2, h * 0.54);
  }, { lit, detail: 160 });
/** A sign that stands out from a wall, its letters one above another on both sides. */
function blade(text: string, wide: number, high: number, night: { value: number }, back: string, color: string): THREE.Group {
  const group = new THREE.Group();
  const face = picture(wide, high, night, (g, w, h) => {
    g.fillStyle = back;
    g.fillRect(0, 0, w, h);
    g.strokeStyle = g.fillStyle = color;
    g.lineWidth = w * 0.04;
    g.strokeRect(w * 0.07, w * 0.07, w * 0.86, h - w * 0.14);
    [g.textAlign, g.textBaseline] = ['center', 'middle'];
    const step = (h - w * 0.5) / text.length;
    g.font = `800 ${Math.min(step * 0.92, w * 0.8)}px Gabarito Variable, Gabarito, sans-serif`;
    [...text].forEach((x, i) => g.fillText(x, w / 2, w * 0.25 + step * (i + 0.53)));
  }, { lit: 1.3 });
  const other = face.clone();
  face.position.z = 0.17;
  other.position.z = -0.17;
  other.rotation.y = PI;
  const edge = new THREE.Mesh(new THREE.BoxGeometry(wide, high, 0.32), new THREE.MeshStandardMaterial({ color: back, roughness: 0.5 }));
  edge.castShadow = true;
  group.add(face, other, edge);
  return group;
}
/** A striped or plain cloth awning, sloping out from the wall. */
const awning = (wide: number, x: number, y: number, deep: number, colors: string[], z = 0): Geo[] => {
  const n = colors.length > 1 ? Math.max(4, Math.round(wide / 0.32)) : 1;
  return Array.from({ length: n }, (_, i) => {
    const at = x - wide / 2 + (wide * (i + 0.5)) / n;
    return [piece(new THREE.BoxGeometry(wide / n, 0.05, deep * 1.1).rotateX(0.45).translate(at, y, z + deep / 2), { color: colors[i % colors.length] }), box(wide / n, 0.28, 0.04, at, y - deep * 0.24 - 0.14, z + deep * 0.99, colors[i % colors.length])];
  }).flat();
};
/** Shop windows with a low wall below and small panes above. */
const shopfront = (length: number, low: number, high: number, frame: string, base: string): Geo[] => [
  box(length, high, 0.14, 0, low + high / 2 - 0.05, 0.02, frame), box(length, 0.7, 0.2, 0, low + 0.25, 0.06, base),
  ...every(length, 2.1, 0.25).map((x) => piece(new THREE.PlaneGeometry(1.75, high - 1.25).translate(x, low + 0.6 + (high - 1.15) / 2, 0.12), { color: '#3b474c', shine: 0.75, glow: '#c98f4a' })),
];
/** The same on a wall of any width, down to the side of a bay. */
const glazed = (length: number, low: number, high: number, frame: string, base: string): Geo[] => length > 2.6 ? shopfront(length, low, high, frame, base) : [
  box(length, high, 0.14, 0, low + high / 2 - 0.05, 0.02, frame), box(length, 0.7, 0.2, 0, low + 0.25, 0.06, base),
  ...(length > 0.7 ? [piece(new THREE.PlaneGeometry(length - 0.35, high - 1.25).translate(0, low + 0.6 + (high - 1.15) / 2, 0.12), { color: '#3b474c', shine: 0.75, glow: '#c98f4a' })] : []),
];
const windows = ({ length }: Wall, from: number, floors: number, tall: number, frame: string, seed: number, [w, h] = [1.1, 1.8], gap = 2.5): Geo[] =>
  every(length, gap, 0.5).flatMap((x) => Array.from({ length: floors }, (_, f) => pane(w, h, x, from + f * tall, 0.02, frame, seed + f * 5 + x)).flat());

/** City Lights: salmon plaster over a black leaded shopfront, on its sharp corner with Kerouac Alley. */
function cityLights(t: Tools): Made {
  const { night } = t.site;
  const h = new House(t, 'way/32858754');
  const [wall, trim] = ['#c4796a', '#dc9c88'];
  h.solid(-6, h.top, wall).solid(h.top, h.top + 0.1, '#5a5650', -0.4);
  const front = h.facing(0.66, 0.75);
  h.walls((w, i) => {
    const g: Geo[] = [box(w.length + 0.1, 0.55, 0.3, 0, h.top - 0.25, 0.1, trim), box(w.length, 0.16, 0.42, 0, h.top + 0.05, 0.14, trim)];
    if (looks(w, 0.66, 0.75) || w.length < 3) {
      const y = w.low;
      g.push(...shopfront(w.length, y, 3, DARK, '#3a3230'));
      // Tall leaded lights over the shop, a pointed head to every pane.
      g.push(box(w.length, 1.75, 0.16, 0, y + 3.95, 0.02, DARK), box(w.length, 0.16, 0.34, 0, y + 3.05, 0.1, DARK), piece(new THREE.PlaneGeometry(w.length - 0.3, 1.45).translate(0, y + 3.95, 0.12), { color: '#8fa9ba', shine: 0.8, glow: '#b5854a' }));
      for (const x of every(w.length, 0.36, 0.15)) g.push(box(0.035, 1.45, 0.04, x, y + 3.95, 0.14, DARK), ...[-1, 1].map((s) => box(0.03, 0.27, 0.04, 0, 0, 0, DARK).rotateZ(s * 0.75).translate(x + 0.09 * s, y + 4.52, 0.14)));
      for (const x of every(w.length, 1.85, 0.6)) if (h.top - y > 8) g.push(...pane(1.15, 1.75, x, y + 6.15, 0.02, '#3a2f2c', i + x), box(1.5, 0.2, 0.2, x, y + 8.05, 0.08, trim));
    } else if (looks(w, 0.17, -0.98)) for (const x of every(w.length, 3.2, 1)) g.push(...pane(1.1, 1.7, x, w.low + 5.9, 0.02, '#3a2f2c', x));
    return g;
  });
  h.hang(board('CITY LIGHTS  Booksellers', front.length - 1, 0.95, night, '#ece6d2', '#2c3f6b'), front, 0, front.low + 5.32, 0.16);
  const alley = h.facing(0.17, -0.98);
  // Painted on the alley wall: the valleys and people of Taniperla.
  h.hang(picture(alley.length - 2.6, 5, night, (g, w, y) => {
    const sky = g.createLinearGradient(0, 0, 0, y);
    [['#2f6fb5', 0], ['#4fa3cf', 0.45], ['#2a7f8e', 1]].forEach(([c, s]) => sky.addColorStop(s as number, c as string));
    g.fillStyle = sky;
    g.fillRect(0, 0, w, y);
    ['#2f7d4a', '#d98b2f', '#3f9a58', '#1f5f7a'].forEach((c, k) => {
      g.fillStyle = c;
      g.beginPath();
      g.moveTo(0, y);
      for (let x = 0; x <= w; x += 8) g.lineTo(x, y * (0.34 + k * 0.17) + Math.sin(x / (w * 0.07) + k * 2) * y * 0.07);
      g.lineTo(w, y);
      g.fill();
    });
    g.fillStyle = '#f2c33c';
    g.beginPath();
    g.arc(w * 0.72, y * 0.17, y * 0.1, 0, 7);
    g.fill();
    for (let k = 0; k < 26; k++) {
      const [x, z] = [w * (0.03 + chance(k) * 0.94), y * (0.55 + chance(k + 9) * 0.36)];
      g.fillStyle = ['#c8372d', '#f4efe0', '#e8a02f', '#7b3fa0', '#20242c'][k % 5];
      g.fillRect(x, z, y * 0.05, y * 0.11);
      g.fillStyle = '#7a4b32';
      g.beginPath();
      g.arc(x + y * 0.025, z - y * 0.02, y * 0.026, 0, 7);
      g.fill();
    }
  }), alley, -1, alley.low + 2.9, 0.06);
  const tall = picture(0.75, 5.8, night, (g, w, y) => {
    g.fillStyle = '#f0cf2e';
    g.fillRect(0, 0, w, y);
    g.translate(w / 2, y / 2);
    g.rotate(PI / 2);
    g.fillStyle = '#1d1c1a';
    [g.textAlign, g.textBaseline] = ['center', 'middle'];
    g.font = `800 ${w * 0.7}px Gabarito Variable, Gabarito, sans-serif`;
    g.fillText('CITY LIGHTS BOOKS', 0, w * 0.04, y * 0.94);
  }, { lit: 0.5 });
  return h.hang(tall, alley, alley.length / 2 - 0.9, alley.low + 4.3, 0.08).done();
}

/** Vesuvio, in the Cavalli Building: yellow plaster, round-headed windows and little balconies, over coloured glass. */
function vesuvio(t: Tools): Made {
  const { night } = t.site;
  const [wall, trim] = ['#e2cd9c', '#f0e8d2'];
  const h = new House(t, 'way/35537202');
  h.solid(-6, h.top, wall).solid(h.top, h.top + 0.1, '#6a655a', -0.4);
  const front = h.facing(0.66, 0.75);
  h.walls((w) => {
    const street = looks(w, 0.66, 0.75);
    if (!street && !looks(w, -0.16, 0.98)) return [];
    const y = w.low;
    const g: Geo[] = [...cornice(w.length, h.top - 0.7, 0.1, trim, 0.6), box(w.length, 0.9, 0.24, 0, h.top + 0.45, 0, wall), box(w.length, 0.14, 0.34, 0, h.top + 0.95, 0, trim), box(w.length, 0.3, 0.3, 0, y + 4.55, 0.1, trim)];
    g.push(...shopfront(w.length, y, 2.6, '#1f4a43', '#26564e'), box(w.length, 0.5, 0.26, 0, y + 2.85, 0.06, '#2c5a4c'));
    // A band of small windows lights the balcony inside.
    g.push(box(w.length, 1.35, 0.12, 0, y + 3.75, 0.03, trim));
    for (const x of every(w.length, 1.15, 0.2)) g.push(piece(new THREE.PlaneGeometry(0.95, 1.05).translate(x, y + 3.75, 0.11), { color: '#4d6f8e', shine: 0.7, glow: '#b07a3c' }));
    every(w.length, street ? 3.3 : 3.6, 0.3).forEach((x, i) => {
      const grand = i % 2 === 0;
      g.push(...arch(grand ? 1.5 : 1.05, grand ? 2.9 : 2.2, x, y + 5.3, 0.04, '#34424a', '#f5ecd0', '#8a6632'), box(0.07, grand ? 2.6 : 2, 0.05, x, y + 6.5, 0.1, trim), box(grand ? 1.5 : 1, 0.07, 0.05, x, y + 6.7, 0.1, trim));
      for (const s of [-1, 1]) g.push(...pillar(3.9, 0.13, x + s * (grand ? 1.15 : 0.9), y + 4.75, 0.16, trim, 8));
      if (grand) g.push(piece(new THREE.CylinderGeometry(1.45, 1.1, 0.3, 18, 1, false, -PI / 2, PI).translate(x, y + 5, 0.05), { color: trim }), ...Array.from({ length: 9 }, (_, j) => (j / 8) * PI).map((a) => drum(0.05, 0.08, 0.7, x + Math.cos(a) * 1.35, y + 5.5, Math.sin(a) * 1.35, '#f3ecd8', 5)), piece(new THREE.TorusGeometry(1.36, 0.09, 5, 18, PI).rotateX(PI / 2).translate(x, y + 5.9, 0.05), { color: '#f3ecd8' }));
    });
    return g;
  });
    h.hang(picture(3.6, 1.1, night, (g, w, y) => {
      // Coloured glass, leaded into a name.
      for (let i = 0; i < 24; i++) for (let j = 0; j < 7; j++) {
        g.fillStyle = ['#27508f', '#b43a32', '#2f7f56', '#d59a2c', '#5a3f8a', '#2c7f9a'][Math.floor(chance(i * 7 + j) * 6)];
        g.fillRect((i * w) / 24, (j * y) / 7, w / 24 - 1, y / 7 - 1);
      }
      g.fillStyle = '#f4ead0';
      [g.textAlign, g.textBaseline] = ['center', 'middle'];
      g.font = `800 ${y * 0.72}px Georgia, serif`;
      g.fillText('VESUVIO', w / 2, y * 0.55, w * 0.92);
    }, { lit: 1.1 }), front, 0, front.low + 3.75, 0.14);
    h.hang(blade('VESUVIO', 0.6, 2.2, night, '#2a221c', '#e8b23c'), front, -front.length / 2 + 0.6, front.low + 5.6, 1, PI / 2);
  return h.done();
}

/** The Condor: brick arches with striped awnings under white upper floors, and the long sign on the corner. */
function condor(t: Tools): Made {
  const { night } = t.site;
  const h = new House(t, 'relation/12657661');
  const [white, brick, grey] = ['#e6e3da', '#8f635a', '#6d6f70'];
  h.top = Math.max(h.top, 13);
  h.solid(-6, h.top, white).solid(h.top, h.top + 0.1, '#5a5650', -0.4);
  h.walls((w) => {
    const [columbus, broadway] = [looks(w, -0.66, -0.75), looks(w, 0.1, -1, 0.9)];
    if (!columbus && !broadway) return [];
    // The pavement climbs, so each stretch is set out from where it stands.
    const high = Math.max(w.low, 0) + 4.4;
    const g: Geo[] = [box(w.length, high - w.low + 1.6, 0.22, 0, (high + w.low - 1.6) / 2, 0.02, brick), box(w.length + 0.2, 0.45, 0.4, 0, high + 0.1, 0.12, grey), ...cornice(w.length, h.top - 0.7, 0.1, grey, 0.8)];
    const spots = every(w.length, 3, 0.2);
    for (const x of spots.length ? spots : [0]) {
      const y = t.site.ground(w.at[0] - w.out[1] * x + w.out[0], w.at[1] + w.out[0] * x + w.out[1]) - h.base;
      g.push(...arch(1.9, 2.8, x, y + 0.5, 0.12, '#2b2320', '#5f2f29', '#c98042'), ...awning(2.2, x, y + 3.05, 0.9, ['#c9a46a', '#f0e6cf'], 0.15));
      for (const f of [0, 1]) g.push(...pane(1.15, 1.9, x, high + 0.9 + f * 3.4, 0.02, '#4f5354', x + f * 9));
    }
    return g;
  });
  const front = h.facing(0.1, -1);
  // It stands out from the very corner, higher than the roof.
  const sign = blade('CONDOR', 1.7, 11.5, night, '#33363a', '#e2b64a');
  return h.hang(sign, front, -front.length / 2 - 0.4, front.low + 10.6, 1, PI / 2 - 0.55).done();
}

/** The Jazz Mural, painted by Bill Weber in 1987 across two sides of a pale blue-green corner building. */
function jazzMural(t: Tools): Made {
  const { night } = t.site;
  const h = new House(t, 'way/206629811');
  const [wall, trim] = ['#9cc3c1', '#c9b26a'];
  h.solid(-6, h.top, wall).solid(h.top, h.top + 0.1, '#5a5650', -0.4);
  h.walls((w, i) => {
    if (!looks(w, 0.15, -1) && !looks(w, 1, 0.15) && !looks(w, 0.66, 0.75)) return [];
    const g: Geo[] = [...cornice(w.length, h.top - 0.6, 0.1, trim, 0.8)];
    if (w.length < 4) return g;
    g.push(...shopfront(w.length, w.low, 2.9, '#e9e6dc', '#cfcabd'), ...awning(w.length, 0, w.low + 3.25, 1.2, ['#b3392f'], 0.1));
    const floors = Math.max(1, Math.floor((h.top - w.low - 4.6) / 3.05));
    for (const x of every(w.length, 2.3, 0.5)) for (let f = 0; f < floors; f++) g.push(...pane(1, 1.7, x, w.low + 4.6 + f * 3.05, 0.08, '#dfe6e2', i * 7 + f * 3 + x));
    if (looks(w, 0.15, -1)) for (let f = 1; f < 3; f++) g.push(box(3.4, 0.07, 1, 0, w.low + 3.9 + f * 3.05, 0.6, '#d5dcd9'), box(3.4, 0.05, 0.05, 0, w.low + 4.8 + f * 3.05, 1.08, '#d5dcd9'), ...every(3.4, 0.28, 0).map((x) => box(0.03, 0.9, 0.03, x, w.low + 4.35 + f * 3.05, 1.08, '#d5dcd9')));
    return g;
  });
  const paint = (side: number) => (g: CanvasRenderingContext2D, w: number, y: number) => {
    g.fillStyle = '#9cc3c1';
    g.fillRect(0, 0, w, y);
    g.fillStyle = '#7fb0b4';
    for (let k = 0; k < 14; k++) g.fillRect((k * w) / 14, y * (0.45 + chance(k + side) * 0.3), w / 15, y);
    const player = (x: number, z: number, s: number, coat: string, horn: string, lean: number) => {
      g.save();
      g.translate(x * w, z * y);
      g.rotate(lean);
      g.scale(s * y, s * y);
      g.fillStyle = coat;
      g.beginPath();
      g.moveTo(-0.17, 0.6);
      g.quadraticCurveTo(-0.24, 0.05, -0.08, 0);
      g.lineTo(0.08, 0);
      g.quadraticCurveTo(0.24, 0.05, 0.17, 0.6);
      g.fill();
      g.fillStyle = '#f1ece0';
      g.beginPath();
      g.moveTo(-0.045, 0);
      g.lineTo(0.045, 0);
      g.lineTo(0, 0.17);
      g.fill();
      g.fillStyle = side ? '#8a5b41' : '#c99a78';
      g.beginPath();
      g.ellipse(0, -0.09, 0.07, 0.095, 0, 0, 7);
      g.fill();
      g.strokeStyle = horn;
      g.lineWidth = 0.035;
      g.beginPath();
      g.moveTo(0.02, -0.04);
      g.lineTo(0.24, 0.32);
      g.stroke();
      g.restore();
    };
    if (side) {
      // The keys of a piano run right across.
      for (let k = 0; k < 24; k++) {
        g.fillStyle = '#f5f2e8';
        g.fillRect((k * w) / 24, y * 0.74, w / 24 - 1, y * 0.2);
        if (k % 7 !== 2 && k % 7 !== 6) {
          g.fillStyle = '#1c1d20';
          g.fillRect(((k + 0.66) * w) / 24, y * 0.74, w / 40, y * 0.12);
        }
      }
      player(0.3, 0.3, 0.62, '#23262d', '#1a1a1c', 0.08);
      player(0.72, 0.36, 0.55, '#3b4152', '#d5a63a', -0.12);
    } else {
      player(0.2, 0.42, 0.5, '#23262d', '#1a1a1c', 0.1);
      player(0.82, 0.4, 0.5, '#6d2f2c', '#d5a63a', -0.1);
      for (const [x, r] of [[0.5, 0.15], [0.41, 0.09], [0.6, 0.1]]) {
        g.fillStyle = '#b5392f';
        g.beginPath();
        g.arc(x * w, y * 0.8, r * y, 0, 7);
        g.fill();
        g.fillStyle = '#f3eee0';
        g.beginPath();
        g.arc(x * w, y * 0.8, r * y * 0.84, 0, 7);
        g.fill();
      }
    }
  };
  [h.facing(0.15, -1), h.facing(1, 0.15)].forEach((w, side) => {
    const high = h.top - w.low - 4.7;
    h.hang(picture(w.length - 0.2, high, night, paint(side), { lit: 0.13 }), w, 0, w.low + 4 + high / 2, 0.05);
  });
  return h.done();
}

/** Language of the Birds: 23 lit books that take off from the plaza, shedding words on the pavement. */
function books({ site, stone }: Tools): Made {
  const group = new THREE.Group();
  const at: Point = [-843.5, 484.5];
  const base = site.ground(...at);
  const g: Geo[] = [];
  const posts: Point[] = [[-849, 487], [-838, 480.5], [-841, 491]];
  for (const [e, n] of posts) g.push(drum(0.09, 0.06, 9.4, e, 4.7, -n, '#5d6467', 10, 0.5), drum(0.2, 0.17, 0.35, e, 0.17, -n, '#5d6467', 10, 0.4));
  posts.forEach((a, i) => {
    const b = posts[(i + 1) % posts.length];
    const [p, q] = [new THREE.Vector3(a[0], 9.2, -a[1]), new THREE.Vector3(b[0], 9.2, -b[1])];
    const line = new THREE.QuadraticBezierCurve3(p, p.clone().add(q).multiplyScalar(0.5).setY(8.7), q);
    g.push(piece(new THREE.TubeGeometry(line, 10, 0.012, 4), { color: '#4b5154' }));
  });
  for (let k = 0; k < 23; k++) {
    // Set out on a sunflower's spiral, so no two touch.
    const [a, r] = [k * 2.4, Math.sqrt((k + 0.5) / 23) * 4.1];
    const [x, y, z] = [at[0] + Math.cos(a) * r, 5.1 + chance(k * 3) * 2.9, -at[1] + Math.sin(a) * r * 0.75];
    const wide = 0.42 + chance(k + 40) * 0.22;
    const lift = 0.3 + chance(k + 7) * 0.75;
    const turn = 0.6 + (chance(k + 20) - 0.5) * 1.4;
    const leaves: Geo[] = [];
    for (const s of [-1, 1]) for (let j = 0; j < 3; j++) leaves.push(piece(new THREE.BoxGeometry(wide, 0.018, wide * 1.35).translate((s * wide) / 2, 0, 0).rotateZ(s * lift * (1 - j * 0.28)), { color: j ? '#f2efe4' : '#dfe6ea', shine: 0.5, glow: ['#fff0c8', '#cfe6ff', '#ffe0e8'][k % 3] }));
    g.push(...leaves.map((q) => q.rotateX((chance(k + 3) - 0.5) * 0.7).rotateY(turn).translate(x, y, z)), box(0.012, 8.9 - y, 0.012, x, (y + 8.9) / 2, z, '#6a7073'));
  }
  group.add(inBlocks([{ at, geos: g.map((q) => q.translate(0, base, 0)) }], stone));
  const words = ['wind', 'parole', 'howl', '詩', 'libro', 'night', 'sogni', 'song', 'mar', '鳥', 'street', 'luna'];
  words.forEach((text, k) => {
    const [a, r] = [k * 2.4 + 1, 1 + (k / words.length) * 2.9];
    const [e, n] = [at[0] + Math.cos(a) * r, at[1] + Math.sin(a) * r];
    const word = picture(0.95, 0.34, site.night, (c, w, y) => {
      c.fillStyle = '#4b4742';
      [c.textAlign, c.textBaseline] = ['center', 'middle'];
      c.font = `italic 600 ${y * 0.72}px Georgia, serif`;
      c.fillText(text, w / 2, y / 2, w * 0.95);
    }, { clear: true, lit: 0, detail: 130 });
    word.rotation.set(-PI / 2, 0, chance(k) * 6);
    word.position.set(e, site.floor(e, n) + 0.03, -n);
    group.add(word);
  });
  return { object: group };
}

/** St Francis of Assisi, 1860: two white battlemented towers on walls that came through the fire of 1906. */
function saintFrancis(t: Tools): Made {
  const h = new House(t, 'way/32610420');
  const white = '#f1f0ea';
  const south = h.facing(0.16, -1);
  const low = south.low;
  h.solid(-6, low + 12.5, white).solid(low + 12.5, low + 12.9, '#d9d7cd', 0.25);
  h.walls((w) => (looks(w, 0.16, -1) || w.length < 4 ? [] : every(w.length, 4.2, 1).flatMap((x) => [...lancet(1.3, 6, x, w.low + 4.2, 0.02, '#7a5a30', '#2a3138'), box(0.6, 10.5, 0.7, x + 2.1, w.low + 5.2, 0.2, white)])));
  // Laid out from the middle of the front: x along Vallejo Street, z towards it.
  const F: Point = [-898.6, 580.6];
  const turn = Math.atan2(0.16, 0.987);
  const g: Geo[] = [];
  const tower = (x: number): Geo[] => {
    const s = 5.6;
    const list: Geo[] = [box(s, 31, s, 0, 9.5, 0, white)];
    const face: Geo[] = [
      ...lancet(1.5, 5.2, 0, 17.6, s / 2 + 0.03, '#8a6a3a', '#20242a'), ...lancet(1.2, 4, 0, 9.4, s / 2 + 0.03, '#7a5a30', '#2a3138'),
      ...Array.from({ length: 9 }, (_, i) => box(1.3, 0.07, 0.12, 0, 18 + i * 0.45, s / 2 + 0.12, '#d3d2cb')),
      ...[15.6, 7.9, 24.6].map((y) => box(s + 0.5, 0.3, 0.4, 0, y, s / 2 + 0.05, white)),
      ...every(s, 1.05, 0.1).map((q) => box(0.58, 0.75, 0.35, q, 25.35, s / 2 - 0.1, white)),
    ];
    for (let k = 0; k < 4; k++) list.push(...face.map((q) => q.clone().rotateY((k * PI) / 2)));
    for (const [a, b] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) list.push(box(0.95, 34, 0.95, (a * s) / 2, 9.5, (b * s) / 2, white), piece(new THREE.ConeGeometry(0.62, 3.6, 4).rotateY(PI / 4).translate((a * s) / 2, 28.3, (b * s) / 2), { color: white }), piece(new THREE.SphereGeometry(0.16, 8, 6).translate((a * s) / 2, 30.2, (b * s) / 2), { color: '#d8b04a', shine: 0.7 }));
    list.push(box(0.13, 2, 0.13, 0, 26.6, 0, '#d8b04a', 0.7), box(1, 0.13, 0.13, 0, 27, 0, '#d8b04a', 0.7));
    return list.map((q) => q.translate(x, 0, -2.4));
  };
  g.push(...tower(-7), ...tower(7.2));
  const peak = new THREE.Shape([[-4.6, -2], [4.7, -2], [4.7, 15.2], [0, 20.4], [-4.6, 15.2]].map(([x, y]) => new THREE.Vector2(x, y)));
  g.push(piece(new THREE.ExtrudeGeometry(peak, { depth: 0.8, bevelEnabled: false }).translate(0, 0, -0.7), { color: white }));
  for (const s of [-1, 1]) g.push(box(7.2, 0.4, 1.2, 0, 0, 0, white).rotateZ(-s * 0.84).translate(s * 2.4, 18, -0.1));
  g.push(piece(new THREE.CircleGeometry(1.05, 24).translate(0, 16.4, 0.15), { color: '#28303a', shine: 0.6, glow: '#8a6a3a' }), piece(new THREE.TorusGeometry(1.1, 0.16, 6, 24).translate(0, 16.4, 0.15), { color: white }), ...Array.from({ length: 6 }, (_, i) => box(0.08, 2.1, 0.08, 0, 0, 0, white).rotateZ((i / 6) * PI).translate(0, 16.4, 0.2)));
  g.push(...lancet(2, 5, 0, 8.6, 0.1, '#8a6a3a', '#28303a'), box(0.14, 2, 0.14, 0, 21.3, -0.1, '#d8b04a', 0.7), box(1, 0.14, 0.14, 0, 21.6, -0.1, '#d8b04a', 0.7));
  for (const x of [-3.1, 0, 3.1]) g.push(...lancet(2, x ? 4.4 : 5.2, x, 1.5, 0.15, '#6a4a26', '#231f1d'), box(0.3, 5, 0.4, x - 1.35, 4, 0.2, white), box(0.3, 5, 0.4, x + 1.35, 4, 0.2, white));
  g.push(...Array.from({ length: 7 }, (_, i) => box(9, 0.2, 2.2 - i * 0.3, 0, 0.1 + i * 0.2, 1.1 - i * 0.15, '#cfccc2')));
  for (const x of [-7, 7.2]) g.push(...lancet(1.7, 3.4, x, 0.4, 0.45, '#6a4a26', '#3a2a22'));
  // The long roof behind the towers.
  g.push(gable(34, 12, 5, 12.9, '#7d6a5c').rotateY(PI / 2).translate(0, 0, -21), box(12, 1, 34, 0, 12.6, -21, white));
  h.add(...g.map((q) => q.rotateY(turn).translate(F[0] - h.mid[0], low, h.mid[1] - F[1])));
  return h.done();
}

/** Saints Peter and Paul, 1924: one great round doorway, a wheel window, and lacework spires 58 metres up. */
function peterAndPaul(t: Tools): Made {
  const [stone, pale, dark] = ['#e3dac6', '#efe8d8', '#2b2723'];
  const g: Geo[] = [];
  const own = 'way/29902626';
  // Laid out from the middle of the front, z towards the square.
  g.push(box(31.6, 17, 22, 0, 8.5, -14.5, stone), box(17, 26, 44, 0, 13, -25.5, stone), box(40, 16, 30, -3.5, 8, -36, stone), gable(46, 18, 6.5, 26, '#a5694c').rotateY(PI / 2).translate(0, 0, -24));
  for (const s of [-1, 1]) for (let k = 0; k < 6; k++) g.push(...arch(1.7, 4.5, 0, 19, 0, dark, pale, '#8a6632').map((q) => q.rotateY((s * PI) / 2).translate(s * 8.55, 0, -8 - k * 6)));
  const wall = new THREE.Shape([[-16.2, 0], [16.2, 0], [16.2, 26], [8.2, 26], [0, 33], [-8.2, 26], [-16.2, 26]].map(([x, y]) => new THREE.Vector2(x, y)));
  const door = new THREE.Path();
  door.moveTo(-4.6, 0).lineTo(4.6, 0).lineTo(4.6, 6).absarc(0, 6, 4.6, 0, PI, false).lineTo(-4.6, 0);
  wall.holes.push(door);
  g.push(piece(new THREE.ExtrudeGeometry(wall, { depth: 1.6, bevelEnabled: false, curveSegments: 24 }).translate(0, 0, -1.6), { color: pale }));
  // Rings of carved stone step back to the door.
  for (let k = 0; k < 5; k++) {
    const r = 4.75 - k * 0.42;
    const z = -0.05 - k * 0.42;
    g.push(piece(new THREE.TorusGeometry(r, 0.24, 7, 28, PI).translate(0, 6, z), { color: k % 2 ? stone : pale }));
    for (const s of [-1, 1]) g.push(drum(0.22, 0.2, 5.8, s * r, 3.1, z, k % 2 ? stone : pale, 9), box(0.6, 0.4, 0.6, s * r, 6, z, stone));
  }
  g.push(box(9.6, 11, 0.3, 0, 5.5, -2.4, '#b9ab8c'), box(3.4, 5.4, 0.3, 0, 3, -2.2, '#3f2a1c', 0.2), box(0.1, 5.4, 0.1, 0, 3, -2, '#20150e'), box(4.4, 0.5, 0.5, 0, 5.9, -2.1, pale), piece(new THREE.CircleGeometry(1.1, 20, 0, PI).translate(0, 6.6, -2.2), { color: '#4a6a8a', shine: 0.4, glow: '#6a7a8a' }));
  for (const s of [-1, 1]) {
    g.push(...arch(2.6, 5, s * 12, 0.9, 0.05, '#3f2a1c', stone), piece(new THREE.TorusGeometry(1.85, 0.2, 6, 28).translate(s * 12, 9.6, 0.05), { color: stone }), piece(new THREE.TorusGeometry(1.1, 0.12, 6, 24).translate(s * 12, 9.6, 0.05), { color: stone }));
    for (const x of [7.9, 16]) g.push(box(0.8, 26, 0.5, s * x, 13, 0.15, pale));
  }
  // A gallery of little arches from side to side.
  g.push(box(32.6, 0.4, 0.7, 0, 12.6, 0.2, pale), box(32.6, 0.4, 0.8, 0, 16, 0.25, pale));
  for (const x of every(32, 1.15, 0.3)) g.push(...arch(0.72, 2.4, x, 12.9, 0.04, '#6b6253', pale), drum(0.09, 0.09, 1.9, x + 0.57, 13.9, 0.2, pale, 6));
  // The wheel window.
  g.push(piece(new THREE.CircleGeometry(3.1, 40).translate(0, 20.6, 0.06), { color: '#26303a', shine: 0.6, glow: '#6d6a8a' }), piece(new THREE.TorusGeometry(3.2, 0.3, 8, 40).translate(0, 20.6, 0.1), { color: pale }), piece(new THREE.TorusGeometry(0.7, 0.16, 6, 24).translate(0, 20.6, 0.14), { color: pale }));
  for (let k = 0; k < 12; k++) {
    const a = (k / 12) * PI * 2;
    g.push(box(0.16, 2.2, 0.14, 0, 0, 0, pale).rotateZ(a).translate(-Math.sin(a) * 1.75, 20.6 + Math.cos(a) * 1.75, 0.12), piece(new THREE.TorusGeometry(0.42, 0.09, 5, 12).translate(Math.sin(a + PI / 12) * 2.55, 20.6 + Math.cos(a + PI / 12) * 2.55, 0.12), { color: pale }));
  }
  for (const s of [-1, 1]) {
    const slope = Math.atan2(7, 8.2);
    g.push(box(11, 0.5, 2, 0, 0, 0, pale).rotateZ(-s * slope).translate(s * 4.1, 29.6, -0.7));
    for (let k = 1; k < 8; k++) g.push(box(0.4, 0.8, 0.3, s * k, 32 - (k * 7) / 8.2, 0.1, stone));
  }
  g.push(box(0.25, 2.8, 0.25, 0, 34.6, -0.7, '#d8b04a', 0.6), box(1.6, 0.25, 0.25, 0, 35.1, -0.7, '#d8b04a', 0.6));
  const tower = (): Geo[] => {
    const list: Geo[] = [box(8, 27.5, 8, 0, 13.7, 0, pale), box(5.6, 9.4, 5.6, 0, 31, 0, pale)];
    const face: Geo[] = [
      gable(0.7, 8, 3.6, 27.2, pale).rotateY(PI / 2).translate(0, 0, 3.7), piece(new THREE.CircleGeometry(0.55, 16).translate(0, 28.5, 4.1), { color: dark }),
      ...arch(2.7, 6, 0, 29.4, 2.86, dark, pale, '#9a7440'), drum(0.12, 0.12, 4.2, -0.5, 31.5, 3, pale, 6), drum(0.12, 0.12, 4.2, 0.5, 31.5, 3, pale, 6), box(6.2, 0.4, 0.5, 0, 35.7, 2.8, pale),
    ];
    for (let k = 0; k < 4; k++) list.push(...face.map((q) => q.clone().rotateY((k * PI) / 2)));
    for (const [a, b] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) list.push(
      drum(0.8, 0.8, 5, a * 3.4, 30, b * 3.4, pale, 8), piece(new THREE.ConeGeometry(0.95, 3.4, 8).translate(a * 3.4, 34.2, b * 3.4), { color: stone }), drum(0.45, 0.45, 2.6, a * 2.2, 37.2, b * 2.2, pale, 8), piece(new THREE.ConeGeometry(0.55, 2.2, 8).translate(a * 2.2, 39.6, b * 2.2), { color: stone }));
    // Two open lanterns, one on another, then the spire.
    for (const [r, y, tall] of [[2.1, 36, 5.6], [1.35, 42.4, 4]]) {
      list.push(drum(r * 0.72, r * 0.72, tall, 0, y + tall / 2, 0, dark, 8), drum(r * 1.12, r * 1.12, 0.4, 0, y + 0.1, 0, pale, 8), drum(r * 1.05, r * 1.18, 0.6, 0, y + tall, 0, pale, 8));
      for (let k = 0; k < 8; k++) {
        const a = ((k + 0.5) / 8) * PI * 2;
        list.push(drum(r * 0.12, r * 0.12, tall, Math.cos(a) * r, y + tall / 2, Math.sin(a) * r, pale, 6), piece(new THREE.TorusGeometry(r * 0.3, r * 0.08, 4, 8, PI).translate(0, y + tall - r * 0.5, r * 0.95).rotateY((k / 8) * PI * 2), { color: pale }));
      }
    }
    list.push(piece(new THREE.ConeGeometry(1.45, 9, 8).translate(0, 51.4, 0), { color: stone }), ...[0, 1, 2, 3].map((k) => drum(1.2 - k * 0.25, 1.2 - k * 0.25, 0.2, 0, 48.6 + k * 1.7, 0, pale, 8)), box(0.16, 2.6, 0.16, 0, 56.8, 0, '#d8b04a', 0.7), box(1.2, 0.16, 0.16, 0, 57.2, 0, '#d8b04a', 0.7));
    return list;
  };
  for (const s of [-1, 1]) g.push(...tower().map((q) => q.translate(s * 12, 0, -4.1)));
  // The left tower carries a clock.
  g.push(piece(new THREE.CircleGeometry(0.95, 24).translate(-12, 36.3, -1), { color: '#f3eee0', glow: '#ffe0a0' }), piece(new THREE.TorusGeometry(1, 0.12, 6, 24).translate(-12, 36.3, -1), { color: stone }), box(0.08, 0.7, 0.05, -12, 36.6, -0.95, dark), box(0.5, 0.08, 0.05, -11.8, 36.3, -0.95, dark));
  g.push(...[0, 1, 2, 3, 4].map((i) => box(17 - i * 0.6, 0.2, 4.6 - i * 0.75, 0, 0.1 + i * 0.18, 2.3 - i * 0.37, '#c9c4b6')));
  return { object: t.put(g, [-1116.8, 863.3], [0.988, 0.158]), instead: [own] };
}

/** The Sentinel Building, 1907: a flatiron sheathed in green copper, with a round tower on its corner. */
function sentinel(t: Tools): Made {
  const { night } = t.site;
  const h = new House(t, 'way/288485994');
  const [copper, pale, deep, tile] = ['#617d71', '#93a89b', '#3f5048', '#dcdad0'];
  const top = 25.4;
  h.solid(-4, 4.4, '#241f1f').solid(4.4, top, tile).solid(top, top + 0.1, '#5d5a54', -0.4);
  h.walls((w) => {
    if (w.length < 5) return [];
    const g: Geo[] = [box(w.length, 0.5, 0.5, 0, 4.6, 0.2, copper)];
    g.push(...shopfront(w.length, w.low, 3.4, '#241f1f', '#1a1616'), ...awning(w.length - 0.4, 0, w.low + 3.3, 1.7, ['#9c2430'], 0.1));
    if (looks(w, 0.1, -1)) return [...g, ...windows(w, 5.4, 5, 3.4, copper, 3)];
    // Copper bays from the first floor to the sixth, and round-headed windows above.
    const n = Math.max(2, Math.floor(w.length / 4.6));
    for (let k = 0; k < n; k++) {
      const x = ((k + 0.5) / n - 0.5) * (w.length - 1.4) + (looks(w, -1, 0.17) ? -0.7 : 0.7);
      const bay = [[-1.6, 0], [-1.05, 0.95], [1.05, 0.95], [1.6, 0]] as const;
      const s = new THREE.Shape(bay.map(([a, b]) => new THREE.Vector2(a, -b)));
      g.push(piece(new THREE.ExtrudeGeometry(s, { depth: 17.4, bevelEnabled: false }).rotateX(-PI / 2).translate(x, 4.7, 0), { color: copper }));
      for (let f = 0; f < 5; f++) {
        const y = 5.7 + f * 3.4;
        for (const [at, z, turn, wide] of [[0, 0.97, 0, 1.7], [-1.35, 0.5, -1.05, 0.75], [1.35, 0.5, 1.05, 0.75]]) g.push(...pane(wide, 2, 0, 0, 0, pale, x + f * 3 + at).map((q) => q.rotateY(turn).translate(x + at, y, z)));
        g.push(box(2.3, 0.2, 0.2, x, y - 0.55, 1, pale), box(2.4, 0.16, 0.3, x, y + 2.45, 0.98, deep));
      }
      g.push(box(3.4, 0.35, 1.3, x, 22.2, 0.5, pale));
      if (k < n - 1) for (let f = 0; f < 5; f++) g.push(box(0.12, 2.4, 0.1, x + w.length / n / 2, 6.9 + f * 3.4, 0.06, '#c5c3b8'));
      g.push(...arch(2.1, 2.3, x, 22.5, 0.04, '#33424a', copper, '#8a6632'));
    }
    g.push(...cornice(w.length, top - 0.4, 0.2, copper, 1.1), ...every(w.length, 0.8, 0.2).map((x) => box(0.22, 0.45, 0.6, x, top - 0.65, 0.35, deep)));
    return g;
  });
  // The corner tower.
  const [tx, tz] = [-669.6 - h.mid[0], h.mid[1] - 334];
  const g: Geo[] = [drum(2.75, 2.75, 24.8, 0, 16.8, 0, copper, 24), drum(2.6, 2.6, 8, 0, 0.6, 0, '#241f1f', 24)];
  for (let f = 0; f < 7; f++) {
    const y = 5.6 + f * 3.4;
    g.push(drum(2.95, 2.95, 0.22, 0, y - 0.75, 0, pale, 24), drum(2.9, 2.9, 0.16, 0, y + 2.2, 0, deep, 24));
    for (let k = 0; k < 8; k++) g.push(...pane(1.25, 1.95, 0, 0, 2.72, pale, f * 9 + k).map((q) => q.rotateY((k / 8) * PI * 2 + 0.2).translate(0, y, 0)));
  }
  g.push(...collar(2.75, 28.7, copper, 0.95, 24), lathe([[1.95, 29.5], [1.95, 31.2], [2.3, 31.4], [2.15, 31.8], [2.05, 32.6], [1.7, 34], [0.95, 35.2], [0.65, 35.7]], deep, 24, 0.25, undefined), lathe([[0.7, 35.6], [1, 35.9], [0.75, 36.2], [0.55, 37], [0.85, 37.3], [0.4, 37.7], [0.3, 38.6], [0.55, 38.9], [0.12, 39.5], [0.05, 42]], pale, 14, 0.3));
  g.push(...Array.from({ length: 10 }, (_, k) => piece(new THREE.PlaneGeometry(0.8, 1).translate(0, 30.4, 1.98).rotateY((k / 10) * PI * 2), { color: '#3a4a46', shine: 0.5, glow: '#8fd8b0' })), piece(new THREE.TorusGeometry(3.3, 0.06, 5, 28).rotateX(PI / 2).translate(0, 4.2, 0), { color: '#9c2430' }));
  g.push(piece(new THREE.ConeGeometry(4.2, 1.1, 24, 1, true).translate(0, 3.5, 0), { color: '#9c2430' }));
  h.add(...g.map((q) => q.translate(tx, 0, tz)));
  const front = h.facing(0.66, 0.75);
  h.hang(board('CAFE ZOETROPE', 4.6, 0.42, night, '#9c2430', '#f1d9a0'), front, 2, front.low + 2.95, 1.92);
  return { ...h.done(), instead: [h.id, 'way/1092161846'] };
}

/** Club Fugazi, built in 1913 for the Italian community: a deep porch behind stone piers, with lanterns and black doors. */
function fugazi(t: Tools): Made {
  const { night } = t.site;
  const h = new House(t, 'way/32866034');
  const [wall, trim, joint] = ['#d8cba6', '#f1ead6', '#b3a783'];
  const w = h.facing(0.16, -1);
  const y = w.low;
  const [deep, high] = [2.6, 4.7];
  h.solid(-6, y + high, '#cfc5a8', -deep).solid(y + high, h.top, '#cfc5a8').solid(h.top, h.top + 0.1, '#5a5650', -0.4);
  h.walls((x) => {
    if (x.at !== w.at && !looks(x, 0.16, -1)) return [box(x.length, y + high + 6, 0.24, 0, (y + high - 6) / 2, -0.12, '#cfc5a8')];
    const L = x.length;
    const up = h.top - y - high + 1;
    const g: Geo[] = [box(L, up, 0.25, 0, y + high + up / 2, 0, wall), ...cornice(L, h.top - 0.9, 0.15, trim, 1), box(L, 0.4, 0.5, 0, y + high + 0.4, 0.2, trim)];
    for (const q of [-4.6, 0, 4.6]) g.push(...pane(2, 2.4, q, y + 6.2, 0.14, trim, q + 4), ...arch(1.9, 3.1, q, y + 10.1, 0.14, '#33404a', trim, '#8a6632'));
    // Square piers of coursed stone on heavy feet, and the porch behind them.
    for (const q of [-6.9, -2.3, 2.3, 6.9]) {
      g.push(box(1.05, high, 0.9, q, y + high / 2, -0.32, wall), box(1.25, 1.3, 1.1, q, y + 0.6, -0.32, '#cbbd97'), box(1.3, 0.16, 1.16, q, y + 1.3, -0.32, trim), box(1.3, 0.28, 1.16, q, y + high - 0.2, -0.32, trim));
      for (let c = 0; c < 5; c++) g.push(box(1.06, 0.03, 0.91, q, y + 1.85 + c * 0.5, -0.32, joint));
    }
    for (const s of [-1, 1]) g.push(box(Math.max(0.1, L / 2 - 7.4), high, 0.9, s * (L / 2 + 7.4) / 2, y + high / 2, -0.32, wall));
    g.push(box(L - 0.4, high, 0.12, 0, y + high / 2, -deep - 0.04, '#e3d8b8'), box(L - 0.4, 0.12, deep, 0, y + high - 0.02, -deep / 2, trim));
    for (let c = 0; c < 5; c++) g.push(box(3.5, 0.17 * (c + 1), 0.32, 0, y + (0.17 * (c + 1)) / 2, -0.7 - c * 0.32, '#cdc7b8'));
    g.push(box(2.9, 3.4, 0.14, 0, y + 2.5, -deep + 0.1, '#17171a'), box(0.03, 2.4, 0.03, 0, y + 2.05, -deep + 0.19, '#3a3a3e'), ...[-0.14, 0.14].map((q) => box(0.05, 0.55, 0.06, q, y + 1.95, -deep + 0.21, '#c79a3b', 0.9)));
    // Iron railings across the side bays.
    for (const q of [-4.6, 4.6]) {
      g.push(...every(3.5, 0.17, 0.08).map((d) => box(0.03, 2.4, 0.03, q + d, y + 1.25, -0.3, '#1b1c1f')), ...[0.3, 2.1].map((d) => box(3.5, 0.05, 0.05, q, y + d, -0.3, '#1b1c1f')));
      g.push(...[...'ab'].map((_, d) => piece(new THREE.IcosahedronGeometry(0.34 - d * 0.05, 1).translate(Math.sign(q) * 1.45, y + 1.35 + d * 0.62, -0.95), { color: '#3f6136' })), drum(0.24, 0.2, 0.6, Math.sign(q) * 1.45, y + 0.6, -0.95, '#3b3a38', 14));
    }
    // Green bronze lanterns, posters in black frames, and a lamp hung in the porch.
    for (const s of [-2.3, 2.3]) {
      g.push(box(0.1, 0.12, 0.5, s, y + 3.05, 0.35, '#4d7d72'), drum(0.17, 0.12, 0.5, s, y + 3.4, 0.55, '#4d7d72', 6), drum(0.12, 0.12, 0.34, s, y + 3.42, 0.56, '#fff0c4', 6, 0.2), piece(new THREE.CylinderGeometry(0.15, 0.13, 0.36, 6).translate(s, y + 3.42, 0.55), { color: '#fff0c4', glow: '#ffd98a' }), drum(0.02, 0.2, 0.2, s, y + 3.74, 0.55, '#4d7d72', 6));
      g.push(box(0.72, 1.35, 0.08, s, y + 2.15, 0.16, '#17171a'), piece(new THREE.PlaneGeometry(0.56, 1.15).translate(s, y + 2.15, 0.21), { color: s < 0 ? '#c5452f' : '#2f6f8f', glow: '#6a4a30' }));
    }
    g.push(box(0.03, 0.6, 0.03, 0, y + high - 0.35, -1.1, '#1b1c1f'), piece(new THREE.CylinderGeometry(0.2, 0.15, 0.5, 6).translate(0, y + high - 0.85, -1.1), { color: '#ffe9b0', glow: '#ffcf78' }));
    // Steve Silver, who ran Beach Blanket Babylon here, in bronze on a black plinth.
    g.push(box(0.6, 1.25, 0.6, 3.6, y + 0.6, 0.3, '#2c2d31', 0.6), drum(0.2, 0.26, 0.24, 3.6, y + 1.34, 0.3, '#8a5a34', 14, 0.6), piece(new THREE.SphereGeometry(0.15, 14, 12).scale(0.9, 1.2, 1).translate(3.6, y + 1.62, 0.3), { color: '#8a5a34', shine: 0.6 }));
    return g;
  });
  return h.hang(picture(2.3, 0.3, night, (g, a, b) => {
    g.fillStyle = '#17171a';
    g.fillRect(0, 0, a, b);
    g.fillStyle = '#c9a052';
    [g.textAlign, g.textBaseline] = ['center', 'middle'];
    g.font = `500 ${b * 0.7}px Georgia, serif`;
    g.fillText('CLUB  FUGAZI', a / 2, b * 0.55, a * 0.95);
  }, { lit: 0.9, detail: 220 }), w, 0, y + 3.75, -deep + 0.19).done();
}

/** Puts pieces on a wall that stays as it is, x along it and z out from it. */
const against = (g: Geo[], at: Point, turn: number, up: number): Geo[] => g.map((q) => q.rotateY(PI - (turn * PI) / 180).translate(at[0], up, -at[1]));

/** The Stinking Rose, the garlic restaurant: black tiles under a long painted sign. */
function stinkingRose(t: Tools): Made {
  const { night } = t.site;
  const [at, turn] = [[-940.9, 604] as Point, 221];
  const a = (turn * PI) / 180;
  const up = t.site.floor(at[0] + Math.sin(a) * 1.5, at[1] + Math.cos(a) * 1.5);
  const g: Geo[] = [box(11.4, 3.9, 0.2, 0, 1.55, 0.06, '#1b1d20', 0.6), box(11.4, 2.9, 0.26, 0, 4.95, 0.08, '#1d2430')];
  for (let k = 0; k < 7; k++) g.push(box(11.4, 0.015, 0.01, 0, 0.1 + k * 0.15, 0.165, '#4a4d52'));
  for (const [x, w] of [[-3.7, 3], [2.9, 3.6]]) g.push(piece(new THREE.PlaneGeometry(w, 1.65).translate(x, 1.75, 0.17), { color: '#3b474c', shine: 0.8, glow: '#d59a4e' }), ...every(w, 0.5, 0).map((q) => box(0.46, 0.34, 0.03, x + q, 2.86, 0.17, '#5d686b', 0.6, '#a0773e')));
  g.push(box(1.7, 2.7, 0.04, -1.2, 1.35, 0.17, '#2a1a18', 0.3, '#8a4a2a'), box(1, 2.4, 0.05, 0.35, 1.2, 0.17, '#3b474c', 0.7, '#c98f4a'), ...awning(1.2, 0.35, 2.95, 0.7, ['#1f5a48', '#2c2f30'], 0.16));
  // The green canopy that runs out over the pavement.
  g.push(box(1.9, 0.12, 2.5, -1.2, 2.95, 1.4, '#1f5a48'), box(1.94, 0.26, 0.05, -1.2, 2.82, 2.65, '#1f5a48'), ...[-0.9, 0.9].map((x) => box(0.05, 0.26, 2.5, -1.2 + x, 2.82, 1.4, '#1f5a48')), ...[-0.85, 0.85].map((x) => drum(0.04, 0.05, 2.9, -1.2 + x, 1.45, 2.55, '#1f5a48', 10)));
  const object = new THREE.Group();
  object.add(inBlocks([{ at, geos: against(g, at, turn, up) }], t.stone));
  const sign = picture(11.2, 2.7, night, (c, w, h) => {
    c.fillStyle = '#a32027';
    c.fillRect(0, 0, w, h);
    for (const [inset, color, wide] of [[0.025, '#e6c65a', 0.03], [0.07, '#2a2440', 0.02], [0.095, '#e6c65a', 0.008]] as const) {
      c.strokeStyle = color;
      c.lineWidth = h * wide;
      c.strokeRect(h * inset, h * inset, w - h * inset * 2, h - h * inset * 2);
    }
    // A green ribbon that rises in the middle, with the name along it.
    const rise = (x: number) => h * 0.45 - Math.sin(x * PI) * h * 0.13;
    c.beginPath();
    for (let k = 0; k <= 40; k++) c.lineTo(w * (0.06 + (k / 40) * 0.88), rise(k / 40) - h * 0.2);
    for (let k = 40; k >= 0; k--) c.lineTo(w * (0.06 + (k / 40) * 0.88), rise(k / 40) + h * 0.2);
    c.closePath();
    c.fillStyle = '#1f8272';
    c.fill();
    c.strokeStyle = '#10362f';
    c.lineWidth = h * 0.015;
    c.stroke();
    [c.textAlign, c.textBaseline] = ['center', 'middle'];
    const name = 'THE STINKING ROSE';
    c.font = `800 ${h * 0.34}px "Rockwell", Georgia, serif`;
    const sizes = [...name].map((q) => c.measureText(q).width);
    const all = sizes.reduce((p, q) => p + q, 0);
    let x = 0;
    [...name].forEach((q, k) => {
      const m = (x + sizes[k] / 2) / all;
      x += sizes[k];
      c.save();
      c.translate(w * (0.09 + m * 0.82), rise((m * 0.82 + 0.03) / 0.88));
      c.rotate(Math.atan2(-Math.cos(m * PI) * PI * h * 0.13, w * 0.88));
      c.scale(Math.min(1.3, (w * 0.8) / all), 1);
      c.fillStyle = '#1d1a18';
      c.fillText(q, h * 0.02, h * 0.025);
      c.fillStyle = '#f0d980';
      c.fillText(q, 0, 0);
      c.restore();
    });
    c.fillStyle = '#f3dfb6';
    c.beginPath();
    c.ellipse(w / 2, h * 0.74, w * 0.13, h * 0.13, 0, 0, 7);
    c.fill();
    c.fillStyle = '#5a1a1c';
    c.font = `italic 600 ${h * 0.12}px Georgia, serif`;
    c.fillText('A Garlic Restaurant', w / 2, h * 0.75, w * 0.24);
    // Bulbs of garlic in the lower corners.
    for (const q of [0.07, 0.93]) {
      c.fillStyle = '#f2ead6';
      c.beginPath();
      c.ellipse(w * q, h * 0.8, h * 0.1, h * 0.085, 0, 0, 7);
      c.moveTo(w * q - h * 0.03, h * 0.73);
      c.lineTo(w * q, h * 0.62);
      c.lineTo(w * q + h * 0.03, h * 0.73);
      c.fill();
    }
  }, { lit: 0.6, detail: 100 });
  sign.rotation.y = PI - a;
  sign.position.set(at[0] + Math.sin(a) * 0.24, up + 4.95, -at[1] - Math.cos(a) * 0.24);
  object.add(sign);
  return { object };
}

/** Buildings drawn in this file, which have their own shopfronts. */
const REDRAWN = new Set(['way/260942544', 'way/70077928', 'way/161843742', 'way/70948785', 'way/70948786', 'way/35065740', 'way/182919854', 'relation/12657661', 'way/937954552', 'way/937954553', 'way/1395041690', 'way/307077936', 'way/262435071', 'way/148666773', 'way/206629810', 'way/206629811', 'way/260958974', 'way/262076706', 'way/262079667', 'way/288485994', 'way/288487235', 'way/32610420', 'way/32611696', 'way/32858591', 'way/32858754', 'way/32866034', 'way/35537202']);
/** Golden Boy Pizza: a red awning, and a hand that points the way in. */
function goldenBoy(t: Tools): Made {
  const { night } = t.site;
  const [at, turn] = [[-931.3, 679.1] as Point, 171];
  const a = (turn * PI) / 180;
  const up = t.site.floor(at[0] + Math.sin(a) * 1.5, at[1] + Math.cos(a) * 1.5);
  const object = new THREE.Group();
  const put = (o: THREE.Object3D, x: number, y: number, z: number, spin = 0) => {
    o.rotation.y = PI - a + spin;
    o.position.set(at[0] - Math.cos(a) * x + Math.sin(a) * z, up + y, -at[1] - Math.sin(a) * x - Math.cos(a) * z);
    object.add(o);
  };
  object.add(inBlocks([{ at, geos: against(awning(4.8, 0, 2.95, 1.2, ['#b3262b'], 0.12), at, turn, up) }], t.stone));
  put(board('GOLDEN BOY PIZZA', 3.4, 0.26, night, '#b3262b', '#f7eed8', { lit: 0.8 }), 0, 2.53, 1.36);
  const hand = (flip: boolean) => picture(2, 1.1, night, (g, w, h) => {
    if (flip) g.setTransform(-1, 0, 0, 1, w, 0);
    g.fillStyle = '#ecd9a8';
    g.strokeStyle = '#4a3220';
    g.lineWidth = h * 0.025;
    // A cuff, a fist, and one long finger.
    g.beginPath();
    g.roundRect(w * 0.03, h * 0.22, w * 0.12, h * 0.62, h * 0.05);
    g.roundRect(w * 0.13, h * 0.26, w * 0.5, h * 0.54, h * 0.16);
    g.roundRect(w * 0.5, h * 0.27, w * 0.47, h * 0.2, h * 0.1);
    g.roundRect(w * 0.3, h * 0.1, w * 0.26, h * 0.24, h * 0.1);
    g.stroke();
    g.fill();
    if (flip) g.setTransform(1, 0, 0, 1, 0, 0);
    g.fillStyle = '#a8242a';
    [g.textAlign, g.textBaseline] = ['center', 'middle'];
    g.font = `800 ${h * 0.17}px Georgia, serif`;
    const x = flip ? w * 0.63 : w * 0.37;
    g.fillText('GOLDEN BOY', x, h * 0.45, w * 0.44);
    g.fillText('PIZZA', x, h * 0.65, w * 0.4);
  }, { clear: true, lit: 0.8, detail: 200 });
  put(hand(false), -2.2, 4.1, 1.75, PI / 2);
  put(hand(true), -2.24, 4.1, 1.75, -PI / 2);
  return { object };
}

/** Paint for shop woodwork: the frame, then the panel under the glass. */
const PAINT: [string, string][] = [['#23402f', '#1a3226'], ['#6e2226', '#551a1e'], ['#22324c', '#1a273c'], ['#25262a', '#33353a'], ['#5a3c26', '#472f1e'], ['#d9cfb6', '#8d8670'], ['#3c6a78', '#2f5460'], ['#e3ddd0', '#5d6a5c'], ['#7a5a2c', '#5f4520']];
const GOODS: Record<string, string[]> = {
  bakery: ['#c98a45', '#e0b878', '#a8672f'], pastry: ['#f0dcc0', '#e6a8b0', '#c98a45'], greengrocer: ['#5f9a3c', '#d2502e', '#e6a52a'], supermarket: ['#5f9a3c', '#d2502e', '#e6a52a'], alcohol: ['#3f5a34', '#7a3a24', '#c9a24a'], wine: ['#3f5a34', '#5a1f2c', '#c9a24a'],
  books: ['#8a3a30', '#2f4f6f', '#d8c89a'], florist: ['#d25a8a', '#e6a52a', '#5f9a3c'], garden_centre: ['#4f8a3c', '#6fa04a', '#a8653a'], clothes: ['#7a8a9a', '#c9b8a0', '#8a4a4a'], butcher: ['#a83a34', '#d99a8a', '#f0e6da'], deli: ['#a3563f', '#d9b765', '#8f4334'],
};
const WARES = ['#b9a58a', '#8a6a4a', '#d8cdb6'];
/** What stands behind the glass, and what the front is made of, follows from what the shop sells. */
function front(s: Shop, wide: number, seed: number): Geo[] {
  const bar = s.kind === 'bar' || s.kind === 'pub';
  const eats = bar || /restaurant|cafe|fast_food|ice_cream/.test(s.kind);
  const plain = /bank|pharmacy/.test(s.kind) || /laundry|dry_cleaning|beauty|hairdresser/.test(s.sells ?? '');
  const [frame, foot] = plain ? ['#c9ccca', '#9da3a4'] : bar ? PAINT[Math.floor(chance(seed) * 5)] : PAINT[Math.floor(chance(seed) * PAINT.length)];
  const high = 2.72;
  const side = chance(seed + 1) < 0.5 ? -1 : 1;
  const way = 1.05;
  const glass = wide - way - 0.55;
  const [door, mid] = [side * (wide / 2 - 0.2 - way / 2), -side * (way / 2 + 0.02)];
  const sill = bar ? 1.05 : eats ? 0.7 : 0.45;
  const light = bar ? '#a5602c' : plain ? '#8b9496' : '#dca55a';
  const g: Geo[] = [
    // A dark backing with a painted frame round it.
    box(wide, high + 0.3, 0.06, 0, high / 2 - 0.15, 0.03, '#23282b'), ...[-wide / 2 + 0.09, wide / 2 - 0.09, door - side * (way / 2 + 0.07)].map((x) => box(0.17, high + 0.3, 0.2, x, high / 2 - 0.15, 0.09, frame)),
    box(wide, 0.17, 0.24, 0, high - 0.08, 0.1, frame), box(glass + 0.1, sill + 0.3, 0.17, mid, sill / 2 - 0.15, 0.08, foot), box(glass + 0.14, 0.07, 0.27, mid, sill + 0.03, 0.1, frame), box(wide - 0.2, 0.08, 0.13, 0, 2.18, 0.1, frame),
    // The glass, the small panes above it, and the door.
    piece(new THREE.PlaneGeometry(glass, 2.14 - sill).translate(mid, (2.14 + sill) / 2, 0.075), { color: '#3f4b50', shine: 0.8, glow: light }),
    piece(new THREE.PlaneGeometry(wide - 0.3, 0.36).translate(0, 2.4, 0.075), { color: '#59686c', shine: 0.7, glow: light }), ...every(wide - 0.3, 0.55, 0).map((x) => box(0.035, 0.36, 0.05, x + 0.27, 2.4, 0.09, frame)),
    box(way - 0.06, 2.12, 0.07, door, 1.06, 0.07, bar ? foot : frame), piece(new THREE.PlaneGeometry(way - 0.36, bar ? 0.6 : 1.35).translate(door, bar ? 1.6 : 1.3, 0.112), { color: '#3f4b50', shine: 0.8, glow: light }), box(0.04, 0.34, 0.06, door - side * 0.4, 1.05, 0.13, '#c79a3b', 0.9),
  ];
  const n = Math.max(1, Math.round(glass / 1.3));
  for (let k = 1; k < n; k++) g.push(box(0.055, 2.14 - sill, 0.09, mid - glass / 2 + (glass * k) / n, (2.14 + sill) / 2, 0.09, frame));
  // Panels under the glass.
  for (let k = 0; k < n; k++) g.push(box(glass / n - 0.24, sill * 0.5, 0.03, mid - glass / 2 + (glass * (k + 0.5)) / n, sill / 2, 0.17, frame));
  if (eats && !bar) {
    // Half-curtains on a brass rail, and the menu by the door.
    if (chance(seed + 3) > 0.45) g.push(box(glass - 0.1, 0.42, 0.012, mid, sill + 0.28, 0.085, chance(seed + 4) > 0.5 ? '#efe9dc' : '#a8463c'), box(glass - 0.06, 0.025, 0.03, mid, sill + 0.5, 0.095, '#c79a3b', 0.9));
    g.push(box(0.3, 0.42, 0.05, door - side * (way / 2 + 0.07), 1.5, 0.21, '#1d1d1f'), box(0.23, 0.34, 0.02, door - side * (way / 2 + 0.07), 1.5, 0.24, '#f2ecdd', 0.3, '#a89468'));
  } else if (!eats && !plain) {
    const wares = GOODS[s.sells ?? ''] ?? WARES;
    for (const [row, y] of [sill + 0.08, sill + 0.68].entries()) {
      if (row) g.push(box(glass - 0.1, 0.03, 0.02, mid, y - 0.02, 0.085, '#8a7a62'));
      const m = Math.floor(glass / 0.24);
      for (let k = 0; k < m; k++) if (chance(seed + row * 31 + k) > 0.2) {
        const tall = 0.14 + chance(seed + row * 17 + k * 3) * 0.26;
        g.push(box(0.17, tall, 0.025, mid - glass / 2 + (glass * (k + 0.5)) / m, y + tall / 2, 0.09, wares[(k + row) % wares.length]));
      }
    }
  } else if (bar) {
    // A small neon sign in the window: OPEN, seen as a glowing oval.
    g.push(piece(new THREE.TorusGeometry(0.2, 0.018, 6, 24).scale(1.5, 0.8, 1).translate(mid, 1.72, 0.12), { color: '#e2574a', glow: '#ff4a3a' }), piece(new THREE.BoxGeometry(0.36, 0.035, 0.02).translate(mid, 1.72, 0.12), { color: '#7fb8e0', glow: '#5ab8ff' }));
  }
  return g;
}

/** Painted wooden fronts for the shops the map knows, each on its own stretch of wall. */
function* shopfronts(t: Tools): Generator<void, Made> {
  const { site, stone, shops, features } = t;
  const drawn = features.buildings.filter((b) => REDRAWN.has(b.id));
  const inside = (s: Shop) => {
    const a = (s.turn * PI) / 180;
    const p: Point = [s.at[0] - Math.sin(a) * 1.5, s.at[1] - Math.cos(a) * 1.5];
    return drawn.some((b) => contains(b.rings[0], ...p));
  };
  const ours = shops.filter((s) => !s.signed && !s.building && s.at[0] > -1270 && s.at[0] < -780 && s.at[1] > 470 && s.at[1] < 900 && !/^(the stinking rose|caffe trieste)$/i.test(s.name) && !inside(s));
  const pieces: { at: Point; geos: Geo[] }[] = [];
  for (const [i, s] of ours.entries()) {
    // Next-door shops share the wall between them.
    const beside = Math.min(...ours.filter((o) => o !== s && o.turn === s.turn).map((o) => Math.hypot(o.at[0] - s.at[0], o.at[1] - s.at[1])));
    const wide = Math.min(s.width, beside - 0.1);
    if (wide < 2.5) continue;
    const a = (s.turn * PI) / 180;
    pieces.push({ at: s.at, geos: against(front(s, wide, i * 13 + Math.round(-s.at[0])), s.at, s.turn, site.floor(s.at[0] + Math.sin(a) * 1.2, s.at[1] + Math.cos(a) * 1.2)) });
    if (i % 12 === 11) yield;
  }
  return { object: yield* blocksOf(pieces, stone) };
}

/** Strings of bulbs, back and forth over upper Grant Avenue. */
function grantLights(t: Tools): Made {
  const line = t.features.roads.filter((r) => r.name === 'Grant Avenue').flatMap((r) => r.points).filter(([, n]) => n > 583 && n < 775).sort((a, b) => a[1] - b[1]);
  const at = (n: number): Point => {
    const k = Math.max(1, line.findIndex((p) => p[1] >= n));
    const [a, b] = [line[k - 1], line[k]];
    const m = (n - a[1]) / (b[1] - a[1] || 1);
    return [a[0] + (b[0] - a[0]) * m, n];
  };
  const g: { at: Point; geos: Geo[] }[] = [];
  if (line.length > 1) for (let n = line[0][1] + 1, side = 1; n + 13 < line.at(-1)![1]; n += 13, side = -side) {
    const ends = [[n, side], [n + 13, -side]].map(([y, s]) => {
      const p = at(y);
      return new THREE.Vector3(p[0] + s * 6.6, t.site.ground(...p) + 6.6, -p[1] + s * 1);
    });
    const low = ends[0].clone().lerp(ends[1], 0.5).setY((ends[0].y + ends[1].y) / 2 - 1.5);
    const wire = new THREE.QuadraticBezierCurve3(ends[0], low, ends[1]);
    const geos = [piece(new THREE.TubeGeometry(wire, 12, 0.012, 3), { color: '#26282b' })];
    for (let k = 1; k < 26; k++) {
      const p = wire.getPoint(k / 26);
      geos.push(piece(new THREE.IcosahedronGeometry(0.055, 0).translate(p.x, p.y - 0.07, p.z), { color: '#fff3d4', glow: '#ffdf9c' }));
    }
    g.push({ at: at(n), geos });
  }
  return { object: inBlocks(g, t.stone) };
}

/** A flat sign that stands out from a wall and reads the same from both sides. */
function flag(wide: number, high: number, night: { value: number }, draw: (g: CanvasRenderingContext2D, w: number, h: number) => void, lit = 1.2): THREE.Group {
  const group = new THREE.Group();
  const face = picture(wide, high, night, draw, { clear: true, lit, detail: 100 });
  const other = face.clone();
  face.position.z = 0.13;
  other.position.z = -0.13;
  other.rotation.y = PI;
  group.add(face, other);
  return group;
}
/** Letters one above another, centred on x. */
function down(g: CanvasRenderingContext2D, text: string, x: number, from: number, to: number, size: number, font = 'Georgia, serif') {
  [g.textAlign, g.textBaseline] = ['center', 'middle'];
  g.font = `800 ${size}px ${font}`;
  const step = (to - from) / text.length;
  [...text].forEach((c, i) => g.fillText(c, x, from + step * (i + 0.53)));
}
/** A bay window with slanted sides, hung over the pavement. */
const slantBay = (x: number, from: number, floors: number, tall: number, wall: string, trim: string, seed: number): Geo[] => {
  const [half, deep, slant] = [1.65, 0.85, 0.7];
  const s = new THREE.Shape([[-half, 0.1], [-half, 0], [slant - half, -deep], [half - slant, -deep], [half, 0], [half, 0.1]].map(([a, b]) => new THREE.Vector2(a, b)));
  const high = floors * tall;
  const g: Geo[] = [piece(new THREE.ExtrudeGeometry(s, { depth: high, bevelEnabled: false }).rotateX(-PI / 2).translate(x, from, 0), { color: wall }), box((half - slant) * 2 + 0.3, 0.2, deep + 0.12, x, from + high + 0.05, deep / 2, trim)];
  const lean = Math.atan2(deep, slant);
  for (let f = 0; f < floors; f++) {
    const y = from + f * tall + 0.75;
    g.push(...pane(1.5, 1.75, x, y, deep, trim, seed + f * 5));
    for (const side of [-1, 1]) g.push(...pane(0.62, 1.75, 0, 0, 0, trim, seed + f * 5 + side).map((q) => q.rotateY(side * lean).translate(x + side * (half - slant / 2), y, deep / 2)));
  }
  return g;
};

/** Big Al’s: a narrow front with bays, a striped awning, and the man in the hat and pinstripes on his tall sign. */
function bigAls(t: Tools): Made {
  const { night } = t.site;
  const h = new House(t, 'way/937954552');
  const [wall, trim] = ['#b9bcc0', '#d9dadb'];
  const street = h.facing(0.16, -0.98);
  h.top = Math.max(h.top, street.low + 10.8);
  h.solid(-6, h.top, wall).solid(h.top, h.top + 0.1, '#5a5650', -0.4);
  h.walls((w) => {
    if (!looks(w, 0.16, -0.98) || w.length < 4) return [];
    const y = w.low;
    return [...glazed(w.length, y, 3, '#2b2a2c', '#3a3230'), box(w.length, 0.9, 0.3, 0, y + 3.5, 0.1, '#e9e5da', 0.2, '#e8dcc0'), box(w.length, 0.12, 0.5, 0, y + 4, 0.16, '#7d2325'), ...cornice(w.length, h.top - 0.5, 0.1, trim, 0.7), ...slantBay(-1.6, y + 4.3, 2, 3, wall, trim, 3), ...slantBay(1.75, y + 4.3, 2, 3, wall, trim, 8)];
  });
  const man = flag(1.7, 6, night, (g, w, y) => {
    g.fillStyle = '#17181b';
    g.fillRect(0, 0, w, y);
    g.fillStyle = '#efe9dc';
    g.fillRect(w * 0.08, y * 0.02, w * 0.84, y * 0.67);
    // The suit, its stripes, the shirt and tie.
    g.fillStyle = '#1b1c20';
    g.beginPath();
    for (const [a, b] of [[0.24, 0.2], [0.76, 0.2], [0.88, 0.3], [0.84, 0.46], [0.72, 0.46], [0.72, 0.67], [0.53, 0.67], [0.5, 0.5], [0.47, 0.67], [0.28, 0.67], [0.28, 0.46], [0.16, 0.46], [0.12, 0.3]]) g.lineTo(w * a, y * b);
    g.fill();
    g.strokeStyle = '#8d8f94';
    g.lineWidth = w * 0.008;
    for (let k = 0; k < 9; k++) {
      g.beginPath();
      g.moveTo(w * (0.3 + k * 0.05), y * 0.21);
      g.lineTo(w * (0.3 + k * 0.05), y * 0.66);
      g.stroke();
    }
    for (const [c, at] of [['#f4f0e6', [[0.4, 0.195], [0.6, 0.195], [0.5, 0.31]]], ['#c23a2a', [[0.47, 0.2], [0.53, 0.2], [0.5, 0.29]]]] as [string, number[][]][]) {
      g.fillStyle = c;
      g.beginPath();
      for (const [a, b] of at) g.lineTo(w * a, y * b);
      g.fill();
    }
    g.fillStyle = '#d9ab86';
    g.beginPath();
    g.ellipse(w * 0.5, y * 0.155, w * 0.12, y * 0.043, 0, 0, 7);
    g.fill();
    g.fillStyle = '#f7f4ea';
    g.strokeStyle = '#1b1c20';
    g.lineWidth = w * 0.02;
    g.beginPath();
    g.ellipse(w * 0.5, y * 0.123, w * 0.25, y * 0.014, -0.08, 0, 7);
    g.roundRect(w * 0.36, y * 0.07, w * 0.28, y * 0.05, w * 0.06);
    g.stroke();
    g.fill();
    g.fillStyle = '#1b1c20';
    g.fillRect(w * 0.36, y * 0.105, w * 0.28, y * 0.011);
    g.fillStyle = '#d2461f';
    g.fillRect(w * 0.08, y * 0.71, w * 0.84, y * 0.27);
    g.fillStyle = '#191919';
    [g.textAlign, g.textBaseline] = ['center', 'middle'];
    g.font = `900 ${w * 0.36}px Gabarito Variable, Gabarito, sans-serif`;
    g.fillText('BIG', w / 2, y * 0.785, w * 0.74);
    g.fillText('AL’S', w / 2, y * 0.905, w * 0.74);
  }, 1);
  man.add(new THREE.Mesh(new THREE.BoxGeometry(1.7, 6, 0.24), new THREE.MeshStandardMaterial({ color: '#17181b', roughness: 0.5 })));
  return h.hang(man, street, 0.1, street.low + 8.4, 1.95, PI / 2).done();
}

/** The Marconi Hotel at Romolo Place: the Roaring 20’s, a yellow awning over the cigar shop, and the Hungry I. */
function marconi(t: Tools): Made {
  const { night } = t.site;
  const h = new House(t, 'way/937954553');
  const [wall, trim, teal] = ['#ddd9d0', '#efece4', '#1f4f58'];
  const street = h.facing(0.16, -0.98);
  h.top = Math.max(h.top, street.low + 11.6);
  h.solid(-6, h.top, wall).solid(h.top, h.top + 0.1, '#5a5650', -0.4);
  // Along the wall from Big Al’s: the club, the shop, and the corner.
  const [roar, shop, corner] = [-5.6, -0.1, 5.75];
  h.walls((w, i) => {
    const y = w.low;
    if (looks(w, 0.98, 0.16) && w.length > 8) return [box(5, 3.7, 0.12, -w.length / 2 + 2.5, y + 1.75, 0.03, teal), ...windows(w, y + 5.1, 2, 3.2, trim, i * 9, [0.95, 1.75], 3), ...cornice(w.length, h.top - 0.7, 0.1, trim, 0.5)];
    if (!looks(w, 0.16, -0.98) || w.length < 8) return [];
    const g: Geo[] = [box(w.length, 0.3, 0.3, 0, y + 4.25, 0.1, trim), ...cornice(w.length, h.top - 0.7, 0.1, trim, 0.7)];
    g.push(...shopfront(5.6, y, 3, '#2b2a2c', '#3a3230').map((q) => q.translate(roar, 0, 0)), ...awning(5.6, roar, y + 3.5, 1.3, ['#8f3a34', '#e8dcc8'], 0.12));
    g.push(...shopfront(5, y, 2.9, '#3a3a34', '#4a4a42').map((q) => q.translate(shop, 0, 0)), ...awning(5.2, shop, y + 3.55, 1.5, ['#dcbb2c'], 0.12));
    // Two pairs of blue doors under fanlights, between teal brick piers.
    g.push(box(5.9, 3.3, 0.14, corner, y + 1.6, 0.04, '#20304a'), ...[-2.55, 2.55].map((x) => box(0.75, 3.2, 0.26, corner + x, y + 1.6, 0.08, teal)));
    for (const x of [-1.05, 1.05]) {
      g.push(...arch(1.85, 3, corner + x, y, 0.1, '#c29a35', '#20304a', '#b98a34'), box(1.85, 2.1, 0.08, corner + x, y + 1.05, 0.13, '#345f94'), ...[-1.1, -0.55, 0, 0.55, 1.1].map((a) => box(0.13, 0.84, 0.03, 0, 0.44, 0, '#2a2433').rotateZ(a).translate(corner + x, y + 2.1, 0.16)), box(0.04, 2.1, 0.1, corner + x, y + 1.05, 0.14, '#1d2f4a'));
      for (const s of [-1, 1]) g.push(box(0.6, 1.5, 0.03, corner + x + s * 0.46, y + 1.1, 0.18, '#c8a04a'), box(0.5, 1.4, 0.04, corner + x + s * 0.46, y + 1.1, 0.185, '#345f94'));
    }
    g.push(...slantBay(-0.7, y + 4.6, 2, 3.2, wall, trim, 21), ...slantBay(6.7, y + 4.6, 2, 3.2, wall, trim, 33));
    for (const x of [-7.4, -4.1, 2.8]) for (const f of [0, 1]) g.push(...pane(1, 1.8, x, y + 5.3 + f * 3.2, 0.02, trim, x * 3 + f));
    return g;
  });
  h.hang(board('BROADWAY CIGARS & LIQUORS', 4.7, 0.3, night, '#dcbb2c', '#a3261f', { lit: 0.8 }), street, shop, street.low + 3.03, 1.64);
  h.hang(picture(5.9, 1.15, night, (g, w, y) => {
    g.fillStyle = teal;
    g.fillRect(0, 0, w, y);
    g.fillStyle = '#22307c';
    g.fillRect(w * 0.015, y * 0.08, w * 0.97, y * 0.84);
    g.strokeStyle = g.fillStyle = '#e3b52c';
    g.lineWidth = y * 0.03;
    g.strokeRect(w * 0.022, y * 0.12, w * 0.956, y * 0.76);
    [g.textAlign, g.textBaseline] = ['center', 'middle'];
    g.font = `800 ${y * 0.56}px Georgia, serif`;
    g.fillText('HUNGRY I CLUB', w / 2, y * 0.53, w * 0.84);
    g.fillStyle = '#ffe9a8';
    for (let k = 0; k < 40; k++) for (const e of [0.04, 0.96]) g.fillRect((w * (k + 0.4)) / 40, y * e - 2, 5, 5);
  }, { lit: 1.1, detail: 150 }), street, corner, street.low + 3.75, 0.32);
  // The red oval, with its name down the middle inside rows of bulbs.
  const oval = flag(1.7, 5.6, night, (g, w, y) => {
    for (const [c, m] of [['#c9c6bf', 0.01], ['#30201f', 0.07], ['#a92a20', 0.12]] as const) {
      g.fillStyle = c;
      g.beginPath();
      g.roundRect(w * m, w * m, w * (1 - 2 * m), y - 2 * w * m, w * (0.5 - m));
      g.fill();
    }
    g.fillStyle = '#ffd98a';
    for (let k = 0; k < 42; k++) for (const s of [0.095, 0.905]) {
      g.beginPath();
      g.arc(w * s, w * 0.5 + ((y - w) * k) / 41, w * 0.018, 0, 7);
      g.fill();
    }
    g.fillStyle = '#f3d9a0';
    down(g, 'ROARING', w / 2, y * 0.09, y * 0.78, w * 0.44);
    g.font = `800 ${w * 0.38}px Georgia, serif`;
    g.fillText('20’s', w / 2, y * 0.85, w * 0.62);
  }, 1.4);
  h.hang(oval, street, -8.1, street.low + 7.6, 1.2, PI / 2);
  // Over the corner, the long blue sign without its pictures.
  return h.hang(blade('HUNGRY I', 1.25, 5.4, night, '#22307c', '#e0752c'), street, 8.6, street.low + 7.6, 1.55, PI / 2).done();
}

/** The Palace, 2017: brown flats on the site of the old picture house, with its fin sign made again on the corner. */
function palace(t: Tools): Made {
  const { night } = t.site;
  const h = new House(t, 'way/1395041690');
  const [wall, dark, stone] = ['#8a7565', '#2a2b2d', '#a08c7a'];
  h.solid(-6, h.top, wall).solid(h.top, h.top + 0.1, '#6a655e', -0.4);
  const columbus = h.facing(0.66, 0.75);
  h.walls((w, i) => {
    const y = w.low;
    const tall = (h.top - y - 4.2) / 3;
    const g: Geo[] = [box(w.length, 0.3, 0.2, 0, h.top - 0.1, 0.06, stone)];
    if (w.length < 5) return g;
    const streets = looks(w, 0.66, 0.75) || looks(w, 0.98, 0.16) || looks(w, 0.16, -0.98);
    if (!streets) return [...g, ...windows(w, y + 5, 3, tall, dark, i * 7, [1.2, 1.5], 4.5)];
    g.push(box(w.length, 0.35, 0.3, 0, y + 3.95, 0.1, stone));
    const spots = every(w.length, 3.3, 0.3);
    const step = spots.length > 1 ? spots[1] - spots[0] : w.length;
    spots.forEach((x, k) => {
      // Shops below; above, tall black-framed windows behind shallow balconies, with piers and strips of light between.
      g.push(box(2.6, 3.3, 0.1, x, y + 1.75, 0.03, dark), piece(new THREE.PlaneGeometry(2.4, 2.9).translate(x, y + 1.75, 0.1), { color: '#3b474c', shine: 0.8, glow: '#c9a06a' }), box(0.06, 2.9, 0.06, x, y + 1.75, 0.12, dark), box(2.4, 0.06, 0.06, x, y + 2.6, 0.12, dark));
      g.push(box(0.42, h.top - y + 0.5, 0.36, x + step / 2, (h.top + y) / 2 + 0.25, 0.1, wall));
      for (let f = 0; f < 3; f++) {
        const z = y + 4.3 + f * tall;
        g.push(box(2.3, tall - 0.55, 0.08, x, z + tall / 2 - 0.1, 0.03, dark), piece(new THREE.PlaneGeometry(2.1, tall - 0.75).translate(x, z + tall / 2 - 0.1, 0.08), { color: '#40505a', shine: 0.8, glow: chance(i * 31 + k * 7 + f) > 0.5 ? '#d9a866' : undefined }));
        for (const e of [-0.35, 0.35]) g.push(box(0.06, tall - 0.75, 0.05, x + e, z + tall / 2 - 0.1, 0.1, dark));
        g.push(box(2.4, 0.08, 0.6, x, z + 0.05, 0.3, dark), box(2.4, 0.06, 0.05, x, z + 1, 0.58, dark), ...every(2.4, 0.2, 0).map((e) => box(0.025, 0.95, 0.025, x + e, z + 0.52, 0.58, dark)));
        if (f % 2 === 0) g.push(box(0.12, 1.1, 0.1, x + step / 2, z + tall * 0.55, 0.32, '#f0ead8', 0.2, '#ffe6b4'));
      }
    });
    return g;
  });
  // A stepped fin in cream and brown, higher than the roof.
  const [wide, high] = [1.9, 10.6];
  const fin = new THREE.Group();
  const add = (w: number, y: number, d: number, x: number, up: number, color: string) => {
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, y, d), new THREE.MeshStandardMaterial({ color, roughness: 0.7 }));
    m.position.set(x, up, 0);
    m.castShadow = true;
    fin.add(m);
  };
  add(wide, high, 0.7, 0, 0, '#cfc4ae');
  add(wide * 0.72, high + 0.8, 0.6, 0, 0, '#c4b89f');
  add(wide * 0.44, high + 1.5, 0.5, 0, 0, '#b9ab90');
  for (const s of [-1, 1]) add(0.3, high + 1, 0.8, s * (wide / 2 + 0.05), -0.2, '#7b5a45');
  const words = flag(wide * 0.8, high * 0.86, night, (g, w, y) => {
    // Only the letters light up, so there is no board behind them.
    g.fillStyle = '#54392a';
    down(g, 'PALACE', w / 2 + w * 0.03, y * 0.03, y * 0.97, w * 0.78, 'Gabarito Variable, Gabarito, sans-serif');
    g.fillStyle = '#fff6df';
    down(g, 'PALACE', w / 2 - w * 0.025, y * 0.03, y * 0.97, w * 0.74, 'Gabarito Variable, Gabarito, sans-serif');
  }, 1.3);
  words.children[0].position.z = 0.37;
  words.children[1].position.z = -0.37;
  fin.add(words);
  return h.hang(fin, columbus, -columbus.length / 2 - 0.1, columbus.low + 13.2, 1.1, PI / 2).done();
}

/** Piazza Pellegrini at Columbus and Filbert: ochre boards with painted signs, a red awning, tables and flags. */
function pellegrini(t: Tools): Made {
  const { night } = t.site;
  const h = new House(t, 'way/307077936');
  const [ochre, red] = ['#c4a566', '#74403a'];
  const front = h.facing(0.66, 0.75);
  h.top = front.low + 7;
  h.solid(-6, h.top, red).solid(h.top, h.top + 0.1, '#5a5650', -0.4);
  h.walls((w) => {
    const y = w.low;
    const street = looks(w, 0.66, 0.75);
    if (!street && !looks(w, -0.16, 0.98)) return [];
    return [...glazed(w.length, y, 3, '#54302c', '#452825'), box(w.length, 3.2, 0.12, 0, y + 5.3, 0.04, street ? ochre : red), ...every(w.length, 0.3, 0.1).map((x) => box(0.03, 3.1, 0.03, x, y + 5.3, 0.11, street ? '#ad9054' : '#653530')), ...awning(w.length, 0, y + 3.45, 1.6, ['#85443d'], 0.1), box(w.length + 0.1, 0.25, 0.4, 0, h.top - 0.05, 0.1, '#4a3a30')];
  });
  const sign = (wide: number, high: number, back: string, rows: string[]) => picture(wide, high, night, (g, w, y) => {
    g.fillStyle = back;
    g.strokeStyle = '#d8b04c';
    g.lineWidth = w * 0.035;
    g.beginPath();
    g.roundRect(w * 0.03, w * 0.03, w * 0.94, y - w * 0.06, [w * 0.47, w * 0.47, w * 0.04, w * 0.04]);
    g.fill();
    g.stroke();
    g.fillStyle = '#ead9a4';
    [g.textAlign, g.textBaseline] = ['center', 'middle'];
    rows.forEach((r, i) => {
      g.font = `italic 700 ${w * 0.25}px Georgia, serif`;
      g.fillText(r, w / 2, y * (0.36 + i * 0.19), w * 0.78);
    });
  }, { clear: true, lit: 0.5, detail: 160 });
  h.hang(sign(1.4, 2.3, '#28382c', ['Fine', 'Italian', 'Cuisine']), front, 3, front.low + 5.35, 0.18);
  h.hang(sign(1.1, 1.9, '#28382c', ['Vino', 'Pasta', 'Pizza']), front, -2.9, front.low + 5.2, 0.18);
  h.hang(picture(2.9, 2.5, night, (g, w, y) => {
    // A square with arcades in the evening sun, over the name.
    g.fillStyle = '#c9682f';
    g.fillRect(0, 0, w, y);
    g.fillStyle = '#a4482a';
    g.fillRect(w * 0.1, y * 0.2, w * 0.8, y * 0.5);
    g.fillRect(w * 0.42, y * 0.06, w * 0.12, y * 0.3);
    g.fillStyle = '#5e2a20';
    for (let k = 0; k < 7; k++) {
      g.beginPath();
      g.arc(w * (0.17 + k * 0.11), y * 0.5, w * 0.032, PI, 0);
      g.rect(w * (0.138 + k * 0.11), y * 0.5, w * 0.064, y * 0.2);
      g.fill();
    }
    g.fillStyle = '#1f2a24';
    g.fillRect(0, y * 0.74, w, y * 0.26);
    g.fillStyle = '#d8b04c';
    [g.textAlign, g.textBaseline] = ['center', 'middle'];
    g.font = `700 ${y * 0.19}px Georgia, serif`;
    g.fillText('PELLEGRINI', w / 2, y * 0.88, w * 0.9);
  }, { lit: 0.5, detail: 160 }), front, 0.1, front.low + 5.4, 0.18);
  // Tables under check cloths, along the wall.
  const tables: Geo[] = [];
  for (const x of every(front.length, 2.3, 0.6)) {
    const [e, n] = [front.at[0] - front.out[1] * x + front.out[0] * 1.5, front.at[1] + front.out[0] * x + front.out[1] * 1.5];
    const y = t.site.ground(e, n) + 0.15 - h.base;
    const g = [box(0.75, 0.05, 0.75, 0, 0.75, 0, '#b8443c'), box(0.06, 0.75, 0.06, 0, 0.37, 0, DARK), ...[-0.25, 0, 0.25].map((q) => box(0.75, 0.055, 0.09, 0, 0.752, q, '#eee6da')), ...[-1, 1].flatMap((s) => [box(0.4, 0.05, 0.4, s * 0.68, 0.45, 0, '#6b4429'), box(0.05, 0.5, 0.4, s * 0.87, 0.7, 0, '#6b4429'), box(0.34, 0.45, 0.34, s * 0.68, 0.22, 0, '#3d291b')])];
    tables.push(...g.map((q) => q.rotateY(Math.atan2(front.out[0], -front.out[1])).translate(e - h.mid[0], y, -(n - h.mid[1]))));
  }
  h.add(...tables);
  [-4.6, -1.6, 1.6, 4.6].forEach((x) => {
    const cloth = flag(1.25, 0.85, night, (g, w, y) => ['#2f7d4a', '#f0ede4', '#c23a34'].forEach((c, k) => {
      g.fillStyle = c;
      g.fillRect((k * w) / 3, 0, w / 3 + 1, y);
    }), 0.1);
    cloth.children.forEach((c) => (c.position.z *= 0.05));
    cloth.rotation.order = 'YXZ';
    h.hang(cloth, front, x, front.low + 4.15, 1.6, PI / 2);
    cloth.rotation.z = 0.5;
  });
  return h.done();
}

/** Bimbo’s 365 Club, 1931: a long low wall of patterned block between fluted piers, and the great neon sign. */
function bimbos(t: Tools): Made {
  const { night } = t.site;
  const h = new House(t, 'way/262435071');
  const [wall, pale] = ['#a5a29b', '#bdb9b0'];
  const front = h.facing(0.68, 0.73);
  const ground = (x: number, z = 1) => t.site.ground(front.at[0] - front.out[1] * x + front.out[0] * z, front.at[1] + front.out[0] * x + front.out[1] * z) - h.base;
  h.top = Math.max(h.top, front.low + 7.2);
  h.solid(-6, h.top, wall).solid(h.top, h.top + 0.1, '#5a5650', -0.4);
  const beam = h.top - 2;
  const step = front.length / 12;
  h.walls((w) => {
    if (!looks(w, 0.68, 0.73) || w.length < 20) return [box(w.length, 0.3, 0.3, 0, beam, 0.08, pale)];
    const g: Geo[] = [box(w.length, 0.42, 0.75, 0, beam, 0.3, pale), box(w.length + 0.1, 0.16, 0.3, 0, h.top, 0.08, pale)];
    for (let k = 0; k <= 12; k++) {
      const x = -w.length / 2 + k * step;
      const y = ground(x);
      // Three round flutes to a pier, and a small lamp over it.
      for (const f of [-0.25, 0, 0.25]) g.push(piece(new THREE.CylinderGeometry(0.15, 0.15, beam - y + 0.5, 8).translate(x + f, (beam + y) / 2 - 0.25, 0.14), { color: pale }));
      g.push(piece(new THREE.CylinderGeometry(0.14, 0.2, 0.09, 10).translate(x, beam - 0.27, 0.5), { color: '#e8e2d2', glow: '#ffe2ae' }));
    }
    // The way in, under the sign: a curved canopy over three pairs of doors.
    const y = ground(0);
    g.push(box(step * 1.8, 2.9, 0.2, 0, y + 1.4, 0.14, '#1d1c1e'), piece(new THREE.CylinderGeometry(step * 0.95, step * 0.95, 0.5, 28, 1, false, -PI / 2, PI).scale(1, 1, 0.55).translate(0, y + 3.1, 0.1), { color: '#1d1c1e' }));
    for (const o of [0.14, -0.14]) g.push(piece(new THREE.TorusGeometry(step * 0.97, 0.03, 5, 28, PI).rotateX(PI / 2).scale(1, 1, 0.55).translate(0, y + 3.1 + o, 0.1), { color: '#f0eee6', glow: '#ffffff' }));
    for (const x of [-1.9, 0, 1.9]) g.push(box(1.6, 2.2, 0.08, x, y + 1.1, 0.24, '#5b1f22'), box(0.04, 2.2, 0.1, x, y + 1.1, 0.25, '#1d1c1e'), ...[-0.4, 0.4].map((s) => piece(new THREE.CircleGeometry(0.2, 18).translate(x + s, y + 1.55, 0.3), { color: '#d8c08a', shine: 0.6, glow: '#d9a45a' })));
    return g;
  });
  // Rings and squares cut in concrete blocks, 40 centimetres each.
  const tall = 5;
  const grille = picture(step - 0.95, tall, night, (g, w, y) => {
    g.fillStyle = '#3f3d3a';
    g.fillRect(0, 0, w, y);
    const n = Math.round((step - 0.95) / 0.4);
    const s = w / n;
    g.strokeStyle = '#b3aea4';
    for (let r = 0; r * s < y; r++) for (let c = 0; c < n; c++) {
      g.lineWidth = s * 0.13;
      g.strokeRect(c * s, r * s, s, s);
      g.beginPath();
      g.arc((c + 0.5) * s, (r + 0.5) * s, s * 0.26, 0, 7);
      for (const [a, b] of [[0, 0.5], [1, 0.5], [0.5, 0], [0.5, 1]]) {
        g.moveTo((c + a) * s, (r + b) * s);
        g.lineTo((c + 0.5 + (a - 0.5) * 0.52) * s, (r + 0.5 + (b - 0.5) * 0.52) * s);
      }
      g.stroke();
    }
  }, { lit: 0.05, detail: 110 });
  for (let k = 0; k < 12; k++) if (k !== 5 && k !== 6) h.hang(grille.clone(), front, -front.length / 2 + (k + 0.5) * step, beam - tall / 2, 0.07);
  // One great sign: the name along the top, the number down the stem, and a board for the show.
  const [wide, high] = [4, 9.6];
  const sign = flag(wide, high, night, (g, w, y) => {
    const m = w / wide;
    const block = (x: number, z: number, a: number, b: number, c: string, r = 0) => {
      g.fillStyle = c;
      g.beginPath();
      g.roundRect(x * m, z * m, a * m, b * m, r * m);
      g.fill();
    };
    block(0.15, 0, 3.7, 1.45, '#17181a');
    block(1.35, 1.4, 1.3, 5, '#17181a');
    block(0.7, 6.1, 2.6, 0.6, '#17181a', 0.28);
    block(0.1, 6.55, 3.8, 2.75, '#17181a', 0.1);
    block(1.5, 9.2, 1, 0.4, '#17181a');
    block(0.45, 6.95, 3.1, 1.95, '#efeee6');
    g.strokeStyle = '#f7f6f0';
    g.lineWidth = 0.035 * m;
    for (const z of [1.65, 3.15, 4.65, 6.2, 6.4, 6.68, 9.1]) {
      const half = z < 6 ? 0.6 : z < 6.5 ? 1.15 : 1.8;
      g.beginPath();
      g.moveTo((2 - half) * m, z * m);
      g.lineTo((2 + half) * m, z * m);
      g.stroke();
    }
    g.strokeStyle = '#a9aaa8';
    g.lineWidth = 0.015 * m;
    for (let k = 1; k < 7; k++) {
      g.beginPath();
      g.moveTo(0.45 * m, (6.95 + k * 0.28) * m);
      g.lineTo(3.55 * m, (6.95 + k * 0.28) * m);
      g.stroke();
    }
    g.fillStyle = '#fbfaf4';
    [g.textAlign, g.textBaseline] = ['center', 'middle'];
    g.font = `800 ${1.25 * m}px Gabarito Variable, Gabarito, sans-serif`;
    g.fillText('BIMBO’S', 2 * m, 0.8 * m, 3.35 * m);
    down(g, '365', 2 * m, 1.65 * m, 6.1 * m, 1.3 * m, 'Gabarito Variable, Gabarito, sans-serif');
  }, 0.85);
  const metal = new THREE.MeshStandardMaterial({ color: '#17181a', roughness: 0.5 });
  for (const [a, b, y] of [[3.7, 1.45, 4.07], [1.3, 5, 0.9], [3.8, 2.75, -3.1]]) {
    const m = new THREE.Mesh(new THREE.BoxGeometry(a, b, 0.24), metal);
    m.position.y = y;
    m.castShadow = true;
    sign.add(m);
  }
  return h.hang(sign, front, 0, ground(0) + 3.35 + high / 2, 2.3, PI / 2).done();
}

/** Stars and stripes, or something close to it from the pavement. */
const stripes = (g: CanvasRenderingContext2D, w: number, y: number) => {
  for (let k = 0; k < 13; k++) {
    g.fillStyle = k % 2 ? '#f0ede6' : '#a83238';
    g.fillRect(0, (k * y) / 13, w, y / 13 + 1);
  }
  g.fillStyle = '#2f3d66';
  g.fillRect(0, 0, w * 0.4, (y * 7) / 13);
  g.fillStyle = '#f0ede6';
  for (let r = 0; r < 5; r++) for (let c = 0; c < 6; c++) g.fillRect(w * (0.03 + c * 0.062), y * (0.05 + r * 0.1), w * 0.018, y * 0.035);
};

/** The Beat Museum, on the other corner of Romolo Place: cream brick with round bays, over a long red canopy. */
function beatMuseum(t: Tools): Made {
  const { night } = t.site;
  const h = new House(t, 'way/260942544');
  const [wall, trim, marble, red] = ['#ddd2ae', '#ece5cc', '#8f6f5a', '#96444a'];
  const street = h.facing(0.16, -0.98);
  h.top = Math.max(h.top, street.low + 12);
  h.solid(-6, h.top, wall).solid(h.top, h.top + 0.1, '#5a5650', -0.4);
  const deli = 5.6;
  h.walls((w, i) => {
    const y = w.low;
    if (looks(w, 0.16, -0.98) && w.length > 8) {
      const g: Geo[] = [box(w.length, 5, 0.14, 0, y + 2.4, 0.03, marble), ...cornice(w.length, h.top - 0.6, 0.1, trim, 0.7)];
      g.push(...shopfront(11, y, 3, '#2b2a2c', '#7a5547').map((q) => q.translate(-2.4, 0, 0)), ...shopfront(4.4, y, 3, '#3a3a34', '#7a5547').map((q) => q.translate(deli, 0, 0)));
      // The canopy is a deep box, white underneath, with brick piers below it.
      g.push(box(11.4, 1.35, 1.5, -2.4, y + 3.75, 0.78, red), box(11.3, 0.06, 1.4, -2.4, y + 3.06, 0.78, '#e8e6e0', 0.2, '#fff0d0'), box(4.6, 1.35, 1.1, deli, y + 3.75, 0.6, '#d0b53a'));
      for (const x of [-5, 3.2]) g.push(box(0.6, 3.1, 0.5, x, y + 1.5, 0.2, '#7a5547'));
      for (const [k, x] of [-6.7, 0.2, 6.6].entries()) g.push(...roundBay(x, y + 5.7, h.top - 1, 2, wall, trim, k * 7));
      const tall = (h.top - 1 - y - 5.7) / 2;
      for (const x of [-4, -2.7, 2.9, 4.2]) for (const f of [0, 1]) g.push(...pane(0.95, 1.8, x, y + 6.2 + f * tall, 0.02, trim, x * 5 + f));
      return g;
    }
    if (looks(w, -0.98, 0.16) && w.length > 8) {
      const g: Geo[] = [...cornice(w.length, h.top - 0.6, 0.1, trim, 0.7), ...windows(w, y + 5.2, 2, 3, trim, i * 7, [0.95, 1.8], 3.2)];
      // The canopy turns the corner on to the steep side street.
      g.push(box(7, 4.6, 0.14, w.length / 2 - 3.5, street.low + 2.2, 0.03, marble), box(6, 1.35, 1, w.length / 2 - 3, street.low + 3.75, 0.5, red));
      return g;
    }
    return [];
  });
  const name = () => picture(2.7, 1.25, night, (g, w, y) => {
    g.translate(w / 2, y / 2);
    g.rotate(-0.09);
    g.fillStyle = '#1d1c1e';
    g.fillRect(-w * 0.44, -y * 0.36, w * 0.88, y * 0.72);
    g.fillStyle = '#f2efe6';
    [g.textAlign, g.textBaseline] = ['center', 'middle'];
    g.font = `900 ${y * 0.32}px Gabarito Variable, Gabarito, sans-serif`;
    g.fillText('THE BEAT', 0, -y * 0.15, w * 0.76);
    g.fillText('MUSEUM', 0, y * 0.17, w * 0.8);
  }, { clear: true, lit: 0.7, detail: 160 });
  h.hang(name(), street, -6.3, street.low + 3.75, 1.56).hang(name(), street, 1.5, street.low + 3.75, 1.56);
  return h.hang(board('NORTH BEACH DELI', 4.2, 0.8, night, '#d0b53a', '#1f1f1f', { lit: 0.6 }), street, deli, street.low + 3.75, 1.17).done();
}

/** The Green Tortoise Hostel: green boards, two bays and a fire escape, with the old ballroom in the low wing beside it. */
function greenTortoise(t: Tools): Made {
  const { night } = t.site;
  const h = new House(t, 'way/70077928');
  const [pale, green, dark, white, maroon] = ['#b9c6a4', '#8aa273', '#5d7a55', '#e8e8dc', '#6b3a38'];
  const [a, b, c, d] = h.ring;
  const between = (p: Point, q: Point, k: number): Point => [p[0] + (q[0] - p[0]) * k, p[1] + (q[1] - p[1]) * k];
  const share = 0.41;
  const street = h.facing(0.16, -0.98);
  const [split, half] = [street.length * (share - 0.5), street.length / 2];
  const [low, high] = [street.low + 8.8, street.low + 14];
  h.top = high;
  h.solid(-6, low, '#c9d0b6').solid(low, low + 0.1, '#5a5650', -0.4);
  const hotel = [[between(a, d, share), between(b, c, share), c, d]];
  h.add(mass(hotel, h.mid, low - 0.2, high, pale), mass(hotel, h.mid, high, high + 0.1, '#5a5650', -0.4));
  h.walls((w) => {
    if (looks(w, -0.98, 0.16)) return [box(w.length, w.low + 4 + 6, 0.1, 0, (w.low + 4 - 6) / 2, 0.03, maroon), ...cornice(w.length, low - 0.6, 0.1, white, 0.6), ...every(w.length, 4.5, 1).flatMap((x) => arch(2, 3, x, w.low + 4.8, 0.05, '#4b4a34', white, '#d9a456'))];
    if (!looks(w, 0.16, -0.98)) return [];
    const y = w.low;
    const wing = (split - half) / 2;
    const mid = (split + half) / 2;
    const wide = half - split;
    // The wing: a maroon ground floor, a green band, and big round-headed ballroom windows.
    const g: Geo[] = [...shopfront(half + split, y, 3.2, maroon, '#583230').map((q) => q.translate(wing, 0, 0)), box(half + split, 0.75, 0.2, wing, y + 3.75, 0.04, green), box(half + split, 0.5, 0.16, wing, low - 1.4, 0.04, green), ...cornice(half + split, low - 0.6, 0.1, white, 0.6).map((q) => q.translate(wing, 0, 0))];
    for (const x of [-2.9, 0, 2.9]) g.push(...arch(1.9, 2.7, wing + x, y + 4.45, 0.05, '#4b4a34', '#b39a4c', '#d9a456'), piece(new THREE.TorusGeometry(0.72, 0.05, 6, 24).translate(wing + x, y + 6, 0.13), { color: '#b39a4c' }));
    // The hotel: its own green door, a bar next to it, and three floors above.
    g.push(box(wide, 3.9, 0.12, mid, y + 1.9, 0.03, maroon), box(1.7, 2.7, 0.14, split + 1.6, y + 1.35, 0.06, green), box(1.1, 1.3, 0.04, split + 1.6, y + 1.7, 0.14, '#3b474c', 0.7, '#e0c080'));
    g.push(...shopfront(8.6, y, 2.9, '#4a2c2a', maroon).map((q) => q.translate(mid + 1.9, 0, 0)), ...awning(9, mid + 1.9, y + 3.6, 1.3, ['#7d3a36'], 0.1));
    g.push(...every(high - y - 4.6, 0.2, 0).map((k) => box(wide - 0.1, 0.025, 0.03, mid, (high + y + 4) / 2 + k, 0.02, '#a5b38f')));
    const [left, right] = [mid - 2.7, mid + 3.2];
    for (const [k, x] of [left, right].entries()) g.push(...slantBay(x, y + 4.1, 3, 3.1, green, white, 40 + k * 17));
    for (const x of [split + 1.1, half - 1]) for (let f = 0; f < 3; f++) g.push(...pane(0.85, 1.8, x, y + 4.85 + f * 3.1, 0.02, white, x * 3 + f));
    const escape = (left + right) / 2;
    for (let f = 0; f < 3; f++) {
      const z = y + 4.5 + f * 3.1;
      g.push(box(2.3, 0.06, 0.95, escape, z, 0.55, pale), ...[0.5, 1].map((r) => box(2.3, 0.04, 0.04, escape, z + r, 1, pale)), ...every(2.3, 0.19, 0).map((x) => box(0.025, 1, 0.025, escape + x, z + 0.5, 1, pale)), ...pane(1, 1.8, escape, z + 0.35, 0.02, white, f * 11));
      if (f < 2) for (const s of [-0.25, 0.25]) g.push(box(0.05, 3.35, 0.05, 0, 0, 0, pale).rotateZ(f % 2 ? 0.45 : -0.45).translate(escape, z + 1.55, 0.6 + s));
    }
    g.push(...cornice(wide, high - 0.6, 0.12, white, 0.8).map((q) => q.translate(mid, 0, 0)), box(wide, 0.25, 0.3, mid, high - 0.85, 0.1, dark));
    return g;
  });
  const bar = (split + half) / 2 + 1.9;
  h.hang(board('SCORE  BAR AND LOUNGE', 6.5, 0.34, night, '#7d3a36', '#f0e8dc', { lit: 0.8 }), street, bar, street.low + 3.12, 1.43);
  const sign = flag(1.7, 2.7, night, (g, w, y) => {
    g.fillStyle = '#2f5a3a';
    g.fillRect(0, 0, w, y);
    g.strokeStyle = g.fillStyle = '#e0c84c';
    g.lineWidth = w * 0.03;
    g.strokeRect(w * 0.04, w * 0.04, w * 0.92, y - w * 0.08);
    [g.textAlign, g.textBaseline] = ['center', 'middle'];
    g.font = `800 ${w * 0.26}px Georgia, serif`;
    ['GREEN', 'TORTOISE', 'HOSTEL'].forEach((r, i) => g.fillText(r, w / 2, y * (0.2 + i * 0.3), w * 0.82));
  }, 0.9);
  return h.hang(sign, street, (split + half) / 2 - 0.7, street.low + 6, 1.95, PI / 2).done();
}

/** Fire Station 28 on Stockton Street: plain tan brick, five slits of window over two engine doors. */
function fireStation(t: Tools): Made {
  const { night } = t.site;
  const h = new House(t, 'way/161843742');
  const [brick, stone] = ['#96796a', '#d3cbb8'];
  const front = h.facing(-0.98, 0.16);
  h.top = Math.max(h.top, front.low + 9.2);
  h.solid(-6, h.top, brick).solid(h.top, h.top + 0.1, '#5a5650', -0.4);
  h.walls((w) => {
    if (!looks(w, -0.98, 0.16) || w.length < 8) return [];
    const y = w.low;
    const g: Geo[] = [box(w.length, 0.16, 0.3, 0, h.top, 0.04, '#8d8a82'), box(w.length - 0.5, 0.35, 0.24, 0, y + 3.6, 0.06, stone), ...every(h.top - y - 4, 0.11, 0).map((k) => box(w.length, 0.012, 0.012, 0, (h.top + y + 3.8) / 2 + k, 0.003, '#a98f80'))];
    for (const x of every(w.length, 1.75, 0.9)) g.push(box(0.62, 1.95, 0.2, x, y + 6.7, 0.04, stone), piece(new THREE.PlaneGeometry(0.36, 1.65).translate(x, y + 6.72, 0.15), { color: '#39454c', shine: 0.8, glow: x > 0 ? '#e6cf9a' : undefined }));
    for (const x of [-2.65, 2.65]) {
      g.push(box(4.2, 3.4, 0.16, x, y + 1.7, 0.04, stone), box(3.75, 3.2, 0.1, x, y + 1.6, 0.09, '#c4c9c9', 0.4), ...[0.65, 1.3, 1.95, 2.6].map((k) => box(3.75, 0.04, 0.03, x, y + k, 0.15, '#8f9696')));
      g.push(piece(new THREE.PlaneGeometry(3.5, 0.55).translate(x, y + 2.27, 0.15), { color: '#5a6a72', shine: 0.8, glow: '#f0dcae' }), box(0.18, 0.5, 0.2, x * 1.88, y + 2.5, 0.16, '#8a2a2a', 0.3, '#ff5a48'));
    }
    return g;
  });
  h.hang(lettering('SFFD ENGINE CO. 28', 4.4, 0.36, night, '#2a2622'), front, 0, front.low + 4.15, 0.08);
  h.add(piece(new THREE.CylinderGeometry(0.05, 0.08, 7, 8).translate(front.at[0] - h.mid[0] - front.out[0] * 2, h.top + 3.5, -(front.at[1] - h.mid[1] - front.out[1] * 2)), { color: '#d5d8d8', shine: 0.6 }));
  return h.hang(flag(1.9, 1.05, night, stripes, 0.15), front, 0, h.top + 6.3, -1, PI / 2).done();
}
/** Words cut out and fixed to the wall. */
const lettering = (text: string, wide: number, high: number, night: { value: number }, color: string, lit = 0.1) =>
  picture(wide, high, night, (g, w, y) => {
    g.fillStyle = color;
    [g.textAlign, g.textBaseline] = ['center', 'middle'];
    g.font = `700 ${y * 0.85}px Gabarito Variable, Gabarito, sans-serif`;
    g.fillText(text, w / 2, y * 0.54, w * 0.96);
  }, { clear: true, lit, detail: 200 });

/** The pool and the clubhouse at the Joe DiMaggio Playground: cream walls, a high band of glass, and wide sloping roofs. */
function playground(t: Tools): Made {
  const { night } = t.site;
  const parts = [['way/70948785', 'POOL'], ['way/70948786', 'CLUBHOUSE']].map(([id, name]) => {
    const h = new House(t, id);
    const [cream, white, metal] = ['#cdb88a', '#dcdcd6', '#a9aeae'];
    const south = h.facing(0.16, -0.98);
    const deep = Math.abs((h.ring[0][0] - h.ring[1][0]) * south.out[0] + (h.ring[0][1] - h.ring[1][1]) * south.out[1]);
    const wide = south.length;
    const turn = Math.atan2(south.out[0], -south.out[1]);
    const y = south.low;
    const [front, back] = [y + 5.5, y + 4.2];
    h.solid(-6, y + 2.9, cream);
    // Glass up to a roof that rises to the south, towards the courts.
    const side = new THREE.Shape([[-deep / 2 + 0.3, y + 2.8], [deep / 2 - 0.3, y + 2.8], [deep / 2 - 0.3, front], [-deep / 2 + 0.3, back]].map(([a, b]) => new THREE.Vector2(a, b)));
    h.add(piece(new THREE.ExtrudeGeometry(side, { depth: wide - 0.6, bevelEnabled: false }).rotateY(-PI / 2).translate((wide - 0.6) / 2, 0, 0).rotateY(turn), { color: '#8b9a9e', shine: 0.6, glow: '#8f8260' }));
    const tilt = Math.atan2(front - back, deep);
    h.add(box(wide + 2.2, 0.32, deep + 2.8, 0, 0, 0, metal, 0.3).rotateX(-tilt).translate(0, (front + back) / 2 + 0.16, 0).rotateY(turn), box(wide + 2.3, 0.4, 0.1, 0, front + 0.24, deep / 2 + 1.42, white).rotateY(turn));
    h.walls((w) => {
      const lit = looks(w, 0.16, -0.98);
      const head = lit ? front : back;
      const g: Geo[] = [box(w.length + 0.2, 0.18, 0.5, 0, y + 2.95, 0.1, white), ...every(w.length, 1.4, 0).map((x) => box(0.08, head - y - 2.9, 0.1, x, (head + y + 2.9) / 2, -0.24, white))];
      if (!lit) return g;
      g.push(box(w.length + 1, 0.16, 1.7, 0, y + 2.85, 0.8, white));
      for (const x of every(w.length, 5.5, 0.6)) g.push(box(2.6, 2.3, 0.1, x, y + 1.15, 0.04, '#4d4a42'), piece(new THREE.PlaneGeometry(2.3, 1.2).translate(x, y + 1.6, 0.1), { color: '#46535a', shine: 0.7, glow: '#d9b878' }));
      return g;
    });
    return h.hang(lettering(name, Math.min(4, wide * 0.4), 0.6, night, '#f6f6f2', 0.5), south, -wide / 4, y + 3.35, 1.62).done();
  });
  const object = new THREE.Group();
  object.add(...parts.map((p) => p.object));
  return { object, instead: parts.flatMap((p) => p.instead ?? []) };
}

/** The North Beach Library, 2014: a triangle in dark tile, with tall narrow windows and glass at all three corners. */
function library(t: Tools): Made {
  const h = new House(t, 'way/35065740');
  const [tile, joint, metal] = ['#5c5650', '#4b4641', '#a4a9aa'];
  h.solid(-6, h.top, tile);
  h.add(mass([h.ring], h.mid, h.top, h.top + 0.35, metal, 0.7), mass([h.ring], h.mid, h.top + 0.35, h.top + 0.75, '#8b9192', -1.5));
  h.walls((w, i) => {
    const ground = (x: number) => t.site.ground(w.at[0] - w.out[1] * x + w.out[0], w.at[1] + w.out[0] * x + w.out[1]) - h.base;
    const g: Geo[] = [];
    const reading = 5;
    // The reading rooms: glass from the pavement to the roof.
    for (const s of [-1, 1]) {
      const x = s * (w.length / 2 - reading / 2);
      const y = ground(x) + 0.45;
      const tall = h.top - 0.35 - y;
      g.push(box(reading, tall, 0.16, x, y + tall / 2, 0.02, '#33373a'), piece(new THREE.PlaneGeometry(reading - 0.16, tall - 0.2).translate(x, y + tall / 2, 0.12), { color: '#6f838c', shine: 0.85, glow: '#e8c98e' }));
      for (const k of every(reading, 1.2, 0)) g.push(box(0.07, tall, 0.2, x + k, y + tall / 2, 0.08, '#33373a'));
      for (const k of [0.36, 0.68]) g.push(box(reading, 0.07, 0.18, x, y + tall * k, 0.08, '#33373a'));
    }
    const plain = w.length - reading * 2;
    for (const k of every(h.top + 2, 0.6, 0)) g.push(box(plain, 0.02, 0.02, 0, h.top / 2 - 1 + k, 0.01, joint));
    every(plain, 2.3, 0.3).forEach((x, n) => {
      const y = ground(x);
      // The way in is halfway along Columbus Avenue, and again from the lane behind.
      if (Math.abs(x) < 1.3 && !looks(w, -0.16, 0.98)) {
        g.push(box(2.1, 2.7, 0.2, x, y + 1.35, 0.03, '#33373a'), piece(new THREE.PlaneGeometry(1.8, 2.4).translate(x, y + 1.3, 0.15), { color: '#6f838c', shine: 0.8, glow: '#f0d6a0' }), box(2.8, 0.16, 1.5, x, y + 2.95, 0.7, metal));
        return;
      }
      const from = y + 0.9 + (n % 3 === 1 ? 1 : 0);
      const tall = h.top - 0.9 - from;
      g.push(box(1, tall + 0.16, 0.2, x, from + tall / 2, 0.02, metal), piece(new THREE.PlaneGeometry(0.78, tall).translate(x, from + tall / 2, 0.14), { color: '#5d7079', shine: 0.85, glow: chance(i * 13 + n) > 0.3 ? '#e6c78c' : undefined }), box(0.8, 0.22, 0.1, x, from + tall * 0.48, 0.12, '#33373a'));
    });
    return g;
  });
  return h.done();
}

/** The San Remo Hotel, 1906: three floors of yellow boards on Mason Street, with a red awning and a flag. */
function sanRemo(t: Tools): Made {
  const { night } = t.site;
  const h = new House(t, 'way/182919854');
  const [yellow, white] = ['#d8c48a', '#efe9d8'];
  const front = h.facing(0.98, -0.16);
  h.top = Math.max(h.top, front.low + 11.2);
  h.solid(-6, h.top, yellow).solid(h.top, h.top + 0.1, '#5a5650', -0.4);
  h.walls((w, i) => {
    const y = w.low;
    const street = looks(w, 0.98, -0.16) || looks(w, 0.98, 0.16);
    const g: Geo[] = [...every(h.top - y, 0.22, 0).map((k) => box(w.length, 0.025, 0.03, 0, (h.top + y) / 2 + k, 0.01, '#c6b27a'))];
    if (w.length < 5) return g;
    if (!street) return [...g, ...windows(w, y + 1.2, 3, 3.3, white, i * 9, [0.95, 1.8], 3.4)];
    g.push(...shopfront(w.length, y, 3.1, white, '#a89a74'), box(w.length, 0.3, 0.12, 0, y + 3.95, 0.04, white), ...dentils(w.length, h.top - 0.7, white));
    // Tall Italianate windows, a small bracketed hood over each.
    for (const x of every(w.length, 2.2, 0.4)) for (const f of [0, 1]) g.push(...pane(0.95, 2, x, y + 4.4 + f * 3.4, 0.02, white, i * 5 + x + f), box(1.4, 0.16, 0.38, x, y + 6.62 + f * 3.4, 0.14, white), ...[-0.55, 0.55].map((e) => box(0.12, 0.3, 0.24, x + e, y + 6.42 + f * 3.4, 0.1, white)));
    g.push(...awning(3.4, -1, y + 3.4, 1.9, ['#8f3a38'], 0.1));
    return g;
  });
  h.hang(board('SAN REMO HOTEL', 3, 0.3, night, '#8f3a38', '#f3ead6', { lit: 0.9 }), front, -1, front.low + 2.8, 2.02);
  const cloth = flag(2.1, 1.2, night, stripes, 0.2);
  return h.hang(cloth, front, 2.8, front.low + 4.9, 1.3, PI / 2).done();
}

/** Mama’s on Washington Square: a green scalloped awning and yellow half-curtains on the corner. */
function mamas(t: Tools): Made {
  const { night } = t.site;
  const [at, turn] = [[-1058.8, 876] as Point, 82];
  const a = (turn * PI) / 180;
  const up = t.site.floor(at[0] + Math.sin(a) * 1.5, at[1] + Math.cos(a) * 1.5);
  const green = '#3f6b57';
  const geos = [...awning(4.2, 0, 3.05, 1.2, [green], 0.14), box(1.9, 0.45, 0.02, -0.5, 1.15, 0.115, '#dcb24a'), ...every(4.2, 0.35, 0).map((x) => piece(new THREE.CircleGeometry(0.175, 10, PI, PI).translate(x, 2.49, 1.35), { color: green }))];
  const object = new THREE.Group();
  object.add(inBlocks([{ at, geos: against(geos, at, turn, up) }], t.stone));
  const name = board('MAMA’S', 1.5, 0.25, night, green, '#f3ead0', { lit: 0.7 });
  name.rotation.y = PI - a;
  name.position.set(at[0] + Math.sin(a) * 1.4, up + 2.63, -at[1] - Math.cos(a) * 1.4);
  object.add(name);
  return { object };
}

/** Two of the figures scratched into the plaster of the Malloch Building, in greys. */
const sgraffito = (kind: number) => (g: CanvasRenderingContext2D, w: number, h: number) => {
  g.fillStyle = '#a9aaa6';
  g.fillRect(0, 0, w, h);
  g.fillStyle = g.strokeStyle = '#eceae3';
  g.lineWidth = w * 0.025;
  const [x, r] = [w / 2, w * 0.36];
  // A globe or a compass at the bottom, a bridge or a ship behind, and someone standing over it.
  g.beginPath();
  g.arc(x, h * 0.78, r, 0, 7);
  g.stroke();
  for (let k = 0; k < 8; k++) {
    const a = (k / 8) * PI * 2;
    g.beginPath();
    g.moveTo(x + Math.cos(a) * r * (k % 2 ? 0.55 : 0.95), h * 0.78 + Math.sin(a) * r * (k % 2 ? 0.55 : 0.95));
    for (const s of [-1, 1]) g.lineTo(x + Math.cos(a + s * PI / 2) * r * 0.13, h * 0.78 + Math.sin(a + (s * PI) / 2) * r * 0.13);
    g.fill();
  }
  for (let k = 0; k < 5; k++) {
    g.beginPath();
    if (kind) g.arc(x, h * 0.62, w * (0.5 + k * 0.06), PI, 0);
    else for (let q = 0; q <= 20; q++) g.lineTo((q / 20) * w, h * (0.55 + k * 0.012) + Math.sin(q * 0.9 + k) * h * 0.006);
    g.stroke();
  }
  g.beginPath();
  g.ellipse(x, h * 0.115, w * 0.1, h * 0.035, 0, 0, 7);
  g.fill();
  g.beginPath();
  for (const [a, b] of [[-0.12, 0.16], [-0.3, 0.19], [-0.36, 0.37], [-0.25, 0.38], [-0.2, 0.26], [-0.17, 0.4], [-0.21, 0.62], [-0.06, 0.62], [0, 0.44], [0.06, 0.62], [0.21, 0.62], [0.17, 0.4], [0.2, 0.26], [0.33, 0.11], [0.42, 0.13], [0.3, 0.19], [0.12, 0.16]]) g.lineTo(x + a * w, b * h);
  g.fill();
};
/** The Malloch Building, 1937: white Streamline Moderne beside the Filbert Steps, seen in Dark Passage. */
function malloch(t: Tools): Made {
  const { night } = t.site;
  const h = new House(t, 'way/262076706');
  const white = '#f0efea';
  h.solid(-14, h.top, white).solid(h.top, h.top + 0.1, '#bdbab2', -0.5);
  h.walls((w, i) => {
    const g: Geo[] = [box(w.length, 0.16, 0.22, 0, h.top - 0.5, 0.06, '#ffffff'), box(w.length, 0.05, 0.05, 0, h.top + 0.85, -0.2, '#c9ccca', 0.5), ...every(w.length, 1.5, 0).map((x) => box(0.04, 0.85, 0.04, x, h.top + 0.45, -0.2, '#c9ccca', 0.5))];
    if (w.length < 3) return g;
    const floors = Math.max(1, Math.floor((h.top - w.low - 0.6) / 3.1));
    for (let f = 0; f < floors; f++) {
      const y = h.top - 2.5 - f * 3.1;
      for (const x of every(w.length, 3.9, 0.4)) {
        // Room is left for the pictures.
        if ((looks(w, -1, -0.18) && x > w.length / 2 - 5.2) || (looks(w, 0.18, 1) && x > w.length / 2 - 0.1)) continue;
        g.push(...pane(2.1, 1.5, x, y, 0.02, '#e2e1dc', i * 11 + f * 3 + x), box(0.06, 1.5, 0.08, x - 0.35, y + 0.75, 0.06, '#e2e1dc'), box(0.06, 1.5, 0.08, x + 0.35, y + 0.75, 0.06, '#e2e1dc'));
      }
    }
    // The glass-brick lift shaft over the front door on Montgomery Street.
    if (looks(w, -1, -0.18)) g.push(box(2.2, h.top - w.low - 0.6, 0.3, -w.length / 2 + 3, (h.top + w.low) / 2, 0.05, '#b9d0d0', 0.8, '#b7a266'), ...every(h.top - w.low - 1, 0.42, 0).map((y) => box(2.2, 0.03, 0.05, -w.length / 2 + 3, (h.top + w.low) / 2 + y, 0.21, '#e8efee')));
    return g;
  });
  const west = h.facing(-1, -0.18);
  // The corner by the steps is curved.
  const corner: Point = [-616.7, 921];
  h.add(piece(new THREE.CylinderGeometry(1.3, 1.3, 2.4, 20).translate(corner[0] + 1.1 - h.mid[0], h.top - 1.3, h.mid[1] - corner[1] + 1.1), { color: '#b9d0d0', shine: 0.7, glow: '#b7a266' }));
  const high = Math.min(10.5, h.top - west.low - 1.2);
  for (const k of [0, 1]) {
    const w = k ? h.facing(0.18, 1) : west;
    const wide = Math.min(2.6, w.length * 0.4);
    // The west figure is by the steps, at the left end of that wall as you face it.
    h.hang(picture(wide, high, night, sgraffito(k)), w, k ? 0 : -w.length / 2 + 1.7 + (west.length > 12 ? 4.6 : 0), h.top - 0.9 - high / 2, 0.07);
  }
  return h.done();
}

/** Julius' Castle, 1923: a wooden folly with battlements and a turret, hanging off the end of Montgomery Street. */
function juliusCastle(t: Tools): Made {
  const { night } = t.site;
  const h = new House(t, 'way/262079667');
  const [wall, trim] = ['#8f918b', '#a9aba4'];
  h.top = Math.max(h.top, 7);
  h.solid(-16, h.top, wall).solid(h.top, h.top + 0.1, '#6a675f', -0.3);
  h.walls((w, i) => {
    const g: Geo[] = [];
    for (let y = h.top - 0.7; y > Math.max(w.low, -8); y -= 0.42) g.push(box(w.length, 0.05, 0.06, 0, y, 0.01, '#7d7f79'));
    g.push(box(w.length, 0.3, 0.35, 0, h.top - 0.1, 0.1, trim), box(w.length, 0.6, 0.16, 0, h.top + 0.3, 0.1, wall), ...every(w.length, 0.95, 0.1).map((x) => box(0.5, 0.45, 0.2, x, h.top + 0.8, 0.1, trim)), ...every(w.length, 0.95, 0.1).map((x) => box(0.16, 0.35, 0.3, x, h.top - 0.45, 0.14, trim)));
    if (w.length > 1.8) for (const x of every(w.length, 1.7, 0.2)) for (const y of [h.top - 2.9, h.top - 6]) if (y > w.low - 1) g.push(...pane(1.3, 1.7, x, y, 0.03, '#d9dad4', i * 5 + x + y));
    return g;
  });
  const g: Geo[] = [drum(2, 2, 12, 0, h.top - 2.6, 0, wall, 8), drum(2.15, 2.45, 0.6, 0, h.top + 3.4, 0, trim, 8), drum(2.45, 2.45, 0.5, 0, h.top + 3.9, 0, wall, 8)];
  for (let k = 0; k < 8; k++) {
    const a = ((k + 0.5) / 8) * PI * 2;
    g.push(...pane(1, 1.6, 0, h.top + 1, 1.86, '#d9dad4', k).map((q) => q.rotateY(a)), box(0.75, 0.5, 0.25, 0, h.top + 4.35, 2.2, trim).rotateY(a), box(0.2, 0.5, 0.35, 0, h.top + 2.85, 2.05, trim).rotateY(a));
  }
  h.add(...g.map((q) => q.translate(-665.4 - h.mid[0], 0, h.mid[1] - 1057.6)));
  const bay = h.facing(0.99, 0.16);
  const name = letters('JULIUS’ CASTLE', 6.5, 0.8, night, '#d7d8d2', '#ffd9a0');
  h.hang(name, { ...bay, at: [-655.6, 1045.5] }, 0, h.top - 0.55, 2.3);
  const door = h.facing(-0.16, -0.98);
  return h.hang(board('JULIUS’ CASTLE', 3.4, 0.5, night, '#1f2022', '#e6cf95'), door, 0, door.low + 3, 0.4).done();
}

/** Dentils, frieze and all, along the top of a wall. */
const dentils = (length: number, y: number, color: string): Geo[] => [...cornice(length, y, 0.1, color, 0.7), ...every(length, 0.55, 0.1).map((x) => box(0.24, 0.26, 0.45, x, y - 0.28, 0.25, color))];
/** A stack of round bay windows. */
const roundBay = (x: number, from: number, to: number, floors: number, wall: string, trim: string, seed: number): Geo[] => {
  const tall = (to - from) / floors;
  const r = 1.35;
  const g: Geo[] = [piece(new THREE.CylinderGeometry(r, r, to - from, 20).scale(1, 1, 0.75).translate(x, (from + to) / 2, 0), { color: wall }), piece(new THREE.CylinderGeometry(r, 0.3, 0.7, 20).scale(1, 1, 0.75).translate(x, from - 0.35, 0), { color: trim })];
  for (let f = 0; f <= floors; f++) g.push(piece(new THREE.CylinderGeometry(r + 0.12, r + 0.12, 0.2, 20).scale(1, 1, 0.75).translate(x, from + f * tall, 0), { color: trim }));
  for (let f = 0; f < floors; f++) for (const a of [-0.95, 0, 0.95]) g.push(...pane(0.75, tall * 0.6, 0, 0, 0, trim, seed + f * 3 + a).map((q) => q.rotateY(a).translate(x + Math.sin(a) * r * 1.01, from + f * tall + tall * 0.2, Math.cos(a) * r * 0.79)));
  return g;
};
/** Script letters on nothing at all, lit from inside. */
const script = (text: string, wide: number, high: number, night: { value: number }, color: string, lit = 1.2) =>
  picture(wide, high, night, (g, w, h) => {
    g.fillStyle = color;
    [g.textAlign, g.textBaseline] = ['center', 'middle'];
    g.font = `italic 700 ${h * 0.72}px "Snell Roundhand", "Brush Script MT", Georgia, cursive`;
    g.fillText(text, w / 2, h * 0.52, w * 0.94);
  }, { lit, clear: true, detail: 150 });

/** Tosca Cafe, across Columbus from City Lights: green brick, cream trim, and a rust-red sign over the roof. */
function tosca(t: Tools): Made {
  const { night } = t.site;
  const h = new House(t, 'way/148666773');
  const [green, cream, stone] = ['#6c705e', '#efe7cf', '#e6ded2'];
  h.solid(-6, h.top, green).solid(h.top, h.top + 0.1, '#5a5650', -0.4);
  const front = h.facing(-0.67, -0.74);
  const L = front.length;
  h.walls((w) => {
    if (w.at !== front.at && !looks(w, -0.67, -0.74, 0.97)) return w.length > 5 && looks(w, 0.1, -1, 0.5) ? windows(w, w.low + 4.8, 1, 3, cream, 5) : [];
    const y = w.low;
    const g: Geo[] = [box(L, 1.1, 0.35, 0, h.top + 0.4, 0, green), ...dentils(L, h.top - 0.9, cream), box(L, 0.18, 0.45, 0, h.top + 1, 0, cream), box(L, 0.4, 0.35, 0, y + 4.5, 0.12, cream)];
    // The rounded pediment in the middle.
    const s = new THREE.Shape();
    s.moveTo(-2.6, 0).lineTo(2.6, 0).lineTo(2.6, 0.7).quadraticCurveTo(0, 2.1, -2.6, 0.7).lineTo(-2.6, 0);
    const curve = new THREE.QuadraticBezierCurve3(new THREE.Vector3(-2.8, h.top + 1.7, 0.1), new THREE.Vector3(0, h.top + 3.15, 0.1), new THREE.Vector3(2.8, h.top + 1.7, 0.1));
    g.push(piece(new THREE.ExtrudeGeometry(s, { depth: 0.35, bevelEnabled: false }).translate(0, h.top + 1, -0.18), { color: green }), piece(new THREE.TubeGeometry(curve, 16, 0.16, 6), { color: cream }), piece(new THREE.CircleGeometry(0.3, 16).translate(0, h.top + 1.65, 0.2), { color: '#d9a441' }));
    for (let k = 0; k < 5; k++) {
      const x = ((k + 0.5) / 5 - 0.5) * L;
      const up = y + 5.4;
      g.push(box(1.75, 3, 0.16, x, up + 1.35, 0.05, cream), ...pane(1, 2, x, up + 0.3, 0.12, cream, k * 3));
      if (k < 4) g.push(...[-0.22, 0.22].map((d) => box(0.07, 2.4, 0.08, x + L / 10 + d, up + 1.35, 0.03, cream)), box(0.3, 0.3, 0.1, 0, 0, 0, cream).rotateZ(PI / 4).translate(x + L / 10, up + 1.35, 0.04));
    }
    // The café's own front, pale stone with a pointed window.
    const a = -L / 2 + 3.7;
    g.push(box(6.8, 4.9, 0.3, a, y + 1.8, 0.02, stone), ...pane(2.6, 0.7, a, y + 2.95, 0.18, '#3a2f28', 2), ...[-2.4, 2.4].map((d) => box(0.55, 0.7, 0.1, a + d, y + 3.3, 0.16, '#2a2420')), box(1.6, 2.4, 0.12, a - 2.1, y + 1.1, 0.14, '#3a2a20', 0.2), box(2, 0.2, 0.3, a - 2.1, y + 2.45, 0.2, '#6b4030'), ...lancet(2.6, 2.3, a + 1.1, y + 0.45, 0.19, '#c07a3a', '#2a2226'));
    g.push(box(3, 2.5, 0.1, a + 5.7, y + 1.2, 0.12, '#1d1f1c'), box(2.6, 2.7, 0.1, L / 2 - 1.8, y + 1.3, 0.12, '#17161a'), ...awning(3, L / 2 - 1.8, y + 3.1, 1.6, ['#6b1f2b'], 0.1));
    return g;
  });
  h.hang(board('TOSCA CAFE', 4.6, 0.62, night, '#f1ece0', '#5b5a55', { font: 'Gabarito Variable, Gabarito, sans-serif', lit: 0.8 }), front, -L / 2 + 3.7, front.low + 4.05, 0.24);
  return h.hang(blade('TOSCA', 1.05, 5.4, night, '#a2492c', '#f3e6cf'), front, -L / 10 - 0.2, front.low + 8, 1, PI / 2).done();
}

/** Molinari, the delicatessen: a blue sign, a striped awning and hams in the window. */
function molinari(t: Tools): Made {
  const { night } = t.site;
  const h = new House(t, 'way/206629810');
  const [wall, trim] = ['#e9dfbe', '#f5eed6'];
  h.solid(-6, h.top, wall).solid(h.top, h.top + 0.1, '#5a5650', -0.4);
  const front = h.facing(0.64, 0.77);
  h.walls((w) => {
    if (w.length < 5) return [];
    const y = w.low;
    const g: Geo[] = [...dentils(w.length, h.top - 0.6, trim)];
    if (!looks(w, 0.64, 0.77, 0.97)) return looks(w, 1, 0.1, 0.8) ? [...g, ...windows(w, y + 5.2, 2, 3.3, trim, 4)] : [];
    g.push(box(w.length, 0.4, 0.45, 0, y + 5.25, 0.15, trim), ...[-w.length / 2 + 0.4, w.length / 2 - 0.4].map((x) => box(0.8, 5.2, 0.2, x, y + 2.3, 0.05, trim)));
    for (const x of [-w.length * 0.2, w.length * 0.24]) g.push(...roundBay(x, y + 6.1, h.top - 0.5, 2, wall, trim, x));
    g.push(...arch(1.2, 2.6, -w.length / 2 + 1.7, y + 0.1, 0.06, '#5a4a3a', trim));
    const wide = 7.6;
    g.push(...shopfront(wide, y, 3, '#2a2522', '#2b2a2c').map((q) => q.translate(1, 0, 0)), box(1.7, 2.5, 0.08, 1, y + 1.2, 0.14, '#1f1a18'), ...awning(wide + 0.5, 1, y + 2.95, 1.3, ['#2f6db0', '#f4f3ee'], 0.1));
    // Cheeses and salami on strings.
    for (let k = 0; k < 13; k++) g.push(drum(0.07, 0.07, 0.45 + chance(k) * 0.2, 1 - wide / 2 + 0.6 + k * 0.53, y + 2.3, 0.2, ['#a3563f', '#d9b765', '#8f4334'][k % 3], 8));
    return g;
  });
  h.hang(picture(7.4, 1.65, night, (g, w, y) => {
    g.fillStyle = '#22439a';
    g.fillRect(0, 0, w, y);
    g.fillStyle = '#f7f5ee';
    g.fillRect(0, y * 0.7, w, y * 0.3);
    [g.textAlign, g.textBaseline] = ['center', 'middle'];
    g.fillStyle = '#f3e3b6';
    g.font = `italic 700 ${y * 0.56}px "Snell Roundhand", "Brush Script MT", Georgia, cursive`;
    g.fillText('Molinari', w / 2, y * 0.36);
    g.font = `800 ${y * 0.23}px "Helvetica Neue", Arial, sans-serif`;
    g.fillStyle = '#22439a';
    g.fillText('DELICATESSEN', w / 2, y * 0.86);
    g.fillStyle = '#c8302b';
    g.fillText('373', w * 0.08, y * 0.86);
    g.fillText('373', w * 0.92, y * 0.86);
  }, { lit: 0.7, detail: 130 }), front, 1, front.low + 4.2, 0.24);
  return h.done();
}

/** Round a corner: a canopy on a post, with a name bent about it. */
const canopy = (r: number, y: number, tall: number, bands: string[]): Geo[] => [drum(r, r, tall, 0, y, 0, bands[0], 32), ...bands.slice(1).map((c, k) => drum(r + 0.05, r + 0.05, 0.09, 0, y - tall * 0.32 + k * 0.17, 0, c, 32)), drum(r * 0.96, r * 0.96, 0.05, 0, y - tall / 2 - 0.02, 0, '#e8d9b0', 32)];

/** Original Joe's, on the corner of the square: gold awnings, and its name in neon round a grey drum. */
function originalJoes(t: Tools): Made {
  const { night } = t.site;
  const h = new House(t, 'way/288487235');
  h.top = Math.max(h.top, 11.8);
  const [wall, trim] = ['#d5d2ca', '#e9e7e0'];
  h.solid(-6, h.top, wall).solid(h.top, h.top + 0.1, '#5a5650', -0.4);
  h.walls((w, i) => {
    if (!looks(w, 0.16, 1, 0.5) && !looks(w, 1, -0.16, 0.5)) return [];
    const g: Geo[] = [...cornice(w.length, h.top - 0.6, 0.05, trim, 0.6), box(w.length, 0.35, 0.3, 0, w.low + 4.3, 0.1, '#6b675f')];
    if (w.length > 0.9) for (const f of [0, 1]) for (const x of w.length > 2 ? every(w.length, 2, 0.4) : [0]) g.push(...pane(Math.min(1.05, w.length - 0.2), 1.8, x, w.low + 5.4 + f * 3, 0.02, trim, i * 5 + f + x));
    g.push(...glazed(w.length, w.low, 3, '#4c4a47', '#39363a'));
    if (w.length > 2.4) g.push(...every(w.length, 3.2, 0).flatMap((x) => awning(Math.min(2.7, w.length - 0.2), x, w.low + 3.3, 1.1, ['#d79a2e'], 0.12)));
    return g;
  });
  const at: Point = [-1036.8, 748.4];
  const low = t.site.ground(...at) - h.base;
  const [x, z] = [at[0] - h.mid[0], h.mid[1] - at[1]];
  const drumOf = [...canopy(2.5, low + 4.3, 1.5, ['#55534f', '#c98a2c', '#c98a2c']), drum(0.17, 0.17, 3.6, 0.9, low + 1.8, -0.9, '#33312f', 14)];
  // Clipped box in tubs, either side of the door.
  for (const a of [-0.35, 1.9]) drumOf.push(drum(0.42, 0.34, 0.6, Math.cos(a) * 2.5, low + 0.4, -Math.sin(a) * 2.5, '#3a2d26', 14), piece(new THREE.IcosahedronGeometry(0.42, 1).translate(Math.cos(a) * 2.5, low + 0.95, -Math.sin(a) * 2.5), { color: '#4b6a38' }));
  h.add(...drumOf.map((q) => q.translate(x, 0, z)));
  const name = script('Original Joe’s', 5, 1.3, night, '#fff6dc', 1.8);
  // The flat sign is bent to the drum.
  const p = name.geometry = new THREE.PlaneGeometry(5, 1.3, 24, 1);
  const pos = p.getAttribute('position');
  for (let i = 0; i < pos.count; i++) {
    const a = pos.getX(i) / 2.62;
    pos.setXYZ(i, Math.sin(a) * 2.62, pos.getY(i), Math.cos(a) * 2.62);
  }
  p.computeVertexNormals();
  name.position.set(at[0], h.base + low + 4.45, -at[1]);
  // Towards the crossing, north-east.
  name.rotation.y = PI * 0.75;
  h.group.add(name);
  return h.done();
}

/** Tony's Pizza Napoletana, across the street: a striped canopy on the corner and a red neon sign. */
function tonys(t: Tools): Made {
  const { night } = t.site;
  const h = new House(t, 'way/32611696');
  const [wall, trim] = ['#8b977d', '#e8dfc4'];
  h.solid(-6, h.top, wall).solid(h.top, h.top + 0.1, '#5a5650', -0.4);
  h.walls((w, i) => {
    if (!looks(w, -1, 0.16, 0.5) && !looks(w, 0.16, 1, 0.5)) return [];
    const g: Geo[] = [...cornice(w.length, h.top - 0.6, 0.05, trim, 0.7), box(w.length, 0.35, 0.3, 0, w.low + 4.2, 0.1, trim)];
    if (w.length > 0.9) for (const f of [0, 1]) for (const x of w.length > 2 ? every(w.length, 2.3, 0.4) : [0]) g.push(...pane(Math.min(1.05, w.length - 0.2), 1.8, x, w.low + 5.1 + f * 3, 0.02, '#a4473a', i * 5 + f + x));
    g.push(...glazed(w.length, w.low, 3.1, '#2b1a1a', '#5a1d20'));
    if (w.length > 3) g.push(...awning(w.length * 0.8, 0, w.low + 3.5, 1.1, ['#8d2226'], 0.1));
    return g;
  });
  const at: Point = [-1020.4, 752.6];
  const low = t.site.ground(...at) - h.base;
  h.add(...[...canopy(2, low + 3.9, 0.9, ['#d9c79a', '#c8302b', '#f4f2ea', '#2f8a4c']), box(0.55, 3.5, 0.55, 0, low + 1.7, 0, '#2a1c1c')].map((q) => q.translate(at[0] - h.mid[0], 0, h.mid[1] - at[1])));
  const sign = new THREE.Group();
  for (const s of [0, PI]) {
    const face = picture(2.5, 1.7, night, (g, w, y) => {
      g.beginPath();
      [[0.02, 0.03], [0.98, 0.03], [0.98, 0.72], [0.5, 0.97], [0.02, 0.72]].forEach(([a, b]) => g.lineTo(a * w, b * y));
      g.closePath();
      g.fillStyle = '#17120f';
      g.fill();
      g.lineWidth = w * 0.03;
      g.strokeStyle = '#e02a2a';
      g.stroke();
      g.fillStyle = '#f7f4ec';
      g.fillRect(w * 0.08, y * 0.35, w * 0.84, y * 0.27);
      [g.textAlign, g.textBaseline] = ['center', 'middle'];
      g.font = `700 ${y * 0.23}px Georgia, serif`;
      g.fillText('TONY’S', w / 2, y * 0.21, w * 0.8);
      g.font = `700 ${y * 0.14}px Georgia, serif`;
      g.fillText('NAPOLETANA', w / 2, y * 0.71, w * 0.62);
      g.fillStyle = '#c4181f';
      g.font = `900 ${y * 0.28}px "Helvetica Neue", Arial, sans-serif`;
      g.fillText('PIZZA', w / 2, y * 0.495, w * 0.78);
    }, { lit: 1.4, clear: true, detail: 150 });
    face.rotation.y = s;
    face.position.z = s ? -0.05 : 0.05;
    sign.add(face);
  }
  return h.hang(sign, h.facing(-1, 0.16), 1.2, low + 6.1, 1.7, PI / 2).done();
}

/** The Savoy Tivoli on Grant: brown boards and bays, a red and green striped awning, and a yellow sign. */
function savoyTivoli(t: Tools): Made {
  const { night } = t.site;
  const h = new House(t, 'way/260958974');
  h.top = Math.max(h.top, 11);
  const [wall, bay, trim, plum, dark] = ['#6f6250', '#85765f', '#57544a', '#74323a', '#25262a'];
  h.solid(-6, h.top, wall).solid(h.top, h.top + 0.1, '#5a5650', -0.4);
  const front = h.facing(-1, -0.16);
  const L = front.length;
  h.walls((w) => {
    if (w.at !== front.at && !looks(w, -1, -0.16, 0.97)) return [];
    const y = w.low;
    const g: Geo[] = [...dentils(L, h.top - 0.6, trim), box(L, 0.4, 0.4, 0, y + 4.4, 0.12, trim), box(L, 0.12, 0.5, 0, y + 4.65, 0.16, plum)];
    for (const x of [-L * 0.36, -L * 0.02, L * 0.33]) {
      const s = new THREE.Shape([[-1.6, 0], [-1, -0.95], [1, -0.95], [1.6, 0]].map(([a, b]) => new THREE.Vector2(a, b)));
      g.push(piece(new THREE.ExtrudeGeometry(s, { depth: h.top - y - 5.6, bevelEnabled: false }).rotateX(-PI / 2).translate(x, y + 4.8, 0), { color: bay }));
      const tall = (h.top - y - 5.6) / 2;
      for (const f of [0, 1]) {
        const up = y + 5.1 + f * tall;
        for (const [at, z, turn, wide] of [[0, 0.97, 0, 1.5], [-1.32, 0.5, -1, 0.7], [1.32, 0.5, 1, 0.7]]) g.push(...pane(wide, tall * 0.62, 0, 0, 0, trim, x + f + at).map((q) => q.rotateY(turn).translate(x + at, up + 0.35, z)));
        g.push(box(2.2, 0.16, 0.2, x, up + 0.15, 0.97, plum), box(2.3, 0.16, 0.25, x, up + tall * 0.62 + 0.55, 0.97, plum));
      }
    }
    // Between the bays, a window on each floor and an iron fire escape.
    const flat = (h.top - y - 5.6) / 2;
    for (const x of [-L * 0.19, L * 0.155]) for (const f of [0, 1]) {
      const up = y + 5.1 + f * flat;
      g.push(...pane(1, flat * 0.62, x, up + 0.35, 0.02, trim, x + f * 3), box(2.7, 0.06, 0.95, x, up, 0.5, '#2c3131'), ...[0.45, 0.9].map((k) => box(2.7, 0.04, 0.04, x, up + k, 0.96, '#2c3131')));
      for (let k = 0; k <= 10; k++) g.push(box(0.025, 0.9, 0.025, x - 1.35 + k * 0.27, up + 0.45, 0.96, '#2c3131'));
      if (!f) for (const d of [0, 0.45]) g.push(piece(new THREE.BoxGeometry(0.05, flat * 1.12, 0.05).rotateZ(0.42).translate(x + d - 0.2, up + flat / 2, 0.7), { color: '#2c3131' }));
    }
    // Left: the bar behind its grille and awning. Middle: the way in. Right: the old pointed arches.
    const third = L * 0.55;
    g.push(...shopfront(third, y, 3, '#2b2b2c', '#4a4b4c').map((q) => q.translate(-L / 2 + third / 2, 0, 0)), ...awning(third, -L / 2 + third / 2, y + 3.75, 1.7, ['#b5574f', '#7d8258'], 0.1));
    g.push(box(2.2, 4, 0.2, -L / 2 + third + 1.3, y + 1.7, 0.06, dark), box(1.5, 2.7, 0.1, -L / 2 + third + 1.3, y + 1.25, 0.18, '#2a1a1a'));
    const wide = L - third - 2.8;
    const mid = L / 2 - wide / 2;
    g.push(box(wide, 4.5, 0.4, mid, y + 1.6, 0.05, dark));
    for (const s of [-1, 1]) {
      const x = mid + (s * wide) / 4;
      g.push(...lancet(wide * 0.42, 2.7, x, y + 0.85, 0.27, '#c98a3a', '#3f4044'), ...lancet(wide * 0.35, 2.4, x, y + 0.95, 0.3, '#d99a4a', '#2c2f30'));
    }
    // A little roof of clay tiles.
    for (let k = 0; k < Math.floor(wide / 0.28); k++) g.push(piece(new THREE.CylinderGeometry(0.12, 0.12, 1.1, 7).rotateX(PI / 2 + 0.5).translate(mid - wide / 2 + 0.14 + k * 0.28, y + 3.95, 0.55), { color: ['#7a3d2b', '#85472f', '#6e3525'][k % 3] }));
    return g;
  });
  h.hang(board('THE SAVOY TIVOLI  est. 1907', 6, 0.3, night, '#6a7050', '#f0e6c8', { lit: 0.5 }), front, -L / 2 + L * 0.275, front.low + 3.2, 1.86);
  return h.hang(blade('SAVOY TIVOLI', 0.9, 3.2, night, '#efc818', '#a8281f'), front, -L / 2 + 0.6, front.low + 6.2, 0.9, PI / 2).done();
}

/** The Saloon, which has poured drinks on this corner since 1861. */
function saloon(t: Tools): Made {
  const { night } = t.site;
  const h = new House(t, 'way/32858591');
  const [red, grey, yellow] = ['#a8594a', '#a9b0b6', '#e8b422'];
  h.solid(-6, h.top, red).solid(h.top, h.top + 0.1, '#5a5650', -0.4);
  const [grant, fresno] = [h.facing(-1, -0.13), h.facing(0.14, -1)];
  h.walls((w) => {
    const front = looks(w, -1, -0.13);
    if (!front && !looks(w, 0.14, -1)) return [];
    const y = w.low;
    const g: Geo[] = [...cornice(w.length, h.top - 0.6, 0.1, grey, 0.8)];
    for (let k = 0; y + 4.5 + k * 0.28 < h.top - 0.7; k++) g.push(box(w.length, 0.035, 0.04, 0, y + 4.5 + k * 0.28, 0.01, '#a04232'));
    for (const x of every(w.length, 2.3, 0.3)) for (const f of [0, 1]) if (y + 4.7 + f * 2.9 < h.top - 1.8) g.push(...pane(0.95, 1.7, x, y + 4.7 + f * 2.9, 0.03, '#e8e2d2', x + f * 7));
    g.push(box(w.length, 3.6, 0.16, 0, y + 1.6, 0.02, grey), box(w.length + 0.1, 0.85, 0.3, 0, y + 3.75, 0.08, red), ...[3.32, 4.2].map((u) => box(w.length + 0.15, 0.1, 0.4, 0, y + u, 0.1, yellow)));
    if (front) g.push(box(2.1, 2.3, 0.1, -0.9, y + 1.75, 0.1, yellow), piece(new THREE.PlaneGeometry(1.85, 2.05).translate(-0.9, y + 1.75, 0.17), { color: '#2a2422', shine: 0.7, glow: '#b06a2c' }), box(1.3, 2.9, 0.1, w.length / 2 - 0.75, y + 1.35, 0.1, '#17110f'));
    else g.push(box(1.3, 2.9, 0.1, -w.length / 2 + 0.75, y + 1.35, 0.1, '#17110f'), ...arch(1.7, 1.5, -w.length / 2 + 3.1, y + 1.9, 0.1, '#33302e', '#8e959b', '#b06a2c'), ...every(w.length - 5, 3.4, 0.3).flatMap((x) => arch(1.5, 1.5, x + 2.5, y + 1.9, 0.1, '#33302e', '#8e959b', '#b06a2c')));
    return g;
  });
  const words = (text: string, wide: number, high: number, color: string, back?: string) => picture(wide, high, night, (g, w, y) => {
    if (back) {
      g.fillStyle = back;
      g.fillRect(0, 0, w, y);
    }
    g.fillStyle = color;
    [g.textAlign, g.textBaseline] = ['center', 'middle'];
    g.font = `800 ${y * 0.8}px Georgia, serif`;
    g.fillText(text, w / 2, y * 0.54, w * 0.94);
  }, { clear: !back, lit: 0.7, detail: 170 });
  h.hang(words('SALOON', 1.6, 0.5, '#e8b422'), grant, -0.9, grant.low + 2, 0.2).hang(words('1232', 1.7, 0.6, '#4a3626'), grant, 0, grant.low + 3.76, 0.25);
  return h.hang(words('SALOON', 1.9, 0.75, '#e8b422', '#bf4f3c'), fresno, -fresno.length / 2 + 3.1, fresno.low + 1.2, 0.14).hang(words('1232', 1.7, 0.6, '#4a3626'), fresno, -fresno.length / 2 + 2.4, fresno.low + 3.76, 0.25).done();
}

/** Caffe Trieste, 1956: green frames and a red pier, on the ground floor of a bigger building. */
function trieste(t: Tools): Made {
  const h = new House(t, 'way/288488723');
  const { night } = t.site;
  const [green, red] = ['#2c6a4a', '#b03a2e'];
  const [east, north] = [h.facing(0.988, 0.157), h.facing(-0.16, 0.98)];
  const wide = 7;
  // Each stretch starts at the shared corner: the right end of the east wall, and the left end of the north one.
  [[east, 1], [north, -1]].forEach(([wall, end]) => {
    const w = wall as Wall;
    const mid = (end as number) * (w.length / 2 - wide / 2);
    const turn = Math.atan2(w.out[0], -w.out[1]);
    const low = t.site.ground(w.at[0] - w.out[1] * mid + w.out[0], w.at[1] + w.out[0] * mid + w.out[1]) - h.base;
    const g: Geo[] = [...shopfront(wide, low, 3, green, '#27523d'), box(wide, 0.5, 0.3, 0, low + 3.15, 0.08, green), ...every(wide, 2.1, 0.25).map((x) => box(0.12, 2.9, 0.2, x + 1, low + 1.4, 0.08, green)), box(0.6, 3.4, 0.36, (end as number) * (wide / 2 - 0.3), low + 1.6, 0.06, red)];
    const [x, z] = [w.at[0] - w.out[1] * mid - h.mid[0], h.mid[1] - (w.at[1] + w.out[0] * mid)];
    h.add(...g.map((q) => q.rotateY(turn).translate(x, 0, z)));
    h.hang(blade('ESPRESSO', 0.45, 2, night, green, '#f4efdc'), w, mid - (end as number) * 3.2, low + 4.6, 0.75, PI / 2);
  });
  return h.done({ instead: [], of: [h.id] });
}

/** Gino and Carlo's green sign, which stands two floors tall over Green Street. */
function ginoAndCarlo(t: Tools): Made {
  const sign = blade('GINO & CARLO', 1.1, 5.2, t.site.night, '#1f5a41', '#eef0e4');
  sign.position.set(-937, t.site.floor(-937, 676.4) + 7, -677);
  sign.rotation.y = PI / 2;
  const object = new THREE.Group();
  object.add(sign);
  return { object };
}

const BRONZE = '#3d4a45';
/** A standing figure in bronze, about life size and a bit. */
function person(color: string, { arm = 0, other = 0, lean = 0, coat = true, hat = false } = {}): Geo[] {
  const at = (g: THREE.BufferGeometry) => piece(g, { color, shine: 0.45 });
  const g: Geo[] = [];
  for (const s of [-1, 1]) g.push(at(new THREE.CapsuleGeometry(0.1, 0.72, 4, 9).translate(s * 0.13, 0.5, s * 0.04)), at(new THREE.SphereGeometry(0.11, 9, 7).scale(0.9, 0.6, 1.7).translate(s * 0.14, 0.06, s * 0.04 + 0.08)));
  g.push(at(new THREE.CapsuleGeometry(0.22, 0.46, 5, 12).scale(1.05, 1, 0.75).translate(0, 1.24, 0)), at(new THREE.CylinderGeometry(0.075, 0.09, 0.16, 8).translate(0, 1.63, 0)), at(new THREE.SphereGeometry(0.135, 12, 10).scale(0.9, 1.15, 1).translate(0, 1.8, 0.01)));
  if (coat) g.push(at(new THREE.CylinderGeometry(0.24, 0.35, 0.75, 12, 1, true).scale(1, 1, 0.8).translate(0, 0.86, -0.03)));
  if (hat) g.push(at(new THREE.CylinderGeometry(0.1, 0.17, 0.16, 10).translate(0, 1.96, 0)), at(new THREE.SphereGeometry(0.2, 10, 5, 0, PI * 2, 0, PI / 2).scale(0.85, 0.3, 1.35).translate(0, 1.89, -0.05)));
  for (const [s, up] of [[1, arm], [-1, other]]) g.push(at(new THREE.CapsuleGeometry(0.07, 0.6, 4, 8).translate(0, -0.33, 0).rotateZ(s * (0.16 + up)).translate(s * 0.25, 1.5, 0.03)));
  return lean ? g.map((q) => q.rotateX(lean)) : g;
}

/** Washington Square: Franklin in the middle, the firemen by the playground, and the pool at Marini Plaza. */
function washingtonSquare(t: Tools): Made {
  const { put, site } = t;
  const group = new THREE.Group();
  const granite = '#b4b2ab';
  const along: Point = [0.988, 0.158];
  const franklin: Geo[] = [box(3, 0.35, 3, 0, 0.17, 0, granite), box(2.3, 0.4, 2.3, 0, 0.5, 0, granite), box(1.35, 2.7, 1.35, 0, 2, 0, granite), box(1.6, 0.45, 1.6, 0, 3.55, 0, granite), box(1.75, 0.18, 1.75, 0, 3.85, 0, granite), piece(new THREE.CylinderGeometry(0.62, 1.1, 0.7, 4).rotateY(PI / 4).translate(0, 4.3, 0), { color: granite }), drum(0.6, 0.5, 0.45, 0, 4.85, 0, granite, 16), box(0.95, 0.12, 0.95, 0, 5.1, 0, granite)];
  for (let k = 0; k < 4; k++) franklin.push(gable(0.12, 1.5, 0.6, 3.94, granite).rotateY(PI / 2).translate(0, 0, 0.78).rotateY((k * PI) / 2), ...every(1.5, 0.3, 0).map((x) => box(0.14, 0.2, 0.12, x, 3.25, 0.72, granite).rotateY((k * PI) / 2)));
  franklin.push(...person(BRONZE, { arm: 0.05, other: -0.1 }).map((q) => q.scale(1.15, 1.15, 1.15).translate(0, 5.16, 0)), box(0.3, 0.38, 0.1, 0.4, 6.5, 0.22, BRONZE, 0.4));
  group.add(put(franklin, [-1102.1, 801.4], along));
  const F: Point = [-1161.1, 803.4];
  const green = '#5b8272';
  const travertine = '#d9d5c6';
  const firemen: Geo[] = [
    drum(3.4, 3.4, 0.12, 0, 0.1, 0, '#9a5545', 32), drum(1.65, 1.6, 0.35, 0, 0.3, 0, travertine, 32), drum(1.4, 1.36, 2.3, 0, 1.6, 0, travertine, 32), drum(1.3, 1.25, 0.2, 0, 2.82, 0, green, 28, 0.4),
    ...person(green, { arm: 2.45, coat: false, hat: true }).map((q) => q.scale(1.25, 1.25, 1.25).rotateY(-0.2).translate(0.3, 2.9, 0.25)),
    // One carries someone out, and one kneels with the hose.
    ...person(green, { arm: 0.7, other: 0.5 }).map((q) => q.scale(1.25, 1.25, 1.25).rotateY(0.3).translate(-0.45, 2.9, 0.1)),
    piece(new THREE.CapsuleGeometry(0.2, 0.95, 5, 10).rotateZ(1.45).translate(-0.62, 4.45, 0.42), { color: green, shine: 0.4 }), piece(new THREE.SphereGeometry(0.16, 10, 8).translate(-1.25, 4.42, 0.42), { color: green, shine: 0.4 }),
    ...person(green, { arm: 0.6, hat: true, lean: 0.35 }).map((q) => q.scale(1.15, 0.78, 1.15).rotateY(1.7).translate(0.55, 2.9, -0.5)),
    piece(new THREE.TubeGeometry(new THREE.CatmullRomCurve3([[1, 3.7, -0.5], [1.1, 3.1, -0.2], [0.6, 2.98, 0.75], [-0.5, 2.98, 0.8], [-1.05, 3, 0]].map(([x, y, z]) => new THREE.Vector3(x, y, z))), 24, 0.07, 6), { color: green, shine: 0.4 }),
  ];
  group.add(put(firemen, F, [-0.66, 0.75]));
  // Frank Marini's bust, and a man on the rocks bending to drink from the pool.
  group.add(put([box(0.8, 1.5, 0.7, 0, 0.75, 0, granite), piece(new THREE.SphereGeometry(0.32, 12, 8, 0, PI * 2, 0, PI / 2).scale(1.05, 1, 0.7).translate(0, 1.5, 0), { color: BRONZE, shine: 0.45 }), piece(new THREE.SphereGeometry(0.16, 12, 10).scale(0.9, 1.2, 1).translate(0, 1.98, 0.02), { color: BRONZE, shine: 0.45 })], [-1151.7, 754.7], [0.75, 0.66]));
  const rocks: Geo[] = Array.from({ length: 7 }, (_, k) => piece(new THREE.DodecahedronGeometry(0.4 + chance(k) * 0.35).scale(1.2, 0.7, 1).translate(Math.cos(k) * 0.9, 0.15, Math.sin(k * 2.1) * 0.6), { color: ['#8f8a7e', '#7f7b70', '#9b968a'][k % 3] }));
  const drinker = [new THREE.CapsuleGeometry(0.2, 0.6, 5, 10).rotateX(1.25).translate(0, 0.95, 0.1), new THREE.SphereGeometry(0.15, 10, 8).translate(0, 0.72, 0.68), ...[-1, 1].flatMap((s) => [new THREE.CapsuleGeometry(0.09, 0.42, 4, 8).rotateX(-0.5).translate(s * 0.16, 0.75, -0.3), new THREE.CapsuleGeometry(0.08, 0.42, 4, 8).rotateX(1.35).translate(s * 0.16, 0.5, -0.55), new THREE.CapsuleGeometry(0.06, 0.5, 4, 8).translate(s * 0.24, 0.55, 0.45)])].map((q) => piece(q, { color: BRONZE, shine: 0.45 }));
  group.add(put([...rocks, ...drinker], [-1157.2, 757.2], [0.3, 0.95]));
  // The playground: green climbing frames, a slide and a soft floor inside a low fence.
  const play: Geo[] = [];
  const [G, R, Y] = ['#2f6f4a', '#b5402f', '#d9a534'];
  for (const [x, z] of [[-1.3, -1.3], [1.3, -1.3], [-1.3, 1.3], [1.3, 1.3], [4.2, -1], [4.2, 1]]) play.push(drum(0.07, 0.07, 3.1, x, 1.55, z, G, 8));
  play.push(box(2.8, 0.12, 2.8, 0, 1.4, 0, '#8a6a48'), gable(3, 3, 1, 3.05, G), box(3, 0.1, 0.9, 2.8, 1.4, 0, '#8a6a48'), box(3, 0.08, 0.06, 2.8, 2.2, 0.45, Y), box(3, 0.08, 0.06, 2.8, 2.2, -0.45, Y), box(0.7, 0.08, 3.2, 0, 0, 0, R, 0.4).rotateX(0.42).translate(0, 0.75, 2.8), ...Array.from({ length: 6 }, (_, k) => box(0.8, 0.05, 0.05, -1.5 - k * 0.12, 1.25 - k * 0.22, 0, Y).rotateY(PI / 2)));
  // The slide tips down to the ground.
  play.push(...[-0.4, 0.4].map((x) => box(0.06, 0.25, 3.3, 0, 0, 0, R, 0.4).rotateX(0.42).translate(x, 0.85, 2.8)));
  group.add(put(play, [-1165, 820], [0.75, 0.66]));
  const yard: Point[] = [[-1171.6, 816.6], [-1173.4, 820.1], [-1173, 824.1], [-1171.3, 826.8], [-1168.5, 828.5], [-1166.2, 828.9], [-1163.4, 827.3], [-1158.6, 824.6], [-1156.6, 823.2], [-1155.3, 820.8], [-1155.9, 816.4], [-1161.4, 808.8], [-1167.9, 813.7]];
  const fence: Geo[] = [];
  yard.forEach((a, i) => {
    const b = yard[(i + 1) % yard.length];
    const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
    // A gap by the statue is the way in.
    if (i === 10) return;
    for (let d = 0; d < len; d += 0.22) {
      const [e, n] = [a[0] + ((b[0] - a[0]) * d) / len, a[1] + ((b[1] - a[1]) * d) / len];
      fence.push(box(0.03, 1, 0.03, e, site.ground(e, n) + 0.5, -n, '#26392f'));
    }
    const mid: Point = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
    for (const y of [0.15, 0.98]) fence.push(box(len, 0.05, 0.05, 0, 0, 0, '#26392f').rotateY(Math.atan2(b[1] - a[1], b[0] - a[0])).translate(mid[0], site.ground(...mid) + y, -mid[1]));
  });
  group.add(inBlocks([{ at: [-1165, 820], geos: fence }], t.stone));
  return { object: group };
}

const near = ([e, n]: Point, [a, b]: Point, r: number) => Math.hypot(e - a, n - b) < r;
const GARDENS = /^(Filbert|Greenwich) Steps$/;
/** Every public stairway from Russian Hill to the foot of Telegraph Hill, with rails, and flowers beside the famous two. */
function stairs({ site, stone }: Tools): Made {
  const pieces: { at: Point; geos: Geo[] }[] = [];
  const blooms = ['#d5566f', '#f0e2c8', '#e58a3c', '#a35bb5', '#f2c94a', '#e9a0b4'];
  const shrubs: Spot[] = [];
  let odd = 0;
  for (const s of MAP.steps) {
    const line = s.points as Point[];
    const wide = s.wide || 2.5;
    for (let i = 1; i < line.length; i++) {
      const [a, b] = [line[i - 1], line[i]];
      const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
      if (len < 0.3) continue;
      const [x, y] = [(b[0] - a[0]) / len, (b[1] - a[1]) / len];
      const turn = Math.atan2(y, x);
      const at = (d: number, off = 0): Point => [a[0] + x * d - y * off, a[1] + y * d + x * off];
      const rise = Math.abs(site.ground(...b) - site.ground(...a));
      // About 17 centimetres to a step, but never deeper than a stride.
      const n = Math.max(1, Math.round(Math.max(rise / 0.17, len / 0.75)));
      const geos: Geo[] = [];
      for (let k = 0; k < n; k++, odd++) {
        const p = at(((k + 0.5) * len) / n);
        const color = s.wood ? ['#8a7258', '#7d674f', '#94795c'][odd % 3] : ['#bcb7ab', '#b2ada1'][odd % 2];
        geos.push(box(len / n + 0.04, 0.5, wide, 0, rise / n / 2 - 0.23, 0, color).rotateY(turn).translate(p[0], site.floor(...p), -p[1]));
      }
      const sidesWithRail = s.rail || s.wood ? [-1, 1] : [];
      for (const side of sidesWithRail) {
        const [p, q] = [at(0, (side * wide) / 2), at(len, (side * wide) / 2)];
        const count = Math.max(1, Math.ceil(len / 1.8));
        for (let k = 0; k < count; k++) {
          const [u, v] = [k / count, (k + 1) / count].map((f): Point => [p[0] + (q[0] - p[0]) * f, p[1] + (q[1] - p[1]) * f]);
          const [lo, hi] = [site.ground(...u) + 1.05, site.ground(...v) + 1.05];
          const run = len / count;
          const rail = s.wood ? '#7a644c' : '#3f4a45';
          const r = s.wood ? 0.055 : 0.028;
          geos.push(drum(r, r, 1.05, u[0], lo - 0.5, -u[1], rail, 6));
          geos.push(piece(new THREE.CylinderGeometry(r, r, Math.hypot(run, hi - lo), 6).rotateZ(-PI / 2 + Math.atan2(hi - lo, run)).rotateY(turn).translate((u[0] + v[0]) / 2, (lo + hi) / 2, -(u[1] + v[1]) / 2), { color: rail }));
        }
      }
      if (GARDENS.test(s.name)) for (let d = 0.4; d < len; d += 0.8) for (const side of [-1, 1]) {
        const seed = odd + d * 7.3 + side;
        const p = at(d, side * (wide / 2 + 0.55 + chance(seed) * 1.1));
        if (site.built(...p) || site.pavement(...p) || line.some((q) => near(p, q, 0.9))) continue;
        const r = 0.3 + chance(seed + 1) * 0.32;
        const up = site.ground(...p);
        shrubs.push({ east: p[0], north: p[1], up: up - 0.08, turn: chance(seed + 4) * 6.3, scale: r * 1.9, tint: new THREE.Color(['#7f9a5c', '#8fa86a', '#6d8a55', '#9bab66'][Math.floor(chance(seed + 2) * 4)]) });
        if (chance(seed + 3) > 0.4) for (let k = 0; k < 11; k++) {
          const c = chance(seed + k) * 6.3;
          geos.push(piece(new THREE.IcosahedronGeometry(0.035 + chance(k) * 0.03, 0).translate(p[0] + Math.cos(c) * r * 1.1, up + r * (0.9 + chance(seed + k + 5) * 1.1), -p[1] + Math.sin(c) * r * 1.1), { color: blooms[Math.floor(chance(Math.floor(seed / 6)) * blooms.length)] }));
        }
      }
      pieces.push({ at: at(len / 2), geos });
    }
  }
  // Napier Lane is one of the last streets in the city paved in planks.
  const lane: Point[] = [[-553.6, 943.2], [-556.2, 950.3], [-561.3, 983.5]];
  for (let i = 1; i < lane.length; i++) {
    const [a, b] = [lane[i - 1], lane[i]];
    const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
    const geos: Geo[] = [];
    for (let d = 0.12; d < len; d += 0.24, odd++) {
      const p: Point = [a[0] + ((b[0] - a[0]) * d) / len, a[1] + ((b[1] - a[1]) * d) / len];
      geos.push(box(0.225, 0.14, 2.4, 0, 0.1, 0, ['#8a7258', '#7a654e', '#957b5f', '#83694f'][odd % 4]).rotateY(Math.atan2(b[1] - a[1], b[0] - a[0])).translate(p[0], site.ground(...p), -p[1]));
    }
    pieces.push({ at: [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2], geos });
  }
  const green = new Scatter(shrubs, [{ geometry: bush(34), material: leafy() }], { range: 130, max: 320 });
  const group = new THREE.Group();
  group.add(inBlocks(pieces, stone), green.object);
  return { object: group, update: (now) => green.update(now) };
}

/** The courts at Joe DiMaggio Playground, bocce included. */
function courts({ site, stone }: Tools): Made {
  const pieces = MAP.courts.map(({ sport, ring }) => {
    const long = (i: number) => Math.hypot(ring[(i + 1) % 4][0] - ring[i][0], ring[(i + 1) % 4][1] - ring[i][1]);
    const [a, b, , d] = (long(0) > long(1) ? ring : [ring[1], ring[2], ring[3], ring[0]]) as Point[];
    const [l, w] = [Math.hypot(b[0] - a[0], b[1] - a[1]), Math.hypot(d[0] - a[0], d[1] - a[1])];
    const spot = (x: number, y: number): Point => [a[0] + ((b[0] - a[0]) * x) / l + ((d[0] - a[0]) * y) / w, a[1] + ((b[1] - a[1]) * x) / l + ((d[1] - a[1]) * y) / w];
    const turn = Math.atan2(b[1] - a[1], b[0] - a[0]);
    const geos: Geo[] = [];
    // Laid in squares, so it follows what slope there is.
    const slab = (x: number, y: number, long: number, wide: number, up: number, color: string) => {
      const [m, n] = [Math.max(1, Math.ceil(long / 3)), Math.max(1, Math.ceil(wide / 3))];
      for (let i = 0; i < m; i++) for (let j = 0; j < n; j++) {
        const p = spot(x - long / 2 + ((i + 0.5) * long) / m, y - wide / 2 + ((j + 0.5) * wide) / n);
        geos.push(box(long / m, 0.3, wide / n, 0, up - 0.15, 0, color).rotateY(turn).translate(p[0], site.ground(...p), -p[1]));
      }
    };
    const thing = (g: Geo[], x: number, y: number) => {
      const p = spot(x, y);
      geos.push(...g.map((q) => q.rotateY(turn).translate(p[0], site.ground(...p), -p[1])));
    };
    if (sport === 'boules') {
      slab(l / 2, w / 2, l, w, 0.16, '#c9b48e');
      for (const y of [0.08, w - 0.08]) slab(l / 2, y, l, 0.16, 0.42, '#7a5c40');
      for (const x of [0.08, l - 0.08]) slab(x, w / 2, 0.16, w, 0.42, '#7a5c40');
      for (let k = 0; k < 7; k++) thing([piece(new THREE.SphereGeometry(k ? 0.055 : 0.03, 10, 8).translate(0, k ? 0.215 : 0.19, 0), { color: k ? (k % 2 ? '#a8322a' : '#2b6b4c') : '#f3f0e4', shine: 0.5 })], l * 0.72 + (chance(k) - 0.5) * 1.8, w / 2 + (chance(k + 9) - 0.5) * 1.2);
    } else if (sport === 'tennis') {
      const [cl, cw] = [Math.min(23.77, l - 1), Math.min(8.23, w - 1)];
      slab(l / 2, w / 2, l, w, 0.14, '#3f7a5a');
      slab(l / 2, w / 2, cl, cw, 0.16, '#3a6a98');
      for (const s of [-1, 1]) {
        slab(l / 2, w / 2 + (s * cw) / 2, cl, 0.07, 0.18, '#f4f4ee');
        slab(l / 2 + (s * cl) / 2, w / 2, 0.07, cw, 0.18, '#f4f4ee');
        slab(l / 2 + s * 6.4, w / 2, 0.07, cw, 0.18, '#f4f4ee');
      }
      slab(l / 2, w / 2, 12.8, 0.07, 0.18, '#f4f4ee');
      thing([box(0.04, 0.85, cw + 1.4, 0, 0.6, 0, '#2c3331'), box(0.07, 0.07, cw + 1.4, 0, 1.05, 0, '#f4f4ee'), ...[-1, 1].map((s) => drum(0.05, 0.05, 1.1, 0, 0.6, (s * (cw + 1.4)) / 2, '#2c3331', 8))], l / 2, w / 2);
    } else {
      slab(l / 2, w / 2, l, w, 0.14, '#8d4b3d');
      slab(l / 2, w / 2, l - 1, w - 1, 0.16, '#4c7c8c');
      const post = (s: number): Geo[] => [drum(0.08, 0.08, 3.3, 0, 1.65, 0, '#4b5154', 8), box(0.9, 0.08, 0.08, s * 0.45, 3.2, 0, '#4b5154'), box(0.05, 1.05, 1.8, s * 0.9, 3.35, 0, '#f1f1ec'), piece(new THREE.TorusGeometry(0.23, 0.02, 5, 16).rotateX(PI / 2).translate(s * 1.18, 3.05, 0), { color: '#d5582c' })];
      thing(post(1), 0.5, w / 2);
      if (l > 20) thing(post(-1), l - 0.5, w / 2);
    }
    return { at: spot(l / 2, w / 2), geos };
  });
  return { object: inBlocks(pieces, stone) };
}

/** Pavement tables outside the cafés, and lampposts painted green, white and red. */
function streets({ lamps, site, stone }: Tools): Made {
  const group = new THREE.Group();
  const tables: Spot[] = (MAP.tables as [number, number, number][]).flatMap(([e, n, turn]) => {
    const a = (turn * PI) / 180;
    const [x, y] = [Math.sin(a), Math.cos(a)];
    return [-1.2, 1.2].map((s): Spot => {
      const [east, north] = [e + x * 1.05 - y * s, n + y * 1.05 + x * s];
      return { east, north, up: site.floor(east, north), turn: Math.atan2(x, -y) };
    });
  }).filter((s) => site.pavement(s.east, s.north) && !site.built(s.east, s.north));
  const chair = (x: number, s: number): Geo[] => [drum(0.19, 0.19, 0.035, x, 0.45, 0, '#6e4a30', 12), ...[[-0.13, -0.13], [0.13, -0.13], [-0.13, 0.13], [0.13, 0.13]].map(([p, q]) => drum(0.012, 0.012, 0.45, x + p, 0.22, q, '#24211f', 5)), piece(new THREE.TorusGeometry(0.18, 0.016, 5, 14, PI).rotateY(PI / 2).translate(x + s * 0.17, 0.72, 0), { color: '#6e4a30' }), box(0.015, 0.28, 0.015, x + s * 0.17, 0.6, 0.18, '#24211f'), box(0.015, 0.28, 0.015, x + s * 0.17, 0.6, -0.18, '#24211f')];
  const set: Geo[] = [drum(0.31, 0.31, 0.03, 0, 0.74, 0, '#efece2', 20, 0.4), drum(0.025, 0.025, 0.7, 0, 0.37, 0, '#24211f', 8), drum(0.2, 0.17, 0.03, 0, 0.02, 0, '#24211f', 14), ...chair(-0.58, -1), ...chair(0.58, 1), drum(0.035, 0.045, 0.06, -0.12, 0.785, 0.05, '#ffffff', 10, 0.4), drum(0.035, 0.045, 0.06, 0.13, 0.785, -0.06, '#ffffff', 10, 0.4)];
  const cafes = new Scatter(tables, [{ geometry: merge(set), material: stone }], { range: 110, max: 60 });

  const posts = lamps.filter(({ p: [e, n] }) => e > -1420 && e < -640 && n > 495 && n < 1010).map(({ p: [east, north], turn }): Spot => ({ east, north, up: site.floor(east, north), turn }));
  const bands = new Scatter(posts, [{ geometry: merge(['#1f8a4c', '#f4f2ea', '#c8302b'].map((c, k) => drum(0.105, 0.105, 0.36, 0, 2.9 - k * 0.36, 0, c, 12, 0.2))), material: stone }], { range: 220, max: 140 });
  group.add(cafes.object, bands.object);
  return { object: group, update: (now) => (cafes.update(now), bands.update(now)) };
}

const along = (names: RegExp, r: number): [number, number, number][] => MAP.steps.filter((s) => names.test(s.name)).flatMap((s) => s.points.slice(1).flatMap((b, i) => {
  const a = s.points[i];
  const n = Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / 2) || 1;
  return Array.from({ length: n + 1 }, (_, k): [number, number, number] => [a[0] + ((b[0] - a[0]) * k) / n, a[1] + ((b[1] - a[1]) * k) / n, r]);
}));

export const NORTH_BEACH: Sight[] = [
  { city: SF, from: HOME, at: [-799, 446], size: 26, make: cityLights },
  { city: SF, from: HOME, at: [-786, 429], size: 26, make: vesuvio },
  { city: SF, from: HOME, at: [-822, 507], size: 34, make: condor },
  { city: SF, from: HOME, at: [-856, 488], size: 26, make: jazzMural },
  { city: SF, from: HOME, at: [-843, 485], size: 12, clear: [[-843.5, 484.5, 8]], make: books },
  { city: SF, from: HOME, at: [-902, 600], size: 32, make: saintFrancis },
  { city: SF, from: HOME, at: [-1120, 884], size: 42, make: peterAndPaul },
  { city: SF, from: HOME, at: [-664, 328], size: 22, make: sentinel },
  { city: SF, from: HOME, at: [-1125, 671], size: 28, make: fugazi },
  { city: SF, from: HOME, at: [-603, 911], size: 24, make: malloch },
  { city: SF, from: HOME, at: [-666, 1050], size: 22, clear: [[-651, 1048, 11], [-641, 1052, 11], [-655, 1064, 9], [-630, 1056, 9]], make: juliusCastle },
  { city: SF, from: HOME, at: [-736, 446], size: 40, make: tosca },
  { city: SF, from: HOME, at: [-910, 530], size: 28, make: molinari },
  { city: SF, from: HOME, at: [-1045, 736], size: 26, make: originalJoes },
  { city: SF, from: HOME, at: [-1010, 747], size: 22, make: tonys },
  { city: SF, from: HOME, at: [-867, 743], size: 24, make: savoyTivoli },
  { city: SF, from: HOME, at: [-837, 552], size: 18, make: saloon },
  { city: SF, from: HOME, at: [-870, 550], size: 30, make: trieste },
  { city: SF, from: HOME, at: [-937, 678], size: 6, make: ginoAndCarlo },
  { city: SF, from: HOME, at: [-936, 600], size: 12, make: stinkingRose },
  { city: SF, from: HOME, at: [-931, 679], size: 8, make: goldenBoy },
  { city: SF, from: HOME, at: [-800, 508], size: 26, make: bigAls },
  { city: SF, from: HOME, at: [-787, 499], size: 18, make: marconi },
  { city: SF, from: HOME, at: [-1215, 785], size: 32, make: palace },
  { city: SF, from: HOME, at: [-1214, 805], size: 16, make: pellegrini },
  { city: SF, from: HOME, at: [-1598, 1125], size: 45, make: bimbos },
  { city: SF, from: HOME, at: [-763, 514], size: 30, make: beatMuseum },
  { city: SF, from: HOME, at: [-688, 518], size: 26, make: greenTortoise },
  { city: SF, from: HOME, at: [-1047, 994], size: 20, make: fireStation },
  { city: SF, from: HOME, at: [-1308, 1011], size: 40, make: playground },
  { city: SF, from: HOME, at: [-1381, 1000], size: 34, make: library },
  { city: SF, from: HOME, at: [-1419, 1185], size: 26, make: sanRemo },
  { city: SF, from: HOME, at: [-1057, 876], size: 6, make: mamas },
  { city: SF, from: HOME, at: [-1025, 685], size: 330, make: shopfronts },
  { city: SF, from: HOME, at: [-872, 680], size: 110, make: grantLights },
  { city: SF, from: HOME, at: [-1115, 800], size: 75, clear: [[-1102.1, 801.4, 3.5], [-1161.1, 803.4, 5], [-1165, 820, 7], [-1157.2, 757.2, 3], [-1151.7, 754.7, 2]], make: washingtonSquare },
  { city: SF, from: HOME, at: [-900, 850], size: 560, clear: along(GARDENS, 2.2), make: stairs },
  { city: SF, from: HOME, at: [-1300, 990], size: 80, clear: MAP.courts.map(({ ring }): [number, number, number] => [ring.reduce((s, p) => s + p[0], 0) / 4, ring.reduce((s, p) => s + p[1], 0) / 4, 9]), make: courts },
  { city: SF, from: HOME, at: [-1000, 740], size: 440, make: streets },
];
