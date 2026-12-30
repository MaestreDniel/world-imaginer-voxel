import { defineConfig } from 'vitest/config';
import { CostSequencer } from './test/harness/fileCost.ts';

type Tier = 'fast' | 'quick' | 'full';

/** The integration files with their own wall-clock bounds under 1 s (SP7d Task 11b, trial B′): `integration-serial`. */
const INTEGRATION_SERIAL = [
  'test/integration/abort.test.ts', 'test/integration/fieldSlice.test.ts', 'test/integration/fieldSliceCalibration.test.ts',
];

/** Run before each test file of every project: `SP8B1=1` turns the new generator steps on (SP8b1 spec §4.11). */
const SETUP = ['test/harness/genOptionsSetup.ts'];

const metrics = (tier: Tier) => ({
  test: { name: `metrics-${tier}`, include: ['test/metrics/**/*.metric.ts'], setupFiles: SETUP, env: { METRICS_TIER: tier } },
});

export default defineConfig({
  test: {
    environment: 'node',
    passWithNoTests: true,
    // Files start longest first by their measured CI times, unknown files after them (SP7b spec §2 item 3).
    sequence: { sequencer: CostSequencer },
    projects: [
      // Several unit tests make ~1M evaluations (spline test 6, q15): ~2.5 s locally, ~6 s on a CI runner.
      { test: { name: 'unit', include: ['test/unit/**/*.test.ts'], setupFiles: SETUP, testTimeout: 30_000 } },
      // Real worker threads, after the other projects. Their time checks are 2-30 s deadlines, so the files run in
      // parallel (SP7d spec §7.1, trial B′, Task 11b); the files with their own wall-clock bounds under 1 s
      // (abort.test.ts and fieldSlice.test.ts: a stop within 50 ms; fieldSliceCalibration.test.ts: a part's p50
      // ≤ 250 ms) run one at a time after them in `integration-serial`, so no other file's threads take the CPUs theirs need.
      {
        test: {
          name: 'integration', include: ['test/integration/**/*.test.ts'], exclude: INTEGRATION_SERIAL,
          setupFiles: SETUP, testTimeout: 120_000, sequence: { groupOrder: 1 },
        },
      },
      {
        test: {
          name: 'integration-serial', include: INTEGRATION_SERIAL, setupFiles: SETUP, testTimeout: 120_000,
          fileParallelism: false, sequence: { groupOrder: 2 },
        },
      },
      { test: { name: 'arch', include: ['test/arch/**/*.test.ts'], setupFiles: SETUP } },
      metrics('fast'),
      metrics('quick'),
      metrics('full'),
      // SP7c rulings R35 (2), the user's choice of 2026-12-08: vitest's bench-mode export-getter tracker is off. It wraps
      // every module export getter in a counter (about 2× sim.tick's per-update cost), a harness cost the tests and the
      // shipped bundle never pay: a measurement correction, no threshold changed (the SP7c spec's Threshold log).
      { test: { name: 'bench', include: [], setupFiles: SETUP, benchmark: { include: ['test/bench/**/*.bench.ts'], suppressExportGetterWarnings: true } } },
    ],
  },
});
