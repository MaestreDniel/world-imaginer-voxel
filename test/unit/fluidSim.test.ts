import { describe, expect, test } from 'vitest';
import { MIN_Y } from '../../src/core/constants';
import { springOutlet } from '../../src/gen/fluids/reveal';
import { NO_ENTRY } from '../../src/sim/diffStore';
import { createDrainMaps } from '../../src/sim/drainMap';
import { createFluidSim, type FluidSim, type TickLog } from '../../src/sim/fluidSim';
import { CLASS_FINITE } from '../../src/sim/permanence';
import { createPermanentFlow } from '../../src/sim/permanentFlow';
import { FLUID_WATER, fluidType, packFluid, WATER_SOURCE } from '../../src/world/blocks/fluid';
import { AIR, STONE } from '../../src/world/blocks/index';
import { createSimWorld, uniformSample, type SimWorld, type SimWorldBox } from '../harness/simWorld';

const water = (level: number): number => packFluid(FLUID_WATER, level, false, false);
/** A finite 1/8 voxel marked falling: on rock its step writes it once, landed, and moves nothing (SP7c §3.4 step 4). */
const LANDING_EIGHTH = (AIR << 8) | packFluid(FLUID_WATER, 7, true, false, true);
const fluidAt = (w: SimWorld, x: number, y: number, z: number): number => w.value(x, y, z) & 0xFF;
const isWater = (byte: number): boolean => fluidType(byte) === FLUID_WATER;

/** One write of the engine's tick log. */
interface Logged { readonly tick: number; readonly x: number; readonly y: number; readonly z: number; readonly before: number; readonly after: number }

/** The engine over `w` (its class function as it is now, a drain map, `w.openWater`), its writes into `log`. */
function simOf(w: SimWorld, o: { maxUpdates?: number; log?: Logged[] } = {}): FluidSim {
  const out = o.log;
  const log: TickLog | undefined = out === undefined ? undefined : (tick, x, y, z, before, after) => { out.push({ tick, x, y, z, before, after }); };
  return createFluidSim({
    world: w, classOf: w.classOf, flow: createPermanentFlow(), drain: createDrainMaps(),
    openWater: (x, y, z) => w.openWater(x, y, z), maxUpdates: o.maxUpdates, log,
  });
}

/** Schedules (x, y, z) and its 6 neighbours (an edit's schedule, §6.1) at the default delay. */
function scheduleAround(sim: FluidSim, x: number, y: number, z: number): void {
  sim.schedule(x, y, z);
  sim.schedule(x - 1, y, z);
  sim.schedule(x + 1, y, z);
  sim.schedule(x, y - 1, z);
  sim.schedule(x, y + 1, z);
  sim.schedule(x, y, z - 1);
  sim.schedule(x, y, z + 1);
}

/** Ticks `sim` until nothing is pending, at most `maxTicks`; returns the ticks run. */
function runToRest(sim: FluidSim, maxTicks: number): number {
  let n = 0;
  while (sim.pendingCount() > 0 && n < maxTicks) {
    sim.tick();
    n++;
  }
  return n;
}

/** The heap's full key of a voxel (§4.1): (dueTick, cz, cx, column-local index (y + 64)·256 + lz·16 + lx). */
const fullKey = (due: number, x: number, y: number, z: number): [number, number, number, number] =>
  [due, z >> 4, x >> 4, ((y - MIN_Y) << 8) | ((z & 15) << 4) | (x & 15)];
function compareKeys(a: readonly number[], b: readonly number[]): number {
  for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return a[i]! - b[i]!;
  return 0;
}

/** A seeded LCG in [0, 1) (Numerical Recipes' constants). */
function lcg(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 2 ** 32;
  };
}

/** Solid stone over x, z −16 … 15, y −4 … 19 (4 columns): the test carves its cells. */
const rock = (): SimWorld => createSimWorld({ x0: -16, y0: -4, z0: -16, w: 32, h: 24, d: 32 }, () => STONE);
/** A stone plane (y ≤ 0) under air over x, z −16 … 15 (4 columns). */
const plane = (): SimWorld => createSimWorld({ x0: -16, y0: -4, z0: -16, w: 32, h: 24, d: 32 }, (y) => (y <= 0 ? STONE : AIR));

/**
 * 40 cells, 10 per column of `rock()`'s 4, at distinct (x, z) (so none lies on another), y 1 … 10, drawn once from a
 * fixed seed: each a carved cell of rock holding `LANDING_EIGHTH`, so its pop writes it once (the pop log).
 */
const CELLS: ReadonlyArray<readonly [number, number, number]> = (() => {
  const rnd = lcg(19);
  const out: Array<[number, number, number]> = [];
  for (const [cx, cz] of [[-1, -1], [0, -1], [-1, 0], [0, 0]] as const) {
    const used = new Set<number>();
    while (used.size < 10) {
      const l = Math.floor(rnd() * 256);
      if (used.has(l)) continue;
      used.add(l);
      out.push([16 * cx + (l & 15), 1 + Math.floor(rnd() * 10), 16 * cz + (l >> 4)]);
    }
  }
  return out;
})();

/** `rock()` with the cells of `cells` carved, each holding `LANDING_EIGHTH`. */
function cellsWorld(cells: ReadonlyArray<readonly [number, number, number]>): SimWorld {
  const w = rock();
  for (const [x, y, z] of cells) w.setBlock(x, y, z, AIR);
  for (const [x, y, z] of cells) w.write(x, y, z, LANDING_EIGHTH);
  return w;
}

/** `xs` shuffled by Fisher-Yates over `lcg(seed)`. */
function shuffled<T>(xs: readonly T[], seed: number): T[] {
  const out = [...xs];
  const rnd = lcg(seed);
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(rnd() * (i + 1));
    [out[i], out[j]] = [out[j]!, out[i]!];
  }
  return out;
}

describe('the tick engine: heap, dedup, cap and deferral (SP7c §4.1-§4.3, D21)', () => {
  test('pops in (dueTick, cz, cx, index) order', () => {
    const delayOf = (i: number): number => 1 + (i % 3);
    let first: Logged[] | null = null;
    for (const seed of [1, 2, 3, 4, 5]) {
      const w = cellsWorld(CELLS);
      const log: Logged[] = [];
      const sim = simOf(w, { log });
      for (const i of shuffled(CELLS.map((_, i) => i), seed)) {
        const [x, y, z] = CELLS[i]!;
        sim.schedule(x, y, z, delayOf(i));
      }
      expect(sim.pendingCount()).toBe(40);
      for (let t = 1; t <= 3; t++) expect(sim.tick().updates, `tick ${t}`).toBe(CELLS.filter((_, i) => delayOf(i) === t).length);
      // Each pop writes its own cell once (the pop log); the writes schedule their cells again at tick 6 … 8.
      expect(log).toHaveLength(40);
      const keys = log.map((e) => fullKey(e.tick, e.x, e.y, e.z));
      expect([...keys].sort(compareKeys), 'sorted by the full key').toEqual(keys);
      for (const e of log) {
        const i = CELLS.findIndex(([x, y, z]) => x === e.x && y === e.y && z === e.z);
        expect(e.tick, `${e.x},${e.y},${e.z}`).toBe(delayOf(i));
      }
      if (first === null) first = log;
      else expect(log, `the order scheduled by seed ${seed}`).toEqual(first);
    }
  });

  test('scheduling a pending voxel keeps the earlier dueTick', () => {
    // A dry voxel on the plane: its pop changes nothing and schedules nothing, so `updates` shows each pop.
    const w = plane();
    const sim = simOf(w);
    sim.schedule(0, 1, 0, 9);
    sim.schedule(0, 1, 0, 3);
    sim.schedule(0, 1, 0, 7);
    expect(sim.pendingCount()).toBe(1);
    expect(sim.nextDue()).toBe(3);
    const updates: number[] = [];
    for (let t = 1; t <= 12; t++) updates.push(sim.tick().updates);
    expect(updates).toEqual([0, 0, 1, 0, 0, 0, 0, 0, 0, 0, 0, 0]);
    expect(sim.pendingCount()).toBe(0);
    expect(sim.simTick).toBe(12);
  });

  test('the count cap defers the rest in their order', () => {
    const cells = CELLS.slice(0, 10);
    const w = cellsWorld(cells);
    const log: Logged[] = [];
    const sim = simOf(w, { maxUpdates: 4, log });
    for (const [x, y, z] of shuffled(cells, 7)) sim.schedule(x, y, z, 5);
    for (let t = 1; t <= 4; t++) expect(sim.tick().updates).toBe(0);
    const r5 = sim.tick();
    expect([r5.updates, r5.deferred, r5.changed, r5.parked, r5.storeFullDefers]).toEqual([4, 6, 4, 0, 0]);
    // The six deferred are due at tick 6, before anything their pops scheduled (tick 10).
    expect(sim.nextDue()).toBe(6);
    const r6 = sim.tick();
    expect([r6.updates, r6.deferred, r6.changed]).toEqual([4, 2, 4]);
    const r7 = sim.tick();
    expect([r7.updates, r7.deferred, r7.changed]).toEqual([2, 0, 2]);
    expect(log.map((e) => e.tick)).toEqual([5, 5, 5, 5, 6, 6, 6, 6, 7, 7]);
    // Popped across the three ticks in the key order of tick 5's due entries (a deferral keeps their order).
    const order = log.map((e) => fullKey(5, e.x, e.y, e.z));
    expect([...order].sort(compareKeys)).toEqual(order);
    expect(new Set(log.map((e) => `${e.x},${e.y},${e.z}`)).size).toBe(10);
  });

  test('start-of-tick reads: a front advances one block per water step whatever the pop order', () => {
    // A lone source on a 15 × 15 plane spanning 2 × 2 columns, 3 blocks west of the column boundary x 0, and its mirror
    // in x (x → −1 − x: the source 2 blocks east of it). Every voxel of the layer pops at every water step besides the
    // front's own ticks, so voxels ahead of the front pop in the same tick as it. In the first the column west of the
    // boundary pops first (cx −1 before 0 at each cz): read as it now stands, its fresh front would hand the voxels
    // across the boundary a pull in the same tick (two blocks in one step); read at the tick's start, never. Either
    // way, after 5k ticks the wet voxels are exactly those of the box at Manhattan ≤ k from the source, each at its
    // distance's level.
    const fixtures: Array<[box: SimWorldBox, sx: number]> = [
      [{ x0: -7, y0: -4, z0: -7, w: 15, h: 24, d: 15 }, -3],
      [{ x0: -8, y0: -4, z0: -7, w: 15, h: 24, d: 15 }, 2],
    ];
    for (const [box, sx] of fixtures) {
      const w = createSimWorld(box, (y) => (y <= 0 ? STONE : AIR)).setFluid(sx, 1, 0, WATER_SOURCE);
      w.generate();
      w.clearFlows();
      const sim = simOf(w);
      const scheduleLayer = (): void => {
        for (let z = box.z0; z < box.z0 + box.d; z++) for (let x = box.x0; x < box.x0 + box.w; x++) sim.schedule(x, 1, z, 5);
      };
      scheduleAround(sim, sx, 1, 0);
      scheduleLayer();
      for (let t = 1; t <= 40; t++) {
        sim.tick();
        if (t % 5 !== 0) continue;
        scheduleLayer();
        const k = Math.min(t / 5, 7);
        for (let y = box.y0; y < box.y0 + box.h; y++) {
          for (let z = box.z0; z < box.z0 + box.d; z++) {
            for (let x = box.x0; x < box.x0 + box.w; x++) {
              const d = Math.abs(x - sx) + Math.abs(z);
              const f = fluidAt(w, x, y, z);
              if (y === 1 && d <= k) expect(f, `source at x ${sx}, tick ${t}: ${x},${y},${z}`).toBe(d === 0 ? WATER_SOURCE : water(d));
              else expect(isWater(f), `source at x ${sx}, tick ${t}: ${x},${y},${z} dry`).toBe(false);
            }
          }
        }
      }
    }
  });

  test('F1\'s lone source converges in 35 ticks through tick()', () => {
    const w = plane().setFluid(0, 1, 0, WATER_SOURCE);
    w.generate();
    w.clearFlows();
    const log: Logged[] = [];
    const sim = simOf(w, { log });
    // Its 6 neighbours scheduled at tick 0.
    sim.schedule(-1, 1, 0);
    sim.schedule(1, 1, 0);
    sim.schedule(0, 0, 0);
    sim.schedule(0, 2, 0);
    sim.schedule(0, 1, -1);
    sim.schedule(0, 1, 1);
    for (let t = 1; t <= 35; t++) sim.tick();
    expect(log.at(-1)!.tick).toBe(35);
    let wet = 0;
    for (let y = -4; y < 20; y++) {
      for (let z = -16; z < 16; z++) {
        for (let x = -16; x < 16; x++) {
          expect(w.value(x, y, z), `${x},${y},${z}`).toBe(w.generated(x, y, z));
          expect(w.entry(x, y, z), `${x},${y},${z}`).toBe(NO_ENTRY);
          if (isWater(fluidAt(w, x, y, z))) wet++;
        }
      }
    }
    expect(wet, 'the source and its 112 flows').toBe(113);
    for (let t = 36; t <= 40; t++) sim.tick();
    expect(sim.pendingCount()).toBe(0);
    expect(sim.nextDue()).toBe(-1);
    for (let t = 41; t <= 60; t++) expect(sim.tick().changed).toBe(0);
    expect(log.filter((e) => e.tick > 35), 'no change after 35').toEqual([]);
  });

  test('the tick log of two runs is identical', () => {
    /** Task 13's lone source: the radius-7 diamond on the plane. */
    const loneSource = (): [SimWorld, Array<[number, number, number]>] => {
      const w = plane().setFluid(0, 1, 0, WATER_SOURCE);
      w.generate();
      w.clearFlows();
      return [w, [[0, 1, 0]]];
    };
    /** Task 13's spring by SP7b's predicate: the half diamond off a stone face. */
    const spring = (): [SimWorld, Array<[number, number, number]>] => {
      const w = plane();
      for (let y = 1; y <= 3; y++) for (let z = -16; z < 16; z++) for (let x = -16; x <= 0; x++) w.setBlock(x, y, z, STONE);
      w.setFluid(0, 1, 0, WATER_SOURCE);
      expect(springOutlet(w.proto, 0, 1, 0), 'a spring by SP7b\'s predicate').toBeGreaterThanOrEqual(0);
      w.generate();
      w.clearFlows();
      return [w, [[0, 1, 0]]];
    };
    /** Task 18's lake rim broken above a valley (`fluidStep.test.ts`' fixture, classified). */
    const lakeRim = (): [SimWorld, Array<[number, number, number]>] => {
      const w = createSimWorld({ x0: -16, y0: 24, z0: -16, w: 80, h: 11, d: 80 }, (y) => (y <= 25 ? STONE : AIR));
      for (let z = -16; z < 64; z++) {
        for (let x = -16; x < 64; x++) {
          const top = x <= 30 ? 32 : z === -16 || z === 63 || x === 63 ? 34 : 25;
          for (let y = 26; y <= top; y++) w.setBlock(x, y, z, STONE);
        }
      }
      for (let y = 30; y <= 32; y++) for (let z = 10; z <= 29; z++) for (let x = 10; x <= 29; x++) w.setFluid(x, y, z, WATER_SOURCE);
      w.generate();
      w.classOf = w.classify(uniformSample({ lakeMask: 1, surfaceWaterLevel: 32 }));
      expect(w.classOf(20, 32, 20), 'the lake').toBe(CLASS_FINITE);
      w.write(30, 32, 20, AIR << 8);
      w.write(30, 31, 20, AIR << 8);
      return [w, [[30, 32, 20], [30, 31, 20]]];
    };
    for (const [name, make, maxTicks] of [['the lone source', loneSource, 1000], ['the spring', spring, 1000], ['the lake rim', lakeRim, 20_000]] as const) {
      const logs: Logged[][] = [];
      for (let run = 0; run < 2; run++) {
        const [w, seeds] = make();
        const log: Logged[] = [];
        const sim = simOf(w, { log });
        for (const [x, y, z] of seeds) scheduleAround(sim, x, y, z);
        const ticks = runToRest(sim, maxTicks);
        expect(sim.pendingCount(), `${name} at rest within ${maxTicks} ticks (${ticks})`).toBe(0);
        expect(log.length, name).toBeGreaterThan(0);
        logs.push(log);
      }
      expect(logs[1], name).toEqual(logs[0]);
    }
  });

  test('nextDue is −1 with nothing pending, else the top\'s dueTick', () => {
    const sim = simOf(plane());
    expect(sim.nextDue()).toBe(-1);
    sim.schedule(3, 1, 3, 4);
    expect(sim.nextDue()).toBe(4);
    sim.schedule(-3, 1, 3, 2);
    expect(sim.nextDue()).toBe(2);
    // The same due tick in a later column (cz first, then cx) does not change the top's.
    sim.schedule(-3, 1, -3, 2);
    expect(sim.nextDue()).toBe(2);
    sim.tick();
    expect(sim.nextDue()).toBe(2);
    sim.tick();
    expect(sim.nextDue()).toBe(4);
    sim.tick();
    sim.tick();
    expect(sim.nextDue()).toBe(-1);
    expect(sim.pendingCount()).toBe(0);
  });
});
