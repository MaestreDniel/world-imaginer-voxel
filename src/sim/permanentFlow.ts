/**
 * The permanent derivation (SP7c spec §3.3, §3.6, D19, D3, D5), owned by the sim worker: the settle's worklist as it was
 * before SP7f (SP7a spec §4.1-§4.2: one least distance per value code) over the world as it was at the tick's start,
 * read through §3.1's runtime reader (the caller binds it), with `cappedWaterOffers` (`world/blocks/cappedOffers.ts`,
 * the rule and its limit of 12 blocks) as its rules, never a copy. Generated water has no limit since SP7f, so this ends
 * short of it where a run passes 12 blocks, until SP7f's local rule replaces it. Water only (§3.7).
 * - **Reads.** Through a wrapper over the caller's reader that answers `block` outside the window `win` (x0 ≤ x < x1,
 *   z0 ≤ z < z1, y −64 … 319; a column's 3 × 3), proto fluid `NO_FLUID` there, as the settle's window reader does.
 * - **State.** Per voxel the settle's pairs: one least horizontal distance per value code (`FLUID_VALUE_SOURCE` 0,
 *   falling 1, flowing level k as 1 + k), only ever lowered, plus the cap flag (bit 6) from the voxel's last pop. A
 *   voxel first touched holding a water source in the reader's proto (a standing source of either class: every proto
 *   fluid voxel is a source) starts as (source, 0), any other as dry; so a lake's standing sources are touched but
 *   never beaten, and count for the new-source rule (§3.6) as they do in the settle.
 * - **Seeds** (the caller's: the standing permanent proto sources, filtered by `feedsOut`): a seed holding no water
 *   source in the reader's proto, or farther than the cap 12 (Manhattan) from `box`, is skipped. A lake's sources are
 *   never passed, so they never offer (§3.3, as SP7b's phase 1 withholds the springs); with no seed nothing pops, so
 *   two flows feeding each other with no source behind them get no pair.
 * - **Propagation** (Spec correction 9). A pop applies the rule once per Pareto pair (a code whose distance is
 *   below every lower code's), recording bit 6 from the first (lowest) pair's cap flag. Each offer (t, v, d) is dropped
 *   when t holds lava; when t did not hold permanent water at the tick's start it is kept as t's **pull** if it is
 *   below t's pull (least code, then distance); when t held permanent or untouched generated water (`passes`) it is
 *   accepted when d is below t's least distance over the codes ≤ v, and pushed. Any other offer (a dry voxel, finite
 *   water the sim or a user wrote) is not pushed. Pulls never create pairs. Rule 2 derives through all generated water,
 *   a lake spill's fuller voxels included, so permanent flow beyond them does not recede at its first touch.
 * - **Result.** `derivedByte` is the lowest pair's byte with bit 6 where the cap cuts it (the voxel's value is its
 *   lowest pair, whose distance is the largest, so only it can be at the cap); `pullByte`/`pullCode` the pull. Both
 *   answer only inside `box`. The rules are monotone, so the pairs are their least fixed point whatever the pop order:
 *   on an untouched world, with the same seeds, the settle's bytes where no run passes 12 blocks (§3.6: a woken fixed
 *   point equals the settle's for the sources still standing).
 * Tables grow by doubling and are reused; each `derive` clears the last result. Allocation-free once grown.
 */
import { HEIGHT, MIN_Y } from '../core/constants';
import { WATER_DENSITY_DIST, cappedWaterOffers } from '../world/blocks/cappedOffers';
import { FLUID_WATER, NO_FLUID, fluidType, packFluid } from '../world/blocks/fluid';
import { FLUID_VALUE_DRY, FLUID_VALUE_FALLING, FLUID_VALUE_SOURCE } from '../world/blocks/fluidRules';
import type { FluidRuleReader } from '../world/blocks/fluidRules';

// Imported values are read through top-level aliases (hot module: vitest turns an import binding into a getter).
const Y_MIN = MIN_Y;
const Y_END = MIN_Y + HEIGHT;
const WATER = FLUID_WATER;
const DRY_BYTE = NO_FLUID;
const typeOf = fluidType;
const pack = packFluid;
const VALUE_DRY = FLUID_VALUE_DRY;
const VALUE_FALLING = FLUID_VALUE_FALLING;
const VALUE_SOURCE = FLUID_VALUE_SOURCE;
const OFFERS = cappedWaterOffers;
const CAP = WATER_DENSITY_DIST;

/** The distance of a code no derivation gave. */
const DIST_DRY = 255;
/** The value codes below dry: each voxel keeps one least distance per code. */
const CODES = VALUE_DRY;
/** `flags` bits: in the worklist; the cap flag (bit 6) from the voxel's last pop. */
const FLAG_QUEUED = 1;
const FLAG_UNSETTLED = 2;
/** `cappedWaterOffers`' cap bit in its return value; the low 4 bits count the offers. */
const OFFERS_CAP = 16;
const OFFERS_COUNT = 15;
/** The packed keys' bound: 384·wx·wz keys must fit an Int32. */
const MAX_KEYS = 0x7fffffff;

/** The world the derivation reads, as it was at the tick's start. */
export interface PermanentWorld {
  /** §3.1's runtime reader, bound to the tick's start by the caller. */
  readonly reader: FluidRuleReader;
  /** Held permanent or untouched generated water at the tick's start. */
  passes(x: number, y: number, z: number): boolean;
  /** Held permanent water at the tick's start. */
  permanent(x: number, y: number, z: number): boolean;
  /** Holds lava. */
  lava(x: number, y: number, z: number): boolean;
}

export interface PermanentFlow {
  /**
   * Derives the permanent water over `w` from `seeds` ((x, y, z) triples, the first `nSeeds`), reading inside the
   * window `win` (`[x0, z0, x1, z1]`; outside it a voxel is `block`), skipping seeds farther than the cap 12 (Manhattan)
   * from `box` (`[x0, z0, x1, z1]`, the result's columns; full height). Returns the pops. Throws when the window is
   * empty or its keys would not fit an Int32. (`win`, not `window`: the identifier is banned in a pure layer.)
   */
  derive(w: PermanentWorld, win: Int32Array, box: Int32Array, seeds: Int32Array, nSeeds: number): number;
  /**
   * `derive` in steps (the classifier's resumable rule 2, SP7c §2.3's held tick): `begin` clears the last result and
   * queues the seeds as `derive` does; each `run` then pops at most `maxPops` of the queued work and returns the pops
   * made; the derivation is complete when `pending` reads 0. The worklist keeps its order across the calls, so the
   * pairs are `derive`'s, whatever the steps (no other `begin` or `derive` on the instance in between).
   */
  begin(w: PermanentWorld, win: Int32Array, box: Int32Array, seeds: Int32Array, nSeeds: number): void;
  run(w: PermanentWorld, maxPops: number): number;
  /** The voxels queued and not yet popped (0 once a derivation is complete). */
  readonly pending: number;
  /** The lowest pair's byte, bit 6 where the cap cuts it; −1 without a pair (or outside the box). */
  derivedByte(x: number, y: number, z: number): number;
  /** The pull's byte, bits 6 and 7 clear; −1 without a pull (or outside the box). */
  pullByte(x: number, y: number, z: number): number;
  /** The pull's value code; `FLUID_VALUE_DRY` without a pull (or outside the box). */
  pullCode(x: number, y: number, z: number): number;
  /**
   * Calls `fn` for every voxel of the last derive's box holding a pair or a pull, in entry order, with the three answers
   * above (the stepper's per-column copy, SP7c §3.3 "kept across ticks").
   */
  forEachInBox(fn: (x: number, y: number, z: number, derived: number, pullCode: number, pullByte: number) => void): void;
}

/**
 * The settle's `isSeedTarget` (`settle.ts`) over a reader: whether the voxel below or a horizontal side of (x, y, z)
 * is passable with `NO_FLUID` in `r`'s proto, so a sea's interior sources (no dry neighbour) are not pushed (§3.3). The
 * seed filter the stepper and the classifier share; the voxel above is not read (fluid never rises).
 */
export function feedsOut(r: FluidRuleReader, x: number, y: number, z: number): boolean {
  return target(r, x, y - 1, z) || target(r, x - 1, y, z) || target(r, x + 1, y, z) || target(r, x, y, z - 1) || target(r, x, y, z + 1);
}

function target(r: FluidRuleReader, x: number, y: number, z: number): boolean {
  return r.passable(x, y, z) && r.protoFluid(x, y, z) === DRY_BYTE;
}

/** The caller's reader seen through the window: `block` outside it (the settle's window rule). */
class WindowedReader implements FluidRuleReader {
  inner: FluidRuleReader | null = null;
  x0 = 0;
  z0 = 0;
  x1 = 0;
  z1 = 0;

  inside(x: number, y: number, z: number): boolean {
    return x >= this.x0 && x < this.x1 && z >= this.z0 && z < this.z1 && y >= Y_MIN && y < Y_END;
  }
  passable(x: number, y: number, z: number): boolean { return this.inside(x, y, z) && this.inner!.passable(x, y, z); }
  protoFluid(x: number, y: number, z: number): number { return this.inside(x, y, z) ? this.inner!.protoFluid(x, y, z) : DRY_BYTE; }
  nibble(x: number, y: number, z: number): number { return this.inside(x, y, z) ? this.inner!.nibble(x, y, z) : 0; }
}

/** The byte of water's settled (value, unsettled), `value` < dry (the settle's `byteOf`). */
function byteOf(value: number, unsettled: boolean): number {
  return value === VALUE_FALLING ? pack(WATER, 0, true, unsettled) : pack(WATER, value === VALUE_SOURCE ? 0 : value - 1, false, unsettled);
}

/**
 * The derivation's scratch: an open-addressing table (linear probing, load ≤ 1/2) from the packed position to an entry
 * index, and the entries' fields in arrays indexed by entry (stable across a growth, so the worklist holds entries).
 */
class Flow implements PermanentFlow {
  // The table.
  keys: Int32Array;
  ids: Int32Array;
  mask: number;
  /** 32 − log2(table size): the hash keeps the product's high bits. */
  shift: number;
  // The entries.
  n = 0;
  ekey: Int32Array;
  eslot: Int32Array;
  /** The entry's lowest code (its value), `VALUE_DRY` without a pair. */
  val: Uint8Array;
  /** Per entry e and code k, at e·CODES + k: the least distance of a derivation with value exactly k. */
  dist: Uint8Array;
  flags: Uint8Array;
  /** The pull's code (`VALUE_DRY` without one) and distance. */
  pullV: Uint8Array;
  pullD: Uint8Array;
  // The worklist: a ring of entry indices.
  queue: Int32Array;
  qHead = 0;
  qLen = 0;
  /** `cappedWaterOffers`' output: at most 9 tuples of 5 ints. */
  readonly offers = new Int32Array(45);
  readonly reader = new WindowedReader();
  // The window (key layout) and the box of the last derive.
  x0 = 0;
  z0 = 0;
  wx = 0;
  wz = 0;
  bx0 = 0;
  bz0 = 0;
  bx1 = 0;
  bz1 = 0;

  constructor(capacity: number) {
    let size = 16;
    while (size < capacity) size *= 2;
    this.keys = new Int32Array(size).fill(-1);
    this.ids = new Int32Array(size);
    this.mask = size - 1;
    this.shift = Math.clz32(size) + 1;
    const entries = size >> 1;
    this.ekey = new Int32Array(entries);
    this.eslot = new Int32Array(entries);
    this.val = new Uint8Array(entries);
    this.dist = new Uint8Array(entries * CODES);
    this.flags = new Uint8Array(entries);
    this.pullV = new Uint8Array(entries);
    this.pullD = new Uint8Array(entries);
    this.queue = new Int32Array(entries);
  }

  keyOf(x: number, y: number, z: number): number { return ((y - Y_MIN) * this.wz + (z - this.z0)) * this.wx + (x - this.x0); }

  /** Empties the table and the entries (only the slots in use). */
  clear(): void {
    for (let i = 0; i < this.n; i++) this.keys[this.eslot[i]!] = -1;
    this.n = 0;
    this.qHead = 0;
    this.qLen = 0;
  }

  /** The home slot of `key`: multiplicative hashing, the product's high bits. */
  slotOf(key: number): number { return Math.imul(key, 0x9e3779b1) >>> this.shift; }

  /** The entry of `key`, or −1. */
  find(key: number): number {
    let slot = this.slotOf(key);
    for (;;) {
      const k = this.keys[slot]!;
      if (k === key) return this.ids[slot]!;
      if (k === -1) return -1;
      slot = (slot + 1) & this.mask;
    }
  }

  /** The entry of `key` at (x, y, z), created with its start values when new ((source, 0) on a proto water source). */
  entry(key: number, x: number, y: number, z: number): number {
    let slot = this.slotOf(key);
    for (;;) {
      const k = this.keys[slot]!;
      if (k === key) return this.ids[slot]!;
      if (k === -1) break;
      slot = (slot + 1) & this.mask;
    }
    if (this.n >= this.ekey.length) {
      this.grow();
      return this.entry(key, x, y, z);
    }
    const e = this.n++;
    this.keys[slot] = key;
    this.ids[slot] = e;
    this.ekey[e] = key;
    this.eslot[e] = slot;
    const source = typeOf(this.reader.protoFluid(x, y, z)) === WATER;
    this.val[e] = source ? VALUE_SOURCE : VALUE_DRY;
    this.dist.fill(DIST_DRY, e * CODES, e * CODES + CODES);
    if (source) this.dist[e * CODES] = 0;
    this.flags[e] = 0;
    this.pullV[e] = VALUE_DRY;
    this.pullD[e] = DIST_DRY;
    return e;
  }

  /** Doubles the table and the entry arrays, rehashing the entries in their order. */
  grow(): void {
    const size = this.keys.length * 2;
    this.keys = new Int32Array(size).fill(-1);
    this.ids = new Int32Array(size);
    this.mask = size - 1;
    this.shift = Math.clz32(size) + 1;
    for (let e = 0; e < this.n; e++) {
      let slot = this.slotOf(this.ekey[e]!);
      while (this.keys[slot] !== -1) slot = (slot + 1) & this.mask;
      this.keys[slot] = this.ekey[e]!;
      this.ids[slot] = e;
      this.eslot[e] = slot;
    }
    const entries = size >> 1;
    this.ekey = widen(this.ekey, entries);
    this.eslot = widen(this.eslot, entries);
    this.val = widen8(this.val, entries);
    this.dist = widen8(this.dist, entries * CODES);
    this.flags = widen8(this.flags, entries);
    this.pullV = widen8(this.pullV, entries);
    this.pullD = widen8(this.pullD, entries);
    // The ring keeps its order, unwrapped to the front.
    const q = new Int32Array(entries);
    const qMask = this.queue.length - 1;
    for (let i = 0; i < this.qLen; i++) q[i] = this.queue[(this.qHead + i) & qMask]!;
    this.queue = q;
    this.qHead = 0;
  }

  push(e: number): void {
    // The ring holds at most every entry once (FLAG_QUEUED), and its length equals the entry capacity.
    this.queue[(this.qHead + this.qLen) & (this.queue.length - 1)] = e;
    this.qLen++;
    this.flags[e] = this.flags[e]! | FLAG_QUEUED;
  }

  derive(w: PermanentWorld, win: Int32Array, box: Int32Array, seeds: Int32Array, nSeeds: number): number {
    this.begin(w, win, box, seeds, nSeeds);
    return this.fixedPoint(w, Infinity);
  }

  get pending(): number { return this.qLen; }

  run(w: PermanentWorld, maxPops: number): number { return this.fixedPoint(w, maxPops); }

  begin(w: PermanentWorld, win: Int32Array, box: Int32Array, seeds: Int32Array, nSeeds: number): void {
    const wx = win[2]! - win[0]!;
    const wz = win[3]! - win[1]!;
    if (wx <= 0 || wz <= 0 || HEIGHT * wx * wz > MAX_KEYS) throw new Error(`PermanentFlow.derive: bad window ${wx} × ${wz}`);
    this.clear();
    const r = this.reader;
    r.inner = w.reader;
    r.x0 = this.x0 = win[0]!;
    r.z0 = this.z0 = win[1]!;
    r.x1 = win[2]!;
    r.z1 = win[3]!;
    this.wx = wx;
    this.wz = wz;
    this.bx0 = box[0]!;
    this.bz0 = box[1]!;
    this.bx1 = box[2]!;
    this.bz1 = box[3]!;
    const bxl = this.bx1 - 1;
    const bzl = this.bz1 - 1;
    for (let i = 0; i < nSeeds; i++) {
      const x = seeds[3 * i]!;
      const y = seeds[3 * i + 1]!;
      const z = seeds[3 * i + 2]!;
      if (!r.inside(x, y, z) || typeOf(r.protoFluid(x, y, z)) !== WATER) continue;
      const gx = x < this.bx0 ? this.bx0 - x : x > bxl ? x - bxl : 0;
      const gz = z < this.bz0 ? this.bz0 - z : z > bzl ? z - bzl : 0;
      if (gx + gz > CAP) continue;
      const e = this.entry(this.keyOf(x, y, z), x, y, z);
      if ((this.flags[e]! & FLAG_QUEUED) === 0) this.push(e);
    }
  }

  /**
   * Water's least fixed point from the queued seeds (the module comment's propagation), at most `maxPops` pops of
   * it; returns the pops.
   */
  fixedPoint(w: PermanentWorld, maxPops: number): number {
    const r = this.reader;
    const out = this.offers;
    const wx = this.wx;
    const wz = this.wz;
    let pops = 0;
    while (this.qLen > 0 && pops < maxPops) {
      pops++;
      const qMask = this.queue.length - 1;
      const e = this.queue[this.qHead]!;
      this.qHead = (this.qHead + 1) & qMask;
      this.qLen--;
      const key = this.ekey[e]!;
      const x = this.x0 + (key % wx);
      const z = this.z0 + (((key / wx) | 0) % wz);
      const y = Y_MIN + ((key / (wx * wz)) | 0);
      // Every Pareto pair offers along its own derivation; the lowest pair's cap flag is the voxel's bit 6.
      let best = DIST_DRY;
      let first = true;
      for (let k = 0; k < CODES; k++) {
        const dk = this.dist[e * CODES + k]!;
        if (dk >= best) continue;
        best = dk;
        const ret = OFFERS(r, x, y, z, k, dk, out);
        if (first) {
          const flags = this.flags[e]! & ~FLAG_QUEUED;
          this.flags[e] = (ret & OFFERS_CAP) !== 0 ? flags | FLAG_UNSETTLED : flags & ~FLAG_UNSETTLED;
          first = false;
        }
        const count = ret & OFFERS_COUNT;
        for (let o = 0; o < count * 5; o += 5) {
          const tx = x + out[o]!;
          const ty = y + out[o + 1]!;
          const tz = z + out[o + 2]!;
          if (w.lava(tx, ty, tz)) continue;
          const v = out[o + 3]!;
          const d = out[o + 4]!;
          const pull = !w.permanent(tx, ty, tz);
          const passes = w.passes(tx, ty, tz);
          if (!pull && !passes) continue;
          const t = this.entry(this.keyOf(tx, ty, tz), tx, ty, tz);
          if (pull && (v < this.pullV[t]! || (v === this.pullV[t]! && d < this.pullD[t]!))) {
            this.pullV[t] = v;
            this.pullD[t] = d;
          }
          if (!passes) continue;
          let least = DIST_DRY;
          for (let j = 0; j <= v; j++) if (this.dist[t * CODES + j]! < least) least = this.dist[t * CODES + j]!;
          if (d >= least) continue;
          this.dist[t * CODES + v] = d;
          if (v < this.val[t]!) this.val[t] = v;
          if ((this.flags[t]! & FLAG_QUEUED) === 0) this.push(t);
        }
      }
      if (first) this.flags[e] = this.flags[e]! & ~FLAG_QUEUED;
    }
    return pops;
  }

  /** The entry of (x, y, z) inside the box, or −1. */
  at(x: number, y: number, z: number): number {
    if (x < this.bx0 || x >= this.bx1 || z < this.bz0 || z >= this.bz1 || !this.reader.inside(x, y, z)) return -1;
    return this.n === 0 ? -1 : this.find(this.keyOf(x, y, z));
  }

  derivedByte(x: number, y: number, z: number): number {
    const e = this.at(x, y, z);
    return e < 0 || this.val[e]! >= VALUE_DRY ? -1 : byteOf(this.val[e]!, (this.flags[e]! & FLAG_UNSETTLED) !== 0);
  }

  pullByte(x: number, y: number, z: number): number {
    const e = this.at(x, y, z);
    return e < 0 || this.pullV[e]! >= VALUE_DRY ? -1 : byteOf(this.pullV[e]!, false);
  }

  pullCode(x: number, y: number, z: number): number {
    const e = this.at(x, y, z);
    return e < 0 ? VALUE_DRY : this.pullV[e]!;
  }

  forEachInBox(fn: (x: number, y: number, z: number, derived: number, pullCode: number, pullByte: number) => void): void {
    const wx = this.wx;
    const wz = this.wz;
    for (let e = 0; e < this.n; e++) {
      const v = this.val[e]!;
      const pv = this.pullV[e]!;
      if (v >= VALUE_DRY && pv >= VALUE_DRY) continue;
      const key = this.ekey[e]!;
      const x = this.x0 + (key % wx);
      const z = this.z0 + (((key / wx) | 0) % wz);
      if (x < this.bx0 || x >= this.bx1 || z < this.bz0 || z >= this.bz1) continue;
      const y = Y_MIN + ((key / (wx * wz)) | 0);
      fn(x, y, z, v >= VALUE_DRY ? -1 : byteOf(v, (this.flags[e]! & FLAG_UNSETTLED) !== 0), pv, pv >= VALUE_DRY ? -1 : byteOf(pv, false));
    }
  }
}

function widen(a: Int32Array, length: number): Int32Array { const b = new Int32Array(length); b.set(a); return b; }
function widen8(a: Uint8Array, length: number): Uint8Array { const b = new Uint8Array(length); b.set(a); return b; }

/** A permanent derivation (one per sim worker or caller, reused; its tables grow by doubling). */
export function createPermanentFlow(): PermanentFlow {
  return new Flow(1 << 12);
}
