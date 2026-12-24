/**
 * Runs some setup, and remembers every listener and repeating timer it adds, so they can
 * all be taken away together. Each district sets up its own controls, and you can walk
 * from one into the next, so whatever belonged to the last one has to go with it.
 *
 * Only what's added during the call is remembered, not what's added later on.
 */
export function scoped<T>(setup: () => T): { value: T; close: () => void } {
  const ends = new AbortController();
  const timers: number[] = [];
  const { addEventListener } = EventTarget.prototype;
  const { setInterval } = window;
  EventTarget.prototype.addEventListener = function (type, listener, options) {
    const given = typeof options === 'boolean' ? { capture: options } : options;
    return addEventListener.call(this, type, listener, { ...given, signal: given?.signal ?? ends.signal });
  };
  window.setInterval = ((run: TimerHandler, ms?: number, ...rest: unknown[]) => {
    const id = setInterval(run, ms, ...rest);
    timers.push(id);
    return id;
  }) as typeof window.setInterval;
  try {
    return {
      value: setup(),
      close() {
        ends.abort();
        for (const t of timers) clearInterval(t);
      },
    };
  } finally {
    EventTarget.prototype.addEventListener = addEventListener;
    window.setInterval = setInterval;
  }
}
