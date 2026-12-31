/**
 * The replay reference of the natural reveal and F4's caves parts (SP7b spec §13.1, D23; `test/harness/refs.ts`'
 * `referenceSettle` in two phases and `referenceReveal`, `test/harness/caveRegionWorker.ts`' `settleRegion`,
 * `f4RegionCounts` and `f4Parts`; rulings P10-P12, P19):
 * - `SETTLE_WINDOWS[0]` (the coast window with its water spring) generated to D: `referenceSettle` with the springs
 *   gives the one phase's bytes, and the replay agrees with D's tables on the spring column's 3 × 3 (F4's caves parts 0);
 * - hand-built regions (a plain store's proto, chunks −2 … 1 on each axis): the straight fall's hops are Task 11's, two
 *   meeting spring columns both reach the voxels between them with the tie to the lower world key, the reach and the
 *   links are per final type, and D (`fillColumnD`) agrees with the replay on every fixture, alone or in the region (SP8b1,
 *   its spec §4.8: with the contacts on, the replay over the view with its contact rock laid, `rockedReplay`);
 * - one fixed-point computation per tile (P11): `referenceReveal` reads the last two-phase `referenceSettle` of the same
 *   view and springs, and throws otherwise; `settleRegion` by tiles equals the whole region's;
 * - F4's part functions on hand-built mismatches: one hop off, a voxel one side lists, a link, a listed lake voxel, a
 *   settled byte (SP7f: by the slow reference over the column's own window), a truncated header, an isolated table; the pooled parts;
 * - SP7f (its spec §6.3, §6.4; Task 9): the voxels no entry may name, dropped alike by D and the replay, and a lake's
 *   uncertain offer at the window's edge where spring water also falls.
 */
import { beforeAll, describe, expect, test } from 'vitest';
import { MIN_Y } from '../../src/core/constants';
import { resolveProfile } from '../../src/core/params/profiles';
import { packRevealEntry, revealOffsetOf, revealPairBit } from '../../src/core/revealEntry';
import { seedFromInput } from '../../src/core/seed';
import { createGenContext } from '../../src/gen/context';
import type { SettleFar } from '../../src/gen/fluids/settle';
import { newSpringList, settleFarOf, type SpringList } from '../../src/gen/fluids/springs';
import { decorateStatsInto } from '../../src/gen/pipeline/decorateStage';
import { terrainSpringsDebug } from '../../src/gen/pipeline/terrainStage';
import { fillColumnD, genRegionDInProcess } from '../../src/metrics/region';
import { FLUID_LAVA, FLUID_WATER, LAVA_SOURCE, NO_FLUID, packFluid, WATER_SOURCE } from '../../src/world/blocks/fluid';
import { AIR, STONE } from '../../src/world/blocks/index';
import { createStore, type VoxelStore } from '../../src/world/store/store';
import {
  f4Parts, f4RegionCounts, interiorOf, isolatedRevealTable, revealSpringList, rockedReplay, settleRegion, type F4Inputs, type F4RegionCounts,
  type SettleReveal,
} from '../harness/caveRegionWorker';
import { LONG_RUN_FIRST, LONG_RUN_WEST, longRun } from '../harness/longRun';
import { referenceReveal, referenceRevealColumn, referenceSettle, referenceSettleKey, referenceSettleOrigins, windowedDecorate, windowedReference, type ReferenceReveal } from '../harness/refs';
import { HARNESS_SETTLE_RADIUS, regionView, type RegionView } from '../harness/regionView';
import { wholeDecorate } from '../harness/seams';
import { SETTLE_WINDOWS } from '../harness/settleWindows';
import { ORIGIN_SKY_OPEN, ORIGIN_SPRING, regionSpringList, springsOfRegion, type SpringMatches } from '../harness/water';

const MiB = 1 << 20;
const NEVER = (): boolean => false;
const PARAMS = resolveProfile('default');
const ctx = createGenContext(seedFromInput('42'), PARAMS);
/** What D reads outside a column's window, hand-built worlds too: T's own functions. */
const FAR = settleFarOf(ctx);
const NO_MATCHES: SpringMatches = { hits: 0, tSprings: 0, misses: 0, falseHits: 0, adjacent: 0 };
const at = (x: number, y: number, z: number): string => `${x},${y},${z}`;

// --- Hand-built regions ------------------------------------------------------------------------------------------

/** The hand-built views' chunks: −3 … 2 on each axis, so x and z run −48 … 47. */
const CX0 = -3;
const SIDE = 6;
const ALL = { x0: 16 * CX0, z0: 16 * CX0, x1: 16 * (CX0 + SIDE), z1: 16 * (CX0 + SIDE) };
/** The interior F4 compares on a hand-built view: chunks −1 … 0, whose 5 × 5s lie inside it. */
const INNER = { x0: -16, z0: -16, x1: 16, z1: 16 };

/** A hand-built proto: `base(x, y, z)` everywhere with no fluid, then the set cells (Task 11's fixtures, `revealArrival.test.ts`). */
class Hand {
  readonly cells = new Map<string, { block: number; fluid: number }>();
  readonly springs: Array<[number, number, number]> = [];
  readonly base: (x: number, y: number, z: number) => number;
  constructor(base: (x: number, y: number, z: number) => number) { this.base = base; }
  set(x: number, y: number, z: number, block: number, fluid = NO_FLUID): this {
    this.cells.set(at(x, y, z), { block, fluid });
    return this;
  }
  /** A spring of `fluid` at (x, y, z), its outlet toward (dx, dz): stone above, below and on its three other sides. */
  spring(x: number, y: number, z: number, dx: number, dz: number, fluid = WATER_SOURCE): this {
    this.set(x, y, z, AIR, fluid).set(x, y + 1, z, STONE).set(x, y - 1, z, STONE);
    for (const [sx, sz] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) if (sx !== dx || sz !== dz) this.set(x + sx, y, z + sz, STONE);
    this.springs.push([x, y, z]);
    return this;
  }
}

/** Stone at y ≤ `top`, air above. */
const plane = (top: number) => (_x: number, y: number): number => (y <= top ? STONE : AIR);

/** The hand-built proto as a 6 × 6 view over a plain store (each column committed at Proto), with its springs. */
function viewOf(h: Hand): { view: RegionView; store: VoxelStore; springs: SpringList } {
  const s = createStore({ shared: false, maxBlockBytes: 64 * MiB, maxByteBytes: 64 * MiB });
  const blocks = new Uint16Array(4096);
  const fluids = new Uint8Array(4096);
  const caves = new Uint8Array(4096);
  for (let cz = CX0; cz < CX0 + SIDE; cz++) {
    for (let cx = CX0; cx < CX0 + SIDE; cx++) {
      const w = s.claimColumn(cx, cz, 0);
      for (let sy = 0; sy < 24; sy++) {
        for (let i = 0; i < 4096; i++) {
          const x = 16 * cx + (i & 15);
          const y = MIN_Y + 16 * sy + (i >> 8);
          const z = 16 * cz + ((i >> 4) & 15);
          const c = h.cells.get(at(x, y, z));
          blocks[i] = c?.block ?? h.base(x, y, z);
          fluids[i] = c?.fluid ?? NO_FLUID;
        }
        w.setProto(sy, blocks, fluids, caves);
      }
      w.commit(1);
    }
  }
  const view = regionView(s, CX0, CX0, SIDE, SIDE);
  const springs: SpringList = { n: 0, pos: new Int32Array(h.springs.length), kind: new Uint8Array(h.springs.length), dir: new Uint8Array(h.springs.length) };
  for (const [x, y, z] of h.springs) springs.pos[springs.n++] = referenceSettleKey(view, x, y, z);
  return { view, store: s, springs };
}

/** The straight fall (Task 11's): a spring at (7, 100, 8) of column (0, 0), its outlet east, above a stone plane at y 89. */
const straightFall = (fluid = WATER_SOURCE): Hand => new Hand(plane(89)).spring(7, 100, 8, 1, 0, fluid);
/** Task 11's straight-fall hops: the outlet 1, the fall y 99 … 91 hop 1 + k, the landing 11, the spill 11 + d (d ≤ radius). */
function straightFallHops(radius: number): Map<string, number> {
  const m = new Map<string, number>([[at(8, 100, 8), 1]]);
  for (let k = 1; k <= 9; k++) m.set(at(8, 100 - k, 8), 1 + k);
  for (let x = 0; x < 16; x++) for (let z = 0; z < 16; z++) {
    const d = Math.abs(x - 8) + Math.abs(z - 8);
    if (d <= radius) m.set(at(x, 90, z), 11 + d);
  }
  return m;
}
/** K's spring A at (9, 100, 8) east (landing (10, 90, 8)) and column (1, 0)'s B at (19, 100, 8) west (landing 18). */
const twoColumnsEast = (): Hand => new Hand(plane(89)).spring(9, 100, 8, 1, 0).spring(19, 100, 8, -1, 0);
/** A lava spring at (3, 100, 8) east (landing (4, 90, 8)) and a water spring at (10, 100, 8) west (landing 9): a contact. */
const springContact = (): Hand => new Hand(plane(89)).spring(3, 100, 8, 1, 0, LAVA_SOURCE).spring(10, 100, 8, -1, 0);
/** A lava spring of column (−1, 0) at (−4, 100, 8) east and a water spring of K at (6, 100, 8) west, their spills meeting. */
const contactAcross = (): Hand => new Hand(plane(89)).spring(-4, 100, 8, 1, 0, LAVA_SOURCE).spring(6, 100, 8, -1, 0);
/**
 * Task 11's corridor (P17): a corridor at y 90 … 95 along z 8 from x 0 to 15 (stone around), a lake of two proto water
 * sources at x 0 and 1 whose rim runs x 2 … 8, and a spring in the north wall at (6, 92, 7) falling onto the rim.
 */
function corridor(): Hand {
  const h = new Hand((x, y, z) => (y <= 89 || (y <= 95 && !(z === 8 && x >= 0 && x <= 15)) ? STONE : AIR));
  h.set(0, 90, 8, AIR, WATER_SOURCE).set(1, 90, 8, AIR, WATER_SOURCE);
  h.set(6, 92, 7, AIR, WATER_SOURCE);
  h.springs.push([6, 92, 7]);
  return h;
}

/** A hand world of rock up to y 260 but for the cells set. */
const rock = (): Hand => new Hand(plane(260));
/** A spring of `h` in rock at (x, y, z): its voxel alone, the world's rock being its sides. */
function springIn(h: Hand, x: number, y: number, z: number): Hand {
  h.springs.push([x, y, z]);
  return h.set(x, y, z, AIR, WATER_SOURCE);
}
/**
 * The run across column (0, 0) (`revealArrival.test.ts`' `acrossK`): a spring of column (−1, 0) at (−2, 93, 8) and a 1-wide
 * corridor east along z 8 to x 15, one block down at x 5 and x 11.
 */
function acrossColumn(): Hand {
  const h = springIn(rock(), -2, 93, 8).set(5, 92, 8, AIR).set(11, 91, 8, AIR);
  for (let x = -1; x <= 15; x++) h.set(x, x <= 5 ? 93 : x <= 11 ? 92 : 91, 8, AIR);
  return h;
}
/** `longRun` round column (0, 0) and into column (−1, 0). */
function longRunHand(): Hand {
  const h = springIn(rock(), 1, 200, 1);
  for (const [x, y, z] of longRun(0)) h.set(x, y, z, AIR);
  return h;
}

/** A replay's maps by world voxel. */
function byVoxel(view: RegionView, r: ReferenceReveal): { hops: Map<string, number>; columns: Map<string, number>; reach: Map<string, number[]> } {
  const W = 16 * view.w;
  const D = 16 * view.h;
  const name = (k: number): string => at(16 * view.cx0 + (k % W), Math.floor(k / (W * D)) - 64, 16 * view.cz0 + (Math.floor(k / W) % D));
  const remap = <T>(m: Map<number, T>): Map<string, T> => new Map([...m].map(([k, v]) => [name(k), v]));
  return { hops: remap(r.hops), columns: remap(r.columns), reach: remap(r.reach) };
}

/**
 * D on the hand view's inner columns (chunks −1 … 0), and F4's caves parts against the replay: the tables, the isolated
 * tables, the origins and the bytes of each column's own window by the slow reference (`alter` changes what it answers).
 * With the contacts on, the replay and the origins are those over the view with its contact rock laid, as F4's. `dropped`
 * is D's own count of flow voxels left with no entry.
 */
function f4OnHand(h: Hand, alter: (x: number, y: number, z: number, byte: number) => number = (_x, _y, _z, byte) => byte): { counts: F4RegionCounts; replay: ReferenceReveal; view: RegionView; tables: Map<number, Uint32Array>; dropped: number } {
  const { view, store, springs } = viewOf(h);
  referenceSettle(view, ALL, springs);
  let replay = referenceReveal(view, ALL, springs);
  let origins: ReadonlyMap<number, number>;
  const rocks = ctx.options.contacts ? wholeDecorate(view).rocks : null;
  if (rocks !== null && rocks.size > 0) {
    const again = rockedReplay(view, springs, rocks);
    replay = again.reveal;
    origins = again.origins;
  } else {
    const own = new Map<number, number>();
    referenceSettleOrigins(view, ALL, springs, own, new Set());
    origins = own;
  }
  const tables = new Map<number, Uint32Array>();
  const isolated = new Map<number, Uint32Array | null>();
  const stats = new Int32Array(7);
  let dropped = 0;
  for (let cz = -1; cz <= 0; cz++) {
    for (let cx = -1; cx <= 0; cx++) {
      expect(fillColumnD(store, ctx, cx, cz, NEVER)).toBe(true);
      decorateStatsInto(stats);
      dropped += stats[6]!;
      const t = store.final(cx, cz)!.revealTable();
      if (t === null) continue;
      tables.set(referenceRevealColumn(view, cx, cz), t.slice());
      isolated.set(referenceRevealColumn(view, cx, cz), isolatedRevealTable(view, ctx, cx, cz));
    }
  }
  const counts = f4RegionCounts(view, {
    interior: INNER, tables, isolated, replay, origins, matches: NO_MATCHES, decorated: 4,
    reference: (cx, cz) => {
      const value = windowedDecorate(view, cx, cz, HARNESS_SETTLE_RADIUS, FAR, ctx.options, ctx);
      return (x, y, z) => alter(x, y, z, value(x, y, z) & 0xFF);
    },
    final: (x, y, z) => store.final(x >> 4, z >> 4)!.fluid(x & 15, y, z & 15),
  });
  return { counts, replay, view, tables, dropped };
}

const ZERO_PARTS = { arrivalMismatch: 0, standingAnimated: 0, finalBytes: 0, isolated: 0, springMisses: 0, springFalseHits: 0, truncatedColumns: 0 };

describe('referenceSettle in two phases and referenceReveal on hand-built regions (SP7b spec §13.1, D23)', () => {
  test("the straight fall: the replay's hops are Task 11's, every voxel column (0, 0)'s alone; the bytes are the one phase's", () => {
    const { view, springs } = viewOf(straightFall());
    const one = referenceSettle(view, ALL);
    const two = referenceSettle(view, ALL, springs);
    expect(two).toEqual(one);
    expect(one.size).toBeGreaterThan(100);
    const r = byVoxel(view, referenceReveal(view, ALL, springs));
    expect(Object.fromEntries([...r.hops].sort())).toEqual(Object.fromEntries([...straightFallHops(7)].sort()));
    const k = referenceRevealColumn(view, 0, 0);
    expect(k).toBe(21);
    expect(new Set(r.columns.values())).toEqual(new Set([k]));
    for (const v of r.reach.values()) expect(v).toEqual([k]);
  });

  test("the lava straight fall: the spill to Manhattan distance 3, the landing at hop 11; D's table agrees", () => {
    const { counts, replay, view } = f4OnHand(straightFall(LAVA_SOURCE));
    expect(Object.fromEntries([...byVoxel(view, replay).hops].sort())).toEqual(Object.fromEntries([...straightFallHops(3)].sort()));
    expect(counts).toMatchObject({ ...ZERO_PARTS, listed: replay.hops.size, lavaHopMax: 14 });
  });

  test('two spring columns meeting: the voxels between both reach hold both columns, a tie goes to the lower world key', () => {
    const { view, springs } = viewOf(twoColumnsEast());
    referenceSettle(view, ALL, springs);
    const r = byVoxel(view, referenceReveal(view, ALL, springs));
    const [k, e] = [referenceRevealColumn(view, 0, 0), referenceRevealColumn(view, 1, 0)];
    // (14, 90, 8): hop 15 from either landing, K's; (15, 90, 8): hop 14 from (1, 0)'s landing, 16 from K's.
    expect([r.hops.get(at(14, 90, 8)), r.columns.get(at(14, 90, 8)), r.reach.get(at(14, 90, 8))]).toEqual([15, k, [k, e]]);
    expect([r.hops.get(at(15, 90, 8)), r.columns.get(at(15, 90, 8)), r.reach.get(at(15, 90, 8))]).toEqual([14, e, [k, e]]);
    expect([r.hops.get(at(10, 90, 8)), r.reach.get(at(10, 90, 8))]).toEqual([11, [k]]);
    expect([r.hops.get(at(18, 90, 8)), r.reach.get(at(18, 90, 8))]).toEqual([11, [e]]);
  });

  test('a water/lava contact: the contact voxel is listed at the lava\'s hop and its reach holds the lava column alone (per final type)', () => {
    const { view, springs } = viewOf(contactAcross());
    referenceSettle(view, ALL, springs);
    const r = byVoxel(view, referenceReveal(view, ALL, springs));
    const [w, k] = [referenceRevealColumn(view, -1, 0), referenceRevealColumn(view, 0, 0)];
    // The lava lands at (−3, 90, 8) and spills to distance 3; the water lands at (5, 90, 8) and spills to 7: they meet
    // at x −2 … 0, where the lava is the final type.
    for (const x of [-2, -1, 0]) {
      expect(r.hops.get(at(x, 90, 8)), `x ${x}`).toBe(11 + (x + 3));
      expect(r.reach.get(at(x, 90, 8)), `x ${x}`).toEqual([w]);
    }
    expect(r.reach.get(at(1, 90, 8))).toEqual([k]);
    expect([...r.reach.values()].every((v) => v.length === 1), 'no water-lava pair links').toBe(true);
  });

  test.each([
    ['the straight fall (water)', straightFall()],
    ['two columns meeting', twoColumnsEast()],
    ['a spring contact in one column', springContact()],
    ['a contact across a column border', contactAcross()],
    ['the corridor: a stream onto a lake\'s rim (P17)', corridor()],
  ])("D's tables agree with the replay, alone and in the region: %s", (_name, h) => {
    const { counts, tables, dropped } = f4OnHand(h);
    expect(counts).toMatchObject({ ...ZERO_PARTS, droppedEntries: 0 });
    expect(dropped).toBe(0);
    expect(counts.listed, 'D lists the flow').toBeGreaterThan(0);
    expect(counts.listed).toBe(counts.replayed);
    expect(counts.isolatedColumns).toBe(tables.size);
  });

  test("finalBytes reads each column's own window: one byte changed there on a listed voxel gives 1, on a voxel not listed 0 (SP7f spec §8.2)", () => {
    const thinner = packFluid(FLUID_WATER, 5, false, false);
    const altered = (ax: number, ay: number, az: number): F4RegionCounts =>
      f4OnHand(straightFall(), (x, y, z, byte) => (x === ax && y === ay && z === az ? thinner : byte)).counts;
    expect(altered(9, 90, 8)).toMatchObject({ ...ZERO_PARTS, finalBytes: 1 });
    expect(altered(7, 100, 8), 'the spring itself').toMatchObject(ZERO_PARTS);
  });

  test('the corridor: the stream improves the lake\'s rim, which is never listed (standing), and continues to the dry corridor beyond it', () => {
    const { replay, view } = f4OnHand(corridor());
    const hops = byVoxel(view, replay).hops;
    for (let x = 0; x <= 8; x++) expect(hops.has(at(x, 90, 8)), `rim x ${x}`).toBe(false);
    expect([hops.get(at(6, 92, 8)), hops.get(at(6, 91, 8))]).toEqual([1, 2]);
    expect([9, 10, 11, 12, 13].map((x) => hops.get(at(x, 90, 8)))).toEqual([6, 7, 8, 9, 10]);
  });
});

describe("what no entry may name (SP7f spec §6.4): D and the replay drop the same voxels", () => {
  test("a run across column (0, 0) from column (−1, 0): its voxel at local x 15 is dropped by both, droppedEntries 1", () => {
    const { counts, replay, view, dropped } = f4OnHand(acrossColumn());
    expect(counts).toMatchObject({ ...ZERO_PARTS, droppedEntries: 1, crossColumnMeets: 0 });
    expect(dropped).toBe(1);
    const hops = byVoxel(view, replay).hops;
    expect([hops.get(at(14, 91, 8)), hops.has(at(15, 91, 8))]).toEqual([18, false]);
    expect([...replay.dropped]).toEqual([referenceSettleKey(view, 15, 91, 8)]);
  });

  test("a run past 1,023 hops: both list its voxels to hop 1,023 and drop the rest", () => {
    const { counts, replay, view, dropped } = f4OnHand(longRunHand());
    const cells = longRun(0);
    expect(counts).toMatchObject({ ...ZERO_PARTS, droppedEntries: LONG_RUN_WEST - 4 });
    expect(dropped).toBe(LONG_RUN_WEST - 4);
    const hops = byVoxel(view, replay).hops;
    expect(hops.size).toBe(1023);
    cells.forEach((c, i) => { expect(hops.get(at(...c)), `hop ${i + 1}`).toBe(i < 1023 ? i + 1 : undefined); });
    expect(cells.length).toBe(LONG_RUN_FIRST - 1 + LONG_RUN_WEST);
  });
});

describe("a lake's uncertain offer at the window's edge (SP7f spec §6.3; the plan's Review Focus 5)", () => {
  /**
   * A 1-wide corridor in rock along z 8, a lake of two sources at its west end: (−32, 100, 8), in the westernmost blocks of
   * column (0, 0)'s 5 × 5, whose nearest drop is 3 blocks east, and (−32, 100, 9). From there one block down every 5 blocks,
   * to x −2, then level into column (0, 0), where the water ends at x 5 (level 7). West of the lake there is rock, which
   * (0, 0)'s window does not know, so the lake's offer east is uncertain. With `spring`, a spring of column (−1, 0) at
   * (−8, 100, 7) falls into the corridor at x −8, so past the drop at x −2 both waters are the same.
   */
  function lakeAtTheEdge(spring: boolean): Hand {
    const h = rock().set(-32, 100, 8, AIR, WATER_SOURCE).set(-32, 100, 9, AIR, WATER_SOURCE);
    let y = 100;
    for (let x = -31; x <= 12; x++) {
      h.set(x, y, 8, AIR);
      if (x <= -2 && (x + 29) % 5 === 0) h.set(x, --y, 8, AIR);
      if (x === -2) h.set(x, --y, 8, AIR);
    }
    if (!spring) return h;
    for (let v = 99; v > 95; v--) h.set(-8, v, 8, AIR);
    return springIn(h.set(-8, 100, 8, AIR), -8, 100, 7);
  }
  /** What lies outside a window of `h`. */
  const farOf = (h: Hand): SettleFar => ({
    solid: (x, y, z) => (h.cells.get(at(x, y, z))?.block ?? h.base(x, y, z)) !== AIR,
    fluid: (x, y, z) => h.cells.get(at(x, y, z))?.fluid ?? NO_FLUID,
  });

  /** Column (0, 0)'s wet voxels by `byte`. */
  const wetOf = (byte: (x: number, y: number, z: number) => number): Map<string, number> => {
    const m = new Map<string, number>();
    for (let y = -64; y < 320; y++) for (let z = 0; z < 16; z++) for (let x = 0; x < 16; x++) {
      const f = byte(x, y, z);
      if (f !== NO_FLUID) m.set(at(x, y, z), f);
    }
    return m;
  };

  test("the bytes are the windowed reference's, which the lake alone gives too", () => {
    const h = lakeAtTheEdge(true);
    const { view, store } = viewOf(h);
    const ref = wetOf(windowedReference(view, 0, 0, 2, farOf(h)));
    expect([...ref]).toEqual([0, 1, 2, 3, 4, 5].map((x) => [at(x, 93, 8), packFluid(FLUID_WATER, x + 2, false, false)]));
    const alone = lakeAtTheEdge(false);
    expect(wetOf(windowedReference(viewOf(alone).view, 0, 0, 2, farOf(alone)))).toEqual(ref);
    expect(fillColumnD(store, ctx, 0, 0, NEVER)).toBe(true);
    const final = store.final(0, 0)!;
    expect(wetOf((x, y, z) => final.fluid(x, y, z))).toEqual(ref);
    // The sure offers were enough: the spring's water already held all the lake's would give.
    const stats = new Int32Array(7);
    decorateStatsInto(stats);
    expect(stats[5]).toBe(0);
  });

  test("recorded, a known gap: D's first visit still animates those 6 voxels, as the spring's; standingAnimated counts them", () => {
    // D keeps the sure offers' phases, in which the lake never came: the window's edge rule looks at the bytes alone.
    const { counts, replay, view } = f4OnHand(lakeAtTheEdge(true));
    const hops = byVoxel(view, replay).hops;
    for (let x = 0; x <= 5; x++) expect(hops.has(at(x, 93, 8)), `the replay at x ${x}`).toBe(false);
    expect(counts).toMatchObject({ ...ZERO_PARTS, standingAnimated: 6, arrivalMismatch: 6 });
  });
});

describe('one fixed-point computation per tile (rulings P11)', () => {
  test('referenceReveal reads the last two-phase referenceSettle of the same view and springs, and throws otherwise', () => {
    const { view, springs } = viewOf(straightFall());
    const other = viewOf(straightFall());
    const message = 'referenceReveal: the last referenceSettle was not two-phase on this view with these springs';
    referenceSettle(view, ALL);
    expect(() => referenceReveal(view, ALL, springs)).toThrow(message);
    referenceSettle(view, ALL, springs);
    expect(() => referenceReveal(other.view, ALL, other.springs)).toThrow(message);
    expect(() => referenceReveal(view, ALL, { ...springs })).toThrow(message);
    expect(referenceReveal(view, ALL, springs).hops.size).toBeGreaterThan(0);
    // It leaves the slot in place: a second read gives the same, then referenceSettleOrigins takes it.
    expect(referenceReveal(view, ALL, springs)).toEqual(referenceReveal(view, ALL, springs));
    referenceSettleOrigins(view, ALL, springs, new Map(), new Set());
    expect(() => referenceReveal(view, ALL, springs)).toThrow(message);
  });

  test("settleRegion by tiles of 2 × 2 chunks equals the whole region's: the bytes, A2's origins and the replay", () => {
    // Both spills end within 7 blocks of their falls, so no run enters a tile from beyond its grown edge.
    const { view, springs } = viewOf(twoColumnsEast());
    const run = (tile: number) => {
      const reveal: SettleReveal = { springs: revealSpringList(view, springs), hops: new Map(), columns: new Map(), reach: new Map(), dropped: new Set(), replayMs: 0, rssPeakMB: 0 };
      const origins = { springs, origins: new Map<number, number>(), contacts: new Set<number>() };
      const bytes = settleRegion(view, tile, origins, reveal);
      return { bytes, origins: origins.origins, reveal: { hops: reveal.hops, columns: reveal.columns, reach: reveal.reach, dropped: reveal.dropped }, rss: reveal.rssPeakMB };
    };
    const whole = run(SIDE);
    const tiled = run(2);
    expect(whole.reveal.hops.size).toBeGreaterThan(100);
    expect(tiled.bytes).toEqual(whole.bytes);
    expect(tiled.origins).toEqual(whole.origins);
    expect(tiled.reveal).toEqual(whole.reveal);
    expect(whole.rss).toBeGreaterThan(0);
    // Every listed voxel's origin is the spring's.
    for (const k of whole.reveal.hops.keys()) expect(whole.origins.get(k)).toBe(ORIGIN_SPRING);
  });

  test("revealSpringList leaves out two adjacent springs (two-faced: A5.adjacentSprings), keeps a lone one", () => {
    const view = { cx0: CX0, cz0: CX0, w: SIDE, h: SIDE };
    const keys = [at(0, 100, 0), at(1, 100, 0), at(8, 100, 8)];
    const list: SpringList = { n: 3, pos: Int32Array.of(...keys.map((s) => referenceSettleKey(view, ...(s.split(',').map(Number) as [number, number, number])))), kind: Uint8Array.of(0, 0, 0), dir: Uint8Array.of(1, 3, 1) };
    const out = revealSpringList(view, list);
    expect(out.n).toBe(1);
    expect(out.pos[0]).toBe(list.pos[2]);
  });
});

describe("SETTLE_WINDOWS[0] generated to D: the two phases and the replay against D's tables (SP7b spec §13.1)", () => {
  let store: VoxelStore;
  let view: RegionView;
  let springs: SpringList;
  let box = { x0: 0, z0: 0, x1: 0, z1: 0 };

  beforeAll(() => {
    // The window's spring column (its springs step accepts the coast window's water spring), then the 7 × 7 around
    // it to T and its 3 × 3 to D (each from its own 5 × 5).
    const w = SETTLE_WINDOWS[0]!;
    const list = newSpringList();
    const found: Array<[number, number]> = [];
    for (let cz = 6 * w.b; cz < 6 * w.b + 6; cz++) {
      for (let cx = 6 * w.a; cx < 6 * w.a + 6; cx++) {
        terrainSpringsDebug(ctx, cx, cz, list);
        if (list.n > 0) found.push([cx, cz]);
      }
    }
    expect(found, 'the coast window holds one spring column').toHaveLength(1);
    const [sx, sz] = found[0]!;
    store = createStore({ shared: false, maxBlockBytes: 64 * MiB, maxByteBytes: 32 * MiB });
    genRegionDInProcess(store, ctx, sx - 3, sz - 3, 7, 7);
    view = regionView(store, sx - 3, sz - 3, 7, 7);
    springs = regionSpringList(view, PARAMS);
    springsOfRegion(view, seedFromInput('42'), PARAMS, springs);
    box = { x0: 16 * (sx - 1), z0: 16 * (sz - 1), x1: 16 * (sx + 2), z1: 16 * (sz + 2) };
  }, 120_000);

  test("referenceSettle with the window's springs equals its one-phase result (the bytes unchanged by the two phases)", () => {
    expect(springs.n).toBeGreaterThan(0);
    const one = referenceSettle(view, box);
    const two = referenceSettle(view, box, revealSpringList(view, springs));
    expect(one.size).toBeGreaterThan(0);
    expect(two).toEqual(one);
  });

  test("the replay against D's tables on the 3 × 3: arrivalMismatch, standingAnimated, finalBytes and isolated 0, with entries listed", () => {
    const rs = revealSpringList(view, springs);
    referenceSettle(view, box, rs);
    const replay = referenceReveal(view, box, rs);
    const origins = new Map<number, number>();
    referenceSettleOrigins(view, box, springs, origins, new Set());
    const tables = new Map<number, Uint32Array>();
    const isolated = new Map<number, Uint32Array | null>();
    for (let cz = box.z0 >> 4; cz < box.z1 >> 4; cz++) {
      for (let cx = box.x0 >> 4; cx < box.x1 >> 4; cx++) {
        const t = store.final(cx, cz)!.revealTable();
        if (t === null) continue;
        tables.set(referenceRevealColumn(view, cx, cz), t.slice());
        isolated.set(referenceRevealColumn(view, cx, cz), isolatedRevealTable(view, ctx, cx, cz));
      }
    }
    const counts = f4RegionCounts(view, {
      interior: box, tables, isolated, replay, origins, matches: NO_MATCHES, decorated: 9,
      reference: (cx, cz) => windowedReference(view, cx, cz, HARNESS_SETTLE_RADIUS, FAR),
      final: (x, y, z) => store.final(x >> 4, z >> 4)!.fluid(x & 15, y, z & 15),
    });
    expect(counts).toMatchObject(ZERO_PARTS);
    expect(tables.size, 'the spring column holds a slot').toBeGreaterThan(0);
    expect(counts.listed).toBeGreaterThan(0);
    expect(counts.listed).toBe(counts.replayed);
    expect(counts.interiorColumns).toBe(9);
  }, 60_000);
});

// --- F4's part functions on hand-built mismatches -----------------------------------------------------------------

describe("F4's caves parts (f4RegionCounts, f4Parts) on hand-built mismatches", () => {
  /** A 5 × 5 view at chunk (0, 0): its interior is column (2, 2) alone. */
  const VIEW = { cx0: 0, cz0: 0, w: 5, h: 5 };
  const K = referenceRevealColumn(VIEW, 2, 2);
  const WEST = referenceRevealColumn(VIEW, 1, 2);
  const key = (x: number, y: number, z: number): number => referenceSettleKey(VIEW, x, y, z);
  /** Column (2, 2)'s voxel index of world voxel (x, y, z). */
  const index = (x: number, y: number, z: number): number => ((y + 64) << 8) | ((z - 32) << 4) | (x - 32);
  const WATER = packFluid(FLUID_WATER, 1, false, false);
  const A: [number, number, number] = [40, 100, 40];
  const B: [number, number, number] = [41, 100, 40];

  /** Two listed voxels A (hop 3) and B (hop 4) of K's own spring, the replay agreeing; `patch` changes one input. */
  function counts(patch: (o: { -readonly [P in keyof F4Inputs]: F4Inputs[P] } & {
    tables: Map<number, Uint32Array>; isolated: Map<number, Uint32Array | null>; origins: Map<number, number>;
    replay: { hops: Map<number, number>; columns: Map<number, number>; reach: Map<number, number[]>; dropped: Set<number> };
  }) => void = () => {}): F4RegionCounts {
    const words = Uint32Array.of(2, 0, 0, packRevealEntry(index(...A), 3, revealOffsetOf(0, 0)), packRevealEntry(index(...B), 4, revealOffsetOf(0, 0)));
    const o = {
      interior: interiorOf(VIEW)!,
      tables: new Map([[K, words]]),
      isolated: new Map<number, Uint32Array | null>([[K, words.slice()]]),
      replay: {
        hops: new Map([[key(...A), 3], [key(...B), 4]]), columns: new Map([[key(...A), K], [key(...B), K]]),
        reach: new Map([[key(...A), [K]], [key(...B), [K]]]), dropped: new Set<number>(),
      },
      origins: new Map([[key(...A), ORIGIN_SPRING], [key(...B), ORIGIN_SPRING]]),
      reference: () => (): number => WATER,
      final: (): number => WATER,
      matches: NO_MATCHES,
      decorated: 1,
    };
    patch(o);
    return f4RegionCounts(VIEW, o);
  }

  test('agreeing inputs: every part 0, the sample recorded', () => {
    expect(interiorOf(VIEW)).toEqual({ x0: 32, z0: 32, x1: 48, z1: 48 });
    expect(counts()).toEqual({
      ...ZERO_PARTS, droppedEntries: 0, tableBytesMax: 20, tableColumns: 1, interiorColumns: 1, crossColumnMeets: 0, lavaHopMax: -1, listed: 2, replayed: 2,
      tSprings: 0, hits: 0, adjacent: 0, decorated: 1, isolatedColumns: 1,
    });
  });

  test('a table with one hop off by 1 → arrivalMismatch 1; a stored column that is not the replay\'s → 1', () => {
    expect(counts((o) => { o.tables.get(K)![3] = packRevealEntry(index(...A), 4, revealOffsetOf(0, 0)); }).arrivalMismatch).toBe(1);
    expect(counts((o) => { o.replay.columns.set(key(...B), WEST); }).arrivalMismatch).toBe(1);
  });

  test('a voxel only one side lists → arrivalMismatch 1 each way', () => {
    expect(counts((o) => { o.replay.hops.set(key(42, 100, 40), 5); o.replay.columns.set(key(42, 100, 40), K); o.replay.reach.set(key(42, 100, 40), [K]); }).arrivalMismatch).toBe(1);
    expect(counts((o) => { o.replay.hops.delete(key(...B)); o.replay.columns.delete(key(...B)); o.replay.reach.delete(key(...B)); }).arrivalMismatch).toBe(1);
  });

  test('links: a voxel two columns reach links them (crossColumnMeets 1); a mask that differs → arrivalMismatch 1', () => {
    const meet = (o: { replay: { reach: Map<number, number[]> } }): void => { o.replay.reach.set(key(...A), [WEST, K]); };
    const bit = revealPairBit(revealOffsetOf(-1, 0), revealOffsetOf(0, 0));
    expect(bit).toBe(revealPairBit(3, 4));
    expect(counts(meet)).toMatchObject({ arrivalMismatch: 1, crossColumnMeets: 1 });
    expect(counts((o) => { meet(o); o.tables.get(K)![1] = 1 << bit; o.isolated.set(K, o.tables.get(K)!.slice()); })).toMatchObject({ ...ZERO_PARTS, crossColumnMeets: 1 });
  });

  test('a listed lake voxel → standingAnimated 1; a settled byte that differs → finalBytes 1', () => {
    expect(counts((o) => { o.origins.set(key(...B), ORIGIN_SKY_OPEN); }).standingAnimated).toBe(1);
    expect(counts((o) => { o.origins.delete(key(...B)); }).standingAnimated).toBe(1);
    const asked: string[] = [];
    const other = (o: { reference: F4Inputs['reference'] }): void => {
      o.reference = (cx, cz) => {
        asked.push(`${cx},${cz}`);
        return (x, y, z) => (key(x, y, z) === key(...A) ? packFluid(FLUID_WATER, 2, false, false) : WATER);
      };
    };
    expect(counts(other).finalBytes).toBe(1);
    expect(asked, 'the reference asked once, for the one column that lists').toEqual(['2,2']);
    // A table with no entry, or a truncated one, asks for none.
    counts((o) => { other(o); o.tables.set(K, Uint32Array.of(0, 0, 0)); });
    counts((o) => { other(o); o.tables.set(K, Uint32Array.of(1 << 16, 0, 0)); });
    expect(asked).toEqual(['2,2']);
  });

  test("a listed voxel the reference holds without the springs → standingAnimated 1 (SP7f); a voxel no entry may name counts in droppedEntries inside the interior alone", () => {
    const standing = counts((o) => { o.replay.hops.delete(key(...B)); o.replay.columns.delete(key(...B)); o.replay.reach.delete(key(...B)); });
    expect([standing.standingAnimated, standing.arrivalMismatch]).toEqual([1, 1]);
    const c = counts((o) => { o.replay.dropped.add(key(42, 100, 40)).add(key(50, 100, 40)); });
    expect(c).toMatchObject({ ...ZERO_PARTS, droppedEntries: 1 });
  });

  test('a truncated header → truncatedColumns 1, its entries not compared (its flow shows complete)', () => {
    const c = counts((o) => { o.tables.set(K, Uint32Array.of(1 << 16, 0, 0)); o.isolated.set(K, Uint32Array.of(1 << 16, 0, 0)); });
    expect(c).toMatchObject({ ...ZERO_PARTS, truncatedColumns: 1, listed: 0, tableBytesMax: 12 });
  });

  test('an isolated table that differs → isolated counts the entries in one only, the links and the truncated bit', () => {
    expect(counts((o) => { o.isolated.set(K, Uint32Array.of(1, 0, 0, o.tables.get(K)![3]!)); }).isolated).toBe(1);
    expect(counts((o) => { o.isolated.set(K, null); }).isolated).toBe(2);
    expect(counts((o) => { o.isolated.get(K)![2] = 1; }).isolated).toBe(1);
    expect(counts((o) => { o.isolated.get(K)![0] = 2 | (1 << 16); }).isolated).toBe(1);
  });

  test('the spring predicate\'s counts pass through; a listed lava voxel records its hop', () => {
    const matches = { hits: 5, tSprings: 6, misses: 1, falseHits: 2, adjacent: 1 };
    expect(counts((o) => { o.matches = matches; })).toMatchObject({ springMisses: 1, springFalseHits: 2, tSprings: 6, hits: 5, adjacent: 1 });
    expect(counts((o) => { o.final = (x) => (x === 41 ? packFluid(FLUID_LAVA, 0, true, false) : WATER); }).lavaHopMax).toBe(4);
  });

  test('f4Parts pools the regions: the parts summed, the largest slot, the share of columns with a slot, the longest lava reveal at 1.5 s a hop', () => {
    const a = counts();
    const b: F4RegionCounts = { ...a, arrivalMismatch: 2, droppedEntries: 5, tableBytesMax: 400, tableColumns: 3, interiorColumns: 9, crossColumnMeets: 4, lavaHopMax: 120 };
    expect(f4Parts([a, b])).toEqual({
      ...ZERO_PARTS, arrivalMismatch: 2, droppedEntries: 5, tableBytesMax: 400, tableColumnsShare: 4 / 10, crossColumnMeets: 4, lavaRevealMaxS: 180,
    });
    expect(f4Parts([a]).lavaRevealMaxS).toBe(0);
  });
});
