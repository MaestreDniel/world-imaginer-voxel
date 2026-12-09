#!/usr/bin/env node
// The metrics-fast shards of CI (SP4b spec §9's lever, taken after SP4c's merge run 40387481112 at 3 min 37 s wall):
// the slowest files in shards of their own, and the catch-all shard `rest`, which excludes them, so a metric
// file added later runs in `rest` without touching this script. The shard names are CI's matrix (`matrix`), so a shard
// added here always runs. Rebalance by the job summaries' durations. The commands live in `shardLib.mjs`, which the
// metrics-quick table (`metricShards.mjs`) and the unit table (`unitShards.mjs`) share.
//
//   node .github/scripts/fastShards.mjs matrix            the shard names as a JSON array
//   node .github/scripts/fastShards.mjs check             fails unless the shards list the project's files once each
//   node .github/scripts/fastShards.mjs run NAME REPORT   runs shard NAME, writing a vitest JSON report to REPORT
import { cli, shardTool } from './shardLib.mjs';

const DIR = 'test/metrics';

/**
 * Shard name → its files; `rest` is the catch-all. Measured in run 40387481112's single metrics-fast job (a slow
 * runner; vitest 187 s, the job 3 min 19 s): terrain 155 s, surface 145 s, the other thirteen files 233 s summed
 * (noise 45 s, stream 39 s, water 27 s, biomes 26 s, apply 26 s, relief 21 s, presets 17 s, the rest under 12 s each).
 */
export const SHARDS = {
  // SP6a spec §11 (D26): the caves' metrics (`caves.metric.ts`), planned at 20-40 s on fast, in a shard of its own (Task
  // 30: 24 s alone, a cold region cache for one of its two regions). SP6b Task 58 (the user's ruling U14; spec §13
  // Stage 2 item 3's fold) put it with `terrain` (run 44041739227 #4: vitest 127 s in `terrain`'s job, 66 s in
  // `caves`'). SP7b spec §2 item 2 (D26): `terrain-caves` (4:01-5:53 on SP7a's last cold runs, with B5's lake windows
  // since SP7a Task 55b) split back in two, `terrain` and `caves`, with `surface` and `persist` folded below, so fast
  // stays at 4 jobs and the total at 20. `caves` keeps its region cache for the caves' dumps; `terrain`'s T4 regions run
  // with `cache: false`. SP7c Task 41b (rulings R40): `edit.metric.ts` (L3 and E5's session, one thread; 79.9 and 112.0 s
  // in `rest`, CI runs 48106467555 and 48134738565) joins it out of `rest` (see `caves-clipboard-dt1`). On 4 local CPUs
  // (taskset, 3 vitest workers, cold): terrain alone 142.0 s, with edit 159.8 s (edit 98.9 s).
  'terrain-edit': [`${DIR}/terrain.metric.ts`, `${DIR}/edit.metric.ts`],
  // SP7b Task 38's lever (rulings R42): `clipboard.metric.ts` (one region thread, 181-255 s) beside the caves' four
  // region workers, out of `surface-persist` below. SP7c Task 41b (rulings R40): DT1 (`region.metric.ts`) and its sim
  // part (`dt1Sim.metric.ts`, split off `region.metric.ts`) join them out of `rest`, which ran 5:53 in CI run 48134738565
  // (vitest 334.6 s: persist 264.7, region 129.3 with its sim test 63.0, edit 112.0; this job 2:06 there, 3:30 in run
  // 48106467555). On 4 local CPUs (taskset, 3 vitest workers, cold): this shard 119.4 s alone and 151.6 s with the two;
  // `rest` 188.2 s before, 149.6 s without region, dt1Sim and edit (persist 159.9 → 147.3 s, its pole).
  'caves-clipboard-dt1': [`${DIR}/caves.metric.ts`, `${DIR}/clipboard.metric.ts`, `${DIR}/region.metric.ts`, `${DIR}/dt1Sim.metric.ts`],
  // SP6b Task 58 (ruling U14; spec §13 Stage 2 item 3): E1-E7 and E5's flush part (`persist.metric.ts`) in a shard of
  // its own, out of `rest`, which ran 5:04-6:15 at the exit (vitest 350 s: persist 235 s, clipboard 144 s, params 124 s).
  // SP7a §14 lever (5) (the user's rulings R28): `clipboard.metric.ts` joined it, out of `rest`, the long pole of 7 of
  // Task 55's 9 runs (job 5:20-8:02; params 165-239 s, clipboard 112-195 s): over those runs persist + clipboard summed
  // 201-316 s of vitest (job 1:45-2:52). SP7b spec §2 item 2 (D26): `surface` (job 2:09-4:03 on SP7a's last cold runs)
  // and `persist` (2:07-2:54) folded into one shard, which frees the job `terrain-caves`' split takes: estimate vitest
  // 220-300 s, job 4:00-5:20, measured by SP7b Task 7. SP7b Task 38's lever (rulings R42): that shard bound 6 of 7 walls
  // at 5:53-6:21 on the slow runners (surface 316-349 s, persist 334-356 s, clipboard 235-255 s side by side: S1's four
  // region workers and the two files' threads on 4 vCPUs), so `surface` runs alone, `persist.metric.ts` (one region
  // thread, first in `rest` by its cost) joins the catch-all and `clipboard.metric.ts` joins `caves`: fast stays at 4
  // jobs, the total at 20. On 4 local CPUs (taskset, 2 cores with their hyperthreads) the old shard took 208 s, `surface`
  // 138, `rest` with persist 159 and `caves-clipboard` 108 (cold).
  surface: [`${DIR}/surface.metric.ts`],
  rest: null,
};

cli(import.meta.url, shardTool({ project: 'metrics-fast', dir: DIR, suffix: '.metric.ts', shards: SHARDS }), 'fastShards.mjs');
