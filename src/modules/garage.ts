import * as THREE from 'three';
import { merge, moverMaterial } from '../scene/shapes.ts';
import { airliner, blimp, blimpSpin, helicopter, helicopterSpin, jet, jetski, jetWheels, kayak, privateJet, privateJetWheels, quadcopter, quadcopterSpin, sailboat, seaplane, seaplaneSpin, speedboat, yacht, type Spinner } from './craft.ts';
import { bicycle, bikeMachine, kickMachine, kickScooter, type Machine, motorcycle, motorMachine, skateboard } from './cycles.ts';
import type { Pose } from './rider.ts';
import { carGeometry, type CarKind, carMachine, CARS, carSize } from './cars.ts';
import { fireEngine, fireMachine } from './coaches.ts';

/**
 * Everything you can ride or drive. To add one, give it a shape and say how it
 * handles. Nothing else in the project needs to change.
 */
export interface Model {
  id: string;
  name: string;
  /** Boards and bikes count as riding, motorcycles and cars as driving. */
  group: 'board' | 'bike' | 'motorcycle' | 'car' | 'service' | 'boat' | 'air';
  shape: () => THREE.BufferGeometry;
  color: string;
  /** Metres per second: an easy pace, then flat out with Shift held. The second is what the real thing can do. */
  top: [number, number];
  /** Metres per second, gained each second from a standstill. */
  pull: number;
  /** Between the axles, in metres. Shorter turns tighter. */
  wheelbase: number;
  /** Half its length and half its width. */
  size: [number, number];
  /** The same shape in the parts that turn: wheels, bars and pedals. */
  machine?: () => Machine;
  /** Where the rider's hips, hands and feet go. Nobody shows without it. */
  rider: Pose | null;
  light?: boolean;
  /** Rotors and propellers. */
  spin?: () => Spinner[];
  /** How it flies: metres per second up and down, and the slowest it stays in the air. */
  flight?: {
    climb: number;
    slowest: number;
    /** How hard it can turn, in metres per second squared. */
    pull?: number;
    /** How steeply it banks, in radians. */
    bank?: number;
    /** How high above the ground it starts, and the highest it goes. */
    start?: number;
    ceiling?: number;
  };
  /** Where the engines' flames come out. */
  burners?: [number, number, number][];
  /** Wheels that fold away in the air. */
  wheels?: () => THREE.BufferGeometry;
}

const car = (kind: CarKind): Model => {
  const { name, color, top, pull, axles } = CARS[kind];
  const [long, wide] = carSize(kind);
  return {
    id: kind, name, color, pull, top: [top[0], top[1]], wheelbase: axles[0] - axles[1], size: [long, wide],
    group: 'service' in CARS[kind] ? 'service' : 'car', shape: () => carGeometry(kind), machine: () => carMachine(kind),
    // With the roof down, everyone can see who's driving.
    rider: kind === 'roadster' ? { hips: [-0.24, 0.72], lean: -0.16, grip: [0.2, 0.96, 0.13], foot: [0.46, 0.5, 0.1], side: -0.37 } : null,
    ...((kind === 'police' || kind === 'ambulance') && { light: true }),
  };
};

export const GARAGE: Model[] = [
  { id: 'skateboard', name: 'Skateboard', group: 'board', shape: skateboard, color: '#e2574c', top: [6, 11], pull: 3, wheelbase: 0.75, size: [0.4, 0.2], rider: { hips: [0, 0.95], lean: 0.16, yaw: 1.2, foot: [-0.2, 0.195, 0], left: [0.21, 0.195, 0], kicks: true } },
  { id: 'kick', name: 'Electric scooter', group: 'board', shape: kickScooter, color: '#59c36a', top: [7, 11], pull: 3.2, wheelbase: 0.92, size: [0.5, 0.25], machine: kickMachine, rider: { hips: [-0.05, 1.07], lean: 0.07, grip: [0.302, 1.12, 0.2], foot: [-0.2, 0.253, 0.035], left: [0.1, 0.253, -0.035], kicks: true, helmet: 'cycle' } },
  { id: 'city', name: 'City bike', group: 'bike', shape: () => bicycle('city'), color: '#2f8f83', top: [7, 12], pull: 2.6, wheelbase: 1.06, size: [0.85, 0.3], machine: () => bikeMachine('city'), rider: { hips: [-0.2, 1.01], lean: 0.33, grip: [0.31, 1.02, 0.26], foot: [0, 0.3, 0.1], crank: [-0.06, 0.3, 0.17] } },
  { id: 'road', name: 'Road bike', group: 'bike', shape: () => bicycle('road'), color: '#d8432f', top: [11, 19], pull: 3.2, wheelbase: 1.06, size: [0.85, 0.25], machine: () => bikeMachine('road'), rider: { hips: [-0.2, 1.01], lean: 0.82, grip: [0.52, 0.9, 0.21], foot: [0, 0.3, 0.1], crank: [-0.06, 0.3, 0.17], helmet: 'cycle' } },
  { id: 'mountain', name: 'Mountain bike', group: 'bike', shape: () => bicycle('mountain'), color: '#3d6ad6', top: [9, 15], pull: 3.4, wheelbase: 1.06, size: [0.85, 0.32], machine: () => bikeMachine('mountain'), rider: { hips: [-0.2, 1.01], lean: 0.44, grip: [0.31, 1.02, 0.26], foot: [0, 0.3, 0.1], crank: [-0.06, 0.3, 0.17], helmet: 'cycle' } },
  { id: 'cargo', name: 'Cargo bike', group: 'bike', shape: () => bicycle('cargo'), color: '#e0a52a', top: [6.5, 10], pull: 2, wheelbase: 1.68, size: [1.3, 0.32], machine: () => bikeMachine('cargo'), rider: { hips: [-0.2, 1.01], lean: 0.33, grip: [0.31, 1.02, 0.26], foot: [0, 0.3, 0.1], crank: [-0.06, 0.3, 0.17] } },
  { id: 'scooter', name: 'Scooter', group: 'motorcycle', shape: () => motorcycle('scooter'), color: '#8fc7c2', top: [18, 31], pull: 5, wheelbase: 1.22, size: [0.95, 0.34], machine: () => motorMachine('scooter'), rider: { hips: [-0.2, 0.93], lean: 0.1, grip: [0.302, 1.06, 0.28], foot: [0.17, 0.385, 0.11], helmet: 'open' } },
  { id: 'cruiser', name: 'Cruiser', group: 'motorcycle', shape: () => motorcycle('cruiser'), color: '#5a1420', top: [28, 50], pull: 8, wheelbase: 1.67, size: [1.2, 0.42], machine: () => motorMachine('cruiser'), rider: { hips: [-0.3, 0.87], lean: 0.02, grip: [0.15, 1.12, 0.38], foot: [0.32, 0.37, 0.23], helmet: 'open' } },
  { id: 'sport', name: 'Sport bike', group: 'motorcycle', shape: () => motorcycle('sport'), color: '#d3252b', top: [42, 84], pull: 12, wheelbase: 1.42, size: [1.05, 0.36], machine: () => motorMachine('sport'), rider: { hips: [-0.3, 0.96], lean: 0.68, grip: [0.38, 0.92, 0.26], foot: [-0.3, 0.42, 0.2], helmet: 'full' } },
  ...(Object.keys(CARS) as CarKind[]).map(car),
  { id: 'fire', name: 'Fire engine', group: 'service', shape: fireEngine, machine: fireMachine, color: '#b3181c', top: [20, 33], pull: 5, wheelbase: 5.8, size: [4.6, 1.25], rider: null, light: true },
  { id: 'sailboat', name: 'Sailboat', group: 'boat', shape: sailboat, color: '#1d3a5f', top: [6, 10], pull: 1, wheelbase: 6, size: [5, 1.6], rider: { hips: [-4, 1.79], lean: 0.06, grip: [-3.66, 1.86, 0.14], foot: [-3.98, 0.995, 0.12] } },
  { id: 'speedboat', name: 'Speedboat', group: 'boat', shape: speedboat, color: '#c4302b', top: [22, 36], pull: 5, wheelbase: 4, size: [3.4, 1.1], rider: { hips: [-0.65, 1.28], lean: 0, side: 0.455, grip: [-0.24, 1.5, 0.16], foot: [-0.12, 0.86, 0.11] } },
  { id: 'yacht', name: 'Yacht', group: 'boat', shape: yacht, color: '#f2f4f5', top: [12, 20], pull: 1.6, wheelbase: 16, size: [13, 3.1], rider: null },
  { id: 'jetski', name: 'Jet ski', group: 'boat', shape: jetski, color: '#27a3c9', top: [20, 31], pull: 7, wheelbase: 2, size: [1.5, 0.55], rider: { hips: [-0.35, 0.95], lean: 0.24, grip: [0.13, 1.12, 0.3], foot: [-0.32, 0.42, 0.25] } },
  { id: 'kayak', name: 'Kayak', group: 'boat', shape: kayak, color: '#f08a24', top: [2.4, 3.6], pull: 1.2, wheelbase: 1.6, size: [2.3, 0.33], rider: { hips: [-0.3, 0.18], lean: 0.2, grip: [0.28, 0.65, 0.3], foot: [0.42, 0.2, 0.09] } },
  { id: 'helicopter', name: 'Helicopter', group: 'air', shape: helicopter, spin: helicopterSpin, color: '#c5281c', top: [50, 82], pull: 9, wheelbase: 5, size: [5, 1.5], rider: null, flight: { climb: 12, slowest: 0, ceiling: 1500 } },
  { id: 'seaplane', name: 'Seaplane', group: 'air', shape: seaplane, spin: seaplaneSpin, color: '#e7b12c', top: [56, 82], pull: 8, wheelbase: 6, size: [4.5, 5.5], rider: null, flight: { climb: 10, slowest: 26, ceiling: 1500 } },
  { id: 'airliner', name: 'Airliner', group: 'air', shape: airliner, color: '#2456a6', top: [150, 262], pull: 14, wheelbase: 14, size: [19, 17], rider: null, flight: { climb: 20, slowest: 70, pull: 24, bank: 0.7, start: 420, ceiling: 2600 } },
  { id: 'private', name: 'Private jet', group: 'air', shape: privateJet, wheels: privateJetWheels, color: '#1d2f4d', top: [165, 266], pull: 20, wheelbase: 7, size: [9.4, 9], rider: null, flight: { climb: 40, slowest: 55, pull: 45, bank: 1, start: 420, ceiling: 2600 } },
  { id: 'jet', name: 'Fighter jet', group: 'air', shape: jet, wheels: jetWheels, burners: [[-7.85, 1.56, 1.02], [-7.85, 1.56, -1.02]], color: '#8b98a5', top: [260, 680], pull: 62, wheelbase: 7, size: [8.4, 5.4], rider: null, flight: { climb: 130, slowest: 70, pull: 95, bank: 1.3, start: 420, ceiling: 2600 } },
  { id: 'quadcopter', name: 'Quadcopter', group: 'air', shape: quadcopter, spin: quadcopterSpin, color: '#e9ebec', top: [16, 36], pull: 12, wheelbase: 0.5, size: [0.3, 0.3], rider: null, flight: { climb: 6, slowest: 0 } },
  { id: 'blimp', name: 'Blimp', group: 'air', shape: blimp, spin: blimpSpin, color: '#d9ecf7', top: [16, 33], pull: 1.6, wheelbase: 30, size: [28, 8], rider: null, flight: { climb: 4, slowest: 0 } },
];
/** The thing itself, with anything on it that spins. */
/** Phones paint a patch of light on the road. Anything faster has a real beam, which lights whatever is ahead. */
export const realBeam = typeof matchMedia === 'function' && !matchMedia('(pointer: coarse)').matches;
/** A soft patch of light on the road ahead. */
const pool = new THREE.ShaderMaterial({
  transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2,
  uniforms: { night: { value: 0 } },
  vertexShader: 'varying vec2 at; void main() { at = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
  fragmentShader: `varying vec2 at; uniform float night;
    void main() {
      float side = abs(at.y - 0.5) * 2.0 / (0.16 + at.x * 0.84);
      float light = smoothstep(1.0, 0.0, side) * smoothstep(0.02, 0.4, at.x) * smoothstep(1.0, 0.45, at.x);
      gl_FragColor = vec4(vec3(1.0, 0.93, 0.78) * light * night * 0.4, 1.0);
    }`,
});

/** The dark patch right underneath, which the sun's shadow is too coarse to draw. */
const under = new THREE.ShaderMaterial({
  transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2,
  vertexShader: pool.vertexShader,
  fragmentShader: 'varying vec2 at; void main() { vec2 d = abs(at - 0.5) * 2.0; gl_FragColor = vec4(0.0, 0.0, 0.0, 0.62 * pow(max(0.0, 1.0 - d.x * d.x * d.x), 1.2) * pow(max(0.0, 1.0 - d.y), 1.6)); }',
});

/** Puts a machine together so its wheels roll, its pedals turn and its bars steer. */
function assemble(m: Machine, material: THREE.Material) {
  const root = new THREE.Mesh(merge(m.frame), material);
  const add = (parts: THREE.BufferGeometry[], [x, y, z = 0]: [number, number, number?], to: THREE.Object3D, from: [number, number] = [0, 0]) => {
    const part = new THREE.Mesh(merge(parts).translate(-x, -y, -z), material);
    part.position.set(x - from[0], y - from[1], z);
    part.rotation.order = 'YXZ';
    part.castShadow = true;
    to.add(part);
    return part;
  };
  const bars = m.steer && add(m.steer.parts, m.steer.at, root);
  const wheels = m.wheels.map((w) => {
    const part = w.front && bars ? add(w.parts, w.at, bars, m.steer!.at) : add(w.parts, w.at, root);
    return { part, r: w.at[1], turns: w.front && !bars, up: part.position.y, corner: (w.front ? 0 : 2) + ((w.at[2] ?? 0) > 0 ? 1 : 0) };
  });
  const crank = m.crank && add(m.crank.parts, m.crank.at, root);
  const axis = m.steer && new THREE.Vector3(-Math.sin(m.steer.rake), Math.cos(m.steer.rake), 0);
  return {
    root,
    /** How far it has rolled, how far the bars are turned right, how far the pedals have gone round, and how far each wheel has moved up. */
    pose(rolled: number, steer: number, turn: number, travel?: number[]) {
      // Wheels follow the road while the body moves over them.
      if (travel) for (const w of wheels) w.part.position.y = w.up + Math.max(-0.1, Math.min(0.07, travel[w.corner]));
      for (const w of wheels) w.part.rotation.set(0, w.turns ? -steer : 0, -(rolled / w.r) % (Math.PI * 2));
      if (bars) bars.quaternion.setFromAxisAngle(axis!, -steer);
      if (crank) crank.rotation.z = -turn;
    },
  };
}

export function buildModel(model: Pick<Model, 'shape' | 'spin' | 'burners' | 'wheels' | 'machine'>, night: { value: number }, paint: { value: THREE.Vector4 }) {
  const material = moverMaterial(night, paint, { value: 0 });
  const moving = model.machine && assemble(model.machine(), material);
  const mesh = moving ? moving.root : new THREE.Mesh(model.shape(), material);
  /** What it casts on the road, which goes when it takes off. */
  const ground: THREE.Mesh[] = [];
  if (moving) {
    mesh.geometry.computeBoundingBox();
    const ends = mesh.geometry.boundingBox!;
    const wide = Math.max(0.75, ends.max.z < 0.7 ? 0.75 : ends.max.z * 2 + 0.7);
    const shade = new THREE.Mesh(new THREE.PlaneGeometry(ends.max.x - ends.min.x + 0.5, wide).rotateX(-Math.PI / 2).translate((ends.max.x + ends.min.x) / 2, 0.02, 0), under);
    mesh.add(shade);
    ground.push(shade);
    const light = !realBeam && new THREE.Mesh(new THREE.PlaneGeometry(9, 4.6).rotateX(-Math.PI / 2).scale(wide > 1.2 ? 1.7 : 1, 1, wide > 1.2 ? 1.8 : 1).translate(ends.max.x + (wide > 1.2 ? 7.4 : 4.3), 0.045, 0), pool);
    if (light) {
      light.onBeforeRender = () => void (pool.uniforms.night.value = night.value);
      mesh.add(light);
      ground.push(light);
    }
  }
  mesh.castShadow = true;
  const spinners = (model.spin?.() ?? []).map((s) => {
    const m = new THREE.Mesh(s.shape, mesh.material);
    m.position.set(...s.at);
    m.castShadow = true;
    mesh.add(m);
    return { m, s };
  });
  const wheels = model.wheels && new THREE.Mesh(model.wheels(), mesh.material);
  if (wheels) mesh.add(wheels);
  // A pale core inside a wider orange flame, each a cone pointing back.
  const flames = (model.burners ?? []).flatMap((at) =>
    ([[0.36, 1, '#ff6a1c', 0.55], [0.2, 0.6, '#bcd4ff', 0.9]] as const).map(([wide, long, color, opacity]) => {
      const look = new THREE.MeshBasicMaterial({ color, opacity, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false });
      const m = new THREE.Mesh(new THREE.ConeGeometry(wide, 1, 18, 1, true).translate(0, 0.5, 0).rotateZ(Math.PI / 2), look);
      m.position.set(...at);
      mesh.add(m);
      return { m, long };
    }),
  );
  return {
    mesh,
    paint,
    pose: moving?.pose,
    set grounded(on: boolean) {
      for (const g of ground) g.visible = on;
    },
    /** Flames as long as `power`, in metres, and wheels down near the ground. */
    fly(power: number, low: boolean) {
      if (wheels) wheels.visible = low;
      for (const { m, long } of flames) {
        m.visible = power > 0.05;
        m.scale.x = Math.max(0.01, power * long * (0.92 + Math.random() * 0.16));
      }
    },
    turn(seconds: number) {
      for (const { m, s } of spinners) m.rotation[s.axis] = (seconds * s.rate * Math.PI * 2) % (Math.PI * 2);
    },
  };
}
export const modelOf = (id: string): Model => GARAGE.find((m) => m.id === id) ?? GARAGE.find((m) => m.id === 'city')!;
/** What a mission calls the way you're travelling. */
export const wayOf = (m: Model): 'bike' | 'drive' | 'sail' | 'fly' => (m.group === 'boat' ? 'sail' : m.group === 'air' ? 'fly' : m.group === 'board' || m.group === 'bike' ? 'bike' : 'drive');
