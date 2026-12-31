/**
 * SP7e's part of DT1 (its spec §15, §9.2; Task 45), quick and full only (fast registers a skipped test), beside
 * `dt1Sim.metric.ts`, which keeps SP7c's run with water alone.
 *
 * **`DT1.simLavaDiffs`** (`.out/DT1.simLava.json`, max 0): the runs of `runDt1Sim` over `DT1_LAVA` (`simScenarios.ts`:
 * lava let out of a pool, rock made where a click lets generated water in to lava, films that dry at short waits, a paste of water too big for
 * its step) whose `simStateHash` differs from the first's. Three runs, all cold, as the old file proves the cache: spiral
 * on 1 thread, shuffled on 4, and the first saved and reloaded at tick 109. That tick is the last of a water step and lies
 * between two of lava's (90-94 and 120-124), so the reload carries lava that waits for its turn, running timers and ticks
 * a full step put off; each of the three, and the rock, must be there, or the run proves nothing. The reloaded run and the
 * first share their generation and their ticks up to the reload (`runDt1SimReloaded`). A nonzero reading is a determinism
 * bug, mended in its module, never a tuning.
 *
 * It does not see lava's turn (`TICK_LAVA_TURN`, bit 31 of a saved tick) lost at the load: the few ticks of lava's that
 * wait at the reload are due in lava's next step with it or without it. `lavaClock.test.ts` guards it.
 *
 * Recorded (`.out/DT1.simLava.recorded.json`): each run's hash, seconds and figures.
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { expect, test } from 'vitest';
import { currentTier, metricTest } from '../harness/metric';
import { DT1_LAVA, DT1_SIM_MAX_UPDATES, DT1_SIM_TICKS, runDt1Sim, runDt1SimReloaded, type Dt1SimRun } from '../harness/simScenarios';

/** The tick of the save and reload. */
const RELOAD_AT = 109;

type LabelledRun = { readonly label: string } & Dt1SimRun;

async function measure(): Promise<{ readonly simLavaDiffs: number; readonly problems: string[]; readonly runs: readonly LabelledRun[] }> {
  const { base, reloaded } = await runDt1SimReloaded({ order: 'spiral', threads: 1, cache: false, reloadAt: RELOAD_AT, of: DT1_LAVA });
  const shuffled = await runDt1Sim({ order: 'shuffled', threads: 4, cache: false, reloadAt: null, of: DT1_LAVA });
  const runs: LabelledRun[] = [
    { label: 'spiral/1', ...base }, { label: 'shuffled/4', ...shuffled }, { label: `spiral/1, saved and reloaded at tick ${RELOAD_AT}`, ...reloaded },
  ];
  const problems = runs.filter((r) => r.hash !== runs[0]!.hash).map((r) => `${r.label}: hash ${r.hash} ≠ ${runs[0]!.label} ${runs[0]!.hash}`);
  return { simLavaDiffs: problems.length, problems, runs };
}

const tier = currentTier();
if (tier === 'fast') test.skip('DT1 with lava runs on quick and full', () => {});
else {
  let measured: ReturnType<typeof measure> | null = null;
  const measurement = (): ReturnType<typeof measure> => (measured ??= measure());

  metricTest('DT1', ['simLavaDiffs'], async () => {
    const { simLavaDiffs, problems, runs } = await measurement();
    const r = runs.at(-1)!;
    expect.soft(problems, `DT1 sim mismatches with lava (tier ${tier})`).toEqual([]);
    expect.soft(r.lavaAtReload, 'ticks over lava, or over dry air beside it, in the trailers').toBeGreaterThan(0);
    expect.soft(r.timersAtReload, 'running timers in the trailers').toBeGreaterThan(0);
    expect.soft(r.agedAtReload, 'ticks left over by a full step in the trailers').toBeGreaterThan(0);
    expect.soft(r.rock, 'rock made in the run: the two voxels of lava beside the click at tick 20').toBe(2);
    return {
      simLavaDiffs, lavaAtReload: r.lavaAtReload, timersAtReload: r.timersAtReload, agedAtReload: r.agedAtReload, rock: r.rock,
      runs: runs.length, seconds: Math.round(1000 * runs.reduce((a, q) => a + q.seconds, 0)) / 1000,
    };
  }, 600_000, { outName: 'DT1.simLava' });

  test('DT1.simLava recorded: the runs', async () => {
    const { runs } = await measurement();
    const outDir = fileURLToPath(new URL('./.out/', import.meta.url));
    mkdirSync(outDir, { recursive: true });
    const record = {
      id: 'DT1', tier, region: DT1_LAVA.region, drying: DT1_LAVA.drying, maxUpdates: DT1_SIM_MAX_UPDATES, ticks: DT1_SIM_TICKS, reloadAt: RELOAD_AT,
      runs: runs.map((r) => ({ ...r, seconds: Math.round(1000 * r.seconds) / 1000 })),
    };
    writeFileSync(join(outDir, 'DT1.simLava.recorded.json'), `${JSON.stringify(record, null, 2)}\n`);
    expect(runs).toHaveLength(3);
    for (const r of runs) expect(r.hash, r.label).toMatch(/^[0-9a-f]{16}$/);
  }, 600_000);
}
