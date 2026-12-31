/**
 * The simulation's test harness itself (SP7f Task 23f): `storeSimRunOf` (`simScenarios.ts`) reads which columns are
 * decorated from its store, as the sim worker's `buildEngine` does; the array world (`simWorld.ts`) keeps the section
 * arrays its column views answer, until a writer changes what they were built from. And the drying basins
 * (`dryScenarios.ts`, SP7e Task 20), the small ones here, all of them in `lavaSim.metric.ts`. And `runScenario`'s cut
 * steps and drying (SP7e Task 44). And `naturalContactRock` (`lavaScenarios.ts`, SP8b1 spec §6) on a hand-made store.
 */
import { describe, expect, test, vi } from 'vitest';
import { colKey } from '../../src/core/coords';
import type { GenOptions } from '../../src/gen/context';
import { CLASS_MISSING } from '../../src/sim/permanence';
import { FLUID_FINITE, LAVA_SOURCE, WATER_SOURCE } from '../../src/world/blocks/fluid';
import { AIR, COBBLESTONE, OBSIDIAN, STONE } from '../../src/world/blocks/index';
import { createStore } from '../../src/world/store/store';
import { DRY_BASINS, runDry } from '../harness/dryScenarios';
import {
  bucketPair, cutBoxOf, LAVA_FIXTURES, LAVA_WINDOW, lavaAndDrying, lavaCutWalled, lavaOnEndless, lavaOverWater, naturalContactRock, runLava,
} from '../harness/lavaScenarios';
import { regionView, type RegionView } from '../harness/regionView';
import { assertDecoratedReads, bigLakeRim, fourColumnCave, lakeRim, runScenario, scenarioHash, storeSimRunOf } from '../harness/simScenarios';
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

test('contact rock: storeSimRunOf generates with the options it is given, a missing one off', async () => {
  // Column (151, 28) of seed '1' (the design's site C1).
  const rocks = async (options: Partial<GenOptions>): Promise<number> => {
    const { view: { store } } = await storeSimRunOf({
      seed: '1', profile: 'default', cx0: 151, cz0: 28, w: 1, h: 1, workerDir: 'simHarnessWorker', disc: null, threads: 1, cache: false, options,
    });
    const [proto, generated] = [store.proto(151, 28)!, store.generated(151, 28)!];
    let n = 0;
    for (let i = 0; i < 98_304; i++) {
      const [lx, y, lz] = [i & 15, (i >> 8) - 64, (i >> 4) & 15] as const;
      if (generated.block(lx, y, lz) !== proto.block(lx, y, lz)) n++;
    }
    return n;
  };
  expect(await rocks({ contacts: true })).toBeGreaterThan(0);
  expect(await rocks({})).toBe(0);
});

describe('contact rock: naturalContactRock (SP8b1 spec §6)', () => {
  type Voxel = readonly [x: number, y: number, z: number, block: number, fluid?: number];
  /** `LAVA_WINDOW` and one ring: stone at y −64 … −49 and 0 … 15, else air; `t` over it in T, then `d`'s blocks laid by D. */
  function world(t: readonly Voxel[], d: readonly Voxel[]): { readonly view: RegionView } {
    const store = createStore({ shared: false, maxBlockBytes: 4 << 20, maxByteBytes: 4 << 20 });
    const [cx0, cz0, w, h] = [LAVA_WINDOW.cx0 - 1, LAVA_WINDOW.cz0 - 1, LAVA_WINDOW.cx1 - LAVA_WINDOW.cx0 + 2, LAVA_WINDOW.cz1 - LAVA_WINDOW.cz0 + 2];
    for (let cz = cz0; cz < cz0 + h; cz++) for (let cx = cx0; cx < cx0 + w; cx++) {
      const blocks = new Uint16Array(4096).fill(STONE);
      const fluid = new Uint8Array(4096);
      const lay = (voxels: readonly Voxel[]): boolean => {
        const here = voxels.filter(([x, , z]) => x >> 4 === cx && z >> 4 === cz);
        for (const [x, y, z, block, f = 0] of here) {
          const i = (y << 8) | ((z & 15) << 4) | (x & 15);
          blocks[i] = block;
          fluid[i] = f;
        }
        return here.length > 0;
      };
      lay(t);
      const terrain = store.claimColumn(cx, cz, 0);
      terrain.setProto(0, new Uint16Array(4096).fill(STONE), new Uint8Array(4096));
      terrain.setProto(4, blocks, fluid);
      terrain.commit(1);
      const decorated = store.reopenColumn(cx, cz, 1);
      for (let sy = 0; sy < 24; sy++) decorated.shareFinal(sy, new Uint8Array(4096));
      if (lay(d)) {
        decorated.replaceBlocks(4, blocks, fluid);
        decorated.setGeneratedBlocks(4);
        decorated.setGeneratedFluid(4);
      }
      decorated.commit(2);
    }
    return { view: regionView(store, cx0, cz0, w, h, { upTo: 'D' }) };
  }
  const water = (x: number, y: number, z: number): Voxel => [x, y, z, AIR, WATER_SOURCE];
  const lava = (x: number, y: number, z: number): Voxel => [x, y, z, AIR, LAVA_SOURCE];
  /** The window's first column: obsidian of T's own, water west of it and lava east. */
  const OLD_ROCK = [water(100, 4, 4), [101, 4, 4, OBSIDIAN], lava(102, 4, 4)] as const;
  /** Before it in the window's order: stone with water above it and lava north of it. */
  const WALL = [water(98, 3, 2), lava(98, 2, 1)] as const;
  /** The window's last column, the lava in the ring: a voxel that T left open, and D's rock in it. */
  const OPEN = [water(190, 4, 90), [191, 4, 90, AIR], lava(192, 4, 90)] as const;
  const ROCK = [[191, 4, 90, COBBLESTONE]] as const;

  test('the rock that D laid in air, past a wall and past T\'s own obsidian', () => {
    expect(naturalContactRock(world([...OLD_ROCK, ...WALL, ...OPEN], ROCK))).toEqual([191, 4, 90]);
  });

  test('with none, the first wall between water and lava', () => {
    expect(naturalContactRock(world([...OLD_ROCK, ...WALL], []))).toEqual([98, 2, 2]);
  });

  test('with neither it throws, also where rock has water alone beside it', () => {
    const run = world([water(190, 4, 90), [191, 4, 90, AIR], water(192, 4, 90)], ROCK);
    expect(() => naturalContactRock(run)).toThrow('naturalContactRock: no rock or wall between water and lava in the window');
  });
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
    ['row3', 8, 'none'], ['pool3x3of3', 24, 'none'], ['pool3x3of4', 32, 'none'], ['pool3x3of5', 40, 'all'],
    ['pool5x5of8', 64, 'none'], ['pool5x5of12', 96, 'none'], ['pool5x5of15', 120, 'all'],
    ['open1', 8, 'none'], ['open4', 32, 'none'], ['open16', 128, 'none'], ['hole1', 8, 'all'], ['hole2', 8, 'all'],
  ]);
  for (const b of DRY_BASINS.filter((x) => x.startEighths <= 40)) {
    const s = b.make();
    const r = runDry(s, b.startEighths);
    expect(r.done, `${s.name}: in time`).toBe(true);
    expect([r.left, r.evaporated, r.thin], s.name).toEqual(b.left === 'all' ? [b.startEighths, 0, 0] : [0, b.startEighths, 0]);
  }
});

describe("runScenario's cuts and drying (SP7e spec §15)", () => {
  test('a cut step cuts its box through `cut`, in place of its edits; without one it throws', () => {
    const s = lavaCutWalled();
    const only = { ...s, edits: s.edits.slice(0, 1) };
    expect(s.edits[0]).toEqual([]);
    expect(() => runScenario(only, 10)).toThrow('lavaCutWalled cuts a box');
    const r = runScenario(only, 2_000, { cut: cutBoxOf });
    expect([r.atRest, r.log.length], 'what it wakes moves nothing').toEqual([true, 0]);
    const [x0, y0, z0, x1, y1, z1] = s.cuts!.get(0)!;
    expect([x1 - x0, y1 - y0, z1 - z0]).toEqual([16, 8, 16]);
    expect([s.world.value(x0, y0, z0), s.world.value(x1 - 1, y1 - 1, z1 - 1)], 'a dry room').toEqual([AIR << 8, AIR << 8]);
  });

  test('with drying a step rests when no timer is left, and what dried is counted; without it nothing dries', () => {
    const wet = runScenario(lavaAndDrying(), 2_000);
    expect([wet.atRest, wet.evaporated]).toEqual([true, 0]);
    const dried = runScenario(lavaAndDrying(), 2_000, { drying: { restTicks: 60, stepTicks: 20 } });
    expect([dried.atRest, dried.evaporated]).toEqual([true, 8]);
    expect(dried.ticks).toBeGreaterThan(wet.ticks);
  });

  test("F1's lava fixtures are named by their builders, two builds alike", () => {
    expect(LAVA_FIXTURES.map((make) => make().name)).toEqual([
      'lavaBreakAndPlug', 'lavaCutOpen', 'lavaCutWalled', 'smallPoolOpened', 'lavaBucket', 'lavaPaste', 'lavaAndDrying', 'lavaBesideStream', 'contactGroup',
      'bucketPair', 'lavaIntoSea', 'lavaOverWater', 'lavaOnEndless',
    ]);
    for (const make of LAVA_FIXTURES) expect(scenarioHash(make()), make.name).toBe(scenarioHash(make()));
    // The box a step cuts is part of a scenario.
    const s = lavaCutWalled();
    const [x0, ...rest] = s.cuts!.get(0)!;
    expect(scenarioHash({ ...s, cuts: new Map([[0, [x0 + 1, ...rest]]]) })).not.toBe(scenarioHash(s));
  });

  test("F1's lava fixtures use each count of what the lava and the small water lose (SP7e spec §10.5)", () => {
    const counts = ([bucketPair, lavaOverWater, lavaOnEndless] as const).map((make) => {
      const r = runLava(make(), 2_000);
      expect(r.atRest, make.name).toBe(true);
      return [r.lavaHardened, r.waterPetrified, r.absorbedLava];
    });
    expect(counts).toEqual([[8, 0, 0], [0, 8, 0], [0, 0, 10]]);
  });
});
