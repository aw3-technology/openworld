import type * as THREE from 'three';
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
  group: 'board' | 'bike' | 'motorcycle' | 'car' | 'service';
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
];
export const modelOf = (id: string): Model => GARAGE.find((m) => m.id === id) ?? GARAGE.find((m) => m.id === 'city')!;
/** What a mission calls the way you're travelling. */
export const wayOf = (m: Model): 'bike' | 'drive' => (m.group === 'board' || m.group === 'bike' ? 'bike' : 'drive');
