/**
 * The declared browser map (SP7d spec §4.3, D19). The browser checks (selftest, the smoke, `mapLatency`, each Chrome
 * bench unit, the flight and enter cells) import nothing from `src/`: they drive the built bundle, so each names the
 * areas it exercises. `rowFiles` resolves a row's areas to the page bundle's files; `browserRowsHit` turns a diff into
 * the rows it reaches; the arch test (`browserProblems`) keeps every file the bundle reaches named by a row or by
 * `NO_BROWSER_ROW`, so a new file has to be placed.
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

/** Spec §4.3's table resolved to exact paths (the spine adds `index.html` and `public/`; plan: `flight` and `enter`). */
export const BROWSER_ROWS: readonly BrowserRow[] = [
  row('spine', [
    'index.html', 'public/', 'src/main.ts', 'src/ui/world/worldPage.ts', 'src/ui/world/frameStep.ts', 'src/engine/', 'src/render/', 'src/mesh/',
    'src/workers/task.worker.ts', 'src/workers/taskHandler.ts', 'src/workers/worldJobs.ts', 'src/workers/protocol.ts',
  ]),
  row('L0-L6', ['src/gen/', 'src/light/', BENCH_DRIVER], { spine: true }),
  row('L7-L14', [
    'src/ui/world/applyControl.ts', 'src/ui/world/teleport.ts', 'src/engine/invalidation.ts', 'src/sim/edits.ts', 'src/sim/editLimits.ts',
    'src/workers/simHandler.ts', 'src/ui/world/editPath.ts', 'src/light/relight.ts', 'src/persist/', 'src/sim/diffStore.ts',
    'src/ui/world/autosave.ts', 'src/ui/world/clipboard.ts', 'src/ui/world/clipboardStore.ts', 'src/ui/world/pasteBatch.ts',
    'src/gen/caves/tags.ts', 'src/render/culling/', 'src/mesh/connectivity.ts', 'src/mesh/xray.ts', 'src/render/xrayPalette.ts', BENCH_DRIVER,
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
  row('selftest', ['src/ui/selftest/', 'src/engine/workerPool.ts', 'src/persist/idb.ts'], { goldens: true }),
  row('smoke', [], { union: true }),
  row('mapLatency', ['src/ui/map/', 'src/gen/map/', 'src/workers/task.worker.ts', 'src/workers/taskHandler.ts', 'src/engine/workerPool.ts']),
  row('flight', ['src/ui/world/flight.ts'], { spine: true }),
  row('enter', [BENCH_DRIVER, 'src/persist/'], { spine: true }),
];

/**
 * Bundle files no row names, by group (the smoke drives every one; `browserProblems` keeps the list complete): the
 * map tool's panels, beyond the `ui/map/**` and map-tile workers spec §4.3's `mapLatency` row names; the pages no check
 * but the smoke opens; and modules the world page loads that spec §4.3's table does not name (its spine is the world
 * page, the frame step, the engine, render, mesh and the task worker), so a change to one selects no bench unit and
 * the milestone's whole script covers it.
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
  // World-page UI spec §4.3's table does not name: the HUD, menus, dialogs, tools, the capability probe and the shared
  // DOM helpers around the measured frame.
  'src/ui/hud.ts', 'src/ui/help.ts', 'src/ui/frameStats.ts', 'src/ui/capabilityReport.ts', 'src/ui/palette.ts', 'src/ui/settings.ts',
  'src/ui/settingsPanel.ts', 'src/ui/styles.css', 'src/ui/common/base64url.ts', 'src/ui/common/disposers.ts', 'src/ui/common/dom.ts',
  'src/ui/common/files.ts', 'src/ui/common/keys.ts', 'src/ui/common/modeTip.ts', 'src/ui/common/notice.css', 'src/ui/common/notice.ts',
  'src/ui/common/urlWriter.ts', 'src/ui/world/buildHud.ts', 'src/ui/world/firstView.ts', 'src/ui/world/fogEase.ts',
  'src/ui/world/frameNotice.ts', 'src/ui/world/holdRepeat.ts', 'src/ui/world/mapOverlay.ts', 'src/ui/world/modifyMode.ts',
  'src/ui/world/placeDialog.ts', 'src/ui/world/places.ts', 'src/ui/world/reload.ts', 'src/ui/world/selectTool.ts', 'src/ui/world/worldLock.ts',
  'src/ui/world/xrayStrip.ts', 'src/workers/probe.worker.ts',
  // Modules the legs run through that spec §4.3's table does not name: the player, the URL and state bounds, the edit
  // history and latency, the paste blocks, block tags, day and night, the stream score, the params migration.
  'src/player/fly.ts', 'src/player/hotbar.ts', 'src/player/input.ts', 'src/player/interaction.ts', 'src/player/keymap.ts',
  'src/player/physics.ts', 'src/player/raycast.ts', 'src/player/sprintTap.ts', 'src/player/walk.ts', 'src/ui/world/query.ts',
  'src/ui/world/stateBounds.ts', 'src/ui/world/blockHistory.ts', 'src/ui/world/editLatency.ts', 'src/ui/world/pasteBlocks.ts',
  'src/world/blocks/tags.ts', 'src/daynight/dayNight.ts', 'src/core/streamScore.ts', 'src/core/params/migrate.ts',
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
/** `new URL('<dir>/', import.meta.url)` names a directory, not a module (as the map's closures). */
const namesDirectory = (spec: string): boolean => spec.endsWith('/') || /(^|\/)\.\.?$/.test(spec);
const isFile = (root: string, path: string): boolean => {
  const abs = join(root, path);
  return existsSync(abs) && statSync(abs).isFile();
};

const bundleMemo = new Map<string, readonly string[]>();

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
    for (const e of extractEdges(p, readFileSync(join(root, p), 'utf8'))) {
      if (e.kind === 'type' || e.kind === 'type-import-expr' || e.kind === 'dynamic-nonliteral') continue;
      if (e.kind === 'url' && namesDirectory(e.spec)) continue;
      const t = resolveTarget(p, e.spec, e.kind, root);
      if (t.kind !== 'repo' || !t.path.startsWith('src/') || seen.has(t.path) || !isFile(root, t.path)) continue;
      seen.add(t.path);
      queue.push(t.path);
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

const rowById = (id: BrowserRowId): BrowserRow => {
  const r = BROWSER_ROWS.find((x) => x.id === id);
  if (r === undefined) throw new Error(`no browser row ${id}`);
  return r;
};

/** A row's own files: its areas, the spine's when `spine`, the golden rows' `src/` closures when `goldens`. */
function ownFiles(root: string, map: ImpactMap, r: BrowserRow, into: Set<string>): void {
  expand(root, r.areas, into);
  if (r.spine) expand(root, rowById('spine').areas, into);
  if (r.goldens) {
    const inBundle = new Set(bundleFiles(root));
    for (const g of map.rows) {
      if (g.kind !== 'golden') continue;
      for (const f of g.closure) if (f.startsWith('src/') && inBundle.has(f)) into.add(f);
    }
  }
}

/** The files a browser row exercises, sorted (the smoke: every other row's files and `NO_BROWSER_ROW`'s). */
export function rowFiles(root: string, map: ImpactMap, id: BrowserRowId): readonly string[] {
  const r = rowById(id);
  const out = new Set<string>();
  if (r.union) {
    for (const other of BROWSER_ROWS) if (!other.union) ownFiles(root, map, other, out);
    expand(root, NO_BROWSER_ROW, out);
  } else ownFiles(root, map, r, out);
  return [...out].sort();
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
 * the smoke names, and `NO_BROWSER_ROW` lacks) and `missing area: <path>` (an area or a `NO_BROWSER_ROW` entry the
 * root lacks; a prefix as a directory). Empty on a complete map.
 */
export function browserProblems(root: string, map: ImpactMap): string[] {
  const problems: string[] = [];
  const named = new Set<string>();
  for (const r of BROWSER_ROWS) if (!r.union) for (const f of rowFiles(root, map, r.id)) named.add(f);
  expand(root, NO_BROWSER_ROW, named);
  for (const f of bundleFiles(root)) if (!named.has(f)) problems.push(`unnamed bundle file: ${f}`);
  for (const a of new Set([...BROWSER_ROWS.flatMap((r) => r.areas), ...NO_BROWSER_ROW])) {
    const abs = join(root, a);
    const ok = existsSync(abs) && (a.endsWith('/') ? statSync(abs).isDirectory() : statSync(abs).isFile());
    if (!ok) problems.push(`missing area: ${a}`);
  }
  return problems;
}
