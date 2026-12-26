/**
 * Lava in the sim (SP7e spec §9.2-§9.4; `src/sim/lavaStep.ts`). Endless lava flows, falls and recedes by the local rule
 * with lava's numbers, on lava's steps alone, to the state the generator makes; what it does with small lava, with water,
 * with a class that is missing and with a refused commit. Small lava falls, shares by eighths and rests: `planLava` by
 * itself, over random boxes too, and the spec's worked examples on the engine.
 */
import { describe, expect, test } from 'vitest';
import { createDrainMaps } from '../../src/sim/drainMap';
import { NO_ENTRY } from '../../src/sim/diffStore';
import { createFluidSim, isLavaTick, type FluidSim, type StepWorld } from '../../src/sim/fluidSim';
import { planLava } from '../../src/sim/lavaStep';
import { CLASS_FINITE, CLASS_MISSING, CLASS_PERMANENT } from '../../src/sim/permanence';
import { FLUID_LAVA, FLUID_WATER, fluidType, LAVA_SOURCE, NO_FLUID, volumeOf, WATER_SOURCE } from '../../src/world/blocks/fluid';
import { AIR, STONE } from '../../src/world/blocks/index';
import {
  band, endlessPlane, lavaBreakAndPlug, lavaByte, lavaHill, rest, smallLavaOnPlain, smallLavaOnStep, smallPoolOverShaft, smallRowOpened,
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

/** `engineWorld(w)` staging a step's writes until `endTick`; the first commit that has any is refused, and they are dropped. */
function refusingWorld(w: SimWorld): { world: StepWorld; refused(): number } {
  const base = engineWorld(w);
  const staged = new Map<string, readonly [number, number, number, number]>();
  let refused = 0;
  const world: StepWorld = {
    ...base,
    value: (x, y, z) => staged.get(`${x},${y},${z}`)?.[3] ?? base.value(x, y, z),
    write: (x, y, z, value) => { staged.set(`${x},${y},${z}`, [x, y, z, value]); },
    endTick: () => {
      const refuse = refused === 0 && staged.size > 0;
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
    const sim = createScenarioSim(s);
    // The scenario's edit reads no class: nothing generated stood in the hole.
    applyScenarioEdit(w, sim, s.edits[0]![0]!);
    for (let t = 0; t < 100; t++) sim.tick();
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
