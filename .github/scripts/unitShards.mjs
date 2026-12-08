#!/usr/bin/env node
// The unit shards of CI (SP4b spec §1.1, D1): the heavy files in named shards (`heavy-a`, `heavy-b` and `liveness`
// since SP6b Task 58; SP7c Task 35d's `heavy-c` folded back by Task 35e), and the catch-all shard `rest`, which excludes
// them, so a unit file added later runs in `rest` without touching this script. The shard names are CI's matrix (`matrix`), so a shard added here always runs. The
// commands live in `shardLib.mjs`.
//
//   node .github/scripts/unitShards.mjs matrix            the shard names as a JSON array
//   node .github/scripts/unitShards.mjs check             fails unless the shards list the project's files once each
//   node .github/scripts/unitShards.mjs run NAME REPORT   runs shard NAME, writing a vitest JSON report to REPORT
import { cli, shardTool } from './shardLib.mjs';

const DIR = 'test/unit';

/**
 * Shard name → its files; `rest` is the catch-all. Measured in CI run 39950653330: the ten 202 s of the 412 s summed,
 * rest (209 files) 210 s; rebalance by the job summaries (`slowest.mjs`). CI run 41132868697 (SP5b): `unit (rest)` 164 s
 * (vitest 149 s; its 265 files 355 s summed), `unit (heavy)` 67 s (54 s; 146 s summed), so the five slowest of rest
 * moved to heavy (relight 59.6 s, zeroAlloc 21.1, terrainStage 11.1, terrainHeap 10.9, modifyMode 10.1; 113 s summed),
 * about 240 and 260 s summed, both jobs near 110-120 s (final review GOV-8). SP6a (its spec §11): each new slow cave file
 * joins heavy with the task that creates it (`caveContinuity`, Task 8; `caveTags`, Task 11; `meshXray`, Task 17;
 * `carverPaths`, Task 24). SP6b Task 15: `surfaceFuzz` (its two fast-path fuzzes, about 50 s alone). SP6b Task 31
 * (controller ruling R5): `cavesMetric` (61-105 s in Task 5's warm re-runs, Task 27's biome scan about 37 s alone), with
 * `unit (rest)` at 5:39-5:44 there.
 *
 * SP6b Task 58 (the user's ruling U14; spec §13): at the exit `unit (heavy)` ran 7:17-7:34 (vitest 434-440 s; its 21
 * files 1,188 s summed in run 44041739227 #4) and `unit (rest)` 8:13-8:17 (vitest 435-482 s, of which `liveness.test.ts`
 * 416-461 s; its 293 files 1,108 s summed). `liveness.test.ts` is split by leaf group into four files, and the two
 * shards become four of about 590 s summed each: heavy in two, the four big files two by two (`heavy-a`: surfaceFuzz
 * 225 s and floatingRules 99 s; `heavy-b`: cavesMetric 200 s and sliceJob 130 s), the others balanced by their times;
 * `liveness`: the four liveness files (the cave-biome leaves' 186-205 s the longest) with the spec's Stage 2 item 2 list
 * (densityFast 39 s, carve 21 s, densityDefaults 19 s, floatingIslands 18 s); `rest` the other 285 files (about 595 s).
 * SP7a Task 13 (its spec §13.7, §14; the plan's Spec correction 5): `livenessSp7a` (the aquifer leaves' verdicts and
 * witnesses) joins `liveness` with the other liveness files.
 *
 * SP7a Task 55a (spec §14's lever (1)): rebalanced by the file times of eight runs (45760011056 #1-#2, 45875154988,
 * 45915825910, 45927748952 #1-#2, 45940815116, 45942682469; each file's median). The shards summed heavy-a 369 s,
 * heavy-b 571 s, liveness 668 s and rest 757 s (its slowest terrainScatter 57 s, water 50 s, springs 44 s, aquifer 30 s
 * and simEdits 29 s, the SP7a files the plan names into the heavy shards); the job is about its longest file
 * (livenessSp7a 232 s, cavesMetric 211 s, surfaceFuzz 153 s) or its sum over about 2.6. Those five join `heavy-a`
 * (579 s); densityFast (36 s) and carve (22 s) leave `liveness` (610 s) for `rest` (605 s); `heavy-b` stays (571 s).
 *
 * SP7b (its spec §14): every new unit test file joins `heavy-a` (the most room, vitest 217-269 s), never `rest` or
 * `liveness`: Task 7's `fileCost` first, Task 9's `revealSprings`, Task 11's `revealArrival`, Task 12's `revealTable`,
 * Task 13's `refsReveal`, Task 14's `meshReveal`, Task 16's `revealManager`, Task 26's `riverMouth`.
 *
 * SP7b Task 8's lever 8c (its spec §2; rulings P4: placed by measured time, not by §14's rule for new files): in Task
 * 8's runs 46267218662 #1-#3 `unit (liveness)` ran 5:41, 5:45 and 4:32, bound by `livenessSp7a` alone (323, 329 and
 * 256 s; the shards summed heavy-a 453-858 s, heavy-b 525-855, liveness 641-852, rest 592-782). It is split by leaf
 * group into four files (medians: the aquifer group with the audit 62 s, the water springs 135 s, the island springs
 * 61 s, the lava springs 54 s): three stay in `liveness` (about 760 s summed by the medians, its longest file now
 * livenessCaveBiomes at 148-214 s) and `livenessSp7aLava` joined `heavy-a` (the least summed, median 658 s → about 712).
 * Measured on 64f4b5c (run 46274204183 #1-#3): `heavy-a` bound both cold walls (5:37 and 5:34, vitest 324 and 319 s;
 * livenessSp7aLava 68-98 s there beside surfaceFuzz's 181-280 s, summed 604-957 s) while `liveness` ran 3:52-4:29
 * (vitest 217-257 s), so livenessSp7aLava moves to `liveness` too: all four files there.
 *
 * SP7c (its spec §12.5; the plan's shard rule): every new unit test file joined `heavy-b`, never `heavy-a`, `rest` or
 * `liveness`: Task 2's `u2Parts` first (the CI lane), then Task 5's `fluidFinite`, Task 7's `permanence`, Task 10's
 * `simReader`, Task 11's `permanentFlow`, Task 13's `fluidStep`, Task 16's `drainMap`, Task 19's `fluidSim`, Task 22's
 * `simWriter`, Task 26's `simRing`. From Task 35c (below) every new unit test file joins `heavy-a`, the shard with the
 * most projected room, never `heavy-b`, `rest` or `liveness`.
 *
 * SP7c Task 4c (its spec §1; rulings R14, R18): placed by the mean per-file times of four runs (47483001286 #1-#2,
 * 47487553128, 47642488990). Each job is about its longest file or its sum over about 2.6-2.8 (rest 774 s / 298 s;
 * heavy-a 922 s / 326 s). By those means the shards summed heavy-a about 789 s (surfaceFuzz 233 s its floor), heavy-b
 * about 700 (cavesMetric 225 s), rest about 700 and liveness about 658; heavy-a bound two of the three cold runs past
 * the line (5:41, 5:47). `relight` (mean 58 s) moved from `heavy-a` to `liveness` (f6034a2): cold run 47644714755 #1-#2
 * read 5:27 and 5:59, heavy-a 3:11 and 3:10, but `liveness` became the pole (5:02, 5:43; summed 957 s with relight's
 * 59 s on a slow runner, livenessCaveBiomes 202 s), so `relight` moves on to `heavy-b`, floor-bound by cavesMetric
 * (3:48 and 4:36 there; summed 612 s on #2, about 671 s with relight, about 231 s over 2.9 beside its 208 s floor).
 *
 * SP7c Task 35c (its spec §1; rulings R25): run 47779837453 (707faa8) read `unit (heavy-b)` 6:21, past the 5:20 line,
 * cavesMetric 333 s of its 1,053 s summed (293 s of 930 s in run 47695557126). cavesMetric measured locally per describe
 * (101.6 s): the worker-threads describe about 78 s (its beforeAll: the two regions generated 3 s cold and measured in
 * process 34 s, the settle 9 s, the regions in 1 worker 21 s and in 4 workers 11 s), the caves-biomes job's describe
 * 22 s (its biome-region scan), the other 73 tests about 3 s. The caves-biomes describe moved verbatim to
 * `cavesBiomes` (7 tests; cavesMetric keeps 79 and the name `FILE_COST` knows, so the sequencer still starts its larger
 * half first; a new file starts after every known one). Placed by each file's mean over runs 47695557126 and
 * 47779837453 (cavesMetric's mean 313 s split 0.78 / 0.22 by the local times), each shard simulated as three vitest
 * workers in the sequencer's order plus its job's measured setup (heavy-a 33 s, heavy-b 13, liveness 16, rest 47):
 * `relight`, `fluidSim` and `cavesBiomes` join `liveness`, and `livenessSp7aWater` leaves it for `rest`. Projected
 * heavy-a 4:27 (summed 677 s), heavy-b 4:45 (791 s, cavesMetric 244 s its longest), liveness 4:40 (739 s) and rest
 * 4:44 (708 s), against 6:21 for heavy-b before; on each file's slower run 5:26, 5:02, 5:41 and 5:06 (surfaceFuzz's
 * 278 s alone keeps heavy-a past 4:45 there).
 * Its two cold runs (47882375392 #1, #2, 67db66f) read walls 6:16 and 6:51: heavy-a 5:22 and 3:45 (surfaceFuzz 282 and
 * 189 s), heavy-b 2:49 and 4:48 (cavesMetric 133 and 227 s), liveness 4:50 and 3:24 (cavesBiomes 54 and 41 s), rest
 * 4:29 and 6:19 (summed 610 and 973 s); `metrics-quick (caves)` 5:44 bound #1. The same files ran 1.6-1.7× slower on one
 * attempt's runner than the other's, and each file's share of its job held (cavesMetric about 0.3 of heavy-b's sum in
 * all four runs), so the runner sets the job's time, not cavesMetric's worker threads. Second round, placed by the
 * mean and the slower of those two runs per file (each job simulated as above, the setup re-read from them: heavy-a
 * 28-35 s, heavy-b 20-25, liveness 20-24, rest 53-65): `livenessSp7aWater` (116 s mean) moves to `heavy-b`,
 * `floatingRules` (60 s) to `liveness` and `densityFast` (37 s) from `rest` to `heavy-a`. Projected heavy-a 4:27,
 * heavy-b 4:27, liveness 4:24, rest 4:32 (on the slower run 5:17, 5:34, 5:09, 5:28); new unit files still join `heavy-a`.
 * Its cold runs (47890072359 #1, #2, 21e7a25) read walls 5:46 and 6:54: every attempt of both rounds had one unit job
 * on a runner 1.6-1.8× slower than the others' (rest 6:19, heavy-b 5:31, liveness 6:26), about 1,000 s summed there.
 *
 * SP7c Task 35d (its spec §1; rulings R27, the user's choice of 2026-12-08): a fifth shard, `heavy-c`, and
 * `surfaceFuzz` split. surfaceFuzz measured locally per test (106 s, one describe): its four fast-path fuzzes 14, 29, 38
 * and 24 s, the other eight tests 0.7 s. The caveBiome and strata fuzz (38 s) moved verbatim to `surfaceFuzzCaves`
 * (surfaceFuzz keeps 11 tests and the name `FILE_COST` knows, so its larger half still starts first; a new file starts
 * after every known one, so the smaller part moved). Placed by each file's slowest reading over the six runs
 * 47695557126, 47779837453, 47882375392 #1-#2 and 47890072359 #1-#2 (cavesMetric's two readings before Task 35c split
 * 0.78 / 0.22 with cavesBiomes, surfaceFuzz's six split 0.64 / 0.36 by the local times), each shard simulated as
 * three vitest workers in the sequencer's order plus 40 s of setup (rest 65 s): `heavy-c` takes `sliceJob` and
 * `terrainHeap` from `heavy-b`, `livenessSp7aLava`, `relight`, `fluidSim` and `cavesBiomes` from `liveness`,
 * `caveContinuity` from `heavy-a`, `goldens.sp6b` from `rest` and the new `surfaceFuzzCaves`; `simHandler` (rest) joins
 * `heavy-a` and `goldens.sp7a` (rest) joins `liveness`. Projected on the slowest readings heavy-a 5:07 (summed 778 s),
 * heavy-b 5:07 (792 s; cavesMetric's 260 s its floor, 5:00 alone), heavy-c 5:08 (695 s), liveness 5:06 (786 s) and
 * rest 5:02 (708 s); on the median readings 3:48, 4:33, 3:52, 3:40 and 3:58. The slowest readings sum to 3,759 s, so no
 * placement projects under about 4:56 on them. New unit files still join `heavy-a`. Its cold runs (47910475216 #1, #2)
 * kept every unit job at or under 5:02, but GitHub's Free plan runs 20 jobs at once: the 21st waited about 2:40 for a
 * slot, and the walls read 7:30 and 6:35.
 *
 * SP7c Task 35e (its spec §1; rulings R30, the user's choice of 2026-12-08): back to four shards (20 jobs), surfaceFuzz's
 * split kept, and the heaviest unit files made cheaper with every case and assertion kept: the liveness files other
 * than `liveness` read the cave class columns that `liveness`' "each slot's column" searches and pins (about 15 s a
 * search locally, twice in `livenessBands` and `livenessSp6b`), `src/metrics/liveness.ts` keeps one base hasher per
 * base and runs a witness search once per (base, columns, leaf) (a verdict and its own witness asked of a leaf dead on
 * the class columns), `cavesMetric`'s 1- and 4-worker runs measure beside its in-process side, `workerPool` computes
 * each line's single-worker slice once and `goldens.sp6b` its window once. The eleven changed files went from 573 s to
 * 327 s in one local run (before / after on the same tree), cavesMetric 0.76 of its time (alone, warm and cold).
 * Placed by each file's slowest and median reading over the eight runs 47695557126, 47779837453, 47882375392 #1-#2,
 * 47890072359 #1-#2 and 47910475216 #1-#2 (35c's and 35d's splits applied to the earlier runs), the changed files'
 * scaled by their local after/before ratio, each shard simulated as three vitest workers in the sequencer's order plus
 * 40 s of setup (rest 65 s): the slowest readings sum to 3,301 s (3,851 s before, −14 %). `surfaceFuzz` moves to
 * `heavy-b`, `sliceJob` and `terrainHeap` to `liveness`, `cavesBiomes` to `heavy-a`, `simHandler` from `rest` to
 * `liveness`, `livenessBands` (now 15 s locally) to `rest`; the new `surfaceFuzzCaves` is `heavy-a`'s. Projected on the
 * slowest readings heavy-a 5:29 (summed 797 s), heavy-b 5:27 (849 s), liveness 5:32 (841 s) and rest 5:37 (813 s); on
 * the median readings 4:11, 4:28, 4:24 and 4:22. No four-shard placement projects under about 5:21 on the slowest
 * readings (3,301 s over twelve workers). New unit files still join `heavy-a` (the most room on the medians).
 */
const named = (...names) => names.map((n) => `${DIR}/${n}.test.ts`);
export const SHARDS = {
  'heavy-a': named('fieldSlice', 'zeroAlloc', 'reviewSlices', 'tile', 'caveContinuity', 'caveTags', 'splineFixtures',
    'meshXray', 'terrainScatter', 'water', 'springs', 'aquifer', 'simEdits', 'fileCost', 'revealSprings', 'revealArrival',
    'revealTable', 'refsReveal', 'meshReveal', 'revealManager', 'riverMouth', 'densityFast', 'surfaceFuzzCaves', 'cavesBiomes'),
  'heavy-b': named('cavesMetric', 'surfaceFuzz', 'workerPool', 'treeMutator', 'terrainStage', 'carverPaths',
    'surfaceProbe', 'columnStage', 'modifyMode', 'u2Parts', 'fluidFinite', 'permanence', 'simReader', 'permanentFlow',
    'fluidStep', 'drainMap', 'simWriter', 'simRing', 'livenessSp7aWater'),
  liveness: named('liveness', 'livenessSp6b', 'livenessCaveBiomes', 'livenessSp7a', 'livenessSp7aIsland',
    'livenessSp7aLava', 'densityDefaults', 'floatingIslands', 'relight', 'fluidSim', 'floatingRules', 'sliceJob',
    'terrainHeap', 'simHandler'),
  rest: null,
};

cli(import.meta.url, shardTool({ project: 'unit', dir: DIR, suffix: '.test.ts', shards: SHARDS }), 'unitShards.mjs');
