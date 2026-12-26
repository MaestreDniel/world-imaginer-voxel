/**
 * The local selector (SP7d spec §5.4, D20): `node test/tools/select.ts --base <sha> [--json]` prints what a task's diff
 * against `<sha>` (the working tree, untracked files included) must run: the selected rows with the changed path that
 * reached each, the H commands (typecheck, arch, one shared vitest run over the selected unit, integration and
 * whole-file fast metric files plus the canaries, the caves files alone at 2 workers, id-scoped metric files by `-t`),
 * G when a golden row is selected, the quick files, the Node bench, the Chrome units and the stale committed cells
 * (D21, `staleCells`). `--full` prints the milestone pass (§5.1). Output lines:
 *
 *   SELECT base=<sha> changed=<n> full=<reason|no>
 *   ROW <key> <- <reason>
 *   H <command>                                        (each under H, one at a time)
 *   G <command>                                        (only when a golden row is selected: the cache removal, then
 *                                                       each of G's steps on its own line, one at a time)
 *   then git diff --exit-code HEAD -- test/goldens.json
 *   QUICK <command>                                    (per selected metric file; run when the task changes a metric)
 *   BENCH all|none
 *   CHROME <unit>,…|none
 *   STALE <file> <key> <reason>
 *
 * G's obs cache is removed by its own line, by absolute path, outside H (SDD rulings R11: a removal inside `sh -c` is
 * refused by the agents' harness), and G's steps follow one `G` line each (SDD rulings R18, Task 11b), so a known red in
 * one step does not hide the others' results. A changed `test/arch/**` file no row holds (but `test/arch/scan.ts` and
 * `test/arch/impactMap.test.ts`, which select everything) selects nothing beyond the always-run lines, whose arch run
 * holds it (lever E, `isDocPath` in `impactMap.ts`). Exit 0; a bad base or argument exits 2.
 *
 * Plain Node (Node built-ins and the map modules, relative imports with `.ts`), as `impactMap.ts` (spec §4.1; the
 * arch test pins it).
 */
import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { listFiles, ROOT } from '../arch/scan.ts';
import { BENCH_UNITS, browserRowsHit, placedByBrowser, staleCells, type BenchUnit, type StaleCell } from '../harness/browserMap.ts';
import { buildImpactMap, changedNewLines, selectRows, type ChangedFile, type Selection } from '../harness/impactMap.ts';
import { CAVES_FILES, SENTINEL_BENCH_UNIT, SENTINEL_UNIT_FILES } from '../harness/sentinels.ts';

export interface SelectArgs {
  readonly base: string;
  readonly json: boolean;
  readonly full: boolean;
}

/** `--base <sha>` (required unless `--full`), `--json`, `--full`; anything else throws. */
export function parseSelectArgs(argv: readonly string[]): SelectArgs {
  let base = '';
  let json = false;
  let full = false;
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i]!;
    if (a === '--json') json = true;
    else if (a === '--full') full = true;
    else if (a === '--base') {
      const v = argv[i + 1];
      if (v === undefined || v.startsWith('--')) throw new Error('--base <sha> is required');
      base = v;
      i++;
    } else throw new Error(`unknown argument ${a}`);
  }
  if (!full && base === '') throw new Error('--base <sha> is required');
  return { base, json, full };
}

/** The SDD directory is untracked, not ignored (plan): never part of a task's diff. */
const DROPPED = '.superpowers/';

function git(root: string, args: readonly string[]): string {
  const r = spawnSync('git', args, { cwd: root, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
  if (r.status !== 0) throw new Error(`git ${args.join(' ')}: ${(r.stderr ?? '').trim() || `exit ${r.status}`}`);
  return r.stdout;
}

/** `base` names a commit of `root`'s repo. */
function isCommit(root: string, base: string): boolean {
  return spawnSync('git', ['rev-parse', '--verify', '--quiet', `${base}^{commit}`], { cwd: root, encoding: 'utf8' }).status === 0;
}

/**
 * The working tree's changes against `base`: `git diff --name-status -M <base>` (staged and unstaged; a rename by its
 * new path with its old one; a type change or an unmerged path as `'M'`), plus the untracked files
 * (`git ls-files --others --exclude-standard`) as `'A'`; paths under `.superpowers/` dropped.
 */
export function changedFiles(root: string, base: string): readonly ChangedFile[] {
  const out: ChangedFile[] = [];
  const f = git(root, ['diff', '--name-status', '-M', '-z', base, '--']).split('\0');
  for (let i = 0; i < f.length - 1;) {
    const code = f[i]![0]!;
    if (code === 'R' || code === 'C') {
      const oldPath = f[i + 1]!;
      const path = f[i + 2]!;
      i += 3;
      out.push(code === 'R' ? { path, status: 'R', oldPath } : { path, status: 'A', oldPath: null });
    } else {
      const path = f[i + 1]!;
      i += 2;
      out.push({ path, status: code === 'A' || code === 'D' ? code : 'M', oldPath: null });
    }
  }
  for (const path of git(root, ['ls-files', '--others', '--exclude-standard', '-z']).split('\0')) {
    if (path !== '') out.push({ path, status: 'A', oldPath: null });
  }
  return out.filter((c) => !c.path.startsWith(DROPPED));
}

export interface SelectReport {
  readonly base: string;
  readonly full: string | null;
  readonly changed: readonly ChangedFile[];
  readonly rows: readonly { readonly key: string; readonly reason: string }[];
  readonly commands: readonly string[];
  /** G's command when a golden row is selected; null otherwise. */
  readonly goldens: string | null;
  /** The selected metric files (each runs whole on metrics-quick). */
  readonly quick: readonly string[];
  readonly bench: boolean;
  readonly chromeUnits: readonly BenchUnit[];
  readonly staleCells: readonly StaleCell[];
}

/** The whole H (the milestone's, and a full selection's). */
const FULL_H = 'npm run typecheck && npm test -- --maxWorkers=6';

/**
 * G's steps (the plan's Global Constraints; SDD rulings R8, R11): the unit and metrics-quick projects without the caves
 * files at 4 workers, then each caves file alone at 2, into one obs directory, then the merge. The `--exclude` form was
 * confirmed by Task 6 (`npx vitest list … --exclude` lists neither caves file). The cache removal is `G_CLEAN`. Printed
 * one `G` line each (SDD rulings R18, Task 11b): each runs under H whatever the one before it read, into the same obs
 * directory, so a known red in one step does not hide the others.
 */
export const G_STEPS: readonly string[] = [
  'UPDATE_GOLDENS=1 npx vitest run --project unit --project metrics-quick --maxWorkers=4 --exclude "**/caves.metric.ts" --exclude "**/cavesMetric.test.ts"',
  'UPDATE_GOLDENS=1 npx vitest run --project metrics-quick test/metrics/caves.metric.ts --maxWorkers=2',
  'UPDATE_GOLDENS=1 npx vitest run --project unit test/unit/cavesMetric.test.ts --maxWorkers=2',
  'MERGE_GOLDENS=1 npx vitest run --project arch test/arch/goldensMerge.test.ts',
];

/** G (the Global Constraints' one command): its steps chained. */
export const G_COMMAND: string = `sh -c '${G_STEPS.join(' && ')}'`;

/** G's obs cache removal, its own line before G by absolute path (SDD rulings R11). */
export const G_CLEAN: string = `rm -rf ${ROOT}/test/.cache/goldens-obs`;

/** After G: the goldens unchanged (PASS: exit 0, no output). */
const G_THEN = 'then git diff --exit-code HEAD -- test/goldens.json';

/** The caves metric's groups (`METRICS_CAVE_GROUPS`, `test/harness/caveSites.ts`), one full-tier run each at 2 workers. */
const CAVE_GROUPS = ['default', 'presets', 'biomes'] as const;

const isCaves = (file: string): boolean => CAVES_FILES.includes(file);

/** The milestone pass (spec §5.1): full H, G, every metric file on the full tier, the smoke, the Node bench, the Chrome cell. */
export const MILESTONE_COMMANDS: readonly string[] = [
  FULL_H,
  G_COMMAND,
  ...listFiles(ROOT, 'test/metrics', ['.ts'], ['test/metrics/.out']).filter((f) => f.endsWith('.metric.ts')).flatMap((f) => (isCaves(f)
    ? CAVE_GROUPS.map((g) => `METRICS_TIMEOUT_SCALE=3 METRICS_CAVE_GROUPS=${g} npx vitest run --project metrics-full ${f} --maxWorkers=2`)
    : [`METRICS_TIMEOUT_SCALE=3 npx vitest run --project metrics-full ${f} --maxWorkers=4`])),
  'node test/tools/uiSmoke.ts',
  'npm run bench',
  'npm run measure:chrome -- --route bench --gpu iris',
];

/** The vitest project a selected file runs in (a metric file on the fast tier). */
const projectOf = (file: string): string => (file.startsWith('test/unit/') ? 'unit' : file.startsWith('test/integration/') ? 'integration' : 'metrics-fast');

/**
 * The H commands of a selection: a full selection runs the whole H alone; otherwise typecheck, arch, one shared run over
 * the selected unit, integration and whole-file metric files plus `SENTINEL_UNIT_FILES` (sorted), each selected caves
 * file run whole alone at 2 workers, then each id-scoped metric file with its `-t` filter (a caves file at 2 workers).
 */
export function commandsFor(sel: Selection): readonly string[] {
  if (sel.full !== null) return [FULL_H];
  const shared = new Set<string>(SENTINEL_UNIT_FILES);
  const cavesWhole = new Set<string>();
  const scoped = new Map<string, readonly string[]>();
  for (const { row } of sel.rows) {
    if (row.kind !== 'unit' && row.kind !== 'integration' && row.kind !== 'metric') continue;
    const ids = row.kind === 'metric' ? sel.metricIds.get(row.file) ?? null : null;
    if (ids !== null) scoped.set(row.file, ids);
    else if (isCaves(row.file)) cavesWhole.add(row.file);
    else shared.add(row.file);
  }
  const out = [
    'npm run typecheck',
    'npx vitest run --project arch --maxWorkers=4',
    `npx vitest run --project unit --project integration --project integration-serial --project metrics-fast ${[...shared].sort().join(' ')} --maxWorkers=4`,
  ];
  for (const f of CAVES_FILES) if (cavesWhole.has(f)) out.push(`npx vitest run --project ${projectOf(f)} ${f} --maxWorkers=2`);
  for (const f of [...scoped.keys()].sort()) {
    out.push(`npx vitest run --project ${projectOf(f)} ${f} -t '^(?:${scoped.get(f)!.join('|')})\\b' --maxWorkers=${isCaves(f) ? 2 : 4}`);
  }
  return out;
}

/**
 * The selected bench units of a partial selection: `browserRowsHit` ∩ `BENCH_UNITS`, the sentinel unit first when any is
 * hit, the rest in order (a full selection takes every unit, `selectReport`).
 */
function chromeUnitsOf(hit: readonly string[]): readonly BenchUnit[] {
  const units = BENCH_UNITS.filter((u) => hit.includes(u));
  if (units.length === 0) return [];
  return [SENTINEL_BENCH_UNIT, ...units.filter((u) => u !== SENTINEL_BENCH_UNIT)];
}

/**
 * The report of `root`'s working tree against `args.base` (a bad base throws): `selectRows` with `test/thresholds.ts`
 * read from the working tree, its `git diff -U0` hunks' new lines, and the browser map's placement; the stale cells
 * whatever the diff.
 */
export function selectReport(root: string, args: SelectArgs): SelectReport {
  if (!isCommit(root, args.base)) throw new Error(`bad base ${args.base}`);
  const changed = changedFiles(root, args.base);
  const map = buildImpactMap(root);
  const thresholdsPath = join(root, 'test/thresholds.ts');
  const thresholdsText = existsSync(thresholdsPath) ? readFileSync(thresholdsPath, 'utf8') : undefined;
  const thresholdLines = changedNewLines(git(root, ['diff', '-U0', args.base, '--', 'test/thresholds.ts']));
  const sel = selectRows(map, changed, { thresholdsText, thresholdLines, placedByBrowser: placedByBrowser(root, map) });
  const quick = [...new Set(sel.rows.filter((r) => r.row.kind === 'metric').map((r) => r.row.file))].sort();
  return {
    base: args.base,
    full: sel.full,
    changed,
    rows: sel.rows.map(({ row, reason }) => ({ key: row.key, reason })),
    commands: commandsFor(sel),
    goldens: sel.goldens ? G_COMMAND : null,
    quick,
    bench: sel.bench,
    // A full selection (a global trigger, an unplaceable file) selects every Chrome unit too (spec D17).
    chromeUnits: sel.full !== null ? [...BENCH_UNITS] : chromeUnitsOf(browserRowsHit(root, map, changed.map((c) => c.path))),
    // D21: the committed cells whose fingerprint or environment moved (or, without provenance, whose files changed).
    staleCells: staleCells(root, map),
  };
}

/** G's lines: the cache removal, each of G's steps, then the goldens check. */
const gLines = (): string[] => [`G ${G_CLEAN}`, ...G_STEPS.map((c) => `G ${c}`), G_THEN];

/** The report's text output, one string per line (the module comment's format). */
export function reportLines(r: SelectReport): readonly string[] {
  return [
    `SELECT base=${r.base} changed=${r.changed.length} full=${r.full ?? 'no'}`,
    ...r.rows.map((x) => `ROW ${x.key} <- ${x.reason}`),
    ...r.commands.map((c) => `H ${c}`),
    ...(r.goldens === null ? [] : gLines()),
    ...r.quick.map((f) => `QUICK npx vitest run --project metrics-quick ${f} --maxWorkers=${isCaves(f) ? 2 : 4}`),
    `BENCH ${r.bench ? 'all' : 'none'}`,
    `CHROME ${r.chromeUnits.length === 0 ? 'none' : r.chromeUnits.join(',')}`,
    ...r.staleCells.map((s) => `STALE ${s.file} ${s.key} ${s.reason}`),
  ];
}

/** H runs one executable: a command led by an env assignment prints as `H env VAR=1 …` (the Global Constraints). */
const hLine = (c: string): string => `H ${/^[A-Z_][A-Z0-9_]*=/.test(c) ? `env ${c}` : c}`;

/** The milestone pass's lines (`--full`): G's with its removal and check, every other command as `H`. */
export function milestoneLines(): readonly string[] {
  return MILESTONE_COMMANDS.flatMap((c) => (c === G_COMMAND ? gLines() : [hLine(c)]));
}

function main(argv: readonly string[]): number {
  let args: SelectArgs;
  try {
    args = parseSelectArgs(argv);
  } catch (e) {
    console.error(`select: ${(e as Error).message}`);
    return 2;
  }
  if (args.full) {
    console.log(args.json ? JSON.stringify({ milestone: MILESTONE_COMMANDS }, null, 2) : milestoneLines().join('\n'));
    return 0;
  }
  if (!isCommit(ROOT, args.base)) {
    console.error(`select: bad base ${args.base}`);
    return 2;
  }
  const report = selectReport(ROOT, args);
  console.log(args.json ? JSON.stringify(report, null, 2) : reportLines(report).join('\n'));
  return 0;
}

if (process.argv[1] !== undefined && import.meta.url === pathToFileURL(process.argv[1]).href) process.exitCode = main(process.argv.slice(2));
