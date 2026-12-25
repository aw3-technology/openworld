import type { Point } from '../geo/types.ts';

/**
 * The skyscrapers made by hand in towers.ts: where each stands, in metres from the middle of downtown,
 * how high the ground is there, and which shapes on the map it takes the place of. Kept apart from the
 * models, since the script that draws the city from afar leaves these buildings out as well.
 */
export interface Stand {
  at: Point;
  foot: number;
  /** How far it reaches from its middle. */
  size: number;
  ways: number[];
}
const run = (from: number, to: number) => Array.from({ length: to - from + 1 }, (_, i) => from + i);

export const STANDS = {
  // The lifts by the plaza, 1053143802, belong to the transit centre.
  salesforce: { at: [50, -424], foot: 5, size: 40, ways: [...run(1053143796, 1053143801), ...run(1053143803, 1053143805)] },
  transamerica: { at: [-465.55, 173.85], foot: 5.6, size: 42, ways: [451336893, 451336895, 451336898, 451336901, 451336902] },
  california555: { at: [-552.5, -167], foot: 13.9, size: 45, ways: [1243267628, ...run(1244283832, 1244283836)] },
  california345: { at: [-262.3, -110.9], foot: 4.6, size: 36, ways: [616812351, 616812352, ...run(616812354, 616812362)] },
  fremont181: { at: [188.8, -423], foot: 4.3, size: 32, ways: [445566153] },
  millennium: { at: [117, -352], foot: 4, size: 32, ways: [72963089] },
  california101: { at: [-41, -79.5], foot: 3.8, size: 62, ways: [436484078, 436484073, 1089398909, 1279505487] },
  embarcadero1: { at: [-188.2, 98.4], foot: 3.9, size: 42, ways: run(944870412, 944870416) },
  embarcadero2: { at: [-91, 155], foot: 3.6, size: 46, ways: run(944870409, 944870411) },
  embarcadero3: { at: [13, 170], foot: 3.5, size: 44, ways: [944870403, 944870407, 944870408] },
  embarcadero4: { at: [114.5, 189.2], foot: 3.5, size: 37, ways: [...run(616812906, 616812909), 616812911] },
  rincon: { at: [472, -869.7], foot: 28.2, size: 17, ways: [944990390] },
  harrison: { at: [480.5, -794.3], foot: 28.2, size: 19, ways: [944990391] },
  pacbell: { at: [-222.7, -767], foot: 8, size: 36, ways: [684195506] },
  fremont50: { at: [22.7, -343], foot: 4.5, size: 34, ways: [288716396] },
  montgomery44: { at: [-378, -425], foot: 10.3, size: 37, ways: [690644023] },
  russ: { at: [-460, -241], foot: 9.8, size: 56, ways: run(1091964668, 1091964678) },
  shell: { at: [-212.1, -232], foot: 5, size: 20, ways: [1258748458] },
  sutter450: { at: [-912, -440], foot: 34.4, size: 34, ways: [32946778] },
  lumina1: { at: [466.4, -545], foot: 6.4, size: 24, ways: [421816060] },
  lumina2: { at: [528.3, -544.5], foot: 6.4, size: 24, ways: [421816059] },
  park: { at: [284.5, -358.8], foot: 3.7, size: 34, ways: [693630045, 693630048] },
  hobart: { at: [-365, -448], foot: 10, size: 36, ways: [32946628] },
  marriott: { at: [-606.2, -920.3], foot: 11.9, size: 62, ways: [436648569] },
  hyatt: { at: [150, 80], foot: 3.5, size: 74, ways: [...run(944095688, 944095691), ...run(944095693, 944095707)] },
  bush333: { at: [-491.5, -332.2], foot: 12.9, size: 33, ways: [...run(1091966772, 1091966777), ...run(1091966781, 1091966794), ...run(1112133667, 1112133711)] },
  intercontinental: { at: [-636.5, -1294.4], foot: 7.7, size: 39, ways: [940199783] },
  market575: { at: [-260.7, -446.8], foot: 8.2, size: 36, ways: [32963382] },
  market425: { at: [-57.5, -266], foot: 4.5, size: 37, ways: [32946526] },
  sansome1: { at: [-335.2, -356.4], foot: 8.2, size: 30, ways: [942665599] },
  hilton: { at: [-1183.6, -907], foot: 20.6, size: 28, ways: [79375246] },
  spear: { at: [261.6, -34.9], foot: 3.3, size: 32, ways: [132238423] },
  steuart: { at: [322.1, -27.2], foot: 3.3, size: 28, ways: [132238431] },
  front1: { at: [-119, -200], foot: 4.3, size: 35, ways: [148710877] },
  firstMarket: { at: [-146.1, -343.2], foot: 5.4, size: 38, ways: [32946570] },
  mckesson: { at: [-454.5, -535], foot: 12.4, size: 23, ways: [32946671] },
  montgomery1: { at: [-514, -489.3], foot: 14.4, size: 33, ways: [148716020] },
  hopkins: { at: [-1130, -228], foot: 83.5, size: 37, ways: run(1361492526, 1361492528) },
  mcallister: { at: [-1451.5, -1387.4], foot: 16.6, size: 17, ways: [1258861094] },
  hunter: { at: [-444.8, -430], foot: 11.4, size: 31, ways: [132125165] },
} satisfies Record<string, Stand>;

export type Tower = keyof typeof STANDS;
export const waysOf = (t: Tower) => STANDS[t].ways.map((w) => `way/${w}`);
/** Every building on the map that a hand-made tower stands in for. */
export const BY_HAND = new Set((Object.keys(STANDS) as Tower[]).flatMap(waysOf));
