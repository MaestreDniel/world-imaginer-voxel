import { describe, expect, test } from 'vitest';
import { MIN_Y } from '../../src/core/constants';
import { colKeyCx, colKeyCz } from '../../src/core/coords';
import {
  decodeColumnDiff, encodeColumnSections, TICK_AGE_SHIFT, TICK_INDEX_MASK, TICK_LAVA_TURN, TICK_TIMER, tickAge, type FluidTick,
} from '../../src/persist/diffCodec';
import { createDrainMaps, type DrainView } from '../../src/sim/drainMap';
import { createFluidSim, isLavaTick, lavaStepDelay, type FluidSim, type FluidSimOptions, type StepWorld, type TickLog } from '../../src/sim/fluidSim';
import { FLUID_LAVA, FLUID_WATER, fluidType, LAVA_SOURCE, packFluid, volumeOf } from '../../src/world/blocks/fluid';
import { AIR, STONE } from '../../src/world/blocks/index';
import { engineWorld } from '../harness/simScenarios';
import { createSimWorld, type SimWorld } from '../harness/simWorld';

type Pos = readonly [number, number, number];
/** One write of the engine's tick log. */
interface Logged { readonly tick: number; readonly x: number; readonly z: number }

/** A finite 1/8 voxel marked falling: on rock its step writes it once, landed, and moves nothing (SP7c §3.4 step 4). */
const LANDING_EIGHTH = (AIR << 8) | packFluid(FLUID_WATER, 7, true, false, true);
/** Two cells of column (0, 0), A before B in the order of `packedPos`, and one of column (5, 0). */
const A: Pos = [4, 2, 4];
const B: Pos = [9, 2, 9];
const FAR: Pos = [84, 2, 4];
/** The column-local voxel index, a tick's `packedPos`. */
const idxOf = ([x, y, z]: Pos): number => ((y - MIN_Y) << 8) | ((z & 15) << 4) | (x & 15);

/** Rock with `cells` carved, each holding `LANDING_EIGHTH`, so that its evaluation writes once. */
function cellsWorld(cells: readonly Pos[]): SimWorld {
  const w = createSimWorld({ x0: 0, y0: 0, z0: 0, w: 96, h: 8, d: 96 }, () => STONE);
  for (const [x, y, z] of cells) w.setBlock(x, y, z, AIR);
  for (const [x, y, z] of cells) w.write(x, y, z, LANDING_EIGHTH);
  return w;
}

/** The engine over `w`, its writes into `log`; no drying unless `o` says so. */
function simOf(w: SimWorld, log: Logged[], o: Partial<FluidSimOptions> = {}): FluidSim {
  const write: TickLog = (tick, x, _y, z) => { log.push({ tick, x, z }); };
  return createFluidSim({
    world: engineWorld(w), classOf: w.classOf, lacked: () => NaN, decorated: () => true, drain: createDrainMaps(),
    openWater: (x, y, z) => w.openWater(x, y, z), strict: true, drying: null, ...o, log: write,
  });
}

/** Ticks `sim` until nothing is pending, at most 200 ticks. */
function runToRest(sim: FluidSim): void {
  for (let n = 0; n < 200 && sim.pendingCount() > 0; n++) sim.tick();
  expect(sim.pendingCount()).toBe(0);
}

describe('the clock\'s base of 30 (SP7e spec §9.2)', () => {
  test.each([
    // save at, A due, B due, offsets saved, simTick after the reload's first setDisc, the ticks the reloaded engine writes at
    [3, 5, 43, [5, 43], 0, [5, 43]],
    [17, 20, 57, [20, 57], 15, [20, 57]],
    [31, 35, 71, [5, 41], 0, [5, 41]],
    [59, 60, 99, [30, 69], 25, [30, 69]],
  ])('a save at tick %i keeps every tick\'s phase', (save, dueA, dueB, offsets, start, writes) => {
    const w = cellsWorld([A, B]);
    const sim = simOf(w, []);
    sim.setDisc(0, 0, 2);
    for (let t = 0; t < save; t++) sim.tick();
    sim.schedule(...A, dueA - save);
    sim.schedule(...B, dueB - save);
    const saved = sim.ticksOf(0, 0);
    expect(saved.map((t) => t.dueOffset)).toEqual(offsets);
    const log: Logged[] = [];
    const r = simOf(w, log);
    r.loadTicks(0, 0, saved);
    r.setDisc(0, 0, 2);
    expect(r.simTick).toBe(start);
    runToRest(r);
    expect(log.map((e) => e.tick)).toEqual(writes);
    expect(writes.map((t) => t % 30)).toEqual([dueA % 30, dueB % 30]);
  });

  test('an older save\'s offsets, counted from a multiple of 5, run as they did', () => {
    const log: Logged[] = [];
    const sim = simOf(cellsWorld([A, B]), log);
    sim.loadTicks(0, 0, [{ packedPos: idxOf(A), dueOffset: 5 }, { packedPos: idxOf(B), dueOffset: 8 }]);
    sim.setDisc(0, 0, 2);
    expect(sim.simTick).toBe(0);
    runToRest(sim);
    expect(log).toEqual([{ tick: 5, x: A[0], z: A[2] }, { tick: 8, x: B[0], z: B[2] }]);
  });

  test('a timer counts as due: with one timer at offset 640 and nothing else, the clock goes to 635', () => {
    const sim = simOf(cellsWorld([A]), [], { drying: { restTicks: 600, stepTicks: 200 } });
    sim.loadTicks(0, 0, [{ packedPos: idxOf(A) | TICK_TIMER, dueOffset: 640 }]);
    sim.setDisc(0, 0, 2);
    expect([sim.simTick, sim.nextTimer()]).toEqual([635, 640]);
    // From there it is saved with the same phase: 640 less 630.
    expect(sim.ticksOf(0, 0)).toEqual([{ packedPos: idxOf(A) | TICK_TIMER, dueOffset: 10 }]);
  });

  test('nothing due: simTick stays 0; a second setDisc never moves the clock; an engine that loaded nothing never skips', () => {
    const away = simOf(cellsWorld([FAR]), []);
    away.loadTicks(5, 0, [{ packedPos: idxOf(FAR), dueOffset: 43 }]);
    away.setDisc(0, 0, 2);
    expect([away.simTick, away.nextDue()], 'nothing due inside the disc').toEqual([0, -1]);
    away.setDisc(5, 0, 2);
    expect([away.simTick, away.nextDue()], 'the second disc').toEqual([0, 43]);
    const fresh = simOf(cellsWorld([A]), []);
    fresh.loadTicks(0, 0, []);
    fresh.schedule(...A, 43);
    fresh.setDisc(0, 0, 2);
    expect([fresh.simTick, fresh.nextDue()], 'nothing loaded').toEqual([0, 43]);
    const dropped = simOf(cellsWorld([A]), []);
    dropped.loadTicks(0, 0, [{ packedPos: idxOf(A), dueOffset: 43 }]);
    dropped.dropAllTicks();
    dropped.schedule(...A, 43);
    dropped.setDisc(0, 0, 2);
    expect([dropped.simTick, dropped.nextDue()], 'what was loaded was dropped').toEqual([0, 43]);
  });

  test('a tick parked outside the disc keeps its raw delay and does not hold the clock', () => {
    const log: Logged[] = [];
    const sim = simOf(cellsWorld([A, FAR]), log);
    sim.loadTicks(0, 0, [{ packedPos: idxOf(A), dueOffset: 43 }]);
    sim.loadTicks(5, 0, [{ packedPos: idxOf(FAR), dueOffset: 7 }]);
    sim.setDisc(0, 0, 2);
    expect(sim.simTick).toBe(40);
    expect(sim.ticksOf(5, 0)).toEqual([{ packedPos: idxOf(FAR), dueOffset: 7 }]);
    runToRest(sim);
    const entered = sim.simTick;
    sim.setDisc(5, 0, 2);
    expect([sim.simTick, sim.nextDue()], 'its column entered').toEqual([entered, entered + 7]);
    runToRest(sim);
    expect(log.map((e) => [e.tick, e.x])).toEqual([[43, A[0]], [entered + 7, FAR[0]]]);
  });

  test('an offset of 0 (parked at its pop) is due at once: no skip', () => {
    // Its column may tick, or not yet: then it waits for it, parked.
    for (const published of [true, false]) {
      const w = cellsWorld([A, B]);
      if (!published) w.unpublish(0, 0);
      const log: Logged[] = [];
      const sim = simOf(w, log);
      sim.loadTicks(0, 0, [{ packedPos: idxOf(A), dueOffset: 0 }, { packedPos: idxOf(B), dueOffset: 43 }]);
      sim.setDisc(0, 0, 2);
      expect([sim.simTick, sim.pendingCount(), sim.parkedCount()], `published ${published}`).toEqual(published ? [0, 2, 0] : [0, 1, 1]);
      w.publish(0, 0);
      runToRest(sim);
      expect(log.map((e) => [e.tick, e.x]), `published ${published}`).toEqual([[1, A[0]], [43, B[0]]]);
    }
  });

  test('after the skip the queue counts as if the ticks before had run: the same writes and the same waits at the same ticks', () => {
    // 60 cells due at tick 43 at the cap 4 (a step takes 20), a third of them put off before the save, by 1, 2 or 9 steps.
    const cells = Array.from({ length: 60 }, (_, i): Pos => [2 * (i % 8), 2, 2 * (i >> 3)]);
    const ticks = cells.map((p, i) => ({ packedPos: idxOf(p) | ((i % 3 === 0 ? [1, 2, 9][(i / 3) % 3]! : 0) << TICK_AGE_SHIFT), dueOffset: 43 }));
    const run = (skips: boolean): { start: number; rows: unknown[]; log: Logged[] } => {
      const log: Logged[] = [];
      const sim = simOf(cellsWorld(cells), log, { maxUpdates: 4 });
      // The load after the disc skips nothing.
      if (!skips) sim.setDisc(0, 0, 2);
      sim.loadTicks(0, 0, ticks);
      if (skips) sim.setDisc(0, 0, 2);
      const start = sim.simTick;
      while (sim.simTick < 40) expect(sim.tick().updates).toBe(0);
      const rows: unknown[] = [];
      while (sim.pendingCount() > 0 && sim.simTick < 400) rows.push([sim.tick(), sim.pendingCount(), sim.ticksOf(0, 0)]);
      return { start, rows, log };
    };
    const skipped = run(true);
    const ticked = run(false);
    expect([skipped.start, ticked.start]).toEqual([40, 0]);
    expect(skipped.log).toHaveLength(60);
    expect(skipped.log).toEqual(ticked.log);
    expect(skipped.rows).toEqual(ticked.rows);
  });
});

/** One evaluation (`FluidSimOptions.onEvaluate`), its voxel as "x,y,z". */
interface Seen { readonly tick: number; readonly key: string }

/** 48 × 16 × 48 of stone with a layer of lava sources at y 1. */
function lavaLayer(): SimWorld {
  const w = createSimWorld({ x0: 0, y0: 0, z0: 0, w: 48, h: 16, d: 48 }, () => STONE);
  for (let z = 0; z < 48; z++) for (let x = 0; x < 48; x++) w.setFluid(x, 1, z, LAVA_SOURCE);
  return w;
}
/** The first `n` lava voxels of `lavaLayer`, row by row from the north. */
const lava = (n: number): Pos[] => Array.from({ length: n }, (_, i): Pos => [i % 48, 1, Math.floor(i / 48)]);
/** `n` stone voxels of it, from y 2 up. */
const stone = (n: number): Pos[] => Array.from({ length: n }, (_, i): Pos => [i % 48, 2 + Math.floor(i / 2304), Math.floor(i / 48) % 48]);
const keyOf = (p: Pos): string => p.join(',');
const isLavaKey = (key: string): boolean => key.split(',')[1] === '1';

/** The engine over a fresh `lavaLayer`, every column inside its disc, and its evaluations in order. */
function lavaSim(o: Partial<FluidSimOptions> = {}): { sim: FluidSim; seen: Seen[] } {
  const seen: Seen[] = [];
  const sim = simOf(lavaLayer(), [], { onEvaluate: (tick, x, y, z) => { seen.push({ tick, key: keyOf([x, y, z]) }); }, ...o });
  sim.setDisc(1, 1, 4);
  return { sim, seen };
}

/** [tick, evaluations] of each tick with one, in order. */
function perTick(seen: readonly Seen[]): [number, number][] {
  const n = new Map<number, number>();
  for (const e of seen) n.set(e.tick, (n.get(e.tick) ?? 0) + 1);
  return [...n].sort((a, b) => a[0] - b[0]);
}

const hasTurn = (t: FluidTick): boolean => t.packedPos >= TICK_LAVA_TURN;

describe('lava\'s steps (SP7e spec §9.2)', () => {
  test('the two clock functions', () => {
    expect([0, 4, 5, 29, 30, 34, 35, 60].map(isLavaTick)).toEqual([true, true, false, false, true, true, false, true]);
    expect([0, 1, 29, 30, 31, 59].map(lavaStepDelay)).toEqual([30, 29, 1, 30, 29, 1]);
  });

  test('1,500 lava voxels alone: 1,280 in one lava step, 220 in the next', () => {
    const { sim, seen } = lavaSim();
    for (const [x, y, z] of lava(1500)) sim.schedule(x, y, z, 30, 'lava');
    for (let t = 0; t < 100; t++) sim.tick();
    expect(perTick(seen)).toEqual([[30, 256], [31, 256], [32, 256], [33, 256], [34, 256], [60, 44], [61, 44], [62, 44], [63, 44], [64, 44]]);
    expect(new Set(seen.map((e) => e.key)).size).toBe(1500);
  });

  test('what waited longest goes first', () => {
    // The 100 asked later are the first by place.
    const all = lava(1500);
    const first = new Set(all.slice(100).map(keyOf));
    const { sim, seen } = lavaSim();
    for (const [x, y, z] of all.slice(100)) sim.schedule(x, y, z, undefined, 'lava');
    for (let t = 0; t < 31; t++) sim.tick();
    for (const [x, y, z] of all.slice(0, 100)) sim.schedule(x, y, z, undefined, 'lava');
    for (let t = 31; t < 100; t++) sim.tick();
    expect(perTick(seen)).toEqual([[30, 256], [31, 256], [32, 256], [33, 256], [34, 256], [60, 44], [61, 44], [62, 44], [63, 44], [64, 44]]);
    expect(seen.filter((e) => e.tick >= 60).slice(0, 120).every((e) => first.has(e.key))).toBe(true);
  });

  test('beside a flood that holds the cap', () => {
    const { sim, seen } = lavaSim();
    for (const [x, y, z] of stone(10_000)) sim.schedule(x, y, z);
    for (const [x, y, z] of lava(1500)) sim.schedule(x, y, z, 30, 'lava');
    for (let t = 0; t < 130; t++) sim.tick();
    const L = seen.filter((e) => isLavaKey(e.key));
    expect(L).toHaveLength(1500);
    expect(L.every((e) => isLavaTick(e.tick))).toBe(true);
    expect(Math.max(...perTick(seen).map(([, n]) => n))).toBe(256);
    expect(seen).toHaveLength(11_500);
    expect(Math.max(...L.map((e) => e.tick))).toBeLessThanOrEqual(94);
  });

  test('a lava step under a flood keeps 160 places for lava', () => {
    // The flood fills steps 1 to 15 and asks first; 230 of lava ask for step 6, the first of lava's.
    const run = (save: number): Seen[] => {
      let { sim, seen } = lavaSim();
      for (const p of stone(20_000)) sim.schedule(...p);
      for (const p of lava(230)) sim.schedule(...p, undefined, 'lava');
      while (sim.simTick < 100) {
        sim.tick();
        if (sim.simTick !== save) continue;
        sim.closeStep();
        const saved = Array.from(sim.columnsWithTicks(), (key) => [colKeyCx(key), colKeyCz(key)] as const)
          .map(([cx, cz]) => [cx, cz, decodeColumnDiff(encodeColumnSections(null, [1, 2], sim.ticksOf(cx, cz)), 65536).ticks] as const);
        const base = save - (save % 30);
        const before = seen;
        ({ sim, seen } = lavaSim());
        for (const [cx, cz, ticks] of saved) sim.loadTicks(cx, cz, ticks);
        while (sim.simTick < 100 - base) sim.tick();
        return [...before, ...seen.map((e) => ({ tick: base + e.tick, key: e.key }))];
      }
      return seen;
    };
    const seen = run(-1);
    const steps = Array.from({ length: 20 }, (_, step) => seen.filter((e) => Math.floor(e.tick / 5) === step));
    const lavas = steps.map((es) => es.filter((e) => isLavaKey(e.key)).length);
    expect(lavas, '160 of the 230 due, then the 70 left').toEqual(steps.map((_, step) => (step === 6 ? 160 : step === 12 ? 70 : 0)));
    expect(steps.map((es) => es.length), 'every place of a step used').toEqual(steps.map((_, step) => (step === 0 || step > 16 ? 0 : step === 16 ? 1030 : 1280)));
    expect(new Set(seen.map((e) => e.key)).size, 'each once').toBe(20_230);
    const alone = lavaSim();
    for (const p of stone(20_000)) alone.sim.schedule(...p);
    while (alone.sim.simTick < 29) alone.sim.tick();
    expect(seen.filter((e) => e.tick < 30), 'water\'s steps as with no lava').toEqual(alone.seen);
    for (const save of [28, 31, 45]) expect(run(save), `a save at tick ${save}`).toEqual(seen);
  });

  test('the held tick prepares the columns of the lava that goes first, though water fills the cap before them in the order of places', () => {
    const w = lavaLayer();
    const ready = new Set<string>();
    const unprepared: string[] = [];
    const sim = simOf(w, [], {
      classes: { ready: (cx, cz) => ready.has(`${cx},${cz}`), prepare: (cx, cz) => { ready.add(`${cx},${cz}`); return 1; } },
      onEvaluate: (_tick, x, y, z) => { if (!ready.has(`${x >> 4},${z >> 4}`)) unprepared.push(keyOf([x, y, z])); },
    });
    sim.setDisc(1, 1, 4);
    // A full step of water in column (0, 0), none of it put off, and lava in column (2, 2).
    for (let i = 0; i < 1280; i++) sim.schedule(i & 15, 2 + (i >> 8), (i >> 4) & 15, 30);
    for (let i = 0; i < 40; i++) sim.schedule(32 + (i & 15), 1, 32 + (i >> 4), 30, 'lava');
    while (sim.simTick < 30) sim.tick();
    expect(sim.ticksOf(2, 2), 'a tick\'s part of the lava went first').toHaveLength(8);
    expect(unprepared).toEqual([]);
  });

  test('looking for lava\'s room leaves water\'s alone: a stone voxel asked after 1,500 of lava runs at the next water step', () => {
    const { sim, seen } = lavaSim();
    for (const [x, y, z] of lava(1500)) sim.schedule(x, y, z, undefined, 'lava');
    const [x, y, z] = stone(1)[0]!;
    sim.schedule(x, y, z);
    for (let t = 0; t < 10; t++) sim.tick();
    expect(seen).toEqual([{ tick: 5, key: keyOf([x, y, z]) }]);
  });

  test('an \'any\' request takes a waiting lava voxel to the water step; a \'lava\' one never delays an \'any\'', () => {
    const [x, y, z] = lava(1)[0]!;
    for (const order of [['lava', 'any'], ['any', 'lava']] as const) {
      const { sim, seen } = lavaSim();
      for (const turn of order) sim.schedule(x, y, z, undefined, turn);
      expect(sim.ticksOf(0, 0), order.join()).toEqual([{ packedPos: idxOf([x, y, z]), dueOffset: 5 }]);
      for (let t = 0; t < 70; t++) sim.tick();
      // The check for water at tick 5; lava, it asks again for lava's step (`lavaStep.ts`).
      expect(seen, order.join()).toEqual([5, 30].map((tick) => ({ tick, key: keyOf([x, y, z]) })));
    }
  });

  test('a turn that changes where the tick\'s place does not is saved: its column is marked', () => {
    const marked: number[][] = [];
    const { sim } = lavaSim({ markDirty: (keys) => { marked.push([...keys]); } });
    const [x, y, z] = lava(1)[0]!;
    sim.schedule(x, y, z, undefined, 'lava');
    sim.tick();
    expect(sim.ticksOf(0, 0).map(hasTurn)).toEqual([true]);
    marked.length = 0;
    sim.schedule(x, y, z, 40);
    sim.tick();
    expect(sim.ticksOf(0, 0)).toEqual([{ packedPos: idxOf([x, y, z]), dueOffset: 30 }]);
    expect(marked).toHaveLength(1);
  });

  test('a lava voxel saved at tick 31 reads offset 30 and bit 31, and is evaluated at tick 30 of the reloaded engine', () => {
    const p = lava(1)[0]!;
    const { sim } = lavaSim();
    for (let t = 0; t < 31; t++) sim.tick();
    sim.schedule(...p, undefined, 'lava');
    const saved = sim.ticksOf(0, 0);
    expect(saved).toEqual([{ packedPos: idxOf(p) + TICK_LAVA_TURN, dueOffset: 30 }]);
    const seen: Seen[] = [];
    const r = simOf(lavaLayer(), [], { onEvaluate: (tick, x, y, z) => { seen.push({ tick, key: keyOf([x, y, z]) }); } });
    r.loadTicks(0, 0, saved);
    expect(r.ticksOf(0, 0), 'saved again before the first setDisc').toEqual(saved);
    r.setDisc(1, 1, 4);
    expect(r.ticksOf(0, 0), 'and after it, from tick 25').toEqual(saved);
    runToRest(r);
    expect(seen).toEqual([{ tick: 30, key: keyOf(p) }]);
  });

  test('a tick that parks drops its turn: its record has bit 31 clear', () => {
    const p = lava(1)[0]!;
    const plain = [{ packedPos: idxOf(p), dueOffset: 30 }];
    // Parked by a `setDisc`, asked for outside the disc, and loaded and parked by the first `setDisc`.
    const { sim } = lavaSim();
    sim.schedule(...p, undefined, 'lava');
    expect(sim.ticksOf(0, 0).map(hasTurn)).toEqual([true]);
    sim.setDisc(40, 40, 2);
    expect(sim.ticksOf(0, 0)).toEqual(plain);
    sim.setDisc(1, 1, 4);
    expect(sim.ticksOf(0, 0), 'back inside').toEqual(plain);
    const { sim: far } = lavaSim();
    far.setDisc(40, 40, 2);
    far.schedule(...p, undefined, 'lava');
    expect(far.ticksOf(0, 0)).toEqual(plain);
    const loaded = simOf(lavaLayer(), []);
    loaded.loadTicks(0, 0, [{ packedPos: idxOf(p) + TICK_LAVA_TURN, dueOffset: 30 }]);
    loaded.setDisc(40, 40, 2);
    expect(loaded.ticksOf(0, 0)).toEqual(plain);
  });

  test('an \'any\' request on a loaded lava tick that waits for the first `setDisc` takes its turn, a \'lava\' one leaves it', () => {
    const p = lava(1)[0]!;
    const load = (delay: number | undefined, turn: 'any' | 'lava'): FluidTick[] => {
      const r = simOf(lavaLayer(), []);
      r.loadTicks(0, 0, [{ packedPos: idxOf(p) + TICK_LAVA_TURN, dueOffset: 30 }]);
      r.schedule(...p, delay, turn);
      return r.ticksOf(0, 0);
    };
    expect(load(40, 'any')).toEqual([{ packedPos: idxOf(p), dueOffset: 30 }]);
    expect(load(undefined, 'any')).toEqual([{ packedPos: idxOf(p), dueOffset: 5 }]);
    expect(load(undefined, 'lava')).toEqual([{ packedPos: idxOf(p) + TICK_LAVA_TURN, dueOffset: 30 }]);
  });

  test('a lava tick loaded into a running sim after its step waits for the next one', () => {
    const p = lava(1)[0]!;
    const { sim, seen } = lavaSim();
    for (let t = 0; t < 47; t++) sim.tick();
    sim.loadTicks(0, 0, [{ packedPos: idxOf(p) + TICK_LAVA_TURN, dueOffset: 2 }]);
    runToRest(sim);
    expect(seen).toEqual([{ tick: 60, key: keyOf(p) }]);
  });

  test('loaded after its step onto a voxel that waits for a later one, with no room in lava\'s next: it keeps the step it asked for', () => {
    // The cap 4, so 20 places a step, all of tick 60's taken; the voxel waits for tick 120.
    const p = lava(1)[0]!;
    const { sim } = lavaSim({ maxUpdates: 4 });
    for (let t = 0; t < 47; t++) sim.tick();
    for (const [x, y, z] of lava(21).slice(1)) sim.schedule(x, y, z, undefined, 'lava');
    sim.schedule(...p, 73, 'lava');
    // Saved for tick 32, step 6, two steps after the one it asked for.
    sim.loadTicks(0, 0, [{ packedPos: idxOf(p) + (2 << TICK_AGE_SHIFT) + TICK_LAVA_TURN, dueOffset: 2 }]);
    const t = sim.ticksOf(0, 0).find((e) => (e.packedPos & TICK_INDEX_MASK) === idxOf(p))!;
    // Now tick 90, step 18: 14 after step 4.
    expect([t.dueOffset, tickAge(t.packedPos), hasTurn(t)]).toEqual([60, 14, true]);
  });

  test('put off past a full lava step, then woken by water while the next water step is full: it asks for the step water asked for', () => {
    // The cap 4, so 20 places a step: the 21st of lava waits for step 12, having asked for step 6.
    const { sim } = lavaSim({ maxUpdates: 4 });
    const p = lava(21)[20]!;
    const saved = (): FluidTick => sim.ticksOf(p[0] >> 4, 0).find((e) => (e.packedPos & TICK_INDEX_MASK) === idxOf(p))!;
    for (const q of lava(21)) sim.schedule(...q, undefined, 'lava');
    expect([saved().dueOffset, tickAge(saved().packedPos), hasTurn(saved())]).toEqual([60, 6, true]);
    // Step 1 is full of stone, so the wake-up for it finds room in step 2: one step after the one asked for, not four before.
    for (const q of stone(20)) sim.schedule(...q);
    sim.schedule(...p);
    expect(saved()).toEqual({ packedPos: idxOf(p) + (1 << TICK_AGE_SHIFT), dueOffset: 10 });
    expect(decodeColumnDiff(encodeColumnSections(null, [1, 2], sim.ticksOf(p[0] >> 4, 0)), 65536).ticks).toEqual(sim.ticksOf(p[0] >> 4, 0));
  });

  test('lava\'s room: a request past the first full steps does not hide a nearer one\'s, nor does room given back stay hidden', () => {
    // The cap 4: 20 places a step.
    const all = lava(63);
    const due = (sim: FluidSim, p: Pos): number => {
      const t = sim.ticksOf(p[0] >> 4, p[2] >> 4).find((e) => (e.packedPos & TICK_INDEX_MASK) === idxOf(p))!;
      return t.dueOffset;
    };
    const { sim } = lavaSim({ maxUpdates: 4 });
    // One asked with a delay in no step of lava's: placed at tick 120, the steps before it empty.
    sim.schedule(...all[0]!, 100, 'lava');
    for (const p of all.slice(1, 42)) sim.schedule(...p, undefined, 'lava');
    expect(all.slice(0, 42).map((p) => due(sim, p))).toEqual([120, ...Array<number>(20).fill(30), ...Array<number>(20).fill(60), 90]);
    // Asked for with any turn, one of tick 30's leaves its place.
    sim.schedule(...all[1]!);
    sim.schedule(...all[42]!, undefined, 'lava');
    sim.schedule(...all[43]!, undefined, 'lava');
    expect([1, 42, 43].map((i) => due(sim, all[i]!))).toEqual([5, 30, 90]);
  });

  test('a full step of lava\'s keeps as many places as its share: one that water takes over is free again', () => {
    // The cap 4: 20 places a step, 5 of them kept, one for each tick.
    const { sim, seen } = lavaSim({ maxUpdates: 4 });
    // In column (2, 0), after the water in the order of places.
    const all = lava(39).slice(32);
    const dueOf = (p: Pos): number => sim.ticksOf(2, 0).find((e) => (e.packedPos & TICK_INDEX_MASK) === idxOf(p))!.dueOffset;
    for (const p of stone(20)) sim.schedule(...p, 30);
    for (const p of all.slice(0, 6)) sim.schedule(...p, undefined, 'lava');
    expect(all.slice(0, 6).map(dueOf)).toEqual([30, 30, 30, 30, 30, 60]);
    sim.schedule(...all[0]!, 30);
    sim.schedule(...all[6]!, undefined, 'lava');
    expect(dueOf(all[6]!)).toBe(30);
    while (sim.simTick < 34) sim.tick();
    expect(perTick(seen)).toEqual([[30, 4], [31, 4], [32, 4], [33, 4], [34, 4]]);
    expect(seen.filter((e, i) => i % 4 === 0).map((e) => e.key), 'each tick\'s first').toEqual([1, 2, 3, 4, 6].map((i) => keyOf(all[i]!)));
  });

  test('held with the store full at the last tick of lava\'s step, lava waits for the next one, before what the cap left', () => {
    // The cap 4, so 20 places a step: of 30 due at tick 34, 4 are held and 26 left.
    const all = lava(30);
    const { sim, seen } = lavaSim({ maxUpdates: 4 });
    for (const [x, y, z] of all) sim.schedule(x, y, z, 34, 'lava');
    for (let t = 0; t < 33; t++) sim.tick();
    const r = sim.tick(false);
    expect([r.updates, r.storeFullDefers, r.deferred]).toEqual([0, 4, 26]);
    const saved = [0, 1, 2].flatMap((cx) => sim.ticksOf(cx, 0));
    expect(saved).toHaveLength(30);
    // Each keeps the step it asked for, 6: steps 12 and 18 are 6 and 12 later.
    expect(saved.every((t) => hasTurn(t) && tickAge(t.packedPos) === (t.dueOffset === 30 ? 6 : 12))).toBe(true);
    for (let t = 34; t < 100; t++) sim.tick();
    expect(perTick(seen)).toEqual([[60, 4], [61, 4], [62, 4], [63, 4], [64, 4], [90, 4], [91, 4], [92, 2]]);
    expect(new Set(seen.slice(0, 4).map((e) => e.key)), 'the held ones').toEqual(new Set(all.slice(0, 4).map(keyOf)));
  });

  /** Lava's first evaluation after an over-full step, with a save and a reload at tick `save` (−1: none). */
  const seenWith = (save: number): [number, string][] => {
    const seen: [number, string][] = [];
    const again: Pos[] = [];
    let base = 0;
    const engine = (): FluidSim => simOf(lavaLayer(), [], {
      onEvaluate: (tick, x, y, z) => {
        seen.push([base + tick, keyOf([x, y, z])]);
        if (y !== 1) again.push([x, y, z]);
      },
    });
    let sim = engine();
    sim.setDisc(1, 1, 4);
    for (const [x, y, z] of lava(1500)) sim.schedule(x, y, z, 60, 'lava');
    for (const [x, y, z] of stone(1000)) sim.schedule(x, y, z);
    while (base + sim.simTick < 130) {
      sim.tick();
      for (const [x, y, z] of again.splice(0)) sim.schedule(x, y, z);
      if (base + sim.simTick !== save || base > 0) continue;
      sim.closeStep();
      const columns = Array.from(sim.columnsWithTicks(), (key): [number, number, readonly FluidTick[]] => {
        const [cx, cz] = [colKeyCx(key), colKeyCz(key)];
        return [cx, cz, decodeColumnDiff(encodeColumnSections(null, [1, 2], sim.ticksOf(cx, cz)), 65536).ticks];
      });
      base = save - (save % 30);
      sim = engine();
      for (const [cx, cz, ticks] of columns) sim.loadTicks(cx, cz, ticks);
      sim.setDisc(1, 1, 4);
      while (base + sim.simTick < save) sim.tick();
    }
    return seen;
  };

  test.each([45, 62])('a save at tick %i: left-over lava waits for lava\'s step as without a reload', (save) => {
    const whole = seenWith(-1);
    expect(seenWith(save)).toEqual(whole);
    const L = whole.filter(([, key]) => isLavaKey(key));
    expect(L).toHaveLength(1500);
    expect(L.every(([tick]) => isLavaTick(tick))).toBe(true);
    expect(L.filter(([tick]) => tick >= 90).length, 'left over by the full step').toBeGreaterThan(0);
  });

  test('40,000 lava ticks and 40,000 timers in one column: every tick kept, though every timer sorts before it (SP7e spec §7.4, §9.7)', () => {
    const N = 40_000;
    const ticks: FluidTick[] = [];
    for (let i = 0; i < N; i++) ticks.push({ packedPos: i + TICK_LAVA_TURN, dueOffset: 30 }, { packedPos: i | TICK_TIMER, dueOffset: 600 });
    const sim = simOf(cellsWorld([A]), [], { drying: { restTicks: 600, stepTicks: 200 } });
    sim.setDisc(0, 0, 2);
    sim.loadTicks(0, 0, ticks);
    const saved = sim.ticksOf(0, 0);
    expect(saved).toHaveLength(65_535);
    const kept = saved.filter(hasTurn);
    expect(kept).toHaveLength(N);
    expect(kept.every((t, i) => (t.packedPos & TICK_INDEX_MASK) === i)).toBe(true);
    expect(sim.trailerOver(0, 0)).toBe(0);
  });

  test('a flood of water beside a flood of lava, at the cap the game has: every column\'s ticks can be saved at every tick', () => {
    // 2,048 of lava, and 1,024 of water beside it 13 ticks later, on a plain.
    const w = createSimWorld({ x0: -64, y0: -4, z0: -64, w: 128, h: 24, d: 128 }, (y) => (y <= 0 ? STONE : AIR));
    w.generate();
    const sim = simOf(w, []);
    sim.setDisc(0, 0, 4);
    const paste = ([x0, y0, z0]: Pos, [sx, sy, sz]: Pos, value: number): void => {
      const n = sx * sy * sz;
      const b = { n, x: new Int32Array(n), y: new Int32Array(n), z: new Int32Array(n), before: new Uint32Array(n).fill(AIR << 8) };
      for (let i = 0; i < n; i++) {
        const [x, y, z] = [x0 + (i % sx), y0 + Math.floor(i / (sx * sz)), z0 + (Math.floor(i / sx) % sz)];
        b.x[i] = x;
        b.y[i] = y;
        b.z[i] = z;
        w.write(x, y, z, value);
      }
      sim.editedBatch(b);
    };
    paste([-32, 1, -10], [32, 2, 32], (AIR << 8) | packFluid(FLUID_LAVA, 0, false, false, true));
    for (let t = 0; t < 13; t++) sim.tick();
    paste([0, 1, -8], [16, 4, 16], (AIR << 8) | packFluid(FLUID_WATER, 0, false, false, true));
    const wrong: string[] = [];
    let aged = 0;
    while (sim.simTick < 100) {
      sim.tick();
      for (const key of sim.columnsWithTicks()) {
        const ticks = sim.ticksOf(colKeyCx(key), colKeyCz(key));
        aged += ticks.filter((t) => tickAge(t.packedPos) > 0).length;
        try {
          encodeColumnSections(null, [1, 2], ticks);
        } catch (e) {
          wrong.push(`tick ${sim.simTick}: ${String(e)}`);
        }
      }
    }
    expect(wrong).toEqual([]);
    expect(aged, 'some waited').toBeGreaterThan(0);
  });
});

/** One commit of `stagingWorld`: its tick, and the voxels it wrote with their values. */
interface Commit { readonly tick: number; readonly wrote: ReadonlyMap<string, number> }

/**
 * `w` as the store-backed world serves the engine: the writes staged until `endTick`, and the start reads
 * (`startValue`, `startLayer`) answered from what is committed. `tick` tells the time; commit number `refused` (from 0,
 * of those with writes) is refused, its writes dropped.
 */
function stagingWorld(w: SimWorld, commits: Commit[], tick: () => number, refused = -1): StepWorld {
  const base = engineWorld(w);
  const staged = new Map<string, number>();
  const layer = (read: StepWorld['value']) => (cx: number, cz: number, y: number, out: Int32Array, at: number): void => {
    for (let i = 0; i < 256; i++) out[at + i] = read(16 * cx + (i & 15), y, 16 * cz + (i >> 4));
  };
  let n = 0;
  return {
    ...base,
    value: (x, y, z) => staged.get(`${x},${y},${z}`) ?? base.value(x, y, z),
    write: (x, y, z, value) => { staged.set(`${x},${y},${z}`, value); },
    startValue: base.value,
    startLayer: layer(base.value),
    generatedLayer: layer(base.generated),
    endTick: () => {
      if (staged.size === 0) return true;
      const refuse = n++ === refused;
      if (!refuse) {
        for (const [key, value] of staged) base.write(...(key.split(',').map(Number) as [number, number, number]), value);
        commits.push({ tick: tick(), wrote: new Map(staged) });
      }
      staged.clear();
      return !refuse;
    },
  };
}

const smallLava = (n: number): number => (AIR << 8) | packFluid(FLUID_LAVA, 8 - n, false, false, true);
const smallWater = (n: number): number => (AIR << 8) | packFluid(FLUID_WATER, 8 - n, false, false, true);

/** A plain of stone up to y 0, 128 × 128, with `sources` of endless lava standing on it and nothing flowing yet. */
function plain(sources: readonly Pos[] = []): SimWorld {
  const w = createSimWorld({ x0: -64, y0: -4, z0: -64, w: 128, h: 12, d: 128 }, (y) => (y <= 0 ? STONE : AIR));
  for (const p of sources) w.setFluid(...p, LAVA_SOURCE);
  w.generate();
  w.clearFlows();
  return w;
}

/** Fills the box from (x0, y0, z0), `sx` × `sy` × `sz`, with `value`, one batch of edits. */
function fill(w: SimWorld, sim: FluidSim, [x0, y0, z0]: Pos, [sx, sy, sz]: Pos, value: number): void {
  const n = sx * sy * sz;
  const b = { n, x: new Int32Array(n), y: new Int32Array(n), z: new Int32Array(n), before: new Uint32Array(n) };
  for (let i = 0; i < n; i++) {
    const [x, y, z] = [x0 + (i % sx), y0 + Math.floor(i / (sx * sz)), z0 + (Math.floor(i / sx) % sz)];
    b.x[i] = x;
    b.y[i] = y;
    b.z[i] = z;
    b.before[i] = w.value(x, y, z);
    w.write(x, y, z, value);
  }
  sim.editedBatch(b);
}

/** The eighths of small fluid of `type` on `w`. */
function eighths(w: SimWorld, type: number): number {
  const { x0, y0, z0, w: sx, h, d } = w.box;
  let sum = 0;
  for (let y = y0; y < y0 + h; y++) for (let z = z0; z < z0 + d; z++) for (let x = x0; x < x0 + sx; x++) {
    const f = w.value(x, y, z) & 0xFF;
    if (fluidType(f) === type && (f & 128) !== 0) sum += volumeOf(f);
  }
  return sum;
}

describe('lava\'s step, spread over its 5 ticks (SP7e spec §9.6)', () => {
  test('a lava step committed over its 5 ticks ends as one committed at once', () => {
    // A front of more than 1,500 voxels: 64 endless sources run out over a plain, 3 blocks each way; beside them a slab
    // of small lava spreads, and one of small water drains into a hole. The ground round 16 of the sources is due whole at
    // tick 30, so that what a tick evaluates lies beside what an earlier one of the step wrote.
    const sources = Array.from({ length: 64 }, (_, i): Pos => [-60 + 7 * (i % 8), 1, -60 + 7 * (i >> 3)]);
    const run = (spreadLava: boolean): { w: SimWorld; sim: FluidSim; commits: Commit[] } => {
      const w = plain(sources);
      w.setBlock(40, 0, 40, AIR).setBlock(40, -1, 40, AIR);
      const commits: Commit[] = [];
      const sim: FluidSim = simOf(w, [], { spreadLava, world: stagingWorld(w, commits, () => sim.simTick) });
      sim.setDisc(0, 0, 4);
      for (const p of sources) sim.schedule(...p);
      for (let z = -64; z < -48; z++) for (let x = -64; x < -4; x++) sim.schedule(x, 1, z, 30, 'lava');
      fill(w, sim, [20, 1, -40], [16, 2, 24], smallLava(8));
      fill(w, sim, [34, 1, 34], [14, 1, 14], smallWater(6));
      return { w, sim, commits };
    };
    const spread = run(true);
    const whole = run(false);
    const lava = new Set<string>();
    let several = 0;
    for (let t = 1; t < 330; t++) {
      spread.sim.tick();
      whole.sim.tick();
      if (t % 5 !== 4) continue;
      const [a, b] = [spread, whole].map(({ w, commits }) => {
        const keys = new Set(commits.flatMap(({ wrote }) => [...wrote.keys()]));
        if (w === spread.w && isLavaTick(t) && commits.length > 1) several++;
        if (w === whole.w) expect(commits.length, `tick ${t}: at once`).toBeLessThanOrEqual(1);
        commits.length = 0;
        return new Map([...keys].sort().map((key) => [key, w.value(...(key.split(',').map(Number) as [number, number, number]))]));
      }) as [Map<string, number>, Map<string, number>];
      expect(a, `the step that ends at tick ${t}`).toEqual(b);
      for (const [key, value] of a) if (fluidType(value & 0xFF) === FLUID_LAVA) lava.add(key);
      expect([spread.sim.stepOpen, spread.sim.pendingCount(), spread.sim.absorbedLava], `tick ${t}`)
        .toEqual([false, whole.sim.pendingCount(), whole.sim.absorbedLava]);
    }
    expect(lava.size, 'the front').toBeGreaterThan(1500);
    expect(several, 'lava\'s steps with more than one commit').toBeGreaterThanOrEqual(5);
  }, 30_000);

  test('the start view answers the step\'s start after its commits, voxel by voxel and by layers', () => {
    const w = plain([[0, 1, 0]]);
    const commits: Commit[] = [];
    let view: DrainView | null = null;
    const maps = createDrainMaps();
    const begin = maps.beginTick.bind(maps);
    maps.beginTick = (v, keep) => {
      view = v;
      begin(v, keep);
    };
    const sim: FluidSim = simOf(w, [], { drain: maps, world: stagingWorld(w, commits, () => sim.simTick) });
    sim.setDisc(0, 0, 4);
    fill(w, sim, [-8, 1, -8], [16, 2, 16], smallLava(8));
    while (sim.simTick < 29) sim.tick();
    /** Layers 1 and 2 of the four columns round the origin. */
    const layers = (read: (cx: number, cz: number, y: number) => number[]): number[][] =>
      [1, 2].flatMap((y) => [[-1, -1], [0, -1], [-1, 0], [0, 0]].map(([cx, cz]) => read(cx!, cz!, y)));
    const voxelwise = (value: (x: number, y: number, z: number) => number) => layers((cx, cz, y) =>
      Array.from({ length: 256 }, (_, i) => value(16 * cx + (i & 15), y, 16 * cz + (i >> 4))));
    const start = voxelwise((x, y, z) => w.value(x, y, z));
    for (let t = 30; t < 34; t++) {
      sim.tick();
      expect([sim.stepOpen, commits.length], `tick ${t}`).toEqual([true, t - 29]);
      expect(voxelwise((x, y, z) => w.value(x, y, z)), `tick ${t}: the world has moved on`).not.toEqual(start);
      expect(voxelwise((x, y, z) => view!.startValue(x, y, z)), `tick ${t}: startValue`).toEqual(start);
      expect(layers((cx, cz, y) => {
        const values = new Int32Array(256);
        view!.readLayer!(cx, cz, y, values, new Int32Array(256), 0);
        return [...values];
      }), `tick ${t}: readLayer`).toEqual(start);
    }
  });

  test('a tick of lava\'s step takes a fifth of what is due, not under 32, while some of it waited for that step; any other takes the cap', () => {
    const counts = (cells: readonly Pos[], at: number): [number, number][] => {
      const { sim, seen } = lavaSim();
      for (const p of cells) sim.schedule(...p, at, at === 30 && p[1] === 1 ? 'lava' : 'any');
      const waits: number[] = [];
      for (let t = 0; t < at + 5; t++) waits.push(sim.tick().deferred);
      expect(Math.max(...waits), 'nothing waits for the cap').toBe(0);
      return perTick(seen);
    };
    expect(counts(lava(32), 30)).toEqual([[30, 32]]);
    expect(counts(lava(100), 30)).toEqual([[30, 32], [31, 32], [32, 32], [33, 4]]);
    expect(counts(lava(203), 30)).toEqual([[30, 41], [31, 41], [32, 41], [33, 40], [34, 40]]);
    expect(counts(lava(203), 35), 'water\'s step').toEqual([[35, 203]]);
    expect(counts(stone(203), 30), 'no lava in it').toEqual([[30, 203]]);
    // The lava of the second row of columns, the last by place, keeps the step spread to its end.
    expect(counts([...stone(202), [0, 1, 20]], 30)).toEqual([[30, 41], [31, 41], [32, 41], [33, 40], [34, 40]]);
  });

  test('a commit refused within lava\'s step drops that tick\'s writes alone: the step ends there, and no eighth is lost', () => {
    // Small lava over a plain and over a row of endless sources, which take in what falls on them, one a row of z.
    const w = plain(Array.from({ length: 16 }, (_, i): Pos => [1, 1, i - 8]));
    const commits: Commit[] = [];
    // The third commit: tick 32.
    const sim: FluidSim = simOf(w, [], { world: stagingWorld(w, commits, () => sim.simTick, 2) });
    sim.setDisc(0, 0, 4);
    fill(w, sim, [1, 2, -8], [16, 2, 16], smallLava(8));
    while (sim.simTick < 31) sim.tick();
    expect([commits.map((c) => c.tick), sim.absorbedLava > 0]).toEqual([[30, 31], true]);
    const r = sim.tick();
    expect([r.updates > 0, r.changed, r.staged, r.storeFullDefers > 0, sim.stepOpen]).toEqual([true, 0, 0, true, false]);
    expect(eighths(w, FLUID_LAVA) + sim.absorbedLava).toBe(8 * 512);
    while (sim.simTick < 200) {
      sim.tick();
      if (!sim.stepOpen) expect(eighths(w, FLUID_LAVA) + sim.absorbedLava, `tick ${sim.simTick}`).toBe(8 * 512);
    }
  });

  test('films that dry in lava\'s step keep the timer of their next eighth through its later commits', () => {
    // 100 films of 2/8 in cells of their own, whose first eighth goes at tick 600, one of lava's; over each a cell of small
    // lava due then, marked falling, which its evaluation writes once, landed.
    const cells = Array.from({ length: 100 }, (_, i): Pos => [4 * (i % 10), 2, 4 * Math.floor(i / 10)]);
    const over = cells.map(([x, y, z]): Pos => [x, y + 3, z]);
    const w = createSimWorld({ x0: 0, y0: 0, z0: 0, w: 48, h: 8, d: 48 }, () => STONE);
    for (const p of [...cells, ...over]) w.setBlock(...p, AIR);
    for (const p of cells) w.write(...p, smallWater(2));
    for (const p of over) w.write(...p, (AIR << 8) | packFluid(FLUID_LAVA, 7, true, false, true));
    const commits: Commit[] = [];
    const sim: FluidSim = simOf(w, [], { drying: { restTicks: 595, stepTicks: 200 }, world: stagingWorld(w, commits, () => sim.simTick) });
    sim.setDisc(1, 1, 4);
    for (const p of cells) sim.schedule(...p);
    for (const p of over) sim.schedule(...p, 600, 'lava');
    while (sim.simTick < 604) sim.tick();
    expect(commits.map((c) => [c.tick, c.wrote.size])).toEqual([600, 601, 602, 603, 604].map((tick) => [tick, 40]));
    expect([sim.evaporated, sim.timerCount()]).toEqual([100, 100]);
    while (sim.simTick < 820) sim.tick();
    expect([sim.evaporated, sim.timerCount(), eighths(w, FLUID_WATER)]).toEqual([200, 0, 0]);
  });
});
