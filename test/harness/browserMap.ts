/**
 * The declared browser map (SP7d spec §4.3, D19). The browser checks (selftest, the smoke, `mapLatency`, each Chrome
 * bench unit, the flight and enter cells) import nothing from `src/`: they drive the built bundle, so each names the
 * areas it exercises. `rowFiles` resolves a row's areas to the page bundle's files; `browserRowsHit` turns a diff into
 * the rows it reaches; the arch test (`browserProblems`) keeps every file the bundle reaches named by a row or by
 * `NO_BROWSER_ROW`, so a new file has to be placed.
 *
 * A row's files are derived from its declared areas, not only the areas themselves (Task 5 review fix; spec §8, "the
 * map is derived, not written"): a row holds its areas' value closure, and the spine holds what the spine's areas and
 * the bench driver reach outside every other row's areas, so the modules a leg runs through (the generator's core,
 * the store, the day cycle, the player) select it. See `rowFiles`.
 *
 * Dependency-free (Node built-ins, `test/arch/scan.ts` and `impactMap.ts`, relative imports with `.ts`), as
 * `impactMap.ts` (spec §4.1, "Dependency-free"; the arch test pins it).
 */
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join, posix } from 'node:path';
import { extractEdges, resolveTarget } from '../arch/scan.ts';
import type { ImpactMap } from './impactMap.ts';

export type BrowserRowId = 'spine' | 'L0-L6' | 'L7-L14' | 'LW' | 'LR' | 'L15' | 'selftest' | 'smoke' | 'mapLatency' | 'flight' | 'enter';

export interface BrowserRow {
  readonly id: BrowserRowId;
  /** Repo paths (a path ending `/` a directory prefix). */
  readonly areas: readonly string[];
  /** The row also exercises the spine row's areas. */
  readonly spine: boolean;
  /** The row also exercises every golden row's `src/` closure (selftest). */
  readonly goldens: boolean;
  /** The row is the union of every other row's files and `NO_BROWSER_ROW` (the smoke, which runs whole). */
  readonly union: boolean;
}

/** The bench driver runs in every leg (plan), so every bench unit's row holds it. */
const BENCH_DRIVER = 'src/ui/world/bench.ts';

const row = (id: BrowserRowId, areas: readonly string[], o: { spine?: boolean; goldens?: boolean; union?: boolean } = {}): BrowserRow => ({
  id, areas, spine: o.spine ?? false, goldens: o.goldens ?? false, union: o.union ?? false,
});

/**
 * Spec §4.3's table resolved to exact paths (the spine adds `index.html` and `public/`; plan: `flight` and `enter`).
 * Task 5 review fix: the spine adds `src/player/`, L7-L14 the edit history, paste blocks and edit latency, selftest its
 * golden job; `rowFiles` derives the rest of each row from these areas.
 */
export const BROWSER_ROWS: readonly BrowserRow[] = [
  row('spine', [
    'index.html', 'public/', 'src/main.ts', 'src/ui/world/worldPage.ts', 'src/ui/world/frameStep.ts', 'src/engine/', 'src/render/', 'src/mesh/',
    'src/workers/task.worker.ts', 'src/workers/taskHandler.ts', 'src/workers/worldJobs.ts', 'src/workers/protocol.ts',
    // Review fix: the player runs in every frame (`frameStep`'s fly and walk; its input, keymap and ray cast from the page).
    'src/player/',
  ]),
  row('L0-L6', ['src/gen/', 'src/light/', BENCH_DRIVER], { spine: true }),
  row('L7-L14', [
    'src/ui/world/applyControl.ts', 'src/ui/world/teleport.ts', 'src/engine/invalidation.ts', 'src/sim/edits.ts', 'src/sim/editLimits.ts',
    'src/workers/simHandler.ts', 'src/ui/world/editPath.ts', 'src/light/relight.ts', 'src/persist/', 'src/sim/diffStore.ts',
    'src/ui/world/autosave.ts', 'src/ui/world/clipboard.ts', 'src/ui/world/clipboardStore.ts', 'src/ui/world/pasteBatch.ts',
    'src/gen/caves/tags.ts', 'src/render/culling/', 'src/mesh/connectivity.ts', 'src/mesh/xray.ts', 'src/render/xrayPalette.ts', BENCH_DRIVER,
    // Review fix: undo's history, L12's paste blocks and the edit latency the edit legs sample.
    'src/ui/world/blockHistory.ts', 'src/ui/world/pasteBlocks.ts', 'src/ui/world/editLatency.ts',
  ], { spine: true }),
  // The whole script's first LW frame undoes L14's state, so LW also holds `applyControl` and the X-ray palette (§6.2).
  row('LW', [
    'src/mesh/fluid.ts', 'src/render/materials/', 'src/gen/fluids/', 'src/ui/world/applyControl.ts', 'src/render/xrayPalette.ts', BENCH_DRIVER,
  ], { spine: true }),
  row('LR', ['src/gen/fluids/reveal.ts', 'src/render/reveal.ts', BENCH_DRIVER], { spine: true }),
  row('L15', [
    'src/sim/', 'src/workers/simHandler.ts', 'src/workers/sim.worker.ts', 'src/engine/simClient.ts', 'src/engine/simRing.ts', 'src/mesh/fluid.ts',
    'src/world/blocks/fluidRules.ts', BENCH_DRIVER,
  ], { spine: true }),
  // `sp2aGoldens` (in the goldens' closure) is the task worker's golden job, which only the selftest page asks for: as an
  // area it keeps the golden modules out of the derived spine.
  row('selftest', ['src/ui/selftest/', 'src/engine/workerPool.ts', 'src/persist/idb.ts', 'src/metrics/sp2aGoldens.ts'], { goldens: true }),
  row('smoke', [], { union: true }),
  row('mapLatency', ['src/ui/map/', 'src/gen/map/', 'src/workers/task.worker.ts', 'src/workers/taskHandler.ts', 'src/engine/workerPool.ts']),
  row('flight', ['src/ui/world/flight.ts'], { spine: true }),
  row('enter', [BENCH_DRIVER, 'src/persist/'], { spine: true }),
];

/**
 * Bundle files no row names, by group (the smoke drives every one; `browserProblems` keeps the list complete, and
 * fails on an entry a Chrome leg or cell holds): the map tool's panels, beyond the `ui/map/**` and map-tile workers
 * spec §4.3's `mapLatency` row names; the pages no check but the smoke opens; and the world page's own UI, which only
 * `worldPage.ts` (a page hub the derived spine does not follow) mounts. A change to one selects no bench unit; the
 * milestone's whole script covers it.
 */
export const NO_BROWSER_ROW: readonly string[] = [
  // The map tool's inspector, cross-section view and the slice jobs and slice data behind them (`mapTool.ts` mounts
  // them; `mapLatency` edits a spline knot and never opens a slice).
  'src/ui/inspector/densityTab.ts', 'src/ui/inspector/editorModel.ts', 'src/ui/inspector/form.ts', 'src/ui/inspector/hoverModel.ts',
  'src/ui/inspector/inspector.css', 'src/ui/inspector/jsonEditor.ts', 'src/ui/inspector/jsonText.ts', 'src/ui/inspector/model.ts',
  'src/ui/inspector/sliceModel.ts', 'src/ui/inspector/sliceView.ts', 'src/ui/crossSection/model.ts', 'src/ui/crossSection/section.css',
  'src/ui/crossSection/section.ts', 'src/ui/crossSection/voxels.ts', 'src/metrics/crossSection.ts', 'src/workers/fieldSliceJob.ts',
  'src/workers/sliceJob.ts',
  // The map tool's parameter panel, presets tab, spline editor and biome table, with their statistics (`mapLatency`
  // drives the edits through `ui/map/perfHook.ts`, not these panels).
  'src/ui/paramPanel/controls.ts', 'src/ui/paramPanel/lints.ts', 'src/ui/paramPanel/model.ts', 'src/ui/paramPanel/panel.css',
  'src/ui/paramPanel/panel.ts', 'src/core/params/meta.ts', 'src/ui/presets/presetFile.ts', 'src/ui/presets/presets.css',
  'src/ui/presets/presetsTab.ts', 'src/core/params/presets.ts', 'src/ui/splineEditor/drawer.css', 'src/ui/splineEditor/drawer.ts',
  'src/ui/splineEditor/model.ts', 'src/ui/splineEditor/plot.ts', 'src/ui/splineEditor/shapeFile.ts', 'src/ui/splineEditor/tree.ts',
  'src/core/spline/edit.ts', 'src/core/spline/weights.ts', 'src/metrics/splineStats.ts', 'src/ui/biomeTable/model.ts',
  'src/ui/biomeTable/shares.css', 'src/ui/biomeTable/shares.ts', 'src/ui/biomeTable/table.css', 'src/ui/biomeTable/table.ts',
  'src/metrics/biomeShares.ts',
  // The noise lab (`?lab=noise`) and its statistics: a page only the smoke opens.
  'src/ui/lab/determinismPanel.ts', 'src/ui/lab/fieldView.ts', 'src/ui/lab/lab.css', 'src/ui/lab/labState.ts', 'src/ui/lab/noiseLab.ts',
  'src/ui/lab/statsPanel.ts', 'src/metrics/noiseStats.ts',
  // The spike page (`?spike=batch`) and its store worker: a page only the smoke opens.
  'src/ui/spike/spikePage.ts', 'src/ui/spike/verdict.ts', 'src/workers/spikeStore.worker.ts', 'src/workers/spikeStoreHandler.ts',
  // The worlds menu, the seed box, the panorama route (`?pano=`) and the loading screen: around a world, outside a leg's frames.
  'src/ui/worldsMenu.ts', 'src/ui/seedBox.ts', 'src/ui/world/panoramaRoute.ts', 'src/ui/loading/loadingScreen.ts', 'src/ui/loading/panoramas.ts',
  'src/ui/loading/tips.ts',
  // The world page's own UI, which only `worldPage.ts` mounts: the HUD, menus, dialogs, tools, the capability probe and
  // the DOM helpers around the measured frame (no leg's or cell's code path reaches them; the arch test checks it).
  'src/ui/hud.ts', 'src/ui/help.ts', 'src/ui/frameStats.ts', 'src/ui/capabilityReport.ts', 'src/ui/palette.ts', 'src/ui/settings.ts',
  'src/ui/settingsPanel.ts', 'src/ui/styles.css', 'src/ui/common/disposers.ts', 'src/ui/common/files.ts', 'src/ui/common/keys.ts',
  'src/ui/common/modeTip.ts', 'src/ui/common/notice.css', 'src/ui/common/notice.ts', 'src/ui/common/urlWriter.ts',
  'src/ui/world/buildHud.ts', 'src/ui/world/firstView.ts', 'src/ui/world/fogEase.ts', 'src/ui/world/frameNotice.ts',
  'src/ui/world/holdRepeat.ts', 'src/ui/world/mapOverlay.ts', 'src/ui/world/placeDialog.ts', 'src/ui/world/places.ts',
  'src/ui/world/reload.ts', 'src/ui/world/selectTool.ts', 'src/ui/world/worldLock.ts', 'src/ui/world/xrayStrip.ts',
  'src/workers/probe.worker.ts',
];

export type BenchUnit = 'L0-L6' | 'L7-L14' | 'LW' | 'LR' | 'L15';
export const BENCH_UNITS: readonly BenchUnit[] = ['L0-L6', 'L7-L14', 'LW', 'LR', 'L15'];
/** Each unit's legs, in script order (`ALL_LEGS`, `src/ui/world/bench.ts`; pinned by the arch test). */
export const BENCH_UNIT_LEGS: Readonly<Record<BenchUnit, readonly string[]>> = {
  'L0-L6': ['L0', 'L1', 'L2', 'L3', 'L4', 'L5', 'L6'],
  'L7-L14': ['L7', 'L8', 'L9', 'L10', 'L11', 'L12', 'L13', 'L14'],
  LW: ['LW'],
  LR: ['LR'],
  L15: ['L15'],
};

/** A committed cell's key whose measurement no longer stands (declared here for Task 6's `SelectReport`; Task 7 computes it). */
export interface StaleCell {
  readonly file: string;
  readonly key: string;
  readonly reason: 'fingerprint' | 'environment' | 'legacy';
}

/** The page's entry document: its `'html'` edge reaches `src/main.ts`. */
const ENTRY = 'index.html';
/**
 * The page's hubs: a row's closure never follows them (from `main.ts` or `worldPage.ts` the closure is the whole
 * bundle, spec §4.3). The spine's derivation starts at `frameStep` and the bench driver, so only these two stop it.
 */
const PAGE_HUBS: readonly string[] = ['src/main.ts', 'src/ui/world/worldPage.ts'];
/** A non-spine row's closure also stops at the frame step and the bench driver (both under every leg). */
const ROW_HUBS: readonly string[] = [...PAGE_HUBS, 'src/ui/world/frameStep.ts', BENCH_DRIVER];
/** `new URL('<dir>/', import.meta.url)` names a directory, not a module (as the map's closures). */
const namesDirectory = (spec: string): boolean => spec.endsWith('/') || /(^|\/)\.\.?$/.test(spec);
const isFile = (root: string, path: string): boolean => {
  const abs = join(root, path);
  return existsSync(abs) && statSync(abs).isFile();
};

/**
 * Process-lifetime caches, keyed by root, never invalidated: the CLI and the tests read one tree per process, and a
 * caller that changes the tree between calls needs a fresh process.
 */
const edgeMemo = new Map<string, readonly string[]>();
const bundleMemo = new Map<string, readonly string[]>();
const spineMemo = new Map<string, ReadonlySet<string>>();
const rowMemo = new Map<string, readonly string[]>();

/**
 * `p`'s one-hop code targets under `src/` on disk: every edge kind but `'type'` and `'type-import-expr'` (a
 * `'dynamic-nonliteral'` edge names no file).
 */
function srcTargets(root: string, p: string): readonly string[] {
  const key = `${root}\0${p}`;
  const known = edgeMemo.get(key);
  if (known !== undefined) return known;
  const out: string[] = [];
  for (const e of extractEdges(p, readFileSync(join(root, p), 'utf8'))) {
    if (e.kind === 'type' || e.kind === 'type-import-expr' || e.kind === 'dynamic-nonliteral') continue;
    if (e.kind === 'url' && namesDirectory(e.spec)) continue;
    const t = resolveTarget(p, e.spec, e.kind, root);
    if (t.kind === 'repo' && t.path.startsWith('src/') && isFile(root, t.path)) out.push(t.path);
  }
  edgeMemo.set(key, out);
  return out;
}

/**
 * The page bundle's files, sorted: `index.html` and the closure of its `'html'` edge to `src/main.ts` by every edge
 * kind but `'type'` and `'type-import-expr'` (value, worker, url, css; `import './x.css'` is a value edge), each a file
 * on disk under `src/`. `test/goldens.json`, which the selftest page and the lab import as data, is not followed: the
 * impact map's golden rows hold it.
 */
export function bundleFiles(root: string): readonly string[] {
  const known = bundleMemo.get(root);
  if (known !== undefined) return known;
  const seen = new Set<string>();
  const queue = isFile(root, ENTRY) ? [ENTRY] : [];
  for (const f of queue) seen.add(f);
  for (let p = queue.shift(); p !== undefined; p = queue.shift()) {
    for (const t of srcTargets(root, p)) {
      if (seen.has(t)) continue;
      seen.add(t);
      queue.push(t);
    }
  }
  const out = [...seen].sort();
  bundleMemo.set(root, out);
  return out;
}

/** The files on disk under a directory prefix (ending `/`), repo-relative. */
function filesUnder(root: string, prefix: string): string[] {
  const out: string[] = [];
  const walk = (rel: string) => {
    const abs = join(root, rel);
    if (!existsSync(abs) || !statSync(abs).isDirectory()) return;
    for (const name of readdirSync(abs).sort()) {
      const child = posix.join(rel, name);
      if (statSync(join(root, child)).isDirectory()) walk(child);
      else out.push(child);
    }
  };
  walk(prefix.slice(0, -1));
  return out;
}

/**
 * `areas` resolved to files: a `src/` path kept when the bundle holds it, a `src/` prefix expanded to the bundle's
 * files under it; any other path (`index.html`, `public/`) kept as it is on disk, a prefix expanded over its files.
 */
function expand(root: string, areas: readonly string[], into: Set<string>): void {
  const bundle = bundleFiles(root);
  const inBundle = new Set(bundle);
  for (const a of areas) {
    if (a.startsWith('src/')) {
      if (a.endsWith('/')) { for (const f of bundle) if (f.startsWith(a)) into.add(f); } else if (inBundle.has(a)) into.add(a);
    } else if (a.endsWith('/')) for (const f of filesUnder(root, a)) into.add(f);
    else if (isFile(root, a)) into.add(a);
  }
}

/**
 * Adds to `into` what `starts` reach by value edges under `src/`: a file in `stop` is never followed, and it is added
 * only when `keepStops`.
 */
function walk(root: string, starts: Iterable<string>, stop: ReadonlySet<string>, keepStops: boolean, into: Set<string>): void {
  const queue: string[] = [];
  for (const f of starts) {
    if (!f.startsWith('src/')) continue;
    into.add(f);
    if (!stop.has(f)) queue.push(f);
  }
  for (let p = queue.shift(); p !== undefined; p = queue.shift()) {
    for (const t of srcTargets(root, p)) {
      if (into.has(t)) continue;
      if (stop.has(t)) { if (keepStops) into.add(t); continue; }
      into.add(t);
      queue.push(t);
    }
  }
}

const rowById = (id: BrowserRowId): BrowserRow => {
  const r = BROWSER_ROWS.find((x) => x.id === id);
  if (r === undefined) throw new Error(`no browser row ${id}`);
  return r;
};

/**
 * The spine's files (Task 5 review fix): its areas, plus what they and the bench driver (which runs in every leg)
 * reach without passing the page (`PAGE_HUBS`), another row's declared area (the row owns it: the generator stays
 * L0-L6's, the sim L15's, spec §4.3) or a `NO_BROWSER_ROW` entry (no leg runs it). The driver itself stays in the
 * bench units' areas only.
 */
function spineFiles(root: string): ReadonlySet<string> {
  const known = spineMemo.get(root);
  if (known !== undefined) return known;
  const declared = new Set<string>();
  expand(root, rowById('spine').areas, declared);
  const owned = new Set<string>();
  for (const r of BROWSER_ROWS) if (r.id !== 'spine' && !r.union) expand(root, r.areas.filter((a) => a !== BENCH_DRIVER), owned);
  for (const f of declared) owned.delete(f);
  const noRow = new Set<string>();
  expand(root, NO_BROWSER_ROW, noRow);
  const reached = new Set<string>();
  walk(root, [...declared, BENCH_DRIVER], new Set([...PAGE_HUBS, ...owned, ...noRow]), false, reached);
  reached.delete(BENCH_DRIVER);
  const out = new Set([...declared, ...reached]);
  spineMemo.set(root, out);
  return out;
}

/**
 * A row's own files: its areas and their value closure (Task 5 review fix), cut at the page's hubs and, for a spine
 * row, at the spine's files, which it holds whole; plus the golden rows' `src/` closures when `goldens`.
 */
function ownFiles(root: string, map: ImpactMap, r: BrowserRow, into: Set<string>): void {
  if (r.id === 'spine') {
    for (const f of spineFiles(root)) into.add(f);
    expand(root, r.areas.filter((a) => !a.startsWith('src/')), into);
    return;
  }
  const areas = new Set<string>();
  expand(root, r.areas, areas);
  const spine = r.spine ? spineFiles(root) : new Set<string>();
  walk(root, areas, new Set([...ROW_HUBS, ...spine]), true, into);
  for (const f of areas) into.add(f);
  if (r.spine) ownFiles(root, map, rowById('spine'), into);
  if (r.goldens) {
    const inBundle = new Set(bundleFiles(root));
    for (const g of map.rows) {
      if (g.kind !== 'golden') continue;
      for (const f of g.closure) if (f.startsWith('src/') && inBundle.has(f)) into.add(f);
    }
  }
}

/**
 * The files a browser row exercises, sorted (the smoke: every other row's files and `NO_BROWSER_ROW`'s). Memoized by
 * root and row, as `bundleFiles`.
 */
export function rowFiles(root: string, map: ImpactMap, id: BrowserRowId): readonly string[] {
  const key = `${root}\0${id}`;
  const known = rowMemo.get(key);
  if (known !== undefined) return known;
  const r = rowById(id);
  const out = new Set<string>();
  if (r.union) {
    for (const other of BROWSER_ROWS) if (!other.union) ownFiles(root, map, other, out);
    expand(root, NO_BROWSER_ROW, out);
  } else ownFiles(root, map, r, out);
  const sorted = [...out].sort();
  rowMemo.set(key, sorted);
  return sorted;
}

/** The rows, in `BROWSER_ROWS` order, whose files hold a changed path. */
export function browserRowsHit(root: string, map: ImpactMap, changed: readonly string[]): readonly BrowserRowId[] {
  return BROWSER_ROWS.filter((r) => {
    const files = new Set(rowFiles(root, map, r.id));
    return changed.some((p) => files.has(p));
  }).map((r) => r.id);
}

const under = (areas: readonly string[], path: string): boolean => areas.some((a) => (a.endsWith('/') ? path.startsWith(a) : path === a));

/**
 * The selector's browser placement: a bundle file, a path under a row's area (an untracked new file there too), or one
 * `NO_BROWSER_ROW` names. `map` is unused: a golden closure's `src/` files are bundle files already.
 */
export function placedByBrowser(root: string, map: ImpactMap): (path: string) => boolean {
  const bundle = new Set(bundleFiles(root));
  return (path) => bundle.has(path) || BROWSER_ROWS.some((r) => under(r.areas, path)) || under(NO_BROWSER_ROW, path);
}

/**
 * What the browser map cannot place, one message per problem: `unnamed bundle file: <path>` (a bundle file no row but
 * the smoke names, and `NO_BROWSER_ROW` lacks), `leg-run NO_BROWSER_ROW entry: <path>` (an entry a spine row, so a
 * Chrome leg or cell, holds: its "no leg runs it" is false) and `missing area: <path>` (an area or a `NO_BROWSER_ROW`
 * entry the root lacks; a prefix as a directory). Empty on a complete map.
 */
export function browserProblems(root: string, map: ImpactMap): string[] {
  const problems: string[] = [];
  const named = new Set<string>();
  for (const r of BROWSER_ROWS) if (!r.union) for (const f of rowFiles(root, map, r.id)) named.add(f);
  const noRow = new Set<string>();
  expand(root, NO_BROWSER_ROW, noRow);
  for (const f of bundleFiles(root)) if (!named.has(f) && !noRow.has(f)) problems.push(`unnamed bundle file: ${f}`);
  const legRun = new Set<string>();
  for (const r of BROWSER_ROWS) if (r.id === 'spine' || r.spine) for (const f of rowFiles(root, map, r.id)) legRun.add(f);
  for (const f of [...noRow].sort()) if (legRun.has(f)) problems.push(`leg-run NO_BROWSER_ROW entry: ${f}`);
  for (const a of new Set([...BROWSER_ROWS.flatMap((r) => r.areas), ...NO_BROWSER_ROW])) {
    const abs = join(root, a);
    const ok = existsSync(abs) && (a.endsWith('/') ? statSync(abs).isDirectory() : statSync(abs).isFile());
    if (!ok) problems.push(`missing area: ${a}`);
  }
  return problems;
}
