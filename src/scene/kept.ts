/** Keeps finished districts on your device, so coming back to one doesn't build it again. Everything here may fail quietly. */
const STORE = 'pieces';
/** A district is four pieces and around 100 MB, so only the last two stay, beside the cars and people they share. */
const MOST = 9;
/** Where those are kept. Each release writes over the last one's. */
export const CROWD = 'crowd';

const asked = <T>(r: IDBRequest<T>) => new Promise<T>((done, fail) => {
  r.onsuccess = () => done(r.result);
  r.onerror = () => fail(r.error);
});

async function open(): Promise<IDBDatabase> {
  const r = indexedDB.open('openworld', 1);
  r.onupgradeneeded = () => r.result.createObjectStore(STORE, { keyPath: 'key' }).createIndex('at', 'at');
  return asked(r);
}

export async function recall<T>(key: string): Promise<T | null> {
  try {
    const db = await open();
    const found = await asked<{ made: T } | undefined>(db.transaction(STORE).objectStore(STORE).get(key));
    db.close();
    return found?.made ?? null;
  } catch {
    return null;
  }
}

/** Copies `made` before returning control, so its memory can be handed on straight after calling this. */
export function keep(db: IDBDatabase, key: string, made: unknown): Promise<void> {
  return new Promise((done) => {
    const t = db.transaction(STORE, 'readwrite');
    t.oncomplete = t.onerror = t.onabort = () => done();
    const store = t.objectStore(STORE);
    store.put({ key, at: key === CROWD ? Infinity : Date.now(), made });
    // Oldest first, until few enough are left.
    const count = store.count();
    count.onsuccess = () => {
      let extra = count.result - MOST;
      if (extra <= 0) return;
      const each = store.index('at').openKeyCursor();
      each.onsuccess = () => {
        if (!each.result || extra-- <= 0) return;
        store.delete(each.result.primaryKey);
        each.result.continue();
      };
    };
  });
}

export const opened = () => open().catch(() => null);
