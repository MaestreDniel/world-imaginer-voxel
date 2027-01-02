#!/usr/bin/env node
// The metrics-quick shards of CI: named heavy files in their own shards (a file split by an env in several, SP6b spec
// §13), and the catch-all shard `rest`, which excludes every named file, so a metric file added later runs in `rest`
// without touching this script. The shard names are CI's matrix (`matrix`), so a shard added here always runs.
// Rebalance by the job summaries' durations. The commands live in `shardLib.mjs`, which the unit table
// (`unitShards.mjs`) shares. The merges (`MERGES`: the column slices', the caves' default group's parts') run in the
// `metrics-merge` job, after the shards they read: CI runs this matrix under two job keys (SP7d Task 27e, rulings R47),
// `metrics-quick` the shards that set a split variable (`matrix split`), which the merge waits for, and
// `metrics-quick-whole` the others (`matrix whole`).
//
//   node .github/scripts/metricShards.mjs matrix            the shard names as a JSON array
//   node .github/scripts/metricShards.mjs matrix split      those a merge reads; `matrix whole`: the others
//   node .github/scripts/metricShards.mjs check             fails unless the shards list the project's files once each
//   node .github/scripts/metricShards.mjs run NAME REPORT   runs shard NAME, writing a vitest JSON report to REPORT
//   node .github/scripts/metricShards.mjs merge REPORT      runs the merges (`metrics-merge`)
import { cli, shardTool } from './shardLib.mjs';

const DIR = 'test/metrics';

/**
 * Shard name → its files, or its files and the env its run sets (SP6b spec §13: a shard is named by (file, env));
 * `rest` is the catch-all.
 *
 * SP7d Task 27e (its spec §7.1; rulings R45, R47) re-placed the whole table. Why: the exit cold pair read past 6:00, and
 * over six full passes (50002926509 to 50254312730) four to seven quick jobs read 4:49-5:19 whenever they drew an EPYC
 * 7763 or a Xeon 8370C (a third of the draws). On such a draw a shard that feeds `metrics-merge` (it sets a split
 * variable) has about 4:40, another 5:00, for a 6:00 wall. Since Task 27d `terrain.metric.ts` reads S1-S3, B4 and B2 on
 * T1-T5's columns, generated once, so a large_biomes slice is one file (about 11 % longer) instead of two in two shards;
 * that frees two jobs' worth of time for the files below. The projection on a 7763 (a model of three vitest workers on
 * four vCPUs, fitted to the six passes; SP7d's spec, Task 27e) is the time each note gives.
 *
 * SP8b1's Task ci (its spec §8) split `regionSettle` and `dt2` off `region` and moved three files, by each job's worst
 * reading on a 7763 in 28 green runs (`region-params` 5:28, `persist-render` 5:04, `terrain-surface-default` 4:54), its
 * vitest part times what the laptop reads for the new table over the old (the job on four of its CPUs). The times
 * "projected" below are those, of SP8b1's world, good to about 15 s. A full job runs about 3.6 of its four CPUs, and
 * there a file goes by its CPU time and not to a free worker; one that runs fewer waits for its longest file, and
 * splitting that file helps (`region-params`: 2.9 before `dt2` left `region`, 3.5 since).
 *
 * Earlier tables: SP6b's split by env (its spec §13 L1-L4) and folds (Task 58, the user's rulings U14 and U15: 20
 * parallel jobs, the column slices and their merge), SP7a's waterfalls in two halves (its spec §14, lever (0)), SP7b's
 * `region-params` (its spec §2 item 1), SP7c's U2 leaf ranges (its spec §1, lever 1), SP7d's caves parts (Tasks 11c,
 * 11d) and F2's own file (Task 21c); each spec's Exit evidence holds the times.
 */
export const SHARDS = {
  // The default profile's T1-T5, B3, S1-S3, B4 and B2 (`METRICS_PROFILES`; terrain.metric.ts draws every profile's
  // columns and keeps its own, SP6b ruling P1) and `islandBranchOnGround` (surface.metric.ts, the default profile alone),
  // with three files that read neither variable: E1-E4 and E5's flush part (persist.metric.ts, one thread; in clipboard's
  // place since SP8b1), F2's quick flood (fluidSimF2.metric.ts, one serial run to rest, the job's longest) and B5's lake
  // windows (lakeWindows.metric.ts, 4 threads), out of `caves-biomes-edit` since SP8b1 (its spec §8): they start once
  // terrain or persist ends and end before the flood. Projected 4:45 on a 7763, the slower reading (4:18)
  // times the laptop's 161.6 and 162.3 s with them over 146.0 and 144.9 without, the budget 5:00. That room is no
  // more than the projection's error: the job to watch on the next 7763. It takes nothing more.
  'terrain-surface-default': {
    files: [`${DIR}/terrain.metric.ts`, `${DIR}/surface.metric.ts`, `${DIR}/persist.metric.ts`, `${DIR}/fluidSimF2.metric.ts`, `${DIR}/lakeWindows.metric.ts`],
    env: { METRICS_PROFILES: 'default' },
  },
  // large_biomes' 32,768 columns in two column slices (`METRICS_SLICE`, test/harness/columnSlices.ts: slice k draws every
  // column and T4 site as the whole run and keeps draws k, k + 2, …), whose records `MERGES` below sums and gates (SP6b
  // Task 58, the user's ruling U15). R7's two files ride them whole (`whole`: they read no variable of the shards, and no
  // merge reads them): the streaming flight (stream.metric.ts) and the Apply part (apply.metric.ts, its own default-
  // profile world whatever `METRICS_PROFILES` says). Projected 3:47 and 4:07, the budget 4:40. Since SP7e's Task 6 slice 0
  // also runs, whole too, U2's leaf range 2/3 (params.metric.ts): twenty leaves out of `caves-presets-params`, about
  // 124 s of one thread on a 7763 beside terrain's four. Slice 0's job then read 2:34-4:27 in four runs (51827993060,
  // 51837205394, 51837953842 and 51846850462), and on a Xeon 8370C 4:37 and 4:51 (53192346343 and 53226375055), the second
  // over its 4:40. Since then (SP8b1's spec §8) the flight's second run takes its terrain from the first
  // (test/harness/terrainMemo.ts), U2's costliest leaf there skips the columns its box cannot hold, and terrain's two
  // analyses share one ColumnSample: projected 4:21 to 4:23 there, its vitest part times the laptop's ratio after over
  // before, 0.887 of the job (141.0 and 140.8 s over 159.0 and 158.8) to 0.896 of the vitest part alone in a second reading
  // (140.7 over 157.1). That is good to about 15 s, as the other projections, and no CI run has confirmed it. Slice 1 runs, whole too, E5's session part (editSession.metric.ts, one
  // thread, on the idle third worker), out of `caves-biomes-edit` since SP8b1 (its spec §8). With B5's lake windows after
  // it the job read 5:03 on a 7763. Since then they are in `terrain-surface-default`, and the Apply part's second run takes
  // its terrain from the first as well: projected 4:20 there, the laptop's 158.1 and 147.9 s over
  // 184.8 and 176.9. In `waterfalls-caves-slice-1`, at the 4:35 it read before its own cut (below), the lake windows would
  // have brought 5:02.
  'terrain-surface-large-slice-0': {
    files: [`${DIR}/terrain.metric.ts`, `${DIR}/stream.metric.ts`, `${DIR}/params.metric.ts`],
    env: { METRICS_PROFILES: 'large_biomes', METRICS_SLICE: '0/2', METRICS_U2_PART: '2/3' },
    whole: [`${DIR}/stream.metric.ts`, `${DIR}/params.metric.ts`],
  },
  'terrain-surface-large-slice-1': {
    files: [`${DIR}/terrain.metric.ts`, `${DIR}/apply.metric.ts`, `${DIR}/editSession.metric.ts`],
    env: { METRICS_PROFILES: 'large_biomes', METRICS_SLICE: '1/2' },
    whole: [`${DIR}/apply.metric.ts`, `${DIR}/editSession.metric.ts`],
  },
  // `A5.waterfalls`' steep-land sample (waterfalls.metric.ts, 4 worker threads) in two halves, its lattice row slices k,
  // k + 2, … (`METRICS_SLICE`; it reads the default profile and no `METRICS_PROFILES`, set here as the merge's env has it);
  // the merge sums the halves' counts (`mergeSampleAccs`) and gates them, so the sample is whole (SP7a rulings R23, R27).
  // Beside the halves: the light's metrics whole (light.metric.ts), and the caves' default group's part 1/2
  // (`METRICS_CAVE_PART`, SP7d Task 11c), the two cheapest of its six regions (Task 11d, `CAVE_PART_SHARES`).
  // waterfalls.metric.ts reads neither cave variable, caves.metric.ts neither the profile nor the slice. Slice 1's job then
  // runs loadRun.test.ts, an integration file of `check`, as a step of its own (SP7f §10, Task 26b). On a 7763 slice 1
  // read 4:34 and 5:03 with that step (runs 53216275566 and 53216957205). Since then the sample's scan rejects most chunks
  // early and loadRun's runs share their terrain (SP8b1's spec §8): slice 1 is projected to 4:26 where it read 5:03, the
  // budget 4:40, and no CI run has confirmed it. It takes nothing more: a third worker is idle, but not the CPUs, as its
  // two files run 4 threads each. Slice 0 read 4:12 and 4:07 on a 7763 with that scan (runs 53226375055 and 53227819748);
  // its longest file is light.metric.ts, which outlasts the sample by about 1:40. It runs the sounds' metrics too, whole
  // (sound.metric.ts and the listener's listen.metric.ts, one thread, on the idle third worker; SP8c1's spec §9).
  // Projected 4:14 with them, the budget 4:40: 4:12 with its vitest part times the laptop's 143.3 and 144.6 s with them
  // over 142.4 and 143.4 without, on four CPUs. No CI run has read it with them yet.
  'waterfalls-light-slice-0': {
    files: [`${DIR}/waterfalls.metric.ts`, `${DIR}/light.metric.ts`, `${DIR}/sound.metric.ts`, `${DIR}/listen.metric.ts`],
    env: { METRICS_PROFILES: 'large_biomes', METRICS_SLICE: '0/2' },
    whole: [`${DIR}/light.metric.ts`, `${DIR}/sound.metric.ts`, `${DIR}/listen.metric.ts`],
  },
  'waterfalls-caves-slice-1': {
    files: [`${DIR}/waterfalls.metric.ts`, `${DIR}/caves.metric.ts`],
    env: { METRICS_PROFILES: 'large_biomes', METRICS_SLICE: '1/2', METRICS_CAVE_GROUPS: 'default', METRICS_CAVE_PART: '1/2' },
  },
  // The caves' metrics by group (caves.metric.ts, `METRICS_CAVE_GROUPS`; SP6b spec §13 L4). The default group's regions
  // (C1-C6, its C7-C9 and their `carverReference`) in two parts (`METRICS_CAVE_PART`, `cavePartSites` in
  // test/harness/caveSites.ts): part 0/2, the four costliest by their measured cost, here, part 1/2 above; each part
  // gates nothing, `MERGES` below reads both and gates (SP7d Tasks 11c, 11d). The job then runs caveSavedWorld.test.ts, an
  // integration file of `check`, as a step of its own (SP7f §10, Task 26b), the budget 4:40. It read 5:11 on a Xeon 8370C
  // (run 53192346343: 3:01 here, 1:46 for that file with SP8b1's version 11 world); since then the file's opens share their
  // terrain (test/harness/terrainMemo.ts), which projects to 4:24 there. The two side by side would save about 27 s more.
  // relief.metric.ts (one thread, 21 s there; it reads neither variable) came from `rest` since, whole, on an idle worker:
  // on the laptop the metric step 119.3 s with it and 116.8 without, one run each, so projected 4:28 there, from the 4:24
  // itself projected, and 4:14 to 4:20 on a 7763, from the 250 s (run 53237333018), 253 and 256 s read there without it.
  // That is good to about 15 s, more than the 12 s of room on the 8370C, and `metrics-merge` waits for this job: the job
  // to watch on the next 8370C. No CI run has read it with relief yet.
  caves: {
    files: [`${DIR}/caves.metric.ts`, `${DIR}/relief.metric.ts`], env: { METRICS_CAVE_GROUPS: 'default', METRICS_CAVE_PART: '0/2' },
    whole: [`${DIR}/relief.metric.ts`],
  },
  // The three preset regions (their C7-C9 groups and `carverReference`, `islandCapAir`) and the pure parts
  // (`reachOverflow`, `endTaper`), with U2's leaf range 1/3 (params.metric.ts, `METRICS_U2_PART`, `u2PartLeaves` in
  // src/metrics/liveness.ts: the island leaves among its 89; not `METRICS_SLICE`, so no merge). It read 5:27 with 1/2, over
  // the budget of 5:00, so SP7e's Task 6 (its spec §16.1) moved twenty of that range's 109 leaves, the costliest among
  // them, to `terrain-surface-large-slice-0`. The job then read 2:33-3:45 in the four runs named there. SP7e's sim
  // cases (lavaSim.metric.ts, which reads neither variable) came here from `persist-render` with its Task 44: 3:37 and
  // 3:41 read on a 7763, projected 4:16 with them, the budget 5:00. DT1's lava case (dt1Lava.metric.ts, neither variable
  // too) joined it from `rest` (rulings R52): the files' times added up pass the budget there, 5:13, but one of the job's
  // three workers is idle, and a model of vitest's sequencer gives 3:21 of files. It has to read 5:00 at most on a 7763.
  // The pure parts run on worker threads since SP8b1 (`scanCarverPathsThreaded`, test/harness/caveSites.ts).
  'caves-presets-params': {
    files: [`${DIR}/caves.metric.ts`, `${DIR}/params.metric.ts`, `${DIR}/lavaSim.metric.ts`, `${DIR}/dt1Lava.metric.ts`],
    env: { METRICS_CAVE_GROUPS: 'presets', METRICS_U2_PART: '1/3' },
  },
  // The biomes group (SP6b spec §12.2-§12.3, Task 27): `cave_heavy`'s two regions and the biome region, with L3
  // (edit.metric.ts, one thread) and SP8b1's ores and lava lakes (features.metric.ts, one thread; its spec §8). It read
  // 309 s, over its budget of 5:00, on an EPYC 7763 (run 53175487607): caves 282 s, edit 281 s, features 228 s. Out of it
  // since: E5's session part (69 s of edit), to `terrain-surface-large-slice-1`, and B5's lake windows (33 s of caves), to
  // `terrain-surface-default`. Projected 4:32, the vitest part (285 s) times the laptop's readings after over before (172.1
  // and 176.2 s for the first, 152.3 and 171.3 s for the second, two runs each, on four CPUs). It takes nothing more.
  'caves-biomes-edit': { files: [`${DIR}/caves.metric.ts`, `${DIR}/edit.metric.ts`, `${DIR}/features.metric.ts`], env: { METRICS_CAVE_GROUPS: 'biomes' } },
  // E6 and E7 (persistCopies.metric.ts, one thread; split off persist.metric.ts by SP7f §10), the renderer's metrics
  // (render.metric.ts: R1, R2, R4, R5), as long as the job, G1's static cells (g1.metric.ts, a JSON read; SP4a ruling P53)
  // and DT1's sim part (dt1Sim.metric.ts), out of `rest` in the place of persist.metric.ts since SP8b1. Projected 4:50,
  // the budget 5:00. It takes nothing more.
  'persist-render': [`${DIR}/persistCopies.metric.ts`, `${DIR}/render.metric.ts`, `${DIR}/g1.metric.ts`, `${DIR}/dt1Sim.metric.ts`],
  // DT1 (region.metric.ts), its settle parts and `blocks` (regionSettle.metric.ts), then DT2 (dt2.metric.ts), both split off
  // it by SP8b1 and run one after the other on the job's third worker, with U2's leaf range 0/3 (104 leaves) and U4 (SP7b
  // spec §2 item 1, SP7c spec §1 lever 1). Projected 4:53, the budget 5:00 (6:25 before the splits and
  // the faster reference). The three workers end within about 20 s of each other: it takes nothing more.
  'region-params': {
    files: [`${DIR}/region.metric.ts`, `${DIR}/regionSettle.metric.ts`, `${DIR}/dt2.metric.ts`, `${DIR}/params.metric.ts`],
    env: { METRICS_U2_PART: '0/3' },
  },
  // Noise (N2 cheaper since SP7d Task 27d), F1 and F3 (fluidSim.metric.ts), L3, E3 and E5's paste parts
  // (clipboard.metric.ts, one thread; in dt1Sim's place since SP8b1), biomes, blocks, presets, water and any metric file
  // added later. It read 5:00, its whole budget, on a Xeon 8370C (run 53236707630; 4:46 and 4:39 on a 7763): noise 242 s,
  // N2 169 of them, clipboard 192, fluidSim 165, biomes 90, presets 70, water 32, relief 21. Since then (SP8b1's spec §8)
  // B4 reads a point's lakes only where it needs them, E5.paste's teleports share their terrain, N3 reads the field at its
  // points once, Z2 makes its two rasters in one pass, and relief is in `caves`. Projected about 4:20 there, those file
  // times scaled by the laptop's tests, placed longest first on three workers; no CI run has confirmed it.
  rest: null,
};

/**
 * The merges, run together by the `metrics-merge` job after the shards they read (one vitest run, their envs together;
 * `check` holds each to its shards, `sliceProblems`):
 * - the column slices' (SP6b spec §13 Stage 2 item 1; the user's ruling U15): the sliced files with the slices' profile
 *   and `METRICS_SLICE=merge/2`, which read the slices' records (CI's artifacts), sum them and run every T1-T5, B3 and
 *   S1-S3, B4, B2 test of the whole large_biomes run (all in `terrain.metric.ts` since SP7d Task 27d), and
 *   `A5.waterfalls` on its whole sample (SP7a Task 55's lever (0)), on the sums, generating nothing;
 * - the caves' default group's (SP7d Task 11c; rulings R20): `caves.metric.ts` with `METRICS_CAVE_PART=merge/2`, which
 *   reads the two parts' region results and runs every test of the default group's whole run on them, measuring nothing.
 */
export const MERGES = [
  {
    files: [`${DIR}/terrain.metric.ts`, `${DIR}/waterfalls.metric.ts`],
    env: { METRICS_PROFILES: 'large_biomes', METRICS_SLICE: 'merge/2' },
  },
  { files: [`${DIR}/caves.metric.ts`], env: { METRICS_CAVE_GROUPS: 'default', METRICS_CAVE_PART: 'merge/2' } },
];

cli(import.meta.url, shardTool({ project: 'metrics-quick', dir: DIR, suffix: '.metric.ts', shards: SHARDS, merges: MERGES }), 'metricShards.mjs');
