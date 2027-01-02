/**
 * U2, parameter liveness (SP2b spec §7, master §6.4): every leaf of the climate, shape, biome2d and terrain stages,
 * moved by its per-kind ±15 % perturbation, must change its home stage's output hash on one of the class columns or on
 * a witness (seed 42, default profile). SP2b's 16 class columns are chosen by the lattice conditions under which the
 * leaves act; lake-gate leaves (lakes.p, minC, offsetMin, offsetMax) get one threshold column each. SP3c's surface
 * class columns (SP3c spec §3.5: cliffY, cliffSteep, snowline, patch, badlands) are found by a third pass, after SP2b's two:
 * a corner prefilter on the ColumnSample, then an acceptance check on the generated column (every leaf the slot
 * serves changes the reference evaluator's state of a voxel near a sky-open top). A `terrain` leaf (SP3b spec §3.3:
 * the `density.*` group; SP3c: the `surface.*` group) is tried on the land, coast and surface class columns only (its
 * intended class first), with no witness search: its output is a whole generated column. Follows the core
 * determinism rules (DET_FILES in test/arch/rules/banned.ts).
 * SP3e (its spec §5.6): a `bool` leaf's perturbation is its negation; the shape digest hashes islandMask; the `islands.*`
 * leaves and `density.noises.islands` (NI), dead on the default base (the mask is off, no default tree reads NI), are
 * decided on a floating_islands base at an island class column found by its own stream (NI through the T column's
 * region hash), so the 21 class columns and their stream stay.
 * SP6a (its spec §4): the `caves.*` leaves are decided first on the `cave` class columns, land columns of seed 42 on
 * the default base found by their own stream (`samplePoints('sp6a.liveness.caves', …)`), so the 21 class columns and
 * their stream stay; they join the columns a `terrain` leaf is tried on. The class has two scan slots: `caverns`, where
 * entrances and cheese carve pre-cave rock and pillars keep rock a family carves, and every `caves.*` leaf but the
 * tunnels' changes the T column; `tunnels`, where spaghetti 3D, spaghetti 2D and the noodle carve pre-cave rock and
 * every leaf of theirs (`caves.spaghetti3d.*`, `caves.spaghetti2d.*`, `caves.noodles.*` and their noises) changes it
 * (one column holding every family and accepting every leaf is rarer than 1 in 4096 draws). The spaghetti scale leaves
 * (`caves.spaghetti3d.scales.*`, `caves.spaghetti2d.scales.*`) act only where their rarity band meets carved rock, so
 * they are left out of both slots' acceptance and, dead on the class columns, decided on a bounded witness search (SP6a
 * spec §1.5's witness mechanism, ruling P5). So are the depth-band leaves (`caves.<family>.minY`, `.maxY`; Task 8,
 * rulings P3, P4, R5): dead on the class columns, each is decided on its bounded band witness (`bandWitness`) on the
 * default base, and the maxY 320 of cheese, spaghetti 3D and the entrances, whose air the default base never holds above
 * U2's step 272, on an amplified base (the default params with the amplified profile's overlay). The island cap's
 * `caves.limits.capTop` (Task 9; its default 344 lies above the world, so it is dead on the default base) is decided on
 * a floating_islands base (capTop 180, U2's one effective step 207) at its own witness (`capTopWitness`), not on the
 * island class column, which the island noise picks. The wet roof's `caves.limits.waterDepth` (Task 9) acts under water
 * only: it is left out of the slots' acceptance and was meant for the coast class column (`LEAF_CLASS`); since SP7a D24
 * (Task 15, ruling P13) it is the lake roof's depth, acting under lakes only, meant for the basin class column and,
 * dead on the class columns, decided on a bounded lake witness (`lakeRoofWitness`). The carver leaves
 * (`caves.worms.*` with `caves.worms.shape.*`, `caves.undergroundWorms.*`, `caves.ravines.*`; Task 27, ruling P18) act
 * only where a carver's path passes, so they are left out of the slots' acceptance too: each is tried on the class
 * columns (the cave columns among them), then, dead there, decided on a bounded carver witness search
 * (`carverWitness`): the source chunks of the kinds that read the leaf, in a square spiral from (0, 0), whose path a
 * step of the leaf changes (or makes pass or fail its roll), each giving the column of its middle ellipsoid (a column
 * its path box meets); up to 64 such columns hashed, the first whose T column a step changes.
 * SP6b (its spec §12.7, Task 17; Spec correction 5): the cave-biome leaves (`caves.biomes.*`) act only where a cave
 * biome's border meets cave air, so they are left out of the slots' acceptance too: each is tried on the class columns,
 * then, dead there, decided on a bounded biome witness search (`biomeWitness`): stream columns whose tagged air holds a
 * cave biome the leaf reads (its own box's biome; any of lush, dripstone and abyss for the border leaves and noises),
 * the first whose T column a step changes. The rock floor's leaves (`caves.noises.floor`, `caves.floor.*`; SP6b §12.7,
 * Task 19) act only where cave air reaches the bottom of a column (y ≤ floorY + 8 + span), so they are left out of the
 * slots' acceptance (no land column of the first 4096 draws accepts them with the caverns' leaves) and decided on the
 * class columns, the cave columns first: the default base's cave class columns, at their bottom. Rule 4's two noises
 * (`surface.noises.cavePatch`, `strataOffset`; SP6b §3.4, §12.7, Task 22) act only at the floors and ceilings of cave
 * biome runs and in the abyss's rock: meant for the cave class (`LEAF_CLASS`), each is tried on the class columns, then,
 * dead there, decided on a bounded biome witness search (`caveRuleWitness`): stream columns whose tagged air holds a
 * cave biome rule 4 reads the noise in, the first whose T column a step changes.
 * SP7a (its spec §1.9, §13.7, Task 13; the plan's Spec correction 5): the aquifer's 15 leaves (`aquifer.*`, each noise
 * one leaf) act only in cave air: meant for the cave class (`intendedClass`), each is tried on the class columns, then,
 * dead there, decided on a bounded aquifer witness search (`aquiferWitness`): stream columns whose T column's tagged air
 * holds what the leaf acts on (`aquiferWants`: tagged air at or below y 63, under land or sea, for the status leaves,
 * the thresholds, `surfaceBand`, `barrierBand`, `enabled` and the spread and barrier noises; at or below the highest
 * `lavaMaxLevel` of the base and the steps for the lava leaves; below the highest `lavaLevel` for the lava floor; and,
 * for `abyssMargin`, a position in the margin's lateral band between the base's m and its steps' (on the picker's
 * pass) and a tagged voxel there whose barrier a step moves), the first whose T column a step changes.
 * SP7a (its spec §3.5, §13.7, Task 19): the water springs' 2 leaves (`springs.water.*`) act only where a try is accepted
 * (or would be under a step): each is tried on the class columns, then, dead there, decided on a bounded mountain
 * witness search (`springWitness`): stream columns whose ColumnSample lattice reaches y `SPRING_LAND_Y` and holds a
 * relief of at least `SPRING_RELIEF`, examined by their springs step (`terrainSpringsDebug`), the first whose springs
 * step accepts a water spring at the base's params and whose T column a step changes.
 * SP7a (its spec §3.3, §13.7, Task 20): the island springs' leaf (`springs.island.tries`; their least fall is the
 * constant `ISLAND_SPRING_MIN_FALL`, Task 20's Spec correction) acts only with `islands.enabled`, so, dead on the
 * default base's class columns, it is decided on the floating_islands base (the
 * default params with its profile's overlay, as `caves.limits.capTop`) at a bounded island witness
 * (`islandSpringWitness`): stream columns whose lattice holds an islandMask above 0, examined by their springs step on
 * that base, the first whose springs step accepts an island spring and whose T column a step changes.
 * SP7a (its spec §3.4, §13.7, Task 21): the lava springs' 2 leaves (`springs.lava.*`) act only where a lava try is
 * accepted in the abyss's walls, so, dead on the class columns, they are decided on a bounded abyss witness
 * (`lavaSpringWitness`, the biome witness's pattern): stream columns whose cave-biome pass gives the abyss on its grid,
 * examined by their springs step, the first whose springs step accepts a lava spring and whose T column a step changes.
 * SP8b1 (its spec §4.9, §9, Task 22b): the 11 leaves of the ores and the lava lakes (`ores.*`, `lavaLakes.amount`) are
 * decided so: the ore rows that lie under any land on the class columns, then on a bounded feature witness
 * (`featureWitness`); `lavaLakes.amount`, ruby's two and the mountain iron on that witness alone, among the chunks that
 * a look at the draw, the biome or the offset lattice leaves.
 */
import { CAVE_BIOME, SEA_LEVEL, SPAGHETTI_BANDS } from '../core/constants';
import { fnv1a32, hash4, hashF64, hex64 } from '../core/hash';
import type { NoiseDef } from '../core/noise/types';
import { canonicalJSON, q15 } from '../core/params/canonical';
import { applyPatch, BOX_AXES, getPath, patchAt, type BoxTable, type LeafInfo } from '../core/params/kit';
import { LAVA_LAKE_CHANCE } from '../core/params/featureTables';
import { PROFILES, resolveProfile } from '../core/params/profiles';
import { SCHEMA, type LakeParams, type Params } from '../core/params/schema';
import { Xoshiro128 } from '../core/rng';
import { seedFromInput } from '../core/seed';
import type { NestedSpline } from '../core/spline/types';
import { caveBiomeOfPass, cavePickerOf, fillCaveColumnPass, newCaveColumnPass, type CaveColumnPass, type CavePickerInputs } from '../gen/biomes/cavePicker';
import { carverParamsOf, carverPath, type CarverKind, type CarverPath } from '../gen/caves/carvers';
import { createGenContext, noiseFor, type GenContext } from '../gen/context';
import { newClimate, sampleClimate } from '../gen/column/climate';
import { newPointRecord, samplePoint, waterLevel } from '../gen/column/columnPoint';
import { buildColumnSample, latticeIndex, newColumnSample, readBiome, type ColumnSample } from '../gen/column/columnStage';
import { cellEligible, lakeCell, lakeSpace, nearestCell, newLake, sampleLakes, type CellProbe, type LakeCell } from '../gen/column/lakes';
import { newRiver, sampleRivers } from '../gen/column/rivers';
import { newShape, sampleShape } from '../gen/column/shape';
import { createDensityContext, type DensityContext } from '../gen/density/context';
import { aquiferOf, barrierAt, inAbyssMargin } from '../gen/fluids/aquifer';
import { lavaLakeCentres, lavaLakeDraw } from '../gen/fluids/lavaLakes';
import { newSpringList } from '../gen/fluids/springs';
import { terrainSpringsDebug } from '../gen/pipeline/terrainStage';
import { biomeId, type SurfaceBiome } from '../gen/biomes/registry';
import { createSurfaceContext, surfaceContextOf, type SurfaceContext } from '../gen/surface/context';
import { surfaceProbeColumn } from '../gen/surface/probe';
import { newSurfaceScan, scanColumn, type SurfaceScan } from '../gen/surface/scan';
import { createStore } from '../world/store/store';
import { samplePoints } from './noiseStats';
import { fillColumnT, regionHash } from './region';
import { U2_LEAF_COST } from './u2Costs';

const SEA = SEA_LEVEL;
const U2_COST = U2_LEAF_COST;
const BANDS = SPAGHETTI_BANDS;
const FNV32 = fnv1a32;
const Rng = Xoshiro128;
const H4 = hash4;
const HASH_F64 = hashF64;
const HEX64 = hex64;
const CANON = canonicalJSON;
const Q15 = q15;
const APPLY = applyPatch;
const AXES = BOX_AXES;
const GET = getPath;
const PATCH_AT = patchAt;
const RESOLVE = resolveProfile;
const PROFILES_ = PROFILES;
const SCHEMA_ = SCHEMA;
const SEED = seedFromInput;
const CREATE = createGenContext;
const NOISE = noiseFor;
const CLIMATE = sampleClimate;
const NEW_CLIMATE = newClimate;
const POINT = samplePoint;
const NEW_POINT = newPointRecord;
const WATER = waterLevel;
const BUILD = buildColumnSample;
const NEW_SAMPLE = newColumnSample;
const READ_BIOME = readBiome;
const ELIGIBLE = cellEligible;
const CELL = lakeCell;
const LAKE_SPACE = lakeSpace;
const NEAREST = nearestCell;
const NEW_LAKE = newLake;
const LAKES = sampleLakes;
const NEW_RIVER = newRiver;
const RIVERS = sampleRivers;
const NEW_SHAPE = newShape;
const SHAPE = sampleShape;
const POINTS = samplePoints;
const CREATE_STORE = createStore;
const FILL_T = fillColumnT;
const REGION_HASH = regionHash;
const LATTICE = latticeIndex;
const BIOME_ID = biomeId;
const SURFACE_CONTEXT = surfaceContextOf;
const CREATE_SURFACE = createSurfaceContext;
const PROBE_COLUMN = surfaceProbeColumn;
const NEW_SCAN = newSurfaceScan;
const SCAN_COLUMN = scanColumn;
const CREATE_DENSITY = createDensityContext;
const CARVER_PARAMS_OF = carverParamsOf;
const CARVER_PATH = carverPath;
const CB = CAVE_BIOME;
const PICKER_OF = cavePickerOf;
const FILL_PASS = fillCaveColumnPass;
const BIOME_OF_PASS = caveBiomeOfPass;
const NEW_PASS = newCaveColumnPass;
const AQUIFER_OF = aquiferOf;
const IN_MARGIN = inAbyssMargin;
const BARRIER_AT = barrierAt;
const SPRINGS_OF = terrainSpringsDebug;
const NEW_SPRING_LIST = newSpringList;
const LAKE_CHANCES = LAVA_LAKE_CHANCE;
const LAKE_DRAW = lavaLakeDraw;
const LAKE_CENTRES = lavaLakeCentres;

/** SP3c's surface class slots (SP3c spec §3.5), in the order a third-pass column is offered to them. */
export const SURFACE_CLASSES = ['cliffY', 'cliffSteep', 'snowline', 'patch', 'badlands'] as const;
export type SurfaceClass = (typeof SURFACE_CLASSES)[number];

export type LivenessClass =
  | 'land' | 'coast' | 'channel' | 'gorge' | 'basin' | 'rim'
  | 'threshold:lakes.p' | 'threshold:lakes.minC' | 'threshold:lakes.offsetMin' | 'threshold:lakes.offsetMax'
  | SurfaceClass
  /** SP3e spec §5.6: the floating_islands base's column, where the islands leaves are decided. */
  | 'island'
  /** SP6a spec §4: the default base's column where every cave family acts, where the `caves.*` leaves are decided first. */
  | 'cave';

export interface LivenessColumn { readonly cx: number; readonly cz: number; readonly cls: LivenessClass }

/** The stages whose leaves U2 covers: the column scope, and the T stage (SP3b spec §3.3). */
export type OutputStage = 'climate' | 'shape' | 'biome2d' | 'terrain';

/**
 * One leaf's verdict. `via` names the deciding column (a class column or a witness); `cls` is that column's
 * class, null for a witness, and for a dead leaf the class meant to exercise it.
 */
export interface LivenessResult { readonly path: string; readonly live: boolean; readonly via: string | null; readonly cls: string | null }

const STREAM = 'sp2b.liveness';
const STREAM_N = 200000;
const WITNESS_CELLS = 16384;
const WITNESS_COLUMNS = 2048;
/** The ±15 % of master §6.4. */
const STEP = 0.15;
const TO_UNIT = 1 / 4294967296;
/** "No water within 64 blocks": a 16-block grid from 64 blocks before the column to 64 blocks after it. */
const LAND_REACH = 64;
const LAND_GRID = 16;
/** Largest distance from the column centre (x0 + 8) to a lattice point, per axis. */
const LATTICE_REACH = 12;
/** Coast columns: a lattice point with |offset0 − 63| ≤ 8. */
const COAST_BAND = 8;
const OUTPUT_STAGES: readonly string[] = ['climate', 'shape', 'biome2d', 'terrain'];
/**
 * The class columns a `terrain` leaf is tried on (SP3b spec §3.3, SP3c spec §3.5), and the islands base's island column
 * for `density.noises.islands` (SP3e spec §5.6; the default base has no island column).
 */
const TERRAIN_CLASSES: readonly LivenessClass[] = ['land', 'coast', ...SURFACE_CLASSES, 'island', 'cave'];
/** One column's store: ≤ 24 dense block sections (1 MiB holds 128) and ≤ 26 byte slots (1 MiB holds 256). */
const STORE_BYTES = 1 << 20;
const CLASS_ORDER: readonly LivenessClass[] = [
  'land', 'coast', 'channel', 'gorge', 'basin', 'rim',
  'threshold:lakes.p', 'threshold:lakes.minC', 'threshold:lakes.offsetMin', 'threshold:lakes.offsetMax',
  ...SURFACE_CLASSES,
];
const GATE_KEYS = ['p', 'minC', 'offsetMin', 'offsetMax'] as const;
type GateKey = (typeof GATE_KEYS)[number];

/** Leaves whose effect needs a particular class; every other leaf is meant for its group's class below. */
const LEAF_CLASS: ReadonlyMap<string, LivenessClass> = new Map<string, LivenessClass>([
  ['lakes.p', 'threshold:lakes.p'], ['lakes.minC', 'threshold:lakes.minC'],
  ['lakes.offsetMin', 'threshold:lakes.offsetMin'], ['lakes.offsetMax', 'threshold:lakes.offsetMax'],
  ['lakes.rimWidth', 'rim'], ['lakes.rimRise', 'rim'], ['lakes.rimSigma', 'rim'],
  ['rivers.gorgeDepth', 'gorge'], ['rivers.altFadeLo', 'gorge'], ['rivers.altFadeHi', 'gorge'],
  ['rivers.coastFadeLo', 'coast'], ['rivers.coastFadeHi', 'coast'],
  // SP6a spec §1.4 (Task 9): the wet roof acts under water, so its depth was meant for the coast class column; since SP7a
  // D24 (Task 15, ruling P13) it is the lake roof, acting under lakes only: meant for the basin class column (a lake),
  // tried for this leaf despite `TERRAIN_CLASSES`.
  ['caves.limits.waterDepth', 'basin'],
  ['surface.cliffMinY', 'cliffY'], ['surface.cliffSteep', 'cliffSteep'],
  ['surface.snowline', 'snowline'], ['surface.lapse', 'snowline'], ['surface.lapseBase', 'snowline'],
  ['surface.noises.patch', 'patch'], ['surface.patchThreshold', 'patch'],
  ['surface.noises.bandOffset', 'badlands'],
  // SP6b spec §3.4 (Task 22): rule 4's noises act in cave biome caves (`caveRuleWitness` when the class columns hold none).
  ['surface.noises.cavePatch', 'cave'], ['surface.noises.strataOffset', 'cave'],
]);

/** SP3e spec §5.6: the island class column's stream, its chunk range [−2048, 2048)², its draw limit and its core mask. */
const ISLAND_STREAM = 'U2.islands';
const ISLAND_RANGE = 2048;
const ISLAND_DRAWS = 4096;
const ISLAND_CORE = 0.75;

/** The leaves decided on the islands base (SP3e spec §5.6): the `islands` group and NI, `density.noises.islands`. */
export const isIslandLeaf = (path: string): boolean => path.startsWith('islands.') || path === 'density.noises.islands';

/** SP6a spec §4: the cave class column's stream and its draw limit; the leaves decided first on it (the `caves` group). */
const CAVE_STREAM = 'sp6a.liveness.caves';
const CAVE_DRAWS = 4096;
const isCaveLeaf = (path: string): boolean => path.startsWith('caves.');
/** The cave family taps of the default tree that carve (SP6a §1.1); the pillars tap keeps rock. */
const CARVING_TAPS = ['entrances', 'cheese', 'spag3d', 'spag2d', 'noodle'] as const;
const PILLAR_SCALE = 0.0625;

/**
 * SP6a ruling P5: the spaghetti scale leaves `caves.<family>.scales.s<k>`, decided on a bounded witness search when the
 * class columns leave them dead: up to `SCALE_CHECKS` columns of `samplePoints('sp6a.liveness.scales', SCALE_DRAWS)` where
 * band k of the family's rarity noise meets rock the family carves (`scaleBandCarves`), the first whose T column output a
 * step of the leaf changes.
 */
const SCALE_LEAF = /^caves\.(spaghetti3d|spaghetti2d)\.scales\.s(\d+)$/;
const SCALE_STREAM = 'sp6a.liveness.scales';
const SCALE_DRAWS = 4096;
const SCALE_CHECKS = 64;
const isScaleLeaf = (path: string): boolean => SCALE_LEAF.test(path);

/**
 * SP6a spec §1.4, §4 (Task 8; rulings P3, P4, R5): the depth-band leaves `caves.<family>.minY` / `.maxY` act only where
 * the family holds air within a band span of the band's end, so they are left out of both slots' acceptance and,
 * dead on the class columns, decided on a bounded band witness search (`bandWitness`): stream columns where the family
 * holds air in the step's window (pre-cave rock it carves at the base), the first whose T column a step of the leaf
 * changes. The maxY leaves search `samplePoints('sp6a.liveness.mountain', …)`, the minY leaves
 * `samplePoints('sp6a.liveness.floor', …)`, both on the default base; the maxY leaves of cheese, spaghetti 3D and the
 * entrances (default 320, U2's one step 272) then on an amplified base (ruling P3: the default base has no air above
 * y 272; the amplified tree reaches y 314, as SP3e's islands leaves are decided on a floating_islands base).
 */
const BAND_LEAF = /^caves\.(cheese|spaghetti3d|spaghetti2d|noodles|entrances)\.(minY|maxY)$/;
type BandFamily = 'cheese' | 'spaghetti3d' | 'spaghetti2d' | 'noodles' | 'entrances';
/** Each band family's tap (SP6a §1.1). */
const BAND_TAP: Readonly<Record<BandFamily, string>> = { cheese: 'cheese', spaghetti3d: 'spag3d', spaghetti2d: 'spag2d', noodles: 'noodle', entrances: 'entrances' };
const BAND_STREAM = { minY: 'sp6a.liveness.floor', maxY: 'sp6a.liveness.mountain' } as const;
/** Stream draws, columns examined (the density built and the window scanned), T columns hashed: the scan's bounds. */
const BAND_DRAWS = 32768;
const BAND_EXAMINED = 2048;
const BAND_CHECKS = 64;
/** A corner's cap acts on the voxels of the 8-block cells that touch it: the window reaches 7 blocks past the steps. */
const BAND_MARGIN = 7;
/** The y range the T stage fills above the bedrock. */
const FILL_LO = -63;
const FILL_HI = 319;
/** The maxY leaves decided on an amplified base when the default base has no witness (ruling P3). */
const AMPLIFIED_BAND: ReadonlySet<string> = new Set(['caves.cheese.maxY', 'caves.spaghetti3d.maxY', 'caves.entrances.maxY']);
const isBandLeaf = (path: string): boolean => BAND_LEAF.test(path);

/**
 * SP6a spec §1.4, §4 (Task 9): the island cap's `caves.limits.capTop`, left out of the slots' acceptance and decided on a
 * floating_islands base (the default params with its profile's overlay, capTop 180) at a bounded witness
 * (`capTopWitness`): up to `CAP_DRAWS` draws of `samplePoints('sp6a.liveness.capTop', …)`, a column examined when one of
 * its 25 quart corners has `offset` ≥ `CAP_OFFSET` (ground that may reach the cap's band), up to `CAP_EXAMINED` examined
 * and `CAP_CHECKS` T columns hashed; the witness is the first examined column whose pre-cave top is ≥ `CAP_TOP_MIN`
 * (the `precave` tap > 0 somewhere at y ≥ 200) and that holds noise-cave air (`precave` > 0, the root ≤ 0) in y
 * `CAP_AIR_LO` … `CAP_AIR_HI` at a step of the leaf (207: 180's lower step clamps back to 180, `numberSteps`) but not at
 * the base's capTop, and whose T column the step changes.
 */
const CAP_TOP_PATH = 'caves.limits.capTop';
/** SP6a spec §1.4 (Task 9): the wet roof's depth, left out of the slots' acceptance (it acts under lakes only, SP7a D24). */
const WATER_DEPTH_PATH = 'caves.limits.waterDepth';
/**
 * SP7a D24 (Task 15, ruling P13): the lake roof's depth acts under lakes only, and no class column (the basin ones
 * included) holds a lake whose roof a step moves, so it is decided on a bounded lake witness (`lakeRoofWitness`): the
 * enabled lake cells of a square spiral from (0, 0), up to `LAKE_ROOF_CELLS`, each giving the chunk column holding its
 * centre (inside the lake mask: `wetMask` 1 there); up to `LAKE_ROOF_CHECKS` such columns hashed, the first whose T
 * column a step changes.
 */
const LAKE_ROOF_CELLS = 16384;
const LAKE_ROOF_CHECKS = 64;
const CAP_STREAM = 'sp6a.liveness.capTop';
const CAP_DRAWS = 32768;
const CAP_EXAMINED = 2048;
const CAP_CHECKS = 64;
const CAP_OFFSET = 150;
const CAP_TOP_MIN = 200;
const CAP_AIR_LO = 176;
const CAP_AIR_HI = 200;

/**
 * SP6a spec §2, §4 (Task 27, ruling P18): the carver leaves, left out of the slots' acceptance and, dead on the class
 * columns, decided on a bounded carver witness search (`carverWitness`): up to `CARVER_SOURCES` source chunks of a
 * square spiral from (0, 0), per chunk the kinds that read the leaf (`carverKindsOf`), a source whose path differs
 * between the base and a step of the leaf (in its roll, its ellipsoids or its f²) giving the column of the middle
 * ellipsoid of the first such path (the base's, else the step's); `caves.undergroundWorms.maxY`, which no path reads
 * (it is the carve's shrink σ_u, §2.4), takes instead a passing source whose path reaches within 16 blocks below the
 * lowest of its value and steps, giving the column of the path's highest ellipsoid. Up to `CARVER_CHECKS` distinct
 * columns hashed, the first whose T column a step changes.
 */
const CARVER_LEAF = /^caves\.(worms|undergroundWorms|ravines)\./;
/** The carver leaf the carve's shrink reads and no path does (σ_u: the underground worms narrow over 16 blocks below it). */
const UNDER_MAX_Y = 'caves.undergroundWorms.maxY';
const UNDER_SPAN = 16;
const CARVER_SOURCES = 16384;
const CARVER_CHECKS = 64;
const isCarverLeaf = (path: string): boolean => CARVER_LEAF.test(path);
/** The worm leaves that only worms read (underground worms have their own); the other worm leaves are both kinds'. */
const WORM_ONLY: ReadonlySet<string> = new Set(['caves.worms.chance', 'caves.worms.startYMin', 'caves.worms.startYMax']);

/**
 * SP6b spec §12.7 (Task 17; Spec correction 5): the cave-biome leaves, left out of the slots' acceptance and, dead on the
 * class columns, decided on a bounded biome witness search (`biomeWitness`): up to `BIOME_DRAWS` draws of
 * `samplePoints('sp6b.liveness.caveBiomes', …)`; a column passes the prefilter when a step's picker changes the pick at
 * one of its voxels on a grid (every `BIOME_GRID` blocks across, every `BIOME_GRID` up from y −63 to its highest Y0 + 4);
 * up to `BIOME_EXAMINED` such columns examined (T generated: its tagged voxels and their stored biomes) and
 * `BIOME_CHECKS` T columns hashed; the witness is the first examined column whose tagged air holds a biome the leaf reads
 * (`biomesOf`), where a step changes the pick at a tagged voxel, and whose T column the step changes. For a leaf of one box
 * (its `hMin`, `cMin`, `eMax` or depths) a column that the box cannot hold across fails the prefilter without its grid
 * (`changedBoxes`, SP8b1 spec §8): the draws, the columns examined and the witness are the same.
 */
const BIOME_LEAF = /^caves\.biomes\./;
const BIOME_STREAM = 'sp6b.liveness.caveBiomes';
const BIOME_DRAWS = 32768;
const BIOME_EXAMINED = 256;
const BIOME_CHECKS = 64;
const BIOME_GRID = 2;
/** Above Y0 + J every depth is below 0 and every box's depthMin is ≥ 0 (§6.1): the grid stops 4 blocks past the highest Y0. */
const BIOME_REACH = 4;
const isBiomeLeaf = (path: string): boolean => BIOME_LEAF.test(path);
/** SP6b spec §5.2, §12.7 (Task 19): the rock floor's leaves, left out of the slots' acceptance, decided on the class columns. */
const isFloorLeaf = (path: string): boolean => path === 'caves.noises.floor' || path.startsWith('caves.floor.');

/**
 * SP7a spec §1.9, §13.7 (Task 13): the aquifer's leaves, decided on the class columns, else on their bounded aquifer
 * witness (`aquiferWitness`): up to `AQUIFER_DRAWS` draws of `samplePoints('sp7a.liveness.aquifer', …)`, up to
 * `AQUIFER_EXAMINED` columns examined (T generated) and `AQUIFER_CHECKS` hashed; the witness is the first examined column
 * whose tagged air holds what the leaf acts on (`aquiferWants`) and whose T column a step changes.
 */
const AQUIFER_STREAM = 'sp7a.liveness.aquifer';
const AQUIFER_DRAWS = 32768;
const AQUIFER_EXAMINED = 256;
const AQUIFER_CHECKS = 64;
const isAquiferLeaf = (path: string): boolean => path.startsWith('aquifer.');
/** The aquifer leaves read by deep partial cells only (§1.4): lava where the level is at most `lavaMaxLevel`. */
const AQUIFER_LAVA: ReadonlySet<string> = new Set(['aquifer.lavaMaxLevel', 'aquifer.lavaThreshold', 'aquifer.noises.lava']);

/**
 * SP7a spec §3.5, §13.7 (Task 19): the springs' leaves, decided on the class columns, else on their bounded mountain
 * witness (`springWitness`): up to `SPRING_DRAWS` draws of `samplePoints('sp7a.liveness.springs', …)`; a draw's column is
 * examined (its springs step run on the base, `terrainSpringsDebug`) when its ColumnSample's 7 × 7 offset lattice reaches
 * y `SPRING_LAND_Y` and its relief (highest less lowest offset) is at least `SPRING_RELIEF` blocks; up to
 * `SPRING_EXAMINED` columns examined and `SPRING_CHECKS` hashed; the witness is the first examined column whose springs
 * step accepts a water spring at the base's params and whose T column a step changes.
 */
const SPRING_STREAM = 'sp7a.liveness.springs';
const SPRING_DRAWS = 65536;
/**
 * 1,024 until Task 31r: with Task 28d's rejection at `springs.water.tries` 18 (rulings R25) water springs are rarer per
 * examined column, and the tries witness is the 2,871st examined; 6,144 is the bound rulings R22 named for such a search.
 */
const SPRING_EXAMINED = 6144;
const SPRING_CHECKS = 64;
const SPRING_RELIEF = 8;
/** Above sea level: the land a water spring's outlet stands on (the 64 the dropped `springs.water.minY` gave, Task 19). */
const SPRING_LAND_Y = SEA + 1;
const isSpringLeaf = (path: string): boolean => path.startsWith('springs.');
/**
 * SP7a spec §3.3, §13.7 (Task 20): the island springs' leaf acts only with `islands.enabled` (dead on the default
 * base), so it is decided on the floating_islands base of the base (`floatingOf`) at a bounded island witness
 * (`islandSpringWitness`): up to `ISLAND_SPRING_DRAWS` draws of `samplePoints('sp7a.liveness.islandSprings', …)`; a
 * draw's column is examined (its springs step run on the floating_islands base) when its ColumnSample's 7 × 7
 * islandMask lattice holds a value above 0; up to `ISLAND_SPRING_EXAMINED` columns examined and `ISLAND_SPRING_CHECKS`
 * hashed; the witness is the first examined column whose springs step accepts an island spring at that base's params
 * and whose T column a step changes.
 */
const ISLAND_SPRING_STREAM = 'sp7a.liveness.islandSprings';
const ISLAND_SPRING_DRAWS = 65536;
/**
 * 2,048 until SP7f's Task 9: `springRun` refuses about half the island springs, and the witness is the 3,220th examined
 * (11 hashed); `SPRING_EXAMINED`'s bound.
 */
const ISLAND_SPRING_EXAMINED = 6144;
const ISLAND_SPRING_CHECKS = 64;
const isIslandSpringLeaf = (path: string): boolean => path.startsWith('springs.island.');
/**
 * SP7a spec §3.4, §13.7 (Task 21): the lava springs' leaves, decided on the class columns, else on their bounded abyss
 * witness (`lavaSpringWitness`): up to `LAVA_SPRING_DRAWS` draws of `samplePoints('sp7a.liveness.lavaSprings', …)`; a
 * draw's column is examined (its springs step run on the base) when its cave-biome pass gives the abyss on its grid
 * (`gridHolds`, as the rule-4 noises' witness); up to `LAVA_SPRING_EXAMINED` columns examined and `LAVA_SPRING_CHECKS`
 * hashed; the witness is the first examined column whose springs step accepts a lava spring at the base's params and
 * whose T column a step changes.
 */
const LAVA_SPRING_STREAM = 'sp7a.liveness.lavaSprings';
const LAVA_SPRING_DRAWS = 32768;
const LAVA_SPRING_EXAMINED = 1024;
const LAVA_SPRING_CHECKS = 64;
const isLavaSpringLeaf = (path: string): boolean => path.startsWith('springs.lava.');
/** A `SpringList` kind byte: water springs 0, island springs 1, lava springs 2. */
const WATER_KIND = 0;
const ISLAND_KIND = 1;
const LAVA_KIND = 2;
/**
 * SP8b1 spec §4.9, §9 (Task 22b): the bounded witness of the leaves of the ores and the lava lakes (`featureWitness`).
 * It takes up to `FEATURE_DRAWS` draws of `samplePoints('sp8b1.liveness.features', …)` and examines every column, or for
 * `lavaLakes.amount` those whose draw a chance could reach. It hashes up to `FEATURE_CHECKS` of those where `featureSite`,
 * without running T, finds a place for the leaf. The witness is the first whose T column a step changes.
 */
const FEATURE_STREAM = 'sp8b1.liveness.features';
const FEATURE_DRAWS = 4096;
const FEATURE_CHECKS = 24;
const isFeatureLeaf = (path: string): boolean => path.startsWith('ores.') || path.startsWith('lavaLakes.');
const LAKES_AMOUNT_PATH = 'lavaLakes.amount';
const UPPER_IRON_PATH = 'ores.tries.iron_upper';
/** Ruby's leaves: its hot tries place under the hot biomes only, so both look for the badlands. */
const RUBY_PATHS: ReadonlySet<string> = new Set(['ores.tries.ruby', 'ores.tries.ruby_hot']);
/** The feature leaves with a place of their own to look for, not tried on the class columns. */
const isSitedLeaf = (path: string): boolean => path === LAKES_AMOUNT_PATH || path === UPPER_IRON_PATH || RUBY_PATHS.has(path);
/** Ground that reaches well into the mountain iron's band, y 64 to 288. */
const UPPER_IRON_Y = 110;

/** The cave class column's scan slots (SP6a spec §4): the caverns' families, then the tunnels'. */
export type CaveSlot = 'caverns' | 'tunnels';
export const CAVE_SLOTS: readonly CaveSlot[] = ['caverns', 'tunnels'];
/** The tunnels' leaves: spaghetti 3D, spaghetti 2D, the noodles and their noises (`spag*`, `noodle*`). */
const TUNNEL_LEAF = /^caves\.(?:spaghetti3d\.|spaghetti2d\.|noodles\.|noises\.(?:spag|noodle))/;

/** The class whose columns are meant to exercise a leaf (named when the leaf is dead). */
export function intendedClass(path: string): LivenessClass {
  const c = LEAF_CLASS.get(path);
  if (c !== undefined) return c;
  if (isIslandLeaf(path)) return 'island';
  if (isCaveLeaf(path) || isAquiferLeaf(path) || isLavaSpringLeaf(path)) return 'cave';
  if (path.startsWith('lakes.')) return 'basin';
  if (path.startsWith('rivers.')) return 'channel';
  return 'land';
}

const clampTo = (v: number, lo: number, hi: number): number => Math.min(hi, Math.max(lo, v));

function leafInfo(path: string): LeafInfo {
  const info = SCHEMA_.leaves.find((l) => l.path === path);
  if (info === undefined) throw new Error(`no schema leaf ${path}`);
  return info;
}

// ---------------------------------------------------------------- perturbations

function numberSteps(v: number, min: number, max: number, int: boolean): number[] {
  if (!Number.isFinite(min) || !Number.isFinite(max)) throw new Error('U2 needs a finite range for number leaves');
  const size = (s: number): number => (int ? Math.max(1, Math.round(s)) : s);
  const out: number[] = [];
  for (const dir of [-1, 1]) {
    let x = v + dir * size(STEP * Math.abs(v));
    if (v === 0 || x < min || x > max) x = v + dir * size(STEP * (max - min));
    out.push(clampTo(Q15(x), min, max));
  }
  return out;
}

function shiftKnots(s: NestedSpline, dy: number, lo: number, hi: number): NestedSpline {
  return {
    coord: s.coord,
    points: s.points.map((p) => ({ x: p.x, y: typeof p.y === 'number' ? clampTo(Q15(p.y + dy), lo, hi) : shiftKnots(p.y, dy, lo, hi), d: p.d })),
  };
}

/** dir −1 shrinks every interval by 15 % of its width towards its centre, +1 grows it (clamped to [−1, 1]). */
function scaleBoxes(t: BoxTable, dir: number): BoxTable {
  const out: Record<string, unknown> = {};
  for (const name of Object.keys(t)) {
    const row = t[name]!;
    const r: Record<string, unknown> = { wSign: row.wSign, priority: row.priority };
    for (const a of AXES) {
      const [lo, hi] = row[a];
      const d = (dir * STEP * (hi - lo)) / 2;
      r[a] = [clampTo(Q15(lo - d), -1, 1), clampTo(Q15(hi + d), -1, 1)];
    }
    out[name] = r;
  }
  return out as BoxTable;
}

/**
 * U2's one variant of each `json` leaf (SP3d spec §7, D15): the node at JSON path `at` inside the leaf value must have
 * the fields of `is`; the variant sets its field `key` to `value`. `density.defs`: the `terrain` tap muted to 0 (its
 * toggle's value under `add`; at `root.a.a.a.x.a`, inside the `precave` tap, SP6a §1.1); `surface.rules`: the deepslate gradient's `falseAtAndAbove` 8 → 12 (rule id
 * `root.rules[3].if` since SP6b's rule 4 at `root.rules[2]`), which keeps the tree's fast path. Both are decided on the
 * land column (`intendedClass`).
 */
interface JsonVariant {
  readonly at: readonly (string | number)[];
  readonly is: Readonly<Record<string, string | number>>;
  readonly key: string;
  readonly value: number;
}
const JSON_VARIANTS: ReadonlyMap<string, JsonVariant> = new Map<string, JsonVariant>([
  ['density.defs', { at: ['root', 'a', 'a', 'a', 'x', 'a'], is: { op: 'tap', name: 'terrain' }, key: 'mute', value: 0 }],
  ['surface.rules', { at: ['rules', 3, 'if'], is: { kind: 'verticalGradient', falseAtAndAbove: 8 }, key: 'falseAtAndAbove', value: 12 }],
]);

/** A copy of `v` (plain objects and arrays copied along `at`, the rest shared) with `key` of the node at `at` set. */
function withJsonField(path: string, v: unknown, at: readonly (string | number)[], key: string, value: number): unknown {
  if (typeof v !== 'object' || v === null) throw new Error(`U2: no node at ${path} ${JSON.stringify(at)}`);
  if (at.length === 0) return { ...(v as Record<string, unknown>), [key]: value };
  const [k, ...rest] = at;
  if (Array.isArray(v)) {
    if (typeof k !== 'number' || k >= v.length) throw new Error(`U2: no node at ${path} ${JSON.stringify(at)}`);
    return v.map((x, i) => (i === k ? withJsonField(path, x, rest, key, value) : x));
  }
  const o = v as Record<string, unknown>;
  if (typeof k !== 'string' || !Object.hasOwn(o, k)) throw new Error(`U2: no node at ${path} ${JSON.stringify(at)}`);
  return { ...o, [k]: withJsonField(path, o[k], rest, key, value) };
}

function jsonVariants(path: string, value: unknown): unknown[] {
  const spec = JSON_VARIANTS.get(path);
  if (spec === undefined) throw new Error(`U2 has no perturbation for ${path} (kind json)`);
  let node: unknown = value;
  for (const k of spec.at) node = typeof node === 'object' && node !== null && Object.hasOwn(node, k) ? (node as Record<string | number, unknown>)[k] : undefined;
  const fits = typeof node === 'object' && node !== null
    && Object.entries(spec.is).every(([f, x]) => Object.hasOwn(node as object, f) && (node as Record<string, unknown>)[f] === x);
  if (!fits) throw new Error(`U2: ${path} has no ${JSON.stringify(spec.is)} node at ${JSON.stringify(spec.at)}`);
  return [withJsonField(path, value, spec.at, spec.key, spec.value)];
}

/**
 * The perturbed values of a leaf (spec §7), each valid for the leaf; values equal to `value` or to each other
 * are dropped. number/int: v ± 15 % of |v|, or ± 15 % of the range span when v is 0 or the step leaves the
 * range (at least 1 for int), clamped; noise: wavelength × 0.85 and × 1.15 within its range; spline: every
 * numeric knot moved by ±15 % of the y span, clamped; boxTable: every interval shrunk and grown by 15 % of its width;
 * json: the leaf's one pinned variant (`JSON_VARIANTS`, SP3d spec §7); bool: its negation (SP3e spec §5.6).
 */
export function perturbations(leaf: LeafInfo, value: unknown): unknown[] {
  const l = leaf.leaf;
  const lo = l.min ?? -Infinity;
  const hi = l.max ?? Infinity;
  let values: unknown[];
  switch (l.kind) {
    case 'number':
    case 'int':
      values = numberSteps(value as number, lo, hi, l.kind === 'int');
      break;
    case 'noise': {
      const d = value as NoiseDef;
      values = [1 - STEP, 1 + STEP].map((f) => ({ ...d, wavelength: clampTo(Q15(d.wavelength * f), lo, hi) }));
      break;
    }
    case 'spline':
      values = [-1, 1].map((dir) => shiftKnots(value as NestedSpline, dir * STEP * (hi - lo), lo, hi));
      break;
    case 'boxTable':
      values = [-1, 1].map((dir) => scaleBoxes(value as BoxTable, dir));
      break;
    case 'json':
      values = jsonVariants(leaf.path, value);
      break;
    case 'bool':
      values = [!(value as boolean)];
      break;
    default:
      throw new Error(`U2 has no perturbation for ${leaf.path} (kind ${l.kind})`);
  }
  const seen = new Set<string>([CANON(value)]);
  return values.filter((v) => {
    const k = CANON(v);
    if (seen.has(k)) return false;
    seen.add(k);
    return true;
  });
}

function withLeaf(params: Params, path: string, value: unknown): Params {
  const r = APPLY(SCHEMA_, params, PATCH_AT(path, value));
  if (!r.ok) throw new Error(`U2 perturbation of ${path} is invalid: ${r.issues.map((i) => `${i.path} ${i.code}`).join(', ')}`);
  return r.value;
}

function variantContexts(base: GenContext, info: LeafInfo): GenContext[] {
  return perturbations(info, GET(base.params, info.path)).map((v) => CREATE(base.seed, withLeaf(base.params, info.path, v)));
}

// ---------------------------------------------------------------- stage output hashes

const SAMPLE: ColumnSample = NEW_SAMPLE();

function digest(parts: readonly (Float64Array | Uint8Array)[]): string {
  let n = 0;
  for (const p of parts) n += p.length;
  const out = new Float64Array(n);
  let o = 0;
  for (const p of parts) for (let k = 0; k < p.length; k++) out[o++] = p[k]!;
  return HEX64(HASH_F64(out));
}

function hashSample(ctx: GenContext, stage: OutputStage, s: ColumnSample): string {
  const f = s.f;
  if (stage === 'climate') return digest([f.C, f.E, f.W, f.T, f.H, f.R, f.PV]);
  if (stage === 'shape') {
    return digest([f.offset0, f.sigma0, f.jag0, f.offset, f.sigma, f.jag, f.riverDist, f.riverStrength, s.flags,
      f.lakeMask, f.lakeLevel, f.lakeFloor, f.surfaceWaterLevel, f.surfaceEst, f.islandMask]);
  }
  const blocks = new Uint8Array(256);
  for (let bz = 0; bz < 16; bz++) for (let bx = 0; bx < 16; bx++) blocks[16 * bz + bx] = READ_BIOME(s, ctx, 16 * s.cx + bx, 16 * s.cz + bz);
  return digest([s.biome, blocks]);
}

const NEVER = (): boolean => false;

/** SP3b spec §3.3: `regionHash` of the 1 × 1 window after `fillColumnT` on a fresh `ArrayBuffer` store. */
function terrainHash(ctx: GenContext, cx: number, cz: number): string {
  const store = CREATE_STORE({ shared: false, maxBlockBytes: STORE_BYTES, maxByteBytes: STORE_BYTES });
  if (!FILL_T(store, ctx, cx, cz, NEVER)) throw new Error(`U2: column (${cx}, ${cz}) was not generated`);
  return HEX64(REGION_HASH(store, cx, cz, 1, 1));
}

/**
 * Hex digest of a stage's own outputs on column (cx, cz) (spec §7): climate C, E, W, T, H, R, PV at the 49
 * lattice points; shape offset0 … surfaceEst, islandMask (SP3e spec §5.6) and the river flags; biome2d the lattice biome ids plus the
 * zoomed biome of each of the column's 256 blocks (where biomes.zoomJitter acts); terrain the region hash of the
 * generated column (blocks, fluid, aux A and aux B; SP3b spec §3.3).
 */
export function stageOutputHash(ctx: GenContext, stage: OutputStage, cx: number, cz: number): string {
  if (stage === 'terrain') return terrainHash(ctx, cx, cz);
  return hashSample(ctx, stage, BUILD(ctx, cx, cz, SAMPLE));
}

// ---------------------------------------------------------------- lake cells

const cellRoll = (ctx: GenContext, i: number, j: number): number => H4(ctx.lakeSeed, 2, i, j) * TO_UNIT;
const PC = NEW_CLIMATE();
const PS = NEW_SHAPE();
const PR = NEW_RIVER();
const PCO = new Float64Array(6);

/** The eligibility probe of a lake cell, computed as lakeCell computes it (a unit test pins the equality). */
export function cellProbe(ctx: GenContext, cell: LakeCell): CellProbe {
  const c = CLIMATE(ctx, cell.cx, cell.cz, PC);
  const s = SHAPE(ctx, c, PCO, PS);
  const r = RIVERS(ctx, c, s, PR);
  const rp = ctx.params.rivers;
  return { C: c.C, offset0: s.offset0, riverDist: r.riverDist, valleyWidth: rp.valleyBase + rp.valleyPerE * (1 + c.E), wet: r.wet, roll: cellRoll(ctx, cell.i, cell.j) };
}

interface Gate {
  readonly cls: LivenessClass;
  readonly path: string;
  readonly values: readonly number[];
  readonly variants: readonly LakeParams[];
}

function gatesOf(params: Params): Gate[] {
  return GATE_KEYS.map((key: GateKey) => {
    const path = `lakes.${key}`;
    const values = perturbations(leafInfo(path), params.lakes[key]) as number[];
    return { cls: `threshold:${path}` as LivenessClass, path, values, variants: values.map((v) => ({ ...params.lakes, [key]: v })) };
  });
}

/** 1: eligible now and not under one of the gate's variants (the band a variant closes); 2: the reverse; 0: neither. */
function bandOf(g: Gate, probe: CellProbe, base: LakeParams): number {
  const now = ELIGIBLE(probe, base);
  for (const v of g.variants) if (ELIGIBLE(probe, v) !== now) return now ? 1 : 2;
  return 0;
}

/**
 * Visits every lake cell whose lake can reach a lattice point of column (cx, cz): a lake reaches lake-space
 * distance radius·(1 + rimWidth + roughness) at most, the lake warp moves a point by warpAmp·clamp per axis,
 * and a cell's jittered centre stays inside its cell. Stops at the first visit that returns true.
 */
function someReachableCell(ctx: GenContext, cx: number, cz: number, visit: (i: number, j: number) => boolean): boolean {
  const p = ctx.params.lakes;
  const clamp = Math.max(NOISE(ctx, 'lakes.warpNoise.x').clamp, NOISE(ctx, 'lakes.warpNoise.z').clamp);
  const reach = p.radius * (1 + p.rimWidth + p.roughness) + (p.warpAmp * clamp + LATTICE_REACH) * Math.SQRT2;
  const xc = 16 * cx + 8;
  const zc = 16 * cz + 8;
  const i1 = Math.floor((xc + reach) / p.cell);
  const j1 = Math.floor((zc + reach) / p.cell);
  for (let j = Math.floor((zc - reach) / p.cell); j <= j1; j++) {
    for (let i = Math.floor((xc - reach) / p.cell); i <= i1; i++) {
      const dx = Math.max(i * p.cell - xc, 0, xc - (i + 1) * p.cell);
      const dz = Math.max(j * p.cell - zc, 0, zc - (j + 1) * p.cell);
      if (dx * dx + dz * dz <= reach * reach && visit(i, j)) return true;
    }
  }
  return false;
}

// ---------------------------------------------------------------- class columns

interface Lattice {
  readonly x: Float64Array;
  readonly z: Float64Array;
  readonly offset0: Float64Array;
  readonly riverDist: Float64Array;
  /** Channel half-width w/2 at the point. */
  readonly half: Float64Array;
  readonly strength: Float64Array;
  /** Offset after rivers, before the lake step. */
  readonly pre: Float64Array;
  readonly mask: Float64Array;
  /** 1 where the surface holds water (sea, river or lake). */
  readonly water: Uint8Array;
}

const newLattice = (): Lattice => ({
  x: new Float64Array(49), z: new Float64Array(49), offset0: new Float64Array(49), riverDist: new Float64Array(49), half: new Float64Array(49),
  strength: new Float64Array(49), pre: new Float64Array(49), mask: new Float64Array(49), water: new Uint8Array(49),
});

const LC = NEW_CLIMATE();
const LS = NEW_SHAPE();
const LR = NEW_RIVER();
const LL = NEW_LAKE();
const LCO = new Float64Array(6);
const REC = NEW_POINT();

/** The 7 × 7 lattice of ColumnSample (same functions, same order), with the channel width and the pre-lake offset. */
function evalLattice(ctx: GenContext, cx: number, cz: number, out: Lattice): Lattice {
  let k = 0;
  for (let j = -1; j <= 5; j++) {
    for (let i = -1; i <= 5; i++, k++) {
      const x = 16 * cx + 4 * i;
      const z = 16 * cz + 4 * j;
      const c = CLIMATE(ctx, x, z, LC);
      const s = SHAPE(ctx, c, LCO, LS);
      const r = RIVERS(ctx, c, s, LR);
      const l = LAKES(ctx, x, z, r.offset, r.sigma, r.jag, LL);
      out.x[k] = x;
      out.z[k] = z;
      out.offset0[k] = s.offset0;
      out.riverDist[k] = r.riverDist;
      out.half[k] = r.width / 2;
      out.strength[k] = r.riverStrength;
      out.pre[k] = r.offset;
      out.mask[k] = l.lakeMask;
      out.water[k] = WATER(l.offset, r.wet, l.lakeMask, l.lakeLevel) > -Infinity ? 1 : 0;
    }
  }
  return out;
}

function f1Cell(ctx: GenContext, L: Lattice, k: number): LakeCell {
  const [xl, zl] = LAKE_SPACE(ctx, L.x[k]!, L.z[k]!);
  return NEAREST(ctx, xl, zl).cell;
}

const hasCoast = (L: Lattice): boolean => L.offset0.some((o) => Math.abs(o - SEA) <= COAST_BAND);

function hasChannel(ctx: GenContext, L: Lattice): boolean {
  const lo = ctx.params.rivers.altFadeLo;
  for (let k = 0; k < 49; k++) {
    const o = L.offset0[k]!;
    if (L.riverDist[k]! < L.half[k]! && L.strength[k]! > 0 && o >= SEA && o < lo) return true;
  }
  return false;
}

/** A land lattice point in the band where ±15 % of wetMargin flips the wet flag. */
function hasWetBand(ctx: GenContext, L: Lattice): boolean {
  const m = ctx.params.rivers.wetMargin;
  for (let k = 0; k < 49; k++) {
    const d = L.riverDist[k]!;
    const h = L.half[k]!;
    if (L.offset0[k]! >= SEA && d >= h + (1 - STEP) * m && d < h + (1 + STEP) * m) return true;
  }
  return false;
}

function hasGorge(ctx: GenContext, L: Lattice): boolean {
  const p = ctx.params.rivers;
  for (let k = 0; k < 49; k++) {
    const o = L.offset0[k]!;
    if (L.riverDist[k]! < L.half[k]! && o > p.altFadeLo && o < p.altFadeHi) return true;
  }
  return false;
}

const hasBasin = (L: Lattice): boolean => L.mask.some((m) => m === 1);

/** A rim point on the downhill side, where rimRise acts: pre-lake offset below Lw + 0.85·rimRise + 3·rimSigma. */
function hasRim(ctx: GenContext, L: Lattice): boolean {
  const p = ctx.params.lakes;
  for (let k = 0; k < 49; k++) {
    const m = L.mask[k]!;
    if (m > 0 && m < 1 && L.pre[k]! < f1Cell(ctx, L, k).Lw + (1 - STEP) * p.rimRise + 3 * p.rimSigma) return true;
  }
  return false;
}

/** Band 1: a lake point whose F1 cell a variant disables. Band 2: a point that a variant's newly enabled F1 cell reaches. */
function hasGate(ctx: GenContext, L: Lattice, g: Gate, band: number, variantCtx: (v: number) => GenContext): boolean {
  const base = ctx.params.lakes;
  for (let k = 0; k < 49; k++) {
    if (band === 1 && !(L.mask[k]! > 0)) continue;
    const probe = cellProbe(ctx, f1Cell(ctx, L, k));
    if (bandOf(g, probe, base) !== band) continue;
    if (band === 1) return true;
    for (let v = 0; v < g.variants.length; v++) {
      if (ELIGIBLE(probe, g.variants[v]!) && LAKES(variantCtx(v), L.x[k]!, L.z[k]!, L.pre[k]!, 0, 0, LL).lakeMask > 0) return true;
    }
  }
  return false;
}

/** No water within 64 blocks: dry lattice, and every point of the 16-block grid dry and clear of the widest wet channel. */
function isLand(ctx: GenContext, L: Lattice, cx: number, cz: number): boolean {
  if (L.water.some((w) => w === 1)) return false;
  const rv = ctx.params.rivers;
  const clear = (rv.widthMin + rv.widthVar) / 2 + rv.wetMargin + (LAND_GRID / 2) * Math.SQRT2;
  const n = (2 * LAND_REACH + 16) / LAND_GRID;
  for (let b = 0; b <= n; b++) {
    for (let a = 0; a <= n; a++) {
      const p = POINT(ctx, 16 * cx - LAND_REACH + LAND_GRID * a, 16 * cz - LAND_REACH + LAND_GRID * b, false, REC);
      if (p.surfaceWaterLevel > -Infinity || p.riverDist < clear) return false;
    }
  }
  return true;
}

// ---------------------------------------------------------------- SP3c surface class columns

/** The leaves each surface slot serves (SP3c spec §3.5); its acceptance check requires every one of them to act. */
const SURFACE_SLOT_LEAVES: Readonly<Record<SurfaceClass, readonly string[]>> = {
  cliffY: ['surface.cliffMinY'],
  cliffSteep: ['surface.cliffSteep'],
  snowline: ['surface.snowline', 'surface.lapse', 'surface.lapseBase'],
  patch: ['surface.noises.patch', 'surface.patchThreshold'],
  badlands: ['surface.noises.bandOffset'],
};
/** The 2D biomes whose tops have patches in the default tree (SP3c spec §3.5 `patch` prefilter). */
const PATCH_BIOMES: readonly SurfaceBiome[] = [
  'taiga', 'snowy_taiga', 'savanna', 'jungle', 'swamp', 'windswept_hills', 'stony_shore', 'volcano', 'stony_peaks', 'frozen_peaks',
];
const PATCH_BIOME_IDS: ReadonlySet<number> = new Set(PATCH_BIOMES.map((b) => BIOME_ID(b)));
/** The 2D biome of the `badlands` prefilter. */
const BADLANDS_ID = BIOME_ID('badlands');
/** The column's 25 quart corners (i, j ∈ 0 … 4) as lattice indices. */
const CORNERS: readonly number[] = Array.from({ length: 25 }, (_, n) => LATTICE(n % 5, Math.floor(n / 5)));
/** The prefilters' y margin (blocks) and the snowline band (|T_top − snowline| ≤ 0.1). */
const PREFILTER_Y = 8;
const SNOW_BAND = 0.1;
/** Acceptance checks a surface slot makes before it stays empty. */
const MAX_CHECKS = 64;

/** The leaves a surface slot serves (SP3c spec §3.5 "Leaves per class"). */
export function surfaceSlotLeaves(cls: SurfaceClass): readonly string[] {
  return SURFACE_SLOT_LEAVES[cls];
}

/**
 * The corner prefilter of a surface slot (SP3c spec §3.5) on a column's ColumnSample, at its 25 quart corners, with
 * `ctx.params.surface`: a dry corner (surfaceWaterLevel −∞) where, with T_top = T − lapse·max(0, surfaceEst − lapseBase),
 * - cliffY: steep ≥ 0.85·cliffSteep and surfaceEst ∈ [0.85·cliffMinY − 8, 1.15·cliffMinY + 8];
 * - cliffSteep: steep ≥ 0.85·cliffSteep and surfaceEst ≥ cliffMinY − 8;
 * - snowline: steep < cliffSteep, surfaceEst ≥ lapseBase and |T_top − snowline| ≤ 0.1;
 * - patch: steep < cliffSteep, T_top ≥ snowline and a 2D biome with top patches;
 * - badlands: the 2D biome is badlands.
 */
export function surfacePrefilter(ctx: GenContext, cls: SurfaceClass, s: ColumnSample): boolean {
  const p = ctx.params.surface;
  const f = s.f;
  const steepMin = (1 - STEP) * p.cliffSteep;
  for (const k of CORNERS) {
    if (f.surfaceWaterLevel[k]! > -Infinity) continue;
    const steep = f.steep[k]!;
    const est = f.surfaceEst[k]!;
    const tTop = f.T[k]! - p.lapse * Math.max(0, est - p.lapseBase);
    let ok: boolean;
    switch (cls) {
      case 'cliffY':
        ok = steep >= steepMin && est >= (1 - STEP) * p.cliffMinY - PREFILTER_Y && est <= (1 + STEP) * p.cliffMinY + PREFILTER_Y;
        break;
      case 'cliffSteep':
        ok = steep >= steepMin && est >= p.cliffMinY - PREFILTER_Y;
        break;
      case 'snowline':
        ok = steep < p.cliffSteep && est >= p.lapseBase && Math.abs(tTop - p.snowline) <= SNOW_BAND;
        break;
      case 'patch':
        ok = steep < p.cliffSteep && tTop >= p.snowline && PATCH_BIOME_IDS.has(s.biome[k]!);
        break;
      case 'badlands':
        ok = s.biome[k] === BADLANDS_ID;
        break;
    }
    if (ok) return true;
  }
  return false;
}

/** One U2 perturbation of a surface leaf: its SurfaceContext (built apart) and the tree's maxSurfaceDepth. */
interface SurfaceVariant { readonly sc: SurfaceContext; readonly maxDepth: number }

function maxSurfaceDepthOf(sc: SurfaceContext): number {
  const fp = sc.compiled.fastPath;
  if (fp === null) throw new Error('U2: the default surface tree has no fast path');
  return fp.maxSurfaceDepth;
}

/** Acceptance checks over one base context; the variants' SurfaceContexts are built once per leaf. */
export interface SurfaceAcceptance {
  /** True when perturbing `path` (some U2 perturbation) changes the state of a voxel near a sky-open top of (cx, cz). */
  leafActs(path: string, cx: number, cz: number): boolean;
  /** The acceptance check of slot `cls` on column (cx, cz): every leaf the slot serves acts there. */
  accepts(cls: SurfaceClass, cx: number, cz: number): boolean;
}

/**
 * SP3c spec §3.5's acceptance check. Column (cx, cz) is generated once at `base`'s params (the T stage's density fill,
 * water v0 and biome buffer, `surfaceProbeColumn`) and scanned; a leaf acts when, for one of its U2 perturbations (the
 * other leaves at `base`'s values), some solid voxel within maxSurfaceDepth (the larger of the base tree's and the
 * variant's) of the top of a sky-open run gets a different state from the reference evaluator than at `base`. No
 * `surface.*` leaf changes solidity, water or the biomes, so a variant re-runs only the scan (its settings) and its
 * rules (its tree) on the base fill.
 */
export function surfaceAcceptance(base: GenContext): SurfaceAcceptance {
  const sc = SURFACE_CONTEXT(base);
  const baseDepth = maxSurfaceDepthOf(sc);
  const variants = new Map<string, readonly SurfaceVariant[]>();
  const vscan: SurfaceScan = NEW_SCAN();
  const variantsOf = (path: string): readonly SurfaceVariant[] => {
    let v = variants.get(path);
    if (v === undefined) {
      v = variantContexts(base, leafInfo(path)).map((c) => {
        const vsc = CREATE_SURFACE(c);
        return { sc: vsc, maxDepth: Math.max(baseDepth, maxSurfaceDepthOf(vsc)) };
      });
      variants.set(path, v);
    }
    return v;
  };
  const leafActs = (path: string, cx: number, cz: number): boolean => {
    if (!path.startsWith('surface.')) throw new Error(`U2: ${path} is not a surface leaf`);
    const col = PROBE_COLUMN(sc, cx, cz);
    const scan = col.scan;
    const s = sc.density.columns.get(cx, cz);
    for (const v of variantsOf(path)) {
      SCAN_COLUMN(vscan, v.sc.settings, s, col.solid, col.water, col.biomes);
      for (let p = 0; p < 256; p++) {
        const r0 = scan.runFirst[p]!;
        if (r0 === scan.runFirst[p + 1]) continue;
        const top = scan.runTop[r0]!;
        for (let y = top; y >= Math.max(-63, top - v.maxDepth); y--) {
          if (col.solid[((y + 64) << 8) | p] === 0) continue;
          if (sc.reference.state(scan, sc.settings, p, y) !== v.sc.reference.state(vscan, v.sc.settings, p, y)) return true;
        }
      }
    }
    return false;
  };
  return { leafActs, accepts: (cls, cx, cz) => SURFACE_SLOT_LEAVES[cls].every((path) => leafActs(path, cx, cz)) };
}

interface Slot {
  readonly cls: LivenessClass;
  readonly gate: Gate | null;
  readonly test: (L: Lattice, cx: number, cz: number) => boolean;
}

/**
 * The class columns, scanning samplePoints('sp2b.liveness', 200000). First SP2b's 16 of spec §7: 2 land, 2 coast,
 * 2 channel (one with a land point in the wetMargin band), 2 gorge, 2 basin, 2 rim and one threshold column per
 * lake-gate leaf; rarer classes take a column first; a gate whose band a variant closes is never met in the scan
 * falls back to the band a variant opens. Then SP3c's third pass (SP3c spec §3.5) over the same stream, skipping every
 * column already taken: each column is offered to the open surface slots in `SURFACE_CLASSES` order and the first
 * whose corner prefilter and acceptance check both hold takes it; a slot makes at most 64 acceptance checks, then
 * stays empty. A column fills one slot. Returned in class order; an empty class is missing. `streamLength` shortens
 * the scan (tests only).
 */
export function livenessColumns(ctx: GenContext, streamLength = STREAM_N): LivenessColumn[] {
  const pts = POINTS(STREAM, streamLength);
  const gates = gatesOf(ctx.params);
  const lakes = ctx.params.lakes;
  const maxP = Math.max(lakes.p, ...gates.flatMap((g) => g.variants.map((v) => v.p)));
  const variantCtxs = new Map<string, GenContext>();
  const variantCtx = (g: Gate) => (v: number): GenContext => {
    const key = `${g.path}|${v}`;
    let c = variantCtxs.get(key);
    if (c === undefined) { c = CREATE(ctx.seed, withLeaf(ctx.params, g.path, g.values[v])); variantCtxs.set(key, c); }
    return c;
  };
  const other = (cls: LivenessClass, test: (L: Lattice, cx: number, cz: number) => boolean): Slot => ({ cls, gate: null, test });
  const slots: Slot[] = [
    ...gates.map((g): Slot => ({ cls: g.cls, gate: g, test: (L) => hasGate(ctx, L, g, 1, variantCtx(g)) })),
    other('rim', (L) => hasRim(ctx, L)), other('rim', (L) => hasRim(ctx, L)),
    other('basin', hasBasin), other('basin', hasBasin),
    other('gorge', (L) => hasGorge(ctx, L)), other('gorge', (L) => hasGorge(ctx, L)),
    other('channel', (L) => hasChannel(ctx, L) && hasWetBand(ctx, L)), other('channel', (L) => hasChannel(ctx, L)),
    other('coast', hasCoast), other('coast', hasCoast),
    other('land', (L, cx, cz) => isLand(ctx, L, cx, cz)), other('land', (L, cx, cz) => isLand(ctx, L, cx, cz)),
  ];
  const chosen: (LivenessColumn | null)[] = slots.map(() => null);
  const used = new Set<number>();
  const L = newLattice();
  const scan = (band: number, candidates: readonly number[]): void => {
    for (let n = 0; n < streamLength; n++) {
      const open = candidates.filter((s) => chosen[s] === null);
      if (open.length === 0) return;
      const cx = Math.floor(pts.x[n]! / 16);
      const cz = Math.floor(pts.z[n]! / 16);
      const key = (cx + 32768) * 65536 + (cz + 32768);
      if (used.has(key)) continue;
      const openGates = open.map((s) => slots[s]!.gate);
      if (openGates.every((g) => g !== null)) {
        const inBand = (i: number, j: number): boolean => {
          if (cellRoll(ctx, i, j) >= maxP) return false;
          const probe = cellProbe(ctx, CELL(ctx, i, j));
          return openGates.some((g) => bandOf(g!, probe, lakes) === band);
        };
        if (!someReachableCell(ctx, cx, cz, inBand)) continue;
      }
      evalLattice(ctx, cx, cz, L);
      for (const s of open) {
        const slot = slots[s]!;
        const ok = band === 1 || slot.gate === null ? slot.test(L, cx, cz) : hasGate(ctx, L, slot.gate, 2, variantCtx(slot.gate));
        if (ok) {
          chosen[s] = { cx, cz, cls: slot.cls };
          used.add(key);
          break;
        }
      }
    }
  };
  scan(1, slots.map((_, s) => s));
  scan(2, slots.map((_, s) => s).filter((s) => slots[s]!.gate !== null));
  // The third pass: SP3c's surface slots (SP2b's 16 columns, and every verdict decided on them, stay).
  const acceptance = surfaceAcceptance(ctx);
  const checks = new Map<SurfaceClass, number>(SURFACE_CLASSES.map((c) => [c, 0]));
  for (let n = 0; n < streamLength; n++) {
    const open = SURFACE_CLASSES.filter((c) => checks.get(c)! < MAX_CHECKS && !chosen.some((x) => x !== null && x.cls === c));
    if (open.length === 0) break;
    const cx = Math.floor(pts.x[n]! / 16);
    const cz = Math.floor(pts.z[n]! / 16);
    const key = (cx + 32768) * 65536 + (cz + 32768);
    if (used.has(key)) continue;
    const s = BUILD(ctx, cx, cz, SAMPLE);
    for (const cls of open) {
      if (!surfacePrefilter(ctx, cls, s)) continue;
      checks.set(cls, checks.get(cls)! + 1);
      if (acceptance.accepts(cls, cx, cz)) {
        chosen.push({ cx, cz, cls });
        used.add(key);
        break;
      }
    }
  }
  const out: LivenessColumn[] = [];
  for (const cls of CLASS_ORDER) for (const c of chosen) if (c !== null && c.cls === cls) out.push(c);
  return out;
}

// ---------------------------------------------------------------- witnesses and U2

const isGate = (path: string): boolean => GATE_KEYS.some((k) => path === `lakes.${k}`);

function stageOf(info: LeafInfo): OutputStage {
  const s = info.meta.stage;
  if (s === undefined || !OUTPUT_STAGES.includes(s)) throw new Error(`${info.path} is not a leaf of a stage U2 covers`);
  return s as OutputStage;
}

/** The leaves U2 decides, in schema order: home stage climate, shape, biome2d or terrain (SP3b spec §3.3). */
export function u2Leaves(): readonly LeafInfo[] {
  return SCHEMA_.leaves.filter((l) => l.meta.stage !== undefined && OUTPUT_STAGES.includes(l.meta.stage));
}

/** The leaves of `u2Leaves()` decided on the islands base (SP3e spec §5.6), in schema order. */
export function islandLeaves(): readonly LeafInfo[] {
  return u2Leaves().filter((l) => isIslandLeaf(l.path));
}

/** The leaves of `u2Leaves()` decided first on the cave class column (SP6a spec §4): the `caves` group, in schema order. */
export function caveLeaves(): readonly LeafInfo[] {
  return u2Leaves().filter((l) => isCaveLeaf(l.path));
}

/**
 * The leaves a cave class column's slot must accept (SP6a spec §4), in schema order: the tunnels' leaves for `tunnels`,
 * every other `caves.*` leaf for `caverns`; never a spaghetti scale leaf (ruling P5), a depth-band leaf (`minY`,
 * `maxY`; Task 8), a carver leaf (Task 27, ruling P18), a cave-biome leaf (SP6b Task 17) or `caves.limits.capTop`
 * (Task 9), each decided on its bounded witness search when the class columns leave it dead, never a rock-floor leaf
 * (SP6b Task 19), decided on the class columns, and never `caves.limits.waterDepth` (Task 9), the lake roof's
 * depth since SP7a D24, decided on its bounded lake witness (it acts under lakes only, and the cave columns are land
 * columns).
 */
export function caveSlotLeaves(slot: CaveSlot): readonly LeafInfo[] {
  return caveLeaves().filter((l) => !isScaleLeaf(l.path) && !isBandLeaf(l.path) && !isCarverLeaf(l.path) && !isBiomeLeaf(l.path)
    && !isFloorLeaf(l.path) && l.path !== CAP_TOP_PATH && l.path !== WATER_DEPTH_PATH && TUNNEL_LEAF.test(l.path) === (slot === 'tunnels'));
}

/** How often each cave family acts on a column (SP6a spec §4's cave class column), at the corner-lattice voxels. */
export interface CaveFamilyCounts {
  readonly entrances: number;
  readonly cheese: number;
  readonly spag3d: number;
  readonly spag2d: number;
  readonly noodle: number;
  readonly pillars: number;
}

/**
 * The cave families of the default tree acting on column (cx, cz) of `dc` (a DensityContext over a tree with the
 * `precave`, `entrances`, `cheese`, `spag3d`, `spag2d`, `noodle` and `pillars` taps), counted at the 16 × 48 voxels of
 * the corner lattice (lx, lz ∈ {0, 4, 8, 12}, y = −64 + 8k, k < 48): each carving family, voxels the pre-cave density
 * holds solid (`precave` > 0) where the family's tap is ≤ 0 (it carves rock); `pillars`, voxels a family of the caves
 * slot (entrances, cheese, spaghetti 3D or 2D) carves where the pillars keep rock (P / 16 ≥ `threshold`, the `keep`
 * term's test).
 */
export function caveFamilyCounts(dc: DensityContext, threshold: number, cx: number, cz: number): CaveFamilyCounts {
  dc.column(cx, cz);
  const c = dc.compiled;
  let entrances = 0, cheese = 0, spag3d = 0, spag2d = 0, noodle = 0, pillars = 0;
  for (let k = 0; k < 48; k++) {
    const y = -64 + 8 * k;
    for (let lz = 0; lz < 16; lz += 4) {
      for (let lx = 0; lx < 16; lx += 4) {
        if (!(c.tapFn('precave', lx, y, lz) > 0)) continue;
        const e = c.tapFn(CARVING_TAPS[0], lx, y, lz) <= 0;
        const ch = c.tapFn(CARVING_TAPS[1], lx, y, lz) <= 0;
        const s3 = c.tapFn(CARVING_TAPS[2], lx, y, lz) <= 0;
        const s2 = c.tapFn(CARVING_TAPS[3], lx, y, lz) <= 0;
        if (e) entrances++;
        if (ch) cheese++;
        if (s3) spag3d++;
        if (s2) spag2d++;
        if (c.tapFn(CARVING_TAPS[4], lx, y, lz) <= 0) noodle++;
        if ((e || ch || s3 || s2) && c.tapFn('pillars', lx, y, lz) * PILLAR_SCALE >= threshold) pillars++;
      }
    }
  }
  return { entrances, cheese, spag3d, spag2d, noodle, pillars };
}

/** A spaghetti scale leaf's family bands and band index k (ruling P5), or null for any other path. */
function scaleBand(path: string): { readonly bands: (typeof BANDS)[keyof typeof BANDS]; readonly k: number } | null {
  const m = SCALE_LEAF.exec(path);
  return m === null ? null : { bands: BANDS[m[1] as keyof typeof BANDS], k: Number(m[2]) };
}

/**
 * The corner-lattice voxels of column (cx, cz) (as `caveFamilyCounts`) where band k of the spaghetti family's rarity
 * noise meets rock the family carves (ruling P5): the pre-cave density holds the voxel solid, the family's tap is ≤ 0
 * there, and the rarity noise r at the voxel lies in band k widened by its blend zones ([e_k − 0.05, e_{k+1} + 0.05),
 * where band k's weight can be non-zero). `path` names a scale leaf (`caves.spaghetti3d.scales.s<k>` or
 * `caves.spaghetti2d.scales.s<k>`).
 */
export function scaleBandCarves(dc: DensityContext, path: string, cx: number, cz: number): number {
  const sb = scaleBand(path);
  if (sb === null) throw new Error(`${path} is not a spaghetti scale leaf`);
  const { bands, k } = sb;
  const zones = bands.zones;
  const lo = k === 0 ? -Infinity : zones[k - 1]![0], hi = k === zones.length ? Infinity : zones[k]![1];
  const rarity = dc.noises(bands.rarity);
  if (rarity === undefined) throw new Error(`no cave noise ${bands.rarity}`);
  dc.column(cx, cz);
  const c = dc.compiled;
  let n = 0;
  for (let k8 = 0; k8 < 48; k8++) {
    const y = -64 + 8 * k8;
    for (let lz = 0; lz < 16; lz += 4) {
      for (let lx = 0; lx < 16; lx += 4) {
        const r = rarity.z3(16 * cx + lx, y, 16 * cz + lz);
        if (!(r >= lo && r < hi)) continue;
        if (c.tapFn('precave', lx, y, lz) > 0 && c.tapFn(bands.tap, lx, y, lz) <= 0) n++;
      }
    }
  }
  return n;
}

/** The figures of a scale leaf's bounded witness search (ruling P5): stream draws taken and band columns checked. */
export interface ScaleWitnessScan { readonly via: string | null; readonly draws: number; readonly checks: number }

function scaleWitnessOf(base: GenContext, info: LeafInfo, variants: readonly GenContext[], skip: readonly LivenessColumn[], baseHash: BaseHash): ScaleWitnessScan {
  const stage = stageOf(info);
  const dc = CREATE_DENSITY(base);
  const pts = POINTS(SCALE_STREAM, SCALE_DRAWS);
  const seen = new Set<number>(skip.map((c) => (c.cx + 32768) * 65536 + (c.cz + 32768)));
  let checks = 0, n = 0;
  for (; n < SCALE_DRAWS && checks < SCALE_CHECKS; n++) {
    const cx = Math.floor(pts.x[n]! / 16);
    const cz = Math.floor(pts.z[n]! / 16);
    const key = (cx + 32768) * 65536 + (cz + 32768);
    if (seen.has(key)) continue;
    seen.add(key);
    if (scaleBandCarves(dc, info.path, cx, cz) === 0) continue;
    checks++;
    const h = baseHash(stage, cx, cz);
    if (variants.some((v) => stageOutputHash(v, stage, cx, cz) !== h)) return { via: `witness column (${cx}, ${cz})`, draws: n + 1, checks };
  }
  return { via: null, draws: n, checks };
}

/**
 * A spaghetti scale leaf's bounded witness search (ruling P5; SP6a spec §1.5's witness mechanism) over the columns not
 * in `skip`: the deciding column (`witness column (cx, cz)`) or null, with the draws taken and the band columns checked.
 */
export function scaleWitness(base: GenContext, path: string, skip: readonly LivenessColumn[] = []): ScaleWitnessScan {
  const info = leafInfo(path);
  if (!isScaleLeaf(path)) throw new Error(`${path} is not a spaghetti scale leaf`);
  return scaleWitnessOf(base, info, variantContexts(base, info), skip, baseHasher(base));
}

// ---------------------------------------------------------------- the carver leaves' witnesses (SP6a Task 27)

/** The carver kinds whose paths read a carver leaf (spec §2.2-§2.3: the ravines walk with `caves.worms.shape`). */
function carverKindsOf(path: string): readonly CarverKind[] {
  if (path.startsWith('caves.worms.shape.')) return ['worm', 'ravine', 'undergroundWorm'];
  if (path.startsWith('caves.worms.')) return WORM_ONLY.has(path) ? ['worm'] : ['worm', 'undergroundWorm'];
  if (path.startsWith('caves.undergroundWorms.')) return ['undergroundWorm'];
  if (path.startsWith('caves.ravines.')) return ['ravine'];
  throw new Error(`${path} is not a carver leaf`);
}

/** Whether two paths of one source are equal: both null, or the same ellipsoids and f². */
function samePath(a: CarverPath | null, b: CarverPath | null): boolean {
  if (a === null || b === null) return a === b;
  if (a.count !== b.count) return false;
  for (let k = 0; k < a.ell.length; k++) if (!Object.is(a.ell[k], b.ell[k])) return false;
  const wa = a.widthSq, wb = b.widthSq;
  if (wa === null || wb === null) return wa === wb;
  for (let k = 0; k < wa.length; k++) if (!Object.is(wa[k], wb[k])) return false;
  return true;
}

/** The figures of a carver leaf's bounded witness search (ruling P18): source chunks taken and columns hashed. */
export interface CarverWitnessScan { readonly via: string | null; readonly draws: number; readonly checks: number }

function carverWitnessOf(base: GenContext, info: LeafInfo, variants: readonly GenContext[], skip: readonly LivenessColumn[], baseHash: BaseHash): CarverWitnessScan {
  const stage = stageOf(info);
  const kinds = carverKindsOf(info.path);
  const ps = [base, ...variants].map((c) => CARVER_PARAMS_OF(c.params));
  const shrinkOnly = info.path === UNDER_MAX_Y;
  const reach = Math.min(...ps.map((p) => p.undergroundWorms.maxY)) - UNDER_SPAN;
  const seen = new Set<number>(skip.map((c) => (c.cx + 32768) * 65536 + (c.cz + 32768)));
  let checks = 0, draws = 0;
  let via: string | null = null;
  someSpiralCell(CARVER_SOURCES, (sx, sz) => {
    draws++;
    for (const kind of kinds) {
      const paths = ps.map((p) => CARVER_PATH(base.seed, kind, sx, sz, p));
      let path: CarverPath;
      let o: number;
      if (shrinkOnly) {
        // The path is the base's under every step: one that reaches the shrink's band, at its highest ellipsoid.
        const q = paths[0]!;
        if (q === null || !(q.box[4]! > reach)) continue;
        path = q;
        o = 0;
        for (let e = 1; e < q.count; e++) if (q.ell[6 * e + 1]! > q.ell[o + 1]!) o = 6 * e;
      } else {
        if (paths.every((q) => samePath(q, paths[0]!))) continue;
        path = paths.find((q) => q !== null)!;
        o = 6 * Math.floor(path.count / 2);
      }
      const cx = Math.floor(path.ell[o]! / 16);
      const cz = Math.floor(path.ell[o + 2]! / 16);
      const key = (cx + 32768) * 65536 + (cz + 32768);
      if (seen.has(key)) continue;
      seen.add(key);
      checks++;
      const h = baseHash(stage, cx, cz);
      if (variants.some((v) => stageOutputHash(v, stage, cx, cz) !== h)) {
        via = `carver witness column (${cx}, ${cz})`;
        return true;
      }
      if (checks >= CARVER_CHECKS) return true;
    }
    return false;
  });
  return { via, draws, checks };
}

/**
 * A carver leaf's bounded witness search (ruling P18) over the columns not in `skip`: the deciding column
 * (`carver witness column (cx, cz)`) or null, with the source chunks taken and the columns hashed.
 */
export function carverWitness(base: GenContext, path: string, skip: readonly LivenessColumn[] = []): CarverWitnessScan {
  const info = leafInfo(path);
  if (!isCarverLeaf(path)) throw new Error(`${path} is not a carver leaf`);
  return carverWitnessOf(base, info, variantContexts(base, info), skip, baseHasher(base));
}

// ---------------------------------------------------------------- the cave-biome leaves' witness (SP6b Task 17)

/** The cave biomes a cave-biome leaf reads: its own box's; every non-plain one for the border leaves and the noises. */
function biomesOf(path: string): readonly number[] {
  if (path.startsWith('caves.biomes.lush.')) return [CB.lush];
  if (path.startsWith('caves.biomes.dripstone.')) return [CB.dripstone];
  if (path.startsWith('caves.biomes.abyss.')) return [CB.abyss];
  return [CB.lush, CB.dripstone, CB.abyss];
}

/** A base T column's tagged voxels (kind ≠ 0): index `((y + 64)·16 + lz)·16 + lx`, stored biome, and a mask of the biomes present. */
interface TaggedColumn { readonly at: Int32Array; readonly biome: Uint8Array; readonly mask: number }

/** Tagged columns by chunk key, per base (shared by the leaves of one U2 run). */
const TAGGED_MEMO = new WeakMap<GenContext, Map<number, TaggedColumn>>();

/** The tagged voxels of `base`'s T column (cx, cz), generated as `terrainHash` does (memoised per base). */
function taggedColumn(base: GenContext, cx: number, cz: number): TaggedColumn {
  let byBase = TAGGED_MEMO.get(base);
  if (byBase === undefined) { byBase = new Map(); TAGGED_MEMO.set(base, byBase); }
  const key = (cx + 32768) * 65536 + (cz + 32768);
  const hit = byBase.get(key);
  if (hit !== undefined) return hit;
  const store = CREATE_STORE({ shared: false, maxBlockBytes: STORE_BYTES, maxByteBytes: STORE_BYTES });
  if (!FILL_T(store, base, cx, cz, NEVER)) throw new Error(`U2: column (${cx}, ${cz}) was not generated`);
  const view = store.proto(cx, cz)!;
  const at: number[] = [];
  const biome: number[] = [];
  let mask = 0;
  for (let sy = 0; sy < 24; sy++) {
    const cave = view.sectionCave(sy);
    for (let i = 0; i < 4096; i++) {
      const byte = typeof cave === 'number' ? cave : cave[i]!;
      if ((byte & 15) === 0) continue;
      at.push(4096 * sy + i);
      biome.push(byte >> 4);
      mask |= 1 << (byte >> 4);
    }
  }
  const t: TaggedColumn = { at: Int32Array.from(at), biome: Uint8Array.from(biome), mask };
  byBase.set(key, t);
  return t;
}

const BIOME_SAMPLE: ColumnSample = NEW_SAMPLE();
const BASE_PASS: CaveColumnPass = NEW_PASS();
const STEP_PASS: CaveColumnPass = NEW_PASS();

/** Whether `step`'s pick (on `pass`) differs from `inp`'s (on `BASE_PASS`) at a voxel of the column's grid. */
function gridDiffers(inp: CavePickerInputs, step: CavePickerInputs, pass: CaveColumnPass, cx: number, cz: number): boolean {
  let y0 = -Infinity;
  for (let lz = 0; lz < 16; lz++) {
    for (let lx = 0; lx < 16; lx++) {
      const k = (lz + 4) * 24 + lx + 4;
      y0 = Math.max(y0, BASE_PASS.y0[k]!, pass.y0[k]!);
    }
  }
  const top = Math.min(FILL_HI, Math.floor(y0) + BIOME_REACH);
  for (let y = FILL_LO; y <= top; y += BIOME_GRID) {
    for (let lz = 0; lz < 16; lz += BIOME_GRID) {
      for (let lx = 0; lx < 16; lx += BIOME_GRID) {
        const x = 16 * cx + lx, z = 16 * cz + lz;
        if (BIOME_OF_PASS(inp, BASE_PASS, x, y, z) !== BIOME_OF_PASS(step, pass, x, y, z)) return true;
      }
    }
  }
  return false;
}

/** Whether `step`'s pick (on `pass`) differs from the stored biome at one of the column's tagged voxels. */
function taggedDiffers(step: CavePickerInputs, pass: CaveColumnPass, t: TaggedColumn, cx: number, cz: number): boolean {
  for (let k = 0; k < t.at.length; k++) {
    const j = t.at[k]!;
    if (BIOME_OF_PASS(step, pass, 16 * cx + (j & 15), (j >> 8) - 64, 16 * cz + ((j >> 4) & 15)) !== t.biome[k]) return true;
  }
  return false;
}

/** One cave-biome box, by what it tests across (the position's C′, E′, H′), its depth range aside. */
type BoxName = 'lush' | 'dripstone' | 'abyss';

/**
 * The boxes a step of a cave-biome leaf changes when that is all it changes (SP8b1 spec §8), null when it changes any other
 * setting of `caves.biomes`: what a column pass is built from (`fillCaveColumnPass`: the noises, `borderWarp`, `depthWarp`,
 * `edgeJitter`), `depthScale`, or a box or setting added later and not named here, whose leaf then takes the full grid.
 * With only boxes changed the step's pass is the base's, number for number, and `pickCaveBiome` gives both the same biome
 * wherever no changed box holds the position across: such a box is skipped and every other is read alike.
 */
export function changedBoxes(base: Pick<GenContext, 'seed' | 'params'>, step: Pick<GenContext, 'seed' | 'params'>): readonly BoxName[] | null {
  const { lush: l0, dripstone: d0, abyss: a0, ...rest0 } = base.params.caves.biomes;
  const { lush: l1, dripstone: d1, abyss: a1, ...rest1 } = step.params.caves.biomes;
  if (base.seed !== step.seed || CANON(rest0) !== CANON(rest1)) return null;
  const out: BoxName[] = [];
  if (CANON(l0) !== CANON(l1)) out.push('lush');
  if (CANON(d0) !== CANON(d1)) out.push('dripstone');
  if (CANON(a0) !== CANON(a1)) out.push('abyss');
  return out;
}

/** Whether box `n` of `st` holds a position across (`pickCaveBiome`'s tests but the depth's), its C′, E′ and H′ widened by `m`. */
function holdsAcross(st: CavePickerInputs['settings'], n: BoxName, c: number, e: number, h: number, m: number): boolean {
  if (n === 'lush') return h + m >= st.lush.hMin;
  if (n === 'dripstone') return c + m >= st.dripstone.cMin;
  return e - m <= st.abyss.eMax && c + m > st.abyss.cMin;
}

/** The rounding a bilinear readout of |C|, |E|, |H| ≤ 4 or so can add past its corners, with room to spare. */
const ACROSS_SLACK = 1e-9;

/**
 * Whether a changed box (`changedBoxes`) of the base or of a step can hold a position of the sample's column across: its
 * fields lie between the lattice's extremes (`readFieldHalo` is bilinear) and the border noises add at most `borderWarp`.
 * False means that no step moves the column's pick, without sampling a noise.
 */
function mayHoldAcross(s: ColumnSample, all: readonly CavePickerInputs['settings'][], boxes: readonly BoxName[]): boolean {
  let c = -Infinity, e = Infinity, h = -Infinity;
  for (let k = 0; k < 49; k++) { c = Math.max(c, s.f.C[k]!); e = Math.min(e, s.f.E[k]!); h = Math.max(h, s.f.H[k]!); }
  return boxes.some((n) => all.some((st) => holdsAcross(st, n, c, e, h, Math.abs(st.borderWarp) + ACROSS_SLACK)));
}

/** `mayHoldAcross`, exact: whether a changed box holds one of the positions of `pass` (J around the column) across. */
function holdsSomewhere(pass: CaveColumnPass, all: readonly CavePickerInputs['settings'][], boxes: readonly BoxName[]): boolean {
  for (let z = 4 - pass.j; z < 20 + pass.j; z++) {
    for (let x = 4 - pass.j; x < 20 + pass.j; x++) {
      const k = 24 * z + x;
      if (boxes.some((n) => all.some((st) => holdsAcross(st, n, pass.c[k]!, pass.e[k]!, pass.h[k]!, 0)))) return true;
    }
  }
  return false;
}

/** A cave-biome leaf's steps as its witness search compares them: each step's `changedBoxes`, and their union or null. */
interface BiomePlan {
  readonly inp: CavePickerInputs; readonly steps: readonly CavePickerInputs[]; readonly settings: readonly CavePickerInputs['settings'][];
  readonly byStep: readonly (readonly BoxName[] | null)[]; readonly boxes: readonly BoxName[] | null;
}

/**
 * The plan of `variants`. A step that changes boxes alone reads the base's pass; when every step does, a column no changed
 * box can hold across is passed over as the grid would pass it over (SP8b1 spec §8; `abyss.cMin` takes 21,291 draws, few
 * of them near its box). `shortcut` false: every step builds its pass and every column its grid, for the tests.
 */
function biomePlan(base: GenContext, variants: readonly GenContext[], shortcut: boolean): BiomePlan {
  const inp = PICKER_OF(base);
  const steps = variants.map((v) => PICKER_OF(v));
  const byStep = variants.map((v) => (shortcut ? changedBoxes(base, v) : null));
  const boxes = byStep.every((b) => b !== null) ? [...new Set(byStep.flat())] : null;
  return { inp, steps, settings: [inp, ...steps].map((p) => p.settings), byStep, boxes };
}

/** Step `i`'s pass over the sample's column: `BASE_PASS`, already filled, when the step changes boxes alone. */
function stepPass(p: BiomePlan, i: number, s: ColumnSample): CaveColumnPass {
  return p.byStep[i] === null ? FILL_PASS(p.steps[i]!, s, STEP_PASS) : BASE_PASS;
}

/** The steps (by index) that move the pick at a voxel of the sample's column's grid. When any does, `BASE_PASS` is the column's. */
function movedSteps(p: BiomePlan, s: ColumnSample, cx: number, cz: number): readonly number[] {
  if (p.boxes !== null && !mayHoldAcross(s, p.settings, p.boxes)) return [];
  FILL_PASS(p.inp, s, BASE_PASS);
  if (p.boxes !== null && !holdsSomewhere(BASE_PASS, p.settings, p.boxes)) return [];
  return p.steps.map((_, i) => i).filter((i) => gridDiffers(p.inp, p.steps[i]!, stepPass(p, i, s), cx, cz));
}

/** The figures of a cave-biome leaf's witness search: the deciding column, the draws taken, the columns examined and hashed. */
export interface BiomeWitnessScan { readonly via: string | null; readonly draws: number; readonly examined: number; readonly checks: number }

/**
 * The witness scans already run, per base, per skip list (by identity) and per leaf (SP7c Task 35e, rulings R30). A
 * search is a function of the three alone (its steps are the leaf's perturbations of the base), so a leaf's verdict
 * (`leafLiveness`, which searches for a leaf dead on the class columns) and its own witness search over the same columns
 * run it once: the biome, springs, island springs and lava springs witnesses, which the liveness tests ask both of.
 */
const SCAN_MEMO = new WeakMap<GenContext, WeakMap<readonly LivenessColumn[], Map<string, unknown>>>();

/**
 * `search()`'s result for (base, skip, path), run on the first call only. `skip` is keyed by identity, so callers must
 * not mutate a skip list after passing it (a changed list would answer with the old list's verdict).
 */
function scanOnce<T>(base: GenContext, skip: readonly LivenessColumn[], path: string, search: () => T): T {
  let bySkip = SCAN_MEMO.get(base);
  if (bySkip === undefined) { bySkip = new WeakMap(); SCAN_MEMO.set(base, bySkip); }
  let byPath = bySkip.get(skip);
  if (byPath === undefined) { byPath = new Map(); bySkip.set(skip, byPath); }
  if (!byPath.has(path)) byPath.set(path, search());
  return byPath.get(path) as T;
}

function biomeWitnessOf(base: GenContext, info: LeafInfo, variants: readonly GenContext[], skip: readonly LivenessColumn[], baseHash: BaseHash): BiomeWitnessScan {
  return scanOnce(base, skip, info.path, () => biomeWitnessSearch(base, info, variants, skip, baseHash));
}

function biomeWitnessSearch(base: GenContext, info: LeafInfo, variants: readonly GenContext[], skip: readonly LivenessColumn[], baseHash: BaseHash): BiomeWitnessScan {
  const stage = stageOf(info);
  const want = biomesOf(info.path).reduce((m, b) => m | (1 << b), 0);
  const plan = biomePlan(base, variants, true);
  const pts = POINTS(BIOME_STREAM, BIOME_DRAWS);
  const seen = new Set<number>(skip.map((c) => (c.cx + 32768) * 65536 + (c.cz + 32768)));
  let examined = 0, checks = 0, n = 0;
  for (; n < BIOME_DRAWS && examined < BIOME_EXAMINED && checks < BIOME_CHECKS; n++) {
    const cx = Math.floor(pts.x[n]! / 16);
    const cz = Math.floor(pts.z[n]! / 16);
    const key = (cx + 32768) * 65536 + (cz + 32768);
    if (seen.has(key)) continue;
    seen.add(key);
    // The cave-biome leaves move no ColumnSample (they are hashed by the T stage only): one sample serves every step.
    const s = BUILD(base, cx, cz, BIOME_SAMPLE);
    const moved = movedSteps(plan, s, cx, cz);
    if (moved.length === 0) continue;
    examined++;
    const t = taggedColumn(base, cx, cz);
    if ((t.mask & want) === 0) continue;
    if (!moved.some((i) => taggedDiffers(plan.steps[i]!, stepPass(plan, i, s), t, cx, cz))) continue;
    checks++;
    const h = baseHash(stage, cx, cz);
    if (variants.some((v) => stageOutputHash(v, stage, cx, cz) !== h)) return { via: `biome witness column (${cx}, ${cz})`, draws: n + 1, examined, checks };
  }
  return { via: null, draws: n, examined, checks };
}

/**
 * SP6b spec §3.4, §12.7 (Task 22): the cave biomes rule 4 reads each of its two noises in: `cavePatch` at the floors and
 * ceilings of lush and dripstone caves and the floors of the abyss, `strataOffset` in the abyss's rock.
 */
const CAVE_RULE_NOISES: ReadonlyMap<string, readonly number[]> = new Map<string, readonly number[]>([
  ['surface.noises.cavePatch', [CB.lush, CB.dripstone, CB.abyss]],
  ['surface.noises.strataOffset', [CB.abyss]],
]);
const isCaveRuleNoise = (path: string): boolean => CAVE_RULE_NOISES.has(path);

/** Whether the base pick (on `BASE_PASS`) is a biome of `want` (a mask) at a voxel of the column's grid. */
function gridHolds(inp: CavePickerInputs, want: number, cx: number, cz: number): boolean {
  let y0 = -Infinity;
  for (let lz = 0; lz < 16; lz++) for (let lx = 0; lx < 16; lx++) y0 = Math.max(y0, BASE_PASS.y0[(lz + 4) * 24 + lx + 4]!);
  const top = Math.min(FILL_HI, Math.floor(y0) + BIOME_REACH);
  for (let y = FILL_LO; y <= top; y += BIOME_GRID) {
    for (let lz = 0; lz < 16; lz += BIOME_GRID) {
      for (let lx = 0; lx < 16; lx += BIOME_GRID) {
        if (((want >> BIOME_OF_PASS(inp, BASE_PASS, 16 * cx + lx, y, 16 * cz + lz)) & 1) !== 0) return true;
      }
    }
  }
  return false;
}

/**
 * A rule-4 noise's witness (SP6b Task 22): up to `BIOME_DRAWS` draws of the cave-biome stream, a column passing when
 * the base picker gives a biome rule 4 reads the noise in (`CAVE_RULE_NOISES`) on its grid; up to `BIOME_EXAMINED` such
 * columns examined (T generated) and `BIOME_CHECKS` hashed; the witness is the first whose tagged air holds such a
 * biome and whose T column a step changes.
 */
function caveRuleWitnessOf(base: GenContext, info: LeafInfo, variants: readonly GenContext[], skip: readonly LivenessColumn[], baseHash: BaseHash): BiomeWitnessScan {
  const stage = stageOf(info);
  const want = CAVE_RULE_NOISES.get(info.path)!.reduce((m, b) => m | (1 << b), 0);
  const inp = PICKER_OF(base);
  const pts = POINTS(BIOME_STREAM, BIOME_DRAWS);
  const seen = new Set<number>(skip.map((c) => (c.cx + 32768) * 65536 + (c.cz + 32768)));
  let examined = 0, checks = 0, n = 0;
  for (; n < BIOME_DRAWS && examined < BIOME_EXAMINED && checks < BIOME_CHECKS; n++) {
    const cx = Math.floor(pts.x[n]! / 16);
    const cz = Math.floor(pts.z[n]! / 16);
    const key = (cx + 32768) * 65536 + (cz + 32768);
    if (seen.has(key)) continue;
    seen.add(key);
    FILL_PASS(inp, BUILD(base, cx, cz, BIOME_SAMPLE), BASE_PASS);
    if (!gridHolds(inp, want, cx, cz)) continue;
    examined++;
    if ((taggedColumn(base, cx, cz).mask & want) === 0) continue;
    checks++;
    const h = baseHash(stage, cx, cz);
    if (variants.some((v) => stageOutputHash(v, stage, cx, cz) !== h)) return { via: `biome witness column (${cx}, ${cz})`, draws: n + 1, examined, checks };
  }
  return { via: null, draws: n, examined, checks };
}

/**
 * A rule-4 noise's bounded biome witness search (SP6b Task 22) over the columns not in `skip`: the deciding column
 * (`biome witness column (cx, cz)`) or null, with the draws taken and the columns examined and hashed (see
 * `caveRuleWitnessOf`).
 */
export function caveRuleWitness(base: GenContext, path: string, skip: readonly LivenessColumn[] = []): BiomeWitnessScan {
  const info = leafInfo(path);
  if (!isCaveRuleNoise(path)) throw new Error(`${path} is not a rule-4 noise`);
  return caveRuleWitnessOf(base, info, variantContexts(base, info), skip, baseHasher(base));
}

/**
 * A cave-biome leaf's bounded biome witness search (SP6b Task 17) over the columns not in `skip`: the deciding column
 * (`biome witness column (cx, cz)`) or null, with the draws taken and the columns examined and hashed (see `BIOME_LEAF`).
 */
export function biomeWitness(base: GenContext, path: string, skip: readonly LivenessColumn[] = []): BiomeWitnessScan {
  const info = leafInfo(path);
  if (!isBiomeLeaf(path)) throw new Error(`${path} is not a cave-biome leaf`);
  return biomeWitnessOf(base, info, variantContexts(base, info), skip, baseHasher(base));
}

/**
 * For each of the first `draws` columns a cave-biome leaf's witness search draws, the steps that move its pick on the grid
 * (`movedSteps`): by the search's box shortcut, or (`shortcut` false) from every step's own pass and the whole grid. The two
 * must be the same (SP8b1 spec §8).
 */
export function biomeMoves(base: GenContext, path: string, draws: number, shortcut: boolean): readonly (readonly number[])[] {
  const info = leafInfo(path);
  if (!isBiomeLeaf(path)) throw new Error(`${path} is not a cave-biome leaf`);
  const plan = biomePlan(base, variantContexts(base, info), shortcut);
  const pts = POINTS(BIOME_STREAM, BIOME_DRAWS);
  return Array.from({ length: draws }, (_, n) => {
    const cx = Math.floor(pts.x[n]! / 16), cz = Math.floor(pts.z[n]! / 16);
    return movedSteps(plan, BUILD(base, cx, cz, BIOME_SAMPLE), cx, cz);
  });
}

// ---------------------------------------------------------------- the aquifer leaves' witness (SP7a Task 13)

/**
 * What an aquifer leaf's witness column must hold in its base T column's tagged air (SP7a spec §1.2-§1.6), given the
 * base and the steps' contexts: a tagged voxel at y ≤ the highest `lavaMaxLevel` (the lava leaves), at y < the highest
 * `lavaLevel` (the lava floor), any tagged voxel (`abyssMargin`, whose columns `marginBand` and `marginMoves` select),
 * else at y ≤ 63 (cave air below the sea level, under land or sea).
 */
function aquiferWants(path: string, ctxs: readonly GenContext[]): (t: TaggedColumn) => boolean {
  const lowest = (t: TaggedColumn): number => (t.at.length === 0 ? Infinity : (t.at[0]! >> 8) - 64);
  if (AQUIFER_LAVA.has(path)) {
    const yMax = Math.max(...ctxs.map((c) => c.params.aquifer.lavaMaxLevel));
    return (t) => lowest(t) <= yMax;
  }
  if (path === 'aquifer.lavaLevel') {
    const yMax = Math.max(...ctxs.map((c) => c.params.aquifer.lavaLevel));
    return (t) => lowest(t) < yMax;
  }
  if (path === 'aquifer.abyssMargin') return (t) => t.at.length > 0;
  return (t) => lowest(t) <= SEA;
}

/**
 * Whether a position of the column of `pass` (its unjittered C′ and E′) lies in the abyss margin's lateral band between
 * m = `lo` and m = `hi` (§1.6): E′ ≤ eMax + hi and C′ > cMin − hi, but not E′ ≤ eMax + lo and C′ > cMin − lo.
 */
function marginBand(pick: CavePickerInputs, pass: CaveColumnPass, lo: number, hi: number): boolean {
  const a = pick.settings.abyss;
  for (let lz = 0; lz < 16; lz++) {
    for (let lx = 0; lx < 16; lx++) {
      const k = (lz + 4) * 24 + lx + 4;
      const e = pass.e[k]!, c = pass.c[k]!;
      if (e <= a.eMax + hi && c > a.cMin - hi && !(e <= a.eMax + lo && c > a.cMin - lo)) return true;
    }
  }
  return false;
}

/** A DensityContext per GenContext for the margin's point functions (shared by the steps of one U2 run). */
const MARGIN_DC = new WeakMap<GenContext, DensityContext>();
const marginDc = (ctx: GenContext): DensityContext => {
  let dc = MARGIN_DC.get(ctx);
  if (dc === undefined) { dc = CREATE_DENSITY(ctx); MARGIN_DC.set(ctx, dc); }
  return dc;
};

/**
 * Whether a step of `aquifer.abyssMargin` moves a barrier of `base`'s T column (cx, cz) (§1.6): a tagged voxel outside
 * the abyss (its stored nibble) lying in the margin at the widest of the base's and the steps' m but not at the
 * narrowest (on `pass`, the column's cave-biome pass), where `barrierAt` differs between the base and a step (a water
 * status fills it at one m and not at the other).
 */
function marginMoves(base: GenContext, variants: readonly GenContext[], pick: CavePickerInputs, pass: CaveColumnPass, t: TaggedColumn, cx: number, cz: number): boolean {
  const all = [base, ...variants];
  const ms = all.map((c) => c.params.aquifer.abyssMargin);
  const wide = AQUIFER_OF(all[ms.indexOf(Math.max(...ms))]!);
  const narrow = AQUIFER_OF(all[ms.indexOf(Math.min(...ms))]!);
  const inp = AQUIFER_OF(base);
  const dc = marginDc(base);
  for (let k = 0; k < t.at.length; k++) {
    if (t.biome[k] === CB.abyss) continue;
    const j = t.at[k]!;
    const x = 16 * cx + (j & 15), y = (j >> 8) - 64, z = 16 * cz + ((j >> 4) & 15);
    if (!IN_MARGIN(wide, pick, pass, x, y, z) || IN_MARGIN(narrow, pick, pass, x, y, z)) continue;
    const b = BARRIER_AT(inp, dc, x, y, z);
    if (variants.some((v) => BARRIER_AT(AQUIFER_OF(v), marginDc(v), x, y, z) !== b)) return true;
  }
  return false;
}

/** The figures of an aquifer leaf's witness search: the deciding column, the draws taken, the columns examined and hashed. */
export interface AquiferWitnessScan { readonly via: string | null; readonly draws: number; readonly examined: number; readonly checks: number }

function aquiferWitnessOf(base: GenContext, info: LeafInfo, variants: readonly GenContext[], skip: readonly LivenessColumn[], baseHash: BaseHash): AquiferWitnessScan {
  const stage = stageOf(info);
  const wants = aquiferWants(info.path, [base, ...variants]);
  const margin = info.path === 'aquifer.abyssMargin';
  const ms = [base, ...variants].map((c) => c.params.aquifer.abyssMargin);
  const mLo = Math.min(...ms), mHi = Math.max(...ms);
  const inp = PICKER_OF(base);
  const pts = POINTS(AQUIFER_STREAM, AQUIFER_DRAWS);
  const seen = new Set<number>(skip.map((c) => (c.cx + 32768) * 65536 + (c.cz + 32768)));
  let examined = 0, checks = 0, n = 0;
  for (; n < AQUIFER_DRAWS && examined < AQUIFER_EXAMINED && checks < AQUIFER_CHECKS; n++) {
    const cx = Math.floor(pts.x[n]! / 16);
    const cz = Math.floor(pts.z[n]! / 16);
    const key = (cx + 32768) * 65536 + (cz + 32768);
    if (seen.has(key)) continue;
    seen.add(key);
    // The margin's steps move it only in a lateral band around the abyss box: a column with no position in the band
    // between the base's and the steps' m is not examined (no T generated); an examined one is hashed only when a step
    // moves one of its barriers (`marginMoves`).
    if (margin) {
      FILL_PASS(inp, BUILD(base, cx, cz, BIOME_SAMPLE), BASE_PASS);
      if (!marginBand(inp, BASE_PASS, mLo, mHi)) continue;
    }
    examined++;
    const t = taggedColumn(base, cx, cz);
    if (!wants(t)) continue;
    if (margin && !marginMoves(base, variants, inp, BASE_PASS, t, cx, cz)) continue;
    checks++;
    const h = baseHash(stage, cx, cz);
    if (variants.some((v) => stageOutputHash(v, stage, cx, cz) !== h)) return { via: `aquifer witness column (${cx}, ${cz})`, draws: n + 1, examined, checks };
  }
  return { via: null, draws: n, examined, checks };
}

/**
 * An aquifer leaf's bounded witness search (SP7a Task 13) over the columns not in `skip`: the deciding column
 * (`aquifer witness column (cx, cz)`) or null, with the draws taken and the columns examined and hashed (see
 * `AQUIFER_STREAM`, `aquiferWants`).
 */
export function aquiferWitness(base: GenContext, path: string, skip: readonly LivenessColumn[] = []): AquiferWitnessScan {
  const info = leafInfo(path);
  if (!isAquiferLeaf(path)) throw new Error(`${path} is not an aquifer leaf`);
  return aquiferWitnessOf(base, info, variantContexts(base, info), skip, baseHasher(base));
}

// ---------------------------------------------------------------- the springs' leaves' witness (SP7a Task 19)

/** The accepted springs of base T columns per kind (water, island, lava) by chunk key, per base (shared by the leaves of one U2 run). */
const SPRING_MEMO = new WeakMap<GenContext, Map<number, Uint8Array>>();
const SPRING_LIST = NEW_SPRING_LIST();

/** The number of springs of kind byte `kind` `base`'s springs step accepts in column (cx, cz) (`terrainSpringsDebug`, memoised per base). */
function baseSprings(base: GenContext, cx: number, cz: number, kind: number): number {
  let byBase = SPRING_MEMO.get(base);
  if (byBase === undefined) { byBase = new Map(); SPRING_MEMO.set(base, byBase); }
  const key = (cx + 32768) * 65536 + (cz + 32768);
  let n = byBase.get(key);
  if (n === undefined) {
    SPRINGS_OF(base, cx, cz, SPRING_LIST);
    n = new Uint8Array(3);
    for (let k = 0; k < SPRING_LIST.n; k++) n[SPRING_LIST.kind[k]!]!++;
    byBase.set(key, n);
  }
  return n[kind]!;
}

/** The figures of a springs leaf's witness search: the deciding column, the draws taken, the columns examined and hashed. */
export interface SpringWitnessScan { readonly via: string | null; readonly draws: number; readonly examined: number; readonly checks: number }

function springWitnessOf(base: GenContext, info: LeafInfo, variants: readonly GenContext[], skip: readonly LivenessColumn[], baseHash: BaseHash): SpringWitnessScan {
  return scanOnce(base, skip, info.path, () => springWitnessSearch(base, info, variants, skip, baseHash));
}

function springWitnessSearch(base: GenContext, info: LeafInfo, variants: readonly GenContext[], skip: readonly LivenessColumn[], baseHash: BaseHash): SpringWitnessScan {
  const stage = stageOf(info);
  const pts = POINTS(SPRING_STREAM, SPRING_DRAWS);
  const seen = new Set<number>(skip.map((c) => (c.cx + 32768) * 65536 + (c.cz + 32768)));
  let examined = 0, checks = 0, n = 0;
  for (; n < SPRING_DRAWS && examined < SPRING_EXAMINED && checks < SPRING_CHECKS; n++) {
    const cx = Math.floor(pts.x[n]! / 16);
    const cz = Math.floor(pts.z[n]! / 16);
    const key = (cx + 32768) * 65536 + (cz + 32768);
    if (seen.has(key)) continue;
    seen.add(key);
    // The mountain prefilter: a lattice reaching SPRING_LAND_Y with a relief of SPRING_RELIEF (no T generated otherwise).
    const off = BUILD(base, cx, cz, BIOME_SAMPLE).f.offset;
    let hi = -Infinity, lo = Infinity;
    for (let k = 0; k < 49; k++) { const v = off[k]!; if (v > hi) hi = v; if (v < lo) lo = v; }
    if (hi < SPRING_LAND_Y || hi - lo < SPRING_RELIEF) continue;
    examined++;
    if (baseSprings(base, cx, cz, WATER_KIND) === 0) continue;
    checks++;
    const h = baseHash(stage, cx, cz);
    if (variants.some((v) => stageOutputHash(v, stage, cx, cz) !== h)) return { via: `mountain witness column (${cx}, ${cz})`, draws: n + 1, examined, checks };
  }
  return { via: null, draws: n, examined, checks };
}

/**
 * A springs leaf's bounded mountain witness search (SP7a Task 19) over the columns not in `skip`: the deciding column
 * (`mountain witness column (cx, cz)`) or null, with the draws taken and the columns examined and hashed (see
 * `SPRING_STREAM`).
 */
export function springWitness(base: GenContext, path: string, skip: readonly LivenessColumn[] = []): SpringWitnessScan {
  const info = leafInfo(path);
  if (!isSpringLeaf(path)) throw new Error(`${path} is not a springs leaf`);
  return springWitnessOf(base, info, variantContexts(base, info), skip, baseHasher(base));
}

function islandSpringWitnessOf(fb: GenContext, info: LeafInfo, variants: readonly GenContext[], skip: readonly LivenessColumn[], baseHash: BaseHash): SpringWitnessScan {
  return scanOnce(fb, skip, info.path, () => islandSpringWitnessSearch(fb, info, variants, skip, baseHash));
}

function islandSpringWitnessSearch(fb: GenContext, info: LeafInfo, variants: readonly GenContext[], skip: readonly LivenessColumn[], baseHash: BaseHash): SpringWitnessScan {
  const stage = stageOf(info);
  const pts = POINTS(ISLAND_SPRING_STREAM, ISLAND_SPRING_DRAWS);
  const seen = new Set<number>(skip.map((c) => (c.cx + 32768) * 65536 + (c.cz + 32768)));
  let examined = 0, checks = 0, n = 0;
  for (; n < ISLAND_SPRING_DRAWS && examined < ISLAND_SPRING_EXAMINED && checks < ISLAND_SPRING_CHECKS; n++) {
    const cx = Math.floor(pts.x[n]! / 16);
    const cz = Math.floor(pts.z[n]! / 16);
    const key = (cx + 32768) * 65536 + (cz + 32768);
    if (seen.has(key)) continue;
    seen.add(key);
    // The island prefilter: an islandMask above 0 on the lattice (no T generated otherwise).
    const m = BUILD(fb, cx, cz, BIOME_SAMPLE).f.islandMask;
    let island = false;
    for (let k = 0; k < 49; k++) if (m[k]! > 0) { island = true; break; }
    if (!island) continue;
    examined++;
    if (baseSprings(fb, cx, cz, ISLAND_KIND) === 0) continue;
    checks++;
    const h = baseHash(stage, cx, cz);
    if (variants.some((v) => stageOutputHash(v, stage, cx, cz) !== h)) return { via: `island witness column (${cx}, ${cz})`, draws: n + 1, examined, checks };
  }
  return { via: null, draws: n, examined, checks };
}

/**
 * An island springs leaf's bounded island witness search (SP7a Task 20) on the floating_islands base of `base`, over
 * the columns not in `skip`: the deciding column (`island witness column (cx, cz)`) or null, with the draws taken and
 * the columns examined and hashed (see `ISLAND_SPRING_STREAM`).
 */
export function islandSpringWitness(base: GenContext, path: string, skip: readonly LivenessColumn[] = []): SpringWitnessScan {
  const info = leafInfo(path);
  if (!isIslandSpringLeaf(path)) throw new Error(`${path} is not an island springs leaf`);
  const { fb, hash } = floatingOf(base);
  return islandSpringWitnessOf(fb, info, variantContexts(fb, info), skip, hash);
}

function lavaSpringWitnessOf(base: GenContext, info: LeafInfo, variants: readonly GenContext[], skip: readonly LivenessColumn[], baseHash: BaseHash): SpringWitnessScan {
  return scanOnce(base, skip, info.path, () => lavaSpringWitnessSearch(base, info, variants, skip, baseHash));
}

function lavaSpringWitnessSearch(base: GenContext, info: LeafInfo, variants: readonly GenContext[], skip: readonly LivenessColumn[], baseHash: BaseHash): SpringWitnessScan {
  const stage = stageOf(info);
  const inp = PICKER_OF(base);
  const pts = POINTS(LAVA_SPRING_STREAM, LAVA_SPRING_DRAWS);
  const seen = new Set<number>(skip.map((c) => (c.cx + 32768) * 65536 + (c.cz + 32768)));
  let examined = 0, checks = 0, n = 0;
  for (; n < LAVA_SPRING_DRAWS && examined < LAVA_SPRING_EXAMINED && checks < LAVA_SPRING_CHECKS; n++) {
    const cx = Math.floor(pts.x[n]! / 16);
    const cz = Math.floor(pts.z[n]! / 16);
    const key = (cx + 32768) * 65536 + (cz + 32768);
    if (seen.has(key)) continue;
    seen.add(key);
    // The abyss prefilter: the base picker gives the abyss on the column's grid (no T generated otherwise).
    FILL_PASS(inp, BUILD(base, cx, cz, BIOME_SAMPLE), BASE_PASS);
    if (!gridHolds(inp, 1 << CB.abyss, cx, cz)) continue;
    examined++;
    if (baseSprings(base, cx, cz, LAVA_KIND) === 0) continue;
    checks++;
    const h = baseHash(stage, cx, cz);
    if (variants.some((v) => stageOutputHash(v, stage, cx, cz) !== h)) return { via: `abyss witness column (${cx}, ${cz})`, draws: n + 1, examined, checks };
  }
  return { via: null, draws: n, examined, checks };
}

/**
 * A lava springs leaf's bounded abyss witness search (SP7a Task 21) over the columns not in `skip`: the deciding column
 * (`abyss witness column (cx, cz)`) or null, with the draws taken and the columns examined and hashed (see
 * `LAVA_SPRING_STREAM`).
 */
export function lavaSpringWitness(base: GenContext, path: string, skip: readonly LivenessColumn[] = []): SpringWitnessScan {
  const info = leafInfo(path);
  if (!isLavaSpringLeaf(path)) throw new Error(`${path} is not a lava springs leaf`);
  return lavaSpringWitnessOf(base, info, variantContexts(base, info), skip, baseHasher(base));
}

// ---------------------------------------------------------------- the ores' and the lava lakes' leaves (SP8b1 Task 22b)

/** By surface biome id: the chance of a lava lake per chunk at `lavaLakes.amount` 1. */
const LAKE_CHANCE_OF: ReadonlyMap<number, number> = new Map(Object.entries(LAKE_CHANCES).map(([name, c]) => [BIOME_ID(name as SurfaceBiome), c]));
const GREATEST_LAKE_CHANCE = Math.max(...LAKE_CHANCE_OF.values());
const CENTRES = new Float64Array(16);

/**
 * Whether column (cx, cz) has a place for a feature leaf to act, told without running T: for `lavaLakes.amount`, the
 * chunk's draw lies between `lo` and `hi` (the least and the greatest amount of `base` and the steps) times the chance
 * of the biome at one of its outlines' centres; for ruby's leaves, the biome at the chunk's centre is badlands; for the
 * mountain iron, the offset lattice reaches `UPPER_IRON_Y`; any column for the other ores.
 */
function featureSite(base: GenContext, path: string, lo: number, hi: number, cx: number, cz: number): boolean {
  if (!isSitedLeaf(path)) return true;
  const s = BUILD(base, cx, cz, SAMPLE);
  if (path === UPPER_IRON_PATH) return s.f.offset.some((y) => y >= UPPER_IRON_Y);
  if (RUBY_PATHS.has(path)) return READ_BIOME(s, base, 16 * cx + 8, 16 * cz + 8) === BADLANDS_ID;
  const draw = LAKE_DRAW(base.seed, cx, cz);
  LAKE_CENTRES(base.seed, cx, cz, CENTRES);
  for (let k = 0; k < 16; k += 2) {
    const chance = LAKE_CHANCE_OF.get(READ_BIOME(s, base, 16 * cx + Math.floor(CENTRES[k]!), 16 * cz + Math.floor(CENTRES[k + 1]!))) ?? 0;
    if (draw >= lo * chance && draw < hi * chance) return true;
  }
  return false;
}

/** The figures of a feature leaf's witness search: the deciding column, the draws taken, the columns examined and hashed. */
export type FeatureWitnessScan = SpringWitnessScan;

function featureWitnessOf(base: GenContext, info: LeafInfo, variants: readonly GenContext[], skip: readonly LivenessColumn[], baseHash: BaseHash): FeatureWitnessScan {
  const stage = stageOf(info);
  const amounts = [base, ...variants].map((c) => c.params.lavaLakes.amount);
  const lo = Math.min(...amounts), hi = Math.max(...amounts);
  const pts = POINTS(FEATURE_STREAM, FEATURE_DRAWS);
  const seen = new Set<number>(skip.map((c) => (c.cx + 32768) * 65536 + (c.cz + 32768)));
  let examined = 0, checks = 0, n = 0;
  for (; n < FEATURE_DRAWS && checks < FEATURE_CHECKS; n++) {
    const cx = Math.floor(pts.x[n]! / 16);
    const cz = Math.floor(pts.z[n]! / 16);
    const key = (cx + 32768) * 65536 + (cz + 32768);
    if (seen.has(key)) continue;
    seen.add(key);
    // Most chunks have no lake at any amount tried: told by the draw alone, no ColumnSample built.
    if (info.path === LAKES_AMOUNT_PATH && LAKE_DRAW(base.seed, cx, cz) >= hi * GREATEST_LAKE_CHANCE) continue;
    examined++;
    if (!featureSite(base, info.path, lo, hi, cx, cz)) continue;
    checks++;
    const h = baseHash(stage, cx, cz);
    if (variants.some((v) => stageOutputHash(v, stage, cx, cz) !== h)) return { via: `feature witness column (${cx}, ${cz})`, draws: n + 1, examined, checks };
  }
  return { via: null, draws: n, examined, checks };
}

/**
 * The bounded witness search of a leaf of the ores or the lava lakes (SP8b1 Task 22b), over the columns not in `skip`:
 * the deciding column (`feature witness column (cx, cz)`) or null, with the draws taken and the columns examined and
 * hashed (see `FEATURE_STREAM`).
 */
export function featureWitness(base: GenContext, path: string, skip: readonly LivenessColumn[] = []): FeatureWitnessScan {
  const info = leafInfo(path);
  if (!isFeatureLeaf(path)) throw new Error(`${path} is not a leaf of the ores or the lava lakes`);
  return featureWitnessOf(base, info, variantContexts(base, info), skip, baseHasher(base));
}

/**
 * The verdict of a leaf of the ores or the lava lakes: the class columns a `terrain` leaf is tried on, but for a leaf
 * with a place of its own to look for (`isSitedLeaf`), then `featureWitness`'s search.
 */
function decideFeature(base: GenContext, info: LeafInfo, columns: readonly LivenessColumn[], baseHash: BaseHash): LivenessResult {
  const stage = stageOf(info);
  const variants = variantContexts(base, info);
  const tried = isSitedLeaf(info.path) ? [] : columns.filter((c) => TERRAIN_CLASSES.includes(c.cls));
  const hit = tried.find((c) => variants.some((v) => stageOutputHash(v, stage, c.cx, c.cz) !== baseHash(stage, c.cx, c.cz)));
  if (hit !== undefined) return { path: info.path, live: true, via: `${hit.cls} column (${hit.cx}, ${hit.cz})`, cls: hit.cls };
  const { via } = featureWitnessOf(base, info, variants, tried, baseHash);
  return { path: info.path, live: via !== null, via, cls: via !== null ? null : intendedClass(info.path) };
}

// ---------------------------------------------------------------- the depth-band leaves' witnesses (SP6a Task 8)

/** A depth-band leaf's family, end and stream, or null for any other path. */
function bandOf_(path: string): { readonly family: BandFamily; readonly end: 'minY' | 'maxY' } | null {
  const m = BAND_LEAF.exec(path);
  return m === null ? null : { family: m[1] as BandFamily, end: m[2] as 'minY' | 'maxY' };
}

/**
 * The y window of a depth-band leaf's witness at `base` (ruling P3/P4): every voxel whose value a step of the leaf can
 * change. A maxY v with steps S changes the cap at the corners above min(v, S), a minY at those below max(v, S); a
 * corner acts on the voxels of the cells touching it, so the window reaches 7 blocks further, clipped to y −63 … 319.
 */
export function bandWindow(base: GenContext, path: string): readonly [number, number] {
  const b = bandOf_(path);
  if (b === null) throw new Error(`${path} is not a depth-band leaf`);
  const v = GET(base.params, path) as number;
  const steps = perturbations(leafInfo(path), v) as number[];
  return b.end === 'maxY'
    ? [Math.max(FILL_LO, Math.min(v, ...steps) - BAND_MARGIN), FILL_HI]
    : [FILL_LO, Math.min(FILL_HI, Math.max(v, ...steps) + BAND_MARGIN)];
}

/**
 * The cheap prefilter of spaghetti 2D's window (exact, at the 25 quart corners of the column): its layer term
 * (|layerAmp·Nel + yGrad(y)| + tm)³ is open (< 0) only where |layerAmp·Nel + 8 − (y + 64)/8| < thickness +
 * 0.35·clampSigma(Nthk), and a voxel is air only in a cell with an open corner, so the column can hold its air in
 * [lo, hi] only if a corner's open y range, widened by a cell (8), meets the window.
 */
function layerMeets(base: GenContext, dc: DensityContext, cx: number, cz: number, lo: number, hi: number): boolean {
  const p = base.params.caves.spaghetti2d;
  const nel = dc.noises('spag2dElevation');
  if (nel === undefined) throw new Error('no cave noise spag2dElevation');
  const w = p.thickness + 0.35 * base.params.caves.noises.spag2dThickness.clampSigma;
  for (let j = 0; j <= 4; j++) {
    for (let i = 0; i <= 4; i++) {
      const c = p.layerAmp * nel.z2(16 * cx + 4 * i, 16 * cz + 4 * j) + 8;
      const yLo = 8 * (c - w) - 64 - 8, yHi = 8 * (c + w) - 64 + 8;
      if (yHi >= lo && yLo <= hi) return true;
    }
  }
  return false;
}

/** Positions sampled for the rock test: the corner lattice (lx, lz ∈ {0, 4, 8, 12, 15}). */
const ROCK_LX: readonly number[] = [0, 4, 8, 12, 15];
/** |detailG| ≤ 4.5 at the defaults; −8 the `sky` gate's margin, so the rock test is a necessary condition. */
const ROCK_T = -8;

/**
 * A column's examination for the band witness (the density built): 0 where no corner-lattice voxel at a corner y in
 * [lo − 8, hi + 8] has a terrain tap above −8 (no pre-cave rock can lie in the window); else, per family tap, the
 * number of voxels of the window (every position, every y) the pre-cave density holds solid where the tap is ≤ 0.
 */
function examineBand(dc: DensityContext, cx: number, cz: number, lo: number, hi: number): ReadonlyMap<string, number> | null {
  dc.column(cx, cz);
  const c = dc.compiled;
  let rock = false;
  for (let k = 0; k <= 48 && !rock; k++) {
    const y = -64 + 8 * k;
    if (y < lo - 8 || y > hi + 8 || y > FILL_HI) continue;
    for (const lz of ROCK_LX) for (const lx of ROCK_LX) if (c.tapFn('terrain', lx, y, lz) > ROCK_T) { rock = true; break; }
  }
  if (!rock) return null;
  const taps = Object.values(BAND_TAP);
  const air = new Map<string, number>(taps.map((t) => [t, 0]));
  for (let y = hi; y >= lo; y--) {
    for (let lz = 0; lz < 16; lz++) {
      for (let lx = 0; lx < 16; lx++) {
        if (!(c.tapFn('precave', lx, y, lz) > 0)) continue;
        for (const t of taps) if (c.tapFn(t, lx, y, lz) <= 0) air.set(t, air.get(t)! + 1);
      }
    }
  }
  return air;
}

/** Examinations by draw, per base, stream and window (shared by the leaves of one U2 run: one window serves several). */
const BAND_MEMO = new WeakMap<GenContext, Map<string, (ReadonlyMap<string, number> | null | undefined)[]>>();

/** The figures of a band leaf's witness search: the deciding column, the draws taken, the columns examined and hashed, the y span searched. */
export interface BandWitnessScan {
  readonly via: string | null;
  readonly draws: number;
  readonly examined: number;
  readonly checks: number;
  readonly span: readonly [number, number];
}

function bandWitnessOf(base: GenContext, info: LeafInfo, variants: readonly GenContext[], skip: readonly LivenessColumn[], baseHash: BaseHash, label: string): BandWitnessScan {
  const b = bandOf_(info.path)!;
  const stage = stageOf(info);
  const span = bandWindow(base, info.path);
  const [lo, hi] = span;
  const tap = BAND_TAP[b.family];
  const stream = BAND_STREAM[b.end];
  const pts = POINTS(stream, BAND_DRAWS);
  let byBase = BAND_MEMO.get(base);
  if (byBase === undefined) { byBase = new Map(); BAND_MEMO.set(base, byBase); }
  const key = `${stream}|${lo}|${hi}`;
  let memo = byBase.get(key);
  if (memo === undefined) { memo = []; byBase.set(key, memo); }
  const dc = CREATE_DENSITY(base);
  const seen = new Set<number>(skip.map((c) => (c.cx + 32768) * 65536 + (c.cz + 32768)));
  let examined = 0, checks = 0, n = 0;
  for (; n < BAND_DRAWS && examined < BAND_EXAMINED && checks < BAND_CHECKS; n++) {
    const cx = Math.floor(pts.x[n]! / 16);
    const cz = Math.floor(pts.z[n]! / 16);
    const key2 = (cx + 32768) * 65536 + (cz + 32768);
    if (seen.has(key2)) continue;
    seen.add(key2);
    if (b.family === 'spaghetti2d' && !layerMeets(base, dc, cx, cz, lo, hi)) continue;
    examined++;
    let air = memo[n];
    if (air === undefined) { air = examineBand(dc, cx, cz, lo, hi); memo[n] = air; }
    if (air === null || air.get(tap)! === 0) continue;
    checks++;
    const h = baseHash(stage, cx, cz);
    if (variants.some((v) => stageOutputHash(v, stage, cx, cz) !== h)) return { via: `${label} (${cx}, ${cz})`, draws: n + 1, examined, checks, span };
  }
  return { via: null, draws: n, examined, checks, span };
}

const AMPLIFIED_MEMO = new WeakMap<GenContext, { readonly ab: GenContext; readonly hash: BaseHash }>();
/** The amplified base of `base` (ruling P3), `base`'s params with the amplified profile's overlay, and its hasher (one per base). */
function amplifiedOf(base: GenContext): { readonly ab: GenContext; readonly hash: BaseHash } {
  let m = AMPLIFIED_MEMO.get(base);
  if (m === undefined) {
    const r = APPLY(SCHEMA_, base.params, PROFILES_.amplified.overlay);
    if (!r.ok) throw new Error(`U2: the amplified overlay is invalid: ${r.issues.map((i) => `${i.path} ${i.code}`).join(', ')}`);
    const ab = CREATE(base.seed, r.value);
    m = { ab, hash: baseHasher(ab) };
    AMPLIFIED_MEMO.set(base, m);
  }
  return m;
}

/**
 * A depth-band leaf's bounded witness search (SP6a Task 8; rulings P3, P4, R5) over the columns not in `skip`, on
 * `base`: up to 32,768 draws of its stream (`sp6a.liveness.mountain` for a maxY, `sp6a.liveness.floor` for a minY;
 * spaghetti 2D's draws first pass `layerMeets`), up to 2,048 columns examined (the density built; a column whose
 * corner lattice shows no pre-cave rock near the window is skipped) and 64 T columns hashed: the first column where
 * the family carves pre-cave rock inside the step's window (`bandWindow`) and a step of the leaf changes the T column
 * is the witness (`witness column (cx, cz)`), else null.
 */
export function bandWitness(base: GenContext, path: string, skip: readonly LivenessColumn[] = []): BandWitnessScan {
  const info = leafInfo(path);
  if (!isBandLeaf(path)) throw new Error(`${path} is not a depth-band leaf`);
  return bandWitnessOf(base, info, variantContexts(base, info), skip, baseHasher(base), 'witness column');
}

/** As `bandWitness`, on the amplified base of `base` with no columns skipped (ruling P3; `amplified witness column (cx, cz)`). */
export function amplifiedBandWitness(base: GenContext, path: string): BandWitnessScan {
  const info = leafInfo(path);
  if (!AMPLIFIED_BAND.has(path)) throw new Error(`${path} is not decided on an amplified base`);
  const { ab, hash } = amplifiedOf(base);
  return bandWitnessOf(ab, info, variantContexts(ab, info), [], hash, 'amplified witness column');
}

// ---------------------------------------------------------------- the island cap's witness (SP6a Task 9)

const FLOATING_MEMO = new WeakMap<GenContext, { readonly fb: GenContext; readonly hash: BaseHash }>();
/** The floating_islands base of `base`: `base`'s params with the floating_islands profile's overlay, and its hasher. */
function floatingOf(base: GenContext): { readonly fb: GenContext; readonly hash: BaseHash } {
  let m = FLOATING_MEMO.get(base);
  if (m === undefined) {
    const r = APPLY(SCHEMA_, base.params, PROFILES_.floating_islands.overlay);
    if (!r.ok) throw new Error(`U2: the floating_islands overlay is invalid: ${r.issues.map((i) => `${i.path} ${i.code}`).join(', ')}`);
    const fb = CREATE(base.seed, r.value);
    m = { fb, hash: baseHasher(fb) };
    FLOATING_MEMO.set(base, m);
  }
  return m;
}

/** Whether the pre-cave density of `dc`'s current column holds rock at some y ≥ `from` (the `precave` tap > 0). */
function preCaveTopAtLeast(dc: DensityContext, from: number): boolean {
  const c = dc.compiled;
  for (let y = FILL_HI; y >= from; y--) {
    for (let lz = 0; lz < 16; lz++) for (let lx = 0; lx < 16; lx++) if (c.tapFn('precave', lx, y, lz) > 0) return true;
  }
  return false;
}

/** Noise-cave air of `dc`'s current column in y lo … hi: voxels the pre-cave density holds solid where the root is ≤ 0. */
function caveAirIn(dc: DensityContext, lo: number, hi: number): number {
  const c = dc.compiled;
  let n = 0;
  for (let y = lo; y <= hi; y++) {
    for (let lz = 0; lz < 16; lz++) for (let lx = 0; lx < 16; lx++) if (c.tapFn('precave', lx, y, lz) > 0 && !(c.voxelFn(lx, y, lz) > 0)) n++;
  }
  return n;
}

/** The figures of capTop's witness search: the deciding column, the draws taken, the columns examined and hashed. */
export interface CapTopWitnessScan { readonly via: string | null; readonly draws: number; readonly examined: number; readonly checks: number }

function capTopWitnessOf(fb: GenContext, info: LeafInfo, variants: readonly GenContext[], baseHash: BaseHash): CapTopWitnessScan {
  const stage = stageOf(info);
  const pts = POINTS(CAP_STREAM, CAP_DRAWS);
  const dc = CREATE_DENSITY(fb);
  const vdc = variants.map((v) => CREATE_DENSITY(v));
  const seen = new Set<number>();
  let examined = 0, checks = 0, n = 0;
  for (; n < CAP_DRAWS && examined < CAP_EXAMINED && checks < CAP_CHECKS; n++) {
    const cx = Math.floor(pts.x[n]! / 16);
    const cz = Math.floor(pts.z[n]! / 16);
    const key = (cx + 32768) * 65536 + (cz + 32768);
    if (seen.has(key)) continue;
    seen.add(key);
    const off = BUILD(fb, cx, cz, SAMPLE).f.offset;
    let high = false;
    for (let j = 0; j <= 4 && !high; j++) for (let i = 0; i <= 4; i++) if (off[LATTICE(i, j)]! >= CAP_OFFSET) { high = true; break; }
    if (!high) continue;
    examined++;
    dc.column(cx, cz);
    if (!preCaveTopAtLeast(dc, CAP_TOP_MIN) || caveAirIn(dc, CAP_AIR_LO, CAP_AIR_HI) > 0) continue;
    let open = false;
    for (const v of vdc) {
      v.column(cx, cz);
      if (caveAirIn(v, CAP_AIR_LO, CAP_AIR_HI) > 0) { open = true; break; }
    }
    if (!open) continue;
    checks++;
    const h = baseHash(stage, cx, cz);
    if (variants.some((v) => stageOutputHash(v, stage, cx, cz) !== h)) return { via: `floating_islands witness column (${cx}, ${cz})`, draws: n + 1, examined, checks };
  }
  return { via: null, draws: n, examined, checks };
}

/**
 * `caves.limits.capTop`'s bounded witness search (SP6a Task 9) on the floating_islands base of `base` (capTop 180):
 * the deciding column (`floating_islands witness column (cx, cz)`) or null, with the draws taken and the columns
 * examined and hashed (see `CAP_STREAM`).
 */
export function capTopWitness(base: GenContext): CapTopWitnessScan {
  const info = leafInfo(CAP_TOP_PATH);
  const { fb, hash } = floatingOf(base);
  return capTopWitnessOf(fb, info, variantContexts(fb, info), hash);
}

/** The figures of the lake roof's witness search: the deciding column, the spiral cells visited, the columns hashed. */
export interface LakeRoofWitnessScan { readonly via: string | null; readonly cells: number; readonly checks: number }

function lakeRoofWitnessOf(base: GenContext, info: LeafInfo, variants: readonly GenContext[], skip: readonly LivenessColumn[], baseHash: BaseHash): LakeRoofWitnessScan {
  const stage = stageOf(info);
  const seen = new Set<number>(skip.map((c) => (c.cx + 32768) * 65536 + (c.cz + 32768)));
  let cells = 0, checks = 0;
  let via: string | null = null;
  someSpiralCell(LAKE_ROOF_CELLS, (i, j) => {
    cells++;
    const cell = CELL(base, i, j);
    if (!cell.enabled) return false;
    const cx = Math.floor(cell.cx / 16);
    const cz = Math.floor(cell.cz / 16);
    const key = (cx + 32768) * 65536 + (cz + 32768);
    if (seen.has(key)) return false;
    seen.add(key);
    checks++;
    const h = baseHash(stage, cx, cz);
    if (variants.some((v) => stageOutputHash(v, stage, cx, cz) !== h)) via = `lake witness cell (${i}, ${j}) → column (${cx}, ${cz})`;
    return via !== null || checks >= LAKE_ROOF_CHECKS;
  });
  return { via, cells, checks };
}

/**
 * The lake roof's `caves.limits.waterDepth` bounded witness search (SP7a Task 15, ruling P13) on `base` over the columns
 * not in `skip`: the deciding column (`lake witness cell (i, j) → column (cx, cz)`) or null, with the spiral cells
 * visited and the columns hashed (see `LAKE_ROOF_CELLS`).
 */
export function lakeRoofWitness(base: GenContext, skip: readonly LivenessColumn[] = []): LakeRoofWitnessScan {
  const info = leafInfo(WATER_DEPTH_PATH);
  return lakeRoofWitnessOf(base, info, variantContexts(base, info), skip, baseHasher(base));
}

/** The families each slot's column must hold (`caveFamilyCounts` > 0). */
const SLOT_FAMILIES: Readonly<Record<CaveSlot, readonly (keyof CaveFamilyCounts)[]>> = {
  caverns: ['entrances', 'cheese', 'pillars'],
  tunnels: ['spag3d', 'spag2d', 'noodle'],
};

/**
 * The cave class column of `base` for `slot` (SP6a spec §4; the default base): chunk columns of
 * `samplePoints('sp6a.liveness.caves', draws)` (x, z → the chunk holding them), the first that is a land column (SP2b's
 * `land` lattice test: no water within 64 blocks), on which the slot's cave families act (`caveFamilyCounts` > 0 for
 * each: entrances, cheese and pillars for `caverns`; spaghetti 3D, spaghetti 2D and the noodle for `tunnels`) and every
 * leaf of `leaves` (default `caveSlotLeaves(slot)`) changes the T column's output (SP3c's acceptance rule, as the island
 * column); null after `draws` draws (4096 in U2).
 */
export function caveColumn(base: GenContext, slot: CaveSlot = 'caverns', leaves: readonly LeafInfo[] = caveSlotLeaves(slot), draws = CAVE_DRAWS): LivenessColumn | null {
  const families = SLOT_FAMILIES[slot];
  const pts = POINTS(CAVE_STREAM, draws);
  const dc = CREATE_DENSITY(base);
  const threshold = base.params.caves.pillars.threshold;
  const baseHash = baseHasher(base);
  const variants = new Map<string, readonly GenContext[]>();
  const variantsOf = (info: LeafInfo): readonly GenContext[] => {
    let v = variants.get(info.path);
    if (v === undefined) { v = variantContexts(base, info); variants.set(info.path, v); }
    return v;
  };
  const seen = new Set<number>();
  const L = newLattice();
  for (let n = 0; n < draws; n++) {
    const cx = Math.floor(pts.x[n]! / 16);
    const cz = Math.floor(pts.z[n]! / 16);
    const key = (cx + 32768) * 65536 + (cz + 32768);
    if (seen.has(key)) continue;
    seen.add(key);
    if (!isLand(base, evalLattice(base, cx, cz, L), cx, cz)) continue;
    const f = caveFamilyCounts(dc, threshold, cx, cz);
    if (families.some((name) => f[name] === 0)) continue;
    const acts = (info: LeafInfo): boolean => {
      const stage = stageOf(info);
      const h = baseHash(stage, cx, cz);
      return variantsOf(info).some((v) => stageOutputHash(v, stage, cx, cz) !== h);
    };
    if (leaves.every(acts)) return { cx, cz, cls: 'cave' };
  }
  return null;
}

/** Cells of a square spiral from (0, 0): ring r ≥ 1 has 8r cells, from (−r, −r) along j = −r, then i = r, j = r, i = −r. */
function someSpiralCell(max: number, visit: (i: number, j: number) => boolean): boolean {
  if (visit(0, 0)) return true;
  let n = 1;
  for (let r = 1; n < max; r++) {
    for (let i = -r; i <= r && n < max; i++, n++) if (visit(i, -r)) return true;
    for (let j = 1 - r; j <= r && n < max; j++, n++) if (visit(r, j)) return true;
    for (let i = r - 1; i >= -r && n < max; i--, n++) if (visit(i, r)) return true;
    for (let j = r - 1; j > -r && n < max; j--, n++) if (visit(-r, j)) return true;
  }
  return false;
}

type BaseHash = (stage: OutputStage, cx: number, cz: number) => string;

/** Each base context's hasher (SP7c Task 35e, rulings R30: one per base, so the searches and verdicts of later calls read it too). */
const HASHER_MEMO = new WeakMap<GenContext, BaseHash>();

/** Memoised stage output hashes of the base context (shared by every leaf of one U2 run and every call on that base). */
function baseHasher(base: GenContext): BaseHash {
  let hasher = HASHER_MEMO.get(base);
  if (hasher === undefined) {
    const memo = new Map<string, string>();
    hasher = (stage, cx, cz) => {
      const key = `${stage}|${cx}|${cz}`;
      let h = memo.get(key);
      if (h === undefined) { h = stageOutputHash(base, stage, cx, cz); memo.set(key, h); }
      return h;
    };
    HASHER_MEMO.set(base, hasher);
  }
  return hasher;
}

function witnessOf(base: GenContext, info: LeafInfo, variants: readonly GenContext[], skip: readonly LivenessColumn[], baseHash: BaseHash): string | null {
  if (variants.length === 0) return null;
  const stage = stageOf(info);
  const changes = (cx: number, cz: number): boolean => {
    const h = baseHash(stage, cx, cz);
    return variants.some((v) => stageOutputHash(v, stage, cx, cz) !== h);
  };
  let found: string | null = null;
  if (isGate(info.path)) {
    const maxP = Math.max(base.params.lakes.p, ...variants.map((v) => v.params.lakes.p));
    someSpiralCell(WITNESS_CELLS, (i, j) => {
      if (cellRoll(base, i, j) >= maxP) return false;
      const cell = CELL(base, i, j);
      const probe = cellProbe(base, cell);
      const now = ELIGIBLE(probe, base.params.lakes);
      if (!variants.some((v) => ELIGIBLE(probe, v.params.lakes) !== now)) return false;
      const cx = Math.floor(cell.cx / 16);
      const cz = Math.floor(cell.cz / 16);
      if (!changes(cx, cz)) return false;
      found = `witness cell (${i}, ${j}) → column (${cx}, ${cz})`;
      return true;
    });
    return found;
  }
  const pts = POINTS(STREAM, STREAM_N);
  const seen = new Set<number>(skip.map((c) => (c.cx + 32768) * 65536 + (c.cz + 32768)));
  let tried = 0;
  for (let n = 0; n < STREAM_N && tried < WITNESS_COLUMNS; n++) {
    const cx = Math.floor(pts.x[n]! / 16);
    const cz = Math.floor(pts.z[n]! / 16);
    const key = (cx + 32768) * 65536 + (cz + 32768);
    if (seen.has(key)) continue;
    seen.add(key);
    tried++;
    if (changes(cx, cz)) return `witness column (${cx}, ${cz})`;
  }
  return null;
}

/**
 * The witness search of spec §7 for a leaf dead on the class columns. Lake-gate leaves: lake cells in a spiral
 * from (0, 0), up to 16 384, whose cellEligible differs between the base and a variant; the column holding the
 * cell centre is the witness if its hash changes, else the spiral goes on. Other leaves: the stream columns that
 * are not in `skip`, up to 2048. A spaghetti scale leaf: `scaleWitness` (ruling P5). Returns the deciding column's
 * description, or null.
 */
export function findWitness(base: GenContext, path: string, skip: readonly LivenessColumn[] = []): string | null {
  const info = leafInfo(path);
  if (isScaleLeaf(path)) return scaleWitnessOf(base, info, variantContexts(base, info), skip, baseHasher(base)).via;
  return witnessOf(base, info, variantContexts(base, info), skip, baseHasher(base));
}

function decide(base: GenContext, info: LeafInfo, columns: readonly LivenessColumn[], baseHash: BaseHash): LivenessResult {
  if (isFeatureLeaf(info.path)) return decideFeature(base, info, columns, baseHash);
  const stage = stageOf(info);
  const intended = intendedClass(info.path);
  const variants = variantContexts(base, info);
  const tried = stage === 'terrain' ? columns.filter((c) => TERRAIN_CLASSES.includes(c.cls) || (info.path === WATER_DEPTH_PATH && c.cls === 'basin')) : columns;
  const order = [...tried.filter((c) => c.cls === intended), ...tried.filter((c) => c.cls !== intended)];
  const hit = order.find((c) => variants.some((v) => stageOutputHash(v, stage, c.cx, c.cz) !== baseHash(stage, c.cx, c.cz)));
  if (hit !== undefined) return { path: info.path, live: true, via: `${hit.cls} column (${hit.cx}, ${hit.cz})`, cls: hit.cls };
  const w = stage !== 'terrain' ? witnessOf(base, info, variants, columns, baseHash)
    : isScaleLeaf(info.path) ? scaleWitnessOf(base, info, variants, columns, baseHash).via
      : isBandLeaf(info.path) ? bandVia(base, info, variants, columns, baseHash)
        : isCarverLeaf(info.path) ? carverWitnessOf(base, info, variants, columns, baseHash).via
          : isBiomeLeaf(info.path) ? biomeWitnessOf(base, info, variants, columns, baseHash).via
            : isCaveRuleNoise(info.path) ? caveRuleWitnessOf(base, info, variants, columns, baseHash).via
              : isAquiferLeaf(info.path) ? aquiferWitnessOf(base, info, variants, columns, baseHash).via
                : isIslandSpringLeaf(info.path) ? islandSpringVia(base, info, columns)
                : isLavaSpringLeaf(info.path) ? lavaSpringWitnessOf(base, info, variants, columns, baseHash).via
                : isSpringLeaf(info.path) ? springWitnessOf(base, info, variants, columns, baseHash).via
                : info.path === CAP_TOP_PATH ? capTopWitness(base).via
                  : info.path === WATER_DEPTH_PATH ? lakeRoofWitnessOf(base, info, variants, columns, baseHash).via : null;
  return w !== null ? { path: info.path, live: true, via: w, cls: null } : { path: info.path, live: false, via: null, cls: intended };
}

/** An island springs leaf's witness: on the floating_islands base of `base` (`floatingOf`), past `columns`. */
function islandSpringVia(base: GenContext, info: LeafInfo, columns: readonly LivenessColumn[]): string | null {
  const { fb, hash } = floatingOf(base);
  return islandSpringWitnessOf(fb, info, variantContexts(fb, info), columns, hash).via;
}

/** A depth-band leaf's witness: on `base`, then (cheese, spaghetti 3D, entrances maxY) on its amplified base (ruling P3). */
function bandVia(base: GenContext, info: LeafInfo, variants: readonly GenContext[], columns: readonly LivenessColumn[], baseHash: BaseHash): string | null {
  const w = bandWitnessOf(base, info, variants, columns, baseHash, 'witness column').via;
  if (w !== null || !AMPLIFIED_BAND.has(info.path)) return w;
  const { ab, hash } = amplifiedOf(base);
  return bandWitnessOf(ab, info, variantContexts(ab, info), [], hash, 'amplified witness column').via;
}

/**
 * One leaf's U2 verdict over `columns` (the class columns of `base`): its stage output hash on the class columns (the
 * intended class first; a `terrain` leaf only on the land, coast, surface, island and cave ones), then, except for a
 * `terrain` leaf, the witness search; a spaghetti scale leaf, a depth-band leaf, a carver leaf, a cave-biome leaf, a
 * rule-4 noise, an aquifer leaf, a springs leaf, `caves.limits.capTop` and `caves.limits.waterDepth` (`terrain` leaves)
 * have their own (ruling P5; Task 8's `bandWitness`; Task 27's `carverWitness`; SP6b Task 17's `biomeWitness`; SP6b
 * Task 22's `caveRuleWitness`; SP7a Task 13's `aquiferWitness`; SP7a Task 19's `springWitness`, Task 20's
 * `islandSpringWitness` on the floating_islands base, Task 21's `lavaSpringWitness`; Task 9's
 * `capTopWitness`; SP7a Task 15's `lakeRoofWitness`). The leaves of the ores and the lava lakes have theirs too
 * (SP8b1 Task 22b's `featureWitness`).
 * `caves.limits.waterDepth` is also tried on the basin class columns (ruling P13).
 */
export function leafLiveness(base: GenContext, path: string, columns: readonly LivenessColumn[]): LivenessResult {
  return decide(base, leafInfo(path), columns, baseHasher(base));
}

/**
 * The island class column of `base` (SP3e spec §5.6; a floating_islands base): chunk columns drawn from
 * `Xoshiro128(fnv1a32('U2.islands'))` uniform in [−2048, 2048)² (cx then cz), the first whose 7 × 7 lattice holds an
 * islandMask in (0, 1) and one ≥ 0.75, and on which every leaf of `leaves` changes its home-stage output (SP3c's
 * acceptance rule); null after `draws` draws (4096 in U2).
 */
export function islandColumn(base: GenContext, leaves: readonly LeafInfo[] = islandLeaves(), draws = ISLAND_DRAWS): LivenessColumn | null {
  const r = new Rng(FNV32(ISLAND_STREAM));
  const baseHash = baseHasher(base);
  const variants = new Map<string, readonly GenContext[]>();
  const variantsOf = (info: LeafInfo): readonly GenContext[] => {
    let v = variants.get(info.path);
    if (v === undefined) { v = variantContexts(base, info); variants.set(info.path, v); }
    return v;
  };
  for (let n = 0; n < draws; n++) {
    const cx = -ISLAND_RANGE + r.nextInt(2 * ISLAND_RANGE);
    const cz = -ISLAND_RANGE + r.nextInt(2 * ISLAND_RANGE);
    const m = BUILD(base, cx, cz, SAMPLE).f.islandMask;
    let edge = false;
    let core = false;
    for (let k = 0; k < 49; k++) {
      const v = m[k]!;
      if (v > 0 && v < 1) edge = true;
      if (v >= ISLAND_CORE) core = true;
    }
    if (!edge || !core) continue;
    const acts = (info: LeafInfo): boolean => {
      const stage = stageOf(info);
      const h = baseHash(stage, cx, cz);
      return variantsOf(info).some((v) => stageOutputHash(v, stage, cx, cz) !== h);
    };
    if (leaves.every(acts)) return { cx, cz, cls: 'island' };
  }
  return null;
}

/** One part of U2's leaves, `k` of `n` (SP7c spec §1, lever 1): `METRICS_U2_PART` 'k/n'. */
export interface U2Part { readonly k: number; readonly n: number }

/** `METRICS_U2_PART` as a part: null when unset or empty; 'k/n' with integers 0 ≤ k < n, n ≥ 2; anything else throws. */
export function parseU2Part(raw: string | undefined): U2Part | null {
  if (raw === undefined || raw === '') return null;
  const m = /^(\d+)\/(\d+)$/.exec(raw);
  const k = m === null ? NaN : Number(m[1]);
  const n = m === null ? NaN : Number(m[2]);
  if (!(n >= 2 && k >= 0 && k < n)) throw new Error(`METRICS_U2_PART '${raw}' is not k/n`);
  return { k, n };
}

/** The leaves three parts move out of part 1/2 (SP7e spec §16.1). */
const U2_MOVED_LEAVES = 20;

/**
 * `u2Leaves()`' paths in `n` parts balanced by `cost` (seconds per leaf; SP7c spec §1, lever 1), each part in
 * `u2Leaves()` order. Greedy longest-first: the island leaves are one unit (their summed cost; the islands base is built
 * only in the part holding them), every other leaf its own; a leaf missing from `cost` costs the table's median (a
 * partial table's fallback: `U2_COST` holds every leaf, pinned by `u2Parts.test.ts`). Units go by cost descending
 * (ties by first path ascending), each to the least-loaded part (ties to the lower k). More parts than units throws.
 * Three parts are a case of their own (SP7e spec §16.1): two CI jobs hold the halves, and only the one with 1/2 is over
 * its time, while the third has room for a few leaves, not for an equal share. So part 0 is 0/2 as it is, part 2 is
 * `U2_MOVED_LEAVES` leaves of 1/2 at even ranks of its non-island leaves by cost, the cheapest and the costliest among
 * them (one leaf holds almost half of 1/2's cost: a rule that skips it moves almost no time), and part 1 is what 1/2 keeps.
 */
export function u2PartLeaves(n: number, cost: Readonly<Record<string, number>> = U2_COST): readonly (readonly string[])[] {
  if (!(n >= 1) || n !== (n | 0)) throw new Error(`u2PartLeaves: ${n} parts`);
  const paths = u2Leaves().map((l) => l.path);
  const known = Object.values(cost).sort((a, b) => a - b);
  const mid = known.length >> 1;
  const median = known.length === 0 ? 1 : known.length % 2 === 1 ? known[mid]! : (known[mid - 1]! + known[mid]!) / 2;
  const costOf = (p: string): number => cost[p] ?? median;
  if (n === 3) {
    const [first, second] = u2PartLeaves(2, cost) as [readonly string[], readonly string[]];
    const byCost = second.filter((p) => !isIslandLeaf(p)).sort((a, b) => (costOf(a) - costOf(b)) || (a < b ? -1 : a > b ? 1 : 0));
    if (byCost.length < U2_MOVED_LEAVES) throw new Error(`u2PartLeaves: 3 parts need ${U2_MOVED_LEAVES} leaves in part 1/2`);
    const moved = new Set(Array.from({ length: U2_MOVED_LEAVES }, (_, i) => byCost[Math.round((i * (byCost.length - 1)) / (U2_MOVED_LEAVES - 1))]!));
    return [first, second.filter((p) => !moved.has(p)), second.filter((p) => moved.has(p))];
  }
  const islands = paths.filter(isIslandLeaf);
  const units: Array<{ readonly paths: readonly string[]; readonly cost: number }> = paths.filter((p) => !isIslandLeaf(p)).map((p) => ({ paths: [p], cost: costOf(p) }));
  if (islands.length > 0) units.push({ paths: islands, cost: islands.reduce((s, p) => s + costOf(p), 0) });
  // More parts than units would leave a part empty, whose U2 reads 0 (SP7c Task 2's review, minor 4).
  if (n > units.length) throw new Error(`u2PartLeaves: ${n} parts for ${units.length} units`);
  units.sort((a, b) => (b.cost - a.cost) || (a.paths[0]! < b.paths[0]! ? -1 : a.paths[0]! > b.paths[0]! ? 1 : 0));
  const load = new Array<number>(n).fill(0);
  const partOf = new Map<string, number>();
  for (const u of units) {
    let k = 0;
    for (let i = 1; i < n; i++) if (load[i]! < load[k]!) k = i;
    load[k]! += u.cost;
    for (const p of u.paths) partOf.set(p, k);
  }
  return Array.from({ length: n }, (_, k) => paths.filter((p) => partOf.get(p) === k));
}

/**
 * U2 for every leaf of `u2Leaves()`: live when a perturbation changes the leaf's stage output hash on a class
 * column (its intended class first) or on its witness. value = live leaves / those leaves. The islands leaves are
 * decided on `RESOLVE('floating_islands')` at its island class column (SP3e spec §5.6); none found: "no island column".
 * The cave class columns (SP6a spec §4, one per slot) join the class columns; none found for a slot with leaves: "no
 * cave column (<slot>)". The spaghetti scale leaves dead on the class columns are decided on their bounded witness
 * search (ruling P5), the depth-band leaves on their band witness, then (three maxY leaves) on the amplified base (P3),
 * the carver leaves on their carver witness (`carverWitness`, Task 27, ruling P18), the cave-biome leaves on their biome
 * witness (`biomeWitness`, SP6b Task 17), rule 4's noises on theirs (`caveRuleWitness`, SP6b Task 22), the aquifer
 * leaves on theirs (`aquiferWitness`, SP7a Task 13), the springs' leaves on their mountain witness (`springWitness`,
 * SP7a Task 19), the island springs' leaf on its island witness on the floating_islands base
 * (`islandSpringWitness`, SP7a Task 20), the lava springs' leaves on their abyss witness (`lavaSpringWitness`, SP7a
 * Task 21) and `caves.limits.capTop` on its floating_islands witness (`capTopWitness`,
 * Task 9). The leaves of the ores and the lava lakes are decided on their witness (`featureWitness`, SP8b1
 * Task 22b).
 * SP7c (its spec §1, lever 1): `part` k/n decides only the k-th of `u2PartLeaves(n)`, value = live / that part's leaves
 * (null: every leaf, as before). The class and cave class columns are built in every part, from every leaf, so each
 * verdict equals the whole run's; the islands base only in the part holding the island leaves. `onLeaf` is called
 * before (`done` false) and after (true) each leaf's verdict, so a caller can time the leaves (this module reads no
 * clock).
 */
export function u2(seedText = '42', part: U2Part | null = null, onLeaf: ((path: string, done: boolean) => void) | null = null): { readonly value: number; readonly results: readonly LivenessResult[] } {
  const base = CREATE(SEED(seedText), RESOLVE('default'));
  const caves: LivenessColumn[] = [];
  for (const slot of CAVE_SLOTS) {
    const leaves = caveSlotLeaves(slot);
    if (leaves.length === 0) continue;
    const cave = caveColumn(base, slot, leaves);
    if (cave === null) throw new Error(`U2: no cave column (${slot})`);
    caves.push(cave);
  }
  const columns = [...livenessColumns(base), ...caves];
  const baseHash = baseHasher(base);
  const chosen = part === null ? null : new Set(u2PartLeaves(part.n)[part.k]);
  const leaves = chosen === null ? u2Leaves() : u2Leaves().filter((l) => chosen.has(l.path));
  let decideIsland = (info: LeafInfo): LivenessResult => { throw new Error(`U2: ${info.path} has no islands base`); };
  if (leaves.some((l) => isIslandLeaf(l.path))) {
    const ib = CREATE(SEED(seedText), RESOLVE('floating_islands'));
    const col = islandColumn(ib, islandLeaves());
    if (col === null) throw new Error('U2: no island column');
    const ibHash = baseHasher(ib);
    decideIsland = (info) => decide(ib, info, [col], ibHash);
  }
  const results = leaves.map((info) => {
    onLeaf?.(info.path, false);
    const r = isIslandLeaf(info.path) ? decideIsland(info) : decide(base, info, columns, baseHash);
    onLeaf?.(info.path, true);
    return r;
  });
  const live = results.filter((r) => r.live).length;
  return { value: results.length > 0 ? live / results.length : 0, results };
}
