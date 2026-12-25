import type { Point } from '../geo/types.ts';
import type { Way } from './streets.ts';

export interface Turn {
  /** Metres from the start of the way. */
  at: number;
  /** Radians, right is positive. */
  angle: number;
  text: string;
}

/** Where the line heads around a spot, evened out over a few metres so a rounded corner counts as one turn. */
function headings(line: Point[], sums: number[], at: number, reach: number): [number, number] {
  const spot = (d: number) => pointAt(line, sums, d);
  const [a, b, c] = [spot(at - reach), spot(at), spot(at + reach)];
  return [Math.atan2(b[0] - a[0], b[1] - a[1]), Math.atan2(c[0] - b[0], c[1] - b[1])];
}
export function measure(line: Point[]): number[] {
  const sums = [0];
  for (let i = 1; i < line.length; i++) sums.push(sums[i - 1] + Math.hypot(line[i][0] - line[i - 1][0], line[i][1] - line[i - 1][1]));
  return sums;
}
export function pointAt(line: Point[], sums: number[], at: number): Point {
  const d = Math.min(sums.at(-1)!, Math.max(0, at));
  let [low, high] = [0, sums.length - 1];
  while (high - low > 1) {
    const middle = (low + high) >> 1;
    if (sums[middle] <= d) low = middle;
    else high = middle;
  }
  const t = (d - sums[low]) / (sums[high] - sums[low] || 1);
  return [line[low][0] + (line[high][0] - line[low][0]) * t, line[low][1] + (line[high][1] - line[low][1]) * t];
}

/** The turns along a way, in order, ending with getting there. */
export function turns(way: Way): Turn[] {
  const { line, names } = way;
  const sums = measure(line);
  const total = sums.at(-1)!;
  const out: Turn[] = [];
  let street = names.find(Boolean) ?? '';
  for (let i = 1; way.found && i < line.length - 1; i++) {
    const at = sums[i];
    const name = names[i];
    const changed = !!name && name !== street;
    const reach = Math.min(16, Math.max(5, Math.min(at, total - at)));
    const [before, after] = headings(line, sums, at, reach);
    const angle = Math.atan2(Math.sin(after - before), Math.cos(after - before));
    const size = Math.abs(angle);
    if (name) street = name;
    // A bend in the same road isn't a turn, but a real corner is, whatever the signs say.
    if (size < (changed ? 0.45 : 0.95)) continue;
    const last = out.at(-1);
    if (last && at - last.at < 14 && Math.sign(last.angle) === Math.sign(angle)) {
      if (changed) last.text = said(last.angle, name);
      continue;
    }
    out.push({ at, angle, text: said(angle, changed || name ? name : '') });
  }
  out.push({ at: total, angle: 0, text: 'Arrive' });
  return out;
}
function said(angle: number, name: string): string {
  const side = angle > 0 ? 'right' : 'left';
  const size = Math.abs(angle);
  const how = size > 2.6 ? 'Turn around' : size > 2 ? `Turn sharp ${side}` : size < 0.8 ? `Bear ${side}` : `Turn ${side}`;
  return name ? `${how} onto ${name}` : how;
}

/** How far along the line the spot nearest to you is, looking no further back than `from`. */
export function progress(line: Point[], sums: number[], p: Point, from = 0, ahead = 400): { at: number; off: number } {
  let best = { at: from, off: Infinity };
  for (let i = 1; i < line.length; i++) {
    if (sums[i] < from - 30) continue;
    if (sums[i - 1] > from + ahead) break;
    const [a, b] = [line[i - 1], line[i]];
    const [x, y] = [b[0] - a[0], b[1] - a[1]];
    const t = Math.min(1, Math.max(0, ((p[0] - a[0]) * x + (p[1] - a[1]) * y) / (x * x + y * y || 1)));
    const off = Math.hypot(a[0] + x * t - p[0], a[1] + y * t - p[1]);
    if (off < best.off - 0.01) best = { at: sums[i - 1] + (sums[i] - sums[i - 1]) * t, off };
  }
  return best;
}
/** Feet close up and miles further off, as the road signs here do. */
export function distance(metres: number): string {
  const feet = metres * 3.281;
  if (feet < 1000) return `${Math.max(0, Math.round(feet / (feet < 200 ? 10 : 50)) * (feet < 200 ? 10 : 50))} ft`;
  const miles = metres / 1609.34;
  return `${miles < 10 ? miles.toFixed(1) : Math.round(miles)} mi`;
}
