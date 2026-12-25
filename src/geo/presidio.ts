import { contains } from './geometry.ts';
import type { Features, Point } from './types.ts';

/**
 * The Presidio was an army post for two centuries, and built like one: red roofs over white boards, cream stucco or
 * brick. Which street has which is taken from photographs, so a single house here and there may be wrong.
 */
export interface Quarters {
  walls: 'brick' | 'boards' | 'stucco';
  color: string;
  roof: string;
  /** Clay tiles rather than shingles. */
  tiled: boolean;
  /** Roofs end in a triangle of wall, instead of sloping on all four sides. */
  gabled: boolean;
  /** How steep, as rise over run. */
  pitch: number;
}

const RED = '#8f4a3e';
const CLAY = '#94593f';
const [WHITE, CREAM] = ['#ece8dd', '#e9e1cd'];
export const STYLES = {
  /** Montgomery Street's barracks, and the stables. */
  barracks: { walls: 'brick', color: '#9c5a42', roof: RED, tiled: false, gabled: false, pitch: 0.5 },
  stables: { walls: 'brick', color: '#9c5a42', roof: RED, tiled: false, gabled: true, pitch: 0.5 },
  /** Officers' houses and most of the Main Post. */
  timber: { walls: 'boards', color: WHITE, roof: RED, tiled: false, gabled: true, pitch: 0.75 },
  sheds: { walls: 'boards', color: WHITE, roof: RED, tiled: false, gabled: true, pitch: 0.42 },
  /** Fort Winfield Scott's Mission barracks. */
  mission: { walls: 'stucco', color: CREAM, roof: CLAY, tiled: true, gabled: false, pitch: 0.45 },
  hall: { walls: 'stucco', color: CREAM, roof: CLAY, tiled: true, gabled: true, pitch: 0.4 },
  /** Riley Avenue's sergeants, in brick with weathered roofs. */
  georgian: { walls: 'brick', color: '#a5664a', roof: '#7d6552', tiled: false, gabled: true, pitch: 0.62 },
  /** Big white houses under brown tile, above Kobbe Avenue. */
  villa: { walls: 'stucco', color: WHITE, roof: '#6e4c3d', tiled: true, gabled: false, pitch: 0.42 },
  /** Family homes from the fifties on. */
  later: { walls: 'stucco', color: '#d9ccb2', roof: '#7a5a4c', tiled: false, gabled: false, pitch: 0.34 },
} satisfies Record<string, Quarters>;
export type Style = keyof typeof STYLES;

const GATE: Point = [37.8062, -122.4726];
/** The wall round the post, from Lyon Street west to the ocean, then the shore. */
const WALL: Point[] = [[2100, -110], [2060, -420], [2160, -470], [2236, -980], [2150, -1640], [1650, -1712], [1180, -1815], [820, -1900], [330, -2025], [-230, -2150], [-950, -2120], [-1130, -1950], [-1080, -1500], [-760, -700], [-520, -150], [-330, 120], [-120, 250], [700, 60]];
const EXACT: Record<string, Style> = {
  ...Object.fromEntries(['288340246', '288340262', '288340257', '288342523', '288340249', '288340263'].map((id) => [`way/${id}`, 'barracks' as const])),
  ...Object.fromEntries(['30130913', '30130893', '30130875', '30130864', '30130871'].map((id) => [`way/${id}`, 'stables' as const])),
  'way/288340245': 'hall', 'way/32650566': 'hall', 'way/288340243': 'hall', 'way/30130823': 'hall', 'way/30130826': 'hall',
};
const STREETS: Record<string, Style> = {
  'Riley Avenue': 'georgian', 'MacArthur Avenue': 'georgian',
  'Kobbe Avenue': 'villa', 'Upton Avenue': 'villa', 'Infantry Terrace': 'villa', 'Greenough Avenue': 'villa', 'Wyman Avenue': 'villa',
  'Ralston Avenue': 'mission', 'Ruckman Avenue': 'mission', 'Storey Avenue': 'mission', 'Appleton Street': 'mission', 'Harrison Boulevard': 'mission',
  'Funston Avenue': 'timber', 'Presidio Boulevard': 'timber', 'Mesa Street': 'timber', 'Sumner Avenue': 'timber', 'Liggett Avenue': 'timber', "O'Reilly Avenue": 'timber', 'Torney Avenue': 'timber', 'Pershing Drive': 'later',
  'Mason Street': 'sheds', 'Halleck Street': 'sheds', 'Gorgas Avenue': 'sheds', 'Graham Street': 'sheds', 'Marine Drive': 'sheds', 'Girard Road': 'sheds', 'Lincoln Boulevard': 'sheds', 'Battery East Road': 'sheds', 'Merchant Road': 'sheds',
  ...Object.fromEntries(['Sanches Street', 'Portola Street', 'Quarry Road', 'Sibley Road', 'Hitchcock Street', 'Washington Boulevard', 'Thomas Avenue', 'Sibert Loop', 'Simonds Loop', 'Battery Caulfield Road', 'Vista Court', 'Lendrum Court', 'Armistead Road', 'Amatury Loop', 'Belles Street', 'Piper Loop', 'Thornburg Road', 'Nauman Road'].map((s) => [s, 'later' as const])),
};
/** Concrete, glass and big flat roofs, which none of this suits. */
const PLAIN = /^battery|fort point|golden gate bridge|bridge |welcome|round house|café|cafe|palace|sports basement|movement|landmark|emanu|toll|patrol|building 1802|warming hut|tide gauge|fire station/i;

/** Marks the Presidio's buildings with the way each was built. `center` is where the map's own metres start. */
export function addQuarters(center: Point, { buildings, roads }: Pick<Features, 'buildings' | 'roads'>): void {
  const [east, north] = [(center[1] - GATE[1]) * 111_320 * Math.cos((GATE[0] * Math.PI) / 180), (center[0] - GATE[0]) * 111_320];
  if (Math.hypot(east, north) > 9000) return;
  const lines = roads.filter((r) => r.name && r.name in STREETS).flatMap((r) => r.points.slice(1).map((b, i) => ({ a: r.points[i], b, style: STREETS[r.name!] })));
  // Most buildings are nowhere near.
  const [west, right, bottom, top] = [Math.min(...WALL.map((p) => p[0])), Math.max(...WALL.map((p) => p[0])), Math.min(...WALL.map((p) => p[1])), Math.max(...WALL.map((p) => p[1]))];
  for (const b of buildings) {
    const ring = b.rings[0];
    const at: Point = [ring.reduce((s, p) => s + p[0], 0) / ring.length, ring.reduce((s, p) => s + p[1], 0) / ring.length];
    const [x, y] = [at[0] + east, at[1] + north];
    if (b.base > 0 || x < west || x > right || y < bottom || y > top || !contains(WALL, x, y) || PLAIN.test(b.name ?? '')) continue;
    let [best, style]: [number, Style] = [90, b.name ? 'hall' : 'sheds'];
    for (const l of lines) {
      const [dx, dy] = [l.b[0] - l.a[0], l.b[1] - l.a[1]];
      const t = Math.max(0, Math.min(1, ((at[0] - l.a[0]) * dx + (at[1] - l.a[1]) * dy) / (dx * dx + dy * dy || 1)));
      const gap = Math.hypot(l.a[0] + dx * t - at[0], l.a[1] + dy * t - at[1]);
      if (gap < best) [best, style] = [gap, l.style];
    }
    b.quarters = EXACT[b.id] ?? style;
  }
}
