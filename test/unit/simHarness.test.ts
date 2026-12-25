/**
 * The simulation's test harness itself (SP7f Task 23f): `storeSimRunOf` (`simScenarios.ts`) reads which columns are
 * decorated from its store, as the sim worker's `buildEngine` does; the array world (`simWorld.ts`) keeps the section
 * arrays its column views answer, until a writer changes what they were built from. And the drying basins
 * (`dryScenarios.ts`, SP7e Task 20), the small ones here, all of them in `lavaSim.metric.ts`.
 */
import { describe, expect, test, vi } from 'vitest';
import { colKey } from '../../src/core/coords';
import { CLASS_MISSING } from '../../src/sim/permanence';
import { FLUID_FINITE, WATER_SOURCE } from '../../src/world/blocks/fluid';
import { AIR, STONE } from '../../src/world/blocks/index';
import { DRY_BASINS, runDry } from '../harness/dryScenarios';
import { assertDecoratedReads, bigLakeRim, fourColumnCave, lakeRim, scenarioHash, storeSimRunOf } from '../harness/simScenarios';
import { createSimWorld, type SimWorld } from '../harness/simWorld';

test('storeSimRunOf reads a column with a proto and no final as missing (SP7f spec §7.2), as the sim worker does', async () => {
  // One column of seed '42' with the rings its generation needs: column (−115, 27) stays a proto. The stream voxel's
  // walk upstream leaves column (−115, 29) for it.
  const run = await storeSimRunOf({
    seed: '42', profile: 'default', cx0: -115, cz0: 29, w: 1, h: 1, workerDir: 'simHarnessWorker', disc: null, threads: 1, cache: false,
  });
  const { store } = run.view;
  const moved = 'the terrain moved (a new GENERATOR_VERSION?): pin another stream whose walk enters a proto-only column';
  expect([store.hasProto(-115, 27), store.hasFinal(-115, 27)], moved).toEqual([true, false]);
  expect(run.perm.classOf(-1828, -50, 464), moved).toBe(CLASS_MISSING);
  expect(run.perm.lacked, moved).toBe(colKey(-115, 27));

  // The guard on the metrics' runs counts what a tick asks for (here a tick that asks for that voxel's class), not a
  // question from outside one.
  expect(run.undecoratedReads()).toBe(0);
  expect(() => assertDecoratedReads(run, 'here')).not.toThrow();
  const tick = run.sim.tick.bind(run.sim);
  vi.spyOn(run.sim, 'tick').mockImplementation((reserve) => {
    run.perm.classOf(-1828, -50, 464);
    return tick(reserve);
  });
  run.tick();
  expect(run.undecoratedReads()).toBe(1);
  expect(() => assertDecoratedReads(run, 'here')).toThrow('here: the ticks asked 1 times for a column not decorated');
  run.perm.classOf(-1828, -50, 464);
  expect(run.undecoratedReads()).toBe(1);
});

describe("the array world's section arrays (SP7f spec §10)", () => {
  /** A stone plane (y ≤ 0) under air, 2 × 2 columns round the origin, a source at (4, 1, 4), generated. */
  function plane(): SimWorld {
    const w = createSimWorld({ x0: -16, y0: -4, z0: -16, w: 32, h: 24, d: 32 }, (y) => (y <= 0 ? STONE : AIR));
    w.setFluid(4, 1, 4, WATER_SOURCE).generate();
    return w;
  }
  /** The section of y 0 … 15, and the index in it of (x, y, z) of column (0, 0). */
  const SY = 4;
  const at = (x: number, y: number, z: number): number => (y << 8) | (z << 4) | x;
  /**
   * What the views of column (0, 0) answer for (x, y, z), section by section. The views are taken once, before any
   * write, as the classifier holds them.
   */
  function reader(w: SimWorld) {
    const views = w.columnViews();
    const [proto, gen] = [views.proto(0, 0)!, views.generated(0, 0)!];
    const pick = (a: Uint8Array | Uint16Array | number, i: number): number => (typeof a === 'number' ? a : a[i]!);
    return {
      proto, gen,
      read: (x: number, y: number, z: number) => {
        const i = at(x, y, z);
        return {
          protoBlock: pick(proto.sectionBlocks(SY), i), protoFluid: pick(proto.sectionFluid(SY), i), protoCave: pick(proto.sectionCave(SY), i),
          block: pick(gen.sectionBlocks(SY), i), fluid: pick(gen.sectionFluid(SY), i), cave: pick(gen.sectionCave(SY), i),
        };
      },
    };
  }
  const EMPTY = { protoBlock: AIR, protoFluid: 0, protoCave: 0, block: AIR, fluid: 0, cave: 0 };

  test('a section is built once, for every view of its column; a write of current values keeps it', () => {
    const w = plane();
    const a = reader(w);
    const b = reader(w);
    const all = (r: typeof a) => [
      r.proto.sectionBlocks(SY), r.proto.sectionFluid(SY), r.proto.sectionCave(SY), r.gen.sectionBlocks(SY), r.gen.sectionFluid(SY), r.gen.sectionCave(SY),
    ];
    const first = all(a);
    w.write(4, 1, 5, (AIR << 8) | WATER_SOURCE | FLUID_FINITE);
    w.clearFlows();
    for (const again of [all(a), all(b)]) for (const [i, s] of again.entries()) expect(s, `section ${i}`).toBe(first[i]);
    // Each kind, and each section and column, its own array (the cave bytes are the proto's in both views).
    expect(new Set([...first, a.proto.sectionFluid(SY + 1), w.columnViews().proto(-1, 0)!.sectionFluid(SY)]).size).toBe(7);
  });

  test('setBlock is seen by the next read', () => {
    const w = plane();
    const r = reader(w);
    expect(r.read(9, 9, 9)).toEqual(EMPTY);
    const before = r.proto.sectionBlocks(SY) as Uint16Array;
    w.setBlock(9, 9, 9, STONE);
    expect(r.read(9, 9, 9)).toEqual({ ...EMPTY, protoBlock: STONE, block: STONE });
    expect(before[at(9, 9, 9)], 'an array already handed out keeps what it held').toBe(AIR);
  });

  test('setFluid is seen by the next read, its block (air) too', () => {
    const w = plane();
    const r = reader(w);
    expect(r.read(9, 0, 9)).toEqual({ ...EMPTY, protoBlock: STONE, block: STONE });
    w.setFluid(9, 0, 9, WATER_SOURCE);
    expect(r.read(9, 0, 9)).toEqual({ ...EMPTY, protoFluid: WATER_SOURCE, fluid: WATER_SOURCE });
  });

  test('setCave is seen by the next read, in both views', () => {
    const w = plane();
    const r = reader(w);
    expect(r.read(9, 9, 9)).toEqual(EMPTY);
    w.setCave(9, 9, 9, 0x31);
    expect(r.read(9, 9, 9)).toEqual({ ...EMPTY, protoCave: 0x31, cave: 0x31 });
  });

  test('generate is seen by the next read: the flows it makes, and a proto written straight into its arrays before it', () => {
    const w = createSimWorld({ x0: -16, y0: -4, z0: -16, w: 32, h: 24, d: 32 }, (y) => (y <= 0 ? STONE : AIR));
    w.setFluid(4, 1, 4, WATER_SOURCE);
    const r = reader(w);
    expect(r.read(5, 1, 4)).toEqual(EMPTY);
    // As `fromProto` copies a `ProtoWorld` in (`simScenarios.ts`).
    const i = ((9 + 4) * 32 + (9 + 16)) * 32 + (9 + 16);
    expect(r.read(9, 9, 9)).toEqual(EMPTY);
    w.proto.blocks[i] = STONE;
    w.proto.caves[i] = 0x31;
    w.generate();
    expect(r.read(5, 1, 4).fluid).toBe(w.generated(5, 1, 4) & 0xFF);
    expect(r.read(5, 1, 4).fluid).not.toBe(0);
    expect(r.read(9, 9, 9)).toEqual({ ...EMPTY, protoBlock: STONE, protoCave: 0x31, block: STONE, cave: 0x31 });
  });

  test('dryGenerated is seen by the next read', () => {
    const w = plane();
    const r = reader(w);
    expect(r.read(5, 1, 4).fluid).not.toBe(0);
    w.dryGenerated(5);
    expect(r.read(5, 1, 4)).toEqual(EMPTY);
    expect(r.read(4, 1, 4).fluid).toBe(WATER_SOURCE);
  });

  test('an unpublished column answers no view, and its sections again once published', () => {
    const w = plane();
    const views = w.columnViews();
    w.unpublish(0, 0);
    expect([views.proto(0, 0), views.generated(0, 0)]).toEqual([null, null]);
    w.setBlock(9, 9, 9, STONE);
    w.publish(0, 0);
    expect(reader(w).read(9, 9, 9)).toEqual({ ...EMPTY, protoBlock: STONE, block: STONE });
  });

  test('the scenarios hash as without the kept sections: every value and class the same', () => {
    expect([fourColumnCave, bigLakeRim, lakeRim].map((make) => scenarioHash(make()))).toEqual([2030233390, 1517105624, 3789465191]);
  });
});

test('the drying basins (SP7e spec §7.2): what is left, and nothing thin stays', () => {
  expect(DRY_BASINS.map((b) => [b.make().name, b.startEighths, b.left])).toEqual([
    ['row3', 8, 'none'], ['pool3x3of3', 24, 'none'], ['pool3x3of4', 32, 'parked'], ['pool5x5of8', 64, 'none'], ['pool5x5of12', 96, 'parked'],
    ['open1', 8, 'none'], ['open4', 32, 'none'], ['open16', 128, 'none'], ['hole1', 8, 'all'], ['hole2', 8, 'all'],
  ]);
  for (const b of DRY_BASINS.filter((x) => x.startEighths <= 32)) {
    const s = b.make();
    const r = runDry(s, b.startEighths);
    expect(r.ticks, `${s.name}: in time`).toBeLessThanOrEqual(r.limit);
    // A parked basin (rulings R36): what is left is the user's to settle, the volume and the thin water are not.
    if (b.left === 'parked') expect([r.left + r.evaporated, r.thin], s.name).toEqual([b.startEighths, 0]);
    else expect([r.left, r.evaporated, r.thin], s.name).toEqual(b.left === 'all' ? [b.startEighths, 0, 0] : [0, b.startEighths, 0]);
  }
});
