/**
 * A fake `SimClock` (SP7c §4.4; the plan's Task 20): `now()` reads a number that only `advance` moves, `set` arms a
 * timer due at now + ms, `clear` disarms one. `advance(ms)` fires every timer due up to now + ms in due order (ties in
 * arming order), each with `now()` at its due time (or later, after a stall), a timer armed while firing included when
 * it falls due in the span. Called while a timer fires, `advance(ms)` is a **stall**: the callback took ms, so `now()`
 * moves on and nothing fires until it returns. `pending` counts the armed timers.
 */
import type { SimClock } from '../../src/sim/fluidSim';

interface Timer {
  readonly id: number;
  readonly due: number;
  readonly fn: () => void;
}

export function createFakeClock(start = 0): SimClock & { advance(ms: number): void; readonly pending: number } {
  let now = start;
  let nextId = 1;
  let firing = false;
  const timers: Timer[] = [];
  /** The armed timer due first (ties: the first armed), its index in `timers`; −1 when none. */
  const first = (): number => {
    let best = -1;
    for (let i = 0; i < timers.length; i++) {
      const t = timers[i]!;
      if (best < 0 || t.due < timers[best]!.due || (t.due === timers[best]!.due && t.id < timers[best]!.id)) best = i;
    }
    return best;
  };
  return {
    now: () => now,
    set(fn, ms) {
      const id = nextId++;
      timers.push({ id, due: now + Math.max(0, ms), fn });
      return id;
    },
    clear(h) {
      const i = timers.findIndex((t) => t.id === h);
      if (i >= 0) timers.splice(i, 1);
    },
    advance(ms) {
      if (firing) {
        now += ms;
        return;
      }
      const target = now + ms;
      for (;;) {
        const i = first();
        if (i < 0 || timers[i]!.due > target) break;
        const t = timers.splice(i, 1)[0]!;
        if (t.due > now) now = t.due;
        firing = true;
        try {
          t.fn();
        } finally {
          firing = false;
        }
      }
      if (target > now) now = target;
    },
    get pending() { return timers.length; },
  };
}
