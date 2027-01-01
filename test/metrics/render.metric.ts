import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { expect, test } from 'vitest';
import {
  CAVE_FILM_KIND, MIN_Y, REVEAL_ALWAYS, REVEAL_NEVER, REVEAL_TICKS_LAVA, REVEAL_TICKS_WATER, caveBiomeOf,
} from '../../src/core/constants';
import { MEDIUM } from '../../src/core/params/graphicsPresets';
import { resolveProfile, type ProfileId } from '../../src/core/params/profiles';
import { seedFromInput } from '../../src/core/seed';
import { findSpawn } from '../../src/gen/column/spawn';
import { createGenContext } from '../../src/gen/context';
import { sp3eWindow, type Sp3ePreset } from '../../src/metrics/sp3eGoldens';
import { MESH_PASS_TRANSLUCENT, createMeshScratch, meshColumnPayload, type ColumnMeshPayload } from '../../src/mesh/column';
import { packRevealEntry, revealEntryIndex, revealEntryOffset, revealPairBit } from '../../src/core/revealEntry';
import { FLUID_KEY_DEPTH, FLUID_KEY_DROP, FLUID_KEY_LIGHT } from '../../src/mesh/fluid';
import { LAVA_LAYER, type MeshOptions } from '../../src/mesh/greedy';
import { PACK_LAYOUT, unpackFluid, unpackSolid } from '../../src/mesh/packing';
import { FLUID_WATER, hasFluid, NO_FLUID, packFluid, WATER_SOURCE } from '../../src/world/blocks/fluid';
import { AIR, DANDELION, FERN, GLASS, ICE, OAK_LEAVES, PASS, POPPY, SHORT_GRASS, STONE } from '../../src/world/blocks/index';
import { FACE_DOWN, FACE_UP, PASS_CUTOUT } from '../../src/world/blocks/kinds';
import { createStore } from '../../src/world/store/store';
import { meshColumnJob } from '../../src/workers/worldJobs';
import { caveSites } from '../harness/caveSites';
import { metricTest } from '../harness/metric';
import { bruteFaces, bruteXrayFaces, faceDiff, meshFaceCounts, PLANT_KEYS, revealFinalFaces, xrayFluidMismatches, xrayKeyFields } from '../harness/refs';
import { genRegion, regionView, type RegionView } from '../harness/region';
import { SETTLE_WINDOWS } from '../harness/settleWindows';
import { surfaceTopSplit, surfaceTopWaterCounts, type SurfaceTopSplit } from '../harness/water';
import {
  caveRegionAt, caveRegionHolds, crossingPairs, MIN_CROSSING_PAIRS, waterWindowAt, waterWindowFeatures, waterWindowHolds, type WaterWindowKind,
} from '../harness/windowScans';
import { nearestRank } from '../harness/zMetrics';

/**
 * The mesher's metrics R1, R2, R4 and R5 (SP4a spec §9.1, ruling P32), over the interior columns of each tier's
 * regions (R's columns with their four side neighbours in R, which `bruteFaces` needs):
 * - fast: one 6 × 6-column region of seed '42' (profile default) at the spawn (interior 4 × 4);
 * - quick: seeds '42' and '1' × 10 × 10 at each seed's spawn, plus a 10 × 10 region of seed '42' at amplified's and at
 *   floating_islands' golden windows (`sp3eWindow`: the 8 × 8 window grown by one ring, so its interior is the window:
 *   peaks, overhangs, the island shadow);
 * - full: eight seeds ('42', '1' … '7') at the spawn, plus the two preset windows;
 * - every tier: the cave region (SP6a spec §10.4), a 6 × 6 region of seed '42' (profile default) whose interior holds an
 *   entrance and a ravine across a chunk border. Candidate C(a, b) is the 6 × 6 region at chunk origin (4a − 1, 4b − 1),
 *   whose interior is the 4 × 4 chunks at (4a, 4b), taken in the rings of `ringCandidates` (`sp3eGoldens.ts`;
 *   r = 0, 1, …); it holds when, inside the interior, ≥ 8 pairs of face-adjacent voxels across a chunk border are both
 *   tagged entrance (`CAVE_KIND`, the store's tag) and ≥ 8 pairs both tagged ravine. The scan
 *   (`test/harness/windowScans.ts`' `scanCaveRegion`, with the predicate `crossingPairs`; seed '42') found C(0, 0) at
 *   ring 0 (30 entrance pairs, 129 ravine pairs; 34 and 129 after Task 38's tuning), fixed here (`CAVE_REGION`); the
 *   metric re-checks the predicate on the region it meshes (`.out/R1.json`: `caveEntrancePairs`, `caveRavinePairs`)
 *   and fails R1 if it no longer holds (an output-changing commit re-pins it by running the scan, ruling P37).
 * - every tier (SP7a spec §13.3, Task 33; rulings P42): the interiors of three of DT1's settle windows
 *   (`settleWindows.ts`: the cold coast with its spills, a flooded cave border and a spring's stream and fall, whose sea
 *   SP8b1 freezes; the water/lava contact with flowing lava's steps; SP8b1's warm coast, the same with open water), each
 *   the 8 × 8 region at chunk origin (6a − 1, 6b − 1), whose interior is the window's 6 × 6, for R1 with flowing water and
 *   lava (and R5 on quick and full);
 * - R5's water windows (SP7a spec §6.5, D27; Task 33): fast one coast window of 4 × 4 chunks (`R5_COAST_FAST`), quick
 *   and full a coast window and a lake window of 8 × 8 chunks (`R5_COAST`, `R5_LAKE`), each candidate V(a, b) the
 *   (n + 2) × (n + 2) region at chunk origin (na − 1, nb − 1) of interior n × n, found by `windowScans.ts`'
 *   `scanWaterWindow` at seed '42' and fixed here; the metric re-checks each window's predicate (`waterWindowHolds`)
 *   on the region it meshes (`.out/R5.json`: `coastSea`, `coastLand`, `coastFlowing`, `lakePositions`) and fails R5's
 *   test if it no longer holds (an output-changing commit re-pins it by running the scan).
 * R2 and R4 read the spawn, preset and cave regions only (their populations as before Task 33); R1 reads every region;
 * R5 reads its water windows, plus on quick and full every other region.
 * The spawn region places R's centre (cx0 + ⌊w/2⌋, cz0 + ⌊h/2⌋) on the spawn's column (`findSpawn`).
 * Each region is generated by `genRegion` upTo 'MESH' on 4 threads through the region cache (worker directory
 * `renderRegionWorker-<tier>`, ruling P33), meshed twice: with the Medium preset's options (AO, smooth light; what the
 * page renders) and with `{ao: false, smoothLight: false}` (a cache hit, meshed in process).
 * - R1 (gated): per interior column, category (opaque, water) and meshing, `meshFaceCounts`' unit-face keys merge-walked
 *   against `bruteFaces`' (ruling P32): `hiddenEmitted` counts mesh keys missing from brute plus every repeat after the
 *   first, `visibleMissing` brute keys missing from the mesh; both summed over both meshings. Both also count a hand-built
 *   column of what no generated region holds (`glassFixture`, SP8a spec §8: plants, leaves, glass and ice beside a spring's
 *   flow; a frozen patch), meshed revealing and static; the recorded counts leave it out. `xray` (SP6a spec §10.4):
 *   the X-ray rows' face keys (`meshFaceCounts`' `xray`, pass 3) against `bruteXrayFaces` (hollow voxels' walls and the
 *   surface film, with their kinds and cave biomes), the fixture's own film too, missing + extra (repeats counted)
 *   summed over both meshings;
 *   `xrayFaces` records the brute count. `xrayBiome` (SP6b spec §12.5, §7.1): each X-ray unit face of the mesh whose
 *   `biome` bits differ from the cave biome (bits 4-7 of the store's `cave` byte) at its hollow voxel, or a film face's
 *   from 0, summed over both meshings; `quadsXray` records the X-ray quads of the Medium meshing. `xrayFluid` (SP7a spec
 *   §10.1, §13.3): each X-ray unit face of the mesh whose `fluid` bits differ from the fluid type at its hollow voxel, or
 *   a film face's from 0 (`refs.ts`' `xrayFluidMismatches`), summed over both meshings; `xray` compares the walls'
 *   fluid too (the brute force's keys carry it).
 * - R2 (gated): opaque quads per visible opaque face (brute's keys), pooled over the interior columns: `quadsPerFaceAo`
 *   on the Medium meshing, `quadsPerFaceNoAo` on the other. Re-measured with caves (SP6a spec §10.4): the bounds stay
 *   unless the measurement misses them, which goes to the user.
 * - R4 (gated from SP8b1, on every tier): quads per interior column (opaque and water, the Medium meshing), `medianQuads` and
 *   `p95Quads` by nearest rank. The p95's bound is 4,000 on fast and full and 4,229 on quick, quick's own reading (the
 *   user's of 2026-12-31, the SP8b1 spec §6): the amplified window, whose own p95 is 6,601, is 24 % of quick's columns and
 *   10 % of full's.
 * - R5 (gated on quick and full from SP7b's checkpoint, Task 25: the larger of their readings rounded up to the next
 *   0.05, the user's Point 2 (a), SP7b spec §9.1, D25; 0.31 since SP8b1, the user's of 2026-12-31, its spec §6: ice covers
 *   the flat water, which merges best; fast recorded; the SP7a spec §6.5, §13.3, D27), on the Medium
 *   meshing over R5's regions' interior columns, pooled; a ratio over no faces reads 0:
 *   `waterQuadsPerFace`, water quads on top faces of surface voxels over the distinct surface top faces
 *   (`water.ts`' `surfaceTopWaterCounts`: a surface voxel holds water with no water above; `waterQuads`, `waterFaces`);
 *   sloped tops are in the ratio and recorded apart (`slopedQuads`, `slopedShare` their share of `waterQuads`). The
 *   split (the measuring task's, §6.5): `allFacesQuadsPerFace`, the definition before Task 33 (every water quad over
 *   every distinct water unit face, the mesh's keys without duplicates, ruling P32; `allQuads`, `allFaces`); by face,
 *   `sideQuadsPerFace` and `downQuadsPerFace` (quads of that face over its distinct unit faces; `sideQuads`, `sideFaces`,
 *   `downQuads`, `downFaces`) and each face's share of `allQuads` (`topQuadShare`, `sideQuadShare`, `downQuadShare`);
 *   by merge key, each part neutralised in turn (`MeshOptions.fluidKeyMask`, `fluid.ts`' `FLUID_KEY_*`: key A's
 *   `depth`, key A's four `cornerDrop`s, key B's light), the column re-meshed in process through `meshColumnJob`
 *   (only a column whose Medium meshing holds water, the others' water quads staying 0): `noDepthQuadsPerFace`,
 *   `noDropQuadsPerFace`, `noLightQuadsPerFace` (R5's ratio) and `allFacesNoDepth`, `allFacesNoDrop`,
 *   `allFacesNoLight` (the definition before Task 33). `regions` and `columns` are R5's.
 *   R5's population split (SP7b spec §13.2, §9.2; the plan's Spec correction 3; `water.ts`' `surfaceTopSplit`), pooled:
 *   the counted tops with no occluder above (`splitOpenFaces`), their up quads (`splitOpenQuads`) and the sloped ones
 *   (`splitOpenSloped`); the counted tops under an occluder (`splitOccFaces`, lowered tops drawn under it), their up
 *   quads (`splitOccQuads`: every covered voxel under an occluder) and those tops' sources and flowing voxels
 *   (`splitOccSources`, `splitOccFlowing`; ceiling-full leaves no source there). Per region in `.out/R5split.json`.
 * The four tests share one measurement (the first to run takes it).
 * F4's render parts (SP7b spec §13.1, §4.2, D9, D30; Task 15), every tier, on the warm coast (R1's last settle window, with
 * its water springs), each interior column meshed revealing (`revealDone` 0, nothing done) and static (all done):
 * - `endFaces` (gated, max 0): R1's `hiddenEmitted` + `visibleMissing` of the revealing mesh in its final state
 *   (`refs.ts`' `revealFinalFaces`: every listed show quad on, every cap off) against `bruteFaces`, both categories; a
 *   CUTOUT face toward a fluid voxel the window's tables list (D30's kept faces) is left out of both sides and counted
 *   in `cutoutKept` instead;
 * - `capOverlap` (gated, max 0): pairs of fluid quads (water's pass, lava's `LAVA_LAYER` quads) of the window's revealing
 *   meshes, listed or unconditional, that are coplanar (either facing: water is double-sided), overlap with positive
 *   area in their drawn shape (positions lowered by their drops) and can be visible at one moment: for some start
 *   times of the spring columns' linked sets (the payloads' link masks; members start together), the two [show, hide)
 *   intervals (water 5, lava 30 ticks per hop; `REVEAL_ALWAYS` −∞, `REVEAL_NEVER` +∞) meet, decided exactly as a system
 *   of strict difference constraints (the plan: every interval endpoint tested against the other);
 * - recorded in `.out/F4.render.recorded.json`: `revealQuadRatio` (the revealing mesh's quads over the static mesh's,
 *   the worst column and pooled over the columns that list quads), `capsPerVoxel` (caps over the listed voxels holding
 *   fluid) and `cutoutKept` (the worst column and pooled);
 * - the mesher's run (SP7f spec §8.4; quick and full): every interior column of amplified's and floating_islands' caves
 *   regions (quick's, 30 × 30 each) meshed revealing with nothing done; a table that names a spring outside a 3 × 3 makes
 *   the mesher throw (`column.ts`' `fillRevealKeys`), so none may. Recorded in `.out/F4.mesher.recorded.json`.
 */
type Tier = 'fast' | 'quick' | 'full';
const TIER = (process.env.METRICS_TIER ?? 'fast') as Tier;
const pick = <T>(fast: T, quick: T, full: T): T => (TIER === 'full' ? full : TIER === 'quick' ? quick : fast);

/** A region of the tier: a seed, a profile and R's rectangle. */
interface Site {
  readonly label: string;
  readonly seed: string;
  readonly profile: ProfileId;
  readonly cx0: number;
  readonly cz0: number;
  readonly size: number;
  /** R2 and R4 read it (the spawn, preset and cave regions). */
  readonly r2: boolean;
  /** R5 reads it. */
  readonly r5: boolean;
  /** R5's water window kind, whose predicate the metric re-checks. */
  readonly water?: WaterWindowKind;
}

/** R5's water window V(a, b) of interior side `side` chunks (header). */
interface WaterWindow {
  readonly kind: WaterWindowKind;
  readonly a: number;
  readonly b: number;
  readonly side: number;
}

const SIZE = pick(6, 10, 10);
const SPAWN_SEEDS: readonly string[] = pick(['42'], ['42', '1'], ['42', '1', '2', '3', '4', '5', '6', '7']);
const PRESETS: readonly Sp3ePreset[] = pick([], ['amplified', 'floating_islands'], ['amplified', 'floating_islands']);
/** R1's cave region C(a, b) (header), found by the scan at seed '42'; every tier. */
const CAVE_REGION: readonly [a: number, b: number] = [0, 0];
/**
 * R5's water windows (header), found by `scanWaterWindow` at seed '42' (Task 33, `GENERATOR_VERSION` 10):
 * - `R5_COAST_FAST`: V(−15, −15) of side 4 at ring 15, the first candidate past the coast's prefilter that holds a
 *   coast: 890 sea and 2,137 land positions, 276 flowing water voxels;
 * - `R5_COAST`: V(−8, −8) of side 8 at ring 8: 13,118 sea and 2,158 land positions, 839 flowing water voxels (its
 *   interior holds `R5_COAST_FAST`'s);
 * - `R5_LAKE`: V(−2, 0) of side 8 at ring 2: 3,413 lake positions.
 */
const R5_COAST_FAST: WaterWindow = { kind: 'coast', a: -15, b: -15, side: 4 };
const R5_COAST: WaterWindow = { kind: 'coast', a: -8, b: -8, side: 8 };
const R5_LAKE: WaterWindow = { kind: 'lake', a: -2, b: 0, side: 8 };
const WATER_WINDOWS: readonly WaterWindow[] = pick([R5_COAST_FAST], [R5_COAST, R5_LAKE], [R5_COAST, R5_LAKE]);
/** Whether R5 reads R1's regions too (quick and full; fast's hold no water). */
const R5_ON_R1_SITES = TIER !== 'fast';
/** The settle windows whose interiors are R1's (header): the cold coast, the water/lava contact and the warm coast. */
const R1_SETTLE_WINDOWS = [0, 1, 3].map((i) => ({ i, ...SETTLE_WINDOWS[i]! }));

function sites(): Site[] {
  const out: Site[] = [];
  const mesher = { r2: true, r5: R5_ON_R1_SITES };
  for (const seed of SPAWN_SEEDS) {
    const sp = findSpawn(createGenContext(seedFromInput(seed), resolveProfile('default')));
    const half = Math.floor(SIZE / 2);
    out.push({ label: `seed '${seed}' spawn (${sp.x}, ${sp.z})`, seed, profile: 'default', cx0: (sp.x >> 4) - half, cz0: (sp.z >> 4) - half, size: SIZE, ...mesher });
  }
  for (const preset of PRESETS) {
    const w = sp3eWindow(preset);
    out.push({ label: `${preset} window (${w.centreX}, ${w.centreZ})`, seed: '42', profile: preset, cx0: w.chunkX - 1, cz0: w.chunkZ - 1, size: 10, ...mesher });
  }
  const [a, b] = CAVE_REGION;
  out.push({ label: `cave region C(${a}, ${b})`, seed: '42', profile: 'default', ...caveRegionAt(a, b), ...mesher });
  for (const w of R1_SETTLE_WINDOWS) {
    out.push({
      label: `settle window ${w.i} (${w.feature}) S(${w.a}, ${w.b}) interior`, seed: '42', profile: 'default', cx0: 6 * w.a - 1, cz0: 6 * w.b - 1, size: 8,
      r2: false, r5: R5_ON_R1_SITES,
    });
  }
  for (const w of WATER_WINDOWS) {
    out.push({
      label: `R5 ${w.kind} window V(${w.a}, ${w.b}) of side ${w.side}`, seed: '42', profile: 'default', ...waterWindowAt(w.side, w.a, w.b),
      r2: false, r5: true, water: w.kind,
    });
  }
  return out;
}

/** Whether the site is R1's cave region (header), whose predicate the metric re-checks. */
const isCaveSite = (s: Site): boolean => {
  const r = caveRegionAt(...CAVE_REGION);
  return s.profile === 'default' && s.size === r.size && s.cx0 === r.cx0 && s.cz0 === r.cz0;
};

/** The page's mesher options (`taskHandler.ts`, the Medium preset). */
const MEDIUM_OPTIONS: MeshOptions = { ao: MEDIUM.ao, smoothLight: MEDIUM.smoothLight };
const NO_AO: MeshOptions = { ao: false, smoothLight: false };

/** R5's face classes: top (up), side (north, east, south, west), down. */
const TOP = 0;
const SIDE = 1;
const DOWN = 2;
const faceClass = (face: number): number => (face === FACE_UP ? TOP : face === FACE_DOWN ? DOWN : SIDE);

/** The distinct water unit faces of a sorted `meshFaceCounts` water key list (`faceKey`: ...·6 + face), per face class. */
function facesByClass(keys: Uint32Array): [number, number, number] {
  const out: [number, number, number] = [0, 0, 0];
  for (let i = 0; i < keys.length; i++) if (i === 0 || keys[i] !== keys[i - 1]) out[faceClass(keys[i]! % 6)]++;
  return out;
}

/** The water quads (pass 2) of a payload per face class, from each quad's first word. */
function waterQuadsByClass(p: ColumnMeshPayload): [number, number, number] {
  const out: [number, number, number] = [0, 0, 0];
  const { offset, bits } = PACK_LAYOUT.fluid.face;
  for (let r = 0; r < p.rows.length / 6; r++) {
    if (p.rows[6 * r + 1] !== MESH_PASS_TRANSLUCENT) continue;
    const v0 = p.rows[6 * r + 2]!;
    for (let v = v0; v < v0 + p.rows[6 * r + 3]!; v += 4) out[faceClass((p.data[v]! >>> offset) & ((1 << bits) - 1))]++;
  }
  return out;
}

/** R5's split by merge key: the parts neutralised in turn (header), with their record names. */
const KEY_PARTS: ReadonlyArray<readonly [mask: number, name: 'Depth' | 'Drop' | 'Light']> = [
  [FLUID_KEY_DEPTH, 'Depth'], [FLUID_KEY_DROP, 'Drop'], [FLUID_KEY_LIGHT, 'Light'],
];

/** The fixture's two flows run along x on y 61 at these z: the first is in the columns' reveal tables, the second in none. */
const FIXTURE_FLOWS = [9, 2] as const;

/**
 * R1's hand-built fixture (SP8a spec §8): a 3 × 3 of columns around K = (0, 0), stone to y 60, and on it, over K's +x
 * border:
 * - two flows of one shape (`FIXTURE_FLOWS`): a spring at x 11 whose water runs east to x 18 (levels 1 … 7), a glass wall
 *   on its north side (at x 13 its lower block is ice, so ice stands beside a listed flow and beside one that is not) and a
 *   leaf wall on its south side, two blocks high, with a doorway at x 16 the water enters, so K's last glass and leaf also
 *   look east at water in the neighbour; and a glass and a leaf over the water. The first flow is listed in K's table and
 *   in its neighbour's, the second in no table;
 * - ice beside glass, inside K and over the border both ways, and one over the other;
 * - the four crossed plants, one in K's corner;
 * - a frozen patch of 4 × 3, x 2 … 5 and z 4 … 6, for the X-ray's film (SP8b1 spec §4.10), glass on one of its voxels: 11
 *   of the patch's 12 take a film face.
 * `tabled` holds the listed voxels (`x,y,z`), all of K's own spring offset.
 */
function glassFixture(): { readonly view: RegionView; readonly tabled: ReadonlySet<string> } {
  const at = (x: number, y: number, z: number): string => `${x},${y},${z}`;
  const states = new Map<string, number>([
    [at(2, 61, 12), ICE], [at(3, 61, 12), GLASS], [at(15, 61, 12), ICE], [at(16, 61, 12), GLASS], [at(15, 61, 13), GLASS], [at(16, 61, 13), ICE],
    [at(6, 61, 12), GLASS], [at(6, 62, 12), ICE], [at(8, 61, 12), ICE], [at(8, 62, 12), GLASS],
    [at(2, 61, 14), SHORT_GRASS], [at(4, 61, 14), FERN], [at(6, 61, 14), DANDELION], [at(15, 61, 15), POPPY],
    [at(3, 62, 5), GLASS],
  ]);
  for (let x = 2; x <= 5; x++) for (let z = 4; z <= 6; z++) states.set(at(x, 61, z), ICE);
  const fluids = new Map<string, number>();
  const tabled = new Set<string>();
  // Per column with a table: its entries, the spring's offset seen from it (K: 4, the +x neighbour: 3).
  const entries = new Map<number, number[]>([[0, []], [1, []]]);
  for (const z0 of FIXTURE_FLOWS) {
    for (const [x, y, z] of [[10, 61, z0], [11, 61, z0 - 1], [11, 61, z0 + 1], [11, 62, z0], [19, 61, z0], [16, 61, z0 - 2], [16, 61, z0 + 2]] as const) {
      states.set(at(x, y, z), STONE);
    }
    for (const x of [12, 13, 14, 15, 17, 18]) for (const y of [61, 62]) states.set(at(x, y, z0 - 1), GLASS).set(at(x, y, z0 + 1), OAK_LEAVES);
    states.set(at(13, 61, z0 - 1), ICE);
    states.set(at(13, 62, z0), OAK_LEAVES).set(at(14, 62, z0), GLASS);
    fluids.set(at(11, 61, z0), WATER_SOURCE);
    const flow: Array<readonly [x: number, z: number, hop: number]> = [[16, z0 - 1, 6], [16, z0 + 1, 6]];
    for (let x = 12; x <= 18; x++) flow.push([x, z0, x - 11]);
    for (const [x, z, hop] of flow) {
      fluids.set(at(x, 61, z), packFluid(FLUID_WATER, hop));
      if (z0 !== FIXTURE_FLOWS[0]) continue;
      tabled.add(at(x, 61, z));
      entries.get(x >> 4)!.push(packRevealEntry((61 - MIN_Y) * 256 + z * 16 + (x & 15), hop, x < 16 ? 4 : 3));
    }
  }
  const store = createStore({ shared: false, maxBlockBytes: 1 << 25, maxByteBytes: 1 << 25 });
  for (let cz = -1; cz <= 1; cz++) {
    for (let cx = -1; cx <= 1; cx++) {
      const w = store.claimColumn(cx, cz, 0);
      for (let sy = 0; sy < 24; sy++) {
        const blocks = new Uint16Array(4096);
        const fluid = new Uint8Array(4096);
        for (let i = 0; i < 4096; i++) {
          const y = MIN_Y + 16 * sy + (i >> 8);
          const key = at(16 * cx + (i & 15), y, 16 * cz + ((i >> 4) & 15));
          blocks[i] = y <= 60 ? STONE : states.get(key) ?? AIR;
          fluid[i] = fluids.get(key) ?? NO_FLUID;
        }
        w.setFinal(sy, blocks, new Uint8Array(4096).fill(0xf0), fluid);
      }
      const list = cz === 0 ? entries.get(cx) : undefined;
      if (list !== undefined) w.setRevealTable(Uint32Array.of(list.length, 0, 0, ...list.sort((a, b) => revealEntryIndex(a) - revealEntryIndex(b))));
      w.commit(3);
    }
  }
  return { view: regionView(store, -1, -1, 3, 3), tabled };
}

interface Measurement {
  readonly R1: Record<string, number>;
  readonly R2: Record<string, number>;
  readonly R4: Record<string, number>;
  readonly R5: Record<string, number>;
  /** R5's population split per R5 region (header), by the region's label. */
  readonly R5split: Record<string, SurfaceTopSplit>;
  readonly problems: string[];
  /** R5's water windows that no longer hold their scan's predicate. */
  readonly waterProblems: string[];
}

async function measure(): Promise<Measurement> {
  const t0 = performance.now();
  const problems: string[] = [];
  const waterProblems: string[] = [];
  const hidden = { ao: 0, noAo: 0 };
  const missing = { ao: 0, noAo: 0 };
  const quadsOpaque = { ao: 0, noAo: 0 };
  let xrayDiff = 0;
  let xrayFaces = 0;
  let quadsXray = 0;
  let xrayBiome = 0;
  let xrayFluid = 0;
  let visibleOpaque = 0;
  let visibleOpaqueR2 = 0;
  let visibleWater = 0;
  const perColumn: number[] = [];
  const list = sites();
  let columns = 0;
  let cacheHits = 0;
  let caveCrossings = { entrance: NaN, ravine: NaN };
  // R5 (header): surface tops, every face by class, and the tops and all quads with each key part neutralised.
  const r5 = { regions: 0, columns: 0, topQuads: 0, sloped: 0, topFaces: 0 };
  const quadsByClass = [0, 0, 0];
  const facesOfClass = [0, 0, 0];
  const neutral = { top: [0, 0, 0], all: [0, 0, 0] };
  const windows = { coastSea: NaN, coastLand: NaN, coastFlowing: NaN, lakePositions: NaN };
  const split: Record<string, SurfaceTopSplit> = {};
  const pooled = { openFaces: 0, openQuads: 0, openSloped: 0, occFaces: 0, occQuads: 0, occSources: 0, occFlowing: 0 };
  const scratch = createMeshScratch();
  for (const s of list) {
    const views: Array<[keyof typeof hidden, RegionView]> = [];
    for (const [variant, meshOptions] of [['ao', MEDIUM_OPTIONS], ['noAo', NO_AO]] as const) {
      const r = await genRegion({
        seed: s.seed, params: resolveProfile(s.profile), cx0: s.cx0, cz0: s.cz0, w: s.size, h: s.size, upTo: 'MESH',
        order: 'spiral', threads: 4, cache: true, workerDir: `renderRegionWorker-${TIER}`, meshOptions,
      });
      if (r.cacheHit) cacheHits++;
      views.push([variant, r.view]);
    }
    if (isCaveSite(s)) {
      const view = views[0]![1];
      caveCrossings = crossingPairs((x, y, z) => view.tag(x, y, z), s);
      if (!caveRegionHolds(caveCrossings)) {
        problems.push(`${s.label}: ${caveCrossings.entrance} entrance and ${caveCrossings.ravine} ravine pairs across chunk borders (< ${MIN_CROSSING_PAIRS}): the region no longer holds its scan's predicate`);
      }
    }
    if (s.water !== undefined) {
      const view = views[0]![1];
      const f = waterWindowFeatures((x, y, z) => view.block(x, y, z), (x, y, z) => view.fluid(x, y, z), s);
      if (s.water === 'coast') Object.assign(windows, { coastSea: f.sea, coastLand: f.land, coastFlowing: f.flowing });
      else windows.lakePositions = f.lake;
      if (!waterWindowHolds(s.water, f)) waterProblems.push(`${s.label}: ${JSON.stringify(f)}: the region no longer holds its scan's predicate`);
    }
    if (s.r5) r5.regions++;
    for (let cz = s.cz0 + 1; cz < s.cz0 + s.size - 1; cz++) {
      for (let cx = s.cx0 + 1; cx < s.cx0 + s.size - 1; cx++) {
        columns++;
        const brute = bruteFaces(views[0]![1], cx, cz);
        const bruteXray = bruteXrayFaces(views[0]![1], cx, cz);
        xrayFaces += bruteXray.length;
        visibleOpaque += brute.opaque.length;
        if (s.r2) visibleOpaqueR2 += brute.opaque.length;
        visibleWater += brute.water.length;
        for (const [variant, view] of views) {
          const p = view.mesh(cx, cz);
          if (p === null) throw new Error(`render.metric: ${s.label}: no mesh for (${cx}, ${cz})`);
          const m = meshFaceCounts(p);
          for (const [cat, mk, bk] of [['opaque', m.opaque, brute.opaque], ['water', m.water, brute.water]] as const) {
            const d = faceDiff(mk, bk);
            hidden[variant] += d.hidden;
            missing[variant] += d.missing;
            if (d.hidden + d.missing > 0) {
              problems.push(`${s.label}, ${variant}, (${cx}, ${cz}) ${cat}: ${d.hidden} hidden emitted, ${d.missing} visible missing`);
            }
          }
          const dx = faceDiff(m.xray, bruteXray);
          xrayDiff += dx.hidden + dx.missing;
          if (dx.hidden + dx.missing > 0) {
            problems.push(`${s.label}, ${variant}, (${cx}, ${cz}) xray: ${dx.hidden} extra, ${dx.missing} missing`);
          }
          let biomeMiss = 0;
          for (const key of m.xray) {
            const f = xrayKeyFields(key);
            const want = f.kind === CAVE_FILM_KIND ? 0 : caveBiomeOf(view.tag(16 * cx + f.lx, f.y, 16 * cz + f.lz));
            if (f.biome !== want) biomeMiss++;
          }
          xrayBiome += biomeMiss;
          if (biomeMiss > 0) problems.push(`${s.label}, ${variant}, (${cx}, ${cz}) xrayBiome: ${biomeMiss} faces`);
          const fluidMiss = xrayFluidMismatches(view, cx, cz, m.xray);
          xrayFluid += fluidMiss;
          if (fluidMiss > 0) problems.push(`${s.label}, ${variant}, (${cx}, ${cz}) xrayFluid: ${fluidMiss} faces`);
          if (s.r2) quadsOpaque[variant] += m.quadsOpaque;
          if (variant !== 'ao') continue;
          quadsXray += m.quadsXray;
          if (s.r2) perColumn.push(m.quadsOpaque + m.quadsWater);
          if (!s.r5) continue;
          r5.columns++;
          const top = surfaceTopWaterCounts(view, cx, cz, p);
          r5.topQuads += top.quads;
          r5.sloped += top.sloped;
          r5.topFaces += top.faces;
          const sp = surfaceTopSplit(view, cx, cz, p);
          const region = (split[s.label] ??= { openFaces: 0, openQuads: 0, openSloped: 0, occFaces: 0, occQuads: 0, occSources: 0, occFlowing: 0 });
          for (const k of Object.keys(pooled) as Array<keyof SurfaceTopSplit>) {
            (region as Record<keyof SurfaceTopSplit, number>)[k] += sp[k];
            pooled[k] += sp[k];
          }
          const q = waterQuadsByClass(p);
          const fc = facesByClass(m.water);
          for (let c = 0; c < 3; c++) {
            quadsByClass[c]! += q[c]!;
            facesOfClass[c]! += fc[c]!;
          }
          if (m.quadsWater === 0) continue;
          for (const [k, [mask]] of KEY_PARTS.entries()) {
            const pk = meshColumnJob(view.store, cx, cz, scratch, { ...MEDIUM_OPTIONS, fluidKeyMask: mask });
            neutral.top[k]! += surfaceTopWaterCounts(view, cx, cz, pk).quads;
            neutral.all[k]! += meshFaceCounts(pk).quadsWater;
          }
        }
      }
    }
  }
  // R1's hand-built column (`glassFixture`), revealing with nothing done and static.
  const fixture = glassFixture();
  const fixtureXray = bruteXrayFaces(fixture.view, 0, 0);
  for (const [variant, o] of [['ao', MEDIUM_OPTIONS], ['noAo', NO_AO]] as const) {
    for (const done of [NONE_DONE, ALL_DONE]) {
      const p = meshColumnPayload(fixture.view.store.neighborhood(0, 0), scratch, o, done);
      const fin = revealFinalFaces(p);
      const brute = bruteFaces(fixture.view, 0, 0, undefined, (x, y, z) => done === NONE_DONE && fixture.tabled.has(`${x},${y},${z}`));
      const label = `glass fixture, ${variant}, ${done === NONE_DONE ? 'nothing' : 'all'} done`;
      if ((p.reveal.length > 0) !== (done === NONE_DONE)) problems.push(`${label}: ${p.reveal.length / 2} listed quads`);
      for (const [cat, mk, bk] of [['opaque', fin.opaque, brute.opaque], ['water', fin.water, brute.water]] as const) {
        const d = faceDiff(mk, bk);
        hidden[variant] += d.hidden;
        missing[variant] += d.missing;
        if (d.hidden + d.missing > 0) problems.push(`${label}, ${cat}: ${d.hidden} hidden emitted, ${d.missing} visible missing`);
      }
      const dx = faceDiff(meshFaceCounts(p).xray, fixtureXray);
      xrayDiff += dx.hidden + dx.missing;
      if (dx.hidden + dx.missing > 0) problems.push(`${label}, xray: ${dx.hidden} extra, ${dx.missing} missing`);
    }
  }
  perColumn.sort((a, b) => a - b);
  const ratio = (q: number, f: number): number => (f === 0 ? 0 : q / f);
  const seconds = Math.round(performance.now() - t0) / 1000;
  const common = { regions: list.length, columns, cacheHits, seconds };
  const r2Regions = list.filter((s) => s.r2);
  const r2Common = { ...common, regions: r2Regions.length, columns: r2Regions.reduce((n, s) => n + (s.size - 2) ** 2, 0) };
  const allQuads = quadsByClass[TOP]! + quadsByClass[SIDE]! + quadsByClass[DOWN]!;
  const allFaces = facesOfClass[TOP]! + facesOfClass[SIDE]! + facesOfClass[DOWN]!;
  const byKey: Record<string, number> = {};
  for (const [k, [, name]] of KEY_PARTS.entries()) {
    byKey[`no${name}QuadsPerFace`] = ratio(neutral.top[k]!, r5.topFaces);
    byKey[`allFacesNo${name}`] = ratio(neutral.all[k]!, allFaces);
  }
  return {
    R1: {
      hiddenEmitted: hidden.ao + hidden.noAo, visibleMissing: missing.ao + missing.noAo,
      hiddenEmittedAo: hidden.ao, hiddenEmittedNoAo: hidden.noAo, visibleMissingAo: missing.ao, visibleMissingNoAo: missing.noAo,
      visibleOpaqueFaces: visibleOpaque, visibleWaterFaces: visibleWater, xray: xrayDiff, xrayFaces, xrayBiome, xrayFluid, quadsXray,
      caveEntrancePairs: caveCrossings.entrance, caveRavinePairs: caveCrossings.ravine, ...common,
    },
    R2: {
      quadsPerFaceAo: ratio(quadsOpaque.ao, visibleOpaqueR2), quadsPerFaceNoAo: ratio(quadsOpaque.noAo, visibleOpaqueR2),
      quadsOpaqueAo: quadsOpaque.ao, quadsOpaqueNoAo: quadsOpaque.noAo, visibleOpaqueFaces: visibleOpaqueR2, ...r2Common,
    },
    R4: {
      medianQuads: perColumn.length === 0 ? 0 : nearestRank(perColumn, 0.5), p95Quads: perColumn.length === 0 ? 0 : nearestRank(perColumn, 0.95),
      maxQuads: perColumn.length === 0 ? 0 : perColumn[perColumn.length - 1]!, ...r2Common,
    },
    R5: {
      waterQuadsPerFace: ratio(r5.topQuads, r5.topFaces), waterQuads: r5.topQuads, waterFaces: r5.topFaces,
      slopedQuads: r5.sloped, slopedShare: ratio(r5.sloped, r5.topQuads),
      splitOpenFaces: pooled.openFaces, splitOpenQuads: pooled.openQuads, splitOpenSloped: pooled.openSloped,
      splitOccFaces: pooled.occFaces, splitOccQuads: pooled.occQuads, splitOccSources: pooled.occSources, splitOccFlowing: pooled.occFlowing,
      allFacesQuadsPerFace: ratio(allQuads, allFaces), allQuads, allFaces,
      sideQuadsPerFace: ratio(quadsByClass[SIDE]!, facesOfClass[SIDE]!), sideQuads: quadsByClass[SIDE]!, sideFaces: facesOfClass[SIDE]!,
      downQuadsPerFace: ratio(quadsByClass[DOWN]!, facesOfClass[DOWN]!), downQuads: quadsByClass[DOWN]!, downFaces: facesOfClass[DOWN]!,
      topQuadShare: ratio(quadsByClass[TOP]!, allQuads), sideQuadShare: ratio(quadsByClass[SIDE]!, allQuads), downQuadShare: ratio(quadsByClass[DOWN]!, allQuads),
      ...byKey, ...windows, ...common, regions: r5.regions, columns: r5.columns,
    },
    R5split: split,
    problems,
    waterProblems,
  };
}

/** Where the recorded figures go, and their JSON (a non-finite number as a string). */
const OUT_DIR = fileURLToPath(new URL('./.out/', import.meta.url));
const json = (v: unknown): string => `${JSON.stringify(v, (_, x: unknown) => (typeof x === 'number' && !Number.isFinite(x) ? String(x) : x), 2)}\n`;

let measured: Promise<Measurement> | null = null;
const measurement = (): Promise<Measurement> => (measured ??= measure());

metricTest('R1', ['hiddenEmitted', 'visibleMissing', 'xray', 'xrayBiome', 'xrayFluid'], async () => {
  const m = await measurement();
  expect.soft(m.problems.slice(0, 20), `R1 face mismatches (tier ${TIER}), first 20 of ${m.problems.length}`).toEqual([]);
  return m.R1;
});

metricTest('R2', ['quadsPerFaceAo', 'quadsPerFaceNoAo'], async () => (await measurement()).R2);

metricTest('R4', ['medianQuads', 'p95Quads'], async () => (await measurement()).R4);

metricTest('R5', ['waterQuadsPerFace'], async () => {
  const m = await measurement();
  expect.soft(m.waterProblems, `R5's water windows (tier ${TIER})`).toEqual([]);
  return m.R5;
});

/** R5's population split per region (header), in `.out/R5split.json`; the pooled split sums to R5's counts. */
test('R5 split recorded: open and occluded tops per region', async () => {
  const m = await measurement();
  mkdirSync(OUT_DIR, { recursive: true });
  writeFileSync(join(OUT_DIR, 'R5split.json'), json({ id: 'R5', tier: process.env.METRICS_TIER ?? null, regions: m.R5split }));
  expect(m.R5.splitOpenFaces! + m.R5.splitOccFaces!).toBe(m.R5.waterFaces);
  expect(m.R5.splitOpenQuads! + m.R5.splitOccQuads!).toBe(m.R5.waterQuads);
  expect(m.R5.splitOccSources! + m.R5.splitOccFlowing!).toBe(m.R5.splitOccFaces);
}, 600_000);

// ---------------------------------------------------------------- F4's render parts (SP7b §13.1, D9, D30; Task 15)

/** F4's render window (header): the warm coast with its water springs. */
const F4_WINDOW = R1_SETTLE_WINDOWS[2]!;
/** Every offset not done, and all done (SP7b spec §4.1). */
const NONE_DONE = 0;
const ALL_DONE = 0x1FF;
/** Per face (north, east, south, west, up, down): its normal axis (0 x, 1 y, 2 z) and its direction. */
const F_AXIS = [2, 0, 2, 0, 1, 1] as const;
const F_DIR: ReadonlyArray<readonly [number, number, number]> = [[0, 0, -1], [1, 0, 0], [0, 0, 1], [-1, 0, 0], [0, 1, 0], [0, -1, 0]];

/** A moment of a quad's interval: −∞ / +∞, or the start time of linked set `root` plus `c` ticks. */
type Moment = { readonly inf: -1 | 1 } | { readonly root: number; readonly c: number };
/** A fluid quad of the window: its interval and whether it is listed. */
interface FluidQuad { readonly show: Moment; readonly hide: Moment; readonly listed: boolean; readonly label: string }
/** A quad's part on one unit cell of a plane: y faces by the cell's four drawn corner heights, sides by the two edges. */
interface SidePart { readonly id: number; readonly b0: number; readonly b1: number; readonly t0: number; readonly t1: number }

/**
 * Whether two intervals [s1, h1) and [s2, h2) can meet for some start times (header): s1 < h1, s2 < h2, s1 < h2 and
 * s2 < h1, each `T_a + c_a < T_b + c_b` a strict difference constraint T_a − T_b < c_b − c_a; feasible iff no cycle of
 * the constraint graph weighs ≤ 0 (Floyd-Warshall over the at most four sets involved).
 */
function canMeet(s1: Moment, h1: Moment, s2: Moment, h2: Moment): boolean {
  const roots: number[] = [];
  const idx = (r: number): number => {
    let i = roots.indexOf(r);
    if (i < 0) i = roots.push(r) - 1;
    return i;
  };
  const edges: Array<[from: number, to: number, w: number]> = [];
  for (const [a, b] of [[s1, h1], [s2, h2], [s1, h2], [s2, h1]] as const) {
    if (('inf' in a && a.inf < 0) || ('inf' in b && b.inf > 0)) continue;
    if ('inf' in a || 'inf' in b) return false;
    // T_a − T_b < c_b − c_a: an edge b → a.
    edges.push([idx(b.root), idx(a.root), b.c - a.c]);
  }
  const n = roots.length;
  const dist = Array.from({ length: n }, () => new Array<number>(n).fill(Infinity));
  for (const [from, to, w] of edges) dist[from]![to] = Math.min(dist[from]![to]!, w);
  for (let k = 0; k < n; k++) for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) dist[i]![j] = Math.min(dist[i]![j]!, dist[i]![k]! + dist[k]![j]!);
  for (let i = 0; i < n; i++) if (dist[i]![i]! <= 0) return false;
  return true;
}

/** Whether two side parts on one cell overlap with positive area: min(t) − max(b), concave and linear in pieces, > 0 somewhere in the cell. */
function sidesOverlap(a: SidePart, b: SidePart): boolean {
  const at = (p: SidePart, s: number): [number, number] => [p.b0 + (p.b1 - p.b0) * s, p.t0 + (p.t1 - p.t0) * s];
  const ss = [0, 1];
  // The breakpoints: where the two tops or the two bottoms cross.
  for (const [u0, u1, v0, v1] of [[a.t0, a.t1, b.t0, b.t1], [a.b0, a.b1, b.b0, b.b1]] as const) {
    const den = (u1 - u0) - (v1 - v0);
    if (den !== 0) {
      const s = (v0 - u0) / den;
      if (s > 0 && s < 1) ss.push(s);
    }
  }
  return ss.some((s) => {
    const [ba, ta] = at(a, s);
    const [bb, tb] = at(b, s);
    return Math.min(ta, tb) - Math.max(ba, bb) > 1e-9;
  });
}

interface F4Render {
  readonly parts: Record<string, number>;
  readonly recorded: Record<string, number>;
  readonly columns: Array<Record<string, number | string>>;
  readonly problems: string[];
}

async function measureF4(): Promise<F4Render> {
  const t0 = performance.now();
  const w = F4_WINDOW;
  const site = { cx0: 6 * w.a - 1, cz0: 6 * w.b - 1, size: 8 };
  const r = await genRegion({
    seed: '42', params: resolveProfile('default'), cx0: site.cx0, cz0: site.cz0, w: site.size, h: site.size, upTo: 'MESH',
    order: 'spiral', threads: 4, cache: true, workerDir: `renderRegionWorker-${TIER}`, meshOptions: MEDIUM_OPTIONS,
  });
  const view = r.view;
  const scratch = createMeshScratch();
  const problems: string[] = [];
  // Every voxel a table of the region lists (`x,y,z`), the D30 test's "listed".
  const listedVoxels = new Set<string>();
  for (let cz = site.cz0; cz < site.cz0 + site.size; cz++) {
    for (let cx = site.cx0; cx < site.cx0 + site.size; cx++) {
      const t = view.store.final(cx, cz)?.revealTable() ?? null;
      if (t === null) continue;
      for (let i = 3; i < t.length; i++) {
        const index = revealEntryIndex(t[i]!);
        listedVoxels.add(`${16 * cx + (index & 15)},${(index >> 8) + MIN_Y},${16 * cz + ((index >> 4) & 15)}`);
      }
    }
  }
  // The spring columns' linked sets (union-find over `sx,sz`), from the interior payloads' link masks.
  const parent = new Map<string, string>();
  const find = (k: string): string => {
    let x = k;
    while ((parent.get(x) ?? x) !== x) x = parent.get(x)!;
    parent.set(k, x);
    return x;
  };
  const springOf = (cx: number, cz: number, o: number): string => `${cx + (o % 3) - 1},${cz + Math.floor(o / 3) - 1}`;
  const interior: Array<[number, number]> = [];
  for (let cz = site.cz0 + 1; cz < site.cz0 + site.size - 1; cz++) for (let cx = site.cx0 + 1; cx < site.cx0 + site.size - 1; cx++) interior.push([cx, cz]);
  const revealing = new Map<string, ColumnMeshPayload>();
  for (const [cx, cz] of interior) {
    const p = meshColumnJob(view.store, cx, cz, scratch, MEDIUM_OPTIONS, NONE_DONE);
    revealing.set(`${cx},${cz}`, p);
    if (p.revealLinks.length !== 2) continue;
    for (let i = 0; i < 9; i++) {
      for (let j = i + 1; j < 9; j++) {
        const bit = revealPairBit(i, j);
        if (((bit < 32 ? p.revealLinks[0]! >>> bit : p.revealLinks[1]! >>> (bit - 32)) & 1) === 0) continue;
        const a = find(springOf(cx, cz, i));
        const b = find(springOf(cx, cz, j));
        if (a !== b) parent.set(a, b);
      }
    }
  }
  const rootIds = new Map<string, number>();
  const rootOf = (spring: string): number => {
    const root = find(spring);
    let id = rootIds.get(root);
    if (id === undefined) rootIds.set(root, (id = rootIds.size));
    return id;
  };
  const moment = (key: number, cx: number, cz: number, rate: number, inf: -1 | 1): Moment =>
    (key === REVEAL_ALWAYS ? { inf } : { root: rootOf(springOf(cx, cz, key >>> 12)), c: rate * (key & 0xfff) });

  let endHidden = 0;
  let endMissing = 0;
  let cutoutKept = 0;
  let cutoutKeptWorst = 0;
  let caps = 0;
  let animated = 0;
  let quadsReveal = 0;
  let quadsStatic = 0;
  let ratioWorst = 1;
  let revealColumns = 0;
  const columns: Array<Record<string, number | string>> = [];
  const quads: FluidQuad[] = [];
  const yCells = new Map<string, number[]>();
  const sideCells = new Map<string, SidePart[]>();
  for (const [cx, cz] of interior) {
    const p = revealing.get(`${cx},${cz}`)!;
    const ps = meshColumnJob(view.store, cx, cz, scratch, MEDIUM_OPTIONS, ALL_DONE);
    const brute = bruteFaces(view, cx, cz);
    const fin = revealFinalFaces(p);
    // D30's kept faces: a CUTOUT owner whose neighbour across the face holds fluid a table lists.
    const kept = new Set<number>();
    for (const key of fin.opaque) {
      if (key >= PLANT_KEYS) break; // the plants' sheets, after every cube's face
      const face = key % 6;
      const rest = (key - face) / 6;
      const [x, y, z] = [16 * cx + (rest & 15), (rest >> 8) + MIN_Y, 16 * cz + ((rest >> 4) & 15)];
      const [dx, dy, dz] = F_DIR[face]!;
      if (PASS[view.block(x, y, z)] !== PASS_CUTOUT || !hasFluid(view.fluid(x + dx, y + dy, z + dz))) continue;
      if (listedVoxels.has(`${x + dx},${y + dy},${z + dz}`)) kept.add(key);
    }
    const opaque = faceDiff(fin.opaque.filter((k) => !kept.has(k)), brute.opaque.filter((k) => !kept.has(k)));
    const water = faceDiff(fin.water, brute.water);
    endHidden += opaque.hidden + water.hidden;
    endMissing += opaque.missing + water.missing;
    if (opaque.hidden + opaque.missing + water.hidden + water.missing > 0) {
      problems.push(`(${cx}, ${cz}) endFaces: opaque ${opaque.hidden} hidden emitted, ${opaque.missing} visible missing; water ${water.hidden} hidden emitted, ${water.missing} visible missing`);
    }
    cutoutKept += kept.size;
    cutoutKeptWorst = Math.max(cutoutKeptWorst, kept.size);
    const n = p.reveal.length / 2;
    let colCaps = 0;
    for (let k = 0; k < n; k++) if ((p.reveal[2 * k + 1]! & 0xffff) !== REVEAL_NEVER) colCaps++;
    let colAnimated = 0;
    for (const e of p.revealVoxels) {
      const index = revealEntryIndex(e);
      if (hasFluid(view.fluid(16 * cx + (index & 15), (index >> 8) + MIN_Y, 16 * cz + ((index >> 4) & 15)))) colAnimated++;
    }
    caps += colCaps;
    animated += colAnimated;
    const qr = p.index.length / 6;
    const qs = ps.index.length / 6;
    if (n > 0) {
      revealColumns++;
      quadsReveal += qr;
      quadsStatic += qs;
      ratioWorst = Math.max(ratioWorst, qr / qs);
      columns.push({ column: `${cx},${cz}`, listed: n, caps: colCaps, animated: colAnimated, quads: qr, staticQuads: qs, cutoutKept: kept.size });
    }
    // capOverlap's quads: water's rows and lava's LAVA_LAYER quads, each with its interval and its cells.
    const listedAt = new Map<number, number>();
    for (let k = 0; k < n; k++) listedAt.set(p.reveal[2 * k]!, p.reveal[2 * k + 1]!);
    for (let row = 0; row < p.rows.length / 6; row++) {
      const [sy, pass, vertexStart, vertexCount] = [p.rows[6 * row]!, p.rows[6 * row + 1]!, p.rows[6 * row + 2]!, p.rows[6 * row + 3]!];
      if (pass !== MESH_PASS_TRANSLUCENT && pass !== 0) continue;
      const rate = pass === MESH_PASS_TRANSLUCENT ? REVEAL_TICKS_WATER : REVEAL_TICKS_LAVA;
      for (let q = 0; 4 * q < vertexCount; q++) {
        const v0 = vertexStart + 4 * q;
        const word = p.data[v0]!;
        if (pass === 0 && unpackSolid(word).layer !== LAVA_LAYER) continue;
        const face = pass === MESH_PASS_TRANSLUCENT ? unpackFluid(word).face : unpackSolid(word).face;
        const keys = listedAt.get(((row << 16) | q) >>> 0);
        const id = quads.length;
        quads.push({
          show: keys === undefined ? { inf: -1 } : moment(keys >>> 16, cx, cz, rate, -1),
          hide: keys === undefined ? { inf: 1 } : moment(keys & 0xffff, cx, cz, rate, 1),
          listed: keys !== undefined, label: `(${cx}, ${cz}) row ${row} quad ${q} face ${face}`,
        });
        // The vertices in world eighths and their drawn heights in 1/72 block (9·y8 − 8·drop).
        const vx: number[] = [];
        const vy: number[] = [];
        const vz: number[] = [];
        const h: number[] = [];
        for (let k = 0; k < 4; k++) {
          const a = 4 * (v0 + k);
          vx.push(128 * cx + p.position[a]!);
          const y8 = 8 * (MIN_Y + 16 * sy) + p.position[a + 1]!;
          vy.push(y8);
          vz.push(128 * cz + p.position[a + 2]!);
          const wk = p.data[v0 + k]!;
          h.push(9 * y8 - 8 * (pass === MESH_PASS_TRANSLUCENT ? unpackFluid(wk).cornerDrop : unpackSolid(wk).flags));
        }
        const axis = F_AXIS[face]!;
        if (axis === 1) {
          const [x0, x1, z0, z1] = [Math.min(...vx), Math.max(...vx), Math.min(...vz), Math.max(...vz)];
          const flat = h.every((y) => y === h[0]);
          const hAt = (X: number, Z: number): number => h[[0, 1, 2, 3].find((k) => vx[k] === X && vz[k] === Z)!]!;
          // A sloped quad over more than one cell is one of L1's coplanar merges (SP7b spec §9.3): planar, each cell's
          // corners read on its plane (whole 1/72 steps, its members' drops being whole ninths on one affine field).
          const single = x1 - x0 === 8 && z1 - z0 === 8;
          if (!flat && !single && hAt(x0, z0) + hAt(x1, z1) !== hAt(x1, z0) + hAt(x0, z1)) {
            throw new Error(`F4: ${quads[id]!.label}: a sloped quad of more than one cell off one plane`);
          }
          const onPlane = (X: number, Z: number): number => hAt(x0, z0) + (hAt(x1, z0) - hAt(x0, z0)) * (X - x0) / (x1 - x0)
            + (hAt(x0, z1) - hAt(x0, z0)) * (Z - z0) / (z1 - z0);
          const cornerAt = single ? hAt : onPlane;
          for (let X = x0; X < x1; X += 8) {
            for (let Z = z0; Z < z1; Z += 8) {
              const corners = flat ? [h[0], h[0], h[0], h[0]] : [cornerAt(X, Z), cornerAt(X + 8, Z), cornerAt(X + 8, Z + 8), cornerAt(X, Z + 8)];
              const key = `y|${X},${Z}|${corners.join(',')}`;
              yCells.set(key, [...(yCells.get(key) ?? []), id]);
            }
          }
          continue;
        }
        // A side: its horizontal axis, the drawn bottom and top at each end, interpolated to each cell's edges.
        const hz = axis === 0 ? vz : vx;
        const lo = Math.min(...hz);
        const hi = Math.max(...hz);
        const ends = [lo, hi].map((e) => {
          const at = [0, 1, 2, 3].filter((k) => hz[k] === e).map((k) => h[k]!);
          return [Math.min(...at), Math.max(...at)] as const;
        });
        if (ends[0]![1] === ends[0]![0] && ends[1]![1] === ends[1]![0]) continue;
        const plane = axis === 0 ? vx[0]! : vz[0]!;
        for (let c = lo; c < hi; c += 8) {
          const sA = (c - lo) / (hi - lo);
          const sB = (c + 8 - lo) / (hi - lo);
          const lerp = (a: number, b: number, s: number): number => a + (b - a) * s;
          const part: SidePart = {
            id, b0: lerp(ends[0]![0], ends[1]![0], sA), b1: lerp(ends[0]![0], ends[1]![0], sB),
            t0: lerp(ends[0]![1], ends[1]![1], sA), t1: lerp(ends[0]![1], ends[1]![1], sB),
          };
          const key = `${axis}|${plane}|${c}`;
          const list = sideCells.get(key);
          if (list === undefined) sideCells.set(key, [part]);
          else list.push(part);
        }
      }
    }
  }
  // The pairs: coplanar, overlapping, able to meet in time.
  const pairs = new Set<string>();
  let staticPairs = 0;
  const consider = (i: number, j: number): void => {
    if (i === j) return;
    const key = i < j ? `${i}:${j}` : `${j}:${i}`;
    if (pairs.has(key)) return;
    const [a, b] = [quads[i]!, quads[j]!];
    if (!canMeet(a.show, a.hide, b.show, b.hide)) return;
    pairs.add(key);
    if (!a.listed && !b.listed) staticPairs++;
    if (pairs.size <= 20) problems.push(`capOverlap: ${a.label} and ${b.label}`);
  };
  for (const ids of yCells.values()) for (let x = 0; x < ids.length; x++) for (let y = x + 1; y < ids.length; y++) consider(ids[x]!, ids[y]!);
  for (const parts of sideCells.values()) {
    for (let x = 0; x < parts.length; x++) {
      for (let y = x + 1; y < parts.length; y++) if (sidesOverlap(parts[x]!, parts[y]!)) consider(parts[x]!.id, parts[y]!.id);
    }
  }
  const seconds = Math.round(performance.now() - t0) / 1000;
  const label = `settle window ${w.i} (${w.feature}) S(${w.a}, ${w.b}) interior`;
  return {
    parts: {
      endFaces: endHidden + endMissing, capOverlap: pairs.size, endHiddenEmitted: endHidden, endVisibleMissing: endMissing,
      staticPairs, fluidQuads: quads.length, linkedSets: rootIds.size, revealColumns, columns: interior.length, seconds,
    },
    recorded: {
      revealQuadRatio: revealColumns === 0 ? 1 : quadsReveal / quadsStatic, revealQuadRatioWorst: ratioWorst,
      capsPerVoxel: animated === 0 ? 0 : caps / animated, caps, animatedVoxels: animated,
      cutoutKept, cutoutKeptWorst, revealColumns, columns: interior.length,
    },
    columns: [{ window: label }, ...columns],
    problems,
  };
}

let f4Measured: Promise<F4Render> | null = null;
const f4Measurement = (): Promise<F4Render> => (f4Measured ??= measureF4());

metricTest('F4', ['endFaces', 'capOverlap'], async () => {
  const m = await f4Measurement();
  expect.soft(m.problems.slice(0, 20), `F4's render parts (tier ${TIER}), first 20 of ${m.problems.length}`).toEqual([]);
  expect(m.parts.revealColumns, 'F4: the window\'s interior lists no quad (the spring\'s flow is no longer there)').toBeGreaterThan(0);
  return m.parts;
}, 600_000, { outName: 'F4.render' });

/** F4's recorded render figures (header), in `.out/F4.render.recorded.json`, with each listing column's counts. */
test('F4 render recorded: revealQuadRatio, capsPerVoxel, cutoutKept', async () => {
  const m = await f4Measurement();
  mkdirSync(OUT_DIR, { recursive: true });
  writeFileSync(join(OUT_DIR, 'F4.render.recorded.json'), json({ id: 'F4', tier: process.env.METRICS_TIER ?? null, values: m.recorded, columns: m.columns }));
  expect(m.recorded.revealColumns).toBeGreaterThan(0);
}, 600_000);

test.skipIf(TIER === 'fast')('F4 recorded: every column of the amplified and floating_islands caves regions meshes while revealing', async () => {
  const regions: Array<{ label: string; columns: number; listing: number; throws: number; seconds: number }> = [];
  const thrown: string[] = [];
  const scratch = createMeshScratch();
  for (const s of caveSites('quick', 'presets')) {
    if (s.profile !== 'amplified' && s.profile !== 'floating_islands') continue;
    const t0 = performance.now();
    const { view } = await genRegion({
      seed: s.seed, params: resolveProfile(s.profile), cx0: s.cx0, cz0: s.cz0, w: s.size, h: s.size, upTo: 'L', order: 'spiral', threads: 4,
      workerDir: `renderRegionWorker-${TIER}`,
    });
    const r = { label: s.label, columns: 0, listing: 0, throws: 0, seconds: 0 };
    for (let cz = s.cz0 + 1; cz < s.cz0 + s.size - 1; cz++) {
      for (let cx = s.cx0 + 1; cx < s.cx0 + s.size - 1; cx++) {
        r.columns++;
        if (view.store.final(cx, cz)!.revealTable() !== null) r.listing++;
        try {
          meshColumnPayload(view.store.neighborhood(cx, cz), scratch, MEDIUM_OPTIONS, NONE_DONE);
        } catch (e) {
          r.throws++;
          thrown.push(`${s.label} (${cx}, ${cz}): ${String(e)}`);
        }
      }
    }
    regions.push({ ...r, seconds: Math.round(performance.now() - t0) / 1000 });
  }
  mkdirSync(OUT_DIR, { recursive: true });
  writeFileSync(join(OUT_DIR, 'F4.mesher.recorded.json'), json({ id: 'F4', tier: process.env.METRICS_TIER ?? null, regions }));
  expect(thrown.slice(0, 20), `the mesher's throws, first 20 of ${thrown.length}`).toEqual([]);
  expect(regions.reduce((a, r) => a + r.columns, 0)).toBeGreaterThan(1_500);
  for (const r of regions) expect(r.listing, `${r.label}: columns with a reveal table`).toBeGreaterThan(0);
}, 600_000);
