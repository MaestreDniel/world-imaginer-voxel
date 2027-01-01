#!/usr/bin/env node
// CI's first job: decides whether this push or pull request changes documentation only (the docs-only fast path:
// typecheck/build, unit and arch; no integration, no metrics), and which unit and metric files it must run (the
// selector, SP7d spec §7.1, D22: the impact map of `test/harness/impactMap.ts` over the diff, as the local
// `test/tools/select.ts` reads it). Loads the map modules by Node 24's type stripping, so it runs before `npm ci` (spec
// §4.1; the `changes` job sets up Node from `.nvmrc`).
//
//   node .github/scripts/changes.mjs              writes docs_only, full, selected_unit, selected_fast, selected_quick
//                                                 and quick_merge to $GITHUB_OUTPUT (stdout without it)
//   node .github/scripts/changes.mjs --self-test  checks the decision rules on sample inputs
//
// Docs are `docs/**` and `*.md` at any depth, except a JSON under `docs/superpowers/specs/assets/` that a metric reads
// (a committed measurement can be a gated input: SP4a's g1.metric.ts reads the Chrome flight JSON; the metrics'
// declared data edges say which), so a change to one runs the metrics; and `test/arch/**` but `test/arch/scan.ts` and
// `test/arch/impactMap.test.ts` (SP7d spec §7.1, lever E; `isDocPath`, now `impactMap.ts`'). Any doubt runs the full
// path and selects every file: an unknown event, a new branch (all-zero `before`), a force push, a `before` that is not
// in the clone or not an ancestor of HEAD, an empty diff, or a git error. The full pass (every file whatever the diff,
// spec §7.1) also runs for a `workflow_dispatch` with its input `full`, a `milestone/*` tag, or a push to `main` that
// is not docs-only (`fullPassReason`). Each selected list is `all` or a JSON array of repo paths; `quick_merge` is
// whether a selected metrics-quick file runs in a column slice or a region part (a shard setting a split variable,
// `shardLib.mjs`' `SPLIT_VARS`; a file such a shard runs whole is neither, `runsSplit`), so `metrics-merge` has slices or
// parts to merge.
import { execFileSync } from 'node:child_process';
import { appendFileSync, readdirSync, readFileSync } from 'node:fs';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { placedByBrowser } from '../../test/harness/browserMap.ts';
import { buildImpactMap, changedNewLines, isDocPath, selectRows } from '../../test/harness/impactMap.ts';
import { SHARDS as METRIC_SHARDS } from './metricShards.mjs';
import { runsSplit, selectedArgs, selectedShards } from './shardLib.mjs';

export { isDocPath };

/** @returns {{ docsOnly: boolean, reason: string }} */
export function decide({ files }) {
  if (files.length === 0) return { docsOnly: false, reason: 'empty diff: full path' };
  const code = files.filter((f) => !isDocPath(f));
  if (code.length > 0) return { docsOnly: false, reason: `${code.length} non-doc file(s), e.g. ${code.slice(0, 5).join(', ')}` };
  return { docsOnly: true, reason: `${files.length} doc file(s) only` };
}

/**
 * The base to diff HEAD against, or null for the full path. `git` is `(args) => stdout`, throwing on a non-zero exit.
 * @returns {{ base: string | null, range: string, reason: string }}
 */
export function resolveBase({ event, before, forced, prBase }, git) {
  if (event === 'pull_request') {
    if (!prBase) return { base: null, range: '', reason: 'pull request without a base sha: full path' };
    // Three dots: from the merge base, so commits that landed on the base branch meanwhile do not count.
    return { base: prBase, range: `${prBase}...HEAD`, reason: `pull request against ${prBase}` };
  }
  if (event !== 'push') return { base: null, range: '', reason: `event ${event || '(none)'}: full path` };
  if (!before || /^0+$/.test(before)) return { base: null, range: '', reason: 'new branch (no before): full path' };
  if (forced === 'true') return { base: null, range: '', reason: 'force push: full path' };
  try {
    git(['cat-file', '-e', `${before}^{commit}`]);
  } catch {
    return { base: null, range: '', reason: `before ${before} not in the clone: full path` };
  }
  try {
    git(['merge-base', '--is-ancestor', before, 'HEAD']);
  } catch {
    return { base: null, range: '', reason: `before ${before} is not an ancestor of HEAD: full path` };
  }
  return { base: before, range: `${before}..HEAD`, reason: `push from ${before}` };
}

/**
 * Why every file runs whatever the diff (the full pass, spec §7.1), or null: a `workflow_dispatch` with its input `full`
 * true, a `milestone/*` tag, or a push to `main` that is not docs-only.
 * @returns {string | null}
 */
export function fullPassReason({ event, ref, fullInput, docsOnly }) {
  if (event === 'workflow_dispatch' && fullInput === 'true') return 'workflow_dispatch with full';
  if (typeof ref === 'string' && ref.startsWith('refs/tags/milestone/')) return `milestone tag ${ref.slice('refs/tags/'.length)}`;
  if (ref === 'refs/heads/main' && !docsOnly) return 'non-docs push to main';
  return null;
}

const mapMemo = new Map();

/**
 * The files CI runs for a diff (`files`, `ChangedFile[]`), by the impact map of `root` (`selectRows`, with the browser
 * map's placement as `select.ts` has it): `full` the reason every row is selected, then `'all'` for each list; else
 * `unit` the selected unit rows' files and `fast` = `quick` the selected metric and golden rows' files under
 * `test/metrics/`, each sorted. The `check` job's integration and arch runs do not filter.
 * @returns {{ full: string | null, unit: string[] | 'all', fast: string[] | 'all', quick: string[] | 'all' }}
 */
export function selectForCi({ files, root, thresholdsText, thresholdLines }) {
  let map = mapMemo.get(root);
  if (map === undefined) mapMemo.set(root, map = buildImpactMap(root));
  const sel = selectRows(map, files, { thresholdsText, thresholdLines, placedByBrowser: placedByBrowser(root, map) });
  if (sel.full !== null) return { full: sel.full, unit: 'all', fast: 'all', quick: 'all' };
  const filesOf = (kinds) => [...new Set(sel.rows.filter((r) => kinds.includes(r.row.kind)).map((r) => r.row.file))].sort();
  const metrics = filesOf(['metric', 'golden']).filter((f) => f.startsWith('test/metrics/'));
  return { full: null, unit: filesOf(['unit']), fast: metrics, quick: [...metrics] };
}

/**
 * Whether a metrics-quick selection runs a column slice or a region part (a split file of a shard setting a split
 * variable: `-slice-` shards, and the caves' parts since SP7d Task 11c; not a whole file riding one, Task 21c), so
 * `metrics-merge` must run.
 */
export function quickMerge(quick, root) {
  const onDisk = readdirSync(`${root}/test/metrics`).filter((f) => f.endsWith('.metric.ts')).map((f) => `test/metrics/${f}`);
  return selectedShards(METRIC_SHARDS, quick, onDisk).some((name) => runsSplit(METRIC_SHARDS, name, quick));
}

/** `git diff --name-status -M` lines as `ChangedFile`s: a rename by its new path with its old one; a copy as added. */
export function parseNameStatus(text) {
  const out = [];
  for (const line of text.split('\n')) {
    if (line.length === 0) continue;
    const [code, a, b] = line.split('\t');
    if (code[0] === 'R') out.push({ path: b, status: 'R', oldPath: a });
    else if (code[0] === 'C') out.push({ path: b, status: 'A', oldPath: null });
    else out.push({ path: a, status: code === 'A' || code === 'D' ? code : 'M', oldPath: null });
  }
  return out;
}

const THRESHOLDS = 'test/thresholds.ts';

/**
 * The decision for `env` (GitHub's event, refs and the full input), `git` running in `root`: the docs path, the full
 * pass and the selection.
 */
export function run(env, git, root = process.cwd()) {
  const r = resolveBase({
    event: env.GITHUB_EVENT_NAME, before: env.BEFORE, forced: env.FORCED, prBase: env.PR_BASE,
  }, git);
  const all = (docsOnly, reason, files, full) => ({ docsOnly, reason, files, full, unit: 'all', fast: 'all', quick: 'all', quickMerge: true });
  const ctx = { event: env.GITHUB_EVENT_NAME, ref: env.REF, fullInput: env.FULL_INPUT };
  if (r.base === null) return all(false, r.reason, [], fullPassReason({ ...ctx, docsOnly: false }) ?? r.reason);
  let changed;
  let thresholdLines;
  let thresholdsText;
  try {
    changed = parseNameStatus(git(['diff', '--name-status', '-M', r.range]));
    if (changed.some((c) => c.path === THRESHOLDS)) {
      thresholdLines = changedNewLines(git(['diff', '-U0', r.range, '--', THRESHOLDS]));
      thresholdsText = git(['show', `HEAD:${THRESHOLDS}`]);
    }
  } catch {
    return all(false, `git diff ${r.range} failed: full path`, [], `git diff ${r.range} failed`);
  }
  const files = changed.map((c) => c.path);
  if (files.length === 0) return all(false, `${r.reason}; empty diff: full path`, files, 'empty diff');
  const d = decide({ files });
  const reason = `${r.reason}; ${d.reason}`;
  const pass = fullPassReason({ ...ctx, docsOnly: d.docsOnly });
  if (pass !== null) return all(d.docsOnly, reason, files, pass);
  const s = selectForCi({ files: changed, root, thresholdsText, thresholdLines });
  if (s.full !== null) return all(d.docsOnly, reason, files, s.full);
  return { docsOnly: d.docsOnly, reason, files, full: null, unit: s.unit, fast: s.fast, quick: s.quick, quickMerge: quickMerge(s.quick, root) };
}

function selfTest() {
  let failures = 0;
  const check = (name, got, want) => {
    const ok = JSON.stringify(got) === JSON.stringify(want);
    if (!ok) failures++;
    console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}${ok ? '' : `: got ${JSON.stringify(got)}, want ${JSON.stringify(want)}`}`);
  };
  const docs = (files) => decide({ files }).docsOnly;
  check('docs/ only', docs(['docs/superpowers/specs/x-design.md', 'docs/superpowers/specs/assets/sp3e/a.png']), true);
  check('root and nested .md', docs(['README.md', 'CLAUDE.md', 'test/metrics/README.md']), true);
  // A spec asset JSON a metric reads is a gated input (SP4a's g1.metric.ts reads the committed flight JSON): code path.
  check('docs spec asset json', docs(['docs/superpowers/specs/assets/sp4a/flight-iris-chrome.json']), false);
  check('docs spec asset json with a doc', docs(['docs/a.md', 'docs/superpowers/specs/assets/sp7c/bench-iris-chrome.json']), false);
  // Lever E (SP7d spec §7.1): one no metric reads is docs; so is `test/arch/**`, but scan.ts and the maps' arch test.
  check('lever E: production-check.json alone', docs(['docs/superpowers/specs/assets/sp7c/production-check.json']), true);
  check('lever E: an asset json no metric reads, nested', docs(['docs/superpowers/specs/assets/sp3e/selftest-firefox.json']), true);
  // SP7e §14 (Task 55) moved the record to assets/sp7e/ (F2's file and noise.bench.ts read it there); SP7c's, SP7d's and
  // SP7f's copies no metric reads are docs.
  check('lever E: sim-tick.json (F2\'s file reads it)', docs(['docs/superpowers/specs/assets/sp7e/sim-tick.json']), false);
  check('lever E: SP7c\'s sim-tick.json (no longer read)', docs(['docs/superpowers/specs/assets/sp7c/sim-tick.json']), true);
  check('lever E: SP7d\'s sim-tick.json (no longer read since SP7f)', docs(['docs/superpowers/specs/assets/sp7d/sim-tick.json']), true);
  check('lever E: SP7f\'s sim-tick.json (no longer read since SP7e)', docs(['docs/superpowers/specs/assets/sp7f/sim-tick.json']), true);
  check('lever E: test/arch/masterSpec.test.ts alone', docs(['test/arch/masterSpec.test.ts']), true);
  check('lever E: test/arch/scan.ts', docs(['test/arch/scan.ts']), false);
  check('lever E: test/arch/impactMap.test.ts', docs(['test/arch/impactMap.test.ts']), false);
  check('docs spec asset image', docs(['docs/superpowers/specs/assets/sp4a/review-ocean.png']), true);
  check('docs json outside the spec assets', docs(['docs/notes/data.json']), true);
  check('md plus source', docs(['README.md', 'src/gen/terrain.ts']), false);
  check('lock file', docs(['docs/a.md', 'test/thresholds.lock.json']), false);
  check('workflow', docs(['.github/workflows/ci.yml']), false);
  check('.md-like but not .md', docs(['notes.mdx', 'README.md.bak']), false);
  check('docs prefix without slash', docs(['docsets/a.txt']), false);
  check('empty', docs([]), false);

  const repo = (commits, ancestors) => (args) => {
    if (args[0] === 'cat-file') { if (!commits.includes(args[2].replace('^{commit}', ''))) throw new Error('missing'); return ''; }
    if (args[0] === 'merge-base') { if (!ancestors.includes(args[2])) throw new Error('not ancestor'); return ''; }
    if (args[0] === 'diff') return 'M\tdocs/a.md\nM\tREADME.md\n';
    throw new Error(`unexpected git ${args.join(' ')}`);
  };
  const g = repo(['aaa', 'bbb'], ['aaa']);
  const base = (ctx) => resolveBase(ctx, g).range;
  check('push fast-forward', base({ event: 'push', before: 'aaa', forced: 'false' }), 'aaa..HEAD');
  check('push new branch', base({ event: 'push', before: '0000000000000000000000000000000000000000', forced: 'false' }), '');
  check('push forced', base({ event: 'push', before: 'aaa', forced: 'true' }), '');
  check('push before missing', base({ event: 'push', before: 'ccc', forced: 'false' }), '');
  check('push before not ancestor', base({ event: 'push', before: 'bbb', forced: 'false' }), '');
  check('push no before', base({ event: 'push', before: '', forced: '' }), '');
  check('pull request', base({ event: 'pull_request', prBase: 'bbb' }), 'bbb...HEAD');
  check('pull request without base', base({ event: 'pull_request', prBase: '' }), '');
  check('other event', base({ event: 'workflow_dispatch' }), '');
  check('run: docs-only push', run({ GITHUB_EVENT_NAME: 'push', BEFORE: 'aaa', FORCED: 'false' }, g).docsOnly, true);
  check('run: new branch', run({ GITHUB_EVENT_NAME: 'push', BEFORE: '0'.repeat(40), FORCED: 'false' }, g).docsOnly, false);
  check('run: diff fails', run({ GITHUB_EVENT_NAME: 'push', BEFORE: 'aaa', FORCED: 'false' }, (a) => {
    if (a[0] === 'diff') throw new Error('boom');
    return g(a);
  }).docsOnly, false);

  // The selection (SP7d §7.1, D22), on the real repo's impact map through a fixture git.
  const root = fileURLToPath(new URL('../../', import.meta.url)).replace(/\/$/, '');
  const diff = (text) => (a) => (a[0] === 'diff' && a[1] === '--name-status' ? text : g(a));
  const pushed = (text, extra = {}) => run({ GITHUB_EVENT_NAME: 'push', BEFORE: 'aaa', FORCED: 'false', ...extra }, diff(text), root);
  const lists = (r) => [r.unit, r.fast, r.quick];
  const onDisk = readdirSync(`${root}/test/metrics`).filter((f) => f.endsWith('.metric.ts')).map((f) => `test/metrics/${f}`);
  check('name-status: a rename by its new path', parseNameStatus('R087\tsrc/a.ts\tsrc/b.ts\nD\tsrc/c.ts\nT\tsrc/d.ts\n'), [
    { path: 'src/b.ts', status: 'R', oldPath: 'src/a.ts' }, { path: 'src/c.ts', status: 'D', oldPath: null },
    { path: 'src/d.ts', status: 'M', oldPath: null },
  ]);
  const sim = pushed('M\tsrc/sim/permanence.ts\n');
  check('sim-only: selected, not full', [sim.docsOnly, sim.full], [false, null]);
  check('sim-only: its unit list holds permanence.test.ts', Array.isArray(sim.unit) && sim.unit.includes('test/unit/permanence.test.ts'), true);
  check('sim-only: no terrain.metric.ts in quick', Array.isArray(sim.quick) && !sim.quick.includes('test/metrics/terrain.metric.ts'), true);
  check('sim-only: fast = quick', sim.fast, sim.quick);
  // Its caves.metric.ts runs the default group in two parts (SP7d Task 11c): part 1/2 rides `waterfalls-caves-slice-1`
  // (Task 27e), which runs that file alone here, and the merge decides the group's gates. E5's session part, which the sim
  // selects too, rides `terrain-surface-large-slice-1` whole (SP8b1 §8) and runs alone there; no slice of the terrain runs.
  check('sim-only: caves.metric.ts selected', Array.isArray(sim.quick) && sim.quick.includes('test/metrics/caves.metric.ts'), true);
  check('sim-only: the quick slice shards run caves.metric.ts and editSession.metric.ts alone',
    selectedShards(METRIC_SHARDS, sim.quick, onDisk).filter((n) => n.includes('-slice-')).map((n) => [n, selectedArgs(METRIC_SHARDS, n, sim.quick)]),
    [['terrain-surface-large-slice-1', ['test/metrics/editSession.metric.ts']], ['waterfalls-caves-slice-1', ['test/metrics/caves.metric.ts']]]);
  check('sim-only: the merge runs (the caves\' parts)', sim.quickMerge, true);
  const fluid = pushed('M\ttest/metrics/fluidSim.metric.ts\n');
  check('a metric file in no split shard: no merge', [fluid.full, fluid.quick, fluid.quickMerge], [null, ['test/metrics/fluidSim.metric.ts'], false]);
  const f2 = pushed('M\ttest/metrics/fluidSimF2.metric.ts\n');
  check('F2\'s file alone: the default profile\'s shard, no merge (SP7d Task 27e)', [
    f2.full, f2.quick, selectedShards(METRIC_SHARDS, f2.quick, onDisk), f2.quickMerge,
  ], [null, ['test/metrics/fluidSimF2.metric.ts'], ['terrain-surface-default'], false]);
  const apply = pushed('M\ttest/metrics/apply.metric.ts\n');
  check('a whole file in a slice shard alone: that shard, no merge (SP7d Task 21c)', [
    apply.full, apply.quick, selectedShards(METRIC_SHARDS, apply.quick, onDisk), apply.quickMerge,
  ], [null, ['test/metrics/apply.metric.ts'], ['terrain-surface-large-slice-1'], false]);
  const terrain = pushed('M\tsrc/gen/column/shape.ts\n');
  check('terrain: the merge runs', [terrain.full, terrain.quickMerge], [null, true]);
  const docsOnly = pushed('M\tREADME.md\nM\tdocs/superpowers/plans/2026-12-15-sp7d-water-simple-measure.md\n');
  check('docs-only: docs path, nothing selected', [docsOnly.docsOnly, docsOnly.full, ...lists(docsOnly), docsOnly.quickMerge], [true, null, [], [], [], false]);
  // A doc a unit file reads (uiSmoke.test.ts reads the SP7c spec, a declared data edge) selects that file only.
  const docsEdge = pushed('M\tdocs/superpowers/specs/2026-12-04-sp7c-water-sim-design.md\n');
  // `includes`, not equality: a later data edge to that spec must not break every CI run here (SP7d Task 9's review).
  check('docs-only with a data edge: its reader, no metric', [
    docsEdge.docsOnly, Array.isArray(docsEdge.unit) && docsEdge.unit.includes('test/unit/uiSmoke.test.ts'), docsEdge.fast, docsEdge.quick,
  ], [true, true, [], []]);
  // `test/thresholds.ts` scoped by its `git diff -U0` hunks against HEAD's text (SP7d Task 27a, review selector-ci-8): a
  // line inside C7 runs C7's files, a line outside every id runs everything. The line is the one after `  C7: {`, by the
  // id and not by a bound's value, which a later SP may change (SP7f owns C7.waterWall's bound; Task 27a review I-1).
  const thresholdsText = readFileSync(`${root}/test/thresholds.ts`, 'utf8');
  const c7Line = thresholdsText.split('\n').findIndex((l) => /^ {2}C7\s*:\s*\{/.test(l)) + 1;
  const wallLine = c7Line > 0 ? c7Line + 1 : 0;
  const thresholdsPush = (line) => run({ GITHUB_EVENT_NAME: 'push', BEFORE: 'aaa', FORCED: 'false' }, (a) => {
    if (a[0] === 'diff' && a[1] === '--name-status') return 'M\ttest/thresholds.ts\n';
    if (a[0] === 'diff' && a[1] === '-U0') return `diff --git a/test/thresholds.ts b/test/thresholds.ts\n@@ -${line} +${line} @@\n`;
    if (a[0] === 'show' && a[1] === 'HEAD:test/thresholds.ts') return thresholdsText;
    return g(a);
  }, root);
  const scoped = thresholdsPush(wallLine);
  check('thresholds: a line inside C7 is scoped', [wallLine > 0, scoped.full, Array.isArray(scoped.quick) && scoped.quick.includes('test/metrics/caves.metric.ts'),
    Array.isArray(scoped.quick) && !scoped.quick.includes('test/metrics/terrain.metric.ts')], [true, null, true, true]);
  const unscopedThresholds = thresholdsPush(1);
  check('thresholds: a line outside every id selects everything', [unscopedThresholds.full, ...lists(unscopedThresholds)],
    ['unscoped test/thresholds.ts line 1', 'all', 'all', 'all']);
  const global = pushed('M\tsrc/sim/permanence.ts\nM\tpackage.json\n');
  check('global trigger', [global.full, ...lists(global), global.quickMerge], ['global trigger package.json', 'all', 'all', 'all', true]);
  const unplaceable = pushed('A\tscripts/x.sh\n');
  check('unplaceable file', [unplaceable.full, ...lists(unplaceable)], ['unplaceable scripts/x.sh', 'all', 'all', 'all']);
  const empty = pushed('M\tvercel.json\n');
  check('empty selection', [empty.docsOnly, empty.full, ...lists(empty), empty.quickMerge], [false, null, [], [], [], false]);
  check('doubt: new branch selects all', lists(run({ GITHUB_EVENT_NAME: 'push', BEFORE: '0'.repeat(40), FORCED: 'false' }, g, root)), ['all', 'all', 'all']);
  check('doubt: empty diff selects all', [pushed('').full, ...lists(pushed(''))], ['empty diff', 'all', 'all', 'all']);
  check('run: a non-docs push to main is the full pass', [pushed('M\tsrc/sim/permanence.ts\n', { REF: 'refs/heads/main' }).full], ['non-docs push to main']);
  check('run: a docs-only push to main keeps the docs path', lists(pushed('M\tREADME.md\n', { REF: 'refs/heads/main' })), [[], [], []]);
  check('fullPassReason: workflow_dispatch full', fullPassReason({ event: 'workflow_dispatch', fullInput: 'true' }) !== null, true);
  check('fullPassReason: milestone tag', fullPassReason({ ref: 'refs/tags/milestone/sp7d-exit' }) !== null, true);
  check('fullPassReason: non-docs push to main', fullPassReason({ ref: 'refs/heads/main', docsOnly: false }) !== null, true);
  check('fullPassReason: docs-only push to main', fullPassReason({ ref: 'refs/heads/main', docsOnly: true }), null);
  check('fullPassReason: a branch push', fullPassReason({ ref: 'refs/heads/sp7d/water-simple-measure' }), null);
  if (failures > 0) { console.error(`${failures} self-test failure(s)`); process.exit(1); }
  console.log('self-test passed');
}

/** A selected list as an output value: `all` or a JSON array. */
const listValue = (list) => (list === 'all' ? 'all' : JSON.stringify(list));

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  if (process.argv.includes('--self-test')) selfTest();
  else {
    const git = (args) => execFileSync('git', args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
    const r = run(process.env, git);
    const outputs = [
      `docs_only=${r.docsOnly}`, `full=${r.full !== null}`, `selected_unit=${listValue(r.unit)}`, `selected_fast=${listValue(r.fast)}`,
      `selected_quick=${listValue(r.quick)}`, `quick_merge=${r.quickMerge}`,
    ];
    console.log(`docs_only=${r.docsOnly} (${r.reason})`);
    for (const f of r.files.slice(0, 50)) console.log(`  ${f}`);
    const selection = r.full !== null
      ? `full pass (${r.full})`
      : `${r.unit.length} unit, ${r.fast.length} metrics-fast, ${r.quick.length} metrics-quick file(s); metrics-merge ${r.quickMerge ? 'yes' : 'no'}`;
    console.log(`selection: ${selection}`);
    for (const line of outputs.slice(1)) console.log(line);
    if (process.env.GITHUB_OUTPUT) appendFileSync(process.env.GITHUB_OUTPUT, `${outputs.join('\n')}\n`);
    if (process.env.GITHUB_STEP_SUMMARY) {
      appendFileSync(process.env.GITHUB_STEP_SUMMARY, `**Docs-only fast path:** ${r.docsOnly ? 'yes' : 'no'} (${r.reason})\n\n**Selection:** ${selection}\n`);
    }
  }
}
