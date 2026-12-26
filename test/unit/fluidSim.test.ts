import { describe, expect, test } from 'vitest';
import { CAVE_KIND, HEIGHT, MIN_Y, SIM_CATCHUP_TICKS } from '../../src/core/constants';
import { colKey, colKeyCx, colKeyCz, inSimDisc } from '../../src/core/coords';
import { springOutlet } from '../../src/gen/fluids/reveal';
import { decodeColumnDiff, encodeColumnSections, TICK_AGE_SHIFT, TICK_TIMER, tickAge } from '../../src/persist/diffCodec';
import { createDiffStore, NO_ENTRY } from '../../src/sim/diffStore';
import { createDrainMaps } from '../../src/sim/drainMap';
import { createFluidSim, createSimLoop, createStepper, SlotTable, waterStepDelay, type FluidSim, type FluidSimOptions, type Stepper, type StepWorld, type TickLog, type TickReport } from '../../src/sim/fluidSim';
import { CLASS_FINITE, CLASS_MISSING, CLASS_PERMANENT, createPermanence, type Permanence } from '../../src/sim/permanence';
import { CLOCK_BASE_TICKS } from '../../src/sim/simLimits';
import { FLUID_FINITE, FLUID_LAVA, FLUID_WATER, fluidType, packFluid, volumeOf, WATER_SOURCE } from '../../src/world/blocks/fluid';
import { AIR, STONE } from '../../src/world/blocks/index';
import type { ColumnView } from '../../src/world/store/api';
import { createFakeClock } from '../harness/fakeClock';
import { endlessPlane } from '../harness/lavaScenarios';
import { auditRest, mixedPoolScenario, offSeamOf, pumpScenario, restFixture, stallScenario } from '../harness/restState';
import { wholeSettle } from '../harness/seams';
import {
  bandOf, engineWorld, pluggedLakeSpill, seamStair, standingChanged, voxelOfKey, wokenBy, type StoreSimRun,
} from '../harness/simScenarios';
import { createSimWorld, lakeRimWorld, uniformSample, type SimWorld, type SimWorldBox } from '../harness/simWorld';

const water = (level: number): number => packFluid(FLUID_WATER, level, false, false);
/** A finite 1/8 voxel marked falling: on rock its step writes it once, landed, and moves nothing (SP7c §3.4 step 4). */
const LANDING_EIGHTH = (AIR << 8) | packFluid(FLUID_WATER, 7, true, false, true);
const fluidAt = (w: SimWorld, x: number, y: number, z: number): number => w.value(x, y, z) & 0xFF;
const isWater = (byte: number): boolean => fluidType(byte) === FLUID_WATER;

/** One write of the engine's tick log. */
interface Logged { readonly tick: number; readonly x: number; readonly y: number; readonly z: number; readonly before: number; readonly after: number }

/**
 * `engineWorld`'s answer (`test/harness/simScenarios.ts`, the scenarios' too): the engine's `StepWorld` over a
 * `SimWorld`, every column outside the box Published with a proto reading as block, so the engine's Published and data
 * parking (SP7c §4.2, §7) meet only the columns a test unpublishes (or strips of their proto, `noProto`), never the
 * box's edge; a staged world's commit (`endTick`).
 */
interface EngineWorld extends StepWorld {
  endTick?: () => boolean | void;
  /** Columns (colKey) whose proto reads as missing (`protoFluid` −1), Published or not. */
  readonly noProto: Set<number>;
}

/**
 * `engineWorld(w)` staging each step's writes until `endTick` (as the store-backed world does, `simAccess.ts`), with
 * the layer reads that world offers (rulings R35): `startLayer` (the values before the step's writes) and
 * `generatedLayer`, each call counted in `calls`. `o.refuse`, asked at each `endTick`, refuses the commit when
 * true (a store-full refusal: nothing written, the staging dropped, `false`). `o.startValue` adds the voxel read of the
 * start (SP7f R57), each call counted in `calls.startValue`: `'world'` the values before the step's writes, as
 * `startLayer`; `'away'` −1 everywhere, as a column no longer there reads.
 */
function stagedWorld(
  w: SimWorld, calls: { start: number; generated: number; startValue?: number },
  o: { refuse?: () => boolean; startValue?: 'world' | 'away' } = {},
): EngineWorld {
  const base = engineWorld(w);
  const staged = new Map<string, readonly [number, number, number, number]>();
  const layer = (read: (x: number, y: number, z: number) => number) => (cx: number, cz: number, y: number, out: Int32Array, at: number): void => {
    for (let i = 0; i < 256; i++) out[at + i] = read(16 * cx + (i & 15), y, 16 * cz + (i >> 4));
  };
  const start = layer(base.value);
  const generated = layer(base.generated);
  return {
    ...base,
    value: (x, y, z) => staged.get(`${x},${y},${z}`)?.[3] ?? base.value(x, y, z),
    write: (x, y, z, value) => { staged.set(`${x},${y},${z}`, [x, y, z, value]); },
    endTick: () => {
      if (o.refuse?.() === true) {
        staged.clear();
        return false;
      }
      for (const [x, y, z, value] of staged.values()) base.write(x, y, z, value);
      staged.clear();
      return true;
    },
    startLayer: (cx, cz, y, out, at) => { calls.start++; start(cx, cz, y, out, at); },
    generatedLayer: (cx, cz, y, out, at) => { calls.generated++; generated(cx, cz, y, out, at); },
    ...(o.startValue === undefined ? {} : {
      startValue: (x: number, y: number, z: number): number => {
        calls.startValue = (calls.startValue ?? 0) + 1;
        return o.startValue === 'world' ? base.value(x, y, z) : -1;
      },
    }),
  };
}

/**
 * The engine over `engineWorld(w)` (or `o.world`; `w`'s class function as it is now, a drain map, `w.openWater`), its
 * writes into `log`, with `o`'s other options. Strict: a fault that production only counts throws. No drying unless `o` says so.
 */
function simOf(w: SimWorld, o: Partial<Omit<FluidSimOptions, 'log'>> & { log?: Logged[]; world?: EngineWorld } = {}): FluidSim {
  const out = o.log;
  const log: TickLog | undefined = out === undefined ? undefined : (tick, x, y, z, before, after) => { out.push({ tick, x, y, z, before, after }); };
  return createFluidSim({
    classOf: w.classOf, lacked: () => NaN, decorated: () => true, drain: createDrainMaps(),
    openWater: (x, y, z) => w.openWater(x, y, z), strict: true, drying: null, ...o, world: o.world ?? engineWorld(w), log,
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

/**
 * Every column of `sim` holding ticks encodes as a save writes it, and decodes to the same ticks: the encoder throws on a
 * voxel that has two, pending twice or pending and parked at once.
 */
function ticksSave(sim: FluidSim, name: string): void {
  for (const key of sim.columnsWithTicks()) {
    const ticks = sim.ticksOf(colKeyCx(key), colKeyCz(key));
    let back: unknown;
    try {
      const got = decodeColumnDiff(encodeColumnSections(null, [0, 0], ticks), 1).ticks;
      if (got.length === ticks.length && got.every((t, i) => t.packedPos === ticks[i]!.packedPos && t.dueOffset === ticks[i]!.dueOffset)) continue;
      back = got;
    } catch (e) {
      back = String(e);
    }
    expect(back, `${name}: column ${colKeyCx(key)}, ${colKeyCz(key)} at tick ${sim.simTick}`).toEqual(ticks);
  }
}

/** Whether two worlds of one box hold the same values. */
function sameValues(a: SimWorld, b: SimWorld): boolean {
  const { x0, y0, z0, w, h, d } = a.box;
  for (let y = y0; y < y0 + h; y++) for (let z = z0; z < z0 + d; z++) for (let x = x0; x < x0 + w; x++) if (a.value(x, y, z) !== b.value(x, y, z)) return false;
  return true;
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
    // The step opened at tick 5 stays open while the cap defers its entries (rulings R59): its 4 writes staged.
    expect([r5.updates, r5.deferred, r5.changed, r5.staged, r5.parked, r5.storeFullDefers]).toEqual([4, 6, 0, 4, 0, 0]);
    // The six deferred are due at tick 6, before anything their pops scheduled (tick 10).
    expect(sim.nextDue()).toBe(6);
    const r6 = sim.tick();
    expect([r6.updates, r6.deferred, r6.changed, r6.staged]).toEqual([4, 2, 0, 8]);
    // The step's last due entries run at tick 7, which commits the step's 10 writes at once.
    const r7 = sim.tick();
    expect([r7.updates, r7.deferred, r7.changed, r7.staged]).toEqual([2, 0, 10, 0]);
    expect(log.map((e) => e.tick)).toEqual([5, 5, 5, 5, 6, 6, 6, 6, 7, 7]);
    // Popped across the three ticks in the key order of tick 5's due entries (a deferral keeps their order).
    const order = log.map((e) => fullKey(5, e.x, e.y, e.z));
    expect([...order].sort(compareKeys)).toEqual(order);
    expect(new Set(log.map((e) => `${e.x},${e.y},${e.z}`)).size).toBe(10);
  });

  test('the deferral re-keyed in place pops the sequence of a sorted reference, with its counts and marks, over 3,000 random schedules at a low cap (rulings R35)', () => {
    // A world whose every value reads −1 (each pop's step reads its own voxel once and stops) over Published columns
    // with protos, so `value`'s calls are the pop sequence. The reference: per tick, the due entries sorted by
    // (dueTick, asked step, place), the first `cap` popped, the rest due at the next tick; at a step's last tick each of
    // the rest without an asked step gets the step that ends, and in that order they take the first step from the next
    // with room (5 ticks at the cap; counted over what is pending in it), at its grid tick.
    // Every schedule names its delay, so steps are over-full and later work overtakes only by asking for an earlier tick;
    // scheduling keeps the earlier dueTick. "+n deferred" counts the rest and what a step's end put off past the next.
    const pops: number[][] = [];
    const world: StepWorld = {
      published: () => true,
      value: (x, y, z) => { pops.push([x, y, z]); return -1; },
      protoFluid: (_x, y) => (y >= MIN_Y && y < MIN_Y + HEIGHT ? 0 : -1),
      generated: () => -1,
      write: () => { throw new Error('no write expected'); },
    };
    const cap = 37;
    const calls: number[][] = [];
    const sim = createFluidSim({
      world, classOf: () => CLASS_MISSING, lacked: () => NaN, decorated: () => true, drain: createDrainMaps(), maxUpdates: cap,
      drying: null,
      markDirty: (keys) => { calls.push([...keys]); },
    });
    interface Ref { due: number; asked: number; readonly place: readonly number[]; readonly xyz: readonly number[]; putOff: boolean }
    /** Later than every step: never put off. */
    const NEVER = 1e9;
    const byKey = (a: Ref, b: Ref): number => compareKeys([a.due, a.asked, ...a.place], [b.due, b.asked, ...b.place]);
    const ref = new Map<string, Ref>();
    const rnd = lcg(35);
    let marks = new Set<number>();
    let deferredSeen = 0;
    let putOff = 0;
    for (let t = 1; t <= 60; t++) {
      // Between ticks: 50 schedules over 9 columns around the origin, delays 1 … 6, some voxels again.
      for (let i = 0; i < 50; i++) {
        const x = Math.floor(rnd() * 48) - 24;
        const z = Math.floor(rnd() * 48) - 24;
        const y = Math.floor(rnd() * 4);
        const delay = 1 + Math.floor(rnd() * 6);
        sim.schedule(x, y, z, delay);
        const id = `${x},${y},${z}`;
        const had = ref.get(id);
        const due = t - 1 + delay;
        if (had === undefined || due < had.due) {
          ref.set(id, { due, asked: NEVER, place: fullKey(0, x, y, z), xyz: [x, y, z], putOff: false });
          marks.add(colKey(x >> 4, z >> 4));
        }
      }
      const dueNow = [...ref.values()].filter((e) => e.due <= t).sort(byKey);
      for (const e of dueNow) marks.add(colKey(e.xyz[0]! >> 4, e.xyz[2]! >> 4));
      const popped = dueNow.slice(0, cap);
      const rest = dueNow.slice(cap);
      for (const e of popped) ref.delete(`${e.xyz[0]},${e.xyz[1]},${e.xyz[2]}`);
      const waiting = new Set([...rest, ...[...ref.values()].filter((e) => e.putOff)]).size;
      const waits = new Set(rest);
      const taken = new Map<number, number>();
      for (const e of ref.values()) if (!waits.has(e)) taken.set(Math.floor(e.due / 5), (taken.get(Math.floor(e.due / 5)) ?? 0) + 1);
      for (const e of rest) {
        e.due = t + 1;
        if (t % 5 === 4 && e.asked === NEVER) e.asked = (t + 1) / 5 - 1;
      }
      for (const e of rest.sort(byKey)) {
        let step = (t + 1) / 5;
        if (t % 5 === 4) {
          while ((taken.get(step) ?? 0) >= 5 * cap) step++;
          taken.set(step, (taken.get(step) ?? 0) + 1);
          if (step > (t + 1) / 5) {
            e.putOff = true;
            putOff++;
          }
          e.due = 5 * step;
        }
      }
      pops.length = 0;
      const n = calls.length;
      const r = sim.tick();
      expect(pops, `tick ${t}: the pop sequence`).toEqual(popped.map((e) => e.xyz));
      expect([r.updates, r.deferred], `tick ${t}`).toEqual([popped.length, waiting]);
      expect(sim.pendingCount(), `tick ${t}: pending`).toBe(ref.size);
      expect(calls.slice(n), `tick ${t}: the marked columns`).toEqual(marks.size === 0 ? [] : [[...marks].sort((a, b) => a - b)]);
      marks = new Set();
      deferredSeen += rest.length;
    }
    expect(deferredSeen, 'the cap deferred entries on many ticks').toBeGreaterThan(1000);
    expect(putOff, 'entries put off past the next step').toBeGreaterThan(100);
  });

  /** A world whose every value reads −1 (each pop's step reads its own voxel once and stops): the pops, in order. */
  const popWorld = (pops: Array<[number, number, number]>): StepWorld => ({
    published: () => true,
    value: (x, y, z) => { pops.push([x, y, z]); return -1; },
    protoFluid: (_x, y) => (y >= MIN_Y && y < MIN_Y + HEIGHT ? 0 : -1),
    generated: () => -1,
    write: () => { throw new Error('no write expected'); },
  });
  /** The engine over `popWorld(pops)` at `cap`. */
  const popSim = (pops: Array<[number, number, number]>, cap: number): FluidSim => createFluidSim({
    world: popWorld(pops), classOf: () => CLASS_MISSING, lacked: () => NaN, decorated: () => true, drain: createDrainMaps(), maxUpdates: cap,
    drying: null,
  });
  test('notes on columns left behind are dropped, at most 4 a tick, only in ticks that run (SP7e spec §9.7)', () => {
    const kept = new Set<number>();
    for (let cz = -6; cz <= 6; cz++) for (let cx = -6; cx <= 6; cx++) kept.add(colKey(cx, cz));
    const busy = colKey(-6, 0);
    let searching = true;
    const drops: number[] = [];
    const sim = createFluidSim({
      world: popWorld([]), classOf: () => CLASS_MISSING, lacked: () => NaN, decorated: () => true, drain: createDrainMaps(),
      onColumnGone: (cx, cz) => { drops.push(colKey(cx, cz)); kept.delete(colKey(cx, cz)); },
      notes: { columns: () => Float64Array.from(kept).sort(), searching: (cx, cz) => searching && colKey(cx, cz) === busy },
    });
    sim.setDisc(0, 0, 4);
    // A tick waits in column (6, 0), outside the disc: parked, so its notes stay.
    sim.schedule(96, 1, 0, 1000);
    sim.setDisc(40, 0, 4);
    expect(drops, 'a view alone drops nothing').toEqual([]);
    let most = 0;
    for (let t = 0; t < 60; t++) {
      const n = drops.length;
      sim.tick();
      most = Math.max(most, drops.length - n);
    }
    expect(most).toBe(4);
    expect([...kept].sort((a, b) => a - b)).toEqual([busy, colKey(6, 0)].sort((a, b) => a - b));
    searching = false;
    for (let t = 0; t < 2; t++) sim.tick();
    expect([...kept]).toEqual([colKey(6, 0)]);
  });

  test('the simulated area and 2 rings around it keep their notes', () => {
    const near = [colKey(0, 0), colKey(4, 0), colKey(6, 0)];
    const kept = new Set<number>([...near, colKey(7, 0)]);
    const sim = createFluidSim({
      world: popWorld([]), classOf: () => CLASS_MISSING, lacked: () => NaN, decorated: () => true, drain: createDrainMaps(),
      onColumnGone: (cx, cz) => { kept.delete(colKey(cx, cz)); }, notes: { columns: () => Float64Array.from(kept).sort(), searching: () => false },
    });
    sim.setDisc(0, 0, 4);
    sim.tick();
    expect([...kept]).toEqual(near);
  });

  test('a drying timer that stands still keeps its column\'s notes, and `skipTo` drops none (SP7e spec §9.7)', () => {
    const kept = new Set<number>([colKey(20, 0), colKey(21, 0)]);
    const sim = createFluidSim({
      world: popWorld([]), classOf: () => CLASS_MISSING, lacked: () => NaN, decorated: () => true, drain: createDrainMaps(),
      onColumnGone: (cx, cz) => { kept.delete(colKey(cx, cz)); }, notes: { columns: () => Float64Array.from(kept).sort(), searching: () => false },
    });
    sim.setDisc(0, 0, 4);
    sim.loadTicks(20, 0, [{ packedPos: TICK_TIMER | (65 << 8), dueOffset: 100 }]);
    sim.skipTo(50);
    expect([...kept]).toEqual([colKey(20, 0), colKey(21, 0)]);
    sim.tick();
    expect([...kept]).toEqual([colKey(20, 0)]);
  });

  /**
   * What a busy place asks for, tick by tick: 50 voxels of chunk row 1 before the first tick, then 2 more of chunk row −1
   * (first in the key order) before each of the ticks 1 … 20; at the cap 4 a step takes 20.
   */
  const asks = (t: number): Array<[number, number, number]> => [
    ...(t === 0 ? Array.from({ length: 50 }, (_, i): [number, number, number] => [i % 16, 3 - (i >> 4), 20]) : []),
    ...(t < 20 ? [[t % 16, 1 + (t >> 4), -5], [t % 16, 1 + (t >> 4), -6]] as Array<[number, number, number]> : []),
  ];

  test('what waits longest goes first: work asked for while a step is full takes the first later step with room, whatever its chunk', () => {
    const pops: Array<[number, number, number]> = [];
    const sim = popSim(pops, 4);
    const order: string[] = [];
    const ranAt = new Map<string, number>();
    const deferred: number[] = [];
    while (order.length === 0 || sim.pendingCount() > 0) {
      for (const p of asks(sim.simTick)) {
        sim.schedule(...p);
        order.push(p.join());
      }
      const asked = order.length - ranAt.size;
      pops.length = 0;
      const r = sim.tick();
      for (const p of pops) ranAt.set(p.join(), sim.simTick);
      expect(r.updates, `tick ${sim.simTick}`).toBe(sim.simTick < 5 ? 0 : Math.min(4, asked));
      deferred.push(r.deferred);
    }
    expect(order).toHaveLength(90);
    // The k-th asked for runs in the step the first k fill: 20 a step, from tick 5 on.
    expect(order.map((p) => Math.floor(ranAt.get(p)! / 5))).toEqual(order.map((_, k) => 1 + Math.floor(k / 20)));
    // Tick 5 ran 4 of the 60 asked for by then: "+n deferred" counts all that wait, those put in a later step too.
    expect(deferred[4]).toBe(56);
    expect(deferred.at(-1)).toBe(0);
  });

  test('"+n deferred" counts all that waits after an over-full step, the first one of a run (simTick 0 to 4) too', () => {
    // Everything is due at the next tick, so all that is pending waits. 1,100 voxels need more handles than the first 1,024.
    for (const [n, from] of [[60, 0], [60, 5], [1100, 0]] as const) {
      const sim = popSim([], 4);
      const ask = (): void => { for (let i = 0; i < n; i++) sim.schedule(i % 16, 1 + (i >> 4), 0, 1); };
      const readings = (ticks: number): void => {
        const read: number[] = [];
        const pending: number[] = [];
        for (let k = 0; k < ticks && sim.pendingCount() > 0; k++) {
          read.push(sim.tick().deferred);
          pending.push(sim.pendingCount());
        }
        expect(read, `${n} voxels from tick ${from}`).toEqual(pending);
      };
      for (let t = 0; t < from; t++) sim.tick();
      ask();
      readings(12);
      // Ticks dropped with a backlog leave nothing behind in the count.
      sim.dropAllTicks();
      ask();
      readings(Infinity);
      expect(sim.pendingCount()).toBe(0);
    }
  });

  test('a save at any tick keeps the order of what waits: the reloaded engine runs the same voxels at the same ticks', () => {
    const run = (save: number, reload: boolean): string[] => {
      const pops: Array<[number, number, number]> = [];
      let sim = popSim(pops, 4);
      let base = 0;
      const log: string[] = [];
      let saved = false;
      while (base + sim.simTick < 40) {
        const t = base + sim.simTick;
        if (t === save && !saved) {
          saved = true;
          sim.closeStep();
          if (reload) {
            const cols = Array.from(sim.columnsWithTicks(), (key) => [colKeyCx(key), colKeyCz(key), sim.ticksOf(colKeyCx(key), colKeyCz(key))] as const);
            sim = popSim(pops, 4);
            for (const [cx, cz, ticks] of cols) sim.loadTicks(cx, cz, ticks);
            // The load precedes the first `view`; simTick 0 stands for the save's last multiple of 30 (R-b), and the disc
            // moves the clock on, short of the first thing due.
            sim.setDisc(0, 0, 8);
            base = save - (save % CLOCK_BASE_TICKS);
            expect(base + sim.simTick, `save ${save}: the start`).toBeLessThanOrEqual(save);
            while (base + sim.simTick < save) expect(sim.tick().updates, `save ${save}: the replay`).toBe(0);
          }
        }
        for (const p of asks(t)) sim.schedule(...p);
        pops.length = 0;
        sim.tick();
        log.push(`${t + 1}: ${pops.map((p) => p.join()).join(' ')}`);
      }
      return log;
    };
    for (let save = 1; save <= 22; save++) expect(run(save, true), `save at tick ${save}`).toEqual(run(save, false));
  });

  test('a place that stays busy starves no other: water falls in the south while a lake drains in the north', () => {
    // The disc-edge case's lake (2 layers of x 2 … 45, z 4 … 5 over a dry cavern) let out at tick 0, chunk row 0: at the
    // cap 16 it asks for more than a step's 80 updates for hundreds of ticks. A full block of small water at the top of a
    // dry shaft of chunk row 1, touched at tick 50, has 13 blocks to fall.
    const w = createSimWorld({ x0: 0, y0: 0, z0: -16, w: 48, h: 16, d: 48 }, () => STONE);
    for (let x = 2; x <= 45; x++) for (let z = 4; z <= 5; z++) for (let y = 10; y <= 11; y++) w.setBlock(x, y, z, AIR);
    for (let x = 34; x <= 45; x++) for (let z = 4; z <= 5; z++) for (let y = 1; y <= 8; y++) w.setBlock(x, y, z, AIR);
    for (let y = 1; y <= 14; y++) w.setBlock(8, y, 24, AIR);
    for (let x = 2; x <= 45; x++) for (let z = 4; z <= 5; z++) for (let y = 10; y <= 11; y++) w.write(x, y, z, (AIR << 8) | WATER_SOURCE | FLUID_FINITE);
    w.write(8, 14, 24, (AIR << 8) | WATER_SOURCE | FLUID_FINITE);
    const volume = w.finiteEighths();
    const sim = simOf(w, { maxUpdates: 16 });
    edit(w, sim, 40, 9, 4, AIR << 8);
    for (let t = 0; t < 50; t++) sim.tick();
    scheduleAround(sim, 8, 14, 24);
    let y = 14;
    let since = sim.simTick;
    let hung = 0;
    let waiting = 0;
    while (y > 1 && sim.simTick < 2000) {
      waiting = Math.max(waiting, sim.tick().deferred);
      const at = [14, 13, 12, 11, 10, 9, 8, 7, 6, 5, 4, 3, 2, 1].find((v) => isWater(fluidAt(w, 8, v, 24)))!;
      if (at === y) continue;
      hung = Math.max(hung, sim.simTick - since);
      y = at;
      since = sim.simTick;
    }
    expect(y, 'the falling water reached the floor').toBe(1);
    expect(waiting, 'more waits than a step takes').toBeGreaterThan(80);
    // It moves at least once in the steps that what waits fills, its own among them.
    expect(hung, 'the longest it hung').toBeLessThanOrEqual(5 * (Math.ceil(waiting / 80) + 1));
    expect(sim.tick().deferred, 'the lake still drains').toBeGreaterThan(0);
    expect(w.finiteEighths()).toBe(volume);
  });

  describe('a flood that never ends starves no one (SP7e spec §9.7)', () => {
    const CAP = 256;
    /** 4,000 voxels of chunk rows 0 … 1, and one far to the south, the last in the order of places. */
    const flood = Array.from({ length: 4000 }, (_, i): [number, number, number] => [i % 64, 1 + (i >> 11), (i >> 6) % 32]);
    const SOUTH: [number, number, number] = [0, 1, 400];
    /** Runs 6,000 ticks; the ticks at which SOUTH ran, and a line per tick. `save`: the tick of a save and a reload. */
    const run = (kind: 'storeFull' | 'busy', save = -1): { south: number[]; log: string[] } => {
      const pops: Array<[number, number, number]> = [];
      let sim = popSim(pops, CAP);
      let base = 0;
      const south: number[] = [];
      const log: string[] = [];
      for (const p of [...flood, SOUTH]) sim.schedule(...p);
      while (base + sim.simTick < 6000) {
        const t = base + sim.simTick;
        if (t === save && base === 0) {
          sim.closeStep();
          const cols = Array.from(sim.columnsWithTicks(), (key) => {
            const ticks = sim.ticksOf(colKeyCx(key), colKeyCz(key));
            return [colKeyCx(key), colKeyCz(key), decodeColumnDiff(encodeColumnSections(null, [0, 0], ticks), 1).ticks] as const;
          });
          sim = popSim(pops, CAP);
          for (const [cx, cz, ticks] of cols) sim.loadTicks(cx, cz, ticks);
          sim.setDisc(0, 0, 40);
          base = save - (save % CLOCK_BASE_TICKS);
          while (base + sim.simTick < save) sim.tick();
        }
        // 100 voxels of the first chunk row due again at every tick.
        if (kind === 'busy') for (let i = 0; i < 100; i++) sim.schedule(i % 16, 5 + (i >> 4), -16, 1);
        pops.length = 0;
        // One tick in five finds the store full.
        sim.tick(kind !== 'storeFull' || (t + 1) % 5 !== 0);
        for (const p of pops) {
          if (p[2] === 400) south.push(t + 1);
          if (p[2] !== -16) sim.schedule(...p);
        }
        log.push(pops.map((p) => p.join()).join(' '));
      }
      return { south, log };
    };

    test.each(['storeFull', 'busy'] as const)('%s: the southernmost voxel runs, again and again', (kind) => {
      const { south } = run(kind);
      expect(south.length).toBeGreaterThan(0);
      const waits = south.map((t, i) => t - (south[i - 1] ?? 0));
      expect(Math.max(...waits, 6000 - south.at(-1)!), 'its longest wait, ticks').toBeLessThanOrEqual(200);
    }, 60_000);

    test.each(['storeFull', 'busy'] as const)('%s: a reload in the middle runs the same voxels at the same ticks', (kind) => {
      const whole = run(kind).log;
      for (const save of [3000, 3003]) expect(run(kind, save).log.slice(-(6000 - save)), `save at ${save}`).toEqual(whole.slice(-(6000 - save)));
    }, 120_000);

    test('a tick that parks drops its age', () => {
      const sim = popSim([], 4);
      for (let i = 0; i < 60; i++) sim.schedule(i % 16, 1 + (i >> 4), 0, 1);
      for (let t = 0; t < 10; t++) sim.tick();
      expect(sim.ticksOf(0, 0).some((k) => tickAge(k.packedPos) > 0), 'put off').toBe(true);
      sim.setDisc(40, 0, 4);
      expect(sim.ticksOf(0, 0).every((k) => tickAge(k.packedPos) === 0), 'parked').toBe(true);
    });

    test('an age loaded before the first `setDisc` is saved again as it was, before it and after it; parked by it, a tick has none', () => {
      const ticks = [{ packedPos: 9, dueOffset: 5 }, { packedPos: 3 | (2 << TICK_AGE_SHIFT), dueOffset: 5 }, { packedPos: 4 | (8191 << TICK_AGE_SHIFT), dueOffset: 10 }];
      const sim = popSim([], 4);
      sim.loadTicks(0, 0, ticks);
      sim.loadTicks(20, 0, ticks);
      expect([sim.ticksOf(0, 0), sim.ticksOf(20, 0)]).toEqual([ticks, ticks]);
      sim.setDisc(0, 0, 4);
      expect(sim.ticksOf(0, 0)).toEqual(ticks);
      expect(sim.ticksOf(20, 0).map((k) => tickAge(k.packedPos)), 'outside the disc').toEqual([0, 0, 0]);
    });

    test('the held tick prepares the column of what waits longest, though the cap fills before it in the order of places', () => {
      const ready = new Set<number>();
      const pops: Array<[number, number, number]> = [];
      const sim = createFluidSim({
        world: popWorld(pops), classOf: () => CLASS_MISSING, lacked: () => NaN, decorated: () => true, drain: createDrainMaps(), maxUpdates: 4,
        drying: null,
        classes: { ready: (cx, cz) => ready.has(colKey(cx, cz)), prepare: (cx, cz) => { ready.add(colKey(cx, cz)); return 1; } },
      });
      for (let i = 0; i < 30; i++) sim.schedule(i % 16, 1 + (i >> 4), 160, 1);
      for (let t = 0; t < 4; t++) sim.tick();
      // 14 are left, put off at the end of step 0; 20 of the north are due with them, first in the order of places.
      for (let i = 0; i < 20; i++) sim.schedule(i % 16, 1 + (i >> 4), 0, 1);
      ready.clear();
      pops.length = 0;
      expect(sim.tick().updates).toBe(4);
      expect(pops.map((p) => p[2])).toEqual([160, 160, 160, 160]);
      expect(ready.has(colKey(0, 10)), 'its column was prepared').toBe(true);
    });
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
      // The whole layer (225 voxels) and the front's neighbours pop at each water step, in one tick: the cap of M:1231's
      // start, 8,192, not the shipping `SIM_MAX_UPDATES` (256 since Task 39), whose deferral would split the step.
      const sim = simOf(w, { maxUpdates: 8192 });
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
    /** Task 18's lake rim broken above a valley (`lakeRimWorld`, `fluidStep.test.ts`' fixture, classified). */
    const lakeRim = (): [SimWorld, Array<[number, number, number]>] => {
      const w = lakeRimWorld();
      expect(w.classOf(24, 32, 24), 'the lake').toBe(CLASS_FINITE);
      w.write(30, 32, 24, AIR << 8);
      w.write(30, 31, 24, AIR << 8);
      return [w, [[30, 32, 24], [30, 31, 24]]];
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

  test('a due entry older than the group key holds is counted, and throws when strict (SP7e spec §13)', () => {
    const prepared = new Set<number>();
    const run = (strict: boolean) => {
      const w = plane();
      const sim = createFluidSim({
        world: engineWorld(w), classOf: () => CLASS_PERMANENT, lacked: () => NaN, drain: createDrainMaps(), decorated: () => true,
        classes: { prepare: (cx, cz) => { prepared.add(colKey(cx, cz)); return 0; }, ready: (cx, cz) => prepared.has(colKey(cx, cz)) }, strict,
      });
      sim.schedule(0, 1, 0, 1);
      // No public call can make an entry this late: the clock is moved by hand.
      (sim as unknown as { tickN: number }).tickN = 2_000_000;
      return sim;
    };
    expect(() => run(true).tick()).toThrow(/^prepareClasses: an entry \d+ ticks late$/);
    const sim = run(false);
    // Counted, and the late entry's column is still prepared and the entry evaluated.
    expect(prepared.size).toBe(0);
    expect(sim.tick().updates).toBe(1);
    expect(prepared.has(colKey(0, 0)), 'its column was prepared').toBe(true);
    expect(sim.prepareOverflows).toBe(1);
  });
});

/** A finite byte of n eighths (bit 7), not falling. */
const finite = (n: number): number => packFluid(FLUID_WATER, 8 - n, false, false, true);
/** The finite eighths value `v` holds (0 for no water). */
const eighthsOf = (v: number): number => (v >= 0 && isWater(v & 0xFF) ? volumeOf(v & 0xFF) : 0);
/** A stone plane (y ≤ 0) under air over x, z −48 … 47 (6 × 6 columns, −3 … 2). */
const widePlane = (): SimWorld => createSimWorld({ x0: -48, y0: -4, z0: -48, w: 96, h: 24, d: 96 }, (y) => (y <= 0 ? STONE : AIR));

/**
 * An edit's write between ticks (§6.1): an open step closed first, as the handler does (rulings R59), then the value and
 * what it wakes (`FluidSim.edited`).
 */
function edit(w: SimWorld, sim: FluidSim, x: number, y: number, z: number, value: number): void {
  sim.closeStep();
  const before = w.value(x, y, z);
  w.write(x, y, z, value);
  sim.edited(x, y, z, before);
}

describe('the tick engine: parking, the kept drain grids, the store-full deferral and the loop (SP7c §3.3, §4.2, §4.4, §7)', () => {
  test('before the first setDisc every column is inside the disc', () => {
    const sim = simOf(plane());
    sim.schedule(16 * 40 + 3, 1, 5, 2);
    expect(sim.tick().updates).toBe(0);
    const r = sim.tick();
    expect([r.updates, r.parked]).toEqual([1, 0]);
    expect(Array.from(sim.parkedColumns())).toEqual([]);
    expect(sim.pendingCount()).toBe(0);
  });

  test('an entry outside the disc parks with its remaining delay and resumes at simTick + delay', () => {
    // Dry voxels of column (4, 0), outside the plane's box (read as block: a pop changes nothing), so `updates` shows each pop.
    const sim = simOf(plane());
    sim.schedule(16 * 4 + 1, 1, 1, 9);
    for (let t = 1; t <= 4; t++) expect(sim.tick().updates).toBe(0);
    // At tick 4 the disc (0, 0) radius 2: the entry parks with its remaining 5; one scheduled now parks with its 3.
    sim.setDisc(0, 0, 2);
    sim.schedule(16 * 4 + 2, 1, 1, 3);
    expect(Array.from(sim.parkedColumns())).toEqual([colKey(4, 0)]);
    expect(sim.pendingCount()).toBe(0);
    expect(sim.parkedCount(), 'the parked entries now (the handler\'s `ticked.parked`)').toBe(2);
    expect(sim.nextDue(), 'parked outside the disc: nothing to wake for').toBe(-1);
    // Still at tick 4, the disc moves to (3, 0): the two re-queued at 4 + 5 = 9 and 4 + 3 = 7.
    sim.setDisc(3, 0, 2);
    expect(Array.from(sim.parkedColumns())).toEqual([]);
    expect(sim.parkedCount()).toBe(0);
    expect(sim.pendingCount()).toBe(2);
    expect(sim.nextDue()).toBe(7);
    const updates: number[] = [];
    for (let t = 5; t <= 10; t++) updates.push(sim.tick().updates);
    expect(updates, 'ticks 5 … 10').toEqual([0, 0, 1, 0, 1, 0]);
  });

  test('a heap entry outside a new disc re-parks at setDisc', () => {
    const cells = CELLS.slice(0, 3);
    const sim = simOf(cellsWorld(cells));
    for (const [x, y, z] of cells) sim.schedule(x, y, z, 1);
    expect(sim.pendingCount()).toBe(3);
    sim.setDisc(40, 0, 2);
    expect(sim.pendingCount()).toBe(0);
    expect(sim.parkedCount()).toBe(3);
    expect(Array.from(sim.parkedColumns())).toEqual([...new Set(cells.map(([x, , z]) => colKey(x >> 4, z >> 4)))].sort((a, b) => a - b));
    const r = sim.tick();
    expect([r.changed, r.updates, r.parked]).toEqual([0, 0, 0]);
  });

  test('an entry whose 3 × 3 is not Published parks, and resumes at the next `setDisc`', () => {
    const cell = CELLS.find(([x, , z]) => x >> 4 === 0 && z >> 4 === 0)!;
    const w = cellsWorld([cell]);
    const sim = simOf(w);
    w.unpublish(-1, 0);
    sim.schedule(cell[0], cell[1], cell[2], 1);
    const r1 = sim.tick();
    expect([r1.parked, r1.updates, r1.changed]).toEqual([1, 0, 0]);
    expect(Array.from(sim.parkedColumns())).toEqual([colKey(0, 0)]);
    expect(sim.pendingCount()).toBe(0);
    w.publish(-1, 0);
    sim.setDisc(0, 0, 8);
    expect(sim.pendingCount(), 'resumed at once').toBe(1);
    expect(Array.from(sim.parkedColumns())).toEqual([]);
    const r2 = sim.tick();
    expect([r2.updates, r2.changed, r2.parked]).toEqual([1, 1, 0]);
  });

  test('a missing classifier proto parks, counted', () => {
    const cell = CELLS[0]!;
    let ready = false;
    const sim = simOf(cellsWorld([cell]), { classReady: () => ready });
    sim.schedule(cell[0], cell[1], cell[2], 1);
    const r1 = sim.tick();
    expect([r1.parked, r1.updates]).toEqual([1, 0]);
    expect(sim.classifyParked).toBe(1);
    // Re-checked at each tick's start while parked; counted once, at the pop.
    expect(sim.tick().updates).toBe(0);
    expect(sim.classifyParked).toBe(1);
    ready = true;
    const r3 = sim.tick();
    expect([r3.updates, r3.changed, r3.parked]).toEqual([1, 1, 0]);
    expect(sim.classifyParked).toBe(1);
  });

  test('a drain-map column unpublished parks P', () => {
    // P = (0, 0) in a 6 × 6-column box; (−2, 1) is in P's 5 × 5 (the drain map's reach), not its 3 × 3.
    const w = createSimWorld({ x0: -48, y0: -4, z0: -48, w: 96, h: 24, d: 96 }, () => STONE);
    w.setBlock(5, 3, 5, AIR);
    w.write(5, 3, 5, LANDING_EIGHTH);
    const sim = simOf(w);
    w.unpublish(-2, 1);
    sim.schedule(5, 3, 5, 1);
    const r1 = sim.tick();
    expect([r1.parked, r1.updates]).toEqual([1, 0]);
    expect(sim.classifyParked).toBe(0);
    expect(Array.from(sim.parkedColumns())).toEqual([colKey(0, 0)]);
    w.publish(-2, 1);
    const r2 = sim.tick();
    expect([r2.updates, r2.changed], 'resumed at the next tick\'s start').toEqual([1, 1]);
  });

  test('tick(false) writes nothing and defers every due entry', () => {
    const cells = CELLS.slice(0, 6);
    const w = cellsWorld(cells);
    const log: Logged[] = [];
    const sim = simOf(w, { log });
    for (const [x, y, z] of shuffled(cells, 3)) sim.schedule(x, y, z, 1);
    const r1 = sim.tick(false);
    expect([r1.storeFullDefers, r1.changed, r1.updates, r1.deferred, r1.parked]).toEqual([6, 0, 0, 0, 0]);
    expect(log).toEqual([]);
    expect(sim.nextDue()).toBe(2);
    const r2 = sim.tick();
    expect([r2.updates, r2.changed]).toEqual([6, 6]);
    const keys = log.map((e) => fullKey(e.tick, e.x, e.y, e.z));
    expect(log.every((e) => e.tick === 2)).toBe(true);
    expect([...keys].sort(compareKeys), 'in key order').toEqual(keys);
  });

  test('endTick false re-schedules the tick\'s writes', () => {
    const cell = CELLS[0]!;
    const w = cellsWorld([cell]);
    const ew = engineWorld(w);
    let commits = 0;
    ew.endTick = () => commits++ > 0;
    const sim = simOf(w, { world: ew });
    sim.schedule(cell[0], cell[1], cell[2], 1);
    const r1 = sim.tick();
    expect(commits).toBe(1);
    expect([r1.updates, r1.changed, r1.storeFullDefers], 'the cell and its 6 neighbours').toEqual([1, 0, 7]);
    expect(sim.pendingCount()).toBe(7);
    expect(sim.nextDue()).toBe(2);
    const r2 = sim.tick();
    expect([r2.updates, r2.storeFullDefers]).toEqual([7, 0]);
    expect(commits).toBe(2);
  });

  test('nextDue is simTick + 1 while a parked column lies inside the disc, −1 when every parked column is outside', () => {
    const cell = CELLS.find(([x, , z]) => x >> 4 === 0 && z >> 4 === 0)!;
    const w = cellsWorld([cell]);
    const sim = simOf(w);
    w.unpublish(-1, -1);
    sim.schedule(cell[0], cell[1], cell[2], 1);
    sim.tick();
    expect(sim.pendingCount()).toBe(0);
    expect(sim.nextDue()).toBe(2);
    sim.tick();
    expect(sim.nextDue()).toBe(3);
    sim.setDisc(40, 0, 2);
    expect(sim.nextDue()).toBe(-1);
    sim.setDisc(0, 0, 2);
    expect(sim.nextDue(), 'inside again, still unpublished').toBe(3);
    w.publish(-1, -1);
    sim.tick();
    // Its write at tick 3 schedules it at the next water step on the 5-tick grid, tick 5 (rulings R59).
    expect(sim.nextDue(), 'resumed and run').toBe(5);
    expect(Array.from(sim.parkedColumns())).toEqual([]);
  });

  /** An engine over the plane with one dry voxel due far ahead (so `nextDue()` stays ≠ −1), its commit settable. */
  const loopSim = (): { sim: FluidSim; ew: EngineWorld } => {
    const w = plane();
    const ew = engineWorld(w);
    const sim = simOf(w, { world: ew });
    sim.schedule(0, 1, 0, 1_000_000);
    return { sim, ew };
  };

  test('at most SIM_CATCHUP_TICKS ticks per wake after a 400 ms stall, and the backlog is dropped', () => {
    const clock = createFakeClock();
    const { sim, ew } = loopSim();
    let stall = 0;
    ew.endTick = () => { if (stall > 0) { clock.advance(stall); stall = 0; } };
    const runs: number[] = [];
    // Each tick's start time.
    const loop = createSimLoop({ sim, clock, onTick: (_r, ms) => { runs.push(clock.now() - ms); }, reserve: () => true });
    loop.wake();
    expect(clock.pending).toBe(1);
    clock.advance(50);
    expect(runs).toEqual([50]);
    // The tick at 100 stalls 400 ms: it ends at 500, when 8 periods are due (150 … 500): 2 run, the rest dropped.
    stall = 400;
    clock.advance(50);
    expect(runs).toEqual([50, 100]);
    expect(clock.now()).toBe(500);
    clock.advance(0);
    expect(runs, '8 due: 2 run at once').toEqual([50, 100, 500, 500]);
    expect(SIM_CATCHUP_TICKS).toBe(2);
    clock.advance(49);
    expect(runs).toHaveLength(4);
    clock.advance(1);
    expect(runs, 'the next run 50 ms later, one tick').toEqual([50, 100, 500, 500, 550]);
    clock.advance(100);
    expect(runs.slice(5)).toEqual([600, 650]);
    loop.stop();
  });

  test('the timer stops when nextDue() is −1', () => {
    const clock = createFakeClock();
    const sim = simOf(plane());
    sim.schedule(0, 1, 0, 2);
    let ticks = 0;
    const loop = createSimLoop({ sim, clock, onTick: () => { ticks++; }, reserve: () => true });
    loop.wake();
    clock.advance(100);
    expect(ticks).toBe(2);
    expect(sim.nextDue()).toBe(-1);
    expect(clock.pending).toBe(0);
    clock.advance(1000);
    expect(ticks).toBe(2);
    loop.wake();
    expect(clock.pending, 'nothing to do: no timer').toBe(0);
    sim.schedule(0, 1, 0, 1);
    loop.wake();
    expect(clock.pending).toBe(1);
    clock.advance(50);
    expect(ticks).toBe(3);
    expect(clock.pending).toBe(0);
  });

  test('effectiveTps reads 20.0 when on time and 5.0 with a 200 ms stall per wake', () => {
    const onTime = createFakeClock();
    const a = loopSim();
    const loopA = createSimLoop({ sim: a.sim, clock: onTime, onTick: () => {}, reserve: () => true });
    loopA.wake();
    onTime.advance(3000);
    expect(loopA.effectiveTps).toBe(20);
    loopA.stop();
    // Each tick stalls 200 ms: the loop runs its catch-up of 2 per 400 ms.
    const late = createFakeClock();
    const b = loopSim();
    b.ew.endTick = () => { late.advance(200); };
    const loopB = createSimLoop({ sim: b.sim, clock: late, onTick: () => {}, reserve: () => true });
    loopB.wake();
    late.advance(4000);
    expect(loopB.effectiveTps).toBe(5);
    loopB.stop();
  });

  test('a throwing tick stops the loop and calls onError once', () => {
    const clock = createFakeClock();
    const { sim, ew } = loopSim();
    let ticks = 0;
    ew.endTick = () => { if (++ticks === 3) throw new Error('boom'); };
    const errors: unknown[] = [];
    const reports: TickReport[] = [];
    const loop = createSimLoop({ sim, clock, onTick: (r) => { reports.push(r); }, reserve: () => true, onError: (e) => { errors.push(e); } });
    loop.wake();
    clock.advance(1000);
    expect(errors).toHaveLength(1);
    expect((errors[0] as Error).message).toBe('boom');
    expect(reports).toHaveLength(2);
    expect(clock.pending).toBe(0);
    loop.wake();
    clock.advance(1000);
    expect(errors).toHaveLength(1);
    expect(clock.pending).toBe(0);
  });

  test('a finite stream crossing the disc\'s edge: voxels outside the disc receive at most up to 8/8 and never move after their ticks park, total volume is conserved, and on resume the piled voxels share on and come to rest', () => {
    // A 40 × 1 × 3 channel in rock (z −1 … 1) from x 8 to 47, its floor stepping down one block every 4 blocks (x 8 … 11
    // at y 12, … x 44 … 47 at y 3; each step's first column open one block higher, where the water above it falls). On a
    // flat floor the share stops a few blocks out (a 1/8 step is at rest, §3.4), so the stream runs down the steps.
    // Fed 64 eighths at its head (a shaft of 8 full finite voxels over x 8, z 0). The disc (−1, 0) radius 2 ends at the
    // column boundary x 32 (channel x 24): columns 0 and 1 inside, column 2 outside.
    const w = createSimWorld({ x0: -16, y0: 0, z0: -32, w: 64, h: 24, d: 64 }, () => STONE);
    const floor = (x: number): number => 12 - ((x - 8) >> 2);
    for (let x = 8; x <= 47; x++) {
      for (let z = -1; z <= 1; z++) {
        w.setBlock(x, floor(x), z, AIR);
        if (x > 8 && floor(x) < floor(x - 1)) w.setBlock(x, floor(x) + 1, z, AIR);
      }
    }
    for (let y = 13; y <= 20; y++) w.setBlock(8, y, 0, AIR);
    for (let y = 13; y <= 20; y++) w.write(8, y, 0, (AIR << 8) | (WATER_SOURCE | FLUID_FINITE));
    expect(w.finiteEighths()).toBe(64);
    const log: Logged[] = [];
    const sim = simOf(w, { log });
    sim.setDisc(-1, 0, 2);
    for (let y = 13; y <= 20; y++) scheduleAround(sim, 8, y, 0);
    for (let t = 0; t < 2000; t++) sim.tick();
    const outside = log.filter((e) => e.x >= 32);
    expect(outside.length, 'the stream crossed the edge').toBeGreaterThan(0);
    for (const e of outside) {
      expect(eighthsOf(e.after), `${e.x},${e.y},${e.z} at tick ${e.tick}: only receives`).toBeGreaterThan(eighthsOf(e.before));
      expect(eighthsOf(e.after)).toBeLessThanOrEqual(8);
    }
    expect(w.finiteEighths(), 'volume is conserved').toBe(64);
    expect(sim.pendingCount(), 'inside the disc the water came to rest').toBe(0);
    expect(Array.from(sim.parkedColumns())).toEqual([colKey(2, -1), colKey(2, 0)].sort((a, b) => a - b));
    expect(sim.nextDue()).toBe(-1);
    let piled = 0;
    for (let x = 32; x <= 47; x++) for (let y = 0; y < 24; y++) for (let z = -1; z <= 1; z++) piled += eighthsOf(w.value(x, y, z));
    expect(piled).toBeGreaterThan(0);
    const piledAt = new Map<string, number>();
    for (const e of outside) piledAt.set(`${e.x},${e.y},${e.z}`, eighthsOf(e.after));
    // The whole channel in the disc: the piled voxels share on, and it all comes to rest by tick 20,000.
    sim.setDisc(1, 0, 2);
    expect(Array.from(sim.parkedColumns())).toEqual([]);
    while (sim.pendingCount() > 0 && sim.simTick < 20_000) sim.tick();
    expect(sim.pendingCount(), `at rest by tick 20,000 (${sim.simTick})`).toBe(0);
    expect(sim.nextDue()).toBe(-1);
    expect(w.finiteEighths(), 'volume is conserved').toBe(64);
    const moved = [...piledAt.keys()].some((k) => { const [x, y, z] = k.split(',').map(Number); return eighthsOf(w.value(x!, y!, z!)) !== piledAt.get(k); });
    expect(moved, 'the piled voxels shared on').toBe(true);
    let bottom = 0;
    for (let x = 44; x <= 47; x++) for (let z = -1; z <= 1; z++) bottom += eighthsOf(w.value(x, 3, z));
    expect(bottom, 'water reached the lowest step').toBeGreaterThan(0);
  });

  test('the engine hands openWater to the drain map', () => {
    // A corridor at y 1, z 0 in rock: an opening at x 0 (dry, over a dug hole), untouched sea x 1 … 4 (proto sources),
    // then finite water: 1/8 at x 5 and 2/8 at x 6. Through the sea the map reaches x 6 at distance 6, so its first step
    // passes an eighth to x 5 (distance 5; the share does not act: 1 > 2 − 2, and the opening lies past the room search's
    // reach). With `openWater` true on the sea it is permanent at a glance, no path: x 5 and 6 are off the map.
    const make = (): SimWorld => {
      const w = rock();
      for (let x = 0; x <= 6; x++) w.setBlock(x, 1, 0, AIR);
      w.setBlock(0, 0, 0, AIR);
      for (let x = 1; x <= 4; x++) w.setFluid(x, 1, 0, WATER_SOURCE);
      w.generate();
      w.write(0, 1, 0, AIR << 8);
      w.write(0, 0, 0, AIR << 8);
      w.write(5, 1, 0, (AIR << 8) | finite(1));
      w.write(6, 1, 0, (AIR << 8) | finite(2));
      return w;
    };
    const firstStep = (open: ((x: number, y: number, z: number) => boolean) | undefined): Logged[] => {
      const w = make();
      const log: Logged[] = [];
      const sim = createFluidSim({
        world: engineWorld(w), classOf: w.classOf, lacked: () => NaN, decorated: () => true, drain: createDrainMaps(),
        openWater: open, drying: null,
        log: (tick, x, y, z, before, after) => { log.push({ tick, x, y, z, before, after }); },
      });
      sim.schedule(6, 1, 0, 5);
      for (let t = 1; t <= 5; t++) sim.tick();
      return log;
    };
    expect(firstStep(undefined).map((e) => [e.x, eighthsOf(e.after)]), 'by default the sea is a path').toEqual([[5, 2], [6, 1]]);
    expect(firstStep((x, y, z) => y === 1 && z === 0 && x >= 1 && x <= 4), 'openWater: not a path').toEqual([]);
  });

  test('the drain grids kept across ticks change nothing (`keepDrain`)', () => {
    type Fixture = [name: string, make: () => SimWorld, run: (w: SimWorld, sim: FluidSim) => void];
    const loneSource = (): SimWorld => {
      const w = plane().setFluid(0, 1, 0, WATER_SOURCE);
      w.generate();
      w.clearFlows();
      return w;
    };
    /** Task 13's spring on a 10-high cliff, its fall x 1, y 10 … 1. */
    const cliffSpring = (): SimWorld => {
      const w = plane();
      for (let y = 1; y <= 12; y++) for (let z = -16; z < 16; z++) for (let x = -16; x <= 0; x++) w.setBlock(x, y, z, STONE);
      w.setFluid(0, 11, 0, WATER_SOURCE);
      w.generate();
      return w;
    };
    /**
     * `rock()` with a sea basin (x −14 … −3) and a lake basin (x −1 … 10), z −6 … 6, y 1 … 3, each full of proto sources
     * under open air, a stone wall at x −2 between them, and a dry cave (x 3 … 7, z −2 … 2, y −3 … −1) under the
     * lake's stone floor; the sea classed permanent, every other voxel finite.
     */
    const lakeBySea = (): SimWorld => {
      const w = rock();
      for (let z = -6; z <= 6; z++) {
        for (let x = -14; x <= 10; x++) {
          if (x === -2) continue;
          for (let y = 1; y <= 19; y++) w.setBlock(x, y, z, AIR);
          for (let y = 1; y <= 3; y++) w.setFluid(x, y, z, WATER_SOURCE);
        }
      }
      for (let z = -2; z <= 2; z++) for (let x = 3; x <= 7; x++) for (let y = -3; y <= -1; y++) w.setBlock(x, y, z, AIR);
      w.generate();
      w.classOf = (x) => (x <= -3 ? CLASS_PERMANENT : CLASS_FINITE);
      return w;
    };
    const fixtures: Fixture[] = [
      ['the lone source', loneSource, (w, sim) => { scheduleAround(sim, 0, 1, 0); runToRest(sim, 1000); }],
      ['the spring\'s cut and uncut fall', cliffSpring, (w, sim) => {
        edit(w, sim, 1, 8, 0, STONE << 8);
        expect(runToRest(sim, 1000)).toBeLessThan(1000);
        edit(w, sim, 1, 8, 0, AIR << 8);
        expect(runToRest(sim, 1000)).toBeLessThan(1000);
      }],
      ['the plugged spill', () => pluggedLakeSpill().world, (w, sim) => { edit(w, sim, 13, 6, 0, AIR << 8); expect(runToRest(sim, 20_000)).toBeLessThan(20_000); }],
      ['the seam', () => seamStair().world, (w, sim) => { edit(w, sim, 15, 5, -1, AIR << 8); expect(runToRest(sim, 1000)).toBeLessThan(1000); }],
      // A finite lake beside a permanent sea (rulings R26: the kept drain grids): its floor broken into a
      // dry cave, then the wall between them, so the sea's sources come to feed out as the lake drains beside them.
      ['the lake beside the sea', lakeBySea, (w, sim) => {
        edit(w, sim, 5, 0, 0, AIR << 8);
        expect(runToRest(sim, 400)).toBeGreaterThan(0);
        edit(w, sim, -2, 2, 0, AIR << 8);
        edit(w, sim, -2, 3, 0, AIR << 8);
        expect(runToRest(sim, 20_000)).toBeLessThan(20_000);
      }],
      // Task 18's lake rim broken above a valley (`lakeRimWorld`, the tick-log fixture above).
      ['the lake rim', lakeRimWorld, (w, sim) => {
        edit(w, sim, 30, 32, 24, AIR << 8);
        edit(w, sim, 30, 31, 24, AIR << 8);
        expect(runToRest(sim, 20_000)).toBeLessThan(20_000);
      }],
    ];
    for (const [name, make, run] of fixtures) {
      const logs: Logged[][] = [];
      for (const keepDrain of [true, false]) {
        const w = make();
        const log: Logged[] = [];
        const sim = simOf(w, { log, keepDrain });
        run(w, sim);
        expect(log.length, name).toBeGreaterThan(0);
        logs.push(log);
      }
      expect(logs[0], name).toEqual(logs[1]);
    }
  });

  // Rulings R28's guard: in an intact sea only the scooped voxel's sides can feed it, and they change nothing themselves.
  test('a scooped sea hole refills', () => {
    for (const keepDrain of [true, false]) {
      const w = plane();
      for (let z = -16; z < 16; z++) for (let x = -16; x < 16; x++) for (let y = 1; y <= 2; y++) w.setFluid(x, y, z, WATER_SOURCE);
      w.generate();
      const log: Logged[] = [];
      const sim = simOf(w, { log, keepDrain });
      edit(w, sim, 0, 2, 0, AIR << 8);
      expect(runToRest(sim, 200), `keepDrain ${keepDrain}: at rest within 200 ticks`).toBeLessThan(200);
      expect(log.length, `keepDrain ${keepDrain}: the refill is written`).toBeGreaterThan(0);
      expect(fluidAt(w, 0, 2, 0), `keepDrain ${keepDrain}: the hole holds water again`).toBe(WATER_SOURCE);
    }
  });

  test('a flow crosses a column border one block a step, whatever else its tick evaluates in the next column (the Task 38a review\'s B2)', () => {
    // A corridor in rock at y 1, z 0, x −3 … 8, its source at x −3 in column (−1, 0): the flow advances one block per
    // water step and reaches that column's last voxel (−1, 1, 0) at tick T. A rock voxel of column (0, 0), due at T too,
    // is evaluated after that write (keys order by column): the flow must enter the column at T + 5 all the same.
    const run = (t: number): Logged[] => {
      const w = rock();
      for (let x = -3; x <= 8; x++) w.setBlock(x, 1, 0, AIR);
      w.setFluid(-3, 1, 0, WATER_SOURCE);
      w.generate();
      w.clearFlows();
      const log: Logged[] = [];
      const sim = simOf(w, { log });
      scheduleAround(sim, -3, 1, 0);
      if (t > 0) sim.schedule(8, 5, 0, t);
      runToRest(sim, 200);
      return log;
    };
    const alone = run(0);
    const t = alone.find((e) => e.x === -1 && e.y === 1 && e.z === 0)!.tick;
    const log = run(t);
    expect(log.filter((e) => e.tick === t).map((e) => [e.x, e.y, e.z]), 'the only write of tick T').toEqual([[-1, 1, 0]]);
    expect(log.filter((e) => e.tick === t + 5).map((e) => [e.x, e.y, e.z]), 'the only write of T + 5').toEqual([[0, 1, 0]]);
    expect(log.some((e) => e.x === 4 && e.y === 1 && e.z === 0 && isWater(e.after & 0xFF)), 'the flow reaches x 4').toBe(true);
    expect(log).toEqual(alone);
  });

  test('a column with no proto calls onColumnGone once', () => {
    const cell = CELLS.find(([x, , z]) => x >> 4 === 0 && z >> 4 === 0)!;
    const w = cellsWorld([cell]);
    const ew = engineWorld(w);
    const gone: Array<[number, number]> = [];
    const sim = simOf(w, { world: ew, onColumnGone: (cx, cz) => { gone.push([cx, cz]); } });
    ew.noProto.add(colKey(1, 0));
    sim.schedule(cell[0], cell[1], cell[2], 1);
    const r1 = sim.tick();
    expect([r1.parked, r1.updates]).toEqual([1, 0]);
    for (let t = 0; t < 3; t++) expect(sim.tick().updates).toBe(0);
    expect(gone).toEqual([[1, 0]]);
    // Its proto back: the entry resumes; gone again later, reported again.
    ew.noProto.clear();
    expect(sim.tick().updates).toBe(1);
    ew.noProto.add(colKey(1, 0));
    sim.schedule(cell[0], cell[1], cell[2], 1);
    sim.tick();
    expect(gone).toEqual([[1, 0], [1, 0]]);
  });

  test('`dropAllTicks` returns the colKeys that held pending or parked ticks, ascending, and leaves the heap empty', () => {
    // A terrain Apply (SP7c §8.3, D27, D40). The plane's columns −3 … 2; dry voxels, whose pops change nothing.
    const w = widePlane();
    const sim = simOf(w);
    // Pending in (1, 0) and (−2, 1); parked inside the disc in (0, −1), whose 3 × 3 holds the unpublished (−1, −2), and
    // outside it in (40, 0).
    sim.schedule(16 + 3, 1, 3, 9);
    sim.schedule(-32 + 3, 1, 16 + 3, 9);
    w.unpublish(-1, -2);
    sim.schedule(3, 1, -16 + 3, 1);
    expect(sim.tick().parked).toBe(1);
    sim.setDisc(0, 0, 2);
    sim.schedule(16 * 40 + 1, 1, 1, 4);
    expect([sim.pendingCount(), sim.parkedCount(), Array.from(sim.parkedColumns())]).toEqual([2, 2, [colKey(0, -1), colKey(40, 0)].sort((a, b) => a - b)]);
    const want = [colKey(1, 0), colKey(-2, 1), colKey(0, -1), colKey(40, 0)].sort((a, b) => a - b);
    expect(Array.from(sim.columnsWithTicks())).toEqual(want);
    const dropped = sim.dropAllTicks();
    expect(dropped).toBeInstanceOf(Float64Array);
    expect(Array.from(dropped)).toEqual(want);
    // No parked column left inside the disc either: nothing to wake for.
    expect([sim.pendingCount(), sim.parkedCount(), Array.from(sim.parkedColumns()), Array.from(sim.columnsWithTicks()), sim.nextDue()]).toEqual([0, 0, [], [], -1]);
    expect([sim.ticksOf(1, 0), sim.ticksOf(0, -1)]).toEqual([[], []]);
    expect(Array.from(sim.dropAllTicks()), 'nothing left to drop').toEqual([]);
    // The dedup map went with the heap: the voxel pending at 9 before is pushed again, at its new delay.
    sim.schedule(16 + 3, 1, 3, 20);
    expect([sim.pendingCount(), sim.nextDue()]).toEqual([1, sim.simTick + 20]);
  });
});

describe('the simulation distance (SP7c §5.2, §7, D9)', () => {
  test('at RD 16, sim 16: an outer-ring column whose 9 × 9 lacks one proto parks its ticks, counted in classifyParked, and resumes when the proto returns', () => {
    // The disc (0, 0) radius 16 (the sim distance at the render distance, D9). Its outer-ring column (16, 0) needs the
    // protos of x 12 … 20 (SP7f spec §7.5), past the L set's RD + 1: (20, 0)'s is missing. (12, 0)'s 9 × 9 holds every
    // proto.
    // Both columns lie outside the plane's box (read as block), so a pop changes nothing and `updates` shows each pop.
    const missing = new Set<number>([colKey(20, 0)]);
    const classReady = (cx: number, cz: number): boolean => {
      for (let dz = -4; dz <= 4; dz++) for (let dx = -4; dx <= 4; dx++) if (missing.has(colKey(cx + dx, cz + dz))) return false;
      return true;
    };
    const sim = simOf(plane(), { classReady });
    sim.setDisc(0, 0, 16);
    expect([inSimDisc(16, 0, 16), inSimDisc(17, 0, 16)], 'the outer ring is (16, 0)').toEqual([true, false]);
    sim.schedule(16 * 16 + 3, 1, 5, 1);
    sim.schedule(16 * 12 + 3, 1, 5, 1);
    const r1 = sim.tick();
    expect([r1.updates, r1.parked], '(12, 0) ticks, (16, 0) parks').toEqual([1, 1]);
    expect(sim.classifyParked).toBe(1);
    expect(Array.from(sim.parkedColumns())).toEqual([colKey(16, 0)]);
    // Parked inside the disc: re-checked at each tick's start, the loop kept awake (`nextDue`), counted once.
    for (let t = 2; t <= 4; t++) {
      expect(sim.nextDue()).toBe(t);
      expect(sim.tick().updates).toBe(0);
    }
    expect(sim.classifyParked).toBe(1);
    // The proto returns (the player came a column closer): the next tick's start resumes it, and it runs.
    missing.clear();
    const r5 = sim.tick();
    expect([r5.updates, r5.parked]).toEqual([1, 0]);
    expect(Array.from(sim.parkedColumns())).toEqual([]);
    expect(sim.nextDue()).toBe(-1);
    expect(sim.classifyParked).toBe(1);
  });

  test('a lake draining across the disc\'s edge stops at it and resumes when setDisc brings the far columns in, ending at the same state as with the disc never moved', () => {
    // A finite lake 3 columns wide (x 2 … 45, z 4 … 5, y 10 … 11: 1,408 eighths) in rock over a dry cavern under its far
    // column (x 34 … 45, y 1 … 8), joined by a hole broken in the floor at (40, 9, 4), column 2. The drain runs across
    // the column edge x 32: the water of columns 0 and 1 reaches the hole only through column 2. With the disc (−1, 0)
    // radius 2 (columns ≤ 1 inside), the break's ticks park in column 2 and nothing moves: the lake stops at the edge.
    // (An opening inside the disc would let the water inside spill into the parked columns, which only receive: the
    // stream case above. Thin layers at rest depend on the order water arrives in (D2), so that run would end elsewhere.)
    const make = (): SimWorld => {
      const w = createSimWorld({ x0: 0, y0: 0, z0: -16, w: 48, h: 16, d: 48 }, () => STONE);
      for (let x = 2; x <= 45; x++) for (let z = 4; z <= 5; z++) for (let y = 10; y <= 11; y++) w.setBlock(x, y, z, AIR);
      for (let x = 34; x <= 45; x++) for (let z = 4; z <= 5; z++) for (let y = 1; y <= 8; y++) w.setBlock(x, y, z, AIR);
      for (let x = 2; x <= 45; x++) for (let z = 4; z <= 5; z++) for (let y = 10; y <= 11; y++) w.write(x, y, z, (AIR << 8) | (WATER_SOURCE | FLUID_FINITE));
      return w;
    };
    const values = (w: SimWorld): number[] => {
      const out: number[] = [];
      for (let y = 0; y < 16; y++) for (let z = -16; z < 32; z++) for (let x = 0; x < 48; x++) out.push(w.value(x, y, z));
      return out;
    };
    // The disc never moved: every column inside, from the break to rest.
    const a = make();
    const simA = simOf(a);
    edit(a, simA, 40, 9, 4, AIR << 8);
    const ticksA = runToRest(simA, 20_000);
    expect(simA.pendingCount(), `at rest (${ticksA} ticks)`).toBe(0);
    let leftNear = 0;
    for (let x = 16; x < 32; x++) for (let y = 10; y <= 11; y++) for (let z = 4; z <= 5; z++) leftNear += eighthsOf(a.value(x, y, z));
    expect(leftNear, 'column 1\'s water drained across the edge').toBeLessThan(512);
    let inCavern = 0;
    for (let x = 34; x <= 45; x++) for (let y = 1; y <= 8; y++) for (let z = 4; z <= 5; z++) inCavern += eighthsOf(a.value(x, y, z));
    expect(inCavern).toBeGreaterThan(512);
    // The edge between: the break's 7 ticks park in column 2, and 200 ticks change nothing.
    const b = make();
    const simB = simOf(b);
    simB.setDisc(-1, 0, 2);
    edit(b, simB, 40, 9, 4, AIR << 8);
    const start = values(b);
    for (let t = 0; t < 200; t++) expect(simB.tick().changed).toBe(0);
    expect(values(b), 'the lake stopped at the edge').toEqual(start);
    expect([simB.pendingCount(), simB.parkedCount(), simB.nextDue()]).toEqual([0, 7, -1]);
    expect(Array.from(simB.parkedColumns())).toEqual([colKey(2, 0)]);
    // The far columns in (the disc (1, 0)): it drains; mid-drain the disc moves away from every column with ticks, and
    // 200 ticks change nothing again; back, it runs to rest.
    simB.setDisc(1, 0, 2);
    for (let t = 0; t < 300; t++) simB.tick();
    const mid = values(b);
    expect(mid, 'draining').not.toEqual(start);
    simB.setDisc(40, 0, 2);
    expect(simB.pendingCount()).toBe(0);
    for (let t = 0; t < 200; t++) expect(simB.tick().changed).toBe(0);
    expect(values(b)).toEqual(mid);
    simB.setDisc(1, 0, 2);
    const ticksB = runToRest(simB, 20_000);
    expect(simB.pendingCount()).toBe(0);
    expect(ticksB + 300, 'the same ticks of water movement').toBe(ticksA);
    expect(b.finiteEighths()).toBe(a.finiteEighths());
    expect(values(b), 'the same state as with the disc never moved').toEqual(values(a));
  });
});


describe('the trailer\'s ticks: ticksOf, trailerOver, columnsWithTicks, markDirty (SP7c §5.5, §8.1, D26, D27)', () => {
  /** The column-local voxel index, the trailer's `packedPos`. */
  const idxOf = (x: number, y: number, z: number): number => ((y - MIN_Y) << 8) | ((z & 15) << 4) | (x & 15);
  const ascending = (...keys: number[]): number[] => [...keys].sort((a, b) => a - b);

  test('ticksOf sorts by packedPos with offsets from the last multiple of 30 (R-b)', () => {
    // Dry voxels over the plane: their pops change nothing and schedule nothing. The cap 1 defers one of two due at once.
    const sim = simOf(plane(), { maxUpdates: 1 });
    const D1: [number, number, number] = [3, 2, 0];
    const D2: [number, number, number] = [4, 2, 0];
    const X: [number, number, number] = [2, 3, 0];
    const Y: [number, number, number] = [0, 1, 5];
    const Z: [number, number, number] = [1, 1, 0];
    const W: [number, number, number] = [-5, 1, -5];
    sim.schedule(...Z, 6);
    sim.schedule(...Y, 4);
    sim.schedule(...X, 2);
    sim.schedule(...D2, 1);
    sim.schedule(...D1, 1);
    sim.schedule(...W, 3);
    const r = sim.tick();
    // D1 popped (the lower index), D2 deferred to the next tick (2), as X is due. R-b (rulings R56): a pending offset is
    // its dueTick less the last multiple of 30 (0 here), so a reload resumes on the same phase.
    expect([r.updates, r.deferred]).toEqual([1, 1]);
    const want = ([[X, 2], [Y, 4], [Z, 6], [D2, 2]] as const).map(([p, o]) => ({ packedPos: idxOf(...p), dueOffset: o })).sort((a, b) => a.packedPos - b.packedPos);
    expect(want.map((t) => t.packedPos), 'not the scheduling order').not.toEqual([Z, Y, X, D2].map((p) => idxOf(...p)));
    expect(sim.ticksOf(0, 0)).toEqual(want);
    expect(sim.ticksOf(-1, -1)).toEqual([{ packedPos: idxOf(...W), dueOffset: 3 }]);
    expect(sim.ticksOf(-1, 0)).toEqual([]);
    expect([sim.trailerOver(0, 0), sim.trailerOver(-1, 0)]).toEqual([0, 0]);
    expect(Array.from(sim.columnsWithTicks())).toEqual(ascending(colKey(0, 0), colKey(-1, -1)));
    // One tick on, the last multiple of 30 is still 0, so the offsets stand; D2 and X, both due, are one popped and one
    // deferred again (due at 3).
    sim.tick();
    expect(sim.ticksOf(-1, -1)).toEqual([{ packedPos: idxOf(...W), dueOffset: 3 }]);
    expect(sim.ticksOf(0, 0)).toEqual([...want.filter((t) => t.dueOffset > 2), { packedPos: idxOf(...X), dueOffset: 3 }].sort((a, b) => a.packedPos - b.packedPos));
    // At the grid tick 5 too: Z, due at 6, reads 6.
    for (let t = 3; t <= 5; t++) sim.tick();
    expect(sim.ticksOf(0, 0)).toEqual([{ packedPos: idxOf(...Z), dueOffset: 6 }]);
    // At tick 30 they count from 30: Z again, due at 36, reads 6.
    while (sim.simTick < 29) sim.tick();
    sim.schedule(...Z, 7);
    expect(sim.ticksOf(0, 0)).toEqual([{ packedPos: idxOf(...Z), dueOffset: 36 }]);
    sim.tick();
    expect(sim.ticksOf(0, 0)).toEqual([{ packedPos: idxOf(...Z), dueOffset: 6 }]);
  });

  test('a parked tick keeps its frozen delay', () => {
    const sim = simOf(plane());
    // Due at the next water step, 5 (the default delay at tick 0).
    sim.schedule(5, 1, 5);
    sim.tick();
    // 4 remaining when the disc leaves column (0, 0): parked, it keeps them however many ticks run.
    sim.setDisc(40, 0, 2);
    expect([sim.pendingCount(), sim.parkedCount()]).toEqual([0, 1]);
    for (let t = 0; t < 10; t++) sim.tick();
    expect(sim.ticksOf(0, 0)).toEqual([{ packedPos: idxOf(5, 1, 5), dueOffset: 4 }]);
    expect(Array.from(sim.columnsWithTicks())).toEqual([colKey(0, 0)]);
    // Back inside the disc at simTick 11 it is pending at simTick + 4, 15 from the last multiple of 30, 0 (R-b).
    sim.setDisc(0, 0, 2);
    expect([sim.pendingCount(), sim.parkedCount()]).toEqual([1, 0]);
    expect(sim.ticksOf(0, 0)).toEqual([{ packedPos: idxOf(5, 1, 5), dueOffset: 15 }]);
    // An entry parked at its pop (its 3 × 3 not Published) reads 0, beside a pending one of the same column.
    const w = plane();
    const s2 = simOf(w);
    w.unpublish(-1, 0);
    s2.schedule(9, 1, 9, 1);
    expect(s2.tick().parked).toBe(1);
    // At simTick 1 the default delay is 4, to the grid tick 5: offset 5 from the last multiple of 30, 0.
    s2.schedule(2, 1, 2);
    expect([s2.pendingCount(), s2.parkedCount()]).toEqual([1, 1]);
    expect(s2.ticksOf(0, 0)).toEqual([{ packedPos: idxOf(2, 1, 2), dueOffset: 5 }, { packedPos: idxOf(9, 1, 9), dueOffset: 0 }]);
  });

  test('70,000 ticks in one column keep the first 65,535 by packedPos; trailerOver 4,465; ticksOf twice changes nothing', () => {
    const sim = simOf(plane());
    // 70,000 distinct voxels of column (0, 0)'s 98,304, scheduled in a shuffled order with delays 1 … 7.
    const all = shuffled(Array.from({ length: HEIGHT * 256 }, (_, i) => i), 27).slice(0, 70_000);
    const delayOf = (i: number): number => 1 + (i % 7);
    for (const i of all) sim.schedule(i & 15, (i >> 8) + MIN_Y, (i >> 4) & 15, delayOf(i));
    expect(sim.pendingCount()).toBe(70_000);
    const first = sim.ticksOf(0, 0);
    const want = [...all].sort((a, b) => a - b).slice(0, 65_535);
    expect(first).toHaveLength(65_535);
    let wrong = 0;
    for (let k = 0; k < want.length; k++) if (first[k]!.packedPos !== want[k] || first[k]!.dueOffset !== delayOf(want[k]!)) wrong++;
    expect(wrong).toBe(0);
    expect(sim.trailerOver(0, 0)).toBe(4_465);
    expect(sim.ticksOf(0, 0)).toEqual(first);
    expect([sim.pendingCount(), sim.simTick, sim.nextDue(), sim.trailerOver(0, 0)]).toEqual([70_000, 0, 1, 4_465]);
  });

  test('65,535 ticks and a timer in one column: every tick kept, the timer left out, trailerOver 0 (SP7e spec §7.4)', () => {
    const sim = simOf(plane(), { drying: { restTicks: 600, stepTicks: 200 } });
    for (let i = 0; i < 65_535; i++) sim.schedule(i & 15, (i >> 8) + MIN_Y, (i >> 4) & 15);
    sim.loadTicks(0, 0, [{ packedPos: 5 | TICK_TIMER, dueOffset: 600 }]);
    expect([sim.pendingCount(), sim.timerCount()]).toEqual([65_535, 1]);
    const got = sim.ticksOf(0, 0);
    expect([got.length, got.filter((t) => (t.packedPos & TICK_TIMER) !== 0).length, sim.trailerOver(0, 0)]).toEqual([65_535, 0, 0]);
  });

  test('40,000 ticks with an age and 40,000 timers in one column: every tick kept, though a timer sorts before it (SP7e spec §7.4, §9.7)', () => {
    const sim = simOf(plane(), { drying: { restTicks: 600, stepTicks: 200 } });
    sim.setDisc(0, 0, 4);
    const timers = Array.from({ length: 40_000 }, (_, i) => ({ packedPos: i | TICK_TIMER, dueOffset: 600 }));
    const ticks = Array.from({ length: 40_000 }, (_, i) => ({ packedPos: (40_000 + i) | (1 << TICK_AGE_SHIFT), dueOffset: 5 }));
    sim.loadTicks(0, 0, [...timers, ...ticks]);
    expect([sim.pendingCount(), sim.timerCount(), sim.trailerOver(0, 0)]).toEqual([40_000, 40_000, 0]);
    const got = sim.ticksOf(0, 0);
    expect(got).toHaveLength(65_535);
    expect(got).toEqual([...timers.slice(0, 25_535), ...ticks]);
  });

  test('markDirty receives each column whose tick set changed, once per tick, sorted', () => {
    const calls: number[][] = [];
    const sim = simOf(plane(), { maxUpdates: 1, markDirty: (keys) => { calls.push([...keys]); } });
    const A = colKey(0, 0);
    const B = colKey(-1, 0);
    const C = colKey(-1, -1);
    sim.schedule(5, 1, 5, 1);
    sim.schedule(-5, 1, 5, 3);
    expect(calls, 'scheduling between ticks is marked with the next tick').toEqual([]);
    sim.tick();
    expect(calls, 'the two pushes and A\'s pop').toEqual([ascending(A, B)]);
    sim.tick();
    expect(calls, 'nothing changed: no call').toHaveLength(1);
    sim.tick();
    expect(calls.at(-1), 'B\'s pop').toEqual([B]);
    // Two due at once with the cap 1: C's (cz −1) evaluated, A's deferred to the next tick.
    sim.schedule(6, 1, 6, 1);
    sim.schedule(-6, 1, -6, 1);
    const r = sim.tick();
    expect([r.updates, r.deferred]).toEqual([1, 1]);
    expect(calls.at(-1)).toEqual(ascending(A, C));
    // The disc leaves A: its deferred entry parks, one call; parked, it changes nothing at a tick.
    const n = calls.length;
    sim.setDisc(40, 0, 2);
    expect(calls.slice(n)).toEqual([[A]]);
    sim.tick();
    sim.tick();
    expect(calls).toHaveLength(n + 1);
    // Back: it resumes, one call; its pop, one more.
    sim.setDisc(0, 0, 2);
    expect(calls.slice(n + 1)).toEqual([[A]]);
    sim.tick();
    expect(calls.slice(n + 2)).toEqual([[A]]);
    expect(sim.pendingCount() + sim.parkedCount()).toBe(0);
  });
});

describe('waking at the write (SP7f spec §7.4)', () => {
  /** The voxels of `w` that are not as generated, `x,y,z` → entry, and how many hold water. */
  const stateOf = (w: SimWorld): { entries: Map<string, number>; wet: number } => {
    const b = w.box;
    const entries = new Map<string, number>();
    let wet = 0;
    for (let y = b.y0; y < b.y0 + b.h; y++) {
      for (let z = b.z0; z < b.z0 + b.d; z++) {
        for (let x = b.x0; x < b.x0 + b.w; x++) {
          if (isWater(fluidAt(w, x, y, z))) wet++;
          if (w.entry(x, y, z) !== NO_ENTRY) entries.set(`${x},${y},${z}`, w.entry(x, y, z));
        }
      }
    }
    return { entries, wet };
  };

  test('a save in mid-flow loses no wake-up', () => {
    // A source on the plane with its 112 flows; the floor dug at (3, 0, 0), so all runs to the hole and 5 voxels stay wet.
    const make = (): { w: SimWorld; sim: FluidSim } => {
      const w = plane().setFluid(0, 1, 0, WATER_SOURCE);
      w.generate();
      const sim = simOf(w);
      sim.setDisc(0, 0, 20);
      edit(w, sim, 3, 0, 0, AIR << 8);
      // The hole and its 6 neighbours, 7. Within 4 blocks of it 41 voxels of layer 1 are wet (all lie within 7 of the
      // source): with their sides, the 61 within 5 blocks, less the source itself; the voxel over the hole is in both.
      expect(sim.pendingCount()).toBe(7 + 60 - 1);
      return { w, sim };
    };
    const whole = make();
    runToRest(whole.sim, 400);
    const want = stateOf(whole.w);
    expect(want.wet, 'the source, its flows to the hole and the fall into it').toBe(5);
    for (const save of [1, 5, 7, 12]) {
      const { w, sim } = make();
      for (let t = 0; t < save; t++) sim.tick();
      sim.closeStep();
      const reloaded = simOf(w);
      for (const key of sim.columnsWithTicks()) reloaded.loadTicks(colKeyCx(key), colKeyCz(key), sim.ticksOf(colKeyCx(key), colKeyCz(key)));
      reloaded.setDisc(0, 0, 20);
      runToRest(reloaded, 400);
      expect([reloaded.pendingCount(), reloaded.parkedCount()], `saved at tick ${save}: at rest`).toEqual([0, 0]);
      expect(stateOf(w), `saved at tick ${save}`).toEqual(want);
    }
  });

  test('a wake-up outside the disc parks and comes back', () => {
    // The source at (13, 1, 8), 2 blocks from column (1, 0), the hole west of it, (10, 0, 8), in its own column.
    const make = (): { w: SimWorld; sim: FluidSim } => {
      const w = widePlane().setFluid(13, 1, 8, WATER_SOURCE);
      w.generate();
      return { w, sim: simOf(w) };
    };
    const whole = make();
    edit(whole.w, whole.sim, 10, 0, 8, AIR << 8);
    runToRest(whole.sim, 400);
    const parted = make();
    // The disc at column (−2, 0), radius 2, holds (0, 0) and not (1, 0).
    expect([inSimDisc(2, 0, 2), inSimDisc(3, 0, 2)]).toEqual([true, false]);
    parted.sim.setDisc(-2, 0, 2);
    edit(parted.w, parted.sim, 10, 0, 8, AIR << 8);
    runToRest(parted.sim, 400);
    expect(parted.sim.pendingCount()).toBe(0);
    expect(parted.sim.parkedCount()).toBeGreaterThan(0);
    expect(Array.from(parted.sim.parkedColumns()), 'the far column\'s wake-ups').toEqual([colKey(1, 0)]);
    expect(isWater(fluidAt(parted.w, 16, 1, 8)), 'its water stands').toBe(true);
    parted.sim.setDisc(0, 0, 2);
    runToRest(parted.sim, 400);
    expect([parted.sim.pendingCount(), parted.sim.parkedCount()]).toEqual([0, 0]);
    expect(stateOf(parted.w)).toEqual(stateOf(whole.w));
    expect(stateOf(whole.w).wet).toBe(5);
  });
});

describe('saved ticks at load: loadTicks (SP7c §8.1, D27)', () => {
  /** The column-local voxel index, the trailer's `packedPos`. */
  const idxOf = (x: number, y: number, z: number): number => ((y - MIN_Y) << 8) | ((z & 15) << 4) | (x & 15);

  test('`loadTicks` then `ticksOf` round-trips `packedPos` and `dueOffset`; a loaded deferred tick (offset 1) runs before an offset-5 tick', () => {
    // Three cells of column (0, 0), each holding `LANDING_EIGHTH` (its pop writes it once: the log), by packedPos P < Q < R.
    const [P, Q, R] = CELLS.filter(([x, , z]) => x >= 0 && z >= 0).slice(0, 3).sort((a, b) => idxOf(...a) - idxOf(...b));
    const w = cellsWorld([P!, Q!, R!]);
    const log: Logged[] = [];
    // The cap 1: of two ticks due at once, the lower packedPos runs and the other is deferred to the next tick.
    const sim = simOf(w, { maxUpdates: 1, log });
    const saved = [{ packedPos: idxOf(...P!), dueOffset: 5 }, { packedPos: idxOf(...Q!), dueOffset: 1 }, { packedPos: idxOf(...R!), dueOffset: 1 }];
    // A packedPos outside the column's 98,304 voxels names no voxel: ignored.
    sim.loadTicks(0, 0, [...saved, { packedPos: HEIGHT * 256, dueOffset: 2 }]);
    expect(sim.ticksOf(0, 0)).toEqual(saved);
    expect([sim.pendingCount(), sim.parkedCount(), Array.from(sim.parkedColumns())]).toEqual([0, 3, [colKey(0, 0)]]);
    // Parked until the column may tick: outside the disc they keep their offsets however many ticks run (here up to
    // tick 30, so the resumed offsets, counted from it, read as saved).
    sim.setDisc(40, 0, 2);
    for (let t = 0; t < 30; t++) expect(sim.tick().updates).toBe(0);
    expect(sim.ticksOf(0, 0)).toEqual(saved);
    // In the disc they re-enter the heap at simTick + their offset: Q and R due at the next tick, P four ticks later.
    sim.setDisc(0, 0, 2);
    expect([sim.pendingCount(), sim.parkedCount()]).toEqual([3, 0]);
    expect(sim.ticksOf(0, 0)).toEqual(saved);
    const t0 = sim.simTick;
    const r1 = sim.tick();
    expect([r1.updates, r1.deferred]).toEqual([1, 1]);
    // R, deferred to tick 32, reads 2 from tick 30, below P's 5, so a second save and reload would keep its place
    // before P (Q's write at tick 31 scheduled itself at the next water step, 35, and its rock neighbours, whose pops write
    // nothing).
    const mine = new Set(saved.map((t) => t.packedPos));
    expect(sim.ticksOf(0, 0).filter((t) => mine.has(t.packedPos))).toEqual([
      { packedPos: idxOf(...P!), dueOffset: 5 }, { packedPos: idxOf(...Q!), dueOffset: 5 }, { packedPos: idxOf(...R!), dueOffset: 2 },
    ]);
    runToRest(sim, 20);
    // P, due at the grid tick 35 with Q's re-pop and its rock neighbours, runs at 36: at the cap 1 the neighbour below Q
    // (a lower index) takes tick 35 (rulings R59: Q's write schedules on the grid, where P is due too).
    expect(log.map((e) => [e.tick - t0, idxOf(e.x, e.y, e.z)])).toEqual([[1, idxOf(...Q!)], [2, idxOf(...R!)], [6, idxOf(...P!)]]);
  });

  test('an engine reloaded from its ticks mid-drain runs on as the uninterrupted one, its deferred ticks in their order (the cap 16)', () => {
    // The disc-edge case's lake (1,408 finite eighths in rock over a dry cavern, joined by a hole broken at (40, 9, 4))
    // with the cap 16, so a drain defers ticks every tick. Run B stops at tick 200; a new engine over the same world
    // loads every column's `ticksOf` (as a save and reload would) and runs on to tick 400. A save closes an open step
    // first (the flush's `closeStep`, rulings R59), and so does run A at tick 200, saving without a reload; the reloaded
    // engine's simTick 0 stands for tick 180 (R-b), so it first replays 20 ticks (no `setDisc`: no skip).
    const make = (): SimWorld => {
      const w = createSimWorld({ x0: 0, y0: 0, z0: -16, w: 48, h: 16, d: 48 }, () => STONE);
      for (let x = 2; x <= 45; x++) for (let z = 4; z <= 5; z++) for (let y = 10; y <= 11; y++) w.setBlock(x, y, z, AIR);
      for (let x = 34; x <= 45; x++) for (let z = 4; z <= 5; z++) for (let y = 1; y <= 8; y++) w.setBlock(x, y, z, AIR);
      for (let x = 2; x <= 45; x++) for (let z = 4; z <= 5; z++) for (let y = 10; y <= 11; y++) w.write(x, y, z, (AIR << 8) | (WATER_SOURCE | FLUID_FINITE));
      return w;
    };
    const values = (w: SimWorld): number[] => {
      const out: number[] = [];
      for (let y = 0; y < 16; y++) for (let z = -16; z < 32; z++) for (let x = 0; x < 48; x++) out.push(w.value(x, y, z));
      return out;
    };
    const ticksOfAll = (sim: FluidSim): Array<[number, ReturnType<FluidSim['ticksOf']>]> =>
      Array.from(sim.columnsWithTicks(), (key) => [key, sim.ticksOf(colKeyCx(key), colKeyCz(key))]);
    const a = make();
    const simA = simOf(a, { maxUpdates: 16 });
    edit(a, simA, 40, 9, 4, AIR << 8);
    for (let t = 0; t < 200; t++) simA.tick();
    simA.closeStep();
    for (let t = 0; t < 200; t++) simA.tick();
    const b = make();
    const simB = simOf(b, { maxUpdates: 16 });
    edit(b, simB, 40, 9, 4, AIR << 8);
    let deferred = 0;
    for (let t = 0; t < 200; t++) deferred = simB.tick().deferred;
    expect(deferred, 'the cap deferred ticks at the stop').toBeGreaterThan(0);
    expect(simB.stepOpen, 'the save meets an open step').toBe(true);
    simB.closeStep();
    const saved = ticksOfAll(simB);
    const reloaded = simOf(b, { maxUpdates: 16 });
    for (const [key, ticks] of saved) reloaded.loadTicks(colKeyCx(key), colKeyCz(key), ticks);
    expect(ticksOfAll(reloaded)).toEqual(saved);
    for (let t = 0; t < 200 % CLOCK_BASE_TICKS; t++) expect(reloaded.tick().updates, 'the replay').toBe(0);
    for (let t = 0; t < 200; t++) reloaded.tick();
    expect(simA.pendingCount(), 'still draining at tick 400').toBeGreaterThan(0);
    expect(reloaded.simTick).toBe(220);
    expect(ticksOfAll(reloaded)).toEqual(ticksOfAll(simA));
    expect(b.finiteEighths()).toBe(a.finiteEighths());
    expect(values(b)).toEqual(values(a));
  });

  /** The ticks at which `log`'s pops wrote, offset by `from` (a reloaded engine's simTick restarts at 0). */
  const writeTicks = (log: readonly Logged[], from: number): number[] => log.map((e) => e.tick + from);
  type Saved = ReturnType<FluidSim['ticksOf']>;
  /**
   * Runs `first` (the engine) to simulated tick `end`, with `at(s, sim)` before the tick that reaches s + 1 and the
   * column (0, 0)'s ticks recorded there; at `reloadAt` (null: none) the ticks are saved and `reload(saved)` gives a fresh
   * engine. R-b (rulings R56): that engine's simTick 0 stands for the save's last multiple of 30, so it first replays the
   * ticks since then that its first `setDisc` did not skip (nothing is due in them: no event, no record), then runs on,
   * every event and record at its simulated tick. It may start past the save's tick: the ticks it skips have no event and
   * no record. Returns the ticks the pops wrote at (simulated) and the records by simulated tick.
   */
  const phased = (
    first: FluidSim, logs: readonly [Logged[], Logged[]], end: number, reloadAt: number | null,
    at: (s: number, sim: FluidSim) => void, reload: (saved: Saved) => FluidSim,
  ): { writes: number[]; ticks: Saved[] } => {
    let sim = first;
    let base = 0;
    let reloaded = false;
    const ticks: Saved[] = [];
    for (;;) {
      const s = base + sim.simTick;
      if (s >= end) break;
      if (s === reloadAt && !reloaded) {
        const saved = sim.ticksOf(0, 0);
        sim = reload(saved);
        base = s - (s % CLOCK_BASE_TICKS);
        reloaded = true;
        continue;
      }
      if (!reloaded || s >= reloadAt!) {
        at(s, sim);
        ticks[s] = sim.ticksOf(0, 0);
      }
      sim.tick();
    }
    return { writes: [...writeTicks(logs[0], 0), ...writeTicks(logs[1], reloadAt === null ? 0 : reloadAt - (reloadAt % CLOCK_BASE_TICKS))], ticks };
  };

  test('a disc column that cannot tick at the save: its loaded ticks run down in the heap as the uninterrupted run\'s do, and resume at the same tick', () => {
    // A cell of (0, 0), whose 3 × 3 holds the unpublished (−1, −1): its tick, due at tick 5, runs down in the heap and
    // parks at its pop (remaining 0) until (−1, −1) is Published before tick 8, which runs it. Run B saves at tick 2
    // (offset 5 from tick 0, R-b) and a fresh engine gets the same disc, then loads it (DT1's order): inside the
    // disc, so it runs down from tick 0 as A's does, after the 2 ticks it replays (loaded after the disc: no skip).
    const cell = CELLS.find(([x, , z]) => x >> 4 === 0 && z >> 4 === 0)!;
    const run = (reloadAt: number | null): { writes: number[]; ticks: Saved[] } => {
      const w = cellsWorld([cell]);
      w.unpublish(-1, -1);
      const logA: Logged[] = [];
      const logB: Logged[] = [];
      const sim = simOf(w, { log: logA });
      sim.setDisc(0, 0, 2);
      sim.schedule(cell[0], cell[1], cell[2], 5);
      return phased(sim, [logA, logB], 12, reloadAt, (s) => { if (s === 7) w.publish(-1, -1); }, (saved) => {
        const r = simOf(w, { log: logB });
        r.setDisc(0, 0, 2);
        r.loadTicks(0, 0, saved);
        expect([r.pendingCount(), r.parkedCount()], 'pending, as it was at the save').toEqual([1, 0]);
        return r;
      });
    };
    const a = run(null);
    expect(a.writes).toEqual([8]);
    // Offsets count from the last multiple of 30, 0: 5 until the pop parks it at tick 5 (0).
    expect(a.ticks.slice(2, 6).map((ts) => ts.map((t) => t.dueOffset))).toEqual([[5], [5], [5], [0]]);
    const b = run(2);
    expect(b.writes).toEqual(a.writes);
    expect(b.ticks).toEqual(a.ticks);
  });

  test('a parked column entering the disc where it cannot tick: its ticks run down in the heap and park at their pop, so a reload there resumes them at the same tick', () => {
    // The cell's tick, due 5 ahead, parks with 5 outside the disc (frozen over 2 ticks); the disc comes back at tick 2
    // with (−1, −1) unpublished: the tick enters the heap at 2 + 5 (§7: a column entering the disc), runs down, parks at
    // its pop at tick 7 with 0 and runs at tick 10, (−1, −1) Published before it. Run B saves at tick 4 (offset 7 from
    // tick 0, R-b) and a fresh engine loads it, then gets the same disc (a load, then `view`), which moves its clock to
    // the grid tick 5, past the save's tick: the record of tick 4 is not compared.
    const cell = CELLS.find(([x, , z]) => x >> 4 === 0 && z >> 4 === 0)!;
    const run = (reloadAt: number | null): { writes: number[]; ticks: Saved[] } => {
      const w = cellsWorld([cell]);
      w.unpublish(-1, -1);
      const logA: Logged[] = [];
      const logB: Logged[] = [];
      const sim = simOf(w, { log: logA });
      sim.schedule(cell[0], cell[1], cell[2], 5);
      sim.setDisc(40, 0, 2);
      return phased(sim, [logA, logB], 14, reloadAt, (s, e) => {
        if (s === 2) {
          e.setDisc(0, 0, 2);
          expect([e.pendingCount(), e.parkedCount()], 'in the heap, running down').toEqual([1, 0]);
        }
        if (s === 9) w.publish(-1, -1);
      }, (saved) => {
        const r = simOf(w, { log: logB });
        r.loadTicks(0, 0, saved);
        r.setDisc(0, 0, 2);
        return r;
      });
    };
    const a = run(null);
    expect(a.writes).toEqual([10]);
    // Parked, 5 (frozen); pending from tick 2 at 7, read from tick 0; parked at its pop at 7 (0).
    expect(a.ticks.slice(0, 8).map((ts) => ts.map((t) => t.dueOffset))).toEqual([[5], [5], [7], [7], [7], [7], [7], [0]]);
    const b = run(4);
    expect(b.writes).toEqual(a.writes);
    expect(Object.keys(b.ticks), 'every tick but the skipped 4').toEqual(Object.keys(a.ticks).filter((s) => s !== '4'));
    b.ticks.forEach((ts, s) => expect(ts, `tick ${s}`).toEqual(a.ticks[s]));
  });

  test('R-b: a save at every phase of the grid reloads on the same phase, and the reloaded run equals the uninterrupted one (the cap 16 mid-drain)', () => {
    // The disc-edge lake drained through its hole at the cap 16, so every step spills over; saved at ticks 100 … 104
    // (each phase of the grid, a step open at the save closed first as the flush does), reloaded into a fresh engine
    // whose simTick 0 stands for the save's last multiple of 30 (90): after its replay (no `setDisc`: no skip) it equals
    // the uninterrupted run, which saved at the same tick, through tick 140.
    const make = (): SimWorld => {
      const w = createSimWorld({ x0: 0, y0: 0, z0: -16, w: 48, h: 16, d: 48 }, () => STONE);
      for (let x = 2; x <= 45; x++) for (let z = 4; z <= 5; z++) for (let y = 10; y <= 11; y++) w.setBlock(x, y, z, AIR);
      for (let x = 34; x <= 45; x++) for (let z = 4; z <= 5; z++) for (let y = 1; y <= 8; y++) w.setBlock(x, y, z, AIR);
      for (let x = 2; x <= 45; x++) for (let z = 4; z <= 5; z++) for (let y = 10; y <= 11; y++) w.write(x, y, z, (AIR << 8) | (WATER_SOURCE | FLUID_FINITE));
      return w;
    };
    const values = (w: SimWorld): number[] => {
      const out: number[] = [];
      for (let y = 0; y < 16; y++) for (let z = -16; z < 32; z++) for (let x = 0; x < 48; x++) out.push(w.value(x, y, z));
      return out;
    };
    const ticksOfAll = (sim: FluidSim): Array<[number, ReturnType<FluidSim['ticksOf']>]> =>
      Array.from(sim.columnsWithTicks(), (key) => [key, sim.ticksOf(colKeyCx(key), colKeyCz(key))]);
    let openAtSave = 0;
    for (let save = 100; save < 105; save++) {
      const a = make();
      const simA = simOf(a, { maxUpdates: 16 });
      edit(a, simA, 40, 9, 4, AIR << 8);
      while (simA.simTick < save) simA.tick();
      simA.closeStep();
      while (simA.simTick < 140) simA.tick();
      const b = make();
      const simB = simOf(b, { maxUpdates: 16 });
      edit(b, simB, 40, 9, 4, AIR << 8);
      while (simB.simTick < save) simB.tick();
      if (simB.stepOpen) openAtSave++;
      simB.closeStep();
      const saved = ticksOfAll(simB);
      const reloaded = simOf(b, { maxUpdates: 16 });
      for (const [key, ticks] of saved) reloaded.loadTicks(colKeyCx(key), colKeyCz(key), ticks);
      // The replay of the save's phase: nothing is due before it ends.
      for (let t = 0; t < save % CLOCK_BASE_TICKS; t++) expect(reloaded.tick().updates, `save ${save}: replay`).toBe(0);
      while (90 + reloaded.simTick < 140) reloaded.tick();
      expect(simA.pendingCount(), `save ${save}: still draining`).toBeGreaterThan(0);
      expect(ticksOfAll(reloaded), `save ${save}`).toEqual(ticksOfAll(simA));
      expect(values(b), `save ${save}`).toEqual(values(a));
    }
    expect(openAtSave, 'saves that met an open step').toBeGreaterThan(0);
  });
});

describe('the stepper\'s counters through the engine: absorbed and missing (SP7c §2.2, §3.5; rulings R22)', () => {
  /** The engine's own stepper (not on `FluidSim`): the source its `absorbed` and `missing` delegate to. */
  const stepperOf = (sim: FluidSim): Stepper => (sim as unknown as { readonly stepper: Stepper }).stepper;

  test('finite water falling into permanent water raises absorbed by its eighths, the stepper\'s figure; dropAllTicks keeps it', () => {
    // An untouched sea of sources over the whole plane at y 1 (permanent, the default class); 5/8 placed above it.
    const w = plane();
    for (let z = -16; z < 16; z++) for (let x = -16; x < 16; x++) w.setFluid(x, 1, z, WATER_SOURCE);
    w.generate();
    const sim = simOf(w);
    expect([sim.absorbed, sim.missing]).toEqual([0, 0]);
    edit(w, sim, 0, 2, 0, (AIR << 8) | finite(5));
    runToRest(sim, 100);
    expect(w.value(0, 2, 0), 'absorbed whole: air').toBe(AIR << 8);
    expect([sim.absorbed, sim.missing]).toEqual([5, 0]);
    expect([sim.absorbed, sim.missing], 'the stepper\'s counters').toEqual([stepperOf(sim).absorbed, stepperOf(sim).missing]);
    // Cumulative since the engine was created: a terrain Apply's drop does not reset them.
    sim.dropAllTicks();
    expect([sim.absorbed, sim.missing]).toEqual([5, 0]);
  });

  test('a voxel with no class raises missing, the stepper\'s figure, and parks until it has one', () => {
    const w = plane().setFluid(0, 1, 0, WATER_SOURCE);
    w.generate();
    let cls: number = CLASS_MISSING;
    w.classOf = (x) => (x === 1 ? cls : CLASS_PERMANENT);
    const sim = simOf(w);
    sim.schedule(1, 1, 0, 1);
    expect(sim.tick().changed).toBe(0);
    expect([sim.absorbed, sim.missing]).toEqual([0, 1]);
    expect([sim.absorbed, sim.missing], 'the stepper\'s counters').toEqual([stepperOf(sim).absorbed, stepperOf(sim).missing]);
    // Its tick is kept: parked, counted, and evaluated again at each tick until the class is there.
    expect([sim.parkedCount(), sim.classifyParked, sim.nextDue()]).toEqual([1, 1, 2]);
    sim.tick();
    expect([sim.parkedCount(), sim.missing]).toEqual([1, 2]);
    cls = CLASS_PERMANENT;
    sim.tick();
    expect([sim.parkedCount(), sim.missing, sim.pendingCount()]).toEqual([0, 2, 0]);
  });
});

describe('a flow that turns fed or held wakes what it fed (SP7f spec §7.2; the second review, Task 23e)', () => {
  /**
   * In rock at y 1, along `axis`: the permanent source P at `side` · l, a small one F at −`side` · l, their corridor's
   * middle V = 0 given level l by both, a stream running sideways from V, permanent as P's half: 3 blocks, or with `fall`
   * 2, a fall and 4 more, so that no edit beside V wakes its end by itself. Then a run of 5 is dug at that end. `stone`
   * places a stone beside P, or breaks it; `wet` counts the run's wet voxels. `o`: the engine's options.
   */
  const corridor = (axis: 'x' | 'z', side: -1 | 1, l: number, fall = false, o: Parameters<typeof simOf>[1] = {}) => {
    const at = (t: number, u: number, y = 1): readonly [number, number, number] => (axis === 'z' ? [u, y, t * side] : [t * side, y, u]);
    const w = rock();
    for (let t = 1 - l; t < l; t++) w.setBlock(...at(t, 0), AIR);
    const stream = fall ? [[1, 1], [2, 1], [2, 0], [2, -1], [3, -1], [4, -1], [5, -1], [6, -1]] : [[1, 1], [2, 1], [3, 1]];
    for (const [u, y] of stream) w.setBlock(...at(0, u!, y), AIR);
    const [endU, endY] = stream.at(-1)!;
    w.setFluid(...at(l, 0), WATER_SOURCE).setFluid(...at(-l, 0), WATER_SOURCE);
    w.generate();
    w.classOf = (x, _y, z) => ((axis === 'z' ? z : x) * side < 0 ? CLASS_FINITE : CLASS_PERMANENT);
    expect([-1, 0, 1].map((t) => fluidAt(w, ...at(t, 0))), 'V fed from both sides').toEqual([water(l - 1), water(l), water(l - 1)]);
    const sim = simOf(w, o);
    const dug = [[1, 0], [1, -1], [1, -2], [2, -2], [3, -2]].map(([u, y]) => at(0, endU! + u!, endY! + y!));
    for (const p of dug) edit(w, sim, ...p, AIR << 8);
    runToRest(sim, 500);
    return {
      w, sim, at,
      stone: (there: boolean): void => { edit(w, sim, ...at(l - 1, 0), (there ? STONE : AIR) << 8); },
      wet: (): number => dug.filter((p) => isWater(fluidAt(w, ...p))).length,
    };
  };

  /** The voxels of `w`'s band the permanent rule would change now: 0 when nothing lost a wake-up. */
  const left = (w: SimWorld): number => {
    const s = createStepper(engineWorld(w), w.classOf) as unknown as { beginTick: Stepper['beginTick']; nextOf(x: number, y: number, z: number, v: number): number };
    s.beginTick(w.snapshot());
    const b = w.box;
    let n = 0;
    for (let y = b.y0; y < b.y0 + b.h; y++) for (let z = b.z0; z < b.z0 + b.d; z++) for (let x = b.x0; x < b.x0 + b.w; x++) {
      const v = w.value(x, y, z);
      if (s.nextOf(x, y, z, v) !== v) n++;
    }
    return n;
  };

  /** The run's wet voxels at the start, with a stone beside P and with it broken; each time at rest, no wake-up lost. */
  const dugAndRestored = (axis: 'x' | 'z', side: -1 | 1, l: number): number[] => {
    const c = corridor(axis, side, l);
    const out = [c.wet()];
    for (const there of [true, false]) {
      c.stone(there);
      runToRest(c.sim, 2_000);
      expect([c.sim.pendingCount(), c.sim.parkedCount(), left(c.w)], `${axis} ${side}, level ${l}, stone ${there}`).toEqual([0, 0, 0]);
      out.push(c.wet());
    }
    return out;
  };

  test('its feeder changing in the step it is due in: P on the −z and −x sides, levels 2 and 3', () => {
    // An edit beside P wakes V and its feeder for the same step, and the feeder orders before V: V reads the step's start.
    for (const axis of ['z', 'x'] as const) for (const l of [2, 3]) expect(dugAndRestored(axis, -1, l), `${axis}, level ${l}`).toEqual([5, 0, 5]);
  });

  test('the small water that held it gone by the time it is fed again: P on the +z and +x sides, level 3', () => {
    for (const axis of ['z', 'x'] as const) expect(dugAndRestored(axis, 1, 3), axis).toEqual([5, 0, 5]);
  });

  test('the small water that held it walled in the step before it is fed again', () => {
    for (const axis of ['z', 'x'] as const) for (const side of [-1, 1] as const) for (const l of [2, 3]) {
      const c = corridor(axis, side, l, true);
      expect(c.wet()).toBe(5);
      c.stone(true);
      runToRest(c.sim, 2_000);
      expect(c.wet(), 'held, it feeds nothing').toBe(0);
      // Broken, P's water is beside V after l - 1 steps; before the next one, the small water beside V is walled.
      c.stone(false);
      while (!isWater(fluidAt(c.w, ...c.at(1, 0)))) c.sim.tick();
      edit(c.w, c.sim, ...c.at(-1, 0), STONE << 8);
      runToRest(c.sim, 2_000);
      expect([c.wet(), c.sim.parkedCount(), left(c.w)], `${axis} ${side}, level ${l}`).toEqual([5, 0, 0]);
    }
  });

  test('a held flow that changes its byte and still gives those below it theirs', () => {
    // V (0, 4, 0) falls from the small source above it, the permanent source P (−1, 4, 0) beside it; from V a fall to y 1
    // and a stream x 1 … 3. The run dug at its end is dry, V being held.
    const w = rock();
    for (let y = 1; y <= 4; y++) w.setBlock(0, y, 0, AIR);
    for (let x = 1; x <= 3; x++) w.setBlock(x, 1, 0, AIR);
    w.setFluid(0, 5, 0, WATER_SOURCE).setFluid(-1, 4, 0, WATER_SOURCE);
    w.generate();
    w.classOf = (_x, y) => (y === 5 ? CLASS_FINITE : CLASS_PERMANENT);
    const fall = packFluid(FLUID_WATER, 0, true, false);
    expect([fluidAt(w, 0, 4, 0), fluidAt(w, 3, 1, 0)]).toEqual([fall, water(3)]);
    const sim = simOf(w);
    const wet = (): boolean[] => [4, 5].map((x) => isWater(fluidAt(w, x, 1, 0)));
    for (const x of [4, 5]) edit(w, sim, x, 1, 0, AIR << 8);
    runToRest(sim, 500);
    expect(wet(), 'held').toEqual([false, false]);
    // The small source walled: V has its water from P, at level 1, and the falls below it, as generated, feed.
    edit(w, sim, 0, 5, 0, STONE << 8);
    runToRest(sim, 500);
    expect([fluidAt(w, 0, 4, 0), fluidAt(w, 0, 3, 0), ...wet(), left(w)]).toEqual([water(1), fall, true, true, 0]);
  });

  test('a held flow that takes a fuller permanent water feeds those below it again', () => {
    // At y 6, V (0, 6, 0) at level 3 between P and the small F, 3 blocks away along z; it falls to a stream x 1 … 4 at
    // y 1, with a run of 3 dug at its end. A stone beside P: V is held, the run dries. Then the rock between V and a second
    // permanent source, (−2, 6, 0), is broken: V takes level 2, and its falls, as they were, feed.
    for (const side of [-1, 1]) {
      const w = rock();
      for (let z = -2; z <= 2; z++) w.setBlock(0, 6, z, AIR);
      for (let y = 1; y < 6; y++) w.setBlock(0, y, 0, AIR);
      for (let x = 1; x <= 4; x++) w.setBlock(x, 1, 0, AIR);
      w.setFluid(0, 6, 3 * side, WATER_SOURCE).setFluid(0, 6, -3 * side, WATER_SOURCE).setFluid(-2, 6, 0, WATER_SOURCE);
      w.generate();
      w.classOf = (_x, _y, z) => (z * side < 0 ? CLASS_FINITE : CLASS_PERMANENT);
      expect([fluidAt(w, 0, 6, 0), fluidAt(w, 4, 1, 0)]).toEqual([water(3), water(4)]);
      const sim = simOf(w);
      const run = (): number[] => [5, 6, 7].map((x) => fluidAt(w, x, 1, 0));
      for (const x of [5, 6, 7]) edit(w, sim, x, 1, 0, AIR << 8);
      runToRest(sim, 500);
      expect(run()).toEqual([water(5), water(6), water(7)]);
      edit(w, sim, 0, 6, 2 * side, STONE << 8);
      runToRest(sim, 500);
      expect([fluidAt(w, 0, 6, 0), ...run()], `P at z ${3 * side}: held`).toEqual([water(3), 0, 0, 0]);
      edit(w, sim, -1, 6, 0, AIR << 8);
      runToRest(sim, 500);
      expect([fluidAt(w, 0, 6, 0), ...run(), left(w)], `P at z ${3 * side}: fed`).toEqual([water(2), water(5), water(6), water(7), 0]);
    }
  });

  test('a wake-up taken in outlives the ticks its step spends with the store full', () => {
    // The cap leaves V due at the step's later ticks, after the feeder that changed; one of those ticks is not reserved.
    for (const l of [2, 3]) for (const cap of [1, 2, 3, 4]) for (const full of [1, 2, 3]) {
      const c = corridor('z', -1, l, false, { maxUpdates: cap });
      const out = [c.wet()];
      for (const there of [true, false]) {
        c.stone(there);
        for (let t = 0; t < 4_000 && c.sim.pendingCount() > 0; t++) c.sim.tick((c.sim.simTick + 1) % 5 !== full);
        out.push(c.wet());
      }
      expect([...out, c.sim.pendingCount(), left(c.w)], `level ${l}, cap ${cap}, full at ${full}`).toEqual([5, 0, 5, 0, 0]);
    }
  });

  test('a wake-up taken in outlives a park inside its step', () => {
    // P's stone broken, its voxel (0, 1, −1) feeds V (0, 1, 0) at the step's first tick. V is parked already then, or parks
    // then at its pop, its column being unable to tick, or parks then evaluated, its class missing; it comes back at the
    // second tick, the step still open over other ticks.
    for (const how of ['before', 'popped', 'evaluated'] as const) {
      let there = true;
      const c = corridor('z', -1, 2, false, {
        maxUpdates: 8, classReady: (cx, cz) => there || how === 'evaluated' || cx !== 0 || cz !== 0,
        lacked: () => colKey(9, 0), decorated: () => there,
        classOf: (x, y, z) => (z > 0 ? CLASS_FINITE : there || how !== 'evaluated' || x !== 0 || y !== 1 || z !== 0 ? CLASS_PERMANENT : CLASS_MISSING),
      });
      c.stone(true);
      runToRest(c.sim, 2_000);
      expect(c.wet(), 'held, it feeds nothing').toBe(0);
      while (c.sim.simTick % 5 !== 0) c.sim.tick();
      there = false;
      if (how === 'before') {
        c.sim.schedule(0, 1, 0, 1);
        c.sim.tick();
        expect(c.sim.parkedCount(), 'V parked before').toBe(1);
      }
      c.stone(false);
      for (let i = 0; i < 24; i++) c.sim.schedule(i & 15, 10 + (i >> 4), 24);
      do c.sim.tick(); while (c.sim.simTick % 5 !== 0);
      expect([isWater(fluidAt(c.w, 0, 1, -1)), c.sim.stepOpen], `${how}: P's water back, the step open`).toEqual([true, true]);
      expect(c.sim.parkedCount(), `${how}: V parked`).toBeGreaterThan(0);
      there = true;
      runToRest(c.sim, 2_000);
      expect([c.wet(), c.sim.pendingCount(), c.sim.parkedCount(), left(c.w)], how).toEqual([5, 0, 0, 0]);
    }
  });

  /**
   * As above, V falling from a small source with the permanent P beside it; its stream runs east from (15, 17), a fall of
   * 1 every 5 blocks, into column 3, dug on by 3 at its end. `one`: V (15, 20, 0). `wide`: all of it two blocks wide, z 0
   * and 1, so two such flows side by side. `into one`: they stand at z −1 and 1, and both feed the flow at z 0 between
   * them. In the rock past the last V, three blocks on, one more permanent source (z `beside` + 2). `away`: columns x ≥ 3 are not Published. `marks` counts the `markDirty` calls.
   */
  const waiting = (layout: 'one' | 'wide' | 'into one') => {
    const [vs, zs] = { one: [[0], [0]], wide: [[0, 1], [0, 1]], 'into one': [[-1, 1], [0]] }[layout] as [number[], number[]];
    const w = createSimWorld({ x0: -32, y0: 0, z0: -64, w: 128, h: 24, d: 128 }, () => STONE);
    for (const z of vs) w.setBlock(15, 20, z, AIR);
    let [x, y] = [15, 17];
    for (const z of zs) for (let vy = 17; vy <= 20; vy++) w.setBlock(15, vy, z, AIR);
    for (; x < 50; x += 5, y--) for (const z of zs) {
      for (let i = 1; i <= 5; i++) w.setBlock(x + i, y, z, AIR);
      w.setBlock(x + 5, y - 1, z, AIR);
    }
    for (const z of vs) w.setFluid(15, 21, z, WATER_SOURCE).setFluid(14, 20, z, WATER_SOURCE);
    const beside = vs.at(-1)! + 1;
    w.setFluid(15, 20, beside + 2, WATER_SOURCE);
    w.generate();
    w.classOf = (_x, vy) => (vy === 21 ? CLASS_FINITE : CLASS_PERMANENT);
    const base = engineWorld(w);
    const c = { away: false, marks: 0 };
    const gone = (cx: number): boolean => c.away && cx >= 3;
    const sim = simOf(w, {
      world: { ...base, published: (cx, cz) => !gone(cx) && base.published(cx, cz), value: (vx, vy, vz) => (gone(vx >> 4) ? -1 : base.value(vx, vy, vz)) },
      markDirty: () => { c.marks++; },
    });
    const wet = (): number => zs.flatMap((z) => [1, 2, 3].map((i) => fluidAt(w, x + i, y, z))).filter(isWater).length;
    for (const z of zs) for (const i of [1, 2, 3]) edit(w, sim, x + i, y, z, AIR << 8);
    runToRest(sim, 500);
    expect(wet(), 'held, it feeds nothing').toBe(0);
    return {
      w, sim, c, wet, zs, beside, dug: 3 * zs.length,
      v: (): number[] => vs.map((z) => fluidAt(w, 15, 20, z)),
      wall: (): void => { for (const z of vs) edit(w, sim, 15, 21, z, STONE << 8); },
      /** Ticks until nothing is left to do, at most 2,000, each column's ticks saved after each. */
      rest: (): void => {
        for (let t = 0; t < 2_000 && sim.nextDue() !== -1; t++) {
          sim.tick();
          ticksSave(sim, layout);
        }
        expect([sim.pendingCount(), sim.parkedCount(), left(w)], layout).toEqual([0, 0, 0]);
      },
    };
  };
  const FALL = packFluid(FLUID_WATER, 0, true, false);
  const LAYOUTS = ['one', 'wide', 'into one'] as const;

  test('a held flow about to change its byte waits for the data its joint lacks, then changes and wakes what it fed; it is never pending and parked at once', () => {
    for (const layout of LAYOUTS) {
      const [stays, leaves] = [false, true].map((away) => {
        const s = waiting(layout);
        s.c.away = away;
        s.wall();
        if (away) {
          for (let t = 0; t < 60; t++) {
            s.sim.tick();
            ticksSave(s.sim, layout);
          }
          expect(s.v().every((b) => b === FALL), `${layout}: V waits as it was`).toBe(true);
          expect([0, -1].flatMap((cz) => s.sim.ticksOf(0, cz)).length, `${layout}: they wait`).toBe(s.v().length);
          s.c.away = false;
        }
        s.rest();
        expect(s.v().every((b) => b === water(1)), layout).toBe(true);
        expect(s.wet(), layout).toBe(s.dug);
        return s.w;
      });
      expect(sameValues(stays!, leaves!), `${layout}: the end`).toBe(true);
    }
  });

  /** The updates and the `markDirty` calls of `n` ticks of `s`. */
  const work = (s: ReturnType<typeof waiting>, n: number): number[] => {
    s.c.marks = 0;
    let updates = 0;
    for (let t = 0; t < n; t++) {
      updates += s.sim.tick().updates;
      ticksSave(s.sim, 'asleep');
    }
    return [updates, s.c.marks];
  };

  test('flows that wait leave each other asleep; an edit, a change beside them and the column still wake them', () => {
    // While the column is away: nothing; the fall cut two blocks below V; the rock from the third source to V dug, so
    // that its water comes to stand beside V. The cut is freed only once the column is back: freed before, `one` and
    // `wide` end dry, a known limit (docs/backlog.md, "A wake lost while a column is unloaded").
    for (const layout of LAYOUTS) for (const how of ['nothing', 'cut', 'dug'] as const) {
      const name = `${layout}, ${how}`;
      const cut = layout === 'into one' ? 19 : 18;
      const [stays, leaves] = [false, true].map((away) => {
        const s = waiting(layout);
        s.c.away = away;
        s.wall();
        work(s, 40);
        if (away) expect(work(s, 100), `${name}: at rest`).toEqual([0, 0]);
        if (how === 'cut') {
          for (const z of s.zs) edit(s.w, s.sim, 15, cut, z, STONE << 8);
          work(s, 40);
          // Its joint ends at the stone now, so nothing is missing for it.
          expect(s.v().every((b) => b === water(1)), `${name}: they change`).toBe(true);
        } else if (how === 'dug') {
          for (const z of [s.beside, s.beside + 1]) edit(s.w, s.sim, 15, 20, z, AIR << 8);
          if (away) {
            // The edit beside V has it look again, waiting still; then it sleeps until the water stands beside it.
            let missing = s.sim.missing;
            const updates = [work(s, 1)[0]!];
            expect(s.sim.missing, `${name}: the edit wakes V`).toBeGreaterThan(missing);
            for (let t = 0; t < 40 && !isWater(fluidAt(s.w, 15, 20, s.beside)); t++) updates.push(work(s, 1)[0]!);
            expect(updates.slice(-4, -1), `${name}: V asleep before the water comes`).toEqual([0, 0, 0]);
            missing = s.sim.missing;
            expect([work(s, 1)[0], s.sim.missing - missing], `${name}: the water wakes V, alone`).toEqual([1, 1]);
          }
          work(s, 40);
          expect(fluidAt(s.w, 15, 20, s.beside), name).toBe(water(2));
        }
        if (away) {
          work(s, 60);
          expect(work(s, 100), `${name}: at rest again`).toEqual([0, 0]);
          s.c.away = false;
        }
        s.rest();
        if (how === 'cut') for (const z of s.zs) edit(s.w, s.sim, 15, cut, z, AIR << 8);
        s.rest();
        expect(s.wet(), name).toBe(s.dug);
        return s.w;
      });
      expect(sameValues(stays!, leaves!), `${name}: the end`).toBe(true);
    }
  });

  test('a voxel asleep whose next value has moved is woken by the flow that finds it so, though both still wait', () => {
    // W (0, 1, 0), level 1, between the small source F (0, 1, 1) and a fall U (0, 1, −1) whose class column (9, 0)
    // decides; its stream runs east, the class of (3, 1, 0) column (8, 0)'s. S, dug beside (2, 1, 0), waits for (9, 0) as W
    // does. West of W, dug too, a fall comes down once the far end of its channel is dug: too far to wake W or S by itself.
    const w = rock();
    for (let x = 0; x <= 5; x++) w.setBlock(x, 1, 0, AIR);
    for (let x = -6; x <= -1; x++) w.setBlock(x, 2, 0, AIR);
    w.setFluid(0, 1, 1, WATER_SOURCE).setFluid(0, 2, -1, WATER_SOURCE).setBlock(0, 1, -1, AIR).setFluid(-8, 2, 0, WATER_SOURCE);
    w.generate();
    expect([fluidAt(w, 0, 1, -1), fluidAt(w, 0, 1, 0), fluidAt(w, 2, 1, 0), fluidAt(w, -1, 2, 0)]).toEqual([FALL, water(1), water(3), 0]);
    const there = new Set<number>();
    let lacked = NaN;
    const known = (column: number): number => {
      if (there.has(column)) return CLASS_PERMANENT;
      lacked = column;
      return CLASS_MISSING;
    };
    w.classOf = (x, _y, z) => (z === 1 ? CLASS_FINITE : z === -1 ? known(colKey(9, 0)) : x === 3 ? known(colKey(8, 0)) : CLASS_PERMANENT);
    const sim = simOf(w, { lacked: () => lacked, decorated: (cx, cz) => there.has(colKey(cx, cz)) });
    const ticks = (n: number): void => { for (let t = 0; t < n; t++) sim.tick(); };
    edit(w, sim, 2, 1, 1, AIR << 8);
    edit(w, sim, -1, 1, 0, AIR << 8);
    ticks(40);
    expect([fluidAt(w, 2, 1, 1), sim.pendingCount(), sim.tick().updates], 'S waits').toEqual([0, 0, 0]);
    // The fall west of W gives it its own level, so W feeds whatever U is; for its joint it waits for (8, 0) alone.
    edit(w, sim, -7, 2, 0, AIR << 8);
    ticks(100);
    expect([fluidAt(w, -1, 1, 0), fluidAt(w, 2, 1, 1), sim.pendingCount(), sim.tick().updates], 'S fed').toEqual([FALL, water(4), 0, 0]);
    expect(sim.parkedCount(), 'W still waits').toBeGreaterThan(0);
    there.add(colKey(9, 0)).add(colKey(8, 0));
    for (let t = 0; t < 500 && sim.nextDue() !== -1; t++) sim.tick();
    expect([sim.nextDue(), sim.parkedCount(), left(w)]).toEqual([-1, 0, 0]);
  });

  test('small random worlds, one column gone and back: no voxel has two ticks, the worlds rest while it is away, and no wake-up is lost', () => {
    const WORLDS = 120;
    const REST = 1_500;
    const rnd = lcg(1);
    const draw = (n: number): number => Math.floor(rnd() * n);
    let waited = 0;
    for (let n = 0; n < WORLDS; n++) {
      // Layers of holes and of rooms, x −8 … 7 and z 0 … 4; one or two pairs of cells side by side, each cell under a
      // small source and beside a permanent one. The class of the water of column (0, 0) is not known while the column is away.
      const w = createSimWorld({ x0: -16, y0: 0, z0: -16, w: 32, h: 12, d: 32 }, () => STONE);
      const open = 45 + draw(45);
      const hole = 8 + draw(25);
      for (let y = 1; y <= 9; y++) for (let z = 0; z < 5; z++) for (let x = -8; x < 8; x++) if (draw(100) < (y % 3 === 0 ? hole : open)) w.setBlock(x, y, z, AIR);
      const small: Array<readonly [number, number, number]> = [];
      const lasting: Array<readonly [number, number, number]> = [];
      for (let k = 1 + draw(2); k > 0; k--) {
        const [x, y, z, west] = [draw(12) - 7, 3 + draw(6), 1 + draw(2), draw(2) === 0];
        for (const vz of [z, z + 1]) {
          w.setBlock(x, y, vz, AIR);
          small.push([x, y + 1, vz]);
          lasting.push(west ? [x - 1, y, vz] : [x, y, vz === z ? z - 1 : z + 2]);
        }
      }
      for (const p of [...lasting, ...small]) w.setFluid(...p, WATER_SOURCE);
      const is = (l: typeof small, x: number, y: number, z: number): boolean => l.some((p) => p[0] === x && p[1] === y && p[2] === z);
      // Permanent: what the permanent sources alone would generate.
      w.generate(Int32Array.from(lasting.filter((p) => !is(small, ...p)), (p) => w.proto.key(...p)));
      const alone = w.snapshot();
      w.generate();
      w.classOf = (x, y, z) => (is(small, x, y, z) || alone.valueAt(x, y, z) !== w.generated(x, y, z) ? CLASS_FINITE : CLASS_PERMANENT);
      let away = false;
      let marks = 0;
      const sim = simOf(w, {
        classOf: (x, y, z) => (away && x >= 0 ? CLASS_MISSING : w.classOf(x, y, z)), lacked: () => colKey(0, 0), decorated: () => !away,
        markDirty: () => { marks++; },
      });
      const tick = (): number => {
        const { updates } = sim.tick();
        ticksSave(sim, `world ${n}`);
        return updates;
      };
      let eighths = w.finiteEighths();
      const set = (x: number, y: number, z: number, state: number): void => {
        const before = w.finiteEighths();
        edit(w, sim, x, y, z, state << 8);
        eighths += w.finiteEighths() - before;
      };
      const walls: Array<readonly [number, number, number]> = [];
      for (let e = 0; e < 6; e++) {
        away = draw(3) !== 0;
        const op = draw(4);
        if (op === 0 && walls.length > 0) set(...walls.pop()!, AIR);
        else if (op <= 2) {
          // A pair's small sources, or one source.
          const k = draw(small.length);
          for (const wall of draw(2) === 0 ? [small[k & ~1]!, small[k | 1]!] : [[small, lasting][draw(2)]![k]!]) {
            set(...wall, STONE);
            walls.push(wall);
          }
        } else {
          const [x, y, z] = [draw(14) - 7, 1 + draw(8), draw(5)];
          for (let i = 0; i < 3; i++) if (w.value(Math.min(x + i, 7), y, z) === STONE << 8) set(Math.min(x + i, 7), y, z, AIR);
        }
        for (let t = draw(50); t > 0; t--) tick();
      }
      // Away for long: at rest within `REST` ticks, it takes no update and marks nothing.
      away = true;
      let quiet = 0;
      for (let t = 0; t < REST && quiet < 10; t++) {
        marks = 0;
        quiet = tick() === 0 && marks === 0 ? quiet + 1 : 0;
      }
      expect(quiet, `world ${n}: at rest while the column is away`).toBe(10);
      if (sim.parkedCount() > 0) waited++;
      away = false;
      for (let t = 0; t < REST && sim.nextDue() !== -1; t++) tick();
      expect([sim.nextDue(), sim.parkedCount(), left(w)], `world ${n}: at rest`).toEqual([-1, 0, 0]);
      expect(w.finiteEighths() + sim.absorbed, `world ${n}: eighths`).toBe(eighths);
    }
    expect(waited).toBeGreaterThan(WORLDS / 2);
  });
});

describe('small water on a flow whose class is missing (SP7f spec §7.2; the second review, Task 23e)', () => {
  /**
   * In rock: a source at (65, 72, 8) in column (4, 0), its stream west to (15, 56, 8) in C = (0, 0), a fall of 2 every 6
   * blocks. Over that end a shaft of 1 × 1, or with `open` a floor of 7 blocks at y 57. `small`: the source lies open
   * above, so the whole stream is small water; else it is a spring's. The rings round C as the game has them: Published
   * to 2 columns, decorated to 3, until `arrive`.
   */
  const farStream = (small: boolean, open: boolean, late: boolean) => {
    const w = createSimWorld({ x0: -64, y0: 52, z0: -96, w: 208, h: 24, d: 208 }, () => STONE);
    w.setFluid(65, 72, 8, WATER_SOURCE);
    if (small) w.setBlock(65, 73, 8, AIR);
    for (let x = 65, y = 72; x > 15; y -= 2) {
      const to = Math.max(15, x - 6);
      for (let i = to; i < x || (i === x && y !== 72); i++) w.setBlock(i, y, 8, AIR);
      if (to > 15) w.setBlock(to, y - 1, 8, AIR);
      x = to;
    }
    for (let x = open ? 9 : 15; x <= 15; x++) for (let y = 57; y <= 60; y++) w.setBlock(x, y, 8, AIR);
    w.generate();
    const views = w.columnViews();
    let away = late;
    const ring = (cx: number, cz: number): number => Math.max(Math.abs(cx), Math.abs(cz));
    const decorated = (cx: number, cz: number): boolean => !away || ring(cx, cz) <= 3;
    const p = createPermanence({
      ...views, decorated, generated: (cx, cz) => (decorated(cx, cz) ? views.generated(cx, cz) : views.proto(cx, cz)),
      sample: uniformSample({ lakeMask: 1, surfaceWaterLevel: 120 }),
    });
    w.classOf = (x, y, z) => p.classOf(x, y, z);
    const base = engineWorld(w);
    const log: Logged[] = [];
    const sim = simOf(w, {
      log, classOf: p.classOf, lacked: () => p.lacked, decorated, classReady: p.tickReady, classes: p, openWater: p.openWater,
      world: { ...base, published: (cx, cz) => (!away || ring(cx, cz) <= 2) && base.published(cx, cz) },
    });
    return { w, sim, log, arrive: () => { away = false; } };
  };

  test('it waits where it is while the source\'s column is away, then ends as with the class known from the start', () => {
    for (const small of [false, true]) for (const open of [false, true]) {
      const name = `${small ? 'small' : 'permanent'} stream, ${open ? 'open floor' : 'shaft'}`;
      const [known, late] = [false, true].map((away) => {
        const s = farStream(small, open, away);
        expect(fluidAt(s.w, 15, 56, 8), `${name}: its end`).toBe(water(2));
        edit(s.w, s.sim, 15, 57, 8, (AIR << 8) | finite(5));
        return s;
      });
      const start = known!.w.finiteEighths();
      for (let t = 0; t < 50; t++) late!.sim.tick();
      expect(late!.log, `${name}: nothing moves`).toEqual([]);
      expect(fluidAt(late!.w, 15, 57, 8)).toBe(finite(5));
      expect([late!.sim.pendingCount(), late!.sim.tick().updates], `${name}: it sleeps`).toEqual([0, 0]);
      expect(late!.sim.ticksOf(0, 0).map((t) => t.packedPos), 'the small water itself').toContain(((57 - MIN_Y) << 8) | (8 << 4) | 15);
      late!.arrive();
      for (const s of [known!, late!]) {
        for (let t = 0; t < 2_000 && s.sim.nextDue() !== -1; t++) s.sim.tick();
        expect([s.sim.pendingCount(), s.sim.parkedCount()], name).toEqual([0, 0]);
        expect(s.w.finiteEighths() + s.sim.absorbed, `${name}: eighths`).toBe(start);
      }
      expect(late!.sim.absorbed, name).toBe(known!.sim.absorbed);
      expect(sameValues(late!.w, known!.w), `${name}: the end`).toBe(true);
      expect(known!.log.length, name).toBeGreaterThan(0);
    }
  });

  /**
   * `cells` carved in `rock()`, water with bit 7 clear at `unknown` (byte, generated), its class missing; finite water
   * of n eighths at (0, 1, 0), which steps once. The engine's writes and parked count.
   */
  const stepOnce = (cells: ReadonlyArray<readonly [number, number, number]>, unknown: ReadonlyArray<readonly [number, number, number, number]>, n: number) => {
    const w = rock();
    for (const c of cells) w.setBlock(...c, AIR);
    for (const [x, y, z, byte] of unknown) w.setFluid(x, y, z, byte);
    w.write(0, 1, 0, (AIR << 8) | finite(n));
    w.classOf = () => CLASS_MISSING;
    const log: Logged[] = [];
    const sim = simOf(w, { log, lacked: () => colKey(9, 0), decorated: () => false });
    sim.schedule(0, 1, 0, 1);
    sim.tick();
    return { writes: log.map((l) => [l.x, l.y, l.z]), waits: sim.parkedCount(), missing: sim.missing };
  };
  const waits = { writes: [], waits: 1, missing: 1 };
  const FULL = packFluid(FLUID_WATER, 0, true, false);

  test('a class that could decide the move is met before anything is written', () => {
    // It would fall 5/8 into the small water below, whose side water (1, 1, 0) of unknown class could take a share.
    const w = rock();
    w.setBlock(0, 1, 0, AIR).setBlock(0, 0, 0, AIR).setFluid(1, 1, 0, water(7));
    w.write(0, 1, 0, (AIR << 8) | finite(8));
    w.write(0, 0, 0, (AIR << 8) | finite(3));
    w.classOf = () => CLASS_MISSING;
    const log: Logged[] = [];
    const sim = simOf(w, { log, lacked: () => colKey(9, 0), decorated: () => false });
    sim.schedule(0, 1, 0, 1);
    sim.tick();
    expect([log, sim.parkedCount(), sim.missing, sim.absorbed]).toEqual([[], 1, 1, 0]);
    // Below it; beside it; and the room two blocks on, which would name the side it goes to.
    expect(stepOnce([[0, 1, 0]], [[0, 0, 0, water(3)]], 1), 'below').toEqual(waits);
    expect(stepOnce([[0, 1, 0]], [[1, 1, 0, water(6)]], 5), 'beside').toEqual(waits);
    expect(stepOnce([[-1, 1, 0], [0, 1, 0], [1, 1, 0], [2, 1, 0]], [[2, 0, 0, FULL]], 3), 'room').toEqual(waits);
  });

  test('a class that cannot matter to the move does not hold it', () => {
    // Water below 8/8 two blocks down: room for what falls, whatever its class.
    expect(stepOnce([[0, 1, 0], [0, 0, 0]], [[0, -1, 0, water(2)]], 5), 'two below').toEqual({ writes: [[0, 0, 0], [0, 1, 0]], waits: 0, missing: 0 });
    // One way only: it goes there whether there is room past it or not.
    expect(stepOnce([[0, 1, 0], [1, 1, 0], [2, 1, 0]], [[2, 0, 0, FULL]], 3), 'one way').toEqual({ writes: [[1, 1, 0], [0, 1, 0]], waits: 0, missing: 0 });
    // An eighth never shares.
    expect(stepOnce([[0, 1, 0], [1, 1, 0], [2, 1, 0]], [[2, 0, 0, FULL]], 1).waits, 'an eighth').toBe(0);
  });
});

describe('water that waits for a column (SP7f rulings R47)', () => {
  test('300 voxels whose class needs a proto that is not there do not delay other due water by one tick', () => {
    // Sources on the plane whose classes a far column's proto decides, (9, 0); over the cap (256), they take two ticks.
    const w = plane();
    const asking: Array<readonly [number, number, number]> = [];
    for (let z = -16; z < 16 && asking.length < 300; z++) for (let x = -16; x < 16 && asking.length < 300; x++) asking.push([x, 1, z]);
    for (const p of asking) w.setFluid(...p, WATER_SOURCE);
    // Other water, popped after all of them: a finite eighth that lands.
    w.write(15, 1, 15, LANDING_EIGHTH);
    const far = colKey(9, 0);
    const world = engineWorld(w);
    world.noProto.add(far);
    w.classOf = () => (world.noProto.has(far) ? CLASS_MISSING : CLASS_PERMANENT);
    const sim = simOf(w, { world, classOf: w.classOf, lacked: () => far });
    for (const p of asking) sim.schedule(...p, 1);
    expect([sim.tick().updates, sim.tick().updates, sim.parkedCount()]).toEqual([256, 44, 300]);
    sim.schedule(15, 1, 15, 1);
    const r = sim.tick();
    expect([r.updates, r.changed, r.deferred, sim.parkedCount()], 'the other water, at its tick').toEqual([1, 1, 0, 300]);
    // The proto comes: all of them, at the next tick's start.
    world.noProto.delete(far);
    const back = sim.tick();
    expect([back.updates, back.deferred]).toEqual([256, 44]);
    runToRest(sim, 100);
    expect([sim.parkedCount(), sim.nextDue()]).toEqual([0, -1]);
  });

  test('water whose class waits for a column\'s decoration sleeps while only its proto is there, and wakes when it is decorated (Task 23a)', () => {
    // A source on the plane whose class a far column decides, (9, 0): its proto is there (the engine world answers
    // every column outside the box), its decoration not yet.
    const w = plane();
    w.setFluid(0, 1, 0, WATER_SOURCE);
    const far = colKey(9, 0);
    const undecorated = new Set([far]);
    w.classOf = () => (undecorated.has(far) ? CLASS_MISSING : CLASS_PERMANENT);
    const sim = simOf(w, { classOf: w.classOf, lacked: () => far, decorated: (cx, cz) => !undecorated.has(colKey(cx, cz)) });
    sim.schedule(0, 1, 0, 1);
    expect([sim.tick().updates, sim.parkedCount(), sim.missing]).toEqual([1, 1, 1]);
    // The proto alone wakes nothing: no update, no evaluation, tick after tick.
    for (let t = 0; t < 3; t++) expect(sim.tick().updates, `tick ${t}`).toBe(0);
    expect([sim.parkedCount(), sim.missing]).toEqual([1, 1]);
    // D runs on (9, 0): at the next tick's start it wakes and takes its class.
    undecorated.clear();
    expect(sim.tick().updates).toBe(1);
    runToRest(sim, 100);
    expect([sim.parkedCount(), sim.missing]).toEqual([0, 1]);
  });
});

describe('the held tick: a resumable search counted per tick (SP7c §2.3, Task 40a)', () => {
  /**
   * A closed flooded cave of tagged water (x −6 … 5, z −2 … 1, y 4 … 7: four columns, no open water anywhere, so its
   * columns' searches classify it finite) and a dry cave east of it (x 7 … 30, z −2 … 1, y 1 … 6), the stone wall
   * between them at x 6, in rock over a 7 × 7-column box (so every column a tick reads has its window inside), classified
   * by a fresh classifier over the box's views.
   */
  const floodedCave = (): { w: SimWorld; p: Permanence } => {
    const w = createSimWorld({ x0: -48, y0: 0, z0: -48, w: 112, h: 16, d: 112 }, () => STONE);
    for (let y = 4; y <= 7; y++) for (let z = -2; z <= 1; z++) for (let x = -6; x <= 5; x++) w.setFluid(x, y, z, WATER_SOURCE).setCave(x, y, z, CAVE_KIND.cheese);
    for (let y = 1; y <= 6; y++) for (let z = -2; z <= 1; z++) for (let x = 7; x <= 30; x++) w.setBlock(x, y, z, AIR);
    const p = createPermanence({ ...w.columnViews(), sample: uniformSample({ lakeMask: 0, surfaceWaterLevel: 63 }) });
    w.classOf = (x, y, z) => p.classOf(x, y, z);
    return { w, p };
  };
  /** FNV-1a over the box's band: every voxel's value and DiffStore entry (the entry rule modulo bit 7). */
  const worldHash = (w: SimWorld): number => {
    let h = 0x811c9dc5;
    const b = w.box;
    for (let y = b.y0; y < b.y0 + b.h; y++) for (let z = b.z0; z < b.z0 + b.d; z++) for (let x = b.x0; x < b.x0 + b.w; x++) {
      for (const v of [w.value(x, y, z), w.entry(x, y, z)]) h = Math.imul(h ^ (v & 0xFFFF), 0x01000193) >>> 0;
    }
    return h;
  };
  /** The engine over `c` at `budget` (its classifier's `prepare` and `ready`), its writes into `log`. */
  const engineOf = (c: { w: SimWorld; p: Permanence }, budget: number, log?: Logged[]): FluidSim =>
    simOf(c.w, { classes: c.p, searchBudget: budget, openWater: (x, y, z) => c.p.openWater(x, y, z), ...(log === undefined ? {} : { log }) });
  /** Ticks `sim` until `simTick` reaches `until`; returns the simTick of each held tick, checking it did not advance. */
  const runTo = (sim: FluidSim, until: number): number[] => {
    const held: number[] = [];
    for (let wall = 0; sim.simTick < until; wall++) {
      const at = sim.simTick;
      const r = sim.tick();
      if (r.held) {
        held.push(at);
        expect(sim.simTick, 'a held tick does not advance simTick').toBe(at);
        expect([r.updates, r.changed, r.deferred, r.parked]).toEqual([0, 0, 0, 0]);
      }
      if (wall > 10 * until) throw new Error('the engine stays held');
    }
    return held;
  };

  test('a held tick: the flooded-cave breach run at searchBudget 1,000 and at Infinity ends with the same DiffStore hash and the same tick log keyed by simTick; the 1,000 run reports held on the ticks it waited and simTick does not advance on them', () => {
    const a = floodedCave();
    const logA: Logged[] = [];
    const simA = engineOf(a, Infinity, logA);
    edit(a.w, simA, 6, 5, 0, AIR << 8);
    expect(runTo(simA, 160), 'an unbounded budget never holds').toEqual([]);
    const b = floodedCave();
    const logB: Logged[] = [];
    const simB = engineOf(b, 1000, logB);
    edit(b.w, simB, 6, 5, 0, AIR << 8);
    const held = runTo(simB, 160);
    // The breach's first pop (tick 5) waits for its columns' searches, each spread over many wall ticks.
    expect(held.length, 'held ticks').toBeGreaterThan(10);
    expect(held[0], 'the first held tick is the breach\'s first pop').toBe(4);
    expect(logA.length, 'the cave drains').toBeGreaterThan(100);
    expect(logB).toEqual(logA);
    expect(worldHash(b.w)).toBe(worldHash(a.w));
    expect(simB.pendingCount()).toBe(simA.pendingCount());
    expect(b.w.finiteEighths()).toBe(a.w.finiteEighths());
  });

  test('the layer reads change nothing: the flooded-cave breach over a world staging its writes and reading layers logs the same writes and ends in the same world as voxel by voxel (rulings R35)', () => {
    const a = floodedCave();
    const logA: Logged[] = [];
    const simA = engineOf(a, Infinity, logA);
    edit(a.w, simA, 6, 5, 0, AIR << 8);
    runTo(simA, 160);
    const b = floodedCave();
    const logB: Logged[] = [];
    const calls = { start: 0, generated: 0 };
    const simB = simOf(b.w, { classes: b.p, searchBudget: Infinity, openWater: (x, y, z) => b.p.openWater(x, y, z), log: logB, world: stagedWorld(b.w, calls) });
    edit(b.w, simB, 6, 5, 0, AIR << 8);
    runTo(simB, 160);
    expect(logA.length, 'the cave drains').toBeGreaterThan(100);
    expect(logB).toEqual(logA);
    expect(worldHash(b.w)).toBe(worldHash(a.w));
    expect(simB.pendingCount()).toBe(simA.pendingCount());
    expect(b.w.finiteEighths()).toBe(a.w.finiteEighths());
    expect(calls.start, 'the drain map read start layers').toBeGreaterThan(0);
    expect(calls.generated, 'and generated layers').toBeGreaterThan(0);
  });

  test('the start read from the world changes nothing: over a world reading its voxels\' start values (`startValue`), the flooded-cave breach logs the same writes; where that read is −1 (its column away) the engine\'s own before-values answer, the same writes again (SP7f R57)', () => {
    const a = floodedCave();
    const logA: Logged[] = [];
    const simA = simOf(a.w, { classes: a.p, searchBudget: Infinity, openWater: (x, y, z) => a.p.openWater(x, y, z), log: logA, world: stagedWorld(a.w, { start: 0, generated: 0 }) });
    edit(a.w, simA, 6, 5, 0, AIR << 8);
    runTo(simA, 160);
    expect(logA.length, 'the cave drains').toBeGreaterThan(100);
    for (const read of ['world', 'away'] as const) {
      const b = floodedCave();
      const logB: Logged[] = [];
      const calls = { start: 0, generated: 0, startValue: 0 };
      const simB = simOf(b.w, { classes: b.p, searchBudget: Infinity, openWater: (x, y, z) => b.p.openWater(x, y, z), log: logB, world: stagedWorld(b.w, calls, { startValue: read }) });
      edit(b.w, simB, 6, 5, 0, AIR << 8);
      runTo(simB, 160);
      expect(calls.startValue, `${read}: the start read through it`).toBeGreaterThan(1000);
      expect(logB, read).toEqual(logA);
      expect(worldHash(b.w), read).toBe(worldHash(a.w));
      expect(simB.pendingCount(), read).toBe(simA.pendingCount());
    }
  });

  test('a reload during a held tick (ticksOf, a fresh engine with loadTicks, the search restarted) gives the same DiffStore hash at the same simTick', () => {
    const a = floodedCave();
    const simA = engineOf(a, 1000);
    edit(a.w, simA, 6, 5, 0, AIR << 8);
    runTo(simA, 160);
    // B is held at simTick 4 (its search part done), then saved and reloaded into a fresh engine and classifier.
    const b = floodedCave();
    const simB = engineOf(b, 1000);
    edit(b.w, simB, 6, 5, 0, AIR << 8);
    let r = simB.tick();
    for (let i = 0; !r.held; i++) {
      expect(i, 'a held tick comes at the breach\'s first pop').toBeLessThan(10);
      r = simB.tick();
    }
    for (let i = 0; i < 3; i++) expect(simB.tick().held, 'still held').toBe(true);
    expect(b.p.stats.samplesBuilt, 'the search is under way').toBeGreaterThan(0);
    const stop = simB.simTick;
    expect(stop).toBe(4);
    const saved = Array.from(simB.columnsWithTicks(), (key) => [key, simB.ticksOf(colKeyCx(key), colKeyCz(key))] as const);
    const p2 = createPermanence({ ...b.w.columnViews(), sample: uniformSample({ lakeMask: 0, surfaceWaterLevel: 63 }) });
    b.w.classOf = (x, y, z) => p2.classOf(x, y, z);
    const reloaded = engineOf({ w: b.w, p: p2 }, 1000);
    for (const [key, ticks] of saved) reloaded.loadTicks(colKeyCx(key), colKeyCz(key), ticks);
    // R-b: the reloaded engine's simTick 0 stands for the save's last multiple of 30 (0), so it runs to 160 as A did.
    const held = runTo(reloaded, 160 - (stop - (stop % CLOCK_BASE_TICKS)));
    expect(held.length, 'the restarted search holds again').toBeGreaterThan(10);
    expect(worldHash(b.w)).toBe(worldHash(a.w));
    expect(reloaded.pendingCount()).toBe(simA.pendingCount());
  });

  test('water that waited for a column holds its ticks for the search it brings: none runs inside a tick (SP7f Task 23d)', () => {
    // A big lake (1,920 voxels) in column (4, 0), its stream down west in rock, a block every 2, to x 8 in C = (0, 0).
    // A voxel of it in C is due; the lake's column is decorated only after it has parked.
    const w = createSimWorld({ x0: -32, y0: 0, z0: -64, w: 128, h: 48, d: 128 }, () => STONE);
    for (let y = 33; y <= 40; y++) for (let z = 0; z <= 15; z++) for (let x = 64; x <= 78; x++) w.setFluid(x, y, z, WATER_SOURCE);
    for (let x = 8; x <= 63; x++) for (const dy of [0, 1]) w.setBlock(x, 40 - ((64 - x) >> 1) + dy, 8, AIR);
    w.generate();
    const lake = colKey(4, 0);
    const undecorated = new Set([lake]);
    const decorated = (cx: number, cz: number): boolean => !undecorated.has(colKey(cx, cz));
    const views = w.columnViews();
    /** The visits of the searches run outside `prepare`: by a class asked inside a tick, with no budget. */
    let inTick = 0;
    let preparing = false;
    const p = createPermanence({
      ...views, decorated, generated: (cx, cz) => (decorated(cx, cz) ? views.generated(cx, cz) : views.proto(cx, cz)),
      sample: uniformSample({ lakeMask: 1, surfaceWaterLevel: 120 }),
    }, { onSearch: (phase, visits) => { if (phase === 'end' && !preparing) inTick += visits; } });
    w.classOf = (x, y, z) => p.classOf(x, y, z);
    const sim = simOf(w, {
      classOf: p.classOf, lacked: () => p.lacked, decorated, searchBudget: 1000, openWater: p.openWater,
      classes: {
        ready: p.ready,
        prepare: (cx, cz, budget) => {
          preparing = true;
          const spent = p.prepare(cx, cz, budget);
          preparing = false;
          expect(spent).toBeLessThanOrEqual(1000);
          return spent;
        },
      },
    });
    /** Ticks until `simTick` has advanced by `n`; the held ones. */
    const run = (n: number): number => {
      const until = sim.simTick + n;
      let held = 0;
      for (let wall = 0; sim.simTick < until; wall++) {
        if (sim.tick().held) held++;
        if (wall > 2_000) throw new Error('the engine stays held');
      }
      return held;
    };
    expect(fluidType(w.value(9, 13, 8) & 0xFF), 'the stream in C').toBe(FLUID_WATER);
    sim.schedule(9, 13, 8, 1);
    run(5);
    expect([sim.parkedCount(), sim.pendingCount(), p.stats.searches], 'it waits').toEqual([1, 0, 0]);
    expect(run(20), 'no tick is held for a column that is away').toBe(0);
    undecorated.clear();
    expect(run(20), 'held ticks').toBeGreaterThan(1);
    expect([sim.parkedCount(), sim.pendingCount(), p.classOf(9, 13, 8)]).toEqual([0, 0, CLASS_PERMANENT]);
    expect([p.stats.componentsBySize, inTick], 'the lake found big, by `prepare` alone').toEqual([1, 0]);
  });

  test('SimLoop.effectiveTps falls below 20 while held', () => {
    /** The loop over the breached cave at `budget` for 2,000 ms of the fake clock: its effective TPS and held ticks. */
    const loopRun = (budget: number): { tps: number; held: number; ran: number } => {
      const c = floodedCave();
      const sim = engineOf(c, budget);
      edit(c.w, sim, 6, 5, 0, AIR << 8);
      const clock = createFakeClock();
      let held = 0;
      let ran = 0;
      const loop = createSimLoop({ sim, clock, onTick: (r) => { if (r.held) held++; else ran++; }, reserve: () => true });
      loop.wake();
      clock.advance(2000);
      expect(sim.pendingCount(), 'still draining').toBeGreaterThan(0);
      loop.stop();
      return { tps: loop.effectiveTps, held, ran };
    };
    expect(loopRun(Infinity)).toEqual({ tps: 20, held: 0, ran: 40 });
    const r = loopRun(1000);
    expect(r.held).toBeGreaterThan(10);
    expect(r.held + r.ran, 'one tick per 50 ms, held or not').toBe(40);
    expect(r.tps).toBe(r.ran / 2);
    expect(r.tps).toBeLessThan(20);
  });
});

describe('the 5-tick grid and the step-staged commit (SP7c §3.4 step 5, §4.2, §4.3; rulings R55, R56, R59: the user\'s O2)', () => {
  /**
   * The disc-edge case's lake (1,408 finite eighths in rock over a dry cavern, 2 layers of x 2 … 45, z 4 … 5) joined to
   * the cavern by a hole broken at (40, 9, 4) at tick 0: its drain is a few hundred updates per step.
   */
  const lakeHole = (): SimWorld => {
    const w = createSimWorld({ x0: 0, y0: 0, z0: -16, w: 48, h: 16, d: 48 }, () => STONE);
    for (let x = 2; x <= 45; x++) for (let z = 4; z <= 5; z++) for (let y = 10; y <= 11; y++) w.setBlock(x, y, z, AIR);
    for (let x = 34; x <= 45; x++) for (let z = 4; z <= 5; z++) for (let y = 1; y <= 8; y++) w.setBlock(x, y, z, AIR);
    for (let x = 2; x <= 45; x++) for (let z = 4; z <= 5; z++) for (let y = 10; y <= 11; y++) w.write(x, y, z, (AIR << 8) | (WATER_SOURCE | FLUID_FINITE));
    return w;
  };
  /**
   * `lakeHole` with permanent water on the cavern's floor (untouched sources at y 1, the default class): the lake's
   * water falling through the hole lands on it and is absorbed (§3.5), so `absorbed` moves (Task 45h's review m3, m4).
   */
  const lakeHoleSea = (): SimWorld => {
    const w = lakeHole();
    for (let x = 34; x <= 45; x++) for (let z = 4; z <= 5; z++) w.setFluid(x, 1, z, WATER_SOURCE);
    return w;
  };
  /** FNV-1a over `w`'s committed values (the store's, as the page sees them: a staged world writes `w` at its commits). */
  const hashOf = (w: SimWorld): number => {
    let h = 0x811c9dc5;
    for (let y = 0; y < 16; y++) for (let z = -16; z < 32; z++) for (let x = 0; x < 48; x++) h = Math.imul(h ^ (w.value(x, y, z) & 0xFFFF), 0x01000193) >>> 0;
    return h;
  };
  const calls = (): { start: number; generated: number; proto: number } => ({ start: 0, generated: 0, proto: 0 });

  test('waterStepDelay: the next tick on the 5-tick grid; an edit\'s first evaluation and every evaluation\'s next, the spillover\'s included, land on it', () => {
    expect([0, 1, 2, 3, 4, 5, 9, 10, 11].map(waterStepDelay)).toEqual([5, 4, 3, 2, 1, 5, 1, 5, 4]);
    // An edit at tick 7 (between ticks) schedules its voxel and neighbours at the grid tick 10; the cap 4 spills the
    // step over ticks 10 … 11, and every write's next evaluation lands at 15 whichever tick ran it.
    const w = lakeHole();
    const log: Logged[] = [];
    const sim = simOf(w, { maxUpdates: 4, log });
    for (let t = 0; t < 7; t++) sim.tick();
    edit(w, sim, 40, 9, 4, AIR << 8);
    expect(sim.nextDue()).toBe(10);
    const ran: number[] = [];
    while (sim.simTick < 14) {
      const r = sim.tick();
      if (r.updates > 0) ran.push(sim.simTick);
    }
    expect(ran[0], 'the edit\'s first evaluation at the grid tick').toBe(10);
    expect(ran.at(-1), 'spilled over the cap').toBeGreaterThan(10);
    expect(sim.nextDue(), 'every next evaluation on the grid').toBe(15);
    expect(log.length).toBeGreaterThan(0);
  });

  test('capped ≡ uncapped, step for step, while every step fits in its ticks, finite water alone and with permanent water below (Task 45h\'s review m4): the committed world changes only at a step\'s commit, once per step, and equals the uncapped run\'s at every step\'s end', () => {
    const run = (make: () => SimWorld, cap: number): { ends: Array<[number, number]>; perStep: number[]; commits: number[]; changes: number[]; spilled: number } => {
      const w = make();
      const sim = simOf(w, { maxUpdates: cap, world: stagedWorld(w, calls()) });
      edit(w, sim, 40, 9, 4, AIR << 8);
      // At each step's end: the committed world's hash and `absorbed`.
      const ends: Array<[number, number]> = [];
      // Ticks 1 … 4 lie in the grid's first step (tick 0's), every later grid tick opens the next (Task 45h's review m5).
      const perStep: number[] = [0];
      const commits: number[] = [];
      const changes: number[] = [];
      let spilled = 0;
      let prev = hashOf(w);
      for (let t = 1; t <= 300; t++) {
        const r = sim.tick();
        if (t % 5 === 0) perStep.push(0);
        perStep[perStep.length - 1]! += r.updates;
        if (r.deferred > 0) spilled++;
        if (r.changed > 0) commits.push(t);
        const h = hashOf(w);
        if (h !== prev) changes.push(t);
        prev = h;
        if (t % 5 === 4) ends.push([h, sim.absorbed]);
      }
      return { ends, perStep, commits, changes, spilled };
    };
    for (const [name, make] of [['lakeHole', lakeHole], ['lakeHoleSea', lakeHoleSea]] as const) {
      const free = run(make, 1_000_000);
      const most = Math.max(...free.perStep);
      expect(most, `${name}: a step of the uncapped run`).toBeGreaterThan(8);
      expect(free.spilled).toBe(0);
      // The cap at which the busiest step takes 4 of its 5 ticks: every step fits, and the busy ones spill over.
      const cap = Math.ceil(most / 4);
      const capped = run(make, cap);
      expect(capped.spilled, `${name}: steps spilled over`).toBeGreaterThan(0);
      expect(capped.ends, name).toEqual(free.ends);
      if (name === 'lakeHoleSea') expect(free.ends.at(-1)![1], 'the permanent water absorbed some of the lake').toBeGreaterThan(0);
      // The page's view: the store changes only at a commit tick (`changed` > 0), and at most once per step.
      expect(capped.changes.every((t) => capped.commits.includes(t)), name).toBe(true);
      const steps = capped.commits.map((t) => Math.floor(t / 5));
      expect(new Set(steps).size, `${name}: one commit per step`).toBe(steps.length);
      expect(capped.commits.some((t) => t % 5 !== 0), `${name}: a commit at a spillover tick`).toBe(true);
    }
  });

  test('a full step, and an over-full one, commits at its last tick, its rest in the next steps with room: the committed volume with `absorbed` (permanent water below, Task 45h\'s review m3) is conserved at every step\'s commit', () => {
    const w = lakeHoleSea();
    const volume = w.finiteEighths();
    const sim = simOf(w, { maxUpdates: 8, world: stagedWorld(w, calls()) });
    edit(w, sim, 40, 9, 4, AIR << 8);
    let fallbacks = 0;
    let between = 0;
    for (let t = 0; t < 400; t++) {
      // The lake's 176 voxels due at once, at a tick they name (as a parked column's resume): a step takes 40.
      if (t === 199) for (let x = 2; x <= 45; x++) for (let z = 4; z <= 5; z++) for (let y = 10; y <= 11; y++) sim.schedule(x, y, z, 1);
      const r = sim.tick();
      // Every later tick is full until they ran, the over-full step's rest having kept its places.
      if (t >= 199 && t < 199 + 176 / 8) expect(r.updates, `tick ${sim.simTick}`).toBe(8);
      // A commit at a step's last tick with work still waiting: the step's 5 ticks took all they could.
      if (r.changed > 0 && sim.simTick % 5 === 4 && r.deferred > 0) fallbacks++;
      // Between whole steps (inside one `absorbed` already counts its staged absorptions, which the world shows at the commit).
      if (sim.stepOpen) continue;
      between++;
      expect(w.finiteEighths() + sim.absorbed, `tick ${sim.simTick}`).toBe(volume);
    }
    expect(fallbacks, 'steps with work left waiting').toBeGreaterThan(0);
    expect(between, 'ticks between steps').toBeGreaterThan(0);
    expect(sim.absorbed, 'absorbed by the permanent water').toBeGreaterThan(0);
    expect(sim.pendingCount(), 'still draining').toBeGreaterThan(0);
  });

  test('a refused commit takes its step\'s absorptions back (Task 45h\'s review m3): with permanent water below and every third commit refused, the committed volume with `absorbed` is conserved between steps', () => {
    const w = lakeHoleSea();
    const volume = w.finiteEighths();
    let commits = 0;
    let refused = 0;
    const sim = simOf(w, { maxUpdates: 16, world: stagedWorld(w, calls(), { refuse: () => { if (++commits % 3 !== 0) return false; refused++; return true; } }) });
    edit(w, sim, 40, 9, 4, AIR << 8);
    for (let t = 0; t < 600; t++) {
      sim.tick();
      if (sim.stepOpen) continue;
      expect(w.finiteEighths() + sim.absorbed, `tick ${sim.simTick}`).toBe(volume);
    }
    expect(refused, 'commits refused').toBeGreaterThan(10);
    expect(sim.absorbed, 'absorbed by the permanent water').toBeGreaterThan(0);
  });

  test('(d) a refused commit re-schedules every voxel the whole step wrote, over its ticks, and its 6 neighbours; nothing of the step is written', () => {
    const w = lakeHole();
    const volume = w.finiteEighths();
    let refuseNext = false;
    let refused = 0;
    const log: Logged[] = [];
    const sim = simOf(w, { maxUpdates: 16, log, world: stagedWorld(w, calls(), { refuse: () => { if (!refuseNext) return false; refuseNext = false; refused++; return true; } }) });
    edit(w, sim, 40, 9, 4, AIR << 8);
    // To a step that spills over: refuse its commit.
    let r: TickReport = sim.tick();
    while (!(r.deferred > 0 && r.updates > 0 && sim.stepOpen)) r = sim.tick();
    const opened = sim.simTick;
    const before = hashOf(w);
    refuseNext = true;
    while (refused === 0) r = sim.tick();
    expect(sim.simTick, 'the step spanned ticks').toBeGreaterThan(opened);
    // Every voxel the step wrote (from the tick it opened at to its commit) and its 6 neighbours inside the height.
    const around = (from: number): Set<string> => {
      const keys = new Set<string>();
      for (const e of log) {
        if (e.tick < from || e.tick > sim.simTick) continue;
        for (const [dx, dy, dz] of [[0, 0, 0], [-1, 0, 0], [1, 0, 0], [0, -1, 0], [0, 1, 0], [0, 0, -1], [0, 0, 1]] as const) keys.add(`${e.x + dx},${e.y + dy},${e.z + dz}`);
      }
      return keys;
    };
    expect(r.storeFullDefers).toBe(around(opened).size);
    expect(around(opened).size, 'more than the commit tick\'s own writes and neighbours').toBeGreaterThan(around(sim.simTick).size);
    expect([r.changed, r.staged, sim.stepOpen]).toEqual([0, 0, false]);
    expect(hashOf(w), 'nothing of the step written').toBe(before);
    // Retried, the drain runs on to rest with its volume.
    let n = 0;
    while ((sim.pendingCount() > 0 || sim.stepOpen) && n++ < 20_000) sim.tick();
    expect(sim.pendingCount()).toBe(0);
    expect(w.finiteEighths() + sim.absorbed).toBe(volume);
  });

  test('(c) setDisc and (e) dropAllTicks close an open step first: its writes reach the world before the disc moves or the ticks go', () => {
    for (const close of ['setDisc', 'dropAllTicks'] as const) {
      const w = lakeHole();
      const sw = stagedWorld(w, calls());
      const sim = simOf(w, { maxUpdates: 16, world: sw });
      edit(w, sim, 40, 9, 4, AIR << 8);
      let r: TickReport = sim.tick();
      while (!(r.staged > 0 && sim.stepOpen)) r = sim.tick();
      // The staged values differ from the world's (the page's view) until the commit.
      const differ = (): number => {
        let n = 0;
        for (let y = 0; y < 16; y++) for (let z = 0; z < 8; z++) for (let x = 0; x < 48; x++) if (sw.value(x, y, z) !== w.value(x, y, z)) n++;
        return n;
      };
      expect(differ(), close).toBeGreaterThan(0);
      if (close === 'setDisc') sim.setDisc(40, 0, 2);
      else sim.dropAllTicks();
      expect([differ(), sim.stepOpen], close).toEqual([0, false]);
    }
  });

  test('(e) closeStep commits an open step at once and ends it: the next tick opens a new step at its own start', () => {
    const w = lakeHole();
    const log: Logged[] = [];
    const sim = simOf(w, { maxUpdates: 16, log, world: stagedWorld(w, calls()) });
    edit(w, sim, 40, 9, 4, AIR << 8);
    expect(sim.closeStep(), 'no step open').toBe(0);
    let r: TickReport = sim.tick();
    while (!(r.staged > 0 && sim.stepOpen)) r = sim.tick();
    expect(sim.closeStep()).toBe(r.staged);
    expect(sim.stepOpen).toBe(false);
    // The rest of its due entries run at the next tick, a step of their own, which commits when they are done.
    const next = sim.tick();
    expect(next.updates).toBeGreaterThan(0);
    expect(next.changed + next.staged).toBeGreaterThan(0);
  });

  test('after a tick threw (`failed`), setDisc, dropAllTicks and closeStep end the open step without committing it: nothing of the half-evaluated step reaches the world (Task 45h\'s review m1)', () => {
    for (const close of ['setDisc', 'dropAllTicks', 'closeStep'] as const) {
      const w = lakeHole();
      const sw = stagedWorld(w, calls());
      // The world's writes throw once `throwIn` runs down to 0: a throw in the middle of a tick's evaluations.
      let throwIn = -1;
      const thrower: EngineWorld = { ...sw, write: (x, y, z, v) => { if (throwIn === 0) throw new Error('boom'); if (throwIn > 0) throwIn--; sw.write(x, y, z, v); } };
      const sim = simOf(w, { maxUpdates: 16, world: thrower });
      edit(w, sim, 40, 9, 4, AIR << 8);
      let r: TickReport = sim.tick();
      while (!(r.staged > 0 && sim.stepOpen)) r = sim.tick();
      const before = hashOf(w);
      throwIn = 1;
      expect(() => sim.tick(), close).toThrow('boom');
      expect(sim.stepOpen, close).toBe(true);
      if (close === 'setDisc') sim.setDisc(40, 0, 2);
      else if (close === 'dropAllTicks') sim.dropAllTicks();
      else expect(sim.closeStep(), 'nothing committed').toBe(0);
      expect(hashOf(w), `${close}: the world as at the step's start`).toBe(before);
      expect([sim.stepOpen, sim.failed], close).toEqual([false, true]);
    }
  });

  test('after a tick threw (`failed`), a later tick throws without running: `failed` stays set and the half-evaluated step never reaches the world (Task 48 Step 0; Task 47\'s review minor 1)', () => {
    const w = lakeHole();
    const sw = stagedWorld(w, calls());
    let throwIn = -1;
    const thrower: EngineWorld = { ...sw, write: (x, y, z, v) => { if (throwIn === 0) throw new Error('boom'); if (throwIn > 0) throwIn--; sw.write(x, y, z, v); } };
    const sim = simOf(w, { maxUpdates: 16, world: thrower });
    edit(w, sim, 40, 9, 4, AIR << 8);
    let r: TickReport = sim.tick();
    while (!(r.staged > 0 && sim.stepOpen)) r = sim.tick();
    const before = hashOf(w);
    throwIn = 1;
    expect(() => sim.tick()).toThrow('boom');
    throwIn = -1;
    const simTick = sim.simTick;
    for (let i = 0; i < 10; i++) expect(() => sim.tick(), `tick ${i} after the throw`).toThrow(/failed/);
    expect(sim.failed).toBe(true);
    expect(sim.simTick, 'no tick ran after the throw').toBe(simTick);
    expect(hashOf(w), 'the world as at the step\'s start').toBe(before);
  });

  test('(c) a parked entry resumed while a step is open joins it (Task 45h\'s review m4): evaluated in the step\'s spillover tick, its writes staged and committed with the step\'s', () => {
    const w = lakeHole();
    // A finite 8/8 voxel over a carved drop in column (0, −1), whose classes are not ready until `ready`: it parks.
    w.setBlock(5, 3, -10, AIR).setBlock(5, 2, -10, AIR);
    w.write(5, 3, -10, (AIR << 8) | (WATER_SOURCE | FLUID_FINITE));
    let ready = false;
    const log: Logged[] = [];
    const sim = simOf(w, { maxUpdates: 16, log, world: stagedWorld(w, calls()), classReady: (cx, cz) => ready || cx !== 0 || cz !== -1 });
    edit(w, sim, 40, 9, 4, AIR << 8);
    scheduleAround(sim, 5, 3, -10);
    let r: TickReport = sim.tick();
    while (!(r.deferred > 0 && sim.stepOpen && sim.simTick % 5 !== 4)) r = sim.tick();
    expect(sim.classifyParked, 'parked at its pop').toBeGreaterThan(0);
    expect(Array.from(sim.parkedColumns())).toContain(colKey(0, -1));
    const opened = sim.simTick - (sim.simTick % 5);
    ready = true;
    const cell = (): number[] => log.filter((e) => e.x === 5 && e.z === -10).map((e) => e.tick);
    expect(cell()).toEqual([]);
    // Resumed at the next tick's start (re-queued at the old simTick, delay 0): run in the open step's spillover tick.
    sim.tick();
    expect(cell().length, 'the fall written').toBeGreaterThan(0);
    expect(cell().every((t) => t === sim.simTick)).toBe(true);
    expect(sim.simTick - (sim.simTick % 5), 'inside the step opened at the grid tick').toBe(opened);
    expect(sim.simTick % 5, 'a spillover tick').not.toBe(0);
    // Staged until the step's commit, which carries it with the lake's writes.
    let commit = sim.stepOpen ? 0 : sim.simTick;
    if (commit === 0) expect(w.value(5, 3, -10) & 0xFF, 'staged while the step is open').toBe(WATER_SOURCE | FLUID_FINITE);
    while (commit === 0) {
      r = sim.tick();
      if (!sim.stepOpen) commit = sim.simTick;
    }
    expect(commit - (commit % 5), 'committed by the same step').toBe(opened);
    expect(w.value(5, 3, -10) & 0xFF, 'fallen at the commit').toBe(0);
    expect(volumeOf(w.value(5, 2, -10) & 0xFF)).toBe(8);
  });
});

describe('SlotTable: the engine\'s voxel-key table (rulings R26)', () => {
  test('answers as a Map over 20,000 random sets, gets and deletes of keys up to 2^48', () => {
    const t = new SlotTable();
    const m = new Map<number, number>();
    const rnd = lcg(7);
    // Keys as the heap's dedup keys: colKey · 98,304 + index, a few hundred columns.
    const keys = Array.from({ length: 600 }, () => (2 ** 31 + Math.floor(rnd() * 300)) * 98_304 + Math.floor(rnd() * 98_304));
    for (let i = 0; i < 20_000; i++) {
      const k = keys[Math.floor(rnd() * keys.length)]!;
      const op = rnd();
      if (op < 0.5) {
        const v = Math.floor(rnd() * 1_000_000);
        t.set(k, v);
        m.set(k, v);
      } else if (op < 0.8) {
        t.delete(k);
        m.delete(k);
      }
      expect(t.get(k)).toBe(m.get(k) ?? -1);
    }
    expect(t.size).toBe(m.size);
    for (const k of keys) expect(t.get(k)).toBe(m.get(k) ?? -1);
    t.clear();
    expect([t.size, t.get(keys[0]!)]).toEqual([0, -1]);
  });
});

describe('the rest state\'s small fixtures (SP7f spec §7.2, §7.3; its plan, Task 4)', () => {
  const generated = (w: SimWorld, x: number, y: number, z: number): number => w.generated(x, y, z) & 0xFF;

  test('the pump: the pond and the stream both reach (12, 6, 0), generated full and falling', () => {
    const { world: w } = pumpScenario();
    expect([12, 13, 14].map((x) => generated(w, x, 6, 0))).toEqual([24, 17, 18]);
  });

  test('the stall: a stone plug at x 11 keeps the stream from that step', () => {
    const { world: w } = stallScenario();
    for (let y = 7; y <= 13; y++) expect(w.generated(11, y, 0), `(11, ${y}, 0)`).toBe(STONE << 8);
    expect([12, 13, 14].map((x) => generated(w, x, 6, 0)), 'the pond alone').toEqual([24, 17, 18]);
  });

  test('the mixed pool: P walled, a run dug, F walled: at rest, no changed voxel holds permanent water', () => {
    const s = mixedPoolScenario();
    expect([0, 1, 2, 3, 4].map((x) => generated(s.world, x, 1, 0))).toEqual([16, 17, 18, 17, 16]);
    const steps = restFixture(s, 4_000);
    expect(steps.map((r) => r.atRest)).toEqual([true, true, true]);
    expect(steps[2]!.changedPermanent).toBe(0);
  });
});

describe("the rest state's audit, each count above 0 on a small world (SP7f spec §8.2; its plan, Task 18)", () => {
  type Run = Pick<StoreSimRun, 'view' | 'diffs' | 'perm'>;
  /** A 1-wide corridor in stone along x 0 … 12 (y 5, z 0), a permanent source at x 0; from x `drop` on it lies 4 lower. */
  function corridor(drop = 13): SimWorld {
    const w = createSimWorld({ x0: -16, y0: 0, z0: -16, w: 32, h: 8, d: 32 }, () => STONE);
    for (let x = 1; x <= 12; x++) for (let y = x < drop ? 5 : 1; y <= 5; y++) w.setBlock(x, y, 0, AIR);
    return w.setFluid(0, 5, 0, WATER_SOURCE);
  }
  /** `w` as the audit reads a run: its columns, its classes, and an entry per voxel of the band that differs from generated. */
  function runOf(w: SimWorld): Run {
    const views = w.columnViews();
    const final = (cx: number, cz: number): ColumnView => {
      const value = (lx: number, y: number, lz: number): number => w.value(16 * cx + lx, y, 16 * cz + lz);
      const each = <A extends Uint8Array | Uint16Array>(out: A, sy: number, read: (v: number) => number): A => {
        for (let i = 0; i < 4096; i++) out[i] = read(value(i & 15, 16 * sy - 64 + (i >> 8), (i >> 4) & 15));
        return out;
      };
      return {
        ...views.generated(cx, cz)!,
        block: (lx, y, lz) => value(lx, y, lz) >> 8, fluid: (lx, y, lz) => value(lx, y, lz) & 0xFF,
        sectionBlocks: (sy) => each(new Uint16Array(4096), sy, (v) => v >> 8), sectionFluid: (sy) => each(new Uint8Array(4096), sy, (v) => v & 0xFF),
      };
    };
    const diffs = createDiffStore();
    const [x0, y0, z0, x1, y1, z1] = bandOf(w);
    for (let y = y0; y < y1; y++) for (let z = z0; z < z1; z++) for (let x = x0; x < x1; x++) {
      const v = w.value(x, y, z);
      if (v !== w.generated(x, y, z)) diffs.set(x >> 4, z >> 4, (y + 64) >> 4, (((y + 64) & 15) << 8) | ((z & 15) << 4) | (x & 15), v);
    }
    const store = { proto: views.proto, generated: views.generated, final, enterRead: () => {}, exitRead: () => {} };
    return { view: { store, cx0: -1, cz0: -1, w: 2, h: 2 }, diffs, perm: { classOf: w.classOf } } as unknown as Run;
  }
  const ALL = { x0: -16, z0: -16, x1: 16, z1: 16 };
  const NONE = { stoppedShort: 0, behindSmall: 0, weaker: 0, sourceless: 0, underSmallWater: 0 };
  const FULL_SMALL = (AIR << 8) | WATER_SOURCE | FLUID_FINITE;

  test('untouched, every count is 0; the stream cut by hand is stopped short, voxel by voxel', () => {
    const w = corridor();
    w.generate();
    expect(auditRest(runOf(w), ALL)).toEqual({ ...NONE, refVoxels: 8 });
    for (const x of [6, 7]) w.write(x, 5, 0, AIR << 8);
    expect(auditRest(runOf(w), ALL)).toEqual({ ...NONE, refVoxels: 8, stoppedShort: 2 });
  });

  test('sourceless: permanent water no source reaches, once changed; not small water, nor a generated byte', () => {
    const w = corridor();
    w.generate();
    w.write(11, 5, 0, (AIR << 8) | water(3));
    expect(auditRest(runOf(w), ALL)).toEqual({ ...NONE, refVoxels: 8, sourceless: 1 });
    w.write(11, 5, 0, (AIR << 8) | water(3) | FLUID_FINITE);
    expect(auditRest(runOf(w), ALL).sourceless).toBe(0);
    // The source walled: what it left generated is no change of the run's.
    const walled = corridor();
    walled.generate();
    walled.write(0, 5, 0, STONE << 8);
    expect(auditRest(runOf(walled), ALL)).toEqual({ ...NONE, refVoxels: 0 });
  });

  test('behindSmall: dry past small water that stands fuller than the stream, not stopped short', () => {
    const w = corridor();
    w.generate();
    w.write(3, 5, 0, FULL_SMALL);
    for (const x of [4, 5, 6, 7]) w.write(x, 5, 0, AIR << 8);
    expect(auditRest(runOf(w), ALL)).toEqual({ ...NONE, refVoxels: 8, behindSmall: 4 });
    // Small water thinner than the stream holds nothing back.
    w.write(3, 5, 0, (AIR << 8) | water(6) | FLUID_FINITE);
    expect(auditRest(runOf(w), ALL)).toEqual({ ...NONE, refVoxels: 8, weaker: 1, stoppedShort: 4 });
  });

  test('underSmallWater: thinner under small water fuller than the stream above it, not weaker', () => {
    const w = corridor(3);
    w.generate();
    const untouched = auditRest(runOf(w), ALL);
    expect(untouched).toEqual({ ...NONE, refVoxels: untouched.refVoxels });
    w.write(3, 4, 0, (AIR << 8) | water(5));
    expect(auditRest(runOf(w), ALL)).toEqual({ ...untouched, weaker: 1 });
    w.write(3, 5, 0, FULL_SMALL);
    expect(auditRest(runOf(w), ALL)).toEqual({ ...untouched, underSmallWater: 1 });
  });

  test('auditRest reads lava', () => {
    const { world } = endlessPlane();
    world.generate();
    expect(auditRest(runOf(world), ALL, FLUID_LAVA), 'the source and its 24 flow voxels').toEqual({ ...NONE, refVoxels: 25 });
    expect(auditRest(runOf(world), ALL).refVoxels, 'no water').toBe(0);
    world.write(1, 1, 0, AIR << 8);
    const cut = auditRest(runOf(world), ALL, FLUID_LAVA);
    expect(cut.stoppedShort).toBeGreaterThanOrEqual(1);
    expect(cut.sourceless).toBe(0);
    expect(auditRest(runOf(world), ALL).refVoxels, 'still no water').toBe(0);
  });

  test("offSeam: a changed permanent voxel whose generated byte was the whole region's; at a seam none", () => {
    const at = (w: SimWorld): number => {
      const run = runOf(w);
      return offSeamOf(run, ALL, wholeSettle(run.view));
    };
    const w = corridor();
    w.generate();
    expect(at(w)).toBe(0);
    w.write(5, 5, 0, AIR << 8);
    expect(at(w)).toBe(1);
    // Bit 6 alone is the mark, no change of water.
    w.write(5, 5, 0, (AIR << 8) | water(5) | 64);
    expect(at(w)).toBe(0);
    // Generated dry from x 5 on, as past a window: the water that then runs there is the seam's.
    const seam = corridor();
    seam.generate();
    seam.dryGenerated(5);
    for (const x of [5, 6, 7]) seam.write(x, 5, 0, (AIR << 8) | water(x));
    expect(at(seam)).toBe(0);
    seam.write(4, 5, 0, AIR << 8);
    expect(at(seam)).toBe(1);
  });
});

describe('what a change of a standing source wakes, as F3 allows it (SP7f spec §7.4; `standingChanged`, `wokenBy`)', () => {
  /** A floor of stone (y 0) under air, with a source at (0, 1, 0). */
  const floor = (): SimWorld => createSimWorld({ x0: -16, y0: -4, z0: -16, w: 32, h: 16, d: 32 }, (y) => (y <= 0 ? STONE : AIR)).setFluid(0, 1, 0, WATER_SOURCE);

  test('standingChanged: a proto source walled or given back; not its bit 7, not a flow, not a voxel with no source', () => {
    const w = floor();
    w.generate();
    const change = (x: number, v: number): boolean => {
      const before = w.value(x, 1, 0);
      w.write(x, 1, 0, v);
      return standingChanged(w, x, 1, 0, before);
    };
    const source = w.value(0, 1, 0);
    expect(source).toBe((AIR << 8) | WATER_SOURCE);
    expect(change(0, source | FLUID_FINITE)).toBe(false);
    expect(change(0, STONE << 8)).toBe(true);
    expect(change(0, AIR << 8)).toBe(false);
    expect(change(0, source)).toBe(true);
    expect(change(1, STONE << 8), 'a flow of the source').toBe(false);
    expect(change(12, source), 'water put where none was generated').toBe(false);
  });

  test('wokenBy: the passable sides of water within 4 blocks on layers y and y + 1, not small water, lava or a standing source', () => {
    const w = floor();
    const woken = (x: number, y: number, z: number): string[] => [...wokenBy(w, x, y, z)].map((k) => voxelOfKey(k).join(',')).sort();
    const put = (x: number, y: number, z: number, fluid: number): void => w.write(x, y, z, (AIR << 8) | fluid);
    expect(woken(12, 1, 12), 'no water near').toEqual([]);
    // One water voxel at (6, 1, 0), 4 blocks from (10, 1, 0), 5 from (11, 1, 0) and, round the corner, 5 from (9, 1, 2).
    put(6, 1, 0, water(3));
    const sides = ['5,1,0', '6,1,-1', '6,1,1', '7,1,0'];
    expect(woken(10, 1, 0)).toEqual(sides);
    expect(woken(8, 1, 2)).toEqual(sides);
    expect(woken(11, 1, 0)).toEqual([]);
    expect(woken(9, 1, 2)).toEqual([]);
    // The layer above a change is read, the one below is not.
    expect(woken(10, 0, 0)).toEqual(sides);
    expect(woken(10, 2, 0)).toEqual([]);
    // A block and lava on two sides, then small water.
    w.write(5, 1, 0, STONE << 8);
    put(7, 1, 0, packFluid(FLUID_LAVA, 0));
    expect(woken(10, 1, 0)).toEqual(['6,1,-1', '6,1,1']);
    put(6, 1, 0, water(3) | FLUID_FINITE);
    expect(woken(10, 1, 0)).toEqual([]);
    // Beside the standing source (0, 1, 0): its side is left out, until it no longer stands.
    put(1, 1, 0, water(1));
    expect(woken(4, 1, 1)).toEqual(['1,1,-1', '1,1,1', '2,1,0']);
    w.write(0, 1, 0, AIR << 8);
    expect(woken(4, 1, 1)).toEqual(['0,1,0', '1,1,-1', '1,1,1', '2,1,0']);
  });

  test('wokenBy of lava (SP7e spec §9.3): the sides of lava within 2 blocks, but for water', () => {
    const w = floor();
    const woken = (x: number, y: number, z: number): string[] => [...wokenBy(w, x, y, z, FLUID_LAVA)].map((k) => voxelOfKey(k).join(',')).sort();
    w.write(6, 1, 0, (AIR << 8) | packFluid(FLUID_LAVA, 2));
    const sides = ['5,1,0', '6,1,-1', '6,1,1', '7,1,0'];
    expect(woken(8, 1, 0)).toEqual(sides);
    expect(woken(7, 0, 1)).toEqual(sides);
    expect(woken(9, 1, 0)).toEqual([]);
    expect(woken(8, 2, 0)).toEqual([]);
    expect(wokenBy(w, 8, 1, 0).size, 'water\'s set holds none of them').toBe(0);
    w.write(7, 1, 0, (AIR << 8) | water(3));
    expect(woken(8, 1, 0)).toEqual(['5,1,0', '6,1,-1', '6,1,1']);
    w.write(6, 1, 0, (AIR << 8) | packFluid(FLUID_LAVA, 2, false, false, true));
    expect(woken(8, 1, 0), 'small lava').toEqual([]);
  });
});
