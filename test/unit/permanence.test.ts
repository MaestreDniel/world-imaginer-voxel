/**
 * The permanence classifier, rule 1 (SP7c spec §2.3, D17, D29; Spec correction 2): a proto water voxel is permanent
 * when it is a spring by SP7b's `springOutlet` over its column's 3 × 3, or untagged (cave byte 0) water whose nearest
 * quart corner is not a lake's; lava and, until the connection search (Task 8), tagged water are finite; a missing
 * 3 × 3 proto or sample gives `CLASS_MISSING`, never cached; the per-column cache answers without reading the inputs.
 */
import { describe, expect, test } from 'vitest';
import { CAVE_KIND } from '../../src/core/constants';
import { DEFAULTS } from '../../src/core/params/defaults';
import { seedFromInput } from '../../src/core/seed';
import {
  buildColumnSample, LEVEL_FIELDS, latticeIndex, newColumnSample, SAMPLE_FIELDS, type ColumnSample,
} from '../../src/gen/column/columnStage';
import { createGenContext } from '../../src/gen/context';
import {
  CLASS_FINITE, CLASS_MISSING, CLASS_PERMANENT, createPermanence, createSimSampler, type PermanenceInputs, type ProtoColumn,
} from '../../src/sim/permanence';
import { LAVA_SOURCE, NO_FLUID, WATER_SOURCE } from '../../src/world/blocks/fluid';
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
 * with hand-built samples per column (by default the sea's: `lakeMask` 0, level 63), columns whose proto or sample is
 * missing, and a call counter per input method.
 */
function fakeWorld() {
  const key = (x: number, y: number, z: number): string => `${x},${y},${z}`;
  const blocks = new Map<string, number>();
  const fluids = new Map<string, number>();
  const caves = new Map<string, number>();
  const samples = new Map<string, ColumnSample | null>();
  const noProto = new Set<string>();
  const calls = { proto: 0, generated: 0, sample: 0 };
  const column = (cx: number, cz: number): ProtoColumn => ({
    block: (lx, y, lz) => blocks.get(key(16 * cx + lx, y, 16 * cz + lz)) ?? STONE,
    fluid: (lx, y, lz) => fluids.get(key(16 * cx + lx, y, 16 * cz + lz)) ?? NO_FLUID,
    cave: (lx, y, lz) => caves.get(key(16 * cx + lx, y, 16 * cz + lz)) ?? 0,
    revealTable: () => null,
  });
  const inputs: PermanenceInputs = {
    proto: (cx, cz) => { calls.proto++; return noProto.has(`${cx},${cz}`) ? null : column(cx, cz); },
    generated: (cx, cz) => { calls.generated++; return noProto.has(`${cx},${cz}`) ? null : column(cx, cz); },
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
    sample(cx: number, cz: number, s: ColumnSample | null) { samples.set(`${cx},${cz}`, s); return w; },
    dropProto(cx: number, cz: number) { noProto.add(`${cx},${cz}`); return w; },
    restoreProto(cx: number, cz: number) { noProto.delete(`${cx},${cz}`); return w; },
  };
  return w;
}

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

  test('tagged water is finite until the connection search (Task 8)', () => {
    // Under the sea's corners, a tagged (aquifer) voxel is still finite: only the search makes it permanent.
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
    expect(p.stats).toEqual({ columns: 0, samplesBuilt: 0, classified: 0 });
    w.restoreProto(0, 0);
    expect(p.classOf(5, 60, 5)).toBe(CLASS_PERMANENT);
    // A null sample is missing too, and leaves no entry.
    const q = createPermanence(fakeWorld().pool(5, 60, 5).sample(0, 0, null).inputs);
    expect(q.classOf(5, 60, 5)).toBe(CLASS_MISSING);
    expect(q.stats).toEqual({ columns: 0, samplesBuilt: 0, classified: 0 });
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
    expect(p.stats).toEqual({ columns: 1, samplesBuilt: 1, classified: 2 });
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
    expect(p.stats).toEqual({ columns: 2, samplesBuilt: 5, classified: 6 });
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
