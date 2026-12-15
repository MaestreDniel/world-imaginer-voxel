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
import { existsSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { blankJs, extractEdges, listFiles, resolveTarget } from '../arch/scan.ts';
import { findMetricCalls } from './metricCalls.ts';

export type RowKind = 'unit' | 'integration' | 'metric' | 'golden' | 'bench';

export interface ImpactRow {
  readonly kind: RowKind;
  /** `${kind}:${file}`; a metric row's `metric:${file}#${id}`. */
  readonly key: string;
  readonly file: string;
  /** The metric id of a metric row; null for the others. */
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
];

/**
 * Declared data edges (Task 4 fills it): reader file → repo paths it reads that its imports cannot show (a path ending
 * `/` is a prefix). Held in the closure of every file whose closure holds the reader, not followed as imports.
 */
const DATA_EDGES: Readonly<Record<string, readonly string[]>> = {};

/** Declared bundle edges (Task 4 fills it): file → code entries it bundles by a path string, followed as imports. */
const BUNDLE_EDGES: Readonly<Record<string, readonly string[]>> = {};

const THRESHOLDS_PATH = 'test/thresholds.ts';
const BENCH_PATH = 'test/bench/noise.bench.ts';
const JS_EXTS = ['.ts', '.mts', '.cts', '.js', '.mjs', '.cjs'];
/** Never scanned for golden rows: caches, metric records and the arch rules' fixture trees. */
const UNSCANNED = ['test/.cache', 'test/metrics/.out', 'test/arch/fixtures'];
/** A call of `expectGolden(`, not its definition (`test/harness/goldens.ts`). */
const GOLDEN_CALL = /(?<!function\s)\bexpectGolden\(/;

/** A spec asset JSON: a committed measurement that a metric may read (`.github/scripts/changes.mjs`). */
const isSpecAssetJson = (path: string): boolean => path.startsWith('docs/superpowers/specs/assets/') && path.endsWith('.json');

/** Docs: `docs/**` and `*.md` at any depth, except the JSON under the spec assets (`changes.mjs`' rule, :17-20). */
export function isDocPath(path: string): boolean {
  return (path.startsWith('docs/') && !isSpecAssetJson(path)) || path.endsWith('.md');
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

/** A `new URL('<dir>/', import.meta.url)` names a directory (the root, an output folder), not a file. */
const namesDirectory = (spec: string): boolean => spec.endsWith('/') || /(^|\/)\.\.?$/.test(spec);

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
  for (const f of listFiles(root, 'test', JS_EXTS, UNSCANNED)) {
    if (GOLDEN_CALL.test(blankJs(readFileSync(join(root, f), 'utf8'), { strings: false }))) add('golden', f);
  }
  if (existsSync(join(root, BENCH_PATH))) add('bench', BENCH_PATH);

  return { root, rows, closureOf };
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
  /** null, or why every row is selected: `'global trigger <path>'`, `'unplaceable <path>'`, `'unscoped test/thresholds.ts line <n>'`. */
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
    const ids = text === undefined || lines === undefined ? null : thresholdIdsOfLines(text, lines);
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
