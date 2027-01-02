/**
 * The derived impact map (SP7d spec §4.1, D16-D17): one row per check that imports code (each unit and integration
 * file, each metric id, each golden-producing file, the Node bench), its closure the repo files its file reaches by
 * non-type imports (worker edges included) plus the declared data and bundle edges of every file in it; global
 * triggers; `test/thresholds.ts` edits scoped per metric id by their hunks. `selectRows` turns a diff into the rows a
 * task or a CI run must run.
 *
 * Dependency-free (Node built-ins, `test/arch/scan.ts` and `metricCalls.ts`, relative imports with `.ts`), so plain
 * Node and CI's `changes` job load it before `npm ci` (spec §4.1, "Dependency-free"; the arch test pins it).
 */
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { extname, join, posix, sep } from 'node:path';
import { blankJs, extractEdges, listFiles, resolveTarget } from '../arch/scan.ts';
import { findMetricCalls } from './metricCalls.ts';

export type RowKind = 'unit' | 'integration' | 'metric' | 'golden' | 'bench';

export interface ImpactRow {
  readonly kind: RowKind;
  /** `${kind}:${file}`; a metric row's `metric:${file}#${id}`. */
  readonly key: string;
  readonly file: string;
  /** The metric id of a metric row; null for the others, and for a file of `RECORDED_METRIC_FILES`. */
  readonly id: string | null;
  readonly closure: ReadonlySet<string>;
}

export interface ImpactMap {
  readonly root: string;
  readonly rows: readonly ImpactRow[];
  closureOf(file: string): ReadonlySet<string>;
}

/** A change to one of these selects every row (D17; plan: `vite.config.ts` and the tsconfigs added). */
export const GLOBAL_TRIGGERS: readonly string[] = [
  'vitest.config.ts', 'vite.config.ts', 'package.json', 'package-lock.json', '.nvmrc', 'tsconfig.json', 'tsconfig.base.json',
  'tsconfig.test.json', 'tsconfig.worker.json', 'src/core/constants.ts', 'test/harness/fileCost.ts', 'test/arch/scan.ts',
  'test/harness/impactMap.ts', 'test/harness/metricCalls.ts', 'test/harness/browserMap.ts', 'test/harness/sentinels.ts',
  'test/tools/select.ts',
];

/** Placed, selecting nothing (plan): exact paths, or a prefix ending `/`. */
export const NO_ROW_PATHS: readonly string[] = [
  'Dockerfile', 'docker-compose.yml', '.dockerignore', 'vercel.json', '.gitignore', 'tools/', '.claude/', '.github/workflows/ci.yml',
  // An arch test, which always runs, reads it; a row that holds the lock, the gallery's, is selected all the same (SP8a spec §8).
  'test/textures.lock.json',
  // A unit test reads it, and its row is selected by its data edge (SP8c1 spec §8.1).
  'test/sounds.lock.json',
];

/** The asset directories g1 reads (`test/metrics/g1.metric.ts:211-218`), and paths several readers share. */
const SP4A = 'docs/superpowers/specs/assets/sp4a/';
const SP6A = 'docs/superpowers/specs/assets/sp6a/';
const SP6B = 'docs/superpowers/specs/assets/sp6b/';
const SP7A = 'docs/superpowers/specs/assets/sp7a/';
const SP7B = 'docs/superpowers/specs/assets/sp7b/';
const SP7C = 'docs/superpowers/specs/assets/sp7c/';
const SP7D = 'docs/superpowers/specs/assets/sp7d/';
const SP7F = 'docs/superpowers/specs/assets/sp7f/';
const SP7E = 'docs/superpowers/specs/assets/sp7e/';
const SP8A = 'docs/superpowers/specs/assets/sp8a/';
const SP8B1 = 'docs/superpowers/specs/assets/sp8b1/';
const SP8C1 = 'docs/superpowers/specs/assets/sp8c1/';
const GOLDENS = 'test/goldens.json';
/** `sim-tick.json`, re-recorded on SP7e's code (SP7e §14, Task 55): noise.bench.ts writes it, F2.tickP95Ms reads it. */
const SIM_TICK = `${SP7E}sim-tick.json`;
const STYLES = 'src/ui/styles.css';
const WORLD_PAGE = 'src/ui/world/worldPage.ts';
/** The preset migration fixtures, v1 … `SCHEMA_VERSION` − 1 (`src/core/params/migrate.ts`, 9). */
const PRESET_FIXTURES = [1, 2, 3, 4, 5, 6, 7, 8].flatMap((v) => [`test/fixtures/preset-v${v}.json`, `test/fixtures/expected-v${v}.json`]);
/** `names` as `.json` files under `dir`. */
const under = (dir: string, names: readonly string[]): string[] => names.map((n) => `${dir}${n}.json`);

/**
 * Declared data edges (SP7d D18, spec §4.2): reader file → repo paths it reads that its imports cannot show (a path
 * ending `/` is a prefix). Held in the closure of every file whose closure holds the reader, not followed as imports.
 * `mapProblems` checks it against `scanDataReads` over `test/**`: every scanned read declared, every declared path
 * present. A directory read lists its prefix or the exact files the reader opens under it (plan: g1's exact files, so
 * an asset JSON no metric reads stays docs, Task 10's lever E). Every golden row reads `test/goldens.json` through
 * `expectGolden`.
 */
export const DATA_EDGES: Readonly<Record<string, readonly string[]>> = {
  // Arch tests are not rows (they always run, a sentinel): their reads are declared, masterSpec's by prefix.
  'test/arch/banned.test.ts': ['test/arch/fixtures/banned/'],
  // Also the goldens, constants and state-id lock at GOVERNANCE_BASE, through `git show`.
  'test/arch/governance.test.ts': ['src/core/constants.ts', GOLDENS, 'test/stateIds.lock.json'],
  'test/arch/imports.test.ts': ['test/arch/fixtures/imports/'],
  'test/arch/masterSpec.test.ts': ['.github/scripts/', 'docs/superpowers/specs/', 'src/', 'test/'],
  'test/arch/resolution.test.ts': ['test/arch/fixtures/'],
  'test/arch/thresholds.test.ts': ['test/thresholds.lock.json'],
  'test/bench/noise.bench.ts': [SIM_TICK, 'test/baselines.json'],
  'test/harness/goldens.ts': [GOLDENS],
  // The lock-change and append-only checks (plan: the locks unscanned, every threshold change would be unplaceable).
  'test/harness/governance.ts': ['test/thresholds.lock.json', 'test/stateIds.lock.json'],
  'test/harness/gv8Trees.ts': ['test/fixtures/gv8-density-trees.json', 'test/fixtures/gv8-surface-trees.json'],
  'test/harness/gv9Trees.ts': ['test/fixtures/gv9-surface-trees.json'],
  'test/harness/schemaShape.ts': ['test/schema-shape.lock.json'],
  'test/harness/sp5cTrees.ts': ['test/fixtures/sp5c-density-trees.json'],
  'test/harness/sp6aTrees.ts': ['test/fixtures/sp6a-density-trees.json'],
  'test/harness/soundLock.ts': ['test/sounds.lock.json'],
  'test/harness/stateLock.ts': ['test/stateIds.lock.json'],
  'test/harness/textureLock.ts': ['test/textures.lock.json'],
  'test/harness/v10World.ts': ['test/fixtures/world-v10.json'],
  'test/harness/v11World.ts': ['test/fixtures/world-v11.json'],
  // F2.tickP95Ms' committed record (SP7d Task 21c: F2's tests left fluidSim.metric.ts for this file).
  'test/metrics/fluidSimF2.metric.ts': [SIM_TICK],
  // The exact files g1 opens under each directory it reads (plan: an asset JSON no metric reads stays docs, lever E).
  'test/metrics/g1.metric.ts': [
    ...under(SP4A, ['flight-iris-chrome', 'flight-iris-chrome-w4', 'flight-rtx-chrome', 'flight-iris-firefox', 'flight-rtx-firefox']),
    ...under(SP6A, [
      'flight-iris-chrome', 'bench-iris-chrome', 'bench-iris-chrome-w4', 'bench-rtx-chrome', 'bench-iris-firefox', 'enter-iris-chrome',
      'enter-rtx-chrome',
    ]),
    ...under(SP6B, ['flight-iris-chrome', 'bench-iris-chrome', 'bench-iris-chrome-w4', 'bench-iris-firefox', 'enter-iris-chrome']),
    ...under(SP7A, ['flight-iris-chrome', 'bench-iris-chrome', 'bench-iris-chrome-w4', 'bench-iris-firefox', 'enter-iris-chrome']),
    ...under(SP7B, [
      'flight-iris-chrome', 'bench-iris-chrome', 'bench-iris-chrome-w4', 'bench-rtx-chrome', 'bench-iris-firefox', 'enter-iris-chrome',
      'bench-iris-chrome-sim-rd',
    ]),
    ...under(SP7C, ['flight-iris-chrome', 'bench-iris-chrome', 'bench-iris-chrome-w4', 'bench-iris-firefox', 'enter-iris-chrome']),
    // The gated cells re-measured on SP7d's code (SP7d §6.3, Task 26), on SP7f's (SP7f §10, Task 23), on SP7e's (SP7e
    // §14, Task 55), with SP8a's painted blocks (SP8a §9, Task 25) and in SP8b1's world (SP8b1 §7, Task 25; `gatedDir`).
    ...under(SP7D, ['flight-iris-chrome', 'bench-iris-chrome', 'bench-iris-chrome-w4', 'enter-iris-chrome']),
    ...under(SP7F, ['flight-iris-chrome', 'bench-iris-chrome', 'bench-iris-chrome-w4', 'enter-iris-chrome']),
    ...under(SP7E, ['flight-iris-chrome', 'bench-iris-chrome', 'bench-iris-chrome-w4', 'enter-iris-chrome']),
    ...under(SP8A, ['flight-iris-chrome', 'bench-iris-chrome', 'bench-iris-chrome-w4', 'enter-iris-chrome']),
    ...under(SP8B1, ['flight-iris-chrome', 'bench-iris-chrome', 'bench-iris-chrome-w4', 'enter-iris-chrome']),
    // SP8c1's cells are not committed yet, and a declared file must exist: the four exact files take this line's place with them.
    SP8C1,
  ],
  'test/metrics/params.metric.ts': PRESET_FIXTURES,
  'test/metrics/persist.metric.ts': ['test/fixtures/columnDiffV1.json'],
  'test/metrics/region.metric.ts': [GOLDENS],
  'test/tools/mapLatency.ts': ['docs/superpowers/specs/assets/sp2b/'],
  'test/tools/uiSmoke.ts': [GOLDENS, 'test/stateIds.lock.json'],
  'test/unit/bench.test.ts': ['src/main.ts', WORLD_PAGE],
  // `WORLD_PAGE`: the words of a failed painting, which `paintFailures` looks for.
  'test/unit/benchFiles.test.ts': [SP6A, SP7B, SP7C, SP7D, SP7E, SP7F, SP8A, SP8B1, SP8C1, WORLD_PAGE],
  'test/unit/benchGates.test.ts': ['test/baselines.json'],
  'test/unit/buildHud.test.ts': [STYLES],
  'test/unit/carverPaths.test.ts': ['src/gen/caves/carvers.ts'],
  'test/unit/cavesTab.test.ts': [WORLD_PAGE],
  // `src('<path>')` under `src/`: the three files it opens, not the prefix (which would place every new `src/` file).
  'test/unit/crossSectionVoxels.test.ts': ['src/ui/crossSection/section.ts', 'src/ui/map/mapTool.ts', WORLD_PAGE],
  'test/unit/defaultTrees.test.ts': ['test/fixtures/sp3c-default-rules.json'],
  'test/unit/densityTab.test.ts': ['src/ui/inspector/inspector.css'],
  'test/unit/detMath.test.ts': ['src/core/detMath.ts'],
  'test/unit/detmathOracle.test.ts': ['test/fixtures/detmath-oracle.json'],
  'test/unit/diffCodec.test.ts': ['test/fixtures/columnDiffV1.json'],
  // Every FILE_COST key names a file on disk, the metric, unit (SP7d Task 27a, review selector-ci-3) and integration files.
  'test/unit/fileCost.test.ts': ['test/integration/', 'test/metrics/', 'test/unit/'],
  'test/unit/fluidStep.test.ts': ['src/sim/'],
  'test/unit/gallery.test.ts': ['src/ui/textures/gallery.css'],
  'test/unit/goldens.sp1.test.ts': [GOLDENS],
  'test/unit/goldens.sp2a.test.ts': [GOLDENS],
  'test/unit/goldens.sp3a.test.ts': [GOLDENS],
  'test/unit/goldens.sp3b.test.ts': [GOLDENS],
  'test/unit/goldens.sp3c.test.ts': [GOLDENS],
  'test/unit/goldens.sp3e.test.ts': [GOLDENS],
  'test/unit/goldens.sp6a.test.ts': [GOLDENS],
  'test/unit/goldens.sp6b.test.ts': [GOLDENS],
  'test/unit/goldens.sp7a.test.ts': [GOLDENS],
  'test/unit/goldens.sp7e.test.ts': [GOLDENS],
  'test/unit/goldens.sp8b1.test.ts': [GOLDENS],
  'test/unit/gv8Trees.test.ts': ['test/fixtures/gv8-density-trees.json', 'test/fixtures/gv8-surface-trees.json'],
  'test/unit/gv9Trees.test.ts': ['test/fixtures/gv9-surface-trees.json'],
  'test/unit/impactMap.test.ts': ['test/thresholds.ts'],
  'test/unit/layout.test.ts': ['src/ui/map/layout.ts', 'src/ui/map/map.css', 'src/ui/map/mapTool.ts'],
  'test/unit/loadingScreen.test.ts': [STYLES],
  'test/unit/mapArrow.test.ts': ['src/ui/map/mapView.ts', 'test/unit/zeroAlloc.test.ts'],
  'test/unit/mapOverlay.test.ts': [WORLD_PAGE],
  'test/unit/mapState.test.ts': ['src/ui/map/mapTool.ts'],
  'test/unit/mapTool.test.ts': ['src/ui/map/mapPage.ts', 'src/ui/map/mapTool.ts'],
  // The sentinel bands' pin (SP7d Task 26 review I-1): the leg calibration and the whole-script cell read in band.
  'test/unit/measureChrome.test.ts': under(SP7D, ['bench-iris-chrome-legs-L0-L6+L7-L14+LW+LR+L15', 'bench-iris-chrome']),
  'test/unit/pageScroll.test.ts': [STYLES],
  'test/unit/palette.test.ts': [STYLES],
  // SP7d D13: `simLimits.ts` imports nothing (it also imports it).
  'test/unit/permanence.test.ts': ['src/sim/simLimits.ts'],
  'test/unit/presetFile.test.ts': ['test/fixtures/expected-v1.json', 'test/fixtures/preset-v1.json', 'test/fixtures/preset-v4.json', 'test/fixtures/preset-v5.json'],
  'test/unit/regionCache.test.ts': ['.github/workflows/ci.yml'],
  'test/unit/regionGrid.test.ts': ['test/fixtures/sp6a-region-use.json', 'test/metrics/apply.metric.ts'],
  'test/unit/renderer.test.ts': ['src/render/renderer.ts'],
  'test/unit/revealTable.test.ts': [GOLDENS],
  'test/unit/reviewSlices.test.ts': ['docs/superpowers/specs/assets/sp3c/', 'docs/superpowers/specs/assets/sp3e/'],
  'test/unit/sab.test.ts': ['test/unit/fixtures/sabWorker.mjs'],
  'test/unit/saves.test.ts': ['test/fixtures/sp5bWorldParams.json'],
  // Lever C's placement test lists the unit files on disk (SP7d Task 10), so any change under test/unit/ selects it;
  // trial B′'s partition test lists test/integration/ (SP7d Task 27a, review selector-ci-5); its spawn of CI's self-test
  // reads test/thresholds.ts (the C7 case; Task 27a review I-1).
  'test/unit/shards.test.ts': ['.github/workflows/ci.yml', 'test/integration/', 'test/metrics/', 'test/thresholds.ts', 'test/unit/'],
  // It puts a record of its own in the lock's place.
  'test/unit/soundsPage.test.ts': ['test/sounds.lock.json'],
  'test/unit/sp5cTrees.test.ts': ['test/fixtures/sp5c-density-trees.json'],
  'test/unit/sp6aTrees.test.ts': ['test/fixtures/sp6a-density-trees.json'],
  'test/unit/store.test.ts': ['src/world/store/store.ts'],
  'test/unit/surfaceDefaults.test.ts': ['test/fixtures/sp3c-default-rules.json'],
  'test/unit/uiSmoke.test.ts': [
    'docs/superpowers/specs/2026-11-02-sp6a-cave-shapes-design.md', 'docs/superpowers/specs/2026-11-12-sp6b-cave-biomes-design.md',
    'docs/superpowers/specs/2026-11-17-sp7a-water-design.md', 'docs/superpowers/specs/2026-11-28-sp7b-water-reveal-design.md',
    'docs/superpowers/specs/2026-12-04-sp7c-water-sim-design.md', 'docs/superpowers/specs/assets/sp3e/',
    'docs/superpowers/specs/assets/sp5b/', 'docs/superpowers/specs/assets/sp5c/', SP6A, SP6B, SP7A, SP7B, SP7C, SP7D, SP7E, SP7F, SP8A, SP8B1, SP8C1,
    'src/ui/inspector/sliceView.ts', 'src/ui/map/cavesTab.ts', 'src/ui/map/mapView.ts', 'src/ui/map/toolbar.ts', STYLES,
    'src/ui/world/modifyMode.ts', WORLD_PAGE, 'src/ui/worldsMenu.ts', GOLDENS, 'test/stateIds.lock.json', 'test/tools/uiSmoke.ts',
  ],
  'test/unit/worldPage.test.ts': ['src/main.ts', 'src/ui/world/bench.ts', WORLD_PAGE, 'test/fixtures/sp5bWorldParams.json'],
  'test/unit/worldTop.test.ts': [STYLES, WORLD_PAGE],
  'test/unit/xrayStrip.test.ts': [STYLES],
};

/**
 * The metric files that only record, with no `metricTest` call, so no id to make a row of: one row each, the whole file's
 * (SP8b1 spec §8: B5's lake windows). Any other metric file without a call stays a `no row` problem.
 */
export const RECORDED_METRIC_FILES: readonly string[] = ['test/metrics/lakeWindows.metric.ts'];

/**
 * Declared bundle edges (SP7d D18): file → code entries it bundles by a path string, followed as imports. Keyed by call
 * site (plan): each `buildNodeTaskWorker(` call with no `entry:` bundles `nodeWorker.ts`' `DEFAULT_ENTRY`, so
 * `nodeWorker.ts` itself has no entry and the task handler stays out of its other importers' closures.
 */
const TASK_HANDLER = 'src/workers/taskHandler.ts';
export const BUNDLE_EDGES: Readonly<Record<string, readonly string[]>> = {
  'test/harness/caveSites.ts': ['test/harness/carverPathWorker.ts', 'test/harness/caveRegionWorker.ts', 'test/harness/caveZoneWorker.ts'],
  'test/harness/loadRun.ts': ['test/harness/loadRunWorker.ts', TASK_HANDLER],
  'test/harness/region.ts': ['test/harness/regionWorker.ts'],
  'test/harness/surfaceAnalysis.ts': ['test/harness/surfaceScatterWorker.ts'],
  'test/harness/terrainScatter.ts': ['test/harness/regionWorker.ts'],
  'test/integration/abort.test.ts': [TASK_HANDLER],
  'test/integration/apply.test.ts': ['src/workers/simHandler.ts', TASK_HANDLER],
  'test/integration/columnTableFuzz.test.ts': ['test/harness/tableFuzzWorker.ts'],
  'test/integration/edit.test.ts': ['src/workers/simHandler.ts', TASK_HANDLER],
  'test/integration/fieldSlice.test.ts': [TASK_HANDLER],
  'test/integration/slabFuzz.test.ts': ['test/harness/fuzzWorker.ts'],
  'test/integration/spikeStore.test.ts': ['src/workers/spikeStoreHandler.ts'],
  'test/integration/streaming.test.ts': [TASK_HANDLER],
  'test/integration/twoWorkers.test.ts': [TASK_HANDLER],
  'test/integration/worldJobs.test.ts': [TASK_HANDLER],
  'test/metrics/waterfalls.metric.ts': ['test/harness/waterfallSampleWorker.ts'],
  'test/tools/loadCost.ts': ['test/harness/loadRun.ts'],
  'test/tools/sound.ts': ['test/harness/soundToolRun.ts'],
  'test/unit/harnessHelpers.test.ts': ['src/workers/simHandler.ts'],
  'test/unit/regionHarness.test.ts': [TASK_HANDLER],
};

const THRESHOLDS_PATH = 'test/thresholds.ts';
const BENCH_PATH = 'test/bench/noise.bench.ts';
/** The code files the map scans (as `test/arch/scan.ts`' `JS_EXTS`). */
export const JS_EXTS: readonly string[] = ['.ts', '.mts', '.cts', '.js', '.mjs', '.cjs'];
/** Never scanned for golden rows, data reads or bundle entries: caches, metric records and the arch rules' fixture trees. */
const UNSCANNED = ['test/.cache', 'test/metrics/.out', 'test/arch/fixtures'];
/** A call of `expectGolden(`, not its definition (`test/harness/goldens.ts`). */
const GOLDEN_CALL = /(?<!function\s)\bexpectGolden\(/;

/** A spec asset JSON: a committed measurement that a metric may read (`.github/scripts/changes.mjs`). */
const isSpecAssetJson = (path: string): boolean => path.startsWith('docs/superpowers/specs/assets/') && path.endsWith('.json');

/** A metric file's declared data covers the path (the entry itself or a declared prefix above it). */
const metricReads = (path: string): boolean => Object.entries(DATA_EDGES)
  .some(([reader, paths]) => reader.startsWith('test/metrics/') && paths.some((d) => d === path || (d.endsWith('/') && path.startsWith(d))));

/** The arch files that stay on the code path: `scan.ts` (a global trigger, imported by the map) and the maps' arch test. */
const ARCH_CODE_PATHS: readonly string[] = ['test/arch/scan.ts', 'test/arch/impactMap.test.ts'];

/**
 * Docs: `docs/**` and `*.md` at any depth (`changes.mjs`' rule), except a spec asset JSON a metric reads (a gated input:
 * g1 reads the committed Chrome cells, F2's `tickP95Ms` (`fluidSimF2.metric.ts`) `assets/sp7e/sim-tick.json`,
 * SIM_TICK); and `test/arch/**` but `ARCH_CODE_PATHS` (no `test/**` file imports them; the arch tests run on every
 * path). SP7d spec §7.1, lever E.
 */
export function isDocPath(path: string): boolean {
  if (path.startsWith('test/arch/')) return !ARCH_CODE_PATHS.includes(path);
  return (path.startsWith('docs/') && !(isSpecAssetJson(path) && metricReads(path))) || path.endsWith('.md');
}

const isNoRowPath = (path: string): boolean => NO_ROW_PATHS.some((p) => (p.endsWith('/') ? path.startsWith(p) : path === p));

/**
 * A closure: its entries, a declared prefix (ending `/`) answering every path under it; a wide one (a file in it imports
 * a non-literal specifier) answers every path.
 */
class Closure extends Set<string> {
  readonly wide: boolean;
  readonly prefixes: readonly string[];

  constructor(entries: Iterable<string>, wide: boolean) {
    super(entries);
    this.wide = wide;
    this.prefixes = [...this].filter((p) => p.endsWith('/'));
  }

  override has(path: string): boolean {
    return this.wide || this.holds(path);
  }

  /** The path is an entry or under a declared prefix (wideness aside). */
  holds(path: string): boolean {
    return super.has(path) || this.prefixes.some((p) => path.startsWith(p));
  }
}

/** A closure holds the path by its entries or prefixes, not only by being wide. */
const holds = (closure: ReadonlySet<string>, path: string): boolean => (closure instanceof Closure ? closure.holds(path) : closure.has(path));

/** `new URL('<dir>/', import.meta.url)` names a directory (the root, an output folder), not a file (and in browserMap.ts). */
export const namesDirectory = (spec: string): boolean => spec.endsWith('/') || /(^|\/)\.\.?$/.test(spec);

export function buildImpactMap(root: string): ImpactMap {
  const edgeMemo = new Map<string, { readonly targets: readonly string[]; readonly wide: boolean }>();
  const closureMemo = new Map<string, Closure>();

  /** `file`'s one-hop code targets (non-type edges, worker edges included, plus its bundle edges). */
  const codeEdges = (file: string): { readonly targets: readonly string[]; readonly wide: boolean } => {
    const known = edgeMemo.get(file);
    if (known !== undefined) return known;
    const targets: string[] = [...(BUNDLE_EDGES[file] ?? [])];
    let wide = false;
    const abs = join(root, file);
    if (existsSync(abs) && statSync(abs).isFile()) {
      for (const e of extractEdges(file, readFileSync(abs, 'utf8'))) {
        if (e.kind === 'type' || e.kind === 'type-import-expr') continue;
        if (e.kind === 'dynamic-nonliteral') { wide = true; continue; }
        if (e.kind === 'url' && namesDirectory(e.spec)) continue;
        const t = resolveTarget(file, e.spec, e.kind, root);
        if (t.kind === 'repo') targets.push(t.path);
      }
    }
    const out = { targets, wide };
    edgeMemo.set(file, out);
    return out;
  };

  const closureOf = (file: string): Closure => {
    const known = closureMemo.get(file);
    if (known !== undefined) return known;
    const seen = new Set<string>([file]);
    const queue = [file];
    let wide = false;
    for (let p = queue.shift(); p !== undefined; p = queue.shift()) {
      for (const d of DATA_EDGES[p] ?? []) seen.add(d);
      const e = codeEdges(p);
      wide ||= e.wide;
      for (const t of e.targets) {
        if (seen.has(t)) continue;
        seen.add(t);
        queue.push(t);
      }
    }
    const closure = new Closure(seen, wide);
    closureMemo.set(file, closure);
    return closure;
  };

  const rows: ImpactRow[] = [];
  const add = (kind: RowKind, file: string, id: string | null = null) => {
    rows.push({ kind, key: id === null ? `${kind}:${file}` : `${kind}:${file}#${id}`, file, id, closure: closureOf(file) });
  };
  for (const f of listFiles(root, 'test/unit', ['.ts'])) if (f.endsWith('.test.ts')) add('unit', f);
  for (const f of listFiles(root, 'test/integration', ['.ts'])) if (f.endsWith('.test.ts')) add('integration', f);
  const metricPairs = new Set<string>();
  for (const c of findMetricCalls(root)) {
    const pair = `${c.file}#${c.id}`;
    if (metricPairs.has(pair)) continue;
    metricPairs.add(pair);
    add('metric', c.file, c.id);
  }
  for (const f of RECORDED_METRIC_FILES) if (existsSync(join(root, f))) add('metric', f);
  for (const f of listFiles(root, 'test', JS_EXTS, UNSCANNED)) {
    if (GOLDEN_CALL.test(blankJs(readFileSync(join(root, f), 'utf8'), { strings: false }))) add('golden', f);
  }
  if (existsSync(join(root, BENCH_PATH))) add('bench', BENCH_PATH);

  return { root, rows, closureOf };
}

/**
 * A committed cell's source fingerprint (SP7d D21, §6.3): FNV-1a 64 in 16 lowercase hex digits over `files` under
 * `root` in `srcKeyOf`'s layout (`test/harness/cache.ts`): the files sorted by their '/'-separated repo path (a prefix
 * ending `/` expanded to the files under it, a missing entry skipped), per file its path (UTF-8), a 0 byte, its length
 * (u32 LE) and its bytes, each path once (a repeated entry or an entry a prefix also covers counts once). Equal to
 * `hex64(srcKeyOf(root, files))` for distinct files (`test/unit/impactMap.test.ts`; `srcKeyOf` hashes a repeated one
 * again); computed here, by `fnv1a64`'s 32-bit limbs (`src/core/hash.ts`), since this module imports no `src/` or
 * harness code.
 */
export function srcFingerprint(root: string, files: readonly string[]): string {
  const paths = new Set<string>();
  for (const entry of files) {
    const abs = join(root, entry);
    if (!existsSync(abs)) continue;
    if (!entry.endsWith('/')) {
      paths.add(entry);
      continue;
    }
    for (const rel of readdirSync(abs, { recursive: true, encoding: 'utf8' })) {
      if (statSync(join(abs, rel)).isFile()) paths.add(entry + rel.split(sep).join('/'));
    }
  }
  let lo = 0x84222325;
  let hi = 0xcbf29ce4;
  const update = (bytes: Uint8Array): void => {
    for (let i = 0; i < bytes.length; i++) {
      lo = (lo ^ bytes[i]!) >>> 0;
      const p = lo * 0x1b3;
      const nlo = p >>> 0;
      hi = (Math.imul(hi, 0x1b3) + (p - nlo) / 4294967296 + (lo << 8)) >>> 0;
      lo = nlo;
    }
  };
  const head = new Uint8Array(5);
  for (const path of [...paths].sort()) {
    const bytes = readFileSync(join(root, path));
    update(Buffer.from(path, 'utf8'));
    new DataView(head.buffer).setUint32(1, bytes.length, true);
    update(head);
    update(bytes);
  }
  return hi.toString(16).padStart(8, '0') + lo.toString(16).padStart(8, '0');
}

/** A string or template literal of comment-blanked code: its static parts around its `${…}` expressions. */
interface Literal {
  readonly index: number;
  /** `parts.length === exprs.length + 1`; a quoted string has one part. */
  readonly parts: readonly string[];
  readonly exprs: readonly string[];
}

const REGEX_PUNCT = new Set(['(', ',', '=', ':', '[', '!', '&', '|', '?', '{', '}', ';', '+', '-', '*', '%', '<', '>', '~', '^']);
const REGEX_WORDS = new Set(['return', 'typeof', 'case', 'in', 'of', 'void', 'delete', 'throw']);

/** The literals of `code` (comments already blanked), templates' expressions walked for nested literals. */
function literalsOf(code: string): Literal[] {
  const out: Literal[] = [];
  const n = code.length;
  /** A `/` at `i` starts a regex literal (`scan.ts`' rule: after punctuation or a keyword). */
  const regexAt = (i: number): boolean => {
    let k = i - 1;
    while (k >= 0 && /\s/.test(code[k]!)) k--;
    if (k < 0 || REGEX_PUNCT.has(code[k]!)) return true;
    if (!/[\w$]/.test(code[k]!)) return false;
    let w = k;
    while (w > 0 && /[\w$]/.test(code[w - 1]!)) w--;
    return REGEX_WORDS.has(code.slice(w, k + 1));
  };
  const skipRegex = (start: number): number => {
    let inClass = false;
    for (let i = start + 1; i < n; i++) {
      const c = code[i];
      if (c === '\n') return start + 1;
      if (c === '\\') { i++; continue; }
      if (c === '[') inClass = true;
      else if (c === ']') inClass = false;
      else if (c === '/' && !inClass) return i + 1;
    }
    return start + 1;
  };
  const quoted = (start: number): number => {
    const q = code[start];
    let i = start + 1;
    while (i < n && code[i] !== q && code[i] !== '\n') i += code[i] === '\\' ? 2 : 1;
    out.push({ index: start, parts: [code.slice(start + 1, i)], exprs: [] });
    return i + 1;
  };
  const template = (start: number): number => {
    const parts: string[] = [];
    const exprs: string[] = [];
    let cur = '';
    let i = start + 1;
    while (i < n) {
      const c = code[i]!;
      if (c === '\\') { cur += code.slice(i, i + 2); i += 2; continue; }
      if (c === '`') { i++; break; }
      if (c === '$' && code[i + 1] === '{') {
        parts.push(cur);
        cur = '';
        const end = walk(i + 2, true);
        exprs.push(code.slice(i + 2, end - 1));
        i = end;
        continue;
      }
      cur += c;
      i++;
    }
    parts.push(cur);
    out.push({ index: start, parts, exprs });
    return i;
  };
  function walk(start: number, untilBrace: boolean): number {
    let depth = 0;
    let i = start;
    while (i < n) {
      const c = code[i];
      if (c === "'" || c === '"') i = quoted(i);
      else if (c === '`') i = template(i);
      else if (c === '/' && regexAt(i)) i = skipRegex(i);
      else if (c === '{') { depth++; i++; } else if (c === '}') {
        if (untilBrace && depth === 0) return i + 1;
        depth--;
        i++;
      } else i++;
    }
    return i;
  }
  walk(0, false);
  return out.sort((a, b) => a.index - b.index);
}

/** The literal is a module specifier (imports, `import(…)`, a worker URL) or a bundle entry, not a data read. */
const SPECIFIER_BEFORE = [
  /\b(?:from|import)\s*$/, /\bimport\s*\(\s*$/, /\brequire\s*\(\s*$/, /\bnew\s+(?:Shared)?Worker\s*\(\s*new\s+URL\s*\(\s*$/,
  /\bentry\s*:\s*$/, /\b[A-Z_]*ENTRY\s*=\s*$/,
];
/** The locks (plan: unscanned, every threshold change would be unplaceable). */
const LOCKS = ['test/thresholds.lock.json', 'test/stateIds.lock.json', 'test/schema-shape.lock.json', 'test/textures.lock.json',
  'test/sounds.lock.json'];
/** Source files read as text (plan: `uiSmoke.test.ts` reads `worldPage.ts`, `styles.css`, …). */
const TEXT_SOURCE_EXTS = [...JS_EXTS, '.css', '.html', '.glsl'];
/** Written, not read: the caches and the metric records. */
const OUTPUT_PREFIXES = ['test/.cache/', 'test/metrics/.out/'];

/**
 * The read kinds (spec §4.2 and the plan's three more): the specs and their assets; the goldens, the baselines and
 * fixture JSON; the five locks; `.github/**`; `src/**` and `test/**` source files or directories read as text.
 */
function isDataRead(path: string): boolean {
  if (path.startsWith('docs/superpowers/specs/') || path.startsWith('.github/') || LOCKS.includes(path)) return true;
  const base = posix.basename(path);
  if (base === 'goldens.json' || base === 'baselines.json' || /(^|\/)fixtures\/.*\.json$/.test(path)) return true;
  if (!(path.startsWith('src/') || path.startsWith('test/')) || OUTPUT_PREFIXES.some((o) => path.startsWith(o))) return false;
  return path.endsWith('/') || TEXT_SOURCE_EXTS.includes(extname(path));
}

const topDirsMemo = new Map<string, readonly string[]>();
/** The root's top-level directories, each ending `/`. */
function topDirs(root: string): readonly string[] {
  const known = topDirsMemo.get(root);
  if (known !== undefined) return known;
  const dirs = readdirSync(root, { withFileTypes: true })
    .filter((d) => d.isDirectory() && d.name !== 'node_modules' && d.name !== '.git' && d.name !== 'dist')
    .map((d) => `${d.name}/`);
  topDirsMemo.set(root, dirs);
  return dirs;
}

/** A bare root-relative literal reads only as a `join(ROOT…, '<path>')` argument or a filesystem call's first argument. */
const BARE_READ_BEFORE = [
  /\b(?:join|resolve)\(\s*ROOT\w*\s*,\s*$/, /\b(?:readFileSync|readFile|existsSync|readdirSync|statSync|createReadStream)\(\s*$/,
];

/**
 * The repo path a path literal names (pinned rules, plan): relative to the file's directory when it starts `./` or
 * `../` (the `new URL('<rel>', import.meta.url)` form), relative to the root when it follows a `${ROOT…}` interpolation
 * or starts with a top-level directory; an interpolation after the static prefix cuts it at its last `/` (a directory
 * prefix). A bare root-relative literal reads only where `BARE_READ_BEFORE` places it (plan: a path literal elsewhere,
 * a shard table's file, a map input, a cache scope, names a file without reading it). null: not a read's path
 * (whitespace, another start, an escape, the root itself). A blind spot (none in the tree when SP7d's Task 4 checked
 * every bare literal): a root-relative path held in a constant and read later through the constant is not seen; such a
 * reader declares its read in `DATA_EDGES` by hand.
 */
function literalPath(root: string, file: string, lit: Literal, before: string): string | null {
  if (lit.parts.some((p) => /\s/.test(p))) return null;
  let parts = lit.parts;
  let exprs = lit.exprs;
  let fromRoot = false;
  if (parts[0] === '' && exprs.length > 0 && /^ROOT\w*$/.test(exprs[0]!.trim())) {
    parts = parts.slice(1);
    exprs = exprs.slice(1);
    fromRoot = true;
  }
  let text = parts[0]!;
  if (exprs.length > 0) text = text.slice(0, text.lastIndexOf('/') + 1);
  // Dots alone (`'../'`, `new URL('../..', import.meta.url)`) name a base directory or a prefix test, not a read.
  if (text === '' || /^(?:\.\.?(?:\/|$))+$/.test(text)) return null;
  let path: string;
  if (!fromRoot && (text.startsWith('./') || text.startsWith('../'))) path = posix.join(posix.dirname(file), text);
  else if (fromRoot) path = posix.normalize(text);
  else if (topDirs(root).some((d) => text.startsWith(d)) && BARE_READ_BEFORE.some((re) => re.test(before))) path = posix.normalize(text);
  else return null;
  if (path === '.' || path === './' || path === '..' || path.startsWith('../')) return null;
  return path;
}

/**
 * The data `file` reads (SP7d D18): its path literals (comment-blanked code, so commented paths are not reads) naming a
 * read kind of `isDataRead`, resolved to repo paths and kept when they exist (a directory as its prefix, ending `/`),
 * sorted. Module specifiers and bundle entries are code edges, not reads.
 */
export function scanDataReads(root: string, file: string): readonly string[] {
  const code = blankJs(readFileSync(join(root, file), 'utf8'), { strings: false });
  const reads = new Set<string>();
  for (const lit of literalsOf(code)) {
    const before = code.slice(Math.max(0, lit.index - 120), lit.index);
    if (SPECIFIER_BEFORE.some((re) => re.test(before))) continue;
    let path = literalPath(root, file, lit, before);
    if (path === null) continue;
    const abs = join(root, path);
    if (!existsSync(abs)) continue;
    if (statSync(abs).isDirectory()) { if (!path.endsWith('/')) path = `${path}/`; } else if (path.endsWith('/')) continue;
    if (isDataRead(path)) reads.add(path);
  }
  return [...reads].sort();
}

/** `nodeWorker.ts`' `DEFAULT_ENTRY` (read from the file when the root holds it, else the task handler). */
const NODE_WORKER = 'test/harness/nodeWorker.ts';
const ENTRY_LITERAL = /\b(?:entry\s*:|ENTRY\s*=)\s*(['"`])([^'"`\s$]+\.(?:ts|mts|js|mjs))\1/g;
const BUILD_CALL = /(?<!function\s+)\bbuildNodeTaskWorker\s*\(/g;

/**
 * The code entries `file` bundles by a path string (SP7d D18): its `entry: '<path>.ts'` and `ENTRY = '<path>.ts'`
 * literals (repo-relative), and `DEFAULT_ENTRY` for each `buildNodeTaskWorker(` call with no `entry:` (plan: keyed by
 * call site); comment-blanked, sorted, unique. A blind spot (none in the tree when SP7d's Task 4 checked): an entry given
 * by shorthand (`{ entry }`) or by a variable (`entry: VAR`) reads as no entry, so the call counts `DEFAULT_ENTRY`
 * instead of its real entry; such a call site declares its entry in `BUNDLE_EDGES` by hand.
 */
export function scanBundleEntries(root: string, file: string): readonly string[] {
  const raw = readFileSync(join(root, file), 'utf8');
  const code = blankJs(raw, { strings: false });
  const inert = blankJs(raw, { strings: true });
  const out = new Set<string>();
  for (const m of code.matchAll(ENTRY_LITERAL)) if (code[m.index] === inert[m.index]) out.add(posix.normalize(m[2]!));
  for (const m of inert.matchAll(BUILD_CALL)) {
    let depth = 0;
    let end = m.index + m[0].length;
    for (; end < inert.length; end++) {
      if (inert[end] === '(') depth++;
      else if (inert[end] === ')' && depth-- === 0) break;
    }
    if (!/\bentry\s*:/.test(inert.slice(m.index + m[0].length, end))) out.add(defaultEntry(root));
  }
  return [...out].sort();
}

function defaultEntry(root: string): string {
  const abs = join(root, NODE_WORKER);
  if (!existsSync(abs)) return TASK_HANDLER;
  return /\bDEFAULT_ENTRY\s*=\s*'([^']+)'/.exec(readFileSync(abs, 'utf8'))?.[1] ?? TASK_HANDLER;
}

/** `reader`'s declared data covers `path`: the entry itself, a declared prefix above it, or (a prefix) a file under it. */
function declaresRead(reader: string, path: string): boolean {
  return (DATA_EDGES[reader] ?? []).some((d) => d === path || (d.endsWith('/') && path.startsWith(d)) || (path.endsWith('/') && d.startsWith(path)));
}

/** The path exists in `root` (a prefix as a directory). */
function present(root: string, path: string): boolean {
  const abs = join(root, path);
  return existsSync(abs) && (path.endsWith('/') ? statSync(abs).isDirectory() : statSync(abs).isFile());
}

/**
 * What the map cannot place (SP7d D16, D18), one message per problem: `no row: <file>` (a unit, integration, metric or
 * bench file with no row; a metric file with no `metricTest` call that `RECORDED_METRIC_FILES` does not name),
 * `undeclared data read: <reader> → <path>` (a scanned read `DATA_EDGES` lacks; a golden row without `test/goldens.json`), `undeclared bundle entry: <file> → <path>`, and
 * `declared path missing: <reader> → <path>` (for the readers the root holds). Empty on a complete map.
 */
export function mapProblems(root: string): string[] {
  const problems: string[] = [];
  const map = buildImpactMap(root);
  const rowFiles = new Set(map.rows.map((r) => r.file));
  const checks = [
    ...listFiles(root, 'test/unit', ['.ts']).filter((f) => f.endsWith('.test.ts')),
    ...listFiles(root, 'test/integration', ['.ts']).filter((f) => f.endsWith('.test.ts')),
    ...listFiles(root, 'test/metrics', ['.ts'], UNSCANNED).filter((f) => f.endsWith('.metric.ts')),
    ...listFiles(root, 'test/bench', ['.ts']).filter((f) => f.endsWith('.bench.ts')),
  ];
  for (const f of checks) if (!rowFiles.has(f)) problems.push(`no row: ${f}`);
  for (const row of map.rows) {
    if (row.kind === 'golden' && !(DATA_EDGES[row.file] ?? []).includes('test/goldens.json')) {
      problems.push(`undeclared data read: ${row.file} → test/goldens.json`);
    }
  }
  for (const f of listFiles(root, 'test', JS_EXTS, UNSCANNED)) {
    for (const p of scanDataReads(root, f)) if (!declaresRead(f, p)) problems.push(`undeclared data read: ${f} → ${p}`);
    for (const e of scanBundleEntries(root, f)) if (!(BUNDLE_EDGES[f] ?? []).includes(e)) problems.push(`undeclared bundle entry: ${f} → ${e}`);
  }
  for (const table of [DATA_EDGES, BUNDLE_EDGES]) {
    for (const [reader, paths] of Object.entries(table)) {
      if (!present(root, reader)) continue;
      for (const p of paths) if (!present(root, p)) problems.push(`declared path missing: ${reader} → ${p}`);
    }
  }
  return problems;
}

export interface ChangedFile {
  readonly path: string;
  readonly status: 'A' | 'M' | 'D' | 'R';
  /** A renamed file's old path; null otherwise. */
  readonly oldPath: string | null;
}

export interface ThresholdIdRange {
  readonly id: string;
  /** 1-based, inclusive. */
  readonly from: number;
  readonly to: number;
}

/** A metric id's opening line in `THRESHOLDS` (two-space indent), read on comment- and string-blanked code. */
const ID_LINE = /^ {2}([A-Z][A-Za-z0-9]*)\s*:\s*\{/;
const COMMENT_LINE = /^\s*\/\//;

/**
 * Each id's block in `test/thresholds.ts`: from the first line of the contiguous `//` comment directly above
 * `  <ID>: {` to the line closing its braces.
 */
export function thresholdIdRanges(text: string): readonly ThresholdIdRange[] {
  const raw = text.split('\n');
  const code = blankJs(text, { strings: true }).split('\n');
  const ranges: ThresholdIdRange[] = [];
  for (let i = 0; i < code.length; i++) {
    const m = ID_LINE.exec(code[i]!);
    if (m === null) continue;
    let from = i;
    while (from > 0 && COMMENT_LINE.test(raw[from - 1]!)) from--;
    let depth = 0;
    let to = i;
    for (let j = i; j < code.length; j++) {
      for (const ch of code[j]!) {
        if (ch === '{') depth++;
        else if (ch === '}') depth--;
      }
      to = j;
      if (depth <= 0) break;
    }
    ranges.push({ id: m[1]!, from: from + 1, to: to + 1 });
    i = to;
  }
  return ranges;
}

/** The ids whose ranges hold the given 1-based lines; null when a line lies outside every range (unscoped). */
export function thresholdIdsOfLines(text: string, lines: readonly number[]): readonly string[] | null {
  const ranges = thresholdIdRanges(text);
  const ids = new Set<string>();
  for (const line of lines) {
    const r = ranges.find((x) => x.from <= line && line <= x.to);
    if (r === undefined) return null;
    ids.add(r.id);
  }
  return ranges.filter((r) => ids.has(r.id)).map((r) => r.id);
}

/**
 * The new-side lines of a `git diff -U0` text's hunks (`@@ -a,b +c,d @@`: c … c + d − 1; a pure deletion, d = 0: the
 * lines c and c + 1 around it).
 */
export function changedNewLines(unifiedDiff: string): number[] {
  const out = new Set<number>();
  for (const m of unifiedDiff.matchAll(/^@@ -\d+(?:,\d+)? \+(\d+)(?:,(\d+))? @@/gm)) {
    const c = Number(m[1]);
    const d = m[2] === undefined ? 1 : Number(m[2]);
    if (d === 0) { out.add(c); out.add(c + 1); } else for (let k = c; k < c + d; k++) out.add(k);
  }
  return [...out];
}

export interface SelectedRow {
  readonly row: ImpactRow;
  readonly reason: string;
}

export interface Selection {
  /**
   * null, or why every row is selected: `'global trigger <path>'`, `'unplaceable <path>'`, `'unscoped test/thresholds.ts
   * line <n>'`, `'unscoped test/thresholds.ts (no hunk lines)'`.
   */
  readonly full: string | null;
  readonly rows: readonly SelectedRow[];
  /** Metric file → its selected ids when only scoped threshold edits reached it; null: the whole file. */
  readonly metricIds: ReadonlyMap<string, readonly string[] | null>;
  /** A golden row is selected (G runs). */
  readonly goldens: boolean;
  /** The bench row is selected. */
  readonly bench: boolean;
  /** Changed paths no closure, docs rule, no-row entry or browser area places. */
  readonly unplaced: readonly string[];
}

/**
 * The rows a diff selects (pinned order): (1) a global trigger selects everything; (2) a `test/thresholds.ts` change
 * selects the metric rows of the ids its lines fall in, and every unit and integration row whose closure holds it (they
 * read `THRESHOLDS` by id), or everything when a line lies outside every id; (3) any other path selects each row whose
 * closure holds it (a deleted path through the declared data that still names it; a renamed one by its new path), and
 * every wide row unless it is a docs or no-row path; (4) a path no closure holds (wideness aside) is placed by the docs
 * rule, `NO_ROW_PATHS` or `placedByBrowser`, else it is unplaceable and selects everything.
 */
export function selectRows(
  map: ImpactMap,
  changed: readonly ChangedFile[],
  o: { readonly thresholdsText?: string; readonly thresholdLines?: readonly number[]; readonly placedByBrowser?: (path: string) => boolean } = {},
): Selection {
  const reasons = new Map<string, string>();
  const select = (row: ImpactRow, reason: string) => { if (!reasons.has(row.key)) reasons.set(row.key, reason); };
  /** Metric file → ids selected by scoped threshold edits; files a non-threshold change reached run whole. */
  const scopedIds = new Map<string, Set<string>>();
  const wholeFiles = new Set<string>();
  const unplaced: string[] = [];
  let full: string | null = null;

  // (1) Global triggers.
  for (const c of changed) if (GLOBAL_TRIGGERS.includes(c.path)) full ??= `global trigger ${c.path}`;

  // (2) `test/thresholds.ts`, scoped per id by its hunks.
  if (changed.some((c) => c.path === THRESHOLDS_PATH)) {
    const thresholdsPath = join(map.root, THRESHOLDS_PATH);
    const text = o.thresholdsText ?? (existsSync(thresholdsPath) ? readFileSync(thresholdsPath, 'utf8') : undefined);
    const lines = o.thresholdLines;
    // No hunk lines (absent or empty) cannot scope the change: it selects everything.
    const ids = text === undefined || lines === undefined || lines.length === 0 ? null : thresholdIdsOfLines(text, lines);
    if (ids === null) {
      const ranges = text === undefined ? [] : thresholdIdRanges(text);
      const outside = lines?.find((l) => !ranges.some((r) => r.from <= l && l <= r.to));
      full ??= outside === undefined ? `unscoped ${THRESHOLDS_PATH} (no hunk lines)` : `unscoped ${THRESHOLDS_PATH} line ${outside}`;
    } else {
      for (const row of map.rows) {
        if (row.kind === 'metric' && row.id !== null && ids.includes(row.id)) {
          select(row, `${THRESHOLDS_PATH} ${row.id}`);
          const set = scopedIds.get(row.file) ?? new Set<string>();
          set.add(row.id);
          scopedIds.set(row.file, set);
        } else if ((row.kind === 'unit' || row.kind === 'integration') && row.closure.has(THRESHOLDS_PATH)) {
          select(row, THRESHOLDS_PATH);
        }
      }
    }
  }

  // (3) Every other path selects the rows whose closure holds it; (4) or it must be placed. A wide row is selected by
  // every path but a docs or no-row one, and selecting it places nothing.
  for (const c of changed) {
    if (GLOBAL_TRIGGERS.includes(c.path) || c.path === THRESHOLDS_PATH) continue;
    const inert = isDocPath(c.path) || isNoRowPath(c.path);
    let held = false;
    for (const row of map.rows) {
      const own = holds(row.closure, c.path);
      if (!own && (inert || !row.closure.has(c.path))) continue;
      held ||= own;
      select(row, c.path);
      if (row.kind === 'metric') wholeFiles.add(row.file);
    }
    if (held || inert || o.placedByBrowser?.(c.path) === true) continue;
    unplaced.push(c.path);
    full ??= `unplaceable ${c.path}`;
  }

  const everything = full;
  const rows: SelectedRow[] = map.rows.flatMap((row) => {
    const reason = everything ?? reasons.get(row.key);
    return reason === undefined ? [] : [{ row, reason }];
  });
  const metricIds = new Map<string, readonly string[] | null>();
  for (const { row } of rows) {
    if (row.kind !== 'metric' || metricIds.has(row.file)) continue;
    const ids = scopedIds.get(row.file);
    metricIds.set(row.file, full !== null || wholeFiles.has(row.file) || ids === undefined ? null : [...ids]);
  }
  return {
    full,
    rows,
    metricIds,
    goldens: rows.some((r) => r.row.kind === 'golden'),
    bench: rows.some((r) => r.row.kind === 'bench'),
    unplaced,
  };
}
