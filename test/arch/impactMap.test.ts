/**
 * The impact map's import rules (SP7d spec §4.2, D18). Three hub edges are cut into leaf modules, so `protocol`,
 * `persist`, `ui/world` and the PNG harness stop reaching the sim, the task handler and the cross-section UI through
 * a constant or a palette; a leaf imports nothing but other leaves and the prefixes `LEAVES` allows it. The map's own
 * modules stay loadable by plain Node (spec §4.1, "Dependency-free"). The map is complete (D16, D18): every check has
 * a row, every data read under `test/**` and every bundled entry is declared, every declared path exists. The browser
 * map is complete (D19): every file the page bundle reaches is named, every area exists, the bench units cover the legs.
 */
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, test } from 'vitest';
import { ALL_LEGS } from '../../src/ui/world/bench';
import { BENCH_UNIT_LEGS, BENCH_UNITS, browserProblems, bundleFiles, rowFiles } from '../harness/browserMap';
import { BUNDLE_EDGES, buildImpactMap, DATA_EDGES, JS_EXTS, mapProblems, namesDirectory, scanDataReads, selectRows } from '../harness/impactMap';
import { blankJs, extractEdges, listFiles, resolveTarget, ROOT } from './scan';

/**
 * Each leaf → the path prefixes its value closure may reach besides itself and other leaves. `voxelPalette.ts` may also
 * reach the block registry and the flat-colour table (plan: spec §4.2's rule names only `core/` constants; `voxelRgb`
 * needs `REGISTRY` and the flat colours, which import nothing of the sim, UI or workers).
 */
const LEAVES: Readonly<Record<string, readonly string[]>> = {
  'src/sim/editLimits.ts': [],
  'src/sim/simLimits.ts': [],
  'src/workers/workerLimits.ts': [],
  'src/ui/crossSection/voxelPalette.ts': ['src/core/', 'src/textures/flatColors.ts', 'src/world/blocks/'],
};

/**
 * The modules plain Node loads before `npm ci` (spec §4.1, "Dependency-free"): they import only Node built-ins and each
 * other, with `.ts` on every relative specifier (Task 6 appends `sentinels.ts` and the selector, `test/tools/select.ts`).
 */
const PLAIN_NODE = [
  'test/harness/impactMap.ts', 'test/harness/metricCalls.ts', 'test/harness/browserMap.ts', 'test/arch/scan.ts', 'test/harness/sentinels.ts',
  'test/tools/select.ts',
];

/** The shader modules, imported without `.ts` (`'./glsl/water.glsl'`). */
const SHADERS = ['common', 'packing', 'sky', 'terrain', 'water', 'xray'].map((n) => `src/render/materials/glsl/${n}.glsl.ts`);

const MAP = buildImpactMap(ROOT);
const PROBLEMS = mapProblems(ROOT);
const BROWSER_PROBLEMS = browserProblems(ROOT, MAP);

/** The resolved repo targets of `from`'s non-type edges, one hop. */
function valueTargets(from: string): string[] {
  const out: string[] = [];
  for (const e of extractEdges(from, readFileSync(join(ROOT, from), 'utf8'))) {
    if (e.kind === 'type' || e.kind === 'type-import-expr') continue;
    const t = resolveTarget(from, e.spec, e.kind, ROOT);
    if (t.kind === 'repo') out.push(t.path);
  }
  return out;
}

test('leaves stay leaves (SP7d D18)', () => {
  for (const [leaf, prefixes] of Object.entries(LEAVES)) {
    expect(existsSync(join(ROOT, leaf)), `${leaf} exists`).toBe(true);
    const outside = [...MAP.closureOf(leaf)].filter((f) => f !== leaf && !(f in LEAVES) && !prefixes.some((p) => f.startsWith(p)));
    expect(outside, leaf).toEqual([]);
  }
});

test('the three hub edges stay cut (SP7d D18)', () => {
  const cut: ReadonlyArray<readonly [string, string]> = [
    ['src/workers/protocol.ts', 'src/sim/edits.ts'], ['src/persist/saves.ts', 'src/sim/edits.ts'],
    ['src/ui/world/blockHistory.ts', 'src/sim/edits.ts'], ['src/ui/world/pasteBatch.ts', 'src/sim/edits.ts'],
    ['test/harness/nodeWorker.ts', 'src/workers/taskHandler.ts'], ['test/harness/png.ts', 'src/ui/crossSection/voxels.ts'],
  ];
  for (const [from, to] of cut) expect(valueTargets(from), `${from} → ${to}`).not.toContain(to);
});

test('the sentinel bands stay outside the Node bench\'s closure (SP7d rulings R39)', () => {
  // The `bench` key fingerprints noise.bench.ts' closure (`browserMap.ts`' `keyFiles`), so a band edit there would
  // re-stale P1's cells (`sim-tick.json`, `test/baselines.json`); the bands live in their own data module, which only
  // `measureChrome.ts` and the tests import.
  const BANDS = 'test/harness/benchUnitBands.ts';
  expect(existsSync(join(ROOT, BANDS)), `${BANDS} exists`).toBe(true);
  expect(MAP.closureOf('test/tools/measureChrome.ts').has(BANDS)).toBe(true);
  const bench = MAP.closureOf('test/bench/noise.bench.ts');
  expect(bench.has(BANDS)).toBe(false);
  const definers = [...bench].filter((f) => f.endsWith('.ts') && existsSync(join(ROOT, f)))
    .filter((f) => /\bexport const BENCH_UNIT_BANDS\b/.test(readFileSync(join(ROOT, f), 'utf8')));
  expect(definers).toEqual([]);
});

test('the map modules import only Node built-ins and each other (SP7d §4.1)', () => {
  const problems: string[] = [];
  for (const file of PLAIN_NODE) {
    for (const e of extractEdges(file, readFileSync(join(ROOT, file), 'utf8'))) {
      // A `new URL('<dir>/', import.meta.url)` names a directory (the root), not a module (the map's own rule).
      if (e.kind === 'url' && namesDirectory(e.spec)) continue;
      const t = resolveTarget(file, e.spec, e.kind, ROOT);
      if (t.kind !== 'builtin' && !(t.kind === 'repo' && PLAIN_NODE.includes(t.path))) problems.push(`${file}:${e.line} ${e.kind} '${e.spec}'`);
      if (e.spec.startsWith('.') && !e.spec.endsWith('.ts')) problems.push(`${file}:${e.line} '${e.spec}' has no .ts extension`);
    }
  }
  expect(problems).toEqual([]);
});

test('every check that imports code has a row (SP7d D16)', () => {
  expect(PROBLEMS.filter((p) => p.startsWith('no row: '))).toEqual([]);
});

test('every data read under test/** is declared (SP7d D18)', () => {
  expect(PROBLEMS.filter((p) => p.startsWith('undeclared data read: ') || p.startsWith('declared path missing: '))).toEqual([]);
  // A declared reader is a file of the repo (a stale key would declare nothing).
  expect([...Object.keys(DATA_EDGES), ...Object.keys(BUNDLE_EDGES)].filter((f) => !existsSync(join(ROOT, f)))).toEqual([]);
});

test('every bundled entry is declared (SP7d D18)', () => {
  expect(PROBLEMS.filter((p) => p.startsWith('undeclared bundle entry: '))).toEqual([]);
});

test('a directory-read reader declares every `.json` literal it opens (SP7d D18)', () => {
  // Plan: a directory read is declared by its prefix or by exact files under it, so each `'<name>.json'` the reader
  // names is declared under every scanned directory that holds it (names held by none, as records it writes, are not
  // opened there).
  const covered = (reader: string, path: string) => (DATA_EDGES[reader] ?? []).some((d) => d === path || (d.endsWith('/') && path.startsWith(d)));
  const problems: string[] = [];
  for (const file of listFiles(ROOT, 'test', JS_EXTS, ['test/.cache', 'test/metrics/.out', 'test/arch/fixtures'])) {
    const dirs = scanDataReads(ROOT, file).filter((p) => p.endsWith('/'));
    if (dirs.length === 0) continue;
    const code = blankJs(readFileSync(join(ROOT, file), 'utf8'), { strings: false });
    const names = new Set([...code.matchAll(/(['"`])([\w.-]+\.json)\1/g)].map((m) => m[2]!));
    for (const name of names) {
      for (const dir of dirs) {
        if (existsSync(join(ROOT, dir, name)) && !covered(file, `${dir}${name}`)) problems.push(`${file} → ${dir}${name}`);
      }
    }
  }
  expect(problems).toEqual([]);
});

test('every file the page bundle reaches is named by a browser row or NO_BROWSER_ROW (SP7d D19)', () => {
  expect(BROWSER_PROBLEMS.filter((p) => p.startsWith('unnamed bundle file: '))).toEqual([]);
});

test('no Chrome leg or cell runs a NO_BROWSER_ROW entry (SP7d D19)', () => {
  expect(BROWSER_PROBLEMS.filter((p) => p.startsWith('leg-run NO_BROWSER_ROW entry: '))).toEqual([]);
});

test('every browser area exists (SP7d D19)', () => {
  expect(BROWSER_PROBLEMS.filter((p) => p.startsWith('missing area: '))).toEqual([]);
});

test('the bench units cover ALL_LEGS once each, in script order (SP7d D19)', () => {
  expect(BENCH_UNITS.flatMap((u) => BENCH_UNIT_LEGS[u])).toEqual(ALL_LEGS.map((l) => l.name));
});

test('the shaders are in the page\'s bundle, in every Chrome unit and in their tests\' closures', () => {
  for (const f of SHADERS) {
    expect(bundleFiles(ROOT), f).toContain(f);
    for (const unit of BENCH_UNITS) expect(rowFiles(ROOT, MAP, unit), `${unit} ${f}`).toContain(f);
  }
  // `packing.test.ts` imports only `packing.glsl`, which imports no other shader; the other two reach all six by `materials/index.ts`.
  const readers = { water: ['materials', 'nightVision'], packing: ['materials', 'packing', 'nightVision'] };
  for (const [shader, tests] of Object.entries(readers)) {
    const keys = selectRows(MAP, [{ path: `src/render/materials/glsl/${shader}.glsl.ts`, status: 'M', oldPath: null }]).rows.map((r) => r.row.key);
    for (const t of tests) expect(keys, `${shader} → ${t}`).toContain(`unit:test/unit/${t}.test.ts`);
  }
});
