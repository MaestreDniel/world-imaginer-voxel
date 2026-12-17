import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { expect, test } from 'vitest';
import { inSimDisc } from '../../src/core/coords';
import { currentTier, metricTest } from '../harness/metric';
import {
  DT1_SIM_EDITS, DT1_SIM_MAX_UPDATES, DT1_SIM_REGION, DT1_SIM_TICKS, runDt1Sim, runDt1SimReloaded, type Dt1SimOptions, type Dt1SimRun,
} from '../harness/simScenarios';

/*
 * DT1's sim part (SP7c spec §12.1, §10; Task 41), moved out of `region.metric.ts` by SP7c Task 41b (rulings R40) so that
 * it runs beside the region hashes in a vitest worker of its own; its three tests unchanged. SP7d Task 22 re-scanned
 * the tick-0 edit's cave under R-A′ (SP7d spec §10.1, D14): SP7c's cave is now permanent, so `DT1_SIM_EDITS[0]` breaks
 * the rim of a finite 931-voxel cave instead, whose drain still leaves deferred ticks at the reload; the tests and
 * `DT1_SIM_MAX_UPDATES` unchanged.
 */
const TIER = currentTier();

/**
 * DT1's sim part (SP7c spec §12.1, §10, D21; Task 41), gated from SP7c, exact (0), on every tier: `simDiffs`, the runs
 * of `runDt1Sim` (`test/harness/simScenarios.ts`: `DT1_SIM_REGION` up to 'L', the engine at `DT1_SIM_MAX_UPDATES` with
 * the disc over the region, `DT1_SIM_EDITS` at their ticks, `DT1_SIM_TICKS` ticks) whose `simStateHash` (the DiffStore's
 * records with their pending ticks) differs from the first run's, over `SIM_RUNS`: spiral / 1 thread / cold, shuffled /
 * 4 threads / cold, shuffled / 4 / cache (writes the dump), spiral / 1 / cache (must hit: a miss counts as a mismatch,
 * as `region.metric.ts`' region hash runs), and spiral / 1 / cold saved and reloaded at tick 200 (the flush through a
 * `MemoryKV`, the region regenerated with the decoded entries, a fresh engine loading the decoded ticks), whose reload
 * must carry deferred ticks and a tick-only column (`deferredAtReload`, `tickOnlyAtReload` > 0; §12.1: "deferred and
 * tick-only columns included"). The reloaded run and spiral / 1 / cold share their generation and their ticks up to the
 * reload (`runDt1SimReloaded`, Task 41b): both generate the same region the same way and run the same edits and ticks to
 * tick 200, so one engine runs that stretch for both. A nonzero reading is a determinism bug, fixed in its module, never
 * a tuning.
 * Recorded (`.out/DT1.sim.recorded.json`): `classifyParked` (the first run's: §12.1 files it under A2, measured here),
 * each run's hash, cache hit and seconds, and the reload's figures.
 */
const SIM_RUNS: ReadonlyArray<Dt1SimOptions & { readonly label: string }> = [
  { label: 'spiral/1/cold', order: 'spiral', threads: 1, cache: false, reloadAt: null },
  { label: 'shuffled/4/cold', order: 'shuffled', threads: 4, cache: false, reloadAt: null },
  { label: 'shuffled/4/cache', order: 'shuffled', threads: 4, cache: true, reloadAt: null },
  { label: 'spiral/1/cache (must hit)', order: 'spiral', threads: 1, cache: true, reloadAt: null },
  { label: 'spiral/1/cold, saved and reloaded at tick 200', order: 'spiral', threads: 1, cache: false, reloadAt: 200 },
];

interface SimMeasurement {
  readonly simDiffs: number;
  readonly problems: string[];
  readonly runs: ReadonlyArray<{ readonly label: string } & Dt1SimRun>;
}

async function measureSim(): Promise<SimMeasurement> {
  const problems: string[] = [];
  const runs: Array<{ readonly label: string } & Dt1SimRun> = [];
  let simDiffs = 0;
  // The reloaded run's base: the run before it with its order, threads and warmth and no reload (`runDt1SimReloaded`).
  const reload = SIM_RUNS.findIndex((o) => o.reloadAt !== null);
  const base = reload < 0 ? -1 : SIM_RUNS.findIndex((o, i) => i < reload && o.reloadAt === null && o.order === SIM_RUNS[reload]!.order
    && o.threads === SIM_RUNS[reload]!.threads && o.cache === SIM_RUNS[reload]!.cache);
  let reloaded: Dt1SimRun | null = null;
  for (const [i, o] of SIM_RUNS.entries()) {
    let r: Dt1SimRun;
    if (i === base) {
      const pair = await runDt1SimReloaded({ ...o, reloadAt: SIM_RUNS[reload]!.reloadAt! });
      r = pair.base;
      reloaded = pair.reloaded;
    } else if (i === reload && reloaded !== null) r = reloaded;
    else r = await runDt1Sim(o);
    runs.push({ label: o.label, ...r });
    if (i > 0 && r.hash !== runs[0]!.hash) {
      simDiffs++;
      problems.push(`${o.label}: hash ${r.hash} ≠ ${runs[0]!.label} ${runs[0]!.hash}`);
    }
    if (i === 3 && !r.cacheHit) {
      simDiffs++;
      problems.push(`${o.label} was not a cache hit`);
    }
    // A fixture validity check, not a mismatch: a reload carrying no deferred tick or no tick-only column fails the
    // test through `problems` (the soft expect), not through `simDiffs`.
    if (o.reloadAt !== null && (r.deferredAtReload === 0 || r.tickOnlyAtReload === 0)) {
      problems.push(`${o.label}: the reload carried ${r.deferredAtReload} deferred ticks and ${r.tickOnlyAtReload} tick-only columns (each must be > 0)`);
    }
  }
  return { simDiffs, problems, runs };
}

let simMeasured: Promise<SimMeasurement> | null = null;
const simMeasurement = (): Promise<SimMeasurement> => (simMeasured ??= measureSim());

metricTest('DT1', ['simDiffs'], async () => {
  const m = await simMeasurement();
  expect.soft(m.problems, `DT1 sim mismatches (tier ${TIER})`).toEqual([]);
  const reload = m.runs.at(-1)!;
  return {
    simDiffs: m.simDiffs, classifyParked: m.runs[0]!.classifyParked, deferredAtReload: reload.deferredAtReload,
    tickOnlyAtReload: reload.tickOnlyAtReload, runs: m.runs.length, seconds: Math.round(1000 * m.runs.reduce((a, r) => a + r.seconds, 0)) / 1000,
  };
}, 600_000, { outName: 'DT1.sim' });

test('DT1.sim recorded: classifyParked and the runs', async () => {
  const m = await simMeasurement();
  const outDir = fileURLToPath(new URL('./.out/', import.meta.url));
  mkdirSync(outDir, { recursive: true });
  const record = {
    id: 'DT1', tier: process.env.METRICS_TIER ?? null, region: DT1_SIM_REGION, maxUpdates: DT1_SIM_MAX_UPDATES, ticks: DT1_SIM_TICKS,
    classifyParked: m.runs[0]!.classifyParked,
    runs: m.runs.map((r) => ({
      label: r.label, hash: r.hash, cacheHit: r.cacheHit, seconds: Math.round(1000 * r.seconds) / 1000, classifyParked: r.classifyParked,
      deferredAtReload: r.deferredAtReload, tickOnlyAtReload: r.tickOnlyAtReload,
    })),
  };
  writeFileSync(join(outDir, 'DT1.sim.recorded.json'), `${JSON.stringify(record, null, 2)}\n`);
  expect(m.runs).toHaveLength(SIM_RUNS.length);
  // The record's shape (Task 41's review m-2): each run's hash 16 hex digits, its seconds finite, its count whole.
  for (const r of m.runs) {
    expect(r.hash, r.label).toMatch(/^[0-9a-f]{16}$/);
    expect(Number.isFinite(r.seconds), r.label).toBe(true);
    expect(Number.isInteger(r.classifyParked), r.label).toBe(true);
  }
}, 600_000);

test('DT1_SIM_EDITS: each edit is accepted on the generated region at its tick', async () => {
  // `runDt1Sim` checks each edit's `expect` against the voxel's value at its tick, applies it through the handler's
  // hooks and throws when the batch is refused or writes nothing; every run of the measurement completed.
  const m = await simMeasurement();
  expect(m.runs.map((r) => r.label)).toEqual(SIM_RUNS.map((r) => r.label));
  // The list as the plan scripts it: six clicks at ticks 0 … 200; the tick-120 break undoes the tick-20 stone; the last
  // at lx 15, at the reload's tick 200 (rulings R59: an edit schedules at the next water step on the 5-tick grid, so the
  // plan's tick 198 would be due at 200 and run before the save).
  expect(DT1_SIM_EDITS.map((e) => e.atTick)).toEqual([0, 20, 40, 60, 120, 200]);
  for (const { edit } of DT1_SIM_EDITS) expect(edit.looseFluid, `(${edit.x}, ${edit.y}, ${edit.z})`).toBe(true);
  const [, cut, , , uncut, last] = DT1_SIM_EDITS.map((e) => e.edit);
  expect([uncut!.x, uncut!.y, uncut!.z, uncut!.expect]).toEqual([cut!.x, cut!.y, cut!.z, cut!.value]);
  expect(last!.x & 15).toBe(15);
  // Every edit's column lies in the engine's disc (simulation distance 4 at the region's centre column), and so do the
  // tick-200 column's east neighbour and every column's classifier window (the region's 3 rings around the disc).
  const { cx0, cz0, w, h } = DT1_SIM_REGION;
  const cx = cx0 + (w >> 1);
  const cz = cz0 + (h >> 1);
  for (const { edit } of DT1_SIM_EDITS) expect(inSimDisc((edit.x >> 4) - cx, (edit.z >> 4) - cz, 4), `(${edit.x}, ${edit.z})`).toBe(true);
  expect(inSimDisc(((last!.x + 1) >> 4) - cx, (last!.z >> 4) - cz, 4)).toBe(true);
  expect([w, h]).toEqual([2 * (4 + 3) + 1, 2 * (4 + 3) + 1]);
}, 600_000);
