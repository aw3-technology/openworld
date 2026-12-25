import * as THREE from 'three';
import { mergeGeometries, mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
import { dog } from './dog.ts';
import { type Figure, seated } from './figures.ts';
import { BODY, COAT, EYE, HEAD, LEGS, LID, PLAIN, RIDING, SKIN, WHEEL } from './joints.ts';

/** Builds a person from fitted surfaces: a head with a face, hands with fingers, and clothes cut to the body. */
type V = [number, number, number];
type Geo = THREE.BufferGeometry;
const PI = Math.PI;
/** How far forward an older person carries their head. */
const STOOP = 0.075;
const smooth = (a: number, b: number, x: number) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const mix = (a: number, b: number, t: number) => a + (b - a) * t;
const noise = (x: number) => { const v = Math.sin(x * 127.1) * 43758.5453; return v - Math.floor(v); };

interface Look { kind?: number; color?: string; shine?: number; swing?: number; hinge?: number }
/** Gives a surface its colour and says how it moves. */
function dress(made: Geo, { kind = PLAIN, color = '#ffffff', shine = 0, swing = 0, hinge = 0 }: Look, tint?: (x: number, y: number, z: number, c: THREE.Color) => void): Geo {
  made.deleteAttribute('uv');
  const g = made.index ? made : mergeVertices(made);
  const p = g.getAttribute('position');
  const n = p.count;
  const [col, part] = [new Float32Array(n * 3), new Float32Array(n * 4)];
  const [base, c] = [new THREE.Color(color), new THREE.Color()];
  for (let i = 0; i < n; i++) {
    c.copy(base);
    tint?.(p.getX(i), p.getY(i), p.getZ(i), c);
    c.toArray(col, i * 3);
    part.set([kind, swing, hinge, shine], i * 4);
  }
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  g.setAttribute('part', new THREE.BufferAttribute(part, 4));
  g.setAttribute('glow', new THREE.BufferAttribute(new Float32Array(n * 3), 3));
  return g;
}
/** A closed skin over rows of points. The first and last rows are drawn together at their middles. `cut` leaves a crisp edge there, as cloth has. */
function shell(rows: V[][], cut = false): Geo {
  const n = rows[0].length;
  const mid = (r: V[]): V => [0, 1, 2].map((c) => r.reduce((s, p) => s + p[c], 0) / n) as V;
  const [first, last] = [rows[0], rows[rows.length - 1]];
  const points = [...rows.flat(), mid(first), mid(last), ...(cut ? [...first, ...last] : [])];
  const index: number[] = [];
  for (let r = 0; r < rows.length - 1; r++) for (let i = 0; i < n; i++) {
    const [a, b] = [r * n + i, r * n + ((i + 1) % n)];
    index.push(a, b, a + n, b, b + n, a + n);
  }
  const end = rows.length * n;
  const [head, foot] = cut ? [end + 2, end + 2 + n] : [0, end - n];
  for (let i = 0; i < n; i++) index.push(end, head + ((i + 1) % n), head + i, end + 1, foot + i, foot + ((i + 1) % n));
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(points.flat(), 3));
  g.setIndex(index);
  // Whichever way the rows ran, the outside faces out.
  let volume = 0;
  for (let i = 0; i < index.length; i += 3) {
    const [a, b, c] = [points[index[i]], points[index[i + 1]], points[index[i + 2]]];
    volume += a[0] * (b[1] * c[2] - b[2] * c[1]) - a[1] * (b[0] * c[2] - b[2] * c[0]) + a[2] * (b[0] * c[1] - b[1] * c[0]);
  }
  if (volume < 0) for (let i = 0; i < index.length; i += 3) [index[i], index[i + 1]] = [index[i + 1], index[i]];
  if (volume < 0) g.setIndex(index);
  g.computeVertexNormals();
  return g;
}
/** A tube through some points, as wide as it's told to be at each one. `wide` stretches it along z, and cloth creases round the `bend`. */
function tube(path: V[], radii: number[], sides: number, look: Look, { wide = 1, cuts = 1, crease = 0, bend = 0.6, cut = false } = {}): Geo {
  const curve = new THREE.CatmullRomCurve3(path.map((p) => new THREE.Vector3(...p)), false, 'centripetal');
  const n = (path.length - 1) * cuts;
  const rows: V[][] = [];
  const [at, way, u, v] = Array.from({ length: 4 }, () => new THREE.Vector3());
  // Kept square to z, or to y for those that run from side to side, so nothing twists on the way.
  const [from, to] = [path[0], path[path.length - 1]];
  const across = Math.abs(to[2] - from[2]) > 0.7 * Math.hypot(to[0] - from[0], to[1] - from[1], to[2] - from[2]);
  for (let k = 0; k <= n; k++) {
    const t = k / n;
    curve.getPoint(t, at);
    curve.getTangent(t, way);
    v.set(0, across ? 1 : 0, across ? 0 : 1);
    v.addScaledVector(way, -v.dot(way)).normalize();
    u.crossVectors(v, way).normalize();
    const j = Math.min(path.length - 2, Math.floor(k / cuts));
    const r = mix(radii[j], radii[j + 1], smooth(0, 1, k / cuts - j));
    const ends = k === 0 || k === n;
    rows.push(Array.from({ length: sides }, (_, i): V => {
      const a = (i / sides) * PI * 2;
      const q = r + (crease && !ends ? crease * (Math.exp(-(((t - bend) / 0.13) ** 2)) + 0.8 * smooth(0.82, 0.97, t)) * Math.sin(t * 62 + Math.cos(a - 0.6) * 2.6 + Math.sin(a * 2)) : 0);
      const [c, s] = [Math.cos(a) * q, Math.sin(a) * q * wide];
      return [at.x + u.x * c + v.x * s, at.y + u.y * c + v.y * s, at.z + u.z * c + v.z * s];
    }));
  }
  return dress(shell(rows, cut), look);
}
const lump = (x: number, y: number, z: number, rx: number, ry: number, rz: number, look: Look, fine = 10) => dress(new THREE.SphereGeometry(1, fine, Math.ceil(fine * 0.7)).scale(rx, ry, rz).translate(x, y, z), look);

// ---------------------------------------------------------------- Heads

interface Face { jaw: number; nose: number; soft: number; heavy: number; child: number }
/** Capsules that melt together into a skull, cheeks, a nose, a mouth and a chin. */
function features({ jaw, nose, soft, heavy, child }: Face): [V, V, number, number][] {
  const both = (f: (s: number) => [V, V, number, number]) => [f(-1), f(1)];
  const chin = 1.5535 + child * 0.016;
  return [
    [[-0.02, 1.682, 0], [0.012, 1.69, 0], 0.079, 0.074],
    [[0.03, 1.68, -0.014], [0.03, 1.68, 0.014], 0.058, 0.058],
    ...both((s) => [[0.046, 1.628, s * 0.029], [0.034, 1.597, s * 0.032], 0.0335 + heavy * 0.007 + child * 0.006, 0.032 - soft * 0.002 + heavy * 0.009 + child * 0.002]),
    ...both((s) => [[0.005, 1.595, s * 0.042 * jaw], [0.055, 1.562, s * 0.016 * jaw], 0.023 + heavy * 0.008, 0.021 + heavy * 0.004]),
    [[0.071, chin, -0.007 * jaw], [0.071, chin, 0.007 * jaw], 0.0175 - soft * 0.002, 0.0175 - soft * 0.002],
    // The brow, and the bone under it.
    [[0.07, 1.673, -0.028], [0.07, 1.673, 0.028], 0.0215 - soft * 0.002, 0.0215 - soft * 0.002],
    ...both((s) => [[0.06, 1.627, s * 0.036], [0.046, 1.634, s * 0.047], 0.0165, 0.015]),
    ...both((s) => [[0.056, 1.6, s * 0.021], [0.05, 1.576, s * 0.02 * jaw], 0.026 + heavy * 0.004 + child * 0.003, 0.021 + heavy * 0.004]),
    // Nose: bridge, tip and wings.
    [[0.09, 1.662, 0], [0.104, 1.628 + child * 0.004, 0], 0.0055, 0.0088 * nose],
    ...both((s) => [[0.0965, 1.6215 + child * 0.003, s * 0.009 * nose], [0.091, 1.6225 + child * 0.003, s * 0.012 * nose], 0.0062 * nose, 0.005]),
    // The rise the lips sit on.
    [[0.071, 1.592, -0.017], [0.071, 1.592, 0.017], 0.0185, 0.0185],
  ];
}
const [CX, CY] = [0.012, 1.645];
const heads = new Map<string, { reach: number[][]; sides: number; rows: number; at(y: number, z: number): number }>();
const around = (i: number, sides: number) => { const u = (i / sides) * PI * 2 - PI; return u - 0.62 * Math.sin(u); };
const upward = (j: number, rows: number) => { const v = (j / rows) * 2 - 1; return (v * 0.62 + v * v * v * 0.38) * (PI / 2) * 0.995 - 0.1 * (1 - v * v); };
const aim = (a: number, e: number): V => [Math.cos(e) * Math.cos(a), Math.sin(e), Math.cos(e) * Math.sin(a)];
/** How far out the skin is in every direction from the middle of the head. */
function skull(face: Face, sides: number, rows: number) {
  const key = JSON.stringify([face, sides, rows]);
  const known = heads.get(key);
  if (known) return known;
  const parts = features(face);
  const field = (x: number, y: number, z0: number) => {
    const z = z0 * 1.06;
    let sum = 0;
    for (const [a, b, ra, rb] of parts) {
      const [bx, by, bz, px, py, pz] = [b[0] - a[0], b[1] - a[1], b[2] - a[2], x - a[0], y - a[1], z - a[2]];
      const t = Math.max(0, Math.min(1, (px * bx + py * by + pz * bz) / (bx * bx + by * by + bz * bz || 1)));
      const d = Math.hypot(px - bx * t, py - by * t, pz - bz * t) - (ra + (rb - ra) * t);
      sum += Math.exp(-d / 0.0078);
    }
    // Hollows for the eyes, and the dip between lip and nose.
    const eye = ((y - EYE.y - 0.0015) / 0.0115) ** 2 + ((Math.abs(z0) - EYE.z) / 0.0185) ** 2;
    return -Math.log(sum) * 0.0078 + (x > 0.04 ? 0.0085 * Math.exp(-eye) + 0.0016 * Math.exp(-(((y - 1.609) / 0.007) ** 2 + (z0 / 0.004) ** 2)) : 0);
  };
  const reach = Array.from({ length: rows + 1 }, (_, j) => Array.from({ length: sides }, (_, i) => {
    const [dx, dy, dz] = aim(around(i, sides), upward(j, rows));
    let [near, far] = [0.03, 0.17];
    for (let k = 0; k < 13; k++) { const m = (near + far) / 2; if (field(CX + dx * m, CY + dy * m, dz * m) < 0) near = m; else far = m; }
    return near;
  }));
  /** How far forward the face is at some height, off to one side. */
  const at = (y: number, z: number) => {
    let [near, far] = [0.02, 0.15];
    for (let k = 0; k < 16; k++) { const m = (near + far) / 2; if (field(m, y, z) < 0) near = m; else far = m; }
    return near;
  };
  const made = { reach, sides, rows, at };
  heads.set(key, made);
  return made;
}
/** A skin over the head, `lift` further out than the head itself. */
function over(head: ReturnType<typeof skull>, lift: (a: number, e: number) => number, look: Look, tint?: Parameters<typeof dress>[2]): Geo {
  const { reach, sides, rows } = head;
  return dress(shell(reach.map((row, j) => row.map((r, i): V => {
    const [a, e] = [around(i, sides), upward(j, rows)];
    const [dx, dy, dz] = aim(a, e);
    const q = r + lift(a, e);
    return [CX + dx * q, CY + dy * q, dz * q];
  }))), look, tint);
}
/** How low hair grows at each side of the head: high over the brow, down in front of the ears, low at the nape. `part` sweeps it up from the middle. */
function hairline(a: number, high = 0, part = 0): number {
  const b = Math.abs(a);
  const brow = 0.8 + high + part * 0.2;
  const temple = 0.62 + high * 0.5 - part * 0.2;
  return b < 0.7 ? mix(brow, temple, (b / 0.7) ** 2) : b < 1.3 ? mix(temple, -0.06, smooth(0.7, 1.3, b)) : b < 1.75 ? mix(-0.06, 0.16, smooth(1.3, 1.58, b)) : mix(0.16, -0.5, smooth(1.75, 2.35, b));
}

function headOf(f: Figure, sides: number): Geo[] {
  const seed = f.hairColor.length + parseInt(f.hairColor.slice(1), 16) * 0.013 + f.broad * 9;
  const fine = sides > 30;
  const soft = f.soft || f.child ? 1 : 0;
  const face: Face = { jaw: f.child ? 0.55 : soft ? 0.7 : 1.02 + Math.round(noise(seed)) * 0.1, nose: (f.child ? 0.66 : soft ? 0.88 : 1.02) + Math.round(noise(seed + 2)) * 0.14, soft, heavy: f.heavy ?? 0, child: f.child ? 1 : 0 };
  const head = skull(face, sides, Math.round(sides * 0.72));
  const hat = ['cap', 'beanie', 'scarf', 'hardhat', 'helmet', 'peaked', 'toque'].includes(f.hair);
  const brow = f.old ? '#cfccc6' : hat ? '#2a1c14' : f.hairColor;
  const g: Geo[] = [];
  const skin: Look = { kind: SKIN, hinge: HEAD, shine: 0.22 };
  // Warmer cheeks, nose and ears; a little shade under the brow and the lip.
  g.push(over(head, () => 0, skin, (x, y, z, c) => {
    const side = Math.abs(z);
    const flush = Math.exp(-(((y - 1.622) / 0.016) ** 2 + ((side - 0.04) / 0.016) ** 2)) + 0.8 * Math.exp(-(((y - 1.627) / 0.009) ** 2 + (side / 0.012) ** 2));
    const shade = x > 0.05 ? 0.12 * Math.exp(-(((y - EYE.y - 0.006) / 0.009) ** 2 + ((side - EYE.z) / 0.02) ** 2)) + 0.12 * Math.exp(-(((y - 1.574) / 0.004) ** 2 + (side / 0.018) ** 2)) + (f.old ? 0.16 * Math.exp(-(((side - 0.021 - (1.62 - y) * 0.28) / 0.0032) ** 2)) * smooth(1.575, 1.585, y) * smooth(1.62, 1.61, y) + 0.1 * smooth(0.6, 1, Math.sin(y * 800)) * smooth(1.69, 1.7, y) * smooth(1.725, 1.715, y) : 0) : 0;
    c.setRGB(1 + flush * 0.05 - shade, 1 - flush * 0.09 - shade, 1 - flush * 0.09 - shade);
  }));
  // Neck, ears.
  const thick = soft ? 0.0455 : 0.054;
  g.push(tube([[-0.02, 1.43, 0], [-0.016, 1.49, 0], [-0.008, 1.54, 0], [-0.002, 1.6, 0]], [thick + 0.012, thick + (f.heavy ?? 0) * 0.008, thick - 0.002 + (f.heavy ?? 0) * 0.008, thick - 0.004], fine ? 20 : 8, { kind: SKIN, shine: 0.2 }, { cuts: fine ? 3 : 1 }));
  if (f.hair !== 'scarf' && f.hair !== 'beanie') for (const s of [-1, 1]) {
    const ear = lump(0, 0, 0, 0.0145, 0.0265, 0.006, { ...skin, color: '#fbeae6' }, fine ? 12 : 6).rotateY(s * 0.2).rotateZ(0.14).translate(-0.004, 1.641, s * 0.0695);
    g.push(ear);
    if (fine) g.push(dress(new THREE.TorusGeometry(0.0185, 0.0034, 6, 16, PI * 1.45).rotateZ(-0.5).scale(0.7, 1.12, 1).rotateY(s * 0.2).rotateZ(0.14).translate(-0.004, 1.643, s * 0.0735), { ...skin, color: '#f6ddd8' }));
  }
  // Eyes: the white, the iris and the pupil, set back under their lids.
  /** Lids catch the light like the face around them, not like the little balls they are. */
  const settle = (q: Geo) => { const n = q.getAttribute('normal'); for (let i = 0; i < n.count; i++) { const v = new THREE.Vector3(n.getX(i) + 1.3, n.getY(i) * 0.6, n.getZ(i) * 0.7).normalize(); n.setXYZ(i, v.x, v.y, v.z); } return q; };
  const iris = ['#4a2d1a', '#3a2415', '#5a4326', '#4b6a7c', '#5d6a3c', '#2c1a10'][Math.floor(noise(seed + 5) * 6)];
  const ball = 0.0122;
  for (const s of [-1, 1]) {
    const z = s * EYE.z;
    const look = (r: Geo) => r.rotateY(-s * 0.09).translate(EYE.x, EYE.y, z);
    if (!fine) { g.push(lump(EYE.x + 0.008, EYE.y, z, 0.006, 0.005, 0.0085, { hinge: HEAD, color: '#33241c', shine: 0.7 }, 5)); continue; }
    g.push(dress(look(new THREE.SphereGeometry(ball, 14, 10).rotateZ(-PI / 2)), { hinge: HEAD, color: '#e9e4dc', shine: 0.75 }));
    for (const [r, out, color] of [[0.0058, 0.0009, '#1b130e'], [0.0052, 0.0011, iris], [0.0025, 0.0013, '#070607']] as const) g.push(dress(look(new THREE.CircleGeometry(r, 16).rotateY(PI / 2).translate(Math.sqrt(ball * ball - r * r) + out, 0, 0)), { hinge: HEAD, color, shine: 0.92 }));
    // Lids are caps a little bigger than the eye; the lower edge of the upper one is dark with lashes.
    const lid = (from: number, to: number, r: number) => new THREE.SphereGeometry(r, 14, 6, 0, PI * 2, from, to);
    g.push(settle(dress(lid(0, PI * 0.5, ball + 0.0021).rotateZ(f.old ? 0.16 : 0.25).scale(1, 1, 1.12).translate(EYE.x, EYE.y, z), { kind: SKIN, hinge: LID, shine: 0.2, color: '#e6cfc8' })));
    g.push(dress(new THREE.TorusGeometry(ball + 0.0019, soft ? 0.0011 : 0.0007, 5, 16, PI).rotateX(PI / 2).rotateY(PI / 2).rotateZ(f.old ? 0.16 : 0.25).scale(1, 1, 1.12).translate(EYE.x, EYE.y, z), { hinge: LID, color: '#130d0a' }));
    g.push(settle(dress(lid(PI * 0.7, PI * 0.3, ball + 0.0008).rotateZ(0.33).scale(1, 1, 1.12).translate(EYE.x, EYE.y, z), { kind: SKIN, hinge: HEAD, shine: 0.2, color: '#ecd5cd' })));
    const b = soft ? 0.0021 : 0.0032;
    g.push(tube([[1.6715, 0.0135], [1.6755, 0.026], [1.6765, 0.04], [1.6705, 0.051]].map(([y, z]): V => [head.at(y, z) + 0.0004, y, s * z]), [b * 0.8, b * 1.15, b, b * 0.35], 6, { hinge: HEAD, color: brow }, { cuts: 3 }));
  }
  // Lips.
  const lip = soft ? '#d98f88' : '#d9a59a';
  if (fine) {
    const full = soft ? 1.2 : 0.95;
    const wide = soft ? 0.0235 : 0.0255;
    /** Follows the face from one corner of the mouth to the other. */
    const along = (points: [z: number, y: number, r: number][], out: number, look: Look) => {
      const half = Array.from({ length: 7 }, (_, i) => {
        const z = i / 6;
        const j = Math.min(points.length - 2, points.findLastIndex((p) => p[0] <= z));
        const t = smooth(points[j][0], points[j + 1][0], z);
        return [z * points[points.length - 1][0], mix(points[j][1], points[j + 1][1], t), mix(points[j][2], points[j + 1][2], t)];
      });
      const all = [...half.slice(1).reverse().map(([z, y, q]) => [-z, y, q]), ...half];
      return tube(all.map(([z, y]): V => [head.at(y, z * wide) + out, y, z * wide]), all.map((q) => q[2] * full), 8, look, { cuts: 4 });
    };
    g.push(
      along([[0, 1.5946, 0.0028], [0.17, 1.5956, 0.0031], [0.5, 1.5946, 0.0026], [1, 1.5922, 0.0007]], 0.0002, { ...skin, color: lip, shine: 0.35 }),
      along([[0, 1.5878, 0.0039], [0.45, 1.5886, 0.0034], [1, 1.5918, 0.0007]], 0.0002, { ...skin, color: lip, shine: 0.42 }),
      along([[0, 1.5914, 0.0011], [0.5, 1.5916, 0.001], [1.04, 1.5923, 0.0005]], 0.0029, { ...skin, color: '#7a3f3a' }),
    );
  } else g.push(lump(0.088, 1.591, 0, 0.007, 0.0045, 0.018, { ...skin, color: lip }, 6));

  // Hair thins out to nothing at its edge, so the hairline is where it sinks into the skin.
  const strand = (a: number, e: number) => 0.55 * Math.sin(a * 23 + Math.sin(e * 7) * 1.3) + 0.45 * Math.sin(a * 51 + e * 9);
  const lock: Look = { hinge: HEAD, color: f.hairColor, shine: 0.1 };
  const streak = (x: number, y: number, z: number, c: THREE.Color) => void c.multiplyScalar(1 + 0.2 * strand(Math.atan2(z, x - CX), y * 10));
  const grown = (deep: number, rough: number, high = 0, part = 0, close = 0.75) => over(head, (a, e) => {
    const inside = e - hairline(a, high, part) - 0.03 * strand(a * 1.3, e);
    // Close at the sides, fuller on top, and swept a little to one side.
    const crown = smooth(0.25, 1.05, e) * (1 + 0.22 * Math.sin(a + 0.7) * (part ? 0 : 1));
    const line = part ? 0.006 * Math.exp(-((a / 0.09) ** 2)) * smooth(1.5, 1.3, e) : 0;
    return inside < -0.12 ? -0.012 : mix(-0.004, deep * mix(close, 1.35, crown) + rough * strand(a, e) - line, smooth(-0.05, 0.42, inside));
  }, lock, streak);
  if (f.hair === 'short') g.push(grown(soft ? 0.016 : 0.0155, 0.0016, f.old ? 0.22 : 0.04, 0, soft ? 0.8 : 0.32));
  if (f.hair === 'bun') g.push(grown(0.0095, 0.0014, 0.02), dress(new THREE.IcosahedronGeometry(1, fine ? 3 : 1).scale(0.036, 0.034, 0.038).translate(-0.088, 1.742, 0), lock, (x, y, z, c) => void c.multiplyScalar(1 + 0.22 * Math.sin(Math.atan2(y - 1.742, z) * 5 + x * 160))));
  if (f.hair === 'curly') {
    g.push(grown(0.018, 0.002, 0.02));
    for (let i = 0; i < (fine ? 96 : 26); i++) {
      const [a, e] = [i * 2.39996, Math.asin(1 - (i / (fine ? 96 : 26)) * 1.32)];
      if (e < hairline(Math.atan2(Math.sin(a), Math.cos(a))) + 0.08) continue;
      const [dx, dy, dz] = aim(a, e);
      const r = 0.107 + dy * 0.012;
      g.push(dress(new THREE.IcosahedronGeometry(fine ? 0.0155 + noise(i) * 0.006 : 0.03, fine ? 1 : 0).translate(CX - 0.006 + dx * r, CY + 0.012 + dy * r, dz * r * 0.88), lock, (_x, y, _z, c) => void c.multiplyScalar(0.8 + noise(i * 3) * 0.35 + (y - 1.7) * 1.2)));
    }
  }
  if (f.hair === 'long') {
    g.push(grown(0.0145, 0.0016, 0, 1, 0.95));
    // A fall of hair behind the ears and down to the shoulder blades.
    const down = fine ? 14 : 5;
    const wide = fine ? 30 : 10;
    const rows = Array.from({ length: down + 1 }, (_, j) => {
      const t = j / down;
      const y = mix(1.715, f.child ? 1.47 : 1.405, t);
      const outer = Array.from({ length: wide }, (_, i): V => {
        const a = mix(1.5, 2 * PI - 1.5, i / (wide - 1));
        const r = 1 + 0.05 * Math.sin(a * 19 + t * 3) * t;
        return [-0.012 + Math.cos(a) * mix(0.088, 0.086, t) * r - smooth(0.55, 1, t) * 0.022, y - 0.012 * Math.cos(a * 3) * t, Math.sin(a) * mix(0.083, 0.088, smooth(0, 0.6, t)) * r * (1 - 0.14 * smooth(0.6, 1, t))];
      });
      const inner = outer.map(([x, q, z]): V => [mix(x, -0.01, 0.2), q, z * 0.82]).reverse();
      return [...outer, ...inner];
    });
    g.push(dress(shell(rows), lock, (x, y, z, c) => void c.multiplyScalar(1 + 0.2 * Math.sin(Math.atan2(z, x) * 37 + y * 6))));
  }
  if (f.hair === 'bald' || (hat && f.hair !== 'scarf' && f.hair !== 'toque')) g.push(over(head, (a, e) => { const inside = e - hairline(a); return Math.abs(a) < 1 && !hat ? -0.012 : mix(-0.008, hat ? 0.006 : 0.0006, smooth(0, 0.2, inside)) - (hat && e > 0.45 ? 0.02 : 0) - (!hat && e > 0.5 ? 0.02 : 0); }, { ...lock, color: hat ? '#2a1c14' : f.hairColor }));
  if (f.beard) g.push(over(head, (a, e) => {
    const b = Math.abs(a);
    // Down from the ears, along the jaw and round the mouth, leaving the lips clear.
    const top = b < 0.36 ? -0.235 : mix(-0.33, 0.02, smooth(0.36, 1.35, b));
    const mouth = Math.hypot((e + 0.545) / 0.12, b / 0.3);
    const grow = smooth(0, 0.12, top - e) * smooth(1.62, 1.4, b) * smooth(0.85, 1.25, mouth);
    return mix(-0.006, 0.0075 + 0.0012 * strand(a * 1.6, e), grow);
  }, { ...lock, color: hat || f.hair === 'bald' ? '#2a1c14' : f.hairColor, shine: 0.1 }, streak));

  // Hats.
  const cloth: Look = { hinge: HEAD, color: f.hairColor, shine: 0.05 };
  const dome = (deep: number, from: number, look: Look, rib = 0) => over(head, (a, e) => (e < from - 0.1 ? -0.014 : mix(-0.008, deep + rib * Math.sin(a * 40), smooth(from - 0.1, from + 0.05, e))), look, rib ? (x, _y, z, c) => void c.multiplyScalar(1 + 0.12 * Math.sin(Math.atan2(z, x - CX) * 40)) : undefined);
  /** A flat rim round the head, reaching `out(a)` past it. */
  const rim = (y: number, tall: number, out: (a: number) => number, look: Look, n = fine ? 40 : 14) => {
    const ring = (k: number, h: number) => Array.from({ length: n }, (_, i): V => { const a = (i / n) * PI * 2; const r = k * out(a); return [-0.002 + Math.cos(a) * (0.094 + r), y + h - r * (0.26 + 0.42 * Math.sin(a) ** 2), Math.sin(a) * (0.083 + r * 0.92)]; });
    return dress(shell([ring(0, tall), ring(1, tall * 0.35), ring(1, -tall * 0.35), ring(0, -tall)]), look);
  };
  if (f.hair === 'cap') g.push(dome(0.015, 0.46, cloth), rim(1.703, 0.004, (a) => 0.078 * smooth(0.45, 0.86, Math.cos(a)) + 0.001, { ...cloth, color: f.hairColor }), lump(-0.004, 1.783, 0, 0.007, 0.004, 0.007, cloth, 6));
  if (f.hair === 'beanie') g.push(dome(0.021, 0.3, cloth, 0.0013), over(head, (a, e) => mix(-0.02, 0.026 + 0.0013 * Math.sin(a * 40), smooth(0.14, 0.24, e) * smooth(0.62, 0.5, e)), cloth));
  if (f.hair === 'scarf') {
    // Drawn close round the face, then down over the neck and shoulders in folds.
    g.push(over(head, (a, e) => { const open = Math.hypot(a / 0.92, (e + 0.06) / (e > -0.06 ? 0.58 : 0.72)); return mix(-0.012, 0.012 + 0.002 * Math.sin(a * 9 + e * 7), smooth(0.93, 1.08, open)); }, cloth));
    const n = fine ? 28 : 10;
    g.push(dress(shell([[1.6, 0.058, 0.066, 0], [1.55, 0.07, 0.074, 0.002], [1.51, 0.084, 0.094, 0.002], [1.47, 0.103, 0.128, 0.004], [1.425, 0.118, 0.148, 0.004], [1.41, 0.1, 0.13, 0.004]].map(([y, rx, rz, x]) => Array.from({ length: n }, (_, i): V => { const a = (i / n) * PI * 2; const q = 1 + 0.035 * Math.sin(a * 6 + y * 60); return [x + Math.cos(a) * rx * q, y - Math.cos(a) * 0.012, Math.sin(a) * rz * q]; }))), { ...cloth, hinge: 0 }));
  }
  if (f.hair === 'hardhat') g.push(dome(0.026, 0.4, { ...cloth, shine: 0.6 }), rim(1.706, 0.005, (a) => 0.02 + 0.03 * smooth(0.3, 0.9, Math.cos(a)), { ...cloth, shine: 0.6 }), ...[-0.022, 0, 0.022].map((z) => tube([[0.085, 1.742, z], [0.04, 1.782, z], [-0.04, 1.782, z], [-0.09, 1.742, z]], [0.004, 0.006, 0.006, 0.004], 6, { ...cloth, shine: 0.6 }, { cuts: 3 })));
  if (f.hair === 'helmet') g.push(dome(0.03, 0.38, { ...cloth, shine: 0.55 }), rim(1.704, 0.005, (a) => 0.026 + 0.05 * smooth(0.2, 1, -Math.cos(a)), { ...cloth, shine: 0.55 }), dress(new THREE.BoxGeometry(0.006, 0.05, 0.044).rotateZ(0.35).translate(0.117, 1.742, 0), { hinge: HEAD, color: '#d9b04a', shine: 0.7 }), tube([[0.09, 1.775, 0], [0, 1.806, 0], [-0.1, 1.765, 0]], [0.006, 0.009, 0.005], 6, { ...cloth, shine: 0.5 }, { cuts: 4 }));
  if (f.hair === 'peaked') {
    const n = fine ? 32 : 12;
    g.push(dress(shell([[1.7, 0.1, 0.088], [1.735, 0.103, 0.091], [1.765, 0.124, 0.113], [1.782, 0.118, 0.107], [1.788, 0.05, 0.05]].map(([y, rx, rz], k) => Array.from({ length: n }, (_, i): V => { const a = (i / n) * PI * 2; return [Math.cos(a) * rx, y + (k > 1 ? Math.cos(a) * 0.012 : 0), Math.sin(a) * rz]; }))), { ...cloth, shine: 0.15 }), rim(1.704, 0.004, (a) => 0.045 * smooth(0.4, 0.95, Math.cos(a)) + 0.003, { hinge: HEAD, color: '#0c0e12', shine: 0.9 }), lump(0.106, 1.748, 0, 0.004, 0.014, 0.012, { hinge: HEAD, color: '#d9b04a', shine: 0.95 }, 8));
  }
  if (f.hair === 'toque') {
    const n = fine ? 32 : 12;
    g.push(dress(shell([[1.695, 0.1, 0.088], [1.76, 0.101, 0.09], [1.765, 0.108, 0.098], [1.83, 0.118, 0.11], [1.87, 0.105, 0.1], [1.885, 0.05, 0.05]].map(([y, rx, rz], k) => Array.from({ length: n }, (_, i): V => { const a = (i / n) * PI * 2; const q = 1 + (k > 1 ? 0.05 * Math.sin(a * 11) : 0); return [Math.cos(a) * rx * q, y, Math.sin(a) * rz * q]; }))), { hinge: HEAD, color: '#f7f6f2' }));
  }
  if (f.glasses) {
    const wire: Look = { hinge: HEAD, color: '#1b1c20', shine: 0.7 };
    for (const s of [-1, 1]) {
      g.push(dress(new THREE.TorusGeometry(0.0185, fine ? 0.0014 : 0.002, 5, fine ? 24 : 8).scale(1.12, 0.92, 1).rotateY(PI / 2 - s * 0.12).translate(0.1, EYE.y - 0.002, s * 0.0315), wire));
      g.push(tube([[0.097, EYE.y + 0.004, s * 0.052], [0.05, EYE.y + 0.006, s * 0.0755], [0, EYE.y + 0.002, s * 0.0815]], [0.0014, 0.0014, 0.0014], 5, wire));
    }
    g.push(tube([[0.103, EYE.y + 0.003, -0.011], [0.107, EYE.y + 0.006, 0], [0.103, EYE.y + 0.003, 0.011]], [0.0013, 0.0013, 0.0013], 5, wire));
  }
  if (f.with === 'headphones') {
    const black: Look = { hinge: HEAD, color: '#17181b', shine: 0.5 };
    g.push(tube([[-0.004, 1.66, -0.098], [-0.004, 1.745, -0.088], [-0.004, 1.796, 0], [-0.004, 1.745, 0.088], [-0.004, 1.66, 0.098]], [0.006, 0.007, 0.008, 0.007, 0.006], 6, black, { cuts: 4 }));
    for (const s of [-1, 1]) g.push(dress(new THREE.CylinderGeometry(0.031, 0.034, 0.026, fine ? 18 : 8).rotateX((s * PI) / 2).translate(-0.004, 1.64, s * 0.094), black));
  }
  // Children's heads are larger for their size. Eyes stay put, so blinking still lines up.
  if (f.child) for (const q of g) if (q.getAttribute('part').getZ(0) >= HEAD - 0.01) q.translate(-EYE.x, -EYE.y, 0).scale(1.22, 1.22, 1.22).translate(EYE.x, EYE.y, 0);
  return g;
}

// ---------------------------------------------------------------- Bodies

interface Ring { y: number; rx: number; rz: number; x?: number }
/** The body's outline at every height, with everything worn fitted round it. */
function figure(f: Figure) {
  const [w, h, soft] = [f.broad, f.heavy ?? 0, f.soft ? 1 : 0];
  const ease = f.top === 'coat' ? 0.012 : f.top === 'jacket' || f.top === 'hoodie' ? 0.01 : f.top === 'suit' ? 0.007 : 0.003;
  const neck = f.soft || f.child ? 0.0495 : 0.0575;
  const rings: Ring[] = [
    { y: 1.5, rx: neck, rz: neck, x: -0.016 }, { y: 1.482, rx: neck + 0.011, rz: neck + 0.026, x: -0.015 }, { y: 1.462, rx: 0.08, rz: 0.134 * w, x: -0.012 }, { y: 1.44, rx: 0.09, rz: 0.158 * w, x: -0.009 },
    { y: 1.4, rx: 0.1, rz: 0.168 * w, x: -0.005 }, { y: 1.34, rx: 0.109, rz: 0.165 * w }, { y: 1.27, rx: 0.112 + h * 0.02, rz: 0.16 * w + h * 0.012, x: 0.002 + h * 0.01 },
    { y: 1.17, rx: 0.1 + h * 0.05, rz: (0.146 - soft * 0.016) * w + h * 0.03, x: h * 0.026 }, { y: 1.08, rx: 0.097 + h * 0.066, rz: (0.142 - soft * 0.014) * w + h * 0.04, x: h * 0.036 },
    { y: 0.99, rx: 0.106 + h * 0.056, rz: 0.15 * w + soft * 0.006 + h * 0.034, x: h * 0.028 }, { y: 0.91, rx: 0.113 + h * 0.03, rz: 0.158 + soft * 0.012 + h * 0.028, x: -0.004 + h * 0.012 }, { y: 0.84, rx: 0.11 + h * 0.024, rz: 0.156 + soft * 0.012 + h * 0.026, x: -0.004 },
  ];
  const at = (y: number, pad = ease): Required<Ring> => {
    let i = rings.findIndex((r) => r.y <= y);
    if (i < 0) i = rings.length - 1;
    const [a, b] = [rings[Math.max(0, i - 1)], rings[i]];
    const t = a.y === b.y ? 0 : Math.max(0, Math.min(1, (a.y - y) / (a.y - b.y)));
    return { y, rx: mix(a.rx, b.rx, t) + pad, rz: mix(a.rz, b.rz, t) + pad, x: mix(a.x ?? 0, b.x ?? 0, t) };
  };
  /** The bust, for those who have one. */
  const bust = (a: number, y: number) => (f.soft && !f.child ? (0.024 + h * 0.012) * Math.exp(-(((y - 1.285) / 0.058) ** 2)) * Math.exp(-(((Math.abs(a) - 0.5) / 0.42) ** 2)) : 0);
  /** Folds: soft creases across the waist and out from under the arms. */
  const fold = (a: number, y: number) => (0.0028 + ease * 0.16) * (Math.sin(y * 74 + Math.cos(a) * 2.6 + Math.sin(a * 2) * 1.8) * Math.exp(-(((y - 1.09) / 0.085) ** 2)) + 0.6 * Math.sin(y * 48 - Math.abs(a) * 5) * Math.exp(-(((y - 1.35) / 0.06) ** 2)) * smooth(0.7, 1.4, Math.abs(a)));
  const point = (a: number, y: number, pad = ease): V => {
    const r = at(y, pad);
    const q = fold(a, y) + bust(a, y);
    // A little squarer than an oval, as chests and backs are.
    const [c, s] = [Math.cos(a), Math.sin(a)];
    const sq = (v: number) => Math.sign(v) * Math.abs(v) ** 0.86;
    return [r.x + sq(c) * (r.rx + q), y, sq(s) * (r.rz + q * 0.6)];
  };
  /** How far forward the front of the body is, `z` off centre. */
  const front = (z: number, y: number, pad = ease) => {
    const r = at(Math.max(0.84, y), pad);
    const s = Math.min(0.999, Math.abs(z) / r.rz) ** (1 / 0.86);
    return point(Math.asin(s) * Math.sign(z), Math.max(0.84, y), pad)[0];
  };
  return { at, point, front, ease };
}

export function tailor(f: Figure, cell: number, face: number): Geo {
  const fine = cell < 0.03;
  const sides = cell < 0.018 ? 40 : fine ? 30 : 12;
  const { at, point, front, ease } = figure(f);
  const [w, heavy] = [f.broad, f.heavy ?? 0];
  const g: Geo[] = headOf(f, face < 0.011 ? 76 : fine ? 60 : 18);
  const bare = f.top === 'tee' || f.top === 'dress' || f.top === 'tank';
  const coat: Look = { kind: COAT, shine: f.top === 'coat' || f.top === 'jacket' ? 0.12 : 0.04 };
  const loft = (heights: number[], pad: number | ((y: number) => number), look: Look, tint?: Parameters<typeof dress>[2], n = sides) => dress(shell(heights.map((y) => Array.from({ length: n }, (_, i) => point((i / n) * PI * 2, y, typeof pad === 'number' ? pad : pad(y)))), true), look, tint);
  const steps = (from: number, to: number, n: number) => Array.from({ length: n + 1 }, (_, i) => mix(from, to, i / n));
  /** Where the top ends, and how it stands away from the body on the way down. */
  const hem = f.top === 'coat' ? 0.6 : f.top === 'dress' ? 0.56 : f.top === 'tee' || f.top === 'tank' ? 0.875 : 0.86;
  const flare = (y: number) => ease + (hem < 0.8 ? Math.max(0, 0.9 - y) * (f.top === 'dress' ? 0.2 : 0.13) : 0.017 * smooth(1.04, 0.9, y)) + 0.006 * smooth(1.02, 0.92, y);
  /** Skirts and coat tails give a little with each leg. */
  const sway = (q: Geo, from = 0.93) => {
    const [p, part] = [q.getAttribute('position'), q.getAttribute('part')];
    for (let i = 0; i < p.count; i++) {
      const low = smooth(from, from - 0.2, p.getY(i));
      if (low <= 0) continue;
      part.setY(i, Math.max(-0.85, Math.min(0.85, (p.getZ(i) / 0.13) * low)) || 0.001);
      part.setZ(i, 0.9);
    }
    return q;
  };
  /** A piece of cloth laid on the chest, from one height to another, `half` wide each way of `z`. */
  const patch = (y0: number, y1: number, half: (t: number) => [number, number], look: Look, off = 0.0025, n = fine ? 16 : 5) => {
    const across = fine ? 6 : 2;
    const [p, index]: [number[], number[]] = [[], []];
    for (let j = 0; j <= n; j++) for (let i = 0; i <= across; i++) {
      const y = mix(y0, y1, j / n);
      const [a, b] = half(j / n);
      const z = mix(a, b, i / across);
      p.push(front(z, y, flare(y)) + off, y, z);
      if (j < n && i < across) { const k = j * (across + 1) + i; index.push(k, k + 1, k + across + 1, k + 1, k + across + 2, k + across + 1); }
    }
    const q = new THREE.BufferGeometry();
    q.setAttribute('position', new THREE.Float32BufferAttribute(p, 3));
    q.setIndex(index);
    q.computeVertexNormals();
    if (q.getAttribute('normal').getX(0) < 0) { q.setIndex(index.map((_, i) => index[i - (i % 3) + (2 - (i % 3))])); q.computeVertexNormals(); }
    return dress(q, look);
  };

  const neckline = f.soft || f.child ? 0.0495 : 0.0575;

  // The top.
  const collar = f.top === 'tee' || f.top === 'dress' ? 1.487 : f.top === 'tank' ? 1.455 : 1.5;
  const down = fine ? [...steps(collar, 1.42, 5), ...steps(1.4, 0.86, 20), ...(hem < 0.8 ? steps(0.83, hem, 8) : [hem])] : [collar, 1.45, 1.36, 1.2, 1.05, 0.93, ...(hem < 0.8 ? [0.75, hem] : [hem])];
  const body = loft(down, flare, coat);
  if (hem < 0.8) {
    // Pleats that open towards the hem.
    const p = body.getAttribute('position');
    for (let i = 0; i < p.count; i++) { const y = p.getY(i); if (y > 0.9) continue; const a = Math.atan2(p.getZ(i), p.getX(i)); const q = 1 + 0.07 * smooth(0.9, hem, y) * Math.sin(a * (f.top === 'dress' ? 9 : 5)); p.setX(i, p.getX(i) * q); p.setZ(i, p.getZ(i) * q); }
    body.computeVertexNormals();
  }
  g.push(sway(body));
  // Under it, hips in trousers, or a skirt or shorts.
  if (f.top !== 'dress') g.push(loft(fine ? [0.98, 0.94, 0.9, 0.86, 0.835, 0.815, 0.8] : [0.98, 0.88, 0.81], (y) => -0.004 - 0.06 * smooth(0.86, 0.8, y) ** 2, { kind: LEGS }));
  if (f.legs === 'skirt') g.push(sway(dress(shell(steps(0.95, 0.58, fine ? 9 : 3).map((y) => Array.from({ length: sides }, (_, i): V => { const a = (i / sides) * PI * 2; const r = at(y, 0.004); const q = 1 + (0.95 - y) * 0.75 + 0.06 * smooth(0.9, 0.6, y) * Math.sin(a * 11); return [r.x + Math.cos(a) * r.rx * q, y, Math.sin(a) * r.rz * q]; })), true), { kind: LEGS })));

  if (fine) {
    if (f.top === 'tee' || f.top === 'dress') g.push(tube(steps(0, PI * 2, 14).map((a): V => [-0.0155 + Math.cos(a) * (neckline + 0.004), 1.487 - Math.cos(a) * 0.012, Math.sin(a) * (neckline + 0.011)]), Array(15).fill(0.0048), 6, { ...coat, color: '#cfcfcf' }, { cuts: 2 }));
    if (f.top === 'jacket' || f.top === 'coat') {
      // A stand-up collar, open at the throat, with a zip or buttons below.
      const n = 26;
      const ring = (y: number, r: number) => Array.from({ length: n }, (_, i): V => { const a = mix(0.42, 2 * PI - 0.42, i / (n - 1)); return [-0.018 + Math.cos(a) * r, y + Math.cos(a) * -0.012, Math.sin(a) * r * 1.06]; });
      const both = (y: number, r: number) => [...ring(y, r), ...ring(y, r - 0.006).reverse()];
      g.push(dress(shell([both(1.478, 0.071), both(1.505, 0.069), both(1.532, 0.073)]), { ...coat, color: '#d8d8d8' }));
      g.push(patch(1.5, 1.41, (t) => [mix(-0.03, -0.002, t), mix(0.03, 0.002, t)], { color: '#e9e6de' }, 0.002));
      if (f.top === 'jacket') g.push(patch(1.42, 0.875, () => [-0.004, 0.004], { color: '#a9a8a4', shine: 0.8 }), ...[-1, 1].map((s) => patch(1.09, 0.98, (t) => [s * mix(0.075, 0.112, t) - 0.003, s * mix(0.075, 0.112, t) + 0.003], { ...coat, color: '#6f6f6f' })));
      else g.push(patch(1.41, 0.62, () => [0.012, 0.017], { ...coat, color: '#7a7a7a' }), ...[1.33, 1.21, 1.09, 0.97].map((y) => lump(front(-0.012, y) + 0.003, y, -0.012, 0.004, 0.009, 0.009, { color: '#2b2320', shine: 0.5 }, 8)), loft([1.078, 1.06, 1.042], (y) => flare(y) + 0.006, { ...coat, color: '#9a9a9a' }));
    }
    if (f.top === 'suit') {
      // Shirt, tie, lapels that fold back, two buttons and a pocket square.
      const open = (t: number) => mix(0.046, 0.003, t);
      g.push(patch(1.492, 1.17, (t) => [-open(t), open(t)], { color: '#f3f1ec' }, 0.002), ...(f.soft ? [] : [patch(1.482, 1.18, (t) => [-mix(0.009, 0.017, t), mix(0.009, 0.017, t)], { color: '#7c2430', shine: 0.35 }, 0.006), lump(front(0, 1.476) + 0.006, 1.474, 0, 0.007, 0.012, 0.012, { color: '#6a1d28', shine: 0.35 }, 8)]));
      for (const s of [-1, 1]) g.push(patch(1.488, 1.17, (t) => { const o = open(t); const wide = 0.044 * Math.sin(Math.min(1, t * 1.35 + 0.12) * PI * 0.62) * (1 - t ** 5); return s > 0 ? [o - 0.002, o + wide] : [-o - wide, -o + 0.002]; }, { ...coat, color: '#c4c4c4', shine: 0.12 }, 0.007), tube([[0.026, 1.503, s * 0.05], [0.05, 1.492, s * 0.03], [0.062, 1.478, s * 0.01]], [0.004, 0.0065, 0.002], 6, { color: '#f3f1ec' }, { cuts: 3 }), patch(1.03, 1.012, () => [s * 0.09 - 0.03, s * 0.09 + 0.03], { ...coat, color: '#b5b5b5' }, 0.004));
      g.push(patch(1.16, 0.875, () => [-0.0015, 0.0015], { ...coat, color: '#555555' }), ...[1.15, 1.06].map((y) => lump(front(0.008, y) + 0.004, y, 0.008, 0.003, 0.0075, 0.0075, { color: '#17130f', shine: 0.5 }, 8)), patch(1.335, 1.318, () => [0.07, 0.102], { color: '#f3f1ec' }, 0.004));
    }
    if (f.top === 'hoodie') {
      g.push(lump(-0.088, 1.462, 0, 0.047, 0.052, 0.098, { ...coat, color: '#dcdcdc' }, 16), tube(steps(0.5, 2 * PI - 0.5, 12).map((a): V => [-0.018 + Math.cos(a) * 0.078, 1.488 - Math.cos(a) * 0.022, Math.sin(a) * 0.088]), Array(13).fill(0.0145), 8, { ...coat, color: '#e6e6e6' }, { cuts: 2 }));
      for (const s of [-1, 1]) g.push(tube([[0.064, 1.47, s * 0.026], [front(s * 0.026, 1.4) + 0.006, 1.4, s * 0.027], [front(s * 0.027, 1.31) + 0.006, 1.31, s * 0.028]], [0.003, 0.0028, 0.0034], 5, { color: '#f1efe9' }, { cuts: 3 }));
      g.push(patch(1.075, 0.92, (t) => [-mix(0.07, 0.118, smooth(0, 0.6, t)), mix(0.07, 0.118, smooth(0, 0.6, t))], { ...coat, color: '#d9d9d9' }, 0.011));
    }
  } else {
    if (f.top === 'hoodie') g.push(lump(-0.09, 1.465, 0, 0.05, 0.05, 0.1, coat, 6));
    if (f.top === 'suit') g.push(patch(1.49, 1.17, (t) => [mix(-0.046, -0.003, t), mix(0.046, 0.003, t)], { color: '#f3f1ec' }, 0.004), patch(1.48, 1.18, () => [-0.014, 0.014], { color: f.soft ? '#f3f1ec' : '#7c2430' }, 0.008));
  }
  if (f.over === 'vest') {
    const band = (y: number, tall: number, color: string, shine = 0) => loft([y + tall, y + tall * 0.33, y - tall * 0.33, y - tall], (q) => flare(q) + 0.016, { color, shine });
    g.push(loft(fine ? steps(1.425, 0.93, 12) : [1.425, 1.25, 0.93], (y) => flare(y) + 0.012, { color: '#f2600f' }), band(1.2, 0.024, '#eef2c8', 0.85), band(1.04, 0.024, '#eef2c8', 0.85), ...[-1, 1].map((s) => patch(1.44, 1.22, () => [s * 0.085 - 0.02, s * 0.085 + 0.02], { color: '#eef2c8', shine: 0.85 }, 0.018)));
  }
  if (f.over === 'stripes') for (const y of [1.2, 0.95]) g.push(loft([y + 0.03, y, y - 0.03], (q) => flare(q) + 0.006, { color: '#e4e84a', shine: 0.85 }));
  if (f.over === 'badge') {
    g.push(loft([0.99, 0.965, 0.94], (y) => flare(y) + 0.008, { color: '#101216', shine: 0.4 }), patch(1.34, 1.305, (t) => [0.07 + t * 0.006, 0.096 - t * 0.006], { color: '#d9b04a', shine: 0.95 }, 0.006));
    for (const [z, x, tall] of [[0.182, 0.03, 0.09], [-0.18, 0.02, 0.07], [0.1, -0.1, 0.06]]) g.push(dress(new THREE.BoxGeometry(0.05, tall, 0.035).translate(x, 0.95, z * (1 + heavy * 0.2)), { color: '#15171b', shine: 0.3 }));
    g.push(dress(new THREE.BoxGeometry(0.02, 0.05, 0.028).translate(front(-0.12 * w, 1.4) + 0.012, 1.41, -0.12 * w), { color: '#15171b', shine: 0.4 }));
  }
  if (f.over === 'apron') g.push(sway(patch(1.34, 0.66, (t) => { const z = mix(0.075, 0.15, smooth(0.18, 0.4, t)); return [-z, z]; }, { color: '#f0ede4' }, 0.012, fine ? 22 : 6)), loft([1.07, 1.055, 1.04], (y) => flare(y) + 0.007, { color: '#e3dfd3' }));
  if (f.bag) {
    const n = fine ? 24 : 8;
    const back = -at(1.25).rx - 0.004;
    g.push(dress(shell([[1.44, 0.02, 0.06], [1.43, 0.05, 0.105], [1.36, 0.068, 0.125], [1.15, 0.078, 0.132], [1.02, 0.07, 0.125], [1.0, 0.03, 0.09]].map(([y, rx, rz]) => Array.from({ length: n }, (_, i): V => { const a = (i / n) * PI * 2; const q = (v: number) => Math.sign(v) * Math.abs(v) ** 0.55; return [back - 0.05 + q(Math.cos(a)) * rx, y, q(Math.sin(a)) * rz]; }))), { color: f.child ? '#c2452f' : '#33383d' }));
    g.push(dress(new THREE.BoxGeometry(0.05, 0.13, 0.17).translate(back - 0.135, 1.11, 0), { color: f.child ? '#a83623' : '#2a2e32' }));
    for (const s of [-1, 1]) g.push(patch(1.462, 1.12, (t) => { const z = s * mix(0.082, 0.152, t ** 3) * w; return [z - 0.015, z + 0.015]; }, { color: '#25282c' }, 0.008));
  }

  // Legs, shoes, arms and hands, each hung from its own joint.
  const shoes = f.shoes ?? '#e9e7e1';
  for (const s of [-1, 1]) {
    const hip = s * (0.082 + heavy * 0.012);
    const leg: Look = { swing: s, hinge: 0.9 };
    const bareLeg = f.top === 'dress' || !!f.legs;
    const full = 1 + heavy * 0.2;
    const joints: V[] = [[-0.004, 0.9, hip], [0.002, 0.76, hip], [0.01, 0.62, hip * 1.01], [0.014, 0.5, hip * 1.02], [-0.004, 0.37, hip * 1.03], [-0.014, 0.22, hip * 1.03], [-0.018, 0.085, hip * 1.03]];
    if (bareLeg) g.push(tube(joints, [0.078, 0.071, 0.058, 0.049, 0.05, 0.039, 0.032].map((r) => r * (0.4 + 0.6 * full)), fine ? 16 : 6, { ...leg, kind: SKIN, shine: 0.18 }, { cuts: fine ? 3 : 1 }));
    else {
      const cut = f.top === 'suit' ? 1 : f.soft ? 0.88 : 1.04;
      g.push(tube([...joints.slice(0, 6), [-0.012, 0.075, hip * 1.03]], [0.092, 0.085, 0.071, 0.063, 0.061 * cut, 0.056 * cut, 0.056 * cut].map((r) => r * full), fine ? 18 : 7, { ...leg, kind: LEGS, shine: 0.03 }, { cuts: fine ? 6 : 1, crease: fine ? 0.0024 : 0, bend: 0.5, cut: true }));
    }
    if (f.legs === 'shorts') g.push(tube([[-0.004, 0.9, hip], [0.004, 0.74, hip], [0.01, 0.6, hip * 1.02]], [0.092, 0.092, 0.088], fine ? 18 : 7, { ...leg, kind: LEGS }, { cuts: fine ? 4 : 1, cut: true }));
    if (f.over === 'stripes') g.push(tube([[-0.012, 0.26, hip * 1.03], [-0.014, 0.2, hip * 1.03]], [0.07, 0.07], fine ? 16 : 7, { ...leg, color: '#e4e84a', shine: 0.85 }));
    if (f.over === 'vest' || f.over === 'stripes') g.push(tube([[-0.014, 0.19, hip * 1.03], [-0.012, 0.05, hip * 1.03]], [0.074, 0.069], fine ? 14 : 6, { ...leg, color: '#6b4a2a', shine: 0.2 }));
    // Shoes: an upper that closes over the foot, on a sole.
    const n = fine ? 16 : 6;
    const toe = hip * 1.03;
    const slice = (list: [x: number, wide: number, top: number][], low: number, grow = 0) => shell(list.map(([x, wide, top]) => Array.from({ length: n }, (_, i): V => { const a = (i / n) * PI * 2; const c = Math.cos(a); return [x + (grow ? Math.sign(x - 0.04) * grow : 0), Math.max(low, low + (top - low) * (0.42 + 0.58 * Math.sign(c) * Math.abs(c) ** 0.7)), toe + s * Math.max(0, x) * 0.07 + Math.sin(a) * (wide + grow)]; })));
    const color = f.over === 'vest' || f.over === 'stripes' ? '#6b4a2a' : shoes;
    const upper: [number, number, number][] = [[-0.078, 0.018, 0.055], [-0.07, 0.03, 0.085], [-0.045, 0.036, 0.105], [-0.005, 0.037, 0.108], [0.035, 0.038, 0.085], [0.075, 0.043, 0.062], [0.115, 0.043, 0.049], [0.148, 0.034, 0.041], [0.166, 0.018, 0.031]];
    g.push(dress(slice(upper, 0.014), { ...leg, color, shine: f.top === 'suit' ? 0.6 : 0.15 }), dress(slice(upper.map(([x, q]) => [x, q, 0.026]), 0, 0.004), { ...leg, color: f.top === 'suit' ? '#0f0d0c' : new THREE.Color(color).getHSL({ h: 0, s: 0, l: 0 }).l > 0.7 ? '#bdbab2' : '#dedad0' }));
    if (fine && f.top !== 'suit' && !f.over) for (let k = 0; k < 4; k++) g.push(tube([[0.03 + k * 0.016, 0.088 - k * 0.0075, toe - 0.014], [0.034 + k * 0.016, 0.0925 - k * 0.0075, toe], [0.03 + k * 0.016, 0.088 - k * 0.0075, toe + 0.014]], [0.0022, 0.0024, 0.0022], 4, { ...leg, color: shoes === '#e9e7e1' ? '#8d8a84' : '#ece9e2' }));

    // Something held keeps that arm bent and nearly still.
    const holds = (s > 0 && (f.with === 'coffee' || f.with === 'phone')) || f.with === 'baby' || f.with === 'frame' || (s > 0 && (f.with === 'white cane' || f.with === 'umbrella')) || f.with === 'pushchair' || (s < 0 && f.with === 'guide dog');
    const out = s * (0.178 * w + heavy * 0.012);
    const arm: Look = { swing: f.with === 'umbrella' && s > 0 || f.with === 'pushchair' ? 0 : holds ? -s * 0.12 : -s * 0.75, hinge: 1.42 };
    const elbow: V = [holds ? -0.03 : -0.022, 1.145, out * 1.14 + s * 0.01];
    const wrist: V = f.with === 'phone' && s > 0 ? [0.215, 1.255, out * 0.62] : f.with === 'coffee' && s > 0 ? [0.2, 1.165, out * 0.92] : f.with === 'baby' ? [0.19, 1.13 + s * 0.05, out * 0.42] : f.with === 'frame' ? [0.225, 0.985, out * 1.12] : f.with === 'umbrella' ? [0.2, 1.215, out * 0.72] : f.with === 'pushchair' ? [0.2, 1.03, out * 0.95] : f.with === 'guide dog' ? [0.06, 0.93, out * 1.3] : holds ? [0.17, 1.02, out * 0.95] : [0.028, 0.925, out * 1.16];
    const between = (a: V, b: V, t: number): V => [mix(a[0], b[0], t), mix(a[1], b[1], t), mix(a[2], b[2], t)];
    const shoulder: V = [-0.006, 1.394, out * 0.955];
    const line: V[] = [[-0.006, 1.42, out * 0.74], shoulder, between(shoulder, elbow, 0.5), elbow, between(elbow, wrist, 0.45), wrist];
    const girth = [0.022, 0.05, 0.046, 0.0385, 0.037, 0.0255].map((r) => r * (1 + heavy * 0.18) * (f.soft ? 0.88 : 1));
    if (bare) g.push(tube(line, girth, fine ? 14 : 6, { ...arm, kind: SKIN, shine: 0.18 }, { cuts: fine ? 4 : 1 }));
    if (f.top !== 'tank') {
      const sleeve = bare ? [line[0], line[1], line[2], between(line[2], elbow, 0.35)] : line;
      g.push(tube(sleeve as V[], bare ? [0.026, 0.056, 0.0545, 0.056].map((r) => r * (1 + heavy * 0.18) * (f.soft ? 0.9 : 1)) : girth.map((r, i) => r + 0.007 + ease * 0.6 + (i === 5 ? 0.004 : 0)), fine ? 18 : 7, { ...arm, ...coat }, { cuts: fine ? 6 : 1, crease: fine && !bare ? 0.0024 : 0, bend: 0.58, cut: true }));
    }
    g.push(...hand(wrist, s, arm, fine, f, holds));
    if (f.cane && s > 0) g.push(tube([[0.05, 0.835, out * 1.14], [0.09, 0.4, out * 1.14], [0.12, 0.01, out * 1.14]], [0.011, 0.0105, 0.009], 8, { ...arm, color: '#4d3322', shine: 0.5 }), tube([[-0.03, 0.83, out * 1.14], [0.02, 0.85, out * 1.14], [0.075, 0.83, out * 1.14]], [0.012, 0.013, 0.011], 8, { ...arm, color: '#3a2618', shine: 0.5 }, { cuts: 3 }));
  }
  g.push(...carried(f, fine, w));
  const whole = mergeGeometries(g);
  const part = whole.getAttribute('part');
  for (let i = 0; i < part.count; i++) if (!part.getZ(i)) part.setZ(i, BODY);
  if (f.old) {
    // Years bring the head and shoulders forward.
    const at = whole.getAttribute('position');
    for (let i = 0; i < at.count; i++) {
      at.setX(i, at.getX(i) + STOOP * smooth(1.02, 1.62, at.getY(i)));
      // Heads turn, and eyelids close, about where they are now.
      if (part.getZ(i) > HEAD - 0.01 && part.getZ(i) < LID + 0.01) part.setY(i, STOOP);
    }
  }
  return f.with === 'wheelchair' ? mergeGeometries([seated(whole), ...wheelchair(fine)]) : whole;
}

/** A palm, a thumb and four fingers, relaxed, or closed round something. */
function hand([x, y, z]: V, s: number, arm: Look, fine: boolean, f: Figure, holds: boolean): Geo[] {
  const look: Look = { ...arm, kind: SKIN, shine: 0.18 };
  if (holds) {
    // Forward from the wrist, knuckles out, fingers wrapped.
    const g = [lump(x + 0.04, y + 0.006, z, 0.046, 0.036, 0.021, look, fine ? 14 : 6)];
    if (fine) for (let k = 0; k < 4; k++) g.push(tube([[x + 0.066, y + 0.027 - k * 0.018, z + s * 0.014], [x + 0.094, y + 0.028 - k * 0.018, z + s * 0.002], [x + 0.09, y + 0.026 - k * 0.018, z - s * 0.03]], [0.0096, 0.0092, 0.0078], 7, look, { cuts: 3 }));
    if (fine) g.push(tube([[x + 0.022, y + 0.024, z - s * 0.012], [x + 0.055, y + 0.036, z - s * 0.03], [x + 0.078, y + 0.03, z - s * 0.034]], [0.0125, 0.0105, 0.0085], 7, look, { cuts: 3 }));
    return g;
  }
  const k = f.soft ? 0.9 : 1;
  const palm = tube([[x, y + 0.012, z], [x + 0.004, y - 0.02, z], [x + 0.008, y - 0.062, z - s * 0.002], [x + 0.01, y - 0.086, z - s * 0.005], [x + 0.01, y - 0.097, z - s * 0.006]], [0.0225 * k, 0.03 * k, 0.037 * k, 0.035 * k, 0.022 * k], fine ? 14 : 6, look, { wide: 0.42, cuts: fine ? 3 : 1 });
  if (!fine) return [palm, tube([[x + 0.01, y - 0.085, z - s * 0.005], [x + 0.014, y - 0.125, z - s * 0.012], [x + 0.012, y - 0.155, z - s * 0.024]], [0.032, 0.027, 0.014], 6, look, { wide: 0.4 })];
  const fingers = [0.066, 0.078, 0.073, 0.056].map((long, i) => {
    const fx = x + (0.034 - i * 0.0168) * k;
    const top = y - 0.08 - (i === 3 ? -0.006 : 0);
    const curl = 0.012 + i * 0.004;
    return tube([[fx, top + 0.012, z - s * 0.004], [fx + 0.002, top - long * 0.42, z - s * 0.007], [fx + 0.001, top - long * 0.78, z - s * (0.009 + curl * 0.6)], [fx - 0.001, top - long, z - s * (0.012 + curl * 1.3)]], [0.0088, 0.0083, 0.0076, 0.0052].map((r) => r * k), 8, look, { cuts: 2 });
  });
  const thumb = tube([[x + 0.022, y - 0.022, z - s * 0.004], [x + 0.044, y - 0.05, z - s * 0.012], [x + 0.052, y - 0.078, z - s * 0.017], [x + 0.052, y - 0.096, z - s * 0.02]], [0.013, 0.0112, 0.0095, 0.006].map((r) => r * k), 8, look, { cuts: 2 });
  return [palm, ...fingers, thumb];
}

function carried(f: Figure, fine: boolean, w: number): Geo[] {
  const round = fine ? 18 : 8;
  const out = 0.178 * w + (f.heavy ?? 0) * 0.012;
  const still: Look = { swing: -0.12, hinge: 1.42 };
  const rod = (a: V, b: V, r: number, look: Look) => tube([a, b], [r, r], fine ? 8 : 5, look);
  if (f.with === 'coffee') {
    const [x, y, z] = [0.265, 1.19, out * 0.9];
    return [dress(new THREE.CylinderGeometry(0.038, 0.029, 0.105, round).translate(x, y, z), { ...still, color: '#f4efe6', shine: 0.2 }), dress(new THREE.CylinderGeometry(0.0365, 0.033, 0.045, round).translate(x, y - 0.004, z), { ...still, color: '#a8763f' }), dress(new THREE.CylinderGeometry(0.036, 0.041, 0.014, round).translate(x, y + 0.058, z), { ...still, color: '#2a2422', shine: 0.4 })];
  }
  if (f.with === 'phone') return [dress(new THREE.BoxGeometry(0.009, 0.15, 0.074).rotateZ(0.5).translate(0.292, 1.305, out * 0.58), { ...still, color: '#121317', shine: 0.85 }), dress(new THREE.BoxGeometry(0.002, 0.136, 0.066).rotateZ(0.5).translate(0.2872, 1.303, out * 0.58), { ...still, color: '#7fa6c9', shine: 0.7 })];
  if (f.with === 'tote') {
    const z = -(out * 1.14 + 0.05);
    return [dress(new THREE.BoxGeometry(0.31, 0.33, 0.07).translate(0, 0.94, z), { color: '#e8dcc0' }), dress(new THREE.BoxGeometry(0.13, 0.11, 0.004).translate(0, 0.94, z - 0.037), { color: '#3f7f6a' }), ...[-0.02, 0.02].map((q) => tube([[-0.07, 1.1, z + q], [-0.03, 1.33, -out * 0.98], [0, 1.478, -out * 0.84], [0.03, 1.33, -out * 0.98], [0.07, 1.1, z + q]], Array(5).fill(0.008), 5, { color: '#d8caa8' }, { cuts: fine ? 4 : 1 }))];
  }
  if (f.with === 'baby') return [lump(0.155, 1.235, 0, 0.085, 0.135, 0.112, { color: '#5f7f8c' }, round), lump(0.18, 1.385, 0.012, 0.062, 0.066, 0.058, { kind: SKIN, shine: 0.2 }, round), lump(0.172, 1.4, 0.012, 0.064, 0.062, 0.062, { color: '#f0dfb8' }, round), ...(fine ? [...[-1, 1].map((s) => lump(0.238, 1.382, 0.012 + s * 0.02, 0.004, 0.0045, 0.0045, { color: '#17110e', shine: 0.8 }, 6)), lump(0.243, 1.37, 0.012, 0.005, 0.005, 0.006, { kind: SKIN }, 6)] : []), ...[-1, 1].flatMap((s) => [tube([[0.12, 1.33, s * 0.09], [0.1, 1.43, s * 0.105 * w], [0.0, 1.484, s * 0.11 * w], [-0.1, 1.4, s * 0.09]], [0.02, 0.022, 0.022, 0.02], 7, { color: '#4f6c78' }, { cuts: fine ? 4 : 1 }), lump(0.175, 1.115, s * 0.1, 0.026, 0.05, 0.024, { color: '#f0dfb8' }, 8)])];
  if (f.with === 'white cane') return [rod([0.27, 1.02, out * 0.95], [0.86, 0.24, out * 0.35], 0.0075, { ...still, color: '#f4f4f2', shine: 0.4 }), rod([0.86, 0.24, out * 0.35], [1.02, 0.03, out * 0.17], 0.0078, { ...still, color: '#c9252b', shine: 0.4 }), rod([0.2, 1.11, out * 1.02], [0.27, 1.02, out * 0.95], 0.012, { ...still, color: '#17181b' })];
  if (f.with === 'umbrella') {
    // Eight ribs, with the cloth dipping between them and drawn in at the tips.
    const [x, z] = [0.262, out * 0.7];
    const [top, wide, n] = [2.13, 0.53, fine ? 32 : 16];
    const [ux, uz] = [x - 0.13, z - 0.04];
    const cover = (drop: number) => {
      const pos: number[] = [];
      const index: number[] = [];
      const rings = fine ? 7 : 3;
      for (let r = 0; r <= rings; r++) for (let i = 0; i < n; i++) {
        const [t, a] = [r / rings, (i / n) * PI * 2];
        const rib = Math.abs(Math.cos(a * 4));
        const reach = t * wide * (1 - (1 - rib) * 0.085 * t);
        pos.push(ux + Math.cos(a) * reach, top - drop - 0.2 * t * t - (1 - rib) * 0.012 * t, uz + Math.sin(a) * reach);
        if (r < rings) { const [p, q] = [r * n + i, r * n + ((i + 1) % n)]; index.push(...(drop ? [p, q, p + n, q, q + n, p + n] : [p, p + n, q, q, p + n, q + n]).reverse()); }
      }
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      g.setIndex(index);
      g.computeVertexNormals();
      return g;
    };
    const held: Look = { hinge: BODY };
    const c = f.cloth ?? '#1c1e22';
    return [
      dress(cover(0), { ...held, color: c, shine: 0.25 }), dress(cover(0.004), { ...held, color: `#${new THREE.Color(c).multiplyScalar(0.55).getHexString()}` }),
      tube([[x, 1.13, z], [x - 0.02, 1.35, z - 0.006], [ux, top + 0.05, uz]], [0.007, 0.0065, 0.004], fine ? 8 : 5, { ...held, color: '#8f959b', shine: 0.8 }),
      tube([[x - 0.045, 1.09, z], [x - 0.03, 1.055, z], [x - 0.004, 1.06, z], [x, 1.12, z], [x - 0.004, 1.25, z]], [0.011, 0.012, 0.012, 0.0125, 0.0115], fine ? 9 : 5, { ...held, color: '#3a2618', shine: 0.4 }, { cuts: fine ? 4 : 1 }),
      ...(fine ? Array.from({ length: 8 }, (_, k) => { const a = (k / 8) * PI * 2; const [cx, cz] = [Math.cos(a), Math.sin(a)]; return rod([ux + cx * 0.24, top - 0.052, uz + cz * 0.24], [ux + cx * 0.02, top - 0.3, uz + cz * 0.02], 0.0028, { ...held, color: '#a4aab0', shine: 0.8 }); }) : []),
    ];
  }
  if (f.with === 'pushchair') {
    const steel: Look = { color: '#3a3e44', shine: 0.6, hinge: RIDING };
    const cloth: Look = { color: f.cloth ?? '#2f4858', hinge: RIDING };
    const wheel = (x: number, z: number, r: number) => [dress(new THREE.TorusGeometry(r - 0.012, 0.015, fine ? 6 : 4, fine ? 22 : 9).translate(x, r, z), { color: '#17181b', hinge: RIDING }), dress(new THREE.CylinderGeometry(r * 0.6, r * 0.6, 0.018, fine ? round : 6).rotateX(PI / 2).translate(x, r, z), { color: '#8d9399', shine: 0.6, hinge: RIDING })];
    const hood = dress(new THREE.SphereGeometry(0.235, fine ? 20 : 9, fine ? 10 : 5, 0, PI * 2, 0, 1.45).scale(1, 0.95, 0.86).rotateZ(0.42).translate(0.56, 0.86, 0), cloth);
    return [
      ...[-1, 1].flatMap((s) => [...wheel(0.52, s * 0.25, 0.135), ...wheel(1.02, s * 0.2, 0.095), tube([[0.27, 1.03, s * 0.2], [0.4, 0.86, s * 0.22], [0.62, 0.55, s * 0.22], [1.0, 0.13, s * 0.2]], [0.011, 0.011, 0.011, 0.01], 7, steel, { cuts: 3 }), rod([0.52, 0.14, s * 0.23], [0.72, 0.62, s * 0.22], 0.011, steel)]),
      rod([0.27, 1.03, -0.21], [0.27, 1.03, 0.21], 0.015, { color: '#1b1c1f', hinge: RIDING }), rod([0.52, 0.135, -0.25], [0.52, 0.135, 0.25], 0.009, steel),
      // A seat like a scoop, with whoever's in it tucked under a blanket.
      tube([[0.5, 0.92, 0], [0.55, 0.64, 0], [0.72, 0.53, 0], [0.92, 0.5, 0]], [0.1, 0.13, 0.125, 0.09], fine ? 16 : 8, cloth, { wide: 1.5, cuts: fine ? 4 : 1 }), hood,
      lump(0.68, 0.86, 0, 0.07, 0.074, 0.068, { kind: SKIN, hinge: RIDING, shine: 0.2 }, round), lump(0.664, 0.885, 0, 0.074, 0.066, 0.075, { color: '#e2c24e', hinge: RIDING }, round),
      lump(0.78, 0.69, 0, 0.15, 0.1, 0.13, { color: '#c9dbe0', hinge: RIDING }, round), lump(0.93, 0.6, 0, 0.09, 0.07, 0.12, { color: '#c9dbe0', hinge: RIDING }, round),
      ...(fine ? [-1, 1].map((s) => lump(0.747, 0.868, s * 0.024, 0.005, 0.006, 0.006, { color: '#17110e', shine: 0.8, hinge: RIDING }, 6)) : []),
      dress(new THREE.BoxGeometry(0.3, 0.12, 0.34).translate(0.7, 0.29, 0), { color: '#23262b', hinge: RIDING }),
    ];
  }
  if (f.with === 'guide dog') {
    // A Labrador in a working harness, half a step ahead on the left.
    const z = -(out * 1.3 + 0.16);
    const fur: Look = { color: '#d9b778', hinge: RIDING };
    const lab = fine ? [dog('#d9b778', '#ead3a4', 'down', 0.92).translate(0.42, 0, z)] : [
      tube([[0.14, 0.46, z], [0.4, 0.47, z], [0.64, 0.46, z], [0.8, 0.68, z]], [0.1, 0.12, 0.13, 0.07], 7, fur), lump(0.86, 0.735, z, 0.095, 0.08, 0.075, fur, 7), lump(0.97, 0.69, z, 0.07, 0.04, 0.04, { ...fur, color: '#ead3a4' }, 6), rod([0.08, 0.52, z], [-0.11, 0.7, z], 0.022, fur),
      ...[[0.576, 1, 1], [0.576, -1, -1], [0.144, 1, -1], [0.144, -1, 1]].map(([x, s, swing]) => rod([x, 0.42, z + s * 0.07], [x, 0.01, z + s * 0.07], 0.032, { ...fur, swing: swing * 0.8, hinge: 0.42 })),
    ];
    const strap: Look = { color: '#f2f0ea', shine: 0.2, hinge: RIDING };
    return [...lab, dress(new THREE.TorusGeometry(0.142, 0.014, 5, fine ? 20 : 10).scale(1, 1.05, 1).rotateY(PI / 2).translate(0.53, 0.465, z), strap), dress(new THREE.BoxGeometry(0.2, 0.03, 0.15).translate(0.44, 0.61, z), { color: '#e2e34a', hinge: RIDING, shine: 0.6 }), ...[-1, 1].map((s) => rod([0.5, 0.56, z + s * 0.12], [0.115, 0.93, -(out * 1.3) + s * 0.05], 0.0085, { ...strap, color: '#2a2b2e' })), rod([0.115, 0.93, -(out * 1.3) - 0.05], [0.115, 0.93, -(out * 1.3) + 0.05], 0.013, { ...strap, color: '#2a2b2e' })];
  }
  if (f.with === 'frame') {
    const steel: Look = { color: '#a9b0b6', shine: 0.8, hinge: RIDING };
    const z = 0.27;
    return [...[-1, 1].flatMap((s) => [tube([[0.27, 0.985, s * z], [0.4, 0.96, s * z], [0.45, 0.5, s * z], [0.48, 0.09, s * z]], [0.012, 0.012, 0.012, 0.012], 7, steel, { cuts: 3 }), rod([0.4, 0.9, s * z], [0.13, 0.09, s * z], 0.012, steel), rod([0.22, 0.99, s * z], [0.33, 0.985, s * z], 0.017, { color: '#1b1c1f', hinge: RIDING }), ...[0.48, 0.13].map((x) => dress(new THREE.CylinderGeometry(0.075, 0.075, 0.03, round).rotateX(PI / 2).translate(x, 0.075, s * z), { color: '#26282b', hinge: RIDING }))]), rod([0.45, 0.5, -z], [0.45, 0.5, z], 0.011, steel), dress(new THREE.BoxGeometry(0.2, 0.16, 0.36).translate(0.36, 0.56, 0), { color: '#7a3340', hinge: RIDING })];
  }
  return [];
}
/** A light, everyday chair: big wheels with push rims, small casters, a sling seat and a footplate. */
function wheelchair(fine: boolean): Geo[] {
  const n = fine ? 28 : 12;
  const frame: Look = { color: '#2f5f8a', shine: 0.7, hinge: RIDING };
  const black: Look = { color: '#1b1c1f', hinge: RIDING };
  const rod = (a: V, b: V, r = 0.012, look = frame) => tube([a, b], [r, r], fine ? 8 : 5, look);
  const wheel = (s: number) => [
    dress(new THREE.TorusGeometry(0.285, 0.017, 6, n).translate(-0.02, 0.302, s * 0.29), { color: '#16171a', hinge: WHEEL }),
    dress(new THREE.TorusGeometry(0.25, 0.007, 5, n).translate(-0.02, 0.302, s * 0.325), { color: '#c3c9ce', shine: 0.85, hinge: WHEEL }),
    ...Array.from({ length: fine ? 9 : 5 }, (_, k) => dress(new THREE.CylinderGeometry(0.0028, 0.0028, 0.56, 4).rotateZ((k / (fine ? 9 : 5)) * PI).translate(-0.02, 0.302, s * 0.29), { color: '#b9bfc4', shine: 0.8, hinge: WHEEL })),
    dress(new THREE.CylinderGeometry(0.028, 0.028, 0.05, 12).rotateX(PI / 2).translate(-0.02, 0.302, s * 0.29), { color: '#30343a', shine: 0.5, hinge: RIDING }),
    dress(new THREE.CylinderGeometry(0.055, 0.055, 0.026, 14).rotateX(PI / 2).translate(0.38, 0.055, s * 0.19), black),
    rod([0.38, 0.06, s * 0.19], [0.36, 0.3, s * 0.21]), rod([-0.2, 0.44, s * 0.22], [0.38, 0.44, s * 0.22]), rod([-0.2, 0.3, s * 0.22], [0.36, 0.3, s * 0.22]), rod([-0.19, 0.3, s * 0.22], [-0.24, 0.92, s * 0.22]), rod([-0.24, 0.91, s * 0.22], [-0.33, 0.9, s * 0.22], 0.015, black), rod([0.38, 0.44, s * 0.22], [0.52, 0.12, s * 0.13]),
  ];
  return [...wheel(1), ...wheel(-1), rod([-0.02, 0.302, -0.29], [-0.02, 0.302, 0.29]), dress(new THREE.BoxGeometry(0.46, 0.035, 0.42).translate(0.08, 0.44, 0), black), dress(new THREE.BoxGeometry(0.025, 0.4, 0.42).rotateZ(0.08).translate(-0.215, 0.7, 0), black), dress(new THREE.BoxGeometry(0.17, 0.016, 0.27).rotateZ(0.12).translate(0.56, 0.1, 0), black)];
}
