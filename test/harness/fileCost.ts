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
 * and unit file those logs list. A file run by several jobs of a run (terrain and surface by profile and slice,
 * waterfalls by slice, caves by group) counts its longest there; `metrics-merge`, which generates nothing, is left out.
 * The times are contended ones (3 vitest workers on a 4-CPU runner), so they order files and do not add up to a job.
 * Re-measured from the job logs when the shards move a long file; a new file runs after the known ones until then.
 * The entries re-read since are named in the comments above them, each with its own runs (SP7c Task 3's review,
 * minor 1): SP7b's fast `params` and unit livenessSp7a parts; SP7c's quick `params`, `noise`, `fluidSim`, `region` and
 * `dt1Sim`, and fast `persist`, `fluidSim`, `region` and `dt1Sim`.
 */
export const FILE_COST: Readonly<Record<string, number>> = Object.freeze({
  ...costs('metrics-quick', 'test/metrics', '.metric.ts', {
    // SP7c spec §1 (lever 1; Task 3): `params` runs U2 in two leaf ranges (`METRICS_U2_PART` 0/2 in `region-params`, 1/2
    // in `render`), so its entry is the larger part's median over the two cold runs of run 47483001286 (#1, #2): part 1
    // in `render` 169.9 and 174.5 s (part 0 in `region-params` 135.8 and 172.6 s), was 198.1 for the whole U2. `noise`,
    // quick `rest`'s longest file, re-read from the same runs (117.8 and 139.5 s), was 177.3; still `rest`'s longest.
    // SP7c spec §14 (Task 38; rulings R29): `fluidSim` (F1-F3, quick `rest`) measured in a cold local run of quick `rest`
    // (its region cache removed, as CI's `rest` saves none; pinned to 4 CPUs, 3 workers): 127.3 s with F2's quick flood
    // to rest, beside noise 158.4 s (was 20, estimated at Task 36); `rest`'s two longest files start together. Re-read at
    // MP3 from CI cold run 48106467555 (rulings R34 m-2, R38): 142.7 s with F2's quick flood at cap 256 (quick `rest` 2:51).
    // SP7c Task 41b (rulings R40): DT1's sim part moved from `region` into `dt1Sim` (quick `rest`); both read from CI run
    // 48134738565 (Task 41's push): `region` 293.6 s less its sim test's 44.1 s (was 201.8), `dt1Sim` that test's 44.1 s.
    caves: 243.1, edit: 230.1, persist: 229.8, terrain: 229.7, clipboard: 212.3, region: 249.5, apply: 199.4,
    waterfalls: 187.5, surface: 181.4, params: 172.2, light: 164, render: 161.7, fluidSim: 142.7, noise: 128.7,
    stream: 89.6, biomes: 55.2, presets: 49.5, dt1Sim: 44.1, water: 26.9, relief: 20.5, g1: 0.2, blocks: 0,
  }),
  ...costs('metrics-fast', 'test/metrics', '.metric.ts', {
    // `params`: U4 alone since SP7b Task 8 (U2 skipped on fast, rulings R15; 0.3 s locally), was 187.1 with U2.
    // SP7c spec §14 (Task 38): `fluidSim` (F1, F3; F2 skipped on fast) re-read locally, 8.5 s (was 15, estimated at Task 36).
    // SP7c Task 41b (rulings R40): from CI run 48134738565 (Task 41's push; fast `rest` 5:53): `persist` 264.7 s (was
    // 136.1), `fluidSim` 65.8 (F1 at cap 256 since Task 39; was 8.5), `region` 129.3 s less its sim test's 63.0 s, 66.3
    // (was 56.8), and `dt1Sim` (DT1's sim part, split off `region`) that test's 63.0 s.
    caves: 273.1, terrain: 268.7, persist: 264.7, surface: 150, edit: 94.4, clipboard: 92.3,
    region: 66.3, fluidSim: 65.8, dt1Sim: 63, render: 49.1, apply: 47.8, light: 38.2, stream: 37, presets: 23.7, noise: 17.9, biomes: 15,
    water: 8.9, relief: 6.4, params: 0.3, g1: 0.2, blocks: 0,
  }),
  ...costs('unit', 'test/unit', '.test.ts', {
    // livenessSp7a (303 s) split by leaf group in SP7b Task 8's lever 8c (spec §2, rulings P4): each part's median over
    // Task 8's runs 46267218662 #1-#3 (the aquifer group with the audit; the water, island and lava springs groups).
    cavesMetric: 262.1, surfaceFuzz: 174.5, sliceJob: 171.8, livenessCaveBiomes: 143.1, livenessSp7aWater: 134.6,
    livenessBands: 109.6, liveness: 95, livenessSp6b: 76.1, workerPool: 64.9, treeMutator: 64.5, terrainHeap: 63,
    livenessSp7a: 61.6, livenessSp7aIsland: 61.1, livenessSp7aLava: 53.6, terrainStage: 51.9, terrainScatter: 49.2, floatingRules: 48.5, relight: 45.9, water: 44.1, zeroAlloc: 39.3,
    springs: 36.1, fieldSlice: 36, simEdits: 26.7, densityFast: 25.5, densityDefaults: 25.1, 'goldens.sp7a': 20.9,
    floatingIslands: 20.8, 'goldens.sp6b': 20, carve: 16.4, surfaceProbe: 15.7, aquifer: 15.6, refsSettle: 15.1,
    tile: 14.9, caveTerms: 14.3, reviewSlices: 14.3, regionHarness: 14, protocol: 13.3, carverPaths: 13.1,
    'goldens.sp3e': 13, caveTags: 12.9, crossSectionVoxels: 12.9, meshColumn: 12.6, modifyMode: 12.3, columnStage: 11.8,
    caveContinuity: 11.1, presetTrees: 10.9, refsCarve: 10.3, fieldSlicePool: 9.5, aquiferPoint: 8.7,
    'goldens.sp3a': 8.7, dt2Column: 8.5, 'goldens.sp6a': 7.9, surfacePass: 7.6, shards: 7.1, worldProtocol: 6.6,
    splineFixtures: 6.4, bench: 6.1, caveFinder: 5.9, 'goldens.sp2a': 5.8, regionCache: 5.5, simHandler: 5.4,
    fieldSliceHeavy: 5.1, diffCodec: 4.9, waterfallSample: 4.9, stressScene: 4.8, densityReference: 4.7,
    surfaceCompile: 4.7, surfaceScatter: 4.7, region: 4.6, coordinator: 4.5, worldPage: 4.3, densityResolve: 4,
    columnTable: 3.8, hash: 3.7, fieldSliceJob: 3.5, worldsMenu: 3.5, cornerSample: 3.4, densityBounds: 3.3,
    densityMinSkip: 3.2, worldLock: 3.2, detMath: 2.9, padded: 2.9, lightInitial: 2.8, wetCover: 2.8,
    'goldens.sp3c': 2.7, canonical: 2.6, clipboard: 2.6, decorateStage: 2.6, surfaceReference: 2.6, archipelago: 2.5,
    benchGates: 2.4, meshXray: 2.4, splineHermite: 2.4, surfaceDefaults: 2.4, columnPoint: 2.3, cavePicker: 2.2,
    densitySoundBounds: 2.2, densityCompile: 2.1, uiSmoke: 2.1, spawn: 2, store: 1.9, caveCulling: 1.8,
    clipboardCodec: 1.8, settle: 1.8, raycastVisible: 1.7, regionMesh: 1.4, splineStats: 1.4, 'goldens.sp3b': 1.3,
    perfHook: 1.3, rings: 1.2, presetFile: 1, coords: 0.9, densityNodes: 0.9, islandMask: 0.9, surfaceEstimate: 0.9,
    densityFuzz: 0.8, meshFluid: 0.8, meshGreedy: 0.8, regionBatch: 0.8, finalHeightmaps: 0.7, flood: 0.7,
    lightmap: 0.7, profiles: 0.7, raycast: 0.7, seed: 0.7, splineValidate: 0.7, surfaceScan: 0.7, biomeShares: 0.6,
    detmathOracle: 0.6, fieldSliceNonFinite: 0.6, 'goldens.sp1': 0.6, paramPanelModel: 0.6, session: 0.6, wiworld: 0.6,
    zeroAllocNoInline: 0.6, inlined: 0.5, inspectorEditor: 0.5, jsonText: 0.5, kv: 0.5, lattice3: 0.5, noise: 0.5,
    splineWeights: 0.5, biomeTableModel: 0.4, defaultTrees: 0.4, densityTab: 0.4, ghost: 0.4, harnessHelpers: 0.4,
    inspectorModel: 0.4, paramPanel: 0.4, pasteBlocks: 0.4, saves: 0.4, applyControl: 0.3, biomes: 0.3,
    crossSection: 0.3, densitySource: 0.3, inspectorForm: 0.3, json: 0.3, mapOverlay: 0.3, paramTrees: 0.3, patch: 0.3,
    sab: 0.3, selftestPage: 0.3, shape: 0.3, sliceCost: 0.3, surfaceBands: 0.3, terrainRetune: 0.3, walk: 0.3,
    zMetrics: 0.3, capTrees: 0.2, clipboardStore: 0.2, densityExpr: 0.2, inspectCost: 0.2, lakes: 0.2, mapSession: 0.2,
    mapState: 0.2, materials: 0.2, measureChrome: 0.2, pasteBatch: 0.2, renderer: 0.2, schemaSp2a: 0.2, sliceModel: 0.2,
    splineEditorModel: 0.2, storeReopen: 0.2, streamScore: 0.2, surfaceReferenceNodes: 0.2, surfaceResolve: 0.2,
    worldPool: 0.2, biomeTableDom: 0.1, blockHistory: 0.1, blockRegistry: 0.1, cavesTab: 0.1, climate: 0.1,
    colFieldBounds: 0.1, crossSectionModel: 0.1, editPath: 0.1, editWriter: 0.1, fieldSliceGeometry: 0.1,
    fieldSliceProtocol: 0.1, frameStep: 0.1, gv8Trees: 0.1, help: 0.1, jobHeap: 0.1, nightVision: 0.1, packing: 0.1,
    physics: 0.1, png: 0.1, pool: 0.1, presetWindows: 0.1, previewDriver: 0.1, regionGrid: 0.1, rivers: 0.1,
    selectTool: 0.1, sessionValidation: 0.1, sliceView: 0.1, sp6aTrees: 0.1, splineDrawer: 0.1, splineEdit: 0.1,
    surfaceConditions: 0.1, teleport: 0.1, toolbar: 0.1, autosave: 0, aux: 0, base64url: 0, benchFiles: 0, biomeSize: 0,
    blockDefs: 0, blockTags: 0, boxTable: 0, buildHud: 0, capabilityRules: 0, capacity: 0, clickAction: 0,
    columnSlices: 0, connectivity: 0, constants: 0, context: 0, cull: 0, dayNight: 0, diffStore: 0, disposers: 0,
    editLatency: 0, effOpacity: 0, epochs: 0, fallback: 0, firstView: 0, flatColors: 0, flight: 0, floatingOrigin: 0,
    fluidLight: 0, fluidRules: 0, fly: 0, fnvStream: 0, fogEase: 0, fogMath: 0, fpsLimiter: 0, frameNotice: 0,
    frameStats: 0, frameTiming: 0, governance: 0, graphicsPresets: 0, gv9Trees: 0, highlight: 0, holdRepeat: 0,
    hotbar: 0, hoverPanel: 0, hud: 0, input: 0, inspectorHover: 0, interaction: 0, invalidation: 0, jsonLeaf: 0,
    keymap: 0, keys: 0, kit: 0, labState: 0, layout: 0, lightQueue: 0, loadingScreen: 0, lock: 0, mapArrow: 0,
    mapLatency: 0, mapOpen3d: 0, mapTool: 0, mapView: 0, meshBoxes: 0, meshPayload: 0, metric: 0, modeTip: 0,
    noiseStats: 0, notice: 0, pageScroll: 0, palette: 0, panoramas: 0, placeDialog: 0, places: 0, placesTab: 0,
    presetsTab: 0, reclaim: 0, registryChecks: 0, renderDistance: 0, rng: 0, schema: 0, schemaShape: 0, schemaSp3b: 0,
    schemaSp3c: 0, section: 0, seedBox: 0, selection: 0, settings: 0, settingsPanel: 0, shapeFile: 0, simClient: 0,
    sp5cTrees: 0, spikeBench: 0, spikeVerdict: 0, sprintTap: 0, stage: 0, stateBounds: 0, stateLock: 0,
    surfaceAnalysis: 0, surfaceRules: 0, surfaceSource: 0, throttle: 0, tileSource: 0, tips: 0, uploadBudget: 0,
    urlWriter: 0, viewport: 0, worldQuery: 0, worldReload: 0, worldTop: 0, xrayPalette: 0, xrayStrip: 0, ymod16: 0,
  }),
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
