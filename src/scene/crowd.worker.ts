import { sculptAll } from '../modules/crowd.ts';
import { type Sculpted, sculpted } from '../modules/figures.ts';
import { CROWD, keep, opened, recall } from './kept.ts';

/** Sculpts the cars and people away from the page, and keeps a copy for next time. */
addEventListener('message', async () => {
  const send = (made: Sculpted[]) => postMessage(made, { transfer: [...new Set(made.flatMap((m) => [...m.lists.map((l) => l.array.buffer as ArrayBuffer), ...(m.index ? [m.index.buffer as ArrayBuffer] : [])]))] });
  try {
    // This file's own address changes whenever the code does.
    const from = self.location.pathname;
    const before = import.meta.env.DEV ? null : await recall<{ from: string; made: Sculpted[] }>(CROWD);
    if (before?.from === from) send(before.made);
    else {
      const db = import.meta.env.DEV ? null : await opened();
      sculptAll();
      const made = sculpted();
      let kept: Promise<void> | undefined;
      try {
        if (db) kept = keep(db, CROWD, { from, made });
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
}, { once: true });
