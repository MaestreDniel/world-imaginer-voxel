/**
 * SP7e's lava fixtures over `simWorld.ts` (spec §6.4, §9): `lavaPool`, a pool of endless lava in rock with a box inside it
 * to cut, and `cutBoxOf`, the page's Cut of that box by the sim's rules between two ticks (`returnReadOf` its read); and
 * lava that flows (§9.3): `lavaHill`, whose bank `lavaBreakAndPlug` opens and closes, and `endlessPlane`; and §9.4's worked
 * examples of small lava: `smallLavaOnPlain`, `smallLavaOnStep`, `smallRowOpened` and `smallPoolOverShaft`.
 */
import { editedValue, returnRules } from '../../src/sim/edits';
import { fluidReturns, springOwnVoxel, type GeneratedRead, type ReturnRead } from '../../src/sim/fluidReturn';
import type { FluidSim } from '../../src/sim/fluidSim';
import { CLASS_FINITE } from '../../src/sim/permanence';
import { cutBatch } from '../../src/ui/world/pasteBatch';
import { FLUID_LAVA, LAVA_SOURCE, packFluid } from '../../src/world/blocks/fluid';
import { AIR, GLASS, STONE } from '../../src/world/blocks/index';
import { bandOf, voxelKey, type ScenarioBox, type SimScenario } from './simScenarios';
import { createSimWorld, type SimWorld } from './simWorld';

/** The voxels of `box`, y ascending, then z, then x (a `copy` reply's order). */
export function* voxels([x0, y0, z0, x1, y1, z1]: ScenarioBox): Generator<readonly [x: number, y: number, z: number]> {
  for (let y = y0; y < y1; y++) for (let z = z0; z < z1; z++) for (let x = x0; x < x1; x++) yield [x, y, z];
}

/** The voxels of `w`'s whole band, in `voxels`' order. */
export const band = (w: SimWorld): Generator<readonly [x: number, y: number, z: number]> => voxels(bandOf(w));

/** Ticks `sim` until nothing is pending; throws past `max` ticks. */
export function rest(sim: FluidSim, max = 2000): void {
  for (let n = 0; sim.pendingCount() > 0; n++) {
    if (n === max) throw new Error(`rest: ${sim.pendingCount()} still pending after ${max} ticks`);
    sim.tick();
  }
}

/** Lava's byte at `level`; `small`, with bit 7. */
export const lavaByte = (level: number, falling = false, small = false): number => packFluid(FLUID_LAVA, level, falling, false, small);

/**
 * A stone floor (y ≤ 0); a hill x ≤ −1, y 1 … 4; a bank block column at x 0, y 3 … 4, with nothing under it; an endless
 * pool of 9 sources at y 3.
 */
export function lavaHill(): SimWorld {
  const w = createSimWorld({ x0: -16, y0: -4, z0: -16, w: 32, h: 24, d: 32 }, (y) => (y <= 0 ? STONE : AIR));
  for (let z = -16; z < 16; z++) {
    for (let y = 1; y <= 4; y++) for (let x = -16; x <= -1; x++) w.setBlock(x, y, z, STONE);
    for (let y = 3; y <= 4; y++) w.setBlock(0, y, z, STONE);
  }
  for (let z = -1; z <= 1; z++) for (let x = -3; x <= -1; x++) w.setBlock(x, 3, z, AIR).setFluid(x, 3, z, LAVA_SOURCE);
  w.generate();
  return w;
}

/** `lavaHill`, its bank block (0, 3, 0) broken by a click; at rest, the stone put back. */
export function lavaBreakAndPlug(): SimScenario {
  const world = lavaHill();
  const at = { x: 0, y: 3, z: 0, op: 'set', looseFluid: true } as const;
  return {
    name: 'lavaBreakAndPlug', world, seeds: [], meta: { box: bandOf(world) },
    edits: [
      [{ ...at, value: AIR << 8, expect: STONE << 8 }],
      [{ ...at, value: STONE << 8, expect: (AIR << 8) | lavaByte(2) }],
    ],
  };
}

/** `lavaHill`'s bare floor with one endless source at (0, 1, 0): generated its radius-3 diamond, current the source alone. */
export function endlessPlane(): SimScenario {
  const world = createSimWorld({ x0: -16, y0: -4, z0: -16, w: 32, h: 24, d: 32 }, (y) => (y <= 0 ? STONE : AIR)).setFluid(0, 1, 0, LAVA_SOURCE);
  world.generate();
  world.clearFlows();
  return { name: 'endlessPlane', world, edits: [], seeds: [[0, 1, 0]], meta: { box: bandOf(world) } };
}

/** A bucket's 8/8 of small lava at (0, 1, 0) of `world`, at tick 0 (a pasted source is written small). */
function smallLavaAt(name: string, world: SimWorld): SimScenario {
  return { name, world, seeds: [], meta: { box: bandOf(world) }, edits: [[{ x: 0, y: 1, z: 0, op: 'set', value: LAVA_SOURCE, expect: 0, still: true }]] };
}

/** A bucket of small lava on a stone plane (y ≤ 0). */
export function smallLavaOnPlain(): SimScenario {
  return smallLavaAt('smallLavaOnPlain', createSimWorld({ x0: -16, y0: -4, z0: -16, w: 32, h: 24, d: 32 }, (y) => (y <= 0 ? STONE : AIR)));
}

/** A bucket of small lava on the edge of a step: the floor under x ≥ 1 one block lower. */
export function smallLavaOnStep(): SimScenario {
  const w = createSimWorld({ x0: -16, y0: -4, z0: -16, w: 32, h: 24, d: 32 }, (y) => (y <= 0 ? STONE : AIR));
  for (let z = -16; z < 16; z++) for (let x = 1; x < 16; x++) w.setBlock(x, 0, z, AIR);
  return smallLavaAt('smallLavaOnStep', w);
}

/** Generated small lava in rock from y −24 on, sources in `pool`, its shaft open; `(x, y, z)`, the stone over the shaft, broken. */
function smallPoolBroken(name: string, pool: ScenarioBox, shaft: ScenarioBox, x: number, y: number, z: number): SimScenario {
  const world = createSimWorld({ x0: -16, y0: -24, z0: -16, w: 32, h: 32, d: 32 }, () => STONE);
  for (const p of voxels(pool)) world.setFluid(...p, LAVA_SOURCE);
  for (const p of voxels(shaft)) world.setBlock(...p, AIR);
  world.generate();
  world.classOf = () => CLASS_FINITE;
  return {
    name, world, seeds: [], meta: { box: bandOf(world) },
    edits: [[{ x, y, z, op: 'set', value: AIR << 8, expect: STONE << 8, looseFluid: true }]],
  };
}

/** A trench of 8 full cells (x 0 … 7, y 1), the stone at its west end broken over a shaft of 4 cells (y 0 … −3). */
export const smallRowOpened = (): SimScenario => smallPoolBroken('smallRowOpened', [0, 1, 0, 8, 2, 1], [-1, -3, 0, 0, 1, 1], -1, 1, 0);

/** A pool of 3 × 3 × 2 (y 1 … 2), its floor broken in the middle over a shaft of 20 cells (y −1 … −20). */
export const smallPoolOverShaft = (): SimScenario => smallPoolBroken('smallPoolOverShaft', [-1, 1, -1, 2, 3, 2], [0, -20, 0, 1, 0, 1], 0, 0, 0);

/**
 * A pool of 24 × 12 × 24 generated lava sources (x, z −12 … 11, y −12 … −1) in a world of stone, endless (the world's
 * default class), and a `box` of 16 × 8 × 16 inside it (x, z −8 … 7, y −10 … −3). `walled` puts glass in every voxel
 * that touches the box from outside, over the generated lava there.
 */
export function lavaPool(walled: boolean): { world: SimWorld; box: ScenarioBox } {
  const world = createSimWorld({ x0: -16, y0: -16, z0: -16, w: 32, h: 20, d: 32 }, () => STONE);
  for (const [x, y, z] of voxels([-12, -12, -12, 12, 0, 12])) world.setFluid(x, y, z, LAVA_SOURCE);
  world.generate();
  const box: ScenarioBox = [-8, -10, -8, 8, -2, 8];
  if (walled) {
    const [x0, y0, z0, x1, y1, z1] = box;
    for (const [x, y, z] of voxels([x0 - 1, y0 - 1, z0 - 1, x1 + 1, y1 + 1, z1 + 1])) {
      const out = [x < x0 || x >= x1, y < y0 || y >= y1, z < z0 || z >= z1].filter(Boolean).length;
      if (out === 1) world.write(x, y, z, GLASS << 8);
    }
  }
  return { world, box };
}

/**
 * What `fluidReturns` reads over `world` for a batch that leaves cell k of `cells` at `left(k)`, as `applyEdits` hands
 * it; the classes are `standingClass`'s.
 */
export function returnReadOf(
  world: SimWorld, cells: readonly (readonly [x: number, y: number, z: number])[], left: (k: number) => number, standingClass: ReturnRead['standingClass'],
): ReturnRead {
  const inBatch = new Map(cells.map((p, k) => [voxelKey(...p), left(k)]));
  const g: GeneratedRead = { value: (x, y, z) => world.generated(x, y, z), cave: (x, y, z) => world.proto.cave(x, y, z) };
  return {
    value: (x, y, z) => inBatch.get(voxelKey(x, y, z)) ?? world.value(x, y, z),
    generated: g.value,
    ownSpring: (x, y, z) => springOwnVoxel(g, x, y, z),
    standingClass,
  };
}

/**
 * The page's Cut of `box` over what `world` holds now, between two ticks, as `applyEdits` runs it: `cutBatch`, each
 * edit's value (`editedValue`), the fluid that comes back over the whole batch (`returnRules`, `fluidReturns`, the
 * classes `world.classOf`'s), then what the changed voxels wake (`FluidSim.editedBatch`). Answers how many cells changed;
 * a refusal throws.
 */
export function cutBoxOf(world: SimWorld, sim: FluidSim, box: ScenarioBox): number {
  const [x0, y0, z0, x1, y1, z1] = box;
  const cells = [...voxels(box)];
  const edits = cutBatch(
    { x0, y0, z0, w: x1 - x0, h: y1 - y0, d: z1 - z0 },
    Uint32Array.from(cells, (p) => world.value(...p)), Uint32Array.from(cells, (p) => world.generated(...p)),
  );
  if (!Array.isArray(edits)) throw new Error(`cutBoxOf: refused, '${edits.why}'`);
  const axis = (ks: readonly number[], a: 'x' | 'y' | 'z'): Int32Array => Int32Array.from(ks, (k) => edits[k]![a]);
  const before = edits.map((e) => world.value(e.x, e.y, e.z));
  const written = edits.map((e, k) => editedValue(e, before[k]!, world.generated(e.x, e.y, e.z)));
  if (written.includes(-1)) throw new Error('cutBoxOf: refused, \'changed\'');
  const rules = edits.map((e, k) => returnRules(e, written[k]!, world.generated(e.x, e.y, e.z)));
  const ks = edits.flatMap((_, k) => (rules[k] === 0 ? [] : [k]));
  const back = fluidReturns(
    { n: ks.length, x: axis(ks, 'x'), y: axis(ks, 'y'), z: axis(ks, 'z'), rules: Uint8Array.from(ks, (k) => rules[k]!) },
    returnReadOf(world, edits.map((e) => [e.x, e.y, e.z] as const), (k) => written[k]!, (x, y, z) => world.classOf(x, y, z)),
  );
  if (back === 'regenerating') throw new Error('cutBoxOf: refused, \'regenerating\'');
  ks.forEach((k, i) => { if (back[i] === 1) written[k] = world.generated(edits[k]!.x, edits[k]!.y, edits[k]!.z); });
  const changed = edits.flatMap((_, k) => (written[k] === before[k] ? [] : [k]));
  for (const k of changed) world.write(edits[k]!.x, edits[k]!.y, edits[k]!.z, written[k]!);
  if (changed.length > 0) {
    sim.editedBatch({
      n: changed.length, x: axis(changed, 'x'), y: axis(changed, 'y'), z: axis(changed, 'z'), before: Uint32Array.from(changed, (k) => before[k]!),
    });
  }
  return changed.length;
}
