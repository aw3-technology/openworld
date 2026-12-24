import type * as THREE from 'three';
import type { Weather } from '../sim/weather.ts';

/** Everything a layer may need to know about this frame. */
export interface Moment {
  time: Date;
  /** World time in seconds. The same for every visitor. */
  seconds: number;
  hour: number;
  weather: Weather | null;
  /** 0 by day, 1 by night. */
  night: number;
  /** The share of rooms still lit, from 0 to 1. */
  awake: number;
  /** Where the visitor is, in scene coordinates. */
  focus: THREE.Vector3;
  camera: THREE.PerspectiveCamera;
}

/** One self-contained part of a place: its props, its transit, its signs. Works in any city. */
export interface Layer {
  object: THREE.Object3D;
  update?(now: Moment): void;
}

/** What a layer can ask of the place it stands in. */
export interface Site {
  /** Height of the land above sea level. */
  ground(east: number, north: number): number;
  /** The same, on top of the pavement where there is one. */
  floor(east: number, north: number): number;
  pavement(east: number, north: number): boolean;
  /** Whether a building stands there. */
  built(east: number, north: number): boolean;
  night: { value: number };
}
