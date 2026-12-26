/**
 * The permanence classifier, rule 1 (SP7c spec §2.3, D17, D29; Spec correction 2): a proto water voxel is permanent
 * when it is a spring by SP7b's `springOutlet` over its column's 3 × 3, or untagged (cave byte 0) water whose nearest
 * quart corner is not a lake's; a proto lava voxel is permanent when it is a spring's, else by its pool's body (SP7e
 * spec §9.1); tagged water is permanent when its column's connection search (Point 2 (b)) joins it to open water inside
 * the column's 3 × 3, else finite; a missing 3 × 3 proto or sample gives `CLASS_MISSING`, never cached; the per-column
 * cache answers without reading the inputs. Rule 2 (SP7f spec §7.2): a water voxel that is not proto fluid is permanent
 * when the walk upstream over the generated water reaches a permanent source, or when nothing generated feeds it; the
 * reveal table's fast path agrees with it. Lava's flows take the same rule over the generated lava (SP7e spec §9.1).
 */
import { readFileSync } from 'node:fs';
import { describe, expect, test, vi } from 'vitest';
import { CAVE_KIND } from '../../src/core/constants';
import { colKey } from '../../src/core/coords';
import { DEFAULTS } from '../../src/core/params/defaults';
import { seedFromInput } from '../../src/core/seed';
import {
  buildColumnSample, LEVEL_FIELDS, latticeIndex, newColumnSample, SAMPLE_FIELDS, type ColumnSample,
} from '../../src/gen/column/columnStage';
import { createGenContext } from '../../src/gen/context';
import { createFlowWalk, type FlowWalk } from '../../src/sim/flowWalk';
import {
  bodyPermanent, CLASS_FINITE, CLASS_MISSING, CLASS_PERMANENT, createPermanence, createSimSampler, footprintFitsAxis,
  type PermanenceInputs, type ProtoColumn,
} from '../../src/sim/permanence';
import { GATHER_MAX_VOXELS, GATHER_RADIUS, PERMANENT_BODY_VOXELS } from '../../src/sim/simLimits';
import {
  FLUID_LAVA, FLUID_WATER, fluidFalling, fluidType, LAVA_SOURCE, NO_FLUID, packFluid, WATER_SOURCE,
} from '../../src/world/blocks/fluid';
import { AIR, STONE } from '../../src/world/blocks/index';
import { createStore } from '../../src/world/store/store';
import { referenceSettleKey } from '../harness/refs';
import { regionView } from '../harness/regionView';
import { settledView } from '../harness/settledView';
import { createSimWorld, lakeRimWorld, uniformSample, type SimWorld } from '../harness/simWorld';
import { settledBytes } from '../harness/water';

/** A hand-built column sample: every lattice point holds the same lake mask, surface water level and flags. */
function handSample(cx: number, cz: number, lakeMask: number, level: number, flags = 0): ColumnSample {
  const s = newColumnSample();
  s.cx = cx;
  s.cz = cz;
  s.f.lakeMask.fill(lakeMask);
  s.f.lakeLevel.fill(lakeMask === 1 ? level : -Infinity);
  s.f.surfaceWaterLevel.fill(level);
  s.flags.fill(flags);
  return s;
}

/**
 * A test world over maps of block, proto fluid and cave byte by world voxel (every other voxel is stone, dry, cave 0),
 * flowing water in the generated value only (`flow`), hand-built samples per column (by default the sea's: `lakeMask`
 * 0, level 63), columns whose proto or sample is missing, and a call counter per input method.
 */
function fakeWorld() {
  const key = (x: number, y: number, z: number): string => `${x},${y},${z}`;
  const blocks = new Map<string, number>();
  const fluids = new Map<string, number>();
  const flows = new Map<string, number>();
  const caves = new Map<string, number>();
  const samples = new Map<string, ColumnSample | null>();
  const noProto = new Set<string>();
  /** When set, only columns inside [cxa, cxb] × [cza, czb] have a proto. */
  let protoRange: [number, number, number, number] | null = null;
  const hasProto = (cx: number, cz: number): boolean => !noProto.has(`${cx},${cz}`)
    && (protoRange === null || (cx >= protoRange[0] && cx <= protoRange[1] && cz >= protoRange[2] && cz <= protoRange[3]));
  const calls = { proto: 0, generated: 0, sample: 0 };
  /** `hasProto`'s calls (a presence test building no view). */
  const presence = { calls: 0 };
  /** The sections (`cx,cz,sy`) holding a set block, fluid or flow, and a set cave byte: every other section reads uniform. */
  const fluidSections = new Set<string>();
  const caveSections = new Set<string>();
  const sectionOf = (x: number, y: number, z: number): string => `${x >> 4},${z >> 4},${(y + 64) >> 4}`;
  const column = (cx: number, cz: number, generated: boolean): ProtoColumn => {
    const fluid = (lx: number, y: number, lz: number): number => {
      const k = key(16 * cx + lx, y, 16 * cz + lz);
      return (generated ? flows.get(k) : undefined) ?? fluids.get(k) ?? NO_FLUID;
    };
    const cave = (lx: number, y: number, lz: number): number => caves.get(key(16 * cx + lx, y, 16 * cz + lz)) ?? 0;
    /** Section `sy` of `read` (voxel index ly·256 + lz·16 + lx), or `uniform` when `sections` does not name it. */
    const section = (sy: number, sections: Set<string>, uniform: number, read: (lx: number, y: number, lz: number) => number): Uint8Array | number => {
      if (!sections.has(`${cx},${cz},${sy}`)) return uniform;
      const out = new Uint8Array(4096);
      for (let i = 0; i < 4096; i++) out[i] = read(i & 15, 16 * sy - 64 + (i >> 8), (i >> 4) & 15);
      return out;
    };
    return {
      block: (lx, y, lz) => blocks.get(key(16 * cx + lx, y, 16 * cz + lz)) ?? STONE,
      fluid,
      cave,
      sectionBlocks: (sy) => {
        if (!fluidSections.has(`${cx},${cz},${sy}`)) return STONE;
        const out = new Uint16Array(4096);
        for (let i = 0; i < 4096; i++) out[i] = blocks.get(key(16 * cx + (i & 15), 16 * sy - 64 + (i >> 8), 16 * cz + ((i >> 4) & 15))) ?? STONE;
        return out;
      },
      sectionFluid: (sy) => section(sy, fluidSections, NO_FLUID, fluid),
      sectionCave: (sy) => section(sy, caveSections, 0, cave),
      revealTable: () => null,
    };
  };
  const inputs: PermanenceInputs = {
    proto: (cx, cz) => { calls.proto++; return hasProto(cx, cz) ? column(cx, cz, false) : null; },
    hasProto: (cx, cz) => { presence.calls++; return hasProto(cx, cz); },
    generated: (cx, cz) => { calls.generated++; return hasProto(cx, cz) ? column(cx, cz, true) : null; },
    decorated: () => true,
    sample: (cx, cz) => {
      calls.sample++;
      const s = samples.get(`${cx},${cz}`);
      return s === undefined ? handSample(cx, cz, 0, 63) : s;
    },
  };
  const w = {
    inputs, calls, presence,
    /** Sets voxel (x, y, z): its block, proto fluid byte and cave byte. */
    set(x: number, y: number, z: number, block: number, fluid = NO_FLUID, cave = 0) {
      blocks.set(key(x, y, z), block);
      fluids.set(key(x, y, z), fluid);
      caves.set(key(x, y, z), cave);
      fluidSections.add(sectionOf(x, y, z));
      caveSections.add(sectionOf(x, y, z));
      return w;
    },
    /** Water at (x, y, z) open to the air above (no spring: its top is passable). */
    pool(x: number, y: number, z: number, cave = 0) { return w.set(x, y, z, AIR, WATER_SOURCE, cave).set(x, y + 1, z, AIR); },
    /** A row of water sources at x = xa … xb, (y, z): tagged (cheese) when `tagged`, else untagged. */
    row(xa: number, xb: number, y: number, z: number, tagged: boolean) {
      for (let x = xa; x <= xb; x++) w.set(x, y, z, AIR, WATER_SOURCE, tagged ? CAVE_KIND.cheese : 0);
      return w;
    },
    /** An AIR voxel dry in the proto and holding flowing `fluid` in the generated value (a settled flow). */
    flow(x: number, y: number, z: number, fluid: number) { w.set(x, y, z, AIR); flows.set(key(x, y, z), fluid); fluidSections.add(sectionOf(x, y, z)); return w; },
    sample(cx: number, cz: number, s: ColumnSample | null) { samples.set(`${cx},${cz}`, s); return w; },
    dropProto(cx: number, cz: number) { noProto.add(`${cx},${cz}`); return w; },
    restoreProto(cx: number, cz: number) { noProto.delete(`${cx},${cz}`); return w; },
    /** Only columns cxa … cxb × cza … czb have a proto from now on. */
    protosIn(cxa: number, cxb: number, cza: number, czb: number) { protoRange = [cxa, cxb, cza, czb]; return w; },
  };
  return w;
}

/** A row of lava sources of an aquifer pool (tagged) at x = xa … xb, (y, z). */
const lavaRow = (w: ReturnType<typeof fakeWorld>, xa: number, xb: number, y: number, z: number) => {
  for (let x = xa; x <= xb; x++) w.set(x, y, z, AIR, LAVA_SOURCE, CAVE_KIND.cheese);
  return w;
};

/** The connection search's and rule 2's stats of an instance that ran neither. */
const NO_SEARCH = {
  searches: 0, searchVisits: 0, searchVisitsMax: 0, components: 0, componentsAtBound: 0, componentsBySize: 0,
  componentsByFootprint: 0, walks: 0, walkVisitsMax: 0, walkReach: 0, orphans: 0, fastPathColumns: 0,
};

describe('the permanence classifier, rule 1 (SP7c spec §2.3, D17)', () => {
  test('a spring by SP7b\'s predicate is permanent', () => {
    // AIR, cave 0, WATER_SOURCE; stone above, below and on three sides; the fourth (east) side dry air. Under a lake's
    // corners, so only the spring rule makes it permanent.
    const w = fakeWorld().sample(0, 0, handSample(0, 0, 1, 70));
    w.set(5, 10, 5, AIR, WATER_SOURCE).set(6, 10, 5, AIR);
    // A second spring on the column's east edge, its outlet in column (1, 0): the predicate reads the 3 × 3 window.
    w.set(15, 20, 5, AIR, WATER_SOURCE).set(16, 20, 5, AIR);
    const p = createPermanence(w.inputs);
    expect(p.classOf(5, 10, 5)).toBe(CLASS_PERMANENT);
    expect(p.classOf(15, 20, 5)).toBe(CLASS_PERMANENT);
  });

  test('two open sides is not a spring; it falls to the untagged rule', () => {
    const shape = (lakeMask: number, level: number) => fakeWorld().sample(0, 0, handSample(0, 0, lakeMask, level))
      .set(5, 10, 5, AIR, WATER_SOURCE).set(6, 10, 5, AIR).set(4, 10, 5, AIR);
    expect(createPermanence(shape(1, 70).inputs).classOf(5, 10, 5), 'lakeMask 1').toBe(CLASS_FINITE);
    expect(createPermanence(shape(0, 63).inputs).classOf(5, 10, 5), 'lakeMask 0').toBe(CLASS_PERMANENT);
  });

  test('untagged water under the sea\'s corner is permanent', () => {
    const w = fakeWorld().sample(2, -3, handSample(2, -3, 0, 63)).pool(37, 60, -41);
    expect(createPermanence(w.inputs).classOf(37, 60, -41)).toBe(CLASS_PERMANENT);
  });

  test('`close` drops every class and answers "unknown" until `open` (SP7e spec §12.4)', () => {
    const p = createPermanence(fakeWorld().sample(2, -3, handSample(2, -3, 0, 63)).pool(37, 60, -41).inputs);
    p.prepare(2, -3, Infinity);
    expect([p.classOf(37, 60, -41), p.openWater(37, 60, -41), p.ready(2, -3), p.tickReady(2, -3)]).toEqual([CLASS_PERMANENT, true, true, true]);
    expect(p.stats.columns).toBeGreaterThan(0);
    p.close();
    expect(p.prepare(2, -3, 1000), 'prepare spends nothing').toBe(0);
    expect([p.classOf(37, 60, -41), p.openWater(37, 60, -41), p.ready(2, -3), p.tickReady(2, -3)]).toEqual([CLASS_MISSING, false, false, false]);
    expect(p.stats.columns, 'nothing kept').toBe(0);
    p.open();
    expect([p.classOf(37, 60, -41), p.openWater(37, 60, -41), p.tickReady(2, -3)]).toEqual([CLASS_PERMANENT, true, true]);
  });

  test('untagged water under a lake\'s corner is finite', () => {
    const w = fakeWorld().sample(2, -3, handSample(2, -3, 1, 70)).pool(37, 68, -41);
    expect(createPermanence(w.inputs).classOf(37, 68, -41)).toBe(CLASS_FINITE);
  });

  test('untagged water at a river corner is permanent', () => {
    // A river corner as the generator writes it (riverWet, flags bit 0; the sea's level, a lake mask below 1). Rule 1
    // reads only the lake mask (`≠ 1`, §2.3), never `flags`: the case is "lakeMask 0.4 is not a lake".
    const w = fakeWorld().sample(0, 0, handSample(0, 0, 0.4, 63, 1)).pool(8, 63, 8);
    expect(createPermanence(w.inputs).classOf(8, 63, 8)).toBe(CLASS_PERMANENT);
  });

  test('the nearest quart corner decides open water; lake water beside it is one body with it (SP7d D12)', () => {
    // Corner (0, 0) under a lake, corner (1, 0) under the sea; lz 0 reads row 0. lx 1 → corner 0, lx 3 → corner 1, lx 2
    // ties to the lower corner. The lake water at x 1 … 2 is a path to the open water at x 3: joined, permanent.
    const s = handSample(0, 0, 0, 63);
    s.f.lakeMask[latticeIndex(0, 0)] = 1;
    s.f.surfaceWaterLevel[latticeIndex(0, 0)] = 70;
    const w = fakeWorld().sample(0, 0, s).pool(1, 66, 0).pool(3, 66, 0).pool(2, 66, 0);
    const p = createPermanence(w.inputs);
    expect([p.openWater(1, 66, 0), p.openWater(3, 66, 0), p.openWater(2, 66, 0)]).toEqual([false, true, false]);
    expect([p.classOf(1, 66, 0), p.classOf(2, 66, 0), p.classOf(3, 66, 0)]).toEqual([CLASS_PERMANENT, CLASS_PERMANENT, CLASS_PERMANENT]);
  });

  test('tagged water is classified by the connection search, not its corner', () => {
    // Under the sea's corners, a tagged (aquifer) voxel joined to no open water is finite: only the search makes it permanent.
    const w = fakeWorld().pool(5, 40, 5, CAVE_KIND.cheese);
    expect(createPermanence(w.inputs).classOf(5, 40, 5)).toBe(CLASS_FINITE);
  });

  test('a lava spring is endless, one of two side by side too', () => {
    const w = fakeWorld().set(5, 40, 5, AIR, LAVA_SOURCE).set(6, 40, 5, AIR, LAVA_SOURCE);     // cave byte 0
    // One alone in a spring's shape, and a small aquifer pool (tagged).
    lavaRow(w.set(9, 30, 9, AIR, LAVA_SOURCE).set(10, 30, 9, AIR), 2, 4, -55, 12);
    const p = createPermanence(w.inputs);
    expect([p.classOf(5, 40, 5), p.classOf(6, 40, 5)]).toEqual([CLASS_PERMANENT, CLASS_PERMANENT]);
    expect(p.classOf(9, 30, 9), 'alone').toBe(CLASS_PERMANENT);
    expect(p.stats, 'a spring asks no search').toMatchObject({ searches: 0, classified: 3 });
    expect(p.classOf(3, -55, 12), 'a small pool').toBe(CLASS_FINITE);
  });

  test('a missing proto gives CLASS_MISSING, never cached', () => {
    const w = fakeWorld().pool(5, 60, 5);
    const p = createPermanence(w.inputs);
    // A neighbour of the 3 × 3, then the column's own proto.
    w.dropProto(1, 1);
    expect(p.classOf(5, 60, 5)).toBe(CLASS_MISSING);
    w.restoreProto(1, 1).dropProto(0, 0);
    expect(p.classOf(5, 60, 5)).toBe(CLASS_MISSING);
    expect(w.calls.sample, 'no sample without the 3 × 3').toBe(0);
    expect(p.stats).toEqual({ ...NO_SEARCH, columns: 0, samplesBuilt: 0, classified: 0 });
    w.restoreProto(0, 0);
    expect(p.classOf(5, 60, 5)).toBe(CLASS_PERMANENT);
    // A null sample is missing too, and leaves no entry.
    const q = createPermanence(fakeWorld().pool(5, 60, 5).sample(0, 0, null).inputs);
    expect(q.classOf(5, 60, 5)).toBe(CLASS_MISSING);
    expect(q.stats).toEqual({ ...NO_SEARCH, columns: 0, samplesBuilt: 0, classified: 0 });
  });

  test('the cache answers without reading the inputs', () => {
    const w = fakeWorld().pool(5, 60, 5).pool(6, 60, 5).pool(21, 60, 5);
    const p = createPermanence(w.inputs);
    expect(p.classOf(5, 60, 5)).toBe(CLASS_PERMANENT);
    expect(w.calls, 'the first classOf reads the 3 × 3 and the sample').toEqual({ proto: 9, generated: 0, sample: 1 });
    expect(p.classOf(5, 60, 5)).toBe(CLASS_PERMANENT);
    expect(w.calls, 'the second reads nothing').toEqual({ proto: 9, generated: 0, sample: 1 });
    // Another voxel of the column reads the protos but keeps the column's sample.
    expect(p.classOf(6, 60, 5)).toBe(CLASS_PERMANENT);
    expect(w.calls.sample).toBe(1);
    expect(p.stats).toEqual({ ...NO_SEARCH, columns: 1, samplesBuilt: 1, classified: 2 });
    // A finite class is cached as well (a one-voxel lake: the search read the 3 × 3's samples, SP7d D12).
    const lake = fakeWorld().sample(0, 0, handSample(0, 0, 1, 70)).pool(5, 60, 5);
    const q = createPermanence(lake.inputs);
    expect(q.classOf(5, 60, 5)).toBe(CLASS_FINITE);
    expect(q.classOf(5, 60, 5)).toBe(CLASS_FINITE);
    expect(lake.calls).toEqual({ proto: 9, generated: 0, sample: 9 });
    // drop forgets the column; dropAll forgets every column.
    p.drop(0, 0);
    expect(p.stats.columns).toBe(0);
    expect(p.classOf(5, 60, 5)).toBe(CLASS_PERMANENT);
    expect(w.calls.sample, 'drop: the sample is built again').toBe(2);
    expect(p.classOf(21, 60, 5)).toBe(CLASS_PERMANENT);
    expect(p.stats.columns).toBe(2);
    p.dropAll();
    expect(p.stats.columns).toBe(0);
    const before = w.calls.proto;
    expect(p.classOf(5, 60, 5)).toBe(CLASS_PERMANENT);
    expect(p.classOf(21, 60, 5)).toBe(CLASS_PERMANENT);
    expect(w.calls.sample, 'dropAll: both samples are built again').toBe(5);
    expect(w.calls.proto - before, 'dropAll released every view: (0, 0)\'s 3 × 3, then the three (1, 0) adds').toBe(12);
    expect(p.stats).toEqual({ ...NO_SEARCH, columns: 2, samplesBuilt: 5, classified: 6 });
  });

  test('hasProto is required; the proto views are held per column; a presence test builds no view (rulings R12, R15)', () => {
    const w = fakeWorld().pool(5, 60, 5).pool(6, 60, 5).pool(7, 60, 5).pool(8, 60, 5).pool(21, 60, 5);
    // No caller can leave the presence test out (so the handler's tickReady never builds its 81 views).
    // @ts-expect-error -- inputs without hasProto do not type-check
    const noPresence: PermanenceInputs = { proto: w.inputs.proto, generated: w.inputs.generated, sample: w.inputs.sample };
    expect(noPresence.hasProto).toBeUndefined();
    const p = createPermanence(w.inputs);
    expect(p.classOf(5, 60, 5)).toBe(CLASS_PERMANENT);
    expect(w.calls.proto, 'the 3 × 3 fetched once').toBe(9);
    expect(p.classOf(6, 60, 5)).toBe(CLASS_PERMANENT);
    expect(w.calls.proto, 'another voxel of the column: the held views').toBe(9);
    expect(p.classOf(21, 60, 5)).toBe(CLASS_PERMANENT);
    expect(w.calls.proto, 'column (1, 0): only the three columns not yet held').toBe(12);
    expect(p.tickReady(1, 0)).toBe(true);
    expect(p.openWater(5, 60, 5)).toBe(true);
    expect(w.calls.proto, 'tickReady and openWater build no view').toBe(12);
    expect(w.presence.calls).toBeGreaterThan(81);
    // A proto gone: the presence test says so, and the held view is not read.
    w.dropProto(1, 1);
    expect(p.classOf(7, 60, 5)).toBe(CLASS_MISSING);
    expect(p.tickReady(1, 0)).toBe(false);
    w.restoreProto(1, 1);
    expect(p.classOf(7, 60, 5)).toBe(CLASS_PERMANENT);
    expect(w.calls.proto).toBe(12);
    // drop releases the column's view, fetched again at its next use; dropAll releases every view.
    p.drop(1, 1);
    expect(p.classOf(8, 60, 5)).toBe(CLASS_PERMANENT);
    expect(w.calls.proto).toBe(13);
    p.dropAll();
    expect(p.classOf(5, 60, 5)).toBe(CLASS_PERMANENT);
    expect(w.calls.proto).toBe(22);
  });

  test('createSimSampler builds the column\'s sample', () => {
    const ctx = createGenContext(seedFromInput('42'), DEFAULTS);
    const got = createSimSampler(createGenContext(seedFromInput('42'), DEFAULTS))(3, -2);
    const want = buildColumnSample(ctx, 3, -2, newColumnSample());
    expect([got.cx, got.cz]).toEqual([3, -2]);
    for (const k of [...SAMPLE_FIELDS, ...LEVEL_FIELDS]) expect(Array.from(got.f[k]), k).toEqual(Array.from(want.f[k]));
    expect(Array.from(got.flags)).toEqual(Array.from(want.flags));
    expect(Array.from(got.biome)).toEqual(Array.from(want.biome));
    // A fresh sample per call.
    const sampler = createSimSampler(ctx);
    expect(sampler(3, -2)).not.toBe(sampler(3, -2));
  });

  test('a voxel that is not proto water is classified by rule 2 (Task 12)', () => {
    // A source open to the east onto a one-voxel flow (level 1 in the generated value), stone around; a lava flow and
    // a dry voxel beside. Under the sea's corners the source is permanent and so is its flow; under a lake's, finite. The
    // lava flow, which nothing generated feeds, is permanent (SP7e spec §9.1).
    const shape = (lakeMask: number) => fakeWorld().sample(0, 0, handSample(0, 0, lakeMask, lakeMask === 1 ? 70 : 63))
      .pool(5, 60, 5).flow(6, 60, 5, packFluid(FLUID_WATER, 1)).flow(9, 60, 9, packFluid(FLUID_LAVA, 2)).set(9, 61, 9, AIR);
    const sea = shape(0);
    const p = createPermanence(sea.inputs);
    expect(p.classOf(6, 60, 5), 'the sea\'s flow').toBe(CLASS_PERMANENT);
    expect(p.classOf(9, 60, 9), 'lava').toBe(CLASS_PERMANENT);
    expect(p.classOf(9, 61, 9), 'dry').toBe(CLASS_FINITE);
    expect(p.stats, 'the lava flow an orphan').toMatchObject({ walks: 2, orphans: 1, fastPathColumns: 0 });
    expect(sea.calls.generated, 'rule 2 reads the generated values').toBeGreaterThan(0);
    expect(createPermanence(shape(1).inputs).classOf(6, 60, 5), 'the lake\'s flow').toBe(CLASS_FINITE);
  });
});

/**
 * The connection search (SP7c spec §2.3, Point 2 (b)). Column C = (0, 0); its window W is x, z ∈ [−16, 32), y −64 … 319.
 * Samples default to the sea's (`lakeMask` 0), so untagged water is open water unless a test gives it a lake's corner.
 */
describe('the connection search (SP7c spec §2.3, Point 2 (b))', () => {
  test('a cave joined to the sea inside C\'s window is permanent', () => {
    // A tagged tube x 4 … 20 (into column (1, 0)), its end a 6-neighbour of untagged sea water at x 21 … 24, inside W.
    const w = fakeWorld().row(4, 20, 40, 8, true);
    for (let y = 39; y <= 41; y++) for (let z = 7; z <= 9; z++) w.row(21, 24, y, z, false);
    const p = createPermanence(w.inputs);
    expect(p.classOf(4, 40, 8)).toBe(CLASS_PERMANENT);
    expect(p.classOf(15, 40, 8)).toBe(CLASS_PERMANENT);
    expect(p.stats).toMatchObject({ searches: 1, components: 1, componentsAtBound: 0, searchVisits: 17, searchVisitsMax: 17 });
    // Only C's voxels (x 4 … 15) take C's result; the sea is never visited.
    expect(p.stats.classified).toBe(12);
    expect(w.calls, 'the 3 × 3\'s protos and samples, never the generated value').toEqual({ proto: 9, generated: 0, sample: 9 });
  });

  test('an unjoined cave is finite', () => {
    const p = createPermanence(fakeWorld().row(4, 10, 40, 8, true).inputs);
    expect(p.classOf(4, 40, 8)).toBe(CLASS_FINITE);
    expect(p.classOf(10, 40, 8)).toBe(CLASS_FINITE);
    expect(p.stats).toMatchObject({ searches: 1, components: 1, componentsAtBound: 0, searchVisits: 7, classified: 7 });
  });

  test('the sea is a target, never a path', () => {
    // Two pockets joined only through sea voxels: A x 2 … 4, the sea x 5 … 6, B x 7 … 9. Each joins the sea it touches,
    // but the search never walks through the sea: two components, the sea's voxels neither visited nor marked by it.
    const w = fakeWorld().row(2, 4, 40, 8, true).row(5, 6, 40, 8, false).row(7, 9, 40, 8, true);
    // A third pocket (x 5 … 6, y 41, z 9) whose only links to A, B and the sea are diagonal: no 6-neighbour, finite.
    w.row(5, 6, 41, 9, true);
    const p = createPermanence(w.inputs);
    expect(p.classOf(2, 40, 8), 'A').toBe(CLASS_PERMANENT);
    expect(p.classOf(9, 40, 8), 'B').toBe(CLASS_PERMANENT);
    expect(p.classOf(5, 41, 9), 'the pocket not beside the sea').toBe(CLASS_FINITE);
    expect(p.stats).toMatchObject({ searches: 1, components: 3, componentsAtBound: 0, searchVisits: 8, classified: 8 });
    // The sea voxel is classified by rule 1 at its own first classOf, never by the search.
    expect(p.classOf(5, 40, 8)).toBe(CLASS_PERMANENT);
    expect(p.stats.classified).toBe(9);
  });

  test('a lake is a path, never a target (SP7d D12): a cave joined to the sea through a lake is permanent', () => {
    // Column (1, 0)'s corners at i = 0 (x 16 … 18) are a lake's, the rest the sea's. At y 40, z 8: A tagged x 12 … 15
    // (in C), the lake x 16 … 17, B tagged x 18 … 19, the sea x 20 … 22. A reaches the sea through the lake and B.
    const s = handSample(1, 0, 0, 63);
    for (let j = 0; j <= 4; j++) {
      s.f.lakeMask[latticeIndex(0, j)] = 1;
      s.f.surfaceWaterLevel[latticeIndex(0, j)] = 70;
      s.f.lakeLevel[latticeIndex(0, j)] = 70;
    }
    const w = fakeWorld().sample(1, 0, s).row(12, 15, 40, 8, true).row(16, 17, 40, 8, false).row(18, 19, 40, 8, true)
      .row(20, 22, 40, 8, false);
    const p = createPermanence(w.inputs);
    expect(p.classOf(12, 40, 8), 'A, joined through the lake').toBe(CLASS_PERMANENT);
    expect(p.classOf(16, 40, 8), 'the lake').toBe(CLASS_PERMANENT);
    expect(p.classOf(18, 40, 8), 'B').toBe(CLASS_PERMANENT);
    expect(p.stats).toMatchObject({ searches: 2, components: 2, componentsAtBound: 0 });
  });

  test('flowing water is not a path', () => {
    // At z 8: A tagged x 10 … 12, flowing (non-proto) water at x 13, B tagged x 14 … 15 beside the sea at x 16 … 17.
    // At z 4 the same with lava in the link's place.
    const w = fakeWorld().row(10, 12, 40, 8, true).flow(13, 40, 8, packFluid(FLUID_WATER, 1)).row(14, 15, 40, 8, true)
      .row(16, 17, 40, 8, false);
    w.row(10, 12, 40, 4, true).set(13, 40, 4, AIR, LAVA_SOURCE).row(14, 15, 40, 4, true).row(16, 17, 40, 4, false);
    const p = createPermanence(w.inputs);
    expect(p.classOf(10, 40, 8), 'A, behind the flow').toBe(CLASS_FINITE);
    expect(p.classOf(14, 40, 8), 'B').toBe(CLASS_PERMANENT);
    expect(p.classOf(10, 40, 4), 'behind lava').toBe(CLASS_FINITE);
    expect(p.classOf(14, 40, 4)).toBe(CLASS_PERMANENT);
    expect(p.stats).toMatchObject({ searches: 1, components: 4, searchVisits: 10 });
    expect(w.calls.generated, 'the search reads the protos only').toBe(0);
  });

  test('a bound hit is permanent and counted (SP7d D11)', () => {
    // A tagged tube x 4 … 31 reaches W's east ring (x 31); the sea beyond it at x 32 … 34 lies outside W.
    const w = fakeWorld().row(4, 31, 40, 8, true).row(32, 34, 40, 8, false);
    const p = createPermanence(w.inputs);
    expect(p.classOf(4, 40, 8)).toBe(CLASS_PERMANENT);
    expect(p.stats).toMatchObject({ searches: 1, components: 1, componentsAtBound: 1, searchVisits: 28, classified: 12 });
    expect(w.calls.proto, 'nothing outside W is read').toBe(9);
    // Column (1, 0)'s own window (x 0 … 47) reaches the sea: the same body is permanent there (D4).
    expect(p.classOf(20, 40, 8)).toBe(CLASS_PERMANENT);
    expect(p.stats).toMatchObject({ searches: 2, components: 2, componentsAtBound: 1 });
  });

  test('each voxel is visited at most once per search', () => {
    // A 12 × 6 × 12 tagged block in C, a tube x 14 … 20 joining a 5 × 5 × 5 block in column (1, 0), a separate blob in
    // C, and a tagged run in column (−1, 0) that no seed of C reaches.
    const w = fakeWorld();
    const block = (xa: number, xb: number, ya: number, yb: number, za: number, zb: number) => {
      for (let y = ya; y <= yb; y++) for (let z = za; z <= zb; z++) w.row(xa, xb, y, z, true);
    };
    block(2, 13, 30, 35, 2, 13);
    w.row(14, 20, 32, 7, true);
    block(21, 25, 30, 34, 5, 9);
    block(3, 5, 50, 51, 3, 5);
    w.row(-10, -8, 30, 2, true);
    const taggedInW = 864 + 7 + 125 + 18 + 3;
    const p = createPermanence(w.inputs);
    let n = 0;
    for (let y = 30; y <= 35; y++) for (let z = 2; z <= 13; z++) for (let x = 2; x <= 13; x++) n += p.classOf(x, y, z) === CLASS_FINITE ? 1 : 0;
    expect(n).toBe(864);
    expect(p.classOf(15, 32, 7)).toBe(CLASS_FINITE);
    expect(p.classOf(4, 51, 4)).toBe(CLASS_FINITE);
    expect(p.stats.searchVisits).toBeLessThanOrEqual(taggedInW);
    expect(p.stats).toMatchObject({
      searches: 1, components: 2, componentsAtBound: 0, searchVisits: taggedInW - 3, searchVisitsMax: taggedInW - 3,
      classified: 864 + 2 + 18,
    });
  });

  test('a missing window proto', () => {
    const w = fakeWorld().row(4, 10, 40, 8, true);
    const p = createPermanence(w.inputs);
    w.dropProto(1, 1);
    expect(p.classOf(4, 40, 8)).toBe(CLASS_MISSING);
    expect(p.stats).toMatchObject({ searches: 0, classified: 0 });
    w.restoreProto(1, 1);
    expect(p.classOf(4, 40, 8)).toBe(CLASS_FINITE);
    expect(p.stats).toMatchObject({ searches: 1, classified: 7 });
    // A missing sample of the 3 × 3 is missing too: no search, nothing of C marked; once back, the class.
    const v = fakeWorld().row(4, 10, 40, 8, true).sample(-1, 1, null);
    const q = createPermanence(v.inputs);
    expect(q.classOf(4, 40, 8)).toBe(CLASS_MISSING);
    expect(q.stats).toMatchObject({ searches: 0, classified: 0 });
    v.sample(-1, 1, handSample(-1, 1, 0, 63));
    expect(q.classOf(4, 40, 8)).toBe(CLASS_FINITE);
    expect(q.stats).toMatchObject({ searches: 1, classified: 7 });
  });

  test('`columns` lists the columns with notes; `drop` forgets its own alone (SP7e spec §9.7)', () => {
    const w = fakeWorld().row(4, 10, 40, 8, true).row(164, 170, 40, 8, true);
    const p = createPermanence(w.inputs);
    expect(Array.from(p.columns())).toEqual([]);
    p.classOf(4, 40, 8);
    p.classOf(164, 40, 8);
    // Each search took its 3 × 3's samples and views.
    const around = (cx: number): number[] => {
      const keys: number[] = [];
      for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) keys.push(colKey(cx + dx, dz));
      return keys;
    };
    const sorted = (keys: number[]): number[] => [...keys].sort((a, b) => a - b);
    expect(Array.from(p.columns())).toEqual(sorted([...around(0), ...around(10)]));
    p.drop(0, 0);
    expect(Array.from(p.columns())).toEqual(sorted([...around(0).filter((k) => k !== colKey(0, 0)), ...around(10)]));
    p.dropAll();
    expect(Array.from(p.columns())).toEqual([]);
    // A column with nothing but its held view: `openWater` over a dry voxel reads the column's proto and no sample.
    expect(p.openWater(645, 40, 8)).toBe(false);
    expect(p.stats.columns, 'no entry').toBe(0);
    expect(Array.from(p.columns())).toEqual([colKey(40, 0)]);
    p.drop(40, 0);
    expect(Array.from(p.columns())).toEqual([]);
    // One with nothing but what it lacks (no proto in its 3 × 3: no view, no entry) is listed too.
    w.protosIn(-2, 2, -2, 2);
    p.prepare(20, 0, Infinity);
    expect(p.stats.columns, 'no entry').toBe(0);
    expect(Array.from(p.columns())).toEqual([colKey(20, 0)]);
    p.drop(20, 0);
    expect(Array.from(p.columns())).toEqual([]);
    // And one with nothing but a walk's answers, water's or lava's. A column a walk reads takes a held view as well, so
    // no world shows these alone: the two walks' lists are given, in the order `columns` asks for them.
    const walk = Object.getPrototypeOf(createFlowWalk({ generated: () => -1, protoFluid: () => -1, sourceClass: () => CLASS_MISSING }, FLUID_WATER)) as FlowWalk;
    const keys = vi.spyOn(walk, 'columnKeys').mockReturnValueOnce([colKey(30, 0)]).mockReturnValueOnce([colKey(31, 0)]);
    try {
      expect(Array.from(p.columns())).toEqual(sorted([colKey(30, 0), colKey(31, 0)]));
    } finally {
      keys.mockRestore();
    }
  });

  test('a search half-way: dropping a column over 4 away lets it go on, dropping its own starts it again (SP7e spec §9.7)', () => {
    // The cave joined to the sea of the first case.
    const w = fakeWorld().row(4, 20, 40, 8, true);
    for (let y = 39; y <= 41; y++) for (let z = 7; z <= 9; z++) w.row(21, 24, y, z, false);
    let starts = 0;
    const p = createPermanence(w.inputs, { onSearch: (phase) => { if (phase === 'start') starts++; } });
    /** `prepare`s column (0, 0) one visit at a time until `done`. */
    const until = (done: () => boolean): void => {
      for (let calls = 0; !done(); calls++) {
        p.prepare(0, 0, 1);
        if (calls > 5_000) throw new Error('prepare makes no progress');
      }
    };
    expect(p.searching(0, 0), 'nothing in progress').toBe(false);
    until(() => starts === 1);
    expect(p.stats.searches, 'half-way').toBe(0);
    for (const [cx, cz, want] of [[0, 0, true], [4, 0, true], [-4, 4, true], [5, 0, false], [0, -5, false]] as const) {
      expect(p.searching(cx, cz), `${cx},${cz}`).toBe(want);
    }
    p.drop(5, 0);
    expect(p.searching(0, 0)).toBe(true);
    p.drop(0, 0);
    expect(p.searching(0, 0)).toBe(false);
    until(() => starts === 2);
    p.drop(5, 0);
    until(() => p.ready(0, 0));
    expect([starts, p.stats.searches], 'the far drop started nothing again').toEqual([2, 1]);
    expect(p.searching(0, 0), 'ended').toBe(false);
    expect(p.classOf(4, 40, 8)).toBe(CLASS_PERMANENT);
  });

  test('onSearch brackets each search with its visit count', () => {
    const events: Array<[string, number]> = [];
    const w = fakeWorld().row(4, 10, 40, 8, true).pool(4, 60, 8).row(50, 54, 40, 8, true);
    const p = createPermanence(w.inputs, { onSearch: (phase, visits) => { events.push([phase, visits]); } });
    expect(p.classOf(4, 60, 8), 'untagged water: no search').toBe(CLASS_PERMANENT);
    expect(events).toEqual([]);
    expect(p.classOf(4, 40, 8)).toBe(CLASS_FINITE);
    expect(events).toEqual([['start', 0], ['end', 7]]);
    expect(p.classOf(10, 40, 8), 'cached: no second search').toBe(CLASS_FINITE);
    expect(events).toHaveLength(2);
    expect(p.classOf(50, 40, 8)).toBe(CLASS_FINITE);
    expect(events).toEqual([['start', 0], ['end', 7], ['start', 0], ['end', 5]]);
    expect(p.stats).toMatchObject({ searches: 2, searchVisits: 12, searchVisitsMax: 7, components: 2 });
  });
});

/**
 * Rule R-A′ (SP7d spec §9.1, D11): a generated tagged body is permanent when it is joined to open water, reaches its
 * window's outer ring, holds more than `PERMANENT_BODY_VOXELS` voxels, or does not fit R-A′'s footprint on an axis (with
 * a = ⌊min/16⌋: min and max in column a, or max in column a + 1 with min ≥ 16a + 1 and max ≤ 16a + 30). Column C =
 * (0, 0), its window x, z ∈ [−16, 32); samples the sea's.
 */
describe('rule R-A′ (SP7d spec §9.1, D11)', () => {
  test('simLimits holds SP7d\'s constants and imports nothing (D13)', () => {
    expect([PERMANENT_BODY_VOXELS, GATHER_RADIUS, GATHER_MAX_VOXELS]).toEqual([1000, 4, 8]);
    expect(readFileSync(new URL('../../src/sim/simLimits.ts', import.meta.url), 'utf8')).not.toMatch(/^import /m);
  });

  test('footprintFitsAxis: one column, or two with min ≥ 16a + 1 and max ≤ 16a + 30', () => {
    const fits: Array<[number, number, boolean]> = [[0, 15, true], [16, 31, true], [5, 5, true], [1, 30, true], [1, 31, false],
      [0, 16, false], [0, 30, false], [17, 46, true], [17, 47, false], [-15, 14, true], [-16, 14, false]];
    for (const [min, max, want] of fits) expect(footprintFitsAxis(min, max), `${min} … ${max}`).toBe(want);
  });

  test('bodyPermanent: joined, at the bound, over 1,000 voxels or outside the footprint', () => {
    const fit = { joined: false, atBound: false, voxels: 1000, minX: 1, maxX: 30, minZ: 3, maxZ: 3 };
    expect(bodyPermanent(fit, FLUID_WATER)).toBe(false);
    expect(bodyPermanent({ ...fit, voxels: 1001 }, FLUID_WATER)).toBe(true);
    expect(bodyPermanent({ ...fit, joined: true }, FLUID_WATER)).toBe(true);
    expect(bodyPermanent({ ...fit, atBound: true }, FLUID_WATER)).toBe(true);
    expect(bodyPermanent({ ...fit, maxX: 31 }, FLUID_WATER)).toBe(true);
    expect(bodyPermanent({ ...fit, minZ: 0, maxZ: 16 }, FLUID_WATER)).toBe(true);
  });

  test('a body of 1,000 voxels that fits is finite; 1,001 is permanent (by size)', () => {
    const cube = () => { const w = fakeWorld(); for (let y = 30; y <= 39; y++) for (let z = 3; z <= 12; z++) w.row(3, 12, y, z, true); return w; };
    const p = createPermanence(cube().inputs);
    expect(p.classOf(3, 30, 3)).toBe(CLASS_FINITE);
    expect(p.stats).toMatchObject({ components: 1, componentsBySize: 0, componentsByFootprint: 0 });
    const q = createPermanence(cube().row(3, 3, 40, 3, true).inputs);
    expect(q.classOf(3, 30, 3)).toBe(CLASS_PERMANENT);
    expect(q.classOf(3, 40, 3)).toBe(CLASS_PERMANENT);
    expect(q.stats).toMatchObject({ components: 1, componentsAtBound: 0, componentsBySize: 1 });
  });

  test('footprints: 30 wide fits (x 1 … 30), 31 wide does not (x 1 … 31); each column\'s search agrees', () => {
    const p = createPermanence(fakeWorld().row(1, 30, 40, 8, true).inputs);
    expect([p.classOf(1, 40, 8), p.classOf(30, 40, 8)]).toEqual([CLASS_FINITE, CLASS_FINITE]);
    expect(p.stats).toMatchObject({ searches: 2, componentsAtBound: 0, componentsByFootprint: 0 });
    const q = createPermanence(fakeWorld().row(1, 31, 40, 8, true).inputs);
    // Column 0's window ends at x 31 (its ring): the bound. Column 1's (x 0 … 47) holds it whole: the footprint.
    expect([q.classOf(1, 40, 8), q.classOf(31, 40, 8)]).toEqual([CLASS_PERMANENT, CLASS_PERMANENT]);
    expect(q.stats).toMatchObject({ searches: 2, componentsAtBound: 1, componentsByFootprint: 1 });
  });

  test('one column 16 wide fits; two columns starting at 16a do not', () => {
    expect(createPermanence(fakeWorld().row(0, 15, 40, 8, true).inputs).classOf(0, 40, 8)).toBe(CLASS_FINITE);
    const q = createPermanence(fakeWorld().row(0, 16, 40, 8, true).inputs);
    expect([q.classOf(0, 40, 8), q.classOf(16, 40, 8)]).toEqual([CLASS_PERMANENT, CLASS_PERMANENT]);
    expect(q.stats).toMatchObject({ componentsByFootprint: 1, componentsAtBound: 1 });
  });

  test('a thin tube longer than 30 blocks is permanent wherever it is touched', () => {
    const p = createPermanence(fakeWorld().row(1, 40, 40, 8, true).inputs);
    for (const x of [1, 20, 40]) expect(p.classOf(x, 40, 8), `x ${x}`).toBe(CLASS_PERMANENT);
  });
});

/**
 * Lava's classes (SP7e spec §9.1): a generated pool by rule R-A′ without its "joined" test, its body walked through
 * standing lava only (`lavaRow`: tagged); a spring is endless (above). Column C = (0, 0), samples the sea's.
 */
describe('lava in the classifier (SP7e spec §9.1)', () => {
  test('bodyPermanent: lava is never joined to open water', () => {
    const b = { joined: true, atBound: false, voxels: 1000, minX: 1, maxX: 30, minZ: 3, maxZ: 3 };
    expect([bodyPermanent(b, FLUID_WATER), bodyPermanent(b, FLUID_LAVA)]).toEqual([true, false]);
    expect(bodyPermanent({ ...b, voxels: 1001 }, FLUID_LAVA)).toBe(true);
    expect(bodyPermanent({ ...b, atBound: true }, FLUID_LAVA)).toBe(true);
    expect(bodyPermanent({ ...b, maxX: 31 }, FLUID_LAVA)).toBe(true);
  });

  test('a lava pool of 1,000 voxels that fits is small; of 1,001, endless', () => {
    const cube = () => { const w = fakeWorld(); for (let y = -60; y <= -51; y++) for (let z = 3; z <= 12; z++) lavaRow(w, 3, 12, y, z); return w; };
    expect(createPermanence(cube().inputs).classOf(3, -60, 3)).toBe(CLASS_FINITE);
    const q = createPermanence(lavaRow(cube(), 3, 3, -50, 3).inputs);
    expect([q.classOf(3, -60, 3), q.classOf(3, -50, 3)]).toEqual([CLASS_PERMANENT, CLASS_PERMANENT]);
  });

  test('a thin lava pool past the window is endless wherever it is touched', () => {
    const p = createPermanence(lavaRow(fakeWorld(), 1, 40, -55, 8).inputs);
    for (const x of [1, 20, 40]) expect(p.classOf(x, -55, 8), `x ${x}`).toBe(CLASS_PERMANENT);
  });

  test('lava that touches the sea is not joined to it, and joins no water', () => {
    const w = lavaRow(fakeWorld(), 5, 7, 40, 5).set(8, 40, 5, AIR, WATER_SOURCE);              // untagged water at sea corners
    expect(createPermanence(w.inputs).classOf(5, 40, 5)).toBe(CLASS_FINITE);
    const v = lavaRow(fakeWorld(), 5, 7, 40, 5).row(8, 60, 40, 5, true);                       // a long endless water tube
    const p = createPermanence(v.inputs);
    expect([p.classOf(7, 40, 5), p.classOf(8, 40, 5)]).toEqual([CLASS_FINITE, CLASS_PERMANENT]);
  });

  test('a lava pool whose search meets a missing column waits', () => {
    const p = createPermanence(lavaRow(fakeWorld(), 5, 20, -55, 8).dropProto(1, 0).inputs);
    expect(p.classOf(5, -55, 8)).toBe(CLASS_MISSING);
    expect(p.lacked).toBe(colKey(1, 0));
  });

  test('prepared at a small budget, lava alone in its sections takes its instant class', () => {
    // C holds an endless lava tube with no water near it (its sections hold lava only), a small lava pool, and a small
    // water pool touching that one: three bodies, each walked through its own fluid.
    const w = lavaRow(lavaRow(fakeWorld(), 1, 40, -55, 8), 2, 4, 40, 3).row(5, 6, 40, 3, true);
    const at: Array<[number, number, number, number]> = [[1, -55, 8, CLASS_PERMANENT], [15, -55, 8, CLASS_PERMANENT],
      [4, 40, 3, CLASS_FINITE], [5, 40, 3, CLASS_FINITE]];
    const p = createPermanence(w.inputs);
    for (let calls = 0; !p.ready(0, 0); calls++) {
      expect(p.prepare(0, 0, 7)).toBeLessThanOrEqual(7);
      if (calls > 5000) throw new Error('prepare makes no progress');
    }
    const want = { searches: 1, components: 3, componentsAtBound: 1, searchVisits: 36, classified: 20 };
    expect(p.stats, 'both fluids counted').toMatchObject(want);
    for (const [x, y, z, c] of at) expect(p.classOf(x, y, z), `prepared ${x},${y},${z}`).toBe(c);
    expect(p.stats, 'every class read from the cache').toMatchObject(want);
    const q = createPermanence(w.inputs);
    for (const [x, y, z, c] of at) expect(q.classOf(x, y, z), `instant ${x},${y},${z}`).toBe(c);
    expect(q.stats).toMatchObject(want);
    // A column of lava only: `prepare`'s scan finds it due for a search.
    const lava = createPermanence(lavaRow(fakeWorld(), 1, 40, -55, 8).inputs);
    lava.prepare(0, 0, Infinity);
    expect(lava.stats).toMatchObject({ searches: 1, components: 1 });
    expect(lava.classOf(1, -55, 8)).toBe(CLASS_PERMANENT);
  });
});

/**
 * The shared path (SP7d spec §9.2, D12): untagged proto water under a lake's corner (lake water) is a path of the
 * connection search beside tagged water, never a target; its class is its body's by rule R-A′. So a lake on a flooded
 * cave is one body, and a lake of more than 1,000 voxels is permanent. Column C = (0, 0); its window x, z ∈ [−16, 32).
 */
describe('the shared path: lake water (SP7d spec §9.2, D12)', () => {
  /** 11 × 11 × 9 = 1,089 untagged sources, x, z 2 … 12, y 40 … 48, under column (0, 0)'s lake corners. */
  const bigLake = () => {
    const w = fakeWorld().sample(0, 0, handSample(0, 0, 1, 70));
    for (let y = 40; y <= 48; y++) for (let z = 2; z <= 12; z++) w.row(2, 12, y, z, false);
    return w;
  };
  /** A tagged 10 × 10 × 10 cave (x, z 3 … 12, y 30 … 39) under column (0, 0)'s lake corners. */
  const caveCube = () => {
    const w = fakeWorld().sample(0, 0, handSample(0, 0, 1, 70));
    for (let y = 30; y <= 39; y++) for (let z = 3; z <= 12; z++) w.row(3, 12, y, z, true);
    return w;
  };

  test('a lake of at most 1,000 voxels that fits its footprint is finite (lakeRimWorld: 432 voxels, one column)', () => {
    expect(lakeRimWorld().classOf(24, 32, 24)).toBe(CLASS_FINITE);
  });

  test('a lake over 1,000 voxels is permanent', () => {
    // 11 × 11 × 9 = 1,089 untagged sources, x, z 2 … 12, y 40 … 48, under column (0, 0)'s lake corners
    const p = createPermanence(bigLake().inputs);
    expect(p.classOf(2, 40, 2)).toBe(CLASS_PERMANENT);
    expect(p.stats).toMatchObject({ searches: 1, components: 1, componentsBySize: 1 });
  });

  test('a lake on a flooded cave is one body with one class', () => {
    // a tagged 10 × 10 × 10 cave (x, z 3 … 12, y 30 … 39) under lake corners: alone, 1,000 voxels, finite
    expect(createPermanence(caveCube().inputs).classOf(3, 30, 3)).toBe(CLASS_FINITE);
    // with one untagged lake voxel on top at (3, 40, 3): 1,001 voxels, both permanent
    const q = createPermanence(caveCube().row(3, 3, 40, 3, false).inputs);
    expect([q.classOf(3, 40, 3), q.classOf(3, 30, 3)]).toEqual([CLASS_PERMANENT, CLASS_PERMANENT]);
  });

  test('Review Focus 5: a big lake\'s first touch with a window column missing gives CLASS_MISSING and marks nothing; once the column arrives the lake is permanent', () => {
    const w = bigLake();
    const p = createPermanence(w.inputs);
    w.dropProto(1, 1);
    expect(p.classOf(2, 40, 2)).toBe(CLASS_MISSING);
    expect(p.stats).toMatchObject({ searches: 0, classified: 0 });
    w.restoreProto(1, 1);
    expect(p.classOf(2, 40, 2)).toBe(CLASS_PERMANENT);
    expect(p.classOf(12, 48, 12), 'the lake stays permanent').toBe(CLASS_PERMANENT);
  });
});

/**
 * Each column's own window and the classifier's data reach (SP7c spec §2.3): a class is a function of the voxel's
 * column and the generated data alone, whatever column is touched first; a tick waits for its 9 × 9's protos
 * (`tickReady`).
 */
describe('per-column windows and the data reach (SP7c spec §2.3)', () => {
  /** Every order of the given items. */
  const orders = (xs: number[]): number[][] => xs.length <= 1 ? [xs]
    : xs.flatMap((x, i) => orders([...xs.slice(0, i), ...xs.slice(i + 1)]).map((rest) => [x, ...rest]));
  /** The sea (x −16 … −1, y 50 … 62, z 0 … 15) and a tagged tube at y 55, z 8, x 0 … 63; stone around. */
  const fourColumnCave = () => {
    const w = fakeWorld().protosIn(-4, 7, -4, 4);
    for (let y = 50; y <= 62; y++) for (let z = 0; z <= 15; z++) w.row(-16, -1, y, z, false);
    return w.row(0, 63, 55, 8, true);
  };
  /** The tube's classes, touching columns 0-3 in `order`, each column's voxels in x order. */
  const touch = (p: ReturnType<typeof createPermanence>, order: number[]): number[] => {
    const map = new Array<number>(64).fill(-2);
    for (const c of order) for (let x = 16 * c; x < 16 * c + 16; x++) map[x] = p.classOf(x, 55, 8);
    return map;
  };

  test('the four-column flooded cave gets the same classes in every touch order: permanent end to end (SP7c §2.3; SP7d D11)', () => {
    const w = fourColumnCave();
    // Column 0's search joins the sea; columns 1-3's reach their windows' rings, permanent by the bound (R-A′).
    const want = new Array<number>(64).fill(CLASS_PERMANENT);
    const all = orders([0, 1, 2, 3]);
    expect(all).toHaveLength(24);
    for (const order of all) {
      const p = createPermanence(w.inputs);
      expect(touch(p, order), `order ${order.join('')}`).toEqual(want);
      // Column 0's window reaches the sea; columns 1-3's windows end inside the tube: three bound hits.
      expect(p.stats, `order ${order.join('')}`).toMatchObject({ searches: 4, components: 4, componentsAtBound: 3 });
      p.dropAll();
      expect(touch(p, [...order].reverse()), `order ${order.join('')}, reversed after dropAll`).toEqual(want);
      expect(p.stats, `order ${order.join('')}, reversed`).toMatchObject({ searches: 8, components: 8, componentsAtBound: 6 });
    }
    // The protos given are exactly the union of the four columns' 9 × 9s.
    const p = createPermanence(w.inputs);
    for (let c = 0; c <= 3; c++) expect(p.tickReady(c, 0), `column ${c}`).toBe(true);
    expect(p.tickReady(-1, 0)).toBe(false);
    expect(p.tickReady(4, 0)).toBe(false);
  });

  test('a resumable search at budget 1,000 gives the classes of an instant search on the four-column cave in every one of its 24 touch orders (Task 40a)', () => {
    const w = fourColumnCave();
    const instant = createPermanence(w.inputs);
    const want = touch(instant, [0, 1, 2, 3]);
    expect(want, 'the instant classes').toEqual(new Array<number>(64).fill(CLASS_PERMANENT));
    /** Prepares the columns in `order` at `budget` until each is ready; returns the calls. */
    const prepareAll = (p: ReturnType<typeof createPermanence>, order: number[], budget: number): number => {
      let calls = 0;
      for (const c of order) {
        while (!p.ready(c, 0)) {
          expect(p.prepare(c, 0, budget)).toBeLessThanOrEqual(budget);
          if (++calls > 2000) throw new Error('prepare makes no progress');
        }
      }
      return calls;
    };
    for (const order of orders([0, 1, 2, 3])) {
      const p = createPermanence(w.inputs);
      expect(prepareAll(p, order, 1000), `order ${order.join('')}: resumed across calls`).toBeGreaterThan(8);
      // The same searches as the instant classifier's, each voxel visited once.
      expect(p.stats, `order ${order.join('')}`).toMatchObject({ searches: 4, components: 4, componentsAtBound: 3, searchVisits: instant.stats.searchVisits });
      expect(touch(p, order), `order ${order.join('')}`).toEqual(want);
      expect(p.stats.searches, 'every class read from the cache').toBe(4);
    }
    // Interrupted inside a component's BFS (budget 7, below a component's pops): the same classes.
    const q = createPermanence(w.inputs);
    prepareAll(q, [2, 0, 3, 1], 7);
    expect(q.stats).toMatchObject({ searches: 4, searchVisits: instant.stats.searchVisits });
    expect(touch(q, [0, 1, 2, 3])).toEqual(want);
  });

  test('tickReady needs the 9 × 9', () => {
    const w = fakeWorld();
    const p = createPermanence(w.inputs);
    const [cx, cz] = [2, -1];
    expect(p.tickReady(cx, cz)).toBe(true);
    w.dropProto(cx + 4, cz - 4);
    expect(p.tickReady(cx, cz), 'a corner of the 9 × 9 missing').toBe(false);
    w.restoreProto(cx + 4, cz - 4).dropProto(cx + 5, cz).dropProto(cx, cz - 5);
    expect(p.tickReady(cx, cz), 'columns outside the 9 × 9 are not read').toBe(true);
    w.dropProto(cx, cz);
    expect(p.tickReady(cx, cz), 'the column itself').toBe(false);
    expect(w.calls.sample, 'tickReady builds no sample').toBe(0);
    expect(p.stats.columns).toBe(0);
  });

  test('a missing window proto parks the class', () => {
    const w = fakeWorld().row(4, 10, 40, 8, true).pool(6, 60, 8);
    const p = createPermanence(w.inputs);
    const [cx, cz] = [0, 0];
    w.dropProto(cx + 1, cz);
    expect(p.classOf(4, 40, 8), 'tagged water').toBe(CLASS_MISSING);
    expect(p.classOf(6, 60, 8), 'untagged water').toBe(CLASS_MISSING);
    expect(p.tickReady(cx, cz)).toBe(false);
    expect(p.stats).toMatchObject({ searches: 0, classified: 0 });
    // Never cached: once the proto is back, the class with nothing missing.
    w.restoreProto(cx + 1, cz);
    expect(p.tickReady(cx, cz)).toBe(true);
    expect(p.classOf(4, 40, 8)).toBe(CLASS_FINITE);
    expect(p.classOf(6, 60, 8)).toBe(CLASS_PERMANENT);
    expect(p.stats).toMatchObject({ searches: 1, classified: 8 });
  });
});

/**
 * Rule 2 (SP7f spec §7.2; SP7c spec §2.3 "A mixed voxel", "A fast path"; D17): a water voxel of column C that is not
 * proto fluid is permanent when a walk upstream over the generated water, each step to a voxel that offers it its value,
 * reaches a permanent source, or when nothing generated feeds it; else finite. A reveal table listing every such voxel
 * of C serves it without a walk. C = (0, 0); the worlds are `simWorld`s over C's 5 × 5 (columns −2 … 2, x and z −32 … 47),
 * generated by the settle, read through `columnViews` with `uniformSample`s.
 */
describe('rule 2: permanence of flows by the walk upstream (SP7f spec §7.2)', () => {
  const STONE_BELOW = (top: number) => (y: number): number => (y <= top ? STONE : AIR);
  /** A `simWorld` over C's 5 × 5 and the band y0 … y0 + h − 1. */
  const fiveByFive = (y0: number, h: number, fill: (y: number) => number): SimWorld =>
    createSimWorld({ x0: -32, y0, z0: -32, w: 80, h, d: 80 }, fill);
  /** A spring of water (or `byte`) at (x, y, z), its outlet toward (dx, dz): stone above, below and on its three other sides. */
  const spring = (w: SimWorld, x: number, y: number, z: number, dx: number, dz: number, byte = WATER_SOURCE): SimWorld => {
    w.setFluid(x, y, z, byte).setBlock(x, y + 1, z, STONE).setBlock(x, y - 1, z, STONE);
    for (const [sx, sz] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) if (sx !== dx || sz !== dz) w.setBlock(x + sx, y, z + sz, STONE);
    return w;
  };
  /** `revealArrival.test.ts`' `straightFall()`: a spring at (7, 100, 8) east, a stone plane at y 89. */
  const straightFall = (): SimWorld => spring(fiveByFive(85, 21, STONE_BELOW(89)), 7, 100, 8, 1, 0);
  /** Its `slope()`: a spring at (4, 100, 8) east on a stone floor at y 99, a 1 × 1 shaft 3 east of its outlet. */
  const slope = (): SimWorld => {
    const w = spring(fiveByFive(94, 10, STONE_BELOW(99)), 4, 100, 8, 1, 0);
    for (let y = 96; y <= 99; y++) w.setBlock(8, y, 8, AIR);
    return w;
  };
  /**
   * Its fall into a standing pool (`:408`): the straight fall onto proto sources at y 90, x 6 … 10, z 6 … 10, in a
   * stone ring open on its west side, where the pool spills onto the plane by itself.
   */
  const fallIntoPool = (): SimWorld => {
    const w = straightFall();
    for (let x = 5; x <= 11; x++) for (let z = 5; z <= 11; z++) {
      if (x >= 6 && x <= 10 && z >= 6 && z <= 10) w.setFluid(x, 90, z, WATER_SOURCE);
      else if (x !== 5 || z === 5 || z === 11) w.setBlock(x, 90, z, STONE);
    }
    return w;
  };
  const SEA = uniformSample({ lakeMask: 0, surfaceWaterLevel: 63 });
  const LAKE = uniformSample({ lakeMask: 1, surfaceWaterLevel: 120 });
  /** A classifier over `w`'s column views. */
  const classify = (w: SimWorld, sample: ReturnType<typeof uniformSample>, o: { reveal?: boolean; fastPath?: boolean } = {}) =>
    createPermanence({ ...w.columnViews({ reveal: o.reveal }), sample }, { fastPath: o.fastPath });
  /** C's voxels of the band holding water (or `type`) in the generated value but no proto fluid, as [x, y, z]. */
  const flowsOfC = (w: SimWorld, type: number = FLUID_WATER): Array<[number, number, number]> => {
    const out: Array<[number, number, number]> = [];
    for (let y = w.box.y0; y < w.box.y0 + w.box.h; y++) for (let z = 0; z < 16; z++) for (let x = 0; x < 16; x++) {
      if (fluidType(w.generated(x, y, z) & 0xFF) === type && w.protoFluid(x, y, z) === NO_FLUID) out.push([x, y, z]);
    }
    return out;
  };
  /** C's voxels of the band holding water in the generated value (proto or not). */
  const waterOfC = (w: SimWorld): Array<[number, number, number]> => {
    const out: Array<[number, number, number]> = [];
    for (let y = w.box.y0; y < w.box.y0 + w.box.h; y++) for (let z = 0; z < 16; z++) for (let x = 0; x < 16; x++) {
      if (fluidType(w.generated(x, y, z) & 0xFF) === FLUID_WATER) out.push([x, y, z]);
    }
    return out;
  };

  test('a spring\'s fall is permanent', () => {
    const w = straightFall();
    w.generate();
    // Under a lake's corners: only the spring makes anything permanent.
    const p = classify(w, LAKE);
    const flows = flowsOfC(w);
    const falling = flows.filter(([x, y, z]) => fluidFalling(w.generated(x, y, z) & 0xFF) && y > 90);
    const spill = flows.filter(([, y]) => y === 90);
    expect(falling, 'the fall y 99 … 91').toHaveLength(9);
    expect(spill, 'the landing and 112 spill voxels').toHaveLength(113);
    expect(w.generated(8, 100, 8) & 0xFF, 'the outlet').toBe(packFluid(FLUID_WATER, 1));
    expect(flows, 'the outlet, the fall, the landing and the spill').toHaveLength(123);
    for (const [x, y, z] of flows) expect(p.classOf(x, y, z), `${x},${y},${z}`).toBe(CLASS_PERMANENT);
    expect(p.classOf(7, 100, 8), 'the spring (rule 1)').toBe(CLASS_PERMANENT);
    expect(p.classOf(8, 101, 8), 'dry air').toBe(CLASS_FINITE);
  });

  test('a lake\'s spill is finite', () => {
    // A 4 × 4 untagged pool at y 90 on a stone plane at y 89 that steps down to y 88 at x ≥ 10.
    const pond = (): SimWorld => {
      const w = fiveByFive(85, 10, STONE_BELOW(88));
      for (let z = -32; z < 48; z++) for (let x = -32; x < 10; x++) w.setBlock(x, 89, z, STONE);
      for (let z = 4; z <= 7; z++) for (let x = 4; x <= 7; x++) w.setFluid(x, 90, z, WATER_SOURCE);
      w.generate();
      return w;
    };
    const w = pond();
    const flows = flowsOfC(w);
    expect(flows.length).toBeGreaterThan(40);
    expect(flows.some(([x, y, z]) => fluidFalling(w.generated(x, y, z) & 0xFF)), 'the spill falls down the step').toBe(true);
    expect(flows.some(([, y]) => y === 89), 'and spreads below it').toBe(true);
    const p = classify(w, LAKE);
    for (const [x, y, z] of flows) expect(p.classOf(x, y, z), `${x},${y},${z}`).toBe(CLASS_FINITE);
    // The same pool at the sea's corners: its spill is permanent.
    const q = classify(pond(), SEA);
    for (const [x, y, z] of flows) expect(q.classOf(x, y, z), `${x},${y},${z} (sea)`).toBe(CLASS_PERMANENT);
  });

  test('a voxel fed by a spring and fuller from a lake\'s spill is finite; equal from the spring alone, permanent', () => {
    // On a stone plane at y 89: a spring at (2, 90, 8) east, and a 4 × 4 lake at y 90, x 10 … 13, z 7 … 10. Along z 8
    // the spring gives x 4 … 8 levels 2 … 6 and the lake x 9 … 5 levels 1 … 5.
    const w = spring(fiveByFive(85, 10, STONE_BELOW(89)), 2, 90, 8, 1, 0);
    for (let z = 7; z <= 10; z++) for (let x = 10; x <= 13; x++) w.setFluid(x, 90, z, WATER_SOURCE);
    w.generate();
    expect(w.generated(4, 90, 8) & 0xFF, 'the spring alone').toBe(packFluid(FLUID_WATER, 2));
    expect(w.generated(6, 90, 8) & 0xFF, 'both equal').toBe(packFluid(FLUID_WATER, 4));
    expect(w.generated(8, 90, 8) & 0xFF, 'fuller from the lake').toBe(packFluid(FLUID_WATER, 2));
    const p = classify(w, LAKE);
    expect(p.classOf(4, 90, 8)).toBe(CLASS_PERMANENT);
    expect(p.classOf(6, 90, 8), 'equal from the spring alone').toBe(CLASS_PERMANENT);
    expect(p.classOf(8, 90, 8), 'fuller from the lake\'s spill').toBe(CLASS_FINITE);
    expect(p.classOf(12, 90, 8), 'the lake (rule 1)').toBe(CLASS_FINITE);
  });

  test('rule 2 from a big lake: its spill is permanent, a small lake\'s finite (SP7d D12)', () => {
    /** A pit of untagged sources dug into the plane at y 89, x, z 2 … 13, layers y0 … 90; it spills onto the plane at y 90. */
    const pit = (y0: number): SimWorld => {
      const w = fiveByFive(80, 15, STONE_BELOW(89));
      for (let y = y0; y <= 90; y++) for (let z = 2; z <= 13; z++) for (let x = 2; x <= 13; x++) w.setFluid(x, y, z, WATER_SOURCE);
      w.generate();
      return w;
    };
    // One classifier per world (a fresh one per voxel would re-run the search for each).
    const big = pit(84);   // 1,008 sources
    const p = classify(big, LAKE);
    expect(flowsOfC(big).length, 'the spill in C').toBeGreaterThan(0);
    for (const [x, y, z] of flowsOfC(big)) expect(p.classOf(x, y, z), `${x},${y},${z}`).toBe(CLASS_PERMANENT);
    const small = pit(85); // y 85 … 90: 864 sources
    const q = classify(small, LAKE);
    expect(flowsOfC(small).length, 'the spill in C').toBeGreaterThan(0);
    for (const [x, y, z] of flowsOfC(small)) expect(q.classOf(x, y, z), `${x},${y},${z}`).toBe(CLASS_FINITE);
  });

  test('the fast path and the walk agree on the spring fixtures', () => {
    let fastPathColumns = 0;
    for (const [name, make, served] of [['straightFall', straightFall, true], ['slope', slope, true], ['fallIntoPool', fallIntoPool, false]] as const) {
      const w = make();
      w.generate();
      const views = w.columnViews({ reveal: true });
      expect(views.generated(0, 0)!.revealTable(), `${name}: C holds a reveal table`).not.toBeNull();
      const on = createPermanence({ ...views, sample: LAKE });
      const off = createPermanence({ ...views, sample: LAKE }, { fastPath: false });
      const water = waterOfC(w);
      expect(water.length, name).toBeGreaterThan(5);
      for (const [x, y, z] of water) expect(on.classOf(x, y, z), `${name} ${x},${y},${z}`).toBe(off.classOf(x, y, z));
      expect(off.stats.fastPathColumns, name).toBe(0);
      expect(off.stats.walks, name).toBeGreaterThan(0);
      // The table lists every flow of C when the springs alone make it; the pool's own spill holds no entry.
      expect(on.stats, name).toMatchObject(served ? { walks: 0, fastPathColumns: 1 } : { walks: off.stats.walks, fastPathColumns: 0 });
      fastPathColumns += on.stats.fastPathColumns;
    }
    expect(fastPathColumns).toBeGreaterThanOrEqual(1);
    // The pool's fixture: the fall and its spread over the pool are permanent, the pool finite (a lake's corners).
    // (The spread falls through the pool's west opening as full as the pool's own spill there: equal, permanent.)
    const w = fallIntoPool();
    w.generate();
    const p = classify(w, LAKE, { reveal: true });
    for (let y = 91; y <= 99; y++) expect(p.classOf(8, y, 8), `the fall at y ${y}`).toBe(CLASS_PERMANENT);
    expect(w.generated(8, 91, 6) & 0xFF, 'the spread over the pool').toBe(packFluid(FLUID_WATER, 2));
    expect(p.classOf(8, 91, 6)).toBe(CLASS_PERMANENT);
    expect(p.classOf(8, 90, 8), 'the pool').toBe(CLASS_FINITE);
  });

  test('a neighbour column\'s tagged source takes its own column\'s class', () => {
    // A tagged tube at y 50, z 8, x 17 … 35 in column N = (1, 0), stone around (x 17 … 35 fits R-A′'s footprint, SP7d
    // D11, so unjoined it stays finite); it spills west through x 16 … 14 (levels 1 … 3), into C at x 15 … 14. With
    // untagged sea at x 36 … 40 the tube joins open water inside N's window (x 0 … 47), though C's window (x −16 … 31)
    // would end inside the tube (a bound hit): C's spill takes N's class.
    const tube = (sea: boolean): SimWorld => {
      const w = fiveByFive(40, 20, () => STONE);
      for (let x = 17; x <= 35; x++) w.setFluid(x, 50, 8, WATER_SOURCE).setCave(x, 50, 8, CAVE_KIND.cheese);
      for (let x = 14; x <= 16; x++) w.setBlock(x, 50, 8, AIR);
      if (sea) for (let y = 48; y <= 52; y++) for (let z = 6; z <= 10; z++) for (let x = 36; x <= 40; x++) w.setFluid(x, y, z, WATER_SOURCE);
      w.generate();
      return w;
    };
    const joined = tube(true);
    expect(joined.generated(14, 50, 8) & 0xFF).toBe(packFluid(FLUID_WATER, 3));
    const p = classify(joined, SEA);
    for (let x = 14; x <= 15; x++) expect(p.classOf(x, 50, 8), `joined, x ${x}`).toBe(CLASS_PERMANENT);
    expect(p.classOf(17, 50, 8), 'N\'s source').toBe(CLASS_PERMANENT);
    const q = classify(tube(false), SEA);
    for (let x = 14; x <= 15; x++) expect(q.classOf(x, 50, 8), `unjoined, x ${x}`).toBe(CLASS_FINITE);
    expect(q.classOf(17, 50, 8)).toBe(CLASS_FINITE);
  });

  test('`prepare` spends at most its budget per call and `ready` turns true exactly when the search and the walks end (Task 40a)', () => {
    // The walks: the straight fall's column C, no tagged water (its search is a scan), every flow of it walked.
    const w = straightFall();
    w.generate();
    const p = classify(w, LAKE);
    let calls = 0;
    while (!p.ready(0, 0)) {
      const spent = p.prepare(0, 0, 64);
      expect(spent, `call ${calls}`).toBeLessThanOrEqual(64);
      // `ready` flips on the call that ends the work: a call left short of ready made progress (a finished work not
      // flipped would spend 0 at the next call; Task 40a's review m9).
      if (!p.ready(0, 0)) expect(spent, `call ${calls} short of ready`).toBeGreaterThan(0);
      calls++;
      if (p.stats.walks === 0) expect(p.ready(0, 0), 'not ready before a walk ends').toBe(false);
      if (calls > 5000) throw new Error('prepare makes no progress');
    }
    expect(calls, 'resumed across calls').toBeGreaterThan(10);
    const { walks, walkVisitsMax } = p.stats;
    expect(walks).toBeGreaterThan(0);
    expect(p.stats.searches).toBe(0);
    expect(p.prepare(0, 0, 64), 'ready: nothing left to spend').toBe(0);
    const instant = classify(w, LAKE);
    for (const [x, y, z] of waterOfC(w)) expect(p.classOf(x, y, z), `${x},${y},${z}`).toBe(instant.classOf(x, y, z));
    expect(p.stats.walks, 'every class read from the cache').toBe(walks);
    expect([instant.stats.walks > 0, walkVisitsMax > 0]).toEqual([true, true]);
    // The search: column 1 of a flooded tube (no flows), ready only once its search has ended.
    const cave = fakeWorld().protosIn(-3, 6, -3, 3).row(0, 63, 55, 8, true);
    const q = createPermanence(cave.inputs);
    calls = 0;
    while (!q.ready(1, 0)) {
      const spent = q.prepare(1, 0, 5);
      expect(spent, `call ${calls}`).toBeLessThanOrEqual(5);
      if (!q.ready(1, 0)) expect(spent, `call ${calls} short of ready`).toBeGreaterThan(0);
      calls++;
      if (q.stats.searches === 0) expect(q.ready(1, 0), 'not ready before the search ends').toBe(false);
      if (calls > 5000) throw new Error('prepare makes no progress');
    }
    expect(calls).toBeGreaterThan(10);
    expect(q.stats).toMatchObject({ searches: 1, components: 1, componentsAtBound: 1 });
    // A bound hit: permanent (SP7d D11).
    for (let x = 16; x < 32; x++) expect(q.classOf(x, 55, 8)).toBe(CLASS_PERMANENT);
    expect(q.stats.searches).toBe(1);
  });

  test('a flow is walked once', () => {
    const w = straightFall();
    w.generate();
    const p = classify(w, LAKE);
    for (const [x, y, z] of flowsOfC(w)) expect(p.classOf(x, y, z)).toBe(CLASS_PERMANENT);
    const { walks } = p.stats;
    expect(walks).toBeGreaterThan(0);
    expect(p.stats.walkVisitsMax).toBeGreaterThan(0);
    expect(p.stats.fastPathColumns).toBe(0);
    for (const [x, y, z] of flowsOfC(w)) expect(p.classOf(x, y, z)).toBe(CLASS_PERMANENT);
    expect(p.stats.walks, 'the cache answers').toBe(walks);
    p.drop(0, 0);
    expect(p.classOf(8, 95, 8)).toBe(CLASS_PERMANENT);
    expect(p.stats.walks, 'dropped: walked again').toBe(walks + 1);
  });

  /**
   * `w`'s classifier with the protos and the generated values of the columns in the two sets missing, and the columns
   * of `undecorated` not yet decorated: their generated value is their proto, as the store's `generated` answers below
   * Decorated (store.ts, REC_GEN_FLUID_MASK 0 until D's `setGeneratedFluid`), and `decorated` says no.
   */
  const withHoles = (w: SimWorld) => {
    const views = w.columnViews();
    const noProto = new Set<number>();
    const noGenerated = new Set<number>();
    const undecorated = new Set<number>();
    const p = createPermanence({
      proto: (cx, cz) => (noProto.has(colKey(cx, cz)) ? null : views.proto(cx, cz)),
      generated: (cx, cz) => (noGenerated.has(colKey(cx, cz)) ? null : undecorated.has(colKey(cx, cz)) ? views.proto(cx, cz) : views.generated(cx, cz)),
      hasProto: (cx, cz) => !noProto.has(colKey(cx, cz)) && views.hasProto(cx, cz),
      decorated: (cx, cz) => !undecorated.has(colKey(cx, cz)),
      sample: LAKE,
    });
    return { p, noProto, noGenerated, undecorated };
  };

  test('`lacked` names the column a missing class waits for: a window\'s, or one the walk reads; none for a sample', () => {
    const w = straightFall();
    w.generate();
    const { p, noProto } = withHoles(w);
    expect(p.lacked).toBeNaN();
    // The spring's own 3 × 3 (rule 1), one column after the other.
    noProto.add(colKey(-1, 1)).add(colKey(1, 1));
    expect([p.classOf(7, 100, 8), p.lacked]).toEqual([CLASS_MISSING, colKey(-1, 1)]);
    noProto.delete(colKey(-1, 1));
    expect([p.classOf(7, 100, 8), p.lacked]).toEqual([CLASS_MISSING, colKey(1, 1)]);
    noProto.clear();
    expect(p.classOf(7, 100, 8)).toBe(CLASS_PERMANENT);
    // Stairs in rock, down east a block every 2 from a source at x −20: C's flow asks for column (−2, 0), past its own
    // 3 × 3; with the source nearer, at x −2, for a column of the source's 3 × 3.
    for (const from of [-20, -2]) {
      const v = fiveByFive(80, 20, () => STONE);
      for (let k = 1; k <= 4 - from; k++) for (const dy of [0, 1]) v.setBlock(from + k, 95 - (k >> 1) + dy, 8, AIR);
      v.setFluid(from, 95, 8, WATER_SOURCE);
      v.generate();
      const q = withHoles(v);
      q.noProto.add(colKey(-2, 0));
      const y = 95 - ((4 - from) >> 1);
      expect([q.p.classOf(4, y, 8), q.p.lacked], `from x ${from}`).toEqual([CLASS_MISSING, colKey(-2, 0)]);
    }
    // A sample that is not there is no column to wait for.
    const r = createPermanence(fakeWorld().pool(5, 60, 5).sample(0, 0, null).inputs);
    expect([r.classOf(5, 60, 5), r.lacked]).toEqual([CLASS_MISSING, NaN]);
  });

  test('a proto the walk never reads does not park rule 2; a generated value it reads does', () => {
    const w = straightFall();
    w.generate();
    const { p, noProto, noGenerated } = withHoles(w);
    // A column of C's 5 × 5 and one of its 3 × 3 that the fall's walk never reads.
    noProto.add(colKey(2, -2));
    noGenerated.add(colKey(-1, 1));
    expect(p.classOf(8, 95, 8), 'the fall').toBe(CLASS_PERMANENT);
    expect(p.classOf(7, 100, 8), 'the spring (rule 1, the 3 × 3)').toBe(CLASS_PERMANENT);
    // C's own generated value.
    const q = withHoles(w);
    q.noGenerated.add(colKey(0, 0));
    expect(q.p.classOf(8, 95, 8)).toBe(CLASS_MISSING);
    expect(q.p.stats.walks).toBe(0);
    // Never cached: once back, the class.
    q.noGenerated.clear();
    expect(q.p.classOf(8, 95, 8)).toBe(CLASS_PERMANENT);
    expect(q.p.stats.walks).toBe(1);
  });

  /**
   * A 1-wide corridor at z 8, y 90, in stone: water source S at x 0 (a spring, its one open side east), a finite one at
   * x `t` + 1 (air above it, so no spring), and a shaft under x `t`, which the two reach from its two sides.
   */
  const twoSides = (t: number): SimWorld => {
    const w = fiveByFive(80, 20, () => STONE);
    w.setFluid(0, 90, 8, WATER_SOURCE);
    for (let x = 1; x <= t; x++) w.setBlock(x, 90, 8, AIR);
    for (let y = 85; y <= 89; y++) w.setBlock(t, y, 8, AIR);
    w.setFluid(t + 1, 90, 8, WATER_SOURCE).setBlock(t + 1, 91, 8, AIR);
    w.generate();
    return w;
  };

  test('a fall under small water that permanent water also reaches, thinner: permanent', () => {
    const w = twoSides(4);
    expect(w.generated(4, 90, 8) & 0xFF, 'the small water\'s level').toBe(packFluid(FLUID_WATER, 1));
    expect(w.generated(3, 90, 8) & 0xFF, 'the spring\'s stream beside it').toBe(packFluid(FLUID_WATER, 3));
    const p = classify(w, LAKE);
    expect(p.classOf(5, 90, 8), 'the small water (rule 1)').toBe(CLASS_FINITE);
    expect(p.classOf(4, 90, 8), 'fuller from the small water').toBe(CLASS_FINITE);
    for (let y = 85; y <= 89; y++) expect(p.classOf(4, y, 8), `the fall at y ${y}`).toBe(CLASS_PERMANENT);
  });

  test('permanent water 8 side steps away does not reach it: finite; at 7 steps, permanent', () => {
    for (const [t, want] of [[7, CLASS_PERMANENT], [8, CLASS_FINITE]] as const) {
      const w = twoSides(t);
      expect(w.generated(7, 90, 8) & 0xFF, `${t} steps`).toBe(packFluid(FLUID_WATER, t === 7 ? 1 : 7));
      const p = classify(w, LAKE);
      expect(p.classOf(t, 89, 8), `${t} steps`).toBe(want);
      // The same answer with the stream's own classes asked first.
      const q = classify(w, LAKE);
      expect(q.classOf(t - 1, 90, 8)).toBe(CLASS_PERMANENT);
      expect(q.classOf(t, 85, 8), `${t} steps, the stream first`).toBe(want);
    }
  });

  test('a level 1 voxel beside a source two small ones formed: permanent when permanent water falls into that source, else finite', () => {
    // Two small sources at (4, 90, 8) and (6, 90, 8), open above, form a source at (5, 90, 8), open to the south: level 1
    // at (5, 90, 9). A spring at (3, 93, 8) runs east over the roof and falls at x 5 into the formed source.
    const make = (spring: boolean): SimWorld => {
      const w = fiveByFive(80, 20, () => STONE);
      for (const x of [4, 6]) w.setFluid(x, 90, 8, WATER_SOURCE).setBlock(x, 91, 8, AIR);
      w.setBlock(5, 90, 8, AIR).setBlock(5, 90, 9, AIR);
      for (let y = 91; y <= 93; y++) w.setBlock(5, y, 8, AIR);
      if (spring) w.setFluid(3, 93, 8, WATER_SOURCE).setBlock(4, 93, 8, AIR);
      w.generate();
      return w;
    };
    for (const [spring, want] of [[true, CLASS_PERMANENT], [false, CLASS_FINITE]] as const) {
      const w = make(spring);
      expect([w.generated(5, 90, 8) & 0xFF, w.generated(5, 90, 9) & 0xFF]).toEqual([WATER_SOURCE, packFluid(FLUID_WATER, 1)]);
      const p = classify(w, LAKE);
      expect(p.classOf(5, 90, 8), 'the formed source').toBe(CLASS_FINITE);
      expect(p.classOf(5, 90, 9), `spring ${spring}`).toBe(want);
    }
  });

  test('an orphan is permanent; an orphan beside lava is finite', () => {
    // Generated water nothing generated feeds: the feeder lay past a window's edge, or it is a contact now (lava's byte
    // with bit 6), whose water the lava took.
    const w = fakeWorld().flow(5, 60, 5, packFluid(FLUID_WATER, 3))
      .flow(10, 60, 10, packFluid(FLUID_WATER, 3)).flow(11, 60, 10, packFluid(FLUID_LAVA, 2, false, true));
    const p = createPermanence(w.inputs);
    expect(p.classOf(5, 60, 5)).toBe(CLASS_PERMANENT);
    expect(p.classOf(10, 60, 10)).toBe(CLASS_FINITE);
    expect(p.stats.orphans).toBe(2);
  });

  /**
   * A stream in stone (z 8) from a source at (34, 60) in column (2, 0) down two steps into C: west along y 60 to a shaft
   * at x 28, along y 58 to one at x 22, along y 56 to x 15. `small`: the source lies open above, so it is no spring.
   */
  const farStream = (small: boolean): SimWorld => {
    const w = createSimWorld({ x0: -32, y0: 50, z0: -48, w: 112, h: 16, d: 112 }, () => STONE);
    w.setFluid(34, 60, 8, WATER_SOURCE);
    if (small) w.setBlock(34, 61, 8, AIR);
    for (const [y, xa, xb] of [[60, 28, 33], [58, 22, 28], [56, 15, 22]] as const) for (let x = xa; x <= xb; x++) w.setBlock(x, y, 8, AIR);
    w.setBlock(28, 59, 8, AIR).setBlock(22, 57, 8, AIR);
    w.generate();
    return w;
  };

  test('the walk leaves its column: the class is the far source\'s', () => {
    for (const [small, want] of [[false, CLASS_PERMANENT], [true, CLASS_FINITE]] as const) {
      const w = farStream(small);
      expect(w.generated(15, 56, 8) & 0xFF, 'the stream reaches C').toBe(packFluid(FLUID_WATER, 7));
      const p = classify(w, LAKE);
      expect(p.classOf(15, 56, 8), `small ${small}`).toBe(want);
      expect(p.stats.walkReach, 'two columns east').toBe(2);
      expect(p.stats.orphans).toBe(0);
    }
  });

  test('a generated column missing on the path gives CLASS_MISSING and marks nothing; once it arrives, permanent', () => {
    const { p, noGenerated } = withHoles(farStream(false));
    noGenerated.add(colKey(2, 0));
    expect(p.classOf(15, 56, 8)).toBe(CLASS_MISSING);
    expect(p.stats).toMatchObject({ classified: 0, walks: 0 });
    // The held tick does not wait for data that is not there.
    p.prepare(0, 0, 1_000_000);
    expect(p.ready(0, 0)).toBe(true);
    expect(p.classOf(15, 56, 8)).toBe(CLASS_MISSING);
    noGenerated.clear();
    expect(p.classOf(15, 56, 8)).toBe(CLASS_PERMANENT);
  });

  test('a column on the path with its proto but not decorated is missing: nothing kept; once decorated, the class (Task 23a)', () => {
    // The small pond's stream: its source and its last flows lie in column (2, 0), which T has made and D has not.
    const { p, undecorated } = withHoles(farStream(true));
    undecorated.add(colKey(2, 0));
    expect([p.classOf(15, 56, 8), p.lacked]).toEqual([CLASS_MISSING, colKey(2, 0)]);
    expect(p.stats).toMatchObject({ classified: 0, walks: 0, orphans: 0 });
    expect(p.classOf(30, 60, 8), 'a flow of column 1 beside it').toBe(CLASS_MISSING);
    expect(p.stats).toMatchObject({ classified: 0, walks: 0, orphans: 0 });
    // D runs: the same classifier now walks into it and finds the small pond.
    undecorated.clear();
    expect(p.classOf(15, 56, 8)).toBe(CLASS_FINITE);
    expect(p.classOf(30, 60, 8)).toBe(CLASS_FINITE);
    expect(p.stats.orphans).toBe(0);
  });

  /** `farStream` from a big lake instead (1,452 voxels, x 34 … 45 in column (2, 0)): its class takes a search; `more` adds to it. */
  const lakeStream = (more: (w: SimWorld) => void = () => {}): SimWorld => {
    const w = createSimWorld({ x0: -48, y0: 40, z0: -48, w: 112, h: 38, d: 112 }, () => STONE);
    for (let y = 50; y <= 60; y++) for (let z = 3; z <= 13; z++) for (let x = 34; x <= 45; x++) w.setFluid(x, y, z, WATER_SOURCE);
    for (const [y, xa, xb] of [[60, 28, 33], [58, 22, 28], [56, 15, 22]] as const) for (let x = xa; x <= xb; x++) w.setBlock(x, y, 8, AIR);
    w.setBlock(28, 59, 8, AIR).setBlock(22, 57, 8, AIR);
    more(w);
    w.generate();
    return w;
  };
  /** `prepare`s column (0, 0) at `budget` until it is ready; the calls. */
  const prepareC = (p: ReturnType<typeof withHoles>['p'], budget: number): number => {
    let calls = 0;
    for (; !p.ready(0, 0); calls++) {
      expect(p.prepare(0, 0, budget)).toBeLessThanOrEqual(budget);
      if (calls > 1_000) throw new Error('prepare does not end');
    }
    return calls;
  };

  test('dropping a column over 4 away between any two calls of `prepare` costs its walks nothing (SP7e spec §9.7)', () => {
    const w = lakeStream();
    const run = (far: number | null) => {
      const { p } = withHoles(w);
      let calls = 0;
      let between = 0;
      for (; !p.ready(0, 0); calls++) {
        p.prepare(0, 0, 12);
        if (far !== null) p.drop(far, 0);
        if (p.searching(0, 0)) between++;
        if (calls > 20_000) throw new Error('prepare does not end');
      }
      return { calls, between, stats: p.stats };
    };
    const alone = run(null);
    expect(alone.stats.walks).toBeGreaterThan(0);
    expect(alone.between, 'work in progress between calls').toBeGreaterThan(0);
    expect(run(-5)).toEqual(alone);
  });

  test('coming back: every water voxel of a dropped column takes its class again (SP7e spec §9.7)', () => {
    for (const make of [straightFall, () => farStream(true), () => farStream(false), lakeStream]) {
      const w = make();
      w.generate();
      const p = classify(w, LAKE);
      const cells = [...waterOfC(w)];
      const classes = (): number[] => cells.map(([x, y, z]) => p.classOf(x, y, z));
      const before = classes();
      expect(cells.length).toBeGreaterThan(0);
      expect(before).not.toContain(CLASS_MISSING);
      p.drop(0, 0);
      expect(Array.from(p.columns())).not.toContain(colKey(0, 0));
      expect(classes()).toEqual(before);
    }
  });

  test('a column that lacked another is prepared again once that one is decorated: its search runs within the budget, none in `classOf` (Task 23d)', () => {
    const { p, undecorated } = withHoles(lakeStream());
    undecorated.add(colKey(2, 0));
    prepareC(p, 500);
    // While it is away: ready, so no tick is held for it, and nothing searched.
    expect([p.ready(0, 0), p.ready(0, 0), p.classOf(15, 56, 8), p.stats.searchVisits]).toEqual([true, true, CLASS_MISSING, 0]);
    undecorated.clear();
    expect(p.ready(0, 0), 'to be prepared again').toBe(false);
    expect(prepareC(p, 500), 'calls').toBeGreaterThan(2);
    // The lake found big within those calls (the search of the rest of its column is not needed, so not ended).
    const { searchVisits, componentsBySize } = p.stats;
    expect(componentsBySize).toBe(1);
    expect(p.classOf(15, 56, 8)).toBe(CLASS_PERMANENT);
    expect(p.stats.searchVisits, 'nothing left to search').toBe(searchVisits);
  });

  test('a column that lacks a second one once the first is there waits for that one, and ends (Task 23d)', () => {
    const { p, undecorated } = withHoles(lakeStream());
    undecorated.add(colKey(1, 0)).add(colKey(2, 0));
    prepareC(p, 500);
    expect([p.classOf(15, 56, 8), p.lacked]).toEqual([CLASS_MISSING, colKey(1, 0)]);
    undecorated.delete(colKey(1, 0));
    expect(p.ready(0, 0)).toBe(false);
    prepareC(p, 500);
    expect([p.ready(0, 0), p.classOf(15, 56, 8), p.lacked]).toEqual([true, CLASS_MISSING, colKey(2, 0)]);
    undecorated.clear();
    expect(p.ready(0, 0)).toBe(false);
    prepareC(p, 500);
    const { searchVisits } = p.stats;
    expect([p.classOf(15, 56, 8), p.stats.searchVisits]).toEqual([CLASS_PERMANENT, searchVisits]);
  });

  test('a column whose flows lack two columns at once is prepared again when either comes, whichever is first (Task 23d)', () => {
    // C's second stream, z 15 … 22 from a source in column (0, 2), below the lake's or above it: walked before it or after.
    const [lake, other] = [colKey(2, 0), colKey(0, 2)];
    for (const dy of [-14, 14]) for (const first of [lake, other]) {
      const w = lakeStream((v) => {
        v.setFluid(4, 60 + dy, 34, WATER_SOURCE);
        for (const [y, za, zb] of [[60, 28, 33], [58, 22, 28], [56, 15, 22]] as const) for (let z = za; z <= zb; z++) v.setBlock(4, y + dy, z, AIR);
        v.setBlock(4, 59 + dy, 28, AIR).setBlock(4, 57 + dy, 22, AIR);
      });
      const { p, undecorated } = withHoles(w);
      undecorated.add(lake).add(other);
      prepareC(p, 500);
      for (const column of [first, first === lake ? other : lake]) {
        undecorated.delete(column);
        expect(p.ready(0, 0), `dy ${dy}: ${column}`).toBe(false);
        prepareC(p, 500);
      }
      const { searchVisits } = p.stats;
      expect([p.classOf(15, 56, 8), p.classOf(4, 56 + dy, 15), p.stats.searchVisits]).toEqual([CLASS_PERMANENT, CLASS_PERMANENT, searchVisits]);
    }
  });

  test('a column that is there but whose generated value is not read holds nothing back: ready, prepared once (Task 23d)', () => {
    const { p, noGenerated } = withHoles(lakeStream());
    noGenerated.add(colKey(2, 0));
    const calls = prepareC(p, 500);
    expect([prepareC(p, 500), p.ready(0, 0), calls > 0]).toEqual([0, true, true]);
  });

  test('whenever the column it lacks is decorated, between any two calls of its `prepare`, nothing is left for `classOf` to search (Task 23d)', () => {
    const w = lakeStream();
    let between = 0;
    for (let k = 1; k <= 12; k++) {
      const { p, undecorated } = withHoles(w);
      undecorated.add(colKey(2, 0));
      for (let i = 0; i < k; i++) p.prepare(0, 0, 700);
      if (!p.ready(0, 0)) between++;
      undecorated.clear();
      prepareC(p, 700);
      const { searchVisits } = p.stats;
      expect([p.classOf(15, 56, 8), p.stats.searchVisits], `after ${k} calls`).toEqual([CLASS_PERMANENT, searchVisits]);
    }
    expect(between, 'some while its work was under way').toBeGreaterThan(2);
  });

  test('walks resumed at a small budget give the classes of instant ones, and spend no more than it', () => {
    for (const make of [() => twoSides(8), () => farStream(true), () => farStream(false)]) {
      const w = make();
      const instant = classify(w, LAKE);
      const p = classify(w, LAKE);
      for (let calls = 0; !p.ready(0, 0); calls++) {
        expect(p.prepare(0, 0, 12)).toBeLessThanOrEqual(12);
        if (calls > 20_000) throw new Error('prepare makes no progress');
      }
      const { walks } = p.stats;
      for (const [x, y, z] of flowsOfC(w)) expect(p.classOf(x, y, z), `${x},${y},${z}`).toBe(instant.classOf(x, y, z));
      expect(p.stats.walks, 'every class read from the cache').toBe(walks);
      expect(p.stats.walkReach).toBe(instant.stats.walkReach);
    }
  });

  /** Rule 2 for lava (SP7e spec §9.1): the same walk, by lava's step, last level and reach. */
  describe('lava\'s flows (SP7e spec §9.1)', () => {
    /** A source of a lava pool (tagged) at (x, y, z). */
    const tagged = (w: SimWorld, x: number, y: number, z: number): SimWorld => w.setFluid(x, y, z, LAVA_SOURCE).setCave(x, y, z, CAVE_KIND.cheese);

    test('a lava spring\'s fall and its spill are permanent', () => {
      const w = spring(fiveByFive(85, 21, STONE_BELOW(89)), 7, 100, 8, 1, 0, LAVA_SOURCE);
      w.generate();
      const flows = flowsOfC(w, FLUID_LAVA);
      expect(w.generated(8, 100, 8) & 0xFF, 'the outlet').toBe(packFluid(FLUID_LAVA, 2));
      expect(flows, 'the outlet, the fall y 99 … 90 and 24 spill voxels').toHaveLength(35);
      const p = classify(w, LAKE);
      for (const [x, y, z] of flows) expect(p.classOf(x, y, z), `${x},${y},${z}`).toBe(CLASS_PERMANENT);
      expect(p.stats.orphans).toBe(0);
      expect(p.classOf(8, 101, 8), 'dry air').toBe(CLASS_FINITE);
    });

    test('the flow out of a small pool is finite, out of an endless one permanent', () => {
      // On a stone plane at y 89, a row of tagged sources along z 4: x 4 … 7, and x 0 … 31, whose footprint does not fit.
      for (const [xa, xb, want] of [[4, 7, CLASS_FINITE], [0, 31, CLASS_PERMANENT]] as const) {
        const w = fiveByFive(85, 10, STONE_BELOW(89));
        for (let x = xa; x <= xb; x++) tagged(w, x, 90, 4);
        w.generate();
        const flows = flowsOfC(w, FLUID_LAVA);
        expect(flows.length).toBeGreaterThan(20);
        const p = classify(w, SEA);
        for (const [x, y, z] of flows) expect(p.classOf(x, y, z), `x ${xa} … ${xb}: ${x},${y},${z}`).toBe(want);
        expect(p.classOf(5, 90, 4), 'the pool (rule 1)').toBe(want);
        expect(p.stats.orphans).toBe(0);
      }
    });

    test('small lava\'s fall that endless lava also reaches, thinner: permanent within 3 side steps, finite at 4', () => {
      // `twoSides` in lava: a spring at x 0, a small pool's source at x t + 1, a shaft under x t between them.
      for (const [t, want] of [[3, CLASS_PERMANENT], [4, CLASS_FINITE]] as const) {
        const w = fiveByFive(80, 20, () => STONE);
        w.setFluid(0, 90, 8, LAVA_SOURCE);
        for (let x = 1; x <= t; x++) w.setBlock(x, 90, 8, AIR);
        for (let y = 85; y <= 89; y++) w.setBlock(t, y, 8, AIR);
        tagged(w, t + 1, 90, 8);
        w.generate();
        expect([w.generated(t - 1, 90, 8) & 0xFF, w.generated(t, 90, 8) & 0xFF], `${t} steps`)
          .toEqual([packFluid(FLUID_LAVA, 2 * (t - 1)), packFluid(FLUID_LAVA, 2)]);
        const p = classify(w, SEA);
        expect(p.classOf(t, 90, 8), 'fuller from the small lava').toBe(CLASS_FINITE);
        expect(p.classOf(t, 87, 8), `${t} steps`).toBe(want);
        expect(p.classOf(t - 1, 90, 8), 'the spring\'s stream').toBe(CLASS_PERMANENT);
      }
    });

    test('a lava flow that nothing generated feeds is permanent, beside water too', () => {
      // A corridor at z 8, y 50 in rock, from a lava source at x 17 west to x 14; its first flow, x 16, is then not
      // generated, as past a window's edge, so x 15 has no feeder. With `sea`, water stands beside x 15 and x 14.
      for (const sea of [false, true]) {
        const w = fiveByFive(40, 20, () => STONE);
        for (let x = 14; x <= 16; x++) w.setBlock(x, 50, 8, AIR);
        tagged(w, 17, 50, 8);
        if (sea) for (const x of [14, 15]) w.setFluid(x, 50, 9, WATER_SOURCE);
        w.generate();
        w.dryGenerated(16);
        expect([15, 14].map((x) => w.generated(x, 50, 8) & 0xFF), 'the marked bytes are contacts')
          .toEqual([4, 6].map((k) => packFluid(FLUID_LAVA, k, false, sea)));
        const p = classify(w, SEA);
        expect([15, 14].map((x) => p.classOf(x, 50, 8)), `sea ${sea}`).toEqual([CLASS_PERMANENT, CLASS_PERMANENT]);
        expect(p.stats.orphans).toBe(1);
        expect(p.classOf(17, 50, 8), 'the pool past the edge').toBe(CLASS_FINITE);
      }
    });

    test('a column with a lava flow outside the reveal table: its water answers, and is counted, as without the lava', () => {
      /** The straight fall over a small lava pool in rock, with its flow; without `lava` the same blocks. */
      const make = (lava: boolean) => {
        const w = straightFall();
        for (let x = 3; x <= 5; x++) w.setBlock(x, 87, 3, AIR);
        if (lava) tagged(w, 3, 87, 3);
        w.generate();
        const p = classify(w, LAKE, { reveal: true });
        return { w, p, classes: waterOfC(w).map((v) => p.classOf(...v)) };
      };
      const [without, withLava] = [make(false), make(true)];
      expect(without.p.stats).toMatchObject({ walks: 0, fastPathColumns: 1 });
      expect(withLava.classes).toEqual(without.classes);
      expect(withLava.p.stats).toEqual(without.p.stats);
      expect(flowsOfC(withLava.w, FLUID_LAVA)).toEqual([[4, 87, 3], [5, 87, 3]]);
      expect([4, 5].map((x) => withLava.p.classOf(x, 87, 3))).toEqual([CLASS_FINITE, CLASS_FINITE]);
      expect(withLava.p.stats.walks, 'the lava takes its walk').toBeGreaterThan(0);
    });

    test('a lava spring\'s flows, all in the reveal table, take no walk beside water that does', () => {
      const w = spring(fiveByFive(85, 21, STONE_BELOW(89)), 7, 100, 8, 1, 0, LAVA_SOURCE);
      for (let x = 3; x <= 5; x++) w.setBlock(x, 87, 3, AIR);
      w.setFluid(3, 87, 3, WATER_SOURCE).setFluid(2, 87, 3, WATER_SOURCE);
      w.generate();
      const p = classify(w, LAKE, { reveal: true });
      for (const v of flowsOfC(w, FLUID_LAVA)) expect(p.classOf(...v), v.join()).toBe(CLASS_PERMANENT);
      expect(p.stats).toMatchObject({ walks: 0, fastPathColumns: 1 });
      expect(p.classOf(5, 87, 3), 'the small water\'s flow').toBe(CLASS_FINITE);
      expect(p.stats.walks).toBe(1);
    });

    test('`prepare` at a small budget walks both fluids\' flows, and gives the classes of instant walks', () => {
      const w = straightFall();
      for (let x = 3; x <= 6; x++) w.setBlock(x, 87, 3, AIR);
      tagged(w, 3, 87, 3);
      w.generate();
      const flows = [...flowsOfC(w), ...flowsOfC(w, FLUID_LAVA)];
      const instant = classify(w, LAKE);
      const p = classify(w, LAKE);
      for (let calls = 0; !p.ready(0, 0); calls++) {
        expect(p.prepare(0, 0, 12)).toBeLessThanOrEqual(12);
        if (calls > 20_000) throw new Error('prepare makes no progress');
      }
      const { walks } = p.stats;
      for (const [x, y, z] of flows) expect(p.classOf(x, y, z), `${x},${y},${z}`).toBe(instant.classOf(x, y, z));
      expect(p.stats.walks, 'every class read from the cache').toBe(walks);
    });
  });
});

/**
 * `openWater` (SP7c spec §3.4 "Classes on the map"; Task 16): rule 1's untagged permanent test alone, the drain map's
 * "permanent at a glance" for untouched water. It reads the voxel's column's proto and sample only: no search, no
 * derivation, no 3 × 3; false without them (the safe side: the map reads such water as finite).
 */
describe('openWater: open water at a glance (SP7c spec §3.4)', () => {
  test('openWater: untagged sea water true; lake water false; tagged cave water joined to the sea false (no search); a column without a proto false', () => {
    const sea = fakeWorld().pool(5, 60, 5).flow(6, 60, 5, packFluid(FLUID_WATER, 1)).set(9, 40, 9, AIR, LAVA_SOURCE).set(9, 41, 9, AIR);
    const p = createPermanence(sea.inputs);
    expect(p.openWater(5, 60, 5), 'untagged sea water').toBe(true);
    expect(sea.calls, 'the column\'s own proto and sample').toEqual({ proto: 1, generated: 0, sample: 1 });
    expect(p.openWater(6, 60, 5), 'a flow (not proto water)').toBe(false);
    expect(p.openWater(9, 40, 9), 'lava').toBe(false);
    expect(p.openWater(9, 41, 9), 'dry').toBe(false);
    expect(p.openWater(5, 400, 5), 'above the world').toBe(false);
    expect(p.stats).toEqual({ ...NO_SEARCH, columns: 1, samplesBuilt: 1, classified: 0 });
    // Under a lake's corner: finite.
    const lake = fakeWorld().sample(0, 0, handSample(0, 0, 1, 70)).pool(5, 68, 5);
    expect(createPermanence(lake.inputs).openWater(5, 68, 5), 'lake water').toBe(false);
    // Tagged water joined to the sea (as the connection search's first case): permanent by its class, never open water,
    // and openWater runs no search.
    const cave = fakeWorld().row(4, 20, 40, 8, true);
    for (let y = 39; y <= 41; y++) for (let z = 7; z <= 9; z++) cave.row(21, 24, y, z, false);
    const q = createPermanence(cave.inputs);
    expect(q.openWater(4, 40, 8), 'tagged cave water').toBe(false);
    expect(q.openWater(21, 40, 8), 'the sea beside it').toBe(true);
    expect(q.stats, 'no search, no derivation').toMatchObject({ ...NO_SEARCH });
    expect(q.classOf(4, 40, 8), 'joined to the sea').toBe(CLASS_PERMANENT);
    // A column without a proto, or without a sample: false.
    const gone = fakeWorld().pool(5, 60, 5).dropProto(0, 0);
    expect(createPermanence(gone.inputs).openWater(5, 60, 5), 'no proto').toBe(false);
    expect(gone.calls.sample, 'no sample without the proto').toBe(0);
    const noSample = fakeWorld().pool(5, 60, 5).sample(0, 0, null);
    const r = createPermanence(noSample.inputs);
    expect(r.openWater(5, 60, 5), 'no sample').toBe(false);
    expect(r.stats.columns, 'nothing cached').toBe(0);
    // A neighbour's missing proto does not matter: no 3 × 3 is read.
    const edge = fakeWorld().pool(5, 60, 5).dropProto(1, 0);
    expect(createPermanence(edge.inputs).openWater(5, 60, 5)).toBe(true);
  });

  test('openWater keeps each answer it read with the proto present in the column\'s entry until drop (rulings R26)', () => {
    const w = fakeWorld().pool(5, 60, 5).sample(1, 0, handSample(1, 0, 1, 70)).pool(21, 68, 5);
    const p = createPermanence(w.inputs);
    const asks: Array<[number, number, number, boolean]> = [[5, 60, 5, true], [5, 61, 5, false], [21, 68, 5, false], [5, 40, 5, false]];
    for (const [x, y, z, want] of asks) expect(p.openWater(x, y, z), `${x}, ${y}, ${z}`).toBe(want);
    const presence = w.presence.calls;
    const calls = { ...w.calls };
    for (let i = 0; i < 3; i++) for (const [x, y, z, want] of asks) expect(p.openWater(x, y, z)).toBe(want);
    expect(w.presence.calls, 'kept: no presence test, no view').toBe(presence);
    expect(w.calls).toEqual(calls);
    expect(p.stats).toEqual({ ...NO_SEARCH, columns: 2, samplesBuilt: 2, classified: 0 });
    // `drop` forgets the column's answers with its entry: asked again, read again.
    p.drop(0, 0);
    expect(p.openWater(5, 60, 5)).toBe(true);
    expect(w.presence.calls).toBeGreaterThan(presence);
    expect(p.stats.samplesBuilt).toBe(3);
  });
});

/**
 * The region adapter of the harness reference (SP7c spec §2.3, §12.1; Task 23): `settledView` stands for the store's
 * `generated` input over a caves region, the proto view with the global settle reference's bytes (`settledBytes`) as its
 * fluid, no reveal table (rule 2 always derives there), and every other read the proto's.
 */
describe('the region adapter (SP7c spec §2.3; Task 23)', () => {
  test('the region adapter: settledView answers the settled fluid and the proto\'s block and cave', () => {
    // One column at (2, −1): stone, an air pocket at y 30 … 31 tagged as a worm carver's cave, a proto source at (35, 31, −14).
    const s = createStore({ shared: false, maxBlockBytes: 16 << 20, maxByteBytes: 16 << 20 });
    const blocks = new Uint16Array(4096);
    const fluids = new Uint8Array(4096);
    const caves = new Uint8Array(4096);
    const w = s.claimColumn(2, -1, 0);
    for (let sy = 0; sy < 24; sy++) {
      for (let i = 0; i < 4096; i++) {
        const y = -64 + 16 * sy + (i >> 8);
        const lx = i & 15;
        const lz = (i >> 4) & 15;
        const pocket = (y === 30 || y === 31) && lx >= 2 && lx <= 5 && lz === 2;
        blocks[i] = pocket ? AIR : STONE;
        fluids[i] = pocket && y === 31 && lx === 3 ? WATER_SOURCE : NO_FLUID;
        caves[i] = pocket ? CAVE_KIND.worm : 0;
      }
      w.setProto(sy, blocks, fluids, caves);
    }
    w.commit(1);
    const view = regionView(s, 2, -1, 1, 1);
    // The settle's one flow voxel beside the source.
    const flow = packFluid(FLUID_WATER, 1);
    const bytes = settledBytes(view, new Map([[referenceSettleKey(view, 36, 31, -14), flow]]));
    const v = settledView(view, 2, -1, bytes.fl);
    expect([v.cx, v.cz]).toEqual([2, -1]);
    expect(v.fluid(4, 31, 2), 'the settled flow').toBe(flow);
    expect(v.fluid(3, 31, 2), 'the proto source').toBe(WATER_SOURCE);
    expect(v.fluid(5, 31, 2), 'dry air').toBe(NO_FLUID);
    expect(s.proto(2, -1)!.fluid(4, 31, 2), 'the proto holds no flow there').toBe(NO_FLUID);
    const section = v.sectionFluid((31 + 64) >> 4);
    expect(typeof section === 'number' ? section : section[((31 + 64) & 15) * 256 + 2 * 16 + 4], 'sectionFluid holds the flow').toBe(flow);
    expect(v.block(4, 31, 2), 'the proto\'s block').toBe(AIR);
    expect(v.block(4, 29, 2)).toBe(STONE);
    expect(v.cave(4, 31, 2), 'the proto\'s cave byte').toBe(CAVE_KIND.worm);
    expect(v.cave(4, 29, 2)).toBe(0);
    expect(v.revealTable(), 'no reveal table: rule 2 always derives').toBeNull();
  });
});
