import { describe, expect, test } from 'vitest';
import { MIN_Y } from '../../src/core/constants';
import { TICK_AGE_SHIFT, TICK_TIMER } from '../../src/persist/diffCodec';
import { createDrainMaps } from '../../src/sim/drainMap';
import { createFluidSim, type FluidSim, type FluidSimOptions, type TickLog } from '../../src/sim/fluidSim';
import { FLUID_WATER, packFluid } from '../../src/world/blocks/fluid';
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
