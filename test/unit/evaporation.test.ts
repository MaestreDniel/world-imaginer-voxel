import { describe, expect, test } from 'vitest';
import { MIN_Y } from '../../src/core/constants';
import { colKey, colKeyCx, colKeyCz } from '../../src/core/coords';
import { decodeColumnDiff, encodeColumnSections, TICK_TIMER } from '../../src/persist/diffCodec';
import { createDrainMaps } from '../../src/sim/drainMap';
import { createFluidSim, createSimLoop, dries, type FluidSim, type FluidSimOptions, type StepWorld } from '../../src/sim/fluidSim';
import { CLOCK_BASE_TICKS, EVAPORATE_MAX_EIGHTHS, EVAPORATE_REST_TICKS, EVAPORATE_STEP_TICKS } from '../../src/sim/simLimits';
import { FLUID_LAVA, FLUID_WATER, packFluid, volumeOf } from '../../src/world/blocks/fluid';
import { AIR, STONE } from '../../src/world/blocks/index';
import { createFakeClock } from '../harness/fakeClock';
import { engineWorld } from '../harness/simScenarios';
import { createSimWorld, type SimWorld } from '../harness/simWorld';

const Y = 2;
const small = (n: number): number => (AIR << 8) | packFluid(FLUID_WATER, 8 - n, false, false, true);
/** Rock, x and z 0 … 15, y 0 … 7, with the cells of `cells` open at y 2 and y 3. */
function holes(cells: ReadonlyArray<readonly [number, number]>): SimWorld {
  const w = createSimWorld({ x0: 0, y0: 0, z0: 0, w: 16, h: 8, d: 16 }, () => STONE);
  for (const [x, z] of cells) for (const y of [Y, Y + 1]) w.setBlock(x, y, z, AIR);
  w.generate();
  return w;
}
function simOver(w: SimWorld, o: Partial<FluidSimOptions> = {}): FluidSim {
  return createFluidSim({
    world: engineWorld(w), classOf: w.classOf, lacked: () => NaN, decorated: () => true, drain: createDrainMaps(),
    openWater: (x, y, z) => w.openWater(x, y, z), ...o,
  });
}
const vol = (w: SimWorld, x: number, z: number): number => volumeOf(w.value(x, Y, z) & 0xFF);
/** Ticks until no tick and no timer is left, at most to tick `until`. */
function runDry(sim: FluidSim, until: number): void {
  while ((sim.pendingCount() > 0 || sim.nextTimer() !== -1) && sim.simTick < until) sim.tick();
}

/** `w`'s world staging each step's writes until its commit, which `refuseNext()` makes the next one with writes refuse. */
function refusingWorld(w: SimWorld): { readonly world: StepWorld; refuseNext(): void } {
  let refuse = false;
  const staged = new Map<string, readonly [number, number, number, number]>();
  const base = engineWorld(w);
  return {
    world: {
      ...base,
      value: (x, y, z) => staged.get(`${x},${y},${z}`)?.[3] ?? base.value(x, y, z),
      write: (x, y, z, v) => { staged.set(`${x},${y},${z}`, [x, y, z, v]); },
      endTick: () => {
        const all = [...staged.values()];
        staged.clear();
        if (refuse && all.length > 0) { refuse = false; return false; }
        for (const [x, y, z, v] of all) base.write(x, y, z, v);
        return true;
      },
    },
    refuseNext: () => { refuse = true; },
  };
}

describe('resting thin water dries (SP7e spec §7)', () => {
  test('the constants: 2 eighths, 600 ticks, 200 ticks', () => {
    expect([EVAPORATE_MAX_EIGHTHS, EVAPORATE_REST_TICKS, EVAPORATE_STEP_TICKS]).toEqual([2, 600, 200]);
  });

  test('one bucket over 3 walled cells rests at 3, 3, 2 and dries whole', () => {
    const w = holes([[5, 5], [6, 5], [7, 5]]);
    w.write(5, Y, 5, small(8));
    const sim = simOver(w);
    sim.schedule(5, Y, 5);
    while (sim.pendingCount() > 0) sim.tick();
    expect([5, 6, 7].map((x) => vol(w, x, 5)).sort()).toEqual([2, 3, 3]);
    expect([sim.timerCount(), sim.evaporated, sim.nextDue()]).toEqual([1, 0, -1]);
    const rest = sim.simTick;
    runDry(sim, rest + 8 * 620);
    expect([w.finiteEighths(), sim.evaporated, sim.timerCount(), sim.nextTimer()]).toEqual([0, 8, 0, -1]);
  });

  test('a film written and evaluated in one step keeps a timer: an edit schedules the neighbours it flows into', () => {
    const w = holes([[5, 5], [6, 5], [7, 5]]);
    const pour = (n: number): void => {
      const before = w.value(6, Y, 5);
      w.write(6, Y, 5, small(volumeOf(before & 0xFF) + n));
      sim.edited(6, Y, 5, before);
      while (sim.pendingCount() > 0) sim.tick();
    };
    const thinCells = (): number => [5, 6, 7].filter((x) => vol(w, x, 5) > 0 && vol(w, x, 5) <= EVAPORATE_MAX_EIGHTHS).length;
    const sim = simOver(w);
    pour(3);
    expect([5, 6, 7].map((x) => vol(w, x, 5))).toEqual([1, 1, 1]);
    expect(sim.timerCount(), 'one each').toBe(3);
    // Timers running: the ones written wait 600 ticks again, none is lost.
    for (let t = 0; t < 100; t++) sim.tick();
    pour(2);
    expect(w.finiteEighths()).toBe(5);
    expect(thinCells()).toBeGreaterThan(0);
    expect(sim.timerCount(), 'one for each thin cell').toBe(thinCells());
    runDry(sim, sim.simTick + 5 * 620);
    expect([w.finiteEighths(), sim.evaporated, sim.timerCount()]).toEqual([0, 5, 0]);
  });

  test.each([0, 1, 2, 3])('the ticks of a lone 2/8 film with (x + z) & 3 = %i', (s) => {
    const x = 4 + s;
    const w = holes([[x, 4]]);
    w.write(x, Y, 4, small(2));
    const sim = simOver(w);
    sim.schedule(x, Y, 4, 5);
    const seen: Array<[number, number]> = [];
    let last = 2;
    for (let t = 1; t <= 900; t++) {
      sim.tick();
      if (vol(w, x, 4) !== last) seen.push([t, (last = vol(w, x, 4))]);
    }
    // Evaluated at tick 5: 605 + 5s; then 200 more and the spread again.
    expect(seen).toEqual([[605 + 5 * s, 1], [805 + 10 * s, 0]]);
  });

  test('an evaluation that changes nothing keeps the timer; a write cancels it', () => {
    const w = holes([[4, 4]]);
    w.write(4, Y, 4, small(1));
    const sim = simOver(w);
    sim.schedule(4, Y, 4, 5);
    for (let t = 0; t < 300; t++) sim.tick();
    expect(sim.nextTimer()).toBe(605);
    sim.schedule(4, Y, 4, 5);
    for (let t = 0; t < 10; t++) sim.tick();
    expect(sim.nextTimer(), 'evaluated again at 305').toBe(605);
    const before = w.value(4, Y, 4);
    w.write(4, Y, 4, small(2));
    sim.edited(4, Y, 4, before);
    expect(sim.timerCount(), 'the edit cancels').toBe(0);
    for (let t = 0; t < 10; t++) sim.tick();
    expect(sim.nextTimer(), 'evaluated at 315').toBe(915);
  });

  test('what never dries: lava, permanent water, generated thin water, 3/8, falling water', () => {
    const dry = AIR << 8;
    const byte = (type: number, level: number, falling: boolean, finite: boolean): number => (AIR << 8) | packFluid(type, level, falling, false, finite);
    expect(dries(small(1), dry)).toBe(true);
    expect(dries(small(2), dry)).toBe(true);
    expect(dries(small(3), dry)).toBe(false);
    expect(dries(byte(FLUID_LAVA, 7, false, false), dry)).toBe(false);
    expect(dries(byte(FLUID_WATER, 7, false, false), dry), 'permanent: no bit 7').toBe(false);
    expect(dries(small(1), byte(FLUID_WATER, 7, false, false)), 'the generated byte, bit 7 aside').toBe(false);
    expect(dries(byte(FLUID_WATER, 7, true, true), dry), 'falling').toBe(false);
    expect([dries(-1, dry), dries(small(1), -1)]).toEqual([false, false]);
  });

  test('`drying: null` starts no timer; `dropAllTicks` drops them', () => {
    for (const drying of [null, undefined]) {
      const w = holes([[4, 4]]);
      w.write(4, Y, 4, small(1));
      const sim = simOver(w, drying === null ? { drying } : {});
      sim.schedule(4, Y, 4, 5);
      for (let t = 0; t < 10; t++) sim.tick();
      expect(sim.timerCount()).toBe(drying === null ? 0 : 1);
      sim.dropAllTicks();
      expect([sim.timerCount(), sim.nextTimer()]).toEqual([0, -1]);
    }
  });

  test('a refused commit gives `evaporated` back and does not start the 600 again', () => {
    const w = holes([[4, 4]]);
    w.write(4, Y, 4, small(1));
    const { world, refuseNext } = refusingWorld(w);
    const sim = simOver(w, { world });
    sim.schedule(4, Y, 4, 5);
    for (let t = 0; t < 604; t++) sim.tick();
    refuseNext();
    sim.tick();
    expect([vol(w, 4, 4), sim.evaporated, sim.timerCount()], 'tick 605 refused').toEqual([1, 0, 1]);
    sim.tick();
    expect([vol(w, 4, 4), sim.evaporated, sim.timerCount()], 'taken at 606').toEqual([0, 1, 0]);
  });

  test('a timer outside the disc stands still and goes on when its column is back', () => {
    const w = holes([[4, 4]]);
    w.write(4, Y, 4, small(1));
    const sim = simOver(w);
    sim.setDisc(0, 0, 4);
    sim.schedule(4, Y, 4, 5);
    for (let t = 0; t < 105; t++) sim.tick();
    sim.setDisc(40, 0, 4);
    expect([sim.timerCount(), sim.nextTimer()]).toEqual([1, -1]);
    for (let t = 0; t < 1000; t++) sim.tick();
    expect(vol(w, 4, 4)).toBe(1);
    sim.setDisc(0, 0, 4);
    expect(sim.nextTimer(), '500 ticks were left').toBe(1105 + 500);
  });

  test('a disc that moves marks the columns whose timers stop or go on for `markDirty`', () => {
    const w = holes([[4, 4]]);
    w.write(4, Y, 4, small(1));
    const marked: number[] = [];
    const sim = simOver(w, { markDirty: (keys) => { marked.push(...keys); } });
    sim.setDisc(0, 0, 4);
    sim.schedule(4, Y, 4, 5);
    for (let t = 0; t < 105; t++) sim.tick();
    marked.length = 0;
    sim.setDisc(1, 0, 4);
    expect(marked, 'still inside: nothing moved').toEqual([]);
    sim.setDisc(40, 0, 4);
    expect(marked, 'left it').toEqual([colKey(0, 0)]);
    marked.length = 0;
    sim.setDisc(0, 0, 4);
    expect(marked, 'back in it').toEqual([colKey(0, 0)]);
  });

  test('a dried voxel refilled in the same step waits 600 again, not 200', () => {
    const w = holes([[4, 4], [5, 4]]);
    w.write(4, Y, 4, small(2));
    w.write(5, Y, 4, small(3));
    const sim = simOver(w);
    sim.schedule(4, Y, 4, 5);
    sim.schedule(5, Y, 4, 5);
    for (let t = 0; t < 604; t++) sim.tick();
    expect([vol(w, 4, 4), vol(w, 5, 4), sim.nextTimer()]).toEqual([2, 3, 605]);
    // At 605 the film loses an eighth, then its neighbour, evaluated after it, gives it one.
    sim.schedule(5, Y, 4, 1);
    sim.tick();
    expect([vol(w, 4, 4), vol(w, 5, 4), sim.evaporated, sim.timerCount()], 'no wait of 200 started').toEqual([2, 2, 1, 0]);
    for (let t = 0; t < 5; t++) sim.tick();
    expect([sim.simTick, sim.nextTimer(), sim.timerCount()], 'evaluated at 610').toEqual([610, 1210, 2]);
  });
});

describe('the loop sleeps until the next timer (SP7e spec §7.3)', () => {
  /** One film of 1/8 at (4, 2, 4), evaluated at tick 5: it dries at tick 605. */
  const film = () => {
    const w = holes([[4, 4], [9, 4]]);
    w.write(4, Y, 4, small(1));
    const log: Array<[number, number]> = [];
    const sim = simOver(w, { log: (tick, x) => { log.push([tick, x]); } });
    sim.schedule(4, Y, 4, 5);
    return { w, sim, log };
  };

  test('`skipTo` moves the clock and refuses to pass work', () => {
    const { sim } = film();
    expect(() => sim.skipTo(5), 'due at 5').toThrow(RangeError);
    sim.skipTo(4);
    expect(sim.simTick).toBe(4);
    for (let t = 0; t < 6; t++) sim.tick();
    expect(sim.nextDue()).toBe(-1);
    expect(() => sim.skipTo(605), 'the timer ends at 605').toThrow(RangeError);
    expect(() => sim.skipTo(9), 'back').toThrow(RangeError);
    sim.skipTo(604);
    sim.tick();
    expect([sim.simTick, sim.evaporated]).toEqual([605, 1]);
  });

  test('`skipTo` throws with a step open', () => {
    const w = holes([[4, 4], [9, 4]]);
    w.write(4, Y, 4, small(1));
    w.write(9, Y, 4, small(1));
    const sim = simOver(w, { maxUpdates: 1 });
    sim.schedule(4, Y, 4, 5);
    sim.schedule(9, Y, 4, 5);
    for (let t = 0; t < 5; t++) sim.tick();
    expect(sim.stepOpen, 'one of two evaluated').toBe(true);
    expect(() => sim.skipTo(6)).toThrow(/a step is open/);
    expect(sim.simTick).toBe(5);
  });

  test('`skipTo` throws after a tick threw', () => {
    const w = holes([[4, 4], [5, 4]]);
    w.write(4, Y, 4, small(8));
    const sim = simOver(w, { log: () => { throw new Error('boom'); } });
    sim.schedule(4, Y, 4, 5);
    for (let t = 0; t < 4; t++) sim.tick();
    expect(() => sim.tick()).toThrow('boom');
    expect(sim.failed).toBe(true);
    expect(() => sim.skipTo(sim.simTick + 1)).toThrow(/a tick threw before/);
  });

  test('`skipTo` is not stopped by parked entries', () => {
    const { w, sim } = film();
    w.unpublish(0, 0);
    for (let t = 0; t < 5; t++) sim.tick();
    expect([sim.parkedCount(), sim.pendingCount(), sim.nextDue()], 'looked at again each tick').toEqual([1, 0, 6]);
    sim.skipTo(500);
    expect([sim.simTick, sim.parkedCount()]).toEqual([500, 1]);
  });

  test('a lone film dries on time with no tick run while it waits', () => {
    const { w, sim } = film();
    const clock = createFakeClock();
    const ran: number[] = [];
    const loop = createSimLoop({ sim, clock, onTick: () => { ran.push(sim.simTick); }, reserve: () => true });
    loop.wake();
    clock.advance(604 * 50);
    expect(vol(w, 4, 4)).toBe(1);
    expect(ran.every((t) => t <= 10), `ran ${ran.join(' ')}`).toBe(true);
    expect(clock.pending, 'asleep, one timer').toBe(1);
    clock.advance(50);
    expect([sim.simTick, vol(w, 4, 4)]).toEqual([605, 0]);
    clock.advance(10 * 50);
    expect(clock.pending, 'nothing left: stopped').toBe(0);
  });

  test('an edit in the middle of the sleep runs on time', () => {
    const { w, sim, log } = film();
    const clock = createFakeClock();
    const loop = createSimLoop({ sim, clock, onTick: () => {}, reserve: () => true });
    loop.wake();
    clock.advance(302 * 50 + 10);
    loop.wake();
    expect(sim.simTick, 'the whole ticks that passed').toBe(302);
    const before = w.value(9, Y + 1, 4);
    w.write(9, Y + 1, 4, small(8));
    sim.edited(9, Y + 1, 4, before);
    loop.wake();
    clock.advance(3 * 50);
    expect(log.filter(([, x]) => x === 9)[0]).toEqual([305, 9]);
    clock.advance(300 * 50);
    expect(vol(w, 4, 4), 'the film still dried').toBe(0);
  });
});

describe('32,768 films and a wake 10 minutes late (Review Focus 4)', () => {
  const N = 32_768;
  const wide = () => {
    const w = createSimWorld({ x0: 0, y0: 0, z0: 0, w: 192, h: 4, d: 192 }, (y) => (y === 0 ? STONE : AIR));
    w.generate();
    for (let i = 0; i < N; i++) w.write(i % 192, 1, Math.floor(i / 192), small(1));
    const log: Array<[number, number, number]> = [];
    const sim = simOver(w, { log: (tick, x, y) => { log.push([tick, x, y]); } });
    for (let i = 0; i < N; i++) sim.schedule(i % 192, 1, Math.floor(i / 192));
    const clock = createFakeClock();
    let most = 0;
    const loop = createSimLoop({ sim, clock, onTick: (r) => { most = Math.max(most, r.updates); }, reserve: () => true });
    loop.wake();
    // To rest: every film evaluated, its timer running.
    clock.advance(200 * 50);
    expect([sim.pendingCount(), sim.timerCount()]).toEqual([0, N]);
    return { w, sim, clock, loop, log, most: () => most };
  };
  /** The clock stands still for the loop: its timer comes `ms` late. */
  const late = (clock: ReturnType<typeof createFakeClock>, ms: number): void => { clock.set(() => clock.advance(ms), 0); clock.advance(0); };

  test('at most 256 evaluations a tick, and the same end as the run on time', () => {
    const a = wide();
    a.clock.advance(3000 * 50);
    const b = wide();
    late(b.clock, 600_000);
    b.clock.advance(3000 * 50);
    for (const r of [a, b]) {
      expect(r.most()).toBeLessThanOrEqual(256);
      expect([r.w.finiteEighths(), r.sim.evaporated, r.sim.timerCount(), r.sim.pendingCount(), r.clock.pending]).toEqual([0, N, 0, 0, 0]);
    }
  }, 120_000);

  test('an edit made at the return does not run before its step', () => {
    const r = wide();
    late(r.clock, 600_000);
    const first = r.sim.nextTimer();
    r.loop.wake();
    expect(r.sim.simTick, 'stopped before the first timer').toBe(first - 1);
    const before = r.w.value(0, 2, 0);
    r.w.write(0, 2, 0, small(8));
    r.sim.edited(0, 2, 0, before);
    r.loop.wake();
    r.clock.advance(49);
    expect(r.log.some(([, x, y]) => x === 0 && y === 2)).toBe(false);
    r.clock.advance(51);
    expect(r.log.find(([, x, y]) => x === 0 && y === 2)![0]).toBe(first);
  }, 120_000);
});

describe('timers are saved (SP7e spec §7.4)', () => {
  /** The column-local voxel index, a tick's `packedPos`. */
  const at = (x: number, z: number): number => ((Y - MIN_Y) << 8) | (z << 4) | x;
  /** A save through bytes and a new engine over the same world, as the page's load: ticks first, then the disc. */
  const reload = (w: SimWorld, sim: FluidSim): FluidSim => {
    sim.closeStep();
    const cols = Array.from(sim.columnsWithTicks(), (key) => [
      colKeyCx(key), colKeyCz(key), decodeColumnDiff(encodeColumnSections(null, [0, 0], sim.ticksOf(colKeyCx(key), colKeyCz(key))), 1).ticks,
    ] as const);
    const next = simOver(w);
    for (const [cx, cz, ticks] of cols) next.loadTicks(cx, cz, ticks);
    next.setDisc(0, 0, 4);
    return next;
  };

  test('a save and a reload half-way through a film equals no reload', () => {
    const dryAt = (save: number): number => {
      const w = holes([[4, 4]]);
      w.write(4, Y, 4, small(2));
      let sim = simOver(w);
      let base = 0;
      sim.schedule(4, Y, 4, 5);
      while (base + sim.simTick < 1000) {
        if (base === 0 && sim.simTick === save) {
          sim = reload(w, sim);
          // The clock may start past the save's tick.
          base = save - (save % CLOCK_BASE_TICKS);
          while (base + sim.simTick < save) sim.tick();
        }
        sim.tick();
        if (vol(w, 4, 4) === 0) return base + sim.simTick;
      }
      return -1;
    };
    expect([dryAt(-1), dryAt(303), dryAt(700)]).toEqual([805, 805, 805]);
  });

  test('the record: bit 17, the offset from the last multiple of 30, after the ticks', () => {
    const w = holes([[4, 4], [9, 9]]);
    w.write(4, Y, 4, small(1));
    const sim = simOver(w);
    sim.schedule(4, Y, 4, 5);
    for (let t = 0; t < 303; t++) sim.tick();
    sim.schedule(9, Y, 9, 4);
    expect(sim.ticksOf(0, 0)).toEqual([{ packedPos: at(9, 9), dueOffset: 7 }, { packedPos: at(4, 4) | TICK_TIMER, dueOffset: 305 }]);
    expect([...sim.timedColumns()]).toEqual([colKey(0, 0)]);
  });

  test('a film saved without a timer has none after the load', () => {
    const w = holes([[4, 4]]);
    w.write(4, Y, 4, small(1));
    const sim = simOver(w);
    sim.loadTicks(0, 0, []);
    sim.setDisc(0, 0, 4);
    for (let t = 0; t < 700; t++) sim.tick();
    expect([sim.timerCount(), sim.evaporated]).toEqual([0, 0]);
  });

  test('an ended timer is saved with offset 0 beside its tick: after a refused commit the 600 does not start again', () => {
    const w = holes([[4, 4]]);
    w.write(4, Y, 4, small(1));
    const { world, refuseNext } = refusingWorld(w);
    const sim = simOver(w, { world });
    sim.schedule(4, Y, 4, 5);
    for (let t = 0; t < 604; t++) sim.tick();
    refuseNext();
    sim.tick();
    expect([sim.simTick, vol(w, 4, 4)], 'tick 605 refused').toEqual([605, 1]);
    const saved = sim.ticksOf(0, 0);
    expect(saved, 'due at tick 606, from 600').toContainEqual({ packedPos: at(4, 4), dueOffset: 6 });
    expect(saved.at(-1)).toEqual({ packedPos: at(4, 4) | TICK_TIMER, dueOffset: 0 });
    const next = reload(w, sim);
    expect([next.timerCount(), next.nextTimer()], 'ended: it does not run').toEqual([1, -1]);
    for (let t = 0; t < 5; t++) next.tick();
    expect([vol(w, 4, 4), next.evaporated, next.timerCount()]).toEqual([0, 1, 0]);
  });

  test('a timer that ends beside a parked tick marks its column, saved with offset 0: a reload does not wait again', () => {
    const w = holes([[4, 4]]);
    w.write(4, Y, 4, small(1));
    let marked: number[] = [];
    const sim = simOver(w, { markDirty: (keys) => { marked.push(...keys); } });
    sim.setDisc(0, 0, 4);
    sim.schedule(4, Y, 4, 5);
    for (let t = 0; t < 590; t++) sim.tick();
    // The column stays inside the disc but may not tick: the film's next tick parks at its pop.
    w.unpublish(0, 0);
    sim.schedule(4, Y, 4, 5);
    for (let t = 0; t < 14; t++) sim.tick();
    expect([sim.simTick, sim.parkedCount(), sim.nextTimer()]).toEqual([604, 1, 605]);
    marked = [];
    sim.tick();
    expect([sim.nextTimer(), sim.timerCount(), [...sim.timedColumns()]], 'ended, and no offset moves any more').toEqual([-1, 1, []]);
    expect(marked, 'marked at the tick it ended').toEqual([colKey(0, 0)]);
    expect(sim.ticksOf(0, 0)).toEqual([{ packedPos: at(4, 4), dueOffset: 0 }, { packedPos: at(4, 4) | TICK_TIMER, dueOffset: 0 }]);
    w.publish(0, 0);
    const next = reload(w, sim);
    next.tick();
    expect([vol(w, 4, 4), next.evaporated], 'its eighth goes at the first tick').toEqual([0, 1]);
  });

  test('outside the disc a timer is saved and loaded with its ticks left; a voxel that has one keeps it; a load marks nothing', () => {
    const w = holes([[4, 4]]);
    w.write(4, Y, 4, small(1));
    const sim = simOver(w);
    sim.schedule(4, Y, 4, 5);
    for (let t = 0; t < 102; t++) sim.tick();
    sim.setDisc(40, 0, 4);
    const saved = [{ packedPos: at(4, 4) | TICK_TIMER, dueOffset: 503 }];
    expect(sim.ticksOf(0, 0)).toEqual(saved);
    expect([[...sim.columnsWithTicks()], [...sim.timedColumns()]], 'it does not run').toEqual([[colKey(0, 0)], []]);
    const marked: number[] = [];
    const next = simOver(w, { markDirty: (keys) => { marked.push(...keys); } });
    next.setDisc(40, 0, 4);
    next.loadTicks(0, 0, saved);
    next.loadTicks(0, 0, [{ packedPos: at(4, 4) | TICK_TIMER, dueOffset: 9 }, { packedPos: 98_304 | TICK_TIMER, dueOffset: 9 }]);
    for (let t = 0; t < 7; t++) next.tick();
    expect(next.ticksOf(0, 0)).toEqual(saved);
    expect([next.timerCount(), next.nextTimer(), marked]).toEqual([1, -1, []]);
    next.setDisc(0, 0, 4);
    expect(next.nextTimer(), 'the first grid tick at or after 7 + 503').toBe(510);
    expect([...next.dropAllTicks()], 'a column with a timer only').toEqual([colKey(0, 0)]);
    expect(next.ticksOf(0, 0)).toEqual([]);
  });

  test('outside the disc a timer off the 5-tick grid keeps its ticks through a save and a reload', () => {
    const w = holes([[4, 4]]);
    w.write(4, Y, 4, small(1));
    const sim = simOver(w);
    sim.setDisc(0, 0, 4);
    sim.schedule(4, Y, 4, 5);
    // The timer ends at 605; its column leaves the disc 3 ticks before that.
    while (sim.simTick < 602) sim.tick();
    sim.setDisc(40, 0, 4);
    const saved = [{ packedPos: at(4, 4) | TICK_TIMER, dueOffset: 3 }];
    expect(sim.ticksOf(0, 0)).toEqual(saved);
    // As the page loads: the ticks first, then the first disc, here still away from the column.
    const next = simOver(w);
    next.loadTicks(0, 0, saved);
    expect(next.ticksOf(0, 0), 'before the first disc').toEqual(saved);
    next.setDisc(40, 0, 4);
    expect(next.ticksOf(0, 0), 'outside it').toEqual(saved);
    // Its column enters 5 ticks later in the one, 7 in the other: at tick 607 and at tick 7, the same ticks of a step.
    for (const [engine, enters, ends] of [[sim, 607, 610], [next, 7, 10]] as const) {
      while (engine.simTick < enters) engine.tick();
      engine.setDisc(0, 0, 4);
      expect(engine.nextTimer(), `entered at ${enters}`).toBe(ends);
    }
  });

  test('a tick before the first disc finds the loaded timers: an ended one takes its eighth and none starts the wait again', () => {
    const w = holes([[4, 4], [8, 8]]);
    w.write(4, Y, 4, small(1));
    w.write(8, Y, 8, small(1));
    const sim = simOver(w);
    sim.loadTicks(0, 0, [
      { packedPos: at(4, 4), dueOffset: 0 }, { packedPos: at(4, 4) | TICK_TIMER, dueOffset: 0 }, { packedPos: at(8, 8) | TICK_TIMER, dueOffset: 8 },
    ]);
    sim.schedule(8, Y, 8, 1);
    sim.tick();
    expect([vol(w, 4, 4), sim.evaporated, sim.timerCount(), sim.nextTimer()]).toEqual([0, 1, 1, 10]);
    sim.setDisc(0, 0, 4);
    expect([sim.timerCount(), sim.nextTimer()]).toEqual([1, 10]);
  });

  test('a timer loaded before the first disc joins one that an edit started in its column; a voxel that has one keeps it', () => {
    for (const ticked of [false, true]) {
      const w = holes([[4, 4], [8, 8]]);
      w.write(4, Y, 4, small(1));
      w.write(8, Y, 8, small(1));
      const sim = simOver(w);
      sim.schedule(4, Y, 4, 5);
      for (let t = 0; t < 5; t++) sim.tick();
      expect(sim.nextTimer()).toBe(605);
      sim.loadTicks(0, 0, [{ packedPos: at(4, 4) | TICK_TIMER, dueOffset: 9 }, { packedPos: at(8, 8) | TICK_TIMER, dueOffset: 8 }]);
      expect(sim.timerCount()).toBe(2);
      if (ticked) sim.tick();
      sim.setDisc(0, 0, 4);
      expect([sim.timerCount(), sim.nextTimer(), sim.ticksOf(0, 0).length]).toEqual([2, 10, 2]);
      runDry(sim, 700);
      expect([vol(w, 4, 4), vol(w, 8, 8), sim.evaporated, sim.timerCount()]).toEqual([0, 0, 2, 0]);
    }
  });
});
