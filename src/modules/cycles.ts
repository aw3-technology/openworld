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

export function kickScooter(): THREE.BufferGeometry {
  return merge([
    ...wheel(0.5, 0.115, 0.022, 5, 0.026), ...wheel(-0.42, 0.115, 0.022, 5, 0.026),
    piece(box(0.72, 0.06, 0.15, 0.0, 0.14), { color: DARK, shine: 0.4 }), piece(box(0.68, 0.006, 0.135, 0.0, 0.173), { color: '#2f3236' }),
    tube([0.36, 0.15], [0.48, 0.26], 0.03), tube([0.5, 0.115, 0], [0.43, 0.42], 0.026), tube([0.43, 0.42], [0.34, 1.08], 0.021),
    tube([0.34, 1.08, -0.24], [0.34, 1.08, 0.24], 0.014, { color: DARK, coat: false }),
    ...[-1, 1].map((s) => tube([0.34, 1.08, s * 0.14], [0.34, 1.08, s * 0.25], 0.019, { color: '#2a2c2f', coat: false, shine: 0 })),
    piece(lump(0.05, 0.06, 0.06, 0.4, 0.98), { color: '#f3f3ee', glow: '#fff1d2', shine: 1 }), piece(box(0.02, 0.03, 0.06, -0.5, 0.24), { color: '#8a1713', glow: '#ff2413' }),
  ]);
}

export function bicycle(kind: 'city' | 'road' | 'cargo' | 'mountain'): THREE.BufferGeometry {
  const r = kind === 'cargo' ? 0.3 : 0.345;
  const tyre = { city: 0.02, road: 0.013, cargo: 0.026, mountain: 0.03 }[kind];
  const [front, back] = [kind === 'cargo' ? 1.18 : 0.56, -0.5];
  const [head, crank, saddle]: P[] = [[0.36, 0.86], [-0.06, 0.3], [-0.2, 0.9]];
  const joint: P = [-0.165, 0.78];
  const parts = [...wheel(front, r, tyre, 14), ...wheel(back, r, tyre, 14)];
  const step = kind === 'city';
  parts.push(
    tube(crank, step ? [0.4, 0.66] : [0.39, 0.72], step ? 0.028 : 0.022), tube(crank, saddle, 0.018),
    ...[-1, 1].flatMap((s) => [tube([back, r, s * 0.055], [-0.07, 0.3, s * 0.03], 0.011), tube([back, r, s * 0.055], [joint[0], joint[1], s * 0.02], 0.01)]),
    tube([0.4, 0.68], head, 0.024),
  );
  if (!step) parts.push(tube(joint, [0.37, 0.82], 0.02));
  if (kind === 'cargo') {
    parts.push(tube([0.38, 0.72], [0.52, 0.24], 0.025), tube([0.52, 0.24], [0.95, 0.24], 0.03), tube([0.95, 0.24], [1.06, 0.62], 0.024),
      ...[-1, 1].map((s) => tube([front, r, s * 0.06], [1.08, 0.66, s * 0.04], 0.014)),
      piece(box(0.6, 0.38, 0.52, 0.72, 0.5), { color: '#b5855a', shine: 0.25 }), piece(box(0.55, 0.02, 0.47, 0.72, 0.695), { color: '#6d4c30' }));
  } else parts.push(...[-1, 1].map((s) => tube([front, r, s * 0.055], [0.415, 0.7, s * 0.035], kind === 'mountain' ? 0.02 : 0.013, kind === 'mountain' ? { color: DARK, coat: false } : {})));
  const plain = { color: '#26282b', coat: false, shine: 0.3 };
  if (kind === 'road') parts.push(tube(head, [0.45, 0.93], 0.014, plain), ...[-1, 1].flatMap((s) => [tube([0.45, 0.93, 0], [0.45, 0.93, s * 0.2], 0.013, plain), tube([0.45, 0.93, s * 0.2], [0.54, 0.9, s * 0.21], 0.014, plain), tube([0.54, 0.9, s * 0.21], [0.47, 0.8, s * 0.21], 0.014, plain)]));
  else parts.push(tube(head, [0.33, 1.02], 0.014, plain), tube([0.33, 1.02, -0.3], [0.33, 1.02, 0.3], 0.012, plain), ...[-1, 1].map((s) => tube([0.32, 1.02, s * 0.2], [0.3, 1.02, s * 0.32], 0.017, plain)));
  parts.push(
    piece(lump(0.27, 0.06, 0.15, saddle[0] - 0.01, 0.92), { color: '#1e1f21', shine: 0.35 }),
    piece(new THREE.TorusGeometry(0.085, 0.009, 6, 24).translate(crank[0], crank[1], 0.05), { color: STEEL, shine: 0.9 }),
    tube([crank[0] - 0.14, 0.23, -0.07], [crank[0] + 0.14, 0.37, 0.07], 0.01, { color: STEEL, coat: false }),
    ...[[-0.14, 0.23, -0.12], [0.14, 0.37, 0.12]].map(([x, y, z]) => piece(box(0.09, 0.02, 0.09, crank[0] + x, y, z), { color: DARK })),
    piece(box(0.02, 0.035, 0.035, back - 0.05, r * 2 + 0.05), { color: '#8a1713', glow: '#ff2413' }),
  );
  if (step) parts.push(
    ...[front, back].map((x) => piece(new THREE.TorusGeometry(r + 0.025, 0.02, 5, 22, Math.PI * 0.8).rotateZ(Math.PI * 0.12).scale(1, 1, 1.7).translate(x, r, 0), { color: '#ffffff', coat: true, shine: 0.7 })),
    piece(box(0.3, 0.2, 0.34, 0.6, 0.9), { color: '#6f5236' }), piece(box(0.27, 0.16, 0.31, 0.6, 0.93), { color: '#3c2c1d' }),
    piece(lump(0.06, 0.07, 0.07, 0.5, 0.76), { color: '#f3f3ee', glow: '#fff1d2', shine: 1 }));
  return merge(parts);
}

export function motorcycle(kind: 'scooter' | 'cruiser' | 'sport'): THREE.BufferGeometry {
  const chrome = { color: '#c9cdd0', coat: false, shine: 0.97 };
  const black = { color: '#1a1b1d', coat: false, shine: 0.45 };
  const paintwork = { color: '#ffffff', coat: true, shine: 0.92 };
  const lamp = { color: '#f6f4ec', glow: '#fff1d2', shine: 1 };
  if (kind === 'scooter') {
    // A step-through, the way Italian ones look.
    return merge([
      ...wheel(0.62, 0.225, 0.052, 5, 0.06), ...wheel(-0.6, 0.225, 0.052, 5, 0.06),
      piece(lump(0.95, 0.52, 0.44, -0.48, 0.52), paintwork), piece(box(0.55, 0.07, 0.36, 0.1, 0.27), paintwork), piece(lump(0.1, 0.78, 0.46, 0.42, 0.62), paintwork),
      piece(lump(0.4, 0.17, 0.2, 0.62, 0.45), paintwork), piece(lump(0.75, 0.13, 0.29, -0.4, 0.81), { color: '#5a3a26', shine: 0.4 }),
      tube([0.6, 0.23], [0.36, 1.0], 0.035, chrome), piece(lump(0.24, 0.18, 0.28, 0.4, 1.02), paintwork), piece(lump(0.05, 0.13, 0.13, 0.52, 1.03), lamp),
      tube([0.33, 1.06, -0.33], [0.33, 1.06, 0.33], 0.016, black), ...[-1, 1].map((s) => tube([0.36, 1.08, s * 0.24], [0.33, 1.27, s * 0.3], 0.006, chrome)),
      ...[-1, 1].map((s) => piece(lump(0.03, 0.09, 0.09, 0.33, 1.29, s * 0.3), chrome)), piece(box(0.04, 0.07, 0.12, -0.95, 0.58), { color: '#8a1713', glow: '#ff2413' }),
    ]);
  }
  const sport = kind === 'sport';
  const [front, back, r] = sport ? [0.74, -0.68, 0.31] : [0.95, -0.72, 0.325];
  const parts = [
    ...wheel(front, r, sport ? 0.055 : 0.05, sport ? 5 : 18, 0.06), ...wheel(back, r, 0.07, sport ? 5 : 18, 0.095),
    // Engine, frame and pipes.
    piece(box(0.42, 0.3, 0.3, 0.05, 0.42), { color: '#3b3e42', shine: 0.75 }),
    ...[0.12, -0.06].flatMap((x) => [0, 1, 2, 3].map((k) => piece(new THREE.CylinderGeometry(0.085, 0.085, 0.018, 14).rotateZ(x > 0 ? -0.35 : 0.35).translate(x + (x > 0 ? 1 : -1) * k * 0.014, 0.56 + k * 0.035, 0), { color: '#8b8f93', shine: 0.85 }))),
    ...[-1, 1].map((s) => tube([front, r, s * 0.09], [sport ? 0.48 : 0.42, sport ? 0.88 : 0.92, s * 0.08], 0.026, chrome)),
    ...[-1, 1].map((s) => tube([back, r, s * 0.1], [-0.2, 0.42, s * 0.12], 0.024, black)),
    tube([0.18, 0.42, 0.18], [0.1, 0.26, 0.2], 0.032, chrome), tube([0.1, 0.26, 0.2], [-0.85, sport ? 0.5 : 0.3, 0.2], 0.042, chrome),
    piece(new THREE.CylinderGeometry(0.1, 0.1, 0.015, 20).rotateX(Math.PI / 2).translate(front, r, 0.07), chrome),
    piece(box(0.04, 0.05, 0.14, back - (sport ? 0.16 : 0.34), sport ? 0.86 : 0.68), { color: '#8a1713', glow: '#ff2413' }),
  ];
  if (sport) parts.push(
    piece(lump(0.62, 0.3, 0.33, 0.16, 0.82), paintwork), piece(lump(0.62, 0.52, 0.36, 0.34, 0.6), paintwork), piece(lump(0.46, 0.34, 0.32, 0.58, 0.88), paintwork),
    piece(lump(0.3, 0.24, 0.24, 0.62, 1.03), { color: '#20262b', shine: 1 }), piece(lump(0.62, 0.1, 0.25, -0.3, 0.82), { color: '#17181a', shine: 0.3 }), piece(lump(0.5, 0.15, 0.2, -0.62, 0.88), paintwork),
    ...[-1, 1].flatMap((s) => [tube([0.44, 0.92, s * 0.1], [0.36, 0.92, s * 0.31], 0.017, black), piece(lump(0.05, 0.05, 0.12, 0.8, 0.86, s * 0.08), lamp)]),
  );
  else parts.push(
    piece(lump(0.6, 0.27, 0.32, 0.2, 0.79), paintwork), piece(lump(0.46, 0.14, 0.36, -0.28, 0.7), { color: '#2a1d16', shine: 0.45 }), piece(lump(0.4, 0.1, 0.26, -0.62, 0.76), { color: '#2a1d16', shine: 0.45 }),
    ...[front, back].map((x) => piece(new THREE.TorusGeometry(r + 0.03, 0.055, 7, 22, Math.PI * 0.72).rotateZ(Math.PI * (x > 0 ? 0.02 : 0.24)).scale(1, 1, 1.5).translate(x, r, 0), paintwork)),
    piece(new THREE.CylinderGeometry(0.1, 0.08, 0.13, 18).rotateZ(-Math.PI / 2).translate(0.53, 0.92, 0), chrome), piece(new THREE.CircleGeometry(0.088, 18).rotateY(Math.PI / 2).translate(0.597, 0.92, 0), lamp),
    ...[-1, 1].flatMap((s) => [tube([0.4, 0.95, s * 0.05], [0.24, 1.13, s * 0.3], 0.015, chrome), tube([0.24, 1.13, s * 0.3], [0.1, 1.11, s * 0.42], 0.018, black)]),
  );
  return merge(parts);
}
