/**
 * SP7e's F1 and F3 cases, on array worlds; quick and full only (fast registers a skipped test), in CI's `persist-render`.
 *
 * - **`F1.dryRest`** (`.out/F1.dryRest.json`, max 0; SP7e spec §7.3, Task 20): the voxels of 1/8 or 2/8 at rest that could
 *   dry and did not, summed over `DRY_BASINS` (`dryScenarios.ts`), each run until no timer is left or its limit passes;
 *   full adds `lakeRimWide`, read for that sum alone. Beside it each basin's end is checked against the spec's table
 *   (§7.2): all its water left, or none. The two parked basins (rulings R36) are held to their volume only, and what they
 *   keep is recorded. Every run is in `.out/F1.dryRuns.json`, `expected` the table's word and `left` the eighths left.
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { expect, test } from 'vitest';
import { DRY_BASINS, runDry, type DryBasin, type DryRun } from '../harness/dryScenarios';
import { currentTier, metricTest } from '../harness/metric';
import { lakeRimWide } from '../harness/simScenarios';

const OUT_DIR = fileURLToPath(new URL('./.out/', import.meta.url));
/** The eighths of `lakeRimWide`'s lake, 60 × 12 × 3 full voxels. */
const LAKE_RIM_WIDE_EIGHTHS = 17_280;

const tier = currentTier();
if (tier === 'fast') test.skip('SP7e\'s sim cases run on quick and full', () => {});
else {
  metricTest('F1', ['dryRest'], () => {
    const runs: Array<{ name: string; expected: DryBasin['left'] | null; startEighths: number } & DryRun> = [];
    for (const { make, startEighths, left: expected } of DRY_BASINS) {
      const s = make();
      const r = runDry(s, startEighths);
      if (expected === 'parked') expect.soft(r.left + r.evaporated, `${s.name}: its volume`).toBe(startEighths);
      else expect.soft([r.left, r.evaporated], `${s.name}: left, evaporated`).toEqual(expected === 'all' ? [startEighths, 0] : [0, startEighths]);
      runs.push({ name: s.name, expected, startEighths, ...r });
    }
    if (tier === 'full') runs.push({ name: 'lakeRimWide', expected: null, startEighths: LAKE_RIM_WIDE_EIGHTHS, ...runDry(lakeRimWide(), LAKE_RIM_WIDE_EIGHTHS) });
    mkdirSync(OUT_DIR, { recursive: true });
    writeFileSync(join(OUT_DIR, 'F1.dryRuns.json'), `${JSON.stringify({ id: 'F1', tier, runs }, null, 2)}\n`);
    return { dryRest: runs.reduce((n, r) => n + r.thin, 0) };
  }, 600_000, { outName: 'F1.dryRest' });
}
