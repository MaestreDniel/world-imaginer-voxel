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
  // SP7d Task 27e (its spec §7.1; rulings R45, R47): `terrain-edit` and `surface` folded into one shard, so fast runs in
  // 3 jobs and the unit project gets the fourth (`heavy-c`), the total still 20. Since Task 27d terrain.metric.ts reads
  // S1-S3, B4 and B2 on T1-T5's columns, generated once (both profiles, 4 worker threads), and surface.metric.ts holds
  // `islandBranchOnGround` alone; its 150-224 s were the second generation's. edit.metric.ts (L3 and E5's session, one
  // thread; E5's in editSession.metric.ts since SP8b1) goes back to `rest`. Projected on an EPYC 7763 4:26 here and 4:27
  // for `rest`, the budget 5:00 (before: `terrain-edit` 4:37-4:41, `surface` 4:01-4:02, `rest` 4:13-4:22). No region
  // cache: T4's regions run with `cache: false`.
  'terrain-surface': [`${DIR}/terrain.metric.ts`, `${DIR}/surface.metric.ts`],
  // The caves' metrics (caves.metric.ts, every group in one process; SP6a spec §11, D26), B5's lake windows
  // (lakeWindows.metric.ts, split off it by SP8b1: 4.4 s in run 53175487607, on an EPYC 9V45, so the job's time stays)
  // beside clipboard.metric.ts (one region thread; SP7b Task 38's lever, rulings R42), DT1 (region.metric.ts), its settle
  // part (regionSettle.metric.ts) and DT2 (dt2.metric.ts), both split off it by SP8b1's Task ci, and its sim part
  // (dt1Sim.metric.ts; SP7c Task 41b, rulings R40, out of `rest`, which ran 5:53 in CI run 48134738565). It read 5:01 on a
  // 7763 (run 53192346343), held by caves.metric.ts from its first second to its last. Since then clipboard's worlds share
  // their terrain, the clearest drop (that file 170-176 to 133-134 s on the laptop), and caves.metric.ts makes C7's default
  // paths once and runs C7's scan and B3's grid on four threads (177-184 to 169-172 s; the grid alone gained nothing, as
  // the four CPUs are already busy here). Projected 4:46, good to about 15 s, so it can still reach the limit of 5:00: the
  // job to watch on the next cold pair.
  'caves-clipboard-dt1': [`${DIR}/caves.metric.ts`, `${DIR}/lakeWindows.metric.ts`, `${DIR}/clipboard.metric.ts`, `${DIR}/region.metric.ts`,
    `${DIR}/regionSettle.metric.ts`, `${DIR}/dt2.metric.ts`, `${DIR}/dt1Sim.metric.ts`],
  // persistCopies.metric.ts and persist.metric.ts (one region thread each; one file until SP7f §10) first by their cost,
  // edit.metric.ts (L3), editSession.metric.ts (E5's session part, split off it by SP8b1) and the single-threaded files
  // beside them. Both stay here: run 53175487607 read 215 s of vitest on an EPYC 9V74, L3 31 s and E5 54 s of them, and
  // its file times placed by cost on three workers end within 2 s of each other with one file or two. It read 5:02 on a
  // Xeon 8370C (run 53193485013); the persist files' worlds share their terrain since: projected 4:36.
  rest: null,
};

cli(import.meta.url, shardTool({ project: 'metrics-fast', dir: DIR, suffix: '.metric.ts', shards: SHARDS }), 'fastShards.mjs');
