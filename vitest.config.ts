import { defineConfig } from 'vitest/config';
import { CostSequencer } from './test/harness/fileCost.ts';

type Tier = 'fast' | 'quick' | 'full';

const metrics = (tier: Tier) => ({
  test: { name: `metrics-${tier}`, include: ['test/metrics/**/*.metric.ts'], env: { METRICS_TIER: tier } },
});

export default defineConfig({
  test: {
    environment: 'node',
    passWithNoTests: true,
    // Files start longest first by their measured CI times, unknown files after them (SP7b spec §2 item 3).
    sequence: { sequencer: CostSequencer },
    projects: [
      // Several unit tests make ~1M evaluations (spline test 6, q15): ~2.5 s locally, ~6 s on a CI runner.
      { test: { name: 'unit', include: ['test/unit/**/*.test.ts'], testTimeout: 30_000 } },
      // Real worker threads, after the other projects. Their time checks are 2-30 s deadlines, so the files run in
      // parallel (SP7d spec §7.1, trial B); the wall-clock file (abort.test.ts: 50 ms) runs alone after them in
      // `integration-serial`, so no other file's threads take the CPUs it needs.
      {
        test: {
          name: 'integration', include: ['test/integration/**/*.test.ts'], exclude: ['test/integration/abort.test.ts'],
          testTimeout: 120_000, sequence: { groupOrder: 1 },
        },
      },
      {
        test: {
          name: 'integration-serial', include: ['test/integration/abort.test.ts'], testTimeout: 120_000,
          fileParallelism: false, sequence: { groupOrder: 2 },
        },
      },
      { test: { name: 'arch', include: ['test/arch/**/*.test.ts'] } },
      metrics('fast'),
      metrics('quick'),
      metrics('full'),
      // SP7c rulings R35 (2), the user's choice of 2026-12-08: vitest's bench-mode export-getter tracker is off. It wraps
      // every module export getter in a counter (about 2× sim.tick's per-update cost), a harness cost the tests and the
      // shipped bundle never pay: a measurement correction, no threshold changed (the SP7c spec's Threshold log).
      { test: { name: 'bench', include: [], benchmark: { include: ['test/bench/**/*.bench.ts'], suppressExportGetterWarnings: true } } },
    ],
  },
});
