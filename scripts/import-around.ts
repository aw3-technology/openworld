/**
 * The hills around a city, out to the horizon, from open elevation data.
 *
 *   npm run around -- --city san-francisco
 *
 * It writes world/cities/<city>-around.json. Zero is water.
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { parseArgs } from 'node:util';
import sharp from 'sharp';
import { toLatLon } from '../src/geo/geometry.ts';

const { values: a } = parseArgs({ options: { city: { type: 'string' } } });
if (!a.city) throw new Error('Needs --city, a file name in world/cities.');
const dir = new URL('../world/cities/', import.meta.url);
const { around } = JSON.parse(readFileSync(new URL(`${a.city}.json`, dir), 'utf8')) as { around: { center: [number, number]; step: number; west: number; east: number; south: number; north: number } };
const Z = 11;
const PX = 512;
const tiles = new Map<string, Promise<{ data: Buffer; ch: number }>>();
const tile = (x: number, y: number) => {
  const key = `${Z}/${x}/${y}`;
  if (!tiles.has(key)) tiles.set(key, (async () => {
    const res = await fetch(`https://tiles.mapterhorn.com/${key}.webp`, { headers: { 'User-Agent': 'openworld-importer/0.1' } });
    if (!res.ok) throw new Error(`The elevation server answered ${res.status} for ${key}.`);
    const { data, info } = await sharp(await res.arrayBuffer()).raw().toBuffer({ resolveWithObject: true });
    return { data, ch: info.channels };
  })());
  return tiles.get(key)!;
};
const [wide, high] = [Math.floor((around.east - around.west) / around.step) + 1, Math.floor((around.north - around.south) / around.step) + 1];
const heights: number[] = [];
for (let j = 0; j < high; j++) {
  for (let i = 0; i < wide; i++) {
    const [lat, lon] = toLatLon(around.center, [around.west + i * around.step, around.south + j * around.step]);
    const x = ((lon + 180) / 360) * 2 ** Z;
    const y = ((1 - Math.asinh(Math.tan((lat * Math.PI) / 180)) / Math.PI) / 2) * 2 ** Z;
    const t = await tile(Math.floor(x), Math.floor(y));
    const k = (Math.floor((y % 1) * PX) * PX + Math.floor((x % 1) * PX)) * t.ch;
    heights.push(Math.max(0, Math.round(t.data[k] * 256 + t.data[k + 1] + t.data[k + 2] / 256 - 32768)));
  }
}
writeFileSync(new URL(`${a.city}-around.json`, dir), JSON.stringify({ ...around, wide, high, heights }) + '\n');
console.log(`${wide} by ${high} heights from ${tiles.size} tiles. Highest: ${heights.reduce((m, h) => Math.max(m, h), 0)} m.`);
