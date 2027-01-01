/** SP1 bench gates (SP1 spec §7.5). Outside THRESHOLDS in SP1; changing them requires a spec amendment. */
export const P1_MAX_REGRESSION = 1.3;
export const KILL_RATIO_MAX = 1.6;
/** P1 column-stage budget (master §3.0): buildColumnSample p50 / p95 in ms on the reference machine (SP2a; p95 gated through p99). */
export const COLUMN_P50_MAX_MS = 0.7;
export const COLUMN_P95_MAX_MS = 1.2;
/**
 * The real T stage's `terrain.real` p50 in ms per column, its ColumnSample included (SP3b §10 at 4 ms); SP3e §7 gates
 * `terrain.islands` (floating_islands cluster columns) at the same bound. SP6a §10.5 (D24, the master's P1) raises it to
 * 10 ms with the caves in T (the cave families, their caps and the tag) and adds `TERRAIN_P99_MAX_MS`, 20 ms, on both rows.
 * SP6a ruling R14 (the user's, 2026-11-04) sets each gate still missed after D25's last lever (15g) to the worst 15g run
 * × 1.15, rounded up to 0.5 ms: `terrain.real` p50 10 → 13 ms (its p99 met, 20 ms kept), and `terrain.islands` its own
 * gates, `ISLANDS_P50_MAX_MS` 10 → 14.5 ms and `ISLANDS_P99_MAX_MS` 20 → 26.5 ms.
 */
export const TERRAIN_P50_MAX_MS = 13;
export const TERRAIN_P99_MAX_MS = 20;
export const ISLANDS_P50_MAX_MS = 14.5;
export const ISLANDS_P99_MAX_MS = 26.5;
/**
 * SP7a §13.5 (D32, Point 4; master §7's T: aquifer row): T's aquifer step alone (`aquifer.column`: `aquiferColumn` over
 * `terrain.real`'s candidate columns, the phases before it untimed), p50 and p99 in ms. The T gates above stay.
 */
export const AQUIFER_P50_MAX_MS = 1.0;
export const AQUIFER_P99_MAX_MS = 2.5;
/**
 * SP3d (its spec §9, master §7): the vertical 128² density slice on one thread (`slice.vertical128`), one slice part at
 * PART_BUDGET of the heaviest noise tree (`slice.partWorst`, which pins the work unit of spec §5.2) and one slider commit
 * of a session whose two trees are at the 128 KiB cap (`session.commitMaxTree`), p50 in ms.
 */
export const SLICE_V128_P50_MAX_MS = 300;
export const SLICE_PART_P50_MAX_MS = 250;
export const SESSION_COMMIT_P50_MAX_MS = 4;
/**
 * SP6a §7.4, §10.5 (D13): the horizontal 128² `caves` slice, 256 blocks across, on one thread (`slice.caves128`), p50 in
 * ms; a miss makes the slice redraw on release instead of during a drag and goes to the user.
 */
export const SLICE_CAVES_P50_MAX_MS = 300;
/**
 * SP6b §9.2 (D10): the same plane in the `biome3d` field ("Cave biome": the cave tags, then T's cave-biome step), on one
 * thread (`slice.biome3d128`), p50 in ms.
 */
export const SLICE_BIOME3D_P50_MAX_MS = 300;
/**
 * SP4a §9.3 (master §7's L and Mesh rows): one column's light job (`light.column`: the region copy, the BFS and the
 * 24 output sections) and one non-trivial section's padded copy and mesh (`mesh.section`), p50 and p99 in ms (p99 as
 * the upper bound of p95, the `column.sample` precedent). SP7a §13.5 (D14, D32) gates `light.column.lava`, the same job
 * on columns whose light region holds generated lava (its block-light BFS open), at the same LIGHT_P50_MAX_MS /
 * LIGHT_P99_MAX_MS.
 */
export const LIGHT_P50_MAX_MS = 4;
export const LIGHT_P99_MAX_MS = 8;
export const MESH_P50_MAX_MS = 1.0;
export const MESH_P99_MAX_MS = 2.5;
/**
 * SP5a §6.2: one edit's relight (`relight.edit`: the sim's `relightMs` of a one-edit `applyEdits`), p95 in ms, gated
 * through p99 (the upper bound of p95, the `column.sample` precedent), so stricter than the spec's p95.
 */
export const RELIGHT_P95_MAX_MS = 3;
/**
 * SP7b §13.3 (a new gate, a TIGHTEN approved with the spec): the reveal manager's per-frame step (`reveal.frame`: one
 * `step` over the synthetic worst case, 32 revealing spring columns of 1,000 listed quads each and one arrival step
 * for all, a fake backend that only counts), p95 in ms, gated through p99 (the upper bound of p95, as `relight.edit`).
 */
export const REVEAL_FRAME_P95_MAX_MS = 0.25;
/**
 * SP7c §12.3 (Point 3 (a), D30; a new gate approved with the spec, M:2015's "P1 tick p95 ≤ 4 ms"): the sim's busy tick
 * on the worst flood (`sim.tick`: one `tick` of the store-backed engine, its commit and relight included, on F2's worst
 * flood from its breach, over ticks that ran at least one update or were held (§2.3), first touches included), p95 in
 * ms, gated through p99 (the upper bound of p95, as `reveal.frame`). `SIM_MAX_UPDATES` is set by it (§4.2), never this
 * bound.
 */
export const SIM_TICK_P95_MAX_MS = 4;
/**
 * SP5b §6.2: one flush's synchronous part (`persist.flush`: the sim's `flushSyncPart`, the dirty walk, the encode of
 * each column and the batch, for 64 dirty columns), p99 in ms. SP7c §5.5, §12.3 gate `persist.flush.flood` at the same
 * bound: the same part with the worst flood's state at its peak of pending ticks (every column holding entries or ticks
 * marked dirty, the trailers included).
 */
export const PERSIST_FLUSH_P99_MAX_MS = 2;
/**
 * SP5c §10.3: one maximum paste through the sim's `applyEdits` (its `editMs`), p99 in ms, absolute only: `paste.max`
 * (32,768 solid changes; about twice the recon's 411 ms in sub-batches) and `paste.maxLit` (32,768 changes of house
 * shells with glass and wall torches, the relight-heavy case).
 */
export const PASTE_MAX_P99_MAX_MS = 800;
export const PASTE_LIT_P99_MAX_MS = 1600;
/**
 * D31's rule (SP5c §10.3, D31), applied once before the cap is coded: `paste.maxLit`'s p50 above `D31_LIT_P50_MAX_MS`
 * (2,000 ms visible, less Chrome's expected 1.2× and the remesh) or `paste.max`'s p99 above `D31_MAX_P99_MAX_MS` lowers
 * `MAX_STEP_EDITS` from 32,768 to 16,384 (D12's alternative).
 */
export const D31_LIT_P50_MAX_MS = 1500;
export const D31_MAX_P99_MAX_MS = 800;

/**
 * `terrain.islands`' run (SP3e §7): 256 timed iterations after exactly one warm-up call, each call on the next of its
 * ISLANDS_COLUMNS precomputed cluster columns, so no column is generated twice. tinybench warms up until both
 * `warmupIterations` and `warmupTime` (250 ms when unset) are reached, so `warmupTime: 0` is what keeps the warm-up
 * to one call: unset, a 3.5 ms column gave about 70 more, and a column under about 1 ms would run past the 512.
 */
export const ISLANDS_RUN = Object.freeze({ iterations: 256, time: 0, warmupIterations: 1, warmupTime: 0 });
export const ISLANDS_COLUMNS = 512;

/**
 * The SP4a rows' runs (§9.3), on `ISLANDS_RUN`'s pattern: exactly one warm-up call, then one timed call per lit column
 * (`light.column`, 256) or per non-trivial section (`mesh.section`, 1024). Each row walks its items cyclically, so the
 * probe and the warm-up take the first two and the last two timed calls take them again: every item is timed once.
 * `light.column.lava` (SP7a) runs on LIGHT_RUN; SP7a §13.5 widens `mesh.section`'s sample (and `mesh.xray`'s, the same
 * sections) to the 1024 sections plus the settle windows' (D32, rulings P42), each timed once: MESH_RUN with its
 * iterations set to the sample's length.
 */
export const LIGHT_RUN = Object.freeze({ iterations: 256, time: 0, warmupIterations: 1, warmupTime: 0 });
export const MESH_RUN = Object.freeze({ iterations: 1024, time: 0, warmupIterations: 1, warmupTime: 0 });
/** `light.column.lake`'s run (SP8b1 §7), on the same pattern: 240 timed calls, each of its 48 columns five times. */
export const LIGHT_LAKE_RUN = Object.freeze({ iterations: 240, time: 0, warmupIterations: 1, warmupTime: 0 });
/**
 * `relight.edit`'s run (SP5a §6.2), on the same pattern: one probe, one warm-up, 256 timed calls, each the next edit of
 * its 6-edit cycle, so the 258 calls are 43 whole turns and the region ends as it began.
 */
export const RELIGHT_RUN = Object.freeze({ iterations: 256, time: 0, warmupIterations: 1, warmupTime: 0 });
/**
 * `persist.flush`'s run (SP5b §6.2), on the same pattern: one probe, one warm-up, 256 timed calls, each marking its 64
 * columns dirty again (untimed: the take clears them) and flushing them.
 */
export const PERSIST_RUN = Object.freeze({ iterations: 256, time: 0, warmupIterations: 1, warmupTime: 0 });
/**
 * `sim.tick`'s run (SP7c §12.3), on the same pattern: one probe, one warm-up, then 1,200 timed calls, each advancing the
 * flood to its next tick with at least one update or held (§2.3's held tick, rulings R36; the idle ticks between
 * untimed) and timing that tick, so the 1,202 calls are the flood's first 1,202 busy ticks from its breach.
 */
export const SIM_TICK_RUN = Object.freeze({ iterations: 1200, time: 0, warmupIterations: 1, warmupTime: 0 });
/**
 * `sim.classify`'s run (SP7c §12.3, §2.3), on the same pattern: one probe and one warm-up; its iterations are set at the
 * call to the classified columns' count (every interior column of the flood's region holding water), cyclic, so each
 * column is timed once (each call on a fresh classifier, so the repeated first two are as cold as the rest).
 */
export const SIM_CLASSIFY_RUN = Object.freeze({ time: 0, warmupIterations: 1, warmupTime: 0 });
/** `SIM_MAX_UPDATES_TRY`'s bounds (SP7c §4.2): the caps Task 39 halves through, 8,192 down to 256. */
const SIM_TRY_MIN = 256;
const SIM_TRY_MAX = 8192;

/**
 * The sim rows' environment (SP7c §12.3, §4.2): `SIM_MAX_UPDATES_TRY` the engine's cap for the run (a power of two in
 * 256 … 8,192; unset: `SIM_MAX_UPDATES`); `only`, whether `SIM_BENCH_ONLY=1` is set (since SP7d the row filter itself is
 * `parseBenchOnly`'s). Both are trials: `BENCH_RECORD=1` with either throws, so a record always measures every row at
 * the shipping cap; a bad try throws.
 */
export function parseSimBenchEnv(env: Readonly<Record<string, string | undefined>>): { readonly only: boolean; readonly cap: number | null } {
  const only = env.SIM_BENCH_ONLY === '1';
  const tryRaw = env.SIM_MAX_UPDATES_TRY;
  if (env.BENCH_RECORD === '1' && (only || tryRaw !== undefined)) {
    throw new Error('BENCH_RECORD=1 records every row at SIM_MAX_UPDATES: not with SIM_BENCH_ONLY or SIM_MAX_UPDATES_TRY');
  }
  if (tryRaw === undefined) return { only, cap: null };
  const cap = Number(tryRaw);
  if (!Number.isInteger(cap) || cap < SIM_TRY_MIN || cap > SIM_TRY_MAX || (cap & (cap - 1)) !== 0) {
    throw new Error(`SIM_MAX_UPDATES_TRY '${tryRaw}': a power of two in ${SIM_TRY_MIN} … ${SIM_TRY_MAX}`);
  }
  return { only, cap };
}
/**
 * `paste.max`'s and `paste.maxLit`'s runs (SP5c §10.3), on the same pattern: one probe, one warm-up, then 16 (solid) or
 * 8 (lit, about 25 s) timed calls, each a maximum paste and its untimed undo, so the region ends as it began.
 */
export const PASTE_RUN = Object.freeze({ iterations: 16, time: 0, warmupIterations: 1, warmupTime: 0 });
export const PASTE_LIT_RUN = Object.freeze({ iterations: 8, time: 0, warmupIterations: 1, warmupTime: 0 });

/**
 * `terrain.caves.warm`'s run (SP6a §10.5, the streaming case): `fillColumnT` on the columns of a `WARM_SPIRAL` ×
 * `WARM_SPIRAL` square spiral of neighbours (`spiralCells`) on one GenContext, so its carver path cache warms as a
 * streamed world's does; the probe and the warm-up take the first two columns and the 254 timed calls the rest, so each
 * of the 256 columns is filled once (a second fill would hit the context's column cache).
 */
export const WARM_SPIRAL = 16;
export const TERRAIN_WARM_RUN = Object.freeze({ iterations: 254, time: 0, warmupIterations: 1, warmupTime: 0 });
/**
 * `carver.paths` (SP6a §10.5): each call computes one path per kind, cold (`carverPath`, no cache), cycling over this
 * many sources per kind whose roll succeeds.
 */
export const CARVER_PATH_SOURCES = 64;

/**
 * The first n² cells of a square spiral from (0, 0) as [dx, dz]: east 1, south 1 (+z), west 2, north 2, east 3, …, each
 * cell next to the one before; they fill an n × n square (x and z in −⌊(n − 1)/2⌋ … ⌊n/2⌋). n an integer ≥ 1.
 */
export function spiralCells(n: number): Array<readonly [number, number]> {
  if (!Number.isInteger(n) || n < 1) throw new RangeError(`spiralCells: ${n} is not an integer ≥ 1`);
  const out: Array<readonly [number, number]> = [[0, 0]];
  const dirs = [[1, 0], [0, 1], [-1, 0], [0, -1]] as const;
  let x = 0, z = 0;
  for (let leg = 0; out.length < n * n; leg++) {
    const [dx, dz] = dirs[leg & 3]!;
    const len = (leg >> 1) + 1;
    for (let k = 0; k < len && out.length < n * n; k++) {
      x += dx;
      z += dz;
      out.push([x, z]);
    }
  }
  return out;
}

/**
 * Every gated bench row, in measurement order: `noise.bench.ts` measures exactly these, and `test/baselines.json`
 * records every one (a unit test), so a row added without `npm run bench:record` cannot stay ungated.
 * SP3a §7 appends `store.alloc` and `terrain.provisional`; SP3b §10 appends `density.corner` and replaces
 * `terrain.provisional` by `terrain.real`; SP3c §7 appends `surface.column` (the surface pass alone); SP3d §9 appends
 * the slice rows `slice.vertical128`, `slice.horizontal128`, `slice.partWorst` and the session row `session.commitMaxTree`;
 * SP3e §7 appends `terrain.islands` (fillColumnT on floating_islands at cluster columns); SP4a §9.3 appends
 * `light.column` (one column's light job) and `mesh.section` (one non-trivial section's padded copy and mesh); SP5a §6.2
 * appends `relight.edit` (one edit's relight); SP5b §6.2 appends `persist.flush` (one flush's synchronous part); SP5c
 * §10.3 appends `paste.max` and `paste.maxLit` (one maximum paste, solid and relight-heavy); SP6a §10.5 appends
 * `terrain.caves.warm` (T over a spiral of neighbours, the carver path cache warm), `carver.paths` (one path per carver
 * kind, cold) and `mesh.xray` (the X-ray pass alone over `mesh.section`'s sections), inserts `density.cornerInlined`
 * (the kill criterion's hand-inlined default expression over `density.corner`'s corners, test/bench/inlined.ts) right
 * after `density.corner`, where it is measured, and appends `slice.caves128` (§7.4: the horizontal 128² `caves` slice,
 * measured last). SP6b §12.5 (D25) inserts `caveBiome.column` (T's cave-biome step alone: the column pass and the picks
 * at T's tagged voxels) right after `terrain.real`, where it is measured, `slice.biome3d128` (§9.2: the same plane as
 * `slice.caves128` in the `biome3d` field) right after `slice.caves128`, where it is measured, and appends `cull.walk.rd12` and
 * `cull.walk.rd16` (D25's culling checkpoint: one full walk of cave culling, §8.2, from a cave pose over the RD 12 and
 * RD 16 discs' `connectivity15` as meshed in Node), measured last, after the region they walk is generated and meshed.
 * SP7a §13.5 (D32) inserts `aquifer.column` (T's aquifer step alone, gated at AQUIFER_P50_MAX_MS / AQUIFER_P99_MAX_MS)
 * right after `terrain.real` and `decorate.column` (D with its settle on the interior columns of `light.column`'s region
 * and of the first settle window, recorded against master's 3 / 8 ms, gated only by the ratio) right after
 * `light.column`, where each is measured. SP7a §13.5 (D14, D32) inserts `light.column.lava` (light.column's job on
 * 256 columns of a scanned area whose light region holds generated lava, rulings P43, gated at LIGHT_P50_MAX_MS /
 * LIGHT_P99_MAX_MS) right after `light.column`, before `decorate.column`, where it is measured. SP7b §13.3 inserts
 * `reveal.table` (D's step 2b alone: `arrivalTable` on the first settle window's spring column, recorded) right after
 * `decorate.column` and `reveal.frame` (the reveal manager's per-frame step over a synthetic worst case, gated at
 * REVEAL_FRAME_P95_MAX_MS) right after `mesh.section`, where each is measured. SP7c §12.3 inserts, right after `paste.maxLit`,
 * where they are measured: `sim.classify` (one column's first touch: a fresh permanence classifier and the first
 * `classOf` of a water voxel there, its connection search, its neighbours' and its derivation; recorded), `sim.tick`
 * (the worst flood's busy tick, gated at SIM_TICK_P95_MAX_MS) and `persist.flush.flood` (`persist.flush`'s part at the
 * flood's peak of pending ticks, trailers included, gated at PERSIST_FLUSH_P99_MAX_MS). SP8a §4.5 inserts `decorate.tint`
 * (D's tint sampler alone: `writeTint` over `decorate.column`'s columns, gated only by the ratio) right after
 * `decorate.column`, where it is measured. SP8b1 §7 inserts `light.column.lake` (light.column's job on 48 columns with a
 * lava lake, recorded) right after `light.column.lava`,
 * and `decorate.column.contacts` (D over 64 amplified columns full of lava and water, whose contacts turn to rock, gated at
 * DECORATE_CONTACTS_P99_MAX_MS) right after `decorate.column`, where each is measured.
 */
export const BENCH_ROWS = [
  'calibration.fmix32', 'lattice3.slice', 'perm512.slice', 'lattice3.random', 'perm512.random', 'normal.z2.climateC',
  'normal.z3.density3d', 'spline.offset', 'spline.mix3', 'detErf', 'stageHashes.genKey', 'column.point', 'column.sample',
  'map.tile.b64.biome', 'map.tile.b16.relief', 'worker.configure', 'map.tile.b256.biome', 'map.tile.b256.relief',
  'store.alloc', 'density.corner', 'density.cornerInlined', 'terrain.real', 'aquifer.column', 'caveBiome.column', 'surface.column',
  'slice.vertical128', 'slice.horizontal128', 'slice.partWorst', 'session.commitMaxTree', 'terrain.islands',
  'light.column', 'light.column.lava', 'light.column.lake', 'decorate.column', 'decorate.column.contacts', 'decorate.tint', 'reveal.table', 'mesh.section', 'reveal.frame', 'relight.edit', 'persist.flush', 'paste.max', 'paste.maxLit',
  'sim.classify', 'sim.tick', 'persist.flush.flood',
  'terrain.caves.warm', 'carver.paths', 'mesh.xray', 'slice.caves128', 'slice.biome3d128', 'cull.walk.rd12', 'cull.walk.rd16',
] as const;

export type BenchRow = (typeof BENCH_ROWS)[number];

/**
 * SP7f §6.5, §15: D's target on the caves regions' heavy columns, p99 in ms. Printed by `decorate.heavy`, not a gate and
 * not a row of `BENCH_ROWS` (a row would need `test/baselines.json` recorded again): the exit reads the lines.
 */
export const DECORATE_P99_MAX_MS = 8;

/**
 * SP8b1 §4.8, §7 (a new gate, the user's answer of 2026-12-31): D with contact rock over 64 amplified columns full of lava
 * and water (`decorate.column.contacts`), p99 in ms. Read at 16.6 to 16.7 with the clocks checked, and at 17.5 in one
 * filtered run whose clocks were not; the goal was `DECORATE_P99_MAX_MS`.
 */
export const DECORATE_CONTACTS_P99_MAX_MS = 20;

/**
 * SP8b1 §7: `decorate.column` p50 in ms, the limit the design set (1.3 × 1.1285, the baseline before SP8b1). Absolute,
 * since the row's ratio gate went up to 1.60 ms when `test/baselines.json` was recorded again with contact rock.
 */
export const DECORATE_P50_MAX_MS = 1.47;

/** One region's `decorate.heavy` line: its columns, the nearest-rank p50 and p99 and the worst D in ms, p99 against `DECORATE_P99_MAX_MS`. */
export function decorateHeavyLine(label: string, ms: readonly number[]): string {
  const sorted = Float64Array.from(ms).sort();
  const q = (p: number): number => sorted[Math.max(0, Math.ceil(p * sorted.length) - 1)]!;
  const p99 = q(0.99);
  return `decorate.heavy ${label}: ${ms.length} columns, p50 ${q(0.5).toFixed(3)} ms, p99 ${p99.toFixed(3)} ms, max ${q(1).toFixed(3)} ms; `
    + `p99 ${p99 <= DECORATE_P99_MAX_MS ? 'within' : 'OVER'} ${DECORATE_P99_MAX_MS} ms`;
}

/** SP7d §6.1: the rows `SIM_BENCH_ONLY=1` stands for. */
const SIM_ROWS: readonly BenchRow[] = ['sim.classify', 'sim.tick', 'persist.flush.flood'];
/**
 * The rows every filtered run measures: the calibration (each ratio's divisor) and the Node sentinel, `column.point`
 * (`SENTINEL_BENCH_ROW`, `test/harness/sentinels.ts`; a literal here, since gates.ts imports no harness, pinned equal by
 * `test/unit/benchGates.test.ts`).
 */
const ALWAYS_ROWS: readonly BenchRow[] = ['calibration.fmix32', 'column.point'];

/**
 * The bench's row filter (SP7d §6.1, generalising SP7c's `SIM_BENCH_ONLY`): `BENCH_ONLY=<row>,<row>` (a comma list of
 * `BENCH_ROWS` names, no spaces) or `SIM_BENCH_ONLY=1` (`sim.classify`, `sim.tick` and `persist.flush.flood`), the set
 * always holding `ALWAYS_ROWS`; null when neither is set (every row). A filtered run is a development filter: it gates
 * nothing and records nothing (records stay full-only), so an unknown row, both variables, `BENCH_RECORD=1` and
 * `SIM_TICK_OUT=1` throw.
 */
export function parseBenchOnly(env: Readonly<Record<string, string | undefined>>): ReadonlySet<BenchRow> | null {
  const list = env.BENCH_ONLY;
  const sim = env.SIM_BENCH_ONLY === '1';
  if (list === undefined && !sim) return null;
  if (list !== undefined && sim) throw new Error('BENCH_ONLY and SIM_BENCH_ONLY=1: set one');
  if (env.BENCH_RECORD === '1') throw new Error('BENCH_RECORD=1 records every row: not with BENCH_ONLY or SIM_BENCH_ONLY');
  if (env.SIM_TICK_OUT === '1') throw new Error('SIM_TICK_OUT=1 writes the record from a full run only');
  const rows: readonly string[] = BENCH_ROWS;
  const out = new Set<BenchRow>(ALWAYS_ROWS);
  for (const name of list === undefined ? SIM_ROWS : list.split(',')) {
    if (!rows.includes(name)) throw new Error(`BENCH_ONLY: unknown row '${name}'`);
    out.add(name as BenchRow);
  }
  return out;
}

/**
 * A filtered run's sentinel verdict (SP7d §6.1; plan: the Node sentinel's band is P1's own rule): `column.point`'s
 * ratio within `P1_MAX_REGRESSION` × its baseline ratio, as `SENTINEL in band (…)` or `SENTINEL out of band (…)`;
 * `SENTINEL no baseline (…)` when the baselines lack the row. The run measured the row (`ALWAYS_ROWS`), else this throws.
 */
export function sentinelLine(baseline: Baselines | null, kernels: Readonly<Record<string, BenchKernel>>): string {
  const name = ALWAYS_ROWS[1]!;
  const k = kernels[name];
  if (k === undefined) throw new Error(`sentinelLine: the run did not measure ${name}`);
  const b = baseline?.kernels[name];
  if (b === undefined) return `SENTINEL no baseline (${name} ratio ${k.ratio.toFixed(3)}; test/baselines.json lacks the row)`;
  const out = k.ratio > b.ratio * P1_MAX_REGRESSION;
  return `SENTINEL ${out ? 'out of band' : 'in band'} (${name} ratio ${k.ratio.toFixed(3)} ${out ? '>' : '≤'} ${P1_MAX_REGRESSION} × baseline ${b.ratio.toFixed(3)})`;
}

export interface BenchKernel {
  readonly nsPerEval: number;
  /**
   * nsPerEval ÷ the mean of the calibration kernel's nsPerEval measured immediately before and immediately after this
   * row, in the same run (SP5a Task 43b: `CALIBRATION_BESIDE_RUN`, `measureBracketed`), so both share one clock state;
   * `calibration.fmix32` is its own divisor (ratio 1).
   */
  readonly ratio: number;
}

/**
 * SP5a Task 43b: the calibration run beside each row, tinybench options for the `calibration.fmix32` kernel measured
 * immediately before and immediately after every other row (20 ms of warm-up, then at least 100 ms timed). On the
 * i7-12700H the busy P-core leaves its turbo window (4.7 GHz) after about 30-40 s of the run and drops to 3.0-3.9 GHz
 * (Task 40c); one calibration taken first, at turbo, divided the late rows measured throttled. In Task 43b's probe
 * (2026-10-29, the task report) windows of 25 to 400 ms read the same p50 (0.635-0.638 ns at turbo, 12 runs each between
 * bursts of other work), so 100 ms is stable with margin.
 */
export const CALIBRATION_BESIDE_RUN = Object.freeze({ time: 100, warmupTime: 20 });

/**
 * SP5a Task 43b (review I2): the calibrations before and after a row agree when the larger is within 5 % of the smaller
 * (`calibrationSpread`). A row that straddles the turbo drop (or a transient) sees them differ, by 15-50 % between 4.7 GHz
 * and 3.0-3.9 GHz, and runs again, up to `ROW_ATTEMPTS_MAX` runs in all (`measureBracketed`).
 */
export const CALIBRATION_SPREAD_MAX = 0.05;
export const ROW_ATTEMPTS_MAX = 3;

/** How far apart two calibrations are: the larger ÷ the smaller, minus 1 (0 when equal). */
export function calibrationSpread(before: number, after: number): number {
  return Math.max(before, after) / Math.min(before, after) - 1;
}

/** One bracketed row: the row's run kept, the calibrations before and after it, its divisor and how often it ran. */
export interface BracketedRun<R> {
  readonly result: R;
  readonly before: number;
  readonly after: number;
  /** The row's divisor (`benchKernels`' `beside`): the mean of `before` and `after`. */
  readonly divisor: number;
  /** How many times the row ran (1 when its first calibrations agreed). */
  readonly runs: number;
}

/**
 * SP5a Task 43b (review I2): a row between a calibration immediately before it and one immediately after it, so its
 * divisor (their mean) shares the row's clock even when the CPU leaves its turbo window during the row. When the two
 * differ by more than `CALIBRATION_SPREAD_MAX` the clock moved under the row: `rerun` resets the row's state (awaited,
 * before the fresh calibrations: SP7c's `sim.tick` rebuilds its flood) and the row runs again between two fresh
 * calibrations, up to `ROW_ATTEMPTS_MAX` runs; the first run whose calibrations agree is kept, else the run with the
 * smallest spread.
 */
export async function measureBracketed<R>(
  calibrate: () => Promise<number>, row: () => Promise<R>, rerun: () => void | Promise<void> = () => {},
): Promise<BracketedRun<R>> {
  let kept: BracketedRun<R> | null = null;
  for (let runs = 1; runs <= ROW_ATTEMPTS_MAX; runs++) {
    if (runs > 1) await rerun();
    const before = await calibrate();
    const result = await row();
    const after = await calibrate();
    const spread = calibrationSpread(before, after);
    if (kept === null || spread < calibrationSpread(kept.before, kept.after)) kept = { result, before, after, divisor: (before + after) / 2, runs };
    if (spread <= CALIBRATION_SPREAD_MAX) return kept;
  }
  return { ...kept!, runs: ROW_ATTEMPTS_MAX };
}

/** A row's ratio: its ns per evaluation ÷ its divisor, the calibration measured beside it (SP5a Task 43b), to 3 decimals. */
export function ratioOf(rowNs: number, calibNs: number): number {
  return Math.round((rowNs / calibNs) * 1000) / 1000;
}

/**
 * The run's kernels from each row's p50 ns per evaluation (`ns`) and its divisor (`beside`: `measureBracketed`'s mean of
 * the calibrations immediately before and after the row, `calibration.fmix32` beside itself): nsPerEval to 3 decimals
 * and `ratioOf` the two. A row with no calibration beside it throws.
 */
export function benchKernels(ns: Readonly<Record<string, number>>, beside: Readonly<Record<string, number>>): Record<string, BenchKernel> {
  const out: Record<string, BenchKernel> = {};
  for (const [name, v] of Object.entries(ns)) {
    const calib = beside[name];
    if (calib === undefined) throw new Error(`benchKernels: no calibration beside row '${name}'`);
    out[name] = { nsPerEval: Math.round(v * 1000) / 1000, ratio: ratioOf(v, calib) };
  }
  return out;
}

export interface Baselines {
  readonly machine: string;
  readonly node: string;
  readonly date: string;
  readonly kernels: Readonly<Record<string, BenchKernel>>;
  readonly killRatio: number;
}

/**
 * The ratio gates (each row within `P1_MAX_REGRESSION` × its baseline ratio; rows without a baseline are skipped) and
 * the kill criterion. `exempt` (SP3c §7, `BENCH_EXEMPT`) names rows whose ratio gate is skipped: each such row with a
 * baseline is printed through `log` as `<row>: exempt, ratio r vs baseline b` instead. The kill criterion is never
 * exempt (nor are the absolute gates, which `absoluteGateFailures` checks).
 */
export function gateFailures(
  baseline: Baselines | null, kernels: Readonly<Record<string, BenchKernel>>, killRatio: number, exempt: readonly string[],
  log: (line: string) => void = (line) => { console.log(line); },
): string[] {
  const out: string[] = [];
  if (killRatio > KILL_RATIO_MAX) out.push(`kill criterion: lattice3/perm512 = ${killRatio.toFixed(3)} > ${KILL_RATIO_MAX}`);
  if (baseline !== null) {
    for (const [name, k] of Object.entries(kernels)) {
      const b = baseline.kernels[name];
      if (b === undefined) continue;
      if (exempt.includes(name)) {
        log(`${name}: exempt, ratio ${k.ratio.toFixed(3)} vs baseline ${b.ratio.toFixed(3)}`);
        continue;
      }
      if (k.ratio > b.ratio * P1_MAX_REGRESSION) out.push(`${name}: ratio ${k.ratio.toFixed(3)} > ${P1_MAX_REGRESSION} × baseline ${b.ratio.toFixed(3)}`);
    }
  }
  return out;
}

/**
 * `BENCH_EXEMPT` (SP3c §7): a comma-separated list of `BENCH_ROWS` names (blanks around a name ignored, repeats kept
 * once); unset or empty → []. An unknown name or an empty entry throws, so a typo fails the run instead of gating
 * the row. `npm run bench:record` never reads it.
 */
export function parseBenchExempt(value: string | undefined): string[] {
  if (value === undefined || value.trim() === '') return [];
  const rows: readonly string[] = BENCH_ROWS;
  const out: string[] = [];
  for (const raw of value.split(',')) {
    const name = raw.trim();
    if (name === '') throw new Error(`BENCH_EXEMPT: empty entry in '${value}'`);
    if (!rows.includes(name)) throw new Error(`BENCH_EXEMPT: unknown bench row '${name}' (one of ${BENCH_ROWS.join(', ')})`);
    if (!out.includes(name)) out.push(name);
  }
  return out;
}

/** The absolute latencies the bench gates, in ms per call (`columnP95` is the measured p99, an upper bound of p95). */
export interface AbsoluteLatencies {
  readonly columnP50: number;
  readonly columnP95: number;
  readonly terrainP50: number;
  /** SP6a §10.5 (D24): `terrain.real` p99, gated at TERRAIN_P99_MAX_MS. */
  readonly terrainP99: number;
  /** SP7a §13.5 (D32): `aquifer.column` p50 and p99, gated at AQUIFER_P50_MAX_MS and AQUIFER_P99_MAX_MS. */
  readonly aquiferP50: number;
  readonly aquiferP99: number;
  /** SP3d §9: `slice.vertical128`, `slice.partWorst` and `session.commitMaxTree` p50. */
  readonly sliceV128P50: number;
  readonly slicePartP50: number;
  readonly sessionCommitP50: number;
  /** SP3e §7: `terrain.islands` p50 (floating_islands cluster columns), gated at ISLANDS_P50_MAX_MS (SP6a R14). */
  readonly islandsP50: number;
  /** SP6a §10.5 (D24): `terrain.islands` p99, gated at ISLANDS_P99_MAX_MS (SP6a R14). */
  readonly islandsP99: number;
  /** SP4a §9.3: `light.column` and `mesh.section` p50 and p99 (p99 bounds p95 from above). */
  readonly lightP50: number;
  readonly lightP99: number;
  /** SP7a §13.5 (D14, D32): `light.column.lava` p50 and p99, gated at LIGHT_P50_MAX_MS and LIGHT_P99_MAX_MS. */
  readonly lightLavaP50: number;
  readonly lightLavaP99: number;
  /** SP8b1 §7: `decorate.column` p50, gated at DECORATE_P50_MAX_MS. */
  readonly decorateP50: number;
  /** SP8b1 §4.8: `decorate.column.contacts` p99, gated at DECORATE_CONTACTS_P99_MAX_MS. */
  readonly decorateContactsP99: number;
  readonly meshP50: number;
  readonly meshP99: number;
  /** SP7b §13.3: `reveal.frame` p99 (the upper bound of p95), gated at REVEAL_FRAME_P95_MAX_MS. */
  readonly revealFrameP95: number;
  /** SP5a §6.2: `relight.edit` p99 (the upper bound of p95), gated at RELIGHT_P95_MAX_MS. */
  readonly relightP95: number;
  /** SP5b §6.2: `persist.flush` p99, gated at PERSIST_FLUSH_P99_MAX_MS. */
  readonly persistFlushP99: number;
  /** SP5c §10.3: `paste.max` and `paste.maxLit` p99, gated at PASTE_MAX_P99_MAX_MS and PASTE_LIT_P99_MAX_MS. */
  readonly pasteMaxP99: number;
  readonly pasteLitP99: number;
  /** SP7c §12.3: `sim.tick` p99 (the upper bound of p95), gated at SIM_TICK_P95_MAX_MS. */
  readonly simTickP95: number;
  /** SP7c §5.5, §12.3: `persist.flush.flood` p99, gated at PERSIST_FLUSH_P99_MAX_MS. */
  readonly persistFlushFloodP99: number;
  /** SP6a §7.4, §10.5: `slice.caves128` p50, gated at SLICE_CAVES_P50_MAX_MS (ruling P51). */
  readonly sliceCaves128P50: number;
  /** SP6b §9.2: `slice.biome3d128` p50, gated at SLICE_BIOME3D_P50_MAX_MS. */
  readonly sliceBiome3d128P50: number;
}

/**
 * The absolute gates (P1 column budget, SP2a; the real T budget, SP3b, its p50 and p99 with caves, SP6a; the slice and
 * session commit budgets, SP3d; the light and mesh budgets, SP4a; the relight budget, SP5a; the flush's synchronous part,
 * SP5b; the maximum pastes, SP5c; the caves slice, SP6a; the cave-biome slice, SP6b; T's aquifer step and the light job
 * on generated lava, SP7a; the reveal manager's per-frame step, SP7b; the sim's busy tick and the flush at a flood's peak,
 * SP7c; D with contact rock, SP8b1): checked by `npm run bench` and before `npm run bench:record` writes, so a record
 * refuses to write when one fails.
 */
export function absoluteGateFailures(l: AbsoluteLatencies): string[] {
  const out: string[] = [];
  if (l.columnP50 > COLUMN_P50_MAX_MS) out.push(`P1 column p50 ${l.columnP50.toFixed(3)} ms > ${COLUMN_P50_MAX_MS} ms`);
  if (l.columnP95 > COLUMN_P95_MAX_MS) out.push(`P1 column p95 ${l.columnP95.toFixed(3)} ms > ${COLUMN_P95_MAX_MS} ms`);
  if (l.terrainP50 > TERRAIN_P50_MAX_MS) out.push(`terrain.real p50 ${l.terrainP50.toFixed(3)} ms > ${TERRAIN_P50_MAX_MS} ms`);
  if (l.terrainP99 > TERRAIN_P99_MAX_MS) out.push(`terrain.real p99 ${l.terrainP99.toFixed(3)} ms > ${TERRAIN_P99_MAX_MS} ms`);
  if (l.aquiferP50 > AQUIFER_P50_MAX_MS) out.push(`aquifer.column p50 ${l.aquiferP50.toFixed(3)} ms > ${AQUIFER_P50_MAX_MS} ms`);
  if (l.aquiferP99 > AQUIFER_P99_MAX_MS) out.push(`aquifer.column p99 ${l.aquiferP99.toFixed(3)} ms > ${AQUIFER_P99_MAX_MS} ms`);
  if (l.sliceV128P50 > SLICE_V128_P50_MAX_MS) out.push(`slice.vertical128 p50 ${l.sliceV128P50.toFixed(3)} ms > ${SLICE_V128_P50_MAX_MS} ms`);
  if (l.slicePartP50 > SLICE_PART_P50_MAX_MS) out.push(`slice.partWorst p50 ${l.slicePartP50.toFixed(3)} ms > ${SLICE_PART_P50_MAX_MS} ms`);
  if (l.islandsP50 > ISLANDS_P50_MAX_MS) out.push(`terrain.islands p50 ${l.islandsP50.toFixed(3)} ms > ${ISLANDS_P50_MAX_MS} ms`);
  if (l.islandsP99 > ISLANDS_P99_MAX_MS) out.push(`terrain.islands p99 ${l.islandsP99.toFixed(3)} ms > ${ISLANDS_P99_MAX_MS} ms`);
  if (l.sessionCommitP50 > SESSION_COMMIT_P50_MAX_MS) out.push(`session.commitMaxTree p50 ${l.sessionCommitP50.toFixed(3)} ms > ${SESSION_COMMIT_P50_MAX_MS} ms`);
  if (l.lightP50 > LIGHT_P50_MAX_MS) out.push(`light.column p50 ${l.lightP50.toFixed(3)} ms > ${LIGHT_P50_MAX_MS} ms`);
  if (l.lightP99 > LIGHT_P99_MAX_MS) out.push(`light.column p99 ${l.lightP99.toFixed(3)} ms > ${LIGHT_P99_MAX_MS} ms`);
  if (l.lightLavaP50 > LIGHT_P50_MAX_MS) out.push(`light.column.lava p50 ${l.lightLavaP50.toFixed(3)} ms > ${LIGHT_P50_MAX_MS} ms`);
  if (l.lightLavaP99 > LIGHT_P99_MAX_MS) out.push(`light.column.lava p99 ${l.lightLavaP99.toFixed(3)} ms > ${LIGHT_P99_MAX_MS} ms`);
  if (l.decorateP50 > DECORATE_P50_MAX_MS) out.push(`decorate.column p50 ${l.decorateP50.toFixed(3)} ms > ${DECORATE_P50_MAX_MS} ms`);
  if (l.decorateContactsP99 > DECORATE_CONTACTS_P99_MAX_MS) out.push(`decorate.column.contacts p99 ${l.decorateContactsP99.toFixed(3)} ms > ${DECORATE_CONTACTS_P99_MAX_MS} ms`);
  if (l.meshP50 > MESH_P50_MAX_MS) out.push(`mesh.section p50 ${l.meshP50.toFixed(3)} ms > ${MESH_P50_MAX_MS} ms`);
  if (l.meshP99 > MESH_P99_MAX_MS) out.push(`mesh.section p99 ${l.meshP99.toFixed(3)} ms > ${MESH_P99_MAX_MS} ms`);
  if (l.revealFrameP95 > REVEAL_FRAME_P95_MAX_MS) out.push(`reveal.frame p99 ${l.revealFrameP95.toFixed(3)} ms > ${REVEAL_FRAME_P95_MAX_MS} ms`);
  if (l.relightP95 > RELIGHT_P95_MAX_MS) out.push(`relight.edit p99 ${l.relightP95.toFixed(3)} ms > ${RELIGHT_P95_MAX_MS} ms`);
  if (l.persistFlushP99 > PERSIST_FLUSH_P99_MAX_MS) out.push(`persist.flush p99 ${l.persistFlushP99.toFixed(3)} ms > ${PERSIST_FLUSH_P99_MAX_MS} ms`);
  if (l.pasteMaxP99 > PASTE_MAX_P99_MAX_MS) out.push(`paste.max p99 ${l.pasteMaxP99.toFixed(3)} ms > ${PASTE_MAX_P99_MAX_MS} ms`);
  if (l.pasteLitP99 > PASTE_LIT_P99_MAX_MS) out.push(`paste.maxLit p99 ${l.pasteLitP99.toFixed(3)} ms > ${PASTE_LIT_P99_MAX_MS} ms`);
  if (l.simTickP95 > SIM_TICK_P95_MAX_MS) out.push(`sim.tick p99 ${l.simTickP95.toFixed(3)} ms > ${SIM_TICK_P95_MAX_MS} ms`);
  if (l.persistFlushFloodP99 > PERSIST_FLUSH_P99_MAX_MS) out.push(`persist.flush.flood p99 ${l.persistFlushFloodP99.toFixed(3)} ms > ${PERSIST_FLUSH_P99_MAX_MS} ms`);
  if (l.sliceCaves128P50 > SLICE_CAVES_P50_MAX_MS) out.push(`slice.caves128 p50 ${l.sliceCaves128P50.toFixed(3)} ms > ${SLICE_CAVES_P50_MAX_MS} ms`);
  if (l.sliceBiome3d128P50 > SLICE_BIOME3D_P50_MAX_MS) out.push(`slice.biome3d128 p50 ${l.sliceBiome3d128P50.toFixed(3)} ms > ${SLICE_BIOME3D_P50_MAX_MS} ms`);
  return out;
}
