/**
 * The permanent rule (SP7f spec §7.1, §7.2; `src/sim/localFlow.ts`): first its proof on the cases §7.2 names, run on the
 * tick engine to rest, each phase within 4,000 ticks; then the rule read voxel by voxel. The reference for "a permanent
 * source reaches it" is the settle (`sparseSettle`) over the blocks as they stand, never the rule itself.
 */
import { describe, expect, test } from 'vitest';
import { MIN_Y } from '../../src/core/constants';
import { colKey } from '../../src/core/coords';
import { Xoshiro128 } from '../../src/core/rng';
import { createSettleScratch, settleWindow } from '../../src/gen/fluids/settle';
import { NO_ENTRY } from '../../src/sim/diffStore';
import { createDrainMaps } from '../../src/sim/drainMap';
import type { Edit } from '../../src/sim/edits';
import { createFluidSim, createStepper, voxelClass, type StepWorld } from '../../src/sim/fluidSim';
import { createLocalFlow, wakeSet, type LocalFlow } from '../../src/sim/localFlow';
import { CLASS_FINITE, CLASS_MISSING, CLASS_PERMANENT } from '../../src/sim/permanence';
import { createSimReader } from '../../src/sim/simReader';
import { FLUID_FINITE, FLUID_LAVA, FLUID_WATER, fluidFinite, fluidType, LAVA_SOURCE, NO_FLUID, packFluid, volumeOf, WATER_SOURCE } from '../../src/world/blocks/fluid';
import {
  FLUID_VALUE_DRY, FLUID_VALUE_FALLING, FLUID_VALUE_SOURCE, isPassable, OFFER_STRIDE, OFFERS_COUNT, ruleOffers,
} from '../../src/world/blocks/fluidRules';
import { AIR, STONE } from '../../src/world/blocks/index';
import { randomProtoWorld, type ProtoWorld } from '../harness/protoWorld';
import { mixedPoolScenario, pumpScenario, stallScenario } from '../harness/restState';
import { codeOf, sparseSettle } from '../harness/seams';
import {
  applyScenarioEdit, createScenarioSim, engineWorld, isWater, smallVoxelDrained, springFallCut, voxelKey, voxelOfKey, type SimScenario,
} from '../harness/simScenarios';
import { createSimWorld, uniformSample, type SimWorld } from '../harness/simWorld';

type Pos = readonly [x: number, y: number, z: number];

/** The most ticks a phase may take to rest. */
const REST = 4_000;

const water = (level: number, falling = false): number => packFluid(FLUID_WATER, level, falling);
const fluidAt = (w: SimWorld, x: number, y: number, z: number): number => w.value(x, y, z) & 0xFF;

/** A stone plane (y ≤ 0) under air, 32 × 24 × 32 centred on the origin. */
const plane = (): SimWorld => createSimWorld({ x0: -16, y0: -4, z0: -16, w: 32, h: 24, d: 32 }, (y) => (y <= 0 ? STONE : AIR));
/** Solid stone, the same window: the test carves its passages. */
const rock = (): SimWorld => createSimWorld({ x0: -16, y0: -4, z0: -16, w: 32, h: 24, d: 32 }, () => STONE);

/** The four sides, (dx, dz). */
const SIDES = [[0, -1], [1, 0], [0, 1], [-1, 0]] as const;

/** Every voxel of `w`'s band, as (x, y, z). */
function* band(w: SimWorld): Generator<[number, number, number]> {
  const b = w.box;
  for (let y = b.y0; y < b.y0 + b.h; y++) for (let z = b.z0; z < b.z0 + b.d; z++) for (let x = b.x0; x < b.x0 + b.w; x++) yield [x, y, z];
}

/** The class of the voxel's water now. */
const classNow = (w: SimWorld, x: number, y: number, z: number): number => voxelClass(w.value(x, y, z), w.generated(x, y, z), w.classOf, x, y, z);

/** A scenario world under the tick engine, with what the proof reads of it. */
class Run {
  readonly w: SimWorld;
  readonly sim: ReturnType<typeof createScenarioSim>;
  /** The values the engine wrote since the last `rest` began. */
  writes = 0;
  /** The finite eighths the edits added so far, and the world's at the start. */
  edited = 0;
  readonly eighths: number;
  /** The voxels the readings look at: the whole band, or fewer when the caller knows that no water lies elsewhere. */
  readonly voxels: readonly Pos[];

  constructor(w: SimWorld, voxels: readonly Pos[] = [...band(w)]) {
    this.w = w;
    this.voxels = voxels;
    this.sim = createScenarioSim({ name: 'run', world: w, edits: [], seeds: [], meta: { box: [0, 0, 0, 0, 0, 0] } } as SimScenario, () => { this.writes++; });
    this.eighths = w.finiteEighths();
  }

  /** Applies a click (it changes its own voxel only). */
  edit(e: Edit): void {
    const before = this.eighthsAt(e.x, e.y, e.z);
    applyScenarioEdit(this.w, this.sim, e);
    this.edited += this.eighthsAt(e.x, e.y, e.z) - before;
  }
  /** The finite eighths the voxel holds. */
  private eighthsAt(x: number, y: number, z: number): number {
    const v = this.w.value(x, y, z);
    return isWater(v) && classNow(this.w, x, y, z) === CLASS_FINITE ? volumeOf(v & 0xFF) : 0;
  }
  /** A click at `p` writing `state` with no fluid. */
  set(p: Pos, state: number): void {
    this.edit({ x: p[0], y: p[1], z: p[2], op: 'set', value: state << 8, expect: this.w.value(...p), looseFluid: true });
  }

  /** Ticks until nothing is pending, at most `REST`; whether it rests. */
  rest(): boolean {
    this.writes = 0;
    for (let t = 0; t < REST && this.sim.pendingCount() > 0; t++) this.sim.tick();
    return this.sim.pendingCount() === 0 && this.sim.parkedCount() === 0;
  }

  /** The voxels that are not their generated value and hold water without bit 7. */
  changedPermanent(): Pos[] {
    const { w } = this;
    return this.voxels.filter((p) => {
      const v = w.value(...p);
      return isWater(v) && !fluidFinite(v & 0xFF) && v !== w.generated(...p);
    });
  }

  /** Those of them of the permanent class that no standing permanent source reaches over the blocks as they are. */
  sourceless(): Pos[] {
    const { w } = this;
    const changed = this.changedPermanent();
    if (changed.length === 0) return [];
    const r = createSimReader(engineWorld(w));
    const standing = (p: Pos): boolean => fluidType(r.protoFluid(...p)) === FLUID_WATER;
    const seeds: number[] = [];
    for (const p of this.voxels) if (w.protoFluid(...p) > 0 && standing(p) && classNow(w, ...p) === CLASS_PERMANENT) seeds.push(voxelKey(...p));
    const reached = sparseSettle(FLUID_WATER, r, seeds, voxelOfKey, voxelKey);
    return changed.filter((p) => classNow(w, ...p) === CLASS_PERMANENT && !standing(p) && !reached.has(voxelKey(...p)));
  }

  /** Schedules every permanent water voxel and every dry passable neighbour of one; how many. */
  wake(): number {
    const { w, sim } = this;
    let n = 0;
    for (const [x, y, z] of this.voxels) {
      if (!isWater(w.value(x, y, z)) || classNow(w, x, y, z) !== CLASS_PERMANENT) continue;
      n++;
      sim.schedule(x, y, z);
      for (const q of [[x - 1, y, z], [x + 1, y, z], [x, y - 1, z], [x, y + 1, z], [x, y, z - 1], [x, y, z + 1]] as const) {
        const v = w.value(...q);
        if (v >= 0 && isPassable(v >> 8) && (v & 0xFF) === NO_FLUID) sim.schedule(...q);
      }
    }
    return n;
  }
}

/**
 * In rock: the small F (0, 31, −2) and the permanent P (0, 31, 2) both give H (0, 31, 0) level 2; from there stairs go
 * down east, a block every 2, to x 58, and a run (`STAIRS_DUG`) is dug from their foot. H's column is 3 columns from the
 * foot's, (3, 0).
 */
function stairs(): SimWorld {
  const w = createSimWorld({ x0: -16, y0: 0, z0: -32, w: 80, h: 36, d: 80 }, () => STONE);
  for (let z = -1; z <= 1; z++) w.setBlock(0, 31, z, AIR);
  for (let x = 1; x <= 58; x++) for (const dy of [0, 1]) w.setBlock(x, 31 - (x >> 1) + dy, 0, AIR);
  w.setFluid(0, 31, -2, WATER_SOURCE).setFluid(0, 31, 2, WATER_SOURCE);
  w.generate();
  w.classOf = (_x, _y, z) => (z < 0 ? CLASS_FINITE : CLASS_PERMANENT);
  return w;
}
const STAIRS_DUG: readonly Pos[] = [[59, 2, 0], [59, 1, 0], [60, 1, 0]];

/** A flow's byte and a source's (constants of this module: `FlipWorld` reads them millions of times). */
const FLOW = water(3);
const SOURCE = WATER_SOURCE;

/** A 32-bit xorshift: `draw(n)` in 0 … n − 1. */
function xorshift(seed: number): (n: number) => number {
  let s = seed;
  return (n) => {
    s ^= s << 13;
    s ^= s >>> 17;
    s ^= s << 5;
    return (s >>> 0) % n;
  };
}

/**
 * A random world, 32 × 20 × 32: caves in rock (x, z −10 … 9, y 2 … 17; every third layer mostly floor) and 2 to 8
 * sources, each small or permanent by a toss. A flow is permanent when the permanent sources alone give it its value.
 */
function randomWorld(draw: (n: number) => number): SimWorld {
  const w = createSimWorld({ x0: -16, y0: 0, z0: -16, w: 32, h: 20, d: 32 }, () => STONE);
  const open = 35 + draw(55);
  const hole = 4 + draw(25);
  for (let y = 2; y <= 17; y++) for (let z = -10; z < 10; z++) for (let x = -10; x < 10; x++) if (draw(100) < (y % 3 === 0 ? hole : open)) w.setBlock(x, y, z, AIR);
  const sources = new Map<number, number>();
  for (let n = 2 + draw(7); n > 0; n--) {
    const p: Pos = [draw(20) - 10, 4 + draw(13), draw(20) - 10];
    w.setFluid(...p, WATER_SOURCE);
    sources.set(voxelKey(...p), draw(2) === 0 ? CLASS_FINITE : CLASS_PERMANENT);
  }
  w.generate();
  const seeds = [...sources].filter(([, c]) => c === CLASS_PERMANENT).map(([k]) => k);
  const permanent = sparseSettle(FLUID_WATER, createSimReader(engineWorld(w)), seeds, voxelOfKey, voxelKey);
  w.classOf = (x, y, z) => {
    const k = voxelKey(x, y, z);
    return sources.get(k) ?? (permanent.get(k) === codeOf(w.generated(x, y, z) & 0xFF) ? CLASS_PERMANENT : CLASS_FINITE);
  };
  return w;
}

/** Every voxel of a random world that can hold water: its caves, and the 2 blocks round them that an edit can open. */
const RANDOM_VOXELS: readonly Pos[] = (() => {
  const out: Pos[] = [];
  for (let y = 1; y <= 18; y++) for (let z = -12; z < 12; z++) for (let x = -12; x < 12; x++) out.push([x, y, z]);
  return out;
})();

/** The fluid bytes at `at`, each (x, y) at z 0; by default the mixed pool's channel, x 0 … 4. */
const row = (w: SimWorld, at: ReadonlyArray<readonly [x: number, y: number]> = [[0, 1], [1, 1], [2, 1], [3, 1], [4, 1]]): number[] =>
  at.map(([x, y]) => fluidAt(w, x, y, 0));
/** The water in the run dug from the mixed pool. */
const dugWater = (w: SimWorld): number => [...band(w)].filter(([x, y, z]) => y < 1 && isWater(w.value(x, y, z))).length;

describe('the proof (SP7f spec §7.2): permanent water feeds only while permanent water feeds it', () => {
  // With `held` always 0 the first row reads 147 148 149 149 0: the pool recedes and the small water runs into it.
  test('the mixed pool: P walled, the channel dug, F walled: nothing permanent is left, so nothing runs', () => {
    const s = mixedPoolScenario();
    const t = new Run(s.world);
    const rows = [[16, 17, 18, 0, 0], [16, 17, 18, 0, 0], [0, 17, 18, 0, 0]];
    const eighths = [15, 15, 7];
    s.edits.forEach((step, i) => {
      for (const e of step) t.edit(e);
      expect(t.rest(), `step ${i}: at rest`).toBe(true);
      expect(row(s.world), `step ${i}: the channel`).toEqual(rows[i]);
      expect(dugWater(s.world), `step ${i}: the dug run`).toBe(0);
      expect(s.world.finiteEighths(), `step ${i}: the small water`).toBe(eighths[i]);
      expect(t.changedPermanent(), `step ${i}`).toEqual([]);
    });
  });

  test('the mixed pool, the channel dug before P is walled: the water in it runs, then all of it recedes', () => {
    const s = mixedPoolScenario();
    const t = new Run(s.world);
    for (const e of s.edits[1]!) t.edit(e);
    expect(t.rest()).toBe(true);
    expect(dugWater(s.world), 'P feeds the dug run').toBeGreaterThan(10);
    expect(t.sourceless()).toEqual([]);
    for (const e of s.edits[0]!) t.edit(e);
    expect(t.rest()).toBe(true);
    expect(dugWater(s.world), 'the dug run').toBe(0);
    expect(row(s.world)).toEqual([16, 17, 18, 0, 0]);
    expect(t.changedPermanent()).toEqual([]);
  });

  test('the joint: a stream that small water alone still keeps stops feeding, though none of its bytes change', () => {
    // In rock at y 1: the small F (0, 1, −2) and the permanent P (0, 1, 2) both give (0, 1, 0) level 2; from there a
    // stream runs east, x 1 … 3 (levels 3 … 5). A run is dug from its end: down at x 4, then east.
    const w = rock();
    for (let z = -1; z <= 1; z++) w.setBlock(0, 1, z, AIR);
    for (let x = 1; x <= 3; x++) w.setBlock(x, 1, 0, AIR);
    w.setFluid(0, 1, -2, WATER_SOURCE).setFluid(0, 1, 2, WATER_SOURCE);
    w.generate();
    w.classOf = (_x, _y, z) => (z < 0 ? CLASS_FINITE : CLASS_PERMANENT);
    const stream = (): number[] => [0, 1, 2, 3].map((x) => fluidAt(w, x, 1, 0));
    expect(stream()).toEqual([2, 3, 4, 5].map((k) => water(k)));
    const t = new Run(w);
    for (const p of [[4, 1, 0], [4, 0, 0], [4, -1, 0], [5, -1, 0], [6, -1, 0]] as const) t.set(p, AIR);
    expect(t.rest()).toBe(true);
    expect(dugWater(w), 'P feeds the dug run').toBe(4);
    t.set([0, 1, 2], STONE);
    expect(t.rest()).toBe(true);
    expect(stream(), 'kept by the small water').toEqual([2, 3, 4, 5].map((k) => water(k)));
    expect(t.changedPermanent(), 'the dug run, with no source').toEqual([]);
    // The stone broken, the permanent source is back (§3.2): the stream feeds again, with no byte of its own changed.
    t.set([0, 1, 2], AIR);
    expect(w.value(0, 1, 2)).toBe(w.generated(0, 1, 2));
    expect(t.rest()).toBe(true);
    expect(stream()).toEqual([2, 3, 4, 5].map((k) => water(k)));
    expect(dugWater(w), 'the dug run again').toBe(4);
  });

  test('the joint, one flow farther: the stream below a held flow stops feeding once its own permanent feeder goes', () => {
    // As above, but H (0, 1, 0), level 2, has the small F (0, 1, −2) and the permanent P (−2, 1, 0); X (1, 1, 0), level 3,
    // has H and a second permanent source's run, Q (1, 1, 3); the stream runs on east, x 2 … 4, to the dug run at x 5.
    const w = rock();
    for (const [x, z] of [[0, -1], [0, 0], [-1, 0], [1, 0], [1, 1], [1, 2], [2, 0], [3, 0], [4, 0]] as const) w.setBlock(x, 1, z, AIR);
    w.setFluid(0, 1, -2, WATER_SOURCE).setFluid(-2, 1, 0, WATER_SOURCE).setFluid(1, 1, 3, WATER_SOURCE);
    w.generate();
    w.classOf = (_x, _y, z) => (z < 0 ? CLASS_FINITE : CLASS_PERMANENT);
    const stream = (): number[] => [0, 1, 2, 3, 4].map((x) => fluidAt(w, x, 1, 0));
    const kept = [2, 3, 4, 5, 6].map((k) => water(k));
    expect(stream()).toEqual(kept);
    const t = new Run(w);
    for (const p of [[5, 1, 0], [5, 0, 0], [5, -1, 0], [6, -1, 0]] as const) t.set(p, AIR);
    expect(t.rest()).toBe(true);
    expect(dugWater(w), 'the dug run').toBe(3);
    t.set([-2, 1, 0], STONE);
    expect(t.rest()).toBe(true);
    expect(dugWater(w), 'Q still feeds it, H held').toBe(3);
    // Now only H gives X its value, and H is held: none of X's givers is small water itself.
    t.set([1, 1, 3], STONE);
    expect(t.rest()).toBe(true);
    expect(stream()).toEqual(kept);
    expect(t.changedPermanent(), 'the dug run, with no source').toEqual([]);
  });

  test('the joint past a column that is not there: the stream waits for it, and the run dug at its end follows once it is back', () => {
    const w = stairs();
    const t = new Run(w, [...band(w)].filter(([, , z]) => Math.abs(z) <= 3));
    /** Ticks while there is work, parked water inside the disc included, at most 200. */
    const run = (): void => { for (let n = 0; n < 200 && t.sim.nextDue() !== -1; n++) t.sim.tick(); };
    const wet = (): number => STAIRS_DUG.filter((p) => isWater(w.value(...p))).length;
    for (const p of STAIRS_DUG) t.set(p, AIR);
    run();
    expect([wet(), t.sim.parkedCount()], 'P feeds the dug run').toEqual([3, 0]);
    // P walled with the column gone: no byte of the stream changes, so only H knows that the run has to be looked at.
    w.unpublish(3, 0);
    t.set([0, 31, 2], STONE);
    run();
    expect([t.sim.pendingCount(), t.sim.parkedCount()], 'H waits').toEqual([0, 1]);
    w.publish(3, 0);
    expect(wet()).toBe(3);
    run();
    expect([wet(), t.sim.pendingCount(), t.sim.parkedCount()], 'nothing feeds the dug run').toEqual([0, 0, 0]);
    expect(t.changedPermanent()).toEqual([]);
    // P back with the class of a flow on the way missing: the same.
    const classOf = w.classOf;
    w.classOf = (x, y, z) => (x === 50 ? CLASS_MISSING : classOf(x, y, z));
    t.set([0, 31, 2], AIR);
    run();
    expect([wet(), t.sim.pendingCount()]).toEqual([0, 0]);
    expect(t.sim.parkedCount(), 'H waits').toBeGreaterThan(0);
    w.classOf = classOf;
    run();
    expect([wet(), t.sim.pendingCount(), t.sim.parkedCount()], 'P feeds it again').toEqual([3, 0, 0]);
  });

  test('the joint past a column that is not there, asked by every flow of the stream in one step: each sleeps for the column, and the dug run follows', () => {
    const w = stairs();
    const t = new Run(w, [...band(w)].filter(([, , z]) => Math.abs(z) <= 3));
    const run = (): void => { for (let n = 0; n < 200 && t.sim.nextDue() !== -1; n++) t.sim.tick(); };
    const wet = (): number => STAIRS_DUG.filter((p) => isWater(w.value(...p))).length;
    for (const p of STAIRS_DUG) t.set(p, AIR);
    run();
    w.unpublish(3, 0);
    t.set([0, 31, 2], STONE);
    t.wake();
    run();
    const waiting = t.sim.parkedCount();
    expect(waiting, 'held flows that lead to the column').toBeGreaterThan(50);
    expect([t.sim.tick().updates, t.sim.parkedCount(), wet()], 'asleep').toEqual([0, waiting, 0]);
    w.publish(3, 0);
    expect(wet()).toBe(3);
    run();
    expect([wet(), t.sim.pendingCount(), t.sim.parkedCount()], 'nothing feeds the dug run').toEqual([0, 0, 0]);
    expect(t.changedPermanent()).toEqual([]);
  });

  for (const gone of ['not Published', 'without its proto'] as const) {
    test(`water that waits for a column sleeps until it comes: the stairs' column ${gone}`, () => {
      const away = colKey(3, 0);
      /** The stairs under an engine of their own, which names the columns it marks dirty. */
      const setUp = () => {
        const w = stairs();
        const base = engineWorld(w);
        const dirty: number[] = [];
        /** The column is not Published, its proto there (the ring past the last Published column). */
        let unpublished = false;
        const isOut = (cx: number, cz: number): boolean => unpublished && colKey(cx, cz) === away;
        const sim = createFluidSim({
          world: {
            ...base,
            published: (cx, cz) => !isOut(cx, cz) && base.published(cx, cz),
            value: (x, y, z) => (isOut(x >> 4, z >> 4) ? -1 : base.value(x, y, z)),
            // As the store: a column without its proto has no generated value either.
            generated: (x, y, z) => (base.noProto.has(colKey(x >> 4, z >> 4)) ? -1 : base.generated(x, y, z)),
          },
          classOf: w.classOf, lacked: () => NaN, decorated: () => true, drain: createDrainMaps(), drying: null,
          markDirty: (keys) => { dirty.push(...keys); },
        });
        const set = (p: Pos, state: number): void => applyScenarioEdit(w, sim, { x: p[0], y: p[1], z: p[2], op: 'set', value: state << 8, expect: w.value(...p), looseFluid: true });
        for (const p of STAIRS_DUG) set(p, AIR);
        for (let n = 0; n < 200 && sim.nextDue() !== -1; n++) sim.tick();
        return {
          w, sim, dirty, set,
          leave: (): void => { if (gone === 'not Published') unpublished = true; else base.noProto.add(away); },
          back: (): void => { if (gone === 'not Published') unpublished = false; else base.noProto.delete(away); },
        };
      };
      const t = setUp();
      t.leave();
      t.set([0, 31, 2], STONE);
      for (let n = 0; n < 50 && t.sim.pendingCount() > 0; n++) t.sim.tick();
      // Without the proto, the stream's first flow in the column waits too, in a column that may not tick.
      const parked = gone === 'not Published' ? 1 : 2;
      expect([t.sim.pendingCount(), t.sim.parkedCount()], 'H waits').toEqual([0, parked]);
      // Its tick is saved as any parked one, at delay 0, and the loop stays awake for the column.
      const saved = t.sim.ticksOf(0, 0);
      expect(saved).toEqual([{ packedPos: ((31 - MIN_Y) << 8), dueOffset: 0 }]);
      /** H's ticks, waiting or not. */
      const ofH = (): number => t.sim.ticksOf(0, 0).length;
      const { missing } = t.sim;
      t.dirty.length = 0;
      for (let n = 0; n < 40; n++) {
        expect(t.sim.nextDue()).toBe(t.sim.simTick + 1);
        const r = t.sim.tick();
        expect([r.updates, r.parked, r.deferred, t.sim.parkedCount()], `tick ${n}`).toEqual([0, 0, 0, parked]);
      }
      expect([t.sim.missing, t.dirty], 'not evaluated, nothing marked dirty').toEqual([missing, []]);
      // The disc leaves it and comes back: still asleep, the column still away.
      t.sim.setDisc(40, 0, 2);
      t.sim.setDisc(0, 0, 6);
      expect([t.sim.tick().updates, t.sim.parkedCount(), t.dirty]).toEqual([0, parked, []]);
      // A neighbour's change wakes it: it is looked at once more.
      t.sim.schedule(0, 31, 0);
      expect([t.sim.tick().updates, t.sim.tick().updates, ofH()]).toEqual([1, 0, 1]);
      // A reload looks at it once, and it waits again.
      t.sim.dropAllTicks();
      t.sim.loadTicks(0, 0, saved);
      expect([t.sim.tick().updates, t.sim.tick().updates, ofH()]).toEqual([1, 0, 1]);
      t.back();
      t.sim.tick();
      expect(ofH(), 'looked at by the first tick that can read the column').toBe(0);
      for (let n = 0; n < 200 && t.sim.nextDue() !== -1; n++) t.sim.tick();
      expect([t.sim.pendingCount(), t.sim.parkedCount()]).toEqual([0, 0]);
      // The same end as with the column never gone.
      const u = setUp();
      u.set([0, 31, 2], STONE);
      for (let n = 0; n < 200 && u.sim.nextDue() !== -1; n++) u.sim.tick();
      expect([...band(t.w)].filter((p) => t.w.value(...p) !== u.w.value(...p))).toEqual([]);
      expect(STAIRS_DUG.filter((p) => isWater(t.w.value(...p)))).toEqual([]);
    });
  }

  test('a fall cut and restored returns to its generated bytes, no entry left', () => {
    const s = springFallCut();
    const t = new Run(s.world);
    for (const step of s.edits) {
      for (const e of step) t.edit(e);
      expect(t.rest()).toBe(true);
      expect(t.writes).toBeGreaterThan(0);
    }
    let entries = 0;
    for (const p of band(s.world)) {
      expect(s.world.value(...p), p.join()).toBe(s.world.generated(...p));
      if (s.world.entry(...p) !== NO_ENTRY) entries++;
    }
    expect(entries).toBe(0);
  });

  test('an orphan below a dam: touched past its foot it stays, stopped at its top it empties', () => {
    // A corridor x 0 … 9 at y 1, z 0; its source and first flow are then taken out of the proto and the generated bytes,
    // so the run x 2 … 7 (levels 2 … 7) has no feeder.
    for (const last of [2, 8]) {
      const w = rock();
      for (let x = 0; x <= 9; x++) w.setBlock(x, 1, 0, AIR);
      w.setFluid(0, 1, 0, WATER_SOURCE);
      w.generate();
      for (const x of [0, 1]) w.setFluid(x, 1, 0, NO_FLUID).setBlock(x, 1, 0, STONE);
      const run = (): number[] => [2, 3, 4, 5, 6, 7].map((x) => fluidAt(w, x, 1, 0));
      expect(run()).toEqual([2, 3, 4, 5, 6, 7].map((k) => water(k)));
      const t = new Run(w);
      // The drop searches that read x 9 are those of x 5 … 7 (§7.4), so x 4 … 8 are evaluated and x 3 looked at.
      t.set([9, 1, 0], STONE);
      expect(t.rest()).toBe(true);
      expect(t.writes).toBe(0);
      // x 2 itself, or x 8, whose waking goes one voxel farther up the run: x 3 is evaluated and looks at x 2, the top.
      t.set([last, 1, 0], STONE);
      expect(t.rest()).toBe(true);
      expect(run(), `stone at x ${last}`).toEqual([0, 0, 0, 0, 0, 0]);
    }
  });

  test('all permanent water woken: nothing changes', () => {
    // The stairs of `staircaseWorld` with a lake's source on top and a spring at (12, 6, 1), classified.
    const stairs = createSimWorld({ x0: -32, y0: -4, z0: -32, w: 96, h: 24, d: 96 }, () => STONE);
    for (let x = 0; x < 28; x++) for (let y = 12 - (x >> 1); y <= 13; y++) stairs.setBlock(x, y, 0, AIR);
    stairs.setFluid(0, 12, 0, WATER_SOURCE).setFluid(12, 6, 1, WATER_SOURCE);
    stairs.generate();
    stairs.classOf = stairs.classify(uniformSample({ lakeMask: 1, surfaceWaterLevel: 120 }));
    expect([stairs.classOf(0, 12, 0), stairs.classOf(12, 6, 1)]).toEqual([CLASS_FINITE, CLASS_PERMANENT]);
    // The sea wall's cave as generated with its wall open.
    const cave = smallVoxelDrained().world;
    cave.classOf = () => CLASS_PERMANENT;
    for (const [name, w] of [['the pool', mixedPoolScenario().world], ['the fall', springFallCut().world], ['the stairs', stairs], ['the cave', cave]] as const) {
      const t = new Run(w);
      expect(t.wake(), name).toBeGreaterThan(1);
      expect(t.rest(), name).toBe(true);
      expect(t.writes, name).toBe(0);
    }
  });

  test('300 random worlds (seed 4242), all their permanent water woken: nothing changes', () => {
    const draw = xorshift(4242);
    const seen = { woken: 0, held: 0 };
    for (let n = 0; n < 300; n++) {
      const w = randomWorld(draw);
      const t = new Run(w, RANDOM_VOXELS);
      seen.woken += t.wake();
      expect(t.rest(), `world ${n}`).toBe(true);
      expect(t.writes, `world ${n}`).toBe(0);
      const flow = createLocalFlow(engineWorld(w), (x, y, z) => classNow(w, x, y, z));
      for (const p of RANDOM_VOXELS) if (isWater(w.value(...p))) seen.held += flow.held(...p);
    }
    // The sample holds what it is for.
    expect(Math.min(seen.woken, seen.held)).toBeGreaterThan(300);
  });

  /**
   * One sample in three tests: whole, it took 38.9 s on CI's slowest runner, over the unit project's 30. The worlds come
   * from one stream of draws, and what is drawn hangs on the worlds before, so no part can start further on: `upTo` runs
   * every world not run yet, and a part run alone runs those of the parts before it too.
   */
  describe('300 random worlds (seed 4242), 6 random edits each: all rest, no stream runs without a source, and the small water is conserved', () => {
    const draw = xorshift(4242);
    const seen = { edits: 0, changed: 0 };
    /** The worlds run so far. */
    let done = 0;
    /** The first world that failed: the parts after it fail with it, since their worlds follow from its. */
    let failure: { readonly error: unknown } | null = null;

    /** World `n`: made, edited, run to rest and read. */
    const runWorld = (n: number): void => {
      const w = randomWorld(draw);
      const t = new Run(w, RANDOM_VOXELS);
      const name = `world ${n}`;
      const wet = RANDOM_VOXELS.filter((p) => isWater(w.value(...p)));
      for (let e = 0; e < 6; e++) {
        const f = wet[draw(wet.length)]!;
        const p: Pos = [f[0] + draw(5) - 2, f[1] + draw(3) - 1, f[2] + draw(5) - 2];
        t.set(p, isPassable(w.value(...p) >> 8) ? STONE : AIR);
        seen.edits++;
        for (let k = draw(60); k > 0; k--) t.sim.tick();
      }
      expect(t.rest(), `${name}: at rest`).toBe(true);
      expect(t.sourceless(), `${name}: permanent water with no source`).toEqual([]);
      expect(w.finiteEighths() + t.sim.absorbed, `${name}: the small water`).toBe(t.eighths + t.edited);
      expect(t.sim.missing, name).toBe(0);
      seen.changed += t.changedPermanent().length;
    };
    /** Runs the worlds not run yet below `end`; throws the first failure again. */
    const upTo = (end: number): void => {
      if (failure !== null) throw failure.error;
      try {
        for (; done < end; done++) runWorld(done);
      } catch (error) {
        failure = { error };
        throw error;
      }
    };

    test('worlds 0 to 99', () => upTo(100));
    test('worlds 100 to 199', () => upTo(200));
    test('worlds 200 to 299, and what the sample holds', () => {
      upTo(300);
      expect(seen.edits).toBe(1800);
      expect(seen.changed).toBeGreaterThan(300);
    });
  });
});

/** A `SimWorld` over a `ProtoWorld` window (its blocks, proto fluid and cave bytes copied), not yet generated. */
function simOf(p: ProtoWorld): SimWorld {
  const w = createSimWorld({ x0: p.x0, y0: p.yLo, z0: p.z0, w: p.W, h: p.H, d: p.W }, () => AIR);
  w.proto.blocks.set(p.blocks);
  w.proto.fluids.set(p.fluids);
  w.proto.caves.set(p.caves);
  return w;
}

/** The rule over `w` as it is now. */
const ruleOf = (w: SimWorld): LocalFlow => createLocalFlow(engineWorld(w), (x, y, z) => classNow(w, x, y, z));
/** Lava's rule over `w` as it is now. */
const lavaRule = (w: SimWorld): LocalFlow => createLocalFlow(engineWorld(w), (x, y, z) => classNow(w, x, y, z), undefined, undefined, FLUID_LAVA);

describe('the mark (SP7f spec §7.3): bit 6, permanent water where small water was generated', () => {
  /** The staircase's last steps, from above the voxel the pond fills to the permanent sink. */
  const STEPS = [[12, 7], [12, 6], [13, 6], [14, 6], [14, 5], [14, 4]] as const;
  /** Both end so: the stream runs on, marked wherever its byte is the small water's generated one. */
  const RUN = [18, 88, 81, 82, 88, 16];

  test('the pump: the pond taken, the stream takes its place and runs on, and all rests', () => {
    const s = pumpScenario();
    const t = new Run(s.world);
    for (const e of s.edits[0]!) t.edit(e);
    expect(t.rest()).toBe(true);
    expect(t.sim.simTick).toBeLessThanOrEqual(50);
    expect(row(s.world, STEPS)).toEqual(RUN);
    expect(t.sim.absorbed).toBe(44);
    expect(s.world.finiteEighths() + t.sim.absorbed, 'the small water is conserved').toBe(t.eighths + t.edited);
    expect(s.world.entry(12, 6, 0), 'a marked voxel has its entry').toBe((AIR << 8) | 88);
    expect(t.sourceless()).toEqual([]);
  });

  test('the stall: the pond taken, then the plug broken: the stream runs past the steps where small water was', () => {
    const s = stallScenario();
    const t = new Run(s.world);
    const rests: number[] = [];
    for (const step of s.edits) {
      for (const e of step) t.edit(e);
      const from = t.sim.simTick;
      expect(t.rest()).toBe(true);
      rests.push(t.sim.simTick - from);
    }
    // The small water alone drains first, its last write at tick 65; then the stream takes one round a step.
    expect(rests).toEqual([70, 40]);
    expect(row(s.world, STEPS)).toEqual(RUN);
    expect(fluidAt(s.world, 11, 7, 0)).toBe(17);
    expect(s.world.finiteEighths() + t.sim.absorbed, 'the small water is conserved').toBe(t.eighths + t.edited);
    expect(t.sourceless()).toEqual([]);
  });
});

describe('the rule, voxel by voxel (SP7f spec §7.1, §7.2)', () => {
  test('on 8 random water-only windows with a random third of the proto sources small, run to rest from dry, the rule equals the settle with those seeds withheld', () => {
    let wet = 0;
    for (let seed = 1; seed <= 8; seed++) {
      const p = randomProtoWorld(seed, { lava: false });
      const all = p.seeds();
      const rng = new Xoshiro128(700 + seed);
      const small = new Set<number>();
      for (const k of all) if (rng.nextInt(3) === 0) small.add(k);
      expect(small.size).toBeGreaterThan(0);
      const kept = all.filter((k) => !small.has(k));
      // The settle with the small seeds withheld (their voxels keep their proto sources).
      const g = new Map<number, number>();
      settleWindow(p, kept, kept.length, Int32Array.from([p.x0, p.z0, p.x1, p.z1]), { set: (x, y, z, byte) => { g.set(p.key(x, y, z), byte); } }, createSettleScratch(), () => false);
      const w = simOf(p);
      w.generate(kept);
      w.clearFlows();
      const isSmall = (x: number, y: number, z: number): boolean => small.has(p.key(x, y, z));
      w.classOf = (x, y, z) => (isSmall(x, y, z) ? CLASS_FINITE : CLASS_PERMANENT);
      const stepper = createStepper(engineWorld(w), w.classOf);
      // Rounds over what the round before scheduled; the small sources stand still, as the settle leaves them.
      let pending = new Map<number, Pos>();
      const schedule = (x: number, y: number, z: number): void => { if (w.value(x, y, z) >= 0 && !isSmall(x, y, z)) pending.set(p.key(x, y, z), [x, y, z]); };
      for (const v of band(w)) schedule(...v);
      let rounds = 0;
      for (; pending.size > 0; rounds++) {
        expect(rounds, `window ${seed}: at rest`).toBeLessThan(400);
        const due = [...pending.values()];
        pending = new Map();
        stepper.beginTick(w.snapshot());
        for (const v of due) stepper.step(...v, schedule);
      }
      let differ = 0;
      for (const [x, y, z] of band(w)) {
        if (isSmall(x, y, z)) continue;
        const b = g.get(p.key(x, y, z)) ?? p.fluid(x, y, z);
        if (fluidAt(w, x, y, z) !== b) differ++;
        if (fluidType(b) === FLUID_WATER) wet++;
      }
      expect(differ, `window ${seed}`).toBe(0);
    }
    expect(wet).toBeGreaterThan(500);
  });

  test('a lone source on a plane: the radius-7 diamond', () => {
    const w = plane().setFluid(0, 1, 0, WATER_SOURCE);
    w.generate();
    const flow = ruleOf(w);
    let n = 0;
    for (let z = -16; z < 16; z++) for (let x = -16; x < 16; x++) {
      const m = Math.abs(x) + Math.abs(z);
      if (m <= 7) n++;
      if (m > 0) expect(flow.offer(x, 1, z), `${x},1,${z}`).toBe(m <= 7 ? 1 + m : FLUID_VALUE_DRY);
      if (m > 0 && m <= 7) expect(fluidAt(w, x, 1, z)).toBe(water(m));
      expect(flow.offer(x, 2, z)).toBe(FLUID_VALUE_DRY);
      expect(flow.held(x, 1, z)).toBe(0);
    }
    expect(n).toBe(113);

    // With the flows cleared only the source holds water: its 4 sides are offered level 1, nothing else anything.
    w.clearFlows();
    const dry = ruleOf(w);
    for (const [x, y, z] of band(w)) expect(dry.offer(x, y, z), `${x},${y},${z}`).toBe(y === 1 && Math.abs(x) + Math.abs(z) === 1 ? 2 : FLUID_VALUE_DRY);
  });

  test('an offer into lava is dropped', () => {
    const w = plane().setFluid(0, 1, 0, WATER_SOURCE);
    w.write(1, 1, 0, (AIR << 8) | packFluid(FLUID_LAVA, 2));
    const flow = ruleOf(w);
    expect([[1, 0], [-1, 0], [0, 1]].map(([x, z]) => flow.offer(x!, 1, z!))).toEqual([FLUID_VALUE_DRY, 2, 2]);
  });

  test('two flows feeding each other with no source end dry', () => {
    const w = plane();
    w.write(0, 1, 0, (AIR << 8) | water(1));
    w.write(1, 1, 0, (AIR << 8) | water(1));
    const t = new Run(w);
    expect(t.wake()).toBe(2);
    expect(t.rest()).toBe(true);
    for (const p of band(w)) expect(w.value(...p), p.join()).toBe(w.generated(...p));
  });

  test('the new-source rule over standing sources', () => {
    // Between two standing generated sources over rock: a source.
    const a = plane().setFluid(0, 1, 0, WATER_SOURCE).setFluid(2, 1, 0, WATER_SOURCE);
    expect(ruleOf(a).offer(1, 1, 0)).toBe(FLUID_VALUE_SOURCE);
    // Between one and a source the sim wrote (no proto): a flow.
    const b = plane().setFluid(0, 1, 0, WATER_SOURCE);
    b.write(2, 1, 0, (AIR << 8) | WATER_SOURCE);
    expect(ruleOf(b).offer(1, 1, 0)).toBe(2);
  });

  test('a lake\'s sources never offer, but count for the new-source rule', () => {
    // A permanent source at x 0 and a lake source at x 2, the flows cleared.
    const w = plane().setFluid(0, 1, 0, WATER_SOURCE).setFluid(2, 1, 0, WATER_SOURCE);
    w.classOf = (x) => (x === 2 ? CLASS_FINITE : CLASS_PERMANENT);
    const flow = ruleOf(w);
    expect(flow.offer(1, 1, 0)).toBe(FLUID_VALUE_SOURCE);
    for (const [x, z] of [[3, 0], [2, 1], [2, -1]] as const) expect(flow.offer(x, 1, z)).toBe(FLUID_VALUE_DRY);
    expect(flow.offer(-1, 1, 0)).toBe(2);
  });

  test('what is missing is said, never guessed: a class, or a column the walk up needs', () => {
    // A corridor x 0 … 5 at y 1, z 0 in rock, its source at x 0.
    const w = rock();
    for (let x = 1; x <= 5; x++) w.setBlock(x, 1, 0, AIR);
    w.setFluid(0, 1, 0, WATER_SOURCE);
    w.generate();
    w.classOf = (x) => (x === 0 ? CLASS_MISSING : CLASS_PERMANENT);
    const flow = ruleOf(w);
    expect([flow.offer(1, 1, 0), flow.held(1, 1, 0), flow.held(3, 1, 0)]).toEqual([-1, CLASS_MISSING, CLASS_MISSING]);
    expect(flow.offer(0, 1, 0), 'offered by x 1, which waits for its own source').toBe(-1);
    // The classes there, within the same step: nothing missing was kept.
    w.classOf = () => CLASS_PERMANENT;
    expect([flow.offer(1, 1, 0), flow.held(1, 1, 0), flow.held(3, 1, 0)]).toEqual([2, 0, 0]);
    // But a column beside the source's is not Published.
    expect(ruleOf(w).held(1, 1, 0)).toBe(0);
    w.unpublish(-1, 0);
    expect(ruleOf(w).held(1, 1, 0)).toBe(CLASS_MISSING);
  });

  /**
   * In rock: a source at (0, 45, 0), stairs down east from it, a block every 2, to x 50, then `n` terraces of 3 × 3, each
   * a block lower and 2 blocks farther on x and on z, its near corner under the far corner of the one before. Its last
   * flow, and the reads of `published` its one evaluation makes on the tick engine, column (−1, 0) not Published.
   */
  const terraces = (n: number): { last: Pos; level: number; reads: number; parked: number } => {
    const w = createSimWorld({ x0: -16, y0: 4, z0: -16, w: 112, h: 44, d: 112 }, () => STONE);
    for (let x = 1; x <= 50; x++) for (const dy of [0, 1]) w.setBlock(x, 45 - (x >> 1) + dy, 0, AIR);
    for (let k = 0; k < n; k++) for (let a = 0; a <= 2; a++) for (let b = 0; b <= 2; b++) w.setBlock(50 + 2 * k + a, 20 - k, 2 * k + b, AIR);
    w.setFluid(0, 45, 0, WATER_SOURCE);
    w.generate();
    w.unpublish(-1, 0);
    const base = engineWorld(w);
    let reads = 0;
    const sim = createFluidSim({
      world: { ...base, published: (cx, cz) => { reads++; return base.published(cx, cz); } },
      classOf: w.classOf, lacked: () => NaN, decorated: () => true, drain: createDrainMaps(), drying: null,
    });
    const last: Pos = [50 + 2 * n, 21 - n, 2 * n];
    sim.schedule(...last, 1);
    expect(sim.tick().updates).toBe(1);
    return { last, level: fluidAt(w, ...last), reads, parked: sim.parkedCount() };
  };

  test('a stream whose top is not there is walked once an evaluation, not once for each way down its terraces', () => {
    // Kept nowhere, a missing answer is asked again on every way up: 4 terraces read 1.2 million times, 6 times what 3 do.
    const [short, long] = [4, 12].map((n) => {
      const t = terraces(n);
      expect(t.level, `${n} terraces: the last flow`).toBe(water(4));
      expect(t.parked, `${n} terraces: it waits`).toBe(1);
      expect(t.reads, `${n} terraces`).toBeLessThan(2_000);
      return t.reads;
    });
    // Each terrace has 9 flows, looked at once by each of the evaluation's questions.
    expect((long! - short!) / 8, 'reads a terrace').toBeLessThan(100);
  });

  test('the joint walks a stream whose end is not there once a step: each flow of it that is asked waits for the same column', () => {
    // A small source's stairs, every flow of them held; the column of the last ones is not Published.
    for (const columns of [3, 6]) {
      const to = 16 * columns;
      const w = createSimWorld({ x0: -16, y0: 0, z0: -16, w: to + 32, h: 8 * columns + 8, d: to + 32 }, () => STONE);
      const top = 8 * columns + 4;
      for (let x = 1; x < to; x++) for (const dy of [0, 1]) w.setBlock(x, top - (x >> 1) + dy, 0, AIR);
      w.setFluid(0, top, 0, WATER_SOURCE);
      w.generate();
      w.classOf = (x) => (x === 0 ? CLASS_FINITE : CLASS_PERMANENT);
      w.unpublish(columns - 1, 0);
      const flows = [...band(w)].filter((p) => p[0] > 0 && isWater(w.value(...p)));
      expect(flows.length).toBeGreaterThan(20 * (columns - 1));
      const down = [...flows].sort((a, b) => b[1] - a[1] || a[0] - b[0]);
      for (const order of [down, [...down].reverse()]) {
        const lacks: number[] = [];
        const flow = createLocalFlow(engineWorld(w), (x, y, z) => classNow(w, x, y, z), (cx, cz) => { if (!lacks.includes(colKey(cx, cz))) lacks.push(colKey(cx, cz)); });
        let visits = 0;
        for (const p of order) {
          lacks.length = 0;
          expect(flow.joint(...p, () => { visits++; }, lacks), p.join()).toBe(true);
          expect(lacks, p.join()).toEqual([colKey(columns - 1, 0)]);
        }
        expect(visits).toBeLessThanOrEqual(flows.length);
      }
    }
  });

  test('a joint waits only where its own way leads to what is missing', () => {
    // The small source (8, 3, 0) falls into a corridor at y 1, x 2 … 12. Column (−1, 0), not Published, is looked at from
    // x 5 down: the west arm leads to it, the east arm does not, though the first walk took both.
    const w = rock();
    for (let x = 2; x <= 12; x++) w.setBlock(x, 1, 0, AIR);
    w.setBlock(8, 2, 0, AIR).setFluid(8, 3, 0, WATER_SOURCE);
    w.generate();
    w.classOf = (_x, y) => (y === 3 ? CLASS_FINITE : CLASS_PERMANENT);
    w.unpublish(-1, 0);
    const lacks: number[] = [];
    const flow = createLocalFlow(engineWorld(w), (x, y, z) => classNow(w, x, y, z), (cx, cz) => { lacks.push(colKey(cx, cz)); });
    const visited: number[] = [];
    const ask = (x: number): boolean => { lacks.length = 0; return flow.joint(x, 1, 0, (qx) => { visited.push(qx); }, lacks); };
    expect(ask(8)).toBe(true);
    expect(visited.sort((a, b) => a - b), 'all but those too near the column').toEqual([6, 7, 9, 10, 11, 12]);
    expect([ask(6), lacks]).toEqual([true, [colKey(-1, 0)]]);
    expect([ask(10), lacks]).toEqual([false, []]);
  });

  test('the joint starts where small water or a held flow that could give the flow its value has gone, not where other water has (Task 23e)', () => {
    // At y 1 in rock, V (0, 1, 0) at level 2 between the sources (0, 1, −2) and (0, 1, 2); a stream x 1 … 3 from V.
    const corridor = (): SimWorld => {
      const w = rock();
      for (const z of [-1, 0, 1]) w.setBlock(0, 1, z, AIR);
      for (let x = 1; x <= 3; x++) w.setBlock(x, 1, 0, AIR);
      w.setFluid(0, 1, -2, WATER_SOURCE).setFluid(0, 1, 2, WATER_SOURCE);
      w.generate();
      expect([-1, 0, 1].map((z) => fluidAt(w, 0, 1, z))).toEqual([water(1), water(2), water(1)]);
      return w;
    };
    const joint = (w: SimWorld, classOf: SimWorld['classOf']): unknown[] => {
      w.classOf = classOf;
      const kindOf = (v: number, x: number, y: number, z: number): number => voxelClass(v, w.generated(x, y, z), w.classOf, x, y, z);
      const visited: number[] = [];
      return [createLocalFlow(engineWorld(w), (x, y, z) => classNow(w, x, y, z), undefined, kindOf).joint(0, 1, 0, (x) => { visited.push(x); }, []), visited];
    };
    const w = corridor();
    const small = (_x: number, _y: number, z: number): number => (z > 0 ? CLASS_FINITE : CLASS_PERMANENT);
    expect(joint(w, small), 'beside small water').toEqual([false, [1, 2, 3]]);
    // Its small giver dry, walled, or thinner by the sim's hand; the stream below V as generated.
    for (const v of [AIR << 8, STONE << 8, (AIR << 8) | packFluid(FLUID_WATER, 6, false, false, true)]) {
      w.write(0, 1, 1, v);
      expect(joint(w, small), `(0, 1, 1) holds ${v}`).toEqual([false, [1, 2, 3]]);
      expect(joint(w, () => CLASS_PERMANENT), 'it was no small water').toEqual([false, []]);
      expect(joint(w, (_x, _y, z) => (z > 0 ? CLASS_MISSING : CLASS_PERMANENT)), 'its class missing: V waits').toEqual([true, []]);
    }
    // Small water V gave its own value to could not hold V.
    w.write(0, 1, 1, w.generated(0, 1, 1));
    w.write(1, 1, 0, AIR << 8);
    expect(joint(w, (x) => (x > 0 ? CLASS_FINITE : CLASS_PERMANENT))).toEqual([false, []]);

    // The stream now falls at x 1 and runs on at y 0. (0, 1, 1), a flow the small source past it holds, falls into a hole
    // dug below it and gives V nothing now; V, as near to one fall as to the other, still gives both ways.
    const held = corridor();
    for (let x = 1; x <= 3; x++) held.setBlock(x, 0, 0, AIR);
    for (let x = 2; x <= 3; x++) held.setBlock(x, 1, 0, STONE);
    held.generate();
    held.write(0, 0, 1, AIR << 8);
    expect(joint(held, (_x, _y, z) => (z > 1 ? CLASS_FINITE : CLASS_PERMANENT)), 'a held flow').toEqual([false, [1, 1, 2, 3]]);
    expect(joint(held, () => CLASS_PERMANENT), 'one that feeds').toEqual([false, []]);
  });

  test('what a joint\'s visits ask shares what they found missing: below a side stream of unknown class, reads grow with the stream', () => {
    // The small F (0, y, −2) keeps H (0, y, 0) and its stairs; X (1, y, 0) has its value from Q (1, y, 3) too, whose class
    // is missing: every flow below X is unknown.
    const reads = [2, 5].map((columns) => {
      const to = 16 * columns;
      const top = 8 * columns + 4;
      const w = createSimWorld({ x0: -16, y0: 0, z0: -16, w: to + 32, h: top + 4, d: to + 32 }, () => STONE);
      for (const [x, z] of [[0, -1], [0, 0], [1, 1], [1, 2]] as const) w.setBlock(x, top, z, AIR);
      for (let x = 1; x < to; x++) for (const dy of [0, 1]) w.setBlock(x, top - (x >> 1) + dy, 0, AIR);
      w.setFluid(0, top, -2, WATER_SOURCE).setFluid(1, top, 3, WATER_SOURCE);
      w.generate();
      w.classOf = (_x, _y, z) => (z === -2 ? CLASS_FINITE : z === 3 ? CLASS_MISSING : CLASS_PERMANENT);
      expect([fluidAt(w, 0, top, 0), fluidAt(w, 1, top, 0)]).toEqual([water(2), water(3)]);
      const base = engineWorld(w);
      let n = 0;
      const flow = createLocalFlow({ ...base, published: (cx, cz) => { n++; return base.published(cx, cz); } }, (x, y, z) => classNow(w, x, y, z));
      let visits = 0;
      const visit = (x: number, y: number, z: number): void => { visits++; expect(flow.held(x, y, z), `${x},${y},${z}`).toBe(CLASS_MISSING); };
      expect(flow.joint(0, top, 0, visit, [])).toBe(false);
      expect(visits).toBeGreaterThan(20 * columns);
      return n / visits;
    });
    // Reads a flow visited: the same at any length.
    expect(reads[1]! / reads[0]!).toBeLessThan(1.2);
  });

  test('the reads it saves (SP7f R57): a kept offer reads nothing again within the step; `kindOf` classes a giver from its value, read once, with the same answers; a giver it finds missing is asked again', () => {
    // The lone source's diamond and a random window, every voxel's offer and held, with and without `kindOf`.
    const p = randomProtoWorld(3, { lava: false });
    const r = simOf(p);
    r.generate(p.seeds());
    const lone = plane().setFluid(0, 1, 0, WATER_SOURCE);
    lone.generate();
    for (const w of [lone, r]) {
      const kind = (x: number, y: number, z: number): number => classNow(w, x, y, z);
      let kindOfs = 0;
      const plain = createLocalFlow(engineWorld(w), kind);
      const one = createLocalFlow(engineWorld(w), kind, undefined, (v, x, y, z) => { kindOfs++; return voxelClass(v, w.generated(x, y, z), w.classOf, x, y, z); });
      let n = 0;
      for (const v of band(w)) {
        const both = [plain, one].map((f) => [f.offer(...v), f.held(...v)]);
        expect(both[1], v.join()).toEqual(both[0]);
        if (both[0]![0]! < FLUID_VALUE_DRY) n++;
      }
      expect(n, 'voxels offered water').toBeGreaterThan(100);
      expect(kindOfs).toBeGreaterThan(n);
    }

    // The diamond's (3, 1, 0), offered level 3 by (2, 1, 0), counting the world's reads.
    const w = plane().setFluid(0, 1, 0, WATER_SOURCE);
    w.generate();
    const base = engineWorld(w);
    let reads = 0;
    const counted: StepWorld = { ...base, value: (x, y, z) => { reads++; return base.value(x, y, z); } };
    const flow = createLocalFlow(counted, (x, y, z) => classNow(w, x, y, z), undefined, (v, x, y, z) => voxelClass(v, w.generated(x, y, z), w.classOf, x, y, z));
    expect(flow.offer(3, 1, 0)).toBe(4);
    expect(reads).toBeGreaterThan(0);
    reads = 0;
    expect(flow.offer(3, 1, 0), 'kept').toBe(4);
    expect(reads, 'a kept offer reads nothing').toBe(0);
    flow.beginStep();
    expect(flow.offer(3, 1, 0), 'a new step').toBe(4);
    expect(reads, 'a new step reads again').toBeGreaterThan(0);

    // `kindOf` finds every giver missing while the classifier has its class: the giver is asked again (`feedsNow`), so
    // the answer is the classifier's, never a missing class kept from the value's read.
    const asked = createLocalFlow(engineWorld(w), (x, y, z) => classNow(w, x, y, z), undefined, () => CLASS_MISSING);
    expect([asked.offer(3, 1, 0), asked.offer(1, 1, 0)]).toEqual([4, 2]);
  });
});

describe('lava\'s rule, voxel by voxel (SP7e spec §9.3)', () => {
  test('a lone lava source on a plane: the radius-3 diamond, levels 2, 4 and 6', () => {
    const w = plane().setFluid(0, 1, 0, LAVA_SOURCE);
    w.generate();
    const flow = lavaRule(w);
    let n = 0;
    for (let z = -16; z < 16; z++) for (let x = -16; x < 16; x++) {
      const m = Math.abs(x) + Math.abs(z);
      if (m <= 3) n++;
      if (m > 0) expect(flow.offer(x, 1, z), `${x},1,${z}`).toBe(m <= 3 ? 1 + 2 * m : FLUID_VALUE_DRY);
      if (m > 0 && m <= 3) expect(fluidAt(w, x, 1, z)).toBe(packFluid(FLUID_LAVA, 2 * m));
    }
    expect(n).toBe(25);
  });

  test('two standing lava sources make no third', () => {
    const w = plane().setFluid(0, 1, 0, LAVA_SOURCE).setFluid(2, 1, 0, LAVA_SOURCE);
    expect(lavaRule(w).offer(1, 1, 0)).toBe(3);
  });

  test('an offer of lava into water is dropped, and the water rule sees no lava', () => {
    const w = plane().setFluid(0, 1, 0, LAVA_SOURCE);
    w.write(1, 1, 0, (AIR << 8) | water(2));
    const lava = lavaRule(w);
    expect([[1, 0], [-1, 0], [0, 1]].map(([x, z]) => lava.offer(x!, 1, z!))).toEqual([FLUID_VALUE_DRY, 3, 3]);
    const flow = ruleOf(w);
    expect([[-1, 0], [0, 1], [2, 0]].map(([x, z]) => flow.offer(x!, 1, z!)), 'the water beside it alone').toEqual([FLUID_VALUE_DRY, FLUID_VALUE_DRY, 4]);
  });

  test('a lava flow that small lava alone keeps is held and feeds nothing; the joint walks what it fed', () => {
    // In rock at y 1: the small F (0, 1, −2) and the endless P (0, 1, 2) both give H (0, 1, 0) level 4; it gives (1, 1, 0)
    // level 6.
    const w = rock();
    for (const [x, z] of [[0, -1], [0, 0], [0, 1], [1, 0]] as const) w.setBlock(x, 1, z, AIR);
    w.setFluid(0, 1, -2, LAVA_SOURCE).setFluid(0, 1, 2, LAVA_SOURCE);
    w.generate();
    w.classOf = (_x, _y, z) => (z < 0 ? CLASS_FINITE : CLASS_PERMANENT);
    expect([fluidAt(w, 0, 1, 0), fluidAt(w, 1, 1, 0)]).toEqual([packFluid(FLUID_LAVA, 4), packFluid(FLUID_LAVA, 6)]);
    const fed = lavaRule(w);
    expect([fed.isFlow(0, 1, 0), fed.held(0, 1, 0), fed.offer(1, 1, 0)]).toEqual([true, 0, 7]);
    w.write(0, 1, 2, STONE << 8);
    w.write(0, 1, 1, AIR << 8);
    const flow = lavaRule(w);
    const visited: number[] = [];
    expect([flow.held(0, 1, 0), flow.held(1, 1, 0), flow.offer(1, 1, 0)]).toEqual([1, 1, FLUID_VALUE_DRY]);
    expect(flow.joint(0, 1, 0, (x) => { visited.push(x); }, [])).toBe(false);
    expect(visited).toEqual([1]);
    expect([ruleOf(w).isFlow(0, 1, 0), ruleOf(w).held(0, 1, 0)], 'nothing to the water rule').toEqual([false, 0]);
  });

  test('lava on 8 random windows, every third source small: the rule run from dry equals the settle with those withheld', () => {
    let wet = 0;
    for (let seed = 1; seed <= 8; seed++) {
      const p = randomProtoWorld(seed, { water: false });
      const all = p.seeds();
      const small = new Set(all.filter((_, k) => k % 3 === 0));
      expect(small.size).toBeGreaterThan(0);
      const kept = all.filter((k) => !small.has(k));
      const g = new Map<number, number>();
      settleWindow(p, kept, kept.length, Int32Array.from([p.x0, p.z0, p.x1, p.z1]), { set: (x, y, z, byte) => { g.set(p.key(x, y, z), byte); } }, createSettleScratch(), () => false);
      const w = simOf(p);
      w.generate(kept);
      w.clearFlows();
      w.classOf = (x, y, z) => (small.has(p.key(x, y, z)) ? CLASS_FINITE : CLASS_PERMANENT);
      const flow = lavaRule(w);
      const open = [...band(w)].filter((v) => isPassable(w.value(...v) >> 8) && p.fluid(...v) === NO_FLUID);
      let changed = 1;
      for (let rounds = 0; changed > 0; rounds++) {
        expect(rounds, `window ${seed}: at rest`).toBeLessThan(400);
        flow.beginStep();
        const codes = open.map((v) => flow.offer(...v));
        changed = 0;
        open.forEach((v, i) => {
          const c = codes[i]!;
          const b = c === FLUID_VALUE_DRY ? NO_FLUID : packFluid(FLUID_LAVA, c === FLUID_VALUE_FALLING ? 0 : c - 1, c === FLUID_VALUE_FALLING);
          if (fluidAt(w, ...v) === b) return;
          w.write(...v, (AIR << 8) | b);
          changed++;
        });
      }
      let differ = 0;
      for (const v of open) {
        const b = g.get(p.key(...v)) ?? NO_FLUID;
        if (fluidAt(w, ...v) !== b) differ++;
        if (b !== NO_FLUID) wet++;
      }
      expect(differ, `window ${seed}`).toBe(0);
    }
    expect(wet).toBeGreaterThan(100);
  });
});

/**
 * A box of 15 × 5 × 15 voxels round (0, 2, 0) in rock, each open voxel full of water, or of lava: a standing proto
 * source, or a flow. Its arrays have a margin of 5 blocks of rock, so a read near its edge needs no check.
 */
class FlipWorld implements StepWorld {
  readonly values = new Int32Array(25 * 25 * 15).fill(STONE << 8);
  readonly source: number;
  readonly flow: number;
  constructor(source = SOURCE, flow = FLOW) {
    this.source = source;
    this.flow = flow;
  }
  static index(x: number, y: number, z: number): number { return ((y + 5) * 25 + z + 12) * 25 + x + 12; }
  /** Sets voxel `i`: rock, a flow or a source. */
  set(i: number, open: boolean, source: boolean): void { this.values[i] = !open ? STONE << 8 : (AIR << 8) | (source ? this.source : this.flow); }
  published(): boolean { return true; }
  value(x: number, y: number, z: number): number { return this.values[((y + 5) * 25 + z + 12) * 25 + x + 12]!; }
  protoFluid(x: number, y: number, z: number): number { return (this.value(x, y, z) & 0xFF) === this.source ? this.source : 0; }
  generated(x: number, y: number, z: number): number { return (AIR << 8) | this.protoFluid(x, y, z); }
  write(): void { throw new Error('read only'); }
}

describe('waking (SP7f spec §7.4)', () => {
  /**
   * 4,000 random worlds full of `type`'s fluid; in each, one voxel beside the middle opens, closes, or gains or loses its
   * source. Every fluid voxel's offers, at several values (`flows` for a flow), are read before and after: each one that
   * changed must reach the voxel, a neighbour of it, or the wake set. An offer into a standing source changes nothing.
   * Counted: the changed offers, those outside, and those of a voxel more than `far` blocks from the edit.
   */
  const flips = (type: number, w: FlipWorld, flows: readonly number[], far: number): { changed: number; outside: number; beyond: number } => {
    const draw = xorshift(4242);
    const r = createSimReader(w);
    const out = new Int32Array(9 * OFFER_STRIDE);
    /** The box's voxels: x, y, z and index. */
    const box: Array<readonly [x: number, y: number, z: number, i: number]> = [];
    for (let y = 0; y < 5; y++) for (let z = -7; z <= 7; z++) for (let x = -7; x <= 7; x++) box.push([x, y, z, FlipWorld.index(x, y, z)]);
    /** Those whose offers are read: within 7 blocks of the middle (a search of 4 cannot join what lies farther). */
    const near = box.filter(([x, , z]) => Math.abs(x) + Math.abs(z) <= 7);
    const isSource = (i: number): boolean => (w.values[i]! & 0xFF) === w.source;
    /** Per near voxel and value: its offers, 4 bits a side (the least code; 15 none) and a bit for the fall. */
    const read = (into: Int32Array): void => {
      into.fill(0xFFFF);
      near.forEach(([x, y, z, i], b) => {
        if ((w.values[i]! & 0xFF) === 0) return;
        const codes = isSource(i) ? [FLUID_VALUE_SOURCE] : flows;
        codes.forEach((code, k) => {
          const n = ruleOffers(type, r, x, y, z, code, out) & OFFERS_COUNT;
          let packed = 0xFFFF;
          for (let o = 0; o < n * OFFER_STRIDE; o += OFFER_STRIDE) {
            if (out[o + 1] !== 0) { packed |= 1 << 16; continue; }
            const at = 4 * SIDES.findIndex(([dx, dz]) => dx === out[o] && dz === out[o + 2]);
            packed = (packed & ~(15 << at)) | (Math.min(out[o + 3]!, (packed >> at) & 15) << at);
          }
          into[b * flows.length + k] = packed;
        });
      });
    };
    const before = new Int32Array(near.length * flows.length);
    const after = new Int32Array(near.length * flows.length);
    const seen = { changed: 0, outside: 0, beyond: 0 };
    for (let n = 0; n < 4_000; n++) {
      const open = 30 + draw(65);
      const floor = 20 + draw(80);
      const sources = draw(4) === 0 ? 20 : 2;
      for (const [, y, , i] of box) w.set(i, draw(100) < (y % 2 === 0 ? 100 - floor : open), draw(100) < sources);
      const cy = 1 + draw(3);
      const c = FlipWorld.index(0, cy, 0);
      const kind = draw(3);
      if (kind === 0) w.set(c, true, true);
      const wasOpen = (w.values[c]! & 0xFF) !== 0;
      read(before);
      w.set(c, kind === 0 || !wasOpen, false);
      read(after);
      const set = new Set<number>();
      wakeSet(w, 0, cy, 0, (x, y, z) => set.add(FlipWorld.index(x, y, z)), type);
      near.forEach(([x, y, z], b) => {
        for (let k = 0; k < flows.length; k++) {
          const diff = before[b * flows.length + k]! ^ after[b * flows.length + k]!;
          if (diff === 0) continue;
          for (let f = -1; f < 4; f++) {
            if ((f < 0 ? diff >> 16 : (diff >> (4 * f)) & 15) === 0) continue;
            const [tx, ty, tz] = f < 0 ? [x, y - 1, z] : [x + SIDES[f]![0], y, z + SIDES[f]![1]];
            const t = FlipWorld.index(tx, ty, tz);
            if (isSource(t)) continue;
            seen.changed++;
            if (Math.abs(tx) + Math.abs(ty - cy) + Math.abs(tz) <= 1) continue;
            if (!set.has(t)) seen.outside++;
            if (Math.abs(x) + Math.abs(z) > far) seen.beyond++;
          }
        }
      });
    }
    return seen;
  };

  test('the wake set holds every offer an edit changes', () => {
    const seen = flips(FLUID_WATER, new FlipWorld(), [FLUID_VALUE_FALLING, 2, 4, 7], 3);
    expect(seen.outside).toBe(0);
    expect(seen.changed).toBeGreaterThan(50_000);
    expect(seen.beyond, 'with a reach of 3 blocks this water would not be looked at').toBeGreaterThan(0);
  });

  test('so does lava\'s, 2 blocks wide (SP7e spec §9.3)', () => {
    const seen = flips(FLUID_LAVA, new FlipWorld(LAVA_SOURCE, packFluid(FLUID_LAVA, 2)), [FLUID_VALUE_FALLING, 3, 5], 1);
    expect(seen.outside).toBe(0);
    expect(seen.changed).toBeGreaterThan(10_000);
    expect(seen.beyond, 'with a reach of 1 block this lava would not be looked at').toBeGreaterThan(0);
  });
});
