import { describe, expect, test } from 'vitest';
import { springOutlet } from '../../src/gen/fluids/reveal';
import { NO_ENTRY } from '../../src/sim/diffStore';
import { createStepper, voxelClass, type ClassOf } from '../../src/sim/fluidSim';
import { CLASS_FINITE, CLASS_MISSING, CLASS_PERMANENT } from '../../src/sim/permanence';
import { createPermanentFlow } from '../../src/sim/permanentFlow';
import { FLUID_FINITE, FLUID_WATER, fluidFinite, fluidType, NO_FLUID, packFluid, volumeOf, WATER_SOURCE } from '../../src/world/blocks/fluid';
import { AIR, FLUID_MODE, STONE } from '../../src/world/blocks/index';
import { FLUID_MODE_HOLD } from '../../src/world/blocks/kinds';
import { staircaseWorld, type ProtoWorld } from '../harness/protoWorld';
import { createSimWorld, runRounds, uniformSample, type SimWorld, type TickLogEntry } from '../harness/simWorld';

const water = (level: number, falling = false, unsettled = false): number => packFluid(FLUID_WATER, level, falling, unsettled);
const FALLING = water(0, true);
const fluidAt = (w: SimWorld, x: number, y: number, z: number): number => w.value(x, y, z) & 0xFF;
const isWater = (byte: number): boolean => fluidType(byte) === FLUID_WATER;

/** A stone plane (y ≤ 0) under air, 32 × 24 × 32 centred on the origin (`planeWorld`'s window). */
const plane = (): SimWorld => createSimWorld({ x0: -16, y0: -4, z0: -16, w: 32, h: 24, d: 32 }, (y) => (y <= 0 ? STONE : AIR));
/** Solid stone, the same window: the test carves its passages. */
const rock = (): SimWorld => createSimWorld({ x0: -16, y0: -4, z0: -16, w: 32, h: 24, d: 32 }, () => STONE);

/** A `SimWorld` over a `ProtoWorld` window (its blocks, proto fluid and cave bytes copied), not yet generated. */
function simOf(p: ProtoWorld, fill: (y: number) => number): SimWorld {
  const w = createSimWorld({ x0: p.x0, y0: p.yLo, z0: p.z0, w: p.W, h: p.H, d: p.W }, fill);
  w.proto.blocks.set(p.blocks);
  w.proto.fluids.set(p.fluids);
  w.proto.caves.set(p.caves);
  return w;
}

/** A stepper over `w` with its class function as it is now. */
const stepperOf = (w: SimWorld) => createStepper(w, w.classOf, createPermanentFlow());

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
    // Round k dries the k-th voxel of the fall under the block; the fall above it never changes.
    const inFall = (e: TickLogEntry): boolean => e.x === 1 && e.z === 0;
    for (let k = 1; k <= 7; k++) {
      expect(atRound(r.log, k).filter(inFall), `round ${k}`).toEqual([{ tick: 5 * k, x: 1, y: 8 - k, z: 0, before: (AIR << 8) | FALLING, after: AIR << 8 }]);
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

  test('a hole dug beside a lone source\'s flow: the flow beyond it recedes to the settle\'s fixed point', () => {
    // The floor dug at (3, 0, 0): within the search the flow now runs only toward the hole, so the diamond's other
    // voxels lose their pairs, though no voxel beside most of them changes; the hole's neighbour (3, 1, 0) keeps its
    // value and schedules its stale neighbours (§3.3 step 4), and their recede schedules the rest.
    const w = plane().setFluid(0, 1, 0, WATER_SOURCE);
    w.generate();
    w.write(3, 0, 0, AIR << 8);
    const r = runRounds(w, stepperOf(w), [[3, 0, 0]], 100);
    expect(r.atRest).toBe(true);
    const ref = plane().setFluid(0, 1, 0, WATER_SOURCE).setBlock(3, 0, 0, AIR);
    ref.generate();
    expectSettled(w, ref);
    let wet = 0;
    for (const [x, y, z] of band(w)) if (isWater(fluidAt(w, x, y, z))) wet++;
    expect(wet, 'the source, its flows to the hole and the fall into it').toBe(5);
    // Filled back: the diamond returns, byte-equal to its generated bytes.
    w.write(3, 0, 0, STONE << 8);
    expect(runRounds(w, stepperOf(w), [[3, 0, 0]], 100).atRest).toBe(true);
    expect(expectGenerated(w)).toBe(113);
  });

  test('a woken capped spring front changes nothing', () => {
    // `staircaseWorld` with (0, 13, 0) STONE, so its source is a spring; its front at (12, 6, 0) is at the cap 12.
    const p = staircaseWorld(WATER_SOURCE);
    p.setBlock(0, 13, 0, STONE);
    const w = simOf(p, () => STONE);
    expect(springOutlet(w.proto, 0, 12, 0)).toBeGreaterThanOrEqual(0);
    w.generate();
    expect(fluidAt(w, 12, 6, 0), 'the capped front').toBe(water(0, true, true));
    expect(fluidAt(w, 13, 6, 0)).toBe(NO_FLUID);
    const r = runRounds(w, stepperOf(w), [[12, 6, 0]], 20);
    expect(r.log).toEqual([]);
    expect(r.atRest).toBe(true);
  });

  test('two flows feeding each other with their source cut both recede at their next round', () => {
    // A corridor x 0 … 2 at y 1, z 0 in rock: the source at x 0, its flows at x 1 and 2.
    const w = rock();
    for (let x = 0; x <= 2; x++) w.setBlock(x, 1, 0, AIR);
    w.setFluid(0, 1, 0, WATER_SOURCE);
    w.generate();
    expect(fluidAt(w, 1, 1, 0)).toBe(water(1));
    expect(fluidAt(w, 2, 1, 0)).toBe(water(2));
    w.write(0, 1, 0, STONE << 8);
    const r = runRounds(w, stepperOf(w), [[1, 1, 0], [2, 1, 0]], 10);
    expect(r.log).toEqual([
      { tick: 5, x: 1, y: 1, z: 0, before: (AIR << 8) | water(1), after: AIR << 8 },
      { tick: 5, x: 2, y: 1, z: 0, before: (AIR << 8) | water(2), after: AIR << 8 },
    ]);
    expect(r.lastChange).toBe(1);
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

  test('a spring flow continuing past an untouched lake spill voxel: touched, the flow does not recede (Spec correction 9)', () => {
    // A staircase corridor at z 0 in rock (row y = 12 − ⌊x/2⌋, air up to y 13) inside C's 5 × 5 for columns 0 and 1:
    // the lake's source at (0, 12, 0), open above, reaches (12, 6, 0) at the cap (X, finite); a spring at (12, 6, 1)
    // flows into X, so X's spring pair carries the flow on to (13, 6, 0) (Y) and down the stairs, where only the
    // spring reaches (permanent).
    const w = createSimWorld({ x0: -32, y0: -4, z0: -32, w: 96, h: 24, d: 96 }, () => STONE);
    for (let x = 0; x < 28; x++) for (let y = 12 - (x >> 1); y <= 13; y++) w.setBlock(x, y, 0, AIR);
    w.setFluid(0, 12, 0, WATER_SOURCE).setFluid(12, 6, 1, WATER_SOURCE);
    expect(springOutlet(w.proto, 12, 6, 1)).toBeGreaterThanOrEqual(0);
    w.generate();
    expect(fluidAt(w, 12, 6, 0), 'X: the lake\'s capped fall').toBe(water(0, true, true));
    expect(fluidAt(w, 13, 6, 0), 'Y: the spring alone').toBe(water(2));
    w.classOf = w.classify(uniformSample({ lakeMask: 1, surfaceWaterLevel: 120 }));
    expect(w.classOf(0, 12, 0), 'the lake').toBe(CLASS_FINITE);
    expect(w.classOf(12, 6, 1), 'the spring').toBe(CLASS_PERMANENT);
    expect(w.classOf(12, 6, 0), 'X').toBe(CLASS_FINITE);
    expect(w.classOf(13, 6, 0), 'Y').toBe(CLASS_PERMANENT);
    const seeds: Array<[number, number, number]> = [];
    let permanentPastX = 0;
    for (const [x, y, z] of band(w)) {
      if (!isWater(fluidAt(w, x, y, z))) continue;
      seeds.push([x, y, z]);
      if (x >= 13 && w.classOf(x, y, z) === CLASS_PERMANENT) permanentPastX++;
    }
    expect(permanentPastX, 'the spring\'s flow past X').toBeGreaterThan(5);
    // 20 rounds, every water voxel touched: X (falling 8/8 on rock, nothing to move) is never written, so the
    // derivation keeps passing through it and no permanent voxel changes. The lake's finite spill down the stairs may
    // share on (§3.4, from Task 14), which is not this test's: the log is not asserted.
    const s = stepperOf(w);
    const r = runRounds(w, s, seeds, 20);
    expect(r.rounds).toBe(20);
    expect(w.value(12, 6, 0), 'X untouched').toBe(w.generated(12, 6, 0));
    let permanent = 0;
    for (const [x, y, z] of seeds) {
      if (w.classOf(x, y, z) !== CLASS_PERMANENT) continue;
      permanent++;
      expect(w.value(x, y, z), `${x},${y},${z}`).toBe(w.generated(x, y, z));
    }
    expect(permanent).toBeGreaterThan(permanentPastX);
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
    // The same voxel under `classOf` permanent: permanent, a standing source, re-derived to itself.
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

/** `runRounds` asserting that the finite eighths are conserved and no write sets bit 6 on finite water. */
function runConserved(w: SimWorld, seeds: Array<[number, number, number]>, maxRounds: number): ReturnType<typeof runRounds> {
  const before = w.finiteEighths();
  const r = runRounds(w, stepperOf(w), seeds, maxRounds);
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

  test('a share goes only toward the nearest room below; with no candidate side toward it, nothing is shared', () => {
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
    // The hole reached only through permanent water (no candidate): the intersection is empty, nothing is shared.
    const v = plane();
    v.write(3, 0, 0, AIR << 8);
    v.write(2, 1, 0, (AIR << 8) | water(1));
    v.write(1, 1, 0, (AIR << 8) | finite(6));
    const before = v.finiteEighths();
    const t = stepperOf(v);
    t.beginTick(v.snapshot());
    t.step(1, 1, 0, () => {});
    expect(fluidAt(v, 1, 1, 0)).toBe(finite(6));
    for (const [x, z] of [[0, 0], [1, -1], [1, 1]]) expect(fluidAt(v, x!, 1, z!), `${x},${z}`).toBe(NO_FLUID);
    expect(v.finiteEighths()).toBe(before);
  });
});
