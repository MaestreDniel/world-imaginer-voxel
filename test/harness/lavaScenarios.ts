/**
 * SP7e's lava fixtures over `simWorld.ts` (spec §6.4, §9): `lavaPool`, a pool of endless lava in rock with a box inside it
 * to cut, and `cutBoxOf`, the page's Cut of that box by the sim's rules between two ticks (`returnReadOf` its read); and
 * lava that flows (§9.3): `lavaHill`, whose bank `lavaBreakAndPlug` opens and closes, and `endlessPlane`; and §9.4's worked
 * examples of small lava: `smallLavaOnPlain`, `smallLavaOnStep`, `smallRowOpened` and `smallPoolOverShaft`; and lava
 * beside water (§10): `bucketPair`, `bucketOnPool`, `streamIntoLake` and `contactGroup`, with `contactsLeft`, the lava
 * that could still react; lava over water, `lavaOverWater` and `lavaIntoSea`; a dry voxel that both reach,
 * `lavaBesideStream` and `gapBetween`; small lava that endless lava takes in, `lavaOnEndless`; and a spring's stream
 * beside water that fills every place of the queue, `floodBesideLava` (§9.7).
 *
 * `LAVA_FIXTURES` are the ones F1 reads (§15; `lavaSim.metric.ts`), each run by `runLava`, and `naturalContactRock` and
 * `naturalBank` are the rock between water and lava and the endless pool's bank of the generated world, on
 * `DT1_LAVA_REGION`, that F1 cuts, copies and breaks at. `naturalContact` is the lava beside water of a world without
 * contact rock (SP8b1 spec §4.8).
 */
import { HEIGHT, MIN_Y } from '../../src/core/constants';
import { editedValue, generatedAt, returnRules } from '../../src/sim/edits';
import { fluidReturns, type ReturnRead } from '../../src/sim/fluidReturn';
import type { FluidSim } from '../../src/sim/fluidSim';
import { CLASS_FINITE, CLASS_PERMANENT } from '../../src/sim/permanence';
import { cutBatch } from '../../src/ui/world/pasteBatch';
import { FLUID_LAVA, FLUID_WATER, fluidType, LAVA_SOURCE, packFluid, WATER_SOURCE } from '../../src/world/blocks/fluid';
import { isPassable } from '../../src/world/blocks/fluidRules';
import { AIR, COBBLESTONE, FLUID_MODE, GLASS, OBSIDIAN, STONE } from '../../src/world/blocks/index';
import { FLUID_MODE_DISPLACE } from '../../src/world/blocks/kinds';
import type { ColumnView } from '../../src/world/store/api';
import { bandOf, runScenario, voxelKey, type ScenarioBox, type ScenarioRun, type SimScenario, type StoreSimRun } from './simScenarios';
import { createSimWorld, worldReturnRead, type SimWorld } from './simWorld';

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

/** Whether value v holds fluid `type` that reacts (SP7e spec §10.1): in air or in a `displace` state. */
const reacts = (v: number, type: number): boolean =>
  v >= 0 && fluidType(v & 0xFF) === type && (v >> 8 === AIR || FLUID_MODE[v >> 8] === FLUID_MODE_DISPLACE);

/** The lava voxels of `box` that may react and have water that may beside, above or right below them. */
export function contactsLeft(w: { value(x: number, y: number, z: number): number }, box: ScenarioBox): number {
  let n = 0;
  for (const [x, y, z] of voxels(box)) {
    if (!reacts(w.value(x, y, z), FLUID_LAVA)) continue;
    const near = [[x - 1, y, z], [x + 1, y, z], [x, y, z - 1], [x, y, z + 1], [x, y + 1, z], [x, y - 1, z]] as const;
    if (near.some((p) => reacts(w.value(...p), FLUID_WATER))) n++;
  }
  return n;
}

/** A bucket's 8/8 of small water at (x, 1, 0) where air stands. */
const waterAt = (x: number): SimScenario['edits'][number][number] => ({ x, y: 1, z: 0, op: 'set', value: WATER_SOURCE, expect: 0, still: true });

/** `smallLavaOnPlain` with a bucket of water beside it, at (1, 1, 0), in the same edit step. */
export function bucketPair(): SimScenario {
  const s = smallLavaOnPlain();
  return { ...s, name: 'bucketPair', edits: [[...s.edits[0]!, waterAt(1)]] };
}

/** A shaft one wide in stone (y 1 … 2, x and z 0), a bucket of water poured at its foot and one of lava on it, in one edit step. */
export function lavaOverWater(): SimScenario {
  const world = createSimWorld({ x0: -16, y0: -4, z0: -16, w: 32, h: 24, d: 32 }, (y) => (y <= 2 ? STONE : AIR));
  world.setBlock(0, 1, 0, AIR).setBlock(0, 2, 0, AIR).generate();
  return { name: 'lavaOverWater', world, seeds: [], meta: { box: bandOf(world) }, edits: [[waterAt(0), { ...waterAt(0), y: 2, value: LAVA_SOURCE }]] };
}

/**
 * An endless source at (0, 1, 0) on a stone plane, its radius-3 diamond round it, and two buckets of small lava: one over
 * the source, which falls into it whole, and one on the diamond's tip at (3, 1, 0), whose last 2/8 the endless flow takes
 * once the rest has run off.
 */
export function lavaOnEndless(): SimScenario {
  const world = createSimWorld({ x0: -16, y0: -4, z0: -16, w: 32, h: 24, d: 32 }, (y) => (y <= 0 ? STONE : AIR)).setFluid(0, 1, 0, LAVA_SOURCE);
  world.generate();
  const pour = { z: 0, op: 'set', value: LAVA_SOURCE, still: true } as const;
  return {
    name: 'lavaOnEndless', world, seeds: [], meta: { box: bandOf(world) },
    edits: [[{ ...pour, x: 0, y: 2, expect: AIR << 8 }, { ...pour, x: 3, y: 1, expect: (AIR << 8) | lavaByte(6) }]],
  };
}

/** An endless pool of 7 × 7 × 2 sunk in a stone plane (x, z −3 … 3, y −1 … 0), a bucket of water poured on it at (0, 1, 0). */
export function bucketOnPool(): SimScenario {
  const world = createSimWorld({ x0: -16, y0: -4, z0: -16, w: 32, h: 24, d: 32 }, (y) => (y <= 0 ? STONE : AIR));
  for (const p of voxels([-3, -1, -3, 4, 1, 4])) world.setFluid(...p, LAVA_SOURCE);
  world.generate();
  return { name: 'bucketOnPool', world, seeds: [], meta: { box: bandOf(world) }, edits: [[waterAt(0)]] };
}

/** A trench one wide in stone (y 1, z 0): lava's source at x 0 and its stream to x 3, a block at x 4, a lake at x 5 … 9; the block broken. */
export function streamIntoLake(): SimScenario {
  const world = createSimWorld({ x0: -16, y0: -4, z0: -16, w: 32, h: 24, d: 32 }, (y) => (y <= 1 ? STONE : AIR));
  for (let x = 1; x <= 3; x++) world.setBlock(x, 1, 0, AIR);
  world.setFluid(0, 1, 0, LAVA_SOURCE);
  for (let x = 5; x <= 9; x++) world.setFluid(x, 1, 0, WATER_SOURCE);
  world.generate();
  return {
    name: 'streamIntoLake', world, seeds: [], meta: { box: bandOf(world) },
    edits: [[{ x: 4, y: 1, z: 0, op: 'set', value: AIR << 8, expect: STONE << 8, looseFluid: true }]],
  };
}

/**
 * A tunnel in stone (x −8 … 2, y 1, z −1 … 1), water's sources at its west end and lava's at its east one: generated,
 * the two streams meet, a contact in each row. The stone over the lava of row z −1 that touches water is broken. The box
 * is the tunnel and the layer above it.
 */
export function contactGroup(): SimScenario {
  const world = createSimWorld({ x0: -16, y0: -4, z0: -16, w: 32, h: 24, d: 32 }, () => STONE);
  for (const p of voxels([-7, 1, -1, 2, 2, 2])) world.setBlock(...p, AIR);
  for (let z = -1; z <= 1; z++) world.setFluid(-8, 1, z, WATER_SOURCE).setFluid(2, 1, z, LAVA_SOURCE);
  world.generate();
  const touch = [...voxels([-8, 1, -1, 3, 2, 0])].find((p) => contactsLeft(world, [...p, p[0] + 1, p[1] + 1, p[2] + 1]) > 0);
  if (touch === undefined) throw new Error('contactGroup: the streams do not meet');
  return {
    name: 'contactGroup', world, seeds: [], meta: { box: [-8, 1, -1, 3, 3, 2] },
    edits: [[{ x: touch[0], y: 2, z: -1, op: 'set', value: AIR << 8, expect: STONE << 8, looseFluid: true }]],
  };
}

/** The stone at (x, y, z) of `world` broken by a click, at tick 0. */
function stoneBroken(name: string, world: SimWorld, x: number, y: number, z: number): SimScenario {
  return {
    name, world, seeds: [], meta: { box: bandOf(world) },
    edits: [[{ x, y, z, op: 'set', value: AIR << 8, expect: STONE << 8, looseFluid: true }]],
  };
}

/**
 * An open sea of sources (y −3 … 0) on stone, and in the air over it an endless lava source at (0, 6, 0), held by single
 * stones at its sides and below it; the one at (1, 6, 0) broken: the lava falls down x 1 from y 5 to y 1.
 */
export function lavaIntoSea(): SimScenario {
  const world = createSimWorld({ x0: -16, y0: -4, z0: -16, w: 32, h: 24, d: 32 }, (y) => (y <= -4 ? STONE : AIR));
  for (const p of voxels([-16, -3, -16, 16, 1, 16])) world.setFluid(...p, WATER_SOURCE);
  world.setFluid(0, 6, 0, LAVA_SOURCE);
  for (const [x, y, z] of [[-1, 6, 0], [0, 6, -1], [0, 6, 1], [0, 5, 0], [1, 6, 0]] as const) world.setBlock(x, y, z, STONE);
  world.generate();
  return stoneBroken('lavaIntoSea', world, 1, 6, 0);
}

/**
 * A small stream in solid stone (y 1, z 0): its source at x −2, its levels 1 … 7 to x 5, and at x 6 a drop 3 deep, which
 * it runs toward and which its last level does not reach: a generated fall is full, and full small water has no room for
 * more, so over one the stream would take its dry sides. A side corridor (x 3, z −1 … −4) with an endless lava source at
 * its end; the stone before the source broken. `side` digs the cells beside the corridor's mouth too, (2, 1, −1) and
 * (4, 1, −1), which the stream runs past.
 */
export function lavaBesideStream(side = false): SimScenario {
  const world = createSimWorld({ x0: -16, y0: -4, z0: -16, w: 32, h: 24, d: 32 }, () => STONE);
  for (const p of voxels([-1, 1, 0, 7, 2, 1])) world.setBlock(...p, AIR);
  for (const p of voxels([6, -2, 0, 7, 1, 1])) world.setBlock(...p, AIR);
  for (const p of voxels([3, 1, -2, 4, 2, 0])) world.setBlock(...p, AIR);
  if (side) world.setBlock(2, 1, -1, AIR).setBlock(4, 1, -1, AIR);
  world.setFluid(-2, 1, 0, WATER_SOURCE).setFluid(3, 1, -4, LAVA_SOURCE);
  world.generate();
  world.classOf = (x, y, z) => (fluidType(world.generated(x, y, z) & 0xFF) === FLUID_WATER ? CLASS_FINITE : CLASS_PERMANENT);
  return stoneBroken('lavaBesideStream', world, 3, 1, -3);
}

/** A trench one wide in stone: endless lava at (−1, 1, 0), endless water at (1, 1, 0), and the stone between them broken. */
export function gapBetween(): SimScenario {
  const world = createSimWorld({ x0: -16, y0: -4, z0: -16, w: 32, h: 24, d: 32 }, (y) => (y <= 1 ? STONE : AIR));
  world.setFluid(-1, 1, 0, LAVA_SOURCE).setFluid(1, 1, 0, WATER_SOURCE);
  world.generate();
  return stoneBroken('gapBetween', world, 0, 1, 0);
}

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
  return { ...worldReturnRead(world, standingClass), value: (x, y, z) => inBatch.get(voxelKey(x, y, z)) ?? world.value(x, y, z) };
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

/** `lavaPool`, its box cut; `walled`, one block of its glass then broken, and put back. */
function lavaCut(name: string, walled: boolean): SimScenario {
  const { world, box } = lavaPool(walled);
  const at = { x: -9, y: -10, z: 0, op: 'set', looseFluid: true } as const;
  const wall: SimScenario['edits'] = [
    [{ ...at, value: AIR << 8, expect: GLASS << 8 }],
    // The voxel lies in the pool's own lava, which comes back with the break.
    [{ ...at, value: GLASS << 8, expect: (AIR << 8) | LAVA_SOURCE }],
  ];
  return { name, world, seeds: [], meta: { box: bandOf(world) }, edits: [[], ...(walled ? wall : [])], cuts: new Map([[0, box]]) };
}

/** A box cut from open endless lava: it is lava again in the same edit. */
export const lavaCutOpen = (): SimScenario => lavaCut('lavaCutOpen', false);

/** A box cut from endless lava behind glass: a dry room, which lava enters while one block of the glass is gone. */
export const lavaCutWalled = (): SimScenario => lavaCut('lavaCutWalled', true);

/** A generated small pool of 5 × 5 × 2 (y 4 … 5) in a stone bank, the floor 3 lower; its side at x −1 broken at the lower layer. */
export function smallPoolOpened(): SimScenario {
  const world = createSimWorld({ x0: -16, y0: -4, z0: -16, w: 32, h: 24, d: 32 }, (y) => (y <= 0 ? STONE : AIR));
  for (const p of voxels([-16, 1, -16, 0, 6, 16])) world.setBlock(...p, STONE);
  for (const p of voxels([-6, 4, -2, -1, 6, 3])) world.setFluid(...p, LAVA_SOURCE);
  world.generate();
  world.classOf = () => CLASS_FINITE;
  return stoneBroken('smallPoolOpened', world, -1, 4, 0);
}

/** A bucket of small lava beside a step one block down. */
export const lavaBucket = (): SimScenario => ({ ...smallLavaOnStep(), name: 'lavaBucket' });

/** A slab of 3 × 1 × 3 lava sources pasted at the top of a slope of 8 steps, each 2 long and one block down, toward +x. */
export function lavaPaste(): SimScenario {
  const world = createSimWorld({ x0: -16, y0: -4, z0: -16, w: 32, h: 24, d: 32 }, (y) => (y <= 0 ? STONE : AIR));
  for (let x = -16; x < 11; x++) {
    const top = x < -4 ? 8 : 7 - ((x + 4) >> 1);
    if (top > 0) for (const p of voxels([x, 1, -16, x + 1, top + 1, 16])) world.setBlock(...p, STONE);
  }
  return {
    name: 'lavaPaste', world, seeds: [], meta: { box: bandOf(world) },
    edits: [[...voxels([-7, 9, -1, -4, 10, 2])].map(([x, y, z]) => ({ x, y, z, op: 'set', value: LAVA_SOURCE, expect: 0, still: true, tool: true }))],
  };
}

/** A bucket of small lava and, 6 blocks from it, one of small water, on a plane; run with drying on, the water goes. */
export function lavaAndDrying(): SimScenario {
  const world = createSimWorld({ x0: -16, y0: -4, z0: -16, w: 32, h: 24, d: 32 }, (y) => (y <= 0 ? STONE : AIR));
  const pour = (x: number, value: number): SimScenario['edits'][number][number] => ({ x, y: 1, z: 0, op: 'set', value, expect: 0, still: true });
  return { name: 'lavaAndDrying', world, seeds: [], meta: { box: bandOf(world) }, edits: [[pour(-3, WATER_SOURCE), pour(3, LAVA_SOURCE)]] };
}

/** The channel of `floodBesideLava`: x and z of its box, its first floor's layer; it goes down a block every 2. */
const FLOODED_CHANNEL = { x0: -60, x1: 60, z0: 40, z1: 56, y: -3 } as const;

/**
 * A plain of stone, 128 × 128, and under its rock a channel 16 wide that goes down in steps toward +x, a row of lava's
 * springs at its west end and nothing flowing yet; the springs woken at tick 0. At the same tick the heaviest paste there
 * is lands on the plain, a cube of 32 of small water (`MAX_STEP_EDITS`): as it falls apart it fills every place of the
 * queue for thousands of ticks. The two never meet.
 */
export function floodBesideLava(): SimScenario {
  const { x0, x1, z0, z1, y } = FLOODED_CHANNEL;
  const world = createSimWorld({ x0: -64, y0: -72, z0: -64, w: 128, h: 112, d: 128 }, (layer) => (layer <= 0 ? STONE : AIR));
  for (let x = x0 + 1; x < x1; x++) {
    const floor = y - ((x - x0) >> 1);
    for (const p of voxels([x, floor, z0, x + 1, floor + 2, z1])) world.setBlock(...p, AIR);
  }
  const springs = [...voxels([x0, y, z0, x0 + 1, y + 1, z1])];
  for (const p of springs) world.setFluid(...p, LAVA_SOURCE);
  world.generate();
  world.clearFlows();
  return {
    name: 'floodBesideLava', world, seeds: springs, meta: { box: [x0, y - ((x1 - x0) >> 1), z0, x1, y + 2, z1] },
    edits: [[...voxels([-16, 1, -16, 16, 33, 16])].map(([px, py, pz]) => ({ x: px, y: py, z: pz, op: 'set', value: WATER_SOURCE, expect: 0, still: true, tool: true }))],
  };
}

/** F1's lava fixtures (SP7e spec §15), each from a fresh world; in the last four a fluid turns to rock or goes into endless lava. */
export const LAVA_FIXTURES: readonly (() => SimScenario)[] = [
  lavaBreakAndPlug, lavaCutOpen, lavaCutWalled, smallPoolOpened, lavaBucket, lavaPaste, lavaAndDrying, lavaBesideStream, contactGroup,
  bucketPair, lavaIntoSea, lavaOverWater, lavaOnEndless,
];

/** `runScenario` for one of `LAVA_FIXTURES`: its cuts the page's, and `lavaAndDrying`'s water drying, at short waits. */
export const runLava = (s: SimScenario, maxTicks: number): ScenarioRun =>
  runScenario(s, maxTicks, { cut: cutBoxOf, ...(s.name === 'lavaAndDrying' ? { drying: { restTicks: 60, stepTicks: 20 } } : {}) });

/** The columns of `DT1_LAVA_REGION` that its contacts are looked for in: x 96 … 191, z 0 … 95. */
export const LAVA_WINDOW = { cx0: 6, cz0: 0, cx1: 12, cz1: 6 } as const;

/** Whether generated lava in air at (x, y, z) has generated water beside it or above it. */
export function touchesWater(value: (x: number, y: number, z: number) => number, x: number, y: number, z: number): boolean {
  const v = value(x, y, z);
  if (v >> 8 !== AIR || fluidType(v & 0xFF) !== FLUID_LAVA) return false;
  return ([[x - 1, y, z], [x + 1, y, z], [x, y, z - 1], [x, y, z + 1], [x, y + 1, z]] as const).some((p) => fluidType(value(...p) & 0xFF) === FLUID_WATER);
}

/** The generated value of voxel (x, y, z) of `run`'s region, inside a read section. */
export function generatedOf(run: Pick<StoreSimRun, 'view'>): (x: number, y: number, z: number) => number {
  return (x, y, z) => {
    const g = run.view.store.generated(x >> 4, z >> 4);
    if (g === null) throw new Error(`generatedOf: column (${x >> 4}, ${z >> 4}) is not in the region`);
    return generatedAt(g, x, y, z);
  };
}

type VoxelTest = (value: ReturnType<typeof generatedOf>, x: number, y: number, z: number) => boolean;

/**
 * The first voxel of `LAVA_WINDOW`, by cz, cx and the index in its column, for which `is` holds, in the sections where
 * `may` lets one be (`g` the column's generated view); null when none.
 */
function firstVoxel(
  run: Pick<StoreSimRun, 'view'>, may: (g: ColumnView, sy: number) => boolean, is: VoxelTest,
): readonly [number, number, number] | null {
  const { store } = run.view;
  const { cx0, cz0, cx1, cz1 } = LAVA_WINDOW;
  const value = generatedOf(run);
  store.enterRead();
  try {
    for (let cz = cz0; cz < cz1; cz++) for (let cx = cx0; cx < cx1; cx++) {
      const g = store.generated(cx, cz)!;
      for (let sy = 0; sy < 24; sy++) {
        if (!may(g, sy)) continue;
        for (const p of voxels([16 * cx, MIN_Y + 16 * sy, 16 * cz, 16 * cx + 16, MIN_Y + 16 * sy + 16, 16 * cz + 16])) {
          if (is(value, ...p)) return p;
        }
      }
    }
    return null;
  } finally {
    store.exitRead();
  }
}

/** `firstVoxel` among those with generated lava in them. */
const firstLava = (run: Pick<StoreSimRun, 'view'>, is: VoxelTest): readonly [number, number, number] | null => firstVoxel(
  run,
  (g, sy) => {
    const f = g.sectionFluid(sy);
    return typeof f !== 'number' || fluidType(f) === FLUID_LAVA;
  },
  (value, x, y, z) => fluidType(value(x, y, z) & 0xFF) === FLUID_LAVA && is(value, x, y, z),
);

/** The first voxel of `LAVA_WINDOW`, in `firstLava`'s order, where generated lava in air has generated water beside it or above it. */
export function naturalContact(run: Pick<StoreSimRun, 'view'>): readonly [number, number, number] {
  const p = firstLava(run, touchesWater);
  if (p === null) throw new Error('naturalContact: no generated lava in air of the window touches water');
  return p;
}

/** Whether voxel (x, y, z) of `run`'s region is rock that D laid where water met lava: obsidian or cobblestone, air in T. Inside a read section. */
export function contactRockAt(run: Pick<StoreSimRun, 'view'>, x: number, y: number, z: number): boolean {
  const block = generatedOf(run)(x, y, z) >> 8;
  return (block === OBSIDIAN || block === COBBLESTONE) && run.view.store.proto(x >> 4, z >> 4)!.block(x & 15, y, z & 15) === AIR;
}

/**
 * The first contact rock (`contactRockAt`) of `LAVA_WINDOW`, in `firstVoxel`'s order, with generated water and generated
 * lava among its six neighbours; when the window has none, the first block of any kind that stands between the two and
 * lets no fluid pass (SP8b1 spec §6). Broken, it lets both in.
 */
export function naturalContactRock(run: Pick<StoreSimRun, 'view'>): readonly [number, number, number] {
  const between: VoxelTest = (value, x, y, z) => {
    const beside = (type: number): boolean => ([[x - 1, y, z], [x + 1, y, z], [x, y, z - 1], [x, y, z + 1], [x, y + 1, z], [x, y - 1, z]] as const)
      .some((p) => p[1] >= MIN_Y && p[1] < MIN_Y + HEIGHT && fluidType(value(...p) & 0xFF) === type);
    return beside(FLUID_WATER) && beside(FLUID_LAVA);
  };
  const holds = (is: (state: number) => boolean) => (g: ColumnView, sy: number): boolean => {
    const blocks = g.sectionBlocks(sy);
    return typeof blocks === 'number' ? is(blocks) : blocks.some(is);
  };
  const p = firstVoxel(run, holds((b) => b === OBSIDIAN || b === COBBLESTONE), (value, x, y, z) => contactRockAt(run, x, y, z) && between(value, x, y, z))
    ?? firstVoxel(run, holds((b) => !isPassable(b)), (value, x, y, z) => !isPassable(value(x, y, z) >> 8) && between(value, x, y, z));
  if (p === null) throw new Error('naturalContactRock: no rock or wall between water and lava in the window');
  return p;
}

/** The bank of the first endless pool of the window, in the same order: a block with a standing source on one side and dry air, two high, on the other. */
export function naturalBank(run: StoreSimRun): readonly [number, number, number] {
  let bank: readonly [number, number, number] | null = null;
  firstLava(run, (value, x, y, z) => {
    if (value(x, y, z) !== ((AIR << 8) | LAVA_SOURCE) || run.perm.classOf(x, y, z) !== CLASS_PERMANENT) return false;
    for (const [dx, dz] of [[-1, 0], [1, 0], [0, -1], [0, 1]] as const) {
      const past = [x + 2 * dx, z + 2 * dz] as const;
      if (isPassable(value(x + dx, y, z + dz) >> 8) || value(past[0], y, past[1]) !== AIR << 8 || value(past[0], y - 1, past[1]) !== AIR << 8) continue;
      bank = [x + dx, y, z + dz];
      return true;
    }
    return false;
  });
  if (bank === null) throw new Error('naturalBank: no endless pool of the window has a bank to dry air');
  return bank;
}
