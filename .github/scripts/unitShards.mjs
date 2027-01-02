#!/usr/bin/env node
// The unit shards of CI (SP4b spec §1.1, D1): the heavy files in named shards (`heavy-a`, `heavy-b` and `liveness`
// since SP6b Task 58; SP7c Task 35d's `heavy-c` folded back by Task 35e; a new `heavy-c` since SP7d Task 27e), and the
// catch-all shard `rest`, which excludes them, so a unit file added later runs in `rest` without touching this script.
// The shard names are CI's matrix (`matrix`), so a shard added here always runs. The commands live in `shardLib.mjs`.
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
 * heavy-b 4:27, liveness 4:24, rest 4:32 (on the slower run 5:17, 5:34, 5:09, 5:28).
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
 * placement projects under about 4:56 on them. Its cold runs (47910475216 #1, #2) kept every unit job at or under
 * 5:02, but GitHub's Free plan runs 20 jobs at once: the 21st waited about 2:40 for a slot, and the walls read 7:30 and
 * 6:35.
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
 * readings (3,301 s over twelve workers).
 *
 * SP7d (its spec §7.1, lever C): `terrainScatter` (49.2 s by FILE_COST; 56.5 s in the CI recon) and `riverMouth` (40.5 s)
 * move from `heavy-a` to `liveness`, about 100 s; every new unit file joins the shard with the least summed FILE_COST,
 * ties to the first in table order (a test in `test/unit/shards.test.ts`). SP7d Task 10 places SP7d's `impactMap` and
 * `select` so: `heavy-a` (285 s summed over the files FILE_COST knows, against heavy-b 805 s, liveness 920 s, rest 550 s).
 * SP7d Task 11 (trial D adopted; rulings R14): FILE_COST's unit entries re-read from trial D's cold runs (49728188735,
 * 49729177830), every file known; over the other files the shards sum heavy-a 842 s, heavy-b 813 s, liveness 809 s and
 * rest 829 s, so `impactMap` and `select` move to `liveness`, the least.
 *
 * SP7d Task 27e (rulings R45, R47): a fifth shard again, `heavy-c`, in the job metrics-fast gives up (three fast shards),
 * so the total stays 20. Over six full passes (50002926509 to 50254312730) the four shards read, on an EPYC 7763, heavy-b
 * 4:56-5:10, liveness 5:02-5:07 and rest 5:16, against the 5:00 a job outside `metrics-merge`'s path may take on that
 * runner (heavy-a drew none, about 4:20 projected). `heavy-c` takes `livenessSp7aWater` and `workerPool` from `heavy-b`,
 * `livenessCaveBiomes`, `relight` and `riverMouth` from `liveness`, and `goldens.sp7a`, `goldens.sp6b`, `goldens.sp3e`,
 * `livenessBands`, `carve`, `caveTerms` and `refsSettle` from `rest`; over the files but `impactMap` and `select`
 * FILE_COST then sums heavy-a 842 s, heavy-b 620 s, heavy-c 592 s, liveness 620 s and rest 620 s, so those two go to
 * `heavy-c`, the least. Projected on a 7763: heavy-b at most 4:40 (cavesMetric alone, 262-273 s there), heavy-a about
 * 4:18 and the other three 3:41-3:57.
 * SP7f Task 7: the new `cappedOffers` joins `heavy-c`, the least summed (604 s by FILE_COST against 620 to 842 s); so
 * does Task 23f's `simHarness`.
 *
 * SP7f Task 26a (its spec §10, lever 5): `unit (rest)` read 2:57 on an EPYC 9V45 (run 50718058145), about 5:12 on a 7763.
 * `decorateStage`, `regionHarness` and `surfaceScatter` (75.7 s there) move from `rest` to `heavy-c`. With FILE_COST
 * re-read from that run, the shards sum, `impactMap` and `select` aside, heavy-a 842 s, heavy-b 654 s, heavy-c 684 s,
 * liveness 666 s and rest 592 s, so those two go to `rest`, the least. Projected on a 7763 (four workers in the
 * sequencer's order, fitted to that run): heavy-a 4:28, heavy-b 4:17, heavy-c 4:35,
 * liveness 4:30, rest 4:40.
 * SP7e Tasks 3, 48, 8, 13, 17, 29, 23, 34 and 36: laptopParts, current, wake, fluidReturn, evaporation, goldens.sp7e,
 * bucketSlot, lavaClock and lavaStep join `liveness`, where SP7e's new unit files go first (its spec §16.1: read at 155-159 s).
 * SP7e Task 67: on a push whose quick matrix lacks their shard, `heavy-a` also runs `caveSavedWorld.test.ts` (about 64 s
 * alone) and `heavy-b` `loadRun.test.ts` (about 54 s), each as a step of its own (since SP8b1 both
 * jobs stand near 4:45 on a 7763, so with that step they pass 5:00, the aim; `heavy-a` comes to about 5:31, its file's
 * 84 s with the version 11 world about 46 since its opens share their terrain; `loadRun`'s 54 s come to about 38, as its
 * runs share theirs).
 * SP8a Task 3: the new `textureTiles` joins `heavy-c`, where SP8a's new unit files go first (its spec §9).
 * SP8a Task 5a: `paintCore` and `painters` join it; Task 5b: `tilePaint`; Task 7a: `textureClient`;
 * Task 8a: `gallery`, and `climateColors` in `heavy-a`; Task 16: `tintTexture` there; Task 23: `tileIcons` too;
 * Task 20: `meshCross`.
 * SP8b1 Task 8: `generatedBlocks` joins `heavy-b`, where SP8b1's new unit files go.
 * Task 2b: `goldens.sp8b1` too; Task 10a: `contactRounds`; Task 4: `ores`; Task 6: `lavaLakes`;
 * Task 15: `freeze`; Task 16a: `brokenIce`; Task 25a: `v11World`.
 * SP8b1 Task 25b (its spec §8; rulings R42): `heavy-b` read 5:12 and 5:21 on an EPYC 7763 (runs 52990541917 and
 * 52985931263), so `localFlow` moves to `heavy-a` and `v11World` to `rest`. Projected there (each file's 7763 seconds, or
 * its 9V74 ones times 1.29; four workers in the sequencer's order plus each job's own overhead), before and after:
 * heavy-a 4:34 and 4:52, heavy-b 5:17 and 4:52, heavy-c 4:42, liveness 4:36, rest 4:37 and 4:43. The five average 4:45:
 * no placement brings one under 4:30 and leaves the others at 4:40.
 * SP8b1 Task cheap (its spec §7; rulings R49): `cavesMetric` generates its two regions once in place of three times, and
 * the harness reads its imported names once (`refs`, `seams`, `water`, `caveMetrics`): 0.65 of its time on the laptop, and
 * `water`, `refsReveal` and `refsSettle` 0.75 to 0.85. `heavy-b` then has the least summed FILE_COST, so `impactMap` and
 * `select` move there from `rest`. Projected as above, before and after: heavy-a 4:52 and 4:44, heavy-b 4:52 and 4:48,
 * heavy-c 4:42 and 4:35, liveness 4:36, rest 4:43 and 4:40. `surfaceFuzz` alone (264 s there) now sets `heavy-b`.
 * SP8b1 Task caves: `terrainMemo` and `carverPathScan` (under 1 s each on the laptop) join `heavy-b`; then `loadRunWorker`.
 * SP8c1's new unit files join `heavy-b`: the names after `loadRunWorker`. Its two long ones, `soundPlaces` and `soundBank`,
 * join `heavy-c` with a FILE_COST: `heavy-b` read 310 s on an EPYC 9V74 (run 53259447886), `soundPlaces` alone at its end
 * for 38 s, and `heavy-c` 158 s.
 * SP8c1 Task 24d: `heavy-b` read 297 s on an EPYC 7763 (run 53266917444), `surfaceFuzz` alone 250 s, its three long fuzzes
 * 82, 100 and 66 s on one worker. The second, the run-top-gated floor leaves, moves verbatim to `surfaceFuzzFloors`, in
 * `heavy-c` (199 s there).
 */
const named = (...names) => names.map((n) => `${DIR}/${n}.test.ts`);
export const SHARDS = {
  'heavy-a': named('fieldSlice', 'zeroAlloc', 'reviewSlices', 'tile', 'caveContinuity', 'caveTags', 'splineFixtures',
    'meshXray', 'water', 'springs', 'aquifer', 'simEdits', 'fileCost', 'revealSprings', 'revealArrival', 'revealTable',
    'refsReveal', 'meshReveal', 'revealManager', 'densityFast', 'surfaceFuzzCaves', 'cavesBiomes', 'climateColors',
    'tintTexture', 'tileIcons', 'meshCross', 'localFlow'),
  'heavy-b': named('cavesMetric', 'surfaceFuzz', 'treeMutator', 'terrainStage', 'carverPaths',
    'surfaceProbe', 'columnStage', 'modifyMode', 'u2Parts', 'fluidFinite', 'permanence', 'simReader',
    'fluidStep', 'drainMap', 'simWriter', 'simRing', 'generatedBlocks', 'goldens.sp8b1', 'contactRounds', 'ores',
    'lavaLakes', 'freeze', 'brokenIce', 'impactMap', 'select', 'terrainMemo', 'carverPathScan', 'loadRunWorker',
    'soundKeys', 'soundListen', 'soundKit', 'soundLock', 'soundEngine', 'soundBlocks', 'soundMeasure',
    'soundClient', 'soundStock', 'soundEdits', 'soundDirector', 'soundRun', 'soundFeet', 'soundLayers',
    'soundRules', 'soundBeds', 'worldSound', 'soundsPage', 'soundTurns'),
  'heavy-c': named('livenessSp7aWater', 'workerPool', 'livenessCaveBiomes', 'relight', 'riverMouth',
    'goldens.sp7a', 'goldens.sp6b', 'goldens.sp3e', 'livenessBands', 'carve', 'caveTerms', 'refsSettle',
    'cappedOffers', 'simHarness', 'decorateStage', 'regionHarness', 'surfaceScatter', 'textureTiles',
    'paintCore', 'painters', 'tilePaint', 'textureClient', 'gallery', 'soundPlaces', 'soundBank',
    'surfaceFuzzFloors'),
  liveness: named('liveness', 'livenessSp6b', 'livenessSp7a', 'livenessSp7aIsland', 'livenessSp7aLava',
    'densityDefaults', 'floatingIslands', 'fluidSim', 'floatingRules', 'sliceJob', 'terrainHeap', 'simHandler',
    'terrainScatter', 'laptopParts', 'current', 'wake', 'fluidReturn', 'evaporation',
    'goldens.sp7e', 'bucketSlot', 'lavaClock', 'lavaStep'),
  rest: null,
};

cli(import.meta.url, shardTool({ project: 'unit', dir: DIR, suffix: '.test.ts', shards: SHARDS }), 'unitShards.mjs');
