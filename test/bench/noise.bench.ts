import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { cpus } from 'node:os';
import { dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Bench } from 'tinybench';
import { expect, test } from 'vitest';
import { detErf } from '../../src/core/detMath';
import { fmix32, type Hash64 } from '../../src/core/hash';
import { lattice3 } from '../../src/core/noise/lattice3';
import { NormalNoise } from '../../src/core/noise/normal';
import { DEFAULTS } from '../../src/core/params/defaults';
import { resolveProfile, type ProfileId } from '../../src/core/params/profiles';
import { Xoshiro128 } from '../../src/core/rng';
import { compileSpline, evalSpline } from '../../src/core/spline/hermite';
import { genKey, stageHashes } from '../../src/core/stage/hash';
import { colKeyCx, colKeyCz } from '../../src/core/coords';
import { canonicalJSON } from '../../src/core/params/canonical';
import { DENSITY3D_DEF, JAG, OFFSET, SIGMA } from '../../src/metrics/sp1Fixtures';
import { seedFromInput } from '../../src/core/seed';
import { createGenContext, GEN_OPTIONS_ON } from '../../src/gen/context';
import { createDensityContext } from '../../src/gen/density/context';
import { cavePickerOf, newCaveColumnPass } from '../../src/gen/biomes/cavePicker';
import { surfaceContextOf } from '../../src/gen/surface/context';
import { surfacePass } from '../../src/gen/surface/pass';
import { newSurfaceScan } from '../../src/gen/surface/scan';
import { surfaceProbeColumn } from '../../src/gen/surface/probe';
import { columnPoint } from '../../src/gen/column/columnPoint';
import { buildColumnSample, newColumnSample, type ColumnSample } from '../../src/gen/column/columnStage';
import { columnCaveBiomes, newAquiferStepInputs, terrainAquiferDebug, type AquiferStepInputs } from '../../src/gen/pipeline/terrainStage';
import { decorateStage, decorateStatsInto } from '../../src/gen/pipeline/decorateStage';
import { writeTint } from '../../src/gen/column/tintSampler';
import { aquiferColumn, aquiferOf, createAquiferScratch } from '../../src/gen/fluids/aquifer';
import { arrivalTable, createRevealOut, createRevealScratch, findSprings } from '../../src/gen/fluids/reveal';
import { createSettleScratch, settleWindow, type SettleSource } from '../../src/gen/fluids/settle';
import type { CavePickerInputs } from '../../src/gen/biomes/cavePicker';
import { paintTile } from '../../src/gen/map/tile';
import { fillColumnD, fillColumnT } from '../../src/metrics/region';
import { createStore, type VoxelStore } from '../../src/world/store/store';
import { createDiffStore, type DiffStore } from '../../src/sim/diffStore';
import type { StateRecord } from '../../src/persist/saves';
import { flushSyncPart } from '../../src/workers/simHandler';
import { applyEdits, createEditScratch, type Edit, type EditResult } from '../../src/sim/edits';
import { FLUID_LAVA, FLUID_WATER, fluidType, hasFluid, LAVA_SOURCE, NO_FLUID } from '../../src/world/blocks/fluid';
import { isLavaTick } from '../../src/sim/fluidSim';
import { CLOCK_BASE_TICKS } from '../../src/sim/simLimits';
import { CLASS_FINITE, CLASS_MISSING, CLASS_PERMANENT, createPermanence, createSimSampler, type PermanenceInputs } from '../../src/sim/permanence';
import { isPassable } from '../../src/world/blocks/fluidRules';
import { AIR, COBBLESTONE, FLUID_MODE, OBSIDIAN, OPACITY, STONE, TORCH } from '../../src/world/blocks/index';
import { createTaskHandler } from '../../src/workers/taskHandler';
import { fillColumnL } from '../../src/workers/worldJobs';
import { MEDIUM } from '../../src/core/params/graphicsPresets';
import { centreSection, createLightScratch, DEFAULT_LIGHT_TABLES, lightRegion } from '../../src/light/initial';
import { createMeshScratch, isTrivial, type ColumnMeshPayload } from '../../src/mesh/column';
import { connectivity15 } from '../../src/mesh/connectivity';
import { createRevealQuadList, fluidDepths, meshFluid, type RevealSection } from '../../src/mesh/fluid';
import { DEFAULT_MESH_TABLES, meshSolid, type MeshOptions } from '../../src/mesh/greedy';
import type { NeighborhoodReader } from '../../src/world/store/api';
import { copyLightRegion, copyPaddedSection, PAD_VOXELS, padIndex } from '../../src/world/store/padded';
import { CAVE_KIND, caveKindOf, HEIGHT, MIN_Y, PART_BUDGET, REQUEST_BUDGET, REVEAL_ALWAYS, REVEAL_HEADER_WORDS, REVEAL_NEVER, SETTLE_RADIUS, SIM_MAX_UPDATES } from '../../src/core/constants';
import { revealEntryHop, revealEntryIndex, revealEntryOffset } from '../../src/core/revealEntry';
import { caveReadersOf, nearestCave, tagColumn } from '../../src/gen/caves/tags';
import { carverParamsOf, carverPath, type CarverKind } from '../../src/gen/caves/carvers';
import { carverCacheOf } from '../../src/gen/caves/carverCache';
import { meshXray } from '../../src/mesh/xray';
import { newCaveWalk, setColumnConn, startWalk, stepWalk } from '../../src/render/culling/caveCulling';
import { createRevealManager } from '../../src/render/reveal';
import { BIOME_SCAN_REGION } from '../../src/metrics/sp6bGoldens';
import { fillDensityColumn } from '../../src/gen/density/bounds';
import type { Params } from '../../src/core/params/schema';
import { sliceCostOf } from '../../src/gen/inspect/fieldSlice';
import { runFieldSlice } from '../../src/workers/fieldSliceJob';
import { planFieldSlice, type FieldSliceMsg, type FieldSliceSpec } from '../../src/workers/protocol';
import { DEFAULT_MAP_STATE, openMapSession, type MapState } from '../../src/ui/map/mapState';
import { pasteLitBlock, pasteMaxBlock, type PasteBlock } from '../../src/ui/world/pasteBlocks';
import { ROOT } from '../arch/scan';
import { cellProvenance, type CellProvenance } from '../harness/browserMap';
import { capDensityTree, capSurfaceRules } from '../harness/capTrees';
import { caveSites } from '../harness/caveSites';
import { persistFlushFixture } from '../harness/persistFixture';
import { generatedOf, LAVA_WINDOW, naturalContact, touchesWater, voxels } from '../harness/lavaScenarios';
import { drainKept, DT1_LAVA_REGION, isTimer, storeSimRunOf, voxelKey, worstFlood, type FloodRun, type StoreSimRun } from '../harness/simScenarios';
import { buildImpactMap } from '../harness/impactMap';
import { genRegion } from '../harness/region';
import { SETTLE_WINDOWS } from '../harness/settleWindows';
import { settleWindowAt } from '../harness/windowScans';
import { PART_WORST_LEAVES, partWorstParams } from '../harness/sliceTrees';
import { fakePayload } from '../unit/fixtures/payloads';
import {
  absoluteGateFailures, BENCH_ROWS, benchKernels, CALIBRATION_BESIDE_RUN, CARVER_PATH_SOURCES, D31_LIT_P50_MAX_MS, D31_MAX_P99_MAX_MS, decorateHeavyLine, gateFailures,
  ISLANDS_COLUMNS, ISLANDS_RUN, LIGHT_LAKE_RUN, LIGHT_RUN, MESH_RUN, measureBracketed, parseBenchExempt, parseBenchOnly, parseSimBenchEnv, PASTE_LIT_RUN, PASTE_RUN,
  PERSIST_RUN, RELIGHT_RUN, sentinelLine, SIM_CLASSIFY_RUN, SIM_TICK_P95_MAX_MS, SIM_TICK_RUN, spiralCells, TERRAIN_WARM_RUN, WARM_SPIRAL,
  type Baselines, type BenchRow,
} from './gates';
import { buildPerm, perm3 } from './perm512';
import { INLINED_SLOTS, inlinedColumn, inlinedCorner, inlinedLeavesOf, inlinedNoisesOf, inlinedVoxel } from './inlined';

const FMIX = fmix32;
const LAT = lattice3;
const PERM = perm3;
const ERF = detErf;
const EVAL = evalSpline;
const HASHES = stageHashes;
const GENKEY = genKey;
const CARVER_PATH = carverPath;
const MESH_XRAY = meshXray;
const CAVE_BIOMES = columnCaveBiomes;
const AQUIFER = aquiferColumn;
const DECORATE = decorateStage;
const WRITE_TINT = writeTint;
const ARRIVAL = arrivalTable;
const START_WALK = startWalk;
const STEP_WALK = stepWalk;
const BASELINE_PATH = fileURLToPath(new URL('../baselines.json', import.meta.url));
/**
 * SP7c §12.3 (D30): the committed `sim.tick` record F2.tickP95Ms reads, and the sim rows' recorded figures (git-ignored).
 * SP7d D21: the record and `test/baselines.json` carry the bench's provenance (`benchProvenance`). SP7e §14 (Task 55):
 * the record is written into `assets/sp7e/`, re-measured on SP7e's code; SP7f's stays in `assets/sp7f/`, SP7d's in
 * `assets/sp7d/`, SP7c's in `assets/sp7c/`.
 */
const SIM_TICK_PATH = fileURLToPath(new URL('../../docs/superpowers/specs/assets/sp7e/sim-tick.json', import.meta.url));
const SIM_BENCH_OUT = fileURLToPath(new URL('../metrics/.out/', import.meta.url));
const N = 4096;
let sink = 0;

/** SP7d D21 (§6.3): a Node bench record's provenance, its `'bench'` key the bench row's closure; nothing measured (plan). */
const benchProvenance = (): CellProvenance => cellProvenance(ROOT, buildImpactMap(ROOT), ['bench'], { renderer: null, panelHz: null });

/**
 * SP3d §9: the slice rows' evaluation as one worker of the pool would run it — each part [from, to) of `spec` through
 * the handler's path (`runFieldSlice`: the BAD_ARGS checks and the part bound on `sliceCostOf`, recomputed from the
 * configured params, then `gen/inspect/fieldSlice.ts`'s evaluation), on a fresh GenContext per slice (cold caches: the
 * case right after an edit; the parts share it, as one worker's configured context). A refused part or an empty reply
 * throws, so a row can never time a BAD_ARGS. The density, node and caves fields read no T column.
 */
const NO_T_COLUMNS = (): never => { throw new Error('a density slice reads no T column'); };
const NEVER = (): boolean => false;
function slice(params: Params, spec: FieldSliceSpec, ranges: readonly (readonly [number, number])[]): number {
  const ctx = createGenContext(seedFromInput('42'), params);
  let s = 0;
  for (const [from, to] of ranges) {
    const msg: FieldSliceMsg = { ...spec, type: 'fieldSlice', jobId: 0, epoch: 0, scope: 0, from, to };
    const r = runFieldSlice(ctx, msg, NEVER, NO_T_COLUMNS);
    if (r === null || 'badArgs' in r) throw new Error(`slice part [${from}, ${to}) refused: ${r === null ? 'stopped' : r.badArgs}`);
    s += r.msg.field === 'caves' || r.msg.field === 'biome3d' ? new Uint8Array(r.msg.values)[0]! : new Float64Array(r.msg.values)[0]!;
  }
  return s;
}
/** The pool's split at pool size 1 of a whole n × n density, caves or biome3d slice (`planFieldSlice` with REQUEST_BUDGET): its ranges. */
function poolOfOne(params: Params, spec: FieldSliceSpec): readonly (readonly [number, number])[] {
  const plan = planFieldSlice(spec.n, sliceCostOf(params, spec.field, spec.path, spec.plane, spec.n, spec.plane === 'horizontal' ? spec.extent : undefined), 1, REQUEST_BUDGET);
  if (plan.refused) throw new Error(`the ${spec.plane} ${spec.n}² slice is refused (limit ${plan.limit})`);
  return plan.ranges;
}

/** A voxel's value (`state << 8 | fluid`) and a one-voxel `set` edit, as the sim takes them (SP5a §2.1). */
const val = (state: number, fluid = NO_FLUID): number => (state << 8) | fluid;
const valueAt = (s: VoxelStore, x: number, y: number, z: number): number => val(s.blockAt(x, y, z), s.fluidAt(x, y, z));
const setEdit = (x: number, y: number, z: number, value: number, expectV: number): Edit => ({ x, y, z, op: 'set', value, expect: expectV });
/** Opaque (opacity 15) and dry. */
const solidAt = (s: VoxelStore, x: number, y: number, z: number): boolean => OPACITY[s.blockAt(x, y, z)]! === 15 && s.fluidAt(x, y, z) === NO_FLUID;

/**
 * `light.column.lake`'s columns by seed: the first four lakes of the desert, the savanna, the badlands and the windswept
 * hills, in that order, as `test/tools/lavaLakeRoom.ts` prints them. A lake whose draw is no longer under its biome's
 * chance is gone, and the row's set-up says so.
 */
const LAKE_COLUMNS: readonly (readonly [seed: string, columns: readonly (readonly [cx: number, cz: number])[]])[] = [
  ['42', [
    [-20405, -7174], [-1820, -17320], [-21943, 28983], [-6762, 14069],
    [-12808, -16306], [-22066, -20119], [19138, -11025], [-8014, -23120],
    [-11670, 28528], [10217, -6884], [6366, 28025], [19653, -18911],
    [-840, -29576], [-19445, -2854], [-17389, -25513], [19851, -10443],
  ]],
  ['1', [
    [16577, -24386], [19059, 25618], [28923, -2845], [-2938, 20867],
    [14018, -15358], [-27866, 893], [9111, -5540], [-20045, -4765],
    [5226, -3010], [8265, 27742], [26208, -7073], [24368, 29363],
    [-11754, 1512], [8348, -25483], [-11989, 20770], [-9755, -1340],
  ]],
  ['7', [
    [26640, 15272], [29297, 29824], [-28802, 6535], [-27056, 7340],
    [23101, -443], [23780, 9107], [3034, -1804], [4560, -15086],
    [20932, -29645], [14249, 12012], [3863, 6029], [-27397, -5395],
    [-26323, -17942], [5148, 24940], [-3748, 14937], [3741, -24569],
  ]],
];

/** The linear-interpolated `p` quantile of `a`; NaN for none. */
const lin = (a: readonly number[], p: number): number => {
  if (a.length === 0) return Number.NaN;
  const s = Float64Array.from(a).sort();
  const n = (s.length - 1) * p, r = Math.floor(n);
  return r === n ? s[r]! : s[r]! + (s[r + 1]! - s[r]!) * (n - r);
};
const r3 = (v: number): number => Math.round(v * 1000) / 1000;

test('SP1, SP2a, SP2b, SP3a, SP3b, SP3c, SP3d, SP3e, SP4a, SP5a, SP5b, SP5c, SP6a and SP7c kernels', async ({ bench }) => {
  // SP7d §6.1: `BENCH_ONLY=<row>,…` or `SIM_BENCH_ONLY=1` (`parseBenchOnly`; a bad set throws here, before measuring)
  // measures its rows, the calibration and the sentinel row, then prints their ratios and the sentinel's band: a
  // development filter, no figure, no gate, no record. Null: every row.
  const only = parseBenchOnly(process.env);
  /**
   * Whether any of `rows` is measured (every row without a filter). A set-up only skipped rows use is skipped with them
   * where it generates terrain, a region or a flood, or scans for its sample; what only allocates or builds one column
   * or a context (milliseconds) runs regardless. A row run without the rows before it may read their state as never
   * changed: without `relight.edit`, the paste rows run on its region with the room and shaft not carved, so a filtered
   * `paste.maxLit` ratio can differ slightly from a full run's.
   */
  const runs = (...rows: readonly BenchRow[]): boolean => only === null || rows.some((r) => only.has(r));
  // SP3c §7: BENCH_EXEMPT names rows whose ratio gate is skipped (an unknown name fails here, before measuring);
  // bench:record never reads it.
  const exempt = process.env.BENCH_RECORD === '1' ? [] : parseBenchExempt(process.env.BENCH_EXEMPT);
  const ns: Record<string, number> = {};
  /**
   * SP5a Task 43b: each row's divisor, the mean of the calibration kernel's p50 per evaluation measured immediately
   * before and immediately after the row (`CALIBRATION_BESIDE_RUN`, through tinybench as vitest's bench provider runs it,
   * so it is not a reported row), in the row's clock state: the CPU leaves its turbo window part-way through the run (Task
   * 40c). When the two differ by more than 5 % the row straddled the drop and runs again (`measureBracketed`, review I2).
   * `calibration.fmix32` is its own divisor.
   */
  const beside: Record<string, number> = {};
  const bracket: Record<string, { readonly before: number; readonly after: number; readonly runs: number }> = {};
  const calibrateBeside = async (name: string): Promise<number> => {
    const b = new Bench({ ...CALIBRATION_BESIDE_RUN, now: performance.now.bind(performance) });
    b.add(`calibration beside ${name}`, calibrate);
    await b.run();
    const r = b.tasks[0]!.result;
    if (r.state !== 'completed') throw new Error(`the calibration beside ${name} did not complete: ${r.state}`);
    return (r.latency.p50 * 1e6) / N;
  };
  /**
   * A row's p50 per evaluation, between its calibrations before and after it; `run`: a fixed iteration count (`time: 0`,
   * one warm-up iteration) or explicit options; `rerun`: resets the row's state before it runs again. A row a filter
   * skips (SP7d §6.1) is not run and has no result: only a full run reads the results, after the rows.
   */
  const measure = async (
    name: BenchRow, evals: number, fn: () => unknown, run?: number | Readonly<{ iterations: number; time: number; warmupIterations: number; warmupTime: number }>,
    rerun?: () => void | Promise<void>,
  ) => {
    if (!runs(name)) return undefined as never;
    const options = run === undefined ? undefined : typeof run === 'number' ? { iterations: run, time: 0, warmupIterations: 1 } : { ...run };
    const m = await measureBracketed(() => calibrateBeside(name), () => bench(name, fn).run(options), rerun);
    ns[name] = (m.result.latency.p50 * 1e6) / evals;
    beside[name] = m.divisor;
    bracket[name] = m;
    return m.result;
  };
  // SP7c §12.3, §4.2: the sim rows' cap (`SIM_MAX_UPDATES_TRY`; a bad try, or one with BENCH_RECORD, throws here).
  const simEnv = parseSimBenchEnv(process.env);
  const simCap = simEnv.cap ?? SIM_MAX_UPDATES;
  /**
   * SP7c §12.3 (Point 3 (a), §2.3, §4.2, §5.5): the sim's rows on F2's worst flood (`worstFlood('heavier')`: `F2_FLOOD`'s
   * region generated to 'L' through the region cache, the store-backed engine wired as the sim worker wires it, no
   * disc, its cap `simCap`), built once untimed when a sim row runs; measured right after paste.maxLit. A filter
   * (`BENCH_ONLY`, SP7d §6.1) skips a row's own set-up with it; persist.flush.flood's replay needs sim.tick's busy ticks,
   * which run untimed without sim.tick. The figures and the record come from the three rows together (a full run or
   * `SIM_BENCH_ONLY`); a partial set gives null.
   * - `sim.classify` (recorded): one column's first touch, on the flood's store before the breach: the generated world's
   *   classification (SP7d Task 26: the columns `F2_FLOOD`'s paste box reaches are skipped, since the store already
   *   holds the paste and a pasted column's first water voxel would be the player's finite water, trivially classed).
   *   The columns: every interior column of the region (less its outer 2 rings, so a column's 5 × 5 is inside, and less
   *   the paste's columns) holding water; each call builds a fresh classifier (`createPermanence` over the store's protos and
   *   generated values, one generator context's sampler shared, as the worker's) and times it with the first `classOf`
   *   of the column's first water voxel in index order: rule 1, its connection search and its neighbours', or rule 2's
   *   walk. Recorded beside: each search's time (between `onSearch`'s calls) and visits, the walk's most visits, the
   *   class cache's bytes (24,576 per column entry, the walk's own answers not counted), and the context's build time and heap delta.
   * - `sim.tick` (gated at SIM_TICK_P95_MAX_MS through p99): from the breach, each call advances the flood to its next
   *   busy tick (at least one update, or held: §2.3's held tick spends the classifier's search budget and moves nothing,
   *   rulings R36; the idle ticks between untimed) and times that tick as the sim loop does (`sim.tick(access.reserve())`:
   *   its pre-pass, evaluations, commit and relights), its commit report taken untimed; SIM_TICK_RUN's 1,202 calls are
   *   the flood's first busy ticks, first touches included (`firstTouchTicks`: the timed ticks during which the
   *   classifier's searches moved; `heldShare`: the timed ticks held). A re-run (its calibrations disagreed) rebuilds
   *   the flood.
   * - `persist.flush.flood` (gated at PERSIST_FLUSH_P99_MAX_MS): a second flood replayed untimed to the tick of the
   *   first run's largest `pendingCount()` among the timed ticks; each call marks every column holding entries or ticks
   *   dirty (untimed), then times `flushSyncPart` with the engine as the trailers' source (PERSIST_RUN's calls).
   * The process's memory (the sim worker's stand-in) is read before the flood, after its build, after each row, with
   * what the drain maps keep (`drainKept`: kept grids and voxel-bit rows; rulings R28 m4, R36) after `sim.tick` and at
   * the replay's peak.
   */
  const simRows = async () => {
    const mib = (n: number): number => Math.round((n / 1048576) * 10) / 10;
    const memNow = () => { const m = process.memoryUsage(); return { rss: mib(m.rss), heapUsed: mib(m.heapUsed), external: mib(m.external), arrayBuffers: mib(m.arrayBuffers) }; };
    const memory: Record<string, ReturnType<typeof memNow>> = { before: memNow() };
    const freshFlood = (): Promise<FloodRun> => worstFlood('heavier', { maxUpdates: simCap });
    let flood = await freshFlood();
    memory.built = memNow();
    const fw = flood.flood;
    const fstore = flood.view.store;

    // sim.classify: the columns and their first water voxel (index order), read in one read section.
    const RING = 2;
    const clsVoxels: Array<readonly [number, number, number]> = [];
    // The paste's columns (exclusive box ends), skipped as sample columns (SP7d Task 26): a neighbour's 5 × 5 or its
    // connection search may still reach pasted water, so the row is the generated world's classification mostly, not
    // only (a recorded row, never gated).
    const pasteCols = fw.paste === null ? null : { cx0: fw.paste.box[0] >> 4, cx1: (fw.paste.box[3] - 1) >> 4, cz0: fw.paste.box[2] >> 4, cz1: (fw.paste.box[5] - 1) >> 4 };
    const pasted = (cx: number, cz: number): boolean => pasteCols !== null && cx >= pasteCols.cx0 && cx <= pasteCols.cx1 && cz >= pasteCols.cz0 && cz <= pasteCols.cz1;
    if (runs('sim.classify')) {
      fstore.enterRead();
      try {
        for (let cz = fw.region.cz0 + RING; cz < fw.region.cz0 + fw.region.h - RING; cz++) {
          for (let cx = fw.region.cx0 + RING; cx < fw.region.cx0 + fw.region.w - RING; cx++) {
            if (pasted(cx, cz)) continue;
            const v = fstore.final(cx, cz);
            if (v === null) throw new Error(`sim.classify: column (${cx}, ${cz}) has no final set`);
            let found = false;
            for (let i = 0; i < 98304 && !found; i++) {
              const lx = i & 15, lz = (i >> 4) & 15, y = (i >> 8) + MIN_Y;
              const f = v.fluid(lx, y, lz);
              if (hasFluid(f) && fluidType(f) === FLUID_WATER) {
                clsVoxels.push([16 * cx + lx, y, 16 * cz + lz]);
                found = true;
              }
            }
          }
        }
      } finally {
        fstore.exitRead();
      }
    }
    const ctxHeap0 = process.memoryUsage().heapUsed;
    const ctxT0 = performance.now();
    const clsSampler = createSimSampler(createGenContext(seedFromInput(fw.seed), resolveProfile(fw.profile as ProfileId)));
    const ctxMs = performance.now() - ctxT0;
    const ctxHeapMiB = mib(process.memoryUsage().heapUsed - ctxHeap0);
    const clsInputs: PermanenceInputs = {
      proto: (cx, cz) => fstore.proto(cx, cz), hasProto: (cx, cz) => fstore.hasProto(cx, cz), generated: (cx, cz) => fstore.generated(cx, cz),
      decorated: (cx, cz) => fstore.hasFinal(cx, cz),
      sample: (cx, cz) => clsSampler(cx, cz),
    };
    /** Per call (probe and warm-up included, dropped below): its searches' ms and visits, the walk's visits, the cache's bytes. */
    const cls = { ms: [] as number[], searchMs: [] as number[][], searchVisits: [] as number[][], walkVisits: [] as number[], cacheBytes: [] as number[], classes: [] as number[] };
    let searchT0 = 0;
    let callSearchMs: number[] = [];
    let callSearchVisits: number[] = [];
    const onSearch = (phase: 'start' | 'end', visits: number): void => {
      if (phase === 'start') { searchT0 = performance.now(); return; }
      callSearchMs.push(performance.now() - searchT0);
      callSearchVisits.push(visits);
    };
    let kc = 0;
    const classifyRun = await measure('sim.classify', 1, () => {
      const [x, y, z] = clsVoxels[kc++ % clsVoxels.length]!;
      callSearchMs = [];
      callSearchVisits = [];
      const t0 = performance.now();
      const perm = createPermanence(clsInputs, { onSearch });
      const c = perm.classOf(x, y, z);
      const ms = performance.now() - t0;
      if (c === CLASS_MISSING) throw new Error(`sim.classify: (${x}, ${y}, ${z}) reads CLASS_MISSING`);
      cls.ms.push(ms);
      cls.searchMs.push(callSearchMs);
      cls.searchVisits.push(callSearchVisits);
      cls.walkVisits.push(perm.stats.walkVisitsMax);
      cls.cacheBytes.push(perm.stats.columns * 24_576);
      cls.classes.push(c);
      sink += c;
      return { overriddenDuration: ms };
    }, { ...SIM_CLASSIFY_RUN, iterations: clsVoxels.length }, () => {
      kc = 0;
      for (const a of Object.values(cls)) a.length = 0;
    });
    if (runs('sim.classify')) expect(kc, 'sim.classify: one probe, one warm-up and one timed call per column').toBe(2 + clsVoxels.length);
    memory.classified = memNow();

    // sim.tick: the flood's first busy ticks from its breach.
    const ticks = runs('sim.tick', 'persist.flush.flood');
    if (ticks) flood.breach();
    /** Per busy tick (calls in order, probe and warm-up first): ms, updates, deferred, pending after, simTick, searches moved, held, groups. */
    const tk = {
      ms: [] as number[], updates: [] as number[], deferred: [] as number[], pending: [] as number[], at: [] as number[], firstTouch: [] as boolean[],
      held: [] as boolean[], groups: [] as number[], relightMs: [] as number[],
    };
    const busyTick = (): number => {
      const { sim, access, perm } = flood;
      for (;;) {
        if (sim.nextDue() < 0) throw new Error(`sim.tick: the flood rests after ${tk.ms.length} busy ticks`);
        const searches = perm.stats.searches;
        const t0 = performance.now();
        const r = sim.tick(access.reserve());
        const ms = performance.now() - t0;
        const commit = access.takeCommitted();
        if (r.updates === 0 && !r.held) continue;
        tk.ms.push(ms);
        tk.updates.push(r.updates);
        tk.deferred.push(r.deferred);
        tk.pending.push(sim.pendingCount());
        tk.at.push(sim.simTick);
        tk.firstTouch.push(perm.stats.searches !== searches);
        tk.held.push(r.held);
        tk.groups.push(commit.groups);
        tk.relightMs.push(commit.relightMs);
        return ms;
      }
    };
    const tickRun = await measure('sim.tick', 1, () => ({ overriddenDuration: busyTick() }), SIM_TICK_RUN, async () => {
      flood = await freshFlood();
      flood.breach();
      for (const a of Object.values(tk)) a.length = 0;
    });
    // persist.flush.flood's replay reads the peak among sim.tick's busy ticks: without sim.tick (SP7d §6.1) the same probe,
    // warm-up and timed busy ticks run untimed.
    if (!runs('sim.tick') && ticks) for (let i = 0; i < 2 + SIM_TICK_RUN.iterations; i++) busyTick();
    if (ticks) expect(tk.ms.length, 'sim.tick: one probe, one warm-up and 1,200 timed busy ticks').toBe(2 + SIM_TICK_RUN.iterations);
    memory.ticked = memNow();
    const drainTicked = drainKept(flood.drain);
    const timed = (a: readonly number[]): number[] => a.slice(2);
    const tms = timed(tk.ms);
    const touched = tk.firstTouch.slice(2);
    const steady = tms.filter((_, i) => !touched[i]);
    const heldTicks = tk.held.slice(2).filter(Boolean).length;
    const atCap = timed(tk.updates).filter((u) => u >= simCap).length;
    let peak = 2;
    for (let i = 3; i < tk.pending.length; i++) if (tk.pending[i]! > tk.pending[peak]!) peak = i;
    const peakTick = tk.at[peak]!;
    const peakPending = tk.pending[peak]!;
    const lastTick = tk.at[tk.at.length - 1]!;

    // persist.flush.flood: a second flood replayed to the peak's tick, untimed.
    if (runs('persist.flush.flood')) {
      flood = await freshFlood();
      flood.breach();
      while (flood.sim.simTick < peakTick) {
        flood.sim.tick(flood.access.reserve());
        flood.access.takeCommitted();
      }
      expect(flood.sim.pendingCount(), 'persist.flush.flood: the replay reaches the same peak').toBe(peakPending);
    }
    const drainPeak = drainKept(flood.drain);
    const flushKeys = new Set<number>(flood.diffs.columns());
    for (const key of flood.sim.columnsWithTicks()) flushKeys.add(key);
    let entryCols = 0;
    for (const _ of flood.diffs.columns()) entryCols++;
    let trailerTicks = 0;
    for (const key of flushKeys) trailerTicks += flood.sim.ticksOf(colKeyCx(key), colKeyCz(key)).filter((t) => !isTimer(t)).length;
    const flushState: StateRecord = {
      worldId: 'bench', flushSeq: 1, updated: 1, player: null, time: { t: 0.25, speedIndex: 0 }, hotbar: { v: 1, active: 0, slots: [] }, places: [],
    };
    let fc = 0;
    let flushOpsN = 0;
    let flushBytes = 0;
    const flushRun = await measure('persist.flush.flood', 1, () => {
      flood.diffs.markDirty(flushKeys);
      const t0 = performance.now();
      const r = flushSyncPart(flood.diffs, 'bench', flood.genKey, flushState, null, null, flood.sim);
      const ms = performance.now() - t0;
      fc++;
      flushOpsN = r.ops.length;
      flushBytes = r.bytes;
      sink += r.taken.length;
      return { overriddenDuration: ms };
    }, PERSIST_RUN, () => { fc = 0; });
    if (runs('persist.flush.flood')) {
      expect(fc, 'persist.flush.flood: one probe, one warm-up and 256 timed calls').toBe(1 + PERSIST_RUN.warmupIterations + PERSIST_RUN.iterations);
      expect(flushOpsN, 'persist.flush.flood: one put per column holding entries or ticks, and the state').toBe(flushKeys.size + 1);
    }
    memory.flushed = memNow();
    if (!runs('sim.classify') || !runs('sim.tick') || !runs('persist.flush.flood')) return null;

    // The recorded figures.
    const searchesFlat = cls.searchMs.slice(2).flat();
    const visitsFlat = cls.searchVisits.slice(2).flat();
    // Two quantile methods (rulings R37): `p95Ms` is the linear-interpolated p95 (`lin`) over the timed busy ticks, the
    // figure F2.tickP95Ms reads; `p50Ms`, `p99Ms` and `maxMs` are tinybench's latencies over the same calls.
    const record = {
      date: new Date().toISOString().slice(0, 10), machine: cpus()[0]?.model ?? 'unknown', node: process.version, cap: simCap,
      busyTicks: tms.length, p50Ms: r3(tickRun.latency.p50), p95Ms: r3(lin(tms, 0.95)), p99Ms: r3(tickRun.latency.p99), maxMs: r3(tickRun.latency.max),
      atCapShare: r3(atCap / tms.length), firstTouchTicks: touched.filter(Boolean).length,
    };
    const figures = {
      flood: { kind: fw.kind, profile: fw.profile, region: fw.region, breach: fw.breach },
      tick: {
        ...record, p99Linear: r3(lin(tms, 0.99)), steadyTicks: steady.length, steadyP50Ms: r3(lin(steady, 0.5)), steadyP95Ms: r3(lin(steady, 0.95)),
        steadyP99Ms: r3(lin(steady, 0.99)), steadyMaxMs: r3(lin(steady, 1)), firstTouchMs: tms.filter((_, i) => touched[i]).map(r3),
        updatesP50: lin(timed(tk.updates), 0.5), updatesMax: lin(timed(tk.updates), 1), deferredMax: lin(timed(tk.deferred), 1),
        groupsPeak: lin(timed(tk.groups), 1), groupsP95: lin(timed(tk.groups), 0.95), relightMsP95: r3(lin(timed(tk.relightMs), 0.95)),
        usPerUpdate: r3((tms.reduce((a, b) => a + b, 0) * 1000) / timed(tk.updates).reduce((a, b) => a + b, 0)),
        heldTicks, heldShare: r3(heldTicks / tms.length), lastTick, runs: bracket['sim.tick']!.runs,
        calibrations: [r3(bracket['sim.tick']!.before), r3(bracket['sim.tick']!.after)],
      },
      classify: {
        columns: clsVoxels.length, p50Ms: r3(classifyRun.latency.p50), p95Ms: r3(lin(cls.ms.slice(2), 0.95)), p99Ms: r3(classifyRun.latency.p99),
        maxMs: r3(classifyRun.latency.max), searches: searchesFlat.length, searchP95Ms: r3(lin(searchesFlat, 0.95)), searchMaxMs: r3(lin(searchesFlat, 1)),
        visitsP95: lin(visitsFlat, 0.95), visitsMax: lin(visitsFlat, 1), walkVisitsMax: lin(cls.walkVisits.slice(2), 1),
        cacheBytesP95: lin(cls.cacheBytes.slice(2), 0.95), cacheBytesMax: lin(cls.cacheBytes.slice(2), 1), contextMs: r3(ctxMs), contextHeapMiB: ctxHeapMiB,
        runs: bracket['sim.classify']!.runs, calibrations: [r3(bracket['sim.classify']!.before), r3(bracket['sim.classify']!.after)],
      },
      flush: {
        peakTick, peakPending, columns: flushKeys.size, entryColumns: entryCols, trailerTicks, bytes: flushBytes, p50Ms: r3(flushRun.latency.p50),
        p99Ms: r3(flushRun.latency.p99), maxMs: r3(flushRun.latency.max), runs: bracket['persist.flush.flood']!.runs,
        calibrations: [r3(bracket['persist.flush.flood']!.before), r3(bracket['persist.flush.flood']!.after)],
      },
      memory,
      drainKept: { ticked: drainTicked, peak: drainPeak },
    };
    return { classifyRun, tickRun, flushRun, record, figures };
  };
  /** The three sim rows' results and figures (`simRows` on a full run or `SIM_BENCH_ONLY`). */
  type SimRows = NonNullable<Awaited<ReturnType<typeof simRows>>>;
  /**
   * The sim rows' lines and their figures in `test/metrics/.out/sim.bench-<cap>.json` (recorded, git-ignored). The
   * committed record `assets/sp7e/sim-tick.json` (SP7e §14, Task 55; SP7f's stays in `assets/sp7f/`) is written apart
   * (`writeSimTick`): by `bench:record` and, under
   * `SIM_TICK_OUT=1`, by a full run, each only after the gates pass (rulings R37: a run that later fails a gate never
   * overwrites it; SP7d §6.1: a filtered run never writes it).
   */
  const reportSim = (r: SimRows): void => {
    const { tick, classify, flush, memory, drainKept: dk } = r.figures;
    console.log(
      `sim.classify p50 ${classify.p50Ms} ms, p95 ${classify.p95Ms} ms, p99 ${classify.p99Ms} ms, max ${classify.maxMs} ms (${classify.columns} interior columns holding water, `
      + `a fresh classifier each; ${classify.searches} searches: p95 ${classify.searchP95Ms} ms, max ${classify.searchMaxMs} ms, visits p95 ${classify.visitsP95}, max ${classify.visitsMax}; `
      + `walk visits max ${classify.walkVisitsMax}; class cache p95 ${classify.cacheBytesP95} B, max ${classify.cacheBytesMax} B; context ${classify.contextMs} ms, `
      + `heap +${classify.contextHeapMiB} MiB; ${classify.runs} run(s))`,
    );
    console.log(
      `sim.tick cap ${tick.cap}: p50 ${tick.p50Ms} ms, p95 ${tick.p95Ms} ms, p99 ${tick.p99Ms} ms, max ${tick.maxMs} ms over ${tick.busyTicks} busy ticks (to tick ${tick.lastTick}; `
      + `p99 ${tick.p99Ms <= SIM_TICK_P95_MAX_MS ? '≤' : '>'} ${SIM_TICK_P95_MAX_MS} ms); first touches ${tick.firstTouchTicks} ticks (${tick.firstTouchMs.join(', ')} ms); `
      + `steady ${tick.steadyTicks}: p50 ${tick.steadyP50Ms}, p95 ${tick.steadyP95Ms}, p99 ${tick.steadyP99Ms}, max ${tick.steadyMaxMs} ms; at the cap ${tick.atCapShare}; `
      + `updates p50 ${tick.updatesP50}, max ${tick.updatesMax}, deferred max ${tick.deferredMax}; ${tick.usPerUpdate} µs per update; groups per commit p95 ${tick.groupsP95}, `
      + `peak ${tick.groupsPeak}; relight p95 ${tick.relightMsP95} ms; held ${tick.heldTicks} (${tick.heldShare}); ${tick.runs} run(s)`,
    );
    console.log(
      `persist.flush.flood p50 ${flush.p50Ms} ms, p99 ${flush.p99Ms} ms, max ${flush.maxMs} ms (at tick ${flush.peakTick}, ${flush.peakPending} pending: ${flush.columns} columns, `
      + `${flush.entryColumns} with entries, ${flush.trailerTicks} trailer ticks, ${flush.bytes} bytes encoded; ${flush.runs} run(s))`,
    );
    console.log(`sim memory (MiB, rss / heap / external / arrayBuffers): ${Object.entries(memory).map(([k, m]) => `${k} ${m.rss} / ${m.heapUsed} / ${m.external} / ${m.arrayBuffers}`).join('; ')}`);
    console.log(`sim drain maps kept (grids / grid B, rows / row B, pool B): ${Object.entries(dk).map(([k, d]) => `${k} ${d.grids} / ${d.gridBytes}, ${d.rows} / ${d.rowBytes}, ${d.poolBytes}`).join('; ')}`);
    mkdirSync(SIM_BENCH_OUT, { recursive: true });
    writeFileSync(`${SIM_BENCH_OUT}sim.bench-${simCap}.json`, `${JSON.stringify(r.figures, null, 2)}\n`);
  };
  const writeSimTick = (record: SimRows['record'], provenance: CellProvenance): void => {
    mkdirSync(dirname(SIM_TICK_PATH), { recursive: true });
    writeFileSync(SIM_TICK_PATH, `${JSON.stringify({ ...record, provenance }, null, 2)}\n`);
  };
  const rng = new Xoshiro128(7);
  const ints = Uint32Array.from({ length: N }, () => rng.nextU32());
  const rx = Float64Array.from({ length: N }, () => rng.nextFloat() * 4096);
  const ry = Float64Array.from({ length: N }, () => rng.nextFloat() * 4096);
  const rz = Float64Array.from({ length: N }, () => rng.nextFloat() * 4096);
  const wx = Float64Array.from({ length: N }, () => -524288 + 1048576 * rng.nextFloat());
  const wz = Float64Array.from({ length: N }, () => -524288 + 1048576 * rng.nextFloat());
  const cx = Float64Array.from({ length: N }, () => 4 * Math.floor((-524288 + 1048576 * rng.nextFloat()) / 4));
  const cy = Float64Array.from({ length: N }, () => 8 * Math.floor((-64 + 384 * rng.nextFloat()) / 8));
  const cz = Float64Array.from({ length: N }, () => 4 * Math.floor((-524288 + 1048576 * rng.nextFloat()) / 4));
  const coords = Float64Array.from({ length: 6 * N }, () => -1.25 + 2.5 * rng.nextFloat());
  const P = buildPerm(12345);
  const climateC = new NormalNoise([42, 0], 'climate.C', DEFAULTS.climate.C);
  const density = new NormalNoise([42, 0], DENSITY3D_DEF.seedName, DENSITY3D_DEF.def);
  const off = compileSpline(OFFSET);
  const sig = compileSpline(SIGMA);
  const jag = compileSpline(JAG);
  const c6 = new Float64Array(6);

  // The calibration kernel, one function for its own row and every calibration beside a later row.
  const calibrate = (): void => { let s = 0; for (let i = 0; i < N; i++) s ^= FMIX(ints[i]!); sink ^= s; };
  const calibRun = await bench('calibration.fmix32', calibrate).run();
  ns['calibration.fmix32'] = (calibRun.latency.p50 * 1e6) / N;
  beside['calibration.fmix32'] = ns['calibration.fmix32'];
  bracket['calibration.fmix32'] = { before: ns['calibration.fmix32'], after: ns['calibration.fmix32'], runs: 1 };
  await measure('lattice3.slice', N, () => { let s = 0; for (let j = 0; j < 64; j++) for (let i = 0; i < 64; i++) s += LAT(12345, 1000.3 + i / 64, 1234.37, 777.1 + j / 64); sink += s; });
  await measure('perm512.slice', N, () => { let s = 0; for (let j = 0; j < 64; j++) for (let i = 0; i < 64; i++) s += PERM(P, 1000.3 + i / 64, 1234.37, 777.1 + j / 64); sink += s; });
  await measure('lattice3.random', N, () => { let s = 0; for (let i = 0; i < N; i++) s += LAT(12345, rx[i]!, ry[i]!, rz[i]!); sink += s; });
  await measure('perm512.random', N, () => { let s = 0; for (let i = 0; i < N; i++) s += PERM(P, rx[i]!, ry[i]!, rz[i]!); sink += s; });
  await measure('normal.z2.climateC', N, () => { let s = 0; for (let i = 0; i < N; i++) s += climateC.z2(wx[i]!, wz[i]!); sink += s; });
  await measure('normal.z3.density3d', N, () => { let s = 0; for (let i = 0; i < N; i++) s += density.z3(cx[i]!, cy[i]!, cz[i]!); sink += s; });
  await measure('spline.offset', N, () => {
    let s = 0;
    for (let j = 0; j < N; j++) { for (let k = 0; k < 6; k++) c6[k] = coords[6 * j + k]!; s += EVAL(off, c6); }
    sink += s;
  });
  await measure('spline.mix3', N, () => {
    let s = 0;
    for (let j = 0; j < N; j++) { for (let k = 0; k < 6; k++) c6[k] = coords[6 * j + k]!; s += EVAL(off, c6) + EVAL(sig, c6) + EVAL(jag, c6); }
    sink += s;
  });
  await measure('detErf', N, () => { let s = 0; for (let i = 0; i < N; i++) s += ERF(rx[i]! / 512 - 4); sink += s; });
  await measure('stageHashes.genKey', 16, () => { for (let i = 0; i < 16; i++) sink += GENKEY([42, 0], HASHES(DEFAULTS))[0]; });
  const gen = createGenContext(seedFromInput('42'), DEFAULTS);
  let col = 0;
  await measure('column.point', 64, () => { for (let i = 0; i < 64; i++) sink += columnPoint(gen, wx[(col + i) & (N - 1)]!, wz[(col + i) & (N - 1)]!).offset; col += 64; });
  const sample = newColumnSample();
  let cs = 0;
  const columnRun = await measure('column.sample', 1, () => { cs++; buildColumnSample(gen, (cs * 7919) % 60000 - 30000, (cs * 104729) % 60000 - 30000, sample); sink += sample.f.offset[24]!; });
  const tile = new Uint8ClampedArray(262144);
  let tt = 0;
  await measure('map.tile.b64.biome', 1, () => { paintTile(gen, 'biome', 64, tt++ % 7, 3, tile); sink += tile[0]!; }, 8);
  await measure('map.tile.b16.relief', 1, () => { paintTile(gen, 'relief', 16, tt++ % 7, -2, tile); sink += tile[0]!; }, 8);
  // SP2b §2.8: a worker's configure (default params as a structured clone, as a posted message delivers them)
  // and the 4 preview tiles of the default view (0, 0, 64 bpp).
  const handler = createTaskHandler();
  const posted = structuredClone(DEFAULTS);
  let epoch = 0;
  await measure('worker.configure', 1, () => { sink += handler.handle({ type: 'configure', epoch: epoch++, seedText: '42', params: posted, epochs: null }).msg.type === 'ready' ? 1 : 0; });
  const preview = [[-1, -1], [0, -1], [-1, 0], [0, 0]] as const;
  let pt = 0;
  await measure('map.tile.b256.biome', 1, () => { const [tx, tz] = preview[pt++ % 4]!; paintTile(gen, 'biome', 256, tx, tz, tile); sink += tile[0]!; }, 8);
  await measure('map.tile.b256.relief', 1, () => { const [tx, tz] = preview[pt++ % 4]!; paintTile(gen, 'relief', 256, tx, tz, tile); sink += tile[0]!; }, 8);
  // SP3a §7, on one shared store (the backend the 4-thread harness and SP4's streaming use): one alloc and free on
  // the byte pool (the lock, a stack pop and push, the refcount), and (SP3b §10) one column's real T stage including
  // its ColumnSample, through fillColumnT (claim, density phase, water, 24 sections, aux A and B, commit) and the
  // freeColumn that recycles its slots.
  const store = createStore({ shared: true, maxBlockBytes: 32 << 20, maxByteBytes: 16 << 20 });
  const bytePool = store.bytePool;
  await measure('store.alloc', N, () => { for (let i = 0; i < N; i++) { const id = bytePool.alloc(); bytePool.free(id); sink += id; } });
  // SP3b §10: one corner of the default density expression (cornerFn: every interpolated slot at one corner, no
  // early-outs), measured as the 5 × 49 × 5 corners of column (0, 0) with the column's corner cache cleared first.
  const dc = createDensityContext(gen);
  dc.column(0, 0);
  const compiled = dc.compiled;
  await measure('density.corner', 1225, () => {
    compiled.cornerReady.fill(0);
    for (let k = 0; k < 49; k++) for (let j = 0; j < 5; j++) for (let i = 0; i < 5; i++) compiled.cornerFn(i, k, j);
    sink += compiled.cornerValues[612]!;
  });
  // SP6a §10.5, the kill criterion (master :1640): the same 1,225 corners of column (0, 0) by the hand-inlined default
  // expression (`inlinedCorner`, test/bench/inlined.ts, bit-exact against the compiled tree, test/unit/inlined.test.ts),
  // its column and position slots filled beforehand (`inlinedColumn`), as columnFn and positionFn filled the compiled's.
  const inlinedP = inlinedLeavesOf(DEFAULTS);
  const inlinedS = buildColumnSample(gen, 0, 0, newColumnSample());
  const inlinedN = inlinedNoisesOf(gen);
  inlinedColumn(inlinedS, inlinedP, inlinedN);
  const inlinedOut = new Float64Array(INLINED_SLOTS.length * 1225);
  await measure('density.cornerInlined', 1225, () => {
    for (let k = 0; k < 49; k++) for (let j = 0; j < 5; j++) for (let i = 0; i < 5; i++) inlinedCorner(inlinedS, inlinedP, inlinedN, i, k, j, inlinedOut);
    sink += inlinedOut[612]!;
  });
  const never = (): boolean => false;
  let tc = 0;
  const terrainRun = await measure('terrain.real', 1, () => {
    tc++;
    const tcx = (tc * 7919) % 60000 - 30000;
    const tcz = (tc * 104729) % 60000 - 30000;
    sink += fillColumnT(store, gen, tcx, tcz, never) ? 1 : 0;
    store.freeColumn(tcx, tcz);
  });
  // SP7a §13.5 (D32): aquifer.column — T's aquifer step alone (`aquiferColumn` on `aquiferOf`, the function and inputs
  // the T stage uses), per column. On terrain.real's first AQUIFER_COLUMNS candidate columns, T's phases before the step
  // (the density fill, the carve, the tag and the cave-biome step) run beforehand through `terrainAquiferDebug` on a
  // GenContext of their own, which keeps each column's sample, cave-biome pass, carved solidity and cave bytes. Each call
  // copies the next column's solidity and cave bytes into the step's arrays untimed (the step writes its barriers into
  // both) and times the step alone (`overriddenDuration`), its status cache reset for the column as T's is; one probe,
  // one warm-up and AQUIFER_COLUMNS timed calls, cyclic, so each column is timed once.
  const AQUIFER_COLUMNS = 256;
  const aqGen = createGenContext(seedFromInput('42'), DEFAULTS);
  const aqInputs = aquiferOf(aqGen);
  const aqCols: { readonly cx: number; readonly cz: number; readonly step: AquiferStepInputs; readonly pick: CavePickerInputs; readonly tagged: number }[] = [];
  if (runs('aquifer.column')) {
    for (let t = 1; t <= AQUIFER_COLUMNS; t++) {
      const acx = (t * 7919) % 60000 - 30000;
      const acz = (t * 104729) % 60000 - 30000;
      const step = newAquiferStepInputs();
      const pick = terrainAquiferDebug(aqGen, acx, acz, step);
      let tagged = 0;
      for (let i = 0; i < 98304; i++) if ((step.tags[i]! & 15) !== 0) tagged++;
      aqCols.push({ cx: acx, cz: acz, step, pick, tagged });
    }
  }
  const aqSolid = new Uint8Array(98304);
  const aqTags = new Uint8Array(98304);
  const aqWater = new Uint8Array(98304);
  const aqFluid = new Uint8Array(98304);
  const aqTopFluid = new Int32Array(256);
  const aqScratch = createAquiferScratch();
  if (runs('aquifer.column')) {
    // The hook hands T's own inputs: the step on the first column's gives T's proto fluid at every voxel the step leaves
    // non-solid (a spring, placed later, only turns a solid voxel into a source).
    const c = aqCols[0]!;
    aqSolid.set(c.step.solid);
    aqTags.set(c.step.tags);
    AQUIFER(aqInputs, c.step.sample, c.pick, c.step.pass, aqSolid, aqTags, aqWater, aqFluid, aqTopFluid, aqScratch);
    if (!fillColumnT(store, gen, c.cx, c.cz, never)) throw new Error('aquifer.column: a column stopped');
    const view = store.proto(c.cx, c.cz)!;
    let differs = 0;
    for (let j = 256; j < 98304; j++) if (aqSolid[j] === 0 && view.fluid(j & 15, (j >> 8) - 64, (j >> 4) & 15) !== aqFluid[j]) differs++;
    store.freeColumn(c.cx, c.cz);
    expect(differs, 'aquifer.column: the step on the hook\'s inputs gives T\'s fluid').toBe(0);
  }
  const aqMs = new Float64Array(AQUIFER_COLUMNS);
  let ac = 0;
  const aquiferRun = await measure('aquifer.column', 1, () => {
    const k = ac++ % AQUIFER_COLUMNS;
    const c = aqCols[k]!;
    aqSolid.set(c.step.solid);
    aqTags.set(c.step.tags);
    const t0 = performance.now();
    AQUIFER(aqInputs, c.step.sample, c.pick, c.step.pass, aqSolid, aqTags, aqWater, aqFluid, aqTopFluid, aqScratch);
    const ms = performance.now() - t0;
    aqMs[k] = ms;
    sink += aqFluid[98303]! + aqTopFluid[255]!;
    return { overriddenDuration: ms };
  }, { ...LIGHT_RUN, iterations: AQUIFER_COLUMNS }, () => { ac = 0; });
  if (runs('aquifer.column')) expect(ac, 'aquifer.column: one probe, one warm-up and one timed call per column').toBe(1 + LIGHT_RUN.warmupIterations + AQUIFER_COLUMNS);
  // SP6b §12.5 (D25): caveBiome.column — T's cave-biome step alone (`columnCaveBiomes`, the function the T stage calls:
  // `fillCaveColumnPass` over the column's (16 + 2J)² positions, then `caveBiomeOfPass` at every tagged voxel), per
  // column. On terrain.real's first CAVE_BIOME_COLUMNS candidate columns, each generated beforehand by fillColumnT on a
  // GenContext and a store of their own: its ColumnSample and T's cave bytes with the kind kept (bits 0-3, as the tag pass
  // leaves them for the step), plus its dense cave sections (the cave channel's bytes per column). Each call copies the
  // next column's kinds into the step's array untimed and times the step alone (`overriddenDuration`); cyclic.
  const CAVE_BIOME_COLUMNS = 64;
  const cbGen = createGenContext(seedFromInput('42'), DEFAULTS);
  const cbStore = createStore({ shared: true, maxBlockBytes: 32 << 20, maxByteBytes: 16 << 20 });
  const cbInputs = cavePickerOf(cbGen);
  const cbPass = newCaveColumnPass();
  const cbTags = new Uint8Array(98304);
  const cbCols: { readonly sample: ColumnSample; readonly kinds: Uint8Array; readonly tagged: number; readonly dense: number }[] = [];
  if (runs('caveBiome.column')) {
    for (let t = 1; t <= CAVE_BIOME_COLUMNS; t++) {
      const ccx = (t * 7919) % 60000 - 30000;
      const ccz = (t * 104729) % 60000 - 30000;
      if (!fillColumnT(cbStore, cbGen, ccx, ccz, never)) throw new Error('caveBiome.column: a column stopped');
      const view = cbStore.proto(ccx, ccz)!;
      const kinds = new Uint8Array(98304);
      let dense = 0;
      for (let ssy = 0; ssy < 24; ssy++) {
        const sec = view.sectionCave(ssy);
        if (typeof sec === 'number') kinds.fill(sec & 15, ssy * 4096, ssy * 4096 + 4096);
        else { dense++; for (let i = 0; i < 4096; i++) kinds[ssy * 4096 + i] = sec[i]! & 15; }
      }
      cbStore.freeColumn(ccx, ccz);
      let tagged = 0;
      for (let i = 0; i < 98304; i++) if (kinds[i] !== 0) tagged++;
      cbCols.push({ sample: buildColumnSample(cbGen, ccx, ccz, newColumnSample()), kinds, tagged, dense });
    }
  }
  expect(cbStore.blockPool.slotCount() - cbStore.blockPool.freeCount(), 'caveBiome.column: its store leaks no slot').toBe(0);
  let cbc = 0;
  const caveBiomeRun = await measure('caveBiome.column', 1, () => {
    const c = cbCols[cbc++ % CAVE_BIOME_COLUMNS]!;
    cbTags.set(c.kinds);
    const t0 = performance.now();
    CAVE_BIOMES(cbInputs, c.sample, cbTags, cbPass);
    const ms = performance.now() - t0;
    sink += cbTags[98303]!;
    return { overriddenDuration: ms };
  }, undefined, () => { cbc = 0; });
  // SP3c §7: the surface pass alone (`surfacePass`, the function the T stage calls) over one column whose density,
  // water v0 and surface biome buffer are built once beforehand, as the stage builds them (`surfaceProbeColumn` on
  // the stage's own SurfaceContext): column (0, 0), the density.corner column. SP6b §2.3 (Task 18): with the column's
  // cave bytes and its picker's pass, as the stage calls it.
  const sc = surfaceContextOf(gen);
  const sCol = surfaceProbeColumn(sc, 0, 0);
  const sSample = sc.density.columns.get(0, 0);
  const sCave = { inputs: cavePickerOf(gen), pass: sCol.pass };
  const states = new Uint16Array(98304);
  let evaluated = 0;
  const surfaceRun = await measure('surface.column', 1, () => {
    evaluated = surfacePass(sc, sSample, sCol.solid, sCol.water, sCol.biomes, states, undefined, sCol.tags, sCave);
    sink += states[98303]!;
  });
  // SP3d §9: the slice rows, one thread, in-process, 9 timed runs after one warm-up each, a fresh GenContext per slice.
  // slice.vertical128: field density at n = 128 on uiSmoke's mountain line A (−1664, 8) → B (−640, 8), split as the
  // pool of one worker splits it (k = 30 sample columns per part under SP6a §7.4's memo-aware bound: 5 parts; 78 and 2
  // before SP6a).
  const vSpec: FieldSliceSpec = { plane: 'vertical', ax: -1664, az: 8, bx: -640, bz: 8, y: 63, n: 128, field: 'density', path: '' };
  const vRanges = poolOfOne(DEFAULTS, vSpec);
  const vRun = await measure('slice.vertical128', 1, () => { sink += slice(DEFAULTS, vSpec, vRanges); }, 9);
  // slice.horizontal128: the XZ plane at y 63 centred on (0, 0), from corner samples, at extent 512 since SP6a Task 13
  // (ruling R7 (c)): its step of 4 blocks is the cell width, so neighbouring samples share corners and the reference's
  // corner memo (§7.4) admits the default tree's 128² slice (k = 8 rows per part: 16 parts). At extent 8192 (step 64,
  // SP3d's line; k = 25: 6 parts before SP6a) no two samples share a corner, and the default's 128² slice is refused
  // (the UI shows its 32² draft).
  const hSpec: FieldSliceSpec = { plane: 'horizontal', cx: 0, cz: 0, extent: 512, y: 63, n: 128, field: 'density', path: '' };
  const hRanges = poolOfOne(DEFAULTS, hSpec);
  const hRun = await measure('slice.horizontal128', 1, () => { sink += slice(DEFAULTS, hSpec, hRanges); }, 9);
  // slice.partWorst: one part at PART_BUDGET — one 32-sample vertical column of the interpolated add of
  // PART_WORST_LEAVES 16-octave double `noise detail` leaves (Task 19's calibration tree; 330 leaves under SP6a §7.4's
  // memo-aware bound, 253 before) — below the request check (planFieldSlice refuses the whole slice; the handler's part
  // bound accepts this part). Since SP6a ruling R14 the vertical `density` field runs the T stage's compile (such a part
  // takes about 2 ms), so the part is measured on the `node` field at `root`: the same expression, by the reference with
  // its corner memo, under the same work bound (pinned equal), which keeps the row on the work unit of SP3d §5.2.
  const worst = partWorstParams();
  const wSpec: FieldSliceSpec = { ...vSpec, n: 32, field: 'node', path: 'root' };
  const wCost = sliceCostOf(worst, wSpec.field, wSpec.path, 'vertical', 32);
  expect(wCost, 'slice.partWorst: the node root costs what the density field costs').toBe(sliceCostOf(worst, 'density', '', 'vertical', 32));
  expect(wCost, 'slice.partWorst: one sample column within PART_BUDGET').toBeLessThanOrEqual(PART_BUDGET);
  expect(planFieldSlice(32, wCost, 1, REQUEST_BUDGET).refused, 'slice.partWorst: the whole slice is refused').toBe(true);
  const wRun = await measure('slice.partWorst', 1, () => { sink += slice(worst, wSpec, [[0, 1]]); }, 9);
  // session.commitMaxTree (SP3d §1.12): one slider commit (`set`, outside a gesture) of the page's session
  // (`openMapSession`: tier 2 as its validator) holding both trees at the 128 KiB cap.
  const capped = { ...DEFAULT_MAP_STATE, patch: { density: { defs: capDensityTree() }, surface: { rules: capSurfaceRules() } } as MapState['patch'] };
  const session = openMapSession(capped, () => [3, 9]);
  const cappedDefs = session.state.params.density.defs;
  expect(canonicalJSON(cappedDefs).length, 'session.commitMaxTree: the session holds the capped density tree').toBeGreaterThan(131_000);
  // The rules fill to within one padding condition of the cap (capTrees.ts; test/unit/capTrees.test.ts' slack of 160):
  // SP6b's rule 4 (Task 22) left the default tree's padding 100 characters short of 131,072.
  expect(canonicalJSON(session.state.params.surface.rules).length, 'session.commitMaxTree: and the capped rules').toBeGreaterThan(131_072 - 160);
  let commits = 0;
  const commitRun = await measure('session.commitMaxTree', 1, () => {
    const r = session.set('climate.scaleMul', 1 + (++commits & 1));
    if (!r.ok) throw new Error('session.commitMaxTree: the commit was refused');
    sink += r.state.epoch;
  });
  expect(session.state.params.density.defs, 'session.commitMaxTree: the commits keep the tree by identity').toBe(cappedDefs);
  // SP3e §7 (D17): terrain.islands — fillColumnT on the floating_islands params at cluster columns: the terrain.real
  // candidate sequence kept where columnPoint (on a separate GenContext, so the timed context's column cache stays cold)
  // gives islandMask ≥ 0.5 at the column's centre block, until 512 are accepted; 256 timed iterations after one
  // warm-up (ISLANDS_RUN: warmupTime 0, so the warm-up is one call), each on the next precomputed column, freed after
  // (no column twice, so the column cache never hits). A re-run (SP5a Task 43b: its calibrations disagreed) takes a fresh
  // GenContext and the same columns from the first, so its cache is as cold as the first run's.
  const islandsParams = resolveProfile('floating_islands');
  let islandsGen = createGenContext(seedFromInput('42'), islandsParams);
  const islandsProbe = createGenContext(seedFromInput('42'), islandsParams);
  const islandsStore = createStore({ shared: true, maxBlockBytes: 32 << 20, maxByteBytes: 16 << 20 });
  const islandCols: (readonly [number, number])[] = [];
  let islandTried = 0;
  if (runs('terrain.islands')) {
    for (let t = 1; islandCols.length < ISLANDS_COLUMNS; t++) {
      islandTried++;
      const icx = (t * 7919) % 60000 - 30000;
      const icz = (t * 104729) % 60000 - 30000;
      if (columnPoint(islandsProbe, 16 * icx + 8, 16 * icz + 8).islandMask >= 0.5) islandCols.push([icx, icz]);
    }
  }
  let ic = 0;
  const islandsRun = await measure('terrain.islands', 1, () => {
    const [icx, icz] = islandCols[ic++]!;
    sink += fillColumnT(islandsStore, islandsGen, icx, icz, never) ? 1 : 0;
    islandsStore.freeColumn(icx, icz);
  }, ISLANDS_RUN, () => { islandsGen = createGenContext(seedFromInput('42'), islandsParams); ic = 0; });
  // tinybench calls the function once when it is added (to see whether it returns a promise), then the one warm-up
  // call and the 256 timed ones: 258 of the 512 columns.
  if (runs('terrain.islands')) expect(ic, 'terrain.islands: one probe, one warm-up and 256 timed calls, each on its own precomputed column').toBe(1 + ISLANDS_RUN.warmupIterations + ISLANDS_RUN.iterations);

  // SP4a §9.3: the region R of the light and mesh rows, 18 × 18 columns with its corner at terrain.real's first
  // candidate (tc = 1), generated outside the timing on one shared store: T on R grown by two rings, D on R. Its 16 × 16
  // interior has its 3 × 3 at Decorated, so each of those 256 columns can run the light job.
  const worldGen = createGenContext(seedFromInput('42'), DEFAULTS);
  const worldStore = createStore({ shared: true });
  const rx0 = 7919 % 60000 - 30000;
  const rz0 = 104729 % 60000 - 30000;
  /** The rows on the region R (the paste and relight rows on its lit columns, mesh.section and mesh.xray on its sections). */
  const litRows: readonly BenchRow[] = ['mesh.section', 'mesh.xray', 'relight.edit', 'paste.max', 'paste.maxLit'];
  if (runs('light.column', ...litRows)) {
    for (let z = rz0 - 2; z < rz0 + 20; z++) for (let x = rx0 - 2; x < rx0 + 20; x++) fillColumnT(worldStore, worldGen, x, z, never);
    for (let z = rz0; z < rz0 + 18; z++) {
      for (let x = rx0; x < rx0 + 18; x++) if (!fillColumnD(worldStore, worldGen, x, z, never)) throw new Error(`D of (${x}, ${z}) stopped`);
    }
  }
  const litCols: (readonly [number, number])[] = [];
  for (let z = rz0 + 1; z < rz0 + 17; z++) for (let x = rx0 + 1; x < rx0 + 17; x++) litCols.push([x, z]);
  // light.column: spec §4.2's job without the store's commit — the neighbourhood, the region copy (`copyLightRegion`),
  // the sky fall, seeds and BFS (`lightRegion`) and the 24 centre sections written to the output arrays — on the next of
  // the 256 interior columns (LIGHT_RUN: cyclic, each column timed once). It writes nothing to the store, so the probe
  // and warm-up columns can run again. SP5a §6.2 (D23's scan gate): `mayEmit` false, as `fillColumnL` passes it when no
  // column of the 3 × 3 has the diff flag, so the row measures the gate's closed side, the job of every column no edit
  // touched (the block-light scan runs only when the region holds lava; generated terrain holds no emitter).
  const lightScratch = createLightScratch();
  const lightOut = new Uint8Array(24 * 4096);
  let lc = 0;
  const lightRun = await measure('light.column', 1, () => {
    const [lx, lz] = litCols[lc++ % litCols.length]!;
    copyLightRegion(worldStore.neighborhood(lx, lz), lightScratch.region);
    lightRegion(lightScratch, DEFAULT_LIGHT_TABLES, false);
    for (let sy = 0; sy < 24; sy++) lightOut.set(centreSection(lightScratch, sy), sy * 4096);
    sink += lightOut[24 * 4096 - 1]!;
  }, LIGHT_RUN, () => { lc = 0; });
  if (runs('light.column')) expect(lc, 'light.column: one probe, one warm-up and 256 timed calls, each column timed once').toBe(1 + LIGHT_RUN.warmupIterations + LIGHT_RUN.iterations);
  // SP7a §13.5 (D14, D32; rulings P43): light.column.lava — light.column's job and protocol (LIGHT_RUN, `mayEmit` false,
  // cyclic, each column timed once) on 256 columns whose light region holds generated lava, so `lightRegion` runs the
  // block-light BFS from the lava (`anyLava` opens it, spec §9.1) after the sky's. The columns are found by a scan and
  // their area pinned (`LAVA_AREA`), generated outside the timing on a store of their own: T on the area grown by
  // three rings, D on it grown by one, so each column of the area has its 3 × 3 at Decorated. The scan (Task 42, seed
  // '42', profile default, T on every column of the 128 × 128 chunks x, z in −64 … 63): no 18 × 18 region's 256 interior
  // columns all hold lava in their 3 × 3 (the most, 240, by the columns' proto lava, which bounds the light region's
  // from above but for D's flowing lava; 20 % of the columns hold lava, 63 % of the 3 × 3s), so rulings P43's fallback
  // applies: the smallest square holding 256 such columns is 17 × 17, the first of them (the most such columns, then
  // the lowest z, then x) at chunk (37, −43), whose light regions hold lava for 260 of its 289 columns (Exit evidence).
  // The row takes the first 256 in (z, x) order; each one's lava is checked here on its `copyLightRegion` copy.
  const LAVA_AREA = { cx0: 37, cz0: -43, size: 17 } as const;
  const lavaGen = createGenContext(seedFromInput('42'), DEFAULTS);
  const lavaStore = createStore({ shared: true });
  const { cx0: lx0, cz0: lz0, size: lSize } = LAVA_AREA;
  if (runs('light.column.lava')) {
    for (let z = lz0 - 3; z < lz0 + lSize + 3; z++) for (let x = lx0 - 3; x < lx0 + lSize + 3; x++) fillColumnT(lavaStore, lavaGen, x, z, never);
    for (let z = lz0 - 1; z < lz0 + lSize + 1; z++) {
      for (let x = lx0 - 1; x < lx0 + lSize + 1; x++) if (!fillColumnD(lavaStore, lavaGen, x, z, never)) throw new Error(`light.column.lava: D of (${x}, ${z}) stopped`);
    }
  }
  /** The lava voxels of a light region copy's fluid (`anyLava`'s test, counted). */
  const lavaVoxels = (fluid: Uint8Array): number => {
    let n = 0;
    for (let i = 0; i < fluid.length; i++) if (fluidType(fluid[i]!) === FLUID_LAVA) n++;
    return n;
  };
  const lavaCols: (readonly [number, number])[] = [];
  const lavaCounts: number[] = [];
  let lavaHeld = 0;
  if (runs('light.column.lava')) {
    for (let z = lz0; z < lz0 + lSize; z++) {
      for (let x = lx0; x < lx0 + lSize; x++) {
        copyLightRegion(lavaStore.neighborhood(x, z), lightScratch.region);
        const n = lavaVoxels(lightScratch.region.fluid);
        if (n === 0) continue;
        lavaHeld++;
        if (lavaCols.length === LIGHT_RUN.iterations) continue;
        lavaCols.push([x, z]);
        lavaCounts.push(n);
      }
    }
    expect(lavaCols.length, 'light.column.lava: 256 columns of LAVA_AREA whose light region holds generated lava').toBe(LIGHT_RUN.iterations);
  }
  let llc = 0;
  const lightLavaRun = await measure('light.column.lava', 1, () => {
    const [lx, lz] = lavaCols[llc++ % lavaCols.length]!;
    copyLightRegion(lavaStore.neighborhood(lx, lz), lightScratch.region);
    lightRegion(lightScratch, DEFAULT_LIGHT_TABLES, false);
    for (let sy = 0; sy < 24; sy++) lightOut.set(centreSection(lightScratch, sy), sy * 4096);
    sink += lightOut[24 * 4096 - 1]!;
  }, LIGHT_RUN, () => { llc = 0; });
  if (runs('light.column.lava')) expect(llc, 'light.column.lava: one probe, one warm-up and 256 timed calls, each column timed once').toBe(1 + LIGHT_RUN.warmupIterations + LIGHT_RUN.iterations);
  // SP8b1 §7: light.column.lake — the same job on 48 columns with a lava lake of T (`LAKE_COLUMNS`), each timed five
  // times (LIGHT_LAKE_RUN, cyclic). Each column's 7 × 7 at T and 3 × 3 at D are generated outside the timing with every
  // SP8b1 option on, on a store of its own (the table wraps, so columns this far apart can share a record); its lake is
  // checked here as lava at the top of a position.
  const lakeCols: (readonly [store: VoxelStore, cx: number, cz: number])[] = [];
  const lakeCounts: number[] = [];
  if (runs('light.column.lake')) {
    for (const [seed, columns] of LAKE_COLUMNS) {
      const gen = createGenContext(seedFromInput(seed), DEFAULTS, GEN_OPTIONS_ON);
      for (const [cx, cz] of columns) {
        const lakeStore = createStore({ shared: true, maxBlockBytes: 32 << 20, maxByteBytes: 32 << 20 });
        for (let z = cz - 3; z <= cz + 3; z++) for (let x = cx - 3; x <= cx + 3; x++) fillColumnT(lakeStore, gen, x, z, never);
        for (let z = cz - 1; z <= cz + 1; z++) {
          for (let x = cx - 1; x <= cx + 1; x++) if (!fillColumnD(lakeStore, gen, x, z, never)) throw new Error(`light.column.lake: D of (${x}, ${z}) stopped`);
        }
        const v = lakeStore.proto(cx, cz)!, ws = v.aux()!.worldSurfaceWG;
        let cells = 0;
        for (let p = 0; p < 256; p++) if (v.fluid(p & 15, ws[p]! - 1, p >> 4) === LAVA_SOURCE) cells++;
        expect(cells, `light.column.lake: the lake of (${cx}, ${cz}), seed ${seed}`).toBeGreaterThanOrEqual(16);
        copyLightRegion(lakeStore.neighborhood(cx, cz), lightScratch.region);
        lakeCols.push([lakeStore, cx, cz]);
        lakeCounts.push(lavaVoxels(lightScratch.region.fluid));
      }
    }
    expect(lakeCols, 'light.column.lake: its columns').toHaveLength(48);
  }
  let lkc = 0;
  const lightLakeRun = await measure('light.column.lake', 1, () => {
    const [lakeStore, lx, lz] = lakeCols[lkc++ % lakeCols.length]!;
    copyLightRegion(lakeStore.neighborhood(lx, lz), lightScratch.region);
    lightRegion(lightScratch, DEFAULT_LIGHT_TABLES, false);
    for (let sy = 0; sy < 24; sy++) lightOut.set(centreSection(lightScratch, sy), sy * 4096);
    sink += lightOut[24 * 4096 - 1]!;
  }, LIGHT_LAKE_RUN, () => { lkc = 0; });
  if (runs('light.column.lake')) expect(lkc, 'light.column.lake: one probe, one warm-up and 240 timed calls').toBe(1 + LIGHT_LAKE_RUN.warmupIterations + LIGHT_LAKE_RUN.iterations);
  // SP7a §13.5 (D32): decorate.column — D with its settle, as `fillColumnD` runs it (`reopenColumn` at Proto, then
  // `decorateStage` over the 5 × 5's proto views) but never committed, so a column can be decorated again: D's
  // `clearGeneratedFluid` releases the layer a run left and its shares replace the final entries. On the 256 interior
  // columns of light.column's region and the 36 interior columns of the first settle window (`SETTLE_WINDOWS[0]`,
  // `settleWindowAt`), their 5 × 5s generated to T on a store of their own. Each call times the reopen and the stage;
  // the store's limbo is drained untimed after it. Each column's visits (`decorateStatsInto`: the settle's pops, the same
  // on every run of it) are logged at p50 / p99 against master's 20k; one probe, one warm-up and one timed call per
  // column, cyclic. Recorded against master's D ≤ 3 / 8 ms (gated in SP8b), only the ratio gated. SP7b §13.3: re-measured
  // with SP7b's D, whose settle runs in two phases where its window holds a spring and whose step 2b runs the arrival
  // BFS (`arrivalTable`) for a column holding spring flow; each column's springs and reveal entries are logged.
  // SP7f (rulings R32): the row reads a warm seed memo. `decorateStage`'s memo (`resetSeedMemo`) is never emptied here,
  // so a timed call finds most of its 5 × 5's seed lists scanned by an earlier call (the probe, the warm-up, a
  // neighbour's run), not as a column's first D in a fresh worker reads them.
  const decGen = createGenContext(seedFromInput('42'), DEFAULTS);
  const decStore = createStore({ shared: true });
  const settle0 = SETTLE_WINDOWS[0]!;
  const settleRegion = settleWindowAt(settle0.a, settle0.b);
  const decCols: (readonly [number, number])[] = [...litCols];
  for (let z = settleRegion.cz0 + 2; z < settleRegion.cz0 + settleRegion.size - 2; z++) {
    for (let x = settleRegion.cx0 + 2; x < settleRegion.cx0 + settleRegion.size - 2; x++) decCols.push([x, z]);
  }
  const decT = new Set<string>();
  for (const [x, z] of runs('decorate.column', 'reveal.table') ? decCols : []) {
    for (let dz = -SETTLE_RADIUS; dz <= SETTLE_RADIUS; dz++) {
      for (let dx = -SETTLE_RADIUS; dx <= SETTLE_RADIUS; dx++) {
        const key = `${x + dx},${z + dz}`;
        if (decT.has(key)) continue;
        decT.add(key);
        if (!fillColumnT(decStore, decGen, x + dx, z + dz, never)) throw new Error(`decorate.column: T of (${x + dx}, ${z + dz}) stopped`);
      }
    }
  }
  const decStats = new Int32Array(5);
  const decVisits = new Int32Array(decCols.length);
  const decChanged = new Int32Array(decCols.length);
  const decSprings = new Int32Array(decCols.length);
  const decEntries = new Int32Array(decCols.length);
  let dc2 = 0;
  /** One call: the next column's D, timed alone; its stats kept (reveal.table's set-up reads them). */
  const decorateCall = () => {
    const k = dc2++ % decCols.length;
    const [x, z] = decCols[k]!;
    const t0 = performance.now();
    const ok = DECORATE(decGen, decStore.neighborhood(x, z), decStore.reopenColumn(x, z, 1), never);
    const ms = performance.now() - t0;
    if (!ok) throw new Error(`decorate.column: D of (${x}, ${z}) stopped`);
    decorateStatsInto(decStats);
    decVisits[k] = decStats[0]!;
    decChanged[k] = decStats[2]!;
    decSprings[k] = decStats[3]!;
    decEntries[k] = decStats[4]!;
    decStore.drain();
    sink += decStats[0]!;
    return { overriddenDuration: ms };
  };
  const decorateRun = await measure('decorate.column', 1, decorateCall, { ...LIGHT_RUN, iterations: decCols.length }, () => { dc2 = 0; });
  if (runs('decorate.column')) expect(dc2, 'decorate.column: one probe, one warm-up and one timed call per column').toBe(1 + LIGHT_RUN.warmupIterations + decCols.length);
  // SP7d §6.1: reveal.table without decorate.column (a filter) still reads each column's stats: one untimed call each.
  else if (runs('reveal.table')) for (let k = 0; k < decCols.length; k++) decorateCall();
  // SP8b1 §4.8, §7: decorate.column.contacts — D with the contacts on, timed as decorate.column times it, on the 64 columns
  // (−40, −8) … (−33, −1) of the amplified world (seed '42'), full of lava and water, their 5 × 5s generated to T on a store
  // of their own; each column timed once, the seed memo warm as there. No gate yet (Task 11). Its line is printed here, so
  // that a filtered run shows it too: the rounds, K's contact rocks and how many columns settled again on the far reads.
  if (runs('decorate.column.contacts')) {
    const rockGen = createGenContext(seedFromInput('42'), resolveProfile('amplified'), { contacts: true });
    const rockStore = createStore({ shared: true });
    const rockCols: (readonly [number, number])[] = [];
    for (let z = -8; z < 0; z++) for (let x = -40; x < -32; x++) rockCols.push([x, z]);
    for (let z = -8 - SETTLE_RADIUS; z < SETTLE_RADIUS; z++) {
      for (let x = -40 - SETTLE_RADIUS; x < -32 + SETTLE_RADIUS; x++) {
        if (!fillColumnT(rockStore, rockGen, x, z, never)) throw new Error(`decorate.column.contacts: T of (${x}, ${z}) stopped`);
      }
    }
    const stats = new Int32Array(9);
    const [took, rounds, rocks, far] = [0, 1, 2, 3].map(() => new Float64Array(rockCols.length)) as [Float64Array, Float64Array, Float64Array, Float64Array];
    let rcc = 0;
    await measure('decorate.column.contacts', 1, () => {
      const k = rcc++ % rockCols.length;
      const [x, z] = rockCols[k]!;
      const t0 = performance.now();
      const ok = DECORATE(rockGen, rockStore.neighborhood(x, z), rockStore.reopenColumn(x, z, 1), never);
      const ms = performance.now() - t0;
      if (!ok) throw new Error(`decorate.column.contacts: D of (${x}, ${z}) stopped`);
      decorateStatsInto(stats);
      took[k] = ms;
      rounds[k] = stats[7]!;
      rocks[k] = stats[8]!;
      far[k] = stats[5]!;
      rockStore.drain();
      sink += stats[0]!;
      return { overriddenDuration: ms };
    }, { ...LIGHT_RUN, iterations: rockCols.length }, () => { rcc = 0; });
    expect(rcc, 'decorate.column.contacts: one probe, one warm-up and one timed call per column').toBe(1 + LIGHT_RUN.warmupIterations + rockCols.length);
    const sorted = took.slice().sort();
    const at = (p: number): string => sorted[Math.max(0, Math.ceil(p * sorted.length) - 1)]!.toFixed(3);
    console.log(
      `decorate.column.contacts p50 ${at(0.5)} ms, p90 ${at(0.9)} ms, p99 ${at(0.99)} ms (${rockCols.length} columns; at most ${Math.max(...rounds)} rounds, `
      + `${rocks.reduce((n, v) => n + v, 0)} rocks, ${far.filter((n) => n > 0).length} columns settled again on the far reads)`,
    );
  }
  // SP8a §4.5: decorate.tint — D's tint sampler alone (`writeTint`, inside decorate.column's time too): one evaluation is
  // the next of decorate.column's columns, cyclic, into one buffer. It reads no store and no column cache, so nothing is
  // set up for it. Recorded; only the ratio gated.
  if (runs('decorate.tint')) {
    const tint = new Uint8Array(768);
    let tc = 0;
    await measure('decorate.tint', 1, () => {
      const [x, z] = decCols[tc++ % decCols.length]!;
      WRITE_TINT(decGen, x, z, tint);
      sink += tint[0]!;
    }, undefined, () => { tc = 0; });
  }
  // SP7f §6.5, §15: decorate.heavy — D on the caves regions' heavy columns, one printed line per region against
  // DECORATE_P99_MAX_MS, no row and no gate: the quick tier's cave_heavy and amplified regions (`BENCH_HEAVY=all`: all
  // twelve). Per region, T on the whole of it (its interior grown by 2), one untimed D, then each interior column's D
  // timed once, as decorateCall times it. One store for all, every column freed before the next region.
  if (runs('decorate.column')) {
    const heavyStore = createStore({ shared: true });
    for (const site of caveSites('quick', null)) {
      if (process.env.BENCH_HEAVY !== 'all' && site.profile !== 'cave_heavy' && site.profile !== 'amplified') continue;
      const heavyGen = createGenContext(seedFromInput(site.seed), resolveProfile(site.profile));
      const heavyD = (x: number, z: number): number => {
        const t0 = performance.now();
        const ok = DECORATE(heavyGen, heavyStore.neighborhood(x, z), heavyStore.reopenColumn(x, z, 1), never);
        const took = performance.now() - t0;
        if (!ok) throw new Error(`decorate.heavy: D of (${x}, ${z}) stopped`);
        heavyStore.drain();
        return took;
      };
      const x1 = site.cx0 + site.size;
      const z1 = site.cz0 + site.size;
      for (let z = site.cz0; z < z1; z++) {
        for (let x = site.cx0; x < x1; x++) if (!fillColumnT(heavyStore, heavyGen, x, z, never)) throw new Error(`decorate.heavy: T of (${x}, ${z}) stopped`);
      }
      heavyD(site.cx0 + 2, site.cz0 + 2);
      const heavyMs: number[] = [];
      for (let z = site.cz0 + 2; z < z1 - 2; z++) for (let x = site.cx0 + 2; x < x1 - 2; x++) heavyMs.push(heavyD(x, z));
      console.log(decorateHeavyLine(site.label, heavyMs));
      for (let z = site.cz0; z < z1; z++) for (let x = site.cx0; x < x1; x++) heavyStore.freeColumn(x, z);
      heavyStore.drain();
    }
  }
  // SP7b §13.3: reveal.table — D's step 2b alone, `arrivalTable` (the arrival BFS per spring column, spec §3.2) on the
  // first settle window's spring column K: the first of the window's 36 interior columns, in (cz, cx) order, whose D
  // above found spring flow (reveal entries) and whose own column holds a spring. Untimed, on decorate.column's store
  // (each interior column's 5 × 5 at Proto): the 80 × 80 proto window around K over its views' sections, as D's
  // settle reads it; its seeds, every fluid voxel of the window beside a seed target below or across a face inside the
  // window (§1.7's test over the whole window: D's in-column and cross-column seeds together), ascending; the springs
  // among them (`findSprings`); and K's spring flow from the two-phase settle (`settleWindow` with the springs and a flow
  // sink). Each call times `arrivalTable` alone into an output and scratch reused across calls, as a worker's D reuses
  // them; its entry count and springs are checked against D's own for K (`decorateStatsInto` above).
  /** The settle window's side in columns and width in voxels. */
  const side = 2 * SETTLE_RADIUS + 1;
  const width = 16 * side;
  /** The proto window around `nb`'s column (x, z from 16·(c − SETTLE_RADIUS), `width` wide), as D's settle reads it. */
  const protoWindowOf = (nb: NeighborhoodReader): SettleSource => {
    const x0 = 16 * (nb.cx - SETTLE_RADIUS);
    const z0 = 16 * (nb.cz - SETTLE_RADIUS);
    const blocks: Array<Uint16Array | number> = [];
    const fluid: Array<Uint8Array | number> = [];
    const cave: Array<Uint8Array | number> = [];
    for (let col = 0; col < side * side; col++) {
      const dx = (col % side) - SETTLE_RADIUS;
      const dz = ((col / side) | 0) - SETTLE_RADIUS;
      const v = nb.proto(dx, dz);
      if (v === null) throw new Error(`reveal.table: column (${nb.cx + dx}, ${nb.cz + dz}) is not at Proto`);
      for (let sy = 0; sy < 24; sy++) {
        blocks.push(v.sectionBlocks(sy));
        fluid.push(v.sectionFluid(sy));
        cave.push(v.sectionCave(sy));
      }
    }
    const read = (a: ReadonlyArray<ArrayLike<number> | number>, x: number, y: number, z: number): number => {
      const u = x - x0;
      const w = z - z0;
      const yy = y - MIN_Y;
      const e = a[((w >> 4) * side + (u >> 4)) * 24 + (yy >> 4)]!;
      return typeof e === 'number' ? e : e[((yy & 15) << 8) | ((w & 15) << 4) | (u & 15)]!;
    };
    return {
      x0, z0, x1: x0 + width, z1: z0 + width,
      block: (x, y, z) => read(blocks, x, y, z),
      fluid: (x, y, z) => read(fluid, x, y, z),
      cave: (x, y, z) => read(cave, x, y, z),
    };
  };
  /** The window's seeds, packed as `settleWindow` reads them (W = `width`), ascending. */
  const windowSeedsOf = (src: SettleSource): Int32Array => {
    const target = (x: number, y: number, z: number): boolean =>
      x >= src.x0 && x < src.x1 && z >= src.z0 && z < src.z1 && y >= MIN_Y && isPassable(src.block(x, y, z)) && src.fluid(x, y, z) === NO_FLUID;
    const out: number[] = [];
    for (let y = MIN_Y; y < MIN_Y + 384; y++) {
      for (let z = src.z0; z < src.z1; z++) {
        for (let x = src.x0; x < src.x1; x++) {
          if (src.fluid(x, y, z) === NO_FLUID) continue;
          if (target(x, y - 1, z) || target(x - 1, y, z) || target(x + 1, y, z) || target(x, y, z - 1) || target(x, y, z + 1)) {
            out.push(((y - MIN_Y) * width + (z - src.z0)) * width + (x - src.x0));
          }
        }
      }
    }
    return Int32Array.from(out);
  };
  // Read after the rows (a full run); set when reveal.table runs (SP7d §6.1).
  let rkx = 0;
  let rkz = 0;
  let revealSprings: Int32Array = new Int32Array(0);
  let revealFlowKeys: Int32Array = new Int32Array(0);
  const revealOut = createRevealOut();
  let revealStates = 0;
  let rtc = 0;
  let revealTableRun!: Awaited<ReturnType<typeof measure>>;
  if (runs('reveal.table')) {
    let revealK = -1;
    let revealSrc: SettleSource | null = null;
    let revealSeeds: Int32Array = new Int32Array(0);
    for (let k = litCols.length; k < decCols.length && revealK < 0; k++) {
      if (decEntries[k] === 0) continue;
      const [x, z] = decCols[k]!;
      const src = protoWindowOf(decStore.neighborhood(x, z));
      const seeds = windowSeedsOf(src);
      const found = new Int32Array(seeds.length);
      const springs = found.slice(0, findSprings(src, seeds, seeds.length, found));
      // A spring of K: its packed key's x and z inside the window's middle column.
      if (!Array.from(springs).some((key) => (key % width) >> 4 === SETTLE_RADIUS && ((key / width | 0) % width) >> 4 === SETTLE_RADIUS)) continue;
      revealK = k;
      revealSrc = src;
      revealSeeds = seeds;
      revealSprings = springs;
    }
    expect(revealK, 'reveal.table: an interior column of settle window 0 holds a spring and spring flow').toBeGreaterThanOrEqual(0);
    [rkx, rkz] = decCols[revealK]!;
    const revealBox = Int32Array.of(16 * rkx, 16 * rkz, 16 * rkx + 16, 16 * rkz + 16);
    const flowKeyList: number[] = [];
    const flowTypeList: number[] = [];
    const settleVisits = settleWindow(revealSrc!, revealSeeds, revealSeeds.length, revealBox, { set: () => {} }, createSettleScratch(), never, FLUID_MODE,
      revealSprings, revealSprings.length, { flow: (x, y, z, type) => { flowKeyList.push(((y - MIN_Y) * width + (z - revealSrc!.z0)) * width + (x - revealSrc!.x0)); flowTypeList.push(type); } });
    expect(settleVisits, 'reveal.table: the two-phase settle converges').toBeGreaterThan(0);
    revealFlowKeys = Int32Array.from(flowKeyList);
    const revealFlowTypes = Uint8Array.from(flowTypeList);
    const revealScratch = createRevealScratch();
    revealTableRun = await measure('reveal.table', 1, () => {
      revealStates = ARRIVAL(revealSrc!, revealSprings, revealSprings.length, revealBox, revealFlowKeys, revealFlowTypes, revealFlowKeys.length, revealOut, revealScratch);
      sink += revealOut.count;
      rtc++;
    }, LIGHT_RUN, () => { rtc = 0; });
    expect(rtc, 'reveal.table: one probe, one warm-up and 256 timed calls').toBe(1 + LIGHT_RUN.warmupIterations + LIGHT_RUN.iterations);
    expect(revealOut.truncated, 'reveal.table: K\'s table is not truncated').toBe(false);
    expect([revealSprings.length, revealOut.count], 'reveal.table: the springs and K\'s entries are D\'s').toEqual([decSprings[revealK], decEntries[revealK]]);
  }
  // The 256 columns lit to L for real (fillColumnL commits them Published), then the non-trivial sections (`isTrivial`)
  // of the 14 × 14 columns whose 3 × 3 is Published, in (cz, cx, sy) order; 1024 of them evenly spread over the list.
  if (runs(...litRows)) for (const [x, z] of litCols) if (fillColumnL(worldStore, x, z, lightScratch, never) === null) throw new Error(`L of (${x}, ${z}) stopped`);
  /** The rows on mesh.section's sample. */
  const meshRows = runs('mesh.section', 'mesh.xray');
  const nonTrivial: { readonly nb: NeighborhoodReader; readonly sy: number }[] = [];
  if (meshRows) {
    for (let z = rz0 + 2; z < rz0 + 16; z++) {
      for (let x = rx0 + 2; x < rx0 + 16; x++) {
        const nb = worldStore.neighborhood(x, z);
        for (let sy = 0; sy < 24; sy++) if (isTrivial(nb, sy) === 0) nonTrivial.push({ nb, sy });
      }
    }
    expect(nonTrivial.length, 'mesh.section: the region has at least 1024 non-trivial sections').toBeGreaterThanOrEqual(MESH_RUN.iterations);
  }
  const regionSections = meshRows ? Array.from({ length: MESH_RUN.iterations }, (_, i) => nonTrivial[Math.floor((i * nonTrivial.length) / MESH_RUN.iterations)]!) : [];
  // SP7a §13.5 (D32; rulings P42): the sample gains flowing water and lava, the non-trivial sections of the 6 × 6
  // interiors of the first two settle windows (`SETTLE_WINDOWS[0]`, the coast with its spills, a spring's falls and a
  // flooded cave's border, and `SETTLE_WINDOWS[1]`, the water/lava contact with its flowing lava), each window's 10 × 10
  // (`settleWindowAt`) generated outside the timing on a store of their own: T on it grown by two rings, D on it, L on
  // its 8 × 8 inner columns, so each interior column's 3 × 3 is Published. Each window's sections in (cz, cx, sy) order
  // after the region's; their sections holding flowing fluid (a level above 0 or falling) are counted for the log.
  const winGen = createGenContext(seedFromInput('42'), DEFAULTS);
  const winStore = createStore({ shared: true });
  const winSections: { readonly nb: NeighborhoodReader; readonly sy: number }[] = [];
  let winFlowing = 0;
  let winLava = 0;
  for (const w of meshRows ? SETTLE_WINDOWS.slice(0, 2) : []) {
    const r = settleWindowAt(w.a, w.b);
    for (let z = r.cz0 - 2; z < r.cz0 + r.size + 2; z++) for (let x = r.cx0 - 2; x < r.cx0 + r.size + 2; x++) fillColumnT(winStore, winGen, x, z, never);
    for (let z = r.cz0; z < r.cz0 + r.size; z++) {
      for (let x = r.cx0; x < r.cx0 + r.size; x++) if (!fillColumnD(winStore, winGen, x, z, never)) throw new Error(`mesh.section: D of (${x}, ${z}) stopped`);
    }
    for (let z = r.cz0 + 1; z < r.cz0 + r.size - 1; z++) {
      for (let x = r.cx0 + 1; x < r.cx0 + r.size - 1; x++) if (fillColumnL(winStore, x, z, lightScratch, never) === null) throw new Error(`mesh.section: L of (${x}, ${z}) stopped`);
    }
    for (let z = r.cz0 + 2; z < r.cz0 + r.size - 2; z++) {
      for (let x = r.cx0 + 2; x < r.cx0 + r.size - 2; x++) {
        const nb = winStore.neighborhood(x, z);
        const v = nb.final(0, 0)!;
        for (let sy = 0; sy < 24; sy++) {
          if (isTrivial(nb, sy) !== 0) continue;
          winSections.push({ nb, sy });
          const f = v.sectionFluid(sy);
          let flowing = false;
          let lava = false;
          for (let i = 0; i < (typeof f === 'number' ? 1 : 4096); i++) {
            const b = typeof f === 'number' ? f : f[i]!;
            if (fluidType(b) === 0) continue;
            if ((b & 15) !== 0) flowing = true;
            if (fluidType(b) === FLUID_LAVA) lava = true;
          }
          if (flowing) winFlowing++;
          if (lava) winLava++;
        }
      }
    }
  }
  const meshSections = [...regionSections, ...winSections];
  /** mesh.section's and mesh.xray's run: MESH_RUN over the whole sample, each section timed once. */
  const meshSampleRun = { ...MESH_RUN, iterations: meshSections.length };
  // mesh.section: one non-trivial section as the mesh job runs it (`meshColumnPayload`'s per-section work, without the
  // column buffers' append): the padded copy, the solid passes, the water depths and the flowing water (SP7a's corner
  // heights, sloped tops, strips and lava's drops), SP6a's X-ray pass (`meshXray`, pass 3, since Task 34: §10.5 keeps
  // the row's gates with pass 3 inside it) and the connectivity, with the Medium preset's AO and smooth light (the page's
  // jobs); cyclic over the region's 1024 sections and the windows', each section timed once. SP7b §13.3: the static path
  // (no reveal keys: every offset done) with L1's sloped-top merge and L2's ceiling-full, both inside `meshFluid`; the
  // sample is unchanged, so its population matches its baseline's.
  const meshScratch = createMeshScratch();
  const meshOptions: MeshOptions = { ao: MEDIUM.ao, smoothLight: MEDIUM.smoothLight };
  let mc = 0;
  let quads = 0;
  const meshRun = await measure('mesh.section', 1, () => {
    const { nb, sy } = meshSections[mc++ % meshSections.length]!;
    copyPaddedSection(nb, sy, meshScratch.padded);
    meshScratch.builder.reset();
    meshSolid(meshScratch.padded, meshOptions, meshScratch.builder);
    fluidDepths(nb, sy, meshScratch.depth);
    meshFluid(meshScratch.padded, meshScratch.depth, meshScratch.builder);
    MESH_XRAY(meshScratch.padded, meshScratch.builder);
    sink += connectivity15(meshScratch.padded);
    for (let pass = 0 as 0 | 1 | 2 | 3; pass <= 3; pass++) quads += meshScratch.builder.view(pass).indices / 6;
  }, meshSampleRun, () => { mc = 0; quads = 0; });
  if (runs('mesh.section')) {
    expect(mc, 'mesh.section: one probe, one warm-up and one timed call per section of the sample').toBe(1 + MESH_RUN.warmupIterations + meshSections.length);
    expect(quads, 'mesh.section meshes quads').toBeGreaterThan(0);
  }
  // SP7b §13.3 (plan: a log line, not a row): mesh.section.reveal, the same work on the same sample along the revealing
  // path, `revealDone` 0 (nothing done): per section the reveal keys of the 3 × 3's tables over the padded box, as
  // `meshColumnPayload`'s `fillRevealKeys` writes them (`revealKeysOf` below mirrors that private function of
  // src/mesh/column.ts, kept in step by hand; it feeds this log line only), the D30 mask of the keyed fluid voxels
  // (`meshSolid`'s `listed`) and `meshFluid` with the keys and the section's quad list; a section no table lists runs
  // the static path. One untimed pass over the sample, then each section timed once; p50 / p99 logged beside
  // mesh.section's.
  const revealKeys = new Uint16Array(PAD_VOXELS);
  const revealListed = new Uint8Array(PAD_VOXELS);
  const revealSection: RevealSection = { keys: revealKeys, list: createRevealQuadList() };
  /** The first entry of table `t` (entries sorted by index from word 3) whose column voxel index is at least `index`. */
  const firstEntryAt = (t: Uint32Array, index: number): number => {
    let lo = REVEAL_HEADER_WORDS;
    let hi = t.length;
    while (lo < hi) {
      const mid = (lo + hi) >>> 1;
      if (revealEntryIndex(t[mid]!) < index) lo = mid + 1;
      else hi = mid;
    }
    return lo;
  };
  /** Section `sy`'s reveal keys and D30 mask with nothing done; whether any voxel is keyed. */
  const revealKeysOf = (nb: NeighborhoodReader, sy: number): boolean => {
    const y0 = MIN_Y + 16 * sy;
    const last = (y0 + 16 - MIN_Y) * 256 + 255;
    let any = false;
    for (let k = 0; k < 9; k++) {
      const ndx = (k % 3) - 1;
      const ndz = ((k / 3) | 0) - 1;
      const t = nb.final(ndx, ndz)!.revealTable();
      if (t === null) continue;
      for (let i = firstEntryAt(t, (y0 - 1 - MIN_Y) * 256); i < t.length; i++) {
        const e = t[i]!;
        const index = revealEntryIndex(e);
        if (index > last) break;
        const px = (index & 15) + 16 * ndx;
        const pz = ((index >> 4) & 15) + 16 * ndz;
        if (px < -1 || px > 16 || pz < -1 || pz > 16) continue;
        const o = revealEntryOffset(e);
        if (!any) {
          revealKeys.fill(REVEAL_ALWAYS);
          any = true;
        }
        revealKeys[padIndex(px, (index >> 8) + MIN_Y - y0, pz)] = (((o % 3) + ndx + 3 * (((o / 3) | 0) + ndz)) << 12) | revealEntryHop(e);
      }
    }
    if (!any) return false;
    const fluid = meshScratch.padded.fluid;
    let listed = false;
    for (let i = 0; i < PAD_VOXELS; i++) {
      const on = revealKeys[i] !== REVEAL_ALWAYS && hasFluid(fluid[i]!);
      revealListed[i] = on ? 1 : 0;
      if (on) listed = true;
    }
    return listed;
  };
  let keyedSections = 0;
  let revealListedQuads = 0;
  const meshRevealSection = (nb: NeighborhoodReader, sy: number): void => {
    copyPaddedSection(nb, sy, meshScratch.padded);
    meshScratch.builder.reset();
    const keyed = revealKeysOf(nb, sy);
    meshSolid(meshScratch.padded, meshOptions, meshScratch.builder, DEFAULT_MESH_TABLES, keyed ? revealListed : null);
    fluidDepths(nb, sy, meshScratch.depth);
    revealSection.list.n = 0;
    meshFluid(meshScratch.padded, meshScratch.depth, meshScratch.builder, DEFAULT_MESH_TABLES, 0, keyed ? revealSection : null);
    MESH_XRAY(meshScratch.padded, meshScratch.builder);
    sink += connectivity15(meshScratch.padded);
    if (keyed) {
      keyedSections++;
      revealListedQuads += revealSection.list.n;
    }
  };
  const meshRevealMs: number[] = [];
  // Its log line is a full run's figure (SP7d §6.1: a filtered run prints its rows' ratios only).
  if (only === null) {
    for (const { nb, sy } of meshSections) meshRevealSection(nb, sy);
    keyedSections = 0;
    revealListedQuads = 0;
    for (const { nb, sy } of meshSections) {
      const t0 = performance.now();
      meshRevealSection(nb, sy);
      meshRevealMs.push(performance.now() - t0);
    }
  }

  // SP7b §13.3: reveal.frame — the reveal manager's per-frame `step` (spec §4.5) over a synthetic worst case: 32
  // revealing spring columns (the 32 nearest the camera's column on a 3-column grid within 12 columns, every 3 × 3
  // shown), each listing 1,000 quads in one water row, and one arrival step for all, every listed quad of every column
  // changing state in that step (32,000 quads due, about 770 KB of index uploads uncapped), of which the walks write the
  // 512 nearest the camera (their cap a frame, lever 30b, rulings R31), on a fake backend that only counts. Per column:
  // 500 caps shown at hop 0 and hidden at hop 1, 500 sides shown at hop 1 (never hidden), the set's end at hop 400, so the
  // step is no set's last. Each call, untimed: the manager cleared, the 32 payloads and their neighbours' empty ones
  // staged and shown again (a payload staged twice keeps its originals), live, one step of 0.25 s that starts the 32 sets
  // and steps of 0 s until their 16,000 hop-0 caps are all written (the walks no longer behind); then the timed step of
  // 0.25 s, hop 1 for all.
  let revealWritten = 0;
  const revealManager = createRevealManager({
    backend: { writeQuads: (_cx, _cz, _row, _quads, _from, n) => { revealWritten += n; return true; } },
    remesh: () => true,
    simDistance: () => 16,
    rd: () => 16,
  });
  const REVEAL_QUADS = 1000;
  // The walks' quads a frame (the manager's default `writeCap`, lever 30b), below the 32,000 due.
  const REVEAL_WALK_CAP = 512;
  const revealSpringCols: Array<[number, number]> = [];
  for (let z = -9; z <= 9; z += 3) for (let x = -9; x <= 9; x += 3) if (revealSpringCols.length < 32 && Math.hypot(x, z) <= 12) revealSpringCols.push([x, z]);
  expect(revealSpringCols, 'reveal.frame: 32 spring columns').toHaveLength(32);
  const revealPayloads = revealSpringCols.map(([sx, sz]) => {
    const base = fakePayload(sx, sz, [{ sy: 5, pass: 2, quads: REVEAL_QUADS }]);
    const reveal = new Uint32Array(2 * REVEAL_QUADS);
    // Listed in show order: the caps (odd quads, show 0, hide 1), then the sides (even quads, show 1); offset 4, the column's own.
    for (let k = 0; k < REVEAL_QUADS; k++) {
      const cap = k < REVEAL_QUADS / 2;
      const show = (4 << 12) | (cap ? 0 : 1);
      reveal[2 * k] = cap ? 2 * k + 1 : 2 * (k - REVEAL_QUADS / 2);
      reveal[2 * k + 1] = ((show << 16) | (cap ? (4 << 12) | 1 : REVEAL_NEVER)) >>> 0;
    }
    // By hide key: the caps (hide 1), then the sides (never).
    const revealOrder = Uint16Array.from({ length: REVEAL_QUADS }, (_, i) => i);
    const revealMax = new Uint16Array(18);
    revealMax[8] = 400;
    return { ...base, reveal, revealOrder, revealVoxels: new Uint32Array(0), revealMax, revealLinks: new Uint32Array(2) };
  });
  const revealAround = new Set(revealSpringCols.map(([x, z]) => `${x},${z}`));
  const revealNeighbours: ColumnMeshPayload[] = [];
  for (const [sx, sz] of revealSpringCols) {
    for (let dz = -1; dz <= 1; dz++) {
      for (let dx = -1; dx <= 1; dx++) {
        if (revealAround.has(`${sx + dx},${sz + dz}`)) continue;
        revealAround.add(`${sx + dx},${sz + dz}`);
        revealNeighbours.push(fakePayload(sx + dx, sz + dz, []));
      }
    }
  }
  let rfc = 0;
  let revealStepWrites = 0;
  let revealActive = 0;
  const revealFrameRun = await measure('reveal.frame', 1, () => {
    revealManager.clear();
    for (const p of revealPayloads) {
      revealManager.staged(p);
      revealManager.shown(p.cx, p.cz);
    }
    for (const p of revealNeighbours) {
      revealManager.staged(p);
      revealManager.shown(p.cx, p.cz);
    }
    revealManager.setLive(true);
    revealManager.step(0.25, 8, 8);
    // `active` counts 1 beside the 32 revealing sets while the walks are behind their cap.
    for (let i = 0; i < 64 && revealManager.active > 32; i++) revealManager.step(0, 8, 8);
    revealActive = revealManager.active;
    // Every call's setup flushed (rulings R32 item (3)): a lagging setup would still write the cap in the timed step.
    if (revealActive !== 32) throw new Error(`reveal.frame: the setup left active ${revealActive}, not the 32 revealing sets`);
    const w0 = revealWritten;
    const t0 = performance.now();
    revealManager.step(0.25, 8, 8);
    const ms = performance.now() - t0;
    revealStepWrites = revealWritten - w0;
    if (revealStepWrites !== REVEAL_WALK_CAP) throw new Error(`reveal.frame: the step wrote ${revealStepWrites} quads, not ${REVEAL_WALK_CAP}`);
    rfc++;
    return { overriddenDuration: ms };
  }, LIGHT_RUN, () => { rfc = 0; });
  if (runs('reveal.frame')) {
    expect(rfc, 'reveal.frame: one probe, one warm-up and 256 timed calls').toBe(1 + LIGHT_RUN.warmupIterations + LIGHT_RUN.iterations);
    expect(revealActive, 'reveal.frame: the 32 sets reveal, their hop-0 writes done').toBe(32);
  }

  // SP5a §6.2: relight.edit — one edit's relight on the lit region, each call a one-edit `applyEdits` (the sim's own
  // pipeline, on a DiffStore of its own) on the next of a 6-edit cycle: a torch placed on the surface and broken, a
  // stone placed on the surface and broken, a shaft opened and closed. The shaft: a closed 5 × 4 × 5 air room carved
  // before the run (one untimed batch) with a 1 × 1 shaft up from it to just under the surface voxel, so breaking that
  // cap opens a shaft 12 blocks deep (the room's sky light 0 → 15) and placing it back closes it. Each place is the first
  // one found in the inner 14 × 14 columns (their 3 × 3 is Published), scanned in (cz, cx) order. Only the relight is
  // timed (`overriddenDuration`: the call's `relightMs`); the write, the heightmap patch and the section copies are not.
  // Each break writes the generated value back, so 6 calls leave the region as they found it and every `expect` of
  // the cycle stays current: the 258 calls (RELIGHT_RUN) are 43 whole turns.
  const relightDiffs = createDiffStore();
  const editScratch = createEditScratch();
  const perfNow = (): number => performance.now();
  const innerCols: (readonly [number, number])[] = [];
  for (let z = rz0 + 2; z < rz0 + 16; z++) for (let x = rx0 + 2; x < rx0 + 16; x++) innerCols.push([x, z]);
  const surfaceY = (x: number, z: number): number => worldStore.heightAt('worldSurface', x, z)!;
  /** Dry air on opaque ground at the surface of block column (x, z), below y 319, else null. */
  const onGround = (x: number, z: number): number | null => {
    const y = surfaceY(x, z);
    return y <= 318 && valueAt(worldStore, x, y, z) === val(AIR) && solidAt(worldStore, x, y - 1, z) ? y : null;
  };
  /** The first column (from `from`) whose centre block column has dry ground: [x, y, z] of the air voxel on it. */
  const groundFrom = (from: number): readonly [number, number, number, number] => {
    for (let i = from; i < innerCols.length; i++) {
      const x = 16 * innerCols[i]![0] + 8;
      const z = 16 * innerCols[i]![1] + 8;
      const y = onGround(x, z);
      if (y !== null) return [x, y, z, i];
    }
    throw new Error('relight.edit: no dry ground in the inner columns');
  };
  // Read after the rows (a full run); set when relight.edit runs (SP7d §6.1).
  let tx = 0, ty = 0, tz = 0, sx = 0, sy = 0, sz = 0, hx = 0, hy = 0, hz = 0, roomTop = 0;
  let rc = 0;
  let relightRun!: Awaited<ReturnType<typeof measure>>;
  if (runs('relight.edit')) {
    const torchAt = groundFrom(0);
    [tx, ty, tz] = torchAt;
    [sx, sy, sz] = groundFrom(torchAt[3] + 1);
    /** The shaft: the cap at the surface, the room's top 12 below it, the room grown by one, the shaft and its sides opaque and dry. */
    let shaftAt: readonly [number, number, number, number] | null = null;
    for (let i = 0; i < innerCols.length && shaftAt === null; i++) {
      for (let oz = 2; oz < 14 && shaftAt === null; oz++) {
        for (let ox = 2; ox < 14 && shaftAt === null; ox++) {
          const x = 16 * innerCols[i]![0] + ox;
          const z = 16 * innerCols[i]![1] + oz;
          const cap = surfaceY(x, z) - 1;
          const roomTop = cap - 12;
          if (roomTop - 4 < -63) continue;
          let ok = solidAt(worldStore, x, cap, z);
          // The shaft and its four side neighbours opaque (SP6a Task 34): since the carvers (Task 27) a worm can pass beside
          // the shaft and light it from the side, so the closed room would not be dark.
          for (let y = roomTop + 1; ok && y < cap; y++) {
            ok = solidAt(worldStore, x, y, z) && solidAt(worldStore, x - 1, y, z) && solidAt(worldStore, x + 1, y, z)
              && solidAt(worldStore, x, y, z - 1) && solidAt(worldStore, x, y, z + 1);
          }
          for (let dz = -3; ok && dz <= 3; dz++) for (let dx = -3; ok && dx <= 3; dx++) for (let y = roomTop - 4; ok && y <= roomTop + 1; y++) ok = solidAt(worldStore, x + dx, y, z + dz);
          if (ok) shaftAt = [x, cap, z, roomTop];
        }
      }
    }
    if (shaftAt === null) throw new Error('relight.edit: no enclosed place for the shaft in the inner columns');
    [hx, hy, hz, roomTop] = shaftAt;
    const carve: Edit[] = [];
    for (let y = roomTop - 3; y <= roomTop; y++) {
      for (let dz = -2; dz <= 2; dz++) for (let dx = -2; dx <= 2; dx++) carve.push(setEdit(hx + dx, y, hz + dz, val(AIR), valueAt(worldStore, hx + dx, y, hz + dz)));
    }
    for (let y = roomTop + 1; y < hy; y++) carve.push(setEdit(hx, y, hz, val(AIR), valueAt(worldStore, hx, y, hz)));
    const edit = (edits: readonly Edit[]): number => {
      const r = applyEdits(worldStore, relightDiffs, editScratch, edits, perfNow);
      if (r.refused !== null) throw new Error(`relight.edit: an edit at (${edits[0]!.x}, ${edits[0]!.y}, ${edits[0]!.z}) was refused '${r.refused}'`);
      return r.relightMs;
    };
    edit(carve);
    const tv = valueAt(worldStore, tx, ty, tz);
    const sv = valueAt(worldStore, sx, sy, sz);
    const hv = valueAt(worldStore, hx, hy, hz);
    const cycle: readonly (readonly Edit[])[] = [
      [setEdit(tx, ty, tz, val(TORCH), tv)], [setEdit(tx, ty, tz, tv, val(TORCH))],
      [setEdit(sx, sy, sz, val(STONE), sv)], [setEdit(sx, sy, sz, sv, val(STONE))],
      [setEdit(hx, hy, hz, val(AIR), hv)], [setEdit(hx, hy, hz, hv, val(AIR))],
    ];
    // The one known case: the closed room is dark, the open shaft lights its floor at sky 15 (an untimed check, undone).
    const floorSky = (): number => worldStore.lightAt(hx, roomTop - 3, hz) >> 4;
    expect(floorSky(), 'relight.edit: the closed room is dark').toBe(0);
    edit(cycle[4]!);
    expect(floorSky(), 'relight.edit: the open shaft lights the room\'s floor').toBe(15);
    edit(cycle[5]!);
    expect(floorSky(), 'relight.edit: closed again').toBe(0);
    relightRun = await measure('relight.edit', 1, () => ({ overriddenDuration: edit(cycle[rc++ % cycle.length]!) }), RELIGHT_RUN, () => { rc = 0; });
    expect(rc, 'relight.edit: one probe, one warm-up and 256 timed calls, 43 turns of the cycle').toBe(1 + RELIGHT_RUN.warmupIterations + RELIGHT_RUN.iterations);
    expect([valueAt(worldStore, tx, ty, tz), valueAt(worldStore, sx, sy, sz), valueAt(worldStore, hx, hy, hz), floorSky()], 'relight.edit: the cycle ends as it began').toEqual([tv, sv, hv, 0]);
  }

  // SP5b §6.2: persist.flush — one flush's synchronous part, the sim's own `flushSyncPart` (the dirty walk, each column
  // encoded under the world's genKey, the batch), on a DiffStore of 64 dirty columns (8 × 8, `persistFlushFixture`): 4
  // holding one full dense section (4096 entries, fmt 1), the other 60 holding 200-600 sparse entries at distinct voxels
  // of random sections (seeded), each a random state. Each call first marks the 64 keys dirty again (`takeDirty` cleared
  // them); only the part itself is timed (`overriddenDuration`). The write is not: its commit is the browser's, which L11
  // measures.
  const { diffs: persistDiffs, keys: persistKeys, denseAt: persistDenseAt, entries: persistEntries } = persistFlushFixture();
  const persistGenKey: Hash64 = [0x01234567, 0x89abcdef];
  const persistState: StateRecord = {
    worldId: 'bench', flushSeq: 1, updated: 1, player: null, time: { t: 0.25, speedIndex: 0 }, hotbar: { v: 1, active: 0, slots: [] }, places: [],
  };
  let pc = 0;
  let persistOps = 0;
  let persistBytes = 0;
  const persistRun = await measure('persist.flush', 1, () => {
    persistDiffs.markDirty(persistKeys);
    const t0 = performance.now();
    const r = flushSyncPart(persistDiffs, 'bench', persistGenKey, persistState, null, null);
    const ms = performance.now() - t0;
    pc++;
    persistOps = r.ops.length;
    persistBytes = r.bytes;
    sink += r.taken.length;
    return { overriddenDuration: ms };
  }, PERSIST_RUN, () => { pc = 0; });
  if (runs('persist.flush')) {
    expect(pc, 'persist.flush: one probe, one warm-up and 256 timed calls').toBe(1 + PERSIST_RUN.warmupIterations + PERSIST_RUN.iterations);
    expect(persistOps, 'persist.flush: 64 column puts and the state').toBe(65);
    expect(persistDiffs.takeDirty().length, 'persist.flush: the dirty set taken').toBe(0);
  }

  // SP5c §10.3 (D31's prototype): paste.max and paste.maxLit — one maximum paste (32,768 changes) through the sim's own
  // `applyEdits` on relight.edit's region (`worldStore`, shared), each row on a DiffStore of its own, at read depth 0
  // (outside any read section, so each sub-batch's retired slots are reclaimed before the next). The row's block
  // (`pasteBlocks.ts`, L12c's blocks) is pasted into air with its min corner at inner column (rx0 + 7, rz0 + 7)'s corner
  // and its y the highest worldSurface over its footprint + 1 (every cell air before), one `set` per changed cell
  // (`expect` air), in §2.3's order: y ascending, then z, then x. Only the paste is timed (`overriddenDuration`: its
  // `editMs`); its undo (a `revert` per cell, `expect` the pasted value, in reverse order as the block history posts it)
  // runs untimed in the same call and every cell is checked after each, so the region ends as it began and every call
  // pastes into the same air. Before each row's run, the same cells are pasted once in y-descending order (with its
  // undo), timed and printed: §2.3 keeps y descending only if it is faster and its limboMax ≤ 4,096 on both rows (R5).
  const PASTE_CHANGES = 32_768;
  const pasteX0 = 16 * (rx0 + 7);
  const pasteZ0 = 16 * (rz0 + 7);
  interface PasteRow {
    readonly name: BenchRow;
    readonly y0: number;
    readonly diffs: DiffStore;
    /** §2.3's order (y ascending) and the y-descending one, each with its undo. */
    readonly asc: readonly Edit[];
    readonly ascUndo: readonly Edit[];
    readonly desc: readonly Edit[];
    readonly descUndo: readonly Edit[];
  }
  const undoOf = (edits: readonly Edit[]): Edit[] => edits.map((e): Edit => ({ x: e.x, y: e.y, z: e.z, op: 'revert', value: 0, expect: e.value })).reverse();
  const pasteRow = (name: BenchRow, b: PasteBlock): PasteRow => {
    let top = -64;
    for (let z = pasteZ0; z < pasteZ0 + b.d; z++) for (let x = pasteX0; x < pasteX0 + b.w; x++) top = Math.max(top, surfaceY(x, z));
    const y0 = top + 1;
    expect(y0 + b.h - 1, `${name}: the block fits under y 320`).toBeLessThanOrEqual(319);
    const asc: Edit[] = [];
    const desc: Edit[] = [];
    for (const descending of [false, true]) {
      for (let k = 0; k < b.h; k++) {
        const y = descending ? b.h - 1 - k : k;
        for (let z = 0; z < b.d; z++) {
          for (let x = 0; x < b.w; x++) {
            const v = b.values[(y * b.d + z) * b.w + x]!;
            if (v === val(AIR)) continue;
            const at = valueAt(worldStore, pasteX0 + x, y0 + y, pasteZ0 + z);
            if (at !== val(AIR)) throw new Error(`${name}: (${pasteX0 + x}, ${y0 + y}, ${pasteZ0 + z}) is not air before the paste`);
            (descending ? desc : asc).push(setEdit(pasteX0 + x, y0 + y, pasteZ0 + z, v, at));
          }
        }
      }
    }
    expect(asc.length, `${name}: the paste changes ${PASTE_CHANGES} cells`).toBe(PASTE_CHANGES);
    expect(desc.length, `${name}: both orders change the same cells`).toBe(PASTE_CHANGES);
    return { name, y0, diffs: createDiffStore(), asc, ascUndo: undoOf(asc), desc, descUndo: undoOf(desc) };
  };
  /** One paste and its undo; every cell checked after each. Returns the paste's result. */
  const pasteOnce = (row: PasteRow, edits: readonly Edit[], undo: readonly Edit[]): EditResult => {
    const r = applyEdits(worldStore, row.diffs, editScratch, edits, perfNow);
    if (r.refused !== null) throw new Error(`${row.name}: the paste was refused '${r.refused}'`);
    let wrong = 0;
    for (const e of edits) if (valueAt(worldStore, e.x, e.y, e.z) !== e.value) wrong++;
    if (wrong !== 0 || row.diffs.size !== edits.length) throw new Error(`${row.name}: after the paste ${wrong} cells differ, ${row.diffs.size} entries`);
    const u = applyEdits(worldStore, row.diffs, editScratch, undo, perfNow);
    if (u.refused !== null) throw new Error(`${row.name}: the undo was refused '${u.refused}'`);
    for (const e of edits) if (valueAt(worldStore, e.x, e.y, e.z) !== e.expect) wrong++;
    if (wrong !== 0 || row.diffs.size !== 0) throw new Error(`${row.name}: after the undo ${wrong} cells differ, ${row.diffs.size} entries`);
    return r;
  };
  const poolMiB = (): string => `${(worldStore.blockPool.buffer.byteLength / 1048576).toFixed(0)}/${(worldStore.bytePool.buffer.byteLength / 1048576).toFixed(0)} MiB`;
  interface PasteStats { calls: number; last: EditResult | null; limboMost: number; readonly pools: string[]; desc: EditResult | null }
  const pasteRun = async (row: PasteRow, run: typeof PASTE_RUN | typeof PASTE_LIT_RUN): Promise<{ readonly run: Awaited<ReturnType<typeof measure>>; readonly stats: PasteStats }> => {
    const stats: PasteStats = { calls: 0, last: null, limboMost: 0, pools: [poolMiB()], desc: null };
    stats.desc = pasteOnce(row, row.desc, row.descUndo);
    stats.pools.push(poolMiB());
    const result = await measure(row.name, 1, () => {
      stats.calls++;
      const r = pasteOnce(row, row.asc, row.ascUndo);
      stats.last = r;
      stats.limboMost = Math.max(stats.limboMost, r.limboMax);
      return { overriddenDuration: r.editMs };
    }, run, () => { stats.calls = 0; stats.limboMost = 0; });
    stats.pools.push(poolMiB());
    return { run: result, stats };
  };
  // Read after the rows (a full run); each set when its row runs (SP7d §6.1).
  let maxRow!: PasteRow;
  let pasteMax!: Awaited<ReturnType<typeof pasteRun>>;
  if (runs('paste.max')) {
    maxRow = pasteRow('paste.max', pasteMaxBlock(PASTE_CHANGES));
    pasteMax = await pasteRun(maxRow, PASTE_RUN);
    expect(pasteMax.stats.calls, 'paste.max: one probe, one warm-up and 16 timed calls').toBe(1 + PASTE_RUN.warmupIterations + PASTE_RUN.iterations);
  }
  let litRow!: PasteRow;
  let pasteLit!: Awaited<ReturnType<typeof pasteRun>>;
  if (runs('paste.maxLit')) {
    litRow = pasteRow('paste.maxLit', pasteLitBlock(PASTE_CHANGES));
    pasteLit = await pasteRun(litRow, PASTE_LIT_RUN);
    expect(pasteLit.stats.calls, 'paste.maxLit: one probe, one warm-up and 8 timed calls').toBe(1 + PASTE_LIT_RUN.warmupIterations + PASTE_LIT_RUN.iterations);
  }
  expect(worldStore.limboCount(worldStore.thread), 'the paste rows leave the limbo empty').toBe(0);

  // SP7c §12.3: sim.classify, sim.tick and persist.flush.flood on the worst flood (`simRows`, above), right after the pastes;
  // their figures when the three ran (null under a partial filter, SP7d §6.1).
  const sim = runs('sim.classify', 'sim.tick', 'persist.flush.flood') ? await simRows() : null;
  if (sim !== null) reportSim(sim);

  // SP6a §10.5: terrain.caves.warm — the streaming case. fillColumnT (as terrain.real runs it) on a GenContext and a store
  // of their own over the WARM_SPIRAL × WARM_SPIRAL square spiral of neighbours (`spiralCells`) from terrain.real's first
  // candidate, so the context's carver path cache (`carverCacheOf`, an LRU of CARVER_CACHE_PATHS) warms as a streamed
  // world's does: a column's window shares most of its paths with its neighbours'. terrain.real's columns are far apart,
  // so each of them computes its paths cold. TERRAIN_WARM_RUN: the probe and the warm-up fill the first two columns, the
  // 254 timed calls the rest, each column once (freed after). A re-run (its calibrations disagreed) takes a fresh context.
  const warmCells = spiralCells(WARM_SPIRAL).map(([dx, dz]) => [rx0 + dx, rz0 + dz] as const);
  const warmStore = createStore({ shared: true, maxBlockBytes: 32 << 20, maxByteBytes: 16 << 20 });
  let warmGen = createGenContext(seedFromInput('42'), DEFAULTS);
  let wc = 0;
  const warmRun = await measure('terrain.caves.warm', 1, () => {
    const [x, z] = warmCells[wc++]!;
    sink += fillColumnT(warmStore, warmGen, x, z, never) ? 1 : 0;
    warmStore.freeColumn(x, z);
  }, TERRAIN_WARM_RUN, () => { warmGen = createGenContext(seedFromInput('42'), DEFAULTS); wc = 0; });
  if (runs('terrain.caves.warm')) expect(wc, 'terrain.caves.warm: one probe, one warm-up and 254 timed calls, each spiral column filled once').toBe(WARM_SPIRAL * WARM_SPIRAL);
  expect(warmStore.blockPool.slotCount() - warmStore.blockPool.freeCount(), 'terrain.caves.warm leaks no slot').toBe(0);
  const warmCache = carverCacheOf(warmGen);

  // SP6a §10.5: carver.paths — one source's path per kind (worm, ravine, underground worm), cold: `carverPath` itself, no
  // cache, on the default carver leaves at seed 42. The sources are the first CARVER_PATH_SOURCES of terrain.real's
  // candidate sequence (as chunk coordinates) whose roll succeeds for the kind; each call takes the next of each kind.
  const carverP = carverParamsOf(DEFAULTS);
  const kinds: readonly CarverKind[] = ['worm', 'ravine', 'undergroundWorm'];
  const pathSources = (runs('carver.paths') ? kinds : []).map((kind) => {
    const out: (readonly [number, number])[] = [];
    let tried = 0;
    for (let t = 1; out.length < CARVER_PATH_SOURCES; t++) {
      tried++;
      const sx = (t * 7919) % 60000 - 30000;
      const sz = (t * 104729) % 60000 - 30000;
      if (CARVER_PATH(gen.seed, kind, sx, sz, carverP) !== null) out.push([sx, sz]);
    }
    return { kind, out, tried };
  });
  let kc = 0;
  const pathsRun = await measure('carver.paths', 1, () => {
    const i = kc++ % CARVER_PATH_SOURCES;
    for (let k = 0; k < 3; k++) {
      const [sx, sz] = pathSources[k]!.out[i]!;
      sink += CARVER_PATH(gen.seed, kinds[k]!, sx, sz, carverP)!.count;
    }
  });
  // Each kind's own cost, outside the row's timing: every source of the kind 8 times over, its mean per path (a full
  // run's figure, SP7d §6.1).
  const perKind = (only === null ? pathSources : []).map(({ kind, out, tried }) => {
    let ells = 0;
    const t0 = performance.now();
    for (let r = 0; r < 8; r++) for (const [sx, sz] of out) ells += CARVER_PATH(gen.seed, kind, sx, sz, carverP)!.count;
    const us = ((performance.now() - t0) * 1000) / (8 * out.length);
    return `${kind} ${us.toFixed(2)} µs, ${(ells / (8 * out.length)).toFixed(1)} ellipsoids (${out.length} of ${tried} sources roll)`;
  });

  // SP6a §10.5: mesh.xray — the X-ray pass alone (`meshXray`, pass 3) on mesh.section's sample (its run: cyclic, each
  // section timed once; SP7a's settle windows included); the padded copy and the builder's reset run in the call but only
  // the pass is timed (`overriddenDuration`). The paste and relight rows left the region as it began, so the sections are
  // mesh.section's.
  let xc = 0;
  let xrayQuads = 0;
  const xrayRun = await measure('mesh.xray', 1, () => {
    const { nb, sy } = meshSections[xc++ % meshSections.length]!;
    copyPaddedSection(nb, sy, meshScratch.padded);
    meshScratch.builder.reset();
    const t0 = performance.now();
    MESH_XRAY(meshScratch.padded, meshScratch.builder);
    const ms = performance.now() - t0;
    xrayQuads += meshScratch.builder.view(3).indices / 6;
    return { overriddenDuration: ms };
  }, meshSampleRun, () => { xc = 0; xrayQuads = 0; });
  if (runs('mesh.xray')) {
    expect(xc, 'mesh.xray: one probe, one warm-up and one timed call per section of mesh.section\'s sample').toBe(1 + MESH_RUN.warmupIterations + meshSections.length);
    expect(xrayQuads, 'mesh.xray meshes quads').toBeGreaterThan(0);
  }

  // SP6a §7.4, §10.5 (D13): slice.caves128 — the horizontal 128² `caves` slice, 256 blocks across (a step of 2 blocks:
  // 8 rows share each chunk row's columns), at y 30 centred on (0, 0), measured last as the slice rows are (9 timed runs
  // after one warm-up, a fresh GenContext per slice: its ColumnSamples, corners and carver paths cold), split as the
  // pool of one worker splits it. Gated p50 ≤ SLICE_CAVES_P50_MAX_MS; a miss makes the slice redraw on release (D13).
  const cSpec: FieldSliceSpec = { plane: 'horizontal', cx: 0, cz: 0, extent: 256, y: 30, n: 128, field: 'caves', path: '' };
  const cRanges = poolOfOne(DEFAULTS, cSpec);
  const cRun = await measure('slice.caves128', 1, () => { sink += slice(DEFAULTS, cSpec, cRanges); }, 9);
  // SP6b §9.2 (D10): slice.biome3d128 — the same plane in the `biome3d` field (the cave tags, then T's cave-biome step:
  // each chunk column's picker pass at its first tagged sample and a pick per tagged sample), measured as slice.caves128
  // right after it. Gated p50 ≤ SLICE_BIOME3D_P50_MAX_MS.
  const bSpec: FieldSliceSpec = { ...cSpec, field: 'biome3d' };
  const bRanges = poolOfOne(DEFAULTS, bSpec);
  const bRun = await measure('slice.biome3d128', 1, () => { sink += slice(DEFAULTS, bSpec, bRanges); }, 9);

  /**
   * SP7d §6.1: a filtered run's end, right after its last row: each measured row's ratio, then the sentinel's band
   * (`sentinelLine`, P1's own rule); no figure, no gate, no record.
   */
  const finishFiltered = (): void => {
    expect(Object.keys(ns), 'a filtered run measures its rows').toEqual(BENCH_ROWS.filter((r) => only?.has(r)));
    const kernels = benchKernels(ns, beside);
    for (const [name, k] of Object.entries(kernels)) {
      console.log(`${name} ratio ${k.ratio.toFixed(3)} (${k.nsPerEval} ns per evaluation; ${bracket[name]!.runs} run(s))`);
    }
    const baseline = existsSync(BASELINE_PATH) ? (JSON.parse(readFileSync(BASELINE_PATH, 'utf8')) as Baselines) : null;
    console.log(sentinelLine(baseline, kernels));
    expect(Number.isFinite(sink)).toBe(true);
  };
  // A filtered run ends here or below: a skipped row's result is `undefined as never` (`measure`), so no row result may
  // be read above these two returns, only after them (a full run).
  if (!runs('cull.walk.rd12', 'cull.walk.rd16')) {
    finishFiltered();
    return;
  }

  // SP6b §12.5 (D25's culling checkpoint): cull.walk.rd12 and cull.walk.rd16 — one full walk of cave culling (§8.2:
  // `startWalk`, then `stepWalk` with no pop budget until the queue empties) from a cave pose, over the discs'
  // `connectivity15` as the mesh job computes it (`genRegion` up to 'MESH' on four threads: T, D, L, then each
  // column's mesh payload, the staging's connectivity). One window of 36 × 36 chunks centred on the biome region's centre
  // (seed '42', default profile; RD 16's disc is 33 columns wide, 35 with the meshing ring) is generated once, before
  // the rows and outside their timing, and measured last so its heat reaches no gated row. cull.walk.rd12's walk holds
  // the biome region's 32 × 32 columns (`BIOME_SCAN_REGION`, inside the window; a column is the same whichever region
  // generates it, DT1), whose middle holds RD 12's 25-column disc; cull.walk.rd16's holds the whole window. The pose is
  // the first tagged cave voxel (air, no fluid, at least 16 below the pre-cave top) of a spiral over the columns from
  // the biome region's centre column, each column's positions in order, each from 16 below its top downwards. Each call
  // starts a new walk (a new id, so nothing is cleared) on the same connectivity, so a re-run needs no reset; every disc
  // column is revealed. 256 timed walks after tinybench's warm-up.
  const CULL_WINDOW = 36;
  const [brx, brz] = BIOME_SCAN_REGION;
  const cullCx = brx + 16, cullCz = brz + 16;
  const cullWin = await genRegion({
    seed: '42', params: resolveProfile('default'), cx0: cullCx - CULL_WINDOW / 2, cz0: cullCz - CULL_WINDOW / 2, w: CULL_WINDOW, h: CULL_WINDOW,
    upTo: 'MESH', order: 'spiral', threads: 4, workerDir: 'regionWorker-bench',
  });
  const cv = cullWin.view;
  let cullPose: readonly [number, number, number] | null = null;
  for (const [dx, dz] of spiralCells(8)) {
    for (let p = 0; p < 256 && cullPose === null; p++) {
      const x = 16 * (cullCx + dx) + (p & 15), z = 16 * (cullCz + dz) + (p >> 4);
      for (let y = cv.preCaveTop(x, z) - 16; y >= -63; y--) {
        if (caveKindOf(cv.tag(x, y, z)) !== 0 && cv.block(x, y, z) === AIR && cv.fluid(x, y, z) === NO_FLUID) {
          cullPose = [x, y, z];
          break;
        }
      }
    }
    if (cullPose !== null) break;
  }
  if (cullPose === null) throw new Error('cull.walk: no cave pose near the biome region\'s centre');
  const s0x = Math.floor(cullPose[0] / 16), s0y = Math.floor((cullPose[1] + 64) / 16), s0z = Math.floor(cullPose[2] / 16);
  const cullRow = async (name: BenchRow, rd: number, cx0: number, cz0: number, size: number) => {
    const walk = newCaveWalk();
    for (let k = 0; k < size; k++) {
      for (let i = 0; i < size; i++) {
        const m = cv.mesh(cx0 + i, cz0 + k);
        if (m === null) throw new Error(`${name}: column (${cx0 + i}, ${cz0 + k}) has no mesh payload`);
        setColumnConn(walk, (cx0 + i) * 65536 + (cz0 + k), cx0 + i, cz0 + k, m.connectivity);
      }
    }
    const r2 = (rd + 0.5) * (rd + 0.5);
    let disc = 0;
    for (let dz = -rd; dz <= rd; dz++) {
      for (let dx = -rd; dx <= rd; dx++) {
        if (dx * dx + dz * dz > r2) continue;
        disc++;
        const cx = s0x + dx, cz = s0z + dz;
        if (cx < cx0 || cx >= cx0 + size || cz < cz0 || cz >= cz0 + size) throw new Error(`${name}: disc column (${cx}, ${cz}) outside the walk's columns`);
      }
    }
    const inRange = (cx: number, cz: number): boolean => (cx - s0x) * (cx - s0x) + (cz - s0z) * (cz - s0z) <= r2;
    const revealed = (): boolean => true;
    const run = await measure(name, 1, () => {
      START_WALK(walk, s0x, s0y, s0z, inRange);
      if (!STEP_WALK(walk, Number.POSITIVE_INFINITY, inRange, revealed)) throw new Error(`${name}: the walk did not complete`);
    }, 256);
    let stamped = 0;
    for (let c = 0; c < walk.stamp.length; c++) if (walk.stamp[c] === walk.walkId) stamped++;
    return { run, disc, stamped };
  };
  const cull12 = await cullRow('cull.walk.rd12', 12, brx, brz, 32);
  const cull16 = await cullRow('cull.walk.rd16', 16, cv.cx0, cv.cz0, CULL_WINDOW);
  // The filtered run's last return (see the one above): row results are read only after it.
  if (only !== null) {
    finishFiltered();
    return;
  }
  if (sim === null) throw new Error('a full run measures the sim rows');

  // SP6a D25's prototype (Task 14; spec §1.6, §1.4, §3.3): figures printed beside the rows, measured after every row and
  // outside their timing. On terrain.real's first D25_COLUMNS candidate columns, each on a GenContext and a store of
  // their own (so no cache is warm from the rows): the column's T time (fillColumnT, as the row runs it) and the cave
  // channel's dense sections in its proto set (a section with no carved voxel is uniform and holds no slot); then the
  // density phase again as T runs it (`fillDensityColumn`): the corners it evaluated (`cornerReady`) and the voxels
  // (`voxelFn`, the mask); then the voxel phase timed with the column's corners ready (`voxelFn` at every evaluated
  // voxel, then `tagColumn`, which reads the family slots), against the column's T time; and at every voxel the tag
  // gives a noise family's kind, that family's slot value (its tap reader at `atVoxel`), whose median the G_f rule reads
  // (§1.4: G_f is about the family's typical air depth). Then 64 amplified mountain columns (`offset` ≥ 150 at the
  // centre block, liveness' CAP_OFFSET; terrain.real's candidate sequence on the amplified profile), each timed once
  // after 4 warm-up columns, for their p99.
  // SP6a §10.5, the kill criterion's voxel phase: on the same columns, with the column's corners and min skips as T left
  // them, `voxelFn` at every evaluated voxel, then `inlinedVoxel` (test/bench/inlined.ts) at the same voxels from the
  // inlined corner values of the same corners (computed outside the timing), the two loops in alternate order per column;
  // their sums must agree, and the first VOXEL_PAIR_WARM columns warm both up and are not counted.
  const D25_COLUMNS = 256;
  const VOXEL_PAIR_WARM = 16;
  const AMPLIFIED_COLUMNS = 64;
  const MOUNTAIN_OFFSET = 150;
  const q = (sorted: ArrayLike<number>, p: number): number => sorted[Math.max(0, Math.ceil(p * sorted.length) - 1)]!;
  const sortedOf = (a: readonly number[]): Float64Array => Float64Array.from(a).sort();
  const candidate = (t: number): readonly [number, number] => [(t * 7919) % 60000 - 30000, (t * 104729) % 60000 - 30000];
  const pGen = createGenContext(seedFromInput('42'), DEFAULTS);
  const pStore = createStore({ shared: true, maxBlockBytes: 32 << 20, maxByteBytes: 16 << 20 });
  const pBounds = surfaceContextOf(pGen).density.bounds;
  const pSample = newColumnSample();
  const pSolid = new Uint8Array(98304);
  const pMask = new Uint8Array(98304);
  const pCells = new Uint8Array(768);
  const pTag = new Uint8Array(98304);
  const pInlinedN = inlinedNoisesOf(pGen);
  const pInlinedOut = new Float64Array(INLINED_SLOTS.length * 1225);
  const pair = { compiledMs: 0, inlinedMs: 0, voxels: 0 };
  const families = [
    ['entrances', CAVE_KIND.entrance], ['cheese', CAVE_KIND.cheese], ['spaghetti3d', CAVE_KIND.spaghetti3d],
    ['spaghetti2d', CAVE_KIND.spaghetti2d], ['noodles', CAVE_KIND.noodle],
  ] as const;
  const tagged = new Map<number, number[]>(families.map(([, k]) => [k, []]));
  const d25 = { tMs: [] as number[], voxelMs: [] as number[], corners: [] as number[], voxels: [] as number[], denseCave: [] as number[] };
  for (let t = 1; t <= D25_COLUMNS; t++) {
    const [pcx, pcz] = candidate(t);
    const t0 = performance.now();
    if (!fillColumnT(pStore, pGen, pcx, pcz, never)) throw new Error('D25: a column stopped');
    d25.tMs.push(performance.now() - t0);
    const view = pStore.proto(pcx, pcz)!;
    let dense = 0;
    for (let ssy = 0; ssy < 24; ssy++) if (typeof view.sectionCave(ssy) !== 'number') dense++;
    d25.denseCave.push(dense);
    pStore.freeColumn(pcx, pcz);
    const c = pBounds.compiled;
    fillDensityColumn(pBounds, buildColumnSample(pGen, pcx, pcz, pSample), pSolid, null, pMask, never, pCells);
    let corners = 0;
    for (let i = 0; i < 1225; i++) corners += c.cornerReady[i]!;
    d25.corners.push(corners);
    let voxels = 0;
    const v0 = performance.now();
    for (let i = 256; i < 98304; i++) {
      if (pMask[i] === 0) continue;
      voxels++;
      sink += c.voxelFn(i & 15, (i >> 8) - 64, (i >> 4) & 15);
    }
    const readers = caveReadersOf(c);
    tagColumn(c, readers, DEFAULTS.caves.pillars.threshold, pSolid, pCells, pTag, pBounds);
    d25.voxelMs.push(performance.now() - v0);
    d25.voxels.push(voxels);
    inlinedColumn(pSample, inlinedP, pInlinedN);
    for (let q = 0; q < 1225; q++) if (c.cornerReady[q] === 1) inlinedCorner(pSample, inlinedP, pInlinedN, q % 5, Math.floor(q / 25), Math.floor(q / 5) % 5, pInlinedOut);
    let sumC = 0, sumI = 0, msC = 0, msI = 0;
    for (let r = 0; r < 2; r++) {
      const tp = performance.now();
      if ((r ^ (t & 1)) === 0) {
        for (let i = 256; i < 98304; i++) if (pMask[i] !== 0) sumC += c.voxelFn(i & 15, (i >> 8) - 64, (i >> 4) & 15);
        msC = performance.now() - tp;
      } else {
        for (let i = 256; i < 98304; i++) {
          if (pMask[i] === 0) continue;
          const lx = i & 15, lz = (i >> 4) & 15, y = (i >> 8) - 64;
          const cell = (((y + 64) >> 3) * 4 + (lz >> 2)) * 4 + (lx >> 2);
          sumI += inlinedVoxel(pInlinedOut, pSample, inlinedP, pInlinedN, lx, y, lz, c.minSkips, c.minSkipReady[cell] === 1 ? cell * c.minSlotCount : -1);
        }
        msI = performance.now() - tp;
      }
    }
    if (sumI !== sumC && !(Number.isNaN(sumI) && Number.isNaN(sumC))) throw new Error(`the kill criterion's voxel pair: inlinedVoxel's sum ${sumI} ≠ voxelFn's ${sumC} at (${pcx}, ${pcz})`);
    sink += sumC;
    if (t > VOXEL_PAIR_WARM) {
      pair.compiledMs += msC;
      pair.inlinedMs += msI;
      pair.voxels += voxels;
    }
    const readerOf: Readonly<Record<number, (() => number) | null>> = {
      [CAVE_KIND.entrance]: readers.entrances, [CAVE_KIND.cheese]: readers.cheese, [CAVE_KIND.spaghetti3d]: readers.spaghetti3d,
      [CAVE_KIND.spaghetti2d]: readers.spaghetti2d, [CAVE_KIND.noodle]: readers.noodle,
    };
    for (let i = 256; i < 98304; i++) {
      const values = tagged.get(pTag[i]!);
      const read = readerOf[pTag[i]!];
      if (values === undefined || read === undefined || read === null) continue;
      c.atVoxel(i & 15, (i >> 8) - 64, (i >> 4) & 15);
      values.push(read());
    }
  }
  expect(pStore.blockPool.slotCount() - pStore.blockPool.freeCount(), 'D25: the prototype\'s store leaks no slot').toBe(0);
  const ampParams = resolveProfile('amplified');
  const ampGen = createGenContext(seedFromInput('42'), ampParams);
  const ampProbe = createGenContext(seedFromInput('42'), ampParams);
  const ampCols: (readonly [number, number])[] = [];
  const ampWarm: (readonly [number, number])[] = [];
  let ampTried = 0;
  for (let t = 1; ampCols.length < AMPLIFIED_COLUMNS; t++) {
    ampTried++;
    const [acx, acz] = candidate(t);
    if (columnPoint(ampProbe, 16 * acx + 8, 16 * acz + 8).offset >= MOUNTAIN_OFFSET) ampCols.push([acx, acz]);
    else if (ampWarm.length < 4) ampWarm.push([acx, acz]);
  }
  const ampMs: number[] = [];
  for (const [acx, acz] of [...ampWarm, ...ampCols]) {
    const t0 = performance.now();
    if (!fillColumnT(pStore, ampGen, acx, acz, never)) throw new Error('D25: an amplified column stopped');
    ampMs.push(performance.now() - t0);
    pStore.freeColumn(acx, acz);
  }
  const ampSorted = sortedOf(ampMs.slice(ampWarm.length));
  // SP6b §12.5 (D25's "count evaluated voxels per class"): the surface pass on the same D25_COLUMNS columns, each rebuilt
  // as T builds it (`surfaceProbeColumn` on a SurfaceContext of its own) and passed as the stage passes it, its evaluated
  // voxels split by why the fast path evaluated them, from the scan's runs and the tree's fast-path bounds as `fillColumn`
  // applies them: within the sky-open run's floor bound ('sky floor'), within another run's floor bound, the water-gated
  // class's included in a run with water above its top (SP7a D25; 'cave floor', of it the runs whose floor cave biome is
  // lush, dripstone or abyss: 'biome'), within a run's ceiling bound ('ceiling',
  // likewise 'biome'), and the rest, a band whose result is not one state (a dither interval, a bandlands or strata
  // leaf, a `caveBiome{here}` the classification leaves unsure: 'band').
  const evSc = surfaceContextOf(createGenContext(seedFromInput('42'), DEFAULTS));
  const evInputs = cavePickerOf(evSc.ctx);
  const evScan = newSurfaceScan();
  const evStates = new Uint16Array(98304);
  const evFast = evSc.compiled.fastPath;
  const ev = { total: [] as number[], sky: [] as number[], floor: [] as number[], floorBiome: [] as number[], ceil: [] as number[], ceilBiome: [] as number[], band: [] as number[] };
  for (let t = 1; t <= D25_COLUMNS; t++) {
    const [ecx, ecz] = candidate(t);
    const pc = surfaceProbeColumn(evSc, ecx, ecz);
    const total = surfacePass(evSc, evSc.density.columns.get(ecx, ecz), pc.solid, pc.water, pc.biomes, evStates, evScan, pc.tags, { inputs: evInputs, pass: pc.pass });
    let sky = 0, floor = 0, floorBiome = 0, ceil = 0, ceilBiome = 0;
    if (evFast !== null) {
      const { runFirst, skyRun, runTop, runBottom, runWaterAbove, runFloorBiome, runCeilBiome } = evScan;
      for (let p = 0; p < 256; p++) {
        for (let r = runFirst[p]!; r < runFirst[p + 1]!; r++) {
          const fb = runFloorBiome[r]!, cb = runCeilBiome[r]!;
          const dryBound = evFast.floorBiomes >= 0 && (fb < 0 || ((evFast.floorBiomes >> fb) & 1) === 0) ? -1 : evFast.floorBound;
          // The water-gated class only in a run with water above its top, under its own skip (SP7a D25; compile.ts' bounds).
          const wetSkipped = evFast.waterFloorBiomes >= 0 && (fb < 0 || ((evFast.waterFloorBiomes >> fb) & 1) === 0);
          const bBound = Math.max(dryBound, runWaterAbove[r] === 1 && !wetSkipped ? evFast.waterFloorBound : -1);
          // The run-top-gated class where the run's top reaches its gate (SP6b §3.5's islands lever; compile.ts' bounds).
          const fBound = runTop[r]! >= evFast.topFloorMinY ? Math.max(bBound, evFast.topFloorBound) : bBound;
          const cBound = evFast.ceilBiomes >= 0 && (cb < 0 || ((evFast.ceilBiomes >> cb) & 1) === 0) ? -1 : evFast.ceilBound;
          const isSky = r === skyRun[p];
          const len = runTop[r]! - runBottom[r]! + 1;
          // fillColumn evaluates y > deep (the floor bound) and y < shallow (the ceiling bound), each voxel once.
          const deep = runTop[r]! - (isSky ? Math.max(evFast.skyFloorBound, fBound) : fBound) - 1;
          const shallow = runBottom[r]! + cBound + 1;
          const fromFloor = Math.max(0, Math.min(runTop[r]! - deep, len));
          const fromCeil = Math.max(0, Math.min(shallow - runBottom[r]!, len - fromFloor));
          if (isSky) sky += fromFloor;
          else {
            floor += fromFloor;
            if (fb > 0) floorBiome += fromFloor;
          }
          ceil += fromCeil;
          if (cb > 0) ceilBiome += fromCeil;
        }
      }
    }
    ev.total.push(total);
    ev.sky.push(sky);
    ev.floor.push(floor);
    ev.floorBiome.push(floorBiome);
    ev.ceil.push(ceil);
    ev.ceilBiome.push(ceilBiome);
    ev.band.push(total - sky - floor - ceil);
  }

  let solidVoxels = 0;
  for (let i = 256; i < 98304; i++) solidVoxels += sCol.solid[i]!;
  expect(evaluated, 'surface.column evaluates part of the column (the fast path takes the rest)').toBeGreaterThan(0);
  expect(evaluated).toBeLessThan(solidVoxels);
  expect(bytePool.slotCount() - bytePool.freeCount(), 'store rows leak no slot').toBe(0);
  expect(islandsStore.blockPool.slotCount() - islandsStore.blockPool.freeCount(), 'terrain.islands leaks no slot').toBe(0);
  expect(store.blockPool.slotCount() - store.blockPool.freeCount(), 'store rows leak no slot').toBe(0);

  expect(Object.keys(ns), 'the measured rows are BENCH_ROWS').toEqual([...BENCH_ROWS]);
  // Each row's ratio against the calibrations beside it (SP5a Task 43b); the table also prints them and the row's runs.
  const kernels = benchKernels(ns, beside);
  // tinybench keeps no samples by default; p99 bounds p95 from above, so gating p99 is the stricter check.
  const columnP95 = columnRun.latency.p99;
  const killRatio = Math.round(Math.max(ns['lattice3.slice']! / ns['perm512.slice']!, ns['lattice3.random']! / ns['perm512.random']!) * 1000) / 1000;
  console.table(Object.fromEntries(Object.entries(kernels).map(([name, k]) => {
    const b = bracket[name]!;
    return [name, { ...k, calibBefore: r3(b.before), calibAfter: r3(b.after), runs: b.runs }];
  })));
  console.log(`killRatio ${killRatio}`);
  console.log(`column.sample p50 ${columnRun.latency.p50.toFixed(3)} ms, p99 (≥ p95) ${columnP95.toFixed(3)} ms`);
  console.log(`terrain.real p50 ${terrainRun.latency.p50.toFixed(3)} ms, p99 ${terrainRun.latency.p99.toFixed(3)} ms (${terrainRun.latency.samplesCount} columns)`);
  {
    // SP7a §13.5 (D32): T's aquifer step alone, its cost against the tagged voxels it reads; the slowest columns for D31.
    const tg = sortedOf(aqCols.map((c) => c.tagged));
    const slow = Array.from(aqMs.keys()).sort((a, b) => aqMs[b]! - aqMs[a]!).slice(0, 5)
      .map((k) => `(${aqCols[k]!.cx}, ${aqCols[k]!.cz}) ${aqMs[k]!.toFixed(3)} ms, ${aqCols[k]!.tagged} tagged`);
    console.log(
      `aquifer.column p50 ${aquiferRun.latency.p50.toFixed(3)} ms, p99 ${aquiferRun.latency.p99.toFixed(3)} ms (${AQUIFER_COLUMNS} columns of terrain.real's sequence, ${ac} calls; `
      + `tagged voxels per column median ${q(tg, 0.5)}, p90 ${q(tg, 0.9)}, max ${q(tg, 1)}; slowest: ${slow.join('; ')})`,
    );
  }
  {
    const f3 = (v: number): string => v.toFixed(3);
    const cs = sortedOf(d25.corners), vs = sortedOf(d25.voxels), ts = sortedOf(d25.tMs), xs = sortedOf(d25.voxelMs), ds = sortedOf(d25.denseCave);
    const sum = (a: readonly number[]): number => a.reduce((x, y) => x + y, 0);
    console.log(`D25 corners per column (${D25_COLUMNS} columns of terrain.real's sequence): median ${q(cs, 0.5)}, p90 ${q(cs, 0.9)}, max ${q(cs, 1)}; voxels evaluated per column: median ${q(vs, 0.5)}, p90 ${q(vs, 0.9)}`);
    console.log(
      `D25 voxel phase (voxelFn at the evaluated voxels, corners ready, then the tag): median ${f3(q(xs, 0.5))} ms, p90 ${f3(q(xs, 0.9))} ms per column; `
      + `${((100 * sum(d25.voxelMs)) / sum(d25.tMs)).toFixed(1)} % of the same columns' T time (median ${f3(q(ts, 0.5))} ms, p99 ${f3(q(ts, 0.99))} ms)`,
    );
    console.log(`D25 amplified mountain columns (offset ≥ ${MOUNTAIN_OFFSET} at the centre; ${AMPLIFIED_COLUMNS} of ${ampTried} candidates): p50 ${f3(q(ampSorted, 0.5))} ms, p99 ${f3(q(ampSorted, 0.99))} ms`);
    console.log(
      `D25 cave channel: dense cave sections per column median ${q(ds, 0.5)}, mean ${(sum(d25.denseCave) / D25_COLUMNS).toFixed(2)}, p90 ${q(ds, 0.9)}, max ${q(ds, 1)}; `
      + `bytes per column median ${4096 * q(ds, 0.5)}, mean ${Math.round((4096 * sum(d25.denseCave)) / D25_COLUMNS)}`,
    );
    {
      // SP6b §12.5 (D25): the cave-biome step's cost per column and what it reads and writes.
      const tg = sortedOf(cbCols.map((c) => c.tagged)), dn = sortedOf(cbCols.map((c) => c.dense));
      console.log(
        `caveBiome.column p50 ${f3(caveBiomeRun.latency.p50)} ms, p99 ${f3(caveBiomeRun.latency.p99)} ms (fillCaveColumnPass at ${(16 + 2 * cbInputs.settings.edgeJitter) * (16 + 2 * cbInputs.settings.edgeJitter)} positions, then a pick at each tagged voxel: `
        + `median ${q(tg, 0.5)}, p90 ${q(tg, 0.9)}, max ${q(tg, 1)} per column over ${CAVE_BIOME_COLUMNS} columns of terrain.real's sequence; ${cbc} calls); `
        + `the cave channel's bytes per column on them: median ${4096 * q(dn, 0.5)}, mean ${Math.round((4096 * sum(cbCols.map((c) => c.dense))) / CAVE_BIOME_COLUMNS)}, max ${4096 * q(dn, 1)} `
        + `(dense cave sections × 4,096)`,
      );
      const st = (a: readonly number[]): string => {
        const s = sortedOf(a);
        return `median ${q(s, 0.5)}, mean ${(sum(a) / a.length).toFixed(0)}, p90 ${q(s, 0.9)}`;
      };
      console.log(
        `surface pass evaluated voxels per class (${D25_COLUMNS} columns of terrain.real's sequence, per column): total ${st(ev.total)}; sky floor ${st(ev.sky)}; `
        + `cave floor ${st(ev.floor)} (biome runs ${st(ev.floorBiome)}); ceiling ${st(ev.ceil)} (biome runs ${st(ev.ceilBiome)}); band ${st(ev.band)}; `
        + `fast path ${evFast === null ? 'none' : `skyFloorBound ${evFast.skyFloorBound}, floorBound ${evFast.floorBound}, topFloorBound ${evFast.topFloorBound} (runs from ${evFast.topFloorMinY}), waterFloorBound ${evFast.waterFloorBound}, ceilBound ${evFast.ceilBound}, floorBiomes ${evFast.floorBiomes}, waterFloorBiomes ${evFast.waterFloorBiomes}, ceilBiomes ${evFast.ceilBiomes}, here ${evFast.here}`}`,
      );
    }
    {
      // The kill criterion (SP6a §10.5, master :1640): the closures' overhead per column over terrain.real's p50.
      const cornerC = ns['density.corner']!, cornerI = ns['density.cornerInlined']!;
      const cornersMedian = q(cs, 0.5), voxelsMedian = q(vs, 0.5);
      const voxC = (1e6 * pair.compiledMs) / pair.voxels, voxI = (1e6 * pair.inlinedMs) / pair.voxels;
      const cornerMs = ((cornerC - cornerI) * cornersMedian) / 1e6, voxelMs = ((voxC - voxI) * voxelsMedian) / 1e6;
      const share = (cornerMs + voxelMs) / terrainRun.latency.p50;
      console.log(
        `kill criterion (SP6a §10.5): corners density.corner ${cornerC.toFixed(1)} ns, density.cornerInlined ${cornerI.toFixed(1)} ns per corner `
        + `(${(cornerC - cornerI).toFixed(1)} ns × median ${cornersMedian} corners per column = ${f3(cornerMs)} ms); voxel phase voxelFn ${voxC.toFixed(1)} ns, `
        + `inlinedVoxel ${voxI.toFixed(1)} ns per voxel (${pair.voxels} voxels of ${D25_COLUMNS - VOXEL_PAIR_WARM} columns; ${(voxC - voxI).toFixed(1)} ns × median ${voxelsMedian} `
        + `voxels per column = ${f3(voxelMs)} ms); overhead ${f3(cornerMs + voxelMs)} ms = ${(100 * share).toFixed(1)} % of terrain.real's p50 `
        + `${f3(terrainRun.latency.p50)} ms (${share > 0.25 ? 'above 25 %: the codegen amendment is the user\'s to approve' : 'within 25 %: no codegen'})`,
      );
    }
    console.log(`D25 each family's slot value at the median voxel it tags (${D25_COLUMNS} columns): ${families.map(([name, k]) => {
      const v = sortedOf(tagged.get(k)!);
      return `${name} ${v.length === 0 ? 'none' : `${f3(q(v, 0.5))} (${v.length} voxels; p10 ${f3(q(v, 0.1))}, p90 ${f3(q(v, 0.9))})`}`;
    }).join('; ')}`);
  }
  console.log(`surface.column p50 ${surfaceRun.latency.p50.toFixed(3)} ms, p99 ${surfaceRun.latency.p99.toFixed(3)} ms (column (0, 0): ${evaluated} of ${solidVoxels} solid voxels evaluated)`);
  const ms = (r: { latency: { p50: number; p99: number } }): string => `p50 ${r.latency.p50.toFixed(3)} ms, p99 ${r.latency.p99.toFixed(3)} ms`;
  console.log(`slice.vertical128 ${ms(vRun)} (${vRanges.length} parts at pool size 1: ${JSON.stringify(vRanges)})`);
  console.log(`slice.horizontal128 ${ms(hRun)} (${hRanges.length} parts at pool size 1: ${JSON.stringify(hRanges)})`);
  console.log(`slice.partWorst ${ms(wRun)} (${PART_WORST_LEAVES} leaves, one 32-sample column of ${wCost} work units)`);
  console.log(`terrain.islands ${ms(islandsRun)} (${islandCols.length} cluster columns accepted of ${islandTried} candidates: ${((100 * islandCols.length) / islandTried).toFixed(1)} %; ${ic} columns used)`);
  console.log(`session.commitMaxTree ${ms(commitRun)} (${commits} commits; trees of ${canonicalJSON(cappedDefs).length} and ${canonicalJSON(session.state.params.surface.rules).length} characters)`);
  console.log(`light.column ${ms(lightRun)} (mayEmit false (scan gate closed); ${litCols.length} interior columns of the 18 × 18 region at (${rx0}, ${rz0}); ${lc} calls)`);
  {
    const lv = sortedOf(lavaCounts);
    console.log(
      `light.column.lava ${ms(lightLavaRun)} (mayEmit false, the block BFS opened by lava; the first ${lavaCols.length} of the ${lavaHeld} columns of the ${lSize} × ${lSize} area at `
      + `(${lx0}, ${lz0}) whose light region holds lava; lava voxels per region p50 ${q(lv, 0.5)}, min ${q(lv, 0)}, max ${q(lv, 1)}; ${llc} calls; light.column p50 ${lightRun.latency.p50.toFixed(3)} ms)`,
    );
    const kv = sortedOf(lakeCounts);
    console.log(
      `light.column.lake ${ms(lightLakeRun)} (recorded, no absolute gate; ${lakeCols.length} columns with a lava lake, ${lkc} calls; lava voxels per region p50 ${q(kv, 0.5)}, `
      + `min ${q(kv, 0)}, max ${q(kv, 1)})`,
    );
  }
  {
    // SP7a §13.5 (D32): D with its settle, against master's 3 / 8 ms and 20k visits.
    const vs = sortedOf(Array.from(decVisits)), lit = sortedOf(Array.from(decVisits.subarray(0, litCols.length))), win = sortedOf(Array.from(decVisits.subarray(litCols.length)));
    const changedCols = decChanged.reduce((n, v) => n + (v > 0 ? 1 : 0), 0);
    console.log(
      `decorate.column ${ms(decorateRun)} (${decCols.length} columns: light.column's ${litCols.length} and the ${decCols.length - litCols.length} interior columns of settle window 0 `
      + `(${settle0.feature}) S(${settle0.a}, ${settle0.b}); ${dc2} calls; recorded against 3 / 8 ms); visits per column p50 ${q(vs, 0.5)}, p99 ${q(vs, 0.99)}, max ${q(vs, 1)} `
      + `(light region p50 ${q(lit, 0.5)}, p99 ${q(lit, 0.99)}; settle window p50 ${q(win, 0.5)}, p99 ${q(win, 0.99)}; target 20k); ${changedCols} columns with a settled section; `
      + `${decSprings.reduce((n, v) => n + (v > 0 ? 1 : 0), 0)} columns whose window holds a spring (two phases), ${decEntries.reduce((n, v) => n + (v > 0 ? 1 : 0), 0)} with reveal entries `
      + `(${decEntries.reduce((n, v) => n + v, 0)} in all)`,
    );
  }
  console.log(
    `reveal.table ${ms(revealTableRun)} (arrivalTable alone on settle window 0's spring column (${rkx}, ${rkz}): ${revealSprings.length} springs in its window, `
    + `${revealFlowKeys.length} spring-flow voxels, ${revealOut.count} entries, ${revealStates} states; ${rtc} calls)`,
  );
  console.log(
    `mesh.section ${ms(meshRun)} (${regionSections.length} of the ${nonTrivial.length} non-trivial sections of its 14 × 14 inner columns and the ${winSections.length} of settle windows 0-1's `
    + `6 × 6 interiors, ${winFlowing} with flowing fluid, ${winLava} with lava; ${mc} calls, ${quads} quads)`,
  );
  {
    const rv = sortedOf(meshRevealMs);
    console.log(
      `mesh.section.reveal p50 ${q(rv, 0.5).toFixed(3)} ms, p99 ${q(rv, 0.99).toFixed(3)} ms (revealDone 0 on mesh.section's ${meshSections.length} sections, each timed once after an untimed pass; `
      + `${keyedSections} keyed, ${revealListedQuads} listed quads; logged, not a row; mesh.section ${ms(meshRun)})`,
    );
  }
  console.log(
    `reveal.frame ${ms(revealFrameRun)} (one step over ${revealSpringCols.length} revealing spring columns of ${REVEAL_QUADS} listed quads each, one arrival step for all: `
    + `${revealStepWrites} of the ${revealSpringCols.length * REVEAL_QUADS} quads due written in the step (the walks' cap, lever 30b), a counting backend; ${rfc} calls)`,
  );
  console.log(`relight.edit ${ms(relightRun)} (torch at (${tx}, ${ty}, ${tz}), stone at (${sx}, ${sy}, ${sz}), shaft cap at (${hx}, ${hy}, ${hz}) over a room topped at y ${roomTop}; ${rc} calls)`);
  console.log(`persist.flush ${ms(persistRun)} (64 columns, ${persistDenseAt.length} dense, ${persistEntries} entries, ${persistBytes} bytes encoded; ${pc} calls)`);
  for (const [row, p] of [[maxRow, pasteMax], [litRow, pasteLit]] as const) {
    const last = p.stats.last!;
    const desc = p.stats.desc!;
    console.log(
      `${row.name} ${ms(p.run)}, max ${p.run.latency.max.toFixed(3)} ms (y ascending, ${PASTE_CHANGES} changes at (${pasteX0}, ${row.y0}, ${pasteZ0}); `
      + `last call limboMax ${last.limboMax}, subBatchMaxMs ${last.subBatchMaxMs.toFixed(3)} ms, relightMs ${last.relightMs.toFixed(3)} ms; most limbo over the calls ${p.stats.limboMost}; `
      + `${p.stats.calls} calls) y descending once: editMs ${desc.editMs.toFixed(3)} ms, limboMax ${desc.limboMax}, subBatchMaxMs ${desc.subBatchMaxMs.toFixed(3)} ms; `
      + `pools block/byte ${p.stats.pools.join(' → ')} (before, after y descending, after the row)`,
    );
  }
  // §2.3 (R5): y descending replaces y ascending only if its single timing is below 0.85 × y ascending's p50 on both rows
  // (outside a single run's ±15 %) and its limboMax ≤ 4,096 on both; D31's rule (§10.3) sets the cap.
  const descWins = [pasteMax, pasteLit].every((p) => p.stats.desc!.editMs < 0.85 * p.run.latency.p50 && p.stats.desc!.limboMax <= 4096);
  console.log(`§2.3's order: ${descWins ? 'y descending is faster and within the limbo bound on both rows' : 'y ascending stays'}`);
  console.log(
    `terrain.caves.warm ${ms(warmRun)} (the ${WARM_SPIRAL} × ${WARM_SPIRAL} spiral from (${rx0}, ${rz0}); ${wc} columns used; the carver path cache holds ${warmCache.size} of ${warmCache.capacity} paths after it; `
    + `terrain.real, cold paths: p50 ${terrainRun.latency.p50.toFixed(3)} ms)`,
  );
  console.log(`carver.paths ${ms(pathsRun)} (one worm, one ravine and one underground worm per call; each alone: ${perKind.join('; ')})`);
  console.log(`mesh.xray ${ms(xrayRun)} (meshXray alone on mesh.section's ${meshSections.length} sections; ${xc} calls, ${xrayQuads} pass-3 quads; mesh.section with pass 3: p50 ${meshRun.latency.p50.toFixed(3)} ms)`);
  console.log(`slice.caves128 ${ms(cRun)} (${cRanges.length} parts at pool size 1: ${JSON.stringify(cRanges)}; slice.vertical128 ${ms(vRun)})`);
  console.log(`slice.biome3d128 ${ms(bRun)} (${bRanges.length} parts at pool size 1: ${JSON.stringify(bRanges)}; slice.caves128 p50 ${cRun.latency.p50.toFixed(3)} ms)`);
  for (const [name, c] of [['cull.walk.rd12', cull12], ['cull.walk.rd16', cull16]] as const) {
    console.log(
      `${name} ${ms(c.run)} (one full walk from the cave pose (${cullPose.join(', ')}), section (${s0x}, ${s0y}, ${s0z}); ${c.disc} disc columns, `
      + `${24 * c.disc} sections, ${c.stamped} stamped; the window generated and meshed in ${(cullWin.timings.totalMs / 1000).toFixed(1)} s)`,
    );
  }
  // finder.nearest (SP6a spec §7.3, §10.5; Task 44): recorded, no gate, not in BENCH_ROWS. The Caves tab's search of each
  // kind with a button from L10's hover point at seed 42 (L13's start), cold (a fresh context per search, as a worker's
  // search from a new place), with the job's 2 s budget and nothing loaded; the worst kind's median of FINDER_RUNS, over
  // the searches that found their hit before the deadline.
  const FINDER_RUNS = 3;
  const finderAt = [20400, 222, -4800] as const;
  const finderMs: Array<[kind: number, ms: number]> = [];
  const finderMissed: string[] = [];
  for (let kind = CAVE_KIND.cheese; kind <= CAVE_KIND.undergroundWorm; kind++) {
    const runs: number[] = [];
    for (let run = 0; run < FINDER_RUNS; run++) {
      const fdc = createDensityContext(createGenContext(seedFromInput('42'), DEFAULTS));
      const t0 = performance.now();
      const r = nearestCave(fdc, kind, finderAt[0], finderAt[1], finderAt[2], {
        radius: 512, deadline: t0 + 2000, now: () => performance.now(), stop: () => false, loaded: () => null,
      });
      const took = performance.now() - t0;
      if (r.reason === 'found') runs.push(took);
      else finderMissed.push(`kind ${kind} ${r.reason}`);
    }
    if (runs.length > 0) finderMs.push([kind, sortedOf(runs)[Math.floor(runs.length / 2)]!]);
  }
  const finderWorst = finderMs.reduce((a, b) => (b[1] > a[1] ? b : a), [0, 0]);
  console.log(
    `finder.nearest worst kind ${finderWorst[0]}: median ${finderWorst[1].toFixed(1)} ms of ${FINDER_RUNS} cold searches from (${finderAt.join(', ')}) at seed 42 `
    + `(recorded, no gate; per kind: ${finderMs.map(([k, v]) => `${k} ${v.toFixed(1)}`).join(', ')}; past the budget: ${finderMissed.length === 0 ? 'none' : finderMissed.join(', ')})`,
  );
  const capLowered = pasteLit.run.latency.p50 > D31_LIT_P50_MAX_MS || pasteMax.run.latency.p99 > D31_MAX_P99_MAX_MS;
  console.log(
    `D31: paste.maxLit p50 ${pasteLit.run.latency.p50.toFixed(3)} ms (lowers above ${D31_LIT_P50_MAX_MS}), paste.max p99 ${pasteMax.run.latency.p99.toFixed(3)} ms `
    + `(lowers above ${D31_MAX_P99_MAX_MS}): ${capLowered ? 'the cap would become 16,384' : 'the cap stays 32,768'}`,
  );
  // Before the record: bench:record refuses to write when an absolute gate fails.
  expect(absoluteGateFailures({
    columnP50: columnRun.latency.p50, columnP95, terrainP50: terrainRun.latency.p50, terrainP99: terrainRun.latency.p99,
    aquiferP50: aquiferRun.latency.p50, aquiferP99: aquiferRun.latency.p99,
    sliceV128P50: vRun.latency.p50, slicePartP50: wRun.latency.p50, sessionCommitP50: commitRun.latency.p50,
    islandsP50: islandsRun.latency.p50, islandsP99: islandsRun.latency.p99,
    lightP50: lightRun.latency.p50, lightP99: lightRun.latency.p99, lightLavaP50: lightLavaRun.latency.p50, lightLavaP99: lightLavaRun.latency.p99,
    meshP50: meshRun.latency.p50, meshP99: meshRun.latency.p99, revealFrameP95: revealFrameRun.latency.p99,
    relightP95: relightRun.latency.p99, persistFlushP99: persistRun.latency.p99,
    pasteMaxP99: pasteMax.run.latency.p99, pasteLitP99: pasteLit.run.latency.p99, simTickP95: sim.tickRun.latency.p99,
    persistFlushFloodP99: sim.flushRun.latency.p99, sliceCaves128P50: cRun.latency.p50,
    sliceBiome3d128P50: bRun.latency.p50,
  }), 'absolute gates').toEqual([]);
  expect(Number.isFinite(sink)).toBe(true);
  if (process.env.BENCH_RECORD === '1') {
    // SP7d D21: both records carry the bench's provenance, taken once before either is written.
    const provenance = benchProvenance();
    const next: Baselines & { readonly provenance: CellProvenance } = {
      machine: cpus()[0]?.model ?? 'unknown', node: process.version, date: new Date().toISOString().slice(0, 10), kernels, killRatio, provenance,
    };
    writeFileSync(BASELINE_PATH, `${JSON.stringify(next, null, 2)}\n`);
    // SP7c §12.3 (D30): the committed sim.tick record F2.tickP95Ms reads, written with the baselines.
    writeSimTick(sim.record, provenance);
    return;
  }
  const baseline = existsSync(BASELINE_PATH) ? (JSON.parse(readFileSync(BASELINE_PATH, 'utf8')) as Baselines) : null;
  if (baseline === null) console.log('no test/baselines.json yet: P1 not gated (run npm run bench:record on the reference machine)');
  expect(gateFailures(baseline, kernels, killRatio, exempt)).toEqual([]);
  // SP7c §12.3: the sim.tick record under `SIM_TICK_OUT=1`, once every gate passed (rulings R37).
  if (process.env.SIM_TICK_OUT === '1') writeSimTick(sim.record, benchProvenance());
}, 600_000);

type Pos = readonly [x: number, y: number, z: number];

/** The dark room that `sim.lavaFront` digs, 12 × 4 × 12, and the most ticks that a lava case is read for. */
const ROOM_SIDE = 12;
const ROOM_HEIGHT = 4;
const LAVA_TICKS_MAX = 1_200;
/**
 * The place of `sim.lavaPool`, the review link `lavaSmall`'s (SP7e spec §20): the engine's region round a small lava pool,
 * the block of its bank that breaks, and the ticks read, past tick 1,200, from which on the pool's front is at its widest.
 */
const LAVA_POOL = { region: { seed: '42', profile: 'default', cx0: -94, cz0: 90, w: 17, h: 17 }, bank: [-1363, -14, 1583], ticks: 2_600 } as const;

/** The busy ticks (at least one update) of a lava case, pooled over its runs. */
interface LavaTicks {
  readonly ms: number[];
  readonly relightMs: number[];
  readonly groups: number[];
  /** The voxels that each tick committed. */
  readonly writes: number[];
  /** Whether each tick committed a write of lava: a voxel that held lava before it or holds it after. */
  readonly lava: boolean[];
  /** The held ticks' times: they search classes and evaluate nothing, so they are printed and in no row. */
  readonly held: number[];
}

/** A lava case's figures in `.out/lava.bench.json` (ms), `lava` over the ticks that commit a write of lava. */
const lavaRow = (t: LavaTicks) => {
  const of = (ms: readonly number[]) => ({ ticks: ms.length, p50: r3(lin(ms, 0.5)), p95: r3(lin(ms, 0.95)), p99: r3(lin(ms, 0.99)) });
  return {
    ...of(t.ms), max: r3(lin(t.ms, 1)), relightP95: r3(lin(t.relightMs, 0.95)), groupsMax: lin(t.groups, 1), writesMax: lin(t.writes, 1),
    lava: of(t.ms.filter((_, i) => t.lava[i])),
  };
};

/**
 * `run` with its writes watched: `edit` applies a batch, `tick` times one tick as the sim loop runs it
 * (`sim.tick(access.reserve())`) and says what it committed. Only noting a write down is inside the time.
 */
function lavaWatch(run: StoreSimRun) {
  const { sim, access } = run;
  const generated = generatedOf(run);
  /** Each voxel changed since the region was generated, by its last value. */
  const now = new Map<number, number>();
  /** The open step's writes: x, y, z, value. */
  let staged: number[] = [];
  const write = access.write;
  access.write = (x, y, z, value) => {
    staged.push(x, y, z, value);
    write(x, y, z, value);
  };
  const isLava = (v: number): boolean => fluidType(v & 0xFF) === FLUID_LAVA;
  return {
    edit(edits: readonly Edit[]): void {
      run.edit(edits);
      for (const e of edits) now.set(voxelKey(e.x, e.y, e.z), e.value);
    },
    tick() {
      const t0 = performance.now();
      const r = sim.tick(access.reserve());
      const ms = performance.now() - t0;
      const { relightMs, groups } = access.takeCommitted();
      if (r.storeFullDefers > 0) throw new Error('a lava case: the store is full');
      let lava = false;
      let lavaIn = false;
      let rock = 0;
      if (r.changed > 0) {
        run.view.store.enterRead();
        try {
          for (let i = 0; i < staged.length; i += 4) {
            const [x, y, z, value] = [staged[i]!, staged[i + 1]!, staged[i + 2]!, staged[i + 3]!];
            const key = voxelKey(x, y, z);
            const before = now.get(key) ?? generated(x, y, z);
            now.set(key, value);
            if (isLava(value)) lavaIn = true;
            if (isLava(value) || isLava(before)) lava = true;
            if ([OBSIDIAN, COBBLESTONE, STONE].includes(value >> 8)) rock++;
          }
        } finally {
          run.view.store.exitRead();
        }
        staged = [];
      }
      return { ms, r, relightMs, groups, lava, lavaIn, rock };
    },
  };
}

/** Ticks `watch` until nothing is pending, at most `max` ticks, its busy ticks into `into`; the lava steps that wrote lava, and the rock made. */
function readLava(run: StoreSimRun, watch: ReturnType<typeof lavaWatch>, into: LavaTicks, max = LAVA_TICKS_MAX): { lavaSteps: number; rock: number } {
  const steps = new Set<number>();
  let rock = 0;
  for (let i = 0; i < max && run.sim.pendingCount() > 0; i++) {
    const t = watch.tick();
    if (t.r.held) into.held.push(t.ms);
    // A commit in a tick without an update would be left out of the row.
    if (t.r.updates === 0 && t.r.changed > 0) throw new Error(`a lava case: tick ${run.sim.simTick} commits and evaluates nothing`);
    if (t.r.updates === 0) continue;
    into.ms.push(t.ms);
    into.relightMs.push(t.relightMs);
    into.groups.push(t.groups);
    into.writes.push(t.r.changed);
    into.lava.push(t.lava);
    rock += t.rock;
    if (t.lavaIn && isLavaTick(run.sim.simTick)) steps.add(Math.floor(run.sim.simTick / CLOCK_BASE_TICKS));
  }
  return { lavaSteps: steps.size, rock };
}

/** The break of block (x, y, z), a click. */
const breakEdit = (s: VoxelStore, [x, y, z]: Pos): Edit => ({ ...setEdit(x, y, z, AIR << 8, valueAt(s, x, y, z)), looseFluid: true });

/**
 * The place of `sim.lavaFront` for lava of class `cls` (small `CLASS_FINITE`, endless `CLASS_PERMANENT`): the first
 * standing lava voxel of `LAVA_WINDOW`, by cz, cx and the index in its column, with a block of rock beside it and a room
 * in solid rock right behind that block, the lava level with the room's top layer, so that it falls and then spreads.
 */
function darkRoom(run: StoreSimRun, cls: number): { readonly wall: Pos; readonly room: readonly Pos[] } {
  const { store } = run.view;
  const { cx0, cz0, cx1, cz1 } = LAVA_WINDOW;
  for (let cz = cz0; cz < cz1; cz++) for (let cx = cx0; cx < cx1; cx++) {
    for (const [x, y, z] of voxels([16 * cx, MIN_Y + ROOM_HEIGHT, 16 * cz, 16 * cx + 16, MIN_Y + HEIGHT, 16 * cz + 16])) {
      if (valueAt(store, x, y, z) !== val(AIR, LAVA_SOURCE) || run.perm.classOf(x, y, z) !== cls) continue;
      for (const [dx, dz] of [[-1, 0], [1, 0], [0, -1], [0, 1]] as const) {
        const from = (c: number, d: number): number => (d === 1 ? c + 2 : d === -1 ? c - 1 - ROOM_SIDE : c - ROOM_SIDE / 2);
        const [x0, y0, z0] = [from(x, dx), y + 1 - ROOM_HEIGHT, from(z, dz)];
        // The wall lies in the room's own shell, one voxel thick on every side.
        const rock = [...voxels([x0 - 1, y0 - 1, z0 - 1, x0 + ROOM_SIDE + 1, y0 + ROOM_HEIGHT + 1, z0 + ROOM_SIDE + 1])];
        if (!rock.every((p) => solidAt(store, ...p))) continue;
        return { wall: [x + dx, y, z + dz], room: [...voxels([x0, y0, z0, x0 + ROOM_SIDE, y0 + ROOM_HEIGHT, z0 + ROOM_SIDE])] };
      }
    }
  }
  throw new Error(`sim.lavaFront: no standing lava of class ${cls} in the window has solid rock for a room beside it`);
}

/**
 * The block that `sim.lavaContact` breaks: the first beside `naturalContact`'s voxel, or, since that one has fluid or air
 * on all six sides, beside the nearest lava of its group (lava that touches water, joined face to face) that has one.
 */
function blockBesideContact(run: StoreSimRun): Pos {
  const { store } = run.view;
  const value = generatedOf(run);
  const group: Pos[] = [naturalContact(run)];
  const seen = new Set(group.map((p) => voxelKey(...p)));
  store.enterRead();
  try {
    for (const [x, y, z] of group) {
      const sides: readonly Pos[] = [[x - 1, y, z], [x + 1, y, z], [x, y, z - 1], [x, y, z + 1], [x, y + 1, z], [x, y - 1, z]];
      const block = sides.find((p) => !isPassable(store.blockAt(...p)));
      if (block !== undefined) return block;
      for (const p of sides) {
        if (seen.has(voxelKey(...p)) || !touchesWater(value, ...p)) continue;
        seen.add(voxelKey(...p));
        group.push(p);
      }
    }
  } finally {
    store.exitRead();
  }
  throw new Error('sim.lavaContact: no block beside the contact\'s group');
}

/**
 * SP7e spec §9.6: what a tick with its relight costs while lava runs, on `DT1_LAVA_REGION`; recorded in
 * `test/metrics/.out/lava.bench.json` and gated by nothing. Only with `LAVA_BENCH=1`, so a full bench run does not grow.
 * - `front`: a dark room dug beside small lava and one beside endless lava (`darkRoom`), at rest; then both walls broken.
 * - `contact`: a block beside the generated lava that touches water broken (`blockBesideContact`), so that both react.
 * - `pool`: the bank of a small lava pool broken (`LAVA_POOL`), read while it drains.
 * Three fresh runs of each, their busy ticks pooled (ten for the contact where three give fewer than 50).
 */
test.skipIf(process.env.LAVA_BENCH !== '1')('sim.lavaFront, sim.lavaContact and sim.lavaPool: a tick with its relight (recorded, SP7e S §9.6)', async () => {
  const fresh = (): Promise<StoreSimRun> => storeSimRunOf({ ...DT1_LAVA_REGION, workerDir: 'lavaBenchWorker', disc: 4 });
  const ticksOf = (): LavaTicks => ({ ms: [], relightMs: [], groups: [], writes: [], lava: [], held: [] });
  const [front, contact, pool] = [ticksOf(), ticksOf(), ticksOf()];
  for (let k = 0; k < 3; k++) {
    const run = await fresh();
    const { store } = run.view;
    const watch = lavaWatch(run);
    const rooms = [darkRoom(run, CLASS_FINITE), darkRoom(run, CLASS_PERMANENT)];
    watch.edit(rooms.flatMap(({ room }) => room).map((p) => ({ ...setEdit(...p, AIR << 8, valueAt(store, ...p)), still: true, tool: true })));
    for (let i = 0; run.sim.pendingCount() > 0; i++) {
      if (i === LAVA_TICKS_MAX) throw new Error('sim.lavaFront: the rooms do not come to rest');
      watch.tick();
    }
    expect(rooms.every(({ room }) => room.every((p) => store.lightAt(...p) === 0)), 'sim.lavaFront: both rooms are dark').toBe(true);
    watch.edit(rooms.map(({ wall }) => breakEdit(store, wall)));
    expect(readLava(run, watch, front).lavaSteps, 'sim.lavaFront: the lava steps that write lava').toBeGreaterThanOrEqual(5);
  }
  expect(front.ms.length, 'sim.lavaFront: busy ticks').toBeGreaterThanOrEqual(50);
  let runs = 0;
  for (; runs < 3 || (runs < 10 && contact.ms.length < 50); runs++) {
    const run = await fresh();
    const { store } = run.view;
    const watch = lavaWatch(run);
    watch.edit([breakEdit(store, blockBesideContact(run))]);
    expect(readLava(run, watch, contact).rock, 'sim.lavaContact: the rock made').toBeGreaterThan(0);
  }
  for (let k = 0; k < 3; k++) {
    const run = await storeSimRunOf({ ...LAVA_POOL.region, workerDir: 'lavaBenchWorker', disc: 4 });
    const watch = lavaWatch(run);
    watch.edit([breakEdit(run.view.store, LAVA_POOL.bank)]);
    expect(readLava(run, watch, pool, LAVA_POOL.ticks).lavaSteps, 'sim.lavaPool: the lava steps that write lava').toBeGreaterThanOrEqual(50);
    expect(run.sim.pendingCount(), 'sim.lavaPool: it still drains').toBeGreaterThan(0);
  }
  const rows = { front: lavaRow(front), contact: lavaRow(contact), pool: lavaRow(pool) };
  for (const [name, t, row] of [['sim.lavaFront', front, rows.front], ['sim.lavaContact', contact, rows.contact], ['sim.lavaPool', pool, rows.pool]] as const) {
    console.log(`${name}: ${JSON.stringify(row)}; held ticks ${t.held.length}, max ${r3(Math.max(0, ...t.held))} ms`);
  }
  if (contact.ms.length < 50) console.log(`sim.lavaContact: only ${contact.ms.length} busy ticks in ${runs} runs`);
  mkdirSync(SIM_BENCH_OUT, { recursive: true });
  writeFileSync(`${SIM_BENCH_OUT}lava.bench.json`, `${JSON.stringify(rows, null, 2)}\n`);
}, 600_000);
