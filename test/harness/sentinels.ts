/**
 * The sentinels (SP7d spec §5.2, D20): what every per-task selection runs besides the rows its diff reaches. Typecheck
 * and arch always run (`test/tools/select.ts`' `commandsFor`); the canary unit files below join the shared run; the
 * bench sentinels run beside any selected bench row or Chrome unit. A canary that fails is a real failure, not a
 * tolerance. Also the files G and the selector run at 2 workers.
 *
 * Dependency-free (no imports), as `impactMap.ts` (spec §4.1, "Dependency-free"; the arch test pins it).
 */

/**
 * The canaries (plan: the store, the generator, the mesher and the sim, chosen by `FILE_COST`, `test/harness/fileCost.ts`):
 * 1.9 + 11.8 + 0.8 + 5.4 = 19.9 s at 848ac217, under §5.2's 60 s (`test/unit/select.test.ts` keeps the sum ≤ 60).
 */
export const SENTINEL_UNIT_FILES: readonly string[] = [
  'test/unit/store.test.ts', 'test/unit/columnStage.test.ts', 'test/unit/meshFluid.test.ts', 'test/unit/simHandler.test.ts',
];

/** The Node bench's cheap sentinel row (plan), a `BENCH_ROWS` name (`test/bench/gates.ts`). */
export const SENTINEL_BENCH_ROW = 'column.point';

/** The Chrome bench's sentinel unit (§5.2: the L0-L6 group runs with any selected leg), a `BENCH_UNITS` name. */
export const SENTINEL_BENCH_UNIT = 'L0-L6';

/**
 * The caves files, each run alone at `--maxWorkers=2` (D20: 50 of SP7c's 51 G first passes were SIGKILLed on them at 4
 * workers under the 6 GB cap): in G, in the selected H and in the milestone pass.
 */
export const CAVES_FILES: readonly string[] = ['test/metrics/caves.metric.ts', 'test/unit/cavesMetric.test.ts'];

/** Re-run alone at `--maxWorkers=2` into the same obs directory when SIGKILLed in a G pass (SP7c rulings R43). */
export const RETRY_AT_TWO_FILES: readonly string[] = [
  'test/metrics/region.metric.ts', 'test/metrics/regionSettle.metric.ts', 'test/metrics/dt1Sim.metric.ts',
];
