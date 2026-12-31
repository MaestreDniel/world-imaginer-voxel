/**
 * SP7c's scenario fixtures (the SP7c plan, Task 36; spec §3.8, §12.1, approval I): each a `SimScenario` on a
 * `simWorld` (`generated` the settle's bytes; `current` and `seeds` as each builder says), run on the tick engine
 * (`createFluidSim`) by `runScenario`: the seeds and their 6 neighbours at tick 0 (delay 5), then each edit step once
 * the one before is at rest. F1 (`test/metrics/fluidSim.metric.ts`) reads them: the lone source and the spring
 * converge (113 and 49 voxels), two runs log the same writes, the finite eighths balance, a cut spring fall returns,
 * and every §3.8 fixture (`REST_FIXTURES`) comes to rest. `roundsReplay` is `referenceReveal`'s replay (synchronous
 * rounds of `ruleOffers`, `refs.ts`) over a fixture's proto, which needs no store-backed `RegionView`.
 *
 * F3 (Task 37; spec §12.1, approval II, D36) reads, beside the fronts above (`longSpringStair`, `seamStair`,
 * `pluggedLakeSpill`; SP7f spec §8.3): `idleStoreWorld` and `idleCoastWorld`, the tick engine over a generated region's
 * store (`StoreSimRun`, the sim worker's wiring: the store-backed world, the permanence classifier, the edits' hooks)
 * with nothing pending; `frontRun`, a woken front's run (of water, or of the fluids it is given), and `pendingVoxels`,
 * `fluidComponent`, `shellOf` and `wokenBy`, the sets its ticks are read against; and the edit `REST_LAKE_EDIT` (stone
 * inside a resting lake).
 *
 * DT1's `simDiffs` (Task 41; spec §12.1, §10): `runDt1Sim`, `DT1_SIM_EDITS` and 400 ticks on `DT1_SIM_REGION` over a
 * region order, its threads, its warmth and a save and reload at tick 200 (`runDt1SimReloaded`, which shares the reloaded
 * run's generation and ticks before the reload with the run it reloads; Task 41b), hashed by `simStateHash`. With
 * `Dt1SimOptions.of`, the same run over another region and other edits: `DT1_LAVA` (SP7e Task 45).
 */
import { performance } from 'node:perf_hooks';
import { CAVE_KIND, HEIGHT, MIN_Y, SIM_MAX_UPDATES, SIM_POST_MS, SIM_REMESH_MS, SIM_TPS } from '../../src/core/constants';
import { colKey, colKeyCx, colKeyCz } from '../../src/core/coords';
import { createFnv64, hex64, type Hash64 } from '../../src/core/hash';
import { resolveProfile, type ProfileId } from '../../src/core/params/profiles';
import { seedFromInput } from '../../src/core/seed';
import { genKey, stageHashes } from '../../src/core/stage/hash';
import { createSimRing, SIM_MESH_IN_FLIGHT } from '../../src/engine/simRing';
import { createGenContext, type GenOptions } from '../../src/gen/context';
import { decodeColumnDiff, encodeColumnSections, TICK_INDEX_MASK, TICK_TIMER, tickAge, type DecodedColumn, type FluidTick } from '../../src/persist/diffCodec';
import { worldRange } from '../../src/persist/kv';
import { createMemoryKV } from '../../src/persist/memory';
import { todayStateTable, type StateRecord } from '../../src/persist/saves';
import { createDiffStore, NO_ENTRY, type DiffStore } from '../../src/sim/diffStore';
import { createDrainMaps, type DrainKept, type DrainMaps } from '../../src/sim/drainMap';
import { applyEdits, createEditScratch, entryFor, gatherPlan, generatedAt, type Edit, type EditHooks } from '../../src/sim/edits';
import { createFluidSim, voxelClass, type Drying, type FluidSim, type StepWorld, type TickLog, type TickReport } from '../../src/sim/fluidSim';
import { CLASS_FINITE, CLASS_PERMANENT, createPermanence, createSimSampler, type Permanence } from '../../src/sim/permanence';
import { createStoreSimAccess, type CommitReport, type StoreSimAccess } from '../../src/sim/simAccess';
import { CLOCK_BASE_TICKS } from '../../src/sim/simLimits';
import { FLUID_FINITE, FLUID_LAVA, FLUID_WATER, fluidType, hasFluid, volumeOf, WATER_SOURCE } from '../../src/world/blocks/fluid';
import { FLUID_VALUE_DRY, FLUID_VALUE_SOURCE, isPassable, OFFER_STRIDE, ruleOffers, type FluidRuleReader } from '../../src/world/blocks/fluidRules';
import { AIR, COBBLESTONE, DEEPSLATE, GRAVEL, OBSIDIAN, SAND, STONE } from '../../src/world/blocks/index';
import type { ColumnDiff } from '../../src/world/store/api';
import { flushSyncPart } from '../../src/workers/simHandler';
import { caveSites } from './caveSites';
import { staircaseWorld, type ProtoWorld } from './protoWorld';
import { dt1SimWorkerDir, genRegion, type RegionOrder, type RegionView } from './region';
import { SETTLE_WINDOWS } from './settleWindows';
import { createSimWorld, gatherReadOf, lakeRimWorld, uniformSample, type SimWorld, type TickLogEntry } from './simWorld';
import { settleWindowAt } from './windowScans';

export type { DrainKept } from '../../src/sim/drainMap';

/** A box of voxels x0 ≤ x < x1, y0 ≤ y < y1, z0 ≤ z < z1. */
export type ScenarioBox = readonly [x0: number, y0: number, z0: number, x1: number, y1: number, z1: number];

export interface SimScenario {
  /** The builder's name (`REST_FIXTURES`' functions). */
  readonly name: string;
  readonly world: SimWorld;
  /** The edit steps, each applied (`applyScenarioEdit`) once the one before is at rest; the first at tick 0. */
  readonly edits: readonly (readonly Edit[])[];
  /**
   * The edit steps, by number, that are a cut of a box (SP7e spec §15): `runScenario`'s `cut` runs in place of the step's
   * edits, which are none.
   */
  readonly cuts?: ReadonlyMap<number, ScenarioBox>;
  /** The voxels scheduled with their 6 neighbours at tick 0 (delay 5), before the first edit step. */
  readonly seeds: readonly (readonly [number, number, number])[];
  readonly meta: {
    /** The water voxels of `box` a converging fixture ends with, each its generated value (113, 49). */
    readonly expected?: number;
    /** The gap's layer (a lake rim's broken voxel). */
    readonly gapY?: number;
    /** The voxels the fixture's figures are read over: its water's reach (F1's volume and return). */
    readonly box: ScenarioBox;
  };
}

/** A box of a stone plane (y ≤ 0) under air, 32 × 24 × 32 centred on the origin (4 columns). */
const plane = (): SimWorld => createSimWorld({ x0: -16, y0: -4, z0: -16, w: 32, h: 24, d: 32 }, (y) => (y <= 0 ? STONE : AIR));
/** Solid stone, the same box: the fixture carves its passages. */
const rock = (): SimWorld => createSimWorld({ x0: -16, y0: -4, z0: -16, w: 32, h: 24, d: 32 }, () => STONE);

/** `w`'s whole band as a `ScenarioBox`. */
export function bandOf(w: SimWorld): ScenarioBox {
  const b = w.box;
  return [b.x0, b.y0, b.z0, b.x0 + b.w, b.y0 + b.h, b.z0 + b.d];
}

/** A `SimWorld` over a `ProtoWorld` window (its blocks, proto fluid and cave bytes copied), not yet generated. */
function fromProto(p: ProtoWorld, fill: (y: number) => number): SimWorld {
  const w = createSimWorld({ x0: p.x0, y0: p.yLo, z0: p.z0, w: p.W, h: p.H, d: p.W }, fill);
  w.proto.blocks.set(p.blocks);
  w.proto.fluids.set(p.fluids);
  w.proto.caves.set(p.caves);
  return w;
}

/** A click (`looseFluid` set, §6.2) at (x, y, z) writing `value` where the player saw `expect`. */
const click = (x: number, y: number, z: number, value: number, expectV: number): Edit => ({ x, y, z, op: 'set', value, expect: expectV, looseFluid: true });
/** A block broken at (x, y, z): air where the player saw `state`. */
const breakAt = (x: number, y: number, z: number, state = STONE): Edit => click(x, y, z, AIR << 8, state << 8);
/** Stone placed at (x, y, z) where the player saw `seen` (air with its fluid). */
const placeStone = (x: number, y: number, z: number, seen: number): Edit => click(x, y, z, STONE << 8, seen);
/**
 * A paste's `still` set (§6.3) at (x, y, z) writing `value` where the store holds `expect` (water written finite), without
 * the page's `tool` mark: a voxel that still holds what the paste expects is taken either way (`editAccepts`).
 */
const pasteSet = (x: number, y: number, z: number, value: number, expectV: number): Edit => ({ x, y, z, op: 'set', value, expect: expectV, still: true });

/**
 * A lone permanent source on a 32 × 32 stone plane (§3.8; approval I): generated the source (0, 1, 0) and its radius-7
 * diamond, current the source alone; seeded at the source. `expected` 113 over the plane's first layer.
 */
export function loneSourcePlane(): SimScenario {
  const w = plane().setFluid(0, 1, 0, WATER_SOURCE);
  w.generate();
  w.clearFlows();
  return { name: 'loneSourcePlane', world: w, edits: [], seeds: [[0, 1, 0]], meta: { expected: 113, box: [-16, 1, -16, 16, 2, 16] } };
}

/**
 * A spring by SP7b's predicate on the plane: a stone face x ≤ 0, y 1 … 3, the spring carved at (0, 1, 0) (stone above,
 * below and on three sides); generated its half diamond in front of the face, current the spring alone; seeded at the
 * spring. `expected` 49 over the face's front (x ≥ 1) on the first layer.
 */
export function springPlane(): SimScenario {
  const w = plane();
  for (let y = 1; y <= 3; y++) for (let z = -16; z < 16; z++) for (let x = -16; x <= 0; x++) w.setBlock(x, y, z, STONE);
  w.setFluid(0, 1, 0, WATER_SOURCE);
  w.generate();
  w.clearFlows();
  return { name: 'springPlane', world: w, edits: [], seeds: [[0, 1, 0]], meta: { expected: 49, box: [1, 1, -16, 16, 2, 16] } };
}

/**
 * A spring on a 10-high cliff (`fluidStep.test.ts`' `cliffSpring`): the cliff x ≤ 0 of stone up to y 12, the spring at
 * (0, 11, 0), its fall x 1, y 10 … 1 onto the plane. Its fall cut by stone placed at (1, 8, 0), then broken (§3.3).
 */
export function springFallCut(): SimScenario {
  const w = plane();
  for (let y = 1; y <= 12; y++) for (let z = -16; z < 16; z++) for (let x = -16; x <= 0; x++) w.setBlock(x, y, z, STONE);
  w.setFluid(0, 11, 0, WATER_SOURCE);
  w.generate();
  const fall = w.value(1, 8, 0);
  return { name: 'springFallCut', world: w, edits: [[placeStone(1, 8, 0, fall)], [breakAt(1, 8, 0)]], seeds: [], meta: { box: bandOf(w) } };
}

/** `staircaseWorld` with (0, 13, 0) stone, so that its source is a spring, generated: water to the corridor's end. */
function springStair(): SimWorld {
  const p = staircaseWorld(WATER_SOURCE);
  p.setBlock(0, 13, 0, STONE);
  const w = fromProto(p, () => STONE);
  w.generate();
  return w;
}

/**
 * A spring's stream down a long staircase (`springStair`), all inside its window: it runs past `STAIR_FRONT`, 12 blocks
 * from the spring, to the corridor's end (27, −1, 0). Cut by stone in the stream at (13, 6, 0), then broken: it returns.
 */
export function longSpringStair(): SimScenario {
  const w = springStair();
  return { name: 'longSpringStair', world: w, edits: [[placeStone(13, 6, 0, (AIR << 8) | 17)], [breakAt(13, 6, 0)]], seeds: [], meta: { box: bandOf(w) } };
}

/**
 * The same stream over a seam (SP7f spec §8.2): the generator's water stops at `SEAM_FRONT`, x 15, as where it lies
 * past a column's window, and the corridor from x 16 is dry. The stone beside the front at (15, 5, −1) broken: touched,
 * the stream runs on to the corridor's end.
 */
export function seamStair(): SimScenario {
  const w = springStair().dryGenerated(16);
  return { name: 'seamStair', world: w, edits: [[breakAt(15, 5, -1)]], seeds: [], meta: { box: bandOf(w) } };
}

/**
 * A lake's spill stopped by a plug, every voxel finite: the lake's sources x −3 … 0, z −2 … 2, y 11 … 12 feed
 * `staircaseWorld`'s corridor, which stone fills at x 13 (y 6 … 13), so the spill ends at `STAIR_FRONT` against it, the
 * corridor dry past it. The plug broken at (13, 6, 0): the front shares on and draws the lake down.
 */
export function pluggedLakeSpill(): SimScenario {
  const w = fromProto(staircaseWorld(WATER_SOURCE), () => STONE);
  for (let y = 11; y <= 12; y++) for (let z = -2; z <= 2; z++) for (let x = -3; x <= 0; x++) w.setFluid(x, y, z, WATER_SOURCE);
  for (let y = 6; y <= 13; y++) w.setBlock(13, y, 0, STONE);
  w.generate();
  w.classOf = () => CLASS_FINITE;
  return { name: 'pluggedLakeSpill', world: w, edits: [[breakAt(13, 6, 0)]], seeds: [], meta: { box: bandOf(w) } };
}

/** Two flows feeding each other: a corridor x 0 … 2 at y 1, z 0 in rock, the source at x 0 (§3.3); the source cut by stone. */
export function feedingFlows(): SimScenario {
  const w = rock();
  for (let x = 0; x <= 2; x++) w.setBlock(x, 1, 0, AIR);
  w.setFluid(0, 1, 0, WATER_SOURCE);
  w.generate();
  return { name: 'feedingFlows', world: w, edits: [[placeStone(0, 1, 0, (AIR << 8) | WATER_SOURCE)]], seeds: [], meta: { box: bandOf(w) } };
}

/**
 * The lake rim (§3.8; `lakeRimWorld`, rulings R18): a 12 × 12 × 3 finite lake (x, z 18 … 29, y 30 … 32) in the gap
 * column (1, 1)'s 3 × 3, its east rim x 30 above a walled valley (floor y 25); one rim voxel, (30, 32, 24), broken. The
 * gap's layer is 32.
 */
export function lakeRim(): SimScenario {
  const w = lakeRimWorld();
  return { name: 'lakeRim', world: w, edits: [[breakAt(30, 32, 24)]], seeds: [], meta: { gapY: 32, box: bandOf(w) } };
}

/**
 * The wider lake (§3.8's second lake rim): a 96 × 96 box (x, z 0 … 95: column 4's classifier window, the lake's
 * last, lies inside it), y 24 … 34, stone up to y 25; east of the rim (x ≥ 17) stone up to y 32 holding a 60 × 12 × 3
 * lake (x 18 … 77, z 18 … 29, y 30 … 32; 17,280 eighths), its west rim at x 17; west of it a valley (x 5 … 16,
 * z 18 … 29, floor y 25), walled up to y 34 everywhere else. The world is generated without the lake (its pit dry);
 * the lake is written as player water (bit 7, `FLUID_FINITE`), so it is finite whatever `classOf` says: generated, a
 * body this size is permanent (SP7d D1, D11), and as player water the tilt beyond the gap column's 3 × 3 is still
 * tested (SP7d §10.2). The rim broken at (17, 32, 24), in the gap column (1, 1), whose 3 × 3 (x 0 … 47) the lake
 * crosses: beyond x 47 the share's tilt stays.
 */
export function lakeRimWide(): SimScenario {
  const w = createSimWorld({ x0: 0, y0: 24, z0: 0, w: 96, h: 11, d: 96 }, (y) => (y <= 25 ? STONE : AIR));
  for (let z = 0; z < 96; z++) {
    for (let x = 0; x < 96; x++) {
      const top = x >= 17 ? 32 : x >= 5 && z >= 18 && z <= 29 ? 25 : 34;
      for (let y = 26; y <= top; y++) w.setBlock(x, y, z, STONE);
    }
  }
  for (let y = 30; y <= 32; y++) for (let z = 18; z <= 29; z++) for (let x = 18; x <= 77; x++) w.setBlock(x, y, z, AIR);
  w.generate();
  for (let y = 30; y <= 32; y++) for (let z = 18; z <= 29; z++) for (let x = 18; x <= 77; x++) w.write(x, y, z, (AIR << 8) | WATER_SOURCE | FLUID_FINITE);
  return { name: 'lakeRimWide', world: w, edits: [[breakAt(17, 32, 24)]], seeds: [], meta: { gapY: 32, box: bandOf(w) } };
}

/**
 * A big lake's rim (SP7d §10.2, D1, D11), built as `lakeRimWorld`: a 64 × 64 box (x, z 0 … 63; `createSimWorld`'s box
 * is square in plan), y 22 … 34, stone up to y 25; for x ≤ 32 stone up to y 32, holding a 15 × 15 × 5 lake of proto
 * sources (x, z 17 … 31, y 28 … 32; 1,125 voxels, all in column (1, 1)), its east rim at x 32; the valley floor at
 * y 25 for x 33 … 44, z 17 … 31, walled up to y 34 everywhere else. Every column the lake, the rim and the valley
 * touch has its 3 × 3 inside the box. Classified over a lake sample at level 32: the lake is permanent by size alone
 * (over 1,000 voxels). The rim broken at (32, 32, 24) lets out a flow that ends on the valley's level floor, and the
 * lake stays full; re-plugged, the flow pulls back.
 */
export function bigLakeRim(): SimScenario {
  const w = createSimWorld({ x0: 0, y0: 22, z0: 0, w: 64, h: 13, d: 64 }, (y) => (y <= 25 ? STONE : AIR));
  for (let z = 0; z < 64; z++) {
    for (let x = 0; x < 64; x++) {
      const top = x <= 32 ? 32 : x <= 44 && z >= 17 && z <= 31 ? 25 : 34;
      for (let y = 26; y <= top; y++) w.setBlock(x, y, z, STONE);
    }
  }
  for (let y = 28; y <= 32; y++) for (let z = 17; z <= 31; z++) for (let x = 17; x <= 31; x++) w.setFluid(x, y, z, WATER_SOURCE);
  w.generate();
  w.classOf = w.classify(uniformSample({ lakeMask: 1, surfaceWaterLevel: 32 }));
  return { name: 'bigLakeRim', world: w, edits: [[breakAt(32, 32, 24)], [placeStone(32, 32, 24, AIR << 8)]], seeds: [], meta: { gapY: 32, box: bandOf(w) } };
}

/**
 * A full bucket placed at (x, 1, z) on the plane, left to rest, then taken back with the empty bucket at the same voxel
 * (SP7d §9.3, D5): the take gathers the rest's centre and films, so nothing is left.
 */
function placeRestTake(name: string, x: number, z: number): SimScenario {
  const w = plane();
  const place = click(x, 1, z, (AIR << 8) | WATER_SOURCE | FLUID_FINITE, AIR << 8);
  const take: Edit = { ...click(x, 1, z, AIR << 8, AIR << 8), bucket: 'take' };
  return { name, world: w, edits: [[place], [take]], seeds: [], meta: { box: bandOf(w) } };
}

/**
 * A bucket on flat ground (§3.8, D6): 8/8 finite (144) placed at (0, 1, 0) on the plane, where four columns meet; at
 * rest (SP7c: a centre of 2/8 and six 1/8 films), taken back at (0, 1, 0) (SP7d §10.2): nothing is left.
 */
export function bucketPlain(): SimScenario {
  return placeRestTake('bucketPlain', 0, 0);
}

/**
 * `bucketPlain`'s place, rest and take at (5, 1, 5), inside column (0, 0) (SP7d §10.2's gather fixtures, plan): its rest
 * lies in one column where `bucketPlain`'s lies across four; nothing is left.
 */
export function gatherPlane(): SimScenario {
  return placeRestTake('gatherPlane', 5, 5);
}

/** A full lake, its centre voxel taken (§3.8): a 9 × 9 × 2 finite lake in a stone ring on the plane, (0, 2, 0) taken. */
export function lakeDent(): SimScenario {
  const w = plane();
  for (let y = 1; y <= 2; y++) for (let z = -5; z <= 5; z++) for (let x = -5; x <= 5; x++) {
    if (Math.abs(x) === 5 || Math.abs(z) === 5) w.setBlock(x, y, z, STONE);
    else w.setFluid(x, y, z, WATER_SOURCE);
  }
  w.generate();
  w.classOf = (x, y, z) => (Math.abs(x) < 5 && Math.abs(z) < 5 && y >= 1 && y <= 2 ? CLASS_FINITE : CLASS_PERMANENT);
  return { name: 'lakeDent', world: w, edits: [[click(0, 2, 0, AIR << 8, (AIR << 8) | WATER_SOURCE)]], seeds: [], meta: { box: bandOf(w) } };
}

/**
 * A closed flooded cave (§3.8): an 8 × 4 × 8 cave of proto sources (x, z 2 … 9, y 6 … 9) in rock, finite; under its
 * floor (y 5) a dry chamber (x, z −6 … 13, y 1 … 4); the floor broken at (5, 5, 5).
 */
export function floodedCave(): SimScenario {
  const w = rock();
  for (let y = 6; y <= 9; y++) for (let z = 2; z <= 9; z++) for (let x = 2; x <= 9; x++) w.setFluid(x, y, z, WATER_SOURCE);
  for (let y = 1; y <= 4; y++) for (let z = -6; z <= 13; z++) for (let x = -6; x <= 13; x++) w.setBlock(x, y, z, AIR);
  w.generate();
  w.classOf = (x, y, z) => (x >= 2 && x <= 9 && z >= 2 && z <= 9 && y >= 6 && y <= 9 ? CLASS_FINITE : CLASS_PERMANENT);
  return { name: 'floodedCave', world: w, edits: [[breakAt(5, 5, 5)]], seeds: [], meta: { box: bandOf(w) } };
}

/**
 * The four-column cave (§3.8, Point 2 (b); Task 9's, `fluidStep.test.ts`' `fourColumnCave`): solid stone (x, z
 * −32 … 79, y 44 … 64), the sea (untagged proto sources, x −16 … −1, y 50 … 62, z 0 … 15) and a tagged tube of proto
 * sources at y 55, z 8, x 0 … 63, joined to the sea inside column 0's window only; a dry chamber (x 58 … 68, y 46 … 53,
 * z 2 … 14) under the tube's far end. Classified over a sea sample at level 62: the tube permanent end to end (joined at
 * column 0; 64 blocks long, past R-A′'s footprint; SP7d D11); the tube's floor broken at its far end, (63, 54, 8), lets
 * out a flow that ends on the chamber's level floor.
 */
export function fourColumnCave(): SimScenario {
  const w = createSimWorld({ x0: -32, y0: 44, z0: -32, w: 112, h: 21, d: 112 }, () => STONE);
  for (let y = 50; y <= 62; y++) for (let z = 0; z <= 15; z++) for (let x = -16; x <= -1; x++) w.setFluid(x, y, z, WATER_SOURCE);
  for (let x = 0; x <= 63; x++) w.setFluid(x, 55, 8, WATER_SOURCE).setCave(x, 55, 8, CAVE_KIND.cheese);
  for (let y = 46; y <= 53; y++) for (let z = 2; z <= 14; z++) for (let x = 58; x <= 68; x++) w.setBlock(x, y, z, AIR);
  w.generate();
  w.classOf = w.classify(uniformSample({ lakeMask: 0, surfaceWaterLevel: 62 }));
  return { name: 'fourColumnCave', world: w, edits: [[breakAt(63, 54, 8)]], seeds: [], meta: { box: bandOf(w) } };
}

/**
 * Finite (player) water on permanent water (§10, "a lake resting on permanent water"; generated water can no longer
 * produce it: one body, SP7d D12): in rock, permanent cave water (proto sources x, z −8 … 7, y 1 … 3) and right on it
 * finite water by explicit classes (x, z −4 … 3, y 4 … 5); its floor voxel (0, 4, 0) touched (a seed). Touched, it
 * falls into the cave water and drains (absorbed).
 */
export function lakeBySea(): SimScenario {
  const w = rock();
  for (let y = 1; y <= 3; y++) for (let z = -8; z <= 7; z++) for (let x = -8; x <= 7; x++) w.setFluid(x, y, z, WATER_SOURCE);
  for (let y = 4; y <= 5; y++) for (let z = -4; z <= 3; z++) for (let x = -4; x <= 3; x++) w.setFluid(x, y, z, WATER_SOURCE);
  w.generate();
  w.classOf = (x, y, z) => (x >= -4 && x <= 3 && z >= -4 && z <= 3 && y >= 4 && y <= 5 ? CLASS_FINITE : CLASS_PERMANENT);
  return { name: 'lakeBySea', world: w, edits: [], seeds: [[0, 4, 0]], meta: { box: bandOf(w) } };
}

/**
 * The sea wall broken into a dry cave (§3.8; `fluidStep.test.ts`' `seaWallCave`): in rock a sea of sources (x −14 … −4,
 * y 1 … 6, z −5 … 5, permanent), its wall x −3, beyond it a dry ledge (x −2 … 1, y 4 … 6) over a hall (x 2 … 12,
 * y 1 … 6), z −3 … 3. With `gap`, the wall voxel (−3, 4, 0) is air in the proto.
 */
function seaWallWorld(gap: boolean): SimWorld {
  const w = rock();
  for (let y = 1; y <= 6; y++) for (let z = -5; z <= 5; z++) for (let x = -14; x <= -4; x++) w.setFluid(x, y, z, WATER_SOURCE);
  for (let y = 1; y <= 6; y++) for (let z = -3; z <= 3; z++) for (let x = -2; x <= 12; x++) if (x >= 2 || y >= 4) w.setBlock(x, y, z, AIR);
  if (gap) w.setBlock(-3, 4, 0, AIR);
  w.generate();
  return w;
}

/** The sea wall broken into a dry cave: the wall voxel (−3, 4, 0) broken; permanent flows with levels and falls. */
export function seaWallCave(): SimScenario {
  const w = seaWallWorld(false);
  return { name: 'seaWallCave', world: w, edits: [[breakAt(-3, 4, 0)]], seeds: [], meta: { box: bandOf(w) } };
}

/**
 * A spring falling into a lake whose top layer is then drained (§3.8; `fluidStep.test.ts`' `springLake`): the cliff
 * x ≤ 0 up to y 12, the spring at (0, 11, 0), its fall x 1 onto a finite lake (x 1 … 14, z −8 … 8, y 1 … 2, walled);
 * the lake's top layer (y 2) taken voxel by voxel. The fall continues into the basin and spreads there.
 */
export function springIntoDrainedLake(): SimScenario {
  const w = plane();
  for (let y = 1; y <= 12; y++) for (let z = -16; z < 16; z++) for (let x = -16; x <= 0; x++) w.setBlock(x, y, z, STONE);
  for (let y = 1; y <= 2; y++) {
    for (let z = -9; z <= 9; z++) w.setBlock(15, y, z, STONE);
    for (let x = 1; x <= 15; x++) w.setBlock(x, y, -9, STONE).setBlock(x, y, 9, STONE);
    for (let z = -8; z <= 8; z++) for (let x = 1; x <= 14; x++) w.setFluid(x, y, z, WATER_SOURCE);
  }
  w.setFluid(0, 11, 0, WATER_SOURCE);
  w.generate();
  w.classOf = (x, y, z) => (x >= 1 && x <= 14 && y >= 1 && y <= 2 && Math.abs(z) <= 8 ? CLASS_FINITE : CLASS_PERMANENT);
  const take: Edit[] = [];
  for (let z = -8; z <= 8; z++) for (let x = 1; x <= 14; x++) take.push(click(x, 2, z, AIR << 8, (AIR << 8) | WATER_SOURCE));
  return { name: 'springIntoDrainedLake', world: w, edits: [take], seeds: [], meta: { box: bandOf(w) } };
}

/**
 * The drained voxel of small water in a permanent stream (rulings R16; `fluidStep.test.ts`' "a permanent stream that
 * gives small water exactly its byte takes it, marked"): the sea-wall cave generated with its wall open, its voxel
 * (5, 1, −3) classified finite (as a lake's spill would be) and taken. The stream's pull is its generated byte, which
 * permanent water writes with bit 6 (SP7f spec §7.3), so no eighths come back. Not a §3.8 fixture; F1's `volumeDrift`
 * sums it.
 */
export function smallVoxelDrained(): SimScenario {
  const w = seaWallWorld(true);
  w.classOf = (x, y, z) => (x === 5 && y === 1 && z === -3 ? CLASS_FINITE : CLASS_PERMANENT);
  return { name: 'smallVoxelDrained', world: w, edits: [[click(5, 1, -3, AIR << 8, w.value(5, 1, -3))]], seeds: [], meta: { box: bandOf(w) } };
}

/**
 * The shore (SP7d §9.4, §10.2, D6, D24): finite water beside permanent water at the same level, its only room through
 * the permanent water. On the plane a two-layer lake of proto sources (x 1 … 8, z −4 … 4, y 0 … 1) dug into it, stone
 * at y 1 on its rim (x 0 and x 9 for z −4 … 4, z ±5 for x 0 … 9), so the generated lake has no spill; every voxel
 * permanent (`classOf`'s default). The rim voxel (0, 1, 0) pasted over with water (a `still` set: finite 8/8). It stands
 * with the lake east of it (no candidate), the room through the lake at distance 1, dry shore west of it and stone
 * north and south: under the fix b1 it spreads west and comes to rest.
 */
export function shoreSpread(): SimScenario {
  const w = plane();
  for (let z = -4; z <= 4; z++) {
    w.setBlock(0, 1, z, STONE).setBlock(9, 1, z, STONE);
    for (let x = 1; x <= 8; x++) w.setBlock(x, 0, z, AIR).setFluid(x, 0, z, WATER_SOURCE).setFluid(x, 1, z, WATER_SOURCE);
  }
  for (let x = 0; x <= 9; x++) w.setBlock(x, 1, -5, STONE).setBlock(x, 1, 5, STONE);
  w.generate();
  return { name: 'shoreSpread', world: w, edits: [[pasteSet(0, 1, 0, (AIR << 8) | WATER_SOURCE, STONE << 8)]], seeds: [], meta: { box: bandOf(w) } };
}

/** Every §3.8 fixture and SP7d's `bigLakeRim`, `shoreSpread` and `gatherPlane` (SP7d §10.2), F1's `restTicks` (§12.1). */
export const REST_FIXTURES: readonly (() => SimScenario)[] = [
  loneSourcePlane, springPlane, springFallCut, longSpringStair, seamStair, pluggedLakeSpill, feedingFlows, lakeRim,
  lakeRimWide, bucketPlain, lakeDent, floodedCave, fourColumnCave, lakeBySea, seaWallCave, springIntoDrainedLake,
  bigLakeRim, shoreSpread, gatherPlane,
];

/** 12 blocks down `staircaseWorld`'s corridor: water in `longSpringStair`, the spill's end in `pluggedLakeSpill`. */
export const STAIR_FRONT = [12, 6, 0] as const;
/** `seamStair`'s front: the last voxel its generated stream holds. */
export const SEAM_FRONT = [15, 5, 0] as const;
/**
 * F3's `restChanges` edit (§12.1): stone placed (a click) at the centre of `lakeRim`'s top layer (y 32 of the lake x, z
 * 18 … 29), 6 or 7 blocks from its rim on each side; the lake, unbroken, has no spill.
 */
export const REST_LAKE_EDIT: Edit = placeStone(23, 32, 23, (AIR << 8) | WATER_SOURCE);

/** A column's voxels, `HEIGHT · 256`: the span of the column-local index in a key `colKey · span + index`. */
const VOXEL_SPAN = HEIGHT * 256;

/** A voxel's key, the engine's dedup form (§4.1): `colKey(cx, cz)` · 98,304 + the column-local index. */
export const voxelKey = (x: number, y: number, z: number): number =>
  colKey(x >> 4, z >> 4) * VOXEL_SPAN + (((y - MIN_Y) << 8) | ((z & 15) << 4) | (x & 15));

/** World voxel (x, y, z) of `voxelKey` k. */
export function voxelOfKey(k: number): [number, number, number] {
  const ck = Math.floor(k / VOXEL_SPAN);
  const idx = k - ck * VOXEL_SPAN;
  return [16 * colKeyCx(ck) + (idx & 15), (idx >> 8) + MIN_Y, 16 * colKeyCz(ck) + ((idx >> 4) & 15)];
}

/** Schedules (x, y, z) and its 6 neighbours at the default delay (a scenario's seeds). */
function scheduleAround(sim: FluidSim, x: number, y: number, z: number): void {
  sim.schedule(x, y, z);
  sim.schedule(x - 1, y, z);
  sim.schedule(x + 1, y, z);
  sim.schedule(x, y - 1, z);
  sim.schedule(x, y + 1, z);
  sim.schedule(x, y, z - 1);
  sim.schedule(x, y, z + 1);
}

/**
 * Applies edit `e` between ticks (§6.1): `world.edit(e)` by the sim's rules (Task 29; a voxel generated as a source and
 * emptied by a break holds it again by the class function's answers beside it, SP7e §6.4; SP7d §9.3: an empty bucket's
 * take gathers, by the exact class
 * `currentClass` reads, `voxelClass` over the world's `classOf`), then, when it wrote, what it wakes: one batch
 * (`FluidSim.editedBatch`) of the voxel and those the take gathered (`gatherPlan` over the same read, before the edit),
 * as `applyEdits` hands them to its `written` hook. A refused edit throws: a fixture's edits are all accepted.
 */
export function applyScenarioEdit(world: SimWorld, sim: FluidSim, e: Edit): void {
  const before = world.value(e.x, e.y, e.z);
  const currentClass = (x: number, y: number, z: number): number => voxelClass(world.value(x, y, z), world.generated(x, y, z), world.classOf, x, y, z);
  const plan = e.bucket === 'take' ? gatherPlan(gatherReadOf(world, currentClass), e.x, e.y, e.z) : null;
  if (!world.edit(e, { standingClass: (x, y, z) => world.classOf(x, y, z), currentClass })) {
    throw new Error(`applyScenarioEdit: the edit at ${e.x},${e.y},${e.z} was refused`);
  }
  if (world.value(e.x, e.y, e.z) === before) return;
  const at = [e.x, e.y, e.z, ...(plan?.pos ?? [])];
  const befores = Uint32Array.from([before, ...(plan?.before ?? [])]);
  const axis = (a: number): Int32Array => Int32Array.from(befores, (_, i) => at[3 * i + a]!);
  sim.editedBatch({ n: befores.length, x: axis(0), y: axis(1), z: axis(2), before: befores });
}

/**
 * The engine's world over `w`: the box's columns as `w` has them, and every column outside the box Published with a
 * proto and reading as block (value −1, no proto fluid; so does a box column's part outside the box), so the engine's
 * Published and data parking (§4.2, §7) never meet the box's edge; a column in `noProto` (empty to start; a test adds
 * to it) reads its proto as missing (`protoFluid` −1), Published or not. Writes go to `w`. `fluidSim.test.ts` and the
 * scenarios share it.
 */
export function engineWorld(w: SimWorld): StepWorld & { readonly noProto: Set<number> } {
  const b = w.box;
  const inBox = (cx: number, cz: number): boolean => cx >= b.x0 >> 4 && cx <= (b.x0 + b.w - 1) >> 4 && cz >= b.z0 >> 4 && cz <= (b.z0 + b.d - 1) >> 4;
  const noProto = new Set<number>();
  return {
    noProto,
    published: (cx, cz) => (inBox(cx, cz) ? w.published(cx, cz) : true),
    value: (x, y, z) => w.value(x, y, z),
    protoFluid: (x, y, z) => {
      const cx = x >> 4;
      const cz = z >> 4;
      if (noProto.has(colKey(cx, cz))) return -1;
      const p = w.protoFluid(x, y, z);
      if (p >= 0) return p;
      // Outside the box (a box column's part included), a Published column's proto holds no fluid.
      return y >= MIN_Y && y < MIN_Y + HEIGHT && (!inBox(cx, cz) || w.published(cx, cz)) ? 0 : -1;
    },
    generated: (x, y, z) => w.generated(x, y, z),
    write: (x, y, z, value) => w.write(x, y, z, value),
  };
}

/**
 * The tick engine over `s.world` (`runScenario`'s; nothing scheduled): `createFluidSim` over its engine world, its class
 * function (which names no column it lacks), drain maps and `openWater`, every write handed to `log`. No drying unless
 * `o.drying` gives its waits: the scenarios' rest and volume are those of the water alone (SP7e spec §7.3).
 */
export function createScenarioSim(s: SimScenario, log?: TickLog, o: { readonly drying?: Drying | null } = {}): FluidSim {
  const world = s.world;
  return createFluidSim({
    world: engineWorld(world),
    classOf: (x, y, z) => world.classOf(x, y, z),
    lacked: () => NaN,
    // A world built whole: every column decorated.
    decorated: () => true,
    drain: createDrainMaps(),
    openWater: (x, y, z) => world.openWater(x, y, z),
    strict: true,
    drying: o.drying ?? null,
    ...(log === undefined ? {} : { log }),
  });
}

/** `runScenario`'s answer. */
export interface ScenarioRun {
  /** The ticks run, every step's. */
  readonly ticks: number;
  /** Whether nothing was pending or parked when it stopped. */
  readonly atRest: boolean;
  /** Every tick write: its tick, the voxel, its value before and after. */
  readonly log: TickLogEntry[];
  /** The finite eighths absorbed by permanent water (§3.5). */
  readonly absorbed: number;
  /** The finite eighths the edits added (negative: taken), over the scenario's `meta.box`. */
  readonly editEighths: number;
  /** The eighths of small lava that endless lava took in (SP7e spec §9.3, §9.4). */
  readonly absorbedLava: number;
  /** The eighths of small lava that turned to rock beside water (SP7e spec §10.5). */
  readonly lavaHardened: number;
  /** The eighths of small water that turned to stone under lava (SP7e spec §10.5). */
  readonly waterPetrified: number;
  /** The eighths of small water that dried (SP7e spec §7.3); 0 without `drying`. */
  readonly evaporated: number;
  /** The eighths of small lava the edits added, as `editEighths`. */
  readonly lavaEditEighths: number;
  /** Per voxel (`voxelKey`), the tick of its first write that left it holding water. */
  readonly firstArrival: Map<number, number>;
  /** Evaluations that met a voxel without a class (`Stepper.missing`): a fixture's world too small for its windows. */
  readonly missing: number;
}

/** The entries of two tick logs that differ, position by position, plus the longer log's excess. */
export function logDiffs(a: ScenarioRun['log'], b: ScenarioRun['log']): number {
  let n = Math.abs(a.length - b.length);
  for (let i = 0; i < Math.min(a.length, b.length); i++) {
    const p = a[i]!;
    const q = b[i]!;
    if (p.tick !== q.tick || p.x !== q.x || p.y !== q.y || p.z !== q.z || p.before !== q.before || p.after !== q.after) n++;
  }
  return n;
}

/** The SP7c spec §12.1's rest bound (F1's `restTicks`; F2's lake-rim drain reads the same): ticks to rest at most. */
export const SCENARIO_REST_MAX = 20_000;

/** Whether value `v` (`block << 8 | fluid`, −1 for none) holds water. */
export const isWater = (v: number): boolean => v >= 0 && fluidType(v & 0xFF) === FLUID_WATER;

/** `runScenario`'s options. */
export interface ScenarioOptions {
  /** Small water dries, with these waits (SP7e spec §7.3); a step is then at rest once no timer is left either. */
  readonly drying?: Drying;
  /**
   * Cuts a box between two ticks, for a scenario with `cuts`: `lavaScenarios.ts`' `cutBoxOf`, handed in, as it takes the
   * page's `cutBatch`, which the water's metrics that import this module do not hang on.
   */
  readonly cut?: (world: SimWorld, sim: FluidSim, box: ScenarioBox) => unknown;
}

/**
 * Runs `s` on the tick engine (`createFluidSim` over `s.world`: its class function, drain maps and
 * `openWater`): the seeds and their 6 neighbours at tick 0 (delay 5), then each edit step
 * (`applyScenarioEdit`, or `o.cut` for one of `s.cuts`), the first at tick 0, each next once nothing is pending; ticks
 * until nothing is pending (nor, with `o.drying`, any timer left), at most `maxTicks` in all. Parked entries (none in
 * these worlds, whose edge columns read as Published) leave it not at rest.
 */
export function runScenario(s: SimScenario, maxTicks: number, o: ScenarioOptions = {}): ScenarioRun {
  const world = s.world;
  const log: TickLogEntry[] = [];
  const firstArrival = new Map<number, number>();
  const sim = createScenarioSim(s, (tick, x, y, z, before, after) => {
    log.push({ tick, x, y, z, before, after });
    const k = voxelKey(x, y, z);
    if (fluidType(after & 0xFF) === FLUID_WATER && !firstArrival.has(k)) firstArrival.set(k, tick);
  }, o.drying === undefined ? {} : { drying: o.drying });
  const moving = (): boolean => sim.pendingCount() > 0 || sim.nextTimer() !== -1;
  for (const [x, y, z] of s.seeds) scheduleAround(sim, x, y, z);
  let ticks = 0;
  let editEighths = 0;
  let lavaEditEighths = 0;
  for (let step = 0; ; step++) {
    if (step < s.edits.length) {
      const before = finiteEighths(world, s.meta.box);
      const lavaBefore = finiteEighths(world, s.meta.box, FLUID_LAVA);
      const box = s.cuts?.get(step);
      if (box === undefined) for (const e of s.edits[step]!) applyScenarioEdit(world, sim, e);
      else if (o.cut === undefined) throw new Error(`runScenario: ${s.name} cuts a box; hand in \`cut\``);
      else o.cut(world, sim, box);
      editEighths += finiteEighths(world, s.meta.box) - before;
      lavaEditEighths += finiteEighths(world, s.meta.box, FLUID_LAVA) - lavaBefore;
    }
    while (moving() && ticks < maxTicks) {
      sim.tick();
      ticks++;
    }
    if (moving() || step + 1 >= s.edits.length) break;
  }
  return {
    ticks, atRest: !moving() && sim.parkedCount() === 0, log, absorbed: sim.absorbed, editEighths,
    absorbedLava: sim.absorbedLava, lavaHardened: sim.lavaHardened, waterPetrified: sim.waterPetrified, evaporated: sim.evaporated,
    lavaEditEighths, firstArrival, missing: sim.missing,
  };
}

/** Σ `volumeOf` over the fluid `type` of `box` whose class (`voxelClass` by `world.classOf`) is finite: its finite eighths. */
export function finiteEighths(world: SimWorld, box: ScenarioBox, type: number = FLUID_WATER): number {
  const [x0, y0, z0, x1, y1, z1] = box;
  let sum = 0;
  for (let y = y0; y < y1; y++) {
    for (let z = z0; z < z1; z++) {
      for (let x = x0; x < x1; x++) {
        const v = world.value(x, y, z);
        if (v < 0 || fluidType(v & 0xFF) !== type) continue;
        if (voxelClass(v, world.generated(x, y, z), world.classOf, x, y, z) === CLASS_FINITE) sum += volumeOf(v & 0xFF);
      }
    }
  }
  return sum;
}

/**
 * The hop per voxel (`voxelKey`) by synchronous rounds of `ruleOffers` over `world`'s proto from `sources` at round 0:
 * `referenceReveal`'s replay (`refs.ts`, its `replay`), each round applying the rules once to the voxels that improved in
 * the round before, at the value they held at the round's start; an offer accepted when it is below the voxel's value so
 * far. Water only; with no other water in the fixture there is no standing world to refuse an offer. The sources read
 * hop 0. F1's file checks it equal to `referenceReveal`'s hops on the spring (`fluidSim.metric.ts`, O29), so the two
 * cannot drift apart unseen.
 */
export function roundsReplay(world: SimWorld, sources: SimScenario['seeds']): Map<number, number> {
  const b = world.box;
  const p = world.proto;
  const inside = (x: number, y: number, z: number): boolean =>
    x >= b.x0 && x < b.x0 + b.w && z >= b.z0 && z < b.z0 + b.d && y >= MIN_Y && y < MIN_Y + HEIGHT;
  const reader: FluidRuleReader = {
    passable: (x, y, z) => inside(x, y, z) && isPassable(p.block(x, y, z)),
    protoFluid: (x, y, z) => (inside(x, y, z) ? p.fluid(x, y, z) : 0),
    nibble: (x, y, z) => (inside(x, y, z) ? p.cave(x, y, z) >> 4 : 0),
  };
  const values = new Map<number, number>();
  const at = new Map<number, readonly [number, number, number]>();
  const hops = new Map<number, number>();
  let front: number[] = [];
  for (const [x, y, z] of sources) {
    const k = voxelKey(x, y, z);
    values.set(k, FLUID_VALUE_SOURCE);
    at.set(k, [x, y, z]);
    hops.set(k, 0);
    front.push(k);
  }
  const out = new Int32Array(9 * OFFER_STRIDE);
  for (let r = 0; front.length > 0; r++) {
    const snap = front.map((k) => values.get(k)!);
    const next = new Set<number>();
    for (let f = 0; f < front.length; f++) {
      const [x, y, z] = at.get(front[f]!)!;
      const count = ruleOffers(FLUID_WATER, reader, x, y, z, snap[f]!, out);
      for (let o = 0; o < OFFER_STRIDE * count; o += OFFER_STRIDE) {
        const tx = x + out[o]!;
        const ty = y + out[o + 1]!;
        const tz = z + out[o + 2]!;
        const t = voxelKey(tx, ty, tz);
        if (out[o + 3]! >= (values.get(t) ?? FLUID_VALUE_DRY)) continue;
        values.set(t, out[o + 3]!);
        at.set(t, [tx, ty, tz]);
        if (!hops.has(t)) hops.set(t, r + 1);
        next.add(t);
      }
    }
    front = [...next];
  }
  return hops;
}

/**
 * A hash of a built scenario (FNV-1a over 32-bit words): its name, every band voxel's current and generated value and
 * class, its seeds, its edits, its cuts and its meta. Two builds of a deterministic builder hash equal.
 */
export function scenarioHash(s: SimScenario): number {
  let h = 0x811c9dc5;
  const word = (n: number): void => {
    for (let i = 0; i < 4; i++) {
      h ^= (n >>> (8 * i)) & 0xFF;
      h = Math.imul(h, 0x01000193);
    }
  };
  for (let i = 0; i < s.name.length; i++) word(s.name.charCodeAt(i));
  const b = s.world.box;
  for (let y = b.y0; y < b.y0 + b.h; y++) {
    for (let z = b.z0; z < b.z0 + b.d; z++) {
      for (let x = b.x0; x < b.x0 + b.w; x++) {
        word(s.world.value(x, y, z));
        word(s.world.generated(x, y, z));
        word(s.world.classOf(x, y, z));
      }
    }
  }
  for (const [x, y, z] of s.seeds) { word(x); word(y); word(z); }
  for (const step of s.edits) {
    word(step.length);
    for (const e of step) {
      word(e.x); word(e.y); word(e.z); word(e.op === 'set' ? 1 : 2); word(e.value); word(e.expect);
      word(e.looseFluid === true ? 1 : 0); word(e.still === true ? 1 : 0);
    }
  }
  for (const [step, box] of s.cuts ?? []) for (const n of [step, ...box]) word(n);
  for (const n of s.meta.box) word(n);
  word(s.meta.expected ?? -1);
  word(s.meta.gapY ?? -1);
  return h >>> 0;
}

// ---------------------------------------------------------------- F3 (Task 37; §12.1, approval II, D36)

/** Whether a trailer record is a drying timer's (SP7e spec §7.4), not a tick's. */
export const isTimer = (t: FluidTick): boolean => (t.packedPos & TICK_TIMER) !== 0;

/**
 * The pending voxels of `sim` as `voxelKey`s: the union of `ticksOf` over `columnsWithTicks()` (pending and parked; at
 * most 65,535 a column, the trailer's), the drying timers skipped.
 */
export function pendingVoxels(sim: FluidSim): Set<number> {
  const out = new Set<number>();
  for (const key of sim.columnsWithTicks()) {
    for (const t of sim.ticksOf(colKeyCx(key), colKeyCz(key))) if (!isTimer(t)) out.add(key * VOXEL_SPAN + (t.packedPos & TICK_INDEX_MASK));
  }
  return out;
}

/**
 * The fluid 6-connected to (x, y, z) in `w`, as `voxelKey`s: every voxel whose value holds a fluid (water or lava), reached
 * from (x, y, z) through such voxels; empty when (x, y, z) holds none. A block, a dry voxel and a voxel `w` cannot read
 * (−1) stop it.
 */
export function fluidComponent(w: { value(x: number, y: number, z: number): number }, x: number, y: number, z: number): Set<number> {
  const out = new Set<number>();
  const holds = (v: number): boolean => v >= 0 && hasFluid(v & 0xFF);
  if (!holds(w.value(x, y, z))) return out;
  const queue: number[] = [x, y, z];
  out.add(voxelKey(x, y, z));
  for (let i = 0; i < queue.length; i += 3) {
    const qx = queue[i]!;
    const qy = queue[i + 1]!;
    const qz = queue[i + 2]!;
    for (const [nx, ny, nz] of [[qx - 1, qy, qz], [qx + 1, qy, qz], [qx, qy - 1, qz], [qx, qy + 1, qz], [qx, qy, qz - 1], [qx, qy, qz + 1]] as const) {
      if (ny < MIN_Y || ny >= MIN_Y + HEIGHT) continue;
      const k = voxelKey(nx, ny, nz);
      if (out.has(k) || !holds(w.value(nx, ny, nz))) continue;
      out.add(k);
      queue.push(nx, ny, nz);
    }
  }
  return out;
}

/** `s` with every member's 6 neighbours (`voxelKey`s), in a fresh set: a one-voxel shell around it. */
export function shellOf(s: ReadonlySet<number>): Set<number> {
  const out = new Set<number>(s);
  for (const k of s) {
    const [x, y, z] = voxelOfKey(k);
    out.add(voxelKey(x - 1, y, z)).add(voxelKey(x + 1, y, z)).add(voxelKey(x, y, z - 1)).add(voxelKey(x, y, z + 1));
    if (y > MIN_Y) out.add(voxelKey(x, y - 1, z));
    if (y < MIN_Y + HEIGHT - 1) out.add(voxelKey(x, y + 1, z));
  }
  return out;
}

/** Whether a fluid source of `w`'s proto stands at (x, y, z) when the voxel holds `v`: its generated fluid, bit 7 aside. */
const standsAt = (w: SimWorld, x: number, y: number, z: number, v: number): boolean =>
  w.protoFluid(x, y, z) > 0 && v >= 0 && ((v ^ w.generated(x, y, z)) & 0xFF & ~FLUID_FINITE) === 0;

/** Whether the write that replaced `before` at (x, y, z) made a source of `w`'s proto stop standing there, or stand again. */
export const standingChanged = (w: SimWorld, x: number, y: number, z: number, before: number): boolean =>
  standsAt(w, x, y, z, before) !== standsAt(w, x, y, z, w.value(x, y, z));

/**
 * What a change at (x, y, z) wakes beyond its 6 neighbours, from the sentence of SP7f spec §7.4 (not the sim's
 * `wakeSet`, which F3 checks with it): for each voxel of fluid `type` without bit 7 within 4 blocks (Manhattan,
 * horizontal; lava's drop search reaches 2, SP7e spec §9.3) on layers y and y + 1, its sides that fluid passes, leaving
 * out the other fluid and standing sources. `w` read after the change.
 */
export function wokenBy(w: SimWorld, x: number, y: number, z: number, type: number = FLUID_WATER): Set<number> {
  const out = new Set<number>();
  const reach = type === FLUID_LAVA ? 2 : 4;
  for (const layer of [y, y + 1]) {
    for (let wx = x - reach; wx <= x + reach; wx++) {
      for (let wz = z - reach; wz <= z + reach; wz++) {
        if (Math.abs(wx - x) + Math.abs(wz - z) > reach) continue;
        const v = w.value(wx, layer, wz);
        if (v < 0 || fluidType(v & 0xFF) !== type || (v & FLUID_FINITE) !== 0) continue;
        for (const [sx, sz] of [[wx - 1, wz], [wx + 1, wz], [wx, wz - 1], [wx, wz + 1]] as const) {
          const side = w.value(sx, layer, sz);
          if (side < 0 || !isPassable(side >> 8)) continue;
          if ((hasFluid(side & 0xFF) && fluidType(side & 0xFF) !== type) || standsAt(w, sx, layer, sz, side)) continue;
          out.add(voxelKey(sx, layer, sz));
        }
      }
    }
  }
  return out;
}

/** One woken front's run (approval II): its length, whether it ended with nothing pending, and the pending voxels outside. */
export interface FrontRun {
  readonly ticks: number;
  readonly atRest: boolean;
  /** The size of the allowed set (`frontRun`). */
  readonly allowed: number;
  /** The distinct voxels pending after some tick outside the allowed set, as (x, y, z), ascending by `voxelKey`. */
  readonly outside: ReadonlyArray<readonly [number, number, number]>;
}

/**
 * The front of `s` at `front` woken (approval II, the exact rule; rulings R22, R23; SP7f spec §7.4): each edit step
 * applied, `extra` (a test's mutation hook) after the first, then run until nothing is pending. Every voxel pending after
 * some tick, against the allowed set: the fluid connected to `front` (`fluidComponent`) right after each step, where one
 * that holds none throws; the edited voxel with its 6 neighbours, and what it wakes (`wokenBy`); each voxel the run
 * changes with its 6 neighbours (§3.3 rule 4 schedules them), and what it wakes where a standing source changed. What
 * wakes is read for each fluid of `types` (SP7e spec §15: F3's lava fronts read both).
 */
export function frontRun(
  s: SimScenario, front: readonly [number, number, number], extra?: (sim: FluidSim) => void, types: readonly number[] = [FLUID_WATER],
): FrontRun {
  const changed = new Set<number>();
  const allowed = new Set<number>();
  const allow = (keys: Iterable<number>): void => { for (const k of keys) allowed.add(k); };
  const allowWoken = (x: number, y: number, z: number): void => { for (const type of types) allow(wokenBy(s.world, x, y, z, type)); };
  const sim = createScenarioSim(s, (_tick, x, y, z, before, after) => {
    if (before === after) return;
    changed.add(voxelKey(x, y, z));
    if (standingChanged(s.world, x, y, z, before)) allowWoken(x, y, z);
  });
  const ever = new Set<number>();
  let ticks = 0;
  for (const [i, step] of s.edits.entries()) {
    for (const e of step) {
      applyScenarioEdit(s.world, sim, e);
      allow(shellOf(new Set([voxelKey(e.x, e.y, e.z)])));
      allowWoken(e.x, e.y, e.z);
    }
    if (i === 0) extra?.(sim);
    const connected = fluidComponent(s.world, ...front);
    if (connected.size === 0) throw new Error(`frontRun: ${s.name} holds no fluid at ${front.join(', ')}`);
    allow(connected);
    while (sim.pendingCount() > 0 && ticks < SCENARIO_REST_MAX) {
      sim.tick();
      ticks++;
      for (const k of pendingVoxels(sim)) ever.add(k);
    }
  }
  allow(shellOf(changed));
  const outside = [...ever].filter((k) => !allowed.has(k)).sort((a, b) => a - b).map(voxelOfKey);
  return { ticks, atRest: sim.pendingCount() === 0, allowed: allowed.size, outside };
}

/**
 * The tick engine over a generated region's store, wired as the sim worker wires it (`simHandler.ts`' `buildEngine`
 * and edit hooks; SP7c §4.4, §6.1).
 */
export interface StoreSimRun {
  readonly view: RegionView;
  readonly diffs: DiffStore;
  readonly sim: FluidSim;
  readonly access: StoreSimAccess;
  readonly perm: Permanence;
  /** The engine's drain maps (`drainKept` reads what they keep). */
  readonly drain: DrainMaps;
  /** The region's genKey (seed and params' stage hashes). */
  readonly genKey: Hash64;
  /** The engine's per-tick update cap (`o.maxUpdates`, default `SIM_MAX_UPDATES`): `runFlood`'s cap and tick limit. */
  readonly maxUpdates: number;
  /** `genRegion` read the region from its dump (`RegionResult.cacheHit`). */
  readonly cacheHit: boolean;
  /**
   * `applyEdits` over the store and the DiffStore with the handler's hooks, an open step closed first as the handler
   * does (`closeStep`, rulings R59; its commit's report taken with the next tick's): each written voxel invalidated
   * and, where fluid is near, scheduled with its 6 neighbours at the next water step (the engine's default delay,
   * `waterStepDelay`), `standingClass` the classifier's. A refused batch throws.
   */
  edit(edits: readonly Edit[]): void;
  /**
   * One tick (`sim.tick(access.reserve())`) with its commit's report taken (`takeCommitted`) as `commit`: the tick's
   * dirty columns, entry sets, relight time and (column, section) groups (Task 37's hand-off: F2's `remeshRing` reads
   * the dirty set).
   */
  tick(): TickReport & { readonly commit: CommitReport };
  /**
   * The proto-only columns a tick's walk or wake asked for, over the run's `tick` calls (SP7f Task 23f): 0 where the
   * region holds all its ticks read (`assertDecoratedReads`); on a region read from its dump always 0, as every column
   * there has its final set. A method, as `floodRunOf` spreads the run.
   */
  undecoratedReads(): number;
}

/** What `drain` keeps across ticks now (its grids, its voxel-bit rows and its per-tick pool; `DrainMaps.keptStats`). */
export function drainKept(drain: DrainMaps): DrainKept {
  return drain.keptStats();
}

/** The seed of F3's regions (§12.1: the caves regions' default group, the coast window). */
const F3_SEED = '42';

/** What `storeSimRunOf` builds over. */
export interface StoreSimOptions {
  readonly seed: string;
  readonly profile: ProfileId;
  readonly cx0: number;
  readonly cz0: number;
  readonly w: number;
  readonly h: number;
  /** `genRegion`'s 4-thread worker bundle directory (under test/.cache/). */
  readonly workerDir: string;
  /** The simulation distance of the disc set at the region's centre column; null: no `setDisc` (every column inside). */
  readonly disc: number | null;
  /** The engine's per-tick update cap (`FluidSimOptions.maxUpdates`); default `SIM_MAX_UPDATES`. */
  readonly maxUpdates?: number;
  /** `genRegion`'s column order, threads and region cache (default spiral, 4 threads, cached: F2's and F3's). */
  readonly order?: RegionOrder;
  readonly threads?: 1 | 4;
  readonly cache?: boolean;
  /**
   * Saved entries by colKey (DT1's reload, Task 41): overlaid by D (`genRegion`'s `diff`, which needs 1 thread and no
   * cache) and set into the fresh DiffStore as the sim handler's load sets them (`setColumn`, nothing marked dirty).
   */
  readonly diff?: ReadonlyMap<number, ColumnDiff>;
  /** The engine's drying (`FluidSimOptions.drying`); absent: its default, on; null: off. */
  readonly drying?: Drying | null;
  /** The generator options of the region and of the classifier's samples (`GenRegionOptions.options`; default the ambient ones). */
  readonly options?: Partial<GenOptions>;
}

/**
 * The engine over the region of `o` (`o.seed`, `o.profile`) generated up to 'L' through the region cache on 4 threads
 * (`genRegion`, worker bundle `o.workerDir`; `o.order`, `o.threads`, `o.cache` and `o.diff` change that, DT1's runs),
 * with a fresh DiffStore (holding `o.diff`'s entries): the permanence classifier over the store's retained
 * protos and generated values with the seed's column sampler, the store-backed world, `createFluidSim` (drain
 * maps, the classifier's `classOf`, `tickReady`, `openWater` and `drop`, its `prepare` (inside a read
 * section of its own) and `ready` for the held tick (§2.3, Task 40a), the DiffStore's `markDirty`, the cap
 * `o.maxUpdates`), the disc `o.disc` at the region's centre column. The edits' hooks are the handler's
 * (`simHandler.ts`' `editHooks`): `FluidSim.editedBatch` for a batch's changed voxels, the columns of what it schedules
 * marked dirty in the DiffStore. Nothing is scheduled.
 */
export async function storeSimRunOf(o: StoreSimOptions): Promise<StoreSimRun> {
  const params = resolveProfile(o.profile);
  const { view, cacheHit } = await genRegion({
    seed: o.seed, params, cx0: o.cx0, cz0: o.cz0, w: o.w, h: o.h, upTo: 'L', order: o.order ?? 'spiral', threads: o.threads ?? 4,
    cache: o.cache ?? true, workerDir: o.workerDir, ...(o.diff === undefined ? {} : { diff: o.diff }),
    ...(o.options === undefined ? {} : { options: o.options }),
  });
  const store = view.store;
  const diffs = createDiffStore();
  if (o.diff !== undefined) for (const [key, d] of o.diff) diffs.setColumn(colKeyCx(key), colKeyCz(key), d);
  const scratch = createEditScratch();
  const sampler = createSimSampler(createGenContext(seedFromInput(o.seed), params, o.options));
  let ticking = false;
  let undecoratedReads = 0;
  // As `buildEngine` wires it (SP7f Task 23a): below Decorated the store's `generated` is the proto's fluid.
  const decorated = (cx: number, cz: number): boolean => {
    if (store.hasFinal(cx, cz)) return true;
    if (ticking) undecoratedReads++;
    return false;
  };
  const perm = createPermanence({
    proto: (cx, cz) => store.proto(cx, cz),
    hasProto: (cx, cz) => store.hasProto(cx, cz),
    generated: (cx, cz) => store.generated(cx, cz),
    decorated,
    sample: (cx, cz) => sampler(cx, cz),
  });
  const now = (): number => performance.now();
  const access = createStoreSimAccess(store, diffs, scratch, perm.classOf, now);
  // The held tick's pre-pass reads the protos outside the evaluation's read section: its own (§2.3, Task 40a), as
  // `simHandler.ts`' `buildEngine` wires it (rulings R36).
  const classes = {
    prepare: (cx: number, cz: number, budget: number): number => {
      store.enterRead();
      try {
        return perm.prepare(cx, cz, budget);
      } finally {
        store.exitRead();
      }
    },
    ready: perm.ready,
  };
  const maxUpdates = o.maxUpdates ?? SIM_MAX_UPDATES;
  const drain = createDrainMaps();
  const sim = createFluidSim({
    world: access, classOf: perm.classOf, lacked: () => perm.lacked, drain, classReady: perm.tickReady, decorated,
    openWater: perm.openWater, onColumnGone: perm.drop, notes: perm, markDirty: (keys) => diffs.markDirty(keys), classes, maxUpdates,
    strict: true, ...(o.drying === undefined ? {} : { drying: o.drying }),
  });
  if (o.disc !== null) sim.setDisc(o.cx0 + (o.w >> 1), o.cz0 + (o.h >> 1), o.disc);
  const cols = new Set<number>();
  const hooks: EditHooks = {
    written: (b) => { sim.editedBatch(b, cols); },
    standingClass: perm.classOf,
  };
  return {
    view, diffs, sim, access, perm, drain, genKey: genKey(seedFromInput(o.seed), stageHashes(params)), maxUpdates, cacheHit,
    edit(edits) {
      cols.clear();
      sim.closeStep();
      const r = applyEdits(store, diffs, scratch, edits, now, hooks);
      if (r.refused !== null) throw new Error(`StoreSimRun.edit: the batch was refused (${JSON.stringify(r.refused)})`);
      if (cols.size > 0) diffs.markDirty(cols);
    },
    tick() {
      ticking = true;
      try {
        const r = sim.tick(access.reserve());
        return { ...r, commit: access.takeCommitted() };
      } finally {
        ticking = false;
      }
    },
    undecoratedReads: () => undecoratedReads,
  };
}

/**
 * Throws when a tick of `run` asked for a column with a proto and no final (`StoreSimRun.undecoratedReads`): the region
 * is too small for the run, whose figures then depend on where it ends. It must grow by a ring.
 */
export function assertDecoratedReads(run: StoreSimRun, label: string): void {
  const n = run.undecoratedReads();
  if (n !== 0) throw new Error(`${label}: the ticks asked ${n} times for a column not decorated; the region needs another ring`);
}

/**
 * F3's engine over the region of `cx0, cz0, w × h` (seed '42', default profile; `storeSimRunOf`, worker bundle
 * `fluidSimRegionWorker-<tier>`), the disc at the region's centre column at simulation distance 4.
 */
function storeSimRun(tier: 'fast' | 'quick' | 'full', cx0: number, cz0: number, w: number, h: number): Promise<StoreSimRun> {
  return storeSimRunOf({ seed: F3_SEED, profile: 'default', cx0, cz0, w, h, workerDir: `fluidSimRegionWorker-${tier}`, disc: 4 });
}

/**
 * F3's idle world (§12.1; rulings R10 (6)): the caves region of the tier, the first `default`-group site `caveSites`
 * lists (fast 16 × 16 at (−8, −8), quick and full 32 × 32 at (−16, −16); seed '42', the default profile), as
 * `storeSimRun` builds it.
 */
export async function idleStoreWorld(tier: 'fast' | 'quick' | 'full'): Promise<StoreSimRun> {
  const site = caveSites(tier, 'default')[0]!;
  if (site.seed !== F3_SEED || site.profile !== 'default') throw new Error(`idleStoreWorld: the first default site is ${site.label}`);
  return storeSimRun(tier, site.cx0, site.cz0, site.size, site.size);
}

/**
 * F3's extra idle run (§12.1; rulings R10 (6)): DT1's warm coast window (`SETTLE_WINDOWS[3]`, S(−19, −8), the 10 × 10
 * region at chunk (−116, −50): the open sea, a spill, two water springs, a flooded cave's border and flowing lava), as
 * `storeSimRun` builds it. The first coast's sea freezes (SP8b1 spec §6).
 */
export async function idleCoastWorld(tier: 'fast' | 'quick' | 'full'): Promise<StoreSimRun> {
  const win = SETTLE_WINDOWS[3]!;
  if (win.feature !== 'coast') throw new Error(`idleCoastWorld: SETTLE_WINDOWS[3] is ${win.feature}`);
  const r = settleWindowAt(win.a, win.b);
  return storeSimRun(tier, r.cx0, r.cz0, r.size, r.size);
}

// ---------------------------------------------------------------- F3 spillRederive (SP7d Task 20; SP7d spec §10.1, §11, D12)

/**
 * F3's `spillRederive` region (SP7d spec §10.1): a real region holding a big lake and its spills, found by a scratch
 * scan at HEAD 54e00c0 (SP7d Task 20 Step 1). It lies outside the quick tier's seed '42' caves regions because no lake
 * there fits (every group): each body of more than 1,000 voxels spans 7 columns or more on one axis, or is part of a
 * lake that does (151,027 to 194,279 voxels measured whole). So the scan read 15 regions of 48 × 48 columns of seed
 * '42', default profile, around them (SP7d rulings R27): a lake's body is the generated proto water under a lake corner
 * (`lakeMask` 1, cave byte 0, not a spring), 6-connected; its spills the generated water outside the body 6-adjacent to
 * it or to another spill; a candidate holds more than 1,000 voxels and a spill, and its body's and spills' bounding
 * columns plus 3 rings fit 12 × 12 (the region keeps 4 since SP7f, for the classifier's 9 × 9). The one with the most
 * spills: a 1,908-voxel lake (top layer y 62, columns x −118 … −114, z 33 … 36) with 169 spill voxels, permanent by
 * size (`createPermanence`'s class of `lake`). `lake` is a voxel of its top layer; `edit` a top-layer voxel at least 4
 * blocks from its rim and every spill (`REST_LAKE_EDIT`'s rule).
 */
export const SPILL_REDERIVE_REGION: {
  readonly seed: string;
  readonly profile: string;
  readonly cx0: number;
  readonly cz0: number;
  readonly w: number;
  readonly h: number;
  readonly lake: readonly [number, number, number];
  readonly edit: readonly [number, number, number];
} = { seed: '42', profile: 'default', cx0: -122, cz0: 29, w: 13, h: 12, lake: [-1873, 62, 571], edit: [-1847, 62, 563] };

/** `spillRederive`'s tick limit: SP7d spec §10.1's F1 rest bound. */
const SPILL_TICK_LIMIT = 20_000;

/** One run of `spillRederive` (SP7d spec §10.1, recorded). */
export interface SpillRederive {
  /** The interior's voxels differing from generated at the end by `entryFor`'s rule (`'oneEdit'`: the edited voxel left out). */
  readonly voxelsChanged: number;
  /** The voxels scheduled to start the run (`'oneEdit'`: the edit's 7). */
  readonly scheduled: number;
  /** The ticks run until nothing was pending (at most `SPILL_TICK_LIMIT`). */
  readonly ticks: number;
  /** The water voxels 6-connected to `lake` inside the interior at the end. */
  readonly lakeVoxels: number;
  /** The first 16 changed voxels in ascending `voxelKey`, each `[x, y, z, generated, current]`. */
  readonly examples: readonly (readonly [number, number, number, number, number])[];
}

/**
 * F3's `spillRederive` (SP7d spec §10.1, §11, D12): do a big lake's permanent sources re-derive its generated spills
 * exactly? The engine over `SPILL_REDERIVE_REGION` (`storeSimRunOf`, worker bundle `fluidSimSpillWorker-<tier>`, no
 * disc); its **interior** the columns whose 9 × 9 lies inside the region (their classes read no missing proto).
 * `'scheduleAll'` schedules every interior voxel whose final value holds water once (the default delay); `'oneEdit'`
 * places stone at `edit` with a click through `edit`, whose hooks schedule its 7 voxels. Then ticks until nothing is
 * pending, at most `SPILL_TICK_LIMIT`; the interior's voxels changed (`changedVoxelsIn`), the lake's water voxels left
 * and the first changed voxels.
 */
export async function spillRederive(mode: 'scheduleAll' | 'oneEdit'): Promise<SpillRederive> {
  const r = SPILL_REDERIVE_REGION;
  const tier = process.env.METRICS_TIER ?? 'bench';
  const run = await storeSimRunOf({
    seed: r.seed, profile: r.profile as ProfileId, cx0: r.cx0, cz0: r.cz0, w: r.w, h: r.h, workerDir: `fluidSimSpillWorker-${tier}`, disc: null,
  });
  const store = run.view.store;
  const interior: number[] = [];
  for (let cz = r.cz0 + 4; cz <= r.cz0 + r.h - 5; cz++) for (let cx = r.cx0 + 4; cx <= r.cx0 + r.w - 5; cx++) interior.push(colKey(cx, cz));
  const inInterior = (x: number, z: number): boolean =>
    (x >> 4) >= r.cx0 + 4 && (x >> 4) <= r.cx0 + r.w - 5 && (z >> 4) >= r.cz0 + 4 && (z >> 4) <= r.cz0 + r.h - 5;
  const water = (v: number): boolean => hasFluid(v & 0xFF) && fluidType(v & 0xFF) === FLUID_WATER;
  let scheduled = 0;
  if (mode === 'scheduleAll') {
    const wet: number[] = [];
    store.enterRead();
    try {
      for (const key of interior) {
        const cx = colKeyCx(key);
        const cz = colKeyCz(key);
        const f = store.final(cx, cz);
        if (f === null) throw new Error(`spillRederive: column (${cx}, ${cz}) has no final set`);
        for (let sy = 0; sy < 24; sy++) {
          const ff = f.sectionFluid(sy);
          if (typeof ff === 'number' && !water(ff)) continue;
          for (let i = 0; i < 4096; i++) {
            if (water(typeof ff === 'number' ? ff : ff[i]!)) wet.push(16 * cx + (i & 15), MIN_Y + 16 * sy + (i >> 8), 16 * cz + ((i >> 4) & 15));
          }
        }
      }
    } finally {
      store.exitRead();
    }
    for (let i = 0; i < wet.length; i += 3) run.sim.schedule(wet[i]!, wet[i + 1]!, wet[i + 2]!);
    scheduled = wet.length / 3;
  } else {
    const [x, y, z] = r.edit;
    run.edit([{ x, y, z, op: 'set', value: STONE << 8, expect: storeValue(store, x, y, z), looseFluid: true }]);
    // What the edit's hooks scheduled (its voxel and 6 neighbours), read, not assumed.
    scheduled = run.sim.pendingCount();
  }
  let ticks = 0;
  while (run.sim.pendingCount() > 0 && ticks < SPILL_TICK_LIMIT) {
    run.tick();
    ticks++;
  }
  assertDecoratedReads(run, `spillRederive ${mode}`);
  const edited = mode === 'oneEdit' ? voxelKey(r.edit[0], r.edit[1], r.edit[2]) : -1;
  const changed: Array<[number, number, number, number, number, number]> = [];
  changedVoxelsIn(run, interior, (x, y, z, generated, current) => {
    const k = voxelKey(x, y, z);
    if (k !== edited) changed.push([k, x, y, z, generated, current]);
  });
  changed.sort((a, b) => a[0] - b[0]);
  const lake = fluidComponent({
    value: (x, y, z) => {
      if (!inInterior(x, z)) return -1;
      const v = storeValue(store, x, y, z);
      return water(v) ? v : -1;
    },
  }, r.lake[0], r.lake[1], r.lake[2]);
  return {
    voxelsChanged: changed.length, scheduled, ticks, lakeVoxels: lake.size,
    examples: changed.slice(0, 16).map(([, x, y, z, generated, current]) => [x, y, z, generated, current] as const),
  };
}

// ---------------------------------------------------------------- F2 (Task 38; §12.1, Point 3 (a), D35, D39)

/**
 * A worst flood's kind (§12.1, Point 3 (a)): a finite lake or closed flooded cave breached into a cave net, or the ocean
 * wall (SP7c's); SP7d's (approval II, SP7d spec §10.1): `'pastedWater'`, a maximal paste of finite water sealed in rock
 * and released into a cave net, and `'permanentBreach'`, a generated body the classifier makes permanent breached into one.
 */
export type WorstFloodKind = 'lake' | 'floodedCave' | 'oceanWall' | 'pastedWater' | 'permanentBreach';

/**
 * A pinned worst flood (Task 38's scan, Step 0; SP7d Task 21's): its kind; the caves group, profile and seed of the
 * region it was found in; the region it runs on (the body's or box's and the net's bounding columns plus 4 rings, or as
 * its pin says, so every column the flood touches has its classifier's 9 × 9 inside and nothing parks at an edge); the
 * breach voxel (a lake, flooded cave or permanent body: the rim voxel between the body and the net nearest the body's
 * centre; the ocean wall: the solid voxel between the sea and the net; a paste: a shell voxel of its box with the net's
 * air on its outer side); the body's (a paste's: `MAX_STEP_EDITS`) and the net's voxels as the scan counted them; its
 * busy-tick p95 run to rest at the cap its pin names (recorded, machine-dependent); and a paste's box.
 */
export interface WorstFlood {
  readonly kind: WorstFloodKind;
  readonly group: 'default' | 'presets' | 'biomes';
  readonly profile: string;
  readonly seed: string;
  readonly region: { readonly cx0: number; readonly cz0: number; readonly w: number; readonly h: number };
  readonly breach: readonly [number, number, number];
  readonly bodyVoxels: number;
  readonly netVoxels: number;
  readonly busyP95Ms: number /* the scan's, recorded */;
  /**
   * A `'pastedWater'` flood's paste (SP7d approval II): `box` (exclusive ends) written whole with finite water
   * (`WATER_SOURCE | FLUID_FINITE`, `MAX_STEP_EDITS` voxels) by `floodRunOf` before it returns, then released by the
   * edit at `breach`; null for every other kind.
   */
  readonly paste: { readonly box: ScenarioBox } | null;
}

/**
 * The pinned worst floods (SP7d approval II, spec §10.1; SP7d Task 21's scan at 61d15a5, 2026-12-16/17): the largest of
 * each of SP7d's kinds by updates to rest, found over the quick tier's seed '42' caves regions (every group), each run
 * as F2 runs it (`floodRunOf` + `runFlood`, cap `SIM_MAX_UPDATES` 256), in that order:
 * - `'pastedWater'`: of 18 boxes (per region, the bottom breach with the longest fall into a ≥ 100k net and the side
 *   breach at the box's lowest layer with the longest reach into one; each box the first valid of the ten
 *   `MAX_STEP_EDITS` shapes, no fluid inside, its one-voxel shell solid and dry), the heaviest: the biome region's (the
 *   default profile at chunk (−112, 80)) 64 × 32 × 16 box at (−1756, 81, 1570) over the 239,800-voxel net, breached at
 *   its floor's (−1740, 80, 1582) with 108 blocks of the net's air under it, at rest after 857,834 ticks and 219.3 M
 *   updates (805 s locally; the next, floating_islands' side breach, 211.8 M). Its region is the box's and the net's
 *   bounding columns plus 8 rings (4 rings left 3 touched columns' windows outside it): at rest nothing parked and no
 *   touched column's 9 × 9 outside it. `busyP95Ms` that run's.
 * - `'permanentBreach'`: of 27 permanent bodies (per region the three largest with a rim voxel bordering a ≥ 100k net),
 *   the heaviest: cave_heavy's 236,820-voxel cave water at (16, −16) (SP7c's `F2_FLOOD` body, permanent by size under
 *   R-A′), breached at (688, −31, 176) into the 280,961-voxel net: its flow at rest after 187 ticks and 671 updates
 *   (SP7d's, whose water stopped after 12 blocks), the first touch's searches its p95. Every permanent breach reads 7
 *   to 671 updates.
 * SP7c's two floods (a flooded cave, the ocean wall) are permanent under R-A′ and read almost nothing (approval II).
 */
export const WORST_FLOODS: readonly WorstFlood[] = [
  {
    kind: 'pastedWater', group: 'biomes', profile: 'default', seed: '42', region: { cx0: -120, cz0: 82, w: 25, h: 32 },
    breach: [-1740, 80, 1582], bodyVoxels: 32_768, netVoxels: 239_800, busyP95Ms: 1.31, paste: { box: [-1756, 81, 1570, -1692, 113, 1586] },
  },
  {
    kind: 'permanentBreach', group: 'biomes', profile: 'cave_heavy', seed: '42', region: { cx0: 25, cz0: 1, w: 27, h: 19 },
    breach: [688, -31, 176], bodyVoxels: 236_820, netVoxels: 280_961, busyP95Ms: 4.1, paste: null,
  },
];

/**
 * F2's flood on the full tier (SP7d approval II; rulings R29's rule kept): the heavier of `WORST_FLOODS` by updates to
 * rest, the paste (219.3 M updates against the permanent breach's 671).
 */
export const F2_FLOOD: WorstFlood = WORST_FLOODS.find((f) => f.kind === 'pastedWater')!;

/**
 * F2's flood on the quick tier (SP7d approval II; re-pinned lighter by Task 21b, the user's choice 2026-12-17, "Más
 * ligera solo en CI (Recomendado)", rulings R30): no full-drain paste fits a quick job (the 18 scanned rest after
 * 50.2 M to 219.3 M updates, 249 to 930 s locally), so CI reads a paste breached on a side face above its floor (the
 * water at and above the breach's layer drains): the heaviest candidate (by updates to rest) whose quick `rest` job
 * projects ≤ 5:20 on an EPYC 7763 draw. The 7763 rule (Task 21b, from CI run 49969495360's quick `rest`, 7:34: the
 * file's first F2 test 302.4 s against 137.1 s locally, ×2.21; noise 289 s; the file's other tests 126 s; overhead
 * 23 s): max(289 s, 126 s + 2.21 × the flood test's cold local seconds) + 23 s ≤ 320 s, so the flood test ≤ about 77 s
 * locally, cold (its region cache moved away, `--maxWorkers=3`). Task 21's quick family (Step 1: the scan's top side
 * breaches per region, each box placed with its layer h at the breach's height) and more layers of its default box,
 * re-verified at HEAD (no fluid inside, the shell solid and dry, the breach on it beside the net's air) and timed cold
 * one at a time (Task 21b, 2026-12-17): the default region (−16, −16)'s 64 × 32 × 16 box breached at (−180, −32, −94)
 * at layer 22 (Task 21's pin: 37.6 M, 137.1 s, 7:32), 24 (28.4 M, 103.1 s, 6:17), 25 (24.6 M, 89.9 s, 5:48) and 26
 * (20.4 M, 75.2 s, 5:15); archipelago's at layer 21 (19.5 M, 68.6 s, 5:12). The pin, the heaviest that fits:
 * archipelago (−8, −32)'s 32³ box at (90, 27, −291), breached on its west face at (89, 47, −275), layer 20 (its top 12
 * layers, 12,288 voxels, drain into the 355,150-voxel net): at rest after 245,137 ticks and 21.5 M updates, the flood
 * test 74.4 s locally cold (5:13 on the rule). Its region the box's and the net's bounding columns plus 4 rings: at
 * rest nothing parked and no touched column's 9 × 9 outside it. The full tier reads `F2_FLOOD`; the same bounds gate
 * both.
 */
export const F2_QUICK_FLOOD: WorstFlood = {
  kind: 'pastedWater', group: 'presets', profile: 'archipelago', seed: '42', region: { cx0: -11, cz0: -26, w: 23, h: 22 },
  breach: [89, 47, -275], bodyVoxels: 32_768, netVoxels: 355_150, busyP95Ms: 1.11, paste: { box: [90, 27, -291, 122, 59, -259] },
};

/** The flood F2 reads on `tier`: `F2_FLOOD` on full, `F2_QUICK_FLOOD` on quick (fast reads no F2). */
export function f2FloodOf(tier: 'fast' | 'quick' | 'full'): WorstFlood {
  return tier === 'full' ? F2_FLOOD : F2_QUICK_FLOOD;
}

/**
 * F2's tick limit at `cap` (plan, rulings R33): 60,000 ticks (50 minutes simulated) at cap 8,192, scaled by 8,192 ÷ the
 * cap, so a run at a lowered `SIM_MAX_UPDATES` can still reach rest (the quick flood needs 80,365 ticks at cap 128); a
 * flood not at rest by then reads not at rest.
 */
export function f2TickLimit(cap: number): number {
  return Math.ceil((60_000 * 8_192) / cap);
}
/** The ticks between two trailer samples (the autosave's 2 s at 20 TPS, §5.5). */
export const F2_TRAILER_SAMPLE_TICKS = 40;

/** A worst flood's engine (`StoreSimRun` over its region) and its breach. */
export interface FloodRun extends StoreSimRun {
  readonly flood: WorstFlood;
  breach(): void /* the breach voxel broken through applyEdits, its 7 voxels scheduled */;
}

/** World voxel (x, y, z)'s final value (`block << 8 | fluid`) in `store`, read in a read section of its own. */
function storeValue(store: RegionView['store'], x: number, y: number, z: number): number {
  store.enterRead();
  try {
    const v = store.final(x >> 4, z >> 4);
    if (v === null) throw new Error(`storeValue: column (${x >> 4}, ${z >> 4}) has no final set`);
    return (v.block(x & 15, y, z & 15) << 8) | v.fluid(x & 15, y, z & 15);
  } finally {
    store.exitRead();
  }
}

/**
 * `flood`'s engine (`storeSimRunOf` over `flood.region`, seed and profile, worker bundle `fluidSimFloodWorker-<tier>`,
 * no disc: every column inside it; the cap `o.maxUpdates`, the drying `o.drying`); `breach()` breaks the breach voxel with a click (air
 * where the player saw its value, `looseFluid`) through `edit`, whose hooks schedule its 7 voxels. The scan (Step 0)
 * runs its candidates through it. A `'pastedWater'` flood's paste (SP7d approval II) is written before it returns, all
 * untimed: one `edit` batch of the box's `MAX_STEP_EDITS` voxels, each a `set` to finite water (`(AIR << 8) |
 * WATER_SOURCE | FLUID_FINITE`, `expect` its value now, `still` and `tool` as the page's paste writes it:
 * `pasteBatch.ts`; a `looseFluid` set would break the box's rock instead, the loose rule's break), then ticks until
 * nothing is pending, at most `f2TickLimit` ticks (the box's 8/8 water sealed in rock has no room, so nothing is
 * written), so F2, `sim.tick` and `persist.flush.flood` all count from the release.
 */
export async function floodRunOf(flood: WorstFlood, o: { readonly maxUpdates?: number; readonly drying?: Drying | null } = {}): Promise<FloodRun> {
  const tier = process.env.METRICS_TIER ?? 'bench';
  const run = await storeSimRunOf({
    seed: flood.seed, profile: flood.profile as ProfileId, ...flood.region, workerDir: `fluidSimFloodWorker-${tier}`, disc: null,
    ...(o.maxUpdates === undefined ? {} : { maxUpdates: o.maxUpdates }), ...(o.drying === undefined ? {} : { drying: o.drying }),
  });
  if (flood.paste !== null) {
    const [x0, y0, z0, x1, y1, z1] = flood.paste.box;
    const edits: Edit[] = [];
    for (let y = y0; y < y1; y++) {
      for (let z = z0; z < z1; z++) {
        for (let x = x0; x < x1; x++) {
          edits.push({ x, y, z, op: 'set', value: (AIR << 8) | WATER_SOURCE | FLUID_FINITE, expect: storeValue(run.view.store, x, y, z), still: true, tool: true });
        }
      }
    }
    run.edit(edits);
    // Bounded by F2's tick limit at the run's cap: a paste still pending past it is a broken fixture, not a slow one.
    const limit = f2TickLimit(run.maxUpdates);
    for (let t = 0; run.sim.pendingCount() > 0; t++) {
      if (t >= limit) throw new Error(`floodRunOf: the paste still pending after ${limit} ticks`);
      run.tick();
    }
  }
  return {
    ...run, flood,
    breach() {
      const [x, y, z] = flood.breach;
      run.edit([{ x, y, z, op: 'set', value: AIR << 8, expect: storeValue(run.view.store, x, y, z), looseFluid: true }]);
    },
  };
}

/**
 * The worst flood of `kind` (`WORST_FLOODS`' entry; 'heavier': `F2_FLOOD`) on its engine (`floodRunOf`), not yet
 * breached. Throws when no flood of `kind` is pinned.
 */
export async function worstFlood(kind: WorstFloodKind | 'heavier', o: { maxUpdates?: number } = {}): Promise<FloodRun> {
  const flood = kind === 'heavier' ? F2_FLOOD : WORST_FLOODS.find((f) => f.kind === kind);
  if (flood === undefined) throw new Error(`worstFlood: no '${kind}' flood is pinned`);
  return floodRunOf(flood, o);
}

/** A simulated sim MESH's duration (plan): 30 ms from its issue to its settle. */
export const REMESH_MESH_MS = 30;

/** `remeshRing`'s throttle over the run's posts. */
export interface RemeshRing {
  /** A `ticked` post at `nowMs` (the ring advanced to it first): every column of `dirty` (colKeys) marked. */
  post(dirty: Float64Array, nowMs: number): void;
  /** Runs the simulated MESH jobs up to `nowMs`: each settle and each slot falling due issues what the ring gives. */
  advance(nowMs: number): void;
  /** The most sim MESH issues of one column inside any 1 s window (t − 1,000, t]: F2's `remeshHz`. */
  readonly maxHz: number;
  /** The most sim MESH jobs in flight at once. */
  readonly inFlightMax: number;
}

/**
 * The sim's remesh throttle in Node (§5.3, D25; F2's `remeshHz`): a `createSimRing` (`SIM_REMESH_MS`,
 * `SIM_MESH_IN_FLIGHT`) over at most `o.slots` columns (each colKey given a slot at its first post), fed by the run's
 * posts, each issued MESH settling `REMESH_MESH_MS` later (plan). Between posts it runs as an event loop: at each settle
 * and at each time a queued slot falls due it takes every slot the ring gives (as the coordinator's pump does, at least
 * as often), so the issues it counts per column, in sliding 1 s windows, bound the coordinator's.
 */
export function remeshRing(o: { slots: number }): RemeshRing {
  const ring = createSimRing({ slots: o.slots, intervalMs: SIM_REMESH_MS, inFlightCap: SIM_MESH_IN_FLIGHT });
  const slotOf = new Map<number, number>();
  /** Each slot's last issue (ms), as the ring keeps it, and its issues inside the last second, oldest first. */
  const lastIssue = new Float64Array(o.slots).fill(-Infinity);
  const windows: number[][] = [];
  const queued = new Set<number>();
  /** The jobs in flight, by settle time (every job lasts `REMESH_MESH_MS`, so issue order is settle order). */
  const flying: Array<{ readonly slot: number; readonly doneAt: number }> = [];
  let cur = -Infinity;
  let maxHz = 0;
  let inFlightMax = 0;
  /** Settles every job due by `t`, then issues every slot the ring gives at `t`. */
  const step = (t: number): void => {
    while (flying.length > 0 && flying[0]!.doneAt <= t) ring.done(flying.shift()!.slot);
    for (let s = ring.next(t); s >= 0; s = ring.next(t)) {
      ring.issued(s, t);
      queued.delete(s);
      lastIssue[s] = t;
      flying.push({ slot: s, doneAt: t + REMESH_MESH_MS });
      inFlightMax = Math.max(inFlightMax, ring.inFlight);
      const win = windows[s]!;
      win.push(t);
      while (win[0]! <= t - 1000) win.shift();
      maxHz = Math.max(maxHz, win.length);
    }
  };
  const advance = (nowMs: number): void => {
    for (;;) {
      let t = flying.length > 0 ? flying[0]!.doneAt : Infinity;
      if (ring.inFlight < SIM_MESH_IN_FLIGHT) for (const s of queued) t = Math.min(t, Math.max(cur, lastIssue[s]! + SIM_REMESH_MS));
      if (t > nowMs) break;
      cur = Math.max(cur, t);
      step(cur);
    }
    cur = Math.max(cur, nowMs);
    step(cur);
  };
  return {
    post(dirty, nowMs) {
      advance(nowMs);
      for (const key of dirty) {
        let s = slotOf.get(key);
        if (s === undefined) {
          s = slotOf.size;
          if (s >= o.slots) throw new RangeError(`remeshRing: more than ${o.slots} columns posted`);
          slotOf.set(key, s);
          windows.push([]);
        }
        ring.mark(s, nowMs);
        queued.add(s);
      }
      step(cur);
    },
    advance,
    get maxHz() { return maxHz; },
    get inFlightMax() { return inFlightMax; },
  };
}

/** `runFlood`'s figures (§12.1's F2 rows, Point 3 (a), D35, D39). */
export interface FloodFigures {
  /** Nothing pending and nothing parked at the first rest: nothing moves; films may wait for their timers (SP7e spec §7.3). */
  readonly atRest: boolean;
  /** The ticks run from the breach until nothing was pending (the first rest), or the limit. */
  readonly ticksToRest: number;
  /** The run's tick limit (`o.tickLimit`, default `f2TickLimit` of the run's cap). */
  readonly tickLimit: number;
  /** Σ `updates`. */
  readonly updatesTotal: number;
  /** Σ max(0, `updates` − the cap) (0 by construction). */
  readonly updatesOverCap: number;
  /** The most updates deferred in one tick. */
  readonly deferredMax: number;
  /** Σ `storeFullDefers`. */
  readonly storeFullDefers: number;
  /** The most pending entries after a tick. */
  readonly pendingTicksPeak: number;
  /** The most trailer bytes over the samples (every `F2_TRAILER_SAMPLE_TICKS`): Σ over columns of the record with ticks and timers minus without. */
  readonly trailerBytesPeak: number;
  /** The most ticks past a column's 65,535 over the samples (Σ `trailerOver`). */
  readonly trailerDropped: number;
  /** The most (column, section) groups one commit wrote (rulings R17: against the writer's headroom). */
  readonly groupsPeak: number;
  /** The drying timers at the first rest (all of them run: no ended one is left there), and the most at the trailer samples. */
  readonly timersAtRest: number;
  readonly timersPeak: number;
  /** At the first rest, Σ over columns with entries of the encoded record (`encodeColumnSections`, the timers' records in its trailer), in bytes. */
  readonly diffBytes: number;
  /** At the first rest, the voxels whose value differs from the generated one (`entryFor`'s rule, modulo bit 7 on generated-finite water). */
  readonly changedVoxels: number;
  /** At the first rest, the DiffStore's entries (`size`): `changedVoxels`' check. */
  readonly diffEntries: number;
  /** `diffBytes` ÷ `changedVoxels` at rest (D35); NaN when not at rest. */
  readonly diffBytesPerVoxel: number;
  /**
   * With `o.toDry`, the same ratio when the last film has dried too (NaN when that did not come within the limit) and
   * the ticks from the breach to it, or the limit; null without.
   */
  readonly diffBytesPerVoxelDry: number | null;
  readonly ticksToDry: number | null;
  /** With `o.toDry`, `updatesTotal` and `seconds` to that same moment (Task 25), the first rest's reads left out of the time; null without. */
  readonly updatesTotalDry: number | null;
  readonly secondsDry: number | null;
  /** `remeshRing`'s `maxHz`, fed every `SIM_POST_MS` with the commits' dirty columns. */
  readonly remeshHz: number;
  /**
   * The ticks with at least one update or held (§2.3: a held tick spends the classifier's search budget and moves
   * nothing; timed as busy, as the bench's `sim.tick` does, rulings R36), and their tick times (`tick()`, commit
   * included): p50, p95, max (ms).
   */
  readonly busyTicks: number;
  readonly busyP50Ms: number;
  readonly busyP95Ms: number;
  readonly busyMaxMs: number;
  /** The run's wall time from the breach (s). */
  readonly seconds: number;
  /** The columns the commits marked dirty (written, padded by a ring), and those whose 9 × 9 leaves the region. */
  readonly touchedColumns: number;
  readonly touchedOutside: number;
  /** Parked entries at the stop. */
  readonly parkedEnd: number;
  /** What the drain maps keep (`drainKept`), the most bytes over the trailer samples and at the stop (rulings R28 m4, R36). */
  readonly drainKeptPeak: DrainKept;
  readonly drainKeptEnd: DrainKept;
}

/** The q-quantile (nearest rank) of `xs`, sorted in place; NaN when empty. */
function quantile(xs: number[], q: number): number {
  if (xs.length === 0) return Number.NaN;
  xs.sort((a, b) => a - b);
  return xs[Math.min(xs.length - 1, Math.ceil(q * xs.length) - 1)]!;
}

/**
 * The trailer bytes and dropped ticks of `run` now: Σ over the columns holding ticks or timers of the encoded record with
 * them minus the same record without, and Σ `trailerOver`.
 */
function trailerSample(run: StoreSimRun): { bytes: number; dropped: number } {
  let bytes = 0;
  let dropped = 0;
  for (const key of run.sim.columnsWithTicks()) {
    const cx = colKeyCx(key);
    const cz = colKeyCz(key);
    const secs = run.diffs.columnSections(cx, cz);
    bytes += encodeColumnSections(secs, run.genKey, run.sim.ticksOf(cx, cz)).byteLength - encodeColumnSections(secs, run.genKey).byteLength;
    dropped += run.sim.trailerOver(cx, cz);
  }
  return { bytes, dropped };
}

/** Σ over `run`'s columns with entries of the encoded record, whole: its ticks and its timers in the trailer. */
function recordBytes(run: StoreSimRun): number {
  let bytes = 0;
  for (const key of run.diffs.columns()) {
    const cx = colKeyCx(key);
    const cz = colKeyCz(key);
    bytes += encodeColumnSections(run.diffs.columnSections(cx, cz), run.genKey, run.sim.ticksOf(cx, cz)).byteLength;
  }
  return bytes;
}

/**
 * The voxels of the columns `cols` (colKeys) whose final value differs from the generated one by `entryFor`'s rule
 * (the generated byte's class finite, `perm.classOf`, decides a difference by bit 7 alone); `each`, when given, receives
 * each of them with its generated and final values (F3's `spillRederive` lists its examples).
 */
function changedVoxelsIn(
  run: StoreSimRun, cols: Iterable<number>, each?: (x: number, y: number, z: number, generated: number, current: number) => void,
): number {
  const store = run.view.store;
  let n = 0;
  store.enterRead();
  try {
    for (const key of cols) {
      const cx = colKeyCx(key);
      const cz = colKeyCz(key);
      const f = store.final(cx, cz);
      const g = store.generated(cx, cz);
      if (f === null || g === null) continue;
      for (let sy = 0; sy < 24; sy++) {
        const fb = f.sectionBlocks(sy);
        const ff = f.sectionFluid(sy);
        const gb = g.sectionBlocks(sy);
        const gf = g.sectionFluid(sy);
        if (typeof fb === 'number' && typeof ff === 'number' && fb === gb && ff === gf) continue;
        for (let i = 0; i < 4096; i++) {
          const v = ((typeof fb === 'number' ? fb : fb[i]!) << 8) | (typeof ff === 'number' ? ff : ff[i]!);
          const gv = ((typeof gb === 'number' ? gb : gb[i]!) << 8) | (typeof gf === 'number' ? gf : gf[i]!);
          if (v === gv) continue;
          const x = 16 * cx + (i & 15);
          const y = MIN_Y + 16 * sy + (i >> 8);
          const z = 16 * cz + ((i >> 4) & 15);
          const finite = (v ^ FLUID_FINITE) === gv && fluidType(gv & 0xFF) === FLUID_WATER && run.perm.classOf(x, y, z) === CLASS_FINITE;
          if (entryFor(v, gv, finite) === NO_ENTRY) continue;
          n++;
          each?.(x, y, z, gv, v);
        }
      }
    }
  } finally {
    store.exitRead();
  }
  return n;
}

/**
 * F2's run (§12.1, Point 3 (a), D35, D39) on `run`, not yet breached: `breach()`, then ticks until nothing is pending,
 * at most `o.tickLimit` (default `f2TickLimit` of the run's cap, rulings R33), at simulated time tick · 50 ms. Per tick:
 * its time, `updates` against the cap (`run.maxUpdates`, the engine's own; rulings R34 m-8), `deferred`, `storeFullDefers`,
 * `pendingCount()` and the commit's groups; every `SIM_POST_MS` (2 ticks) the commits' dirty columns posted to
 * `remeshRing`, advanced every tick; every `F2_TRAILER_SAMPLE_TICKS` a trailer sample and the drain maps' kept bytes
 * (`drainKept`). At the stop, the **first rest**: the encoded records of the columns with entries (whole, the drying
 * timers that wait there in their trailers: SP7e spec §7.4) and the voxels differing from generated over the columns the
 * commits dirtied, `diffBytesPerVoxel` their ratio when at rest (nothing pending or parked; timers are not movement,
 * SP7e spec §7.3), else NaN. With `o.toDry` the run then goes on, inside the same limit, until no timer runs either,
 * and reads `diffBytesPerVoxelDry`, `ticksToDry`, `updatesTotalDry` and `secondsDry`; every other figure stays the first rest's.
 */
export function runFlood(run: FloodRun, o: { readonly tickLimit?: number; readonly toDry?: boolean } = {}): FloodFigures {
  const cap = run.maxUpdates;
  const limit = o.tickLimit ?? f2TickLimit(cap);
  const { view, sim, diffs } = run;
  const msPerTick = 1000 / SIM_TPS;
  const postEvery = SIM_POST_MS / msPerTick;
  const ring = remeshRing({ slots: (view.w + 2) * (view.h + 2) });
  const touched = new Set<number>();
  let postDirty = new Set<number>();
  const busy: number[] = [];
  let updatesTotal = 0;
  let updatesOverCap = 0;
  let deferredMax = 0;
  let storeFullDefers = 0;
  let pendingTicksPeak = 0;
  let trailerBytesPeak = 0;
  let trailerDropped = 0;
  let timersPeak = 0;
  let groupsPeak = 0;
  let drainKeptPeak = drainKept(run.drain);
  const t0 = performance.now();
  run.breach();
  let ticks = 0;
  while (sim.pendingCount() > 0 && ticks < limit) {
    const a = performance.now();
    const r = run.tick();
    const ms = performance.now() - a;
    ticks++;
    if (r.updates > 0 || r.held) busy.push(ms);
    updatesTotal += r.updates;
    updatesOverCap += Math.max(0, r.updates - cap);
    deferredMax = Math.max(deferredMax, r.deferred);
    storeFullDefers += r.storeFullDefers;
    pendingTicksPeak = Math.max(pendingTicksPeak, sim.pendingCount());
    groupsPeak = Math.max(groupsPeak, r.commit.groups);
    for (const key of r.commit.dirty) {
      touched.add(key);
      postDirty.add(key);
    }
    const now = ticks * msPerTick;
    if (ticks % postEvery === 0 && postDirty.size > 0) {
      ring.post(Float64Array.from(postDirty), now);
      postDirty = new Set();
    } else ring.advance(now);
    if (ticks % F2_TRAILER_SAMPLE_TICKS === 0) {
      const s = trailerSample(run);
      trailerBytesPeak = Math.max(trailerBytesPeak, s.bytes);
      trailerDropped = Math.max(trailerDropped, s.dropped);
      timersPeak = Math.max(timersPeak, sim.timerCount());
      const k = drainKept(run.drain);
      if (k.bytes > drainKeptPeak.bytes) drainKeptPeak = k;
    }
  }
  const seconds = (performance.now() - t0) / 1000;
  assertDecoratedReads(run, `runFlood ${run.flood.kind}`);
  if (postDirty.size > 0) ring.post(Float64Array.from(postDirty), (ticks + 1) * msPerTick);
  const atRest = sim.pendingCount() === 0 && sim.parkedCount() === 0;
  const diffBytes = recordBytes(run);
  const changedVoxels = changedVoxelsIn(run, touched);
  let touchedOutside = 0;
  for (const key of touched) {
    const cx = colKeyCx(key);
    const cz = colKeyCz(key);
    if (cx - 4 < view.cx0 || cx + 4 >= view.cx0 + view.w || cz - 4 < view.cz0 || cz + 4 >= view.cz0 + view.h) touchedOutside++;
  }
  const busyTicks = busy.length;
  const figures: FloodFigures = {
    atRest, ticksToRest: ticks, tickLimit: limit, updatesTotal, updatesOverCap, deferredMax, storeFullDefers, pendingTicksPeak, trailerBytesPeak, trailerDropped,
    groupsPeak, timersAtRest: sim.timerCount(), timersPeak,
    diffBytes, changedVoxels, diffEntries: diffs.size, diffBytesPerVoxel: atRest ? diffBytes / changedVoxels : Number.NaN,
    diffBytesPerVoxelDry: null, ticksToDry: null, updatesTotalDry: null, secondsDry: null, remeshHz: ring.maxHz,
    busyTicks, busyP50Ms: quantile(busy, 0.5), busyP95Ms: quantile(busy, 0.95), busyMaxMs: quantile(busy, 1), seconds,
    touchedColumns: touched.size, touchedOutside, parkedEnd: sim.parkedCount(), drainKeptPeak, drainKeptEnd: drainKept(run.drain),
  };
  if (o.toDry !== true) return figures;
  const t1 = performance.now();
  while ((sim.pendingCount() > 0 || sim.nextTimer() !== -1) && ticks < limit) {
    const r = run.tick();
    for (const key of r.commit.dirty) touched.add(key);
    updatesTotal += r.updates;
    ticks++;
  }
  const secondsDry = seconds + (performance.now() - t1) / 1000;
  assertDecoratedReads(run, `runFlood ${run.flood.kind}, to dry`);
  const dry = sim.pendingCount() === 0 && sim.parkedCount() === 0 && sim.timerCount() === 0;
  return { ...figures, diffBytesPerVoxelDry: dry ? recordBytes(run) / changedVoxelsIn(run, touched) : Number.NaN, ticksToDry: ticks, updatesTotalDry: updatesTotal, secondsDry };
}

// ---------------------------------------------------------------- DT1's simDiffs (Task 41; §12.1, §10)

/**
 * DT1's sim region (§12.1): the columns centred on the coast window's water spring (`SETTLE_WINDOWS[0]`, S(19, −30): the
 * spring at (1897, 97, −2815), column (118, −176), its outlet west), seed '42', the default profile, generated up to 'L'
 * (T on 2 rings more, D on 1): the engine's disc, simulation distance 4 at the spring's column (its columns within
 * ±4), with the 4 rings around it that its columns' classifier reads (the 9 × 9, SP7f spec §7.5), 17 × 17. The plan's
 * 6 × 6 (Task 41's brief) gave no run comparable with a cache hit: a dump holds the region's columns, never the T and D
 * rings a cold run also generates, so on a hit the edge columns' classifier parked (`classifyParked` 35) where the cold
 * run read the rings, and the hashes differed; its tickable 4 × 4 also held no sea. Columns outside the disc park
 * whatever the generation; the region's outer ring is outside it.
 */
export const DT1_SIM_REGION = { seed: '42', profile: 'default', cx0: 110, cz0: -184, w: 17, h: 17 } as const;

/**
 * The region of SP7e's lava cases on real terrain (its spec §15; the plan's Tasks 44, 45): the engine's disc, simulation
 * distance 4 round column (8, 2), which holds the window's 36 columns 6 … 11 × 0 … 5 (x 96-191, z 0-95, 71 generated lava
 * voxels that touch water), and the 4 rings around it that its columns' classifier reads.
 */
export const DT1_LAVA_REGION = { seed: '42', profile: 'default', cx0: 0, cz0: -6, w: 17, h: 17 } as const;

/** DT1's per-tick update cap (plan): low, so the edits' flows defer updates by tick 200 and the reload carries them. */
export const DT1_SIM_MAX_UPDATES = 64;

/** DT1's run length in ticks (§12.1): the edits, then 400 ticks in all. */
export const DT1_SIM_TICKS = 400;

/** A click (`looseFluid`) at (x, y, z) writing `value` where the player saw `seen`. */
const dt1Click = (x: number, y: number, z: number, value: number, seen: number): Edit => ({ x, y, z, op: 'set', value, expect: seen, looseFluid: true });

/**
 * DT1's scripted edit list (§12.1; Task 41's scratch scan of `DT1_SIM_REGION` at HEAD), each a click applied once the
 * engine's `simTick` reads `atTick` (before the next tick), with the sim handler's hooks; `expect` is the voxel's value
 * then (`runDt1Sim` checks it):
 * - tick 0: a gravel rim block broken between a closed flooded cave (its water at x + 1 and above) and a dry drop
 *   (below, dry below it), so the cave drains through it. SP7d Task 22 re-scanned the rims (SP7d spec §10.1,
 *   `### Water`): SP7c's rim (1854, 29, −2838) now borders permanent water (its cave's water connects to 136,985 water
 *   voxels inside the region, up to y 63), so its break lets out a permanent flow and drains nothing. This cave is
 *   finite under R-A′: 931 tagged voxels, x 1891 … 1914, y 56 … 66, z −2769 … −2755 (it fits the footprint on both
 *   axes). Of the scan's 41 rims of finite caves of at most 1,000 voxels inside the disc, it is the one whose drain
 *   keeps the most due past the cap (570 updates deferred at tick 200, 43,184 over ticks 150-250), so the reload
 *   carries deferred ticks;
 * - tick 20: stone placed across the spring's fall, in its outlet (level-1 water), so the fall pulls back;
 * - tick 40: a bucket's 8/8 (`WATER_SOURCE | FLUID_FINITE`) placed in the air on land (snow below, no water within 4);
 * - tick 60: a sand block broken beside the sea (sea level, the sea at x − 1), so the sea flows into it. SP8b1's ice
 *   covers a part of this sea and stops 6 blocks away, so the click does the same in both worlds;
 * - tick 120: the tick-20 stone broken, so the fall returns;
 * - tick 200: stone placed in a dry voxel at lx 15 of column (117, −179), whose east neighbour (118, −179) holds no
 *   entry, so at the save that neighbour holds the edit's ticks (due at the next water step, 205) and no entries: a
 *   tick-only column (an edit at 198 would be due at the grid tick 200 and run before the save, rulings R59).
 * Every edit's column lies inside the disc.
 */
export const DT1_SIM_EDITS: readonly { readonly atTick: number; readonly edit: Edit }[] = [
  { atTick: 0, edit: dt1Click(1900, 58, -2757, AIR << 8, GRAVEL << 8) },
  { atTick: 20, edit: dt1Click(1896, 97, -2815, STONE << 8, (AIR << 8) | 17) },
  { atTick: 40, edit: dt1Click(1864, 92, -2824, (AIR << 8) | WATER_SOURCE | FLUID_FINITE, AIR << 8) },
  { atTick: 60, edit: dt1Click(1843, 63, -2860, AIR << 8, SAND << 8) },
  { atTick: 120, edit: dt1Click(1896, 97, -2815, AIR << 8, STONE << 8) },
  { atTick: 200, edit: dt1Click(1887, 68, -2856, STONE << 8, AIR << 8) },
];

/** One batch of a DT1 run, applied once `simTick` reads `atTick`, before the next tick. */
export interface Dt1Edit { readonly atTick: number; readonly edits: readonly Edit[] }

/** What a DT1 run plays: its region, its batches by tick, and the drying waits (absent: the engine's own). */
export interface Dt1Case {
  readonly region: { readonly seed: string; readonly profile: 'default'; readonly cx0: number; readonly cz0: number; readonly w: number; readonly h: number };
  /** Of its own, since files run side by side: `dt1LavaWorker-<tier>`. */
  readonly workerDir: string;
  readonly edits: readonly Dt1Edit[];
  readonly drying?: Drying;
}

const DT1_TIER = (process.env.METRICS_TIER ?? 'fast') as 'fast' | 'quick' | 'full';

/** SP7c's case: `DT1_SIM_REGION` and `DT1_SIM_EDITS`, the engine's own drying. */
const DT1_SIM: Dt1Case = {
  region: DT1_SIM_REGION, workerDir: dt1SimWorkerDir(DT1_TIER), edits: DT1_SIM_EDITS.map(({ atTick, edit }) => ({ atTick, edits: [edit] })),
};

/** The least corner of `DT1_LAVA`'s paste. */
const DT1_PASTE = [110, 101, 9] as const;

/**
 * DT1 with lava (SP7e spec §15; Task 45), saved and reloaded at tick 109 (`test/metrics/dt1Lava.metric.ts`). Each place is
 * the first that fits in the window's columns 6 … 11 × 0 … 5 of `DT1_LAVA_REGION`, by cz, cx and the index in the column.
 * The short drying waits let films dry inside the 400 ticks.
 */
export const DT1_LAVA: Dt1Case = {
  region: DT1_LAVA_REGION,
  workerDir: `dt1LavaWorker-${DT1_TIER}`,
  drying: { restTicks: 60, stepTicks: 20 },
  edits: [
    // The deepslate between an endless pool's standing lava (source, at x + 1) and dry air (at x − 1 and below that) breaks:
    // the lava runs out.
    { atTick: 0, edits: [dt1Click(107, -32, 82, AIR << 8, DEEPSLATE << 8)] },
    // The deepslate beside the generated water (111, −17, 93), with standing lava at z − 1 and below it, breaks: the water
    // flows in and both voxels of lava turn to rock. The first with two, whether or not the contacts are rock already
    // (SP8b1 spec §4.8).
    { atTick: 20, edits: [dt1Click(111, -17, 92, AIR << 8, DEEPSLATE << 8)] },
    // A bucket of small water in dry air on flat stone (7 × 7 of it), no fluid within 8 blocks: at rest by tick 75 as 7
    // films, six of 1/8 and one of 2/8, whose first timers still run at tick 109; the last is dry by tick 200.
    { atTick: 60, edits: [dt1Click(116, 82, 4, (AIR << 8) | WATER_SOURCE | FLUID_FINITE, AIR << 8)] },
    // Pasted water, 12 × 2 × 12, over a slope: no dry box of that size lies on flat ground in the disc, so this is the
    // first with ground under at least half of it (74 of 144). Its 288 cells and their 384 outer neighbours ask for 672
    // places, and a step has 320 at the cap of 64: 745 ticks wait at tick 109, 742 of them put off.
    {
      atTick: 100,
      edits: Array.from({ length: 288 }, (_, i): Edit => ({
        x: DT1_PASTE[0] + (i % 12), y: DT1_PASTE[1] + Math.floor(i / 144), z: DT1_PASTE[2] + (Math.floor(i / 12) % 12),
        op: 'set', value: (AIR << 8) | WATER_SOURCE, expect: AIR << 8, still: true, tool: true,
      })),
    },
  ],
};

/**
 * DT1's hash of the sim's state (§12.1, §10): FNV-1a 64, hex, over every column holding entries or ticks in ascending
 * colKey order, each folded as its cx, its cz (u32), its record's byte length (u32) and its record,
 * `encodeColumnSections` of its DiffStore sections under `genKey` with its trailer's records (`sim.ticksOf`: the pending
 * ticks with their remaining delay, the parked ones with their frozen delay, the drying timers with their wait). Equal
 * hashes: the same entries and the same pending ticks and timers, due at the same remaining delays.
 */
export function simStateHash(diffs: DiffStore, sim: FluidSim, genKey: Hash64): string {
  const keys = new Set<number>(diffs.columns());
  for (const key of sim.columnsWithTicks()) keys.add(key);
  const fnv = createFnv64();
  for (const key of Float64Array.from(keys).sort()) {
    const cx = colKeyCx(key);
    const cz = colKeyCz(key);
    const bytes = encodeColumnSections(diffs.columnSections(cx, cz), genKey, sim.ticksOf(cx, cz));
    fnv.updateU32LE(cx).updateU32LE(cz).updateU32LE(bytes.byteLength).update(bytes);
  }
  return hex64(fnv.digest());
}

/** `runDt1Sim`'s options (§12.1): the region's order, threads and warmth, and the tick of the save and reload (null: none). */
export interface Dt1SimOptions {
  readonly order: RegionOrder;
  readonly threads: 1 | 4;
  readonly cache: boolean;
  readonly reloadAt: number | null;
  /** The region and the edits; absent: SP7c's, `DT1_SIM_REGION` and `DT1_SIM_EDITS`. */
  readonly of?: Dt1Case;
}

/** `runDt1Sim`'s answer. */
export interface Dt1SimRun {
  /** `simStateHash` after `DT1_SIM_TICKS` ticks. */
  readonly hash: string;
  /** The engine's `classifyParked` at the end (the reload run's: the engine before the reload plus the one after). */
  readonly classifyParked: number;
  /** At the reload, the decoded ticks due at the next tick that were deferred: due by the reload's tick, not run (0 without). */
  readonly deferredAtReload: number;
  /** At the reload, the decoded columns holding ticks and no entries (0 without). */
  readonly tickOnlyAtReload: number;
  /** At the reload, the decoded ticks (timers aside) whose voxel, or one of its 6 neighbours, holds lava (0 without). */
  readonly lavaAtReload: number;
  /** At the reload, the decoded drying timers (0 without). */
  readonly timersAtReload: number;
  /** At the reload, the decoded ticks that a full step put off (`tickAge` above 0; 0 without). */
  readonly agedAtReload: number;
  /** The entries at the end that are rock (`OBSIDIAN`, `COBBLESTONE`, `STONE`) over a generated fluid voxel. */
  readonly rock: number;
  /** The region came from its dump (the first generation's, the one before any reload). */
  readonly cacheHit: boolean;
  /** The run's wall time (s), generation included. */
  readonly seconds: number;
}

/** `Dt1SimRun`'s figures at the reload, for a run without one. */
const NO_RELOAD = { deferredAtReload: 0, tickOnlyAtReload: 0, lavaAtReload: 0, timersAtReload: 0, agedAtReload: 0 } as const;

/** The world id DT1's reload flushes under. */
const DT1_WORLD = 'dt1';

/**
 * DT1's engine over `c.region` (`storeSimRunOf`, worker bundle `c.workerDir`), at `DT1_SIM_MAX_UPDATES`, the disc of
 * simulation distance 4, `c.drying`'s waits.
 */
function dt1Engine(c: Dt1Case, o: { order: RegionOrder; threads: 1 | 4; cache: boolean; diff?: ReadonlyMap<number, ColumnDiff> }): Promise<StoreSimRun> {
  return storeSimRunOf({
    ...c.region, workerDir: c.workerDir, disc: 4, maxUpdates: DT1_SIM_MAX_UPDATES, order: o.order, threads: o.threads, cache: o.cache,
    ...(o.diff === undefined ? {} : { diff: o.diff }), ...(c.drying === undefined ? {} : { drying: c.drying }),
  });
}

/** World voxel (x, y, z)'s final value in `run`'s store (`storeValue`). */
const dt1Value = (run: StoreSimRun, x: number, y: number, z: number): number => storeValue(run.view.store, x, y, z);

/**
 * Applies `edits`, one batch, on `run` (`StoreSimRun.edit`, the handler's hooks), throwing when a voxel's value is not its
 * `expect`, when the batch is refused or when it writes nothing: DT1's batches are each accepted and each changes the world.
 */
function dt1Apply(run: StoreSimRun, { atTick, edits }: Dt1Edit): void {
  for (const e of edits) {
    const before = dt1Value(run, e.x, e.y, e.z);
    if (before !== e.expect) throw new Error(`DT1's edits: at tick ${atTick} (${e.x}, ${e.y}, ${e.z}) holds ${before}, not ${e.expect}`);
  }
  run.edit(edits);
  if (edits.every((e) => dt1Value(run, e.x, e.y, e.z) === e.expect)) throw new Error(`DT1's edits: the batch at tick ${atTick} wrote nothing`);
}

/** Whether voxel (x, y, z) of `run`, or one of its 6 neighbours, holds lava now. */
function dt1NearLava(run: StoreSimRun, x: number, y: number, z: number): boolean {
  const lava = (a: number, b: number, c: number): boolean => b >= MIN_Y && b < MIN_Y + HEIGHT && fluidType(dt1Value(run, a, b, c) & 0xFF) === FLUID_LAVA;
  return lava(x, y, z) || lava(x - 1, y, z) || lava(x + 1, y, z) || lava(x, y - 1, z) || lava(x, y + 1, z) || lava(x, y, z - 1) || lava(x, y, z + 1);
}

/** `Dt1SimRun.rock` of `run` now. */
function dt1Rock(run: StoreSimRun): number {
  const { store } = run.view;
  let n = 0;
  store.enterRead();
  try {
    for (const key of run.diffs.columns()) {
      const g = store.generated(colKeyCx(key), colKeyCz(key))!;
      for (const [sy, section] of run.diffs.columnSections(colKeyCx(key), colKeyCz(key))!) for (const [idx, value] of section) {
        const state = value >>> 8;
        if (state !== OBSIDIAN && state !== COBBLESTONE && state !== STONE) continue;
        if (hasFluid(generatedAt(g, idx & 15, MIN_Y + 16 * sy + (idx >> 8), (idx >> 4) & 15) & 0xFF)) n++;
      }
    }
  } finally {
    store.exitRead();
  }
  return n;
}

/**
 * The sim handler's flush and load, through bytes (§5.5, §8.1; `simHandler.ts`' `runFlush` and `runLoad`): the timed
 * columns marked dirty (the flush re-encodes them once ticks ran), `flushSyncPart` with the engine as its `TickSource`
 * into a `MemoryKV`, then the world's records read back and decoded (`decodeColumnDiff` against today's state table).
 */
async function dt1SaveAndRead(run: StoreSimRun): Promise<Array<{ key: number; decoded: DecodedColumn }>> {
  // A flush that cannot wait (hide, close, leave) closes an open step first (`runFlush`, rulings R59): the save lies
  // between whole steps.
  run.sim.closeStep();
  run.diffs.markDirty(run.sim.timedColumns());
  const state: StateRecord = {
    worldId: DT1_WORLD, flushSeq: 1, updated: 1, player: null, time: { t: 0.25, speedIndex: 0 }, hotbar: { v: 1, active: 0, slots: [] }, places: [],
  };
  const part = flushSyncPart(run.diffs, DT1_WORLD, run.genKey, state, null, null, run.sim);
  const kv = createMemoryKV();
  const w = await kv.write(part.ops);
  if (w.status !== 'complete') throw new Error(`DT1: the flush did not commit (${w.status})`);
  const [all] = await kv.read([{ op: 'getAll', store: 'diffs', range: worldRange(DT1_WORLD) }]);
  const { keys, values } = all as { keys: ReadonlyArray<readonly [string, number]>; values: readonly unknown[] };
  const states = todayStateTable().length;
  return keys.map((k, i) => ({ key: k[1], decoded: decodeColumnDiff(values[i] as Uint8Array, states) }));
}

/** DT1's engine state between two stretches of ticks: its case, the engine, the next batch and the offset of its `simTick`. */
interface Dt1Leg {
  readonly of: Dt1Case;
  readonly run: StoreSimRun;
  next: number;
  readonly offset: number;
}

/**
 * Ticks `leg` until `offset + simTick` reads `stop` (a held tick, §2.3, does not advance it), applying the case's
 * batches at their ticks before the tick that reaches them and those due at `stop` too; `before(t)` runs before each tick.
 */
function dt1Advance(leg: Dt1Leg, stop: number, before: (t: number) => void = () => {}): void {
  const { edits } = leg.of;
  for (;;) {
    const t = leg.offset + leg.run.sim.simTick;
    while (leg.next < edits.length && edits[leg.next]!.atTick === t) dt1Apply(leg.run, edits[leg.next++]!);
    if (leg.next < edits.length && edits[leg.next]!.atTick < t) throw new Error('runDt1Sim: the edits are out of order');
    if (t >= stop) return;
    before(t);
    leg.run.tick();
  }
}

/** `leg` at `DT1_SIM_TICKS`: every edit applied, and its state's `simStateHash`. */
function dt1Hash(leg: Dt1Leg): string {
  if (leg.next < leg.of.edits.length) throw new Error(`runDt1Sim: ${leg.of.edits.length - leg.next} edits not applied by tick ${DT1_SIM_TICKS}`);
  assertDecoratedReads(leg.run, 'runDt1Sim');
  return simStateHash(leg.run.diffs, leg.run.sim, leg.run.genKey);
}

/**
 * One DT1 sim run (§12.1, §10; the SP7c plan's Task 41): `DT1_SIM_REGION` generated up to 'L' in `o.order` on
 * `o.threads` threads, through the region cache when `o.cache`; the engine as the sim worker wires it (`storeSimRunOf`)
 * at `DT1_SIM_MAX_UPDATES`, the disc over the region; `DT1_SIM_EDITS` at their ticks; ticks until `simTick` reads
 * `DT1_SIM_TICKS` (a held tick, §2.3, does not advance it); `simStateHash`. With `o.reloadAt`, `runDt1SimReloaded`'s
 * reloaded run. With `o.of`, another case's region, edits and drying waits.
 */
export async function runDt1Sim(o: Dt1SimOptions): Promise<Dt1SimRun> {
  if (o.reloadAt !== null) return (await runDt1SimReloaded({ ...o, reloadAt: o.reloadAt })).reloaded;
  const t0 = performance.now();
  const c = o.of ?? DT1_SIM;
  const leg: Dt1Leg = { of: c, run: await dt1Engine(c, o), next: 0, offset: 0 };
  dt1Advance(leg, DT1_SIM_TICKS);
  return {
    hash: dt1Hash(leg), classifyParked: leg.run.sim.classifyParked, ...NO_RELOAD, rock: dt1Rock(leg.run), cacheHit: leg.run.cacheHit,
    seconds: (performance.now() - t0) / 1000,
  };
}

/**
 * Two DT1 sim runs from one generation (SP7c Task 41b, rulings R40): `o` without a reload (`base`), and `o` saved and
 * reloaded once `simTick` reads `o.reloadAt` (`reloaded`). Both run the same region generated the same way (`o.order`,
 * `o.threads`, `o.cache`), the same edits and the same ticks up to `o.reloadAt`, so they share that stretch: one engine
 * runs it, then the flush and the load through bytes (`dt1SaveAndRead`: it takes the DiffStore's dirty set, which no
 * tick and no hash reads, and reads the engine's ticks), the region regenerated spiral on 1 thread with the decoded
 * entries overlaid (`genRegion`'s `diff`), a fresh engine and DiffStore loading them and every column's decoded ticks
 * (`loadTicks`), the same disc, and the remaining ticks on it; the first engine runs its remaining ticks too. Every
 * edit must fall at or before `o.reloadAt`. `base.seconds` is the generation and the first engine's ticks;
 * `reloaded.seconds` the flush, the regeneration and the second engine's ticks.
 */
export async function runDt1SimReloaded(o: Dt1SimOptions & { readonly reloadAt: number }): Promise<{ readonly base: Dt1SimRun; readonly reloaded: Dt1SimRun }> {
  const t0 = performance.now();
  const c = o.of ?? DT1_SIM;
  if (c.edits.some((e) => e.atTick > o.reloadAt)) throw new Error('runDt1Sim: an edit after the reload');
  const first: Dt1Leg = { of: c, run: await dt1Engine(c, o), next: 0, offset: 0 };
  /** The last multiple of 30 at simTick `t` (rulings R56's R-b: a pending tick's `dueOffset` counts from it). */
  const gridOf = (t: number): number => t - (t % CLOCK_BASE_TICKS);
  /** The voxels (`voxelKey`) pending and due by the reload's tick, read just before the tick that reaches it. */
  let dueAtReload = new Set<number>();
  dt1Advance(first, o.reloadAt, (t) => {
    if (t !== o.reloadAt - 1) return;
    dueAtReload = new Set();
    for (const key of first.run.sim.timedColumns()) {
      const cx = colKeyCx(key);
      const cz = colKeyCz(key);
      for (const tk of first.run.sim.ticksOf(cx, cz)) if (!isTimer(tk) && tk.dueOffset <= o.reloadAt - gridOf(t)) dueAtReload.add(key * VOXEL_SPAN + (tk.packedPos & TICK_INDEX_MASK));
    }
  });
  const t1 = performance.now();
  const saved = await dt1SaveAndRead(first.run);
  const parkedAtReload = first.run.sim.classifyParked;
  let deferredAtReload = 0;
  let tickOnlyAtReload = 0;
  let lavaAtReload = 0;
  let timersAtReload = 0;
  let agedAtReload = 0;
  const diff = new Map<number, ColumnDiff>();
  for (const { key, decoded } of saved) {
    if (decoded.diff.sy.length > 0) diff.set(key, decoded.diff);
    else if (decoded.ticks.some((tk) => !isTimer(tk))) tickOnlyAtReload++;
    const cx = colKeyCx(key);
    const cz = colKeyCz(key);
    for (const tk of decoded.ticks) {
      if (isTimer(tk)) {
        timersAtReload++;
        continue;
      }
      if (tickAge(tk.packedPos) > 0) agedAtReload++;
      if (dt1NearLava(first.run, ...voxelOfKey(key * VOXEL_SPAN + (tk.packedPos & TICK_INDEX_MASK)))) lavaAtReload++;
      if (tk.dueOffset === o.reloadAt + 1 - gridOf(o.reloadAt) && dueAtReload.has(colKey(cx, cz) * VOXEL_SPAN + (tk.packedPos & TICK_INDEX_MASK))) deferredAtReload++;
    }
  }
  // R-b: the reloaded engine's simTick 0 stands for the save's last multiple of 30, so it first replays the save's ticks
  // since then (nothing is due in them; its disc is set before the load, so its clock skips none) and then runs on as the
  // first engine.
  const second: Dt1Leg = { of: c, run: await dt1Engine(c, { order: 'spiral', threads: 1, cache: false, diff }), next: first.next, offset: gridOf(o.reloadAt) };
  for (const { key, decoded } of saved) second.run.sim.loadTicks(colKeyCx(key), colKeyCz(key), decoded.ticks);
  dt1Advance(second, DT1_SIM_TICKS);
  const reloaded: Dt1SimRun = {
    hash: dt1Hash(second), classifyParked: parkedAtReload + second.run.sim.classifyParked, deferredAtReload, tickOnlyAtReload,
    lavaAtReload, timersAtReload, agedAtReload, rock: dt1Rock(second.run), cacheHit: first.run.cacheHit, seconds: (performance.now() - t1) / 1000,
  };
  const t2 = performance.now();
  dt1Advance(first, DT1_SIM_TICKS);
  const base: Dt1SimRun = {
    hash: dt1Hash(first), classifyParked: first.run.sim.classifyParked, ...NO_RELOAD, rock: dt1Rock(first.run), cacheHit: first.run.cacheHit,
    seconds: (t1 - t0 + performance.now() - t2) / 1000,
  };
  return { base, reloaded };
}
