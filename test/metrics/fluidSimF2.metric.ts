/**
 * F2, the worst flood (SP7c spec §12.1, Point 3 (a), D35, D39; Task 38; rulings R29), on quick and full only (fast
 * registers a skipped test, as `params.metric.ts` does for U2):
 * - **The flood** (re-posed by SP7d approval II, its spec §10.1; Task 21's scan): on full `F2_FLOOD`, the worst flood
 *   SP7d allows, the heavier by updates to rest of a 32,768-voxel paste of finite water released into a ≥ 100k-voxel dry
 *   cave net and a big permanent body breached into one (`WORST_FLOODS`: the paste); on quick `F2_QUICK_FLOOD`, the
 *   heaviest candidate by updates to rest whose quick job projects ≤ 5:20 on an EPYC 7763 draw (SP7d Task 21b's 7763
 *   rule, in `F2_QUICK_FLOOD`'s doc; the user's choice of 2026-12-17, "Más ligera solo en CI (Recomendado)"). A paste
 *   is written by `floodRunOf` before the release, untimed. Each is run from its breach until nothing is pending
 *   (`runFlood`, at most `f2TickLimit(cap)` ticks, rulings R33), the remesh throttle in Node fed with the commits' dirty
 *   columns (`remeshRing`).
 * - **Gated** (`.out/F2.json`, on quick and full; the three parts parked at 'SP7e' until S2 switched them on, approval
 *   III): `updatesOverCap` Σ updates above the cap; `diffBytesPerVoxel` the encoded column records, whole, per voxel
 *   differing from generated, at rest (NaN when not, D35): the **first rest**, the first tick after which nothing is
 *   pending. Films wait there for their drying timers, which are not movement (SP7e spec §7.3), and the timers' records,
 *   6 bytes each, are in it (SP7e spec §7.4); `remeshHz` the most sim MESH issues of one column in a 1 s window.
 * - **Recorded** (`.out/F2.recorded.json`): the trailer, pending, deferred and store-full peaks, the ticks dropped past
 *   65,535, the ticks to rest and updates, the run's figures (`timersAtRest` and `timersPeak` among them); the lake rim's
 *   `drainSeconds` and `drainResidue`. By hand, with `READ_F2_DRY=1`, `.out/F2.dry.recorded.json`: the same flood run on
 *   until its last film has dried (`diffBytesPerVoxelDry`, `ticksToDry`).
 * - **The breaches** (`WORST_FLOODS: …`): each flood the tier reads is solid at its breach, beside the body's water (of
 *   its class: permanent for a permanent body, finite for a paste) and the net's dry tagged air, before `breach()` (full:
 *   every pinned worst flood; quick: its own); a paste holds `MAX_STEP_EDITS` voxels, each side at most `MAX_COPY_SIDE`.
 * - **`tickP95Ms`** (`.out/F2.tick.json`, every tier, parked at 'SP7e' until S2 switched it on; Task 39, D30): the
 *   worst flood's busy-tick p95 read from the committed `sim.tick` record of the reference laptop
 *   (`docs/superpowers/specs/assets/sp7f/sim-tick.json`, written by `npm run bench:record`: on SP7f's code, SP7f §10,
 *   Task 23, and again on the water-motion batch's, 14917ee0, SP7f §17, "After SP7f"; SP7d's stays in
 *   `assets/sp7d/`, SP7c's in `assets/sp7c/`), recorded at the shipping cap over at least 1,200 busy ticks.
 *
 * SP7d Task 21c (rulings R33): F2's tests moved here from `fluidSim.metric.ts`, unchanged (the same harness calls, tests,
 * `.out` records, thresholds and tiers), so CI can run them apart from F1 and F3. Quick `rest` ran F2's quick flood (one
 * serial run to rest: 201 s on an EPYC 7763 in run 50002926509) beside `noise.metric.ts` (289 s) on the runner's 4
 * CPUs, the job 5:34; this file runs in `terrain-surface-default` (`.github/scripts/metricShards.mjs`; SP7d Task 27e,
 * beside a large slice before), as `dt1Sim.metric.ts` left `region.metric.ts` (SP7c Task 41b). It reads none of that
 * shard's variables (`METRICS_PROFILES`).
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { expect, test } from 'vitest';
import { SIM_MAX_UPDATES, SIM_TPS } from '../../src/core/constants';
import { colKey } from '../../src/core/coords';
import { MAX_COPY_SIDE, MAX_STEP_EDITS } from '../../src/sim/editLimits';
import { CLASS_FINITE, CLASS_PERMANENT } from '../../src/sim/permanence';
import { PERMANENT_BODY_VOXELS } from '../../src/sim/simLimits';
import { FLUID_WATER, fluidType, hasFluid, volumeOf } from '../../src/world/blocks/fluid';
import { AIR } from '../../src/world/blocks/index';
import { legRunProblem } from '../harness/benchFiles';
import { currentTier, metricTest } from '../harness/metric';
import {
  F2_FLOOD, F2_QUICK_FLOOD, f2FloodOf, f2TickLimit, floodRunOf, isWater, lakeRim, remeshRing, runFlood, runScenario,
  SCENARIO_REST_MAX, WORST_FLOODS, type FloodFigures, type FloodRun, type WorstFlood,
} from '../harness/simScenarios';

const OUT_DIR = fileURLToPath(new URL('./.out/', import.meta.url));
/** §12.1's rest bound, F1's (`SCENARIO_REST_MAX`, shared with `fluidSim.metric.ts`): the lake rim rests within it. */
const REST_MAX = SCENARIO_REST_MAX;

/** Whether value `v` holds water. */
const wet = isWater;

// ---------------------------------------------------------------- F2 (Task 38; §12.1, Point 3 (a), D35, D39)

test('remeshRing issues a column marked every 100 ms at most 10 times in 1 s, and at most 2 in flight', () => {
  // One column marked every 100 ms for 5 s, then every 50 ms (twice the throttle's rate) for 5 s more: `SIM_REMESH_MS`
  // lets it be issued at most every 100 ms, so 10 issues in a 1 s window and never 11.
  const ring = remeshRing({ slots: 8 });
  const one = Float64Array.of(colKey(0, 0));
  for (let t = 0; t < 5_000; t += 100) ring.post(one, t);
  expect(ring.maxHz, 'marked every 100 ms').toBe(10);
  for (let t = 5_000; t <= 10_000; t += 50) ring.post(one, t);
  expect(ring.maxHz, 'marked every 50 ms').toBe(10);
  // Five columns marked at once: at most `SIM_MESH_IN_FLIGHT` (2) MESH jobs run at a time.
  ring.post(Float64Array.from([1, 2, 3, 4, 5], (i) => colKey(i, 0)), 20_000);
  ring.advance(21_000);
  expect(ring.inFlightMax).toBe(2);
});

test('f2TickLimit: 60,000 ticks at cap 8,192, scaled by 8,192 ÷ the run\'s cap (rulings R33)', () => {
  // A run at a lowered `SIM_MAX_UPDATES` still reaches rest: the quick flood needs 80,365 ticks at cap 128.
  expect(f2TickLimit(8_192)).toBe(60_000);
  expect(f2TickLimit(128)).toBe(3_840_000);
  expect(f2TickLimit(3_001), 'rounded up').toBe(163_786);
  expect(f2TickLimit(SIM_MAX_UPDATES)).toBe(Math.ceil((60_000 * 8_192) / SIM_MAX_UPDATES));
});

/** A worst flood's breach as `WORST_FLOODS`' test reads it at HEAD, before `breach()`. */
interface BreachCheck {
  readonly kind: WorstFlood['kind'];
  /** The breach voxel's block is not air and it holds no fluid. */
  readonly solid: boolean;
  /**
   * A 6-neighbour holds the body's water: permanent water (the ocean wall, a permanent body), finite water (a lake, a
   * flooded cave, the paste: bit 7).
   */
  readonly besideWater: boolean;
  /** A 6-neighbour is the net's air: a dry air voxel with a cave tag. */
  readonly besideNet: boolean;
}

/**
 * `run`'s breach (§12.1): its block, and its 6 neighbours' water (of the flood's class: `CLASS_PERMANENT` for the ocean
 * wall and a permanent body, SP7d approval II; `CLASS_FINITE` for the others, the paste's water by its bit 7) and dry
 * tagged air, read in the store (a paste already written, `floodRunOf`).
 */
function breachCheck(run: FloodRun): BreachCheck {
  const { flood, view, perm } = run;
  const store = view.store;
  const [bx, by, bz] = flood.breach;
  const at = (x: number, y: number, z: number): { block: number; fluid: number; cave: number } => {
    const v = store.final(x >> 4, z >> 4);
    if (v === null) throw new Error(`breachCheck: column (${x >> 4}, ${z >> 4}) has no final set`);
    return { block: v.block(x & 15, y, z & 15), fluid: v.fluid(x & 15, y, z & 15), cave: v.cave(x & 15, y, z & 15) };
  };
  const want = flood.kind === 'oceanWall' || flood.kind === 'permanentBreach' ? CLASS_PERMANENT : CLASS_FINITE;
  store.enterRead();
  try {
    const b = at(bx, by, bz);
    let besideWater = false;
    let besideNet = false;
    for (const [x, y, z] of [[bx - 1, by, bz], [bx + 1, by, bz], [bx, by - 1, bz], [bx, by + 1, bz], [bx, by, bz - 1], [bx, by, bz + 1]] as const) {
      const n = at(x, y, z);
      if (fluidType(n.fluid) === FLUID_WATER && perm.classOf(x, y, z) === want) besideWater = true;
      if (n.block === AIR && !hasFluid(n.fluid) && (n.cave & 15) !== 0) besideNet = true;
    }
    return { kind: flood.kind, solid: b.block !== AIR && !hasFluid(b.fluid), besideWater, besideNet };
  } finally {
    store.exitRead();
  }
}

/** The lake rim's drain (§12.1 recorded, Point 1 (a), §3.8): `lakeRim` run from its break to rest. */
function lakeRimDrain(): { drainSeconds: number; drainResidue: number; ticks: number; atRest: boolean } {
  const s = lakeRim();
  const r = runScenario(s, REST_MAX);
  const gapY = s.meta.gapY!;
  // The gap column (1, 1)'s 3 × 3: x, z 0 … 47 (the box). The layer's voxels: the lake's on the gap's layer as generated.
  let eighths = 0;
  let voxelsOfLayer = 0;
  for (let z = 0; z < 48; z++) {
    for (let x = 0; x < 48; x++) {
      const v = s.world.value(x, gapY, z);
      if (wet(v)) eighths += volumeOf(v & 0xFF);
      if (wet(s.world.generated(x, gapY, z))) voxelsOfLayer++;
    }
  }
  return { drainSeconds: r.atRest ? r.ticks / SIM_TPS : Number.NaN, drainResidue: eighths / voxelsOfLayer, ticks: r.ticks, atRest: r.atRest };
}

interface F2 {
  readonly breaches: readonly BreachCheck[];
  readonly flood: FloodFigures;
  readonly drain: ReturnType<typeof lakeRimDrain>;
}

/**
 * The floods whose breaches this tier reads (rulings R29): on full every pinned worst flood (`WORST_FLOODS`, `F2_FLOOD`
 * among them); on quick the quick tier's flood alone (`F2_QUICK_FLOOD`), so CI generates one region.
 */
const breachFloods = (): readonly WorstFlood[] => (currentTier() === 'full' ? WORST_FLOODS : [F2_QUICK_FLOOD]);

/**
 * F2's figures, computed once per file: each flood of `breachFloods()` built in turn on its engine (`floodRunOf`, one
 * region's store alive at a time) and its breach read; the tier's flood (`f2FloodOf`: `F2_FLOOD` on full, the heavier;
 * `F2_QUICK_FLOOD` on quick) then breached and run (`runFlood`); then the lake rim's drain.
 */
let f2Memo: Promise<F2> | null = null;
function f2(): Promise<F2> {
  f2Memo ??= (async (): Promise<F2> => {
    const own = f2FloodOf(currentTier());
    const breaches: BreachCheck[] = [];
    let flood: FloodFigures | null = null;
    for (const w of breachFloods()) {
      const run = await floodRunOf(w);
      breaches.push(breachCheck(run));
      if (w === own) flood = runFlood(run);
    }
    if (flood === null) throw new Error('F2: the tier\'s flood is not among the floods its breaches read');
    return { breaches, flood, drain: lakeRimDrain() };
  })();
  return f2Memo;
}

/**
 * F2's timeout: whichever F2 test runs first pays `f2()`'s whole flood (the breaches test in file order; a `-t` filter
 * can hand it to another), 795 s on full on a healthy machine (SP7d Task 21, `F2_FLOOD`'s paste), so each gets about
 * twice that. Plain tests take `METRICS_TIMEOUT_SCALE` (SP6b spec §12.9) here as `metricTest` does inside, so the
 * milestone's full pass (scale 3) covers the throttled machine (Task 21 review, Important 1).
 */
const F2_TIMEOUT_MS = 1_800_000;
/** The scale of `metricTest`'s timeouts (`METRICS_TIMEOUT_SCALE`, SP6b spec §12.9), for F2's plain tests below. */
const TIMEOUT_SCALE = Number(process.env.METRICS_TIMEOUT_SCALE ?? '1');

// F2 runs on quick and full only (§12.1's tier cell "quick": cached caves regions), as `params.metric.ts` does for U2:
// fast registers a skipped test and pays nothing for the flood.
if (currentTier() === 'fast') {
  test.skip('F2: read on quick and full only (the worst flood on the caves regions; SP7c spec §12.1)', () => {});
} else {
  test('the tier\'s floods (WORST_FLOODS on full, F2_QUICK_FLOOD on quick): each breach is solid at HEAD, beside the body\'s water and the net\'s air; the paste is 32,768 voxels (SP7d approval II)', async () => {
    expect(WORST_FLOODS.map((w) => w.kind)).toEqual(['pastedWater', 'permanentBreach']);
    expect(WORST_FLOODS).toContain(F2_FLOOD);
    for (const w of [...WORST_FLOODS, F2_QUICK_FLOOD]) {
      expect(w.netVoxels, `${w.kind}: the net's voxels`).toBeGreaterThanOrEqual(100_000);
      expect(w.paste === null, `${w.kind}: a paste only on pastedWater`).toBe(w.kind !== 'pastedWater');
      if (w.paste !== null) {
        const [x0, y0, z0, x1, y1, z1] = w.paste.box;
        expect((x1 - x0) * (y1 - y0) * (z1 - z0)).toBe(MAX_STEP_EDITS);
        expect(Math.max(x1 - x0, y1 - y0, z1 - z0)).toBeLessThanOrEqual(MAX_COPY_SIDE);
        expect(w.bodyVoxels).toBe(MAX_STEP_EDITS);
      } else expect(w.bodyVoxels).toBeGreaterThan(PERMANENT_BODY_VOXELS);
    }
    const { breaches } = await f2();
    expect(breaches).toEqual(breachFloods().map((w) => ({ kind: w.kind, solid: true, besideWater: true, besideNet: true })));
  }, F2_TIMEOUT_MS * TIMEOUT_SCALE);

  metricTest('F2', ['updatesOverCap', 'diffBytesPerVoxel', 'remeshHz'], async () => {
    const { flood } = await f2();
    expect.soft(flood.atRest, `the flood at rest within ${flood.tickLimit} ticks (f2TickLimit at the cap)`).toBe(true);
    expect.soft(flood.changedVoxels, 'the voxels differing from generated equal the DiffStore\'s entries').toBe(flood.diffEntries);
    return { updatesOverCap: flood.updatesOverCap, diffBytesPerVoxel: flood.diffBytesPerVoxel, remeshHz: flood.remeshHz };
  }, F2_TIMEOUT_MS, { outName: 'F2' });

  test('F2 recorded: the trailer, pending, deferred and store-full peaks, the run, and the lake rim\'s drain', async () => {
    const { flood, drain } = await f2();
    mkdirSync(OUT_DIR, { recursive: true });
    writeFileSync(join(OUT_DIR, 'F2.recorded.json'), `${JSON.stringify({
      id: 'F2', tier: process.env.METRICS_TIER ?? null, flood: f2FloodOf(currentTier()),
      trailerBytesPeak: flood.trailerBytesPeak, pendingTicksPeak: flood.pendingTicksPeak, deferredMax: flood.deferredMax,
      storeFullDefers: flood.storeFullDefers, trailerDropped: flood.trailerDropped, ticksToRest: flood.ticksToRest, updatesTotal: flood.updatesTotal,
      drainSeconds: drain.drainSeconds, drainResidue: drain.drainResidue, run: flood, lakeRim: drain,
    }, null, 2)}\n`);
    expect(drain.atRest, 'the lake rim at rest').toBe(true);
  }, F2_TIMEOUT_MS * TIMEOUT_SCALE);

  test.runIf(process.env.READ_F2_DRY === '1')('F2 recorded: the same flood when its last film has dried', async () => {
    const own = f2FloodOf(currentTier());
    const flood = runFlood(await floodRunOf(own), { toDry: true });
    mkdirSync(OUT_DIR, { recursive: true });
    writeFileSync(join(OUT_DIR, 'F2.dry.recorded.json'), `${JSON.stringify({
      id: 'F2', tier: process.env.METRICS_TIER ?? null, flood: own,
      diffBytesPerVoxel: flood.diffBytesPerVoxel, timersAtRest: flood.timersAtRest, ticksToRest: flood.ticksToRest,
      diffBytesPerVoxelDry: flood.diffBytesPerVoxelDry, ticksToDry: flood.ticksToDry, run: flood,
    }, null, 2)}\n`);
    expect(flood.diffBytesPerVoxelDry, `dry within ${flood.tickLimit} ticks`).not.toBeNaN();
  }, F2_TIMEOUT_MS * TIMEOUT_SCALE);
}

/**
 * The committed `sim.tick` record (Task 39; SP7c §12.3, D30), `npm run bench:record`'s, re-recorded on SP7f's code
 * (SP7f §10) and again on the water-motion batch's (14917ee0; SP7f §17, "After SP7f").
 */
const SIM_TICK_JSON = fileURLToPath(new URL('../../docs/superpowers/specs/assets/sp7f/sim-tick.json', import.meta.url));
interface SimTickRecord {
  readonly date: string;
  readonly machine: string;
  readonly node: string;
  readonly cap: number;
  readonly busyTicks: number;
  readonly p50Ms: number;
  readonly p95Ms: number;
  readonly p99Ms: number;
  readonly maxMs: number;
  readonly atCapShare: number;
  readonly firstTouchTicks: number;
}

// F2.tickP95Ms reads the reference laptop's committed bench record (D30), so every tier reads the same file.
metricTest('F2', ['tickP95Ms'], () => {
  expect(existsSync(SIM_TICK_JSON), 'assets/sp7f/sim-tick.json is committed (npm run bench:record)').toBe(true);
  const r = JSON.parse(readFileSync(SIM_TICK_JSON, 'utf8')) as SimTickRecord & { readonly selectedLegs?: unknown };
  expect(legRunProblem(r), 'the bench\'s record, not a leg run of the browser\'s').toBeNull();
  expect(r.cap, 'recorded at the shipping cap').toBe(SIM_MAX_UPDATES);
  expect(r.busyTicks, 'over SIM_TICK_RUN\'s timed busy ticks').toBeGreaterThanOrEqual(1200);
  expect(r.machine, 'the reference machine named').not.toBe('');
  return { tickP95Ms: r.p95Ms };
}, 600_000, { outName: 'F2.tick' });
