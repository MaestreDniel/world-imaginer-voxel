/**
 * The sim's remesh ring (SP7c spec §5.3, D25): the slots whose columns the sim changed, waiting for a whole-column MESH.
 * A slot is queued at most once, in mark order (a FIFO); `next` gives the first queued slot whose last sim MESH was
 * issued at least `intervalMs` ago (`SIM_REMESH_MS`, 100 ms: "≤ 10 Hz per section", M:1234, holds by construction),
 * while fewer than `inFlightCap` sim MESH jobs run, and takes it off the ring; a slot not yet due stays in place. The
 * coordinator reports each issue (`issued`) and each settle (`done`). A doubly linked list over preallocated typed arrays
 * (one entry per torus slot): a mark, an issue and a settle allocate nothing.
 */

/** At most this many sim MESH jobs in flight (SP7c spec §5.3: an estimate, set by L15). */
export const SIM_MESH_IN_FLIGHT = 2;

export interface SimRing {
  /** Queues the slot at the back, unless it is queued (then it keeps its place). */
  mark(slot: number, nowMs: number): void;
  /**
   * The first queued slot whose last issue is ≥ `intervalMs` before `nowMs`, taken off the ring, while fewer than the cap
   * are in flight; else −1. A slot not yet due stays in place.
   */
  next(nowMs: number): number;
  /** The slot's sim MESH was issued at `nowMs`: it counts in flight until its `done`. */
  issued(slot: number, nowMs: number): void;
  /** The slot's sim MESH settled (any way): its place in flight is free. A slot not in flight changes nothing. */
  done(slot: number): void;
  readonly inFlight: number;
  readonly queued: number;
}

export function createSimRing(o: { slots: number; intervalMs: number; inFlightCap: number }): SimRing {
  const { slots, intervalMs, inFlightCap } = o;
  if (!Number.isInteger(slots) || slots < 1) throw new RangeError(`the sim ring's slots ${slots} are not an integer ≥ 1`);
  if (!Number.isFinite(intervalMs) || intervalMs < 0) throw new RangeError(`the sim ring's interval ${intervalMs} ms is not finite and ≥ 0`);
  if (!Number.isInteger(inFlightCap) || inFlightCap < 1) throw new RangeError(`the sim ring's cap ${inFlightCap} is not an integer ≥ 1`);
  /** The queue's links (−1: none) and membership. */
  const after = new Int32Array(slots).fill(-1);
  const before = new Int32Array(slots).fill(-1);
  const onRing = new Uint8Array(slots);
  /** Each slot's last sim MESH issue (ms); −∞ before the first, so a slot never issued is due at once. */
  const lastIssue = new Float64Array(slots).fill(-Infinity);
  const flying = new Uint8Array(slots);
  let head = -1;
  let tail = -1;
  let queued = 0;
  let inFlight = 0;

  /** Takes the queued slot s off the ring. */
  function unlink(s: number): void {
    const a = after[s]!;
    const b = before[s]!;
    if (b >= 0) after[b] = a;
    else head = a;
    if (a >= 0) before[a] = b;
    else tail = b;
    after[s] = -1;
    before[s] = -1;
    onRing[s] = 0;
    queued--;
  }

  return {
    mark(slot) {
      if (onRing[slot] !== 0) return;
      onRing[slot] = 1;
      before[slot] = tail;
      after[slot] = -1;
      if (tail >= 0) after[tail] = slot;
      else head = slot;
      tail = slot;
      queued++;
    },
    next(nowMs) {
      if (inFlight >= inFlightCap) return -1;
      for (let s = head; s >= 0; s = after[s]!) {
        if (nowMs - lastIssue[s]! >= intervalMs) {
          unlink(s);
          return s;
        }
      }
      return -1;
    },
    issued(slot, nowMs) {
      lastIssue[slot] = nowMs;
      if (flying[slot] !== 0) return;
      flying[slot] = 1;
      inFlight++;
    },
    done(slot) {
      if (flying[slot] === 0) return;
      flying[slot] = 0;
      inFlight--;
    },
    get inFlight() { return inFlight; },
    get queued() { return queued; },
  };
}
