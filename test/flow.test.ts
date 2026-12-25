import { readFileSync } from 'node:fs';
import { expect, test } from 'vitest';
import type { Road } from '../src/geo/types.ts';
import { chain, CYCLE, drive, flows, phase, settle } from '../src/sim/flow.ts';

const road = (points: [number, number][], more: Partial<Road> = {}): Road => ({ kind: 'major', width: 12, points, ...more }) as Road;

test('streets join up through junctions, and keep to one way', () => {
  const ways = chain([road([[0, 0], [100, 0]]), road([[100, 0], [200, 0]]), road([[100, -100], [100, 0], [100, 100]], { oneway: true })], ['major']);
  expect(ways.map((w) => w.points.length).sort()).toEqual([3, 3, 3]);
});

test('cars stop on red, keep apart, and arrive', () => {
  const [l] = flows([road([[0, 0], [600, 0]])], [[300, 0, 90]]);
  const runs = settle(l);
  expect(l.stops).toHaveLength(1);
  const { at, half } = l.stops[0];
  runs.forEach((run, c) => {
    expect(run.at(-1)).toBeGreaterThanOrEqual(l.total);
    for (let i = 1; i < run.length; i++) if (run[i - 1] < at - 0.3 && run[i] >= at + 0.3) expect(phase(l.starts[c] + i / 2, half)).toBeLessThan(CYCLE.green + CYCLE.amber + 1);
  });
  for (let s = 0; s < 120; s += 0.7) {
    const seen: number[] = [];
    drive(l, 1.7e9 + s, 2, (p) => seen.push(p.along));
    seen.sort((a, b) => a - b);
    for (let i = 1; i < seen.length; i++) if (seen[i - 1] > 12) expect(seen[i] - seen[i - 1]).toBeGreaterThan(5);
  }
});

test('the whole of downtown can be worked out quickly', () => {
  const at = 'world/places/downtown-san-francisco/';
  const { roads } = JSON.parse(readFileSync(`${at}features.json`, 'utf8'));
  const { props } = JSON.parse(readFileSync(`${at}details.json`, 'utf8'));
  const start = performance.now();
  const all = flows(roads, props.signal);
  const made = performance.now() - start;
  for (const l of all) settle(l);
  const km = all.reduce((s, l) => s + l.total, 0) / 1000;
  let cars = 0;
  for (const l of all) drive(l, 1.7e9, 1, () => cars++);
  const stuck = all.filter((l) => l.runs!.some((r) => r.at(-1)! < l.total)).length;
  console.log({ lanes: all.length, km: Math.round(km), stops: all.reduce((s, l) => s + l.stops.length, 0), made: Math.round(made), all: Math.round(performance.now() - start), cars, stuck, longest: Math.round(Math.max(...all.map((l) => l.total))) });
  expect(stuck).toBeLessThan(all.length * 0.03);
}, 60_000);
