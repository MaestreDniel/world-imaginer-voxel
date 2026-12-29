import { readdirSync, readFileSync } from 'node:fs';
import { describe, expect, test } from 'vitest';
import { CAVE_KIND } from '../../src/core/constants';
import { springOutlet } from '../../src/gen/fluids/reveal';
import { NO_ENTRY } from '../../src/sim/diffStore';
import { createDrainMaps } from '../../src/sim/drainMap';
import type { Edit } from '../../src/sim/edits';
import { createFluidSim, createStepper, finiteCode, voxelClass, type ClassOf, type Stepper } from '../../src/sim/fluidSim';
import { wakeSet } from '../../src/sim/localFlow';
import { CLASS_FINITE, CLASS_MISSING, CLASS_PERMANENT } from '../../src/sim/permanence';
import { FLUID_FINITE, FLUID_LAVA, FLUID_WATER, fluidFinite, fluidType, LAVA_SOURCE, NO_FLUID, packFluid, volumeOf, WATER_SOURCE } from '../../src/world/blocks/fluid';
import { withFluid } from '../../src/world/blocks/fluidRules';
import {
  AIR, DANDELION, FERN, FLUID_MODE, LADDER, OAK_LEAVES, OBSIDIAN, POPPY, SHORT_GRASS, STONE, TORCH, WALL_TORCH,
} from '../../src/world/blocks/index';
import { FLUID_MODE_HOLD } from '../../src/world/blocks/kinds';
import {
  bigLakeRim, bucketPlain, engineWorld, fourColumnCave, gatherPlane, lakeRimWide, longSpringStair, pluggedLakeSpill, runScenario, seamStair,
  shoreSpread, smallVoxelDrained,
} from '../harness/simScenarios';
import { createSimWorld, lakeRimWorld, runRounds, uniformSample, type SimWorld, type TickLogEntry } from '../harness/simWorld';

const water = (level: number, falling = false, unsettled = false): number => packFluid(FLUID_WATER, level, falling, unsettled);
const FALLING = water(0, true);
const fluidAt = (w: SimWorld, x: number, y: number, z: number): number => w.value(x, y, z) & 0xFF;
const isWater = (byte: number): boolean => fluidType(byte) === FLUID_WATER;

/** A stone plane (y ≤ 0) under air, 32 × 24 × 32 centred on the origin (`planeWorld`'s window). */
const plane = (): SimWorld => createSimWorld({ x0: -16, y0: -4, z0: -16, w: 32, h: 24, d: 32 }, (y) => (y <= 0 ? STONE : AIR));
/** Solid stone, the same window: the test carves its passages. */
const rock = (): SimWorld => createSimWorld({ x0: -16, y0: -4, z0: -16, w: 32, h: 24, d: 32 }, () => STONE);

/** A stepper over `w` with its class function as it is now. */
const stepperOf = (w: SimWorld) => createStepper(w, w.classOf);

/** As `stepperOf`, with Published rock outside the box (`engineWorld`), for a stream that runs to the box's edge. */
const edgeStepperOf = (w: SimWorld) => createStepper(engineWorld(w), w.classOf);

/** Every voxel of `w`'s band, as (x, y, z). */
function* band(w: SimWorld): Generator<[number, number, number]> {
  const b = w.box;
  for (let y = b.y0; y < b.y0 + b.h; y++) for (let z = b.z0; z < b.z0 + b.d; z++) for (let x = b.x0; x < b.x0 + b.w; x++) yield [x, y, z];
}

/** Asserts that every band voxel of `w` holds its generated value with no entry; returns the water voxels. */
function expectGenerated(w: SimWorld): number {
  let wet = 0;
  for (const [x, y, z] of band(w)) {
    expect(w.value(x, y, z), `${x},${y},${z}`).toBe(w.generated(x, y, z));
    expect(w.entry(x, y, z), `${x},${y},${z}`).toBe(NO_ENTRY);
    if (isWater(fluidAt(w, x, y, z))) wet++;
  }
  return wet;
}

/** The log's entries at round `k` (tick 5k). */
const atRound = (log: TickLogEntry[], k: number): TickLogEntry[] => log.filter((e) => e.tick === 5 * k);

/**
 * A spring on a 10-high cliff: a stone plane (y ≤ 0), a cliff x ≤ 0 of stone up to y 12, the spring carved at
 * (0, 11, 0) with its outlet (1, 11, 0) east, its fall x 1, y 10 … 1, the landing (1, 1, 0) spreading on the plane.
 */
function cliffSpring(o: { block?: boolean } = {}): SimWorld {
  const w = plane();
  for (let y = 1; y <= 12; y++) for (let z = -16; z < 16; z++) for (let x = -16; x <= 0; x++) w.setBlock(x, y, z, STONE);
  // With `block`, STONE at the fall's third voxel below the outlet in the proto: the settle's world with the block.
  if (o.block === true) w.setBlock(1, 8, 0, STONE);
  w.setFluid(0, 11, 0, WATER_SOURCE);
  w.generate();
  return w;
}

/**
 * Asserts that water let out by a break goes no farther than the generator would take it: every water voxel of `w` that
 * was not generated is wet in `ref`, the same world generated with the gap open. Returns how many there are.
 */
function expectReached(w: SimWorld, ref: SimWorld): number {
  let n = 0;
  for (const [x, y, z] of band(w)) {
    if (!isWater(fluidAt(w, x, y, z)) || isWater(w.generated(x, y, z) & 0xFF)) continue;
    expect(isWater(ref.generated(x, y, z) & 0xFF), `${x},${y},${z}`).toBe(true);
    n++;
  }
  return n;
}

/** Asserts that every band voxel of `w` holds the value `ref` generated there (the settle's fixed point for `ref`). */
function expectSettled(w: SimWorld, ref: SimWorld): void {
  for (const [x, y, z] of band(w)) expect(w.value(x, y, z), `${x},${y},${z}`).toBe(ref.generated(x, y, z));
}

describe('the stepper: permanent flows derive, recede and return (SP7c §3.3, §3.8)', () => {
  test('a lone permanent source on a plane converges to the radius-7 diamond in 7 rounds (35 ticks)', () => {
    const w = plane().setFluid(0, 1, 0, WATER_SOURCE);
    w.generate();
    w.clearFlows();
    const r = runRounds(w, stepperOf(w), [[0, 1, 0]], 50);
    expect(r.lastChange).toBe(7);
    expect(r.atRest).toBe(true);
    expect(r.log.at(-1)!.tick).toBe(35);
    // Round k writes the 4k voxels at Manhattan distance k, each its level k.
    for (let k = 1; k <= 7; k++) {
      const entries = atRound(r.log, k);
      expect(entries).toHaveLength(4 * k);
      for (const e of entries) {
        expect(e.y).toBe(1);
        expect(Math.abs(e.x) + Math.abs(e.z)).toBe(k);
        expect(e.after).toBe((AIR << 8) | water(k));
      }
    }
    expect(expectGenerated(w), 'the source and its 112 flows').toBe(113);
  });

  test('a spring by SP7b\'s predicate converges to the half diamond, 49 voxels, in 7 rounds', () => {
    // A stone face x ≤ 0, y 1 … 3; the spring at (0, 1, 0): stone above, below and on three sides.
    const w = plane();
    for (let y = 1; y <= 3; y++) for (let z = -16; z < 16; z++) for (let x = -16; x <= 0; x++) w.setBlock(x, y, z, STONE);
    w.setFluid(0, 1, 0, WATER_SOURCE);
    expect(springOutlet(w.proto, 0, 1, 0), 'a spring by SP7b\'s predicate').toBeGreaterThanOrEqual(0);
    w.generate();
    w.clearFlows();
    const r = runRounds(w, stepperOf(w), [[0, 1, 0]], 50);
    expect(r.lastChange).toBe(7);
    expect(r.atRest).toBe(true);
    let flows = 0;
    for (const [x, y, z] of band(w)) {
      const f = fluidAt(w, x, y, z);
      const m = x + Math.abs(z);
      if (x === 0 && y === 1 && z === 0) expect(f).toBe(WATER_SOURCE);
      else if (y === 1 && x >= 1 && m <= 7) {
        expect(f, `${x},${y},${z}`).toBe(water(m));
        flows++;
      } else expect(f, `${x},${y},${z}`).toBe(NO_FLUID);
    }
    expect(flows).toBe(49);
    expect(expectGenerated(w)).toBe(50);
  });

  test('a fall cut by a block recedes one block per round to the block', () => {
    const w = cliffSpring();
    expect(fluidAt(w, 1, 11, 0), 'the outlet').toBe(water(1));
    for (let y = 1; y <= 10; y++) expect(fluidAt(w, 1, y, 0), `the fall at y ${y}`).toBe(FALLING);
    expect(fluidAt(w, 2, 1, 0), 'the spill').toBe(water(1));
    const spill: Array<[number, number, number]> = [];
    for (const [x, y, z] of band(w)) if (y === 1 && (x !== 1 || z !== 0) && isWater(fluidAt(w, x, y, z))) spill.push([x, y, z]);
    expect(spill.length).toBeGreaterThan(30);
    // STONE at the fall's third voxel below the outlet (an edit), which schedules itself and its 6 neighbours.
    w.write(1, 8, 0, STONE << 8);
    const r = runRounds(w, stepperOf(w), [[1, 8, 0]], 100);
    expect(r.atRest).toBe(true);
    // Round k dries the k-th voxel of the fall under the block; the fall above it never changes. The last one, in the
    // spill, still has its sides' offer (level 1 + 1) and fades with the spill, a level a round (SP7f spec §7.1).
    const inFall = (e: TickLogEntry): boolean => e.x === 1 && e.z === 0;
    for (let k = 1; k <= 7; k++) {
      const after = k === 7 ? (AIR << 8) | water(2) : AIR << 8;
      expect(atRound(r.log, k).filter(inFall), `round ${k}`).toEqual([{ tick: 5 * k, x: 1, y: 8 - k, z: 0, before: (AIR << 8) | FALLING, after }]);
    }
    for (const e of r.log) if (inFall(e)) expect(e.y, 'nothing of the fall above the block changes').toBeLessThan(8);
    for (let y = 9; y <= 11; y++) expect(w.value(1, y, 0), `the fall above at y ${y}`).toBe(w.generated(1, y, 0));
    // The spill recedes after the fall.
    for (const e of r.log) if (e.y === 1 && !inFall(e)) expect(e.tick).toBeGreaterThan(35);
    // It rests at the settle's fixed point for the world with the block (§3.3, §3.6): the water landing on the block
    // spreads on it and falls around it, a voxel the block's step schedules though the fall voxel above stays as it was.
    const ref = cliffSpring({ block: true });
    expect(fluidAt(w, 2, 9, 0), 'the spread on the block').toBe(water(1));
    expectSettled(w, ref);
    for (let y = 2; y <= 7; y++) expect(fluidAt(w, 1, y, 0), `under the block at y ${y}`).toBe(NO_FLUID);
  });

  test('the block broken: the fall advances one block per round and ends byte-equal to its generated bytes', () => {
    const w = cliffSpring();
    w.write(1, 8, 0, STONE << 8);
    const s = stepperOf(w);
    expect(runRounds(w, s, [[1, 8, 0]], 100).atRest).toBe(true);
    // The break writes air with no fluid (an edit).
    w.write(1, 8, 0, AIR << 8);
    const r = runRounds(w, s, [[1, 8, 0]], 100);
    expect(r.atRest).toBe(true);
    // The fall advances one block per round (the landing voxel held the flow that fell around the block), while the
    // water on and around the block recedes.
    for (let k = 1; k <= 8; k++) {
      const before = k === 8 ? (AIR << 8) | water(1) : AIR << 8;
      expect(atRound(r.log, k).filter((e) => e.x === 1 && e.z === 0), `round ${k}`).toEqual([{ tick: 5 * k, x: 1, y: 9 - k, z: 0, before, after: (AIR << 8) | FALLING }]);
    }
    expect(expectGenerated(w)).toBeGreaterThan(40);
  });

  test('a stone placed into a spring voxel (`looseFluid`), then broken: the break writes the generated `WATER_SOURCE`, its entry is removed (`next` = `NO_ENTRY`), and after 60 rounds every voxel of the spring\'s fall equals its generated value with no fluid entry left (`returnMismatch` 0)', () => {
    // Review Focus 1 (SP7c Task 29, Spec correction 1): the edits through `SimWorld.edit` (the sim's rules). (0, 11, 0) is
    // a spring's own voxel, so it comes back with every class unknown (SP7e spec §6.4).
    const w = cliffSpring();
    const click = (value: number, expectV: number) => ({ x: 0, y: 11, z: 0, op: 'set', value, expect: expectV, looseFluid: true }) as const;
    expect(w.edit(click(STONE << 8, (AIR << 8) | WATER_SOURCE))).toBe(true);
    expect(w.value(0, 11, 0)).toBe(STONE << 8);
    const s = stepperOf(w);
    expect(runRounds(w, s, [[0, 11, 0]], 100).atRest).toBe(true);
    for (let y = 1; y <= 10; y++) expect(fluidAt(w, 1, y, 0), `the fall receded at y ${y}`).toBe(NO_FLUID);
    // The break: the generated source, no entry.
    expect(w.edit(click(AIR << 8, STONE << 8))).toBe(true);
    expect([w.value(0, 11, 0), w.entry(0, 11, 0)]).toEqual([(AIR << 8) | WATER_SOURCE, NO_ENTRY]);
    const r = runRounds(w, s, [[0, 11, 0]], 60);
    expect(r.atRest, `at rest within 60 rounds (${r.rounds})`).toBe(true);
    // `returnMismatch` 0: every band voxel its generated value, no entry.
    expect(expectGenerated(w)).toBeGreaterThan(40);
  });

  test('a hole dug beside a lone source\'s flow: the flow beyond it recedes to the settle\'s fixed point', () => {
    // The floor dug at (3, 0, 0): within the search the flow now runs only toward the hole, so the diamond's other
    // voxels lose their pairs, though no voxel beside most of them changes: the edit wakes what its search reaches (SP7f
    // spec §7.4).
    const w = plane().setFluid(0, 1, 0, WATER_SOURCE);
    w.generate();
    /** The hole and its wake set, as an edit schedules them. */
    const woken = (): Array<[number, number, number]> => {
      const out: Array<[number, number, number]> = [[3, 0, 0]];
      wakeSet(w, 3, 0, 0, (x, y, z) => { out.push([x, y, z]); });
      return out;
    };
    w.write(3, 0, 0, AIR << 8);
    const r = runRounds(w, stepperOf(w), woken(), 100);
    expect(r.atRest).toBe(true);
    const ref = plane().setFluid(0, 1, 0, WATER_SOURCE).setBlock(3, 0, 0, AIR);
    ref.generate();
    expectSettled(w, ref);
    let wet = 0;
    for (const [x, y, z] of band(w)) if (isWater(fluidAt(w, x, y, z))) wet++;
    expect(wet, 'the source, its flows to the hole and the fall into it').toBe(5);
    // Filled back: the diamond returns, byte-equal to its generated bytes.
    w.write(3, 0, 0, STONE << 8);
    expect(runRounds(w, stepperOf(w), woken(), 100).atRest).toBe(true);
    expect(expectGenerated(w)).toBe(113);
  });

  test('a long stream, every voxel of it woken, changes nothing', () => {
    // The spring's staircase (`longSpringStair`): its water runs past 12 blocks to the corridor's end.
    const w = longSpringStair().world;
    expect(springOutlet(w.proto, 0, 12, 0)).toBeGreaterThanOrEqual(0);
    expect([fluidAt(w, 12, 6, 0), fluidAt(w, 13, 6, 0)]).toEqual([FALLING, water(1)]);
    const wet = wetVoxels(w);
    expect(Math.max(...wet.map(([x]) => x)), 'to the corridor\'s end').toBe(27);
    const s = edgeStepperOf(w);
    const r = runRounds(w, s, wet, 20);
    expect(r.log).toEqual([]);
    expect(r.atRest).toBe(true);
    expect(s.missing).toBe(0);
  });

  test('two flows feeding each other with their source cut fade a level at a time, and both go dry', () => {
    // A corridor x 0 … 2 at y 1, z 0 in rock: the source at x 0, its flows at x 1 and 2.
    const w = rock();
    for (let x = 0; x <= 2; x++) w.setBlock(x, 1, 0, AIR);
    w.setFluid(0, 1, 0, WATER_SOURCE);
    w.generate();
    expect(fluidAt(w, 1, 1, 0)).toBe(water(1));
    expect(fluidAt(w, 2, 1, 0)).toBe(water(2));
    w.write(0, 1, 0, STONE << 8);
    const r = runRounds(w, stepperOf(w), [[1, 1, 0], [2, 1, 0]], 10);
    // Each takes the other's offer, one level weaker than the other is (SP7f spec §7.1): a level 7 offers nothing.
    const bytes: Array<[tick: number, x: number, before: number, after: number]> =
      [[5, 1, 17, 19], [10, 2, 18, 20], [15, 1, 19, 21], [20, 2, 20, 22], [25, 1, 21, 23], [30, 2, 22, NO_FLUID], [35, 1, 23, NO_FLUID]];
    expect(r.log).toEqual(bytes.map(([tick, x, before, after]) => ({ tick, x, y: 1, z: 0, before: (AIR << 8) | before, after: (AIR << 8) | after })));
    expect(r.lastChange).toBe(7);
    expect(r.atRest).toBe(true);
  });

  test('a dry voxel with a pull takes it with bit 7 clear', () => {
    // Generated holds the source alone, so (1, 1, 0) is dry as generated: it becomes permanent water.
    const w = plane().setFluid(0, 1, 0, WATER_SOURCE);
    const finiteElse: ClassOf = (x, y, z) => (x === 0 && y === 1 && z === 0 ? CLASS_PERMANENT : CLASS_FINITE);
    w.classOf = finiteElse;
    const s = stepperOf(w);
    s.beginTick(w.snapshot());
    const scheduled: Array<[number, number, number]> = [];
    expect(s.step(1, 1, 0, (x, y, z) => { scheduled.push([x, y, z]); })).toBe(true);
    const v = w.value(1, 1, 0);
    expect(v).toBe((AIR << 8) | water(1));
    expect(fluidFinite(v & 0xFF)).toBe(false);
    expect(voxelClass(v, w.generated(1, 1, 0), finiteElse, 1, 1, 0)).toBe(CLASS_PERMANENT);
    expect(w.entry(1, 1, 0)).toBe(v);
    expect(scheduled).toEqual([[1, 1, 0], [0, 1, 0], [2, 1, 0], [1, 0, 0], [1, 2, 0], [1, 1, -1], [1, 1, 1]]);
    // A dry voxel without a pull stays dry.
    expect(s.step(5, 1, 5, () => { throw new Error('scheduled'); })).toBe(false);
    expect(w.value(5, 1, 5)).toBe(AIR << 8);
  });

  test('a spring that flows into a lake\'s spill: the spill runs on past it; touched, neither changes (Spec correction 9)', () => {
    // A staircase corridor at z 0 in rock (row y = 12 − ⌊x/2⌋, air up to y 13) inside C's 5 × 5 for columns 0 and 1:
    // the lake's source at (0, 12, 0), open above, spills down it (finite) past (12, 6, 0) (X), where a spring at
    // (12, 6, 1) flows in. X and the floor past it, (13, 6, 0) (Y), hold the spill's fuller bytes; from the next fall on,
    // (14, 5, 0), the spring reaches the stream as well, so it is permanent.
    const w = createSimWorld({ x0: -32, y0: -4, z0: -32, w: 96, h: 24, d: 96 }, () => STONE);
    for (let x = 0; x < 28; x++) for (let y = 12 - (x >> 1); y <= 13; y++) w.setBlock(x, y, 0, AIR);
    w.setFluid(0, 12, 0, WATER_SOURCE).setFluid(12, 6, 1, WATER_SOURCE);
    expect(springOutlet(w.proto, 12, 6, 1)).toBeGreaterThanOrEqual(0);
    w.generate();
    expect(fluidAt(w, 12, 6, 0), 'X: the lake\'s fall').toBe(FALLING);
    expect(fluidAt(w, 13, 6, 0), 'Y: the spill runs on').toBe(water(1));
    w.classOf = w.classify(uniformSample({ lakeMask: 1, surfaceWaterLevel: 120 }));
    expect(w.classOf(0, 12, 0), 'the lake').toBe(CLASS_FINITE);
    expect(w.classOf(12, 6, 1), 'the spring').toBe(CLASS_PERMANENT);
    expect(w.classOf(12, 6, 0), 'X').toBe(CLASS_FINITE);
    expect(w.classOf(13, 6, 0), 'Y').toBe(CLASS_FINITE);
    const permanent = wetVoxels(w).filter((p) => w.classOf(...p) === CLASS_PERMANENT);
    expect(permanent.filter(([x]) => x >= 13).length, 'the spring\'s stream past X').toBeGreaterThan(5);
    // X, Y and all the permanent water touched. The rest of the lake's spill stays untouched: it would share on and draw
    // the lake down (§3.4), which is not this test's.
    const s = stepperOf(w);
    s.beginTick(w.snapshot());
    for (const p of [[12, 6, 0], [13, 6, 0], ...permanent] as const) {
      expect(s.step(p[0], p[1], p[2], (x, y, z) => { throw new Error(`${p.join()} scheduled ${x},${y},${z}`); }), p.join()).toBe(false);
    }
    expectGenerated(w);
    expect(s.missing).toBe(0);
  });

  test('an edit that keeps a voxel\'s water keeps its class (Spec correction 8)', () => {
    const HOLD = Array.from(FLUID_MODE).indexOf(FLUID_MODE_HOLD);
    expect(HOLD).toBeGreaterThan(0);
    // A 3 × 3 pool of sources at y 1, x and z −1 … 1, in a stone ring on the plane; its centre rewritten with a
    // hold-mode state keeping byte 16.
    const pool = (): SimWorld => {
      const w = plane();
      for (let z = -2; z <= 2; z++) for (let x = -2; x <= 2; x++) {
        if (Math.abs(x) <= 1 && Math.abs(z) <= 1) w.setFluid(x, 1, z, WATER_SOURCE);
        else w.setBlock(x, 1, z, STONE);
      }
      w.generate();
      w.write(0, 1, 0, (HOLD << 8) | WATER_SOURCE);
      return w;
    };
    const held = (HOLD << 8) | WATER_SOURCE;
    const seeds: Array<[number, number, number]> = [[0, 1, 0]];
    // A lake: the voxel has an entry, but its fluid byte is the generated one, so it keeps the lake's finite class.
    const lake = pool();
    lake.classOf = () => CLASS_FINITE;
    expect(lake.entry(0, 1, 0)).toBe(held);
    expect(voxelClass(held, lake.generated(0, 1, 0), lake.classOf, 0, 1, 0)).toBe(CLASS_FINITE);
    expect(runRounds(lake, stepperOf(lake), seeds, 10).log).toEqual([]);
    expect(lake.value(0, 1, 0)).toBe(held);
    // The same voxel under `classOf` permanent: permanent, a standing source, which keeps its byte.
    const sea = pool();
    expect(voxelClass(held, sea.generated(0, 1, 0), sea.classOf, 0, 1, 0)).toBe(CLASS_PERMANENT);
    expect(runRounds(sea, stepperOf(sea), seeds, 10).log).toEqual([]);
    expect(sea.value(0, 1, 0)).toBe(held);

    const perm: ClassOf = () => CLASS_PERMANENT;
    const fin: ClassOf = () => CLASS_FINITE;
    expect(voxelClass(144, 16, perm, 0, 0, 0), 'bit 7').toBe(CLASS_FINITE);
    expect(voxelClass(17, 16, fin, 0, 0, 0), 'another byte, bit 7 clear').toBe(CLASS_PERMANENT);
    expect(voxelClass(16, 16, fin, 0, 0, 0), 'the generated byte: classified').toBe(CLASS_FINITE);
    expect(voxelClass(16, 16, perm, 0, 0, 0)).toBe(CLASS_PERMANENT);
    expect(voxelClass(16, -1, perm, 0, 0, 0), 'no generated value').toBe(CLASS_MISSING);
  });

  test('a voxel\'s class on lava, at a generated lava source (SP7e spec §9.1)', () => {
    const perm: ClassOf = () => CLASS_PERMANENT;
    const fin: ClassOf = () => CLASS_FINITE;
    for (const c of [perm, fin]) expect(voxelClass(0xA0, LAVA_SOURCE, c, 0, 0, 0), 'bit 7: small').toBe(CLASS_FINITE);
    expect(voxelClass(LAVA_SOURCE, LAVA_SOURCE, perm, 0, 0, 0), 'the generated byte: classified').toBe(CLASS_PERMANENT);
    expect(voxelClass(LAVA_SOURCE, LAVA_SOURCE, fin, 0, 0, 0)).toBe(CLASS_FINITE);
    expect(voxelClass(packFluid(FLUID_LAVA, 2), LAVA_SOURCE, fin, 0, 0, 0), 'another level').toBe(CLASS_PERMANENT);
  });

  test('a voxel whose class is missing changes nothing and is counted', () => {
    const w = plane().setFluid(0, 1, 0, WATER_SOURCE);
    w.generate();
    w.classOf = () => CLASS_MISSING;
    const s = stepperOf(w);
    s.beginTick(w.snapshot());
    expect(s.step(1, 1, 0, () => { throw new Error('scheduled'); })).toBe(false);
    expect(s.missing).toBe(1);
    expect(s.absorbed).toBe(0);
    expect(w.value(1, 1, 0)).toBe((AIR << 8) | water(1));
  });
});

/** Finite water of n eighths (level 8 − n, bit 7), `falling` and `unsettled` as given. */
const finite = (n: number, falling = false, unsettled = false): number => packFluid(FLUID_WATER, 8 - n, falling, unsettled, true);
/** The full finite byte (`WATER_SOURCE | FLUID_FINITE`, the bucket's 144). */
const FULL = WATER_SOURCE | FLUID_FINITE;

/** Asserts that no write of `log` gives finite water bit 6 (§3.4: finite water is never written with bit 6). */
function expectNoBit6(log: TickLogEntry[]): void {
  for (const e of log) if ((e.after & FLUID_FINITE) !== 0) expect(e.after & 64, `${e.x},${e.y},${e.z} at tick ${e.tick}`).toBe(0);
}

/**
 * `runRounds` (with `stepper`, default `stepperOf(w)`) asserting that the finite eighths are conserved and no write sets
 * bit 6 on finite water.
 */
function runConserved(w: SimWorld, seeds: Array<[number, number, number]>, maxRounds: number, stepper = stepperOf(w)): ReturnType<typeof runRounds> {
  const before = w.finiteEighths();
  const r = runRounds(w, stepper, seeds, maxRounds);
  expect(w.finiteEighths(), 'volume is conserved').toBe(before);
  expectNoBit6(r.log);
  return r;
}

describe('the stepper: finite water falls first, then shares in eighths (SP7c §3.4)', () => {
  test('the fall moves min(n, 8 − m) into finite below', () => {
    // A 1 × 1 shaft in rock, y 1 … 2: 6/8 over 5/8.
    const w = rock();
    w.setBlock(0, 1, 0, AIR).setBlock(0, 2, 0, AIR);
    w.write(0, 1, 0, (AIR << 8) | finite(5));
    w.write(0, 2, 0, (AIR << 8) | finite(6));
    expect(w.finiteEighths()).toBe(11);
    const s = stepperOf(w);
    s.beginTick(w.snapshot());
    const scheduled: Array<[number, number, number]> = [];
    expect(s.step(0, 2, 0, (x, y, z) => { scheduled.push([x, y, z]); })).toBe(true);
    expect(w.value(0, 1, 0), 'below: 8/8, not falling (stone under it)').toBe((AIR << 8) | FULL);
    expect(w.value(0, 2, 0), 'p: 3/8, not falling (no room below)').toBe((AIR << 8) | finite(3));
    expect(w.finiteEighths()).toBe(11);
    // Both changed: each and its 6 neighbours.
    for (const [x, y, z] of [[0, 1, 0], [0, 2, 0], [0, 0, 0], [0, 3, 0], [1, 2, 0], [-1, 1, 0]] as const) {
      expect(scheduled, `${x},${y},${z}`).toContainEqual([x, y, z]);
    }
    // Nothing moves on: the shaft is at rest.
    const r = runConserved(w, [[0, 1, 0], [0, 2, 0]], 20);
    expect(r.log).toEqual([]);
    expect(r.atRest).toBe(true);
  });

  test('into dry below the fall moves all and sets falling while the next below has room', () => {
    const w = plane();
    w.write(0, 3, 0, (AIR << 8) | finite(5));
    const r = runConserved(w, [[0, 3, 0]], 200);
    expect(atRound(r.log, 1)).toEqual([
      { tick: 5, x: 0, y: 2, z: 0, before: AIR << 8, after: (AIR << 8) | finite(5, true) },
      { tick: 5, x: 0, y: 3, z: 0, before: (AIR << 8) | finite(5), after: AIR << 8 },
    ]);
    expect(atRound(r.log, 2)).toEqual([
      { tick: 10, x: 0, y: 1, z: 0, before: AIR << 8, after: (AIR << 8) | finite(5) },
      { tick: 10, x: 0, y: 2, z: 0, before: (AIR << 8) | finite(5, true), after: AIR << 8 },
    ]);
    expect(r.atRest).toBe(true);
  });

  test('a finite voxel above a full finite lake is not falling and has no room', () => {
    // A full finite lake over the whole plane at y 1; 8/8 placed at y 4 falls to y 2 and lands there.
    const lake = (): SimWorld => {
      const w = plane();
      for (let z = -16; z < 16; z++) for (let x = -16; x < 16; x++) w.write(x, 1, z, (AIR << 8) | FULL);
      return w;
    };
    const w = lake();
    w.write(0, 4, 0, (AIR << 8) | FULL);
    const r = runConserved(w, [[0, 4, 0]], 200);
    expect(atRound(r.log, 1).find((e) => e.y === 3)!.after, 'y 3 over dry y 2: falling').toBe((AIR << 8) | finite(8, true));
    expect(atRound(r.log, 2).find((e) => e.y === 2)!.after, 'y 2 over the lake: not falling').toBe((AIR << 8) | FULL);
    for (const e of r.log) expect(e.y, 'no lake voxel changes: no room').toBeGreaterThan(1);
    expect(r.atRest).toBe(true);
    // It shared on the layer above the lake: a resting film, none of it falling.
    let wet = 0;
    for (let z = -16; z < 16; z++) for (let x = -16; x < 16; x++) {
      expect(w.value(x, 1, z)).toBe((AIR << 8) | FULL);
      const f = fluidAt(w, x, 2, z);
      if (f === NO_FLUID) continue;
      wet++;
      expect(fluidFinite(f) && (f & 8) === 0, `${x},2,${z}`).toBe(true);
    }
    expect(wet).toBeGreaterThanOrEqual(6);
    // A falling 1/8 placed over the lake lands: rewritten not falling, the lake unchanged.
    const v = lake();
    v.write(0, 2, 0, (AIR << 8) | finite(1, true));
    const s = stepperOf(v);
    s.beginTick(v.snapshot());
    expect(s.step(0, 2, 0, () => {})).toBe(true);
    expect(v.value(0, 2, 0)).toBe((AIR << 8) | finite(1));
    expect(v.value(0, 1, 0)).toBe((AIR << 8) | FULL);
  });

  test('a bucket 8/8 on a plane comes to rest as a puddle of 6-8 cells', () => {
    const w = plane();
    w.write(0, 1, 0, (AIR << 8) | FULL);
    const r = runConserved(w, [[0, 1, 0]], 200);
    expect(r.atRest).toBe(true);
    const vol = (x: number, z: number): number => volumeOf(fluidAt(w, x, 1, z));
    let cells = 0;
    let sum = 0;
    for (let z = -15; z < 15; z++) for (let x = -15; x < 15; x++) {
      const n = vol(x, z);
      if (n > 0) cells++;
      sum += n;
      expect(Math.abs(n - vol(x + 1, z)), `${x},${z} east`).toBeLessThanOrEqual(1);
      expect(Math.abs(n - vol(x, z + 1)), `${x},${z} south`).toBeLessThanOrEqual(1);
    }
    expect(cells).toBeGreaterThanOrEqual(6);
    expect(cells).toBeLessThanOrEqual(8);
    expect(sum).toBe(8);
    for (const [x, y, z] of band(w)) if (y !== 1) expect(fluidAt(w, x, y, z), `${x},${y},${z}`).toBe(NO_FLUID);
  });

  test('a generated landed fall (falling 8/8 on rock) touched with nothing to move is not written', () => {
    // A finite source at (0, 2, 0) in rock, open east to (1, 2, 0) over (1, 1, 0): the settle leaves (1, 1, 0) falling
    // 8/8 on rock, beside rock on every side, and (1, 2, 0) flowing over it. Nothing has room: touched, nothing changes.
    const w = rock();
    w.setBlock(0, 2, 0, AIR).setBlock(1, 2, 0, AIR).setBlock(1, 1, 0, AIR);
    w.setFluid(0, 2, 0, WATER_SOURCE);
    w.generate();
    w.classOf = () => CLASS_FINITE;
    const landed = fluidAt(w, 1, 1, 0);
    expect(isWater(landed) && (landed & 8) !== 0 && volumeOf(landed) === 8 && !fluidFinite(landed), 'falling 8/8, untouched').toBe(true);
    const s = stepperOf(w);
    s.beginTick(w.snapshot());
    expect(s.step(1, 1, 0, () => {})).toBe(false);
    expect(w.value(1, 1, 0)).toBe(w.generated(1, 1, 0));
    const r = runConserved(w, [[0, 2, 0], [1, 2, 0], [1, 1, 0]], 20);
    expect(r.log).toEqual([]);
    expect(r.atRest).toBe(true);
    expectGenerated(w);
  });

  test('a lone 1/8 never moves', () => {
    const w = plane();
    w.write(0, 1, 0, (AIR << 8) | packFluid(1, 7, false, false, true));
    const r = runConserved(w, [[0, 1, 0]], 100);
    expect(r.log).toEqual([]);
    expect(r.atRest).toBe(true);
  });

  test('finite water is never written with bit 6', () => {
    // A full finite voxel carrying bit 6 shares: every voxel it writes, itself included, has bit 6 clear.
    const w = plane();
    w.write(0, 1, 0, (AIR << 8) | finite(8, false, true));
    const r = runConserved(w, [[0, 1, 0]], 200);
    expect(r.atRest).toBe(true);
    expect(r.log.some((e) => e.x === 0 && e.y === 1 && e.z === 0)).toBe(true);
    for (const [x, y, z] of band(w)) expect(fluidAt(w, x, y, z) & 64, `${x},${y},${z}`).toBe(0);
  });

  test('a share goes only toward the nearest room below when a side toward it is a candidate; with none, every candidate side shares (SP7d D24)', () => {
    // A hole in the plane 2 east of p: p shares east alone.
    const w = plane();
    w.write(3, 0, 0, AIR << 8);
    w.write(1, 1, 0, (AIR << 8) | finite(6));
    const s = stepperOf(w);
    s.beginTick(w.snapshot());
    expect(s.step(1, 1, 0, () => {})).toBe(true);
    expect(fluidAt(w, 2, 1, 0)).toBe(finite(3));
    for (const [x, z] of [[0, 0], [1, -1], [1, 1]]) expect(fluidAt(w, x!, 1, z!), `${x},${z}`).toBe(NO_FLUID);
    expect(fluidAt(w, 1, 1, 0)).toBe(finite(3));
    // The hole reached only through permanent water (no candidate toward it): every candidate side shares.
    // `shareEighths(6, …)` over west, north and south at 0 each (ties W, E, N, S): W 2, N 1, S 1, 2 kept.
    const v = plane();
    v.write(3, 0, 0, AIR << 8);
    v.write(2, 1, 0, (AIR << 8) | water(1));
    v.write(1, 1, 0, (AIR << 8) | finite(6));
    const before = v.finiteEighths();
    const t = stepperOf(v);
    t.beginTick(v.snapshot());
    t.step(1, 1, 0, () => {});
    expect(fluidAt(v, 1, 1, 0)).toBe(finite(2));
    expect([fluidAt(v, 0, 1, 0), fluidAt(v, 1, 1, -1), fluidAt(v, 1, 1, 1)]).toEqual([finite(2), finite(1), finite(1)]);
    expect(fluidAt(v, 2, 1, 0), 'the permanent water untouched').toBe(water(1));
    expect(v.finiteEighths()).toBe(before);
  });
  test('a full chain led into permanent water: the share masks by the room search never through permanent water, so the chain spreads beside it (SP7d D6, D24)', () => {
    // The hole at (3, 0, 0) reached east through (1, 1, 0), finite 8/8, and (2, 1, 0), permanent: p = (0, 1, 0), 8/8,
    // waits behind its full side under the SP7c mask. Never through the permanent voxel, no room is in reach (around it
    // the hole lies at distance 5), so every candidate shares: `shareEighths(8, …)` over W, N, S at 0 and E at 8
    // (ties W, E, N, S) gives W 2, N 2, S 2 and keeps 2; the full side and the permanent water are untouched.
    const v = plane();
    v.write(3, 0, 0, AIR << 8);
    v.write(2, 1, 0, (AIR << 8) | water(1));
    v.write(1, 1, 0, (AIR << 8) | finite(8));
    v.write(0, 1, 0, (AIR << 8) | finite(8));
    const before = v.finiteEighths();
    const t = stepperOf(v);
    t.beginTick(v.snapshot());
    expect(t.step(0, 1, 0, () => {})).toBe(true);
    expect(fluidAt(v, 0, 1, 0)).toBe(finite(2));
    expect([fluidAt(v, -1, 1, 0), fluidAt(v, 0, 1, -1), fluidAt(v, 0, 1, 1)]).toEqual([finite(2), finite(2), finite(2)]);
    expect(fluidAt(v, 1, 1, 0), 'the full side untouched').toBe(finite(8));
    expect(fluidAt(v, 2, 1, 0), 'the permanent water untouched').toBe(water(1));
    expect(v.finiteEighths()).toBe(before);
    // With no permanent water on the way ((2, 1, 0) finite 7/8, the hole still at (3, 0, 0)), the SP7c wait holds: the
    // side toward the room holds 8, n − 1 or more, so p waits and shares nothing.
    const u = plane();
    u.write(3, 0, 0, AIR << 8);
    u.write(2, 1, 0, (AIR << 8) | finite(7));
    u.write(1, 1, 0, (AIR << 8) | finite(8));
    u.write(0, 1, 0, (AIR << 8) | finite(8));
    const s = stepperOf(u);
    s.beginTick(u.snapshot());
    expect(s.step(0, 1, 0, () => {})).toBe(false);
    for (const [x, z] of [[-1, 0], [0, -1], [0, 1]]) expect(fluidAt(u, x!, 1, z!), `${x},${z}`).toBe(NO_FLUID);
  });
  test('a full chain led into permanent water, a room in reach around it: the re-search heads for that room (SP7d D24; SP7d Task 25, rulings R22)', () => {
    // As the test above, with a second hole at (2, 0, 2): the room at (2, 1, 2) lies at distance 4 never through the
    // permanent voxel (E then S, or S then E), so the re-search names E and S. E holds 8 and S 0: `shareEighths(8, …)`
    // over E and S alone gives S 4 and keeps 4; W and N, masked out, stay dry; the full side and the permanent water
    // are untouched.
    const v = plane();
    v.write(3, 0, 0, AIR << 8);
    v.write(2, 0, 2, AIR << 8);
    v.write(2, 1, 0, (AIR << 8) | water(1));
    v.write(1, 1, 0, (AIR << 8) | finite(8));
    v.write(0, 1, 0, (AIR << 8) | finite(8));
    const before = v.finiteEighths();
    const t = stepperOf(v);
    t.beginTick(v.snapshot());
    expect(t.step(0, 1, 0, () => {})).toBe(true);
    expect([fluidAt(v, 0, 1, 0), fluidAt(v, 0, 1, 1)], 'p and S').toEqual([finite(4), finite(4)]);
    expect([fluidAt(v, -1, 1, 0), fluidAt(v, 0, 1, -1)], 'W and N masked out').toEqual([NO_FLUID, NO_FLUID]);
    expect(fluidAt(v, 1, 1, 0), 'the full side untouched').toBe(finite(8));
    expect(fluidAt(v, 2, 1, 0), 'the permanent water untouched').toBe(water(1));
    expect(v.finiteEighths()).toBe(before);
  });
  test('shoreSpread: finite water beside a permanent lake, its only room through the lake, spreads and comes to rest within 20,000 ticks; volume conserved but for absorbed (SP7d D6)', () => {
    const s = shoreSpread();
    const r = runScenario(s, 20_000);
    expect(r.atRest).toBe(true);
    expect(r.ticks).toBeLessThanOrEqual(20_000);
    expect(r.missing).toBe(0);
    expect(r.editEighths).toBe(8);
    expect(s.world.finiteEighths() + r.absorbed, 'volume conserved but for absorbed').toBe(8);
    for (const [x, y, z] of band(s.world)) {
      const v = s.world.value(x, y, z);
      if (fluidFinite(v & 0xFF)) expect(volumeOf(v & 0xFF), `no still 8/8 cube at ${x},${y},${z}`).toBeLessThan(8);
    }
    for (let y = 0; y <= 1; y++) for (let z = -4; z <= 4; z++) for (let x = 1; x <= 8; x++) expect(s.world.value(x, y, z), `the lake at ${x},${y},${z}`).toBe(s.world.generated(x, y, z));
  });
  test('Review Focus 3: water pasted over and beside a big permanent lake: the lake stays full, nothing drains it, and the pasted water comes to rest', () => {
    // shoreSpread's world, one paste (still sets of WATER_SOURCE) over x −1 … 2, z −1 … 1, y 1 … 2: over the lake's own
    // voxels (x 1 … 2, y 1) it keeps the lake's byte; elsewhere it writes finite 8/8.
    const s = shoreSpread();
    // A paste box (x0, y0, z0, w wide in x, d deep in z, h high): still sets of WATER_SOURCE, each expecting the voxel's
    // value now, in the paste's y-ascending order.
    const pasteBox = (x0: number, y0: number, z0: number, w: number, d: number, h: number): Edit[] => {
      const edits: Edit[] = [];
      for (let y = y0; y < y0 + h; y++) for (let z = z0; z < z0 + d; z++) for (let x = x0; x < x0 + w; x++) {
        edits.push({ x, y, z, op: 'set', value: (AIR << 8) | WATER_SOURCE, expect: s.world.value(x, y, z), still: true });
      }
      return edits;
    };
    const r = runScenario({ ...s, name: 'shorePaste', edits: [pasteBox(-1, 1, -1, 4, 3, 2)] }, 20_000);
    expect(r.atRest).toBe(true);
    expect(r.missing).toBe(0);
    for (let y = 0; y <= 1; y++) for (let z = -4; z <= 4; z++) for (let x = 1; x <= 8; x++) {
      expect(s.world.value(x, y, z), `${x},${y},${z}`).toBe(s.world.generated(x, y, z));
      expect(s.world.entry(x, y, z)).toBe(NO_ENTRY);
    }
    expect(s.world.finiteEighths() + r.absorbed, 'what was pasted is on the shore or absorbed').toBe(r.editEighths);
    for (const [x, y, z] of band(s.world)) {
      const v = s.world.value(x, y, z);
      if (fluidFinite(v & 0xFF)) expect(volumeOf(v & 0xFF), `${x},${y},${z}`).toBeLessThan(8);
    }
  });
  for (const make of [bucketPlain, gatherPlane]) {
    test(`${make.name}: place a full bucket, let it spread, take it back: nothing is left (SP7d D5)`, () => {
      const s = make();
      const r = runScenario(s, 20_000);
      expect(r.atRest).toBe(true);
      expect(r.editEighths, 'placed +8, taken −8').toBe(0);
      expect(s.world.finiteEighths()).toBe(0);
      for (const [x, y, z] of band(s.world)) expect(fluidAt(s.world, x, y, z), `${x},${y},${z}`).toBe(NO_FLUID);
    });
  }
});

/**
 * A spring on a 12-high cliff (x ≤ 0, stone up to y 12) whose fall lands in a two-layer lake: the spring at
 * (0, 11, 0), its outlet (1, 11, 0) east, its fall x 1, y 10 … 3; the lake's sources at y 1 … 2 over the basin x 1 … 14,
 * z −8 … 8, walled by stone at y 1 … 2 (x 15, z ±9) on the plane. Generated, the fall lands on the lake at (1, 3, 0) and
 * spreads over it as the radius-7 half diamond at y 3. `lakeClass` is its class: the lake finite, the rest permanent.
 */
function springLake(): SimWorld {
  const w = plane();
  for (let y = 1; y <= 12; y++) for (let z = -16; z < 16; z++) for (let x = -16; x <= 0; x++) w.setBlock(x, y, z, STONE);
  for (let y = 1; y <= 2; y++) {
    for (let z = -9; z <= 9; z++) w.setBlock(15, y, z, STONE);
    for (let x = 1; x <= 15; x++) w.setBlock(x, y, -9, STONE).setBlock(x, y, 9, STONE);
    for (let z = -8; z <= 8; z++) for (let x = 1; x <= 14; x++) w.setFluid(x, y, z, WATER_SOURCE);
  }
  w.setFluid(0, 11, 0, WATER_SOURCE);
  w.generate();
  return w;
}
const inLake = (x: number, y: number, z: number): boolean => x >= 1 && x <= 14 && y >= 1 && y <= 2 && Math.abs(z) <= 8;
const lakeClass: ClassOf = (x, y, z) => (inLake(x, y, z) ? CLASS_FINITE : CLASS_PERMANENT);

/** Whether fluid byte `f` is a water source (level 0, not falling). */
const isSource = (f: number): boolean => isWater(f) && (f & 15) === 0;

/**
 * In rock: a sea of sources x −14 … −4, y 1 … 6, z −5 … 5 (permanent); its wall x −3; a dry cave beyond it, a ledge
 * x −2 … 1 (air y 4 … 6) over a hall x 2 … 12 (air y 1 … 6), z −3 … 3. With `gap`, the wall voxel (−3, 4, 0) is AIR in
 * the proto (the settle's world with the wall broken).
 */
function seaWallCave(gap: boolean): SimWorld {
  const w = rock();
  for (let y = 1; y <= 6; y++) for (let z = -5; z <= 5; z++) for (let x = -14; x <= -4; x++) w.setFluid(x, y, z, WATER_SOURCE);
  for (let y = 1; y <= 6; y++) for (let z = -3; z <= 3; z++) for (let x = -2; x <= 12; x++) if (x >= 2 || y >= 4) w.setBlock(x, y, z, AIR);
  if (gap) w.setBlock(-3, 4, 0, AIR);
  w.generate();
  return w;
}

describe('the stepper: where permanent and finite water meet, and water over lava (SP7c §3.5; SP7e §10)', () => {
  test('finite falling into permanent water is absorbed', () => {
    // An untouched sea of sources over the whole plane at y 1 (permanent, the default class); 5/8 placed above it.
    const w = plane();
    for (let z = -16; z < 16; z++) for (let x = -16; x < 16; x++) w.setFluid(x, 1, z, WATER_SOURCE);
    w.generate();
    w.write(0, 2, 0, (AIR << 8) | finite(5));
    const s = stepperOf(w);
    const r = runRounds(w, s, [[0, 2, 0]], 1);
    expect(r.log, 'air after one round').toEqual([{ tick: 5, x: 0, y: 2, z: 0, before: (AIR << 8) | finite(5), after: AIR << 8 }]);
    expect(s.absorbed).toBe(5);
    expect(runRounds(w, s, [[0, 2, 0]], 20).log).toEqual([]);
    expect(expectGenerated(w), 'the sea unchanged').toBe(32 * 32);
    expect(s.absorbed).toBe(5);
  });

  test('a permanent pull at least as full replaces the finite voxel, counting its current value', () => {
    // A lone permanent source on the plane, its flows cleared; 3/8 finite beside it takes the source's pull, level 1.
    const w = plane().setFluid(0, 1, 0, WATER_SOURCE);
    w.generate();
    w.clearFlows();
    w.write(1, 1, 0, (AIR << 8) | finite(3));
    const s = stepperOf(w);
    s.beginTick(w.snapshot());
    expect(s.step(1, 1, 0, () => {})).toBe(true);
    expect(w.value(1, 1, 0)).toBe((AIR << 8) | packFluid(1, 1));
    expect(fluidFinite(fluidAt(w, 1, 1, 0))).toBe(false);
    expect(s.absorbed).toBe(3);
    // Raised to 4/8 by a share earlier in the same tick: a 5/8 giver at (1, 1, −1), walled but toward (1, 1, 0), its
    // column (cz −1) popped first, gives it one eighth; the replacement counts the 4 eighths it holds now.
    const v = plane().setFluid(0, 1, 0, WATER_SOURCE);
    for (const [x, z] of [[0, -1], [2, -1], [1, -2]] as const) v.setBlock(x, 1, z, STONE);
    v.generate();
    v.clearFlows();
    v.write(1, 1, 0, (AIR << 8) | finite(3));
    v.write(1, 1, -1, (AIR << 8) | finite(5));
    const total = v.finiteEighths();
    const t = stepperOf(v);
    t.beginTick(v.snapshot());
    expect(t.step(1, 1, -1, () => {})).toBe(true);
    expect(fluidAt(v, 1, 1, 0), 'the share into it').toBe(finite(4));
    expect(fluidAt(v, 1, 1, -1)).toBe(finite(4));
    expect(t.absorbed).toBe(0);
    expect(t.step(1, 1, 0, () => {})).toBe(true);
    expect(v.value(1, 1, 0)).toBe((AIR << 8) | packFluid(1, 1));
    expect(t.absorbed).toBe(4);
    expect(v.finiteEighths() + t.absorbed).toBe(total);
  });

  test('a weaker pull leaves it', () => {
    // A corridor x 0 … 1 at y 1, z 0 in rock: the source at x 0, 8/8 standing finite at x 1, whose pull (level 1,
    // code 2) is weaker than its code 0: it stays, and with nowhere to go it is at rest.
    const w = rock();
    w.setBlock(1, 1, 0, AIR);
    w.setFluid(0, 1, 0, WATER_SOURCE);
    w.generate();
    expect(fluidAt(w, 1, 1, 0)).toBe(water(1));
    w.write(1, 1, 0, (AIR << 8) | FULL);
    const s = stepperOf(w);
    const r = runRounds(w, s, [[1, 1, 0]], 20);
    expect(r.log).toEqual([]);
    expect(r.atRest).toBe(true);
    expect(w.value(1, 1, 0)).toBe((AIR << 8) | FULL);
    expect(s.absorbed).toBe(0);
  });

  test('finiteCode: 0 for 8/8 standing, 1 falling, else 1 + (8 − n)', () => {
    expect(finiteCode(144)).toBe(0);
    expect(finiteCode(packFluid(1, 0, true, false, true))).toBe(1);
    expect(finiteCode(finite(3))).toBe(6);
    expect(finiteCode(finite(1))).toBe(8);
  });

  test('a spring falling onto an untouched full lake spreads over it as generated', () => {
    const w = springLake();
    w.classOf = lakeClass;
    expect(springOutlet(w.proto, 0, 11, 0), 'a spring by SP7b\'s predicate').toBeGreaterThanOrEqual(0);
    expect(fluidAt(w, 1, 3, 0), 'the landing on the lake').toBe(FALLING);
    for (let z = -7; z <= 7; z++) for (let x = 1; x <= 8 - Math.abs(z); x++) {
      const m = x - 1 + Math.abs(z);
      if (m > 0) expect(fluidAt(w, x, 3, z), `the spread at ${x},3,${z}`).toBe(water(m));
    }
    // Every water voxel touched: nothing changes.
    const seeds: Array<[number, number, number]> = [];
    for (const [x, y, z] of band(w)) if (isWater(fluidAt(w, x, y, z))) seeds.push([x, y, z]);
    const s = stepperOf(w);
    const r = runRounds(w, s, seeds, 20);
    expect(r.log).toEqual([]);
    expect(r.atRest).toBe(true);
    expect(s.absorbed).toBe(0);
    expect(s.missing).toBe(0);
    expectGenerated(w);
  });

  test('after the lake drains in part, the fall continues into the basin and spreads', () => {
    const w = springLake();
    w.classOf = lakeClass;
    // The lake's top layer rewritten 2/8 finite: its voxels no longer read as sources (§3.1).
    const top: Array<[number, number, number]> = [];
    for (let z = -8; z <= 8; z++) for (let x = 1; x <= 14; x++) {
      w.write(x, 2, z, (AIR << 8) | finite(2));
      top.push([x, 2, z]);
    }
    const total = w.finiteEighths();
    const r = runScenario({ name: 'springLake', world: w, edits: [], seeds: top, meta: { box: [1, 1, -8, 14, 3, 8] } }, 1000);
    expect([r.atRest, r.ticks]).toEqual([true, 55]);
    expect([total, w.finiteEighths(), r.absorbed], 'finiteEighths() + absorbed is constant').toEqual([2380, 2066, 314]);
    // The landing (1, 2, 0) takes the falling pull; the fall lands on the lake's lower layer and spreads at y 2 at level
    // k = Manhattan distance k, as far as its levels go (7). Before that the spread at y 3 fell into the basin all over
    // as it receded, and each of those falls spread too, absorbing 2/8 voxels farther out than 7; those flows then faded
    // a level a round (SP7f spec §7.1), so the ground they had taken is dry, with the small water beside it thinner.
    expect(fluidAt(w, 1, 2, 0)).toBe(FALLING);
    const at = { near: 0, seven: 0, dry: 0, one: 0, two: 0 };
    for (let z = -8; z <= 8; z++) for (let x = 1; x <= 14; x++) {
      const m = x - 1 + Math.abs(z);
      const f = fluidAt(w, x, 2, z);
      if (m <= 7) {
        at[m === 7 ? 'seven' : 'near']++;
        if (m > 0) expect(f, `${x},2,${z}`).toBe(water(m));
      } else if (f === finite(1)) at.one++;
      else if (f === finite(2)) at.two++;
      else {
        expect(f, `${x},2,${z}`).toBe(NO_FLUID);
        at.dry++;
      }
      expect(w.value(x, 1, z), 'the lower layer untouched').toBe(w.generated(x, 1, z));
    }
    expect(at).toEqual({ near: 49, seven: 15, dry: 76, one: 34, two: 64 });
    // The spread at y 3 receded; the fall above the landing is as generated.
    for (let z = -8; z <= 8; z++) for (let x = 1; x <= 14; x++) {
      expect(fluidAt(w, x, 3, z), `${x},3,${z}`).toBe(x === 1 && z === 0 ? FALLING : NO_FLUID);
    }
    for (let y = 3; y <= 11; y++) expect(w.value(1, y, 0), `the fall at y ${y}`).toBe(w.generated(1, y, 0));
    expect(r.missing).toBe(0);
  });

  test('a sea wall broken into a dry cave: permanent flows with levels and falls, to level 7 on the floor; nothing fills to the brim', () => {
    // The sea-wall cave (`seaWallCave`), its wall voxel (−3, 4, 0) broken.
    const w = seaWallCave(false);
    for (const [x, y, z] of band(w)) if (x >= -3) expect(fluidAt(w, x, y, z), 'the cave is dry').toBe(NO_FLUID);
    w.write(-3, 4, 0, AIR << 8);
    const s = stepperOf(w);
    const r = runRounds(w, s, [[-3, 4, 0]], 200);
    expect(r.atRest).toBe(true);
    expect(s.missing).toBe(0);
    // At rest every voxel holds the settle's byte for the proto with the wall voxel AIR.
    const ref = seaWallCave(true);
    expectSettled(w, ref);
    let falls = 0;
    let deepest = 0;
    for (const [x, y, z] of band(w)) {
      if (x < -3) continue;
      const f = fluidAt(w, x, y, z);
      if (!isWater(f)) continue;
      expect(isSource(f), `no source in the cave at ${x},${y},${z}`).toBe(false);
      expect(fluidFinite(f)).toBe(false);
      if ((f & 8) !== 0) falls++;
      else if ((f & 7) > deepest) deepest = f & 7;
      expect(f & 64, `no bit 6 at ${x},${y},${z}`).toBe(0);
      // Nothing fills to the brim: in the hall, below the ledge's layer (y 4) and above its floor layer only the fall,
      // and nothing above the ledge's layer.
      if (x >= 2 && y >= 2 && y <= 3) expect((f & 8) !== 0, `only the fall above the hall's floor at ${x},${y},${z}`).toBe(true);
      expect(y, `${x},${y},${z}`).toBeLessThanOrEqual(4);
    }
    expect(falls, 'the fall off the ledge').toBeGreaterThanOrEqual(3);
    // The hall's floor: from the landing at (2, 1, 0) level k at Manhattan distance k, to level 7, and dry past it.
    expect(deepest, 'the last level').toBe(7);
    for (let z = -3; z <= 3; z++) for (let x = 2; x <= 12; x++) {
      const m = x - 2 + Math.abs(z);
      expect(fluidAt(w, x, 1, z), `${x},1,${z}`).toBe(m === 0 ? FALLING : m <= 7 ? water(m) : NO_FLUID);
    }
  });

  test('a permanent stream that gives small water exactly its byte takes it, marked', () => {
    // The sea-wall cave generated with the gap: its flows are the settle's, and X = (5, 1, −3) is classified finite, as
    // a lake's spill would be where an edit lets a permanent flow reach it at its own byte. Permanent water writes that
    // byte with bit 6 (SP7f spec §7.3), so X reads permanent from then on, and its eighths are absorbed once.
    const X: [number, number, number] = [5, 1, -3];
    const isX = (x: number, y: number, z: number): boolean => x === X[0] && y === X[1] && z === X[2];
    const legs: Array<[string, (w: SimWorld) => void, number]> = [
      ['untouched', () => {}, 2],
      ['drained', (w) => w.write(...X, AIR << 8), 0],
      ['touched (bit 7)', (w) => w.write(...X, (AIR << 8) | finite(volumeOf(w.generated(...X) & 0xFF))), 2],
    ];
    for (const [name, touch, absorbed] of legs) {
      const w = seaWallCave(true);
      expect(fluidAt(w, ...X), 'X as generated: level 6').toBe(22);
      w.classOf = (x, y, z) => (isX(x, y, z) ? CLASS_FINITE : CLASS_PERMANENT);
      touch(w);
      const total = w.finiteEighths();
      const s = stepperOf(w);
      const r = runRounds(w, s, [X], 40);
      expect(r.atRest, `${name}: at rest`).toBe(true);
      expect(r.rounds, `${name}: within 3 rounds`).toBeLessThanOrEqual(3);
      expect(w.finiteEighths() + s.absorbed, `${name}: finiteEighths() + absorbed is constant`).toBe(total);
      expect(s.absorbed, `${name}: absorbed`).toBe(absorbed);
      expect(r.log.map((e) => [e.x, e.y, e.z, e.after & 0xFF]), `${name}: one write`).toEqual([[...X, 86]]);
      expect(w.entry(...X), `${name}: X has an entry`).toBe((AIR << 8) | 86);
      // Nothing else moved.
      for (const [x, y, z] of band(w)) if (!isX(x, y, z)) expect(w.value(x, y, z), `${x},${y},${z}`).toBe(w.generated(x, y, z));
      expect(s.missing).toBe(0);
    }
    // The same voxel taken by a click, on the tick engine: permanent water never hands eighths back.
    expect(runScenario(smallVoxelDrained(), 1000).absorbed).toBeGreaterThanOrEqual(0);
  });

  test('where the generated water\'s class is missing, permanent water does not write that byte: it waits', () => {
    // A corridor x 0 … 2 in rock: the source at x 0, its flow at x 1, whose class needs a column that is not there.
    const w = rock();
    for (let x = 1; x <= 2; x++) w.setBlock(x, 1, 0, AIR);
    w.setFluid(0, 1, 0, WATER_SOURCE);
    w.generate();
    w.classOf = (x) => (x === 1 ? CLASS_MISSING : CLASS_PERMANENT);
    for (const byte of [NO_FLUID, finite(7), water(3)]) {
      w.write(1, 1, 0, (AIR << 8) | byte);
      const s = stepperOf(w);
      s.beginTick(w.snapshot());
      expect(s.step(1, 1, 0, () => {}), `over ${byte}`).toBe(false);
      expect([s.missing, s.absorbed, fluidAt(w, 1, 1, 0)], `over ${byte}`).toEqual([1, 0, byte]);
    }
  });

  test('a neighbour that waits for a class is scheduled by a voxel that stays as it is, not by another that waits', () => {
    // A corridor x 0 … 5 in rock, the source at x 0; the class of the flow at x 1 needs a column that is not there, so
    // nothing on the corridor knows its feeder.
    const w = rock();
    for (let x = 1; x <= 5; x++) w.setBlock(x, 1, 0, AIR);
    w.setFluid(0, 1, 0, WATER_SOURCE);
    w.generate();
    w.classOf = (x) => (x === 1 ? CLASS_MISSING : CLASS_PERMANENT);
    const s = stepperOf(w);
    s.beginTick(w.snapshot());
    const woken = (x: number, y: number, z: number): number[][] => {
      const out: number[][] = [];
      expect(s.step(x, y, z, (a, b, c) => { out.push([a, b, c]); })).toBe(false);
      return out;
    };
    // The rock over x 2: it waits and parks, and looks at x 1 and x 3 itself once the class is there.
    expect([woken(2, 2, 0), s.missing]).toEqual([[[2, 1, 0]], 0]);
    expect([woken(2, 1, 0), s.missing]).toEqual([[], 1]);
  });

  test('a lake\'s standing source wakes what its search reaches when the stepper drains it', () => {
    // A permanent source's flows on the plane, and a lake's source in the floor at (3, 0, 0), over a pit dug since: all of
    // it falls at its first step.
    const w = plane().setFluid(0, 1, 0, WATER_SOURCE).setFluid(3, 0, 0, WATER_SOURCE);
    w.generate();
    w.write(3, -1, 0, AIR << 8);
    w.classOf = (x, y, z) => (y < 1 ? CLASS_FINITE : CLASS_PERMANENT);
    const s = stepperOf(w);
    s.beginTick(w.snapshot());
    const woken = new Set<string>();
    s.step(3, 0, 0, (x, y, z) => { woken.add(`${x},${y},${z}`); });
    expect(w.value(3, 0, 0), 'it drained').toBe(AIR << 8);
    const set = new Set<string>();
    wakeSet(w, 3, 0, 0, (x, y, z) => { set.add(`${x},${y},${z}`); });
    expect(set.has('1,1,0'), 'two blocks from it').toBe(true);
    for (const k of set) expect(woken.has(k), k).toBe(true);
  });

  test('a lake\'s source filled again wakes the same voxels before and after a reload', () => {
    // Full again it holds bit 7 (144) until its column is loaded, and no entry: the save keeps no bit 7 for it, so it is
    // read back as generated (16). The wake set goes by the generated byte, bit 7 aside, or a run would part from its save.
    const w = plane().setFluid(0, 1, 0, WATER_SOURCE).setFluid(1, 1, 0, WATER_SOURCE);
    w.generate();
    w.clearFlows();
    w.classOf = () => CLASS_FINITE;
    const woken = (): string[] => {
      const out: string[] = [];
      wakeSet(w, 3, 0, 0, (x, y, z) => { out.push(`${x},${y},${z}`); });
      return out;
    };
    const loaded = woken();
    expect(loaded.length).toBeGreaterThan(0);
    w.write(1, 1, 0, (AIR << 8) | finite(8));
    expect(w.entry(1, 1, 0), 'no entry').toBe(NO_ENTRY);
    expect(woken()).toEqual(loaded);
    // Small water that is not the generated byte offers nothing and wakes nothing, before or after.
    w.write(1, 1, 0, (AIR << 8) | finite(5));
    w.write(0, 1, 0, (AIR << 8) | finite(5));
    expect(woken()).toEqual([]);
  });

  test('a lake source beside a permanent one shares: no pull as full as it', () => {
    // A permanent source S (0, 1, 0) beside a lake's standing source L (1, 1, 0) (finite), on the plane, flows cleared.
    // L is a proto fluid voxel, classed by rule 1, and S's pull, level 1, is weaker than its 8/8, so L shares into its
    // dry sides.
    const w = plane().setFluid(0, 1, 0, WATER_SOURCE).setFluid(1, 1, 0, WATER_SOURCE);
    w.generate();
    w.clearFlows();
    w.classOf = (x, y, z) => (x === 1 && y === 1 && z === 0 ? CLASS_FINITE : CLASS_PERMANENT);
    const total = w.finiteEighths();
    expect(total).toBe(8);
    const s = stepperOf(w);
    const r1 = runRounds(w, s, [[1, 1, 0]], 1);
    const atL = r1.log.filter((e) => e.x === 1 && e.y === 1 && e.z === 0);
    expect(atL.length, 'L written in round 1').toBe(1);
    expect(fluidFinite(atL[0]!.after & 0xFF), 'L shared: finite').toBe(true);
    expect(volumeOf(atL[0]!.after & 0xFF)).toBeLessThan(8);
    const r = runRounds(w, s, [[1, 1, 0]], 100);
    expect(r.atRest).toBe(true);
    expect(w.finiteEighths() + s.absorbed, 'finiteEighths() + absorbed is constant').toBe(total);
  });

  test('water over a lava pool hardens its surface, and the pool\'s other voxels stay lava', () => {
    // Lava pools sunk into the plane at y 0 (stone around and below, so they never flow): one under a permanent
    // source's diamond (x 2 … 4, z −1 … 1), one under 5/8 finite water at (−9, 1, −9) (x −10 … −8, z −10 … −8).
    const w = plane();
    const lava: Array<[number, number, number]> = [];
    for (let z = -1; z <= 1; z++) for (let x = 2; x <= 4; x++) lava.push([x, 0, z]);
    for (let z = -10; z <= -8; z++) for (let x = -10; x <= -8; x++) lava.push([x, 0, z]);
    for (const [x, y, z] of lava) w.setFluid(x, y, z, LAVA_SOURCE);
    w.setFluid(0, 1, 0, WATER_SOURCE);
    w.generate();
    w.clearFlows();
    w.write(-9, 1, -9, (AIR << 8) | finite(5));
    const s = stepperOf(w);
    const r = runRounds(w, s, [[0, 1, 0], [-9, 1, -9], ...lava], 200);
    expect(r.atRest).toBe(true);
    // The source's diamond covers the first pool; the finite water spreads over the middle of the second.
    const wetted = new Set(r.log.filter((e) => fluidType(e.after & 0xFF) === FLUID_WATER).map((e) => `${e.x},${e.y},${e.z}`)).add('-9,1,-9');
    for (const [x, y, z] of lava) {
      const wet = wetted.has(`${x},${y + 1},${z}`);
      if (x > 0) expect(wet, `water over ${x},${y},${z}`).toBe(true);
      expect(w.value(x, y, z), `lava at ${x},${y},${z}`).toBe(wet ? OBSIDIAN << 8 : (AIR << 8) | LAVA_SOURCE);
    }
    expect(w.value(-9, 0, -9)).toBe(OBSIDIAN << 8);
    expect(lava.filter((p) => w.value(...p) === LAVA_SOURCE).length, 'the second pool\'s dry voxels').toBe(4);
    for (const e of r.log) {
      expect(fluidType(e.after & 0xFF), `${e.x},${e.y},${e.z}`).not.toBe(FLUID_LAVA);
      if (e.y === 1) expect(e.after >> 8, 'no block written in the water').toBe(AIR);
    }
    // The diamond runs over the first pool as over stone; the finite water stays on the second.
    expect(fluidAt(w, 3, 1, 0)).toBe(water(3));
    expect(s.absorbed).toBe(0);
    expect(w.finiteEighths()).toBe(5);
    for (const e of r.log) if (fluidFinite(e.after & 0xFF)) expect(e.y).toBe(1);
    // A popped lava voxel with no water at it changes nothing and schedules nothing.
    s.beginTick(w.snapshot(), true);
    expect(w.value(-10, 0, -10)).toBe((AIR << 8) | LAVA_SOURCE);
    expect(s.step(-10, 0, -10, () => { throw new Error('scheduled'); })).toBe(false);
  });
});

/** A stepper over `w` following the drain map (§3.4 step 3), `w.openWater` its untouched open water (Task 17's form). */
const drainStepperOf = (w: SimWorld) =>
  createStepper(w, w.classOf, { drain: createDrainMaps(), openWater: (x, y, z) => w.openWater(x, y, z) });

/** As `drainStepperOf`, with Published rock outside the box (`edgeStepperOf`). */
const edgeDrainStepperOf = (w: SimWorld) =>
  createStepper(engineWorld(w), w.classOf, { drain: createDrainMaps(), openWater: (x, y, z) => w.openWater(x, y, z) });

/** Every water voxel of `w`'s band, as (x, y, z). */
function wetVoxels(w: SimWorld): Array<[number, number, number]> {
  const out: Array<[number, number, number]> = [];
  for (const [x, y, z] of band(w)) if (isWater(fluidAt(w, x, y, z))) out.push([x, y, z]);
  return out;
}

/** The finite eighths `w` holds at (x, y, z) (bit 7 or not: these fixtures' water is all finite). */
const eighthsAt = (w: SimWorld, x: number, y: number, z: number): number => (isWater(fluidAt(w, x, y, z)) ? volumeOf(fluidAt(w, x, y, z)) : 0);

/**
 * A lake-fed spill along a walled channel in rock (1 high, 1 wide, at z 0), every voxel finite: the lake's sources
 * x −6 … −1, z −1 … 1 at the channel's first layer, the channel from x 0 to 14: `flat` at y 1; `stair` at y 2 to x 3,
 * then y 1; `ledge` at y 4 to x 3, a 3-block drop at x 3, then y 1.
 */
function walledSpill(kind: 'flat' | 'stair' | 'ledge'): SimWorld {
  const w = rock();
  const top = kind === 'flat' ? 1 : kind === 'stair' ? 2 : 4;
  for (let x = 0; x <= 3; x++) w.setBlock(x, top, 0, AIR);
  for (let y = 1; y <= top; y++) w.setBlock(3, y, 0, AIR);
  for (let x = 3; x <= 14; x++) w.setBlock(x, 1, 0, AIR);
  for (let z = -1; z <= 1; z++) for (let x = -6; x <= -1; x++) w.setFluid(x, top, z, WATER_SOURCE);
  w.generate();
  w.classOf = () => CLASS_FINITE;
  return w;
}

/**
 * A lake on a plateau spilling down an open-ground stair, every voxel finite. The plateau stone up to y 10 for x ≤ 3;
 * the lake's sources x −10 … 1, z −4 … 4, y 9 … 10 (its top layer y 10); its lip a notch (2 … 3, 10, 0) through the rim;
 * east of it terraces open across z −15 … 30, stone up to 8 − ⌊(x − 4)/2⌋ (x 4 … 19), down to the plane (y ≤ 0). The
 * box's border (z −16 and 31, x 31) is a stone wall up to y 10, so the drain map's searches never read past the box
 * (a column not Published there would leave their grids unbuilt, Task 18).
 */
function openStairLake(): SimWorld {
  const w = createSimWorld({ x0: -16, y0: -4, z0: -16, w: 48, h: 20, d: 48 }, (y) => (y <= 0 ? STONE : AIR));
  for (let z = -16; z < 32; z++) {
    for (let x = -16; x <= 3; x++) for (let y = 1; y <= 10; y++) w.setBlock(x, y, z, STONE);
    for (let x = 4; x < 32; x++) {
      const top = z === -16 || z === 31 || x === 31 ? 10 : 8 - ((x - 4) >> 1);
      for (let y = 1; y <= top; y++) w.setBlock(x, y, z, STONE);
    }
  }
  for (let y = 9; y <= 10; y++) for (let z = -4; z <= 4; z++) for (let x = -10; x <= 1; x++) w.setFluid(x, y, z, WATER_SOURCE);
  w.setBlock(2, 10, 0, AIR).setBlock(3, 10, 0, AIR);
  w.generate();
  w.classOf = () => CLASS_FINITE;
  return w;
}

/**
 * Asserts the lake drawn down to below its exit's layer `top` (x0 … x1, z0 … z1): at `top` at most a film of 1/8 per
 * voxel (step 4: films left off the map stay), the layer below as generated (full), nothing above.
 */
function expectDrawnDown(w: SimWorld, x0: number, x1: number, z0: number, z1: number, top: number): void {
  for (let z = z0; z <= z1; z++) {
    for (let x = x0; x <= x1; x++) {
      expect(eighthsAt(w, x, top, z), `the film at ${x},${top},${z}`).toBeLessThanOrEqual(1);
      expect(w.value(x, top - 1, z), `the layer below at ${x},${top - 1},${z}`).toBe(w.generated(x, top - 1, z));
      expect(eighthsAt(w, x, top - 1, z)).toBe(8);
      expect(fluidAt(w, x, top + 1, z), `above at ${x},${top + 1},${z}`).toBe(NO_FLUID);
    }
  }
}

describe('the stepper: finite water follows the drain map and comes to rest (SP7c §3.4 step 3, "At rest")', () => {
  test('a generated lake at rest moves nothing when touched far from an opening', () => {
    // A 12 × 12 × 3 lake of proto sources (x, z 2 … 13, y 1 … 3) sunk into ground up to y 3, classified with every
    // corner a lake's: finite. No voxel has room or a lower side; its centre surface voxel and neighbours touched.
    const w = createSimWorld({ x0: -16, y0: -4, z0: -16, w: 64, h: 24, d: 64 }, (y) => (y <= 3 ? STONE : AIR));
    for (let y = 1; y <= 3; y++) for (let z = 2; z <= 13; z++) for (let x = 2; x <= 13; x++) w.setFluid(x, y, z, WATER_SOURCE);
    w.generate();
    w.classOf = w.classify(uniformSample({ lakeMask: 1, surfaceWaterLevel: 3 }));
    expect(w.classOf(7, 3, 7), 'the lake').toBe(CLASS_FINITE);
    expect(w.openWater(7, 3, 7), 'lake water is not open water').toBe(false);
    const s = drainStepperOf(w);
    const r = runRounds(w, s, [[7, 3, 7], [8, 3, 7], [7, 3, 8], [7, 2, 7]], 20);
    expect(r.log).toEqual([]);
    expect(r.atRest).toBe(true);
    expect(s.absorbed).toBe(0);
    expect(s.missing).toBe(0);
  });

  test('a spill falling by one per block is at rest', () => {
    // §3.4 "At rest": a lake's spill over flat ground, or between walls down a stair or over a ledge; every water voxel
    // touched, with the drain map.
    for (const kind of ['flat', 'stair', 'ledge'] as const) {
      const w = walledSpill(kind);
      const levels: number[] = [];
      for (let x = 0; x <= 14; x++) if (isWater(fluidAt(w, x, 1, 0)) && (fluidAt(w, x, 1, 0) & 8) === 0) levels.push(fluidAt(w, x, 1, 0) & 7);
      expect(levels.length, `${kind}: a spill on the channel's floor`).toBeGreaterThan(3);
      for (let i = 1; i < levels.length; i++) expect(levels[i]! - levels[i - 1]!, `${kind}: falling by one per block`).toBe(1);
      const s = drainStepperOf(w);
      const r = runRounds(w, s, wetVoxels(w), 40);
      expect(r.log, kind).toEqual([]);
      expect(r.atRest, kind).toBe(true);
    }
  });

  test('a plugged spill, its plug broken, shares on and draws the lake down until its top lies below the spill\'s exit', () => {
    const w = pluggedLakeSpill().world;
    expect([fluidAt(w, 12, 6, 0), w.value(13, 6, 0)], 'the spill\'s end at the plug').toEqual([FALLING, STONE << 8]);
    expect(fluidAt(w, 1, 12, 0), 'the exit').toBe(water(1));
    for (let z = -2; z <= 2; z++) for (let x = -3; x <= 0; x++) expect(eighthsAt(w, x, 12, z)).toBe(8);
    const total = w.finiteEighths();
    w.write(13, 6, 0, AIR << 8);
    const s = drainStepperOf(w);
    const r = runRounds(w, s, [[13, 6, 0]], 4000);
    expect(r.atRest).toBe(true);
    expect(w.finiteEighths() + s.absorbed, 'volume is conserved').toBe(total);
    expect(s.absorbed).toBe(0);
    expectNoBit6(r.log);
    expect(r.log.some((e) => e.x === 13 && e.y === 6 && e.z === 0), 'the front shared on').toBe(true);
    // The lake's top layer drained through the spill: what is left lies below the exit's layer, but for films.
    expectDrawnDown(w, -3, 0, -2, 2, 12);
  });

  test('a touched stair spill draws the lake down to its lip and comes to rest', () => {
    // Rulings R15 (§3.4 "At rest"): a voxel over a fall with a dry side that has room below shares on when touched.
    const w = openStairLake();
    expect(fluidAt(w, 3, 10, 0), 'the lip').toBe(water(2));
    expect(fluidAt(w, 4, 9, 0), 'the fall off the lip').toBe(FALLING);
    const total = w.finiteEighths();
    const s = drainStepperOf(w);
    const r = runRounds(w, s, [[3, 10, 0]], 4000);
    expect(r.atRest).toBe(true);
    expect(w.finiteEighths() + s.absorbed, 'volume is conserved').toBe(total);
    expectNoBit6(r.log);
    let below = 0;
    for (let z = -16; z < 32; z++) for (let x = 20; x < 32; x++) below += eighthsAt(w, x, 1, z);
    expect(below, 'the spill ran down to the plane').toBeGreaterThan(0);
    expectDrawnDown(w, -10, 1, -4, 4, 10);
  });

  test('a voxel of 1/8 moves only by the map', () => {
    // On the plane, 1/8 at (1, 1, 0) and at (2, 1, 0), two from the opening (0, 1, 0) over a dug hole (0, 0, 0).
    const thin = (hole: boolean): SimWorld => {
      const w = plane();
      if (hole) w.setBlock(0, 0, 0, AIR);
      w.generate();
      w.write(1, 1, 0, (AIR << 8) | finite(1));
      w.write(2, 1, 0, (AIR << 8) | finite(1));
      return w;
    };
    const w = thin(true);
    const r = runConserved(w, [[1, 1, 0], [2, 1, 0]], 100, drainStepperOf(w));
    expect(r.atRest).toBe(true);
    // Round 1: (1, 1, 0) passes its eighth to the opening, then (2, 1, 0), two from it, passes into (1, 1, 0).
    expect(atRound(r.log, 1).filter((e) => e.x === 2)).toEqual([{ tick: 5, x: 2, y: 1, z: 0, before: (AIR << 8) | finite(1), after: AIR << 8 }]);
    // Both eighths fell into the hole; the layer is dry.
    expect(w.value(0, 0, 0)).toBe((AIR << 8) | finite(2));
    for (let z = -16; z < 16; z++) for (let x = -16; x < 16; x++) expect(fluidAt(w, x, 1, z), `${x},1,${z}`).toBe(NO_FLUID);
    // Without the map they never move (a 1/8 never shares, and the fall needs room below).
    const v = thin(true);
    const q = runConserved(v, [[1, 1, 0], [2, 1, 0]], 100, stepperOf(v));
    expect(q.log).toEqual([]);
    expect(q.atRest).toBe(true);
    // With no opening on its layer, never.
    const u = thin(false);
    const t = runConserved(u, [[1, 1, 0], [2, 1, 0]], 100, drainStepperOf(u));
    expect(t.log).toEqual([]);
    expect(t.atRest).toBe(true);
  });

  test('the map move never fills its receiver', () => {
    // A channel (0 … 2, 1, 0) in rock over a hole at (0, 0, 0): the opening (0, 1, 0), then 1 and 2 on the map.
    const channel = (near: number, far: number): SimWorld => {
      const w = rock();
      for (let x = 0; x <= 2; x++) w.setBlock(x, 1, 0, AIR);
      w.setBlock(0, 0, 0, AIR);
      w.generate();
      w.write(1, 1, 0, (AIR << 8) | finite(near));
      w.write(2, 1, 0, (AIR << 8) | finite(far));
      return w;
    };
    // 8/8 beside 7/8 nearer the opening: the move would fill it, so nothing moves (nor shares: 7 > 8 − 2).
    const full = channel(7, 8);
    const s = drainStepperOf(full);
    s.beginTick(full.snapshot());
    expect(s.step(2, 1, 0, () => {})).toBe(false);
    expect(full.value(1, 1, 0)).toBe((AIR << 8) | finite(7));
    expect(full.value(2, 1, 0)).toBe((AIR << 8) | FULL);
    // 7/8 beside 6/8: one eighth moves; the receiver holds 7.
    const fits = channel(6, 7);
    const t = drainStepperOf(fits);
    t.beginTick(fits.snapshot());
    expect(t.step(2, 1, 0, () => {})).toBe(true);
    expect(fits.value(1, 1, 0)).toBe((AIR << 8) | finite(7));
    expect(fits.value(2, 1, 0)).toBe((AIR << 8) | finite(6));
    // Over a whole drain (the plugged spill's): every 1-eighth increase beside a 1-eighth decrease on its layer in the
    // same round, with no decrease above it (not a fall), leaves its receiver at ≤ 7.
    const w = pluggedLakeSpill().world;
    w.write(13, 6, 0, AIR << 8);
    const r = runRounds(w, drainStepperOf(w), [[13, 6, 0]], 4000);
    expect(r.atRest).toBe(true);
    const delta = (e: TickLogEntry): number => (isWater(e.after & 0xFF) ? volumeOf(e.after & 0xFF) : 0) - (isWater(e.before & 0xFF) ? volumeOf(e.before & 0xFF) : 0);
    const key = (e: TickLogEntry, dx: number, dy: number, dz: number): string => `${e.tick},${e.x + dx},${e.y + dy},${e.z + dz}`;
    const decreases = new Set(r.log.filter((e) => delta(e) === -1).map((e) => key(e, 0, 0, 0)));
    const lowered = new Set(r.log.filter((e) => delta(e) < 0).map((e) => key(e, 0, 0, 0)));
    let pairs = 0;
    for (const e of r.log) {
      if (delta(e) !== 1 || lowered.has(key(e, 0, 1, 0))) continue;
      if (![[-1, 0], [1, 0], [0, -1], [0, 1]].some(([dx, dz]) => decreases.has(key(e, dx!, 0, dz!)))) continue;
      pairs++;
      expect(volumeOf(e.after & 0xFF), `${e.x},${e.y},${e.z} at tick ${e.tick}`).toBeLessThanOrEqual(7);
    }
    expect(pairs, 'the drain makes such moves').toBeGreaterThan(100);
  });

  test('every §3.8 fixture so far comes to rest within 20,000 ticks and conserves volume', () => {
    /** A fixture: its world, then its phases, each an edit (the test's, counted) and the voxels it schedules. */
    type Phase = { edit: (w: SimWorld) => void; seeds: Array<[number, number, number]> };
    const none = (): void => {};
    const lakeDent = (): SimWorld => {
      // A 9 × 9 × 2 lake in a stone ring on the plane, finite.
      const w = plane();
      for (let y = 1; y <= 2; y++) for (let z = -5; z <= 5; z++) for (let x = -5; x <= 5; x++) {
        if (Math.abs(x) === 5 || Math.abs(z) === 5) w.setBlock(x, y, z, STONE);
        else w.setFluid(x, y, z, WATER_SOURCE);
      }
      w.generate();
      w.classOf = (x, y, z) => (Math.abs(x) < 5 && Math.abs(z) < 5 && y >= 1 && y <= 2 ? CLASS_FINITE : CLASS_PERMANENT);
      return w;
    };
    const drainedLakeTop: Array<[number, number, number]> = [];
    for (let z = -8; z <= 8; z++) for (let x = 1; x <= 14; x++) drainedLakeTop.push([x, 2, z]);
    const fixtures: Array<[string, () => SimWorld, Phase[]]> = [
      ['the lone source', () => { const w = plane().setFluid(0, 1, 0, WATER_SOURCE); w.generate(); w.clearFlows(); return w; }, [{ edit: none, seeds: [[0, 1, 0]] }]],
      ['the spring', () => {
        const w = plane();
        for (let y = 1; y <= 3; y++) for (let z = -16; z < 16; z++) for (let x = -16; x <= 0; x++) w.setBlock(x, y, z, STONE);
        w.setFluid(0, 1, 0, WATER_SOURCE);
        w.generate();
        w.clearFlows();
        return w;
      }, [{ edit: none, seeds: [[0, 1, 0]] }]],
      ['the cut and uncut fall', () => cliffSpring(), [
        { edit: (w) => w.write(1, 8, 0, STONE << 8), seeds: [[1, 8, 0]] },
        { edit: (w) => w.write(1, 8, 0, AIR << 8), seeds: [[1, 8, 0]] },
      ]],
      ['the long stair, cut and uncut', () => longSpringStair().world, [
        { edit: (w) => w.write(13, 6, 0, STONE << 8), seeds: [[13, 6, 0]] },
        { edit: (w) => w.write(13, 6, 0, AIR << 8), seeds: [[13, 6, 0]] },
      ]],
      ['the seam', () => seamStair().world, [{ edit: (w) => w.write(15, 5, -1, AIR << 8), seeds: [[15, 5, -1]] }]],
      ['the plugged spill', () => pluggedLakeSpill().world, [{ edit: (w) => w.write(13, 6, 0, AIR << 8), seeds: [[13, 6, 0]] }]],
      ['the bucket', () => plane(), [{ edit: (w) => w.write(0, 1, 0, (AIR << 8) | FULL), seeds: [[0, 1, 0]] }]],
      ['the lake dent', lakeDent, [{ edit: (w) => w.write(0, 2, 0, AIR << 8), seeds: [[0, 2, 0]] }]],
      ['the spring into a drained lake', () => { const w = springLake(); w.classOf = lakeClass; return w; }, [
        { edit: (w) => { for (const [x, y, z] of drainedLakeTop) w.write(x, y, z, (AIR << 8) | finite(2)); }, seeds: drainedLakeTop },
      ]],
      ['the sea wall', () => seaWallCave(false), [{ edit: (w) => w.write(-3, 4, 0, AIR << 8), seeds: [[-3, 4, 0]] }]],
      ['the feeding flows', () => {
        const w = rock();
        for (let x = 0; x <= 2; x++) w.setBlock(x, 1, 0, AIR);
        w.setFluid(0, 1, 0, WATER_SOURCE);
        w.generate();
        return w;
      }, [{ edit: (w) => w.write(0, 1, 0, STONE << 8), seeds: [[1, 1, 0], [2, 1, 0]] }]],
    ];
    for (const [name, make, phases] of fixtures) {
      const w = make();
      const s = edgeDrainStepperOf(w);
      for (const [i, { edit, seeds }] of phases.entries()) {
        const before = w.finiteEighths();
        edit(w);
        const edits = w.finiteEighths() - before;
        const absorbed = s.absorbed;
        const r = runRounds(w, s, seeds, 4000);
        expect(r.atRest, `${name} (${i}): at rest within 4,000 rounds`).toBe(true);
        expect(w.finiteEighths() + (s.absorbed - absorbed), `${name} (${i}): before + edits = after + absorbed`).toBe(before + edits);
        expect(s.missing, name).toBe(0);
        expectNoBit6(r.log);
      }
    }
  });
});

/**
 * The drain map's end states (SP7c §3.4 "What it gives", §3.8; D1, Point 1 (a)): inside the opening column's 3 × 3 the
 * water on the gap's layer and above drains to the gap until what is left lies below it, but for films of at most 1/8
 * per voxel on average on the gap's layer; beyond that 3 × 3 the share's 1/8-per-block tilt stays. The worlds keep the
 * drain map's searches inside their boxes (a stone border where open ground would reach the box's edge), since a search
 * meeting a column not Published leaves its grid unbuilt (Task 18).
 */
describe('the drain map\'s reach: lakes drain down to the gap (SP7c §3.4, §3.8, D1)', () => {
  /** Σ eighths of finite water over x0 … x1, z0 … z1 at layer y. */
  const layerEighths = (w: SimWorld, x0: number, x1: number, y: number, z0: number, z1: number): number => {
    let sum = 0;
    for (let z = z0; z <= z1; z++) for (let x = x0; x <= x1; x++) sum += eighthsAt(w, x, y, z);
    return sum;
  };

  test('the lake rim broken above a valley drains the lake down to the gap inside the gap column\'s 3 × 3', () => {
    // Task 36's `lakeRim` size (`lakeRimWorld`, rulings R18): a 48 × 48 box (the gap column (1, 1)'s 3 × 3), a
    // 12 × 12 × 3 lake of proto sources (x, z 18 … 29, y 30 … 32) on stone up to y 32, its east rim at x 30; the valley
    // floor at y 25 for x 31 … 42, z 18 … 29, walled.
    const w = lakeRimWorld();
    expect(w.classOf(24, 32, 24), 'the lake').toBe(CLASS_FINITE);
    const total = w.finiteEighths();
    expect(total).toBe(3456);
    // The rim broken at the surface: (30, 32, 24) and (30, 31, 24), the gap's layers 31 and 32 (gap column (1, 1)).
    w.write(30, 32, 24, AIR << 8);
    w.write(30, 31, 24, AIR << 8);
    const s = drainStepperOf(w);
    const r = runRounds(w, s, [[30, 32, 24], [30, 31, 24]], 4000);
    expect(r.atRest, `at rest within 4,000 rounds (${r.rounds})`).toBe(true);
    expect(w.finiteEighths() + s.absorbed, 'volume is conserved').toBe(total);
    expect(s.absorbed).toBe(0);
    expect(s.missing).toBe(0);
    expectNoBit6(r.log);
    for (let y = 32; y <= 34; y++) expect(layerEighths(w, 18, 29, y, 18, 29), `no water at y ${y} in the footprint`).toBe(0);
    const residue = layerEighths(w, 18, 29, 31, 18, 29) / 144;
    expect(residue, 'drainResidue: at most 1/8 per voxel on the gap\'s layer').toBeLessThanOrEqual(1);
    for (let z = 18; z <= 29; z++) for (let x = 18; x <= 29; x++) expect(w.value(x, 30, z), `y 30 at ${x},${z}`).toBe(w.generated(x, 30, z));
    expect(layerEighths(w, 31, 42, 26, 18, 29), 'the valley got the water').toBeGreaterThan(0);
  });

  test('a lake draining through a 1-voxel gap; stone placed with `looseFluid` into the gap voxel holding 2/8 (the click saw 3/8): accepted, `prev` is the actual 2/8 value, the voxel\'s fluid cleared; the lake has no opening left, and 200 rounds later no voxel of the lake changes; `volumeDrift` counts the 2 eighths as an edit', () => {
    // Review Focus 2 (SP7c Task 29, D8): `lakeRimWorld`'s rim broken at its top layer only, (30, 32, 24), through
    // `SimWorld.edit`; the stone goes in between two rounds, mid-drain (at round 100's start), from a click that saw
    // 3/8, and the gap and its 6 neighbours are pending for the next round (§6.1). Review Focus 2 names 5/8, which this
    // gap never holds between two rounds: it holds 2/8 at every round's start from the second on while the lake drains
    // (the share hands the gap about half its feeder's lead and the gap hands half on, §3.4 step 2).
    const w = lakeRimWorld();
    const total = w.finiteEighths();
    expect(total).toBe(3456);
    const gap = { x: 30, y: 32, z: 24 };
    expect(w.edit({ ...gap, op: 'set', value: AIR << 8, expect: STONE << 8, looseFluid: true })).toBe(true);
    const inner = drainStepperOf(w);
    let round = 0;
    let editRound = -1;
    let actual = -1;
    let afterEdit = -1;
    let schedule: ((x: number, y: number, z: number) => void) | null = null;
    /** The eighths in the lake's footprint (x, z 18 … 29, y 30 … 32). */
    const lakeEighths = (): number => {
      let n = 0;
      for (let y = 30; y <= 32; y++) for (let z = 18; z <= 29; z++) for (let x = 18; x <= 29; x++) n += eighthsAt(w, x, y, z);
      return n;
    };
    let drainedBefore = -1;
    const s = {
      beginTick(start: Parameters<typeof inner.beginTick>[0]): void {
        round++;
        if (editRound < 0 && schedule !== null && round === 100) {
          actual = w.value(gap.x, gap.y, gap.z);
          const before = w.finiteEighths();
          drainedBefore = lakeEighths();
          const click = { ...gap, op: 'set', value: STONE << 8, expect: (AIR << 8) | water(5) | FLUID_FINITE, looseFluid: true } as const;
          expect(w.edit(click), 'accepted on the block state').toBe(true);
          expect(w.value(gap.x, gap.y, gap.z), 'the fluid cleared').toBe(STONE << 8);
          afterEdit = w.finiteEighths();
          expect(before - afterEdit, '`volumeDrift` counts the 2 eighths as an edit').toBe(2);
          for (const [dx, dy, dz] of [[0, 0, 0], [-1, 0, 0], [1, 0, 0], [0, -1, 0], [0, 1, 0], [0, 0, -1], [0, 0, 1]] as const) schedule(gap.x + dx, gap.y + dy, gap.z + dz);
          editRound = round;
          // The round's start view after the edit (the edit lands between two rounds).
          start = w.snapshot();
        }
        inner.beginTick(start);
      },
      step(x: number, y: number, z: number, sch: (x: number, y: number, z: number) => void): boolean {
        schedule = sch;
        return inner.step(x, y, z, sch);
      },
    } as unknown as Stepper;
    const r = runRounds(w, s, [[gap.x, gap.y, gap.z]], 4000);
    expect(editRound, 'the edit landed mid-drain').toBe(100);
    expect([volumeOf(actual & 0xFF), fluidFinite(actual & 0xFF)], '`prev`: the actual 2/8 value').toEqual([2, true]);
    expect(r.atRest, `at rest within 4,000 rounds (${r.rounds})`).toBe(true);
    // The lake (x 18 … 30, z 18 … 29, y 30 … 32, the gap included) has no opening left: no write there 200 rounds on.
    const inLake = (e: TickLogEntry): boolean => e.x >= 18 && e.x <= 30 && e.z >= 18 && e.z <= 29 && e.y >= 30 && e.y <= 32;
    const late = r.log.filter((e) => inLake(e) && e.tick > 5 * (editRound + 200));
    expect(late, 'no voxel of the lake changes 200 rounds after the edit').toEqual([]);
    expect(w.value(gap.x, gap.y, gap.z)).toBe(STONE << 8);
    expect(w.finiteEighths() + inner.absorbed, 'volume conserved after the edit').toBe(afterEdit);
    expect(afterEdit).toBe(total - 2);
    expect(drainedBefore, 'the lake was draining when the gap closed').toBeLessThan(total - 100);
    expect(lakeEighths(), 'and kept the rest').toBe(drainedBefore);
    expectNoBit6(r.log);
  });

  test('a wider lake keeps a 1/8-per-block tilt beyond the 3 × 3', () => {
    // A 96 × 96 box of 8 layers (y 0 … 7), stone up to y 5; a 64 × 4 one-layer lake of finite sources at y 5 (x 17 …
    // 80, z 20 … 23); its west rim at x 16, broken at (16, 5, 21) in column (1, 1) over a dry chamber (x 2 … 16,
    // z 14 … 30, y 1 … 4). The gap column's 3 × 3 is x, z 0 … 47.
    const w = createSimWorld({ x0: 0, y0: 0, z0: 0, w: 96, h: 8, d: 96 }, (y) => (y <= 5 ? STONE : AIR));
    for (let y = 1; y <= 4; y++) for (let z = 14; z <= 30; z++) for (let x = 2; x <= 16; x++) w.setBlock(x, y, z, AIR);
    for (let z = 20; z <= 23; z++) for (let x = 17; x <= 80; x++) w.setFluid(x, 5, z, WATER_SOURCE);
    w.generate();
    w.classOf = () => CLASS_FINITE;
    const total = w.finiteEighths();
    expect(total).toBe(2048);
    w.write(16, 5, 21, AIR << 8);
    const s = drainStepperOf(w);
    const r = runRounds(w, s, [[16, 5, 21]], 4000);
    expect(r.atRest, `at rest within 4,000 rounds (${r.rounds})`).toBe(true);
    expect(w.finiteEighths() + s.absorbed, 'volume is conserved').toBe(total);
    expect(s.missing).toBe(0);
    expectNoBit6(r.log);
    for (let z = 20; z <= 23; z++) {
      for (let x = 17; x <= 47; x++) expect(eighthsAt(w, x, 5, z), `inside the 3 × 3 at ${x},${z}`).toBeLessThanOrEqual(1);
      for (let x = 48; x <= 80; x++) {
        expect(eighthsAt(w, x, 5, z) - eighthsAt(w, x - 1, 5, z), `the tilt at ${x},${z}`).toBeLessThanOrEqual(1);
      }
    }
    // The tilt holds water beyond the bound: the lake's far end is still full.
    expect(eighthsAt(w, 80, 5, 21)).toBe(8);
  });

  test('a 10 × 10 × 3 finite lake with a 1-voxel shaft opened at its floor\'s centre into a 20-deep dry cave: at rest no water remains above the floor layer inside the shaft column\'s 3 × 3, the floor layer averages ≤ 1/8 per voxel, and the eighths in the cave plus the films equal the lake\'s volume', () => {
    // Review Focus 3 (a shaft dug through a lake's floor), verbatim.
    // A 48 × 48 box (x, z 0 … 47: the shaft column (1, 1)'s 3 × 3), stone up to y 28; a 10 × 10 × 3 lake of proto
    // sources (x, z 19 … 28, y 26 … 28) over rock; a dry 32 × 32 × 20 cave (x, z 8 … 39, y 2 … 21); the shaft
    // (24, 22 … 25, 24) dug from the lake's floor's centre into the cave.
    const w = createSimWorld({ x0: 0, y0: 0, z0: 0, w: 48, h: 32, d: 48 }, (y) => (y <= 28 ? STONE : AIR));
    for (let y = 26; y <= 28; y++) for (let z = 19; z <= 28; z++) for (let x = 19; x <= 28; x++) w.setFluid(x, y, z, WATER_SOURCE);
    for (let y = 2; y <= 21; y++) for (let z = 8; z <= 39; z++) for (let x = 8; x <= 39; x++) w.setBlock(x, y, z, AIR);
    w.generate();
    w.classOf = w.classify(uniformSample({ lakeMask: 1, surfaceWaterLevel: 28 }));
    expect(w.classOf(24, 28, 24), 'the lake').toBe(CLASS_FINITE);
    const total = w.finiteEighths();
    expect(total, '2,400 eighths in all').toBe(2400);
    for (let y = 22; y <= 25; y++) w.write(24, y, 24, AIR << 8);
    const s = drainStepperOf(w);
    const r = runRounds(w, s, [[24, 25, 24]], 4000);
    expect(r.atRest, `at rest within 4,000 rounds (${r.rounds})`).toBe(true);
    expect(s.absorbed).toBe(0);
    expect(s.missing).toBe(0);
    expectNoBit6(r.log);
    for (let y = 27; y <= 28; y++) expect(layerEighths(w, 0, 47, y, 0, 47), `no water above the floor layer at y ${y}`).toBe(0);
    const films = layerEighths(w, 19, 28, 26, 19, 28);
    expect(films / 100, 'the floor layer averages ≤ 1/8 per voxel').toBeLessThanOrEqual(1);
    let cave = 0;
    for (let y = 2; y <= 25; y++) cave += layerEighths(w, 8, 39, y, 8, 39);
    expect(cave + films, 'the eighths in the cave plus the films equal the lake\'s volume').toBe(total);
  });

  // The four-column cave (§3.8; Point 2 (b); SP7d D11): Task 9's cave in a `simWorld` (x, z −32 … 79: the tube's
  // columns 0 … 3 hold their windows' protos), solid stone (y 44 … 64): the sea (untagged proto sources, x −16 … −1,
  // y 50 … 62, z 0 … 15) and a tagged tube of proto sources at y 55, z 8, x 0 … 63; a dry chamber (y 46 … 53, z 2 … 14,
  // x within 5 of `at`) under the tube at x `at`, with `open` its floor there open too. Under rule R-A′ the tube is
  // permanent end to end: column 0's search joins the sea, columns 1-3's reach their windows' rings (and the 64-block
  // tube fits no footprint).
  const fourColumnCaveWorld = (at: number, open = false): SimWorld => {
    const w = createSimWorld({ x0: -32, y0: 44, z0: -32, w: 112, h: 21, d: 112 }, () => STONE);
    for (let y = 50; y <= 62; y++) for (let z = 0; z <= 15; z++) for (let x = -16; x <= -1; x++) w.setFluid(x, y, z, WATER_SOURCE);
    for (let x = 0; x <= 63; x++) w.setFluid(x, 55, 8, WATER_SOURCE).setCave(x, 55, 8, CAVE_KIND.cheese);
    for (let y = 46; y <= 53; y++) for (let z = 2; z <= 14; z++) for (let x = at - 5; x <= at + 5; x++) w.setBlock(x, y, z, AIR);
    if (open) w.setBlock(at, 54, 8, AIR);
    w.generate();
    return w;
  };
  /**
   * The four-column cave classified over the sea's sample, its floor broken at x `at` (an edit) and run to rest with
   * the drain map: the world, the stepper, the run, the tube's classes before the break and the finite eighths then.
   */
  const openFourColumnCaveAt = (at: number) => {
    const w = fourColumnCaveWorld(at);
    w.classOf = w.classify(uniformSample({ lakeMask: 0, surfaceWaterLevel: 62 }));
    const classes = Array.from({ length: 64 }, (_, x) => w.classOf(x, 55, 8));
    const total = w.finiteEighths();
    w.write(at, 54, 8, AIR << 8);
    const s = drainStepperOf(w);
    const r = runRounds(w, s, [[at, 54, 8]], 4000);
    return { w, s, r, classes, total };
  };

  test('the four-column cave is permanent end to end; opened at x 31 or x 63 the tube stays full and the flow ends where the generator\'s would (SP7d D11)', () => {
    for (const at of [31, 63]) {
      const { w, s, r, classes, total } = openFourColumnCaveAt(at);
      expect(classes, `opened at x ${at}: every tube voxel permanent`).toEqual(new Array<number>(64).fill(CLASS_PERMANENT));
      expect(r.atRest, `opened at x ${at}: at rest within 4,000 rounds (${r.rounds})`).toBe(true);
      // The tube and the sea hold their generated values: nothing drains them.
      for (let x = 0; x <= 63; x++) expect(w.value(x, 55, 8), `opened at x ${at}: the tube at x ${x}`).toBe(w.generated(x, 55, 8));
      for (let x = -16; x <= -1; x++) for (let y = 50; y <= 62; y++) for (let z = 0; z <= 15; z++) {
        expect(w.value(x, y, z), `opened at x ${at}: the sea at ${x},${y},${z}`).toBe(w.generated(x, y, z));
      }
      expect(expectReached(w, fourColumnCaveWorld(at, true)), `opened at x ${at}: the flow`).toBeGreaterThan(0);
      expect(s.missing).toBe(0);
      expect(w.finiteEighths() + s.absorbed, `opened at x ${at}: volume plus absorbed is conserved`).toBe(total);
    }
  });
});

/**
 * The bucket (SP7c Task 30, spec §6.4, D6; Review Focus 4): the empty bucket's take and the water bucket's 8/8 finite
 * block, through `SimWorld.edit` (the sim's rules, `editedValue`; the class check is the handler's, pinned in
 * `simEdits.test.ts`), then the stepper with the drain map, as the engine runs it.
 */
describe('the bucket: a take leaves a dent, a poured block a film or nothing (SP7c §6.4, D6)', () => {
  /** A one-layer lake of untouched proto sources at y 1 over the whole plane, classified finite (a lake). */
  const planeLake = (): SimWorld => {
    const w = plane();
    for (let z = -16; z < 16; z++) for (let x = -16; x < 16; x++) w.setFluid(x, 1, z, WATER_SOURCE);
    w.generate();
    w.classOf = () => CLASS_FINITE;
    return w;
  };
  /** The empty bucket's edit of (x, y, z) as the page builds it (`emptyBucketAt`). */
  const takeAt = (w: SimWorld, x: number, y: number, z: number) =>
    ({ x, y, z, op: 'set', value: w.value(x, y, z) & ~0xFF, expect: w.value(x, y, z), looseFluid: true, bucket: 'take' }) as const;
  /** The water bucket's edit into (x, y, z) as the page builds it (`placeAt`: 8/8 finite, 144). */
  const pourAt = (w: SimWorld, x: number, y: number, z: number) =>
    ({ x, y, z, op: 'set', value: (w.value(x, y, z) & ~0xFF) | FULL, expect: w.value(x, y, z), looseFluid: true }) as const;
  /** Asserts that neighbours on layer y of the plane differ by at most 1/8. */
  const expectLevel = (w: SimWorld, y: number): void => {
    for (let z = -16; z < 15; z++) for (let x = -16; x < 15; x++) {
      const n = eighthsAt(w, x, y, z);
      expect(Math.abs(n - eighthsAt(w, x + 1, y, z)), `${x},${y},${z} east`).toBeLessThanOrEqual(1);
      expect(Math.abs(n - eighthsAt(w, x, y, z + 1)), `${x},${y},${z} south`).toBeLessThanOrEqual(1);
    }
  };

  test('the empty bucket on a full lake voxel: at rest the lake\'s finite volume is 8 eighths less, the centre voxel holds 5/8 to 7/8, neighbours differ by ≤ 1/8', () => {
    const w = planeLake();
    const total = w.finiteEighths();
    expect(total).toBe(32 * 32 * 8);
    expect(w.edit(takeAt(w, 0, 1, 0))).toBe(true);
    expect(w.value(0, 1, 0), 'the take: air, no fluid').toBe(AIR << 8);
    expect(w.finiteEighths()).toBe(total - 8);
    const s = drainStepperOf(w);
    const r = runConserved(w, [[0, 1, 0]], 400, s);
    expect(r.atRest, `at rest within 400 rounds (${r.rounds})`).toBe(true);
    expect([w.finiteEighths(), s.absorbed, s.missing]).toEqual([total - 8, 0, 0]);
    const centre = eighthsAt(w, 0, 1, 0);
    expect(centre, 'a shallow dent').toBeGreaterThanOrEqual(5);
    expect(centre).toBeLessThanOrEqual(7);
    expectLevel(w, 1);
    for (const [x, y, z] of band(w)) if (y !== 1) expect(fluidAt(w, x, y, z), `${x},${y},${z}`).toBe(NO_FLUID);
  });

  test('the empty bucket on a 3/8 film voxel removes 3 eighths', () => {
    // A 5 × 5 room in rock (x, z −2 … 2, y 1) under a film of 3/8 finite everywhere: level, at rest.
    const w = rock();
    for (let z = -2; z <= 2; z++) for (let x = -2; x <= 2; x++) w.setBlock(x, 1, z, AIR);
    w.generate();
    for (let z = -2; z <= 2; z++) for (let x = -2; x <= 2; x++) w.write(x, 1, z, (AIR << 8) | finite(3));
    expect(w.finiteEighths()).toBe(75);
    expect(w.edit(takeAt(w, 1, 1, 0))).toBe(true);
    expect(w.value(1, 1, 0)).toBe(AIR << 8);
    expect(w.finiteEighths(), 'removes 3 eighths').toBe(72);
    const s = drainStepperOf(w);
    const r = runConserved(w, [[1, 1, 0]], 200, s);
    expect(r.atRest).toBe(true);
    expect([w.finiteEighths(), s.absorbed]).toEqual([72, 0]);
  });

  test('8/8 finite placed in the air voxel above a full lake: at rest the finite volume is +8 eighths, all on the layer above the lake within 3 blocks of the drop, neighbours differing by ≤ 1/8, no lake voxel changed; the same above untouched sea: the voxel is air after one water step and the absorbed counter is 8', () => {
    // Review Focus 4 (D4).
    const w = planeLake();
    const total = w.finiteEighths();
    expect(w.edit(pourAt(w, 0, 2, 0))).toBe(true);
    expect(w.value(0, 2, 0), 'the bucket: 8/8 finite').toBe((AIR << 8) | 144);
    expect(w.finiteEighths()).toBe(total + 8);
    const s = drainStepperOf(w);
    const r = runConserved(w, [[0, 2, 0]], 400, s);
    expect(r.atRest, `at rest within 400 rounds (${r.rounds})`).toBe(true);
    expect([w.finiteEighths(), s.absorbed]).toEqual([total + 8, 0]);
    let film = 0;
    for (const [x, y, z] of band(w)) {
      if (y === 1) {
        expect(w.value(x, y, z), `the lake at ${x},${z}`).toBe(w.generated(x, y, z));
        continue;
      }
      const n = eighthsAt(w, x, y, z);
      if (n === 0) continue;
      expect(y, `${x},${y},${z}: on the layer above the lake`).toBe(2);
      expect(Math.max(Math.abs(x), Math.abs(z)), `${x},${z}: within 3 blocks of the drop`).toBeLessThanOrEqual(3);
      film += n;
    }
    expect(film).toBe(8);
    expectLevel(w, 2);
    // Above untouched sea (permanent, the default class): absorbed at its first step.
    const sea = plane();
    for (let z = -16; z < 16; z++) for (let x = -16; x < 16; x++) sea.setFluid(x, 1, z, WATER_SOURCE);
    sea.generate();
    expect(sea.edit(pourAt(sea, 0, 2, 0))).toBe(true);
    const t = drainStepperOf(sea);
    const one = runRounds(sea, t, [[0, 2, 0]], 1);
    expect(sea.value(0, 2, 0), 'air after one water step').toBe(AIR << 8);
    expect(one.log.filter((e) => e.y === 1), 'the sea unchanged').toEqual([]);
    expect(t.absorbed).toBe(8);
  });
});

/**
 * SP7d's fixtures (spec §10.2, D1, D2, D11), run on the tick engine (`runScenario`): `bigLakeRim`, a lake over 1,000
 * voxels the classifier makes permanent, its rim broken and re-plugged; `fourColumnCave`, the tube permanent end to
 * end; `lakeRimWide` as player water (bit 7), so the tilt beyond the gap column's 3 × 3 is still tested.
 */
describe('SP7d fixtures (spec §10.2)', () => {
  test('bigLakeRim: a lake over 1,000 voxels is permanent; its rim broken lets out a flow that ends where the generator\'s would and the lake stays full', () => {
    const s = bigLakeRim();
    expect(s.world.classOf(24, 30, 24)).toBe(CLASS_PERMANENT);
    const r = runScenario({ ...s, edits: [s.edits[0]!] }, 20_000);
    expect(r.atRest).toBe(true);
    expect(r.missing).toBe(0);
    const open = bigLakeRim().world.setBlock(32, 32, 24, AIR);
    open.generate();
    expect(expectReached(s.world, open), 'the flow').toBeGreaterThan(0);
    for (let y = 28; y <= 32; y++) for (let z = 17; z <= 31; z++) for (let x = 17; x <= 31; x++) expect(s.world.value(x, y, z), `${x},${y},${z}`).toBe(s.world.generated(x, y, z));
  });
  test('bigLakeRim: re-plugged, the flow pulls back: every voxel equals its generated value with no entry', () => {
    const s = bigLakeRim();
    expect(runScenario(s, 20_000).atRest).toBe(true);
    expectGenerated(s.world);
  });
  test('fourColumnCave: permanent end to end; the break at (63, 54, 8) lets out a flow that ends where the generator\'s would and the tube stays full', () => {
    const s = fourColumnCave();
    for (let x = 0; x <= 63; x++) expect(s.world.classOf(x, 55, 8), `x ${x}`).toBe(CLASS_PERMANENT);
    expect(runScenario(s, 20_000).atRest).toBe(true);
    const open = fourColumnCave().world.setBlock(63, 54, 8, AIR);
    open.generate();
    expect(expectReached(s.world, open), 'the flow').toBeGreaterThan(0);
    for (let x = 0; x <= 63; x++) expect(s.world.value(x, 55, 8), `x ${x}`).toBe(s.world.generated(x, 55, 8));
  });
  test('lakeRimWide (player water): the lake drains inside the gap column\'s 3 × 3 and keeps the 1/8-per-block tilt beyond it', () => {
    const s = lakeRimWide();
    expect(fluidFinite(s.world.value(24, 32, 24) & 0xFF)).toBe(true);
    expect(runScenario(s, 20_000).atRest).toBe(true);
    for (let z = 18; z <= 29; z++) {
      for (let x = 18; x <= 47; x++) expect(eighthsAt(s.world, x, 32, z), `inside at ${x},${z}`).toBeLessThanOrEqual(1);
      for (let x = 48; x <= 77; x++) expect(eighthsAt(s.world, x, 32, z) - eighthsAt(s.world, x - 1, 32, z), `the tilt at ${x},${z}`).toBeLessThanOrEqual(1);
    }
    expect(eighthsAt(s.world, 77, 32, 24), 'the far end still full').toBe(8);
  });
});

describe('moving water takes torches and plants out (SP7e spec §6.5, SP8a spec §4.6)', () => {
  test('withFluid: a displaced state gives way to a fluid, any other keeps it', () => {
    const W = packFluid(FLUID_WATER, 3);
    expect(withFluid(TORCH << 8, W)).toBe((AIR << 8) | W);
    expect(withFluid(WALL_TORCH << 8, W)).toBe((AIR << 8) | W);
    expect(withFluid(FERN << 8, W)).toBe((AIR << 8) | W);
    expect(withFluid(TORCH << 8, 0)).toBe(TORCH << 8);
    expect(withFluid((LADDER << 8) | W, 0)).toBe(LADDER << 8);
    expect(withFluid(LADDER << 8, W)).toBe((LADDER << 8) | W);
    expect(withFluid(AIR << 8, W)).toBe((AIR << 8) | W);
  });

  /** A world with `state` in the water's way at `at`, run for its rounds (small water with its volume conserved). */
  interface Way { readonly name: string; run(state: number): { w: SimWorld; at: readonly [number, number, number] } }
  const WAYS: readonly Way[] = [
    {
      name: 'a fall',
      run(state) {
        // A 1 × 1 shaft in rock: 5/8 over the state.
        const w = rock();
        w.setBlock(0, 1, 0, AIR).setBlock(0, 2, 0, AIR);
        w.write(0, 1, 0, state << 8);
        w.write(0, 2, 0, (AIR << 8) | finite(5));
        expect(runConserved(w, [[0, 2, 0]], 20).atRest).toBe(true);
        return { w, at: [0, 1, 0] };
      },
    },
    {
      name: 'a share',
      run(state) {
        const w = plane();
        w.write(0, 1, 0, (AIR << 8) | FULL);
        w.write(1, 1, 0, state << 8);
        expect(runConserved(w, [[0, 1, 0]], 200).atRest).toBe(true);
        return { w, at: [1, 1, 0] };
      },
    },
    {
      name: 'a drain move',
      run(state) {
        // Films of 1/8 to 3 blocks from the edge of a hole, the state on the edge: 1/8 never shares, so only the drain map
        // moves it. The map crosses water alone, so the dry voxel it enters is the opening; one round, before it falls.
        const w = plane();
        w.setBlock(0, 0, 0, AIR);
        w.generate();
        w.write(0, 1, 0, state << 8);
        for (let x = 1; x <= 3; x++) w.write(x, 1, 0, (AIR << 8) | finite(1));
        runConserved(w, [[1, 1, 0], [2, 1, 0], [3, 1, 0]], 1, drainStepperOf(w));
        return { w, at: [0, 1, 0] };
      },
    },
    {
      name: 'a permanent flow',
      run(state) {
        const w = plane().setFluid(0, 1, 0, WATER_SOURCE);
        w.generate();
        w.clearFlows();
        w.write(2, 1, 0, state << 8);
        expect(runRounds(w, stepperOf(w), [[0, 1, 0]], 50).atRest).toBe(true);
        return { w, at: [2, 1, 0] };
      },
    },
    {
      name: 'drying (SP7e spec §7)',
      run(state) {
        // A closed cell of rock holding the state in 2/8, as an older world may: the eighth drying takes writes the other.
        const w = rock();
        w.setBlock(0, 1, 0, AIR);
        w.generate();
        w.write(0, 1, 0, (state << 8) | finite(2));
        const sim = createFluidSim({
          world: engineWorld(w), classOf: w.classOf, lacked: () => NaN, decorated: () => true, drain: createDrainMaps(),
          strict: true, drying: { restTicks: 5, stepTicks: 1000 },
        });
        sim.schedule(0, 1, 0, 5);
        for (let t = 0; t < 20; t++) sim.tick();
        expect([sim.evaporated, volumeOf(fluidAt(w, 0, 1, 0))]).toEqual([1, 1]);
        return { w, at: [0, 1, 0] };
      },
    },
  ];

  describe.each(WAYS)('$name', ({ run }) => {
    test.each([
      ['torch', TORCH], ['wall_torch', WALL_TORCH],
      ['short_grass', SHORT_GRASS], ['fern', FERN], ['dandelion', DANDELION], ['poppy', POPPY],
    ])('takes a %s out: its voxel is air with water', (_, state) => {
      const { w, at } = run(state);
      expect(isWater(fluidAt(w, ...at)), 'the water came').toBe(true);
      expect(w.value(...at) >> 8).toBe(AIR);
    });

    test.each([['a ladder', LADDER], ['oak leaves', OAK_LEAVES]])('leaves %s standing, waterlogged', (_, state) => {
      const { w, at } = run(state);
      expect(isWater(fluidAt(w, ...at)), 'the water came').toBe(true);
      expect(w.value(...at) >> 8).toBe(state);
    });
  });

  test('every fluid the sim writes goes through withFluid (SP7e spec §6.5)', () => {
    /** A line of code that puts a fluid byte into a value: `s << 8 | b` or `v & ~0xFF | b`, with or without parentheses. */
    const byHand = (line: string): boolean => /<< 8\)?\s*\|(?!\|)|& ~(?:0xFF|255)\)?\s*\|(?!\|)/i.test(line);
    for (const form of ['(s << 8) | b', 's << 8 | b', '(v & ~0xFF) | b', 'v & ~0xff | b', '(v & ~255) | b']) expect(byHand(form), form).toBe(true);
    for (const form of ['s << 8', 'v & ~0xFF', '(v & 0xFF) | b', 'v >>> 8 | b']) expect(byHand(form), form).toBe(false);
    const bad: string[] = [];
    // These three read values or apply an edit's own; every other file of src/sim writes only through the helper.
    const READERS = new Set(['edits.ts', 'permanence.ts', 'simAccess.ts']);
    for (const f of readdirSync('src/sim')) {
      if (READERS.has(f)) continue;
      readFileSync(`src/sim/${f}`, 'utf8').split('\n').forEach((line, i) => {
        const code = line.replace(/\/\*.*?(\*\/|$)/g, '').replace(/\/\/.*$/, '');
        if (/^\s*\*/.test(code) || !byHand(code)) return;
        if (/& 15\)/.test(code)) return; // a voxel's index, not a value
        bad.push(`${f}:${i + 1}`);
      });
    }
    expect(bad, 'a value put together by hand: use withFluid').toEqual([]);
  });
});
