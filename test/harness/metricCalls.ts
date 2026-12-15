/**
 * The static enumeration of `metricTest(id, parts)` calls (SP7d spec §4.1): dependency-free (Node built-ins only), so
 * the impact map (`impactMap.ts`) can read the metric rows under plain Node, before `npm ci`. Moved verbatim from
 * `metric.ts`, which re-exports it beside `coverageErrors`.
 */
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';

export interface MetricCall {
  file: string;
  id: string;
  parts: string[];
  /**
   * The `.out` file's base name (`MetricEnv.outName`; absent: the id). null: the call passes an outName that is not a
   * string literal, which the scan cannot read.
   */
  outName?: string | null;
}

function walk(dir: string, out: string[]): void {
  let entries: string[];
  try { entries = readdirSync(dir); } catch { return; }
  for (const name of entries) {
    const full = join(dir, name);
    if (statSync(full).isDirectory()) walk(full, out);
    else if (name.endsWith('.metric.ts')) out.push(full);
  }
}

export function findMetricCalls(root: string): MetricCall[] {
  const files: string[] = [];
  walk(join(root, 'test', 'metrics'), files);
  const calls: MetricCall[] = [];
  const re = /metricTest\(\s*['"]([A-Z]+\d+[a-z]*)['"]\s*,\s*\[([^\]]*)\]/g;
  for (const file of files.sort()) {
    const text = readFileSync(file, 'utf8');
    const matches = [...text.matchAll(re)];
    matches.forEach((m, i) => {
      const parts = m[2]!.split(',').map((p) => p.trim().replace(/^['"]|['"]$/g, '')).filter((p) => p.length > 0);
      // The call's env is its last argument: an `outName` between this call and the next is this call's.
      const body = text.slice(m.index, matches[i + 1]?.index ?? text.length);
      const named = /\boutName\s*:\s*(?:'([^'\n]*)'|"([^"\n]*)")/.exec(body);
      const outName = named !== null ? (named[1] ?? named[2]!) : /\boutName\b/.test(body) ? null : m[1]!;
      calls.push({ file: relative(root, file).split('\\').join('/'), id: m[1]!, parts, outName });
    });
  }
  return calls;
}
