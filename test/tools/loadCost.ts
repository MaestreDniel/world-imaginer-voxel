/**
 * What loading the world costs (SP7f spec §15; not in CI): `node test/tools/loadCost.ts [--rd 12,16] [--workers 6]
 * [--repeats 3] [--out <file>]`. Plain Node cannot import `src/` (extensionless imports), so the tool bundles
 * `test/harness/loadRun.ts` with Vite, then runs each RD `--repeats` times, each run in a fresh child process (its own
 * heap, store and workers), and prints every run and the median and range of CPU, wall time and store in use. `--out`
 * also writes the runs as JSON.
 *
 * The figures depend on the laptop and its clock: compare only runs of the same tool, worker count and machine, taken
 * after the clock check (the EC cap), with nothing else running. The reference laptop holds its turbo clock for about
 * the first 25 s of such work, then drops: the same RD 12 load read 28 s of CPU inside that window and 38 s after it. So
 * the tool first runs loads of the largest RD, unrecorded, for `WARM_MS`, and every recorded run sees the lower clock.
 */
import { execFileSync } from 'node:child_process';
import { writeFileSync } from 'node:fs';
import { cpus } from 'node:os';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { parseArgs } from 'node:util';
import { build } from 'vite';
import type { LoadRun } from '../harness/loadRun.ts';

const ROOT = fileURLToPath(new URL('../../', import.meta.url));
/**
 * The bundle lies directly in `test/.cache/`, one level under `test/` as `test/harness/` is, so `nodeWorker.ts`' paths
 * from `import.meta.url` (`../.cache/`, `../../src/`) hold in it.
 */
const OUT_DIR = `${ROOT}test/.cache`;
const BUNDLE = 'loadCost.mjs';
/** The child's script, CommonJS: its workers inherit the process's flags and refuse `--input-type`. */
const CHILD = 'import(process.argv[1]).then((m) => m.loadRun(JSON.parse(process.argv[2]))).then((r) => console.log(JSON.stringify(r)));';

/** The unrecorded loads before the first recorded one, in ms (see the module comment). */
const WARM_MS = 40_000;

const positive = (name: string, v: string): number => {
  const n = Number(v);
  if (!Number.isInteger(n) || n < 1) throw new RangeError(`--${name} '${v}': an integer ≥ 1`);
  return n;
};

const { values } = parseArgs({
  options: {
    rd: { type: 'string', default: '12,16' }, workers: { type: 'string', default: '6' }, repeats: { type: 'string', default: '3' }, out: { type: 'string' },
  },
});
const rds = values.rd.split(',').map((v) => positive('rd', v));
const workers = positive('workers', values.workers);
const repeats = positive('repeats', values.repeats);

await build({
  configFile: false, root: ROOT, logLevel: 'silent',
  build: {
    ssr: 'test/harness/loadRun.ts', outDir: OUT_DIR, emptyOutDir: false, minify: false, copyPublicDir: false,
    rollupOptions: { output: { format: 'es', entryFileNames: BUNDLE } },
  },
});

/** One load in a fresh child process. */
const load = (rd: number): LoadRun => JSON.parse(execFileSync(
  process.execPath, ['-e', CHILD, pathToFileURL(`${OUT_DIR}/${BUNDLE}`).href, JSON.stringify({ rd, workers })],
  { cwd: ROOT, encoding: 'utf8', stdio: ['ignore', 'pipe', 'inherit'] },
)) as LoadRun;

const warmUntil = performance.now() + WARM_MS;
while (performance.now() < warmUntil) load(Math.max(...rds));

const runs: LoadRun[] = [];
for (const rd of rds) {
  for (let i = 0; i < repeats; i++) {
    const r = load(rd);
    runs.push(r);
    console.log(`RD ${rd}, run ${i + 1}: CPU ${(r.cpuMs / 1000).toFixed(1)} s, wall ${(r.wallMs / 1000).toFixed(1)} s, store ${r.storeMB.toFixed(1)} MB`);
  }
}

/** `median (least-most)` of one figure over an RD's runs; an even count takes the mean of the middle two. */
const summary = (rs: readonly LoadRun[], f: (r: LoadRun) => number): string => {
  const s = rs.map(f).sort((a, b) => a - b);
  const mid = s.length >> 1;
  const median = s.length % 2 === 1 ? s[mid]! : (s[mid - 1]! + s[mid]!) / 2;
  return `${median.toFixed(1)} (${s[0]!.toFixed(1)}-${s[s.length - 1]!.toFixed(1)})`;
};
for (const rd of new Set(rds)) {
  const rs = runs.filter((r) => r.rd === rd);
  const { T, D, L, MESH } = rs[0]!.columns;
  console.log(
    `RD ${rd}, ${workers} workers, median of ${rs.length}: CPU ${summary(rs, (r) => r.cpuMs / 1000)} s, wall ${summary(rs, (r) => r.wallMs / 1000)} s, `
    + `store ${summary(rs, (r) => r.storeMB)} MB; columns T ${T}, D ${D}, L ${L}, MESH ${MESH}; store full ${Math.max(...rs.map((r) => r.storeFull))}`,
  );
}
if (values.out !== undefined) {
  const record = { machine: cpus()[0]?.model ?? 'unknown', node: process.version, date: new Date().toISOString().slice(0, 10), workers, runs };
  writeFileSync(values.out, `${JSON.stringify(record, null, 2)}\n`);
}
