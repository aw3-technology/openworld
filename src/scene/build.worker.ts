import { buildHouses, buildKerbs, buildRoads, type Shape } from './build.ts';
import { keep, opened, recall } from './kept.ts';

addEventListener('message', async ({ data: { part, place, features, terrain, props } }) => {
  const send = (made: object) => {
    const buffers = new Set<ArrayBuffer>();
    const gather = (v: unknown) => {
      if (ArrayBuffer.isView(v)) buffers.add(v.buffer as ArrayBuffer);
      else if (v && typeof v === 'object') Object.values(v as Record<string, Shape>).forEach(gather);
    };
    gather(made);
    postMessage(made, { transfer: [...buffers] });
  };
  try {
    // This file's own address changes whenever the code does, and `made` whenever the district does.
    const key = place.made && !import.meta.env.DEV ? `${place.id} ${part} ${place.made} ${self.location.pathname}` : null;
    const before = key && (await recall<object>(key));
    if (before) send(before);
    else {
      const db = key ? await opened() : null;
      const made = part === 'houses' || part === 'more houses' ? buildHouses(place, features, terrain, part === 'houses' ? 0 : 1) : part === 'roads' ? buildRoads(place, features, terrain, props) : buildKerbs(place, features, terrain, props);
      let kept: Promise<void> | undefined;
      try {
        if (db) kept = keep(db, key!, made);
      } catch {
        // No room to keep it.
      }
      send(made);
      await kept;
      db?.close();
    }
  } catch (e) {
    postMessage({ failed: (e as Error).message });
  }
  close();
});
