/**
 * The A parts' instruments (SP7a spec §13.1, D30; `test/harness/water.ts`) on hand-built 4 × 4-column views (a plain
 * store's proto, chunks −2 … 1 on each axis), each read after the global settle reference over the view
 * (`referenceSettle`), as the caves metric's region worker reads its regions: A1's population and dry share, A3's four
 * counts, A4's bodies, the pooled parts, and SP7a's review poses (`riverMouth` with SP7b's tightened predicate, its
 * spec §10); A2 by origin with the water/lava contacts
 * (`referenceSettleOrigins`, `a2RegionCounts`), and the springs found from a region's proto (`springsOfRegion`, on
 * real columns of seed '42' and on hand-built side-by-side springs) with a spring's own front (`springFront`); A5's
 * springs and falls (`springFacts`, `a5RegionCounts`, `a5Parts`) and their review poses (`a5Examples`); B5's lake rim on T
 * and its settled spill (`lakeAirAdjacentCount`, `lakeSpillCount`, SP7a §13.2); R5's surface top faces and their quads
 * (`surfaceTopWaterCounts`, SP7a §6.5, D27; rulings P34) on a hand-built 3 × 3 of Published columns.
 */
import { describe, expect, test } from 'vitest';
import { CAVE_BIOME, CAVE_KIND, MIN_Y } from '../../src/core/constants';
import { DEFAULTS } from '../../src/core/params/defaults';
import type { Seed64 } from '../../src/core/hash';
import { resolveProfile } from '../../src/core/params/profiles';
import type { Params } from '../../src/core/params/schema';
import { seedFromInput } from '../../src/core/seed';
import { buildColumnSample, newColumnSample, readLevel } from '../../src/gen/column/columnStage';
import { createGenContext } from '../../src/gen/context';
import { createSettleScratch } from '../../src/gen/fluids/settle';
import { newSpringList, springTries, type SpringList } from '../../src/gen/fluids/springs';
import { terrainSpringsDebug } from '../../src/gen/pipeline/terrainStage';
import { LAVA_CHUNKS, WATER_CHUNKS } from '../../src/metrics/sp7aGoldens';
import { createMeshScratch, meshColumnPayload } from '../../src/mesh/column';
import { CLASS_FINITE, CLASS_PERMANENT, createPermanence, createSimSampler } from '../../src/sim/permanence';
import { FLUID_LAVA, FLUID_WATER, fluidLevel, fluidType, fluidUnsettled, LAVA_SOURCE, NO_FLUID, packFluid, WATER_SOURCE } from '../../src/world/blocks/fluid';
import { FACE_UP } from '../../src/world/blocks/kinds';
import { SECTIONS } from '../../src/world/store/columnTable';
import { AIR, OBSIDIAN, STONE } from '../../src/world/blocks/index';
import { createStore, type VoxelStore } from '../../src/world/store/store';
import { emptyCaveGrid, spreadSides } from '../harness/caveMetrics';
import { meshFaceCounts, referenceSettle, referenceSettleKey, referenceSettleOrigins, rockedView } from '../harness/refs';
import {
  generatedInto, GROUP_LAKE, GROUP_NONE, GROUP_RIVER, GROUP_SEA, permanenceParts, permanenceReference, permanenceRegionCounts, permanentFlowCodes, type PermanenceReference, type PermanenceRegionCounts,
} from '../harness/permanenceRef';
import { genRegion, regionView, type RegionView } from '../harness/region';
import { codeOf } from '../harness/seams';
import {
  a2Parts, a2RegionCounts, a5Examples, a5Parts, a5RegionCounts, lakeAirAdjacentCount, lakeSpillCount, loadWaterRegion, noLevelMaskOf, ORIGIN_AQUIFER, ORIGIN_SKY_OPEN,
  ORIGIN_SPRING, pondCounts, pooledClarkEvans, protoRuleReader, regionSpringList, regionVoxelOf, SPILL_SLOPE_MIN, SPRING_FRONT_R, springFacts, springFront, springsOfRegion,
  surfaceTopSplit, surfaceTopWaterCounts, waterExamples, waterParts, waterRegionCounts,
  settledBytes, type A2RegionCounts, type A5RegionOptions, type WaterBox, type WaterRegionCounts,
} from '../harness/water';

const MiB = 1 << 20;
const CHEESE = CAVE_KIND.cheese;
/** The hand-built views' chunks: −2 … 1 on each axis, so x and z run −32 … 31. */
const CX0 = -2;
const SIDE = 4;
const X0 = 16 * CX0;
const X1 = X0 + 16 * SIDE;
/** The whole view as the interior. */
const ALL: WaterBox = { x0: X0, z0: X0, x1: X1, z1: X1 };
const key = (x: number, y: number, z: number): string => `${x},${y},${z}`;

/** A hand-built proto: `block(x, y, z)` everywhere, then each `cells` entry's cave byte and fluid (its block air). */
interface Hand {
  readonly block: (x: number, y: number, z: number) => number;
  readonly cells: Map<string, { cave: number; fluid: number }>;
}

/** Air of cave byte `cave` holding `fluid` over the box [x0, x1] × [y0, y1] × [z0, z1] (inclusive). */
function fill(h: Hand, cave: number, fluid: number, x0: number, x1: number, y0: number, y1: number, z0: number, z1: number): void {
  for (let y = y0; y <= y1; y++) for (let z = z0; z <= z1; z++) for (let x = x0; x <= x1; x++) h.cells.set(key(x, y, z), { cave, fluid });
}

/** The hand-built proto as a 4 × 4 view over a plain store (each column committed at Proto). */
function viewOf(h: Hand): RegionView {
  const s = createStore({ shared: false, maxBlockBytes: 64 * MiB, maxByteBytes: 64 * MiB });
  const blocks = new Uint16Array(4096);
  const fluids = new Uint8Array(4096);
  const caves = new Uint8Array(4096);
  for (let cz = CX0; cz < CX0 + SIDE; cz++) {
    for (let cx = CX0; cx < CX0 + SIDE; cx++) {
      const w = s.claimColumn(cx, cz, 0);
      for (let sy = 0; sy < 24; sy++) {
        for (let i = 0; i < 4096; i++) {
          const x = 16 * cx + (i & 15);
          const y = MIN_Y + 16 * sy + (i >> 8);
          const z = 16 * cz + ((i >> 4) & 15);
          const c = h.cells.get(key(x, y, z));
          blocks[i] = c !== undefined ? AIR : h.block(x, y, z);
          fluids[i] = c?.fluid ?? NO_FLUID;
          caves[i] = c?.cave ?? 0;
        }
        w.setProto(sy, blocks, fluids, caves);
      }
      w.commit(1);
    }
  }
  return regionView(s, CX0, CX0, SIDE, SIDE);
}

/**
 * The coast: stone to y 40 under the sea (x < 0), whose sky-open water fills y 41 … 63, and to y 70 under land (x ≥ 0),
 * air above. Untagged air at y ≤ 63 over the sea holds water, as D19 writes it.
 */
function coast(): Hand {
  const h: Hand = { block: (x, y) => (y <= (x < 0 ? 40 : 70) ? STONE : AIR), cells: new Map() };
  fill(h, 0, WATER_SOURCE, X0, -1, 41, 63, X0, X1 - 1);
  return h;
}

/** A flooded cave under the sea floor (x −20 … −10, y 30 … 35, z −5 … 5) and its crack up into the sea (x −15, z 0). */
function floodedUnderSea(h: Hand): void {
  fill(h, CHEESE, WATER_SOURCE, -20, -10, 30, 35, -5, 5);
  fill(h, CHEESE, WATER_SOURCE, -15, -15, 36, 40, 0, 0);
}

/** One region's counts after the reference over the whole view, A3's first part at `lavaLevel` (the default −50). */
function counts(h: Hand, interior: WaterBox = ALL, lavaLevel = DEFAULTS.aquifer.lavaLevel): WaterRegionCounts {
  const view = viewOf(h);
  return waterRegionCounts(view, referenceSettle(view, ALL), interior, lavaLevel);
}

describe('A1: the dry share of cave air below y 63 not linked to the sea (SP7a §13.1)', () => {
  test('a flooded cave linked to the sea is not in the population; a dry cave under land and a sky-linked cave are, the share the dry voxels\'', () => {
    const h = coast();
    floodedUnderSea(h);
    // A dry cave under land: 6 × 6 × 6.
    fill(h, CHEESE, NO_FLUID, 5, 10, 20, 25, -5, 0);
    // A cave linked to the sky above land (6 × 6 × 6, its floor layer flooded by the aquifer) and its shaft to the
    // surface at y 70 (x 17, z 7): the sky above land, untagged air, links it to nothing.
    fill(h, CHEESE, NO_FLUID, 15, 20, 51, 55, 5, 10);
    fill(h, CHEESE, WATER_SOURCE, 15, 20, 50, 50, 5, 10);
    fill(h, CHEESE, NO_FLUID, 17, 17, 56, 70, 7, 7);
    const c = counts(h);
    // The dry cave (216), the sky-linked cave (216) and its shaft at y 56 … 62 (7); the flooded cave's 726 + 5 are not.
    expect(c.a1Population).toBe(216 + 216 + 7);
    // The dry voxels: all but the sky-linked cave's flooded floor (36).
    expect(c.a1Dry).toBe(216 + 180 + 7);
    expect(c.a1DryT).toBe(c.a1Dry);
    expect(waterParts([c]).dryShare).toBeCloseTo(403 / 439, 12);
  });

  test('an untagged pocket links a cave to the sea once the settle floods it; the settle\'s water counts after settle, not on T', () => {
    const h = coast();
    // A dry cave under the sea floor reached through a tagged corridor and an untagged air pocket in the rock (D19 would
    // flood it; here dry in T), whose top voxel lies under the sea.
    fill(h, CHEESE, NO_FLUID, -20, -10, 30, 35, -5, 5);
    for (let y = 36; y <= 40; y++) h.cells.set(key(-25, y, 0), { cave: 0, fluid: NO_FLUID });
    fill(h, CHEESE, NO_FLUID, -25, -21, 35, 35, 0, 0);
    // A dry land cave holding one proto water source on its floor, which the settle spreads over the floor.
    fill(h, CHEESE, NO_FLUID, 5, 9, 20, 22, 5, 9);
    h.cells.set(key(7, 20, 7), { cave: CHEESE, fluid: WATER_SOURCE });
    const c = counts(h);
    // The untagged pocket's top voxel (y 40) lies beside the sea, so the settle floods the pocket and links the cave.
    expect(c.a1Population).toBe(75);
    // T: the land cave dry but its source (74 of 75); after settle its floor's 25 voxels hold water.
    expect(c.a1DryT).toBe(74);
    expect(c.a1Dry).toBe(50);
  });
});

describe('A3: deep lava, aquifer lava above −10, supported lava, lava beside sky-connected cave air (SP7a §13.1)', () => {
  /** Stone to y 70, air above, with the four lava cases. */
  function lavaWorld(): Hand {
    const h: Hand = { block: (_x, y) => (y <= 70 ? STONE : AIR), cells: new Map() };
    // The bottom gully at y −55: five tagged lava voxels.
    fill(h, CHEESE, LAVA_SOURCE, -5, -1, -55, -55, 0, 0);
    // A lava spring above −10 (untagged lava in air: not aquifer lava), and a tagged lava voxel above −10 (aquifer lava).
    h.cells.set(key(10, 0, 10), { cave: 0, fluid: LAVA_SOURCE });
    h.cells.set(key(12, 5, 12), { cave: CHEESE, fluid: LAVA_SOURCE });
    // A lava source over a tagged shaft (y −20 … −11): the settle makes the shaft falling lava, supported by definition.
    fill(h, CHEESE, NO_FLUID, 0, 0, -20, -11, 10, 10);
    h.cells.set(key(0, -10, 10), { cave: CHEESE, fluid: LAVA_SOURCE });
    // A lava source over water (the other type's proto fluid is `block` to lava): unsupported.
    h.cells.set(key(20, -30, 20), { cave: CHEESE, fluid: WATER_SOURCE });
    h.cells.set(key(20, -29, 20), { cave: CHEESE, fluid: LAVA_SOURCE });
    return h;
  }

  test('the gully\'s lava fills the tagged voxels below aquifer.lavaLevel, the spring is not aquifer lava, falling lava is supported, lava over water is not', () => {
    const c = counts(lavaWorld());
    // The gully's five lava voxels are the only tagged voxels below −50.
    expect([c.lavaBelow54, c.lavaBelow54Population]).toEqual([5, 5]);
    expect(c.aquiferLavaAbove10).toBe(1);
    // 5 + 1 + 1 + the source and its 10 falling voxels + 1 over water.
    expect(c.lava).toBe(19);
    expect(c.lavaSupported).toBe(18);
    expect(c.lavaSky).toBe(0);
    const p = waterParts([c]);
    expect([p.lavaBelow54, p.lavaBelow54Population]).toEqual([1, 5]);
    expect(p.aquiferLavaAbove10).toBe(1);
    expect(p.lavaSupported).toBeCloseTo(18 / 19, 12);
    expect(p.lavaSkyRegions).toBe(0);
  });

  test('A3\'s first part (rulings R21 item 6, R23 item 5): the share of the tagged voxels at y < aquifer.lavaLevel (the layer the floor rule fills) holding lava, read at the profile\'s level, pooled over voxels; an empty population reads NaN (vacuous)', () => {
    const h = lavaWorld();
    // Dry tagged cave air at y −54 over the gully (lava does not climb), and at −53 above it.
    fill(h, CHEESE, NO_FLUID, -5, -1, -54, -53, 0, 0);
    const at53 = counts(h, ALL, -53);
    expect([at53.lavaBelow54, at53.lavaBelow54Population]).toEqual([5, 10]);
    expect(waterParts([at53]).lavaBelow54).toBe(0.5);
    // The level is read, not the literal, and the level's own layer is not counted: at −52 the population gains y −53;
    // at −54 it is the gully alone; at the default −50 every layer below −50.
    const at52 = counts(h, ALL, -52);
    expect([at52.lavaBelow54, at52.lavaBelow54Population]).toEqual([5, 15]);
    const at54 = counts(h, ALL, -54);
    expect([at54.lavaBelow54, at54.lavaBelow54Population]).toEqual([5, 5]);
    expect([counts(h).lavaBelow54, counts(h).lavaBelow54Population]).toEqual([5, 15]);
    // At the gully's own level no tagged voxel lies below it: the part is NaN over an empty population, recorded with
    // its size 0.
    const at55 = counts(h, ALL, -55);
    expect([at55.lavaBelow54, at55.lavaBelow54Population]).toEqual([0, 0]);
    const empty = waterParts([at55]);
    expect(empty.lavaBelow54).toBeNaN();
    expect(empty.lavaBelow54Population).toBe(0);
    // Pooled over the regions' voxels (not the share of regions): 5 of 10 and 5 of 5 give 10 of 15.
    expect(waterParts([at53, at54]).lavaBelow54).toBeCloseTo(10 / 15, 12);
    expect(waterParts([at53, at55]).lavaBelow54).toBe(0.5);
  });

  test('a lava voxel beside the cave air of a sky-connected component reaching 8 below its top counts', () => {
    const h = lavaWorld();
    // A shaft from the surface (y 70) down to y 40, its bottom a tagged lava source.
    fill(h, CHEESE, NO_FLUID, -20, -20, 41, 70, -20, -20);
    h.cells.set(key(-20, 40, -20), { cave: CHEESE, fluid: LAVA_SOURCE });
    const c = counts(h);
    expect(c.lavaSky).toBe(1);
    expect(waterParts([c, counts(lavaWorld())]).lavaSkyRegions).toBe(0.5);
  });
});

describe('A4: aquifer water bodies (SP7a §13.1)', () => {
  test('a sealed flooded cave is one body; a flooded cave linked to the sea, and the sea, none', () => {
    const h = coast();
    floodedUnderSea(h);
    expect(counts(h).aquiferBodies).toBe(0);
    fill(h, CHEESE, WATER_SOURCE, 5, 10, 0, 5, 10, 15);
    const c = counts(h);
    expect(c.aquiferBodies).toBe(1);
    // A body outside the interior is not counted.
    expect(counts(h, { x0: X0, z0: X0, x1: 0, z1: X1 }).aquiferBodies).toBe(0);
    expect(waterParts([c, counts(coast())]).aquiferBodies).toBe(0);
  });
});

describe('the recorded values and the interior (SP7a §13.1)', () => {
  test('skyOpenDeep counts sky-open water more than 12 below the top; the pits below sea dry after settle and in T; no probes, no margin count', () => {
    const h = coast();
    // A land pit at x 4 … 6, z 4 … 6: its top at y 50, dry (land: no level).
    for (let x = 4; x <= 6; x++) for (let z = 4; z <= 6; z++) for (let y = 51; y <= 70; y++) h.cells.set(key(x, y, z), { cave: 0, fluid: NO_FLUID });
    // An untagged water pocket under land, 20 below the top (y 70).
    h.cells.set(key(20, 50, 20), { cave: 0, fluid: WATER_SOURCE });
    const c = counts(h);
    expect(c.skyOpenDeep).toBe(1);
    // The low tops: the sea's 32 × 64 positions (top 40, wet) and the pit's 9 (dry).
    expect(c.lowTops).toBe(32 * 64 + 9);
    expect(c.dryPits).toBe(9);
    expect(c.dryPitsT).toBe(9);
    expect(c.marginBarriers).toBeNaN();
    expect(waterParts([c]).dryPitsBelowSea).toBeCloseTo(9 / (32 * 64 + 9), 12);
    // The interior: the land half only.
    const land = counts(h, { x0: 0, z0: X0, x1: X1, z1: X1 });
    expect(land.lowTops).toBe(9);
    expect(land.areaKm2).toBeCloseTo((32 * 64) / 1e6, 12);
  });

  test('waterParts over no region is NaN, never ±Infinity', () => {
    for (const v of Object.values(waterParts([]))) expect(v).toBeNaN();
  });
});

describe('SP7a\'s review poses (§13.9)', () => {
  // The river: the sea's column x −1 at z 0 … 3 (river positions beside sea that is not river).
  const river = (): Uint8Array => {
    const m = new Uint8Array(64 * 64);
    for (let z = 0; z <= 3; z++) m[(z - X0) * 64 + (-1 - X0)] = 1;
    return m;
  };
  /** The `low` mask (`offset0` < 63, SP7b §10) marking the view's positions where `at(x, z)` holds. */
  const lowWhere = (at: (x: number, z: number) => boolean) => (): Uint8Array => {
    const m = new Uint8Array(64 * 64);
    for (let z = X0; z < X1; z++) for (let x = X0; x < X1; x++) if (at(x, z)) m[(z - X0) * 64 + (x - X0)] = 1;
    return m;
  };
  /** The sea floor beyond the river (x ≤ −2) low: the river at x −1 meets it, a mouth. */
  const mouth = lowWhere((x) => x <= -2);
  const spawn = { x: 0.5, z: 0.5 };

  test('per pose the candidate nearest the spawn: a flooded cave under the sea, a dry cave below sea level, a river mouth, a coast, under water; no lake', () => {
    const h = coast();
    floodedUnderSea(h);
    fill(h, CHEESE, NO_FLUID, 5, 10, 20, 25, -5, 0);
    const view = viewOf(h);
    const poses = waterExamples(view, referenceSettle(view, ALL), ALL, spawn, river, mouth);
    expect(poses.floodedUnderSea?.voxel).toEqual([-10, 30, 0]);
    expect(poses.dryBelowSea?.voxel).toEqual([5, 21, 0]);
    expect(poses.riverMouth?.voxel).toEqual([-1, 63, 0]);
    expect(poses.coastFancy?.voxel).toEqual([-1, 63, 0]);
    expect(poses.coastFancy?.yaw).toBe(270);
    expect(poses.underwater).toMatchObject({ voxel: [-1, 58, 0], y: 58 });
    expect(poses.lake).toBeNull();
    // A lake in the land (x 10 … 14, z 10 … 14 holding sky-open water from y 61 to its surface at 70).
    fill(h, 0, WATER_SOURCE, 10, 14, 61, 70, 10, 14);
    const lake = viewOf(h);
    expect(waterExamples(lake, referenceSettle(lake, ALL), ALL, spawn, river, mouth).lake?.voxel).toEqual([11, 70, 11]);
  });

  test('the tightened riverMouth (SP7b §10): a river bank beside river water with no `offset0` < 63 within 2 blocks (Chebyshev) of the water is rejected; at a mouth it is accepted', () => {
    const view = viewOf(coast());
    const settled = referenceSettle(view, ALL);
    const poseWith = (low: () => Uint8Array) => waterExamples(view, settled, ALL, spawn, river, low).riverMouth;
    // A plain bank: the water beside the river (x −2, or x −1 at z −1 and 4) is river water the mask misses, with no
    // low position near it; and the nearest low position 3 blocks from that water (x ≤ −5).
    expect(poseWith(lowWhere(() => false))).toBeNull();
    expect(poseWith(lowWhere((x) => x <= -5))).toBeNull();
    // At a mouth: a low position 2 blocks from the water beside the river (x ≤ −4, or one at (−4, −2), diagonal).
    expect(poseWith(lowWhere((x) => x <= -4))?.voxel).toEqual([-1, 63, 0]);
    expect(poseWith(lowWhere((x, z) => x === -4 && z === -2))?.voxel).toEqual([-1, 63, 0]);
    expect(poseWith(mouth)).toMatchObject({ voxel: [-1, 63, 0], y: 63 + 17, pitch: -60 });
  });
});

describe('C7.waterWall\'s rules reader over a view\'s proto (SP7a §13.2, `protoRuleReader`)', () => {
  test('it reads the proto as the settle reference does: passable blocks, the proto fluid and the nibble; block outside the region', () => {
    const h = coast();
    // A dry cave under the land (x 5 … 9, y 20, z 0) on stone, with lava proto at (7, 20, 0) and abyss air at (9, 20, 0).
    fill(h, CHEESE, NO_FLUID, 5, 9, 20, 20, 0, 0);
    fill(h, CHEESE, LAVA_SOURCE, 7, 7, 20, 20, 0, 0);
    fill(h, CHEESE | (CAVE_BIOME.abyss << 4), NO_FLUID, 9, 9, 20, 20, 0, 0);
    const r = protoRuleReader(viewOf(h));
    expect(r.passable(5, 20, 0)).toBe(true);
    expect(r.passable(5, 19, 0)).toBe(false);
    expect(r.protoFluid(-5, 50, 0)).toBe(WATER_SOURCE);
    expect(r.protoFluid(7, 20, 0)).toBe(LAVA_SOURCE);
    expect(r.protoFluid(5, 19, 0)).toBe(NO_FLUID);
    expect(r.nibble(9, 20, 0)).toBe(CAVE_BIOME.abyss);
    expect(r.nibble(5, 20, 0)).toBe(0);
    expect(r.passable(X1, 100, 0)).toBe(false);
    expect(r.passable(0, MIN_Y - 1, 0)).toBe(false);
    // Water at (6, 20, 0): the lava proto east of it is `block` for water's rules, so west is its one open side.
    expect(spreadSides(r, packFluid(FLUID_WATER, 2), 6, 20, 0)).toBe(0b1000);
    // At (8, 20, 0): the abyss side east is a spread side like any other (rulings R23), the lava west is not.
    expect(spreadSides(r, packFluid(FLUID_WATER, 2), 8, 20, 0)).toBe(0b0010);
  });
});

/** No springs (a view whose sources are all sky-open water or aquifer cells). */
const NO_SPRINGS: SpringList = { n: 0, pos: new Int32Array(0), kind: new Uint8Array(0), dir: new Uint8Array(0) };

/** The settle reference over the whole view, its origins and contacts, and A2's counts on the view. */
function a2Of(view: RegionView, springs: SpringList = NO_SPRINGS, settled = referenceSettle(view, ALL)): {
  settled: Map<number, number>; origins: Map<number, number>; contacts: Set<number>; a2: A2RegionCounts;
} {
  const origins = new Map<number, number>();
  const contacts = new Set<number>();
  referenceSettleOrigins(view, ALL, springs, origins, contacts);
  return { settled, origins, contacts, a2: a2RegionCounts(view, settled, ALL, origins, contacts) };
}

/** A count by origin, summed. */
const total = (c: { skyOpen: number; aquifer: number; spring: number }): number => c.skyOpen + c.aquifer + c.spring;

/** Stone to y 40 and air above, with a tagged cave corridor (dry air) over y 41 … 45 on the floor at y 40, x 0 … 20, z −3 … 3. */
function corridor(): Hand {
  const h: Hand = { block: (_x, y) => (y <= 70 ? STONE : AIR), cells: new Map() };
  fill(h, CHEESE, NO_FLUID, 0, 20, 41, 45, -3, 3);
  return h;
}

describe('A2: the fluid voxels one application of §4.1\'s rules would change, the unsettled, the contacts (SP7a §13.1)', () => {
  test('a settled spill reads 0 changes; a spill with one level raised by hand reads 1', () => {
    const h = corridor();
    h.cells.set(key(0, 41, 0), { cave: CHEESE, fluid: WATER_SOURCE });
    const view = viewOf(h);
    const { settled, origins, contacts, a2 } = a2Of(view);
    // The spill spreads from its source over the floor (levels 1 … 7), so the reference changed the view.
    expect(settled.size).toBeGreaterThan(20);
    expect(contacts.size).toBe(0);
    expect(total(a2.fluid)).toBe(settled.size + 1);
    expect(a2.fluid.aquifer).toBe(settled.size + 1);
    expect(total(a2.unsupported)).toBe(0);
    expect(total(a2.unsettled)).toBe(0);
    // One voxel at level 3 raised to 4: its feeder at level 2 would lower it back, and nothing else changes.
    const k = [...settled].find(([, b]) => fluidLevel(b) === 3)![0];
    const raised = new Map(settled).set(k, packFluid(FLUID_WATER, 4));
    const r = a2RegionCounts(view, raised, ALL, origins, contacts);
    expect(r.unsupported).toEqual({ skyOpen: 0, aquifer: 1, spring: 0 });
    expect(total(r.unsettled)).toBe(0);
    const p = a2Parts([r]);
    expect(p.unsupported).toBeCloseTo(1 / total(r.fluid), 12);
    expect(p.unsettled).toBe(0);
    expect(p.byOrigin.aquifer.unsupportedKm2).toBeCloseTo(1 / r.areaKm2, 6);
  });

  test('a long stair\'s stream runs to the corridor\'s end, settled; one voxel of it gone, the next reads unsupported', () => {
    // A 1-wide corridor down a stair (each step 3 blocks long and 1 deep, from x 0), its source at x 0: each landed fall
    // spreads as a source, so the levels restart and no distance ends the stream (SP7f spec §6.1).
    const h: Hand = { block: (_x, y) => (y <= 70 ? STONE : AIR), cells: new Map() };
    for (let x = 0; x <= 30; x++) fill(h, CHEESE, NO_FLUID, x, x, 41 - Math.floor(x / 3), 45, 0, 0);
    h.cells.set(key(0, 41, 0), { cave: CHEESE, fluid: WATER_SOURCE });
    const view = viewOf(h);
    const { settled, origins, contacts, a2 } = a2Of(view);
    expect(Math.max(...[...settled.keys()].map((k) => regionVoxelOf(view, k)[0]))).toBe(30);
    expect([...settled.values()].filter((b) => fluidUnsettled(b))).toEqual([]);
    expect([total(a2.unsettled), total(a2.unsupported), a2.contacts]).toEqual([0, 0, 0]);
    // The landing at (15, 36, 0) gone: what it fed is no longer what the rules give.
    const gone = new Map(settled);
    expect(gone.delete(referenceSettleKey(view, 15, 36, 0))).toBe(true);
    expect(total(a2RegionCounts(view, gone, ALL, origins, contacts).unsupported)).toBeGreaterThan(0);
  });

  test('a water/lava contact counts in contacts, not as a settle defect', () => {
    // A 1-wide corridor on the floor (z 0), a water source at x 0 and a lava source at x 6: water spreads to x 1 … 5 (the
    // lava proto is `block` to it), lava to x 3 … 5 and 7 … 9, so x 3 … 5 are reached by both: lava with bit 6.
    const h: Hand = { block: (_x, y) => (y <= 70 ? STONE : AIR), cells: new Map() };
    fill(h, CHEESE, NO_FLUID, -2, 12, 41, 41, 0, 0);
    h.cells.set(key(0, 41, 0), { cave: CHEESE, fluid: WATER_SOURCE });
    h.cells.set(key(6, 41, 0), { cave: CHEESE, fluid: LAVA_SOURCE });
    const view = viewOf(h);
    const { settled, origins, contacts, a2 } = a2Of(view);
    expect([...contacts].map((k) => regionVoxelOf(view, k)).sort((a, b) => a[0] - b[0])).toEqual([[3, 41, 0], [4, 41, 0], [5, 41, 0]]);
    for (const k of contacts) expect(fluidUnsettled(settled.get(k)!)).toBe(true);
    expect(a2.contacts).toBe(3);
    expect(total(a2.unsettled)).toBe(0);
    expect(total(a2.unsupported)).toBe(0);
    expect(a2Parts([a2]).contacts).toBe(3);
    // Without the contact set, the same bit-6 voxels would read as unsettled.
    expect(total(a2RegionCounts(view, settled, ALL, origins, new Set()).unsettled)).toBe(3);
  });

  test('a spring\'s voxels carry the spring origin, an aquifer cell\'s voxels the aquifer\'s, the sea\'s sky-open (ties to sky-open)', () => {
    const h = coast();
    // A tagged corridor off the sea (x 0 … 4, y 50, z 0, on rock) ending at an aquifer source at x 5: the sea's voxel at
    // x −1 feeds x 0, 1, 2 (x 2 at distance 3 from both: the tie goes to sky-open), the aquifer x 3 and 4.
    fill(h, CHEESE, NO_FLUID, 0, 4, 50, 50, 0, 0);
    h.cells.set(key(5, 50, 0), { cave: CHEESE, fluid: WATER_SOURCE });
    // A spring in the rock at (10, 60, 10) facing east, its outlet shaft (x 11, y 51 … 60) over a chamber at y 51 (x 11 … 15,
    // z 8 … 12): its stream falls and spreads over the chamber's floor.
    h.cells.set(key(10, 60, 10), { cave: 0, fluid: WATER_SOURCE });
    fill(h, 0, NO_FLUID, 11, 11, 52, 60, 10, 10);
    fill(h, CHEESE, NO_FLUID, 11, 15, 51, 51, 8, 12);
    const view = viewOf(h);
    const springs = newSpringList();
    springs.n = 1;
    springs.pos[0] = referenceSettleKey(view, 10, 60, 10);
    springs.dir[0] = 1;
    const { settled, origins, contacts, a2 } = a2Of(view, springs);
    expect(contacts.size).toBe(0);
    const originAt = (x: number, y: number, z: number): number | undefined => origins.get(referenceSettleKey(view, x, y, z));
    expect([0, 1, 2, 3, 4].map((x) => originAt(x, 50, 0))).toEqual([ORIGIN_SKY_OPEN, ORIGIN_SKY_OPEN, ORIGIN_SKY_OPEN, ORIGIN_AQUIFER, ORIGIN_AQUIFER]);
    expect(originAt(10, 60, 10)).toBe(ORIGIN_SPRING);
    // Every voxel the settle filled under the spring is the spring's: its shaft and the chamber's floor.
    let fed = 0;
    for (const [k] of settled) {
      const [x, , z] = regionVoxelOf(view, k);
      if (x < 11) continue;
      expect(origins.get(k), `${regionVoxelOf(view, k).join(',')}`).toBe(ORIGIN_SPRING);
      fed++;
    }
    expect(fed).toBeGreaterThan(9 + 5);
    // The proto's sea and aquifer source are their own origins (not listed); the settled voxels are all listed.
    expect(originAt(-5, 50, 0)).toBeUndefined();
    for (const k of settled.keys()) expect(origins.has(k)).toBe(true);
    expect(a2.fluid.spring).toBe(fed + 1);
    expect(a2.fluid.aquifer).toBe(1 + 2);
    expect(a2.fluid.skyOpen).toBe(32 * 64 * 23 + 3);
    expect(total(a2.unsupported)).toBe(0);
    // The spring's own front: its stream, exactly the voxels the settle filled under it.
    const front: string[] = [];
    springFront(view, springs, 0, createSettleScratch(), { set: (x, y, z) => { front.push(key(x, y, z)); } });
    expect(front.length).toBe(fed);
    // SP7f: the default window, SPRING_FRONT_R, holds a contained run (30 blocks) and its search (4); one reaching 33 blocks
    // gives this front too, one of 2 cuts it.
    expect(SPRING_FRONT_R).toBe(36);
    const reaching = (reach: number): string[] => {
      const out: string[] = [];
      springFront(view, springs, 0, createSettleScratch(), { set: (x, y, z) => { out.push(key(x, y, z)); } }, reach);
      return out.sort();
    };
    expect(reaching(33)).toEqual([...front].sort());
    const near = reaching(2);
    expect(near.length).toBeGreaterThan(0);
    expect(near.length).toBeLessThan(front.length);
  });
});

/**
 * Two side-by-side water springs on a hand-built view (Task 23): water tries only (8 per chunk, no lava); the first chunk
 * of the view holding two tries at horizontally adjacent positions whose outlets (two, inside the view) open on neither
 * spring's other faces; `build` puts rock to y 100 and the two springs at y 80 with their outlets' shafts (y 72 … 80).
 */
function sideBySide(): { params: Params; seed: Seed64; a: number[]; b: number[]; build: () => Hand } {
  const base = resolveProfile('default');
  const params: Params = { ...base, springs: { ...base.springs, water: { ...base.springs.water, tries: 8 }, lava: { ...base.springs.lava, tries: 0 } } };
  const seed = seedFromInput('42');
  const draws = new Float64Array(40);
  let pair: { a: number[]; b: number[] } | null = null;
  const near = (p: readonly number[], q: readonly number[]): boolean => Math.abs(p[0]! - q[0]!) + Math.abs(p[1]! - q[1]!) === 1;
  const same = (p: readonly number[], q: readonly number[]): boolean => p[0] === q[0] && p[1] === q[1];
  const DX = [0, 1, 0, -1];
  const DZ = [-1, 0, 1, 0];
  for (let cz = CX0; cz < CX0 + SIDE && pair === null; cz++) {
    for (let cx = CX0; cx < CX0 + SIDE && pair === null; cx++) {
      springTries(seed, 'water', cx, cz, 8, draws);
      const tries = Array.from({ length: 8 }, (_, t) => {
        const x = 16 * cx + draws[5 * t]!, z = 16 * cz + draws[5 * t + 1]!, d = draws[5 * t + 2]!;
        return [x, z, d, x + DX[d]!, z + DZ[d]!];
      });
      for (const a of tries) {
        for (const b of tries) {
          const oa = a.slice(3), ob = b.slice(3);
          if (pair !== null || !near(a, b) || same(oa, ob) || same(oa, b) || same(ob, a) || near(ob, a) || near(oa, b)) continue;
          if ([oa, ob].some(([x, z]) => x! < X0 || x! >= X1 || z! < X0 || z! >= X1)) continue;
          pair = { a, b };
        }
      }
    }
  }
  expect(pair).not.toBeNull();
  const { a, b } = pair!;
  /** Rock to y 100; the two springs at y 80 with their outlets' shafts (y 72 … 80). */
  const build = (): Hand => {
    const h: Hand = { block: (_x, y) => (y <= 100 ? STONE : AIR), cells: new Map() };
    for (const s of [a, b]) {
      h.cells.set(key(s[0]!, 80, s[1]!), { cave: 0, fluid: WATER_SOURCE });
      fill(h, 0, NO_FLUID, s[3]!, s[3]!, 72, 80, s[4]!, s[4]!);
    }
    return h;
  };
  return { params, seed, a, b, build };
}

describe('the springs of a region from its proto (SP7a §3.1, `springsOfRegion`)', () => {
  test('the replay finds exactly T\'s springs on 16 real columns of seed \'42\' (8 with water springs, 8 with lava springs)', async () => {
    const params = resolveProfile('default');
    const seed = seedFromInput('42');
    const ctx = createGenContext(seed, params);
    const tList = newSpringList();
    let found = 0;
    for (const [cx, cz] of [...WATER_CHUNKS.slice(0, 8), ...LAVA_CHUNKS.slice(0, 8)]) {
      // The column with its ring, so every face of its springs lies in the view.
      const { view } = await genRegion({ seed: '42', params, cx0: cx - 1, cz0: cz - 1, w: 3, h: 3, upTo: 'T', order: 'spiral', threads: 1 });
      const list = regionSpringList(view, params);
      springsOfRegion(view, seed, params, list);
      const got: number[][] = [];
      for (let i = 0; i < list.n; i++) {
        const [x, y, z] = regionVoxelOf(view, list.pos[i]!);
        if (x >> 4 === cx && z >> 4 === cz) got.push([x, y, z, list.kind[i]!, list.dir[i]!]);
      }
      terrainSpringsDebug(ctx, cx, cz, tList);
      const want: number[][] = [];
      for (let i = 0; i < tList.n; i++) {
        const j = tList.pos[i]!;
        want.push([16 * cx + (j & 15), (j >> 8) - 64, 16 * cz + ((j >> 4) & 15), tList.kind[i]!, tList.dir[i]!]);
      }
      expect(got, `chunk (${cx}, ${cz})`).toEqual(want);
      found += want.length;
    }
    expect(found).toBeGreaterThanOrEqual(16);
  }, 120_000);

  test('two side-by-side springs on a hand-built view are both found; one whose neighbour is a source at no spring is not', () => {
    const { params, seed, a, b, build } = sideBySide();
    const springsOf = (h: Hand): number[][] => {
      const view = viewOf(h);
      const list = regionSpringList(view, params);
      springsOfRegion(view, seed, params, list);
      return Array.from({ length: list.n }, (_, i) => [...regionVoxelOf(view, list.pos[i]!), list.kind[i]!, list.dir[i]!]).sort((p, q) => p[0]! - q[0]! || p[2]! - q[2]!);
    };
    const want = [[a[0]!, 80, a[1]!, 0, a[2]!], [b[0]!, 80, b[1]!, 0, b[2]!]].sort((p, q) => p[0]! - q[0]! || p[2]! - q[2]!);
    expect(springsOf(build())).toEqual(want);
    // b's outlet shut with rock: b is no try's match, so a's face toward it holds a source at no spring and a is not one either.
    const h = build();
    for (let y = 72; y <= 80; y++) h.cells.delete(key(b[3]!, y, b[4]!));
    expect(springsOf(h)).toEqual([]);
  });
});

/** A spring list of hand-placed springs, each [x, y, z, direction, kind] (kind 0 water when left out). */
function springListOf(view: RegionView, springs: ReadonlyArray<readonly number[]>): SpringList {
  const n = springs.length;
  const list: SpringList = { n, pos: new Int32Array(n), kind: new Uint8Array(n), dir: new Uint8Array(n) };
  springs.forEach(([x, y, z, d, k], i) => {
    list.pos[i] = referenceSettleKey(view, x!, y!, z!);
    list.dir[i] = d!;
    list.kind[i] = k ?? 0;
  });
  return list;
}

/**
 * A5 on a hand-built view, as the region worker reads it: the settle reference over the whole view with its contacts
 * (`referenceSettleOrigins`), the springs' facts and A5's counts on the whole view as the interior.
 */
function a5Of(h: Hand, springs: ReadonlyArray<readonly number[]> | ((view: RegionView) => SpringList), opts: Partial<A5RegionOptions> = {}) {
  const view = viewOf(h);
  const list = typeof springs === 'function' ? springs(view) : springListOf(view, springs);
  const settled = referenceSettle(view, ALL);
  const contacts = new Set<number>();
  referenceSettleOrigins(view, ALL, list, new Map(), contacts);
  const region = loadWaterRegion(view, settled, ALL);
  const facts = springFacts(view, region, list);
  const counts = a5RegionCounts(view, region, list, facts, { steep: null, waterfallRegion: true, truncatedRegion: true, biomeRegion: false, islandRegion: false, ...opts });
  return { view, list, settled, contacts, region, facts, counts };
}

/**
 * Rock to y 100; a water spring at (0, 80, 0) facing east, its outlet shaft (x 1, z 0) from y `floor` + 1 up to the
 * outlet, and on to the sky when `open`, over a chamber 15 × 15 wide and 3 high on the rock at `floor`.
 */
function fallWorld(floor: number, open: boolean): Hand {
  const h: Hand = { block: (_x, y) => (y <= 100 ? STONE : AIR), cells: new Map() };
  h.cells.set(key(0, 80, 0), { cave: 0, fluid: WATER_SOURCE });
  fill(h, 0, NO_FLUID, 1, 1, floor + 1, open ? 100 : 80, 0, 0);
  fill(h, 0, NO_FLUID, -6, 8, floor + 1, floor + 3, -7, 7);
  return h;
}

/** Stone to y 70 with a 1-wide tagged corridor down a stair (each step 3 long and 1 deep from x 0) and a water spring at (−1, 41, 0) facing east into it. */
function stairWorld(): Hand {
  const h: Hand = { block: (_x, y) => (y <= 70 ? STONE : AIR), cells: new Map() };
  for (let x = 0; x <= 30; x++) fill(h, CHEESE, NO_FLUID, x, x, 41 - Math.floor(x / 3), 45, 0, 0);
  h.cells.set(key(-1, 41, 0), { cave: 0, fluid: WATER_SOURCE });
  return h;
}
const STAIR_SPRING = [[-1, 41, 0, 1]] as const;

describe('A5: the springs and their falls (SP7a §13.1)', () => {
  test('a 12-block fall open to the sky is visible (histogram bin 12); under an overhang it is not; a 7-block fall is not', () => {
    const open = a5Of(fallWorld(67, true), [[0, 80, 0, 1]]);
    expect(open.facts).toHaveLength(1);
    expect(open.facts[0]).toMatchObject({ kind: 0, fall: 12, open: true, front: null });
    expect(open.counts).toMatchObject({ springs: 1, waterSprings: 1, visibleFalls: 1, truncated: 0 });
    expect(open.counts.fallHeights).toEqual([[12, 1]]);
    // The review pose: 24 blocks out along the spring's direction (east) at the fall's mid-height, facing west at it.
    const ex = a5Examples(open.region, open.facts, { x: 0.5, z: 0.5 }, false);
    expect(ex.waterfall).toHaveLength(1);
    expect(ex.waterfall[0]).toMatchObject({ voxel: [0, 80, 0], fall: 12, x: 25.5, y: 74.5, z: 0.5, yaw: 270, pitch: 0, distance: 0 });
    const roof = a5Of(fallWorld(67, false), [[0, 80, 0, 1]]);
    expect(roof.facts[0]).toMatchObject({ fall: 12, open: false });
    expect(roof.counts.visibleFalls).toBe(0);
    expect(roof.counts.fallHeights).toEqual([]);
    const short = a5Of(fallWorld(72, true), [[0, 80, 0, 1]]);
    expect(short.facts[0]).toMatchObject({ fall: 7, open: true });
    expect(short.counts.visibleFalls).toBe(0);
  });

  test('a spring whose lone run enters a chunk two away is truncated, of any kind; one inside its 3 × 3 is not, with and without bit 6 in the settle (SP7f §8.2)', () => {
    // The stair starts in chunk −1 and runs on to x 30, in chunk 1.
    const far = a5Of(stairWorld(), STAIR_SPRING);
    const f = far.facts[0]!;
    expect(far.counts).toMatchObject({ springs: 1, waterSprings: 1, truncated: 1 });
    expect(a5Parts([far.counts]).springsTruncated).toBe(1);
    // The front is the farthest voxel of the run from the outlet: the stair's foot.
    expect(f.front).toEqual([30, 31, 0]);
    // Its spill runs down the stair from the outlet (no fall), so it is a spillSlope candidate.
    expect(f.fall).toBe(0);
    expect(f.spill).toBeGreaterThanOrEqual(SPILL_SLOPE_MIN);
    const ex = a5Examples(far.region, far.facts, { x: 0.5, z: 0.5 }, false);
    expect(ex.truncated).toHaveLength(1);
    expect(ex.truncated[0]!.front).toEqual(f.front);
    expect(ex.spillSlope?.voxel).toEqual([-1, 41, 0]);
    // The same run from an island spring counts too, over the springs of every kind.
    const island = a5Of(stairWorld(), [[-1, 41, 0, 1, 1]]);
    expect(island.counts).toMatchObject({ springs: 1, waterSprings: 0, truncated: 1 });
    expect(a5Parts([island.counts]).counts).toMatchObject({ truncatedSprings: 1, truncated: 1 });
    expect(a5Examples(island.region, island.facts, { x: 0.5, z: 0.5 }, false).truncated).toHaveLength(1);

    // The 12-block fall onto the chamber's floor stays in its 3 × 3, whatever bit 6 says in the region's settle.
    const near = a5Of(fallWorld(67, true), [[0, 80, 0, 1]]);
    expect(near.facts[0]!.front).toBeNull();
    expect(near.counts).toMatchObject({ springs: 1, truncated: 0 });
    for (const k of near.settled.keys()) near.region.fl[k] = near.region.fl[k]! | 64;
    expect([...near.settled.keys()].every((k) => fluidUnsettled(near.region.fl[k]!))).toBe(true);
    expect(springFacts(near.view, near.region, near.list)[0]!.front).toBeNull();
  });

  test('a run that ends in the last column of its 3 × 3 is not truncated; one block farther it is', () => {
    const ending = (x1: number): Hand => {
      const h: Hand = { block: (_x, y) => (y <= 70 ? STONE : AIR), cells: new Map() };
      // From chunk −1, so its 3 × 3 ends at x 15: a step down every 3 blocks keeps the water running to x1.
      for (let x = 0; x <= x1; x++) fill(h, CHEESE, NO_FLUID, x, x, 41 - Math.floor(x / 3), 45, 0, 0);
      h.cells.set(key(-1, 41, 0), { cave: 0, fluid: WATER_SOURCE });
      return h;
    };
    expect(a5Of(ending(15), STAIR_SPRING).facts[0]!.front).toBeNull();
    expect(a5Of(ending(16), STAIR_SPRING).facts[0]!.front).toEqual([16, 36, 0]);
  });

  test('a spring whose water meets lava (bit 6 on the contacts) is not truncated', () => {
    // A 1-wide corridor on the floor (z 0, x 0 … 12), the spring at (−1, 41, 0) facing east into it and a lava source at
    // x 6: water spreads to x 0 … 5 (levels 1 … 6), lava to x 3 … 5 and 7 … 9, so x 3 … 5 are contacts (lava, bit 6).
    const h: Hand = { block: (_x, y) => (y <= 70 ? STONE : AIR), cells: new Map() };
    fill(h, CHEESE, NO_FLUID, 0, 12, 41, 41, 0, 0);
    h.cells.set(key(-1, 41, 0), { cave: 0, fluid: WATER_SOURCE });
    h.cells.set(key(6, 41, 0), { cave: CHEESE, fluid: LAVA_SOURCE });
    const r = a5Of(h, [[-1, 41, 0, 1]]);
    expect([...r.contacts].map((k) => regionVoxelOf(r.view, k)).sort((p, q) => p[0] - q[0])).toEqual([[3, 41, 0], [4, 41, 0], [5, 41, 0]]);
    expect(r.facts[0]!.front).toBeNull();
    expect(r.counts.truncated).toBe(0);
  });

  test('adjacentSprings on Task 23\'s two side-by-side springs reads 2', () => {
    const { params, seed, build } = sideBySide();
    const r = a5Of(build(), (view) => {
      const list = regionSpringList(view, params);
      springsOfRegion(view, seed, params, list);
      return list;
    });
    expect(r.counts.springs).toBe(2);
    expect(r.counts.adjacentSprings).toBe(2);
    expect(a5Parts([r.counts]).adjacentSprings).toBe(2);
  });

  test('SP7c\'s permanence reference reads Task 23\'s two side-by-side springs as untagged water by their corner (two-faced, they fail `springOutlet`, so the runtime\'s rule 1 does): sea or river permanent, a lake finite and withheld (Task 48 Step 0; rulings R20 m3)', () => {
    const { params, seed, a, b, build } = sideBySide();
    const view = viewOf(build());
    const list = regionSpringList(view, params);
    springsOfRegion(view, seed, params, list);
    expect(list.n).toBe(2);
    // The runtime's side over the caves regions is A2's permanence parts (these springs sit on the view's edge column,
    // whose 3 × 3 the runtime cannot read here).
    const ref = permanenceReference(view, { x0: X0, z0: X0, x1: X1, z1: X1 }, list, createGenContext(seed, params));
    for (const s of [a, b]) {
      const at = `${s[0]},80,${s[1]}`;
      const k = referenceSettleKey(view, s[0]!, 80, s[1]!);
      const g = ref.group(k);
      expect([GROUP_SEA, GROUP_RIVER, GROUP_LAKE], at).toContain(g);
      expect(ref.protoPermanent(k), at).toBe(g !== GROUP_LAKE);
      expect(ref.withheld(k), at).toBe(g === GROUP_LAKE);
    }
  });

  test('SP7f: permanentFlowCodes holds the standing source\'s run and the orphans at their own code, and no voxel only the withheld source feeds', () => {
    // A 1-wide ledge at y 41, z 0, x −6 … 6, in stone: a source at each end, the east one withheld. Alone, the west one
    // reaches x 1 (level 7) and the east one x −1; at x 1 the withheld one's water is fuller (level 5). South of it three
    // cells of generated water no water feeds: two in a row, the second beside a voxel a contact took.
    const h: Hand = { block: () => STONE, cells: new Map() };
    fill(h, CHEESE, NO_FLUID, -6, 6, 41, 41, 0, 0);
    fill(h, CHEESE, WATER_SOURCE, -6, -6, 41, 41, 0, 0);
    fill(h, CHEESE, WATER_SOURCE, 6, 6, 41, 41, 0, 0);
    fill(h, CHEESE, NO_FLUID, -6, -5, 41, 41, 9, 9);
    fill(h, CHEESE, NO_FLUID, 4, 5, 41, 41, 9, 9);
    const view = viewOf(h);
    const at = (x: number, z = 0): number => referenceSettleKey(view, x, 41, z);
    const { fl } = settledBytes(view, referenceSettle(view, ALL));
    expect([-5, 0, 1, 5].map((x) => fl[at(x)]), 'the generated levels').toEqual([1, 6, 5, 1].map((l) => packFluid(FLUID_WATER, l)));
    fl[at(-6, 9)] = packFluid(FLUID_WATER, 3);
    fl[at(-5, 9)] = packFluid(FLUID_WATER, 4);
    fl[at(4, 9)] = packFluid(FLUID_WATER, 3);
    fl[at(5, 9)] = packFluid(FLUID_LAVA, 2, false, true);
    const ref: Pick<PermanenceReference, 'withheld'> = { withheld: (k) => k === at(6) };
    const codes = permanentFlowCodes(view, ref as PermanenceReference, fl);
    // Codes: a source 0, level k as 1 + k. The run x −5 … 1, and the orphan with what it feeds.
    const want = new Map([[at(-6), 0], [at(-6, 9), 4], [at(-5, 9), 5]]);
    for (let x = -5; x <= 1; x++) want.set(at(x), x + 7);
    expect(new Map([...codes].sort((a, b) => a[0] - b[0]))).toEqual(new Map([...want].sort((a, b) => a[0] - b[0])));
  });

  test('contact rock (SP8b1 §4.5): a source under it gives its flow to no one, though the protos still class it permanent', () => {
    // A shaft at x 0 (y 40 … 41) between two springs at y 41, the west one under rock, the east one withheld. Each alone
    // gives (0, 41, 0) level 1.
    const h: Hand = { block: () => STONE, cells: new Map() };
    fill(h, 0, NO_FLUID, 0, 0, 40, 41, 0, 0);
    fill(h, 0, WATER_SOURCE, -1, -1, 41, 41, 0, 0);
    fill(h, 0, WATER_SOURCE, 1, 1, 41, 41, 0, 0);
    const view = viewOf(h);
    const at = (x: number): number => referenceSettleKey(view, x, 41, 0);
    const rocked = rockedView(view, new Map([[at(-1), OBSIDIAN]]));
    const { fl } = settledBytes(rocked, referenceSettle(rocked, ALL));
    expect([-1, 0, 1].map((x) => fl[at(x)])).toEqual([NO_FLUID, packFluid(FLUID_WATER, 1), WATER_SOURCE]);
    const ref = { withheld: (k: number) => k === at(1) } as PermanenceReference;
    expect(permanentFlowCodes(rocked, ref, fl)).toEqual(new Map());
    expect(permanentFlowCodes(view, ref, fl).get(at(0)), 'over the protos the rock would feed it').toBe(2);
  });

  test('contact rock (SP8b1 §4.8): round C1 (seed 1) the water beside it has the class of the reference, with no rule for the rock', async () => {
    const params = resolveProfile('default');
    const { view } = await genRegion({ seed: '1', params, cx0: 147, cz0: 24, w: 9, h: 9, upTo: 'D', order: 'spiral', threads: 1 });
    const { store } = view;
    const ctx = createGenContext(seedFromInput('1'), params);
    const box: WaterBox = { x0: 16 * view.cx0, z0: 16 * view.cz0, x1: 16 * (view.cx0 + view.w), z1: 16 * (view.cz0 + view.h) };
    const fl = new Uint8Array(256 * view.w * view.h * 384);
    const rocks = new Map<number, number>();
    generatedInto(view, box, fl, rocks);
    const springs = regionSpringList(view, params);
    springsOfRegion(view, ctx.seed, params, springs);
    const ref = permanenceReference(view, box, springs, ctx);
    const codes = permanentFlowCodes(rockedView(view, rocks), ref, fl);
    // The runtime's classifier, as `storeSimRunOf` wires it.
    const perm = createPermanence({
      proto: (cx, cz) => store.proto(cx, cz), hasProto: (cx, cz) => store.hasProto(cx, cz), generated: (cx, cz) => store.generated(cx, cz),
      decorated: (cx, cz) => store.hasFinal(cx, cz), sample: createSimSampler(ctx),
    });
    const beside = new Set<number>();
    for (const k of rocks.keys()) {
      const [x, y, z] = regionVoxelOf(view, k);
      for (let dy = -1; dy <= 1; dy++) {
        for (let nz = Math.max(box.z0, z - 1); nz <= Math.min(box.z1 - 1, z + 1); nz++) {
          for (let nx = Math.max(box.x0, x - 1); nx <= Math.min(box.x1 - 1, x + 1); nx++) {
            const n = referenceSettleKey(view, nx, y + dy, nz);
            if (fluidType(fl[n]!) === FLUID_WATER) beside.add(n);
          }
        }
      }
    }
    const got: string[] = [];
    const want: string[] = [];
    let flows = 0;
    for (const k of beside) {
      const at = regionVoxelOf(view, k);
      const flow = ref.group(k) === GROUP_NONE;
      if (flow) flows++;
      const permanent = flow ? codes.get(k) === codeOf(fl[k]!) : ref.protoPermanent(k);
      got.push(`${at} ${perm.classOf(...at)}`);
      want.push(`${at} ${permanent ? CLASS_PERMANENT : CLASS_FINITE}`);
    }
    expect(got).toEqual(want);
    expect(got.length).toBeGreaterThanOrEqual(20);
    expect(flows).toBeGreaterThan(0);
  });

  describe('the reference\'s lava (SP7e §9.1, §15; Task 33)', () => {
    const params = resolveProfile('default');
    const ctx = createGenContext(seedFromInput('42'), params);
    /** Rock everywhere but the cells. */
    const inRock = (): Hand => ({ block: () => STONE, cells: new Map() });
    const lavaOf = (h: Hand) => {
      const view = viewOf(h);
      const ref = permanenceReference(view, ALL, regionSpringList(view, params), ctx);
      const at = (x: number, y: number, z: number): number => referenceSettleKey(view, x, y, z);
      return { view, ref, at, small: (x: number, y: number, z: number): boolean => ref.withheld(at(x, y, z)) };
    };
    /** Whether each of the hand's lava sources is small: every one of a body alike, and `protoPermanent` its opposite. */
    const classes = (h: Hand): boolean[] => {
      const r = lavaOf(h);
      const got = new Set<boolean>();
      for (const [k, c] of h.cells) {
        if (c.fluid !== LAVA_SOURCE) continue;
        const [x, y, z] = k.split(',').map(Number) as [number, number, number];
        got.add(r.small(x, y, z));
        expect(r.ref.protoPermanent(r.at(x, y, z)), k).toBe(!r.small(x, y, z));
      }
      return [...got];
    };
    const pool = (x0: number, x1: number, y0: number, y1: number, z0: number, z1: number, h: Hand = inRock()): Hand => {
      fill(h, CHEESE, LAVA_SOURCE, x0, x1, y0, y1, z0, z1);
      return h;
    };

    test('a tagged pool of 1,000 voxels in one window is small; one of 1,001 is not', () => {
      expect(classes(pool(3, 12, 20, 29, 3, 12))).toEqual([true]);
      expect(classes(pool(3, 3, 30, 30, 3, 3, pool(3, 12, 20, 29, 3, 12)))).toEqual([false]);
    });

    test('a row 40 long is not small; one of 30 is while it stays off the outer ring of both its columns\' windows', () => {
      expect(classes(pool(-20, 19, 20, 20, 8, 8))).toEqual([false]);
      expect(classes(pool(1, 30, 20, 20, 8, 8))).toEqual([true]);
      expect(classes(pool(0, 29, 20, 20, 8, 8))).toEqual([false]);
      expect(classes(pool(8, 8, 20, 20, 2, 31))).toEqual([false]);
    });

    test('a pool that touches the sea is small', () => {
      const h = pool(0, 2, 50, 50, 0, 0, coast());
      expect(h.cells.get(key(-1, 50, 0))).toEqual({ cave: 0, fluid: WATER_SOURCE });
      expect(classes(h)).toEqual([true]);
    });

    test('a lava spring is never small, nor either of two side by side', () => {
      const h = inRock();
      h.cells.set(key(5, 40, 5), { cave: 0, fluid: LAVA_SOURCE });
      expect(classes(h)).toEqual([false]);
      h.cells.set(key(6, 40, 5), { cave: 0, fluid: LAVA_SOURCE });
      expect(classes(h)).toEqual([false]);
    });

    /**
     * Two 1-wide corridors in rock at y 41, x 1 … 3, each from a source at x 0: a tagged one at z 0, a spring at z 9. Both
     * hold lava at levels 2, 4 and 6.
     */
    const corridors = () => {
      const h = inRock();
      for (const z of [0, 9]) fill(h, CHEESE, NO_FLUID, 1, 3, 41, 41, z, z);
      h.cells.set(key(0, 41, 0), { cave: CHEESE, fluid: LAVA_SOURCE });
      h.cells.set(key(0, 41, 9), { cave: 0, fluid: LAVA_SOURCE });
      const r = lavaOf(h);
      const { fl } = settledBytes(r.view, referenceSettle(r.view, ALL));
      for (const z of [0, 9]) expect([1, 2, 3].map((x) => fl[r.at(x, 41, z)]), `z ${z}`).toEqual([2, 4, 6].map((l) => packFluid(FLUID_LAVA, l)));
      return { ...r, fl, codes: permanentFlowCodes(r.view, r.ref, fl, FLUID_LAVA) };
    };

    test('the flow out of a small pool is small, and out of a spring endless', () => {
      const { at, codes } = corridors();
      expect(codes).toEqual(new Map([[at(0, 41, 9), 0], [at(1, 41, 9), 3], [at(2, 41, 9), 5], [at(3, 41, 9), 7]]));
    });

    test('a flow is endless by its value, not by reach: what a small pool holds fuller than the spring\'s flow would is small', () => {
      // One corridor in rock at y 41, x 1 … 3, a tagged source at its west end and a spring at its east one: levels 2, 4, 2.
      const h = inRock();
      fill(h, CHEESE, NO_FLUID, 1, 3, 41, 41, 0, 0);
      h.cells.set(key(0, 41, 0), { cave: CHEESE, fluid: LAVA_SOURCE });
      h.cells.set(key(4, 41, 0), { cave: 0, fluid: LAVA_SOURCE });
      const { view, ref, at } = lavaOf(h);
      const { fl } = settledBytes(view, referenceSettle(view, ALL));
      expect([1, 2, 3].map((x) => fl[at(x, 41, 0)])).toEqual([2, 4, 2].map((l) => packFluid(FLUID_LAVA, l)));
      const codes = permanentFlowCodes(view, ref, fl, FLUID_LAVA);
      // The spring's flow reaches x 1 too, at level 6.
      expect([1, 2, 3].map((x) => codes.get(at(x, 41, 0)))).toEqual([7, 5, 3]);
      const counts = permanenceRegionCounts(view, ALL, ref, fl, (x) => (x >= 2 ? 1 : 0), new Map(), { searches: 0, searchVisitsMax: 0 }, codes);
      expect(counts).toMatchObject({ lava: [5, 0], lavaMissing: 0, examples: [] });
    });

    test('a flow of lava that nothing generated feeds is endless at its own level with what it feeds, beside a contact too (SP7f §7.2); a small pool\'s flow stays small', () => {
      // Three 1-wide corridors in rock at y 41. z 0: the flow of a tagged source at x 0. z 9: levels 4 and 6 with no source,
      // as D leaves them where the next column's window lacks the feeder. z 5: two level 4 side by side, the first a
      // contact, so neither feeds the other.
      const h = inRock();
      h.cells.set(key(0, 41, 0), { cave: CHEESE, fluid: LAVA_SOURCE });
      for (const z of [0, 5, 9]) fill(h, CHEESE, NO_FLUID, 1, 2, 41, 41, z, z);
      const { view, ref, at } = lavaOf(h);
      const { fl } = settledBytes(view, referenceSettle(view, ALL));
      fl[at(1, 41, 9)] = packFluid(FLUID_LAVA, 4);
      fl[at(2, 41, 9)] = packFluid(FLUID_LAVA, 6);
      fl[at(1, 41, 5)] = packFluid(FLUID_LAVA, 4, false, true);
      fl[at(2, 41, 5)] = packFluid(FLUID_LAVA, 4);
      const codes = permanentFlowCodes(view, ref, fl, FLUID_LAVA);
      const sorted = (m: Iterable<readonly [number, number]>) => [...m].sort((a, b) => a[0] - b[0]);
      expect(sorted(codes)).toEqual(sorted([[at(1, 41, 9), 5], [at(2, 41, 9), 7], [at(1, 41, 5), 5], [at(2, 41, 5), 5]]));
      const counts = permanenceRegionCounts(view, ALL, ref, fl, (_x, _y, z) => (z === 0 ? 0 : 1), new Map(), { searches: 0, searchVisitsMax: 0 }, codes);
      expect(counts).toMatchObject({ lava: [7, 0], lavaMissing: 0, examples: [] });
    });

    test('permanenceRegionCounts: every lava voxel once, a wrong class a mismatch, no class missing; the water\'s counts and the searches are the water\'s alone', () => {
      const { view, ref, at, fl, codes } = corridors();
      const stats = { searches: 0, searchVisitsMax: 0 };
      const count = (runtime: (x: number, y: number, z: number) => number): PermanenceRegionCounts => {
        stats.searches = 0;
        return permanenceRegionCounts(view, ALL, ref, fl, (x, y, z) => { stats.searches++; return runtime(x, y, z); }, new Map(), stats, codes);
      };
      const right = count((_x, _y, z) => (z === 9 ? 1 : 0));
      expect(right).toMatchObject({ lava: [8, 0], lavaMissing: 0, examples: [], searches: 0, sea: [0, 0], tagged: [0, 0], flowFinite: [0, 0], components: 0 });
      // The small source read endless, a flow of the spring small, another with no class.
      const wrong = count((x, _y, z) => (z === 0 ? (x === 0 ? 1 : 0) : x === 1 ? 0 : x === 2 ? -1 : 1));
      expect(wrong).toMatchObject({ lava: [8, 2], lavaMissing: 1 });
      expect(wrong.examples).toEqual([[0, 41, 0, 'lava', 1, 0], [1, 41, 9, 'lavaFlow', 0, 1], [2, 41, 9, 'lavaFlow', -1, 1]]);
      // A flow the endless sources feed more than D's byte says is theirs too (D's window lacks the source); one they feed less is not.
      const flow = at(1, 41, 9);
      const withCode = (by: number): PermanenceRegionCounts => permanenceRegionCounts(
        view, ALL, ref, fl, (_x, _y, z) => (z === 9 ? 1 : 0), new Map(), stats, new Map(codes).set(flow, codes.get(flow)! + by),
      );
      expect(withCode(-1)).toMatchObject({ lava: [8, 0], lavaMissing: 0, examples: [] });
      expect(withCode(1).examples).toEqual([[1, 41, 9, 'lavaFlow', 1, 0]]);
      const zero = right;
      // permanenceParts, on two made-up regions
      expect(permanenceParts([{ ...zero, lava: [10, 0], lavaMissing: 0 }, { ...zero, lava: [5, 2], lavaMissing: 1 }]).permanenceLava).toBe(3);
      expect(permanenceParts([{ ...zero, lava: [0, 0], lavaMissing: 0 }]).permanenceLava).toBeNaN();
    });
  });

  test('borderRatio: a spring at each of a chunk\'s 256 positions, 60 of them on its border, reads 1', () => {
    const springs: number[][] = [];
    for (let lz = 0; lz < 16; lz++) for (let lx = 0; lx < 16; lx++) springs.push([lx, 50, lz, 0]);
    const r = a5Of({ block: (_x, y) => (y <= 100 ? STONE : AIR), cells: new Map() }, springs);
    expect(r.counts.springs).toBe(256);
    expect(r.counts.borderSprings).toBe(60);
    expect(a5Parts([r.counts]).borderRatio).toBeCloseTo(1, 12);
  });

  test('abyssWater counts the proto (aquifer) water of nibble-3 air, waterIntoAbyss the water the settle brings into it (rulings R23); abyssWaterFace the water beside dry abyss air', () => {
    const ABYSS_AIR = CHEESE | (CAVE_BIOME.abyss << 4);
    const h: Hand = { block: (_x, y) => (y <= 70 ? STONE : AIR), cells: new Map() };
    // A proto water voxel in abyss air (boxed in by rock), and a water source in plain cave air beside an abyss voxel
    // (11, 20, 0) with dry abyss air above it (11, 21, 0): the settle spreads the source into (11, 20, 0).
    h.cells.set(key(5, 20, 0), { cave: ABYSS_AIR, fluid: WATER_SOURCE });
    h.cells.set(key(10, 20, 0), { cave: CHEESE, fluid: WATER_SOURCE });
    h.cells.set(key(11, 20, 0), { cave: ABYSS_AIR, fluid: NO_FLUID });
    h.cells.set(key(11, 21, 0), { cave: ABYSS_AIR, fluid: NO_FLUID });
    const r = a5Of(h, []);
    expect(r.settled.get(referenceSettleKey(r.view, 11, 20, 0))).toBe(packFluid(FLUID_WATER, 1));
    expect(r.counts).toMatchObject({ abyssWater: 1, waterIntoAbyss: 1, abyssWaterFace: 1, abyssAir: 1 });
    const p = a5Parts([r.counts]);
    expect(p.abyssWater).toBe(1);
    expect(p.waterIntoAbyss).toBe(1);
    // No spring: the spring parts have no population.
    expect(p.borderRatio).toBeNaN();
    expect(p.springsTruncated).toBeNaN();
  });

  test('Clark-Evans of a square lattice of visible falls ≈ 2.0 (SP6b Spec correction 18\'s check); waterfalls per km² of steep land', () => {
    // 16 visible 12-block falls whose outlets lie on a lattice of step 16 over the view's 64 × 64 blocks.
    const h: Hand = { block: (_x, y) => (y <= 100 ? STONE : AIR), cells: new Map() };
    const springs: number[][] = [];
    for (const z of [-24, -8, 8, 24]) {
      for (const x of [-28, -12, 4, 20]) {
        h.cells.set(key(x, 80, z), { cave: 0, fluid: WATER_SOURCE });
        fill(h, 0, NO_FLUID, x + 1, x + 1, 68, 100, z, z);
        springs.push([x, 80, z, 1]);
      }
    }
    const r = a5Of(h, springs, { steep: new Uint8Array(64 * 64).fill(1) });
    expect(r.counts.visibleFalls).toBe(16);
    expect(r.counts.fallHeights).toEqual([[12, 16]]);
    expect(Math.abs(r.counts.clarkEvans - 2)).toBeLessThanOrEqual(0.1);
    const p = a5Parts([r.counts, r.counts]);
    expect(Math.abs(p.clarkEvans - 2)).toBeLessThanOrEqual(0.1);
    expect(pooledClarkEvans([r.counts])).toBeCloseTo(r.counts.clarkEvans, 12);
    // Every position is steep land (ground tops at 67 or 100, ≥ 63): 16 falls over 64 × 64 blocks.
    expect(r.counts.steepKm2).toBeCloseTo(4096 / 1e6, 12);
    expect(p.waterfalls).toBeCloseTo(16 / (4096 / 1e6), 6);
  });
});

describe('B5: lake water with air horizontally adjacent on T, and its settled spill (SP7a §13.2)', () => {
  /** The lake's positions: x −12 … −3, z −6 … 5, its water level Lw 70. */
  const LAKE = { x0: -12, x1: -3, z0: -6, z1: 5, floor: 64, lw: 70 } as const;
  /** The rim's rock outside the lake: up to y 73, above Lw. */
  const RIM_TOP = 73;
  /** The lake mask over the view's positions ((z − z0)·64 + (x − x0)): 1 on the lake's positions. */
  const lakeMask = (): Uint8Array => {
    const m = new Uint8Array(64 * 64);
    for (let z = LAKE.z0; z <= LAKE.z1; z++) for (let x = LAKE.x0; x <= LAKE.x1; x++) m[(z - X0) * 64 + (x - X0)] = 1;
    return m;
  };
  const inLake = (x: number, z: number): boolean => x >= LAKE.x0 && x <= LAKE.x1 && z >= LAKE.z0 && z <= LAKE.z1;

  /**
   * The lake: stone to y 64 under its positions (to y 69 on `shelf`'s, so its water there is 1 deep), its sky-open water
   * above that up to y 70 (Lw), stone to y 73 elsewhere; `ground(x, z)` lowers the rock of a position outside the lake
   * (a breach). Beside it, a tagged cave in the rim's rock at y 40 (x 5 … 10, z 0) holds one aquifer source at x 5,
   * which the settle spreads over the cave: water outside the mask that no lake source feeds.
   */
  function lake(ground: (x: number, z: number) => number = () => RIM_TOP, shelf: (x: number) => boolean = () => false): Hand {
    const floor = (x: number): number => (shelf(x) ? LAKE.lw - 1 : LAKE.floor);
    const h: Hand = { block: (x, y, z) => (y <= (inLake(x, z) ? floor(x) : ground(x, z)) ? STONE : AIR), cells: new Map() };
    for (let x = LAKE.x0; x <= LAKE.x1; x++) fill(h, 0, WATER_SOURCE, x, x, floor(x) + 1, LAKE.lw, LAKE.z0, LAKE.z1);
    fill(h, CHEESE, NO_FLUID, 5, 10, 40, 40, 0, 0);
    h.cells.set(key(5, 40, 0), { cave: CHEESE, fluid: WATER_SOURCE });
    return h;
  }

  /** B5's two counts on the view of `h`, the spill after the global settle reference over the whole view. */
  function b5Of(h: Hand): { airAdjacent: number; spill: number; settled: Map<number, number>; view: RegionView } {
    const view = viewOf(h);
    const settled = referenceSettle(view, ALL);
    return { airAdjacent: lakeAirAdjacentCount(view, lakeMask()), spill: lakeSpillCount(view, settled, lakeMask()), settled, view };
  }

  test('a lake whose rim lies above Lw reads 0, and spills nothing (the cave\'s spread outside the mask is not the lake\'s)', () => {
    const r = b5Of(lake());
    expect(r.airAdjacent).toBe(0);
    expect(r.spill).toBe(0);
    // The settle did spread the cave's source over its 5 other voxels: non-source water outside the mask.
    for (let x = 6; x <= 10; x++) expect(fluidLevel(r.settled.get(referenceSettleKey(r.view, x, 40, 0))!)).toBe(x - 5);
  });

  test('a breach (positions outside the mask whose rock stops below Lw, beside lake water, O87) reads its breach voxels; over rock the settle spills into it (rulings R21)', () => {
    // A notch two positions wide (z 0, 1) from the lake's +x side to x 1, its rock to y 69, ending at the rim (x 2).
    const r = b5Of(lake((x, z) => (x >= -2 && x <= 1 && (z === 0 || z === 1) ? 69 : RIM_TOP)));
    // The two lake voxels at Lw beside the notch: (−3, 70, 0) and (−3, 70, 1).
    expect(r.airAdjacent).toBe(2);
    // §4.1's rules (rulings R21, Task 27k): the nearest-drop search skips the lake's own sources, and the notch over rock
    // holds no drop, so the shore source spreads to every open side, the notch included; one proto source beside each
    // notch voxel makes no new source. The notch fills with levels 1 … 4 at Lw: the breach is a spill after settle, not a
    // wall (before R21 the lake's voxels over water were drops at distance 1 and the notch stayed dry). This test and the
    // two below pin the rule on a lake.
    for (let x = -2; x <= 1; x++) for (const z of [0, 1]) expect(fluidLevel(r.settled.get(referenceSettleKey(r.view, x, 70, z))!)).toBe(x + 3);
    expect(r.spill).toBe(8);
  });

  test('lakeSpill counts the non-source water outside the mask the lake\'s sources feed, down a fall and along the floor below', () => {
    // The lake's water 1 deep on a shelf 4 positions wide along its +x shore (x −6 … −3); the notch's rock to y 69 at
    // x −2, −1 and to y 66 at x 0, 1 (a pit 3 away): the shore spills toward the pit, its nearest drop (the search never
    // enters the lake's own sources, rulings R21).
    const r = b5Of(lake((x, z) => (z === 0 || z === 1 ? (x === -2 || x === -1 ? 69 : x === 0 || x === 1 ? 66 : RIM_TOP) : RIM_TOP), (x) => x >= -6));
    expect(r.airAdjacent).toBe(2);
    // Per row: y 70 at x −2 … 0 (levels 1 … 3), the fall at x 0 (y 69 … 67), the landed fall's spread to x 1 at y 67
    // (level 1): 7 voxels, 14 in all, none a source.
    for (const z of [0, 1]) {
      for (let x = -2; x <= 0; x++) expect(fluidLevel(r.settled.get(referenceSettleKey(r.view, x, 70, z))!)).toBe(x + 3);
      for (let y = 67; y <= 69; y++) expect(r.settled.has(referenceSettleKey(r.view, 0, y, z))).toBe(true);
      expect(fluidLevel(r.settled.get(referenceSettleKey(r.view, 1, 67, z))!)).toBe(1);
    }
    expect(r.spill).toBe(14);
  });

  test('a lake that falls straight into a pit beside its shore spills the fall and spreads over the pit\'s floor (rulings R21)', () => {
    // The notch's rock to y 66 from the shore (x −2 … 1): the shore's voxels at Lw spill into the pit, its drop at
    // distance 1, and the landed fall at y 67, whose search skips the lake's sources beside it and finds no drop, spreads
    // to every open side: x −1 … 1 at levels 1 … 3 (before R21 it found the lake's voxels over water at distance 1 and
    // spread no further).
    const r = b5Of(lake((x, z) => (x >= -2 && x <= 1 && (z === 0 || z === 1) ? 66 : RIM_TOP)));
    expect(r.airAdjacent).toBe(2);
    for (const z of [0, 1]) {
      expect(fluidLevel(r.settled.get(referenceSettleKey(r.view, -2, 70, z))!)).toBe(1);
      for (let y = 67; y <= 69; y++) expect(r.settled.has(referenceSettleKey(r.view, -2, y, z))).toBe(true);
      for (let x = -1; x <= 1; x++) expect(fluidLevel(r.settled.get(referenceSettleKey(r.view, x, 67, z))!)).toBe(x + 2);
    }
    expect(r.spill).toBe(14);
  });

  test('the lake mask must cover the view\'s positions', () => {
    const view = viewOf(lake());
    expect(() => lakeAirAdjacentCount(view, new Uint8Array(16))).toThrow(RangeError);
    expect(() => lakeSpillCount(view, new Map(), new Uint8Array(16))).toThrow(RangeError);
  });
});

describe('the filled hollows\' ponds (SP7f spec §5 D5, §6.6)', () => {
  /** Rock to y 70 with `sheets` of untagged source water at y 63 (x0, x1, z0, z1 inclusive), open to the sky. */
  function sheets(...boxes: ReadonlyArray<readonly [number, number, number, number]>): Hand {
    const h: Hand = { block: (x, y) => (y <= 70 ? STONE : AIR), cells: new Map() };
    for (const [x0, x1, z0, z1] of boxes) {
      fill(h, 0, WATER_SOURCE, x0, x1, 63, 63, z0, z1);
      fill(h, 0, NO_FLUID, x0, x1, 64, 70, z0, z1);
    }
    return h;
  }
  const ponds = (h: Hand, mask = new Uint8Array(64 * 64).fill(1), interior: WaterBox = ALL) => {
    const view = viewOf(h);
    return pondCounts(loadWaterRegion(view, referenceSettle(view, ALL), interior), mask);
  };

  test('a 5 × 4 sheet is one pond of 20; two sheets touching at a corner are two ponds', () => {
    expect(ponds(sheets([0, 4, 0, 3]))).toEqual({ pondCells: 20, largestPond: 20, clipped: 0, hollows: 20, hollowsDry: 0 });
    expect(ponds(sheets([0, 4, 0, 3], [5, 7, 4, 5]))).toEqual({ pondCells: 26, largestPond: 20, clipped: 0, hollows: 26, hollowsDry: 0 });
  });

  test('water that joins a position with a 2D level is no pond; one at the region\'s edge is clipped; the dry hollows of the interior', () => {
    const at = (x: number, z: number): number => (z - X0) * 64 + (x - X0);
    const mask = new Uint8Array(64 * 64).fill(1);
    mask[at(4, 3)] = 0;
    expect(ponds(sheets([0, 4, 0, 3], [10, 11, 0, 0]), mask)).toEqual({ pondCells: 2, largestPond: 2, clipped: 0, hollows: 21, hollowsDry: 0 });
    expect(ponds(sheets([X1 - 3, X1 - 1, 0, 0]))).toMatchObject({ pondCells: 3, largestPond: 3, clipped: 1 });
    const dry = sheets([0, 4, 0, 3]);
    fill(dry, 0, NO_FLUID, 10, 12, 60, 70, 0, 0);
    expect(ponds(dry)).toEqual({ pondCells: 20, largestPond: 20, clipped: 0, hollows: 23, hollowsDry: 3 });
    expect(ponds(dry, undefined, { ...ALL, x1: 11 })).toMatchObject({ pondCells: 20, hollows: 21, hollowsDry: 1 });
    expect(() => ponds(dry, new Uint8Array(16))).toThrow(RangeError);
  });

  test('noLevelMaskOf reads the nearest corner\'s 2D level: 1 exactly where it gives no water', () => {
    // 2 × 2 chunks of seed '42' on a shore, the grid starting off a chunk's corner.
    const [x0, z0, w, d] = [16 * 2 + 3, 16 * 22 + 5, 24, 20];
    const params = resolveProfile('default');
    const mask = noLevelMaskOf(emptyCaveGrid(x0, z0, w, d), '42', params);
    const ctx = createGenContext(seedFromInput('42'), params);
    const s = newColumnSample();
    const want = new Uint8Array(w * d);
    for (let z = z0; z < z0 + d; z++) {
      for (let x = x0; x < x0 + w; x++) {
        buildColumnSample(ctx, x >> 4, z >> 4, s);
        want[(z - z0) * w + (x - x0)] = readLevel(s, 'surfaceWaterLevel', x, z) === -Infinity ? 1 : 0;
      }
    }
    expect(mask).toEqual(want);
    const land = want.reduce((n, v) => n + v, 0);
    expect([land > 0, land < w * d]).toEqual([true, true]);
  });
});

describe("R5's surface top faces (SP7a spec §6.5, D27; rulings P34)", () => {
  /**
   * A hand-built 3 × 3 of Published columns around (0, 0), light 0xF0, on a stone floor (y ≤ 3), at y 4 …:
   * - a 4 × 4 pool of sources two deep (x, z 2 … 5, y 4 … 5) in the air: 16 surface voxels at y 5, whose tops are the
   *   inner 2 × 2 (every corner drop 1, flat: one merged quad) and the ring of 12 (sloped: the four corners one quad
   *   each, each side's middle two one merged quad, SP7b spec §9.3, D12); the 16 at y 4 have water above;
   * - water level 6 under stone at (8, 4, 8): a surface voxel whose top, lowered (alone in the air: flat, drop 8), the
   *   stone does not hide (rulings R27 item 3);
   * - a source under stone at (8, 4, 12): drawn full (ceiling-full, SP7b spec §9.2, D11), whose top the stone hides (no
   *   face; before SP7b's Task 22 it was the lowered top above, rulings P32);
   * - falling water under stone at (13, 4, 4): a surface voxel drawn full, whose top the stone hides (no face);
   * - a source under a lava source at (11, 4, 11): no water above, so a surface voxel, its top drawn (flat, drop 3).
   */
  function scene(): VoxelStore {
    const at = new Map<string, number>();
    for (let y = 4; y <= 5; y++) for (let z = 2; z <= 5; z++) for (let x = 2; x <= 5; x++) at.set(key(x, y, z), WATER_SOURCE);
    at.set(key(8, 4, 8), packFluid(FLUID_WATER, 6));
    at.set(key(8, 4, 12), WATER_SOURCE);
    at.set(key(11, 4, 11), WATER_SOURCE);
    at.set(key(11, 5, 11), LAVA_SOURCE);
    at.set(key(13, 4, 4), packFluid(FLUID_WATER, 0, true));
    const s = createStore({ shared: false, maxBlockBytes: 32 * MiB, maxByteBytes: 32 * MiB });
    for (let cz = -1; cz <= 1; cz++) {
      for (let cx = -1; cx <= 1; cx++) {
        const w = s.claimColumn(cx, cz, 0);
        for (let sy = 0; sy < SECTIONS; sy++) {
          const blocks = new Uint16Array(4096);
          const fluid = new Uint8Array(4096);
          for (let i = 0; i < 4096; i++) {
            const [x, y, z] = [16 * cx + (i & 15), -64 + 16 * sy + (i >> 8), 16 * cz + ((i >> 4) & 15)];
            blocks[i] = y <= 3 || (x === 8 && y === 5 && (z === 8 || z === 12)) || (x === 13 && y === 5 && z === 4) ? STONE : AIR;
            fluid[i] = at.get(key(x, y, z)) ?? NO_FLUID;
          }
          w.setFinal(sy, blocks, new Uint8Array(4096).fill(0xF0), fluid);
        }
        w.commit(3);
      }
    }
    return s;
  }

  test('counts only the top faces of surface voxels (no water above, not hidden) and the up quads over them, sloped apart', () => {
    const s = scene();
    const view = regionView(s, -1, -1, 3, 3);
    const p = meshColumnPayload(s.neighborhood(0, 0), createMeshScratch(), { ao: true, smoothLight: true });
    expect(surfaceTopWaterCounts(view, 0, 0, p)).toEqual({ quads: 1 + 8 + 1 + 1, sloped: 8, faces: 16 + 1 + 1 });
    // The mesh's own water faces: the counted tops are exactly its up faces, and its sides and down faces are more quads.
    const m = meshFaceCounts(p);
    expect(new Set([...m.water].filter((k) => k % 6 === FACE_UP)).size).toBe(18);
    expect(m.quadsWater).toBeGreaterThan(11);
    // R5's population split (SP7b spec §13.2; Spec correction 3): the level-6 top is the one under an occluder; the
    // source under stone is not counted (ceiling-full); the top under lava is open (lava is not PASS opaque).
    expect(surfaceTopSplit(view, 0, 0, p)).toEqual({
      openFaces: 16 + 1, openQuads: 1 + 8 + 1, openSloped: 8, occFaces: 1, occQuads: 1, occSources: 0, occFlowing: 1,
    });
  });

  test("the payload must be the column's own", () => {
    const s = scene();
    const p = meshColumnPayload(s.neighborhood(0, 0), createMeshScratch(), { ao: true, smoothLight: true });
    expect(() => surfaceTopWaterCounts(regionView(s, -1, -1, 3, 3), 1, 0, p)).toThrow(RangeError);
  });
});
