/**
 * The permanence classifier, rule 1 (SP7c spec §2.3, D17, D29; Spec correction 2): a proto water voxel is permanent
 * when it is a spring by SP7b's `springOutlet` over its column's 3 × 3, or untagged (cave byte 0) water whose nearest
 * quart corner is not a lake's; lava is finite; tagged water is permanent when its column's connection search (Point 2
 * (b)) joins it to open water inside the column's 3 × 3, else finite; a missing 3 × 3 proto or sample gives
 * `CLASS_MISSING`, never cached; the per-column cache answers without reading the inputs.
 */
import { describe, expect, test } from 'vitest';
import { CAVE_KIND } from '../../src/core/constants';
import { colKey } from '../../src/core/coords';
import { DEFAULTS } from '../../src/core/params/defaults';
import { seedFromInput } from '../../src/core/seed';
import {
  buildColumnSample, LEVEL_FIELDS, latticeIndex, newColumnSample, SAMPLE_FIELDS, type ColumnSample,
} from '../../src/gen/column/columnStage';
import { createGenContext } from '../../src/gen/context';
import {
  CLASS_FINITE, CLASS_MISSING, CLASS_PERMANENT, createPermanence, createSimSampler, type PermanenceInputs, type ProtoColumn,
} from '../../src/sim/permanence';
import { FLUID_WATER, LAVA_SOURCE, NO_FLUID, packFluid, WATER_SOURCE } from '../../src/world/blocks/fluid';
import { AIR, STONE } from '../../src/world/blocks/index';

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
  const column = (cx: number, cz: number, generated: boolean): ProtoColumn => ({
    block: (lx, y, lz) => blocks.get(key(16 * cx + lx, y, 16 * cz + lz)) ?? STONE,
    fluid: (lx, y, lz) => {
      const k = key(16 * cx + lx, y, 16 * cz + lz);
      return (generated ? flows.get(k) : undefined) ?? fluids.get(k) ?? NO_FLUID;
    },
    cave: (lx, y, lz) => caves.get(key(16 * cx + lx, y, 16 * cz + lz)) ?? 0,
    revealTable: () => null,
  });
  const inputs: PermanenceInputs = {
    proto: (cx, cz) => { calls.proto++; return hasProto(cx, cz) ? column(cx, cz, false) : null; },
    generated: (cx, cz) => { calls.generated++; return hasProto(cx, cz) ? column(cx, cz, true) : null; },
    sample: (cx, cz) => {
      calls.sample++;
      const s = samples.get(`${cx},${cz}`);
      return s === undefined ? handSample(cx, cz, 0, 63) : s;
    },
  };
  const w = {
    inputs, calls,
    /** Sets voxel (x, y, z): its block, proto fluid byte and cave byte. */
    set(x: number, y: number, z: number, block: number, fluid = NO_FLUID, cave = 0) {
      blocks.set(key(x, y, z), block);
      fluids.set(key(x, y, z), fluid);
      caves.set(key(x, y, z), cave);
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
    flow(x: number, y: number, z: number, fluid: number) { w.set(x, y, z, AIR); flows.set(key(x, y, z), fluid); return w; },
    sample(cx: number, cz: number, s: ColumnSample | null) { samples.set(`${cx},${cz}`, s); return w; },
    dropProto(cx: number, cz: number) { noProto.add(`${cx},${cz}`); return w; },
    restoreProto(cx: number, cz: number) { noProto.delete(`${cx},${cz}`); return w; },
    /** Only columns cxa … cxb × cza … czb have a proto from now on. */
    protosIn(cxa: number, cxb: number, cza: number, czb: number) { protoRange = [cxa, cxb, cza, czb]; return w; },
  };
  return w;
}

/** The connection search's stats of an instance that ran none. */
const NO_SEARCH = { searches: 0, searchVisits: 0, searchVisitsMax: 0, components: 0, componentsAtBound: 0 };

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

  test('untagged water under a lake\'s corner is finite', () => {
    const w = fakeWorld().sample(2, -3, handSample(2, -3, 1, 70)).pool(37, 68, -41);
    expect(createPermanence(w.inputs).classOf(37, 68, -41)).toBe(CLASS_FINITE);
  });

  test('untagged water at a river corner is permanent', () => {
    // riverWet (flags bit 0): the sea's level, a lake mask below 1.
    const w = fakeWorld().sample(0, 0, handSample(0, 0, 0.4, 63, 1)).pool(8, 63, 8);
    expect(createPermanence(w.inputs).classOf(8, 63, 8)).toBe(CLASS_PERMANENT);
  });

  test('the nearest quart corner decides', () => {
    // Corner (0, 0) under a lake, corner (1, 0) under the sea; lz 0 reads row 0.
    const s = handSample(0, 0, 0, 63);
    s.f.lakeMask[latticeIndex(0, 0)] = 1;
    s.f.surfaceWaterLevel[latticeIndex(0, 0)] = 70;
    const w = fakeWorld().sample(0, 0, s).pool(1, 66, 0).pool(3, 66, 0).pool(2, 66, 0);
    const p = createPermanence(w.inputs);
    expect(p.classOf(1, 66, 0), 'lx 1 → corner 0').toBe(CLASS_FINITE);
    expect(p.classOf(3, 66, 0), 'lx 3 → corner 1').toBe(CLASS_PERMANENT);
    expect(p.classOf(2, 66, 0), 'lx 2 ties to the lower corner').toBe(CLASS_FINITE);
  });

  test('tagged water is classified by the connection search, not its corner', () => {
    // Under the sea's corners, a tagged (aquifer) voxel joined to no open water is finite: only the search makes it permanent.
    const w = fakeWorld().pool(5, 40, 5, CAVE_KIND.cheese);
    expect(createPermanence(w.inputs).classOf(5, 40, 5)).toBe(CLASS_FINITE);
  });

  test('lava is finite (D11)', () => {
    const w = fakeWorld().set(5, 40, 5, AIR, LAVA_SOURCE).set(5, 41, 5, AIR);
    // Lava in a spring's shape (`springOutlet` matches lava springs too) is finite as well.
    w.set(9, 30, 9, AIR, LAVA_SOURCE).set(10, 30, 9, AIR);
    const p = createPermanence(w.inputs);
    expect(p.classOf(5, 40, 5)).toBe(CLASS_FINITE);
    expect(p.classOf(9, 30, 9)).toBe(CLASS_FINITE);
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
    // A finite class is cached as well.
    const lake = fakeWorld().sample(0, 0, handSample(0, 0, 1, 70)).pool(5, 60, 5);
    const q = createPermanence(lake.inputs);
    expect(q.classOf(5, 60, 5)).toBe(CLASS_FINITE);
    expect(q.classOf(5, 60, 5)).toBe(CLASS_FINITE);
    expect(lake.calls).toEqual({ proto: 9, generated: 0, sample: 1 });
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
    expect(w.calls.proto - before).toBe(18);
    expect(p.stats).toEqual({ ...NO_SEARCH, columns: 2, samplesBuilt: 5, classified: 6 });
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

  test.todo('a voxel that is not proto water is classified by rule 2 (Task 12)');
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

  test('a lake is neither path nor target', () => {
    // Column (1, 0)'s corners at i = 0 (x 16 … 18) are a lake's, the rest the sea's. At y 40, z 8: A tagged x 12 … 15
    // (in C), the lake x 16 … 17, B tagged x 18 … 19, the sea x 20 … 22. A touches only the lake: finite.
    const s = handSample(1, 0, 0, 63);
    for (let j = 0; j <= 4; j++) {
      s.f.lakeMask[latticeIndex(0, j)] = 1;
      s.f.surfaceWaterLevel[latticeIndex(0, j)] = 70;
      s.f.lakeLevel[latticeIndex(0, j)] = 70;
    }
    const w = fakeWorld().sample(1, 0, s).row(12, 15, 40, 8, true).row(16, 17, 40, 8, false).row(18, 19, 40, 8, true)
      .row(20, 22, 40, 8, false);
    const p = createPermanence(w.inputs);
    expect(p.classOf(16, 40, 8), 'the lake').toBe(CLASS_FINITE);
    expect(p.classOf(12, 40, 8), 'A, joined to the sea only through the lake').toBe(CLASS_FINITE);
    expect(p.classOf(18, 40, 8), 'B, by column (1, 0)\'s own search').toBe(CLASS_PERMANENT);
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

  test('a bound hit is finite and counted', () => {
    // A tagged tube x 4 … 31 reaches W's east ring (x 31); the sea beyond it at x 32 … 34 lies outside W.
    const w = fakeWorld().row(4, 31, 40, 8, true).row(32, 34, 40, 8, false);
    const p = createPermanence(w.inputs);
    expect(p.classOf(4, 40, 8)).toBe(CLASS_FINITE);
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
 * Each column's own window and the classifier's data reach (SP7c spec §2.3): a class is a function of the voxel's
 * column and the generated data alone, whatever column is touched first; classifying a column reads its 5 × 5's protos
 * (`classifyNeeds`), a tick its 7 × 7's (`tickReady`).
 */
describe('per-column windows and the data reach (SP7c spec §2.3)', () => {
  /** Every order of the given items. */
  const orders = (xs: number[]): number[][] => xs.length <= 1 ? [xs]
    : xs.flatMap((x, i) => orders([...xs.slice(0, i), ...xs.slice(i + 1)]).map((rest) => [x, ...rest]));
  /** The sea (x −16 … −1, y 50 … 62, z 0 … 15) and a tagged tube at y 55, z 8, x 0 … 63; stone around. */
  const fourColumnCave = () => {
    const w = fakeWorld().protosIn(-3, 6, -3, 3);
    for (let y = 50; y <= 62; y++) for (let z = 0; z <= 15; z++) w.row(-16, -1, y, z, false);
    return w.row(0, 63, 55, 8, true);
  };
  /** The tube's classes, touching columns 0-3 in `order`, each column's voxels in x order. */
  const touch = (p: ReturnType<typeof createPermanence>, order: number[]): number[] => {
    const map = new Array<number>(64).fill(-2);
    for (const c of order) for (let x = 16 * c; x < 16 * c + 16; x++) map[x] = p.classOf(x, 55, 8);
    return map;
  };

  test('the four-column flooded cave gets the same classes in every touch order (SP7c §2.3)', () => {
    const w = fourColumnCave();
    const want = Array.from({ length: 64 }, (_, x) => x < 16 ? CLASS_PERMANENT : CLASS_FINITE);
    const all = orders([0, 1, 2, 3]);
    expect(all).toHaveLength(24);
    for (const order of all) {
      const p = createPermanence(w.inputs);
      expect(touch(p, order), `order ${order.join('')}`).toEqual(want);
      // Column 0's window reaches the sea; columns 1-3's windows end inside the tube: three bound hits.
      expect(p.stats, `order ${order.join('')}`).toMatchObject({ searches: 4, components: 4, componentsAtBound: 3 });
      p.dropAll();
      expect(touch(p, [...order].reverse()), `order ${order.join('')}, reversed after dropAll`).toEqual(want);
      expect(p.stats).toMatchObject({ searches: 8, components: 8, componentsAtBound: 6 });
    }
    // The protos given are exactly the union of the four columns' 7 × 7s.
    const p = createPermanence(w.inputs);
    for (let c = 0; c <= 3; c++) expect(p.tickReady(c, 0), `column ${c}`).toBe(true);
    expect(p.tickReady(-1, 0)).toBe(false);
    expect(p.tickReady(4, 0)).toBe(false);
  });

  test('classifyNeeds names the 5 × 5', () => {
    const p = createPermanence(fakeWorld().inputs);
    const out = new Float64Array(32).fill(-1);
    expect(p.classifyNeeds(2, -1, out)).toBe(25);
    const want: number[] = [];
    for (let cz = -3; cz <= 1; cz++) for (let cx = 0; cx <= 4; cx++) want.push(colKey(cx, cz));
    expect(want[0]).toBe(colKey(0, -3));
    expect(want[24]).toBe(colKey(4, 1));
    expect(Array.from(out.subarray(0, 25))).toEqual(want);
    expect(Array.from(out.subarray(25)), 'nothing past the 25').toEqual(new Array<number>(7).fill(-1));
  });

  test('tickReady needs the 7 × 7', () => {
    const w = fakeWorld();
    const p = createPermanence(w.inputs);
    const [cx, cz] = [2, -1];
    expect(p.tickReady(cx, cz)).toBe(true);
    w.dropProto(cx + 3, cz - 3);
    expect(p.tickReady(cx, cz), 'a corner of the 7 × 7 missing').toBe(false);
    w.restoreProto(cx + 3, cz - 3).dropProto(cx + 4, cz).dropProto(cx, cz - 4);
    expect(p.tickReady(cx, cz), 'columns outside the 7 × 7 are not read').toBe(true);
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
