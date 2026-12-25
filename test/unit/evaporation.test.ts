import { describe, expect, test } from 'vitest';
import { createDrainMaps } from '../../src/sim/drainMap';
import { createFluidSim, dries, type FluidSim, type FluidSimOptions, type StepWorld } from '../../src/sim/fluidSim';
import { EVAPORATE_MAX_EIGHTHS, EVAPORATE_REST_TICKS, EVAPORATE_STEP_TICKS } from '../../src/sim/simLimits';
import { FLUID_LAVA, FLUID_WATER, packFluid, volumeOf } from '../../src/world/blocks/fluid';
import { AIR, STONE } from '../../src/world/blocks/index';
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
    let refuse = false;
    const staged = new Map<string, readonly [number, number, number, number]>();
    const base = engineWorld(w);
    const world: StepWorld = {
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
    };
    const sim = simOver(w, { world });
    sim.schedule(4, Y, 4, 5);
    for (let t = 0; t < 604; t++) sim.tick();
    refuse = true;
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
});
