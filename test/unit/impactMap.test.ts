/**
 * The derived impact map (SP7d spec §4.1-§4.2, D16-D18): one row per unit file, integration file, metric id, golden
 * file and the Node bench; closures over non-type imports (worker edges included) plus the declared data and bundle
 * edges; global triggers; `test/thresholds.ts` edits scoped per metric id by their hunks; the scans the completeness
 * check reads. Fixture repos are temporary trees; the rest reads the repo itself.
 */
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { afterEach, describe, expect, test } from 'vitest';
import { hex64 } from '../../src/core/hash';
import { ROOT } from '../arch/scan';
import { BENCH_UNITS, browserRowsHit, bundleFiles, cellProvenance, COMMITTED_CELLS, placedByBrowser, rowFiles, staleCells, type CellProvenance } from '../harness/browserMap';
import { srcKeyOf } from '../harness/cache';
import {
  buildImpactMap, changedNewLines, DATA_EDGES, isDocPath, mapProblems, scanBundleEntries, scanDataReads, selectRows, srcFingerprint,
  RECORDED_METRIC_FILES, thresholdIdRanges, thresholdIdsOfLines, type ChangedFile,
} from '../harness/impactMap';
import { findMetricCalls as viaMetric } from '../harness/metric';
import { findMetricCalls } from '../harness/metricCalls';

const fixtures: string[] = [];
afterEach(() => {
  for (const dir of fixtures.splice(0)) rmSync(dir, { recursive: true, force: true });
});

/** A temporary repo holding `files` (path → text). */
function fixture(files: Readonly<Record<string, string>>): string {
  const root = mkdtempSync(join(tmpdir(), 'wi10-map-'));
  fixtures.push(root);
  for (const [path, text] of Object.entries(files)) {
    mkdirSync(dirname(join(root, path)), { recursive: true });
    writeFileSync(join(root, path), text);
  }
  return root;
}

const M = (path: string): ChangedFile => ({ path, status: 'M', oldPath: null });
const THRESHOLDS_TEXT = readFileSync(join(ROOT, 'test/thresholds.ts'), 'utf8');
const C7_LINE = THRESHOLDS_TEXT.split('\n').findIndex((l) => l.startsWith('  C7: {')) + 1;

describe('the map on the repo', () => {
  const map = buildImpactMap(ROOT);
  const keys = new Set(map.rows.map((r) => r.key));

  test('one row per unit, integration, metric id, golden file and the bench (SP7d D16)', () => {
    for (const key of [
      'unit:test/unit/store.test.ts', 'integration:test/integration/edit.test.ts', 'metric:test/metrics/caves.metric.ts#A2',
      'golden:test/unit/goldens.sp1.test.ts', 'golden:test/metrics/region.metric.ts', 'bench:test/bench/noise.bench.ts',
    ]) expect(keys.has(key), key).toBe(true);
    expect([...keys].filter((k) => k.endsWith('test/harness/goldens.ts'))).toEqual([]);
    const pairs = new Set(findMetricCalls(ROOT).map((c) => `${c.file}#${c.id}`));
    expect(map.rows.filter((r) => r.kind === 'metric' && r.id !== null).length).toBe(pairs.size);
  });

  test('a metric file that only records has one row, the whole file\'s: a change under it selects it (SP8b1 §8, B5\'s lake windows)', () => {
    expect(map.rows.filter((r) => r.kind === 'metric' && r.id === null).map((r) => r.file)).toEqual(RECORDED_METRIC_FILES);
    const calls = new Set(findMetricCalls(ROOT).map((c) => c.file));
    for (const f of RECORDED_METRIC_FILES) {
      expect(calls.has(f), f).toBe(false);
      for (const path of [f, 'src/gen/column/lakes.ts', 'test/harness/regionWorker.ts']) {
        const s = selectRows(map, [M(path)]);
        expect(s.full, path).toBeNull();
        expect(s.rows.some((r) => r.row.key === `metric:${f}`), path).toBe(true);
        expect(s.metricIds.get(f), path).toBeNull();
      }
    }
  });

  test('the cut hub edges stay out of the closures (SP7d D18)', () => {
    expect(map.closureOf('test/harness/png.ts').has('src/ui/crossSection/voxels.ts')).toBe(false);
    expect(map.closureOf('src/workers/protocol.ts').has('src/sim/edits.ts')).toBe(false);
    expect(map.closureOf('test/harness/nodeWorker.ts').has('src/workers/taskHandler.ts')).toBe(false);
  });

  test('a source change selects the rows whose closure holds it', () => {
    const s = selectRows(map, [M('src/sim/permanence.ts')]);
    expect(s.full).toBeNull();
    expect(s.rows.find((r) => r.row.key === 'unit:test/unit/permanence.test.ts')?.reason).toBe('src/sim/permanence.ts');
    expect(s.rows.filter((r) => r.row.key.startsWith('metric:test/metrics/terrain.metric.ts'))).toEqual([]);
  });

  test('a global trigger selects everything', () => {
    const s = selectRows(map, [M('src/core/constants.ts')]);
    expect(s.full).toBe('global trigger src/core/constants.ts');
    expect(s.goldens).toBe(true);
    expect(s.bench).toBe(true);
  });

  test('docs and no-row paths select nothing; an unknown path selects everything', () => {
    const docs = selectRows(map, [M('docs/superpowers/specs/2026-12-15-sp7d-water-simple-measure-design.md')]);
    expect(docs.full).toBeNull();
    expect(docs.rows).toEqual([]);
    const vercel = selectRows(map, [M('vercel.json')]);
    expect(vercel.rows).toEqual([]);
    expect(vercel.full).toBeNull();
    const unknown = selectRows(map, [M('scripts/unknown.sh')]);
    expect(unknown.full).toBe('unplaceable scripts/unknown.sh');
    expect(unknown.unplaced).toEqual(['scripts/unknown.sh']);
  });

  test('a scoped threshold edit selects its id and the rows that read THRESHOLDS; an unscoped one everything', () => {
    const scoped = selectRows(map, [M('test/thresholds.ts')], { thresholdsText: THRESHOLDS_TEXT, thresholdLines: [C7_LINE] });
    expect(scoped.full).toBeNull();
    expect(scoped.metricIds.get('test/metrics/caves.metric.ts')).toEqual(['C7']);
    const metricRows = scoped.rows.filter((r) => r.row.kind === 'metric');
    expect(metricRows.length).toBeGreaterThan(0);
    for (const r of metricRows) expect(r.row.id, r.row.key).toBe('C7');
    expect(scoped.rows.some((r) => r.row.key === 'unit:test/unit/biomeTableModel.test.ts')).toBe(true);
    // shards.test.ts runs CI's self-test, whose thresholds case reads the live test/thresholds.ts (SP7d Task 27a review I-1).
    expect(scoped.rows.some((r) => r.row.key === 'unit:test/unit/shards.test.ts')).toBe(true);
    const unscoped = selectRows(map, [M('test/thresholds.ts')], { thresholdsText: THRESHOLDS_TEXT, thresholdLines: [1] });
    expect(unscoped.full).toBe('unscoped test/thresholds.ts line 1');
    const noLines = selectRows(map, [M('test/thresholds.ts')], { thresholdsText: THRESHOLDS_TEXT, thresholdLines: [] });
    expect(noLines.full).toBe('unscoped test/thresholds.ts (no hunk lines)');
  });

  // SP7d Task 27a (whole-branch review selector-ci-3, -5): fileCost.test.ts checks that every FILE_COST key, the unit
  // files' included, names a file on disk; shards.test.ts lists test/integration/ for trial B′'s partition. Both reads
  // are dynamic, so their data edges are declared.
  test('a deleted or renamed unit file selects fileCost.test.ts; an integration file selects shards.test.ts', () => {
    const del = selectRows(map, [{ path: 'test/unit/hash.test.ts', status: 'D', oldPath: null }]);
    expect(del.full).toBeNull();
    expect(del.rows.map((r) => r.row.key)).toContain('unit:test/unit/fileCost.test.ts');
    const renamed = selectRows(map, [{ path: 'test/unit/hash2.test.ts', status: 'R', oldPath: 'test/unit/hash.test.ts' }]);
    expect(renamed.rows.map((r) => r.row.key)).toContain('unit:test/unit/fileCost.test.ts');
    const integration = selectRows(map, [M('test/integration/edit.test.ts')]);
    expect(integration.full).toBeNull();
    expect(integration.rows.map((r) => r.row.key)).toContain('unit:test/unit/shards.test.ts');
  });

  test('a generator change selects the goldens', () => {
    expect(selectRows(map, [M('src/gen/column/columnStage.ts')]).goldens).toBe(true);
  });
});

describe('closures on fixture repos', () => {
  test('a closure follows value and worker edges and skips type-only imports', () => {
    const root = fixture({
      'test/unit/a.test.ts': [
        "import { b } from '../../src/b';",
        "import type { C } from '../../src/c';",
        "const w = new Worker(new URL('../../src/d.ts', import.meta.url));",
        'export const x: C = b(w);',
      ].join('\n'),
      'src/b.ts': 'export const b = (w: unknown) => w;',
      'src/c.ts': 'export type C = unknown;',
      'src/d.ts': 'export {};',
    });
    const closure = buildImpactMap(root).closureOf('test/unit/a.test.ts');
    expect(closure.has('src/b.ts')).toBe(true);
    expect(closure.has('src/d.ts')).toBe(true);
    expect(closure.has('src/c.ts')).toBe(false);
  });

  test('a dynamic non-literal import makes the row wide', () => {
    const root = fixture({ 'test/unit/dyn.test.ts': 'const name = process.argv[2]!;\nexport const m = await import(name);\n' });
    const row = buildImpactMap(root).rows.find((r) => r.key === 'unit:test/unit/dyn.test.ts');
    expect(row?.closure.has('src/anything.ts')).toBe(true);
  });

  test('a wide row is selected by every code path, by no docs path, and places nothing', () => {
    const root = fixture({ 'test/unit/dyn.test.ts': 'const name = process.argv[2]!;\nexport const m = await import(name);\n' });
    const map = buildImpactMap(root);
    const code = selectRows(map, [M('src/x.ts')]);
    expect(code.full).toBe('unplaceable src/x.ts');
    expect(code.unplaced).toEqual(['src/x.ts']);
    const placed = selectRows(map, [M('src/x.ts')], { placedByBrowser: (p) => p === 'src/x.ts' });
    expect(placed.full).toBeNull();
    expect(placed.rows.map((r) => `${r.row.key} ${r.reason}`)).toEqual(['unit:test/unit/dyn.test.ts src/x.ts']);
    expect(selectRows(map, [M('docs/a.md'), M('vercel.json')]).rows).toEqual([]);
  });
});

describe('threshold scopes', () => {
  test('threshold ranges by id', () => {
    const T = ['export const THRESHOLDS = {', '  // A1 note', '  A1: { dryShare: { min: 0.4, activeFrom: \'SP7a\' } },', '  // A2 note 1', '  // A2 note 2', '  A2: {', '    unsupported: { max: 0.001, activeFrom: \'SP7a\' },', '  },', '};'].join('\n');
    expect(thresholdIdRanges(T)).toEqual([{ id: 'A1', from: 2, to: 3 }, { id: 'A2', from: 4, to: 8 }]);
    expect(thresholdIdsOfLines(T, [7])).toEqual(['A2']);
    expect(thresholdIdsOfLines(T, [3, 7])).toEqual(['A1', 'A2']);
    expect(thresholdIdsOfLines(T, [1])).toBeNull();
    expect(thresholdIdsOfLines(THRESHOLDS_TEXT, [C7_LINE])).toEqual(['C7']);
  });

  test('changedNewLines', () => {
    expect(changedNewLines('@@ -3,0 +4,2 @@\n+a\n+b\n@@ -10,1 +11,0 @@\n-c')).toEqual([4, 5, 11, 12]);
  });
});

describe('data and bundle edges (SP7d D18)', () => {
  const map = buildImpactMap(ROOT);
  const keysOf = (s: ReturnType<typeof selectRows>) => new Set(s.rows.map((r) => r.row.key));

  test('scanDataReads resolves relative, root and prefix reads and skips comments', () => {
    const root = fixture({
      'test/unit/r.test.ts': [
        "const ROOT_DIR = '/';",
        "const name = 'a.json';",
        "readFileSync(new URL('../goldens.json', import.meta.url));",
        'readFileSync(`${ROOT_DIR}docs/superpowers/specs/assets/sp7c/sim-tick.json`);',
        'existsSync(`${ROOT_DIR}docs/superpowers/specs/assets/sp6b/${name}`);',
        "readFileSync(new URL('../../src/ui/world/worldPage.ts', import.meta.url));",
        "// readFileSync('test/baselines.json')",
        "readFileSync('test/fixtures/missing.json');",
      ].join('\n'),
      'test/goldens.json': '{}',
      'test/baselines.json': '{}',
      'docs/superpowers/specs/assets/sp7c/sim-tick.json': '{}',
      'docs/superpowers/specs/assets/sp6b/a.json': '{}',
      'src/ui/world/worldPage.ts': 'export {};',
    });
    expect(scanDataReads(root, 'test/unit/r.test.ts')).toEqual([
      'docs/superpowers/specs/assets/sp6b/', 'docs/superpowers/specs/assets/sp7c/sim-tick.json', 'src/ui/world/worldPage.ts',
      'test/goldens.json',
    ]);
  });

  test('scanBundleEntries reads entry literals and the default entry\'s call sites, not comments', () => {
    const root = fixture({
      'test/harness/a.ts': "export const p = buildNodeTaskWorker(dir, { entry: 'test/harness/regionWorker.ts' });\n",
      'test/harness/b.ts': "export const p = buildNodeTaskWorker('x');\n",
      'test/harness/c.ts': "/**\n * {entry: 'test/harness/fuzzWorker.ts'}\n */\nexport {};\n",
    });
    expect(scanBundleEntries(root, 'test/harness/a.ts')).toEqual(['test/harness/regionWorker.ts']);
    expect(scanBundleEntries(root, 'test/harness/b.ts')).toEqual(['src/workers/taskHandler.ts']);
    expect(scanBundleEntries(root, 'test/harness/c.ts')).toEqual([]);
  });

  test('a data edge selects its readers; a deleted asset selects them too', () => {
    const asset = 'docs/superpowers/specs/assets/sp7e/sim-tick.json';
    // F2.tickP95Ms reads it (SP7d Task 21c: F2's tests in fluidSimF2.metric.ts; SP7e Task 55: re-recorded into assets/sp7e/); F1 and F3 do not.
    const fluidSim = map.rows.filter((r) => r.key.startsWith('metric:test/metrics/fluidSimF2.metric.ts#')).map((r) => r.key);
    expect(fluidSim.length).toBeGreaterThan(0);
    for (const status of ['M', 'D'] as const) {
      const s = selectRows(map, [{ path: asset, status, oldPath: null }]);
      expect(s.full, status).toBeNull();
      const keys = keysOf(s);
      for (const key of [...fluidSim, 'bench:test/bench/noise.bench.ts']) expect(keys.has(key), `${status} ${key}`).toBe(true);
      expect(keys.has('metric:test/metrics/fluidSim.metric.ts#F1'), status).toBe(false);
      expect([...keys].filter((k) => k.startsWith('metric:test/metrics/g1.metric.ts#')), status).toEqual([]);
    }
    const goldens = selectRows(map, [M('test/goldens.json')]);
    const goldenRows = map.rows.filter((r) => r.kind === 'golden');
    expect(goldenRows.length).toBeGreaterThan(0);
    for (const r of goldenRows) expect(keysOf(goldens).has(r.key), r.key).toBe(true);
    expect(goldens.goldens).toBe(true);
    expect(selectRows(map, [M('test/thresholds.lock.json')]).full).toBeNull();
    // The arch project reads the textures' lock, and always runs; the gallery's page shows it, so its test is selected (SP8a spec §8).
    const textures = selectRows(map, [M('test/textures.lock.json')]);
    expect(textures.full).toBeNull();
    expect([...keysOf(textures)]).toEqual(['unit:test/unit/gallery.test.ts']);
    // A unit file reads the sounds' lock (SP8c1 spec §8.1).
    const sounds = selectRows(map, [M('test/sounds.lock.json')]);
    expect(sounds.full).toBeNull();
    expect(keysOf(sounds).has('unit:test/unit/soundLock.test.ts')).toBe(true);
  });

  test('a bundle edge reaches the bundled entry\'s closure', () => {
    expect(map.closureOf('test/harness/region.ts').has('test/harness/regionWorker.ts')).toBe(true);
    expect(map.closureOf('test/integration/streaming.test.ts').has('src/workers/taskHandler.ts')).toBe(true);
    // Its only path to the task handler is the default entry of its `buildNodeTaskWorker('taskHandler')` call.
    expect(map.closureOf('test/integration/twoWorkers.test.ts').has('src/workers/taskHandler.ts')).toBe(true);
    expect(map.closureOf('test/harness/nodeWorker.ts').has('src/workers/taskHandler.ts')).toBe(false);
    expect(map.closureOf('test/harness/caveSites.ts').has('src/workers/taskHandler.ts'))
      .toBe(map.closureOf('test/harness/caveRegionWorker.ts').has('src/workers/taskHandler.ts'));
  });

  test('mapProblems names each kind', () => {
    const reader = 'test/metrics/fluidSimF2.metric.ts';
    const declared = DATA_EDGES[reader] ?? [];
    expect(declared.length).toBeGreaterThan(0);
    const root = fixture({
      'test/unit/r.test.ts': "export const t = readFileSync(new URL('../goldens.json', import.meta.url));\n",
      'test/goldens.json': '{}',
      'test/unit/w.test.ts': "export const p = buildNodeTaskWorker('w', { entry: 'test/harness/w.ts' });\n",
      'test/harness/w.ts': 'export {};',
      [reader]: "metricTest('F1', ['a'], () => {});\n",
      'test/bench/other.bench.ts': 'export {};',
    });
    expect(mapProblems(root).sort()).toEqual([
      'no row: test/bench/other.bench.ts',
      'undeclared bundle entry: test/unit/w.test.ts → test/harness/w.ts',
      'undeclared data read: test/unit/r.test.ts → test/goldens.json',
      ...declared.map((p) => `declared path missing: ${reader} → ${p}`),
    ].sort());
  });
});

describe('the browser map (SP7d D19)', () => {
  const map = buildImpactMap(ROOT);

  test('bundleFiles starts at index.html', () => {
    const files = bundleFiles(ROOT);
    for (const f of ['index.html', 'src/main.ts', 'src/ui/world/worldPage.ts', 'src/workers/sim.worker.ts']) expect(files, f).toContain(f);
    expect(files.filter((f) => f.startsWith('test/'))).toEqual([]);
  });

  test('a sim change hits L15 and the smoke, not L0-L6', () => {
    const hit = browserRowsHit(ROOT, map, ['src/sim/fluidSim.ts']);
    expect(hit).toContain('L15');
    expect(hit).toContain('smoke');
    expect(hit).not.toContain('L0-L6');
  });

  test('a spine change hits every bench unit', () => {
    const hit = browserRowsHit(ROOT, map, ['src/ui/world/worldPage.ts']);
    for (const u of BENCH_UNITS) expect(hit, u).toContain(u);
  });

  // Review fix (Task 5): a row's files are its areas' value closure, so the modules a leg runs through select it.
  test('a generator-core change hits L0-L6 through the closure of gen and light', () => {
    expect(browserRowsHit(ROOT, map, ['src/core/noise/normal.ts'])).toContain('L0-L6');
  });

  test('modules the spine runs hit every bench unit and the flight and enter cells', () => {
    for (const p of ['src/daynight/dayNight.ts', 'src/player/fly.ts', 'src/world/store/store.ts', 'src/core/hash.ts']) {
      const hit = browserRowsHit(ROOT, map, [p]);
      for (const u of [...BENCH_UNITS, 'flight', 'enter'] as const) expect(hit, `${p} → ${u}`).toContain(u);
    }
  });

  test('the edit history, the paste blocks and the edit latency hit L7-L14', () => {
    for (const p of ['src/ui/world/blockHistory.ts', 'src/ui/world/pasteBlocks.ts', 'src/ui/world/editLatency.ts']) {
      expect(browserRowsHit(ROOT, map, [p]), p).toContain('L7-L14');
    }
  });

  test('placedByBrowser places src/main.ts and src/ui/styles.css', () => {
    const placed = placedByBrowser(ROOT, map);
    expect(placed('src/main.ts')).toBe(true);
    expect(placed('src/ui/styles.css')).toBe(true);
  });

  test('rowFiles is sorted and holds the spine for a spine row', () => {
    const files = rowFiles(ROOT, map, 'L15');
    expect(files).toContain('src/ui/world/worldPage.ts');
    expect(files).toContain('src/sim/permanence.ts');
    expect(files).toEqual([...files].sort());
  });
});

test('isDocPath keeps changes.mjs\'s rule', () => {
  for (const p of ['docs/superpowers/specs/x-design.md', 'docs/superpowers/specs/assets/sp3e/a.png', 'README.md', 'test/metrics/README.md']) {
    expect(isDocPath(p), p).toBe(true);
  }
  for (const p of ['docs/superpowers/specs/assets/sp4a/flight-iris-chrome.json', 'notes.mdx', 'docsets/a.txt', 'src/gen/terrain.ts']) {
    expect(isDocPath(p), p).toBe(false);
  }
});

test('lever E: asset JSON no metric reads, and arch pins, are docs (SP7d §7.1)', () => {
  expect(isDocPath('docs/superpowers/specs/assets/sp7c/production-check.json')).toBe(true);
  // SP7d Task 26: SP7c's sim-tick.json is no longer read (the record moved to assets/sp7d/), so it is docs.
  expect(isDocPath('docs/superpowers/specs/assets/sp7c/sim-tick.json')).toBe(true);
  // SP7f Task 23: SP7d's sim-tick.json is no longer read either (the record moved to assets/sp7f/); nor is SP7f's since
  // SP7e Task 55 (it moves to assets/sp7e/).
  expect(isDocPath('docs/superpowers/specs/assets/sp7d/sim-tick.json')).toBe(true);
  expect(isDocPath('docs/superpowers/specs/assets/sp7f/sim-tick.json')).toBe(true);
  expect(isDocPath('docs/superpowers/specs/assets/sp7e/sim-tick.json')).toBe(false);
  expect(isDocPath('docs/superpowers/specs/assets/sp7c/bench-iris-chrome.json')).toBe(false);
  // SP8a Task 25: G1 reads SP8a's four Chrome cells; the older bundle's record beside them is read by no metric.
  for (const cell of ['bench-iris-chrome', 'bench-iris-chrome-w4', 'flight-iris-chrome', 'enter-iris-chrome']) {
    expect(isDocPath(`docs/superpowers/specs/assets/sp8a/${cell}.json`), cell).toBe(false);
  }
  expect(isDocPath('docs/superpowers/specs/assets/sp8a/older-bundle.json')).toBe(true);
  expect(isDocPath('test/arch/masterSpec.test.ts')).toBe(true);
  expect(isDocPath('test/arch/rules/imports.ts')).toBe(true);
  expect(isDocPath('test/arch/scan.ts')).toBe(false);
  expect(isDocPath('test/arch/impactMap.test.ts')).toBe(false);
});

test('findMetricCalls moved unchanged', () => {
  expect(viaMetric).toBe(findMetricCalls);
});

describe('fingerprints on committed cells (SP7d D21, §6.3)', () => {
  test('srcFingerprint is srcKeyOf\'s FNV-1a 64 in hex', () => {
    const files = ['src/sim/edits.ts', 'src/core/hash.ts'];
    const fp = srcFingerprint(ROOT, files);
    expect(fp).toBe(hex64(srcKeyOf(ROOT, files)));
    expect(fp).toBe(srcFingerprint(ROOT, [...files].reverse()));
    expect(fp).toMatch(/^[0-9a-f]{16}$/);
  });

  test('cellProvenance keys every unit', () => {
    const p = cellProvenance(ROOT, buildImpactMap(ROOT), BENCH_UNITS, { renderer: null, panelHz: null });
    expect(Object.keys(p.srcFingerprint)).toEqual([...BENCH_UNITS]);
    expect(p.env.node).toBe(process.version);
    expect(p.gitSha).toMatch(/^[0-9a-f]{40}$/);
    expect([p.env.renderer, p.env.panelHz]).toEqual([null, null]);
  });

  test('COMMITTED_CELLS points each cell at the directory it is read from: the Chrome cells under assets/sp8a/ since SP8a (§9, Task 25), `sim-tick.json` under assets/sp7e/', () => {
    const SP7E = 'docs/superpowers/specs/assets/sp7e/';
    const SP8A = 'docs/superpowers/specs/assets/sp8a/';
    const files = COMMITTED_CELLS.map((c) => c.file);
    // The painted blocks stale every Chrome cell, so the four are re-measured into assets/sp8a/; the sim's record is not.
    expect(files).toEqual([
      `${SP8A}bench-iris-chrome.json`, `${SP8A}bench-iris-chrome-w4.json`, `${SP8A}flight-iris-chrome.json`, `${SP8A}enter-iris-chrome.json`,
      `${SP7E}sim-tick.json`, 'test/baselines.json',
    ]);
    for (const file of files) expect(existsSync(join(ROOT, file)), file).toBe(true);
    expect(COMMITTED_CELLS.find((c) => c.file === `${SP8A}bench-iris-chrome.json`)!.keys).toEqual(BENCH_UNITS);
    expect(COMMITTED_CELLS.find((c) => c.file === `${SP7E}sim-tick.json`)!.keys).toEqual(['bench']);
  });

  describe('staleCells on a temporary git repo', () => {
    const git = (dir: string, ...args: string[]): string => {
      const r = spawnSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@t', '-c', 'commit.gpgsign=false', ...args], { cwd: dir, encoding: 'utf8' });
      if (r.status !== 0) throw new Error(`git ${args.join(' ')}: ${r.stderr}`);
      return r.stdout.trim();
    };
    const write = (dir: string, path: string, text: string) => {
      mkdirSync(dirname(join(dir, path)), { recursive: true });
      writeFileSync(join(dir, path), text);
    };
    const CELL = 'cells/bench.json';
    const cells = [{ file: CELL, keys: ['L15'] }] as const;
    /** A page whose bundle reaches a sim file (L15's area) and a gen file (L0-L6's), committed. */
    function repo(): string {
      const dir = fixture({
        'index.html': '<script type="module" src="/src/main.ts"></script>\n',
        'src/main.ts': "import { a } from './sim/a';\nimport { g } from './gen/g';\nexport const m = a + g;\n",
        'src/sim/a.ts': 'export const a = 1;\n',
        'src/gen/g.ts': 'export const g = 2;\n',
      });
      git(dir, 'init', '-q');
      git(dir, 'add', '.');
      git(dir, 'commit', '-q', '-m', 'base');
      return dir;
    }
    /** Writes the cell (with `provenance` when given) and commits it. */
    function commitCell(dir: string, provenance: CellProvenance | null): void {
      write(dir, CELL, `${JSON.stringify(provenance === null ? { p50: 1 } : { p50: 1, provenance }, null, 2)}\n`);
      git(dir, 'add', CELL);
      git(dir, 'commit', '-q', '-m', 'cell');
    }
    const edit = (dir: string, path: string, text: string) => {
      write(dir, path, text);
      git(dir, 'commit', '-q', '-am', `edit ${path}`);
    };

    test('a provenance whose L15 fingerprint differs from HEAD\'s is stale by fingerprint', () => {
      const dir = repo();
      const map = buildImpactMap(dir);
      commitCell(dir, cellProvenance(dir, map, ['L15'], { renderer: 'r', panelHz: 240 }));
      expect(staleCells(dir, map, cells)).toEqual([]);
      edit(dir, 'src/sim/a.ts', 'export const a = 3;\n');
      expect(staleCells(dir, map, cells)).toEqual([{ file: CELL, key: 'L15', reason: 'fingerprint' }]);
    });

    test('an environment change makes every key stale; the measured fields are not compared', () => {
      const dir = repo();
      const map = buildImpactMap(dir);
      const p = cellProvenance(dir, map, ['L15', 'L0-L6'], { renderer: 'r', panelHz: 240 });
      commitCell(dir, { ...p, env: { ...p.env, renderer: 'another', panelHz: 60 } });
      const both = [{ file: CELL, keys: ['L15', 'L0-L6'] }];
      expect(staleCells(dir, map, both)).toEqual([]);
      commitCell(dir, { ...p, env: { ...p.env, kernel: 'other' } });
      expect(staleCells(dir, map, both)).toEqual([
        { file: CELL, key: 'L15', reason: 'environment' }, { file: CELL, key: 'L0-L6', reason: 'environment' },
      ]);
    });

    test('a cell without provenance is stale (legacy) once a later commit touches its key\'s files', () => {
      const dir = repo();
      const map = buildImpactMap(dir);
      commitCell(dir, null);
      edit(dir, 'src/gen/g.ts', 'export const g = 4;\n');
      expect(staleCells(dir, map, cells)).toEqual([]);
      edit(dir, 'src/sim/a.ts', 'export const a = 5;\n');
      expect(staleCells(dir, map, cells)).toEqual([{ file: CELL, key: 'L15', reason: 'legacy' }]);
    });

    test('a missing cell is not stale', () => {
      const dir = repo();
      expect(staleCells(dir, buildImpactMap(dir), cells)).toEqual([]);
    });
  });
});
