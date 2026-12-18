// The shard tool CI's shard tables share (SP4b spec §1.1): a table names heavy files in their own shards and one
// catch-all shard (`null`), which excludes every named file, so a file added later runs in the catch-all without
// touching the table. The shard names are CI's matrix (`matrix`), so a shard added to a table always runs; `check`,
// which CI's `check` job runs once for each table (SP7d Task 27e), fails unless the shards list the project's files
// exactly once each. A shard is its files, or its files with the env its run sets (SP6b spec §13: a shard is named by
// (file, env)); a file may sit in several shards whose envs partition it (a variable both set, with distinct values),
// each run reading its part of the file from its env. A table may slice files by column (SP6b spec §13 Stage 2 item
// 1; the user's ruling U15): slice shards set `METRICS_SLICE=k/n` and its merge, run by its own job after the
// table's, sets `merge/n` (`sliceProblems`); and split a file's regions into parts the same way (SP7d Task 11c:
// `METRICS_CAVE_PART`, the caves' default group), each split variable with its own merge, the merges run together in
// that job. A split shard may also run a file whole (`whole`, SP7d Task 21c: a file that reads none of its split
// variables, beside the sliced one, merged by no merge). Each table is a CLI:
//
//   node .github/scripts/<table>.mjs matrix            the shard names as a JSON array
//   node .github/scripts/<table>.mjs matrix split      those whose env sets a split variable, whose records the merge reads
//   node .github/scripts/<table>.mjs matrix whole      the others (SP7d Task 27e: the merge does not wait for them)
//   node .github/scripts/<table>.mjs check             fails unless the shards list the project's files once each
//   node .github/scripts/<table>.mjs run NAME REPORT   runs shard NAME, writing a vitest JSON report to REPORT
//   node .github/scripts/<table>.mjs merge REPORT      runs the table's merges (a table with slices or parts)
//
// The selection (SP7d spec §7.1, D22): `SELECTED_FILES` (unset or `all`, else a JSON array of repo paths, from
// `changes.mjs`) filters `matrix` to the shards holding a selected file and `run` and `merge` to the selected files;
// `check` still runs on the unfiltered table, so every file keeps exactly one shard.
import { spawnSync } from 'node:child_process';
import { appendFileSync, existsSync, mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, relative } from 'node:path';
import { pathToFileURL } from 'node:url';

/** A shard's files (null for the catch-all): a plain list, or an env shard's `files`. */
const filesOf = (shard) => (shard === null || Array.isArray(shard) ? shard : shard.files);
/** A shard's env: an env shard's `env`, else null. */
const envOf = (shard) => (shard === null || Array.isArray(shard) ? null : shard.env);
/** A shard's whole files (SP7d Task 21c): an env shard's `whole`, else none. */
const wholeOf = (shard) => (shard === null || Array.isArray(shard) ? [] : shard.whole ?? []);
/** Every named file once, in table order. */
const named = (shards) => [...new Set(Object.values(shards).map(filesOf).filter((f) => f !== null).flat())];

function known(shards, name) {
  if (!Object.hasOwn(shards, name)) throw new Error(`unknown shard ${name}; shards: ${Object.keys(shards).join(', ')}`);
}

/** The vitest arguments selecting a shard's files (after `--project`). */
export function shardArgs(shards, name) {
  known(shards, name);
  const files = filesOf(shards[name]);
  return files === null ? named(shards).flatMap((f) => ['--exclude', f]) : files;
}

/**
 * `SELECTED_FILES` (SP7d D22): unset, empty or `all` → `'all'` (every file; any doubt `changes.mjs` has runs all), else a
 * JSON array of repo paths (`[]`: nothing selected). Anything else throws.
 */
export function parseSelected(raw) {
  if (raw === undefined || raw === '' || raw === 'all') return 'all';
  const v = JSON.parse(raw);
  if (!Array.isArray(v) || v.some((f) => typeof f !== 'string')) throw new Error(`SELECTED_FILES is neither all nor a JSON array of paths: ${raw}`);
  return v;
}

/**
 * The shards a selection runs, in table order: every shard for `'all'`; else each named shard holding a selected file
 * (a file several env shards partition selects each of them) and the catch-all when a selected file is on disk
 * (`onDisk`, the project's files) and named by no shard.
 */
export function selectedShards(shards, selected, onDisk) {
  if (selected === 'all') return Object.keys(shards);
  const names = new Set(named(shards));
  const rest = selected.some((f) => onDisk.includes(f) && !names.has(f));
  return Object.keys(shards).filter((name) => {
    const files = filesOf(shards[name]);
    return files === null ? rest : files.some((f) => selected.includes(f));
  });
}

/**
 * The vitest arguments of shard `name` under a selection: `shardArgs` for `'all'`; a named shard's selected files (table
 * order); the catch-all's selected on-disk files no shard names.
 */
export function selectedArgs(shards, name, selected) {
  if (selected === 'all') return shardArgs(shards, name);
  known(shards, name);
  const files = filesOf(shards[name]);
  if (files !== null) return files.filter((f) => selected.includes(f));
  const names = new Set(named(shards));
  return selected.filter((f) => !names.has(f) && existsSync(f));
}

/** The env a shard's run sets (none for a plain shard or the catch-all). */
export function shardEnv(shards, name) {
  known(shards, name);
  return { ...(envOf(shards[name]) ?? {}) };
}

/**
 * Whether two shards' envs partition a file they both name: both set, and a variable both set with distinct values (a
 * column slice's `METRICS_SLICE` beside another profile's shard, which sets `METRICS_PROFILES` alone, ruling U15).
 */
function partitions(a, b) {
  if (a === null || b === null) return false;
  return Object.keys(a).some((k) => Object.hasOwn(b, k) && a[k] !== b[k]);
}

/**
 * Every rule of `check`, as messages (none when the table is sound): exactly one catch-all; every on-disk file in the
 * project; every named file in the project; each named shard lists exactly its files; no shard empty; no file in two
 * shards, unless their envs partition it (a variable both set, with distinct values); none dropped; none outside the
 * project. `all` is the project's listing, `listed` each shard's.
 */
export function coverageProblems({ project, shards, all, onDisk, listed }) {
  const errors = [];
  if (Object.values(shards).filter((f) => f === null).length !== 1) errors.push('there must be exactly one catch-all shard');
  const missingFromProject = onDisk.filter((f) => !all.includes(f));
  if (missingFromProject.length > 0) errors.push(`${project} does not list ${missingFromProject.join(', ')}`);
  for (const f of named(shards)) if (!all.includes(f)) errors.push(`named file ${f} is not in ${project}`);
  const seen = new Map();
  for (const name of Object.keys(shards)) {
    const files = [...(listed[name] ?? [])].sort();
    if (files.length === 0) errors.push(`shard ${name} has no files`);
    const own = filesOf(shards[name]);
    if (own !== null && JSON.stringify(files) !== JSON.stringify([...own].sort())) {
      errors.push(`shard ${name} lists ${files.join(', ')}, not its named files ${own.join(', ')}`);
    }
    for (const f of files) {
      const before = seen.get(f) ?? [];
      const clash = before.find((b) => !partitions(envOf(shards[b]), envOf(shards[name])));
      if (clash !== undefined) errors.push(`${f} is in shards ${clash} and ${name}`);
      else seen.set(f, [...before, name]);
    }
  }
  const dropped = all.filter((f) => !seen.has(f));
  if (dropped.length > 0) errors.push(`no shard runs ${[...dropped].sort().join(', ')}`);
  const extra = [...seen.keys()].filter((f) => !all.includes(f));
  if (extra.length > 0) errors.push(`shards list files outside ${project}: ${extra.join(', ')}`);
  return errors;
}

/**
 * A column slice's variable (SP6b spec §13 Stage 2 item 1; `test/harness/columnSlices.ts`): `k/n` on a slice shard,
 * `merge/n` on the merge.
 */
export const SLICE_VAR = 'METRICS_SLICE';

/**
 * A region part's variable (SP7d Task 11c, rulings R20; `test/harness/caveSites.ts`' `cavePartOf`): the caves' default
 * group, `k/n` on a part shard, `merge/n` on its merge.
 */
export const PART_VAR = 'METRICS_CAVE_PART';

/** The split variables, each read by one merge: a shard that sets one hands its record to the merge job. */
export const SPLIT_VARS = [SLICE_VAR, PART_VAR];

/** What a shard that sets each split variable is called in `check`'s messages. */
const NOUN = { [SLICE_VAR]: 'slice', [PART_VAR]: 'part' };

/** The split variables a shard's env sets. */
export const splitVarsOf = (shard) => SPLIT_VARS.filter((v) => Object.hasOwn(envOf(shard) ?? {}, v));

/**
 * The files a shard's split variables split: every file of a shard that sets one but its whole files (`whole`, SP7d Task
 * 21c: a file that reads none of them, run whole beside the split ones); none for a shard that sets none.
 */
export const splitFilesOf = (shard) => (splitVarsOf(shard).length === 0 ? [] : filesOf(shard).filter((f) => !wholeOf(shard).includes(f)));

/**
 * Whether shard `name`'s run under `selected` runs one of its split files, so it hands a record to the merge job
 * (ci.yml's upload step reads it from `run`'s `split` output; `changes.mjs`' `quick_merge`). A split shard whose
 * selected files are all whole writes no record (SP7d Task 21c).
 */
export function runsSplit(shards, name, selected) {
  const args = selectedArgs(shards, name, selected);
  const split = splitFilesOf(shards[name]);
  return args.some((f) => split.includes(f));
}

/**
 * `matrix`'s shards under a selection (`selectedShards`): all of them, or with `part` the ones whose env sets a split
 * variable (`'split'`) or the others (`'whole'`). CI runs the two lists under two job keys, so `metrics-merge` waits only
 * for the shards that can hand it a record (SP7d Task 27e, rulings R47).
 */
export function matrixOf(shards, selected, onDisk, part) {
  const names = selectedShards(shards, selected, onDisk);
  return part === undefined ? names : names.filter((name) => (splitVarsOf(shards[name]).length > 0) === (part === 'split'));
}

/**
 * Every rule of `check` on a table's split files and their merges (SP6b spec §13 Stage 2 item 1, the user's ruling U15:
 * the column slices; SP7d Task 11c: the caves' region parts), as messages (none when sound): a shard that sets a split
 * variable sets it to `k/n` (0 ≤ k < n, n ≥ 2); a shard sets `METRICS_SLICE` exactly when its name holds `-slice-`; a
 * split variable some shard sets needs a merge; each merge (`{ files, env }`) sets exactly one split variable, to
 * `merge/n`, with its shards' n, and its env's other variables as each of those shards does (a shard may set more, for
 * the other files it holds); each file of a shard that sets a split variable is merged by a merge of one of the
 * variables it sets, but its whole files (SP7d Task 21c), each one of the shard's files and no merge's, on a shard that
 * sets a split variable; each merge file has parts 0 … n − 1 once each; no file is in two merges, and no two merges set
 * one variable to two values (the merge job runs them in one vitest run, on their envs together).
 */
export function sliceProblems(shards, merges = []) {
  const errors = [];
  const split = Object.fromEntries(SPLIT_VARS.map((v) => [v, []]));
  for (const [name, shard] of Object.entries(shards)) {
    if (name.includes('-slice-') && !splitVarsOf(shard).includes(SLICE_VAR)) errors.push(`shard ${name} is named as a slice but sets no ${SLICE_VAR}`);
    const whole = wholeOf(shard);
    if (whole.length > 0 && splitVarsOf(shard).length === 0) errors.push(`shard ${name} marks whole files but sets no split variable`);
    for (const f of whole) {
      if (!filesOf(shard).includes(f)) errors.push(`shard ${name}'s whole file ${f} is not one of its files`);
      if (merges.some((m) => m.files.includes(f))) errors.push(`shard ${name}'s whole file ${f} is a merge's`);
    }
    for (const v of splitVarsOf(shard)) {
      const raw = envOf(shard)[v];
      const m = /^(\d+)\/(\d+)$/.exec(raw);
      if (m === null || Number(m[2]) < 2 || Number(m[1]) >= Number(m[2])) {
        errors.push(`shard ${name}: ${v} '${raw}' is not a ${NOUN[v]} k/n`);
        continue;
      }
      if (v === SLICE_VAR && !name.includes('-slice-')) errors.push(`slice shard ${name}: its name must hold '-slice-'`);
      split[v].push({ name, k: Number(m[1]), n: Number(m[2]), files: splitFilesOf(shard), env: envOf(shard) });
    }
  }
  const merged = [];
  for (const merge of merges) {
    const vars = SPLIT_VARS.filter((v) => Object.hasOwn(merge.env, v));
    if (vars.length !== 1) {
      errors.push(`the merge of ${merge.files.join(', ')} sets ${vars.length === 0 ? 'none' : vars.join(' and ')} of ${SPLIT_VARS.join(', ')}, not one`);
      continue;
    }
    const v = vars[0];
    const mm = /^merge\/(\d+)$/.exec(merge.env[v]);
    if (mm === null || Number(mm[1]) < 2) {
      errors.push(`the merge's ${v} '${merge.env[v]}' is not merge/n`);
      continue;
    }
    merged.push({ v, n: Number(mm[1]), merge });
  }
  if (merged.length !== merges.length) return errors;
  for (const v of SPLIT_VARS) {
    if (split[v].length > 0 && !merged.some((m) => m.v === v)) errors.push(`${NOUN[v]} shards ${split[v].map((s) => s.name).join(', ')} but no merge`);
  }
  for (const { v, n, merge } of merged) {
    const agrees = (env) => Object.entries(merge.env).every(([k, x]) => k === v || env[k] === x);
    for (const s of split[v]) {
      if (s.n !== n) errors.push(`${NOUN[v]} shard ${s.name} is one of ${s.n}, the merge reads ${n}`);
      if (!agrees(s.env)) errors.push(`${NOUN[v]} shard ${s.name}'s env differs from the merge's beyond ${v}`);
    }
    for (const f of merge.files) {
      const ks = split[v].filter((s) => s.files.includes(f)).map((s) => s.k).sort((a, b) => a - b);
      if (JSON.stringify(ks) !== JSON.stringify(Array.from({ length: n }, (_, k) => k))) {
        errors.push(`the merge's ${f} has ${NOUN[v]}s [${ks.join(', ')}], not 0 … ${n - 1}`);
      }
    }
  }
  for (const [name, shard] of Object.entries(shards)) {
    const vars = splitVarsOf(shard);
    // A variable with no merge is reported above, once.
    if (vars.length === 0 || vars.some((v) => !merged.some((m) => m.v === v))) continue;
    for (const f of splitFilesOf(shard)) {
      if (!merged.some((m) => vars.includes(m.v) && m.merge.files.includes(f))) errors.push(`${NOUN[vars[0]]} shard ${name}'s ${f} is not the merge's`);
    }
  }
  const owner = new Map();
  const values = new Map();
  for (const { merge } of merged) {
    for (const f of merge.files) {
      if (owner.has(f)) errors.push(`${f} is in two merges`);
      owner.set(f, merge);
    }
    for (const [k, x] of Object.entries(merge.env)) {
      if (values.has(k) && values.get(k) !== x) errors.push(`the merges set ${k} to '${values.get(k)}' and '${x}'`);
      values.set(k, x);
    }
  }
  return errors;
}

const npx = process.platform === 'win32' ? 'npx.cmd' : 'npx';

/** The project's files on disk: `dir`'s files ending `suffix`, at any depth (as the vitest projects' `**` includes). */
function onDiskFiles(dir, suffix) {
  return readdirSync(dir, { recursive: true }).map((f) => `${dir}/${f.split('\\').join('/')}`).filter((f) => f.endsWith(suffix)).sort();
}

/** `SELECTED_FILES`, logged when it filters. */
function selectedFromEnv() {
  const selected = parseSelected(process.env.SELECTED_FILES);
  if (selected !== 'all') console.error(`SELECTED_FILES: ${selected.length} file(s)`);
  return selected;
}

/**
 * The vitest arguments of a shard's run: `files` of `project`, a JSON report to `report`. The unit shards run at
 * `--maxWorkers=4` (SP7d spec §7.1, trial D: one worker per runner CPU); the metrics shards keep vitest's default.
 */
export function vitestArgs(project, files, report) {
  const workers = project === 'unit' ? ['--maxWorkers=4'] : [];
  return ['vitest', 'run', '--project', project, ...files, ...workers, '--reporter=default', '--reporter=json', `--outputFile.json=${report}`];
}

/** Runs vitest on `files` of `project` with `env` set, writing a JSON report to `report`; exits with its status. */
function runVitest(project, files, env, report) {
  const args = vitestArgs(project, files, report);
  console.log(`${Object.entries(env).map(([k, v]) => `${k}=${v} `).join('')}npx ${args.join(' ')}`);
  const r = spawnSync(npx, args, { stdio: 'inherit', env: { ...process.env, ...env } });
  process.exit(r.status ?? 1);
}

/**
 * The files and env of the merge job's one vitest run (SP7d Task 11c): the selected files of every merge, in the merges'
 * order, and the envs of the merges holding one, together (`sliceProblems` keeps them from clashing).
 */
export function mergeRun(merges, selected) {
  const files = [];
  const env = {};
  for (const m of merges) {
    const mine = selected === 'all' ? m.files : m.files.filter((f) => selected.includes(f));
    if (mine.length === 0) continue;
    files.push(...mine);
    Object.assign(env, m.env);
  }
  return { files, env };
}

/**
 * A shard table's commands: `project` is the vitest project, `dir` its files' directory, `suffix` their suffix; `merges`
 * (optional) the merges of the table's split files (`{ files, env }` each: the column slices', the caves' parts';
 * `sliceProblems`).
 */
export function shardTool({ project, dir, suffix, shards, merges = [] }) {
  function list(args) {
    // `--json=<file>`: a piped stdout can come back empty when vitest exits before it drains.
    const tmp = mkdtempSync(join(tmpdir(), `${project}-shards-`));
    const out = join(tmp, 'list.json');
    try {
      const r = spawnSync(npx, ['vitest', 'list', '--project', project, '--filesOnly', `--json=${out}`, ...args], { encoding: 'utf8' });
      if (r.status !== 0) throw new Error(`vitest list ${args.join(' ')} failed (${r.status}):\n${r.stderr}${r.stdout}`);
      return JSON.parse(readFileSync(out, 'utf8')).map((e) => relative(process.cwd(), e.file)).sort();
    } finally {
      rmSync(tmp, { recursive: true, force: true });
    }
  }

  return {
    matrix: (part) => matrixOf(shards, parseSelected(process.env.SELECTED_FILES), onDiskFiles(dir, suffix), part),
    check() {
      const all = list([]);
      const onDisk = readdirSync(dir).filter((f) => f.endsWith(suffix)).map((f) => `${dir}/${f}`).sort();
      const listed = {};
      for (const name of Object.keys(shards)) {
        listed[name] = list(shardArgs(shards, name));
        console.log(`${name}: ${listed[name].join(' ')}`);
      }
      const errors = [...coverageProblems({ project, shards, all, onDisk, listed }), ...sliceProblems(shards, merges)];
      if (errors.length > 0) {
        for (const e of errors) console.error(`::error::${project} shards: ${e}`);
        process.exit(1);
      }
      console.log(`shards cover the ${all.length} ${project} files exactly once`);
      for (const merge of merges) {
        const noun = Object.hasOwn(merge.env, PART_VAR) ? 'parts' : 'slices';
        console.log(`merge: ${merge.files.join(' ')} (${Object.entries(merge.env).map(([k, v]) => `${k}=${v}`).join(' ')}), its ${noun} sound`);
      }
    },
    run(name, report) {
      const selected = selectedFromEnv();
      const args = selectedArgs(shards, name, selected);
      // `matrix` lists only shards holding a selected file: none here means the two disagree (never all files instead).
      if (args.length === 0) {
        console.error(`::error::${project} shard ${name}: no selected file (SELECTED_FILES)`);
        process.exit(1);
      }
      // ci.yml uploads a shard's record for the merge job only when this run reads a split file (SP7d Task 21c: a whole
      // file run alone writes none).
      if (process.env.GITHUB_OUTPUT) appendFileSync(process.env.GITHUB_OUTPUT, `split=${runsSplit(shards, name, selected)}\n`);
      runVitest(project, args, shardEnv(shards, name), report);
    },
    merge(report) {
      if (merges.length === 0) throw new Error(`${project} has no merge`);
      // Only the selected split files ran their slices or parts, so only they have records to merge.
      const { files, env } = mergeRun(merges, selectedFromEnv());
      if (files.length === 0) {
        console.error(`::error::${project} merge: no selected sliced file (SELECTED_FILES)`);
        process.exit(1);
      }
      runVitest(project, files, env, report);
    },
  };
}

/**
 * Runs a table's CLI (`matrix [split | whole] | check | run NAME REPORT | merge REPORT`) when `url`, the table's
 * `import.meta.url`, is the script.
 */
export function cli(url, tool, script) {
  if (!process.argv[1] || url !== pathToFileURL(process.argv[1]).href) return;
  const [cmd, name, report] = process.argv.slice(2);
  if (cmd === 'matrix' && (name === undefined || name === 'split' || name === 'whole')) console.log(JSON.stringify(tool.matrix(name)));
  else if (cmd === 'check') tool.check();
  else if (cmd === 'run' && name && report) tool.run(name, report);
  else if (cmd === 'merge' && name && !report) tool.merge(name);
  else {
    console.error(`usage: ${script} matrix [split | whole] | check | run NAME REPORT | merge REPORT`);
    process.exit(2);
  }
}
