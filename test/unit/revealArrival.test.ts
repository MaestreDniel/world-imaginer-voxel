/**
 * The arrival hop per spring column, its tie-break and links (SP7b spec §3.2, §3.5, D16; `src/gen/fluids/reveal.ts`'
 * `arrivalTable`, `src/core/revealEntry.ts`). Hand-built windows (world x, z −40 … 55, every y): the springs come from
 * `findSprings` over the window's proto fluid voxels and the flow voxels from the two-phase settle over the same window
 * and box (`settleWindow` with the springs, its flow sink), so `arrivalTable` is fed exactly what D feeds it. K is the
 * column (0, 0), box [0, 0, 16, 16]. Hops are pinned by hand from §3.2's rounds: a spring is round 0, each fall block
 * and each sideways step one round.
 */
import { describe, expect, test } from 'vitest';
import {
  MIN_Y, REVEAL_ENTRIES_MAX, REVEAL_HEADER_WORDS, REVEAL_HOP_BITS, REVEAL_HOP_SHIFT, REVEAL_INDEX_BITS, REVEAL_OFFSET_SHIFT,
  REVEAL_SPILL_BIT, REVEAL_TICKS_LAVA,
} from '../../src/core/constants';
import {
  packRevealEntry, revealEntryHop, revealEntryIndex, revealEntryOffset, revealOffsetOf, revealPairBit,
} from '../../src/core/revealEntry';
import { arrivalTable, createRevealOut, createRevealScratch, findSprings, springOutlet, type RevealOut } from '../../src/gen/fluids/reveal';
import { createSettleScratch, createSettleWindowReader, settleWindow, type SettleSource } from '../../src/gen/fluids/settle';
import { FLUID_LAVA, FLUID_WATER, fluidFalling, fluidLevel, fluidType, LAVA_SOURCE, NO_FLUID, WATER_SOURCE } from '../../src/world/blocks/fluid';
import { OFFER_STRIDE, ruleOffers } from '../../src/world/blocks/fluidRules';
import { AIR, FLUID_MODE, STONE } from '../../src/world/blocks/index';
import { LONG_RUN_FIRST, LONG_RUN_WEST, longRun } from '../harness/longRun';

const X0 = -40;
const X1 = 56;
const W = X1 - X0;
const K = Int32Array.of(0, 0, 16, 16);
const CENTRE = revealOffsetOf(0, 0);

/** The settle's packed key of world voxel (x, y, z) in the window. */
const keyOf = (x: number, y: number, z: number): number => ((y - MIN_Y) * W + (z - X0)) * W + (x - X0);
const posOf = (key: number): [number, number, number] => [X0 + (key % W), MIN_Y + Math.floor(key / (W * W)), X0 + (Math.floor(key / W) % W)];
const at = (x: number, y: number, z: number): string => `${x},${y},${z}`;

interface Cell { block: number; fluid: number }

/** A hand-built window: `base(x, y, z)` everywhere with no fluid, then the set cells. */
class Hand {
  readonly cells = new Map<number, Cell>();
  readonly base: (x: number, y: number, z: number) => number;
  constructor(base: (x: number, y: number, z: number) => number) { this.base = base; }
  set(x: number, y: number, z: number, block: number, fluid = NO_FLUID): this {
    this.cells.set(keyOf(x, y, z), { block, fluid });
    return this;
  }
  stone(...xyz: Array<[number, number, number]>): this {
    for (const [x, y, z] of xyz) this.set(x, y, z, STONE);
    return this;
  }
  /** Dry air from y0 to y1 (inclusive) at (x, z). */
  air(x: number, z: number, y0: number, y1: number): this {
    for (let y = y0; y <= y1; y++) this.set(x, y, z, AIR);
    return this;
  }
  /**
   * A spring of `fluid` at (x, y, z) with its outlet toward (dx, dz): the spring voxel, and stone above, below and on
   * its three other sides.
   */
  spring(x: number, y: number, z: number, dx: number, dz: number, fluid = WATER_SOURCE): this {
    this.set(x, y, z, AIR, fluid).stone([x, y + 1, z], [x, y - 1, z]);
    for (const [sx, sz] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) if (sx !== dx || sz !== dz) this.stone([x + sx, y, z + sz]);
    return this;
  }
  get src(): SettleSource {
    const cells = this.cells;
    const base = this.base;
    return {
      x0: X0, z0: X0, x1: X1, z1: X1,
      block: (x, y, z) => cells.get(keyOf(x, y, z))?.block ?? base(x, y, z),
      fluid: (x, y, z) => cells.get(keyOf(x, y, z))?.fluid ?? NO_FLUID,
      cave: () => 0,
    };
  }
  /** Every proto fluid voxel, ascending (the settle's seeds: it pushes those holding the type it runs). */
  seeds(): Int32Array {
    return Int32Array.from([...this.cells].filter(([, c]) => c.fluid !== NO_FLUID).map(([k]) => k)).sort();
  }
}

/** Stone at y ≤ `top`, air above. */
const plane = (top: number) => (_x: number, y: number): number => (y <= top ? STONE : AIR);

interface Run {
  springs: Int32Array;
  flowKeys: Int32Array;
  flowTypes: Uint8Array;
  settled: Map<number, number>;
  out: RevealOut;
  states: number;
}

/**
 * D's inputs and the table: `findSprings` over the proto fluid voxels, the two-phase settle over `box` (its changed
 * bytes, and its flow sink), then `arrivalTable` with the springs in `order`'s order.
 */
function run(h: Hand, box: Int32Array = K, order: (springs: Int32Array) => Int32Array = (s) => s): Run {
  const src = h.src;
  const seeds = h.seeds();
  const found = new Int32Array(64);
  const springs = found.slice(0, findSprings(src, seeds, seeds.length, found));
  const settled = new Map<number, number>();
  const fk: number[] = [];
  const ft: number[] = [];
  const pops = settleWindow(src, seeds, seeds.length, box, { set: (x, y, z, byte) => settled.set(keyOf(x, y, z), byte) },
    createSettleScratch(), () => false, FLUID_MODE, springs, springs.length, { flow: (x, y, z, type) => { fk.push(keyOf(x, y, z)); ft.push(type); } });
  expect(pops).toBeGreaterThanOrEqual(0);
  const out = createRevealOut();
  const flowKeys = Int32Array.from(fk);
  const flowTypes = Uint8Array.from(ft);
  const list = order(springs.slice());
  const states = arrivalTable(src, list, list.length, box, flowKeys, flowTypes, flowKeys.length, out, createRevealScratch());
  return { springs, flowKeys, flowTypes, settled, out, states };
}

/** The table's entries as world voxel → [hop, offset], checking they ascend by index. */
function entriesOf(out: RevealOut, box: Int32Array = K): Map<string, [number, number]> {
  const m = new Map<string, [number, number]>();
  let last = -1;
  for (let i = 0; i < out.count; i++) {
    const e = out.entries[i]!;
    const index = revealEntryIndex(e);
    expect(index, 'entries ascend by index').toBeGreaterThan(last);
    last = index;
    m.set(at(box[0]! + (index & 15), (index >> 8) + MIN_Y, box[1]! + ((index >> 4) & 15)), [revealEntryHop(e), revealEntryOffset(e)]);
  }
  return m;
}

const sorted = (m: Map<string, [number, number]>): Record<string, [number, number]> => Object.fromEntries([...m].sort(([a], [b]) => (a < b ? -1 : 1)));
const inK = (x: number, z: number): boolean => x >= 0 && x < 16 && z >= 0 && z < 16;

/** Every listed voxel is flow and every flow voxel is listed (no flow voxel unreached by the springs). */
function expectAllFlowListed(r: Run): void {
  expect(r.out.truncated).toBe(false);
  expect(r.out.count).toBe(r.flowKeys.length);
  expect(r.out.dropped).toBe(0);
}

// --- The fixtures -------------------------------------------------------------------------------------------------

/**
 * A straight fall (the fixture Tasks 13 and 14 reuse): a spring at (7, 100, 8) of K, its outlet east, its other three
 * sides, the block above and the block below stone, air elsewhere above a stone plane at y 89.
 */
const straightFall = (fluid = WATER_SOURCE): Hand => new Hand(plane(89)).spring(7, 100, 8, 1, 0, fluid);

/** The straight fall's entries: the outlet hop 1, the fall y 99 … 91 hop 1 + k, the landing 11, the spill 11 + m. */
function straightFallExpected(radius: number): Map<string, [number, number]> {
  const m = new Map<string, [number, number]>();
  m.set(at(8, 100, 8), [1, CENTRE]);
  for (let k = 1; k <= 9; k++) m.set(at(8, 100 - k, 8), [1 + k, CENTRE]);
  for (let x = 0; x < 16; x++) for (let z = 0; z < 16; z++) {
    const d = Math.abs(x - 8) + Math.abs(z - 8);
    if (d <= radius) m.set(at(x, 90, z), [11 + d, CENTRE]);
  }
  return m;
}

/** A spill down a slope: a spring at (4, 100, 8) on a stone floor at y 99, a 1 × 1 shaft 3 east of its outlet. */
const slope = (): Hand => new Hand(plane(99)).spring(4, 100, 8, 1, 0).air(8, 8, 96, 99);

/**
 * A corridor at y 90 … 95 along z 8 from x 0 to `xEnd` (stone around, a stone plane at y 89), a lake of two proto water
 * sources at x 0 and 1 whose flowing rim runs x 2 … 8 (levels 1 … 7), and a spring in the corridor's north wall at
 * (6, 92, 7) whose outlet (6, 92, 8) falls onto the rim at (6, 90, 8).
 */
function corridor(xEnd: number): Hand {
  const h = new Hand((x, y, z) => (y <= 89 || (y <= 95 && !(z === 8 && x >= 0 && x <= xEnd)) ? STONE : AIR));
  return h.set(0, 90, 8, AIR, WATER_SOURCE).set(1, 90, 8, AIR, WATER_SOURCE).set(6, 92, 7, AIR, WATER_SOURCE);
}

/** Two springs in one column: A at (3, 100, 8) east, B at (12, 100, 8) west; landings (4, 90, 8) and (11, 90, 8). */
const twoInOne = (): Hand => new Hand(plane(89)).spring(3, 100, 8, 1, 0).spring(12, 100, 8, -1, 0);

/** K's spring A at (9, 100, 8) east (landing (10, 90, 8)) and the +x column's B at (19, 100, 8) west (landing 18). */
const twoColumnsEast = (): Hand => new Hand(plane(89)).spring(9, 100, 8, 1, 0).spring(19, 100, 8, -1, 0);
/** K's spring A at (6, 100, 8) west (landing (5, 90, 8)) and the −x column's B at (−4, 100, 8) east (landing −3). */
const twoColumnsWest = (): Hand => new Hand(plane(89)).spring(6, 100, 8, -1, 0).spring(-4, 100, 8, 1, 0);

/** A lava spring at (3, 100, 8) east (landing (4, 90, 8)) and a water spring at (10, 100, 8) west (landing 9). */
const springContact = (): Hand => new Hand(plane(89)).spring(3, 100, 8, 1, 0, LAVA_SOURCE).spring(10, 100, 8, -1, 0);
/** The same water spring beside one proto lava source on the plane at (4, 90, 8) (standing lava, no spring). */
const standingContact = (): Hand => new Hand(plane(89)).set(4, 90, 8, AIR, LAVA_SOURCE).spring(10, 100, 8, -1, 0);

/**
 * A boundary case: stone at y ≤ 95, air above; a shaft (x0, 90 … 93, z0) whose top (x0, 93, z0) is the outlet of a
 * water spring at (sx, 93, sz) beside it, and a corridor of `path` cells at y 90 from the shaft's foot (the landing).
 * Hops: the outlet 1, the shaft 2 and 3, the landing 4, path cell i (1-based) 4 + i.
 */
interface Boundary { spring: [number, number]; landing: [number, number]; path: Array<[number, number]> }
function boundaryHand(b: Boundary): Hand {
  const h = new Hand(plane(95)).air(b.landing[0], b.landing[1], 90, 93);
  for (const [x, z] of b.path) h.air(x, z, 90, 90);
  return h.set(b.spring[0], 93, b.spring[1], AIR, WATER_SOURCE);
}
/** The side column (1, 0)'s case: the spring at (18, 93, 8), the landing (17, 90, 8), the corridor west along z 8. */
const SIDE: Boundary = { spring: [18, 8], landing: [17, 8], path: [[16, 8], [15, 8], [14, 8], [13, 8], [12, 8], [11, 8], [10, 8]] };
/** The corner column (1, 1)'s case through the side column (1, 0): north into (1, 0), then west into K. */
const CORNER: Boundary = { spring: [19, 17], landing: [18, 17], path: [[18, 16], [18, 15], [17, 15], [16, 15], [15, 15], [14, 15], [13, 15]] };
/** `b` with x and z swapped when `swap`, then mirrored across K's centre on x (sx −1) and z (sz −1). */
function transform(b: Boundary, swap: boolean, sx: number, sz: number): Boundary {
  const f = ([x, z]: [number, number]): [number, number] => {
    const [a, c] = swap ? [z, x] : [x, z];
    return [sx > 0 ? a : 15 - a, sz > 0 ? c : 15 - c];
  };
  return { spring: f(b.spring), landing: f(b.landing), path: b.path.map(f) };
}
/** The 12 boundaries: K's 4 edges (side columns) and the 8 edges between a corner column and its two side columns. */
const BOUNDARIES: Array<[string, Boundary]> = [
  ['side (1, 0) → K', transform(SIDE, false, 1, 1)],
  ['side (−1, 0) → K', transform(SIDE, false, -1, 1)],
  ['side (0, 1) → K', transform(SIDE, true, 1, 1)],
  ['side (0, −1) → K', transform(SIDE, true, 1, -1)],
  ['corner (1, 1) → side (1, 0) → K', transform(CORNER, false, 1, 1)],
  ['corner (1, 1) → side (0, 1) → K', transform(CORNER, true, 1, 1)],
  ['corner (−1, 1) → side (−1, 0) → K', transform(CORNER, false, -1, 1)],
  ['corner (−1, 1) → side (0, 1) → K', transform(CORNER, true, -1, 1)],
  ['corner (1, −1) → side (1, 0) → K', transform(CORNER, false, 1, -1)],
  ['corner (1, −1) → side (0, −1) → K', transform(CORNER, true, 1, -1)],
  ['corner (−1, −1) → side (−1, 0) → K', transform(CORNER, false, -1, -1)],
  ['corner (−1, −1) → side (0, −1) → K', transform(CORNER, true, -1, -1)],
];

/**
 * A staircase for the long runs: a spring of `fluid` at (`sx`, 120, 8) whose outlet faces west, and for each x from 15
 * to sx − 1 air at (x, y, 8) for y from 120 − (sx − x) to 120 (stone elsewhere at y ≤ 121, air above): the flow falls
 * one block, steps one west, falls one, … down to x 15, sx − 15 blocks on.
 */
function staircase(sx: number, fluid: number): Hand {
  const h = new Hand(plane(121));
  for (let x = 15; x < sx; x++) h.air(x, 8, 120 - (sx - x), 120);
  return h.set(sx, 120, 8, AIR, fluid);
}

/**
 * A run across the whole of K (SP7f spec §6.4): a spring of the column at dx −1 at (−2, 93, 8), its outlet (−1, 93, 8), and a
 * 1-wide corridor in rock east along z 8 to x 15, one block down at x 5 and at x 11; (15, 91, 8) is reached in hop 19. With
 * `swap` x and z change places, and with `mirror` K's far side becomes its near one (the spring at +1, the end at 0).
 */
function acrossK(swap: boolean, mirror: boolean): { h: Hand; end: [number, number, number] } {
  const f = (x: number, y: number, z: number): [number, number, number] => {
    const [a, c] = mirror ? [15 - x, 15 - z] : [x, z];
    return swap ? [c, y, a] : [a, y, c];
  };
  const h = new Hand(plane(120)).set(...f(-2, 93, 8), AIR, WATER_SOURCE);
  for (let x = -1; x <= 15; x++) h.set(...f(x, x <= 5 ? 93 : x <= 11 ? 92 : 91, 8), AIR);
  h.set(...f(5, 92, 8), AIR).set(...f(11, 91, 8), AIR);
  return { h, end: f(15, 91, 8) };
}

/**
 * A state improved during its own round (§3.2's double buffering): stone at y ≤ 89 and at y 90 … 100 but for the cut
 * cells, air above. Spring A at (0, 90, 8) flows east along a corridor (x 1 … 9, z 8) and reaches v = (7, 90, 8) in
 * round 7 at level 7 (the last: it spreads no further). Spring B at (8, 96, 9) falls down a shaft (8, 91 … 96, 8) onto
 * u = (8, 90, 8), also in round 7, and u offers v level 1 during round 7. Only that level-1 state opens v's side branch
 * (7, 90, 7), (7, 90, 6): it is accepted in round 8, so v spreads into the branch in round 9 (hops 9 and 10), never in
 * round 8 even when u is processed before v in round 7.
 */
function improvedInRound(): Hand {
  const cut = new Set<string>([at(7, 90, 7), at(7, 90, 6)]);
  for (let x = 1; x <= 9; x++) cut.add(at(x, 90, 8));
  for (let y = 91; y <= 96; y++) cut.add(at(8, y, 8));
  const h = new Hand((x, y, z) => (y <= 89 || (y <= 100 && !cut.has(at(x, y, z))) ? STONE : AIR));
  return h.set(0, 90, 8, AIR, WATER_SOURCE).set(8, 96, 9, AIR, WATER_SOURCE);
}

/** Four springs in K at y 317 whose falls of 226 blocks and spills give more than 1,022 flow voxels in K. */
const truncation = (): Hand => new Hand(plane(89)).spring(3, 317, 3, 1, 0).spring(12, 317, 3, -1, 0).spring(3, 317, 12, 1, 0).spring(12, 317, 12, -1, 0);

// --- The feeder check (spec §13.5's "arrival(v) ≥ arrival(feeder) + 1") -------------------------------------------

/**
 * The tables of every column of K's 3 × 3 over the same window, joined: world voxel → [hop, offset], with the settled
 * bytes of the voxels the settles changed.
 */
function joined(h: Hand): { hops: Map<string, [number, number]>; settled: Map<number, number>; springs: number[] } {
  const hops = new Map<string, [number, number]>();
  const settled = new Map<number, number>();
  let springs: number[] = [];
  for (let cz = -1; cz <= 1; cz++) for (let cx = -1; cx <= 1; cx++) {
    const box = Int32Array.of(16 * cx, 16 * cz, 16 * cx + 16, 16 * cz + 16);
    const r = run(h, box);
    expectAllFlowListed(r);
    for (const [k, v] of entriesOf(r.out, box)) hops.set(k, v);
    for (const [k, v] of r.settled) settled.set(k, v);
    springs = [...r.springs];
  }
  return { hops, settled, springs };
}

/**
 * Every listed voxel v other than a spring's outlet has a 6-neighbour u (a listed voxel, or a spring) with hop(u) =
 * hop(v) − 1 such that one `ruleOffers` call at u's state targets v; every outlet has hop 1. u's state is its settled
 * one, which in these fixtures (no proto fluid but the springs) is the state it holds from its arrival on. Not run on
 * `improvedInRound`, where v feeds its branch with a state accepted a round after v's own arrival (hop 7, branch 9).
 */
function expectFeeders(h: Hand): number {
  const { hops, settled, springs } = joined(h);
  const src = h.src;
  const reader = createSettleWindowReader();
  reader.bind(src, FLUID_MODE);
  const offers = new Int32Array(9 * OFFER_STRIDE);
  const springAt = new Set<string>();
  const outlets = new Set<string>();
  const SIDES = [[0, -1], [1, 0], [0, 1], [-1, 0]] as const;
  for (const key of springs) {
    const [x, y, z] = posOf(key);
    springAt.add(at(x, y, z));
    const d = springOutlet(src, x, y, z);
    expect(d).toBeGreaterThanOrEqual(0);
    outlets.add(at(x + SIDES[d]![0], y, z + SIDES[d]![1]));
  }
  let checked = 0;
  for (const [v, [hop]] of hops) {
    if (outlets.has(v)) {
      expect(hop, `outlet ${v}`).toBe(1);
      continue;
    }
    const [vx, vy, vz] = v.split(',').map(Number) as [number, number, number];
    const type = fluidType(settled.get(keyOf(vx, vy, vz))!);
    let fed = false;
    for (const [dx, dy, dz] of [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]] as const) {
      const [ux, uy, uz] = [vx + dx, vy + dy, vz + dz];
      let value: number;
      if (hops.get(at(ux, uy, uz))?.[0] === hop - 1) {
        const byte = settled.get(keyOf(ux, uy, uz))!;
        value = fluidFalling(byte) ? 1 : fluidLevel(byte) === 0 ? 0 : 1 + fluidLevel(byte);
      } else if (hop === 1 && springAt.has(at(ux, uy, uz))) {
        value = 0;
      } else continue;
      const n = ruleOffers(type, reader, ux, uy, uz, value, offers);
      for (let o = 0; o < n * OFFER_STRIDE; o += OFFER_STRIDE) if (offers[o] === -dx && offers[o + 1] === -dy && offers[o + 2] === -dz) fed = true;
    }
    expect(fed, `no feeder of ${v} (hop ${hop})`).toBe(true);
    checked++;
  }
  return checked;
}

// --- The tests ----------------------------------------------------------------------------------------------------

describe('revealEntry: the entry, the offsets and the link bits (SP7b spec §3.5)', () => {
  test('the constants: index bits 17, hop at 17 with 10 bits, offset at 27, spill bit 31, 3 header words, 1,021 entries', () => {
    expect([REVEAL_INDEX_BITS, REVEAL_HOP_SHIFT, REVEAL_HOP_BITS, REVEAL_OFFSET_SHIFT, REVEAL_SPILL_BIT]).toEqual([17, 17, 10, 27, 31]);
    expect([REVEAL_HEADER_WORDS, REVEAL_ENTRIES_MAX]).toEqual([3, 1021]);
    expect(REVEAL_HEADER_WORDS + REVEAL_ENTRIES_MAX).toBe(4096 / 4);
  });

  test('packRevealEntry round-trips each field; bit 31 stays 0', () => {
    for (const [index, hop, offset] of [[0, 0, 0], [98303, 1023, 8], [(64 + 100) * 256 + 8 * 16 + 8, 11, 4], [1, 511, 5]] as const) {
      const e = packRevealEntry(index, hop, offset);
      expect(e).toBe((index | (hop << 17) | (offset << 27)) >>> 0);
      expect([revealEntryIndex(e), revealEntryHop(e), revealEntryOffset(e)]).toEqual([index, hop, offset]);
      expect(e >>> REVEAL_SPILL_BIT).toBe(0);
    }
    expect(() => packRevealEntry(98304, 0, 0)).toThrow(RangeError);
    expect(() => packRevealEntry(0, 1024, 0)).toThrow(RangeError);
    expect(() => packRevealEntry(0, 0, 9)).toThrow(RangeError);
  });

  test('the readers ignore bit 31 (REVEAL_SPILL_BIT): e & 0x1FFFF, (e >>> 17) & 0x3FF, (e >>> 27) & 15 (rulings P57)', () => {
    const e = packRevealEntry(98303, 1023, 8);
    const spill = (e | (1 << REVEAL_SPILL_BIT)) >>> 0;
    expect(spill).toBe(e + 0x80000000);
    expect([revealEntryIndex(spill), revealEntryHop(spill), revealEntryOffset(spill)]).toEqual([98303, 1023, 8]);
    const f = (packRevealEntry(12345, 77, 3) | (1 << REVEAL_SPILL_BIT)) >>> 0;
    expect([revealEntryIndex(f), revealEntryHop(f), revealEntryOffset(f)]).toEqual([12345, 77, 3]);
    expect([revealEntryIndex(f), revealEntryHop(f), revealEntryOffset(f)]).toEqual([f & 0x1ffff, (f >>> 17) & 0x3ff, (f >>> 27) & 15]);
  });

  test('revealOffsetOf(dx, dz) = (dx + 1) + 3·(dz + 1); revealPairBit maps the 36 pairs i < j onto 0 … 35 by the formula', () => {
    expect([revealOffsetOf(-1, -1), revealOffsetOf(0, -1), revealOffsetOf(-1, 0), revealOffsetOf(0, 0), revealOffsetOf(1, 0), revealOffsetOf(1, 1)])
      .toEqual([0, 1, 3, 4, 5, 8]);
    const bits: number[] = [];
    for (let i = 0; i < 9; i++) for (let j = i + 1; j < 9; j++) {
      expect(revealPairBit(i, j)).toBe(i * 9 - (i * (i + 1)) / 2 + (j - i - 1));
      bits.push(revealPairBit(i, j));
    }
    expect(bits).toEqual(Array.from({ length: 36 }, (_, b) => b));
    expect([revealPairBit(4, 5), revealPairBit(3, 4), revealPairBit(7, 8)]).toEqual([26, 21, 35]);
    expect(() => revealPairBit(5, 4)).toThrow(RangeError);
    expect(() => revealPairBit(4, 9)).toThrow(RangeError);
  });
});

describe('arrivalTable: the arrival hop per spring column (SP7b spec §3.2, D16)', () => {
  test('a straight fall of water: the outlet hop 1, the fall 1 + k, the landing 11, the spill 11 + m (m ≤ 7, 113 voxels), offset 4', () => {
    const r = run(straightFall());
    expect(r.springs).toEqual(Int32Array.of(keyOf(7, 100, 8)));
    const got = entriesOf(r.out);
    expect(sorted(got)).toEqual(sorted(straightFallExpected(7)));
    expect(got.size).toBe(1 + 9 + 113);
    expect(got.has(at(7, 100, 8)), 'the spring voxel holds no entry').toBe(false);
    expect(new Set(r.flowTypes)).toEqual(new Set([FLUID_WATER]));
    expectAllFlowListed(r);
    expect([r.out.links, r.out.linksHi]).toEqual([0, 0]);
    expect(r.states).toBeGreaterThan(0);
  });

  test('the same fall of lava: the spill only to m ≤ 3, hops 11 + m; ticks REVEAL_TICKS_LAVA·hop', () => {
    const r = run(straightFall(LAVA_SOURCE));
    const got = entriesOf(r.out);
    expect(sorted(got)).toEqual(sorted(straightFallExpected(3)));
    expect(got.size).toBe(1 + 9 + 25);
    expectAllFlowListed(r);
    for (const k of got.keys()) expect(fluidType(r.settled.get(keyOf(...(k.split(',').map(Number) as [number, number, number])))!)).toBe(FLUID_LAVA);
    expect(REVEAL_TICKS_LAVA * got.get(at(8, 90, 8))![0]).toBe(330);
    expect(REVEAL_TICKS_LAVA * got.get(at(11, 90, 8))![0]).toBe(420);
  });

  test('a spill down a slope: a hole 3 east draws the flow east only, the entries only on that path, +1 per block', () => {
    const r = run(slope());
    const want = new Map<string, [number, number]>([
      [at(5, 100, 8), [1, CENTRE]], [at(6, 100, 8), [2, CENTRE]], [at(7, 100, 8), [3, CENTRE]], [at(8, 100, 8), [4, CENTRE]],
      [at(8, 99, 8), [5, CENTRE]], [at(8, 98, 8), [6, CENTRE]], [at(8, 97, 8), [7, CENTRE]], [at(8, 96, 8), [8, CENTRE]],
    ]);
    expect(sorted(entriesOf(r.out))).toEqual(sorted(want));
    expectAllFlowListed(r);
  });

  test('a fall into a standing pool: the pool and what it spills alone hold no entry; the fall above it does', () => {
    // The pool: proto sources at y 90, x 6 … 10, z 6 … 10, in a stone ring at y 90 open on its west side, where it
    // spills onto the plane by itself.
    const h = new Hand(plane(89)).spring(7, 100, 8, 1, 0);
    for (let x = 5; x <= 11; x++) for (let z = 5; z <= 11; z++) {
      if (x >= 6 && x <= 10 && z >= 6 && z <= 10) h.set(x, 90, z, AIR, WATER_SOURCE);
      else if (x !== 5 || z === 5 || z === 11) h.stone([x, 90, z]);
    }
    const r = run(h);
    const got = entriesOf(r.out);
    expect(got.get(at(8, 100, 8))).toEqual([1, CENTRE]);
    for (let k = 1; k <= 9; k++) expect(got.get(at(8, 100 - k, 8)), `the fall at y ${100 - k}`).toEqual([1 + k, CENTRE]);
    for (let x = 6; x <= 10; x++) for (let z = 6; z <= 10; z++) expect(got.has(at(x, 90, z)), `pool voxel (${x}, 90, ${z})`).toBe(false);
    // What the pool spills alone: the voxels a settle without the spring changes.
    const alone = new Hand(plane(89));
    for (const [k, c] of h.cells) if (k !== keyOf(7, 100, 8)) alone.cells.set(k, c);
    alone.set(7, 100, 8, STONE);
    const spill: string[] = [];
    settleWindow(alone.src, alone.seeds(), alone.seeds().length, K, { set: (x, y, z) => spill.push(at(x, y, z)) }, createSettleScratch(), () => false);
    expect(spill.length).toBeGreaterThan(20);
    for (const v of spill) expect(got.has(v), `the pool's own spill at ${v}`).toBe(false);
    expect(got.size).toBeGreaterThan(10);
    expectAllFlowListed(r);
  });

  test('a flow into a lake\'s enclosed flowing rim: the entries stop at the rim (the rim is phase-1 water, nothing dry beyond)', () => {
    const r = run(corridor(8));
    expect(sorted(entriesOf(r.out))).toEqual(sorted(new Map([[at(6, 92, 8), [1, CENTRE]], [at(6, 91, 8), [2, CENTRE]]])));
    expectAllFlowListed(r);
  });

  test('a stream reaching a rim voxel at a better level continues onto dry ground beyond: the rim holds no entry, beyond counted through it (rulings P17)', () => {
    // The fall lands on the rim at (6, 90, 8) in round 3 and spreads level 1 (round 4, x 7), 2 (round 5, x 8, the rim's
    // end), then onto dry corridor: x 9 … 13 in rounds 6 … 10, levels 3 … 7.
    const r = run(corridor(15));
    const want = new Map<string, [number, number]>([[at(6, 92, 8), [1, CENTRE]], [at(6, 91, 8), [2, CENTRE]]]);
    for (let x = 9; x <= 13; x++) want.set(at(x, 90, 8), [x - 3, CENTRE]);
    expect(sorted(entriesOf(r.out))).toEqual(sorted(want));
    expectAllFlowListed(r);
  });

  test('two springs in one column whose flows meet: one spring column, no link, each voxel the least of the two hops', () => {
    const r = run(twoInOne());
    expect(r.springs.length).toBe(2);
    const want = new Map<string, [number, number]>();
    for (const x of [4, 11]) {
      want.set(at(x, 100, 8), [1, CENTRE]);
      for (let k = 1; k <= 9; k++) want.set(at(x, 100 - k, 8), [1 + k, CENTRE]);
    }
    for (let x = 0; x < 16; x++) for (let z = 0; z < 16; z++) {
      const m = Math.min(...[4, 11].map((lx) => Math.abs(x - lx) + Math.abs(z - 8)).filter((d) => d <= 7));
      if (Number.isFinite(m)) want.set(at(x, 90, z), [11 + m, CENTRE]);
    }
    expect(sorted(entriesOf(r.out))).toEqual(sorted(want));
    expect([r.out.links, r.out.linksHi]).toEqual([0, 0]);
    expectAllFlowListed(r);
  });

  test('two springs in K and its +x neighbour whose flows meet: link revealPairBit(4, 5); first arrival keeps its column; a tie goes to K (lower world key), in any spring order', () => {
    const r = run(twoColumnsEast());
    const want = new Map<string, [number, number]>();
    want.set(at(10, 100, 8), [1, CENTRE]);
    for (let k = 1; k <= 9; k++) want.set(at(10, 100 - k, 8), [1 + k, CENTRE]);
    for (let x = 0; x < 16; x++) for (let z = 0; z < 16; z++) {
      const a = Math.abs(x - 10) + Math.abs(z - 8);
      const b = Math.abs(x - 18) + Math.abs(z - 8);
      const ha = a <= 7 ? 11 + a : Infinity;
      const hb = b <= 7 ? 11 + b : Infinity;
      if (Number.isFinite(Math.min(ha, hb))) want.set(at(x, 90, z), ha <= hb ? [ha, CENTRE] : [hb, revealOffsetOf(1, 0)]);
    }
    const got = entriesOf(r.out);
    expect(sorted(got)).toEqual(sorted(want));
    expect(got.get(at(14, 90, 8)), 'a tie (hop 15 from both)').toEqual([15, CENTRE]);
    expect(got.get(at(15, 90, 8)), '+x first (hop 14 against 16)').toEqual([14, revealOffsetOf(1, 0)]);
    expect([r.out.links, r.out.linksHi]).toEqual([2 ** revealPairBit(4, 5), 0]);
    expectAllFlowListed(r);
    const rng = mulberry(7);
    for (let i = 0; i < 20; i++) {
      const s = run(twoColumnsEast(), K, (list) => shuffle(list, rng));
      expect([...s.out.entries.subarray(0, s.out.count)]).toEqual([...r.out.entries.subarray(0, r.out.count)]);
      expect([s.out.count, s.out.truncated, s.out.links, s.out.linksHi]).toEqual([r.out.count, false, r.out.links, r.out.linksHi]);
    }
  });

  test('two springs in K and its −x neighbour: a tie goes to the −x column (the lower world key), link revealPairBit(3, 4)', () => {
    const r = run(twoColumnsWest());
    const got = entriesOf(r.out);
    expect(got.get(at(1, 90, 8)), 'a tie (hop 15 from both)').toEqual([15, revealOffsetOf(-1, 0)]);
    expect(got.get(at(1, 90, 10)), 'a tie (hop 17 from both)').toEqual([17, revealOffsetOf(-1, 0)]);
    expect(got.get(at(0, 90, 8)), '−x first').toEqual([14, revealOffsetOf(-1, 0)]);
    expect(got.get(at(2, 90, 8)), 'K first').toEqual([14, CENTRE]);
    expect([r.out.links, r.out.linksHi]).toEqual([2 ** revealPairBit(3, 4), 0]);
    expectAllFlowListed(r);
  });

  test('a water/lava contact: listed at the lava spring\'s hop when the lava is spring flow, unlisted when the lava is standing', () => {
    const r = run(springContact());
    const got = entriesOf(r.out);
    // (7, 90, 8): lava 3 from its landing (hop 14), water 2 from its own (hop 13): lava's hop, not the earlier water's.
    expect(fluidType(r.settled.get(keyOf(7, 90, 8))!)).toBe(FLUID_LAVA);
    expect(got.get(at(7, 90, 8))).toEqual([14, CENTRE]);
    const want = new Map<string, [number, number]>();
    for (const x of [4, 9]) {
      want.set(at(x, 100, 8), [1, CENTRE]);
      for (let k = 1; k <= 9; k++) want.set(at(x, 100 - k, 8), [1 + k, CENTRE]);
    }
    for (let x = 0; x < 16; x++) for (let z = 0; z < 16; z++) {
      const l = Math.abs(x - 4) + Math.abs(z - 8);
      const w = Math.abs(x - 9) + Math.abs(z - 8);
      if (l <= 3) want.set(at(x, 90, z), [11 + l, CENTRE]);
      else if (w <= 7) want.set(at(x, 90, z), [11 + w, CENTRE]);
    }
    expect(sorted(got)).toEqual(sorted(want));
    expectAllFlowListed(r);

    const s = run(standingContact());
    const listed = entriesOf(s.out);
    expect(fluidType(s.settled.get(keyOf(7, 90, 8))!)).toBe(FLUID_LAVA);
    expect(listed.has(at(7, 90, 8)), 'a contact with standing lava').toBe(false);
    for (let x = 0; x < 16; x++) for (let z = 0; z < 16; z++) {
      const l = Math.abs(x - 4) + Math.abs(z - 8);
      const w = Math.abs(x - 9) + Math.abs(z - 8);
      if (l <= 3) expect(listed.has(at(x, 90, z)), `standing lava at (${x}, 90, ${z})`).toBe(false);
      else if (w <= 7) expect(listed.get(at(x, 90, z)), `water at (${x}, 90, ${z})`).toEqual([11 + w, CENTRE]);
    }
    expectAllFlowListed(s);
  });

  test('a state improved during its round is processed in the next, never early: v\'s branch at hops 9 and 10, in either spring order', () => {
    const want = new Map<string, [number, number]>();
    for (let x = 1; x <= 7; x++) want.set(at(x, 90, 8), [x, CENTRE]);
    want.set(at(8, 90, 8), [7, CENTRE]);
    want.set(at(9, 90, 8), [8, CENTRE]);
    want.set(at(8, 96, 8), [1, CENTRE]);
    for (let y = 95; y >= 91; y--) want.set(at(8, y, 8), [97 - y, CENTRE]);
    want.set(at(7, 90, 7), [9, CENTRE]);
    want.set(at(7, 90, 6), [10, CENTRE]);
    for (const order of [(l: Int32Array) => l, (l: Int32Array) => l.reverse()]) {
      const r = run(improvedInRound(), K, order);
      expect(r.springs.length).toBe(2);
      expect(sorted(entriesOf(r.out))).toEqual(sorted(want));
      expectAllFlowListed(r);
    }
  });

  test.each(BOUNDARIES)('the boundary %s: every K entry carries the spring column\'s offset, never the entered-from column\'s', (_name, b) => {
    const r = run(boundaryHand(b));
    const dx = b.spring[0] >> 4;
    const dz = b.spring[1] >> 4;
    const offset = revealOffsetOf(dx, dz);
    const want = new Map<string, [number, number]>();
    b.path.forEach(([x, z], i) => { if (inK(x, z)) want.set(at(x, 90, z), [5 + i, offset]); });
    expect(want.size).toBeGreaterThan(0);
    const got = entriesOf(r.out);
    expect(sorted(got)).toEqual(sorted(want));
    if (dx !== 0 && dz !== 0) {
      // The flow crosses a side column first, but no entry names it.
      for (const [, [, o]] of got) expect([revealOffsetOf(dx, 0), revealOffsetOf(0, dz)]).not.toContain(o);
    }
    expectAllFlowListed(r);
  });

  test("a spring lists its flow inside K however far it runs: a lava spring 14 blocks out, a water spring 15 blocks out", () => {
    // From (29, 120, 8): the outlet hop 1, then fall and step in turns; (15, 107, 8) 14 blocks on (hop 27), its fall to
    // (15, 106, 8) (hop 28), the staircase's end.
    const r = run(staircase(29, LAVA_SOURCE));
    expect(r.springs.length).toBe(1);
    const got = entriesOf(r.out);
    expect(sorted(got)).toEqual(sorted(new Map([[at(15, 107, 8), [27, revealOffsetOf(1, 0)]], [at(15, 106, 8), [28, revealOffsetOf(1, 0)]]])));
    expect(REVEAL_TICKS_LAVA * got.get(at(15, 106, 8))![0]).toBe(840);
    expectAllFlowListed(r);

    // One block farther, past the old limits of 12 and 14.
    const s = run(staircase(30, WATER_SOURCE));
    expect(s.springs.length).toBe(1);
    expect(sorted(entriesOf(s.out))).toEqual(sorted(new Map([[at(15, 106, 8), [29, revealOffsetOf(1, 0)]], [at(15, 105, 8), [30, revealOffsetOf(1, 0)]]])));
    expectAllFlowListed(s);
  });

  test('a spring two columns out is ignored, not read as the 3 × 3 column its offset would alias', () => {
    // (2, 0) packs to the offset of (−1, 1). The flow reaches K, and no entry names a spring.
    expect(revealOffsetOf(2, 0)).toBe(revealOffsetOf(-1, 1));
    const r = run(staircase(33, WATER_SOURCE));
    expect(r.springs.length).toBe(1);
    expect(r.flowKeys.length).toBeGreaterThan(0);
    expect([r.out.count, r.out.truncated, r.out.links, r.out.linksHi, r.states]).toEqual([0, false, 0, 0, 0]);
    expect(r.out.dropped, 'its flow shows complete').toBe(r.flowKeys.length);
  });

  test.each([
    ['dx −1 at local x 15', false, false, -1, 0], ['dx +1 at local x 0', false, true, 1, 0],
    ['dz −1 at local z 15', true, false, 0, -1], ['dz +1 at local z 0', true, true, 0, 1],
  ])('a spring at %s gives no entry there (the neighbour meshing that voxel has it outside its own 3 × 3): dropped 1 (SP7f spec §6.4)', (_name, swap, mirror, dx, dz) => {
    const { h, end } = acrossK(swap, mirror);
    const r = run(h);
    expect(r.springs.length).toBe(1);
    // The flow in K: x 0 … 15 and the two drops.
    expect(r.flowKeys.length).toBe(18);
    expect(r.settled.has(keyOf(...end))).toBe(true);
    const got = entriesOf(r.out);
    expect([got.size, got.has(at(...end)), r.out.dropped, r.out.truncated]).toEqual([17, false, 1, false]);
    // The voxel before it is named as ever: hop 18.
    expect(Math.max(...[...got.values()].map(([hop]) => hop))).toBe(18);
    for (const [, offset] of got.values()) expect(offset).toBe(revealOffsetOf(dx, dz));
  });

  test("a border voxel that K's own spring also reaches, later, takes that spring's entry, and the two columns are not linked by it", () => {
    // The west run goes on down to (15, 90, 8) (hop 20) and along x 15. K's spring at (14, 119, 14) falls at x 15 onto
    // the same corridor's other end (hop 30) and comes back along it: (15, 90, 8) at hop 36.
    const { h } = acrossK(false, false);
    h.set(15, 90, 8, AIR);
    for (let z = 9; z <= 14; z++) h.set(15, 90, z, AIR);
    h.air(15, 14, 91, 119).set(14, 119, 14, AIR, WATER_SOURCE);
    const r = run(h);
    expect(r.springs.length).toBe(2);
    const got = entriesOf(r.out);
    for (let z = 8; z <= 14; z++) expect(got.get(at(15, 90, z)), `z ${z}`).toEqual([44 - z, CENTRE]);
    expect([got.has(at(15, 91, 8)), r.out.dropped]).toEqual([false, 1]);
    expect([r.out.links, r.out.linksHi]).toEqual([0, 0]);
  });

  test('a hop past 1,023, the most an entry holds, is dropped, not thrown by packRevealEntry', () => {
    const h = new Hand(plane(260)).set(17, 200, 1, AIR, WATER_SOURCE);
    const cells = longRun(16);
    for (const [x, y, z] of cells) h.set(x, y, z, AIR);
    const r = run(h);
    const west = cells.slice(LONG_RUN_FIRST - 1);
    expect(west).toHaveLength(LONG_RUN_WEST);
    expect(r.flowKeys.length).toBe(LONG_RUN_WEST);
    const want = new Map<string, [number, number]>();
    for (let hop = LONG_RUN_FIRST; hop <= 1023; hop++) want.set(at(...cells[hop - 1]!), [hop, revealOffsetOf(1, 0)]);
    expect(want.size).toBe(4);
    expect(sorted(entriesOf(r.out))).toEqual(sorted(want));
    expect([r.out.dropped, r.out.truncated]).toEqual([LONG_RUN_WEST - 4, false]);
  });

  test('hops come from a feeder: every listed voxel but an outlet has a 6-neighbour (listed, or a spring) one hop earlier whose ruleOffers targets it; every outlet hop 1 (the fixtures with no proto fluid but the springs, rulings P17)', () => {
    const cases: Array<[string, Hand]> = [
      ['straight fall (water)', straightFall()], ['straight fall (lava)', straightFall(LAVA_SOURCE)], ['slope', slope()],
      ['two springs in one column', twoInOne()], ['two columns (+x)', twoColumnsEast()], ['two columns (−x)', twoColumnsWest()],
      ...BOUNDARIES.map(([name, b]): [string, Hand] => [name, boundaryHand(b)]),
      ['the lava spring 14 blocks out', staircase(29, LAVA_SOURCE)], ['the water spring 15 blocks out', staircase(30, WATER_SOURCE)],
    ];
    for (const [name, h] of cases) expect(expectFeeders(h), name).toBeGreaterThan(0);
  });

  test('truncation: 1,022 flow voxels → truncated, count 0; 1,021 → count 1021', () => {
    const r = run(truncation());
    expect(r.flowKeys.length).toBeGreaterThan(1022);
    expect(r.out.truncated).toBe(true);
    expect(r.out.count).toBe(0);
    const src = truncation().src;
    for (const [n, truncated, count] of [[1022, true, 0], [1021, false, 1021]] as const) {
      const out = createRevealOut();
      arrivalTable(src, r.springs, r.springs.length, K, r.flowKeys.subarray(0, n), r.flowTypes.subarray(0, n), n, out, createRevealScratch());
      expect([out.truncated, out.count], `${n} flow voxels`).toEqual([truncated, count]);
    }
    const out = createRevealOut();
    arrivalTable(src, r.springs, r.springs.length, K, r.flowKeys, r.flowTypes, 1021, out, createRevealScratch());
    const got = entriesOf(out);
    expect(got.size).toBe(1021);
    expect(out.entries.length).toBe(REVEAL_ENTRIES_MAX + 1);
  });

  test("outside the window the arrival reads what the settle read (SP7f spec §6.3): rock, unknown, or the voxels' own", () => {
    // A corridor along x (z 8) in rock, its source 4 blocks from the window's east edge: from there only the voxels
    // outside say whether the nearest drop is east.
    const src: SettleSource = {
      x0: 0, z0: 0, x1: 16, z1: 16,
      block: (_x, y, z) => (y === 1 && z === 8 ? AIR : STONE),
      fluid: (x, y, z) => (x === 12 && y === 1 && z === 8 ? WATER_SOURCE : NO_FLUID),
      cave: () => 0,
    };
    const key = (x: number): number => ((1 - MIN_Y) * 16 + 8) * 16 + x;
    const flow = Int32Array.from(Array.from({ length: 16 }, (_, x) => x).filter((x) => x !== 12), key);
    /** The x the arrival reaches, with the corridor going on outside, over a hole at x 16 when `hole`. */
    const reached = (far: 'rock' | 'unknown' | 'hole' | 'flat'): number[] => {
      const out = createRevealOut();
      const outside = { solid: (x: number, y: number, z: number) => z !== 8 || !(y === 1 || (far === 'hole' && x === 16 && y === 0)), fluid: () => NO_FLUID };
      arrivalTable(src, Int32Array.of(key(12)), 1, Int32Array.of(0, 0, 16, 16), flow, new Uint8Array(15).fill(FLUID_WATER), 15, out, createRevealScratch(),
        FLUID_MODE, far === 'rock' || far === 'unknown' ? far : outside);
      return Array.from(out.entries.subarray(0, out.count), (e) => revealEntryIndex(e) & 15);
    };
    const both = [5, 6, 7, 8, 9, 10, 11, 13, 14, 15];
    expect(reached('rock')).toEqual(both);
    expect(reached('unknown')).toEqual([13, 14, 15]);
    expect(reached('hole')).toEqual([13, 14, 15]);
    // Offers past the edge are dropped: their keys would be other voxels' of the window.
    expect(reached('flat')).toEqual(both);
  });

  test('the box must be one column', () => {
    const r = run(straightFall());
    expect(() => arrivalTable(straightFall().src, r.springs, 1, Int32Array.of(0, 0, 32, 16), r.flowKeys, r.flowTypes, r.flowKeys.length, createRevealOut(), createRevealScratch()))
      .toThrow(RangeError);
    expect(() => arrivalTable(straightFall().src, r.springs, 1, Int32Array.of(8, 0, 24, 16), r.flowKeys, r.flowTypes, r.flowKeys.length, createRevealOut(), createRevealScratch()))
      .toThrow(RangeError);
  });
});

/** A small seeded generator for the shuffles. */
function mulberry(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function shuffle(list: Int32Array, rng: () => number): Int32Array {
  for (let i = list.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [list[i], list[j]] = [list[j]!, list[i]!];
  }
  return list;
}
