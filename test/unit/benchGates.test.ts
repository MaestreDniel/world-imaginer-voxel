import { readFileSync } from 'node:fs';
import { Bench } from 'tinybench';
import { expect, test } from 'vitest';
import {
  absoluteGateFailures, AQUIFER_P50_MAX_MS, AQUIFER_P99_MAX_MS, BENCH_ROWS, benchKernels, CALIBRATION_BESIDE_RUN, CALIBRATION_SPREAD_MAX, calibrationSpread, COLUMN_P50_MAX_MS, COLUMN_P95_MAX_MS,
  D31_LIT_P50_MAX_MS, D31_MAX_P99_MAX_MS, gateFailures, ISLANDS_COLUMNS, ISLANDS_P50_MAX_MS, ISLANDS_P99_MAX_MS, ISLANDS_RUN, KILL_RATIO_MAX,
  LIGHT_P50_MAX_MS, LIGHT_P99_MAX_MS, LIGHT_RUN, MESH_P50_MAX_MS, MESH_P99_MAX_MS, MESH_RUN, measureBracketed, P1_MAX_REGRESSION, parseBenchExempt,
  parseSimBenchEnv, PASTE_LIT_P99_MAX_MS, PASTE_LIT_RUN, PASTE_MAX_P99_MAX_MS, PASTE_RUN, PERSIST_FLUSH_P99_MAX_MS, PERSIST_RUN, ratioOf, RELIGHT_P95_MAX_MS, REVEAL_FRAME_P95_MAX_MS, RELIGHT_RUN, ROW_ATTEMPTS_MAX, SESSION_COMMIT_P50_MAX_MS, SLICE_BIOME3D_P50_MAX_MS, SLICE_CAVES_P50_MAX_MS, SLICE_PART_P50_MAX_MS, SLICE_V128_P50_MAX_MS, TERRAIN_P50_MAX_MS, TERRAIN_P99_MAX_MS,
  CARVER_PATH_SOURCES, SIM_CLASSIFY_RUN, SIM_TICK_P95_MAX_MS, SIM_TICK_RUN, spiralCells, TERRAIN_WARM_RUN, WARM_SPIRAL, type Baselines,
  DECORATE_CONTACTS_P99_MAX_MS, DECORATE_P50_MAX_MS, DECORATE_P99_MAX_MS, decorateHeavyLine, LIGHT_LAKE_RUN, parseBenchOnly, sentinelLine,
} from '../bench/gates';
import { SENTINEL_BENCH_ROW } from '../harness/sentinels';

const base: Baselines = { machine: 'm', node: 'v24', date: '2026-09-27', killRatio: 1.2, kernels: { a: { nsPerEval: 10, ratio: 2 }, b: { nsPerEval: 5, ratio: 1 } } };

test('constants', () => {
  expect([P1_MAX_REGRESSION, KILL_RATIO_MAX]).toEqual([1.3, 1.6]);
  expect([COLUMN_P50_MAX_MS, COLUMN_P95_MAX_MS]).toEqual([0.7, 1.2]);
  // SP6a §10.5 (D24, the master's P1): the real T column with caves, p50 ≤ 10 ms (SP3b's 4 before) and p99 ≤ 20 ms, for
  // terrain.real and terrain.islands; ruling R14 (the user's, 2026-11-04) sets the missed ones to D25's worst 15g run
  // × 1.15, rounded up to 0.5 ms: terrain.real p50 13 ms, terrain.islands p50 14.5 ms and p99 26.5 ms.
  expect([TERRAIN_P50_MAX_MS, TERRAIN_P99_MAX_MS]).toEqual([13, 20]);
  expect([ISLANDS_P50_MAX_MS, ISLANDS_P99_MAX_MS]).toEqual([14.5, 26.5]);
  // SP7a §13.5 (D32, Point 4; master :1665's T: aquifer row): T's aquifer step alone, p50 ≤ 1.0 ms and p99 ≤ 2.5 ms.
  expect([AQUIFER_P50_MAX_MS, AQUIFER_P99_MAX_MS]).toEqual([1.0, 2.5]);
  // SP3d §9 (master §7): the vertical 128² slice, a slice part at PART_BUDGET, a slider commit with two capped trees.
  expect([SLICE_V128_P50_MAX_MS, SLICE_PART_P50_MAX_MS, SESSION_COMMIT_P50_MAX_MS]).toEqual([300, 250, 4]);
  // SP6a §7.4, §10.5 (D13): the horizontal 128² caves slice, 256 blocks across, p50 ≤ 300 ms.
  expect(SLICE_CAVES_P50_MAX_MS).toBe(300);
  // SP6b §9.2 (D10): the same plane in the biome3d field ("Cave biome"), p50 ≤ 300 ms.
  expect(SLICE_BIOME3D_P50_MAX_MS).toBe(300);
  // SP4a §9.3 (master §7's L and Mesh rows): one light job per column, one non-trivial section's copy and mesh.
  expect([LIGHT_P50_MAX_MS, LIGHT_P99_MAX_MS, MESH_P50_MAX_MS, MESH_P99_MAX_MS]).toEqual([4, 8, 1.0, 2.5]);
  // SP5a §6.2: one edit's relight, p95 ≤ 3 ms (gated through p99).
  expect(RELIGHT_P95_MAX_MS).toBe(3);
  // SP7b §13.3: the reveal manager's per-frame step over the synthetic worst case, p95 ≤ 0.25 ms (gated through p99).
  expect(REVEAL_FRAME_P95_MAX_MS).toBe(0.25);
  // SP7c §12.3 (Point 3 (a), D30): the worst flood's busy-tick p95 ≤ 4 ms (gated through p99), M:2015's "P1 tick p95".
  expect(SIM_TICK_P95_MAX_MS).toBe(4);
  // SP5b §6.2: one flush's synchronous part, p99 ≤ 2 ms.
  expect(PERSIST_FLUSH_P99_MAX_MS).toBe(2);
  // SP5c §10.3: the maximum paste, solid and relight-heavy, p99 ≤ 800 and 1,600 ms; D31's rule (§10.3, D31): the lit
  // p50 above 1,500 ms or the solid p99 above 800 ms lowers the cap to 16,384.
  expect([PASTE_MAX_P99_MAX_MS, PASTE_LIT_P99_MAX_MS]).toEqual([800, 1600]);
  expect([D31_LIT_P50_MAX_MS, D31_MAX_P99_MAX_MS]).toEqual([1500, 800]);
  // SP8b1 §4.8 (the user's, 2026-12-31): D with contact rock over its heavy window, p99 ≤ 20 ms.
  expect(DECORATE_CONTACTS_P99_MAX_MS).toBe(20);
  // SP8b1 §7: D on ordinary columns, p50 ≤ 1.47 ms, whatever the recorded baseline.
  expect(DECORATE_P50_MAX_MS).toBe(1.47);
});

/** Latencies within every absolute gate, at their bounds. */
const AT_GATES = {
  columnP50: 0.7, columnP95: 1.2, terrainP50: 13, terrainP99: 20, aquiferP50: 1.0, aquiferP99: 2.5, sliceV128P50: 300, slicePartP50: 250, sessionCommitP50: 4, islandsP50: 14.5, islandsP99: 26.5,
  lightP50: 4, lightP99: 8, lightLavaP50: 4, lightLavaP99: 8, meshP50: 1.0, meshP99: 2.5, revealFrameP95: 0.25, relightP95: 3, persistFlushP99: 2, pasteMaxP99: 800, pasteLitP99: 1600, simTickP95: 4,
  persistFlushFloodP99: 2, sliceCaves128P50: 300, sliceBiome3d128P50: 300, decorateP50: 1.47, decorateContactsP99: 20,
};

test('absolute gates: column p50 / p95 (P1, SP2a) and the real T column p50 (SP3b §10; 10 ms since SP6a, 13 ms since R14), inclusive', () => {
  expect(absoluteGateFailures(AT_GATES)).toEqual([]);
  expect(absoluteGateFailures({ ...AT_GATES, columnP50: 0.71, columnP95: 1.21, terrainP50: 13.01 })).toEqual([
    'P1 column p50 0.710 ms > 0.7 ms',
    'P1 column p95 1.210 ms > 1.2 ms',
    'terrain.real p50 13.010 ms > 13 ms',
  ]);
  expect(absoluteGateFailures({ ...AT_GATES, columnP50: 0.3, columnP95: 0.5, terrainP50: 13.5 })).toEqual(['terrain.real p50 13.500 ms > 13 ms']);
});

test('absolute gates (SP6a §10.5, D24): terrain.real p50 ≤ 13 ms and p99 ≤ 20 ms, terrain.islands p50 ≤ 14.5 ms and p99 ≤ 26.5 ms (R14), inclusive, each on its own line', () => {
  // A p99 above either row's gate is a miss; its p50 within its gate does not hide it.
  expect(absoluteGateFailures({ ...AT_GATES, terrainP99: 20.1 })).toEqual(['terrain.real p99 20.100 ms > 20 ms']);
  expect(absoluteGateFailures({ ...AT_GATES, islandsP99: 26.6 })).toEqual(['terrain.islands p99 26.600 ms > 26.5 ms']);
  // A p50 above its gate likewise.
  expect(absoluteGateFailures({ ...AT_GATES, terrainP50: 13.1 })).toEqual(['terrain.real p50 13.100 ms > 13 ms']);
  expect(absoluteGateFailures({ ...AT_GATES, islandsP50: 14.6 })).toEqual(['terrain.islands p50 14.600 ms > 14.5 ms']);
  // SP3b's 4 ms and an SP6a-like column pass.
  expect(absoluteGateFailures({ ...AT_GATES, terrainP50: 6.2, terrainP99: 14, islandsP50: 7.5, islandsP99: 19.9 })).toEqual([]);
  // Each row's p50 line, then its p99 line, in the order the gates are listed.
  expect(absoluteGateFailures({ ...AT_GATES, terrainP50: 13.1, terrainP99: 20.1, islandsP50: 14.6, islandsP99: 26.6 })).toEqual([
    'terrain.real p50 13.100 ms > 13 ms',
    'terrain.real p99 20.100 ms > 20 ms',
    'terrain.islands p50 14.600 ms > 14.5 ms',
    'terrain.islands p99 26.600 ms > 26.5 ms',
  ]);
});

test('absolute gates (SP7a §13.5, D32): aquifer.column p50 ≤ 1.0 ms and p99 ≤ 2.5 ms (AQUIFER_P50_MAX_MS, AQUIFER_P99_MAX_MS), inclusive, each on its own line, right after terrain.real\'s', () => {
  expect(absoluteGateFailures({ ...AT_GATES, aquiferP50: 0.6, aquiferP99: 1.4 })).toEqual([]);
  expect(absoluteGateFailures({ ...AT_GATES, aquiferP50: 1.01 })).toEqual(['aquifer.column p50 1.010 ms > 1 ms']);
  expect(absoluteGateFailures({ ...AT_GATES, aquiferP99: 2.51 })).toEqual(['aquifer.column p99 2.510 ms > 2.5 ms']);
  // A p99 over its gate fails with the p50 under its own, and terrain.real's gates do not cover the row.
  expect(absoluteGateFailures({ ...AT_GATES, terrainP50: 9, terrainP99: 15, aquiferP50: 0.8, aquiferP99: 3 })).toEqual(['aquifer.column p99 3.000 ms > 2.5 ms']);
  // terrain.real's lines, then the aquifer's, then the later rows'.
  expect(absoluteGateFailures({ ...AT_GATES, terrainP50: 13.1, terrainP99: 20.1, aquiferP50: 1.1, aquiferP99: 2.6, sliceV128P50: 301 })).toEqual([
    'terrain.real p50 13.100 ms > 13 ms',
    'terrain.real p99 20.100 ms > 20 ms',
    'aquifer.column p50 1.100 ms > 1 ms',
    'aquifer.column p99 2.600 ms > 2.5 ms',
    'slice.vertical128 p50 301.000 ms > 300 ms',
  ]);
});

test('absolute gates (SP3d §9): slice.vertical128 ≤ 300 ms, slice.partWorst ≤ 250 ms, session.commitMaxTree ≤ 4 ms p50, inclusive', () => {
  expect(absoluteGateFailures({ ...AT_GATES, sliceV128P50: 300.01, slicePartP50: 250.01, sessionCommitP50: 4.01 })).toEqual([
    'slice.vertical128 p50 300.010 ms > 300 ms',
    'slice.partWorst p50 250.010 ms > 250 ms',
    'session.commitMaxTree p50 4.010 ms > 4 ms',
  ]);
  expect(absoluteGateFailures({ ...AT_GATES, slicePartP50: 251 })).toEqual(['slice.partWorst p50 251.000 ms > 250 ms']);
  expect(absoluteGateFailures({ ...AT_GATES, sliceV128P50: 187, slicePartP50: 65, sessionCommitP50: 0.2 })).toEqual([]);
});

test('absolute gate (SP6a §7.4, §10.5): slice.caves128 p50 ≤ 300 ms (SLICE_CAVES_P50_MAX_MS), inclusive, after the earlier rows (ruling P51)', () => {
  expect(absoluteGateFailures({ ...AT_GATES, sliceCaves128P50: 300 })).toEqual([]);
  expect(absoluteGateFailures({ ...AT_GATES, sliceCaves128P50: 300.1 })).toEqual(['slice.caves128 p50 300.100 ms > 300 ms']);
  expect(absoluteGateFailures({ ...AT_GATES, sliceCaves128P50: 120 })).toEqual([]);
  // Its own line, after the maximum pastes'; slice.vertical128's gate does not cover it.
  expect(absoluteGateFailures({ ...AT_GATES, sliceV128P50: 301, pasteLitP99: 1601, sliceCaves128P50: 301 })).toEqual([
    'slice.vertical128 p50 301.000 ms > 300 ms',
    'paste.maxLit p99 1601.000 ms > 1600 ms',
    'slice.caves128 p50 301.000 ms > 300 ms',
  ]);
});

test('absolute gate (SP6b §9.2): slice.biome3d128 p50 ≤ 300 ms (SLICE_BIOME3D_P50_MAX_MS), inclusive, on its own line after slice.caves128\'s', () => {
  expect(absoluteGateFailures({ ...AT_GATES, sliceBiome3d128P50: 300 })).toEqual([]);
  expect(absoluteGateFailures({ ...AT_GATES, sliceBiome3d128P50: 300.1 })).toEqual(['slice.biome3d128 p50 300.100 ms > 300 ms']);
  expect(absoluteGateFailures({ ...AT_GATES, sliceBiome3d128P50: 140 })).toEqual([]);
  // slice.caves128's gate does not cover it.
  expect(absoluteGateFailures({ ...AT_GATES, sliceCaves128P50: 301, sliceBiome3d128P50: 301 })).toEqual([
    'slice.caves128 p50 301.000 ms > 300 ms',
    'slice.biome3d128 p50 301.000 ms > 300 ms',
  ]);
});

test('absolute gate (SP3e §7): terrain.islands p50 ≤ ISLANDS_P50_MAX_MS (TERRAIN_P50_MAX_MS until R14: 10 ms since SP6a; 14.5 ms since R14) on cluster columns, inclusive, after the slice rows', () => {
  expect(absoluteGateFailures({ ...AT_GATES, islandsP50: 3.5 })).toEqual([]);
  expect(absoluteGateFailures({ ...AT_GATES, islandsP50: 14.51 })).toEqual(['terrain.islands p50 14.510 ms > 14.5 ms']);
  // terrain.real's gate does not cover it: each row has its own line, in the order the gates are listed.
  expect(absoluteGateFailures({ ...AT_GATES, terrainP50: 2.4, islandsP50: 15 })).toEqual(['terrain.islands p50 15.000 ms > 14.5 ms']);
  expect(absoluteGateFailures({ ...AT_GATES, terrainP50: 13.01, slicePartP50: 251, islandsP50: 14.7, sessionCommitP50: 4.01 })).toEqual([
    'terrain.real p50 13.010 ms > 13 ms',
    'slice.partWorst p50 251.000 ms > 250 ms',
    'terrain.islands p50 14.700 ms > 14.5 ms',
    'session.commitMaxTree p50 4.010 ms > 4 ms',
  ]);
});

test('absolute gates (SP4a §9.3): light.column p50 ≤ 4 ms, p99 ≤ 8 ms; mesh.section p50 ≤ 1.0 ms, p99 ≤ 2.5 ms, inclusive, after the earlier rows', () => {
  expect(absoluteGateFailures({ ...AT_GATES, lightP50: 1.6, lightP99: 3.1, meshP50: 0.2, meshP99: 0.9 })).toEqual([]);
  expect(absoluteGateFailures({ ...AT_GATES, lightP50: 4.01, lightP99: 8.01, meshP50: 1.01, meshP99: 2.51 })).toEqual([
    'light.column p50 4.010 ms > 4 ms',
    'light.column p99 8.010 ms > 8 ms',
    'mesh.section p50 1.010 ms > 1 ms',
    'mesh.section p99 2.510 ms > 2.5 ms',
  ]);
  // Each bound has its own line: a p99 over its gate fails with the p50 under its own.
  expect(absoluteGateFailures({ ...AT_GATES, lightP50: 2, lightP99: 9 })).toEqual(['light.column p99 9.000 ms > 8 ms']);
  expect(absoluteGateFailures({ ...AT_GATES, meshP50: 1.2, meshP99: 2 })).toEqual(['mesh.section p50 1.200 ms > 1 ms']);
  // They follow the earlier rows' lines.
  expect(absoluteGateFailures({ ...AT_GATES, terrainP50: 13.01, sessionCommitP50: 4.01, meshP99: 3 })).toEqual([
    'terrain.real p50 13.010 ms > 13 ms',
    'session.commitMaxTree p50 4.010 ms > 4 ms',
    'mesh.section p99 3.000 ms > 2.5 ms',
  ]);
});

test('absolute gates (SP7a §13.5, D14, D32): light.column.lava at light.column\'s LIGHT_P50_MAX_MS 4 / LIGHT_P99_MAX_MS 8, inclusive, each on its own line, right after light.column\'s', () => {
  // A p50 of 4.1 ms fails with its message; 3.9 passes.
  expect(absoluteGateFailures({ ...AT_GATES, lightLavaP50: 4.1 })).toEqual(['light.column.lava p50 4.100 ms > 4 ms']);
  expect(absoluteGateFailures({ ...AT_GATES, lightLavaP50: 3.9 })).toEqual([]);
  expect(absoluteGateFailures({ ...AT_GATES, lightLavaP99: 8.01 })).toEqual(['light.column.lava p99 8.010 ms > 8 ms']);
  expect(absoluteGateFailures({ ...AT_GATES, lightLavaP50: 2.4, lightLavaP99: 5.1 })).toEqual([]);
  // light.column's lines, then the lava twin's, then mesh.section's.
  expect(absoluteGateFailures({ ...AT_GATES, lightP50: 4.01, lightP99: 8.01, lightLavaP50: 4.1, lightLavaP99: 8.1, meshP50: 1.01 })).toEqual([
    'light.column p50 4.010 ms > 4 ms',
    'light.column p99 8.010 ms > 8 ms',
    'light.column.lava p50 4.100 ms > 4 ms',
    'light.column.lava p99 8.100 ms > 8 ms',
    'mesh.section p50 1.010 ms > 1 ms',
  ]);
});

test('absolute gate (SP8b1 §7): decorate.column p50 ≤ 1.47 ms, inclusive, just before decorate.column.contacts', () => {
  expect(absoluteGateFailures({ ...AT_GATES, decorateP50: 1.47 })).toEqual([]);
  expect(absoluteGateFailures({ ...AT_GATES, decorateP50: 1.48, decorateContactsP99: 21 })).toEqual([
    'decorate.column p50 1.480 ms > 1.47 ms',
    'decorate.column.contacts p99 21.000 ms > 20 ms',
  ]);
});

test('absolute gate (SP8b1 §4.8): decorate.column.contacts p99 ≤ 20 ms, inclusive, after the light rows and before mesh.section', () => {
  expect(absoluteGateFailures({ ...AT_GATES, decorateContactsP99: 20 })).toEqual([]);
  expect(absoluteGateFailures({ ...AT_GATES, decorateContactsP99: 20.1 })).toEqual(['decorate.column.contacts p99 20.100 ms > 20 ms']);
  // Absolute: it holds whether or not the row has a baseline.
  expect(absoluteGateFailures({ ...AT_GATES, lightLavaP99: 8.1, decorateContactsP99: 21, meshP50: 1.01 })).toEqual([
    'light.column.lava p99 8.100 ms > 8 ms',
    'decorate.column.contacts p99 21.000 ms > 20 ms',
    'mesh.section p50 1.010 ms > 1 ms',
  ]);
});

test('absolute gate (SP5a §6.2): relight.edit p99 (relightP95, the upper bound of p95) ≤ 3 ms, inclusive, after the earlier rows', () => {
  expect(absoluteGateFailures({ ...AT_GATES, relightP95: 3.1 })).toEqual(['relight.edit p99 3.100 ms > 3 ms']);
  expect(absoluteGateFailures({ ...AT_GATES, relightP95: 2.9 })).toEqual([]);
  expect(absoluteGateFailures({ ...AT_GATES, meshP99: 3, relightP95: 3.1 })).toEqual(['mesh.section p99 3.000 ms > 2.5 ms', 'relight.edit p99 3.100 ms > 3 ms']);
});

test('absolute gate (SP7b §13.3): reveal.frame p99 (revealFrameP95, the upper bound of p95) ≤ 0.25 ms, inclusive, after mesh.section and before relight.edit', () => {
  expect(absoluteGateFailures({ ...AT_GATES, revealFrameP95: 0.26 })).toEqual(['reveal.frame p99 0.260 ms > 0.25 ms']);
  expect(absoluteGateFailures({ ...AT_GATES, revealFrameP95: 0.24 })).toEqual([]);
  expect(absoluteGateFailures({ ...AT_GATES, meshP99: 3, revealFrameP95: 0.26, relightP95: 3.1 })).toEqual([
    'mesh.section p99 3.000 ms > 2.5 ms',
    'reveal.frame p99 0.260 ms > 0.25 ms',
    'relight.edit p99 3.100 ms > 3 ms',
  ]);
});

test('absolute gate (SP5b §6.2): a `persist.flush` p99 of 2.1 ms fails `absoluteGateFailures`, 1.9 passes; inclusive, after the earlier rows', () => {
  expect(absoluteGateFailures({ ...AT_GATES, persistFlushP99: 2.1 })).toEqual(['persist.flush p99 2.100 ms > 2 ms']);
  expect(absoluteGateFailures({ ...AT_GATES, persistFlushP99: 1.9 })).toEqual([]);
  expect(absoluteGateFailures({ ...AT_GATES, relightP95: 3.1, persistFlushP99: 2.1 })).toEqual(['relight.edit p99 3.100 ms > 3 ms', 'persist.flush p99 2.100 ms > 2 ms']);
});

test('absolute gates (SP5c §10.3): paste.max p99 ≤ 800 ms, paste.maxLit p99 ≤ 1,600 ms, inclusive, after the earlier rows', () => {
  expect(absoluteGateFailures({ ...AT_GATES, pasteMaxP99: 800.01, pasteLitP99: 1600.01 })).toEqual([
    'paste.max p99 800.010 ms > 800 ms',
    'paste.maxLit p99 1600.010 ms > 1600 ms',
  ]);
  expect(absoluteGateFailures({ ...AT_GATES, pasteMaxP99: 450, pasteLitP99: 1200 })).toEqual([]);
  // Each bound has its own line, and they follow the earlier rows' lines.
  expect(absoluteGateFailures({ ...AT_GATES, pasteLitP99: 1700 })).toEqual(['paste.maxLit p99 1700.000 ms > 1600 ms']);
  expect(absoluteGateFailures({ ...AT_GATES, persistFlushP99: 2.1, pasteMaxP99: 900 })).toEqual(['persist.flush p99 2.100 ms > 2 ms', 'paste.max p99 900.000 ms > 800 ms']);
});

test('absolute gate (SP7c §12.3): sim.tick p99 ≤ 4 ms and persist.flush.flood p99 ≤ 2 ms, inclusive, after paste.maxLit', () => {
  expect(absoluteGateFailures({ ...AT_GATES, simTickP95: 4, persistFlushFloodP99: 2 })).toEqual([]);
  expect(absoluteGateFailures({ ...AT_GATES, simTickP95: 5 })).toEqual(['sim.tick p99 5.000 ms > 4 ms']);
  expect(absoluteGateFailures({ ...AT_GATES, persistFlushFloodP99: 2.1 })).toEqual(['persist.flush.flood p99 2.100 ms > 2 ms']);
  // Each on its own line, right after paste.maxLit's.
  expect(absoluteGateFailures({ ...AT_GATES, pasteLitP99: 1700, simTickP95: 5, persistFlushFloodP99: 2.1 })).toEqual([
    'paste.maxLit p99 1700.000 ms > 1600 ms',
    'sim.tick p99 5.000 ms > 4 ms',
    'persist.flush.flood p99 2.100 ms > 2 ms',
  ]);
});

test('parseBenchOnly (SP7d §6.1)', () => {
  expect(parseBenchOnly({})).toBeNull();
  expect([...parseBenchOnly({ BENCH_ONLY: 'sim.tick' })!].sort()).toEqual(['calibration.fmix32', 'column.point', 'sim.tick']);
  expect([...parseBenchOnly({ SIM_BENCH_ONLY: '1' })!].sort()).toEqual(['calibration.fmix32', 'column.point', 'persist.flush.flood', 'sim.classify', 'sim.tick']);
  expect(() => parseBenchOnly({ BENCH_ONLY: 'nope' })).toThrow("BENCH_ONLY: unknown row 'nope'");
  expect(() => parseBenchOnly({ BENCH_ONLY: 'sim.tick', SIM_BENCH_ONLY: '1' })).toThrow();
  expect(() => parseBenchOnly({ BENCH_ONLY: 'sim.tick', BENCH_RECORD: '1' })).toThrow();
  expect(() => parseBenchOnly({ BENCH_ONLY: 'sim.tick', SIM_TICK_OUT: '1' })).toThrow();
  expect(SENTINEL_BENCH_ROW).toBe('column.point');
});

test('sentinelLine (SP7d §6.1): the sentinel row within P1_MAX_REGRESSION × its baseline ratio, P1\'s own rule', () => {
  const at = (ratio: number) => ({ 'column.point': { nsPerEval: 1, ratio } });
  const b: Baselines = { ...base, kernels: { 'column.point': { nsPerEval: 1, ratio: 2 } } };
  expect(sentinelLine(b, at(2 * P1_MAX_REGRESSION))).toBe(`SENTINEL in band (column.point ratio 2.600 ≤ ${P1_MAX_REGRESSION} × baseline 2.000)`);
  expect(sentinelLine(b, at(2.7))).toBe(`SENTINEL out of band (column.point ratio 2.700 > ${P1_MAX_REGRESSION} × baseline 2.000)`);
  expect(sentinelLine(null, at(2))).toBe('SENTINEL no baseline (column.point ratio 2.000; test/baselines.json lacks the row)');
  expect(sentinelLine(base, at(2))).toBe('SENTINEL no baseline (column.point ratio 2.000; test/baselines.json lacks the row)');
  expect(() => sentinelLine(b, {})).toThrow(/column.point/);
});

test('parseSimBenchEnv (SP7c §12.3, §4.2): SIM_BENCH_ONLY and SIM_MAX_UPDATES_TRY, a power of two in 256 … 8,192, never with BENCH_RECORD', () => {
  expect(parseSimBenchEnv({})).toEqual({ only: false, cap: null });
  expect(parseSimBenchEnv({ SIM_BENCH_ONLY: '1', SIM_MAX_UPDATES_TRY: '2048' })).toEqual({ only: true, cap: 2048 });
  expect(parseSimBenchEnv({ SIM_MAX_UPDATES_TRY: '256' })).toEqual({ only: false, cap: 256 });
  expect(parseSimBenchEnv({ SIM_BENCH_ONLY: '1' })).toEqual({ only: true, cap: null });
  expect(parseSimBenchEnv({ BENCH_RECORD: '1' })).toEqual({ only: false, cap: null });
  expect(() => parseSimBenchEnv({ SIM_MAX_UPDATES_TRY: '3000' })).toThrow(/SIM_MAX_UPDATES_TRY/);
  expect(() => parseSimBenchEnv({ SIM_MAX_UPDATES_TRY: '128' })).toThrow(/SIM_MAX_UPDATES_TRY/);
  expect(() => parseSimBenchEnv({ SIM_MAX_UPDATES_TRY: '16384' })).toThrow(/SIM_MAX_UPDATES_TRY/);
  expect(() => parseSimBenchEnv({ SIM_MAX_UPDATES_TRY: 'x' })).toThrow(/SIM_MAX_UPDATES_TRY/);
  expect(() => parseSimBenchEnv({ BENCH_RECORD: '1', SIM_BENCH_ONLY: '1' })).toThrow(/BENCH_RECORD/);
  expect(() => parseSimBenchEnv({ BENCH_RECORD: '1', SIM_MAX_UPDATES_TRY: '2048' })).toThrow(/BENCH_RECORD/);
});

test('ratioOf (SP5a Task 43b): a row\'s ns per evaluation ÷ the calibration measured beside it, to 3 decimals', () => {
  expect(ratioOf(22.314, 0.636)).toBe(35.085);
  expect(ratioOf(0.636, 0.636)).toBe(1);
  // The same row read throttled beside a throttled calibration keeps its ratio.
  expect(ratioOf(22.314 * 1.25, 0.636 * 1.25)).toBe(35.085);
});

test('benchKernels (SP5a Task 43b): each row\'s ratio uses the calibration taken beside it, not the first row\'s', () => {
  // The first row is the calibration itself (its own divisor, ratio 1); row a was measured at turbo, row b after the
  // clock dropped by 1.25 ×, each beside its own calibration.
  const ns = { 'calibration.fmix32': 0.64, a: 64, b: 100 };
  const beside = { 'calibration.fmix32': 0.64, a: 0.64, b: 0.8 };
  expect(benchKernels(ns, beside)).toEqual({
    'calibration.fmix32': { nsPerEval: 0.64, ratio: 1 },
    a: { nsPerEval: 64, ratio: 100 },
    b: { nsPerEval: 100, ratio: 125 },
  });
  // Divided by the first row's calibration instead, b would read 156.25 and fail a 1.3 × gate on a baseline of 100.
  expect(gateFailures({ ...base, kernels: { b: { nsPerEval: 64, ratio: 100 } } }, benchKernels(ns, beside), 1.2, [])).toEqual([]);
  expect(gateFailures({ ...base, kernels: { b: { nsPerEval: 64, ratio: 100 } } }, benchKernels(ns, { ...beside, b: 0.64 }), 1.2, [])).toEqual([
    'b: ratio 156.250 > 1.3 × baseline 100.000',
  ]);
  // nsPerEval is rounded to 3 decimals, as before; a row without a calibration beside it throws.
  expect(benchKernels({ a: 1.23456 }, { a: 0.5 })).toEqual({ a: { nsPerEval: 1.235, ratio: 2.469 } });
  expect(() => benchKernels({ a: 1, c: 2 }, { a: 1 })).toThrow(/no calibration beside row 'c'/);
});

test('CALIBRATION_BESIDE_RUN (SP5a Task 43b): about 120 ms of fmix32 before each row (20 ms warm-up, 100 ms timed)', () => {
  expect(CALIBRATION_BESIDE_RUN).toEqual({ time: 100, warmupTime: 20 });
});

test('calibrationSpread and the bracket constants (SP5a Task 43b review I2): the larger calibration over the smaller, minus 1', () => {
  expect([CALIBRATION_SPREAD_MAX, ROW_ATTEMPTS_MAX]).toEqual([0.05, 3]);
  expect(calibrationSpread(0.8, 0.8)).toBe(0);
  expect(calibrationSpread(0.8, 0.84)).toBeCloseTo(0.05, 12);
  expect(calibrationSpread(0.84, 0.8)).toBeCloseTo(0.05, 12);
  // Task 43b's v1 slice.horizontal128: turbo before the row, throttled after it.
  expect(calibrationSpread(0.637, 0.796)).toBeGreaterThan(CALIBRATION_SPREAD_MAX);
});

/** A fake bracket: each calibrate() returns the next calibration; each row() logs its run and returns the next result. */
function fakeBracket(calibs: readonly number[], results: readonly number[]) {
  const log: string[] = [];
  let c = 0;
  let r = 0;
  return {
    log,
    calibrate: async (): Promise<number> => { log.push('calibrate'); return calibs[c++]!; },
    row: async (): Promise<number> => { log.push('row'); return results[r++]!; },
    rerun: (): void => { log.push('rerun'); },
  };
}

test('measureBracketed (SP5a Task 43b review I2): a calibration before and after the row; agreeing within 5 %, the row runs once and divides by their mean', async () => {
  const f = fakeBracket([0.636, 0.64], [100]);
  expect(await measureBracketed(f.calibrate, f.row, f.rerun)).toEqual({ result: 100, before: 0.636, after: 0.64, divisor: expect.closeTo(0.638, 12), runs: 1 });
  expect(f.log).toEqual(['calibrate', 'row', 'calibrate']);
  // Without a rerun hook it runs the same way.
  const g = fakeBracket([0.636, 0.64], [100]);
  expect((await measureBracketed(g.calibrate, g.row)).runs).toBe(1);
});

test('measureBracketed (SP5a Task 43b review I2): a row that straddles the turbo drop runs again, after its rerun hook, and keeps the agreeing run', async () => {
  // Task 43b's v1 slice.horizontal128: p50 631 ms, throttled, between a turbo 0.637 and a throttled 0.796. Read again at
  // the steady throttled clock (624 ms between 0.786 and 0.79), its ratio is the record's (624 ms beside 0.786).
  const f = fakeBracket([0.637, 0.796, 0.786, 0.79], [631, 624]);
  const m = await measureBracketed(f.calibrate, f.row, f.rerun);
  expect(m).toEqual({ result: 624, before: 0.786, after: 0.79, divisor: expect.closeTo(0.788, 12), runs: 2 });
  expect(f.log).toEqual(['calibrate', 'row', 'calibrate', 'rerun', 'calibrate', 'row', 'calibrate']);
  const baselineRatio = ratioOf(624, 0.786);
  const kernels = benchKernels({ h: m.result }, { h: m.divisor });
  expect(kernels['h']!.ratio / baselineRatio).toBeCloseTo(0.997, 3);
  expect(gateFailures({ ...base, kernels: { h: { nsPerEval: 624, ratio: baselineRatio } } }, kernels, 1.2, [])).toEqual([]);
  // Divided by the calibration before it alone, the straddling run read 1.248 × that baseline.
  expect(ratioOf(631, 0.637) / baselineRatio).toBeCloseTo(1.248, 3);
  // A transient slow calibration (Task 43b's v1 session.commitMaxTree: 0.959 before a throttled row, which read 0.810 ×)
  // runs the row again too, rather than hiding a regression behind a large divisor.
  const t = fakeBracket([0.959, 0.78, 0.782, 0.78], [3.4, 3.42]);
  expect(await measureBracketed(t.calibrate, t.row, t.rerun)).toEqual({ result: 3.42, before: 0.782, after: 0.78, divisor: expect.closeTo(0.781, 12), runs: 2 });
});

test('measureBracketed (SP5a Task 43b review I2): after ROW_ATTEMPTS_MAX runs that never agree, the run with the smallest spread', async () => {
  const f = fakeBracket([0.6, 0.8, 0.7, 0.77, 0.65, 0.8], [1, 2, 3]);
  expect(await measureBracketed(f.calibrate, f.row, f.rerun)).toEqual({ result: 2, before: 0.7, after: 0.77, divisor: expect.closeTo(0.735, 12), runs: 3 });
  expect(f.log.filter((s) => s === 'row')).toHaveLength(ROW_ATTEMPTS_MAX);
  expect(f.log.filter((s) => s === 'rerun')).toHaveLength(ROW_ATTEMPTS_MAX - 1);
});

test('no baseline: only the kill criterion gates', () => {
  expect(gateFailures(null, { a: { nsPerEval: 99, ratio: 9 } }, 1.5, [])).toEqual([]);
  expect(gateFailures(null, {}, 1.61, [])).toEqual(['kill criterion: lattice3/perm512 = 1.610 > 1.6']);
});

test('P1: a kernel ratio above 1.3 × its baseline fails; new kernels are ignored', () => {
  expect(gateFailures(base, { a: { nsPerEval: 12, ratio: 2.6 }, b: { nsPerEval: 6, ratio: 1.31 }, c: { nsPerEval: 1, ratio: 9 } }, 1.2, [])).toEqual([
    'b: ratio 1.310 > 1.3 × baseline 1.000',
  ]);
});

test('BENCH_EXEMPT (SP3c §7): an exempt row skips its ratio gate and is printed; the kill criterion never is', () => {
  const kernels = { a: { nsPerEval: 12, ratio: 2.7 }, b: { nsPerEval: 6, ratio: 1.31 }, c: { nsPerEval: 1, ratio: 9 } };
  const lines: string[] = [];
  const log = (line: string): void => { lines.push(line); };
  expect(gateFailures(base, kernels, 1.2, ['a'], log)).toEqual(['b: ratio 1.310 > 1.3 × baseline 1.000']);
  expect(lines).toEqual(['a: exempt, ratio 2.700 vs baseline 2.000']);
  lines.length = 0;
  expect(gateFailures(base, kernels, 1.2, ['a', 'b'], log)).toEqual([]);
  expect(lines).toEqual(['a: exempt, ratio 2.700 vs baseline 2.000', 'b: exempt, ratio 1.310 vs baseline 1.000']);
  // A row within its gate is printed too when exempt; an exempt row with no baseline is skipped as any new row.
  lines.length = 0;
  expect(gateFailures(base, { a: { nsPerEval: 10, ratio: 2 }, c: { nsPerEval: 1, ratio: 9 } }, 1.2, ['a', 'c'], log)).toEqual([]);
  expect(lines).toEqual(['a: exempt, ratio 2.000 vs baseline 2.000']);
  // The kill criterion is never exempt (exempting its rows changes nothing), with or without a baseline.
  lines.length = 0;
  expect(gateFailures(base, kernels, 1.61, ['a', 'b', 'lattice3.slice', 'perm512.slice'], log)).toEqual(['kill criterion: lattice3/perm512 = 1.610 > 1.6']);
  expect(gateFailures(null, kernels, 1.61, ['a', 'b'], log)).toEqual(['kill criterion: lattice3/perm512 = 1.610 > 1.6']);
  // An empty list keeps the plain gate; nothing is printed.
  lines.length = 0;
  expect(gateFailures(base, kernels, 1.2, [], log)).toEqual(['a: ratio 2.700 > 1.3 × baseline 2.000', 'b: ratio 1.310 > 1.3 × baseline 1.000']);
  expect(lines).toEqual([]);
});

test('parseBenchExempt: a comma-separated list of BENCH_ROWS names, empty when unset; an unknown name throws', () => {
  expect(parseBenchExempt(undefined)).toEqual([]);
  expect(parseBenchExempt('')).toEqual([]);
  expect(parseBenchExempt('terrain.real')).toEqual(['terrain.real']);
  expect(parseBenchExempt(' terrain.real , surface.column ')).toEqual(['terrain.real', 'surface.column']);
  expect(parseBenchExempt('terrain.real,terrain.real')).toEqual(['terrain.real']);
  expect(() => parseBenchExempt('terrain.rel')).toThrow(/BENCH_EXEMPT: unknown bench row 'terrain\.rel'/);
  expect(() => parseBenchExempt('terrain.real,')).toThrow(/BENCH_EXEMPT: empty entry/);
  expect(() => parseBenchExempt('kill')).toThrow(/unknown bench row/);
  // The rows themselves, in BENCH_ROWS order or not, are all accepted.
  expect(parseBenchExempt([...BENCH_ROWS].reverse().join(','))).toEqual([...BENCH_ROWS].reverse());
});

test('the bench rows: SP1 to SP2b, the SP3a store row, the SP3b density corner and real T rows, SP3c surface.column, SP3d\'s slice and session rows, SP3e\'s terrain.islands, SP4a\'s light.column and mesh.section, SP5a\'s relight.edit, SP5b\'s persist.flush, SP5c\'s paste.max and paste.maxLit, then SP6a\'s terrain.caves.warm, carver.paths, mesh.xray and slice.caves128, then SP6b\'s slice.biome3d128, cull.walk.rd12 and cull.walk.rd16, with SP6a\'s density.cornerInlined right after density.corner, SP7a\'s aquifer.column right after terrain.real, then SP6b\'s caveBiome.column, and SP7a\'s light.column.lava right after light.column, then decorate.column, then SP7b\'s reveal.table right after decorate.column and reveal.frame right after mesh.section, then SP7c\'s sim.classify, sim.tick and persist.flush.flood right after paste.maxLit, with SP8a\'s decorate.tint and SP8b1\'s decorate.column.contacts right after decorate.column and light.column.lake right after light.column.lava (53 rows)', () => {
  expect(BENCH_ROWS).toEqual([
    'calibration.fmix32', 'lattice3.slice', 'perm512.slice', 'lattice3.random', 'perm512.random', 'normal.z2.climateC',
    'normal.z3.density3d', 'spline.offset', 'spline.mix3', 'detErf', 'stageHashes.genKey', 'column.point', 'column.sample',
    'map.tile.b64.biome', 'map.tile.b16.relief', 'worker.configure', 'map.tile.b256.biome', 'map.tile.b256.relief',
    'store.alloc', 'density.corner', 'density.cornerInlined', 'terrain.real', 'aquifer.column', 'caveBiome.column', 'surface.column',
    'slice.vertical128', 'slice.horizontal128', 'slice.partWorst', 'session.commitMaxTree', 'terrain.islands',
    'light.column', 'light.column.lava', 'light.column.lake', 'decorate.column', 'decorate.column.contacts', 'decorate.tint', 'reveal.table', 'mesh.section', 'reveal.frame', 'relight.edit', 'persist.flush', 'paste.max', 'paste.maxLit',
    'sim.classify', 'sim.tick', 'persist.flush.flood',
    'terrain.caves.warm', 'carver.paths', 'mesh.xray', 'slice.caves128', 'slice.biome3d128', 'cull.walk.rd12', 'cull.walk.rd16',
  ]);
  expect(BENCH_ROWS).toHaveLength(53);
  // SP7a §13.5 (D14, D32): light.column's lava twin on a region holding generated lava (light.column.lava), measured
  // right after light.column; then D with its settle (decorate.column) on light.column's region. SP7b §13.3: the
  // arrival BFS alone (reveal.table) right after decorate.column, the reveal manager's step (reveal.frame) right after
  // mesh.section, where each is measured. SP8a §4.5: D's tint sampler alone (decorate.tint) right after decorate.column.
  // SP8b1 §7: the light job on columns with a lava lake (light.column.lake), right after light.column.lava; D where water meets lava (decorate.column.contacts), right after decorate.column.
  expect(BENCH_ROWS.slice(-23, -12)).toEqual([
    'light.column', 'light.column.lava', 'light.column.lake', 'decorate.column', 'decorate.column.contacts', 'decorate.tint', 'reveal.table', 'mesh.section', 'reveal.frame', 'relight.edit', 'persist.flush',
  ]);
  expect(BENCH_ROWS.slice(BENCH_ROWS.indexOf('density.corner'), BENCH_ROWS.indexOf('density.corner') + 3)).toEqual(['density.corner', 'density.cornerInlined', 'terrain.real']);
  // SP7a §13.5 (D32): T's aquifer step alone, measured right after terrain.real; then SP6b §12.5's (D25) cave-biome step
  // of T alone (the column pass and the picks at T's tagged voxels).
  expect(BENCH_ROWS.slice(BENCH_ROWS.indexOf('terrain.real'), BENCH_ROWS.indexOf('terrain.real') + 4)).toEqual(['terrain.real', 'aquifer.column', 'caveBiome.column', 'surface.column']);
  // SP7c §12.3: the sim's first touches, its busy tick and the flush at the flood's peak, right after paste.maxLit.
  expect(BENCH_ROWS.slice(BENCH_ROWS.indexOf('paste.maxLit'), BENCH_ROWS.indexOf('paste.maxLit') + 5)).toEqual([
    'paste.maxLit', 'sim.classify', 'sim.tick', 'persist.flush.flood', 'terrain.caves.warm',
  ]);
  expect(BENCH_ROWS).not.toContain('terrain.provisional');
  expect(new Set(BENCH_ROWS).size).toBe(BENCH_ROWS.length);
});

test('`BENCH_ROWS` ends `\'relight.edit\', \'persist.flush\', \'paste.max\', \'paste.maxLit\'`, then SP7c §12.3\'s `\'sim.classify\', \'sim.tick\', \'persist.flush.flood\'`, then SP6a §10.5\'s `\'terrain.caves.warm\', \'carver.paths\', \'mesh.xray\', \'slice.caves128\'`, then SP6b §9.2\'s `\'slice.biome3d128\'` and §12.5\'s `\'cull.walk.rd12\', \'cull.walk.rd16\'` (SP5b §6.2 appends one flush\'s synchronous part, SP5c §10.3 the two maximum pastes, SP6a §10.5 the streaming T, the carver paths, the X-ray pass and the caves slice, SP6b the cave-biome slice right after the caves slice, where it is measured, and D25 one full cave-culling walk at RD 12 and RD 16, measured last; SP7c inserts its three rows right after the pastes)', () => {
  expect(BENCH_ROWS.slice(-14, -10)).toEqual(['relight.edit', 'persist.flush', 'paste.max', 'paste.maxLit']);
  expect(BENCH_ROWS.slice(-10, -7)).toEqual(['sim.classify', 'sim.tick', 'persist.flush.flood']);
  expect(BENCH_ROWS.slice(-7, -3)).toEqual(['terrain.caves.warm', 'carver.paths', 'mesh.xray', 'slice.caves128']);
  // SP6b §9.2 (D10): the biome3d slice of slice.caves128's plane, right after it.
  expect(BENCH_ROWS.slice(-4, -2)).toEqual(['slice.caves128', 'slice.biome3d128']);
  // SP6b §12.5 (D25's culling checkpoint): after slice.caves128, so the region they walk (generated and meshed on four
  // threads before them) heats nothing the absolute gates measure.
  expect(BENCH_ROWS.slice(-2)).toEqual(['cull.walk.rd12', 'cull.walk.rd16']);
});

test('decorate.heavy (SP7f spec §6.5): one printed line per region, nearest-rank percentiles, its p99 against 8 ms; a figure, not a row', () => {
  expect(DECORATE_P99_MAX_MS).toBe(8);
  const ms = Array.from({ length: 100 }, (_, i) => (i + 1) / 20);
  expect(decorateHeavyLine('cave_heavy', ms)).toBe('decorate.heavy cave_heavy: 100 columns, p50 2.500 ms, p99 4.950 ms, max 5.000 ms; p99 within 8 ms');
  expect(decorateHeavyLine('x', ms.map((v) => 2 * v))).toContain('p99 OVER 8 ms');
  expect(BENCH_ROWS as readonly string[]).not.toContain('decorate.heavy');
});

test('test/baselines.json records every bench row, so none is silently ungated', () => {
  const baseline = JSON.parse(readFileSync(new URL('../baselines.json', import.meta.url), 'utf8')) as Baselines;
  expect(Object.keys(baseline.kernels)).toEqual(BENCH_ROWS);
  for (const [name, k] of Object.entries(baseline.kernels)) {
    expect(k.nsPerEval, name).toBeGreaterThan(0);
    expect(k.ratio, name).toBeGreaterThan(0);
  }
  expect(baseline.kernels['calibration.fmix32']!.ratio).toBe(1);
});

/** Calls of a ≈ 0.8 ms busy function under tinybench's Bench built as vitest's bench provider builds it (options spread). */
async function benchCalls(options: Record<string, number>): Promise<number> {
  let calls = 0;
  const b = new Bench({ ...options });
  b.add('busy', () => {
    calls++;
    const t = performance.now();
    while (performance.now() - t < 0.8) { /* busy */ }
  });
  await b.run();
  return calls;
}

test('terrain.islands run options (SP3e §7): exactly one warm-up call, so its 258 calls never pass the 512 precomputed columns', async () => {
  expect(ISLANDS_RUN).toEqual({ iterations: 256, time: 0, warmupIterations: 1, warmupTime: 0 });
  expect(ISLANDS_COLUMNS).toBe(512);
  // A column about 4 × faster than this machine's 3.5 ms: tinybench's probe call when the function is added (does it
  // return a promise?), one warm-up call and the 256 timed ones.
  const calls = await benchCalls(ISLANDS_RUN);
  expect(calls).toBe(258);
  expect(calls).toBeLessThanOrEqual(ISLANDS_COLUMNS);
  // Without warmupTime, tinybench warms up for 250 ms: far more than one call (about 310 at 0.8 ms on a quiet machine,
  // which took the row's index past its 512 columns).
  expect(await benchCalls({ iterations: 256, time: 0, warmupIterations: 1 })).toBeGreaterThan(258 + 50);
}, 30_000);

test('light.column and mesh.section run options (SP4a §9.3): one probe, one warm-up and 256 or 1024 timed calls', async () => {
  expect(LIGHT_RUN).toEqual({ iterations: 256, time: 0, warmupIterations: 1, warmupTime: 0 });
  // SP8b1 §7: light.column.lake's 48 columns, five times each.
  expect(LIGHT_LAKE_RUN).toEqual({ ...LIGHT_RUN, iterations: 5 * 48 });
  expect(MESH_RUN).toEqual({ iterations: 1024, time: 0, warmupIterations: 1, warmupTime: 0 });
  // The row walks its 256 columns (1024 sections) cyclically: the probe and the warm-up take the first two, which the
  // last two timed calls then take again, so each is timed exactly once.
  expect(await benchCalls(LIGHT_RUN)).toBe(1 + 1 + 256);
  expect(await benchCalls(MESH_RUN)).toBe(1 + 1 + 1024);
}, 30_000);

test('persist.flush run options (SP5b §6.2): one probe, one warm-up and 256 timed calls', async () => {
  expect(PERSIST_RUN).toEqual({ iterations: 256, time: 0, warmupIterations: 1, warmupTime: 0 });
  expect(await benchCalls(PERSIST_RUN)).toBe(1 + 1 + 256);
}, 30_000);

test('sim.tick and sim.classify run options (SP7c §12.3): one probe, one warm-up and 1,200 timed busy ticks; sim.classify one timed call per classified column', async () => {
  expect(SIM_TICK_RUN).toEqual({ iterations: 1200, time: 0, warmupIterations: 1, warmupTime: 0 });
  expect(await benchCalls(SIM_TICK_RUN)).toBe(1 + 1 + 1200);
  // sim.classify's iterations are set at the call to the classified columns' count (each timed once, cyclic).
  expect(SIM_CLASSIFY_RUN).toEqual({ time: 0, warmupIterations: 1, warmupTime: 0 });
  expect(await benchCalls({ ...SIM_CLASSIFY_RUN, iterations: 64 })).toBe(1 + 1 + 64);
}, 30_000);

test('paste.max and paste.maxLit run options (SP5c §10.3): one probe, one warm-up and 16 or 8 timed calls', async () => {
  expect(PASTE_RUN).toEqual({ iterations: 16, time: 0, warmupIterations: 1, warmupTime: 0 });
  expect(PASTE_LIT_RUN).toEqual({ iterations: 8, time: 0, warmupIterations: 1, warmupTime: 0 });
  expect(await benchCalls(PASTE_RUN)).toBe(1 + 1 + 16);
  expect(await benchCalls(PASTE_LIT_RUN)).toBe(1 + 1 + 8);
}, 30_000);

test('relight.edit run options (SP5a §6.2): one probe, one warm-up and 256 timed calls, 43 turns of its 6-edit cycle', async () => {
  expect(RELIGHT_RUN).toEqual({ iterations: 256, time: 0, warmupIterations: 1, warmupTime: 0 });
  const calls = await benchCalls(RELIGHT_RUN);
  expect(calls).toBe(1 + 1 + 256);
  // The cycle (torch place, torch break, stone place, stone break, shaft open, shaft close) ends where it began.
  expect(calls % 6).toBe(0);
}, 30_000);

test('terrain.caves.warm run options (SP6a §10.5): one probe, one warm-up and 254 timed calls, the 16 × 16 spiral\'s 256 columns each filled once', async () => {
  expect(WARM_SPIRAL).toBe(16);
  expect(TERRAIN_WARM_RUN).toEqual({ iterations: 254, time: 0, warmupIterations: 1, warmupTime: 0 });
  expect(await benchCalls(TERRAIN_WARM_RUN)).toBe(WARM_SPIRAL * WARM_SPIRAL);
}, 30_000);

test('spiralCells (SP6a §10.5, terrain.caves.warm): the first n² cells of a square spiral from (0, 0), each next to the one before, filling an n × n square', () => {
  expect(spiralCells(1)).toEqual([[0, 0]]);
  expect(spiralCells(2)).toEqual([[0, 0], [1, 0], [1, 1], [0, 1]]);
  expect(spiralCells(3)).toEqual([[0, 0], [1, 0], [1, 1], [0, 1], [-1, 1], [-1, 0], [-1, -1], [0, -1], [1, -1]]);
  const cells = spiralCells(WARM_SPIRAL);
  expect(cells.length).toBe(256);
  expect(new Set(cells.map(([x, z]) => `${x},${z}`)).size).toBe(256);
  for (let i = 1; i < cells.length; i++) expect(Math.abs(cells[i]![0] - cells[i - 1]![0]) + Math.abs(cells[i]![1] - cells[i - 1]![1])).toBe(1);
  const xs = cells.map(([x]) => x), zs = cells.map(([, z]) => z);
  expect([Math.min(...xs), Math.max(...xs), Math.min(...zs), Math.max(...zs)]).toEqual([-7, 8, -7, 8]);
  expect(() => spiralCells(0)).toThrow(RangeError);
  expect(() => spiralCells(1.5)).toThrow(RangeError);
});

test('carver.paths sources (SP6a §10.5): 64 sources per kind whose roll succeeds', () => {
  expect(CARVER_PATH_SOURCES).toBe(64);
});
