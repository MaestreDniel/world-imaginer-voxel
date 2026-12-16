/**
 * The local selector (SP7d spec §5.4, D20): its arguments, the commands a selection prints (the sentinels with the
 * selected files, the caves files alone at 2 workers, id-scoped files by `-t`), its text output, the sentinels, and its
 * diff on temporary git repos (Review Focus 4: a deleted, a renamed and an untracked file each select something).
 */
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { afterEach, describe, expect, test } from 'vitest';
import { ROOT } from '../arch/scan';
import { BENCH_ROWS } from '../bench/gates';
import { BENCH_UNITS } from '../harness/browserMap';
import { FILE_COST } from '../harness/fileCost';
import { buildImpactMap, selectRows, type ImpactRow, type Selection } from '../harness/impactMap';
import { CAVES_FILES, SENTINEL_BENCH_ROW, SENTINEL_BENCH_UNIT, SENTINEL_UNIT_FILES } from '../harness/sentinels';
import {
  changedFiles, commandsFor, G_CLEAN, G_COMMAND, MILESTONE_COMMANDS, parseSelectArgs, reportLines, selectReport, type SelectReport,
} from '../tools/select';

const row = (key: string): ImpactRow => {
  const [kind, rest] = key.split(/:(.*)/s) as [ImpactRow['kind'], string];
  const [file, id = null] = rest.split('#');
  return { kind, key, file: file!, id, closure: new Set() };
};

const selection = (keys: readonly string[], o: Partial<Selection> = {}): Selection => ({
  full: null,
  rows: keys.map((k) => ({ row: row(k), reason: 'src/sim/permanence.ts' })),
  metricIds: new Map(),
  goldens: false,
  bench: false,
  unplaced: [],
  ...o,
});

test('parseSelectArgs', () => {
  expect(parseSelectArgs(['--base', 'abc'])).toEqual({ base: 'abc', json: false, full: false });
  expect(parseSelectArgs(['--full'])).toEqual({ base: '', json: false, full: true });
  expect(parseSelectArgs(['--base', 'abc', '--json']).json).toBe(true);
  expect(() => parseSelectArgs([])).toThrow('--base <sha> is required');
  expect(() => parseSelectArgs(['--bogus'])).toThrow('unknown argument --bogus');
});

test('commandsFor: full runs the whole H alone', () => {
  expect(commandsFor(selection([], { full: 'global trigger package.json' }))).toEqual(['npm run typecheck && npm test']);
});

test('commandsFor: typecheck, arch, one shared run with the sentinels, caves alone at 2, id-scoped files with -t', () => {
  const sel = selection(
    ['unit:test/unit/permanence.test.ts', 'unit:test/unit/cavesMetric.test.ts', 'metric:test/metrics/fluidSim.metric.ts#F1', 'metric:test/metrics/caves.metric.ts#A2'],
    { metricIds: new Map([['test/metrics/fluidSim.metric.ts', null], ['test/metrics/caves.metric.ts', ['A2']]]) },
  );
  expect(commandsFor(sel)).toEqual([
    'npm run typecheck', 'npx vitest run --project arch --maxWorkers=4',
    'npx vitest run --project unit --project integration --project integration-serial --project metrics-fast test/metrics/fluidSim.metric.ts test/unit/columnStage.test.ts test/unit/meshFluid.test.ts test/unit/permanence.test.ts test/unit/simHandler.test.ts test/unit/store.test.ts --maxWorkers=4',
    'npx vitest run --project unit test/unit/cavesMetric.test.ts --maxWorkers=2',
    "npx vitest run --project metrics-fast test/metrics/caves.metric.ts -t '^(?:A2)\\b' --maxWorkers=2",
  ]);
});

test('sentinels', () => {
  for (const f of SENTINEL_UNIT_FILES) expect(existsSync(join(ROOT, f)), f).toBe(true);
  const sum = SENTINEL_UNIT_FILES.reduce((s, f) => s + (FILE_COST[`unit:${f}`] ?? Number.NaN), 0);
  expect(sum).toBeLessThanOrEqual(60);
  expect(BENCH_ROWS as readonly string[]).toContain(SENTINEL_BENCH_ROW);
  expect(BENCH_UNITS).toContain(SENTINEL_BENCH_UNIT);
  for (const f of CAVES_FILES) expect(existsSync(join(ROOT, f)), f).toBe(true);
});

test('reportLines', () => {
  const report: SelectReport = {
    base: 'abc',
    full: null,
    changed: [{ path: 'src/sim/permanence.ts', status: 'M', oldPath: null }],
    rows: [{ key: 'unit:test/unit/permanence.test.ts', reason: 'src/sim/permanence.ts' }],
    commands: ['npm run typecheck', 'npx vitest run --project arch --maxWorkers=4'],
    goldens: G_COMMAND,
    quick: ['test/metrics/fluidSim.metric.ts'],
    bench: true,
    chromeUnits: ['L0-L6', 'L15'],
    staleCells: [],
  };
  expect(reportLines(report)).toEqual([
    'SELECT base=abc changed=1 full=no',
    'ROW unit:test/unit/permanence.test.ts <- src/sim/permanence.ts',
    'H npm run typecheck',
    'H npx vitest run --project arch --maxWorkers=4',
    // Rulings R11: the obs cache is removed by its own line (an absolute path) before G.
    `G ${G_CLEAN}`,
    `G ${G_COMMAND}`,
    'then git diff --exit-code HEAD -- test/goldens.json',
    'QUICK npx vitest run --project metrics-quick test/metrics/fluidSim.metric.ts --maxWorkers=4',
    'BENCH all',
    'CHROME L0-L6,L15',
  ]);
  expect(G_CLEAN).toBe(`rm -rf ${ROOT}/test/.cache/goldens-obs`);
  const none = reportLines({ ...report, goldens: null, quick: [], bench: false, chromeUnits: [] });
  expect(none.slice(-2)).toEqual(['BENCH none', 'CHROME none']);
  expect(none.some((l) => l.startsWith('G '))).toBe(false);
});

test('reportLines prints STALE lines', () => {
  const report: SelectReport = {
    base: 'abc', full: null, changed: [], rows: [], commands: [], goldens: null, quick: [], bench: false, chromeUnits: [],
    staleCells: [{ file: 'docs/superpowers/specs/assets/sp7c/bench-iris-chrome.json', key: 'L15', reason: 'fingerprint' }],
  };
  expect(reportLines(report).at(-1)).toBe('STALE docs/superpowers/specs/assets/sp7c/bench-iris-chrome.json L15 fingerprint');
});

test('MILESTONE_COMMANDS: full H, G, every metric file on full (caves per group at 2), the smoke, the bench, the Chrome cell', () => {
  expect(MILESTONE_COMMANDS.slice(0, 2)).toEqual(['npm run typecheck && npm test', G_COMMAND]);
  expect(MILESTONE_COMMANDS).toContain('METRICS_TIMEOUT_SCALE=3 npx vitest run --project metrics-full test/metrics/fluidSim.metric.ts --maxWorkers=4');
  for (const g of ['default', 'presets', 'biomes']) {
    expect(MILESTONE_COMMANDS).toContain(`METRICS_TIMEOUT_SCALE=3 METRICS_CAVE_GROUPS=${g} npx vitest run --project metrics-full test/metrics/caves.metric.ts --maxWorkers=2`);
  }
  expect(MILESTONE_COMMANDS.filter((c) => c.includes('metrics-full test/metrics/caves.metric.ts') && !c.includes('METRICS_CAVE_GROUPS='))).toEqual([]);
  expect(MILESTONE_COMMANDS.slice(-3)).toEqual(['node test/tools/uiSmoke.ts', 'npm run bench', 'npm run measure:chrome -- --route bench --gpu iris']);
});

describe('the diff on temporary git repos (Review Focus 4)', () => {
  const dirs: string[] = [];
  afterEach(() => {
    for (const d of dirs.splice(0)) rmSync(d, { recursive: true, force: true });
  });

  const git = (dir: string, ...args: string[]): string => {
    const r = spawnSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@t', '-c', 'commit.gpgsign=false', ...args], { cwd: dir, encoding: 'utf8' });
    if (r.status !== 0) throw new Error(`git ${args.join(' ')}: ${r.stderr}`);
    return r.stdout.trim();
  };
  const write = (dir: string, path: string, text: string) => {
    mkdirSync(dirname(join(dir, path)), { recursive: true });
    writeFileSync(join(dir, path), text);
  };

  /** A minimal tree (a unit file reading a fixture JSON through its declared data edge, and one more unit file), committed as the base. */
  function repo(): { dir: string; base: string } {
    const dir = mkdtempSync(join(tmpdir(), 'wi10-select-'));
    dirs.push(dir);
    write(dir, 'test/unit/diffCodec.test.ts', 'export const reads = 1;\n');
    write(dir, 'test/fixtures/columnDiffV1.json', '{}\n');
    write(dir, 'test/unit/old.test.ts', "import { x } from '../../src/a';\nexport const y = x + 1;\n// a body long enough to be found as a rename\n");
    write(dir, 'src/a.ts', 'export const x = 1;\n');
    git(dir, 'init', '-q');
    git(dir, 'add', '.');
    git(dir, 'commit', '-q', '-m', 'base');
    return { dir, base: git(dir, 'rev-parse', 'HEAD') };
  }
  const keys = (s: Selection) => s.rows.map((r) => r.row.key);

  test('a deleted file selects the rows whose declared data names it', () => {
    const { dir, base } = repo();
    rmSync(join(dir, 'test/fixtures/columnDiffV1.json'));
    const changed = changedFiles(dir, base);
    expect(changed).toEqual([{ path: 'test/fixtures/columnDiffV1.json', status: 'D', oldPath: null }]);
    const s = selectRows(buildImpactMap(dir), changed);
    expect(s.full).toBeNull();
    expect(keys(s)).toEqual(['unit:test/unit/diffCodec.test.ts']);
  });

  test('a renamed file selects by its new path', () => {
    const { dir, base } = repo();
    git(dir, 'mv', 'test/unit/old.test.ts', 'test/unit/new.test.ts');
    const changed = changedFiles(dir, base);
    expect(changed).toEqual([{ status: 'R', path: 'test/unit/new.test.ts', oldPath: 'test/unit/old.test.ts' }]);
    const s = selectRows(buildImpactMap(dir), changed);
    expect(s.full).toBeNull();
    expect(keys(s)).toEqual(['unit:test/unit/new.test.ts']);
  });

  test('an untracked new file is in the diff; .superpowers/ is not', () => {
    const { dir, base } = repo();
    write(dir, 'src/x.ts', 'export const z = 2;\n');
    write(dir, '.superpowers/x.md', 'notes\n');
    const changed = changedFiles(dir, base);
    expect(changed).toEqual([{ path: 'src/x.ts', status: 'A', oldPath: null }]);
    expect(selectRows(buildImpactMap(dir), changed).full).toBe('unplaceable src/x.ts');
  });

  test('a full selection from a global trigger outside the bundle selects every Chrome unit (D17)', () => {
    const { dir, base } = repo();
    write(dir, 'vite.config.ts', 'export default {};\n');
    const r = selectReport(dir, { base, json: false, full: false });
    expect(r.full).toBe('global trigger vite.config.ts');
    expect(r.chromeUnits).toEqual(BENCH_UNITS);
    expect(reportLines(r)).toContain(`CHROME ${BENCH_UNITS.join(',')}`);
  });

  test('selectReport lists the committed cells whose measurement no longer stands (D21)', () => {
    const { dir } = repo();
    write(dir, 'test/bench/noise.bench.ts', 'export const b = 1;\n');
    write(dir, 'test/baselines.json', '{}\n');
    git(dir, 'add', '.');
    git(dir, 'commit', '-q', '-m', 'the bench and its record, no provenance');
    write(dir, 'test/bench/noise.bench.ts', 'export const b = 2;\n');
    git(dir, 'commit', '-q', '-am', 'a later bench change');
    const r = selectReport(dir, { base: git(dir, 'rev-parse', 'HEAD'), json: false, full: false });
    expect(r.staleCells).toEqual([{ file: 'test/baselines.json', key: 'bench', reason: 'legacy' }]);
    expect(reportLines(r).at(-1)).toBe('STALE test/baselines.json bench legacy');
  });

  test('none silently selects nothing', () => {
    const cases: Array<(dir: string) => void> = [
      (dir) => rmSync(join(dir, 'test/fixtures/columnDiffV1.json')),
      (dir) => git(dir, 'mv', 'test/unit/old.test.ts', 'test/unit/new.test.ts'),
      (dir) => write(dir, 'src/x.ts', 'export const z = 2;\n'),
    ];
    for (const change of cases) {
      const { dir, base } = repo();
      change(dir);
      const s = selectRows(buildImpactMap(dir), changedFiles(dir, base));
      expect(s.rows.length > 0 || s.full !== null).toBe(true);
    }
  });
});

test('the CLI exits 2 on a bad base', () => {
  const r = spawnSync('node', ['test/tools/select.ts', '--base', 'not-a-sha'], { cwd: ROOT, encoding: 'utf8' });
  expect(r.status, r.stderr).toBe(2);
});
