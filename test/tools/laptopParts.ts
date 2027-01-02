/**
 * The laptop's parts (SP7e spec §16.2; not in CI): the measurements and the full pass cut into parts, each one command
 * that checks its conditions first, saves its result under its own name at once, keeps a copy of the files its commands
 * wrote, and adds a line to a ledger. Nothing is written over, and a red part stops itself, not the others.
 *
 * Run it with `node test/tools/laptopParts.ts <id> | --list | --check <id>`, never under H: each command runs through H
 * (the heavy-command lock and the 6 GB scope), which this tool adds. In order:
 * 1. the part's conditions (`checkConditions`): the load before the display, whose probe `measureChrome.ts` refuses on a
 *    busy machine, and the clock last. The load is waited for (`Probe.settle`), as the part before this one leaves it
 *    high, and again after the clock, which busies the processor for 32 s;
 * 2. the part's commands one after another, stopping at the first red one (L7's go on, `goesOn`); after each,
 *    `RUNS/<id>-<commit>-<time>.json` is written again with what is known so far, the artifacts it wrote are copied beside
 *    it, and the file is written once more with the copies;
 * 3. one line in `RUNS/ledger.jsonl`.
 * Exit 0 when the part is green, 1 when a command ended red or a copy failed, 2 when refused or on a bad argument.
 *
 * Plain Node (type stripping), so this file imports no `src/` module.
 */
import { spawnSync } from 'node:child_process';
import { appendFileSync, closeSync, constants, copyFileSync, mkdirSync, mkdtempSync, openSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, dirname, join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { Worker } from 'node:worker_threads';
import { ROOT } from '../arch/scan.ts';
import { ASSETS } from './measureChrome.ts';
import { G_CLEAN, G_STEPS, MILESTONE_COMMANDS } from './select.ts';

export type PartId = 'L0' | 'L1' | 'L2' | 'L3' | 'L4' | 'L5' | 'L6' | 'L7' | 'L8' | 'LA' | 'LS' | 'FP1' | 'FP2' | 'FP3' | 'FP4' | 'FP5' | 'FP6' | 'FP7';
export type Condition = 'ac' | 'clock' | 'memory' | 'load' | 'display';

export interface LaptopPart {
  readonly id: PartId;
  readonly what: string;
  /** How long its commands take on this laptop, as read; its conditions come first (2 to 5 min with the clock). */
  readonly length: string;
  /** The plain commands; H is added when they run (`throughH`). */
  readonly commands: readonly string[];
  /** The commands after a red one run too, each telling something of its own; the part is red all the same. */
  readonly goesOn?: true;
  readonly needs: readonly Condition[];
  /** The files the commands write, from the repository's root: a run keeps its own copy of each one it wrote. */
  readonly artifacts: readonly string[];
}

/** What the conditions read of the machine. */
export interface Probe {
  acOnline(): boolean;
  /** Mean of the `threads` fastest cores in GHz, sampled while that many threads are busy, and the package's °C. */
  clock(threads: 6 | 20): { readonly ghz: number; readonly celsius: number };
  availableMb(): number;
  load1(): number;
  /** null when the display is as the Chrome bench needs it, else what is wrong. */
  display(): string | null;
  /** Waits until the 1-minute load is at most 1.0 (after another part, or the clock's threads); null when it is, else what it reads. */
  settle(): string | null;
}

export interface LedgerEntry {
  readonly id: PartId;
  readonly commit: string;
  /** Tracked files had changes when the part began, so `commit` alone does not name what ran. */
  readonly dirty: boolean;
  readonly at: string;
  /** Every command ended with 0, and every file they wrote was copied. */
  readonly ok: boolean;
  readonly seconds: number;
  /** The run's result file, from the repository's root. */
  readonly result: string;
}

/** Where the results, the copies and the ledger go, from the repository's root (untracked). */
const RUNS = '.superpowers/sp8c1/runs';

const MEMORY_MIN_MB = 6_000;
const LOAD_MAX = 1;
/**
 * The CPU cap (plan): the threads run under this many GHz with the package under `CAP_CELSIUS`. The cap reads 1.2-1.5
 * GHz with 20 threads and 1.6-1.8 with 6, a healthy laptop 2.2-2.3 and 2.9-3.1; a hot package slows down by itself.
 */
const CAP_GHZ = { 6: 2.2, 20: 1.8 } as const;
const CAP_CELSIUS = 70;

/** How long the clock's threads spin, and when the cores are sampled while they do. */
const SPIN_MS = 16_000;
const SAMPLE_AT_MS = [5_000, 10_000, 14_000] as const;
/** Each wait for the load (plan: from about 6, as after the clock, it takes 105 to 170 s). */
const SETTLE_MAX_S = 240;
const SETTLE_POLL_S = 5;
/** How many of a command's last lines its result keeps. */
const OUTPUT_LINES = 200;

// ---------------------------------------------------------------- the parts

const NODE_NEEDS: readonly Condition[] = ['ac', 'memory', 'load', 'clock'];
const CHROME_NEEDS: readonly Condition[] = ['ac', 'memory', 'load', 'display', 'clock'];
const SIM_BENCH = 'test/metrics/.out/sim.bench-256.json';
const SMOKE = 'node test/tools/uiSmoke.ts';

/** The milestone pass's metric lines (`select.ts`): the caves' by group, the others in their order. */
const METRICS_FULL = MILESTONE_COMMANDS.filter((c) => c.includes('--project metrics-full'));
const CAVE_GROUP = 'METRICS_CAVE_GROUPS=';
const cavesOf = (group: string): readonly string[] => METRICS_FULL.filter((c) => c.includes(`${CAVE_GROUP}${group} `));

/** The full pass's parts that no run timed apart. */
const FP_LENGTH = 'not read apart (1 h 44 min for the whole full pass)';

const node = (id: PartId, what: string, length: string, commands: readonly string[], artifacts: readonly string[] = []): LaptopPart =>
  ({ id, what, length, commands, needs: NODE_NEEDS, artifacts });
/** A Chrome cell: `measureChrome.ts` with `args`, writing `file` in its assets folder. */
const chrome = (id: PartId, what: string, length: string, args: string, file: string): LaptopPart =>
  ({ id, what, length, commands: [`npm run measure:chrome -- ${args}`], needs: CHROME_NEEDS, artifacts: [`${ASSETS}/${file}`] });

export const PARTS: readonly LaptopPart[] = [
  node('L0', 'the conditions alone', '2 to 5 min', []),
  node('L1', 'the Node bench, the sim rows only', 'about 20 s', ['env SIM_BENCH_ONLY=1 npm run bench'], [SIM_BENCH]),
  node('L2', 'the Node bench, one of its three runs', 'about 3 min 15 s', ['npm run bench'], [SIM_BENCH]),
  chrome('L3', 'the Chrome bench, 6 workers', 'about 11 min', '--route bench --gpu iris', 'bench-iris-chrome.json'),
  chrome('L4', 'the Chrome bench, 4 workers', 'about 11 min', '--route bench --gpu iris --workers 4', 'bench-iris-chrome-w4.json'),
  chrome('L5', 'the flight in Chrome', 'about 1 min 20 s', '--route flight --gpu iris', 'flight-iris-chrome.json'),
  chrome('L6', 'entering a world in Chrome', 'about 1 min 30 s', '--route enter --gpu iris', 'enter-iris-chrome.json'),
  // The script adds the sentinel unit L0-L6 by itself, so the file names both.
  chrome('LA', 'the undo\'s and the pastes\' figures in Chrome', '9 to 16 min', '--route bench --gpu iris --legs L7-L14', 'bench-iris-chrome-legs-L0-L6+L7-L14.json'),
  chrome('LS', 'the same legs as LA, with the sound on', '9 to 16 min', '--route bench --gpu iris --legs L7-L14 --sound', 'bench-iris-chrome-legs-L0-L6+L7-L14-sound.json'),
  {
    id: 'L7', what: 'the review links\' readings', length: 'about 23 min for SP7e\'s, 12 min for SP8a\'s, 6 to 7 min for SP8b1\'s, about 11 min for SP8c1\'s',
    // The later sets run on the build the first one made: if that build failed, their readings are of an older one.
    commands: [`${SMOKE} --links sp7e`, `${SMOKE} --skip-build --links sp8a`, `${SMOKE} --skip-build --links sp8b1`, `${SMOKE} --skip-build --links sp8c1`],
    needs: ['memory', 'load'], artifacts: [], goesOn: true,
  },
  {
    id: 'L8', what: 'the older bundle\'s check', length: 'about 20 s', commands: ['node test/tools/olderBundle.ts'], needs: ['memory'],
    artifacts: ['docs/superpowers/specs/assets/sp8b1/older-bundle.json'],
  },
  // With no worker limit `npm test` is killed for memory under H's 6 GB (exit 137 after 33 s, 2026-12-26).
  node('FP1', 'the full pass: the types and npm test', 'about 11 min', ['npm run typecheck', 'npm test -- --maxWorkers=6']),
  node('FP2', 'the full pass: the goldens, and Bun', FP_LENGTH, [G_CLEAN, ...G_STEPS, 'npx --yes bun@1 test/tools/goldensJsc.ts']),
  node('FP3', 'the full pass: the caves, default group', FP_LENGTH, cavesOf('default')),
  node('FP4', 'the full pass: the caves, presets group', FP_LENGTH, cavesOf('presets')),
  node('FP5', 'the full pass: the caves, biomes group', FP_LENGTH, cavesOf('biomes')),
  node('FP6', 'the full pass: the other metric files', FP_LENGTH, METRICS_FULL.filter((c) => !c.includes(CAVE_GROUP))),
  node('FP7', 'the full pass: the smoke', FP_LENGTH, [SMOKE]),
];

/** A part as `--list` shows it: its length and conditions, then its commands and the files they write, one a line. */
export function partText(p: LaptopPart): string {
  return [
    `${p.id.padEnd(4)} ${p.what}: ${p.length}, after ${p.needs.join(', ')}`,
    ...p.commands.map((c) => `     $ ${c}`),
    ...p.artifacts.map((a) => `     writes ${a}`),
  ].join('\n');
}

// ---------------------------------------------------------------- the conditions

/** What is wrong with a load read once; null when nothing is. */
const loadProblem = (load: number): string | null => (load > LOAD_MAX ? `load: ${load.toFixed(2)}, at most ${LOAD_MAX.toFixed(2)}` : null);

/** What is wrong with the clock at 6 and at 20 threads. */
function clockProblems(probe: Probe): readonly string[] {
  return ([6, 20] as const).flatMap((threads) => {
    const { ghz, celsius } = probe.clock(threads);
    if (ghz >= CAP_GHZ[threads] || celsius >= CAP_CELSIUS) return [];
    return [`clock: ${threads} threads at ${ghz.toFixed(2)} GHz and ${Math.round(celsius)} °C: the CPU cap is on, ask the user for the reset`];
  });
}

/**
 * The failed conditions, one text each, in the order asked; empty when all hold. The waits for the load (at its own
 * condition, and after a clock that passed), the display's probe, which opens Chrome, and the clock's 32 s run only when
 * nothing before them failed; else the load is read once, and the display and the clock are not looked at.
 */
export function checkConditions(needs: readonly Condition[], probe: Probe): readonly string[] {
  const out: string[] = [];
  for (const need of needs) {
    if (need === 'ac') {
      if (!probe.acOnline()) out.push('ac: not plugged in');
    } else if (need === 'memory') {
      const mb = probe.availableMb();
      if (mb < MEMORY_MIN_MB) out.push(`memory: ${mb.toLocaleString('en-US')} MB available, ${MEMORY_MIN_MB.toLocaleString('en-US')} needed`);
    } else if (need === 'load') {
      const busy = out.length === 0 ? probe.settle() : loadProblem(probe.load1());
      if (busy !== null) out.push(busy);
    } else if (need === 'display') {
      const problem = out.length === 0 ? probe.display() : null;
      if (problem !== null) out.push(`display: ${problem}`);
    } else if (out.length === 0) {
      out.push(...clockProblems(probe));
      const busy = out.length === 0 ? probe.settle() : null;
      if (busy !== null) out.push(busy);
    }
  }
  return out;
}

// ---------------------------------------------------------------- a run

/** `RUNS/<id>-<first 8 of commit>-<yyyymmdd-hhmmss>`, local time: the start of the names of a run's files. */
function runStem(id: PartId, commit: string, at: Date): string {
  const two = (n: number): string => String(n).padStart(2, '0');
  const day = `${at.getFullYear()}${two(at.getMonth() + 1)}${two(at.getDate())}`;
  return `${RUNS}/${id}-${commit.slice(0, 8)}-${day}-${two(at.getHours())}${two(at.getMinutes())}${two(at.getSeconds())}`;
}

/** The result file of a run, from the repository's root. */
export function resultPath(id: PartId, commit: string, at: Date): string {
  return `${runStem(id, commit, at)}.json`;
}

function appendLedgerIn(root: string, entry: LedgerEntry): void {
  mkdirSync(join(root, RUNS), { recursive: true });
  appendFileSync(join(root, RUNS, 'ledger.jsonl'), `${JSON.stringify(entry)}\n`);
}

/** Adds `entry` to the repository's ledger, one JSON a line. */
export function appendLedger(entry: LedgerEntry): void {
  appendLedgerIn(ROOT, entry);
}

/** The file's modification time in ns, null when it is not there. */
function modifiedAt(file: string): bigint | null {
  return statSync(file, { bigint: true, throwIfNoEntry: false })?.mtimeNs ?? null;
}

const lastLines = (text: string, n: number): string => text.trimEnd().split('\n').slice(-n).join('\n');

/** What a red display probe says: its line that starts with `refused:` or an error's name (`Error:`, `TypeError:`), else its last one. */
export function displayProblem(output: string, code: number): string {
  return output.split('\n').find((l) => /^(refused|\w*Error):/.test(l)) ?? (lastLines(output, 1) || `the probe ended with ${code}`);
}

/**
 * Runs `part` in `o.root`: null when a condition failed (said on stderr; nothing runs and nothing is written), else the
 * run's ledger entry. The commands run one after another and stop at the first that does not end with 0 (a part that
 * `goesOn` runs them all). The result is created before the first command and written again after each; an artifact
 * whose modification time a command changed is then copied beside it, also when that command ended red, and the result
 * is written once more. A copy that fails is named in `copyErrors` and on stderr, and ends the part as not ok. The
 * ledger's line comes last. `o.dirty` (whether tracked files have changes) is asked when the part begins; the result
 * and the ledger's line hold the answer.
 */
export function runPart(part: LaptopPart, o: {
  readonly probe: Probe; readonly commit: string; readonly dirty: () => boolean; readonly now: () => Date;
  run(command: string): { readonly code: number; readonly output: string }; readonly root: string;
}): LedgerEntry | null {
  const problems = checkConditions(part.needs, o.probe);
  for (const p of problems) console.error(`${part.id} refused: ${p}`);
  if (problems.length > 0) return null;

  const started = o.now();
  const dirty = o.dirty();
  const secondsSince = (from: Date): number => (o.now().getTime() - from.getTime()) / 1000;
  const stem = runStem(part.id, o.commit, started);
  const result = resultPath(part.id, o.commit, started);
  const commands: { command: string; code: number; seconds: number; output: string }[] = [];
  const copies: string[] = [];
  const copyErrors: string[] = [];
  const written = new Set<string>();
  const save = (flag: 'w' | 'wx'): void => {
    const notWritten = part.artifacts.filter((a) => !written.has(a));
    const body = { id: part.id, commit: o.commit, dirty, startedAt: started.toISOString(), commands, copies, copyErrors, notWritten };
    writeFileSync(join(o.root, result), `${JSON.stringify(body, null, 2)}\n`, { flag });
  };
  mkdirSync(join(o.root, RUNS), { recursive: true });
  save('wx');

  let ok = true;
  for (const command of part.commands) {
    const before = part.artifacts.map((a) => modifiedAt(join(o.root, a)));
    const from = o.now();
    const { code, output } = o.run(command);
    commands.push({ command, code, seconds: secondsSince(from), output: lastLines(output, OUTPUT_LINES) });
    const changed = part.artifacts.filter((a, i) => {
      const after = modifiedAt(join(o.root, a));
      return after !== null && after !== before[i];
    });
    for (const a of changed) written.add(a);
    save('w');
    for (const a of changed) {
      const copy = `${stem}.${basename(a)}`;
      try {
        copyFileSync(join(o.root, a), join(o.root, copy), constants.COPYFILE_EXCL);
        copies.push(copy);
      } catch (e) {
        const why = `${a}: ${e instanceof Error ? e.message : String(e)}`;
        console.error(`${part.id} could not copy ${why}`);
        copyErrors.push(why);
      }
    }
    save('w');
    ok = ok && code === 0 && copyErrors.length === 0;
    if (!ok && part.goesOn !== true) break;
  }
  const entry: LedgerEntry = { id: part.id, commit: o.commit, dirty, at: started.toISOString(), ok, seconds: secondsSince(started), result };
  appendLedgerIn(o.root, entry);
  return entry;
}

/** What the command line says at the end of a run: ok or RED, the result file, and the artifacts nothing wrote. */
export function closingLine(entry: LedgerEntry, root: string): string {
  const { notWritten } = JSON.parse(readFileSync(join(root, entry.result), 'utf8')) as { readonly notWritten: readonly string[] };
  const missing = notWritten.length === 0 ? '' : `; not written: ${notWritten.join(', ')}`;
  return `${entry.id} ${entry.ok ? 'ok' : 'RED'} in ${entry.seconds.toFixed(0)} s: ${entry.result}${missing}`;
}

// ---------------------------------------------------------------- the real machine

/** Blocks this thread; the clock's workers go on. */
function pause(ms: number): void {
  Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);
}

function gitText(args: readonly string[]): string {
  const r = spawnSync('git', args, { cwd: ROOT, encoding: 'utf8' });
  if (r.status !== 0) throw new Error(`git ${args.join(' ')}: ${(r.stderr ?? '').trim() || `exit ${r.status}`}`);
  return r.stdout.trim();
}

/**
 * Runs `command` through H, the lock of the main checkout whatever the worktree. Its output goes to a file of its own,
 * named at the start so a long part can be followed, and is returned whole.
 */
function throughH(command: string): { readonly code: number; readonly output: string } {
  const main = dirname(gitText(['rev-parse', '--path-format=absolute', '--git-common-dir']));
  const dir = mkdtempSync(join(tmpdir(), 'wi10-laptop-parts-'));
  const log = join(dir, 'output.log');
  const fd = openSync(log, 'w');
  try {
    console.log(`$ ${command}\n  output: ${log}`);
    const r = spawnSync('flock', [
      join(main, '.superpowers/sdd/heavy.lock'), 'systemd-run', '--user', '--scope', '-q', '-p', 'MemoryMax=6G', '-p', 'MemorySwapMax=512M', 'sh', '-c', command,
    ], { cwd: ROOT, stdio: ['ignore', fd, fd] });
    const output = readFileSync(log, 'utf8');
    return { code: r.status ?? 1, output: r.error === undefined ? output : `${output}${r.error.message}\n` };
  } finally {
    closeSync(fd);
    rmSync(dir, { recursive: true, force: true });
  }
}

const CPUS = '/sys/devices/system/cpu';
const THERMAL = '/sys/class/thermal';
const readNumber = (file: string): number => Number(readFileSync(file, 'utf8'));
const mean = (v: readonly number[]): number => v.reduce((a, b) => a + b, 0) / v.length;

/** The mean of the `n` fastest cores now, in GHz. */
function fastestGhz(n: number): number {
  const khz = readdirSync(CPUS).filter((d) => /^cpu\d+$/.test(d)).map((d) => readNumber(`${CPUS}/${d}/cpufreq/scaling_cur_freq`));
  return mean(khz.sort((a, b) => b - a).slice(0, n)) / 1e6;
}

/** The package's temperature now, from the thermal zone `x86_pkg_temp`. */
function packageCelsius(): number {
  const zone = readdirSync(THERMAL).find((d) => d.startsWith('thermal_zone') && readFileSync(`${THERMAL}/${d}/type`, 'utf8').trim() === 'x86_pkg_temp');
  if (zone === undefined) throw new Error('no thermal zone x86_pkg_temp');
  return readNumber(`${THERMAL}/${zone}/temp`) / 1000;
}

/** A clock thread: counts itself started, spins, counts itself done. */
const SPINNER = `
const { workerData } = require('node:worker_threads');
const counts = new Int32Array(workerData.counts);
Atomics.add(counts, 0, 1);
const end = performance.now() + workerData.ms;
let x = 0;
while (performance.now() < end) for (let i = 0; i < 100000; i++) x += Math.sqrt(i);
Atomics.add(counts, 1, 1);
`;

/** Samples the cores and the package while `threads` workers spin, and returns when they have all ended. */
function readClock(threads: 6 | 20): { readonly ghz: number; readonly celsius: number } {
  const counts = new Int32Array(new SharedArrayBuffer(8));
  const waitFor = (slot: 0 | 1): void => {
    for (let i = 0; Atomics.load(counts, slot) < threads; i++) {
      if (i >= 1_000) throw new Error(`clock: ${Atomics.load(counts, slot)} of ${threads} threads ${slot === 0 ? 'started' : 'ended'}`);
      pause(10);
    }
  };
  for (let i = 0; i < threads; i++) new Worker(SPINNER, { eval: true, workerData: { counts: counts.buffer, ms: SPIN_MS } }).unref();
  waitFor(0);
  const from = performance.now();
  const samples = SAMPLE_AT_MS.map((at) => {
    pause(from + at - performance.now());
    return { ghz: fastestGhz(threads), celsius: packageCelsius() };
  });
  pause(from + SPIN_MS - performance.now());
  waitFor(1);
  return { ghz: mean(samples.map((s) => s.ghz)), celsius: mean(samples.map((s) => s.celsius)) };
}

const readLoad1 = (): number => Number(readFileSync('/proc/loadavg', 'utf8').split(' ')[0]);

const REAL_PROBE: Probe = {
  acOnline: () => readNumber('/sys/class/power_supply/ADP1/online') === 1,
  clock: readClock,
  availableMb: () => Math.floor(Number(/^MemAvailable:\s+(\d+) kB$/m.exec(readFileSync('/proc/meminfo', 'utf8'))![1]) / 1024),
  load1: readLoad1,
  display: () => {
    const r = throughH('node test/tools/measureChrome.ts --route bench --gpu iris --probe-only');
    return r.code === 0 ? null : displayProblem(r.output, r.code);
  },
  settle: () => {
    for (let s = 0; s < SETTLE_MAX_S; s += SETTLE_POLL_S) {
      if (readLoad1() <= LOAD_MAX) return null;
      pause(SETTLE_POLL_S * 1000);
    }
    const load = readLoad1();
    return load <= LOAD_MAX ? null : `load: ${load.toFixed(2)} after ${SETTLE_MAX_S} s, at most ${LOAD_MAX.toFixed(2)}`;
  },
};

// ---------------------------------------------------------------- main

function main(argv: readonly string[]): number {
  if (argv.length === 1 && argv[0] === '--list') {
    for (const p of PARTS) console.log(partText(p));
    return 0;
  }
  const check = argv[0] === '--check';
  const [id, ...more] = check ? argv.slice(1) : argv;
  const part = PARTS.find((p) => p.id === id);
  if (part === undefined || more.length > 0) {
    console.error(`usage: node test/tools/laptopParts.ts <id> | --list | --check <id>; ids: ${PARTS.map((p) => p.id).join(', ')}`);
    return 2;
  }
  if (check) {
    const problems = checkConditions(part.needs, REAL_PROBE);
    console.log(problems.length === 0 ? 'ok' : problems.join('\n'));
    return problems.length === 0 ? 0 : 2;
  }
  const entry = runPart(part, {
    probe: REAL_PROBE, commit: gitText(['rev-parse', 'HEAD']), dirty: () => gitText(['status', '--porcelain', '--untracked-files=no']) !== '',
    now: () => new Date(), run: throughH, root: ROOT,
  });
  if (entry === null) return 2;
  console.log(closingLine(entry, ROOT));
  return entry.ok ? 0 : 1;
}

if (process.argv[1] !== undefined && import.meta.url === pathToFileURL(process.argv[1]).href) process.exitCode = main(process.argv.slice(2));
