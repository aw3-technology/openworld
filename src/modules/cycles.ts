import * as THREE from 'three';
import { merge, piece } from '../scene/shapes.ts';

/** Two wheels or fewer than a car's worth. Everything faces +x and stands on y = 0. */
type P = [x: number, y: number, z?: number];
const DARK = '#1b1d20';
const STEEL = '#b4b9bd';

function tube(a: P, b: P, r = 0.02, o: Partial<Parameters<typeof piece>[1]> = {}) {
  const [p, q] = [a, b].map(([x, y, z = 0]) => new THREE.Vector3(x, y, z));
  const d = q.clone().sub(p);
  const g = new THREE.CylinderGeometry(r, r, d.length(), 9);
  g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.clone().normalize()));
  return piece(g.translate(...p.add(q).multiplyScalar(0.5).toArray()), { color: '#ffffff', coat: true, shine: 0.75, ...o });
}
const box = (l: number, h: number, w: number, x: number, y: number, z = 0) => new THREE.BoxGeometry(l, h, w).translate(x, y, z);
/** A pebble-smooth lump, for tanks, seats and lamps. */
const lump = (l: number, h: number, w: number, x: number, y: number, z = 0) => new THREE.SphereGeometry(0.5, 18, 12).scale(l, h, w).translate(x, y, z);

function wheel(x: number, r: number, tyre: number, spokes: number, wide = tyre) {
  const out = [
    piece(new THREE.TorusGeometry(r - tyre, tyre, 9, 34).scale(1, 1, wide / tyre).translate(x, r, 0), { color: DARK }),
    piece(new THREE.TorusGeometry(r - tyre * 2.1, tyre * 0.42, 6, 30).translate(x, r, 0), { color: STEEL, shine: 0.9 }),
    piece(new THREE.CylinderGeometry(0.03, 0.03, 0.1, 10).rotateX(Math.PI / 2).translate(x, r, 0), { color: STEEL, shine: 0.9 }),
  ];
  for (let k = 0; k < spokes; k++) out.push(piece(new THREE.CylinderGeometry(spokes > 8 ? 0.0028 : 0.018, spokes > 8 ? 0.0028 : 0.018, (r - tyre * 2) * 2, 4).rotateZ((k * Math.PI) / spokes).translate(x, r, 0), { color: spokes > 8 ? STEEL : '#2c2f33', shine: 0.7 }));
  return out;
}

/** A smooth shell pulled through a row of rounded sections, each a middle, a half-height and a half-width. */
type Section = [along: number, middle: number, high: number, wide: number, square?: number];
function shell(sections: Section[], upright = false, around = 28, steps = 5) {
  const ends = sections.map(([a, m, h, w, q = 2.4]) => new THREE.Vector3(a, m, 0).toArray().concat(h, w, q));
  const rows: number[][] = [];
  const pull = (a: number, b: number, c: number, d: number, t: number) => 0.5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (3 * b - a - 3 * c + d) * t * t * t);
  for (let i = 0; i < ends.length - 1; i++) for (let k = 0; k < steps + (i === ends.length - 2 ? 1 : 0); k++) rows.push(ends[0].map((_, c) => pull(ends[Math.max(0, i - 1)][c], ends[i][c], ends[i + 1][c], ends[Math.min(ends.length - 1, i + 2)][c], k / steps)));
  const pos: number[] = [];
  for (const [a, m, , h, w, q] of rows) for (let k = 0; k <= around; k++) {
    const t = (k / around) * Math.PI * 2;
    const [c, z] = [Math.cos(t), Math.sin(t)];
    const [up, out] = [Math.sign(c) * Math.abs(c) ** (2 / q) * Math.max(0.001, h), Math.sign(z) * Math.abs(z) ** (2 / q) * Math.max(0.001, w)];
    if (upright) pos.push(m + up, a, out);
    else pos.push(a, m + up, out);
  }
  const index: number[] = [];
  for (let j = 0; j < rows.length - 1; j++) for (let k = 0; k < around; k++) {
    const p = j * (around + 1) + k;
    const n = p + around + 1;
    if (upright) index.push(p, n, p + 1, p + 1, n, n + 1);
    else index.push(p, p + 1, n, p + 1, n + 1, n);
  }
  const g = new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(index);
  g.computeVertexNormals();
  // Close the seam where the ring meets itself.
  const n = g.getAttribute('normal');
  for (let j = 0; j < rows.length; j++) {
    const [p, q] = [j * (around + 1), j * (around + 1) + around];
    const m = new THREE.Vector3().fromBufferAttribute(n, p).add(new THREE.Vector3().fromBufferAttribute(n, q)).normalize();
    n.setXYZ(p, m.x, m.y, m.z);
    n.setXYZ(q, m.x, m.y, m.z);
  }
  return g;
}
/** A pipe bent through a row of points. */
const pipe = (points: P[], r: number, o: Partial<Parameters<typeof piece>[1]> = {}) => piece(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(points.map(([x, y, z = 0]) => new THREE.Vector3(x, y, z))), points.length * 8, r, 10), { color: '#ffffff', coat: true, shine: 0.75, ...o });
const smooth = (g: THREE.BufferGeometry, o: Partial<Parameters<typeof piece>[1]> = {}) => piece(g, { color: '#ffffff', coat: true, shine: 0.92, ...o });
/** A mudguard following the wheel. Angles count from straight ahead, up and over. */
function guard(x: number, y: number, r: number, wide: number, from: number, to: number, o: Partial<Parameters<typeof piece>[1]> = {}) {
  const s = new THREE.Shape();
  s.absellipse(0, 0, wide, wide * 0.42, 0, Math.PI, false, 0);
  s.lineTo(-wide * 0.82, 0);
  s.absellipse(0, 0, wide * 0.82, wide * 0.24, Math.PI, 0, true, 0);
  const steps = 26;
  const line = s.getPoints(9);
  const pos: number[] = [];
  for (let i = 0; i <= steps; i++) {
    const a = from + ((to - from) * i) / steps;
    // It narrows towards its ends.
    const slim = 0.62 + 0.38 * Math.sin((i / steps) * Math.PI) ** 0.5;
    for (const p of line) pos.push(x + Math.cos(a) * (r + p.y * slim), y + Math.sin(a) * (r + p.y * slim), p.x * slim);
  }
  const index: number[] = [];
  const m = line.length;
  for (let i = 0; i < steps; i++) for (let k = 0; k < m - 1; k++) {
    const p = i * m + k;
    index.push(p, p + m, p + 1, p + 1, p + m, p + m + 1);
  }
  const g = new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(index);
  g.computeVertexNormals();
  return smooth(g, o);
}

/** Something with wheels, in the parts that move. Together they make the whole. */
export interface Machine {
  frame: THREE.BufferGeometry[];
  /** Turns with the bars: about a line through this point, tipped back by `rake`. */
  steer?: { parts: THREE.BufferGeometry[]; at: [number, number]; rake: number };
  wheels: { parts: THREE.BufferGeometry[]; at: [number, number, number?]; front: boolean }[];
  crank?: { parts: THREE.BufferGeometry[]; at: [number, number] };
}
export const whole = (m: Machine): THREE.BufferGeometry => merge([...m.frame, ...(m.steer?.parts ?? []), ...m.wheels.flatMap((w) => w.parts), ...(m.crank?.parts ?? [])]);

export function skateboard(): THREE.BufferGeometry {
  const deck = new THREE.BoxGeometry(0.82, 0.014, 0.205, 18, 1, 4);
  const p = deck.getAttribute('position');
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i);
    const end = Math.max(0, Math.abs(x) - 0.28);
    p.setY(i, p.getY(i) + 0.105 + end * end * 3.2);
    p.setZ(i, p.getZ(i) * Math.sqrt(Math.max(0.12, 1 - (Math.max(0, Math.abs(x) - 0.3) / 0.115) ** 2)));
  }
  deck.computeVertexNormals();
  const grip = deck.clone().scale(0.985, 1, 0.97).translate(0, 0.009, 0);
  return merge([
    piece(deck, { color: '#ffffff', coat: true, shine: 0.4 }), piece(grip, { color: '#191a1c' }),
    ...[-0.215, 0.215].flatMap((x) => [
      piece(box(0.06, 0.03, 0.12, x, 0.078), { color: STEEL, shine: 0.8 }),
      piece(new THREE.CylinderGeometry(0.008, 0.008, 0.2, 6).rotateX(Math.PI / 2).translate(x, 0.028, 0), { color: STEEL, shine: 0.8 }),
      ...[-1, 1].map((s) => piece(new THREE.CylinderGeometry(0.028, 0.028, 0.034, 16).rotateX(Math.PI / 2).translate(x, 0.028, s * 0.088), { color: '#efe6cf', shine: 0.3 })),
    ]),
  ]);
}

/** The kind you find on every corner downtown. */
export function kickMachine(): Machine {
  const black = { color: '#17191c', coat: false, shine: 0.35 };
  const metal = { color: '#a9aeb3', coat: false, shine: 0.85 };
  const small = (x: number) => [
    piece(new THREE.TorusGeometry(0.093, 0.027, 12, 40).translate(x, 0.12, 0), { color: '#141517', shine: 0.15 }),
    // Grooves in the tyre.
    ...Array.from({ length: 24 }, (_, i) => piece(new THREE.BoxGeometry(0.004, 0.006, 0.034).translate(0, 0.1195, 0).rotateZ((i / 24) * Math.PI * 2).translate(x, 0.12, 0), { color: '#2a2c2f' })),
    piece(new THREE.CylinderGeometry(0.069, 0.069, 0.034, 36, 1, true).rotateX(Math.PI / 2).translate(x, 0.12, 0), metal),
    piece(new THREE.CylinderGeometry(0.036, 0.036, 0.05, 24).rotateX(Math.PI / 2).translate(x, 0.12, 0), { ...black, shine: 0.7 }),
    ...Array.from({ length: 5 }, (_, i) => piece(new THREE.BoxGeometry(0.018, 0.05, 0.026).translate(0, 0.052, 0).rotateZ((i / 5) * Math.PI * 2).translate(x, 0.12, 0), { color: '#3a3e42', shine: 0.7 })),
    piece(new THREE.CylinderGeometry(0.011, 0.011, 0.086, 12).rotateX(Math.PI / 2).translate(x, 0.12, 0), metal),
  ];
  const deck = shell([[-0.36, 0.142, 0.012, 0.035, 3], [-0.34, 0.142, 0.03, 0.068, 4], [-0.24, 0.14, 0.034, 0.082, 5], [0.0, 0.14, 0.034, 0.084, 5], [0.22, 0.14, 0.034, 0.08, 5], [0.32, 0.15, 0.03, 0.06, 4], [0.37, 0.165, 0.02, 0.036, 3]], false, 32);
  const bars = 1.12;
  return {
    frame: [
      smooth(deck, { ...black, shine: 0.5 }),
      // A coloured stripe down each edge, and grip tape with raised ribs.
      ...[-1, 1].map((s) => smooth(new THREE.CapsuleGeometry(0.0065, 0.5, 3, 8).rotateZ(Math.PI / 2).translate(-0.03, 0.146, s * 0.0835))),
      piece(new THREE.BoxGeometry(0.52, 0.004, 0.142).translate(-0.05, 0.175, 0), { color: '#2b2e31' }),
      ...Array.from({ length: 15 }, (_, i) => piece(new THREE.BoxGeometry(0.012, 0.004, 0.128).translate(-0.28 + i * 0.033, 0.1775, 0), { color: '#3a3d41' })),
      // The neck rises to the headset.
      pipe([[0.32, 0.155], [0.39, 0.185], [0.43, 0.25], [0.445, 0.33]], 0.03), smooth(new THREE.CylinderGeometry(0.034, 0.034, 0.12, 20).rotateZ(0.16).translate(0.446, 0.33, 0)),
      // Rear guard, motor cable, light and stand.
      guard(-0.42, 0.12, 0.128, 0.036, 0.5, 2.75, { ...black, shine: 0.5 }),
      ...[-1, 1].map((s) => tube([-0.33, 0.14, s * 0.045], [-0.42, 0.12, s * 0.045], 0.011, { ...black })),
      piece(new THREE.CapsuleGeometry(0.012, 0.045, 4, 10).rotateX(Math.PI / 2).translate(-0.556, 0.18, 0), { color: '#a01712', shine: 0.9, glow: '#ff2413' }),
      pipe([[-0.12, 0.12, -0.05], [-0.2, 0.09, -0.09], [-0.27, 0.075, -0.1]], 0.007, metal),
      piece(new THREE.CylinderGeometry(0.012, 0.012, 0.004, 14).rotateX(Math.PI / 2).translate(-0.1, 0.142, 0.088), { color: '#e7a72c', shine: 0.8 }), piece(new THREE.CylinderGeometry(0.012, 0.012, 0.004, 14).rotateX(Math.PI / 2).translate(-0.1, 0.142, -0.088), { color: '#e7a72c', shine: 0.8 }),
    ],
    steer: {
      at: [0.446, 0.33],
      rake: 0.16,
      parts: [
        // Fork, stem with the battery inside, folding clamp.
        ...[-1, 1].map((s) => pipe([[0.452, 0.27, s * 0.02], [0.468, 0.225, s * 0.042], [0.5, 0.12, s * 0.044]], 0.012, { ...black, shine: 0.6 })),
        smooth(shell([[0.27, 0.456, 0.026, 0.024], [0.4, 0.436, 0.034, 0.03, 3], [0.7, 0.387, 0.034, 0.03, 3], [1.0, 0.338, 0.03, 0.027, 3], [1.07, 0.327, 0.022, 0.022]], true)),
        smooth(shell([[0.42, 0.432, 0.041, 0.036, 3], [0.44, 0.429, 0.043, 0.038, 3], [0.49, 0.421, 0.041, 0.036, 3]], true, 24, 3), { ...black, shine: 0.6 }), box2(0.05, 0.012, 0.03, 0.475, 0.455, 0, metal),
        guard(0.5, 0.12, 0.128, 0.034, 0.55, 2.5, { ...black, shine: 0.5 }),
        // Bars swept back a touch, soft grips, a brake lever and a thumb throttle.
        pipe([[0.29, bars - 0.004, -0.255], [0.316, bars, -0.12], [0.324, bars, 0], [0.316, bars, 0.12], [0.29, bars - 0.004, 0.255]], 0.0125, { ...black, shine: 0.6 }),
        ...[-1, 1].flatMap((s) => [
          tube([0.312, bars, s * 0.14], [0.289, bars - 0.004, s * 0.262], 0.0185, { color: '#26292c', coat: false, shine: 0.05 }),
          ...[0, 1, 2, 3, 4].map((i) => piece(new THREE.TorusGeometry(0.0188, 0.0022, 5, 14).rotateY(-s * 0.19).translate(0.31 - i * 0.0045, bars - i * 0.0007, s * (0.15 + i * 0.022)), { color: '#121315' })),
          piece(new THREE.SphereGeometry(0.0195, 12, 8).translate(0.288, bars - 0.004, s * 0.264), { color: '#121315' }),
        ]),
        pipe([[0.325, bars - 0.006, -0.105], [0.352, bars - 0.02, -0.14], [0.345, bars - 0.028, -0.225]], 0.005, metal), smooth(new THREE.CapsuleGeometry(0.008, 0.02, 3, 8).rotateX(0.5).translate(0.3, bars - 0.022, 0.125), { color: '#59c36a', coat: true }),
        smooth(new THREE.SphereGeometry(0.03, 18, 12).scale(1.3, 0.5, 1.5).translate(0.312, bars + 0.014, 0), { ...black, shine: 0.9 }), piece(new THREE.BoxGeometry(0.034, 0.003, 0.05).rotateZ(-0.1).translate(0.306, bars + 0.029, 0), { color: '#0c2a33', shine: 1, glow: '#6fe3ff' }),
        smooth(new THREE.CylinderGeometry(0.026, 0.022, 0.035, 20).rotateZ(-Math.PI / 2 + 0.05).translate(0.366, 1.0, 0), { ...black, shine: 0.7 }), piece(new THREE.SphereGeometry(0.0235, 16, 8, 0, Math.PI * 2, 0, Math.PI / 2).rotateZ(-Math.PI / 2).scale(0.5, 1, 1).translate(0.383, 0.999, 0), { color: '#f6f4ea', shine: 1, glow: '#fff1d2' }),
        pipe([[0.33, bars - 0.02, -0.09], [0.38, 0.98, -0.055], [0.4, 0.7, -0.04], [0.44, 0.42, -0.04]], 0.004, { color: '#101113', coat: false }),
        // A bell, and the little sign with its number.
        smooth(new THREE.SphereGeometry(0.018, 14, 8, 0, Math.PI * 2, 0, Math.PI / 2).translate(0.316, bars + 0.012, -0.1), metal), box2(0.004, 0.05, 0.034, 0.37, 0.86, 0, { color: '#f4f4f0', shine: 0.3 }),
      ],
    },
    wheels: [{ parts: small(0.5), at: [0.5, 0.12], front: true }, { parts: small(-0.42), at: [-0.42, 0.12], front: false }],
  };
}
export const kickScooter = () => whole(kickMachine());
/** A small square-cornered piece. */
const box2 = (l: number, h: number, w: number, x: number, y: number, z: number, o: Partial<Parameters<typeof piece>[1]>) => piece(new THREE.BoxGeometry(l, h, w).translate(x, y, z), { color: '#ffffff', ...o });

export type BikeKind = 'city' | 'road' | 'cargo' | 'mountain';
export const bicycle = (kind: BikeKind) => whole(bikeMachine(kind));
export function bikeMachine(kind: BikeKind): Machine {
  const r = kind === 'cargo' ? 0.3 : 0.345;
  const tyre = { city: 0.02, road: 0.013, cargo: 0.026, mountain: 0.03 }[kind];
  const [front, back] = [kind === 'cargo' ? 1.18 : 0.56, -0.5];
  const [head, crank, saddle]: P[] = [[0.36, 0.86], [-0.06, 0.3], [-0.2, 0.9]];
  const joint: P = [-0.165, 0.78];
  const parts: THREE.BufferGeometry[] = [];
  const bars: THREE.BufferGeometry[] = [];
  const step = kind === 'city';
  parts.push(
    tube(crank, step ? [0.4, 0.66] : [0.39, 0.72], step ? 0.028 : 0.022), tube(crank, saddle, 0.018),
    ...[-1, 1].flatMap((s) => [tube([back, r, s * 0.055], [-0.07, 0.3, s * 0.03], 0.011), tube([back, r, s * 0.055], [joint[0], joint[1], s * 0.02], 0.01)]),
    tube([0.4, 0.68], head, 0.027),
  );
  if (!step) parts.push(tube(joint, [0.37, 0.82], 0.02));
  if (kind === 'cargo') {
    parts.push(tube([0.38, 0.72], [0.52, 0.24], 0.025), tube([0.52, 0.24], [0.95, 0.24], 0.03), tube([0.95, 0.24], [1.06, 0.62], 0.024),
      ...[-1, 1].map((s) => tube([front, r, s * 0.06], [1.08, 0.66, s * 0.04], 0.014)),
      piece(box(0.6, 0.38, 0.52, 0.72, 0.5), { color: '#b5855a', shine: 0.25 }), piece(box(0.55, 0.02, 0.47, 0.72, 0.695), { color: '#6d4c30' }));
  } else bars.push(...[-1, 1].map((s) => tube([front, r, s * 0.055], [0.415, 0.7, s * 0.035], kind === 'mountain' ? 0.02 : 0.013, kind === 'mountain' ? { color: DARK, coat: false } : {})));
  const plain = { color: '#26282b', coat: false, shine: 0.3 };
  if (kind === 'road') bars.push(tube(head, [0.45, 0.93], 0.014, plain), ...[-1, 1].flatMap((s) => [tube([0.45, 0.93, 0], [0.45, 0.93, s * 0.2], 0.013, plain), tube([0.45, 0.93, s * 0.2], [0.54, 0.9, s * 0.21], 0.014, plain), tube([0.54, 0.9, s * 0.21], [0.47, 0.8, s * 0.21], 0.014, plain)]));
  else bars.push(tube(head, [0.33, 1.02], 0.014, plain), tube([0.33, 1.02, -0.3], [0.33, 1.02, 0.3], 0.012, plain), ...[-1, 1].map((s) => tube([0.32, 1.02, s * 0.2], [0.3, 1.02, s * 0.32], 0.017, plain)));
  parts.push(
    piece(lump(0.27, 0.06, 0.15, saddle[0] - 0.01, 0.92), { color: '#1e1f21', shine: 0.35 }),
    // The chain, down both sides of its run.
    ...[1, -1].map((s) => tube([crank[0], crank[1] + s * 0.083, 0.05], [back, r + s * 0.036, 0.05], 0.004, { color: '#55595c', coat: false })),
    piece(box(0.02, 0.035, 0.035, back - 0.05, r * 2 + 0.05), { color: '#8a1713', glow: '#ff2413' }),
  );
  if (step) parts.push(
    guard(back, r, r + 0.012, 0.03, 0.35, 3),
  );
  if (step) bars.push(
    guard(front, r, r + 0.012, 0.03, 0.5, 2.5),
    piece(box(0.3, 0.2, 0.34, 0.6, 0.9), { color: '#6f5236' }), piece(box(0.27, 0.16, 0.31, 0.6, 0.93), { color: '#3c2c1d' }),
    piece(lump(0.06, 0.07, 0.07, 0.5, 0.76), { color: '#f3f3ee', glow: '#fff1d2', shine: 1 }));
  const arm = (a: number) => [Math.cos(a) * 0.17, Math.sin(a) * 0.17];
  const turning = [
    piece(new THREE.TorusGeometry(0.085, 0.007, 6, 36).translate(crank[0], crank[1], 0.05), { color: STEEL, shine: 0.9 }),
    ...[0, 1, 2, 3, 4].map((k) => piece(new THREE.BoxGeometry(0.012, 0.085, 0.005).translate(0, 0.042, 0).rotateZ((k / 5) * Math.PI * 2).translate(crank[0], crank[1], 0.05), { color: STEEL, shine: 0.9 })),
    ...[1, -1].flatMap((s) => {
      const [x, y] = arm(s > 0 ? 0 : Math.PI);
      return [tube([crank[0], crank[1], s * 0.065], [crank[0] + x, crank[1] + y, s * 0.075], 0.011, { color: STEEL, coat: false }), piece(box(0.095, 0.022, 0.09, crank[0] + x, crank[1] + y, s * 0.125), { color: DARK }), piece(box(0.1, 0.008, 0.012, crank[0] + x, crank[1] + y, s * 0.17), { color: '#d98a1e', shine: 0.7 })];
    }),
  ];
  const spokes = (x: number) => wheel(x, r, tyre, 14);
  // On a cargo bike the front wheel is too far ahead to turn with the bars here.
  const cargo = kind === 'cargo';
  return {
    frame: parts,
    steer: { parts: bars, at: [0.39, 0.74], rake: 0.26 },
    wheels: [{ parts: spokes(front), at: [front, r], front: !cargo }, { parts: spokes(back), at: [back, r], front: false }],
    crank: { parts: turning, at: [crank[0], crank[1]] },
  };
}

export const motorcycle = (kind: 'scooter' | 'cruiser' | 'sport') => whole(motorMachine(kind));
export function motorMachine(kind: 'scooter' | 'cruiser' | 'sport'): Machine {
  const chrome = { color: '#c9cdd0', coat: false, shine: 0.97 };
  const black = { color: '#1a1b1d', coat: false, shine: 0.45 };
  const paintwork = { color: '#ffffff', coat: true, shine: 0.92 };
  const lamp = { color: '#f6f4ec', glow: '#fff1d2', shine: 1 };
  if (kind === 'scooter') {
    // A step-through, the way Italian ones look.
    const seat = { color: '#6b4128', coat: false, shine: 0.35 };
    const piping = { color: '#e9dfc9', coat: false, shine: 0.3 };
    const disc = (x: number) => [
      piece(new THREE.TorusGeometry(0.168, 0.052, 14, 44).translate(x, 0.22, 0), { color: '#161719', shine: 0.12 }),
      ...[1, -1].map((s) => piece(new THREE.TorusGeometry(0.158, 0.017, 8, 44).scale(1, 1, 0.5).translate(x, 0.22, s * 0.0455), { color: '#e8e4d8', shine: 0.15 })),
      ...Array.from({ length: 30 }, (_, i) => piece(new THREE.BoxGeometry(0.006, 0.005, 0.062).rotateY(i % 2 ? 0.4 : -0.4).translate(0, 0.2195, 0).rotateZ((i / 30) * Math.PI * 2).translate(x, 0.22, 0), { color: '#2b2d30' })),
      piece(new THREE.CylinderGeometry(0.128, 0.128, 0.07, 36, 1, true).rotateX(Math.PI / 2).translate(x, 0.22, 0), { ...chrome, shine: 0.8 }),
      ...[1, -1].flatMap((s) => [
        piece(new THREE.SphereGeometry(0.13, 28, 8, 0, Math.PI * 2, 0, 0.9).rotateX((s * Math.PI) / 2).scale(1, 1, 0.36).translate(x, 0.22, -s * 0.0 + s * 0.006), { ...paintwork, shine: 0.8 }),
        piece(new THREE.SphereGeometry(0.034, 16, 8, 0, Math.PI * 2, 0, Math.PI / 2).rotateX((s * Math.PI) / 2).translate(x, 0.22, s * 0.046), chrome),
        ...[0, 1, 2, 3, 4].map((i) => piece(new THREE.CylinderGeometry(0.0075, 0.0075, 0.012, 8).rotateX(Math.PI / 2).translate(x + Math.cos(i * 1.2566) * 0.066, 0.22 + Math.sin(i * 1.2566) * 0.066, s * 0.047), chrome)),
      ]),
    ];
    const [front, back] = [0.62, -0.6];
    return {
      frame: [
        // The body: narrow under the seat, swelling out over the back wheel, tapering to the tail.
        smooth(shell([[-1.0, 0.56, 0.02, 0.03], [-0.97, 0.56, 0.1, 0.09], [-0.86, 0.555, 0.17, 0.165], [-0.68, 0.555, 0.205, 0.2], [-0.45, 0.555, 0.215, 0.2], [-0.24, 0.55, 0.215, 0.165], [-0.12, 0.53, 0.2, 0.14, 3], [-0.09, 0.52, 0.19, 0.13, 3]])),
        // Bulging side panels, each edged in chrome.
        ...[1, -1].flatMap((s) => [
          smooth(new THREE.SphereGeometry(0.5, 36, 22).scale(0.66, 0.36, 0.2).rotateZ(-0.05).translate(-0.56, 0.47, s * 0.155)),
          piece(new THREE.TorusGeometry(0.5, 0.012, 6, 48).scale(0.55, 0.27, 1).rotateZ(-0.05).translate(-0.56, 0.47, s * 0.222), { ...chrome, shine: 0.9 }),
          ...[0, 1, 2, 3].map((i) => piece(new THREE.CapsuleGeometry(0.006, 0.09, 3, 6).rotateZ(1.1).translate(-0.4 + i * 0.035, 0.45, s * 0.249), { color: '#23272a' })),
        ]),
        // The floor, with rubber strips, and the tall shield in front of the legs.
        smooth(shell([[-0.2, 0.275, 0.03, 0.15, 4], [-0.1, 0.27, 0.035, 0.175, 5], [0.15, 0.27, 0.035, 0.18, 5], [0.3, 0.285, 0.04, 0.17, 4], [0.37, 0.32, 0.04, 0.16, 3]], false, 32)),
        ...[-0.11, -0.055, 0, 0.055, 0.11].map((z) => piece(new THREE.CapsuleGeometry(0.008, 0.36, 3, 6).rotateZ(Math.PI / 2).translate(0.07, 0.305, z), { color: '#2a2c2e' })),
        smooth(shell([[0.27, 0.37, 0.028, 0.15, 3], [0.36, 0.4, 0.03, 0.195, 2.6], [0.55, 0.405, 0.032, 0.225, 2.4], [0.75, 0.375, 0.034, 0.22, 2.4], [0.88, 0.345, 0.034, 0.18, 2.4], [0.95, 0.325, 0.03, 0.09, 2.2], [0.97, 0.32, 0.01, 0.03, 2]], true, 36)),
        piece(new THREE.CapsuleGeometry(0.016, 0.34, 4, 10).rotateZ(0.13).translate(0.425, 0.66, 0), { ...paintwork }), pipe([[0.3, 0.42, -0.205], [0.41, 0.56, -0.23], [0.385, 0.75, -0.224], [0.352, 0.88, -0.182], [0.33, 0.955, -0.08], [0.325, 0.975, 0], [0.33, 0.955, 0.08], [0.352, 0.88, 0.182], [0.385, 0.75, 0.224], [0.41, 0.56, 0.23], [0.3, 0.42, 0.205]], 0.009, chrome),
        ...[1, -1].map((s) => piece(lump(0.03, 0.05, 0.07, 0.42, 0.78, s * 0.15), { color: '#e08a1e', shine: 0.9, glow: '#5a2c06' })),
        // A glovebox behind the shield, and a hook for bags.
        smooth(shell([[0.45, 0.35, 0.05, 0.13, 4], [0.5, 0.335, 0.06, 0.15, 4], [0.68, 0.32, 0.06, 0.15, 4], [0.72, 0.325, 0.045, 0.13, 4]], true, 24, 3)), piece(new THREE.CylinderGeometry(0.012, 0.012, 0.02, 12).rotateZ(Math.PI / 2).translate(0.255, 0.62, 0), chrome),
        // Two-up seat with piping, and a rack behind.
        smooth(shell([[-0.88, 0.79, 0.02, 0.05], [-0.84, 0.795, 0.045, 0.1, 3], [-0.62, 0.8, 0.052, 0.128, 3], [-0.42, 0.79, 0.05, 0.125, 3], [-0.24, 0.785, 0.05, 0.115, 3], [-0.08, 0.785, 0.045, 0.09, 3], [-0.02, 0.775, 0.02, 0.05]]), seat),
        pipe([[-0.03, 0.765, 0], [-0.1, 0.765, 0.094], [-0.42, 0.768, 0.128], [-0.8, 0.772, 0.112], [-0.885, 0.775, 0], [-0.8, 0.772, -0.112], [-0.42, 0.768, -0.128], [-0.1, 0.765, -0.094], [-0.03, 0.765, 0]], 0.0065, piping),
        ...[1, -1].map((s) => pipe([[-0.86, 0.74, s * 0.1], [-0.98, 0.8, s * 0.11], [-1.13, 0.805, s * 0.1]], 0.009, chrome)), pipe([[-1.13, 0.805, -0.1], [-1.15, 0.805, 0], [-1.13, 0.805, 0.1]], 0.009, chrome), ...[-0.045, 0.045].map((z) => tube([-0.95, 0.802, z], [-1.145, 0.805, z], 0.006, chrome)),
        // Engine, exhaust, stand, back light and plate.
        piece(lump(0.34, 0.2, 0.17, -0.5, 0.26, 0.11), { color: '#6d7276', shine: 0.7 }), pipe([[-0.36, 0.2, 0.12], [-0.5, 0.15, 0.17], [-0.62, 0.17, 0.19]], 0.018, chrome), piece(new THREE.CapsuleGeometry(0.042, 0.24, 6, 16).rotateZ(Math.PI / 2 - 0.12).translate(-0.78, 0.2, 0.19), chrome), pipe([[-0.18, 0.2, -0.1], [-0.28, 0.08, -0.16], [-0.36, 0.05, -0.17]], 0.01, black),
        guard(back, 0.22, 0.25, 0.075, 1.5, 3.3, black),
        smooth(shell([[-1.03, 0.6, 0.02, 0.03], [-1.015, 0.6, 0.04, 0.055, 3], [-0.96, 0.6, 0.045, 0.06, 3]], false, 20, 3), chrome), piece(lump(0.045, 0.065, 0.1, -1.02, 0.6), { color: '#a01712', shine: 0.95, glow: '#ff2413' }),
        box2(0.006, 0.1, 0.17, -1.02, 0.47, 0, { color: '#f2f3f1', shine: 0.3 }), box2(0.003, 0.05, 0.12, -1.025, 0.465, 0, { color: '#1f3a6b' }),
      ],
      steer: {
        at: [0.4, 0.8],
        rake: 0.32,
        parts: [
          pipe([[0.42, 0.75, 0], [0.5, 0.5, 0], [0.56, 0.34, -0.07], [front, 0.22, -0.085]], 0.026, { ...paintwork }), piece(new THREE.CylinderGeometry(0.026, 0.026, 0.16, 14).rotateZ(0.2).translate(0.6, 0.31, -0.092), { color: '#3a3e42', shine: 0.7 }),
          // The mudguard with its crest.
          smooth(shell([[0.37, 0.42, 0.03, 0.05], [0.42, 0.45, 0.06, 0.09], [0.54, 0.475, 0.055, 0.115], [0.68, 0.455, 0.05, 0.115], [0.8, 0.38, 0.055, 0.1], [0.87, 0.3, 0.05, 0.075], [0.89, 0.25, 0.02, 0.04]])), piece(new THREE.CapsuleGeometry(0.008, 0.16, 4, 8).rotateZ(1.45).translate(0.65, 0.512, 0), chrome),
          // The headset, speedometer and headlamp.
          smooth(shell([[0.24, 1.035, 0.02, 0.05], [0.27, 1.04, 0.045, 0.11], [0.35, 1.04, 0.062, 0.135], [0.44, 1.03, 0.072, 0.105], [0.5, 1.025, 0.068, 0.076], [0.515, 1.025, 0.06, 0.066]])),
          piece(new THREE.TorusGeometry(0.066, 0.009, 8, 32).rotateY(Math.PI / 2).translate(0.515, 1.025, 0), chrome), piece(new THREE.SphereGeometry(0.063, 24, 10, 0, Math.PI * 2, 0, Math.PI / 2).rotateZ(-Math.PI / 2).scale(0.4, 1, 1).translate(0.514, 1.025, 0), lamp),
          piece(new THREE.CylinderGeometry(0.04, 0.043, 0.014, 24).rotateZ(0.5).translate(0.285, 1.085, 0), chrome), piece(new THREE.CylinderGeometry(0.034, 0.034, 0.003, 24).rotateZ(0.5).translate(0.281, 1.0925, 0), { color: '#f3efe2', shine: 0.7, glow: '#8f7a4a' }),
          ...[1, -1].flatMap((s) => [
            pipe([[0.34, 1.045, s * 0.12], [0.32, 1.055, s * 0.2], [0.29, 1.06, s * 0.33]], 0.014, chrome),
            tube([0.315, 1.056, s * 0.215], [0.288, 1.06, s * 0.345], 0.02, { color: '#1c1d1f', coat: false, shine: 0.05 }), piece(new THREE.SphereGeometry(0.022, 12, 8).translate(0.287, 1.06, s * 0.348), chrome),
            pipe([[0.345, 1.04, s * 0.17], [0.375, 1.035, s * 0.21], [0.355, 1.03, s * 0.33]], 0.006, chrome),
            pipe([[0.33, 1.06, s * 0.17], [0.345, 1.16, s * 0.2], [0.32, 1.24, s * 0.235]], 0.0055, chrome),
            piece(new THREE.SphereGeometry(0.055, 22, 14).scale(0.4, 1, 1).translate(0.325, 1.27, s * 0.245), chrome), piece(new THREE.CircleGeometry(0.048, 22).rotateY(-Math.PI / 2).translate(0.302, 1.27, s * 0.245), { color: '#a9c4d6', shine: 1 }),
          ]),
        ],
      },
      wheels: [{ parts: disc(front), at: [front, 0.22], front: true }, { parts: disc(back), at: [back, 0.22], front: false }],
    };
  }
  const sport = kind === 'sport';
  const [front, back, r] = sport ? [0.74, -0.68, 0.31] : [0.95, -0.72, 0.325];
  const bars: THREE.BufferGeometry[] = [];
  const parts = [
    // Engine, frame and pipes.
    piece(box(0.42, 0.3, 0.3, 0.05, 0.42), { color: '#3b3e42', shine: 0.75 }),
    ...[0.12, -0.06].flatMap((x) => [0, 1, 2, 3].map((k) => piece(new THREE.CylinderGeometry(0.085, 0.085, 0.018, 14).rotateZ(x > 0 ? -0.35 : 0.35).translate(x + (x > 0 ? 1 : -1) * k * 0.014, 0.56 + k * 0.035, 0), { color: '#8b8f93', shine: 0.85 }))),
    ...[-1, 1].map((s) => tube([back, r, s * 0.1], [-0.2, 0.42, s * 0.12], 0.024, black)),
    // Somewhere to put your feet.
    ...[-1, 1].map((s) => (sport ? tube([-0.29, 0.34, s * 0.12], [-0.29, 0.34, s * 0.27], 0.012, black) : piece(new THREE.CapsuleGeometry(0.035, 0.2, 4, 12).rotateZ(Math.PI / 2).scale(1, 0.4, 1.3).translate(0.34, 0.285, s * 0.24), black))),
    ...(sport ? [] : [piece(lump(0.05, 0.07, 0.12, back - 0.37, 0.52), { color: '#a01712', shine: 0.9, glow: '#ff2413' }), box2(0.006, 0.1, 0.17, back - 0.39, 0.42, 0, { color: '#f2f3f1', shine: 0.3 })]),
  ];
  bars.push(
    ...[-1, 1].map((s) => tube([front, r, s * 0.09], [sport ? 0.48 : 0.42, sport ? 0.88 : 0.92, s * 0.08], 0.026, chrome)),
    ...[-1, 1].flatMap((s) => (sport ? [tube([0.44, 0.92, s * 0.1], [0.36, 0.92, s * 0.31], 0.017, black)] : [tube([0.4, 0.95, s * 0.05], [0.24, 1.13, s * 0.3], 0.015, chrome), tube([0.24, 1.13, s * 0.3], [0.1, 1.11, s * 0.42], 0.018, black)])),
  );
  const vinyl = { color: '#1b1a1a', coat: false, shine: 0.25 };
  if (sport) {
    parts.push(
      // Fairing: a pointed nose, flanks that open round the engine, and a belly pan.
      smooth(shell([[0.96, 0.83, 0.012, 0.02], [0.93, 0.84, 0.05, 0.075, 2.2], [0.84, 0.87, 0.1, 0.14, 2.4], [0.7, 0.9, 0.12, 0.175, 2.6], [0.56, 0.88, 0.12, 0.185, 2.8], [0.44, 0.86, 0.1, 0.15, 3]])),
      ...[1, -1].flatMap((s) => [
        smooth(shell([[0.78, 0.8, 0.05, 0.012], [0.68, 0.72, 0.15, 0.028], [0.5, 0.64, 0.23, 0.03], [0.3, 0.55, 0.26, 0.028], [0.12, 0.45, 0.2, 0.022], [-0.04, 0.36, 0.1, 0.012]]).translate(0, 0, s * 0.165)),
        // Vents, a flash of white and the headlamps.
        ...[0, 1, 2].map((i) => piece(new THREE.CapsuleGeometry(0.011, 0.13, 3, 8).rotateZ(0.9).translate(0.42 - i * 0.06, 0.6 - i * 0.02, s * 0.193), { color: '#121314' })),
        piece(new THREE.CapsuleGeometry(0.012, 0.3, 3, 8).scale(1, 1, 0.4).rotateZ(-1.05).translate(0.4, 0.75, s * 0.188), { color: '#f2f2ee', shine: 0.8 }),
        piece(new THREE.SphereGeometry(0.05, 20, 10).scale(1.5, 0.42, 0.7).rotateZ(-0.32).rotateY(-s * 0.55).translate(0.875, 0.868, s * 0.09), lamp),
        tube([0.62, 0.98, s * 0.14], [0.56, 1.06, s * 0.27], 0.008, black), piece(lump(0.05, 0.075, 0.13, 0.55, 1.08, s * 0.31), { ...black, shine: 0.8 }),
        // The swingarm and rear sets.
        tube([-0.18, 0.44, s * 0.1], [back, r, s * 0.115], 0.03, { color: '#9a9fa4', coat: false, shine: 0.85 }),
      ]),
      smooth(shell([[0.44, 0.3, 0.03, 0.06], [0.3, 0.25, 0.06, 0.12, 3], [0.05, 0.225, 0.055, 0.12, 3], [-0.14, 0.23, 0.03, 0.08]])),
      // The screen, dash, tank, seats and tail.
      piece(shell([[0.8, 0.965, 0.008, 0.04], [0.7, 1.01, 0.03, 0.1], [0.58, 1.07, 0.04, 0.12], [0.5, 1.12, 0.018, 0.105], [0.48, 1.125, 0.006, 0.09]]), { color: '#1a2228', shine: 1 }), box2(0.03, 0.06, 0.13, 0.5, 0.99, 0, { color: '#0c2a33', shine: 1, glow: '#6fe3ff' }),
      smooth(shell([[0.42, 0.88, 0.05, 0.09], [0.36, 0.89, 0.1, 0.15, 2.6], [0.2, 0.9, 0.115, 0.16, 2.6], [0.04, 0.86, 0.09, 0.12, 2.6], [-0.08, 0.81, 0.045, 0.07]])), piece(new THREE.CylinderGeometry(0.035, 0.035, 0.012, 24).translate(0.2, 1.013, 0), chrome),
      piece(shell([[-0.04, 0.81, 0.02, 0.06], [-0.14, 0.81, 0.04, 0.1, 3], [-0.34, 0.83, 0.04, 0.13, 3], [-0.44, 0.86, 0.03, 0.12, 3]]), vinyl),
      smooth(shell([[-0.38, 0.8, 0.05, 0.12, 3], [-0.5, 0.86, 0.075, 0.12, 2.8], [-0.68, 0.93, 0.06, 0.1, 2.6], [-0.86, 0.985, 0.035, 0.06], [-0.96, 1.01, 0.01, 0.02]])), piece(shell([[-0.46, 0.945, 0.012, 0.06], [-0.55, 0.965, 0.022, 0.09, 3], [-0.7, 0.99, 0.02, 0.075, 3], [-0.78, 1.005, 0.008, 0.04]]), vinyl),
      piece(new THREE.CapsuleGeometry(0.014, 0.07, 4, 10).rotateX(Math.PI / 2).translate(-0.925, 0.985, 0), { color: '#a01712', shine: 0.9, glow: '#ff2413' }), tube([-0.82, 0.9, 0], [-0.95, 0.72, 0], 0.012, black), box2(0.006, 0.12, 0.16, -0.95, 0.7, 0, { color: '#f2f3f1', shine: 0.3 }),
      // One short, fat silencer.
      pipe([[0.3, 0.42, 0.06], [0.2, 0.2, 0.1], [-0.2, 0.2, 0.15], [-0.42, 0.3, 0.19]], 0.026, { ...chrome, shine: 0.8 }), piece(new THREE.CapsuleGeometry(0.056, 0.26, 6, 20).scale(1, 1, 0.8).rotateZ(-Math.PI / 2 + 0.36).translate(-0.58, 0.38, 0.215), { color: '#3a3e42', shine: 0.85 }),
    );
    bars.push(guard(front, r, r + 0.015, 0.066, 0.75, 2.5));
  } else {
    parts.push(
      // Teardrop tank with a chrome console, a sprung saddle and a pillion pad.
      smooth(shell([[0.44, 0.86, 0.03, 0.05], [0.38, 0.85, 0.09, 0.11], [0.24, 0.835, 0.12, 0.155], [0.06, 0.8, 0.1, 0.145], [-0.12, 0.755, 0.06, 0.09], [-0.22, 0.73, 0.02, 0.04]])), piece(new THREE.CylinderGeometry(0.05, 0.055, 0.018, 28).rotateZ(0.12).translate(0.24, 0.957, 0), chrome), piece(new THREE.CylinderGeometry(0.043, 0.043, 0.003, 28).rotateZ(0.12).translate(0.239, 0.968, 0), { color: '#101214', shine: 0.9, glow: '#7d6a3c' }),
      ...[1, -1].map((s) => piece(new THREE.CapsuleGeometry(0.0075, 0.3, 3, 8).rotateZ(Math.PI / 2 + 0.1).translate(0.18, 0.835, s * 0.152), { color: '#e8cf8a', shine: 0.9 })),
      piece(shell([[-0.06, 0.7, 0.03, 0.05], [-0.12, 0.71, 0.055, 0.1, 3], [-0.3, 0.7, 0.055, 0.17, 3], [-0.44, 0.735, 0.06, 0.18, 3], [-0.52, 0.76, 0.035, 0.14]]), vinyl), piece(shell([[-0.5, 0.72, 0.02, 0.08], [-0.56, 0.74, 0.045, 0.115, 3], [-0.76, 0.745, 0.04, 0.11, 3], [-0.86, 0.73, 0.02, 0.07]]), vinyl),
      ...Array.from({ length: 9 }, (_, i) => piece(new THREE.SphereGeometry(0.007, 8, 6).translate(-0.46 + Math.cos((i / 8) * Math.PI + Math.PI / 2) * 0.05, 0.735, Math.sin((i / 8) * Math.PI - Math.PI / 2) * 0.178), chrome)),
      // Deep mudguard behind, two pipes, a chain case and saddlebags.
      guard(back, r, r + 0.045, 0.105, 0.35, 2.9),
      ...[0, 1].map((i) => pipe([[0.16 - i * 0.24, 0.6, 0.1], [0.22 - i * 0.2, 0.46, 0.19], [0.1 - i * 0.1, 0.3 + i * 0.07, 0.215], [-0.5, 0.27 + i * 0.09, 0.22]], 0.027, chrome)), ...[0, 1].map((i) => piece(new THREE.CapsuleGeometry(0.043, 0.48, 6, 18).rotateZ(Math.PI / 2).translate(-0.86, 0.27 + i * 0.09, 0.22), chrome)),
      smooth(shell([[-0.96, 0.52, 0.09, 0.05, 4], [-0.93, 0.52, 0.12, 0.065, 5], [-0.62, 0.52, 0.12, 0.065, 5], [-0.58, 0.52, 0.09, 0.05, 4]]).translate(0, 0, -0.2), { ...vinyl, shine: 0.4 }), ...[-0.86, -0.7].map((x) => piece(box(0.025, 0.2, 0.012, x, 0.52, -0.267), { color: '#3a2418', shine: 0.3 })),
      // The engine's round cases and air cleaner.
      ...[1, -1].map((s) => piece(new THREE.CylinderGeometry(0.125, 0.135, 0.05, 32).rotateX((s * Math.PI) / 2).translate(0.02, 0.4, s * 0.165), chrome)), piece(new THREE.CylinderGeometry(0.075, 0.08, 0.05, 28).rotateX(Math.PI / 2).translate(0.03, 0.61, 0.15), chrome), piece(new THREE.CapsuleGeometry(0.06, 0.14, 6, 16).rotateZ(Math.PI / 2).translate(-0.2, 0.4, 0.12), { color: '#7d8286', shine: 0.85 }),
      tube([0.34, 0.8, 0.0], [0.24, 0.24, 0], 0.024, black), ...[1, -1].map((s) => tube([0.24, 0.24, s * 0.1], [-0.26, 0.26, s * 0.1], 0.02, black)),
    );
    bars.push(
      guard(front, r, r + 0.035, 0.075, 0.45, 2.75), piece(shell([[0.44, 0.93, 0.03, 0.03], [0.48, 0.93, 0.07, 0.07], [0.56, 0.925, 0.092, 0.092], [0.6, 0.922, 0.095, 0.095], [0.605, 0.922, 0.086, 0.086]]), chrome), piece(new THREE.SphereGeometry(0.086, 26, 10, 0, Math.PI * 2, 0, Math.PI / 2).rotateZ(-Math.PI / 2).scale(0.3, 1, 1).translate(0.603, 0.922, 0), lamp),
      ...[1, -1].flatMap((s) => [piece(lump(0.05, 0.05, 0.05, 0.5, 0.86, s * 0.16), { color: '#e08a1e', shine: 0.9, glow: '#5a2c06' }), tube([0.22, 1.13, s * 0.3], [0.2, 1.24, s * 0.37], 0.006, chrome), piece(new THREE.SphereGeometry(0.05, 20, 12).scale(0.35, 0.8, 1.2).translate(0.2, 1.26, s * 0.38), chrome), piece(new THREE.CapsuleGeometry(0.034, 0.34, 4, 14).rotateZ(0.6).translate(0.56, 0.72, s * 0.08), black)]),
    );
  }
  const round = (x: number) => [...wheel(x, r, x > 0 ? (sport ? 0.055 : 0.05) : 0.07, sport ? 5 : 18, x > 0 ? 0.06 : 0.095), piece(new THREE.CylinderGeometry(0.1, 0.1, 0.015, 20).rotateX(Math.PI / 2).translate(x, r, 0.07), chrome)];
  return { frame: parts, steer: { parts: bars, at: [sport ? 0.48 : 0.42, 0.9], rake: sport ? 0.42 : 0.6 }, wheels: [{ parts: round(front), at: [front, r], front: true }, { parts: round(back), at: [back, r], front: false }] };
}
