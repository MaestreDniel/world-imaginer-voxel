/**
 * The cost-ordered test sequencer (SP7b spec §2 item 3, D26; the CI work item's lever S). With no results cache in CI,
 * vitest's own order starts unknown files larger first, so the 51-line `params.metric.ts` (U2, single-threaded,
 * 132-257 s) waited for a worker behind the bigger files: about 64 s late in quick `rest` #3 and 172 s in fast `rest`
 * #1 (recon-obligations §2.3). `CostSequencer` starts every file this table knows longest first and the others after
 * them in vitest's order. `vitest.config.ts` imports this module and nothing else of the harness.
 */
import { relative } from 'node:path';
import { BaseSequencer, type TestSpecification } from 'vitest/node';

/** `seconds` keyed by file name → keyed `'<project>:<dir>/<name><suffix>'`. */
const costs = (project: string, dir: string, suffix: string, seconds: Record<string, number>): Record<string, number> =>
  Object.fromEntries(Object.entries(seconds).map(([name, s]) => [`${project}:${dir}/${name}${suffix}`, s]));

/**
 * Seconds per `'<project>:<repo-relative file>'`: each file's median over CI runs 46070335203 #1-#3 and 46082054948
 * (recon-obligations §2.1, the vitest reporter's per-file times in the job logs), for every metrics-quick, metrics-fast
 * and unit file those logs list, and since SP7f for the integration files (their own run, named there). A file run by
 * several jobs of a run (terrain and surface by profile and slice, waterfalls by slice, caves by group) counts its
 * longest there; `metrics-merge`, which generates nothing, is left out.
 * The times are contended ones (3 vitest workers on a 4-CPU runner), so they order files and do not add up to a job.
 * Re-measured from the job logs when the shards move a long file; a new file runs after the known ones until then.
 * The entries re-read since are named in the comments above them, each with its own runs (SP7c Task 3's review,
 * minor 1): SP7b's fast `params` and unit livenessSp7a parts; SP7c's quick `params`, `noise`, `fluidSim`, `region` and
 * `dt1Sim`, and fast `persist`, `fluidSim`, `region` and `dt1Sim`.
 */
export const FILE_COST: Readonly<Record<string, number>> = Object.freeze({
  ...costs('metrics-quick', 'test/metrics', '.metric.ts', {
    // SP7c spec §1 (lever 1; Task 3): `params` ran U2 in two leaf ranges (`METRICS_U2_PART` 0/2 in `region-params`, 1/2
    // in `render`; three since SP7e, below), so its entry was the larger part's median over the two cold runs of run
    // 47483001286 (#1, #2): part 1 in `render` 169.9 and 174.5 s (part 0 in `region-params` 135.8 and 172.6 s), was 198.1
    // for the whole U2. `noise`, quick `rest`'s longest file, re-read from the same runs (117.8 and 139.5 s), was 177.3;
    // still `rest`'s longest.
    // SP7c spec §14 (Task 38; rulings R29): `fluidSim` (F1-F3, quick `rest`) measured in a cold local run of quick `rest`
    // (its region cache removed, as CI's `rest` saves none; pinned to 4 CPUs, 3 workers): 127.3 s with F2's quick flood
    // to rest, beside noise 158.4 s (was 20, estimated at Task 36); `rest`'s two longest files start together. Re-read at
    // MP3 from CI cold run 48106467555 (rulings R34 m-2, R38): 142.7 s with F2's quick flood at cap 256 (quick `rest` 2:51).
    // SP7d Task 21 (2026-12-17): fluidSim re-read cold locally (region cache moved away, --maxWorkers=3) after F2's re-pose:
    // 173.0 s (F2's quick flood 137.1 s of it); × 1.69 + 25 s = 5:17.
    // SP7d Task 21b (2026-12-17; rulings R30): re-read the same way after F2's quick flood was re-pinned lighter (CI run
    // 49969495360 read quick `rest` 7:34 on an EPYC 7763, the flood's test 302.4 s): 109.5 s (the flood's test 74.2 s of
    // it); on a 7763, max(noise 289 s, 126 s + 2.21 × 74.2 s) + 23 s = 5:13.
    // SP7d Task 21c (rulings R33): F2's tests left `fluidSim` for `fluidSimF2` (it rides `surface-large-slice-0` whole),
    // both read from CI run 50002926509's quick `rest` log (an EPYC 7763; the file 307.8 s): `fluidSimF2` F2's tests,
    // 201.1 s (the breaches test pays the flood), `fluidSim` the rest, 106.7 s (was 109.5, the whole file read locally).
    // SP7c Task 41b (rulings R40): DT1's sim part moved from `region` into `dt1Sim` (quick `rest`); both read from CI run
    // 48134738565 (Task 41's push): `region` 293.6 s less its sim test's 44.1 s (was 201.8), `dt1Sim` that test's 44.1 s.
    // SP7d Task 11c (rulings R20): `caves` measures its default group in two parts (`METRICS_CAVE_PART`, in `caves` and
    // beside `surface-large-slice-1`), so its longest run is a whole group's: the biomes group in `caves-biomes-persist`,
    // 194.2 s, the median of Task 11b's cold pair 49871094188 and 49872560744 (194.9 and 193.5 s; the presets group
    // 208.7 and 153.4 s, median 181.1); was 243.1, the default group whole (304-309 s on EPYC 7763/9V74 draws since then).
    // SP7d Task 11d (rulings R24): the split uneven, part 0 four regions (209.9 of the six's 305.3 s summed
    // `CAVE_REGION_COST`); its file estimated 125-165 s from Task 11c's three-region part (90.5-119.1 s × 209.9 / 151.4),
    // still below the biomes group's, so the entry stays.
    // SP7d Task 27e (rulings R47): the shards these notes name are the ones of their dates; Task 27e's table is in
    // `metricShards.mjs`. `surface` holds `islandBranchOnGround` alone since Task 27d (S1-S3, B4 and B2 run in
    // `terrain`): 12.5 s, the median over the six full passes 50002926509 to 50254312730 of the file's time less its S1
    // test's, which paid the columns (7.9-16.8 s; was 181.4), so it starts last in `terrain-surface-default`.
    // SP7f §10 (Task 26a): `persistCopies` (E6 and E7) split off `persist`, both from CI run 50718058145's `persist-render`
    // (a Xeon 6975P-C, about 0.63 of an EPYC 7763's time): E6's and E7's tests 52.6 and 36.5 s of the file's 190.0 s.
    // From the same run, on the rule of 5 x 5 columns: `caves` (its longest group, the biomes; a 9V74; was 194.2), `region`
    // (a 7763; was 249.5) and `render` (was 161.7). `fluidSim` is its 232.0 s with 'F1 recorded', 140.1 s of it, scaled
    // by the array world's kept sections (Task 23f: that test 52.7 s to 3.2 s locally); was 106.7; read
    // since on CI's cold run 51096407342: 112.1 s.
    // SP7e Task 6 (its spec §16.1): U2 in three parts, 0/3 (the old 0/2) in `region-params`, 1/3 in `caves-presets-params`
    // and 2/3 in `terrain-surface-large-slice-0`. The longest is 0/3: alone on the laptop 80.0 s, 1/3 75.2 and 2/3 49.8
    // (1/2 105.4). So `params` is the median of 0/2's two CI reads above, 135.8 and 172.6 s (was 172.2, 1/2's).
    // SP7e Task 44: `lavaSim` 12.4, read on the laptop with its regions not cached (was 20, estimated at Task 20).
    // SP7e Task 45: `dt1Lava` 44.1, estimated: it and `dt1Sim`, nearly the same work, both read 18.9 s on the laptop, so it
    // takes `dt1Sim`'s CI time. At 18.9 it would start last in quick `rest`, projected past the job's 5:00 on a 7763; it
    // runs in `caves-presets-params` (rulings R52).
    // SP7e Task 82 (its spec §16.1): from two cold full runs of one commit, 51971196990 and 51969190822, the median of
    // each run's longest. In `caves-presets-params`, on an EPYC 7763 both times: `params` 245.9 and 246.9 s (1/3, no
    // longer 0/3; was 154.2), `caves` 226.1 and 226.8 (the presets group, no longer the biomes one; was 216.2), `dt1Lava`
    // 102.4 and 103.8 (was 44.1) and `lavaSim` 65.1 and 64.1 (was 12.4). In `rest` `fluidSim` 83.3 s on a 9V45 and
    // 122.3 on a 9V74 (was 112.1).
    // SP8b1 Task ci (its spec §8): `regionSettle` (DT1's settle parts and `blocks`) and `dt2` split off `region`, from
    // `region-params` of CI runs 52915496955 and 52917362913, on an EPYC 7763 both times: `region`'s own test 171.1 and
    // 173.0 s (the file was 264.9), DT2's 55.8 and 56.7, the rest of the file 75.8 and 75.4. `features`, whole: 142.3 s on
    // a Xeon 6975P-C, 176.3 on a 9V74 and 221.6 on a 7763 (runs 52915496955, 52917362913 and 52922066893).
    // SP8b1's split of `edit` (its spec §8): L3's and E5's tests in `caves-biomes-edit` of CI run 53175487607, on an EPYC
    // 7763: 212.5 and 69.0 s (the file was 230.1). Its split of `caves`: B5's test there, 32.6 s. `caves` keeps its entry,
    // the presets group's, which never held B5.
    // SP8b1 spec §8, `biomes`: B4 reads the lakes only where it needs them. The file took 48.1 and 56.0 s in quick `rest`
    // on the laptop and 13.3 and 15.1 since, so 15.2 by that ratio (was 55.2): `presets` starts before it. On fast it keeps
    // its entry, and `clipboard`, whose E5 takes a third less, keeps both.
    caves: 226.5, edit: 212.5, editSession: 69, lakeWindows: 32.6, persist: 100.9, persistCopies: 89.1, terrain: 229.7, clipboard: 212.3,
    region: 172.1, regionSettle: 75.6, dt2: 56.3, features: 176.3, apply: 199.4,
    waterfalls: 187.5, surface: 12.5, params: 246.4, light: 164, render: 149.7, fluidSimF2: 201.1, fluidSim: 102.8,
    noise: 128.7, stream: 89.6, biomes: 15.2, presets: 49.5, dt1Sim: 44.1, dt1Lava: 103.1, water: 26.9, relief: 20.5, lavaSim: 64.6, g1: 0.2,
    blocks: 0,
  }),
  ...costs('metrics-fast', 'test/metrics', '.metric.ts', {
    // `params`: U4 alone since SP7b Task 8 (U2 skipped on fast, rulings R15; 0.3 s locally), was 187.1 with U2.
    // SP7c spec §14 (Task 38): `fluidSim` (F1, F3; F2 skipped on fast) re-read locally, 8.5 s (was 15, estimated at Task 36).
    // SP7c Task 41b (rulings R40): from CI run 48134738565 (Task 41's push; fast `rest` 5:53): `persist` 264.7 s (was
    // 136.1), `fluidSim` 65.8 (F1 at cap 256 since Task 39; was 8.5), `region` 129.3 s less its sim test's 63.0 s, 66.3
    // (was 56.8), and `dt1Sim` (DT1's sim part, split off `region`) that test's 63.0 s.
    // SP7d Task 21c (rulings R33): `fluidSimF2`, F2's tests split off `fluidSim`, on fast F2's flood skipped (its tests
    // there read F2.tickP95Ms' JSON and the two harness units, under 0.1 s); `fluidSim` keeps F1 and F3.
    // SP7d Task 27e: `surface` is `islandBranchOnGround` alone, 2.8 s, read as on quick (2.6-3.5 s; was 150).
    // SP7f §10 (Task 26a): `persistCopies` split off `persist`, from CI run 50718058145's fast `rest` (an EPYC 9V74 at about
    // a 7763's speed): E6's and E7's tests 86.0 and 87.6 s of the file's 290.9 s.
    // The same run's `render` (was 49.1), `region` (a Xeon 6975P-C; was 66.3) and `fluidSim`, its 181.7 s with 'F1
    // recorded', 168.1 s of it, scaled as on quick (was 65.8); read since on CI's cold run 51096407342: 16.8 s.
    // SP7e Task 82, from the two runs named on quick: `caves` 248.1 s on an EPYC 7763 and 141.9 on a 9V45 (was 273.1),
    // `fluidSim` 13.4 on a Xeon 6975P-C and 16.6 on a 9V74 (was 16.8). `lavaSim` and `dt1Lava` run nothing on fast.
    // SP8b1 Task ci: `regionSettle` and `dt2` split off `region` as on quick, the medians of runs 52900008057, 52915496955,
    // 52917362913 and 52922066893: `region`'s own test 46.6 s (the file was 81.1), DT2's 4.2, the rest of the file 79.8.
    // SP8b1's split of `edit`, from the same run as on quick, `rest` on an EPYC 9V74: L3's and E5's tests 30.9 and 54.0 s
    // (the file was 94.4). Its split of `caves`: B5's test in `caves-clipboard-dt1`, 4.4 s on a 9V45;
    // `caves` keeps its entry, which still counts them, as they do not change the order.
    // SP8b1's shared terrain (its spec §8): `persistCopies`, `persist` and `clipboard` take about a quarter less on the
    // laptop, `caves` about a twentieth, and quick `apply` and `stream`, whose second run takes its terrain from the first, a
    // third; fast `apply` and `stream` about a quarter. Quick `params`' part 2/3 takes a third less too; its entry is the
    // longest part's. Not read on CI yet, so they keep their entries, here and on quick. In each quick job the order would
    // stay. Here `clipboard` would start after `regionSettle`, `apply` after `light`, and `stream` after `edit`.
    terrain: 268.7, caves: 195, lakeWindows: 4.4, persistCopies: 173.6, persist: 117.3, edit: 30.9, editSession: 54, clipboard: 92.3,
    region: 46.6, regionSettle: 79.8, dt2: 4.2, dt1Sim: 63, render: 64.3, fluidSim: 15, apply: 47.8, light: 38.2, stream: 37, presets: 23.7,
    noise: 17.9, biomes: 15,
    water: 8.9, relief: 6.4, surface: 2.8, params: 0.3, g1: 0.2, fluidSimF2: 0, lavaSim: 0, dt1Lava: 0, blocks: 0,
  }),
  ...costs('unit', 'test/unit', '.test.ts', {
    // SP7d Task 11 (its spec §7.1, trial D adopted; controller's rulings R14): every unit entry re-read as the mean of
    // the per-file times in the unit jobs' logs of the two cold runs 49728188735 and 49729177830 (trial D: the unit
    // shards at `--maxWorkers=4`, four workers on a 4-CPU runner), all 356 files; was each file's median over the runs
    // above (SP7b Task 8's livenessSp7a parts re-read from 46267218662 #1-#3), 20 of SP7b's and SP7c's files and SP7d's
    // impactMap and select unknown. The times are contended ones (four workers) and carry the runner draw: both runs
    // ran `unit (heavy-a)` on the slower AMD EPYC 7763, so heavy-a's files sum 854 s here against 490 s in the baseline
    // cold pair 49722278168 and 49724021752 (heavy-b 813 against 747 s, liveness 809 against 560, rest 829 against 703).
    // SP7f §10 (Task 26a), re-read from CI run 50718058145, one draw each: `livenessSp7aIsland` 84.9 (a Xeon 6975P-C; was
    // 38.1), `localFlow` 41.5 (an EPYC 7763; was 11), and on a 9V45, about 0.55 of a 7763's time, `refsSettle` 37.4 (was
    // 25.1), `regionHarness` 26.2 (23.2), `decorateStage` 24.8 (5.6), `surfaceScatter` 24.7 (7.3), `settle` 13.6 (5.6) and
    // the new `cappedOffers` 0.3. `simHarness` is newer than that run: 5.3 s on cold run 51096407342 (was 4.6, estimated).
    // SP7e Task 82, from the two runs named on quick, SP7e's new files and `localFlow`. In `liveness`, on an EPYC 7763 both
    // times: `lavaStep` 7.5 and 7.1 s (was 1.5), `lavaClock` 5.0 and 4.1 (1), `wake` 4.4 and 4.3 (1.3), `evaporation` 2.6
    // and 2.9 (1.1), `fluidReturn` 1.9 and 1.5 (0.1), `current` 0.1 (0.3), `bucketSlot` 0.1 (0.3), `laptopParts` 0.1 and
    // `goldens.sp7e` 0.01 (1). In `heavy-b` `localFlow` 49.9 s on a Xeon 6975P-C and 64.2 on an 8573C (was 41.5).
    // Read there too and left as they were, both together: `fluidSim` 59.1 and 58.5 s (22.2 here) and `simHandler` 43.1 and
    // 43.5 (17.9). `simHandler` is a sentinel, and at 43.3 the sentinels' sum passes its 60 s (`select.test.ts`), which are
    // meant on the laptop (SP7d spec §5.2) while this table holds CI's seconds: no limit is broken. `fluidSim`
    // alone at 58.8 would start `simHandler` last and end `liveness` 6 to 9 s later (four workers modelled).
    // SP8b1 Task ci: `refsSettle` (was 37.4) read 106.3 to 141 s, median 115.6, in the last five runs that hold SP8b1's
    // Task 12 and its later cases (52889953851 to 52922066893), times 0.56, the laptop's reading with the reference that keeps
    // what stands over the one before it (28.1 and 50.2 s).
    // SP8b1 Task 24: `uiSmoke` (was 3.8) with SP8a's and SP8b1's links, 46.5, 54.8 and 46.3 s in runs 52922066893,
    // 52985931263 and 52990541917, the median.
    // SP8b1 Task cheap (rulings R49): times the laptop's reading after over the one before, no region
    // cached: `cavesMetric` (was 185.1) 0.65, one pair pinned to 4 CPUs (76.3 and 49.3 s; 63.5 and 38.1 s unpinned); the
    // other three by the median of three each, `water` (87.1) 0.746, `refsReveal` (43.3) 0.754 and `refsSettle` (64.7) 0.853.
    // SP8b1's box shortcut in U2's biome witness search (its spec §8): `livenessCaveBiomes` takes 0.70 of its time on the
    // laptop, its new comparison with the whole grid included (34.9 and 35.4 s to 24.9 and 24.4 s). Not read on CI yet, so
    // it keeps its entry, as the metric files above do; at 62 it would start after `relight`,
    // `surfaceFuzzFloors` and `workerPool`, the fifth of `heavy-c` and not its second.
    // SP8c1: `soundPlaces` and `soundBank` read 37.6 and 10.8 s on a 9V74 (run 53259447886), times 0.53 and 0.31, what
    // Task 15c left of each on the laptop.
    // SP8c1 Task 24d: `surfaceFuzzFloors` split off `surfaceFuzz` (was 193.7), which read 250 s on an EPYC 7763 (run
    // 53266917444), the moved fuzz 100 s of them: that share, 0.4, of the entry, and the rest stays `surfaceFuzz`'s.
    surfaceFuzz: 116.2, surfaceFuzzFloors: 77.5, cavesMetric: 120.3, sliceJob: 167.9, livenessSp7aWater: 128.1, surfaceFuzzCaves: 116.3,
    cavesBiomes: 90.8, treeMutator: 90.1, zeroAlloc: 89.2, livenessCaveBiomes: 88.8, water: 65, relight: 77.9,
    livenessSp7aIsland: 84.9, liveness: 77.2, floatingRules: 75.3, springs: 68.2, terrainScatter: 66.8,
    fieldSlice: 65, workerPool: 64.8,
    densityFast: 57.6, localFlow: 57.1, terrainStage: 54.5, simEdits: 53.3, terrainHeap: 53.3, uiSmoke: 46.5, refsReveal: 32.6,
    'goldens.sp7a': 39, refsSettle: 55.2, livenessBands: 34.9, livenessSp7aLava: 34.5, 'goldens.sp6b': 30,
    aquifer: 29.8, carve: 29,
    reviewSlices: 28, caveTerms: 26.2, regionHarness: 26.2, tile: 25.1, 'goldens.sp3e': 24.9, decorateStage: 24.8,
    surfaceScatter: 24.7, protocol: 24.4,
    caveTags: 24.3, riverMouth: 22.8, crossSectionVoxels: 22.5, caveContinuity: 22.3,
    fluidSim: 22.2, livenessSp7a: 21.7, densityDefaults: 21.2, meshColumn: 20.2, presetTrees: 18.9, fluidStep: 18.2,
    simHandler: 17.9, surfaceProbe: 17.7, refsCarve: 17.3, floatingIslands: 16.9, dt2Column: 16.8, fieldSlicePool: 16.4,
    bench: 16.1, worldPage: 15.9, aquiferPoint: 15.3, 'goldens.sp3a': 15, splineFixtures: 15, surfacePass: 13.7,
    settle: 13.6, columnStage: 13.6, carverPaths: 13, 'goldens.sp6a': 12.9, surfaceCompile: 12.7, 'goldens.sp2a': 12.6,
    modifyMode: 12.3, meshXray: 12, stressScene: 11.7, shards: 11.2, impactMap: 11, region: 10.4, worldProtocol: 10,
    caveFinder: 9.4, coordinator: 9.3, regionCache: 9.1, diffCodec: 8.9, fieldSliceHeavy: 8.4, densityReference: 8.3,
    waterfallSample: 8.2, simWriter: 8.1, densityResolve: 7.5,
    revealTable: 7.2, columnTable: 6.6, hash: 6.6, livenessSp6b: 6.6, densityBounds: 5.8,
    cornerSample: 5.3, lightInitial: 5.1, wetCover: 5.1, canonical: 5, 'goldens.sp3c': 5, detMath: 4.9,
    clipboard: 4.6, contactRounds: 4.6, fieldSliceJob: 4.6, simHarness: 5.3, meshFluid: 4.5, densityMinSkip: 4.4, surfaceDefaults: 4.3,
    surfaceReference: 4.3, columnPoint: 4.2, splineHermite: 4.2, archipelago: 4, cavePicker: 4, caveCulling: 3.9,
    densityCompile: 3.8, meshReveal: 3.8, spawn: 3.8, densitySoundBounds: 3.7, worldsMenu: 3.7,
    benchGates: 3.6, fluidLight: 3.5, clipboardCodec: 3.2, permanence: 3.2, worldLock: 3.2, store: 3,
    raycastVisible: 2.9, drainMap: 2.7, padded: 2.6, 'goldens.sp3b': 2.3, perfHook: 2.3, regionMesh: 2.3,
    revealSprings: 2.3, splineStats: 2.2, rings: 2.1, presetFile: 1.8, surfaceEstimate: 1.8, coords: 1.7, flood: 1.7,
    densityFuzz: 1.6, meshGreedy: 1.6, regionBatch: 1.6, densityNodes: 1.4, islandMask: 1.4, lightmap: 1.3,
    paramPanelModel: 1.3, profiles: 1.3, raycast: 1.3, biomeShares: 1.2, finalHeightmaps: 1.2, splineValidate: 1.2,
    surfaceScan: 1.2, seed: 1.1, select: 1.1, wiworld: 1.1, detmathOracle: 1, fieldSliceNonFinite: 1, saves: 1,
    zeroAllocNoInline: 1, densityTab: 0.9, 'goldens.sp1': 0.9, harnessHelpers: 0.9, noise: 0.9, revealArrival: 0.9,
    session: 0.9, splineWeights: 0.9, defaultTrees: 0.8, ghost: 0.8, inlined: 0.8, inspectorEditor: 0.8, jsonText: 0.8,
    lattice3: 0.8, walk: 0.8, biomeTableModel: 0.7, inspectorModel: 0.7, json: 0.7, pasteBlocks: 0.7,
    terrainRetune: 0.7, densitySource: 0.6, mapOverlay: 0.6, paramPanel: 0.6, patch: 0.6, biomes: 0.5,
    crossSection: 0.5, inspectorForm: 0.5, kv: 0.5, shape: 0.5, sliceModel: 0.5, surfaceBands: 0.5, zMetrics: 0.5,
    applyControl: 0.4, inspectCost: 0.4, mapSession: 0.4, materials: 0.4, pasteBatch: 0.4, revealManager: 0.4, sab: 0.4,
    splineEditorModel: 0.4, storeReopen: 0.4, surfaceReferenceNodes: 0.4, capTrees: 0.3, colFieldBounds: 0.3,
    cappedOffers: 0.3, current: 0.1, bucketSlot: 0.1, 'goldens.sp7e': 0, 'goldens.sp8b1': 4.6,
    soundPlaces: 20, soundBank: 3.3,
    densityExpr: 0.3, jobHeap: 0.3, lakes: 0.3, mapState: 0.3, packing: 0.3, paramTrees: 0.3, previewDriver: 0.3,
    renderer: 0.3, schemaSp2a: 0.3, selftestPage: 0.3, sliceCost: 0.3, streamScore: 0.3, blockRegistry: 0.2,
    clipboardStore: 0.2, crossSectionModel: 0.2, editPath: 0.2, editWriter: 0.2, fieldSliceGeometry: 0.2,
    fieldSliceProtocol: 0.2, fileCost: 0.2, frameStep: 0.2, generatedBlocks: 0.2, measureChrome: 0.2,
    nightVision: 0.2, physics: 0.2,
    png: 0.2, presetWindows: 0.2, regionGrid: 0.2, rivers: 0.2, splineDrawer: 0.2, surfaceResolve: 0.2, teleport: 0.2,
    worldPool: 0.2, autosave: 0.1, benchFiles: 0.1, biomeTableDom: 0.1, blockHistory: 0.1, cavesTab: 0.1, climate: 0.1,
    dayNight: 0.1, fnvStream: 0.1, gv8Trees: 0.1, help: 0.1, input: 0.1, loadingScreen: 0.1, meshBoxes: 0.1,
    noiseStats: 0.1, palette: 0.1, pool: 0.1, presetsTab: 0.1, reclaim: 0.1, rng: 0.1, selectTool: 0.1,
    sessionValidation: 0.1, settingsPanel: 0.1, simClient: 0.1, simReader: 0.1, sliceView: 0.1, sp6aTrees: 0.1,
    spikeBench: 0.1, splineEdit: 0.1, stage: 0.1, surfaceConditions: 0.1, surfaceRules: 0.1, surfaceSource: 0.1,
    // SP8a Task 24b4: SP8a's ten new files, read from CI run 52535792024 (2026-12-29), one draw each: `heavy-c` on a Xeon
    // 8573C (`painters`, `gallery`, `tilePaint`, `paintCore`, `textureClient`, `textureTiles`) and `heavy-a` on an EPYC 9V45.
    painters: 10.3, gallery: 3.8, tilePaint: 1.9, paintCore: 1.2, textureClient: 0.5, textureTiles: 0,
    meshCross: 0.2, tintTexture: 0.1, climateColors: 0.1, tileIcons: 0,
    lavaStep: 7.3, lavaClock: 4.5, wake: 4.4, evaporation: 2.7, ores: 2.1, lavaLakes: 6, freeze: 9, brokenIce: 15, v11World: 9, fluidReturn: 1.7, laptopParts: 0.1,
    toolbar: 0.1, aux: 0, base64url: 0, biomeSize: 0, blockDefs: 0, blockTags: 0, boxTable: 0, buildHud: 0,
    capabilityRules: 0, capacity: 0, clickAction: 0, columnSlices: 0, connectivity: 0, constants: 0, context: 0,
    cull: 0, diffStore: 0, disposers: 0, editLatency: 0, effOpacity: 0, epochs: 0, fallback: 0, firstView: 0,
    flatColors: 0, flight: 0, floatingOrigin: 0, fluidFinite: 0, fluidRules: 0, fly: 0, fogEase: 0, fogMath: 0,
    fpsLimiter: 0, frameNotice: 0, frameStats: 0, frameTiming: 0, governance: 0, graphicsPresets: 0, gv9Trees: 0,
    highlight: 0, holdRepeat: 0, hotbar: 0, hoverPanel: 0, hud: 0, inspectorHover: 0, interaction: 0, invalidation: 0,
    jsonLeaf: 0, keymap: 0, keys: 0, kit: 0, labState: 0, layout: 0, lightQueue: 0, lock: 0, mapArrow: 0, mapLatency: 0,
    mapOpen3d: 0, mapTool: 0, mapView: 0, meshPayload: 0, metric: 0, modeTip: 0, notice: 0, pageScroll: 0, panoramas: 0,
    placeDialog: 0, places: 0, placesTab: 0, registryChecks: 0, renderDistance: 0, schema: 0, schemaShape: 0,
    schemaSp3b: 0, schemaSp3c: 0, section: 0, seedBox: 0, selection: 0, settings: 0, shapeFile: 0, simRing: 0,
    sp5cTrees: 0, spikeVerdict: 0, sprintTap: 0, stateBounds: 0, stateLock: 0, surfaceAnalysis: 0, throttle: 0,
    tileSource: 0, tips: 0, u2Parts: 0, uploadBudget: 0, urlWriter: 0, viewport: 0, worldQuery: 0, worldReload: 0,
    worldTop: 0, xrayPalette: 0, xrayStrip: 0, ymod16: 0,
  }),
  // SP7f §10 (Task 26a): the integration files, which CI's `check` ran in vitest's order (`loadRun` started last and ran
  // alone for 33 s), from run 50718058145's `check` (an EPYC 9V74 at a 7763's speed). `loadRun` is its 84.4 s less the
  // 17.7 s of the RD 4 run its first two tests now share; read since on cold run 51096407342 (a 9V74): 88.7 s.
  // SP7e Task 82 leaves `caveSavedWorld` and `loadRun` as they are: these seconds order the files of `check` only, and on a
  // full pass both now run alone, after a quick shard (61.1 and 57.6 s, 51.9 and 39.8 s in the two runs named there). In
  // `check`, beside the others, they read 120 and 101 s on an EPYC 7763 (run 51783628768, SP7e's spec §16.1).
  // SP8b1: `caveSavedWorld` takes 0.55 of its time since its opens share their terrain (69.4 to 38.3 s alone on the laptop).
  // `loadRun` takes 0.69 of its since its runs share theirs (33.5 to 23.3 s alone, on four of the laptop's CPUs).
  // Both keep their entries, and so their early start, until `check` is read again.
  ...costs('integration', 'test/integration', '.test.ts', {
    apply: 168.9, streaming: 137, edit: 105.2, caveSavedWorld: 90.7, loadRun: 88.7, region: 86, twoWorkers: 26.1,
    worldJobs: 12, slabFuzz: 7.8, columnTableFuzz: 3.1, spikeStore: 0.8,
  }),
  ...costs('integration-serial', 'test/integration', '.test.ts', { fieldSlice: 11.7, abort: 4.5, fieldSliceCalibration: 0.7 }),
});

/**
 * The order to start `keys` in: the indices of the keys `cost` knows, longest first (ties by key), then the others in
 * their given order.
 */
export function costOrder(keys: readonly string[], cost: Readonly<Record<string, number>>): number[] {
  const known: number[] = [];
  const unknown: number[] = [];
  keys.forEach((k, i) => (Object.hasOwn(cost, k) ? known : unknown).push(i));
  known.sort((a, b) => cost[keys[b]!]! - cost[keys[a]!]! || (keys[a]! < keys[b]! ? -1 : keys[a]! > keys[b]! ? 1 : 0));
  return [...known, ...unknown];
}

/**
 * `vitest.config.ts`' sequencer: vitest's own order (`super.sort`, which the files the table does not know keep), then
 * reordered stably by `costOrder` over `FILE_COST`, each file keyed as vitest keys its results cache. The pool still
 * runs each `sequence.groupOrder` group apart (integration after the others) whatever the order.
 */
export class CostSequencer extends BaseSequencer {
  override async sort(files: TestSpecification[]): Promise<TestSpecification[]> {
    const sorted = await super.sort(files);
    const root = this.ctx.config.root;
    const order = costOrder(sorted.map((s) => `${s.project.name}:${relative(root, s.moduleId)}`), FILE_COST);
    return order.map((i) => sorted[i]!);
  }
}
