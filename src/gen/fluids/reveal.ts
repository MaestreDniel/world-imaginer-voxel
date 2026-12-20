/**
 * The natural reveal's gen side (SP7b spec §3.2-§3.5, D16-D19): which voxels a spring's flow adds and at which hop
 * the flow reaches each, computed in D from the proto only, so a revealed fall ends exactly in the generated state.
 * - **The springs** (§3.4, D18): found by their shape among D's proto source seeds (every spring is a seed, since its
 *   outlet is dry), with no change to T or its stage version: an `AIR` voxel with cave byte 0 holding exactly
 *   `WATER_SOURCE` or `LAVA_SOURCE` (no level, not falling), the voxels above and below not passable, exactly three
 *   horizontal sides not passable and the fourth (the outlet) passable with no proto fluid. These are the voxels T's
 *   `accepts` guarantees (`springs.ts`); aquifer lava is tagged, so untagged lava of that shape is always a spring.
 *   Two adjacent springs ("two-faced") fail the shape (their flow shows complete; `A5.adjacentSprings` counts them);
 *   an untagged notch of sky-open water of the same shape would be a false hit, measured by `F4.springFalseHits`.
 * - **The arrival** (§3.2, D16): `arrivalTable` runs a layered breadth-first count per spring column over the
 *   settle's states, from the springs alone (standing water is not consulted: a spring state dominated by standing
 *   water reaches only standing voxels, which hold no entry). Round 0 holds the column's springs of the type as
 *   sources; round r + 1 applies `ruleOffers` once to every voxel that improved in round r, at the value it held at the
 *   round's start (a value improved during a round is processed in the next, never early), and an offer is accepted when
 *   it is below the value the column gave the voxel so far (the settle's acceptance, restricted to one spring column).
 *   Only the springs of K's 3 × 3 have an offset to be named by: the settle's window is wider (SP7f), and water a spring
 *   farther out brings gets no entry. Nor does a voxel on K's border take one from a spring column that the neighbour
 *   meshing it has outside its own 3 × 3 (SP7f spec §6.4): T keeps a spring's run off it, but two springs side by side can
 *   make a source neither run had. Such a voxel shows complete and counts in `RevealOut.dropped`, as one past the last hop.
 *   A voxel's arrival hop is the first round a state of the column is accepted there.
 *   Water runs, then lava; spring columns in world-key order (cz, then cx), so a tie keeps the lower key's column; two
 *   columns reaching one voxel are linked. A voxel whose final type is lava takes lava's candidate only (a contact is
 *   animated at the lava's arrival, §3.2).
 * - **Reads.** Every read is through `SettleSource` at world voxels inside its window (x0 ≤ x < x1, z0 ≤ z < z1,
 *   y −64 … 319); outside it a voxel is not passable and is never read, as the settle's reader (rulings R7), which
 *   the arrival reads through (`SettleWindowReader`, SP7b rulings P16); what lies beyond is what the settle took for it
 *   (`far`, SP7f spec §6.3), so both make the same offers, and one outside the window is dropped. Passability is
 *   `isPassable` over `modes` (`FLUID_MODE`).
 * Follows the gen determinism rules; allocation-free once the scratch has grown.
 */
import { HEIGHT, MIN_Y, REVEAL_ENTRIES_MAX, REVEAL_HEADER_WORDS, REVEAL_HOP_BITS } from '../../core/constants';
import { packRevealEntry, revealOffsetOf, revealPairBit } from '../../core/revealEntry';
import { FLUID_LAVA, FLUID_WATER, NO_FLUID, fluidType, packFluid } from '../../world/blocks/fluid';
import { FLUID_VALUE_DRY, FLUID_VALUE_SOURCE, OFFER_STRIDE, isPassable, ruleOffers } from '../../world/blocks/fluidRules';
import { AIR, FLUID_MODE } from '../../world/blocks/index';
import { createSettleWindowReader } from './settle';
import type { SettleOutside, SettleSource, SettleWindowReader } from './settle';

// Imported values are read through top-level aliases (hot modules: vitest turns an import binding into a getter).
const Y_MIN = MIN_Y;
const Y_SPAN = HEIGHT;
const Y_END = Y_MIN + Y_SPAN;
const AIR_STATE = AIR;
const MODES = FLUID_MODE;
const PASSABLE = isPassable;
const DRY_BYTE = NO_FLUID;
const WATER = FLUID_WATER;
const LAVA = FLUID_LAVA;
const pack = packFluid;
/** The two spring bytes: a still source of each type (level 0, not falling, settled). */
const WATER_SPRING = pack(WATER, 0, false, false);
const LAVA_SPRING = pack(LAVA, 0, false, false);
/** The horizontal sides in `FACES` order (N −z, E +x, S +z, W −x), as `springs.ts`' directions. */
const SIDE_DX = [0, 1, 0, -1] as const;
const SIDE_DZ = [-1, 0, 1, 0] as const;

/** Whether world voxel (x, y, z) is passable, false outside the window (never read there). */
function passableAt(src: SettleSource, modes: ArrayLike<number>, x: number, y: number, z: number): boolean {
  if (x < src.x0 || x >= src.x1 || z < src.z0 || z >= src.z1 || y < Y_MIN || y >= Y_END) return false;
  return PASSABLE(src.block(x, y, z), modes);
}

/**
 * The outlet's side 0-3 (`FACES` order N, E, S, W) when world voxel (x, y, z) is a spring by §3.4's shape, else −1:
 * block `AIR`, cave byte 0, proto fluid exactly `WATER_SOURCE` or `LAVA_SOURCE`, the voxels above and below not
 * passable, exactly three horizontal sides not passable and the fourth passable with no proto fluid. A voxel outside
 * `src`'s window is not a spring.
 */
export function springOutlet(src: SettleSource, x: number, y: number, z: number, modes: ArrayLike<number> = MODES): number {
  if (x < src.x0 || x >= src.x1 || z < src.z0 || z >= src.z1 || y < Y_MIN || y >= Y_END) return -1;
  if (src.block(x, y, z) !== AIR_STATE || src.cave(x, y, z) !== 0) return -1;
  const f = src.fluid(x, y, z);
  if (f !== WATER_SPRING && f !== LAVA_SPRING) return -1;
  if (passableAt(src, modes, x, y + 1, z) || passableAt(src, modes, x, y - 1, z)) return -1;
  let outlet = -1;
  for (let d = 0; d < 4; d++) {
    const ox = x + SIDE_DX[d]!;
    const oz = z + SIDE_DZ[d]!;
    if (!passableAt(src, modes, ox, y, oz)) continue;
    if (outlet >= 0 || src.fluid(ox, y, oz) !== DRY_BYTE) return -1;
    outlet = d;
  }
  return outlet;
}

/**
 * The seeds (settle-packed keys `((y + 64)·W + (z − z0))·W + (x − x0)`, W = x1 − x0, as `settleWindow`'s) that are
 * springs by `springOutlet`, ascending and each once, into `out`; returns their count. Allocation-free: `out` is sized
 * by the caller (a RangeError when it is too short).
 */
export function findSprings(src: SettleSource, seeds: Int32Array, nSeeds: number, out: Int32Array): number {
  const w = src.x1 - src.x0;
  let n = 0;
  for (let i = 0; i < nSeeds; i++) {
    const key = seeds[i]!;
    const x = src.x0 + (key % w);
    const z = src.z0 + (((key / w) | 0) % w);
    const y = Y_MIN + ((key / (w * w)) | 0);
    if (springOutlet(src, x, y, z) < 0) continue;
    // Insertion into the sorted prefix (springs are few: a window rarely holds more than a handful).
    let j = n;
    while (j > 0 && out[j - 1]! > key) j--;
    if (j > 0 && out[j - 1] === key) continue;
    if (n >= out.length) throw new RangeError(`findSprings: out holds ${out.length} springs, more were found`);
    for (let k = n; k > j; k--) out[k] = out[k - 1]!;
    out[j] = key;
    n++;
  }
  return n;
}

// The arrival (SP7b spec §3.2, D16).
const ENTRIES_MAX = REVEAL_ENTRIES_MAX;
const HOP_BITS = REVEAL_HOP_BITS;
/** The latest hop an entry holds (1,023). */
const HOP_MAX = (1 << HOP_BITS) - 1;
const PACK_ENTRY = packRevealEntry;
const OFFSET_OF = revealOffsetOf;
const PAIR_BIT = revealPairBit;
const typeOf = fluidType;
const OFFERS = ruleOffers;
const STRIDE = OFFER_STRIDE;
/** The count in `ruleOffers`' return (bit 4: offers that depend on unknown voxels). */
const OFFERS_COUNT = 15;
const VALUE_SOURCE = FLUID_VALUE_SOURCE;
const NEW_READER = createSettleWindowReader;
const VALUE_DRY = FLUID_VALUE_DRY;

/**
 * One column's reveal table before packing (SP7b spec §3.5): `entries[0 … count)` sorted by column voxel index (each
 * `packRevealEntry(index, hop, offset)`), `truncated` when more than `REVEAL_ENTRIES_MAX` entries were found (then
 * `count` is 0: the flow shows complete), and the link mask of the offset pairs (i < j) whose spring columns both reach
 * a voxel of the column, bit `revealPairBit(i, j)`: bits 0-31 in `links` (unsigned), 32-35 in `linksHi`. `dropped` counts
 * the flow voxels no entry may name (`arrivalTable`'s doc), truncated or not: they show complete.
 */
export interface RevealOut {
  readonly entries: Uint32Array;
  count: number;
  truncated: boolean;
  links: number;
  linksHi: number;
  dropped: number;
}

/** An empty `RevealOut` whose `entries` hold `REVEAL_ENTRIES_MAX` + 1 words. */
export function createRevealOut(): RevealOut {
  return { entries: new Uint32Array(ENTRIES_MAX + 1), count: 0, truncated: false, links: 0, linksHi: 0, dropped: 0 };
}

const HEADER_WORDS = REVEAL_HEADER_WORDS;
/** Header word 0's truncated flag (bit 16; the count in bits 0-15). */
const TRUNCATED_BIT = 1 << 16;

/**
 * The reveal slot's words of `out` (SP7b spec §3.5) into `words` (a RangeError when it holds fewer than 3 + `out.count`):
 * header word 0 the count in bits 0-15 and `truncated` in bit 16, words 1-2 the link mask (`links`, then `linksHi`),
 * then the `count` entries in order. Returns the length written, 3 + `out.count`.
 */
export function packRevealWords(out: RevealOut, words: Uint32Array): number {
  const n = HEADER_WORDS + out.count;
  if (words.length < n) throw new RangeError(`packRevealWords: ${words.length} words hold no ${n}-word table`);
  words[0] = out.count | (out.truncated ? TRUNCATED_BIT : 0);
  words[1] = out.links;
  words[2] = out.linksHi;
  const e = out.entries;
  for (let i = 0; i < out.count; i++) words[HEADER_WORDS + i] = e[i]!;
  return n;
}

/** The arrival's reusable state: open-addressing tables keyed by the settle-packed position, grown by doubling. */
export interface RevealScratch {
  /** The table's slots (a power of two, at least 16). */
  readonly capacity: number;
}

/**
 * The scratch behind `RevealScratch`: one spring column's states at a time (an open-addressing table, linear probing,
 * load ≤ 1/2, from the packed position to an entry index; per entry the column's least value, the arrival round
 * and the round it was last queued for), the double-buffered frontier with its start-of-round snapshot of the states,
 * and per flow voxel its candidate (hop, offset) and the spring columns that reach it.
 */
class Scratch implements RevealScratch {
  readonly reader: SettleWindowReader = NEW_READER();
  /** `ruleOffers`' output: at most 9 offers. */
  readonly offers = new Int32Array(9 * STRIDE);
  keys: Int32Array;
  ids: Int32Array;
  mask: number;
  /** 32 − log2(table size): the hash keeps the product's high bits. */
  shift: number;
  n = 0;
  ekey: Int32Array;
  eslot: Int32Array;
  /** Per entry, the column's least value there (`VALUE_DRY`: none). */
  value: Uint8Array;
  /** The round the column first reached the entry (−1 never). */
  round: Int32Array;
  /** The round the entry was last queued for (−1 never): an entry joins a round's frontier once. */
  stamp: Int32Array;
  frontier: Int32Array;
  next: Int32Array;
  /** The frontier's values at its round's start, by frontier position. */
  snap: Uint8Array;
  candHop: Int32Array = new Int32Array(64);
  candOff: Uint8Array = new Uint8Array(64);
  reach: Uint16Array = new Uint16Array(64);
  width = 0;
  x0 = 0;
  z0 = 0;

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
    this.value = new Uint8Array(entries);
    this.round = new Int32Array(entries);
    this.stamp = new Int32Array(entries);
    this.frontier = new Int32Array(entries);
    this.next = new Int32Array(entries);
    this.snap = new Uint8Array(entries);
  }

  get capacity(): number { return this.keys.length; }

  keyOf(x: number, y: number, z: number): number { return ((y - Y_MIN) * this.width + (z - this.z0)) * this.width + (x - this.x0); }

  /** Empties the table and the entries (only the slots in use). */
  clear(): void {
    for (let i = 0; i < this.n; i++) this.keys[this.eslot[i]!] = -1;
    this.n = 0;
  }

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

  /** The entry of `key`, created unreached (dry, round −1) when new. */
  entry(key: number): number {
    let slot = this.slotOf(key);
    for (;;) {
      const k = this.keys[slot]!;
      if (k === key) return this.ids[slot]!;
      if (k === -1) break;
      slot = (slot + 1) & this.mask;
    }
    if (this.n >= this.ekey.length) {
      this.grow();
      return this.entry(key);
    }
    const e = this.n++;
    this.keys[slot] = key;
    this.ids[slot] = e;
    this.ekey[e] = key;
    this.eslot[e] = slot;
    this.value[e] = VALUE_DRY;
    this.round[e] = -1;
    this.stamp[e] = -1;
    return e;
  }

  /** Doubles the table and the entry arrays, rehashing the entries in their order (the frontiers keep theirs). */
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
    this.value = widen8(this.value, entries);
    this.round = widen(this.round, entries);
    this.stamp = widen(this.stamp, entries);
    this.frontier = widen(this.frontier, entries);
    this.next = widen(this.next, entries);
    this.snap = widen8(this.snap, entries);
  }

  /** Sizes the per-flow-voxel candidates for `n` voxels and resets them (no candidate, no column reaching). */
  resetCandidates(n: number): void {
    if (this.candHop.length < n) {
      let size = this.candHop.length;
      while (size < n) size *= 2;
      this.candHop = new Int32Array(size);
      this.candOff = new Uint8Array(size);
      this.reach = new Uint16Array(size);
    }
    this.candHop.fill(-1, 0, n);
    this.reach.fill(0, 0, n);
  }
}

function widen(a: Int32Array, length: number): Int32Array { const b = new Int32Array(length); b.set(a); return b; }
function widen8(a: Uint8Array, length: number): Uint8Array { const b = new Uint8Array(length); b.set(a); return b; }

/** An arrival scratch whose table starts at `capacity` slots (a power of two at least 16; grown by doubling). */
export function createRevealScratch(capacity = 1 << 12): RevealScratch {
  return new Scratch(capacity);
}

/**
 * Spring column `offset`'s layered count of `type` (§3.2) into the scratch's table: round 0 holds the column's springs
 * of the type as sources; returns the states processed (`ruleOffers` calls), 0 when the column holds no such spring.
 */
function columnRounds(type: number, offset: number, sc: Scratch, springs: Int32Array, nSprings: number, box: Int32Array): number {
  sc.clear();
  const w = sc.width;
  const r0 = sc.reader;
  const kx = box[0]! >> 4;
  const kz = box[1]! >> 4;
  let nFront = 0;
  for (let i = 0; i < nSprings; i++) {
    const key = springs[i]!;
    const x = sc.x0 + (key % w);
    const z = sc.z0 + (((key / w) | 0) % w);
    const y = Y_MIN + ((key / (w * w)) | 0);
    const dx = (x >> 4) - kx;
    const dz = (z >> 4) - kz;
    // A spring outside K's 3 × 3 has no offset (the packing would alias another column's).
    if (dx < -1 || dx > 1 || dz < -1 || dz > 1) continue;
    if (OFFSET_OF(dx, dz) !== offset || typeOf(r0.protoFluid(x, y, z)) !== type) continue;
    const e = sc.entry(key);
    if (sc.stamp[e] === 0) continue;
    sc.value[e] = VALUE_SOURCE;
    sc.round[e] = 0;
    sc.stamp[e] = 0;
    sc.frontier[nFront++] = e;
  }
  const out = sc.offers;
  let states = 0;
  let r = 0;
  while (nFront > 0) {
    // The frontier's values as they stood when round r began: those improved during the round wait for the next.
    for (let i = 0; i < nFront; i++) sc.snap[i] = sc.value[sc.frontier[i]!]!;
    let nNext = 0;
    const accepted = r + 1;
    for (let i = 0; i < nFront; i++) {
      const key = sc.ekey[sc.frontier[i]!]!;
      const x = sc.x0 + (key % w);
      const z = sc.z0 + (((key / w) | 0) % w);
      const y = Y_MIN + ((key / (w * w)) | 0);
      states++;
      const count = OFFERS(type, r0, x, y, z, sc.snap[i]!, out) & OFFERS_COUNT;
      for (let o = 0; o < count * STRIDE; o += STRIDE) {
        const tx = x + out[o]!;
        const tz = z + out[o + 2]!;
        if (tx < sc.x0 || tx >= sc.x0 + w || tz < sc.z0 || tz >= sc.z0 + w) continue;
        const t = sc.entry(sc.keyOf(tx, y + out[o + 1]!, tz));
        const v = out[o + 3]!;
        if (v >= sc.value[t]!) continue;
        sc.value[t] = v;
        if (sc.round[t]! < 0) sc.round[t] = accepted;
        if (sc.stamp[t] !== accepted) {
          sc.stamp[t] = accepted;
          sc.next[nNext++] = t;
        }
      }
    }
    const swap = sc.frontier;
    sc.frontier = sc.next;
    sc.next = swap;
    nFront = nNext;
    r = accepted;
  }
  return states;
}

/**
 * K's reveal table (SP7b spec §3.2, §3.5, D16) into `out`: for each phase-2-only voxel of the box (`flowKeys[0 …
 * nFlow)`, settle-packed as `settleWindow`'s seeds over the window `src`, in the settle's flow-sink order, which is
 * ascending, with `flowTypes` their final types) the least arrival hop over the spring columns of `springs[0 …
 * nSprings)` (settle-packed, any order) holding its type, with that column's 3 × 3 offset from K; ties go to the
 * column with the lower world key (cz, then cx). `box` is K, `[16·cx, 16·cz, 16·cx + 16, 16·cz + 16]` (a RangeError
 * otherwise). A spring column gives no entry (and no link) at a voxel a neighbour meshes whose own 3 × 3 does not hold it
 * (SP7f spec §6.4): one at dx −1 none at local x 15, at dx +1 none at local x 0, z the same; nor at a hop past `HOP_MAX`.
 * A flow voxel left with no entry counts in `dropped`: its springs are those, or lie outside the 3 × 3. More than
 * `REVEAL_ENTRIES_MAX` entries set `truncated` and leave `count` 0; the links are recorded either way. `far` is what the
 * settle that gave the flow read outside the window (`SettleScratch.endedOn`; 'rock' without one). Returns the states
 * processed (`ruleOffers` calls over every spring column and both types).
 */
export function arrivalTable(
  src: SettleSource, springs: Int32Array, nSprings: number, box: Int32Array, flowKeys: Int32Array, flowTypes: Uint8Array,
  nFlow: number, out: RevealOut, s: RevealScratch, modes: ArrayLike<number> = MODES, far: SettleOutside = 'rock',
): number {
  const bx0 = box[0]!;
  const bz0 = box[1]!;
  if ((bx0 & 15) !== 0 || (bz0 & 15) !== 0 || box[2]! - bx0 !== 16 || box[3]! - bz0 !== 16) {
    throw new RangeError(`arrivalTable: the box must be one column, got [${box[0]}, ${box[1]}, ${box[2]}, ${box[3]}]`);
  }
  const sc = s as Scratch;
  sc.reader.bind(src, modes, far);
  sc.width = src.x1 - src.x0;
  sc.x0 = src.x0;
  sc.z0 = src.z0;
  sc.resetCandidates(nFlow);
  const w = sc.width;
  let links = 0;
  let linksHi = 0;
  let states = 0;
  for (let pass = 0; pass < 2; pass++) {
    const type = pass === 0 ? WATER : LAVA;
    // Offsets ascend with the world key (cz, then cx) inside K's 3 × 3.
    for (let offset = 0; offset < 9; offset++) {
      const processed = columnRounds(type, offset, sc, springs, nSprings, box);
      if (processed === 0) continue;
      states += processed;
      const dx = (offset % 3) - 1;
      const dz = ((offset / 3) | 0) - 1;
      /** K's local x and z this column names no voxel at (16: none). */
      const barX = dx === 0 ? 16 : dx < 0 ? 15 : 0;
      const barZ = dz === 0 ? 16 : dz < 0 ? 15 : 0;
      for (let i = 0; i < nFlow; i++) {
        if (flowTypes[i] !== type) continue;
        const key = flowKeys[i]!;
        const e = sc.find(key);
        if (e < 0) continue;
        const hop = sc.round[e]!;
        if (hop < 0 || hop > HOP_MAX) continue;
        if (sc.x0 + (key % w) - bx0 === barX || sc.z0 + (((key / w) | 0) % w) - bz0 === barZ) continue;
        // Strictly earlier: a tie keeps the column found first, the lower world key.
        if (sc.candHop[i]! < 0 || hop < sc.candHop[i]!) {
          sc.candHop[i] = hop;
          sc.candOff[i] = offset;
        }
        const reach = sc.reach[i]!;
        for (let j = 0; j < offset; j++) {
          if ((reach & (1 << j)) === 0) continue;
          const bit = PAIR_BIT(j, offset);
          if (bit < 32) links |= 1 << bit;
          else linksHi |= 1 << (bit - 32);
        }
        sc.reach[i] = reach | (1 << offset);
      }
    }
  }
  let count = 0;
  for (let i = 0; i < nFlow; i++) if (sc.candHop[i]! >= 0) count++;
  out.truncated = count > ENTRIES_MAX;
  out.links = links >>> 0;
  out.linksHi = linksHi;
  out.dropped = nFlow - count;
  if (out.truncated) {
    out.count = 0;
    return states;
  }
  let n = 0;
  for (let i = 0; i < nFlow; i++) {
    const hop = sc.candHop[i]!;
    if (hop < 0) continue;
    const key = flowKeys[i]!;
    const x = sc.x0 + (key % w);
    const z = sc.z0 + (((key / w) | 0) % w);
    const y = Y_MIN + ((key / (w * w)) | 0);
    out.entries[n++] = PACK_ENTRY(((y - Y_MIN) << 8) | ((z - bz0) << 4) | (x - bx0), hop, sc.candOff[i]!);
  }
  out.count = n;
  return states;
}
