/**
 * SP7c's scenario fixtures (the SP7c plan, Task 36; spec §3.8, §12.1, approval I): each a `SimScenario` on a
 * `simWorld` (`generated` the settle's bytes; `current` and `seeds` as each builder says), run on the tick engine
 * (`createFluidSim`) by `runScenario`: the seeds and their 6 neighbours at tick 0 (delay 5), then each edit step once
 * the one before is at rest. F1 (`test/metrics/fluidSim.metric.ts`) reads them: the lone source and the spring
 * converge (113 and 49 voxels), two runs log the same writes, the finite eighths balance, a cut spring fall returns,
 * and every §3.8 fixture (`REST_FIXTURES`) comes to rest. `roundsReplay` is `referenceReveal`'s replay (synchronous
 * rounds of `ruleOffers`, `refs.ts`) over a fixture's proto, which needs no store-backed `RegionView`.
 *
 * F3 (Task 37; spec §12.1, approval II, D36) reads, beside the capped fronts above: `idleStoreWorld` and `idleCoastWorld`,
 * the tick engine over a generated region's store (`StoreSimRun`, the sim worker's wiring: the store-backed world,
 * the permanence classifier, the edits' hooks) with nothing pending; `pendingVoxels`, `fluidComponent` and `shellOf`,
 * the sets a woken front's ticks are read against; and the edits `SPRING_FRONT_EDIT` (stone on the dry side of the
 * capped spring front), `LAKE_SPILL_EDIT` (the corridor's wall beside the capped spill's front broken, so the spill runs
 * on) and `REST_LAKE_EDIT` (stone inside a resting lake).
 */
import { performance } from 'node:perf_hooks';
import { CAVE_KIND, HEIGHT, MIN_Y, REVEAL_TICKS_WATER } from '../../src/core/constants';
import { colKey, colKeyCx, colKeyCz } from '../../src/core/coords';
import type { Hash64 } from '../../src/core/hash';
import { resolveProfile } from '../../src/core/params/profiles';
import { seedFromInput } from '../../src/core/seed';
import { genKey, stageHashes } from '../../src/core/stage/hash';
import { createGenContext } from '../../src/gen/context';
import { createDiffStore, type DiffStore } from '../../src/sim/diffStore';
import { createDrainMaps } from '../../src/sim/drainMap';
import { applyEdits, createEditScratch, type Edit, type EditHooks } from '../../src/sim/edits';
import { createFluidSim, voxelClass, type FluidSim, type Stepper, type StepWorld, type TickLog, type TickReport } from '../../src/sim/fluidSim';
import { CLASS_FINITE, CLASS_PERMANENT, createPermanence, createSimSampler, type Permanence } from '../../src/sim/permanence';
import { createPermanentFlow } from '../../src/sim/permanentFlow';
import { createStoreSimAccess, type StoreSimAccess } from '../../src/sim/simAccess';
import { FLUID_FINITE, FLUID_WATER, fluidType, hasFluid, volumeOf, WATER_SOURCE } from '../../src/world/blocks/fluid';
import { FLUID_VALUE_DRY, FLUID_VALUE_SOURCE, isPassable, ruleOffers, type FluidRuleReader } from '../../src/world/blocks/fluidRules';
import { AIR, STONE } from '../../src/world/blocks/index';
import { caveSites } from './caveSites';
import { staircaseWorld, type ProtoWorld } from './protoWorld';
import { genRegion, type RegionView } from './region';
import { SETTLE_WINDOWS } from './settleWindows';
import { createSimWorld, lakeRimWorld, uniformSample, type SimWorld, type TickLogEntry } from './simWorld';
import { settleWindowAt } from './windowScans';

/** A box of voxels x0 ≤ x < x1, y0 ≤ y < y1, z0 ≤ z < z1. */
export type ScenarioBox = readonly [x0: number, y0: number, z0: number, x1: number, y1: number, z1: number];

export interface SimScenario {
  /** The builder's name (`REST_FIXTURES`' functions). */
  readonly name: string;
  readonly world: SimWorld;
  /** The edit steps, each applied (`applyScenarioEdit`) once the one before is at rest; the first at tick 0. */
  readonly edits: readonly (readonly Edit[])[];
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
function bandOf(w: SimWorld): ScenarioBox {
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

/**
 * A spring whose flow ends at the cap 12 (`staircaseWorld` with (0, 13, 0) stone, so its source is a spring): the
 * front (12, 6, 0) capped, the corridor open beyond it. Stone placed beside the front at (13, 6, 0), then broken.
 */
export function cappedSpringFront(): SimScenario {
  const p = staircaseWorld(WATER_SOURCE);
  p.setBlock(0, 13, 0, STONE);
  const w = fromProto(p, () => STONE);
  w.generate();
  return { name: 'cappedSpringFront', world: w, edits: [[placeStone(13, 6, 0, AIR << 8)], [breakAt(13, 6, 0)]], seeds: [], meta: { box: bandOf(w) } };
}

/**
 * A lake's spill stopped at the cap 12 (`fluidStep.test.ts`' `lakeStaircase`, every voxel finite): the lake's sources
 * x −3 … 0, z −2 … 2, y 11 … 12 feed `staircaseWorld`'s corridor, its front (12, 6, 0) capped (bit 6), the corridor
 * open beyond it. The voxel past the front, (13, 6, 0), air as generated, so a break there is a real write: stone
 * placed there, then broken (as `cappedSpringFront`'s), after which the front shares on.
 */
export function cappedLakeSpill(): SimScenario {
  const w = fromProto(staircaseWorld(WATER_SOURCE), () => STONE);
  for (let y = 11; y <= 12; y++) for (let z = -2; z <= 2; z++) for (let x = -3; x <= 0; x++) w.setFluid(x, y, z, WATER_SOURCE);
  w.generate();
  w.classOf = () => CLASS_FINITE;
  return { name: 'cappedLakeSpill', world: w, edits: [[placeStone(13, 6, 0, AIR << 8)], [breakAt(13, 6, 0)]], seeds: [], meta: { box: bandOf(w) } };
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
 * lake of proto sources (x 18 … 77, z 18 … 29, y 30 … 32; 17,280 eighths), its west rim at x 17; west of it a valley
 * (x 5 … 16, z 18 … 29, floor y 25), walled up to y 34 everywhere else. Classified over a lake sample at level 32. The
 * rim broken at (17, 32, 24), in the gap column (1, 1), whose 3 × 3 (x 0 … 47) the lake crosses: beyond x 47 the
 * share's tilt stays.
 */
export function lakeRimWide(): SimScenario {
  const w = createSimWorld({ x0: 0, y0: 24, z0: 0, w: 96, h: 11, d: 96 }, (y) => (y <= 25 ? STONE : AIR));
  for (let z = 0; z < 96; z++) {
    for (let x = 0; x < 96; x++) {
      const top = x >= 17 ? 32 : x >= 5 && z >= 18 && z <= 29 ? 25 : 34;
      for (let y = 26; y <= top; y++) w.setBlock(x, y, z, STONE);
    }
  }
  for (let y = 30; y <= 32; y++) for (let z = 18; z <= 29; z++) for (let x = 18; x <= 77; x++) w.setFluid(x, y, z, WATER_SOURCE);
  w.generate();
  w.classOf = w.classify(uniformSample({ lakeMask: 1, surfaceWaterLevel: 32 }));
  return { name: 'lakeRimWide', world: w, edits: [[breakAt(17, 32, 24)]], seeds: [], meta: { gapY: 32, box: bandOf(w) } };
}

/** A bucket on flat ground (§3.8, D6): 8/8 finite (144) placed at (0, 1, 0) on the plane. */
export function bucketPlain(): SimScenario {
  const w = plane();
  return { name: 'bucketPlain', world: w, edits: [[click(0, 1, 0, (AIR << 8) | WATER_SOURCE | FLUID_FINITE, AIR << 8)]], seeds: [], meta: { box: bandOf(w) } };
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
 * z 2 … 14) under the tube's far end. Classified over a sea sample at level 62 (the tube permanent at x < 16, finite
 * beyond); the tube's floor broken at its far end, (63, 54, 8).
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
 * A lake whose floor touches sea-connected cave water (§10, "a lake resting on permanent water"): in rock, permanent
 * cave water (proto sources x, z −8 … 7, y 1 … 3) and right on it a finite lake (x, z −4 … 3, y 4 … 5); the lake's
 * floor voxel (0, 4, 0) touched (a seed). Touched, it falls into the cave water and drains (absorbed).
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

/** The sea wall broken into a dry cave: the wall voxel (−3, 4, 0) broken; permanent flows with levels, falls and the cap. */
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
 * The drained capped voxel (rulings R16; Task 15's edge, `fluidStep.test.ts`' "a finite-classified voxel the current
 * derivation gives exactly its generated byte"): the sea-wall cave generated with its wall open, its first capped
 * voxel (5, 1, −3) classified finite (as a lake spill's capped front would be) and taken. The pull advances into it
 * and the permanent step writes its generated byte, finite again: permanent water hands its eighths back. Not a §3.8
 * fixture; F1's `volumeDrift` sums it.
 */
export function cappedVoxelDrained(): SimScenario {
  const w = seaWallWorld(true);
  w.classOf = (x, y, z) => (x === 5 && y === 1 && z === -3 ? CLASS_FINITE : CLASS_PERMANENT);
  return { name: 'cappedVoxelDrained', world: w, edits: [[click(5, 1, -3, AIR << 8, w.value(5, 1, -3))]], seeds: [], meta: { box: bandOf(w) } };
}

/** Every §3.8 fixture, F1's `restTicks` (§12.1). */
export const REST_FIXTURES: readonly (() => SimScenario)[] = [
  loneSourcePlane, springPlane, springFallCut, cappedSpringFront, cappedLakeSpill, feedingFlows, lakeRim, lakeRimWide,
  bucketPlain, lakeDent, floodedCave, fourColumnCave, lakeBySea, seaWallCave, springIntoDrainedLake,
];

/** The capped front of `cappedSpringFront` and `cappedLakeSpill` (bit 6 as generated, the corridor open past it). */
export const CAPPED_FRONT = [12, 6, 0] as const;
/** F3's spring front edit (§12.1, approval II): stone placed (a click) on the dry side of `cappedSpringFront`'s front. */
export const SPRING_FRONT_EDIT: Edit = placeStone(13, 6, 0, AIR << 8);
/**
 * F3's lake spill edit (§12.1, approval II: "one edit beside an unsettled front"; Task 37's review I-1): the corridor's
 * wall beside `cappedLakeSpill`'s front broken (a click). The front's only dry neighbours are the corridor ahead,
 * (13, 6, 0), and the air above it, (12, 7, 0), through which the spill feeds it: stone on either stops the cascade
 * §3.4 says F3 checks (the first leaves the front without room, the second cuts it off from the lake). The broken
 * wall leaves both open: the front shares on, runs down the corridor and draws the lake down.
 */
export const LAKE_SPILL_EDIT: Edit = breakAt(12, 6, -1);
/**
 * F3's `restChanges` edit (§12.1): stone placed (a click) at the centre of `lakeRim`'s top layer (y 32 of the lake x, z
 * 18 … 29), 6 or 7 blocks from its rim on each side; the lake, unbroken, has no spill.
 */
export const REST_LAKE_EDIT: Edit = placeStone(23, 32, 23, (AIR << 8) | WATER_SOURCE);

/** A voxel's key, the engine's dedup form (§4.1): `colKey(cx, cz)` · 98,304 + the column-local index. */
export const voxelKey = (x: number, y: number, z: number): number =>
  colKey(x >> 4, z >> 4) * 98_304 + (((y - MIN_Y) << 8) | ((z & 15) << 4) | (x & 15));

/** World voxel (x, y, z) of `voxelKey` k. */
export function voxelOfKey(k: number): [number, number, number] {
  const ck = Math.floor(k / 98_304);
  const idx = k - ck * 98_304;
  return [16 * colKeyCx(ck) + (idx & 15), (idx >> 8) + MIN_Y, 16 * colKeyCz(ck) + ((idx >> 4) & 15)];
}

/** Schedules (x, y, z) and its 6 neighbours at the default delay (an edit's schedule, §6.1). */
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
 * Applies edit `e` between ticks (§6.1): `world.edit(e)` by the sim's rules (Task 29; a broken block in a source the
 * class function calls permanent reverts to it, §3.2), then, when it wrote, the derivation cache's invalidation (rulings
 * R16) and the voxel and its 6 neighbours scheduled at +5. A refused edit throws: a fixture's edits are all accepted.
 */
export function applyScenarioEdit(world: SimWorld, sim: FluidSim, e: Edit): void {
  const before = world.value(e.x, e.y, e.z);
  if (!world.edit(e, { permanentSource: (x, y, z) => world.classOf(x, y, z) === CLASS_PERMANENT })) {
    throw new Error(`applyScenarioEdit: the edit at ${e.x},${e.y},${e.z} was refused`);
  }
  if (world.value(e.x, e.y, e.z) === before) return;
  sim.invalidate(e.x, e.y, e.z);
  scheduleAround(sim, e.x, e.y, e.z);
}

/**
 * The engine's world over `w`: the box's columns as `w` has them, and every column outside the box Published with a
 * proto and reading as block (value −1, no proto fluid; so does a box column's part outside the box), so the engine's
 * Published and data parking (§4.2, §7) never meet the box's edge (`fluidSim.test.ts`' `engineWorld`). Writes go to `w`.
 */
function engineWorld(w: SimWorld): StepWorld {
  const b = w.box;
  const inBox = (cx: number, cz: number): boolean => cx >= b.x0 >> 4 && cx <= (b.x0 + b.w - 1) >> 4 && cz >= b.z0 >> 4 && cz <= (b.z0 + b.d - 1) >> 4;
  return {
    published: (cx, cz) => (inBox(cx, cz) ? w.published(cx, cz) : true),
    value: (x, y, z) => w.value(x, y, z),
    protoFluid: (x, y, z) => {
      const p = w.protoFluid(x, y, z);
      if (p >= 0) return p;
      const cx = x >> 4;
      const cz = z >> 4;
      return y >= MIN_Y && y < MIN_Y + HEIGHT && (!inBox(cx, cz) || w.published(cx, cz)) ? 0 : -1;
    },
    generated: (x, y, z) => w.generated(x, y, z),
    entry: (x, y, z) => w.entry(x, y, z),
    write: (x, y, z, value) => w.write(x, y, z, value),
  };
}

/**
 * The engine's stepper (`createFluidSim`'s `stepper` field), whose `absorbed` (net, §3.5) and `missing` `FluidSim` does
 * not expose.
 */
function stepperOf(sim: FluidSim): Stepper {
  const stepper = (sim as unknown as { readonly stepper?: Stepper }).stepper;
  if (stepper === undefined || typeof stepper.absorbed !== 'number') throw new Error('stepperOf: the engine has no stepper');
  return stepper;
}

/**
 * The tick engine over `s.world` (`runScenario`'s; nothing scheduled): `createFluidSim` over its engine world, its class
 * function, a permanent derivation, drain maps and `openWater`, the derivation cache on, every write handed to `log`.
 */
export function createScenarioSim(s: SimScenario, log?: TickLog): FluidSim {
  const world = s.world;
  return createFluidSim({
    world: engineWorld(world),
    classOf: (x, y, z) => world.classOf(x, y, z),
    flow: createPermanentFlow(),
    drain: createDrainMaps(),
    openWater: (x, y, z) => world.openWater(x, y, z),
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
  /** The finite eighths absorbed by permanent water, net (§3.5). */
  readonly absorbed: number;
  /** The finite eighths the edits added (negative: taken), over the scenario's `meta.box`. */
  readonly editEighths: number;
  /** Per voxel (`voxelKey`), the tick of its first write that left it holding water. */
  readonly firstArrival: Map<number, number>;
  /** Evaluations that met a voxel without a class (`Stepper.missing`): a fixture's world too small for its windows. */
  readonly missing: number;
}

/**
 * Runs `s` on the tick engine (`createFluidSim` over `s.world`: its class function, a permanent derivation, drain maps
 * and `openWater`; the derivation cache on): the seeds and their 6 neighbours at tick 0 (delay 5), then each edit step
 * (`applyScenarioEdit`), the first at tick 0, each next once nothing is pending; ticks until nothing is pending, at
 * most `maxTicks` in all. Parked entries (none in these worlds, whose edge columns read as Published) leave it not at
 * rest.
 */
export function runScenario(s: SimScenario, maxTicks: number): ScenarioRun {
  const world = s.world;
  const log: TickLogEntry[] = [];
  const firstArrival = new Map<number, number>();
  const sim = createScenarioSim(s, (tick, x, y, z, before, after) => {
    log.push({ tick, x, y, z, before, after });
    const k = voxelKey(x, y, z);
    if (fluidType(after & 0xFF) === FLUID_WATER && !firstArrival.has(k)) firstArrival.set(k, tick);
  });
  for (const [x, y, z] of s.seeds) scheduleAround(sim, x, y, z);
  let ticks = 0;
  let editEighths = 0;
  for (let step = 0; ; step++) {
    if (step < s.edits.length) {
      const before = finiteEighths(world, s.meta.box);
      for (const e of s.edits[step]!) applyScenarioEdit(world, sim, e);
      editEighths += finiteEighths(world, s.meta.box) - before;
    }
    while (sim.pendingCount() > 0 && ticks < maxTicks) {
      sim.tick();
      ticks++;
    }
    if (sim.pendingCount() > 0 || step + 1 >= s.edits.length) break;
  }
  const stepper = stepperOf(sim);
  return { ticks, atRest: sim.pendingCount() === 0 && sim.parkedCount() === 0, log, absorbed: stepper.absorbed, editEighths, firstArrival, missing: stepper.missing };
}

/** Σ `volumeOf` over the water of `box` whose class (`voxelClass` by `world.classOf`) is finite: its finite eighths. */
export function finiteEighths(world: SimWorld, box: ScenarioBox): number {
  const [x0, y0, z0, x1, y1, z1] = box;
  let sum = 0;
  for (let y = y0; y < y1; y++) {
    for (let z = z0; z < z1; z++) {
      for (let x = x0; x < x1; x++) {
        const v = world.value(x, y, z);
        if (v < 0 || fluidType(v & 0xFF) !== FLUID_WATER) continue;
        if (voxelClass(v, world.generated(x, y, z), world.classOf, x, y, z) === CLASS_FINITE) sum += volumeOf(v & 0xFF);
      }
    }
  }
  return sum;
}

/** The settle's value codes per voxel (source, falling, levels 0 … 7), and "no distance". */
const CODES = FLUID_VALUE_DRY;
const NO_DIST = 255;

/**
 * The hop per voxel (`voxelKey`) by synchronous rounds of `ruleOffers` over `world`'s proto from `sources` at
 * (source, 0) in round 0: `referenceReveal`'s replay (`refs.ts`, its `replay`), each round applying the rules once to
 * every Pareto state of the voxels that gained one in the round before, as it stood at the round's start; an offer
 * (v, d) accepted when d is below the least distance over the codes ≤ v the voxel holds so far. Water only; with no
 * other water in the fixture there is no standing world to refuse an offer. The sources read hop 0. F1's file checks
 * it equal to `referenceReveal`'s hops on the spring (`fluidSim.metric.ts`, O29), so the two cannot drift apart unseen.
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
  const rows = new Map<number, Uint8Array>();
  const at = new Map<number, readonly [number, number, number]>();
  const hops = new Map<number, number>();
  let front: number[] = [];
  for (const [x, y, z] of sources) {
    const k = voxelKey(x, y, z);
    const row = new Uint8Array(CODES).fill(NO_DIST);
    row[FLUID_VALUE_SOURCE] = 0;
    rows.set(k, row);
    at.set(k, [x, y, z]);
    hops.set(k, 0);
    front.push(k);
  }
  const out = new Int32Array(45);
  for (let r = 0; front.length > 0; r++) {
    const snap = front.map((k) => rows.get(k)!.slice());
    const next: number[] = [];
    const queued = new Set<number>();
    for (let f = 0; f < front.length; f++) {
      const [x, y, z] = at.get(front[f]!)!;
      let best = NO_DIST;
      for (let c = 0; c < CODES; c++) {
        const dc = snap[f]![c]!;
        if (dc >= best) continue;
        best = dc;
        const count = ruleOffers(FLUID_WATER, reader, x, y, z, c, dc, out) & 15;
        for (let o = 0; o < 5 * count; o += 5) {
          const tx = x + out[o]!;
          const ty = y + out[o + 1]!;
          const tz = z + out[o + 2]!;
          const v = out[o + 3]!;
          const d = out[o + 4]!;
          const t = voxelKey(tx, ty, tz);
          let row = rows.get(t);
          let least = NO_DIST;
          if (row !== undefined) for (let j = 0; j <= v; j++) least = Math.min(least, row[j]!);
          if (d >= least) continue;
          if (row === undefined) {
            row = new Uint8Array(CODES).fill(NO_DIST);
            rows.set(t, row);
            at.set(t, [tx, ty, tz]);
          }
          row[v] = d;
          if (!hops.has(t)) hops.set(t, r + 1);
          if (!queued.has(t)) {
            queued.add(t);
            next.push(t);
          }
        }
      }
    }
    front = next;
  }
  return hops;
}

/**
 * A hash of a built scenario (FNV-1a over 32-bit words): its name, every band voxel's current and generated value and
 * class, its seeds, its edits and its meta. Two builds of a deterministic builder hash equal.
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
  for (const n of s.meta.box) word(n);
  word(s.meta.expected ?? -1);
  word(s.meta.gapY ?? -1);
  return h >>> 0;
}

// ---------------------------------------------------------------- F3 (Task 37; §12.1, approval II, D36)

/**
 * The pending voxels of `sim` as `voxelKey`s: the union of `ticksOf` over `columnsWithTicks()` (pending and parked; at
 * most 65,535 a column, the trailer's).
 */
export function pendingVoxels(sim: FluidSim): Set<number> {
  const out = new Set<number>();
  for (const key of sim.columnsWithTicks()) {
    for (const t of sim.ticksOf(colKeyCx(key), colKeyCz(key))) out.add(key * 98_304 + t.packedPos);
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
  /** The region's genKey (seed and params' stage hashes). */
  readonly genKey: Hash64;
  /**
   * `applyEdits` over the store and the DiffStore with the handler's hooks: each written voxel invalidated and scheduled
   * with its 6 neighbours at `REVEAL_TICKS_WATER`, each `still` edit invalidated, `permanentSource` the classifier's.
   * A refused batch throws.
   */
  edit(edits: readonly Edit[]): void;
  /** One tick (`sim.tick(access.reserve())`), its commit's report taken (`takeCommitted`). */
  tick(): TickReport;
}

/** The seed and profile of F3's regions (§12.1: the caves regions' default group, the coast window). */
const F3_SEED = '42';

/**
 * The engine over the region of `cx0, cz0, w × h` (seed '42', default profile) generated up to 'L' through the region
 * cache on 4 threads (`genRegion`, worker bundle `fluidSimRegionWorker-<tier>`), with a fresh DiffStore: the
 * permanence classifier over the store's retained protos and generated values with the seed's column sampler, the
 * store-backed world, `createFluidSim` (a permanent derivation, drain maps, the classifier's `classOf`, `tickReady`,
 * `openWater` and `drop`, the DiffStore's `markDirty`), the disc at the region's centre column at simulation distance 4.
 * Nothing is scheduled.
 */
async function storeSimRun(tier: 'fast' | 'quick' | 'full', cx0: number, cz0: number, w: number, h: number): Promise<StoreSimRun> {
  const params = resolveProfile('default');
  const { view } = await genRegion({
    seed: F3_SEED, params, cx0, cz0, w, h, upTo: 'L', order: 'spiral', threads: 4, cache: true, workerDir: `fluidSimRegionWorker-${tier}`,
  });
  const store = view.store;
  const diffs = createDiffStore();
  const scratch = createEditScratch();
  const sampler = createSimSampler(createGenContext(seedFromInput(F3_SEED), params));
  const perm = createPermanence({
    proto: (cx, cz) => store.proto(cx, cz),
    hasProto: (cx, cz) => store.hasProto(cx, cz),
    generated: (cx, cz) => store.generated(cx, cz),
    sample: (cx, cz) => sampler(cx, cz),
  });
  const now = (): number => performance.now();
  const access = createStoreSimAccess(store, diffs, scratch, perm.classOf, now);
  const sim = createFluidSim({
    world: access, classOf: perm.classOf, flow: createPermanentFlow(), drain: createDrainMaps(), classReady: perm.tickReady,
    openWater: perm.openWater, onColumnGone: perm.drop, markDirty: (keys) => diffs.markDirty(keys),
  });
  sim.setDisc(cx0 + (w >> 1), cz0 + (h >> 1), 4);
  const hooks: EditHooks = {
    written(x, y, z) {
      const t = REVEAL_TICKS_WATER;
      sim.invalidate(x, y, z);
      sim.schedule(x, y, z, t);
      sim.schedule(x - 1, y, z, t);
      sim.schedule(x + 1, y, z, t);
      sim.schedule(x, y - 1, z, t);
      sim.schedule(x, y + 1, z, t);
      sim.schedule(x, y, z - 1, t);
      sim.schedule(x, y, z + 1, t);
    },
    permanentSource: (x, y, z) => perm.classOf(x, y, z) === CLASS_PERMANENT,
  };
  return {
    view, diffs, sim, access, perm, genKey: genKey(seedFromInput(F3_SEED), stageHashes(params)),
    edit(edits) {
      const r = applyEdits(store, diffs, scratch, edits, now, hooks);
      if (r.refused !== null) throw new Error(`StoreSimRun.edit: the batch was refused (${JSON.stringify(r.refused)})`);
      for (const e of edits) if (e.still === true) sim.invalidate(e.x, e.y, e.z);
    },
    tick() {
      const r = sim.tick(access.reserve());
      access.takeCommitted();
      return r;
    },
  };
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
 * F3's extra idle run (§12.1; rulings R10 (6)): DT1's coast window (`SETTLE_WINDOWS[0]`, S(19, −30), the 10 × 10 region
 * at chunk (112, −182): the sea, 27 spills, a water spring and a flooded cave's border), as `storeSimRun` builds it.
 */
export async function idleCoastWorld(tier: 'fast' | 'quick' | 'full'): Promise<StoreSimRun> {
  const win = SETTLE_WINDOWS[0]!;
  if (win.feature !== 'coast') throw new Error(`idleCoastWorld: SETTLE_WINDOWS[0] is ${win.feature}`);
  const r = settleWindowAt(win.a, win.b);
  return storeSimRun(tier, r.cx0, r.cz0, r.size, r.size);
}
