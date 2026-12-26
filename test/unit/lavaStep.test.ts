/**
 * Lava in the sim (SP7e spec §9.2-§9.4, §10; `src/sim/lavaStep.ts`). Endless lava flows, falls and recedes by the local rule
 * with lava's numbers, on lava's steps alone, to the state the generator makes; what it does with small lava, with water,
 * with a class that is missing and with a refused commit. Small lava falls, shares by eighths and rests: `planLava` by
 * itself, over random boxes too, and the spec's worked examples on the engine. Lava beside water turns to rock, lava over
 * water turns the water to stone, and water comes first into a dry voxel that both would enter.
 */
import { describe, expect, test } from 'vitest';
import { colKey } from '../../src/core/coords';
import { createDrainMaps } from '../../src/sim/drainMap';
import { NO_ENTRY } from '../../src/sim/diffStore';
import { createFluidSim, createStepper, isLavaTick, type FluidSim, type FluidSimOptions, type StepWorld } from '../../src/sim/fluidSim';
import { hardensTo, planLava } from '../../src/sim/lavaStep';
import { CLASS_FINITE, CLASS_MISSING, CLASS_PERMANENT } from '../../src/sim/permanence';
import { FLUID_LAVA, FLUID_WATER, fluidType, LAVA_SOURCE, NO_FLUID, packFluid, volumeOf, WATER_SOURCE } from '../../src/world/blocks/fluid';
import { AIR, COBBLESTONE, LADDER, OBSIDIAN, STONE, TORCH } from '../../src/world/blocks/index';
import {
  band, bucketOnPool, bucketPair, contactGroup, contactsLeft, endlessPlane, gapBetween, lavaBesideStream, lavaBreakAndPlug, lavaByte,
  lavaHill, lavaIntoSea, rest, smallLavaOnPlain, smallLavaOnStep, smallPoolOverShaft, smallRowOpened, streamIntoLake, voxels,
} from '../harness/lavaScenarios';
import {
  applyScenarioEdit, bandOf, createScenarioSim, engineWorld, finiteEighths, runScenario, type ScenarioRun, type SimScenario,
} from '../harness/simScenarios';
import { createSimWorld, type SimWorld, type TickLogEntry } from '../harness/simWorld';

const DRY = AIR << 8;
const byteAt = (w: SimWorld, x: number, y: number, z: number): number => w.value(x, y, z) & 0xFF;

/** Every voxel of `w`'s band holds its generated value. */
function expectGenerated(w: SimWorld): void {
  for (const [x, y, z] of band(w)) expect(w.value(x, y, z), `${x},${y},${z}`).toBe(w.generated(x, y, z));
}

/** `engineWorld(w)` staging a step's writes until `endTick`; of the commits that have any, one is refused after the first `pass`, and its writes dropped. */
function refusingWorld(w: SimWorld, pass = 0): { world: StepWorld; refused(): number } {
  const base = engineWorld(w);
  const staged = new Map<string, readonly [number, number, number, number]>();
  let refused = 0;
  let commits = 0;
  const world: StepWorld = {
    ...base,
    value: (x, y, z) => staged.get(`${x},${y},${z}`)?.[3] ?? base.value(x, y, z),
    write: (x, y, z, value) => { staged.set(`${x},${y},${z}`, [x, y, z, value]); },
    endTick: () => {
      const refuse = staged.size > 0 && commits++ === pass;
      if (refuse) refused++;
      else for (const [x, y, z, value] of staged.values()) base.write(x, y, z, value);
      staged.clear();
      return !refuse;
    },
  };
  return { world, refused: () => refused };
}

/** A trench one block wide along x (z 0, y 1) in stone, open from x −15 to 14. */
function trench(): SimWorld {
  const w = createSimWorld({ x0: -16, y0: -4, z0: -16, w: 32, h: 24, d: 32 }, (y) => (y <= 1 ? STONE : AIR));
  for (let x = -15; x <= 14; x++) w.setBlock(x, 1, 0, AIR);
  return w;
}

const seeded = (world: SimWorld, seeds: SimScenario['seeds']): SimScenario => ({ name: 'trench', world, edits: [], seeds, meta: { box: bandOf(world) } });

describe('endless lava flows (SP7e spec §9.3)', () => {
  test('a block broken in an endless pool\'s bank: 6/8 in the hole at 1.5 s, two blocks down 3 s later, 3 blocks out 4.5 s after that; plugged, dry with no entry left (S §9.3)', () => {
    const s = lavaBreakAndPlug();
    const w = s.world;
    const log: TickLogEntry[] = [];
    const sim = createScenarioSim(s, (tick, x, y, z, before, after) => { log.push({ tick, x, y, z, before, after }); });
    const at = (x: number, y: number, z: number): number | undefined => log.find((e) => e.x === x && e.y === y && e.z === z)?.tick;
    applyScenarioEdit(w, sim, s.edits[0]![0]!);
    rest(sim);
    expect([at(0, 3, 0), at(0, 2, 0), at(0, 1, 0), at(1, 1, 0), at(2, 1, 0), at(3, 1, 0)]).toEqual([30, 60, 90, 120, 150, 180]);
    const byte = (x: number, y: number, z: number): number => w.value(x, y, z) & 0xFF;
    expect([byte(0, 3, 0), byte(0, 2, 0), byte(0, 1, 0), byte(1, 1, 0), byte(2, 1, 0), byte(3, 1, 0), byte(4, 1, 0)])
      .toEqual([lavaByte(2), lavaByte(0, true), lavaByte(0, true), lavaByte(2), lavaByte(4), lavaByte(6), NO_FLUID]);
    // Its steady state is the one the generator would have made with the hole open.
    const ref = lavaHill();
    ref.setBlock(0, 3, 0, AIR);
    ref.generate();
    for (const [x, y, z] of band(w)) expect(w.value(x, y, z), `${x},${y},${z}`).toBe(ref.generated(x, y, z));
    // Plugged: one level each lava step, and nothing is left.
    const plugged = sim.simTick;
    applyScenarioEdit(w, sim, s.edits[1]![0]!);
    rest(sim);
    expect(log.at(-1)!.tick - plugged).toBeLessThanOrEqual(240);
    for (const [x, y, z] of band(w)) expect(w.entry(x, y, z), `${x},${y},${z}`).toBe(NO_ENTRY);
    expect(sim.absorbedLava).toBe(0);
  });

  test('a lone endless source on a plane: 25 voxels, levels 0, 2, 4, 6, each as generated, all written on lava\'s ticks', () => {
    const s = endlessPlane();
    const r = runScenario(s, 2000);
    expect(r.atRest).toBe(true);
    expectGenerated(s.world);
    const levels = new Map<number, number>();
    for (const [x, y, z] of band(s.world)) {
      const b = byteAt(s.world, x, y, z);
      if (fluidType(b) === FLUID_LAVA) levels.set(b, (levels.get(b) ?? 0) + 1);
    }
    expect([...levels].sort((a, b) => a[0] - b[0])).toEqual([[lavaByte(0), 1], [lavaByte(2), 4], [lavaByte(4), 8], [lavaByte(6), 12]]);
    expect(r.log).toHaveLength(24);
    expect(r.log.every((e) => isLavaTick(e.tick))).toBe(true);
  });

  test('endless lava replaces small lava when it brings at least as much, counted as absorbed', () => {
    const s = endlessPlane();
    s.world.write(1, 1, 0, DRY | lavaByte(4, false, true));
    const sim = createScenarioSim(s);
    sim.edited(0, 1, 0, DRY);
    rest(sim);
    expectGenerated(s.world);
    expect(sim.absorbedLava).toBe(4);
  });

  test('two lava sources make no third', () => {
    const { world, ...s } = endlessPlane();
    world.setFluid(0, 1, 0, NO_FLUID).setFluid(-1, 1, 0, LAVA_SOURCE).setFluid(1, 1, 0, LAVA_SOURCE);
    world.generate();
    world.clearFlows();
    const r = runScenario({ ...s, world, seeds: [[-1, 1, 0], [1, 1, 0]] }, 2000);
    expect(r.atRest).toBe(true);
    expect(byteAt(world, 0, 1, 0)).toBe(lavaByte(2));
    expectGenerated(world);
  });
});

describe('lava beside water, and its clock (SP7e spec §9.2)', () => {
  test('water is a wall to lava, and lava to water', () => {
    const world = trench().setFluid(-3, 1, 0, LAVA_SOURCE).setFluid(3, 1, 0, WATER_SOURCE).setBlock(0, 1, 0, STONE);
    world.generate();
    const r = runScenario(seeded(world, [[-3, 1, 0], [3, 1, 0]]), 2000);
    expect(r.atRest).toBe(true);
    expect(r.log).toEqual([]);
  });

  test('a dry voxel that both reach takes the water, at water\'s step', () => {
    const world = trench().setFluid(-1, 1, 0, LAVA_SOURCE).setFluid(1, 1, 0, WATER_SOURCE).setBlock(0, 1, 0, STONE);
    world.generate();
    world.write(0, 1, 0, DRY);
    const r = runScenario(seeded(world, [[0, 1, 0]]), 2000);
    const first = r.log.find((e) => e.x === 0 && e.y === 1 && e.z === 0)!;
    expect([first.tick, fluidType(first.after & 0xFF)]).toEqual([5, FLUID_WATER]);
  });

  test('a lava voxel woken on a water step waits for lava\'s step', () => {
    const s = endlessPlane();
    const log: TickLogEntry[] = [];
    const sim = createScenarioSim(s, (tick, x, y, z, before, after) => { log.push({ tick, x, y, z, before, after }); });
    sim.edited(0, 1, 0, DRY);
    rest(sim, 200);
    while (sim.simTick < 200) sim.tick();
    log.length = 0;
    sim.schedule(1, 1, 0);
    for (let t = 0; t < 5; t++) sim.tick();
    expect([sim.pendingCount(), sim.nextDue()]).toEqual([1, 210]);
    for (let t = 0; t < 5; t++) sim.tick();
    expect([sim.simTick, sim.pendingCount()]).toEqual([210, 0]);
    expect(log).toEqual([]);
  });
});

describe('what an evaluation that changes nothing wakes', () => {
  test('a voxel evaluated in the step that wrote its giver, too early to see it, is found by the giver', () => {
    const w = trench().setFluid(0, 1, 0, LAVA_SOURCE);
    w.generate();
    w.clearFlows();
    const log: TickLogEntry[] = [];
    const sim = createScenarioSim(seeded(w, []), (tick, x, y, z, before, after) => { log.push({ tick, x, y, z, before, after }); });
    sim.edited(0, 1, 0, DRY);
    // (1, 1, 0) is written at tick 30, just before this one, which reads the step's start.
    sim.schedule(2, 1, 0, 30);
    rest(sim);
    // Its giver, looked at again at tick 60, wakes it for the step after.
    expect(log.filter((e) => e.x > 0).map((e) => [e.x, e.tick])).toEqual([[1, 30], [2, 90], [3, 120]]);
    expectGenerated(w);
  });

  test('lava whose neighbour changed earlier in its step is looked at again at the next water step', () => {
    // Two voxels of lava that nothing generated: the first has no feeder and dries, the second is fed by it at the start.
    const w = trench();
    w.write(0, 1, 0, DRY | LAVA_SOURCE);
    w.write(1, 1, 0, DRY | lavaByte(2));
    const seen: number[] = [];
    const sim = createFluidSim({
      world: engineWorld(w), classOf: w.classOf, lacked: () => NaN, decorated: () => true, drain: createDrainMaps(), strict: true, drying: null,
      onEvaluate: (tick, x) => { if (x === 1) seen.push(tick); },
    });
    sim.schedule(0, 1, 0, 30);
    sim.schedule(1, 1, 0, 30);
    rest(sim);
    expect(seen.slice(0, 3)).toEqual([30, 35, 60]);
    expect([byteAt(w, 0, 1, 0), byteAt(w, 1, 1, 0)]).toEqual([NO_FLUID, NO_FLUID]);
  });

  test('a flow that small lava alone still gives its level keeps its byte and feeds nothing far below (the joint)', () => {
    // A small source S and an endless one P feed (0, 1, 0), which runs to x 1 and falls three blocks there.
    const w = trench().setBlock(2, 1, 0, STONE).setBlock(-2, 1, 0, STONE);
    for (let y = 0; y >= -2; y--) w.setBlock(1, y, 0, AIR);
    w.setFluid(-1, 1, 0, LAVA_SOURCE).setBlock(0, 1, 1, AIR).setFluid(0, 1, 1, LAVA_SOURCE);
    w.generate();
    w.classOf = (x, y, z) => (x === -1 && y === 1 && z === 0 ? CLASS_FINITE : CLASS_PERMANENT);
    const sim = createScenarioSim(seeded(w, []));
    const click = (x: number, y: number, z: number, value: number): void => {
      applyScenarioEdit(w, sim, { x, y, z, op: 'set', value, expect: w.value(x, y, z), looseFluid: true });
      rest(sim);
    };
    click(2, -2, 0, DRY);
    expect(byteAt(w, 2, -2, 0), 'beside the foot of the fall').toBe(lavaByte(2));
    click(0, 1, 1, STONE << 8);
    expect(byteAt(w, 2, -2, 0)).toBe(NO_FLUID);
    expect([byteAt(w, 0, 1, 0), byteAt(w, 1, 1, 0), byteAt(w, 1, -2, 0)]).toEqual([lavaByte(2), lavaByte(4), lavaByte(0, true)]);
  });
});

describe('what a source of water that leaves wakes', () => {
  test('a water source that leaves by the sim\'s own write wakes the lava whose drop search it stood in (S §9.3)', () => {
    // Lava runs along x to 4; (2, 1, 1) is a side cell, (4, 0, 0) a pit two blocks from (2, 1, 0), `wet` full of small water.
    const pit = (wet: boolean): SimWorld => {
      const w = createSimWorld({ x0: -16, y0: -4, z0: -16, w: 32, h: 24, d: 32 }, (y) => (y <= 1 ? STONE : AIR));
      for (let x = 0; x <= 4; x++) w.setBlock(x, 1, 0, AIR);
      w.setBlock(2, 1, 1, AIR).setBlock(4, 0, 0, AIR).setFluid(0, 1, 0, LAVA_SOURCE);
      if (wet) w.setFluid(4, 0, 0, WATER_SOURCE);
      else w.setBlock(4, -1, 0, AIR);
      w.generate();
      w.classOf = (_x, y) => (y === 0 ? CLASS_FINITE : CLASS_PERMANENT);
      return w;
    };
    const w = pit(true);
    const sim = createScenarioSim(seeded(w, []));
    expect(byteAt(w, 2, 1, 1), 'the water is a wall: no drop, so the lava spreads').toBe(lavaByte(6));
    // The block under the pit: the edit is out of the lava's reach, and the water falls by the sim's write.
    applyScenarioEdit(w, sim, { x: 4, y: -1, z: 0, op: 'set', value: DRY, expect: STONE << 8, looseFluid: true });
    rest(sim);
    expect(byteAt(w, 4, 0, 0), 'the pit').toBe(NO_FLUID);
    expect(byteAt(w, 2, 1, 1), 'the lava heads for the pit alone').toBe(NO_FLUID);
    const ref = pit(false);
    for (let x = 0; x <= 4; x++) expect(byteAt(w, x, 1, 0), `x ${x}`).toBe(ref.generated(x, 1, 0) & 0xFF);
    expect(ref.generated(2, 1, 1) & 0xFF).toBe(NO_FLUID);
  });
});

describe('what lava waits for', () => {
  test('a missing class leaves the lava asleep, and it goes on when the class is there', () => {
    const s = lavaBreakAndPlug();
    const w = s.world;
    let there = false;
    w.classOf = (_x, y) => (y === 3 && !there ? CLASS_MISSING : CLASS_PERMANENT);
    const log: TickLogEntry[] = [];
    const sim = createScenarioSim(s, (tick, x, y, z, before, after) => { log.push({ tick, x, y, z, before, after }); });
    // The scenario's edit reads no class: nothing generated stood in the hole.
    applyScenarioEdit(w, sim, s.edits[0]![0]!);
    let written = 0;
    for (let t = 0; t < 100; t++) written += sim.tick().changed;
    expect(log, 'nothing written').toEqual([]);
    expect([written, sim.absorbed, sim.absorbedLava, sim.lavaHardened, sim.waterPetrified, sim.evaporated]).toEqual([0, 0, 0, 0, 0, 0]);
    expect(byteAt(w, 0, 3, 0)).toBe(NO_FLUID);
    expect(sim.parkedCount()).toBeGreaterThan(0);
    there = true;
    for (let t = 0; t < 60; t++) sim.tick();
    expect(byteAt(w, 0, 3, 0)).toBe(lavaByte(2));
  });

  test('a refused commit gives absorbedLava back', () => {
    const { world: w } = endlessPlane();
    w.write(1, 1, 0, DRY | lavaByte(4, false, true));
    const { world, refused } = refusingWorld(w);
    const sim = createFluidSim({
      world, classOf: w.classOf, lacked: () => NaN, decorated: () => true, drain: createDrainMaps(), strict: true, drying: null,
    });
    sim.edited(0, 1, 0, DRY);
    while (refused() === 0 && sim.simTick < 100) sim.tick();
    expect([sim.simTick, refused(), sim.absorbedLava]).toEqual([30, 1, 0]);
    expect(byteAt(w, 1, 1, 0), 'nothing written').toBe(lavaByte(4, false, true));
    rest(sim);
    expectGenerated(w);
    expect(sim.absorbedLava).toBe(4);
  });
});

describe('planLava: small lava\'s step (SP7e spec §9.4)', () => {
  const plan = (n: number, below: number, sides: number[]): number[] => {
    const out = new Int32Array(5);
    const kept = planLava(n, below, Int32Array.from(sides), out);
    return [kept, ...out];
  };

  test('planLava: fall first, then shares of 1 (S §9.4)', () => {
    expect(plan(8, -1, [0, 0, 0, 0])).toEqual([2, 0, 2, 2, 1, 1]);     // kept, down, W, E, N, S
    expect(plan(8, 0, [0, 0, 0, 0])).toEqual([0, 8, 0, 0, 0, 0]);
    expect(plan(8, 5, [0, -1, -1, -1])).toEqual([3, 3, 2, 0, 0, 0]);
    expect(plan(7, 6, [0, 0, -1, -1])).toEqual([2, 2, 2, 1, 0, 0]);    // an odd rest after the fall
    expect(plan(8, 8, [4, 6, -1, 2])).toEqual([5, 0, 1, 0, 0, 2]);     // the emptiest side, read again each time
    expect(plan(6, -1, [4, -1, -1, -1])).toEqual([5, 0, 1, 0, 0, 0]);  // a gap of 2 gives
    expect(plan(5, -1, [4, -1, -1, -1])).toEqual([5, 0, 0, 0, 0, 0]);  // a gap of 1 holds
    expect(plan(4, -1, [1, 1, 1, 1])).toEqual([2, 0, 1, 1, 0, 0]);
    expect(plan(3, -1, [0, 0, 0, 0])).toEqual([1, 0, 1, 1, 0, 0]);
    expect(plan(2, -1, [0, 0, 0, 0])).toEqual([1, 0, 1, 0, 0, 0]);
    expect(plan(2, -1, [-1, -1, 0, 0])).toEqual([1, 0, 0, 0, 1, 0]);   // N before S
    expect(plan(1, -1, [0, 0, 0, 0])).toEqual([1, 0, 0, 0, 0, 0]);
  });

  test('10,000 random boxes: the volume holds exactly, every move lowers (volume, height, squares), and every box rests', () => {
    let s = 1;
    /** A draw of k values: by the high bits, as the generator's low ones repeat. */
    const draw = (k: number): number => {
      s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
      return Math.floor(s / 4294967296 * k);
    };
    // A box of 4 × 3 × 4, y the middle axis; −1 is stone, as is all outside it.
    const at = (x: number, y: number, z: number): number => (x < 0 || x > 3 || y < 0 || y > 2 || z < 0 || z > 3 ? -1 : (y * 4 + z) * 4 + x);
    const TO = [[0, -1, 0], [-1, 0, 0], [1, 0, 0], [0, 0, -1], [0, 0, 1]] as const;
    /** Per cell, the cells below, W, E, N and S of it (−1 outside). */
    const near = Array.from({ length: 48 }, (_, i) => TO.map(([dx, dy, dz]) => at((i & 3) + dx, (i >> 4) + dy, ((i >> 2) & 3) + dz)));
    const box = new Int32Array(48);
    const held = (i: number): number => (i < 0 ? -1 : box[i]!);
    const total = (): number => box.reduce((sum, n) => sum + Math.max(n, 0), 0);
    const sides = new Int32Array(4);
    const out = new Int32Array(5);
    const wrong: string[] = [];
    let moves = 0;
    for (let b = 0; b < 10_000; b++) {
      for (let i = 0; i < 48; i++) box[i] = draw(4) === 0 ? -1 : draw(9);
      const volume = total();
      let turns = 0;
      for (let moved = true; moved; turns++) {
        if (turns === 1000) throw new Error(`box ${b} still moves after 1,000 turns`);
        moved = false;
        for (let i = 0; i < 48; i++) {
          const n = box[i]!;
          if (n <= 0) continue;
          const to = near[i]!;
          for (let f = 0; f < 4; f++) sides[f] = held(to[1 + f]!);
          const kept = planLava(n, held(to[0]!), sides, out);
          if (kept === n && out.every((k) => k === 0)) continue;
          moved = true;
          moves++;
          // What the move changes: the volume, Σ y · volume and Σ volume².
          let dv = kept - n;
          let dh = (i >> 4) * (kept - n);
          let dq = kept * kept - n * n;
          box[i] = kept;
          for (let k = 0; k < 5; k++) {
            const g = out[k]!;
            if (g === 0) continue;
            const j = to[k]!;
            const m = held(j);
            if (m < 0 || m + g > 8 || g < 0) { wrong.push(`box ${b}: ${g} into ${m}`); continue; }
            box[j] = m + g;
            dv += g;
            dh += (j >> 4) * g;
            dq += (m + g) * (m + g) - m * m;
          }
          if (dv !== 0 || dh > 0 || (dh === 0 && dq >= 0)) wrong.push(`box ${b}: a move changes (${dv}, ${dh}, ${dq})`);
        }
      }
      if (total() !== volume) wrong.push(`box ${b}: ${volume} became ${total()}`);
      for (let i = 0; i < 48; i++) {
        const n = box[i]!;
        if (n < 0) continue;
        const below = held(near[i]![0]!);
        if (n > 0 && below >= 0 && below < 8) wrong.push(`box ${b}: cell ${i} has room below it`);
        for (let k = 1; k < 5; k++) if (held(near[i]![k]!) >= 0 && Math.abs(n - held(near[i]![k]!)) >= 2) wrong.push(`box ${b}: cells ${i} and ${near[i]![k]!} could share`);
      }
    }
    expect(wrong).toEqual([]);
    expect(moves).toBeGreaterThan(100_000);
  });
});

/** The eighths at (x, y, z) in `w` now. */
const eighthsAt = (w: SimWorld, x: number, y: number, z: number): number => volumeOf(byteAt(w, x, y, z));

/** The voxels of `w` that hold lava, 'x,y,z' → eighths. */
function lavaOf(w: SimWorld): Record<string, number> {
  const out: Record<string, number> = {};
  for (const [x, y, z] of band(w)) if (fluidType(byteAt(w, x, y, z)) === FLUID_LAVA) out[`${x},${y},${z}`] = eighthsAt(w, x, y, z);
  return out;
}

/** Runs `s` to its rest: all on lava's ticks, and what was there plus the edits is what is there plus what was absorbed. */
function runSmall(s: SimScenario): ScenarioRun {
  const before = finiteEighths(s.world, s.meta.box, FLUID_LAVA);
  const r = runScenario(s, 2000);
  expect(r.atRest).toBe(true);
  expect(r.log.every((e) => isLavaTick(e.tick))).toBe(true);
  expect(finiteEighths(s.world, s.meta.box, FLUID_LAVA) + r.absorbedLava).toBe(before + r.lavaEditEighths);
  return r;
}

describe('small lava on the engine: the worked examples (SP7e spec §9.4)', () => {
  /** `s` with its first edit applied at tick 0; `to(t)` runs to the end of tick t. */
  function stepped(s: SimScenario): { readonly sim: FluidSim; to(t: number): void } {
    const sim = createScenarioSim(s);
    for (const e of s.edits[0]!) applyScenarioEdit(s.world, sim, e);
    return { sim, to: (t) => { while (sim.simTick < t) sim.tick(); } };
  }

  test('a bucket on level ground', () => {
    const s = smallLavaOnPlain();
    const { to } = stepped(s);
    to(34);
    expect(lavaOf(s.world)).toEqual({ '0,1,0': 2, '-1,1,0': 2, '1,1,0': 2, '0,1,-1': 1, '0,1,1': 1 });
    const t = smallLavaOnPlain();
    const r = runSmall(t);
    expect(r.lavaEditEighths).toBe(8);
    expect(lavaOf(t.world)).toEqual({ '0,1,0': 2, '-1,1,0': 1, '1,1,0': 1, '0,1,-1': 1, '0,1,1': 1, '-2,1,0': 1, '2,1,0': 1 });
    expect([...new Set(r.log.map((e) => e.tick))]).toEqual([30, 60]);
  });

  test('a bucket on a step', () => {
    const s = smallLavaOnStep();
    const { sim, to } = stepped(s);
    const w = s.world;
    const cells = [[0, 1, 0], [-1, 1, 0], [-2, 1, 0], [0, 1, -1], [0, 1, 1], [1, 1, 0], [1, 0, 0], [2, 0, 0], [1, 0, -1]] as const;
    const rows: Array<readonly [tick: number, eighths: number[], falling: boolean]> = [
      [34, [2, 2, 0, 1, 1, 2, 0, 0, 0], true],
      [64, [2, 1, 1, 1, 1, 0, 2, 0, 0], false],
      [94, [1, 1, 1, 1, 1, 1, 1, 1, 0], true],
      [124, [1, 1, 1, 1, 1, 0, 2, 1, 0], false],
      [154, [1, 1, 1, 1, 1, 0, 1, 1, 1], false],
    ];
    for (const [tick, eighths, falling] of rows) {
      to(tick);
      expect(cells.map(([x, y, z]) => eighthsAt(w, x, y, z)), `after tick ${tick}`).toEqual(eighths);
      expect(Object.values(lavaOf(w)).reduce((a, b) => a + b), `after tick ${tick}`).toBe(8);
      for (const [x, y, z] of cells) {
        expect((byteAt(w, x, y, z) & 8) !== 0, `${x},${y},${z} falling after tick ${tick}`).toBe(falling && x === 1 && y === 1);
      }
    }
    const last = lavaOf(w);
    rest(sim);
    expect(lavaOf(w)).toEqual(last);
    const r = runSmall(smallLavaOnStep());
    expect(r.log.at(-1)!.tick).toBe(150);
  });

  test('a row of 8 full cells open at one end', () => {
    const s = smallRowOpened();
    const r = runSmall(s);
    const row = (y: number, x0: number, n: number): number[] => Array.from({ length: n }, (_, i) => eighthsAt(s.world, x0 + i, y, 0));
    expect(row(1, -1, 9)).toEqual([0, 1, 2, 3, 4, 5, 6, 7, 8]);
    expect([0, -1, -2, -3].map((y) => eighthsAt(s.world, -1, y, 0))).toEqual([4, 8, 8, 8]);
    expect(r.absorbedLava).toBe(0);
  });

  test('a pool 3 × 3 × 2, its floor broken in the middle over a shaft', () => {
    const s = smallPoolOverShaft();
    runSmall(s);
    const layer = (y: number): number[] => [-1, 0, 1].flatMap((z) => [-1, 0, 1].map((x) => eighthsAt(s.world, x, y, z)));
    expect(layer(2)).toEqual([0, 0, 0, 0, 0, 0, 0, 0, 0]);
    expect(layer(1)).toEqual([2, 1, 2, 1, 0, 1, 2, 1, 2]);
    let shaft = 0;
    for (let y = 0; y >= -20; y--) shaft += eighthsAt(s.world, 0, y, 0);
    expect(shaft).toBe(132);
  });
});

describe('small lava and what is under it (SP7e spec §9.4)', () => {
  /** Rock with a pool of 3 × 3 endless sources at y 0, under air. */
  function openPool(): SimWorld {
    const w = createSimWorld({ x0: -16, y0: -4, z0: -16, w: 32, h: 24, d: 32 }, (y) => (y <= 0 ? STONE : AIR));
    for (let z = -1; z <= 1; z++) for (let x = -1; x <= 1; x++) w.setFluid(x, 0, z, LAVA_SOURCE);
    w.generate();
    return w;
  }
  const pour = (x: number, y: number, z: number) => ({ x, y, z, op: 'set', value: LAVA_SOURCE, expect: 0, still: true }) as const;

  test('small lava over endless lava goes in and is counted', () => {
    const world = openPool();
    const r = runSmall({ name: 'overPool', world, edits: [[pour(0, 1, 0)]], seeds: [], meta: { box: bandOf(world) } });
    expect([r.absorbedLava, r.lavaEditEighths]).toEqual([8, 8]);
    expectGenerated(world);
    for (const [x, y, z] of band(world)) expect(world.entry(x, y, z), `${x},${y},${z}`).toBe(NO_ENTRY);
  });

  test('a stone set under falling small lava: it stands from its next step', () => {
    // A shaft one wide, y 1 … 4, open at its top.
    const w = createSimWorld({ x0: -16, y0: -4, z0: -16, w: 32, h: 24, d: 32 }, (y) => (y <= 4 ? STONE : AIR));
    for (let y = 1; y <= 4; y++) w.setBlock(0, y, 0, AIR);
    const log: TickLogEntry[] = [];
    const sim = createScenarioSim(seeded(w, []), (tick, x, y, z, before, after) => { log.push({ tick, x, y, z, before, after }); });
    applyScenarioEdit(w, sim, pour(0, 4, 0));
    while (sim.simTick < 40) sim.tick();
    expect(byteAt(w, 0, 3, 0)).toBe(lavaByte(0, true, true));
    applyScenarioEdit(w, sim, { x: 0, y: 2, z: 0, op: 'set', value: STONE << 8, expect: DRY, looseFluid: true });
    rest(sim);
    expect(byteAt(w, 0, 3, 0)).toBe(lavaByte(0, false, true));
    expect(log.map((e) => [e.tick, e.y])).toEqual([[30, 3], [30, 4], [60, 3]]);
  });

  test('a generated fall of small lava that has landed keeps its bytes when it is woken', () => {
    const w = createSimWorld({ x0: -16, y0: -4, z0: -16, w: 32, h: 24, d: 32 }, () => STONE);
    for (let y = 1; y <= 3; y++) w.setBlock(0, y, 0, AIR);
    w.setFluid(0, 4, 0, LAVA_SOURCE);
    w.generate();
    w.classOf = () => CLASS_FINITE;
    expect(byteAt(w, 0, 1, 0)).toBe(lavaByte(0, true));
    const r = runSmall(seeded(w, [[0, 1, 0], [0, 3, 0]]));
    expect(r.log).toEqual([]);
  });

  test('a missing class under small lava, or under a side it would fill, leaves it asleep with nothing written, and it goes on when the class is there', () => {
    // A generated source under (0, 1, 0), where 3/8 lie, or under (1, 1, 0), which is open.
    const run = (under: 0 | 1, c: number): { readonly eighths: number[]; readonly absorbed: number } => {
      const w = trench().setBlock(-1, 1, 0, STONE).setBlock(2, 1, 0, STONE).setFluid(under, 0, 0, LAVA_SOURCE);
      w.generate();
      let there = false;
      w.classOf = () => (there ? c : CLASS_MISSING);
      const log: TickLogEntry[] = [];
      const sim = createScenarioSim(seeded(w, []), (tick, x, y, z, before, after) => { log.push({ tick, x, y, z, before, after }); });
      w.write(0, 1, 0, DRY | lavaByte(5, false, true));
      sim.edited(0, 1, 0, DRY);
      for (let t = 0; t < 100; t++) sim.tick();
      expect(log).toEqual([]);
      expect(sim.parkedCount()).toBeGreaterThan(0);
      there = true;
      for (let t = 0; t < 200; t++) sim.tick();
      expect([sim.parkedCount(), sim.pendingCount()]).toEqual([0, 0]);
      return { eighths: [eighthsAt(w, 0, 1, 0), eighthsAt(w, 1, 1, 0), eighthsAt(w, under, 0, 0)], absorbed: sim.absorbedLava };
    };
    expect(run(0, CLASS_FINITE)).toEqual({ eighths: [2, 1, 8], absorbed: 0 });
    expect(run(0, CLASS_PERMANENT)).toEqual({ eighths: [0, 0, 8], absorbed: 3 });
    expect(run(1, CLASS_FINITE)).toEqual({ eighths: [2, 1, 8], absorbed: 0 });
    // Each eighth it gives falls in, until one is left.
    expect(run(1, CLASS_PERMANENT)).toEqual({ eighths: [1, 0, 8], absorbed: 2 });
  });

  test('a missing class beside small lava does the same', () => {
    // A source at x 3 runs to 2/8 at x 0, too thin to offer anything at x −1, where 5/8 lie: only the share asks its class.
    const run = (c: number): number[] => {
      const w = trench().setBlock(-2, 1, 0, STONE).setBlock(4, 1, 0, STONE).setFluid(3, 1, 0, LAVA_SOURCE);
      w.generate();
      const row = (): number[] => [-1, 0, 1, 2, 3].map((x) => eighthsAt(w, x, 1, 0));
      expect(row()).toEqual([0, 2, 4, 6, 8]);
      let there = false;
      w.classOf = () => (there ? c : CLASS_MISSING);
      const sim = createScenarioSim(seeded(w, []));
      w.write(-1, 1, 0, DRY | lavaByte(3, false, true));
      sim.edited(-1, 1, 0, DRY);
      for (let t = 0; t < 100; t++) sim.tick();
      expect(row()).toEqual([5, 2, 4, 6, 8]);
      expect(sim.parkedCount()).toBeGreaterThan(0);
      there = true;
      for (let t = 0; t < 1000; t++) sim.tick();
      expect([sim.parkedCount(), sim.pendingCount()]).toEqual([0, 0]);
      return row();
    };
    // One share, which leaves a gap of 1; the flow behind it is not touched and keeps its bytes.
    expect(run(CLASS_FINITE)).toEqual([4, 3, 4, 6, 8]);
    expect(run(CLASS_PERMANENT), 'endless lava is no side').toEqual([5, 2, 4, 6, 8]);
  });

  test('a small lava source that leaves by the sim\'s own write wakes the water whose drop search it stood in', () => {
    // Water runs along x from 0 to its last level at 7; (5, 1, 1) is a side cell, (9, 0, 0) a pit four blocks from (5, 1, 0).
    const pit = (hot: boolean): SimWorld => {
      const w = createSimWorld({ x0: -16, y0: -4, z0: -16, w: 32, h: 24, d: 32 }, (y) => (y <= 1 ? STONE : AIR));
      for (let x = 0; x <= 9; x++) w.setBlock(x, 1, 0, AIR);
      w.setBlock(5, 1, 1, AIR).setBlock(9, 0, 0, AIR).setFluid(0, 1, 0, WATER_SOURCE);
      if (hot) w.setFluid(9, 0, 0, LAVA_SOURCE);
      else w.setBlock(9, -1, 0, AIR);
      w.generate();
      w.classOf = (_x, y) => (y === 0 ? CLASS_FINITE : CLASS_PERMANENT);
      return w;
    };
    const w = pit(true);
    const sim = createScenarioSim(seeded(w, []));
    expect(eighthsAt(w, 5, 1, 1), 'the lava is a wall: no drop, so the water spreads').toBe(2);
    applyScenarioEdit(w, sim, { x: 9, y: -1, z: 0, op: 'set', value: DRY, expect: STONE << 8, looseFluid: true });
    rest(sim);
    expect([byteAt(w, 9, 0, 0), byteAt(w, 9, -1, 0)]).toEqual([NO_FLUID, lavaByte(0, false, true)]);
    expect(byteAt(w, 5, 1, 1), 'the water heads for the pit alone').toBe(NO_FLUID);
    const ref = pit(false);
    for (let x = 0; x <= 9; x++) expect(byteAt(w, x, 1, 0), `x ${x}`).toBe(ref.generated(x, 1, 0) & 0xFF);
    expect(ref.generated(5, 1, 1) & 0xFF).toBe(NO_FLUID);
  });
});

describe('lava hardens beside water (SP7e spec §10)', () => {
  const plane = (): SimWorld => createSimWorld({ x0: -16, y0: -4, z0: -16, w: 32, h: 24, d: 32 }, (y) => (y <= 0 ? STONE : AIR));
  const small = (n: number): number => packFluid(FLUID_WATER, 8 - n, false, false, true);
  const blockAt = (w: SimWorld, x: number, y: number, z: number): number => w.value(x, y, z) >> 8;
  const isRock = (v: number): boolean => v >> 8 === OBSIDIAN || v >> 8 === COBBLESTONE;
  /** The engine over `w` with nothing scheduled, and what it writes. */
  function logged(w: SimWorld): { readonly sim: FluidSim; readonly log: TickLogEntry[] } {
    const log: TickLogEntry[] = [];
    return { sim: createScenarioSim(seeded(w, []), (tick, x, y, z, before, after) => { log.push({ tick, x, y, z, before, after }); }), log };
  }

  test('hardensTo: what stands becomes obsidian, the rest cobblestone (S §10.1)', () => {
    expect(hardensTo(LAVA_SOURCE, true)).toBe(OBSIDIAN);
    for (const b of [lavaByte(2), lavaByte(4), lavaByte(6), lavaByte(0, true)]) expect(hardensTo(b, true)).toBe(COBBLESTONE);
    // Small: 8/8 … 4/8 stand; 3/8 and less is a crust; falling never stands.
    expect([0, 1, 2, 3, 4, 5, 6, 7].map((l) => hardensTo(lavaByte(l, false, true), false)))
      .toEqual([OBSIDIAN, OBSIDIAN, OBSIDIAN, OBSIDIAN, OBSIDIAN, COBBLESTONE, COBBLESTONE, COBBLESTONE]);
    expect(hardensTo(lavaByte(0, true, true), false)).toBe(COBBLESTONE);
  });

  test('one bucket of each, side by side: obsidian in 5 ticks, and the water is still there (S §10.5, example 4)', () => {
    const s = bucketPair();
    const r = runScenario(s, 2000);
    expect(r.log.find((e) => e.x === 0 && e.y === 1 && e.z === 0)).toMatchObject({ tick: 5, after: OBSIDIAN << 8 });
    expect([r.atRest, r.lavaHardened, finiteEighths(s.world, s.meta.box), finiteEighths(s.world, s.meta.box, FLUID_LAVA)]).toEqual([true, 8, 8, 0]);
    expect(contactsLeft(s.world, s.meta.box)).toBe(0);
  });

  test('water on any of the 4 sides or above turns the lava', () => {
    for (const [dx, dy, dz] of [[-1, 0, 0], [1, 0, 0], [0, 0, -1], [0, 0, 1], [0, 1, 0]] as const) {
      const w = createSimWorld({ x0: -16, y0: -4, z0: -16, w: 32, h: 24, d: 32 }, () => STONE);
      w.setFluid(0, 1, 0, LAVA_SOURCE).setFluid(dx, 1 + dy, dz, WATER_SOURCE);
      w.generate();
      const { sim, log } = logged(w);
      sim.schedule(0, 1, 0);
      rest(sim);
      expect(log.map((e) => [e.tick, e.x, e.y, e.z, e.after]), `${dx},${dy},${dz}`).toEqual([[5, 0, 1, 0, OBSIDIAN << 8]]);
    }
  });

  test('which rock is read from the step\'s start, how much from when it is written (S §10.2)', () => {
    // On a step of lava's: 8/8 at x 0, evaluated first, gives 2 eighths to the crust of 3/8 at x 1, which has water at x 2.
    const w = trench().setBlock(-1, 1, 0, STONE).setBlock(3, 1, 0, STONE);
    w.write(0, 1, 0, DRY | lavaByte(0, false, true));
    w.write(1, 1, 0, DRY | lavaByte(5, false, true));
    w.write(2, 1, 0, DRY | small(8));
    const { sim, log } = logged(w);
    sim.schedule(0, 1, 0, 30);
    sim.schedule(1, 1, 0, 30);
    rest(sim);
    expect(log.map((e) => [e.tick, e.x, e.after])).toEqual([
      [30, 1, lavaByte(3, false, true)], [30, 0, lavaByte(2, false, true)], [30, 1, COBBLESTONE << 8],
    ]);
    expect(sim.lavaHardened).toBe(5);
  });

  test('a water bucket on an endless pool: one layer hardens to obsidian and the water stays on top (example 1)', () => {
    const s = bucketOnPool();
    const w = s.world;
    const r = runScenario(s, 2000);
    expect(r.log.find((e) => e.x === 0 && e.y === 0 && e.z === 0)).toMatchObject({ tick: 5, after: OBSIDIAN << 8 });
    expect(r.atRest).toBe(true);
    for (const [x, y, z] of voxels([-3, -1, -3, 4, 1, 4])) {
      const v = w.value(x, y, z);
      expect(y === -1 ? v === LAVA_SOURCE : v >> 8 === OBSIDIAN || fluidType(v & 0xFF) === FLUID_LAVA, `${x},${y},${z}`).toBe(true);
    }
    for (const [x, y, z] of band(w)) {
      expect(blockAt(w, x, y, z), `${x},${y},${z}`).not.toBe(COBBLESTONE);
      if (fluidType(byteAt(w, x, y, z)) === FLUID_WATER) expect(y).toBe(1);
    }
    expect([finiteEighths(w, s.meta.box), r.lavaHardened, contactsLeft(w, s.meta.box)]).toEqual([8, 0, 0]);
  });

  test('a lava spring\'s stream meets a lake: its end voxel becomes cobblestone and the rest stands (example 2)', () => {
    const s = streamIntoLake();
    const w = s.world;
    expect([1, 2, 3].map((x) => byteAt(w, x, 1, 0))).toEqual([lavaByte(2), lavaByte(4), lavaByte(6)]);
    const r = runScenario(s, 2000);
    const first = (x: number): TickLogEntry => r.log.find((e) => e.x === x && e.y === 1 && e.z === 0)!;
    expect([first(4).tick, fluidType(first(4).after & 0xFF)]).toEqual([5, FLUID_WATER]);
    expect(first(3)).toMatchObject({ tick: 10, after: COBBLESTONE << 8 });
    expect(r.atRest).toBe(true);
    for (const x of [1, 2]) expect(w.value(x, 1, 0), `x ${x}`).toBe(w.generated(x, 1, 0));
    expect(contactsLeft(w, s.meta.box)).toBe(0);
  });

  test('the reaction comes at most 5 ticks after the water', () => {
    const waits = [201, 203, 229].map((at) => {
      const s = endlessPlane();
      const { sim, log } = logged(s.world);
      sim.edited(0, 1, 0, DRY);
      rest(sim, 200);
      while (sim.simTick < at) sim.tick();
      log.length = 0;
      applyScenarioEdit(s.world, sim, { x: 1, y: 1, z: 0, op: 'set', value: WATER_SOURCE, expect: lavaByte(2), still: true });
      rest(sim);
      const e = log.find((l) => l.x === 0 && l.y === 1 && l.z === 0)!;
      expect(e.after).toBe(OBSIDIAN << 8);
      return e.tick - at;
    });
    expect(waits).toEqual([4, 2, 1]);
  });

  test('water that arrives beside lava in the same step in which that lava is evaluated is seen at the next step', () => {
    // The lava is walled in but for the side the water comes from.
    const w = trench().setBlock(-1, 1, 0, STONE).setBlock(3, 1, 0, STONE);
    w.write(0, 1, 0, DRY | lavaByte(0, false, true));
    w.write(2, 1, 0, DRY | small(8));
    const { sim, log } = logged(w);
    sim.schedule(2, 1, 0, 5);
    sim.schedule(0, 1, 0, 5);
    rest(sim);
    const water = log.find((e) => e.x === 1)!;
    const rock = log.find((e) => e.x === 0)!;
    expect([water.tick, fluidType(water.after & 0xFF)]).toEqual([5, FLUID_WATER]);
    expect([rock.tick, rock.after]).toEqual([10, OBSIDIAN << 8]);
  });

  test('a generated contact with no edit stays; touched at one end, the group turns', () => {
    const s = contactGroup();
    const w = s.world;
    const { sim, log } = logged(w);
    for (let t = 0; t < 500; t++) sim.tick();
    expect(log).toEqual([]);
    expect(contactsLeft(w, s.meta.box)).toBeGreaterThanOrEqual(3);
    applyScenarioEdit(w, sim, s.edits[0]![0]!);
    rest(sim);
    expect(contactsLeft(w, s.meta.box)).toBe(0);
    for (let z = -1; z <= 1; z++) {
      expect(Array.from({ length: 11 }, (_, i) => w.value(i - 8, 1, z)).some(isRock), `row ${z}`).toBe(true);
    }
  });

  test('a ladder in lava does not react, nor does lava beside water in a ladder', () => {
    for (const ladder of ['lava', 'water']) {
      const w = trench().setBlock(-1, 1, 0, STONE).setBlock(2, 1, 0, STONE);
      w.setFluid(0, 1, 0, LAVA_SOURCE).setFluid(1, 1, 0, WATER_SOURCE);
      w.generate();
      if (ladder === 'lava') w.write(0, 1, 0, (LADDER << 8) | LAVA_SOURCE);
      else w.write(1, 1, 0, (LADDER << 8) | WATER_SOURCE);
      const { sim, log } = logged(w);
      sim.schedule(0, 1, 0);
      sim.schedule(1, 1, 0);
      for (let t = 0; t < 100; t++) sim.tick();
      expect(log, ladder).toEqual([]);
    }
  });

  test('a torch\'s voxel reacts', () => {
    const w = trench().setBlock(-1, 1, 0, STONE).setBlock(2, 1, 0, STONE).setFluid(1, 1, 0, WATER_SOURCE);
    w.generate();
    w.write(0, 1, 0, (TORCH << 8) | lavaByte(2));
    const { sim, log } = logged(w);
    sim.schedule(0, 1, 0);
    rest(sim);
    expect(log[0]).toMatchObject({ tick: 5, x: 0, after: COBBLESTONE << 8 });
  });

  test('two orders of one step give the same rock', () => {
    const cells = [...voxels([0, 1, 0, 6, 2, 6])];
    let turned = 0;
    for (let seed = 1; seed <= 200; seed++) {
      let s = seed;
      /** A draw of k values: by the high bits, as the generator's low ones repeat. */
      const draw = (k: number): number => {
        s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
        return Math.floor(s / 4294967296 * k);
      };
      const values = cells.map(([x, , z]) => {
        if ((x + z) % 2 === 1) return DRY | (draw(2) === 0 ? WATER_SOURCE : small(1 + draw(8)));
        return DRY | (draw(2) === 0 ? lavaByte(2 * draw(4), draw(2) === 1) : lavaByte(draw(8), draw(2) === 1, true));
      });
      const run = (order: typeof cells): number[] => {
        const w = plane();
        cells.forEach((p, i) => w.write(...p, values[i]!));
        const step = createStepper(w, w.classOf);
        step.beginTick(w.snapshot(), false);
        for (const p of order) step.step(...p, () => {});
        return cells.map((p) => (isRock(w.value(...p)) ? blockAt(w, ...p) : 0));
      };
      const forward = run(cells);
      expect(run([...cells].reverse()), `seed ${seed}`).toEqual(forward);
      turned += forward.filter((b) => b !== 0).length;
    }
    // Half the cells are lava, and each has water on a side.
    expect(turned).toBe(200 * 18);
  });

  test('a refused commit gives lavaHardened back', () => {
    const s = bucketPair();
    const w = s.world;
    const { world, refused } = refusingWorld(w);
    const sim = createFluidSim({
      world, classOf: w.classOf, lacked: () => NaN, decorated: () => true, drain: createDrainMaps(), strict: true, drying: null,
    });
    for (const e of s.edits[0]!) applyScenarioEdit(w, sim, e);
    while (refused() === 0 && sim.simTick < 100) sim.tick();
    expect([sim.simTick, refused(), sim.lavaHardened]).toEqual([5, 1, 0]);
    expect(byteAt(w, 0, 1, 0), 'nothing written').toBe(lavaByte(0, false, true));
    rest(sim);
    expect([sim.lavaHardened, w.value(0, 1, 0)]).toEqual([8, OBSIDIAN << 8]);
  });

  test('a refused commit gives back its own share alone', () => {
    // Lava at x 0 beside water at x 1, which comes beside the lava at x 3 in the step in which the first turns.
    const w = trench().setBlock(-1, 1, 0, STONE).setBlock(4, 1, 0, STONE);
    for (const x of [0, 3]) w.write(x, 1, 0, DRY | lavaByte(0, false, true));
    w.write(1, 1, 0, DRY | small(8));
    const { world, refused } = refusingWorld(w, 1);
    const sim = createFluidSim({
      world, classOf: w.classOf, lacked: () => NaN, decorated: () => true, drain: createDrainMaps(), strict: true, drying: null,
    });
    sim.schedule(0, 1, 0);
    sim.schedule(1, 1, 0);
    while (refused() === 0 && sim.simTick < 100) sim.tick();
    expect([sim.simTick, w.value(0, 1, 0), byteAt(w, 3, 1, 0), sim.lavaHardened]).toEqual([10, OBSIDIAN << 8, lavaByte(0, false, true), 8]);
    rest(sim);
    expect([w.value(3, 1, 0), sim.lavaHardened]).toEqual([OBSIDIAN << 8, 16]);
  });

  test('hardened over a spring: its rock dug, the spring runs again', () => {
    // A spring in a stone face x ≤ 0, its stream on the plane before it.
    const w = plane();
    for (const p of voxels([-16, 1, -16, 1, 4, 16])) w.setBlock(...p, STONE);
    w.setFluid(0, 1, 0, LAVA_SOURCE);
    w.generate();
    w.write(0, 1, 0, OBSIDIAN << 8);
    const { sim } = logged(w);
    applyScenarioEdit(w, sim, { x: 0, y: 1, z: 0, op: 'set', value: DRY, expect: OBSIDIAN << 8, looseFluid: true });
    expect(w.value(0, 1, 0)).toBe(DRY | LAVA_SOURCE);
    rest(sim);
    expectGenerated(w);
  });

  test('a class that is missing: the lava beside water waits asleep, and turns when it is there', () => {
    const w = trench().setBlock(-1, 1, 0, STONE).setBlock(2, 1, 0, STONE).setFluid(0, 1, 0, LAVA_SOURCE);
    w.generate();
    let there = false;
    w.classOf = (x) => (x === 0 && !there ? CLASS_MISSING : CLASS_PERMANENT);
    w.write(1, 1, 0, DRY | small(8));
    const { sim, log } = logged(w);
    sim.schedule(0, 1, 0);
    for (let t = 0; t < 50; t++) sim.tick();
    expect([log.length, sim.parkedCount()]).toEqual([0, 1]);
    there = true;
    for (let t = 0; t < 10; t++) sim.tick();
    expect(w.value(0, 1, 0)).toBe(OBSIDIAN << 8);
    expect(sim.lavaHardened, 'endless lava is not counted').toBe(0);
  });

  test('lava that turns to rock wakes the lava, and the water, whose drop search passed there', () => {
    // A source at x 0 heads for the pit under x `at`, so its side cell (0, 1, 1) stays dry. The lava on that way turns.
    const pit = (source: number, at: number): SimWorld => {
      const w = trench().setBlock(-1, 1, 0, STONE).setBlock(0, 1, 1, AIR).setBlock(at, 0, 0, AIR).setBlock(at + 1, 1, 0, STONE);
      w.setFluid(0, 1, 0, source);
      w.generate();
      expect(byteAt(w, 0, 1, 1)).toBe(NO_FLUID);
      return w;
    };
    const lava = pit(LAVA_SOURCE, 2);
    // Water in place of the stone past the pit.
    lava.write(3, 1, 0, DRY | small(8));
    const a = logged(lava);
    a.sim.schedule(2, 1, 0);
    rest(a.sim);
    expect(lava.value(2, 1, 0)).toBe(COBBLESTONE << 8);
    expect(byteAt(lava, 0, 1, 1)).toBe(lavaByte(2));

    const water = pit(WATER_SOURCE, 4);
    // The way to the pit runs through a crust of lava, and nothing has gone past it yet.
    water.write(3, 1, 0, DRY | lavaByte(7, false, true));
    water.write(4, 1, 0, DRY);
    water.write(4, 0, 0, DRY);
    const b = logged(water);
    b.sim.schedule(3, 1, 0);
    rest(b.sim);
    expect(water.value(3, 1, 0)).toBe(COBBLESTONE << 8);
    expect(byteAt(water, 0, 1, 1)).toBe(packFluid(FLUID_WATER, 1));
  });

  /**
   * An endless fall let down on lava at rest on a plane, over (x, 1, z), the lava's other side in its column: on the field of
   * an endless source at (x − 1, 1, z − 1) or on the middle of a small one's puddle. `wet` counts the water at rest on the
   * layer over the plane and the one above it, `owed` the writes that evaluating every voxel there once more still makes.
   */
  function fallOn(on: 'field' | 'bucket', x: number, z: number): { readonly under: number; readonly wet: number; readonly owed: number } {
    const w = createSimWorld({ x0: -9, y0: 0, z0: -9, w: 34, h: 7, d: 34 }, (y) => (y <= 0 ? STONE : AIR));
    if (on === 'field') w.setFluid(x - 1, 1, z - 1, LAVA_SOURCE);
    // The spring over (x, 1, z), walled in and plugged below.
    w.setFluid(x, 6, z, WATER_SOURCE).setBlock(x, 5, z, STONE);
    for (const [dx, dz] of [[-1, 0], [1, 0], [0, -1], [0, 1]] as const) w.setBlock(x + dx, 6, z + dz, STONE);
    w.generate();
    const { sim, log } = logged(w);
    if (on === 'bucket') applyScenarioEdit(w, sim, { x, y: 1, z, op: 'set', value: LAVA_SOURCE, expect: DRY, still: true });
    rest(sim);
    applyScenarioEdit(w, sim, { x, y: 5, z, op: 'set', value: DRY, expect: STONE << 8, looseFluid: true });
    rest(sim);
    const near: readonly (readonly [number, number, number])[] = [...voxels([x - 9, 1, z - 9, x + 10, 3, z + 10])];
    const wet = near.filter((p) => fluidType(byteAt(w, ...p)) === FLUID_WATER).length;
    const written = log.length;
    for (const p of near) sim.schedule(...p);
    rest(sim);
    return { under: blockAt(w, x, 1, z), wet, owed: log.length - written };
  }

  test.each(['field', 'bucket'] as const)('endless water that falls on the middle of moving lava (%s) runs on over the rock it makes, wherever it lies in its chunk', (on) => {
    // (6, 8) lies inside its chunk: the lava under the fall turns before the water over it and the water's sides are looked at.
    const inner = fallOn(on, 6, 8);
    expect(inner).toEqual({ under: COBBLESTONE, wet: expect.any(Number), owed: 0 });
    expect(inner.wet, 'more than a column').toBeGreaterThan(20);
    for (let z = 0; z < 16; z += 3) for (let x = 0; x < 16; x += 3) expect(fallOn(on, x, z), `(${x}, ${z})`).toEqual(inner);
  });

  /**
   * An endless source at (16, 2, 0) heads for the drop at x 14 alone, so its side (16, 2, 1), over a column's border from it,
   * stays dry. Water stands over that drop, and the lava there turns to rock at tick `at`, which opens a step, the fourth
   * voxel evaluated in it; the side is due as the fifth, unless `sideDue` says another tick, and 10 voxels of stone after
   * it. At the cap 4 the side's turn comes at the step's second tick, and the step stays open to its fourth. With `beside`
   * a second source stands at (17, 2, 1), on the side's other side. `seen`: the ticks the side was evaluated at.
   */
  function dropTurns(o: Partial<FluidSimOptions> = {}, at = 5, sideDue = at, beside = false): { readonly w: SimWorld; readonly sim: FluidSim; readonly seen: number[] } {
    const w = dug([[16, 2, 0], [15, 2, 0], [14, 2, 0], [14, 1, 0], [14, 3, 0], [16, 2, 1], [16, 2, 2], [16, 2, 3]]).setFluid(16, 2, 0, LAVA_SOURCE);
    if (beside) w.setBlock(17, 2, 1, AIR).setFluid(17, 2, 1, LAVA_SOURCE);
    w.generate();
    // The second one is small, and has not moved yet.
    if (beside) for (let z = 1; z <= 3; z++) w.write(16, 2, z, DRY);
    expect(byteAt(w, 16, 2, 1)).toBe(NO_FLUID);
    w.write(14, 3, 0, DRY | small(8));
    const seen: number[] = [];
    const sim = createFluidSim({
      world: engineWorld(w), classOf: w.classOf, lacked: () => NaN, decorated: () => true, drain: createDrainMaps(), strict: true, drying: null,
      onEvaluate: (tick, x, y, z) => { if (x === 16 && y === 2 && z === 1) seen.push(tick); }, ...o,
    });
    for (let x = 0; x < 3; x++) sim.schedule(x, 0, -1, at);
    sim.schedule(14, 2, 0, at);
    sim.schedule(16, 2, 1, sideDue);
    for (let x = 0; x < 10; x++) sim.schedule(x, 0, 16, at);
    return { w, sim, seen };
  }
  /** Runs to rest: the drop is rock, the side holds the source's lava, and evaluating every voxel there once more writes nothing. */
  function expectSideFed(w: SimWorld, sim: FluidSim): void {
    rest(sim);
    expect(blockAt(w, 14, 2, 0)).toBe(COBBLESTONE);
    expect(byteAt(w, 16, 2, 1)).toBe(lavaByte(2));
    const all = (): number[] => [...band(w)].map(([x, y, z]) => w.value(x, y, z));
    const before = all();
    for (const p of voxels([12, 0, -2, 18, 6, 6])) sim.schedule(...p);
    rest(sim);
    expect(all()).toEqual(before);
  }
  const run = (sim: FluidSim, ticks: number): void => { for (let t = 0; t < ticks; t++) sim.tick(); };
  /** The first ticks of `seen`: `inStep` of them in the rock's step, then one more, given as the first tick of its step. */
  const looks = (seen: readonly number[], inStep = 1): number[] => seen.slice(0, inStep + 1).map((t, i) => (i < inStep ? t : t - (t % 5)));

  test('the dry side of an endless source, due in the step in which lava two blocks away turns to rock, takes its lava', () => {
    const { w, sim, seen } = dropTurns();
    expectSideFed(w, sim);
    expect(looks(seen), 'looked at again at the next step').toEqual([5, 10]);
  });

  test('so it does when it is out of the queue for a part of that step: held with the store full, parked, or asleep for a class', () => {
    // The store is full when its turn comes.
    const held = dropTurns({ maxUpdates: 4 });
    run(held.sim, 5);
    held.sim.tick(false);
    expect([held.seen, held.sim.stepOpen]).toEqual([[], true]);
    expectSideFed(held.w, held.sim);
    expect(looks(held.seen), 'held').toEqual([7, 10]);

    // Its column may not tick when its turn comes.
    let ready = true;
    const classReady = (cx: number): boolean => ready || cx !== 1;
    const parked = dropTurns({ maxUpdates: 4, classReady });
    run(parked.sim, 5);
    ready = false;
    run(parked.sim, 1);
    expect([parked.seen, parked.sim.parkedCount(), parked.sim.stepOpen]).toEqual([[], 1, true]);
    ready = true;
    expectSideFed(parked.w, parked.sim);
    expect(looks(parked.seen), 'parked at its turn').toEqual([7, 10]);

    // It is parked already when the rock names it.
    ready = false;
    const before = dropTurns({ maxUpdates: 4, classReady }, 5, 1);
    run(before.sim, 5);
    expect([before.seen, before.sim.parkedCount(), before.sim.stepOpen]).toEqual([[], 1, true]);
    ready = true;
    expectSideFed(before.w, before.sim);
    expect(looks(before.seen), 'parked before').toEqual([6, 10]);

    // The class of a second source beside it is missing when its turn comes, in a step of lava's: that one is small.
    let there = false;
    const asleep = dropTurns({
      maxUpdates: 4, classOf: (x) => (x !== 17 ? CLASS_PERMANENT : there ? CLASS_FINITE : CLASS_MISSING), lacked: () => colKey(1, 0), decorated: () => there,
    }, 30, 30, true);
    run(asleep.sim, 31);
    expect([asleep.seen, asleep.sim.parkedCount(), asleep.sim.stepOpen]).toEqual([[31], 1, true]);
    there = true;
    expectSideFed(asleep.w, asleep.sim);
    expect(looks(asleep.seen, 2), 'asleep').toEqual([31, 32, 35]);
  });
});

/** 8/8 … 1/8 of standing small water. */
const smallWater = (n: number): number => packFluid(FLUID_WATER, 8 - n, false, false, true);

/** Solid stone, `cells` open. */
function dug(cells: readonly (readonly [x: number, y: number, z: number])[]): SimWorld {
  const w = createSimWorld({ x0: -16, y0: -4, z0: -16, w: 48, h: 24, d: 48 }, () => STONE);
  for (const p of cells) w.setBlock(...p, AIR);
  return w;
}

/**
 * The engine over `w` with nothing scheduled, what it writes and the ticks of each voxel's evaluations ('x,y,z'). `there`:
 * a class that is missing is column (0, 0)'s to give, once it answers true.
 */
function watched(
  w: SimWorld, world: StepWorld = engineWorld(w), there: (() => boolean) | null = null,
): { readonly sim: FluidSim; readonly log: TickLogEntry[]; readonly seen: Map<string, number[]> } {
  const log: TickLogEntry[] = [];
  const seen = new Map<string, number[]>();
  const sim = createFluidSim({
    world, classOf: (x, y, z) => w.classOf(x, y, z), lacked: () => (there === null ? NaN : colKey(0, 0)), decorated: () => there === null || there(),
    drain: createDrainMaps(), strict: true, drying: null,
    log: (tick, x, y, z, before, after) => { log.push({ tick, x, y, z, before, after }); },
    onEvaluate: (tick, x, y, z) => {
      const k = `${x},${y},${z}`;
      const ticks = seen.get(k);
      if (ticks === undefined) seen.set(k, [tick]);
      else ticks.push(tick);
    },
  });
  return { sim, log, seen };
}

describe('lava over water turns the water to stone (SP7e spec §10.1, §10.2)', () => {
  test('a lava fall into the open sea: the sea under it turns to stone, and lava spreads 3 blocks over up to 25 stones (S §10.5, example 3)', () => {
    const s = lavaIntoSea();
    const r = runScenario(s, 4000);
    expect(r.atRest).toBe(true);
    const stones = r.log.filter((e) => e.after === STONE << 8);
    expect(stones).toHaveLength(25);
    for (const e of stones) {
      expect([e.y, Math.abs(e.x - 1) + Math.abs(e.z) <= 3, isLavaTick(e.tick)]).toEqual([0, true, true]);
      expect(fluidType(s.world.value(e.x, 1, e.z) & 0xFF)).toBe(FLUID_LAVA);
    }
    expect(r.log.some((e) => e.after === COBBLESTONE << 8 || e.after === OBSIDIAN << 8)).toBe(false);
    expect([r.waterPetrified, contactsLeft(s.world, s.meta.box)]).toEqual([0, 0]);   // the sea is endless: not counted
  });

  test('a lava fall that ends inside water becomes cobblestone (example 3, last line)', () => {
    const w = dug([[0, 1, 0]]).setFluid(0, 2, 0, LAVA_SOURCE).setFluid(1, 1, 0, WATER_SOURCE);
    w.write(0, 1, 0, DRY | lavaByte(0, true));
    const { sim, log } = watched(w);
    sim.schedule(0, 1, 0);
    rest(sim);
    expect(log.find((e) => e.x === 0 && e.y === 1)).toMatchObject({ tick: 5, after: COBBLESTONE << 8 });
    expect(log.some((e) => e.after === STONE << 8)).toBe(false);
  });

  /** A shaft one wide, 8/8 of small lava at y 2 on 8/8 of small water at y 1. */
  function shaft(): SimWorld {
    const w = dug([[0, 1, 0], [0, 2, 0], [0, 3, 0]]);
    w.write(0, 1, 0, DRY | smallWater(8));
    w.write(0, 2, 0, DRY | lavaByte(0, false, true));
    return w;
  }

  test('small lava over small water: stone, and the count', () => {
    const w = shaft();
    const { sim, log } = watched(w);
    sim.schedule(0, 2, 0);
    rest(sim);
    expect(log.map((e) => [e.tick, e.y, e.after])).toEqual([[30, 1, STONE << 8]]);
    expect([sim.waterPetrified, byteAt(w, 0, 2, 0)]).toEqual([8, lavaByte(0, false, true)]);
  });

  test('both must be in air or in a displace state: a torch\'s water turns, a ladder\'s does not, nor water under a ladder\'s lava', () => {
    for (const [state, y, turns] of [[TORCH, 1, true], [LADDER, 1, false], [LADDER, 2, false]] as const) {
      const w = shaft();
      w.write(0, y, 0, (state << 8) | (y === 1 ? smallWater(8) : lavaByte(0, false, true)));
      const { sim, log } = watched(w);
      sim.schedule(0, 2, 0);
      rest(sim);
      expect(log.map((e) => e.after), `state ${state} at y ${y}`).toEqual(turns ? [STONE << 8] : []);
    }
  });

  test('what touches is read from the step\'s start, how much from when it is written; water that has gone is not turned', () => {
    // Beside the shaft's foot, a cell that takes from the water in the same step, before the lava's turn.
    for (const n of [8, 1]) {
      const w = shaft().setBlock(0, 0, 0, n === 8 ? STONE : AIR).setBlock(1, 1, 0, n === 8 ? AIR : STONE);
      w.write(0, 1, 0, DRY | smallWater(n));
      const { sim, log } = watched(w);
      sim.schedule(0, 1, 0, 30);
      sim.schedule(0, 2, 0, 30);
      sim.tick();
      while (sim.simTick < 30) sim.tick();
      if (n === 8) {
        expect(w.value(0, 1, 0)).toBe(STONE << 8);
        expect([sim.waterPetrified, volumeOf(byteAt(w, 1, 1, 0))]).toEqual([4, 4]);
      } else {
        // The last eighth fell in this step: the start still showed it, and nothing is written over the empty cell.
        expect([sim.waterPetrified, w.value(0, 1, 0)]).toEqual([0, DRY | lavaByte(0, false, true)]);
        expect(log.some((e) => e.after === STONE << 8)).toBe(false);
      }
    }
  });

  test('a class that is missing under the lava: it waits asleep, and the water turns when it is there', () => {
    const w = dug([[0, 2, 0]]).setFluid(0, 1, 0, WATER_SOURCE);
    let there = false;
    w.classOf = () => (there ? CLASS_FINITE : CLASS_MISSING);
    w.write(0, 2, 0, DRY | lavaByte(0, false, true));
    const { sim, log, seen } = watched(w, engineWorld(w), () => there);
    sim.schedule(0, 2, 0);
    for (let t = 0; t < 100; t++) sim.tick();
    expect([log.length, sim.parkedCount(), seen.get('0,2,0')]).toEqual([0, 1, [5, 30]]);
    there = true;
    for (let t = 0; t < 60; t++) sim.tick();
    expect([w.value(0, 1, 0), sim.waterPetrified, sim.parkedCount()]).toEqual([STONE << 8, 8, 0]);
  });

  test('a refused commit gives waterPetrified back', () => {
    const w = shaft();
    const { world, refused } = refusingWorld(w);
    const { sim } = watched(w, world);
    sim.schedule(0, 2, 0);
    while (refused() === 0 && sim.simTick < 100) sim.tick();
    expect([sim.simTick, refused(), sim.waterPetrified]).toEqual([30, 1, 0]);
    expect(byteAt(w, 0, 1, 0), 'nothing written').toBe(smallWater(8));
    rest(sim);
    expect([sim.waterPetrified, w.value(0, 1, 0)]).toEqual([8, STONE << 8]);

    // Its own share alone: a second pair, at the next step of lava's, is refused after the first was committed.
    const two = shaft().setBlock(2, 1, 0, AIR).setBlock(2, 2, 0, AIR);
    two.write(2, 1, 0, DRY | smallWater(3));
    two.write(2, 2, 0, DRY | lavaByte(0, false, true));
    const second = refusingWorld(two, 1);
    const b = watched(two, second.world).sim;
    b.schedule(0, 2, 0);
    b.schedule(2, 2, 0, 60);
    while (second.refused() === 0 && b.simTick < 100) b.tick();
    expect([b.simTick, two.value(0, 1, 0), byteAt(two, 2, 1, 0), b.waterPetrified]).toEqual([60, STONE << 8, smallWater(3), 8]);
    rest(b);
    expect([two.value(2, 1, 0), b.waterPetrified]).toEqual([STONE << 8, 11]);
  });
});

describe('water wins a dry voxel (SP7e spec §10.2)', () => {
  /**
   * `lavaBesideStream`'s corridor (x 3) beside a stream from x 1 to its fall at x 5, 8/8 to the bottom: no room there for
   * small water, so what is woken spreads.
   */
  function fullStream(): SimWorld {
    const w = dug([...voxels([2, 1, 0, 6, 2, 1]), ...voxels([5, -2, 0, 6, 1, 1]), ...voxels([3, 1, -2, 4, 2, 0])])
      .setFluid(1, 1, 0, WATER_SOURCE).setFluid(3, 1, -4, LAVA_SOURCE);
    w.generate();
    return w;
  }

  test('lava reaches a small stream nobody has touched: it enters the dry side, is cobblestone at most 5 ticks later, and the stream runs on (example 5)', () => {
    const s = lavaBesideStream();
    const drop = (): number[] => [0, -1, -2].map((y) => eighthsAt(s.world, 6, y, 0));
    const before = finiteEighths(s.world, s.meta.box);
    expect(drop()).toEqual([0, 0, 0]);
    const r = runScenario(s, 4000);
    const at = r.log.filter((e) => e.x === 3 && e.y === 1 && e.z === -1);
    expect(at.map((e) => [e.tick, e.after])).toEqual([[90, lavaByte(6)], [95, COBBLESTONE << 8]]);
    expect(r.atRest).toBe(true);
    // The drop that the generated stream does not reach fills an eighth a water step, still long after the stone.
    expect(drop(), 'the stream has run on').toEqual([8, 8, 8]);
    expect(r.log.filter((e) => e.x === 6 && e.y === 0).at(-1)!.tick).toBe(120);
    expect(finiteEighths(s.world, s.meta.box)).toBe(before);
    expect(contactsLeft(s.world, s.meta.box)).toBe(0);
  });

  test('a stream whose drop is full takes the dry side itself, and the lava hardens beside it', () => {
    const w = fullStream();
    w.classOf = (x, y, z) => (fluidType(w.generated(x, y, z) & 0xFF) === FLUID_WATER ? CLASS_FINITE : CLASS_PERMANENT);
    const before = finiteEighths(w, bandOf(w));
    // Opened with nothing woken but the lava: the water's plan alone holds it back.
    w.write(3, 1, -3, DRY);
    const { sim, log } = watched(w);
    sim.schedule(3, 1, -3);
    rest(sim, 1000);
    const at = log.filter((e) => e.x === 3 && e.y === 1 && e.z === -1);
    expect([at[0]!.tick, fluidType(at[0]!.after & 0xFF)]).toEqual([95, FLUID_WATER]);
    expect(at.some((e) => fluidType(e.after & 0xFF) === FLUID_LAVA)).toBe(false);
    expect(w.value(3, 1, -2)).toBe(COBBLESTONE << 8);
    expect([finiteEighths(w, bandOf(w)), contactsLeft(w, bandOf(w))]).toEqual([before, 0]);
  });

  test('a gap between endless lava and endless water fills with water, and the lava beside it hardens', () => {
    const s = gapBetween();
    const r = runScenario(s, 2000);
    const at = (x: number): TickLogEntry[] => r.log.filter((e) => e.x === x && e.y === 1 && e.z === 0);
    expect(at(0).map((e) => [e.tick, e.after])).toEqual([[5, packFluid(FLUID_WATER, 1)]]);
    expect(at(-1).map((e) => [e.tick, e.after])).toEqual([[10, OBSIDIAN << 8]]);
    expect(r.atRest).toBe(true);
  });

  test('small lava does not fall or share into a voxel that small water would enter; it asks again and comes to rest', () => {
    // The water at x 1 and the lava at x −1 or over the cell; and the same with the water due after the lava's step.
    for (const from of ['side', 'above'] as const) {
      for (const both of [true, false]) {
        const [lx, ly] = from === 'side' ? [-1, 1] as const : [0, 2] as const;
        const w = dug([[0, 1, 0], [1, 1, 0], [lx, ly, 0]]);
        const { sim, log } = watched(w);
        while (sim.simTick < 28) sim.tick();
        w.write(lx, ly, 0, DRY | lavaByte(0, false, true));
        w.write(1, 1, 0, DRY | smallWater(8));
        sim.schedule(lx, ly, 0);
        if (both) sim.schedule(1, 1, 0);
        rest(sim, 172);
        const name = `${from}, ${both}`;
        const cell = log.filter((e) => e.x === 0 && e.y === 1);
        expect([cell[0]!.tick, fluidType(cell[0]!.after & 0xFF)], name).toEqual([both ? 30 : 35, FLUID_WATER]);
        expect(cell.some((e) => fluidType(e.after & 0xFF) === FLUID_LAVA), name).toBe(false);
        // Beside the water the lava hardens; over it, it turns the water to stone, but not in the step in which it came.
        if (from === 'side') expect([w.value(-1, 1, 0), sim.lavaHardened], name).toEqual([OBSIDIAN << 8, 8]);
        else expect([w.value(0, 1, 0), cell.at(-1)!.tick, sim.waterPetrified, byteAt(w, 0, 2, 0)], name).toEqual([STONE << 8, 60, 4, lavaByte(0, false, true)]);
        expect(contactsLeft(w, bandOf(w)), name).toBe(0);
      }
    }
  });

  test('lava held back from one side gives to the others', () => {
    // Small lava at x 0 between a cell at x 1, which the water at x 2 would enter, and an open one at x −1.
    const w = dug([[-1, 1, 0], [0, 1, 0], [1, 1, 0], [2, 1, 0]]);
    w.write(0, 1, 0, DRY | lavaByte(0, false, true));
    w.write(2, 1, 0, DRY | smallWater(8));
    const { sim, log } = watched(w);
    sim.schedule(0, 1, 0);
    while (sim.simTick < 30) sim.tick();
    expect(log.map((e) => [e.x, e.after])).toEqual([[-1, lavaByte(4, false, true)], [0, lavaByte(4, false, true)]]);
    rest(sim);
    expect(log.some((e) => e.x === 1 && fluidType(e.after & 0xFF) === FLUID_LAVA)).toBe(false);
    expect(contactsLeft(w, bandOf(w))).toBe(0);
  });

  test('water at rest over the dry voxel falls into it first', () => {
    // Nobody woke the water: a stone under it went without a wake-up.
    const w = dug([[0, 1, 0], [0, 2, 0]]).setFluid(-1, 1, 0, LAVA_SOURCE);
    w.write(0, 2, 0, DRY | smallWater(8));
    const { sim, log } = watched(w);
    sim.schedule(0, 1, 0, 30);
    rest(sim);
    expect(log.map((e) => [e.tick, e.x, e.y, e.after])).toEqual([
      [35, 0, 1, smallWater(8)], [35, 0, 2, DRY], [40, -1, 1, OBSIDIAN << 8],
    ]);
  });

  test('an eighth that the drain map leads into the dry voxel comes first', () => {
    const w = dug([[0, 1, 0], [0, 0, 0], [1, 1, 0]]).setFluid(-1, 1, 0, LAVA_SOURCE);
    w.write(1, 1, 0, DRY | smallWater(1));
    const { sim, log } = watched(w);
    sim.schedule(0, 1, 0, 30);
    rest(sim);
    expect(log[0]).toMatchObject({ tick: 35, x: 0, y: 1, after: smallWater(1) });
    expect(contactsLeft(w, bandOf(w))).toBe(0);
  });

  test('water that gives only elsewhere, or that endless water is about to replace, holds nothing back', () => {
    for (const how of ['elsewhere', 'replaced'] as const) {
      const w = dug([[0, 1, 0], [1, 1, 0], [2, 1, 0]]).setFluid(-1, 1, 0, LAVA_SOURCE);
      // A drop at x 2; or an endless source there, whose first level is more than the 3/8 at x 1.
      if (how === 'elsewhere') w.setBlock(2, 0, 0, AIR);
      else w.setFluid(2, 1, 0, WATER_SOURCE);
      w.write(1, 1, 0, DRY | smallWater(how === 'elsewhere' ? 8 : 3));
      const { sim, log } = watched(w);
      sim.schedule(0, 1, 0, 30);
      rest(sim);
      expect(log.filter((e) => e.x === 0).slice(0, 2).map((e) => [e.tick, e.after]), how).toEqual([[30, lavaByte(2)], [35, COBBLESTONE << 8]]);
      expect(contactsLeft(w, bandOf(w)), how).toBe(0);
    }
  });

  test('the water taken away before it came: the lava held back asks again by itself', () => {
    const w = dug([[-1, 1, 0], [0, 1, 0], [1, 1, 0]]);
    w.write(-1, 1, 0, DRY | lavaByte(0, false, true));
    w.write(1, 1, 0, DRY | smallWater(8));
    const { sim, log } = watched(w);
    sim.schedule(-1, 1, 0);
    while (sim.simTick < 32) sim.tick();
    expect(log).toEqual([]);
    applyScenarioEdit(w, sim, { x: 1, y: 1, z: 0, op: 'set', value: STONE << 8, expect: DRY | smallWater(8), still: true });
    rest(sim);
    expect(log.map((e) => [e.tick, e.x, e.after])).toEqual([[60, 0, lavaByte(4, false, true)], [60, -1, lavaByte(4, false, true)]]);
  });

  test('small lava leaves a dry voxel to the endless water that is offered to it', () => {
    // The gap was opened with nothing scheduled but the lava, over it or beside it.
    for (const [lx, ly] of [[-1, 1], [0, 2]] as const) {
      const w = dug([[0, 1, 0], [lx, ly, 0]]).setFluid(1, 1, 0, WATER_SOURCE);
      w.write(lx, ly, 0, DRY | lavaByte(0, false, true));
      const { sim, log } = watched(w);
      sim.schedule(lx, ly, 0, 30);
      rest(sim);
      expect(log.find((e) => e.x === 0 && e.y === 1), `${lx},${ly}`).toMatchObject({ tick: 35, after: packFluid(FLUID_WATER, 1) });
      expect(contactsLeft(w, bandOf(w))).toBe(0);
    }
  });

  test('lava beside a small generated stream that nobody woke comes to rest', () => {
    // Opened by a click, which wakes the water in reach too, or with nothing woken but the lava.
    for (const click of [true, false]) {
      const s = lavaBesideStream(true);
      const w = s.world;
      for (const x of [2, 3, 4]) expect(byteAt(w, x, 1, -1), `x ${x}`).toBe(NO_FLUID);
      const { sim, log, seen } = watched(w);
      if (click) applyScenarioEdit(w, sim, s.edits[0]![0]!);
      else {
        w.write(3, 1, -3, DRY);
        sim.schedule(3, 1, -3);
      }
      rest(sim, 4000);
      expect(sim.parkedCount()).toBe(0);
      expect(log.filter((e) => e.x === 3 && e.y === 1 && e.z === -1).map((e) => [e.tick, e.after])).toEqual([[90, lavaByte(6)], [95, COBBLESTONE << 8]]);
      let lava = 0;
      for (const [x, y, z] of band(w)) {
        if (fluidType(byteAt(w, x, y, z)) !== FLUID_LAVA) continue;
        lava++;
        const last = log.filter((e) => e.x === x && e.y === y && e.z === z).at(-1)?.tick ?? 0;
        expect((seen.get(`${x},${y},${z}`) ?? []).filter((t) => t > last).length, `${x},${y},${z}`).toBeLessThanOrEqual(20);
      }
      expect(lava).toBe(3);
      expect(contactsLeft(w, s.meta.box)).toBe(0);
    }
  });

  test('water in a column that does not tick holds nothing back', () => {
    // Column (0, 0) ends at x 15; the water stands in the next one.
    const run = (r: number): { readonly w: SimWorld; readonly at: TickLogEntry[] } => {
      const w = dug([[15, 1, 0], [16, 1, 0]]).setFluid(14, 1, 0, LAVA_SOURCE);
      w.write(16, 1, 0, DRY | smallWater(8));
      const { sim, log } = watched(w);
      sim.setDisc(0, 0, r);
      sim.schedule(15, 1, 0, 30);
      while (sim.simTick < 100) sim.tick();
      return { w, at: log.filter((e) => e.x === 15) };
    };
    const alone = run(0);
    expect(alone.at.map((e) => [e.tick, e.after])).toEqual([[30, lavaByte(2)], [35, COBBLESTONE << 8]]);
    expect(byteAt(alone.w, 16, 1, 0)).toBe(smallWater(8));
    expect(fluidType(run(4).at[0]!.after & 0xFF)).toBe(FLUID_WATER);
  });

  test('a dry voxel whose own column does not tick is not kept for endless water', () => {
    // Small lava at x 15; the cell at x 16 would take its water only once its column ticks.
    const w = dug([[15, 1, 0], [16, 1, 0]]).setFluid(17, 1, 0, WATER_SOURCE);
    w.write(15, 1, 0, DRY | lavaByte(0, false, true));
    const { sim, log } = watched(w);
    sim.setDisc(0, 0, 0);
    sim.schedule(15, 1, 0);
    rest(sim, 200);
    expect(log.map((e) => [e.tick, e.x, e.after])).toEqual([[30, 16, lavaByte(4, false, true)], [30, 15, lavaByte(4, false, true)]]);
    sim.setDisc(0, 0, 4);
    rest(sim);
    expect(w.value(16, 1, 0)).toBe(OBSIDIAN << 8);
    expect(contactsLeft(w, bandOf(w))).toBe(0);
  });

  test('a class that decides it is missing: the lava sleeps, and goes on when it is there', () => {
    for (const small of [false, true]) {
      for (const c of [CLASS_FINITE, CLASS_PERMANENT]) {
        const s = gapBetween();
        const w = s.world;
        if (small) w.write(-1, 1, 0, DRY | lavaByte(0, false, true));
        let there = false;
        w.classOf = (x) => (x !== 1 ? CLASS_PERMANENT : there ? c : CLASS_MISSING);
        const { sim, log, seen } = watched(w, engineWorld(w), () => there);
        applyScenarioEdit(w, sim, s.edits[0]![0]!);
        for (let t = 0; t < 100; t++) sim.tick();
        const name = `small ${small}, class ${c}`;
        expect(log, name).toEqual([]);
        expect(sim.parkedCount(), name).toBeGreaterThan(0);
        for (const [at, ticks] of seen) expect(ticks.length, `${name}, ${at}`).toBeLessThanOrEqual(4);
        there = true;
        for (let t = 0; t < 400; t++) sim.tick();
        expect([sim.pendingCount(), sim.parkedCount(), contactsLeft(w, s.meta.box)], name).toEqual([0, 0, 0]);
        expect(log.some((e) => e.x === 0 && fluidType(e.after & 0xFF) === FLUID_LAVA), name).toBe(false);
      }
    }
  });

  test('what the water beside the voxel would do hangs on a missing class: nothing is written until it is there', () => {
    // The dry voxel is (0, 1, 0), the lava at x −1. What is missing: where the water at x 1 would fall to; what it would be
    // replaced by; the water generated in the dry voxel itself, whose byte the endless water would write.
    const worlds = {
      below: () => dug([[0, 1, 0], [1, 1, 0]]).setFluid(1, 0, 0, WATER_SOURCE),
      pull: () => dug([[0, 1, 0], [1, 1, 0]]).setFluid(2, 1, 0, WATER_SOURCE),
      own: () => {
        const w = dug([[0, 1, 0]]).setFluid(1, 1, 0, WATER_SOURCE);
        w.generate();
        w.write(0, 1, 0, DRY);
        return w;
      },
    };
    for (const [name, make] of Object.entries(worlds)) {
      const w = make();
      let there = false;
      const lacks = name === 'below' ? [1, 0] : name === 'pull' ? [2, 1] : [0, 1];
      w.classOf = (x, y) => (x === lacks[0] && y === lacks[1] && !there ? CLASS_MISSING : name === 'own' && x === 0 ? CLASS_FINITE : CLASS_PERMANENT);
      w.write(-1, 1, 0, DRY | lavaByte(0, false, true));
      if (name !== 'own') w.write(1, 1, 0, DRY | smallWater(3));
      const { sim, log, seen } = watched(w, engineWorld(w), () => there);
      sim.schedule(-1, 1, 0);
      for (let t = 0; t < 100; t++) sim.tick();
      expect([log.length, sim.parkedCount(), seen.get('-1,1,0')], name).toEqual([0, 1, [5, 30]]);
      there = true;
      for (let t = 0; t < 300; t++) sim.tick();
      expect(log.length, name).toBeGreaterThan(0);
      expect([sim.pendingCount(), sim.parkedCount(), contactsLeft(w, bandOf(w))], name).toEqual([0, 0, 0]);
    }
  });

  test('a stream of a missing class beside the voxel: endless lava waits asleep for it', () => {
    // Endless, the stream passes the dry side; small, over its full fall, it would take it (the test above).
    for (const c of [CLASS_FINITE, CLASS_PERMANENT]) {
      const w = fullStream();
      let there = false;
      w.classOf = (x, y, z) => (fluidType(w.generated(x, y, z) & 0xFF) !== FLUID_WATER ? CLASS_PERMANENT : there ? c : CLASS_MISSING);
      w.write(3, 1, -3, DRY);
      const { sim, log, seen } = watched(w, engineWorld(w), () => there);
      sim.schedule(3, 1, -3);
      for (let t = 0; t < 300; t++) sim.tick();
      expect(log.map((e) => [e.tick, e.z]), `class ${c}`).toEqual([[30, -3], [60, -2]]);
      // The dry voxel and the water beside it, which the dry one's own look at its neighbours woke.
      expect([sim.pendingCount(), sim.parkedCount(), seen.get('3,1,-1')!.length <= 4], `class ${c}`).toEqual([0, 2, true]);
      there = true;
      for (let t = 0; t < 400; t++) sim.tick();
      const first = log.find((e) => e.x === 3 && e.y === 1 && e.z === -1)!;
      expect(fluidType(first.after & 0xFF), `class ${c}`).toBe(c === CLASS_FINITE ? FLUID_WATER : FLUID_LAVA);
      expect([sim.pendingCount(), sim.parkedCount(), contactsLeft(w, bandOf(w))], `class ${c}`).toEqual([0, 0, 0]);
    }
  });
});
