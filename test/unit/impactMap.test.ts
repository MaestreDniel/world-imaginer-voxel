/**
 * The derived impact map (SP7d spec §4.1, D16-D17): one row per unit file, integration file, metric id, golden file
 * and the Node bench; closures over non-type imports (worker edges included); global triggers; `test/thresholds.ts`
 * edits scoped per metric id by their hunks. Fixture repos are temporary trees; the rest reads the repo itself.
 */
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { afterEach, describe, expect, test } from 'vitest';
import { ROOT } from '../arch/scan';
import {
  buildImpactMap, changedNewLines, isDocPath, selectRows, thresholdIdRanges, thresholdIdsOfLines, type ChangedFile,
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
const WATER_WALL_LINE = THRESHOLDS_TEXT.split('\n').findIndex((l) => l.includes("waterWall: { max: 3.3, activeFrom: 'SP7f' },")) + 1;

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
    expect(map.rows.filter((r) => r.kind === 'metric').length).toBe(pairs.size);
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
    const scoped = selectRows(map, [M('test/thresholds.ts')], { thresholdsText: THRESHOLDS_TEXT, thresholdLines: [WATER_WALL_LINE] });
    expect(scoped.full).toBeNull();
    expect(scoped.metricIds.get('test/metrics/caves.metric.ts')).toEqual(['C7']);
    const metricRows = scoped.rows.filter((r) => r.row.kind === 'metric');
    expect(metricRows.length).toBeGreaterThan(0);
    for (const r of metricRows) expect(r.row.id, r.row.key).toBe('C7');
    expect(scoped.rows.some((r) => r.row.key === 'unit:test/unit/biomeTableModel.test.ts')).toBe(true);
    const unscoped = selectRows(map, [M('test/thresholds.ts')], { thresholdsText: THRESHOLDS_TEXT, thresholdLines: [1] });
    expect(unscoped.full).toBe('unscoped test/thresholds.ts line 1');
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
    expect(thresholdIdsOfLines(THRESHOLDS_TEXT, [WATER_WALL_LINE])).toEqual(['C7']);
  });

  test('changedNewLines', () => {
    expect(changedNewLines('@@ -3,0 +4,2 @@\n+a\n+b\n@@ -10,1 +11,0 @@\n-c')).toEqual([4, 5, 11, 12]);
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

test('findMetricCalls moved unchanged', () => {
  expect(viaMetric).toBe(findMetricCalls);
});
