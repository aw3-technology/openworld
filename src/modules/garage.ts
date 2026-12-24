import * as THREE from 'three';
import { moverMaterial } from '../scene/shapes.ts';
import { airliner, blimp, blimpSpin, helicopter, helicopterSpin, jet, jetski, jetWheels, kayak, privateJet, privateJetWheels, quadcopter, quadcopterSpin, sailboat, seaplane, seaplaneSpin, speedboat, yacht, type Spinner } from './craft.ts';
import { bicycle, kickScooter, motorcycle, skateboard } from './cycles.ts';
import { carGeometry, fireEngine, type CarKind } from './vehicles.ts';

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
  /** Metres per second, then with Shift held. */
  top: [number, number];
  /** Metres per second, gained each second from a standstill. */
  pull: number;
  /** Between the axles, in metres. Shorter turns tighter. */
  wheelbase: number;
  /** Half its length and half its width. */
  size: [number, number];
  /** How the rider sits: 0 stands, 1 sits. Then how far up, how far back, and how far they lean in. */
  rider: { sit: number; up: number; back: number; lean: number; sideways?: boolean } | null;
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

const car = (kind: CarKind, name: string, color: string, top: [number, number], pull: number, size: [number, number] = [2.35, 0.95]): Model => ({
  id: kind, name, group: 'car', shape: () => carGeometry(kind), color, top, pull, wheelbase: 2.7, size, rider: null,
});

export const GARAGE: Model[] = [
  { id: 'skateboard', name: 'Skateboard', group: 'board', shape: skateboard, color: '#e2574c', top: [6, 10], pull: 3, wheelbase: 0.75, size: [0.4, 0.2], rider: { sit: 0, up: 0.12, back: 0, lean: 0, sideways: true } },
  { id: 'kick', name: 'Electric scooter', group: 'board', shape: kickScooter, color: '#59c36a', top: [6.5, 8.5], pull: 3.2, wheelbase: 0.92, size: [0.5, 0.25], rider: { sit: 0, up: 0.17, back: 0.05, lean: 0.05 } },
  { id: 'city', name: 'City bike', group: 'bike', shape: () => bicycle('city'), color: '#2f8f83', top: [7, 12], pull: 2.6, wheelbase: 1.06, size: [0.85, 0.3], rider: { sit: 1, up: 0.03, back: 0.2, lean: 0.12 } },
  { id: 'road', name: 'Road bike', group: 'bike', shape: () => bicycle('road'), color: '#d8432f', top: [10, 17], pull: 3.2, wheelbase: 1.06, size: [0.85, 0.25], rider: { sit: 1, up: 0.04, back: 0.22, lean: 0.62 } },
  { id: 'mountain', name: 'Mountain bike', group: 'bike', shape: () => bicycle('mountain'), color: '#3d6ad6', top: [8, 14], pull: 3.4, wheelbase: 1.06, size: [0.85, 0.32], rider: { sit: 1, up: 0.03, back: 0.2, lean: 0.34 } },
  { id: 'cargo', name: 'Cargo bike', group: 'bike', shape: () => bicycle('cargo'), color: '#e0a52a', top: [6.5, 10], pull: 2, wheelbase: 1.68, size: [1.3, 0.32], rider: { sit: 1, up: 0.02, back: 0.2, lean: 0.12 } },
  { id: 'scooter', name: 'Scooter', group: 'motorcycle', shape: () => motorcycle('scooter'), color: '#8fc7c2', top: [15, 20], pull: 5, wheelbase: 1.22, size: [0.95, 0.34], rider: { sit: 1.05, up: -0.08, back: 0.34, lean: 0.05 } },
  { id: 'cruiser', name: 'Cruiser', group: 'motorcycle', shape: () => motorcycle('cruiser'), color: '#5a1420', top: [22, 38], pull: 8, wheelbase: 1.67, size: [1.2, 0.42], rider: { sit: 1, up: -0.19, back: 0.26, lean: -0.04 } },
  { id: 'sport', name: 'Sport bike', group: 'motorcycle', shape: () => motorcycle('sport'), color: '#d3252b', top: [27, 52], pull: 12, wheelbase: 1.42, size: [1.05, 0.36], rider: { sit: 1.1, up: -0.03, back: 0.3, lean: 0.58 } },
  car('hatch', 'Hatchback', '#d9401f', [18, 32], 6.5, [2.05, 0.92]),
  car('sedan', 'Saloon', '#3a5f94', [19, 36], 7),
  car('suv', 'SUV', '#46504a', [18, 33], 6.5, [2.4, 1]),
  car('pickup', 'Pickup truck', '#8a9aa3', [18, 33], 6.5, [2.8, 1.02]),
  car('sports', 'Sports car', '#f0b019', [26, 62], 13, [2.25, 0.98]),
  car('classic', '1960s cruiser', '#7fb8b4', [17, 31], 5, [2.65, 0.97]),
  car('van', 'Van', '#e9ebec', [16, 28], 5, [2.7, 1.02]),
  { ...car('taxi', 'Taxi', '#e3a51c', [19, 34], 7), group: 'service' },
  { ...car('police', 'Police car', '#15181c', [22, 44], 9, [2.4, 1]), group: 'service', light: true },
  { ...car('ambulance', 'Ambulance', '#f3f4f4', [19, 35], 6.5, [2.7, 1.02]), group: 'service', light: true },
  { id: 'fire', name: 'Fire engine', group: 'service', shape: fireEngine, color: '#b3181c', top: [17, 30], pull: 5, wheelbase: 5.8, size: [4.6, 1.25], rider: null, light: true },
  { id: 'sailboat', name: 'Sailboat', group: 'boat', shape: sailboat, color: '#1d3a5f', top: [5.5, 8], pull: 1, wheelbase: 6, size: [5, 1.6], rider: { sit: 0, up: 0.92, back: 4, lean: 0 } },
  { id: 'speedboat', name: 'Speedboat', group: 'boat', shape: speedboat, color: '#c4302b', top: [16, 27], pull: 5, wheelbase: 4, size: [3.4, 1.1], rider: { sit: 1.1, up: 0.38, back: 0.65, lean: 0, sideways: false } },
  { id: 'yacht', name: 'Yacht', group: 'boat', shape: yacht, color: '#f2f4f5', top: [11, 17], pull: 1.6, wheelbase: 16, size: [13, 3.1], rider: null },
  { id: 'jetski', name: 'Jet ski', group: 'boat', shape: jetski, color: '#27a3c9', top: [16, 26], pull: 7, wheelbase: 2, size: [1.5, 0.55], rider: { sit: 1, up: -0.02, back: 0.5, lean: 0.2 } },
  { id: 'kayak', name: 'Kayak', group: 'boat', shape: kayak, color: '#f08a24', top: [2.4, 3.6], pull: 1.2, wheelbase: 1.6, size: [2.3, 0.33], rider: { sit: 1.45, up: -0.72, back: 0.35, lean: 0 } },
  { id: 'helicopter', name: 'Helicopter', group: 'air', shape: helicopter, spin: helicopterSpin, color: '#c5281c', top: [38, 62], pull: 9, wheelbase: 5, size: [5, 1.5], rider: null, flight: { climb: 11, slowest: 0 } },
  { id: 'seaplane', name: 'Seaplane', group: 'air', shape: seaplane, spin: seaplaneSpin, color: '#e7b12c', top: [48, 68], pull: 8, wheelbase: 6, size: [4.5, 5.5], rider: null, flight: { climb: 9, slowest: 26 } },
  { id: 'airliner', name: 'Airliner', group: 'air', shape: airliner, color: '#2456a6', top: [85, 120], pull: 9, wheelbase: 14, size: [19, 17], rider: null, flight: { climb: 14, slowest: 60 } },
  { id: 'private', name: 'Private jet', group: 'air', shape: privateJet, wheels: privateJetWheels, color: '#1d2f4d', top: [105, 170], pull: 20, wheelbase: 7, size: [9.4, 9], rider: null, flight: { climb: 32, slowest: 50, pull: 45, bank: 1, start: 380, ceiling: 1600 } },
  { id: 'jet', name: 'Fighter jet', group: 'air', shape: jet, wheels: jetWheels, burners: [[-7.85, 1.56, 1.02], [-7.85, 1.56, -1.02]], color: '#8b98a5', top: [130, 250], pull: 45, wheelbase: 7, size: [8.4, 5.4], rider: null, flight: { climb: 80, slowest: 60, pull: 95, bank: 1.3, start: 380, ceiling: 1600 } },
  { id: 'quadcopter', name: 'Quadcopter', group: 'air', shape: quadcopter, spin: quadcopterSpin, color: '#e9ebec', top: [14, 22], pull: 12, wheelbase: 0.5, size: [0.3, 0.3], rider: null, flight: { climb: 6, slowest: 0 } },
  { id: 'blimp', name: 'Blimp', group: 'air', shape: blimp, spin: blimpSpin, color: '#d9ecf7', top: [16, 24], pull: 1.6, wheelbase: 30, size: [28, 8], rider: null, flight: { climb: 4, slowest: 0 } },
];
/** The thing itself, with anything on it that spins. */
export function buildModel(model: Pick<Model, 'shape' | 'spin' | 'burners' | 'wheels'>, night: { value: number }, paint: { value: THREE.Vector4 }) {
  const mesh = new THREE.Mesh(model.shape(), moverMaterial(night, paint, { value: 0 }));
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
