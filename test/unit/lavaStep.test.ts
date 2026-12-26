/**
 * Endless lava in the sim (SP7e spec §9.3, §9.2; `src/sim/lavaStep.ts`): it flows, falls and recedes by the local rule with
 * lava's numbers, on lava's steps alone, to the state the generator makes; what it does with small lava, with water, with
 * a class that is missing and with a refused commit.
 */
import { describe, expect, test } from 'vitest';
import { createDrainMaps } from '../../src/sim/drainMap';
import { NO_ENTRY } from '../../src/sim/diffStore';
import { createFluidSim, isLavaTick, type StepWorld } from '../../src/sim/fluidSim';
import { CLASS_FINITE, CLASS_MISSING, CLASS_PERMANENT } from '../../src/sim/permanence';
import { FLUID_LAVA, FLUID_WATER, fluidType, LAVA_SOURCE, NO_FLUID, WATER_SOURCE } from '../../src/world/blocks/fluid';
import { AIR, STONE } from '../../src/world/blocks/index';
import { band, endlessPlane, lavaBreakAndPlug, lavaByte, lavaHill, rest } from '../harness/lavaScenarios';
import { applyScenarioEdit, bandOf, createScenarioSim, engineWorld, runScenario, type SimScenario } from '../harness/simScenarios';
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
