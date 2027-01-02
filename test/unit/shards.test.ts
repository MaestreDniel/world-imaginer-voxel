/**
 * The CI shard tables (SP4b spec §1.1, D1): `shardArgs` selects a named shard's files or excludes every named file for
 * the catch-all, and `coverageProblems` holds every rule a table's `check` enforces, on synthetic file lists (no
 * `vitest list`). The unit table was the spec's ten heavy files, plus the five slowest of `rest` in CI run 41132868697
 * (final review GOV-8), SP6a's slow cave files (Task 8's `caveContinuity`, Task 11's `caveTags`, Task 17's `meshXray`, Task 24's `carverPaths`),
 * SP6b Task 15's `surfaceFuzz`, SP6b Task 31's `cavesMetric` (controller ruling R5), and `rest`; SP6b Task 58 (the user's
 * ruling U14) splits heavy into `heavy-a` and `heavy-b` and adds `liveness` (`liveness.test.ts` split by leaf group into
 * four files, with Stage 2 item 2's densityFast, carve, densityDefaults and floatingIslands). The metrics-quick table
 * names its shards by (file, env) (SP6b spec §13 L1-L4): T1-T5 and S1-S3 by profile (`METRICS_PROFILES`), the caves by
 * group (`METRICS_CAVE_GROUPS`; Task 27's `caves-biomes` after `caves-presets`), `apply.metric.ts` with the default
 * profile; Task 58 folds the default profile's terrain and surface into `terrain-surface-default` and `edit` with
 * `clipboard`, and gives `region.metric.ts` a shard; the user's ruling U15 slices the large profile's terrain and surface
 * by column (`METRICS_SLICE`, Stage 2 item 1: two slice shards each and the merge, `MERGE`, which `metrics-merge` runs)
 * and folds `edit-clipboard` into the preset caves group and `persist` into the biomes group. The metrics-fast table (SP4b spec §9's lever, taken after SP4c's
 * merge run) is `terrain`, `caves-clipboard` and `surface`, plus `rest` (SP7b spec §2 item 2, D26: Task 58's
 * `terrain-caves` split in two, `surface` and `persist` folded into `surface-persist`; SP7b Task 38's lever, rulings R42:
 * `surface` alone, `persist` into `rest` and `clipboard` beside `caves`; SP7c Task 41b, rulings R40: `region` and
 * `dt1Sim` beside them, `caves-clipboard-dt1`, and `edit` beside `terrain`, `terrain-edit`). With `check`, 20 parallel test jobs (SP6b spec
 * §13; SP7c Task 35d's fifth unit shard `heavy-c`, 21 jobs, rulings R27, is folded back by Task 35e, rulings R30). SP7a Task 55's
 * lever (0) (spec §14; rulings R27 item 2) moves `waterfalls.metric.ts` off `render`: its sample in two halves riding the
 * large profile's terrain slices (`terrain-large-waterfalls-slice-k`), summed by the merge. Lever (5) (rulings R28) moves
 * `clipboard.metric.ts` from the metrics-fast `rest` into `persist`. SP7b spec §2 item 1 (D26) moves U2
 * (`params.metric.ts`) out of the metrics-quick `rest` into `region-params`, beside `region.metric.ts`. SP7d Task 11c
 * (rulings R20) splits the caves' default group by region (`METRICS_CAVE_PART`): part 0/2 in `caves`, part 1/2 riding
 * `surface-large-slice-1`, merged by `MERGES`' second merge in the same `metrics-merge` run; SP7d Task 11d (rulings
 * R24) makes the split uneven, the rider's part the two cheapest regions of six (`CAVE_PART_SHARES`). SP7d Task 27e
 * (rulings R45, R47) re-places both metric tables once Task 27d generates each scattered column once, folds metrics-fast
 * into three shards and gives the freed job to a fifth unit shard, `heavy-c` (still 20 jobs); the quick shards run under
 * two job keys, the ones that feed `metrics-merge` apart (`matrix split`, `matrix whole`), and the table checks run once,
 * in `check`. SP7e Task 6 (its spec §16.1) moves twenty of U2's leaves from `caves-presets-params` to
 * `terrain-surface-large-slice-0`: three leaf ranges (`METRICS_U2_PART` k/3). Its Task 67: two integration files
 * of `check` run in `heavy-a` and `heavy-b` on a push whose matrix does not hold their quick shards. SP8b1 (its spec §8)
 * moves E5's session part out of `edit`, in `caves-biomes-edit`, to `editSession`, in `terrain-surface-large-slice-1`, and
 * B5's lake windows out of `caves`' biomes group, in the same job, to `lakeWindows`, in `terrain-surface-default`.
 */
import { spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, test } from 'vitest';
import { SHARDS as FAST_SHARDS } from '../../.github/scripts/fastShards.mjs';
import { MERGES as METRIC_MERGES, SHARDS as METRIC_SHARDS } from '../../.github/scripts/metricShards.mjs';
import {
  coverageProblems, matrixOf, mergeRun, parseSelected, runsSplit, selectedArgs, selectedShards, shardArgs, shardEnv, sliceProblems,
  splitFilesOf, splitVarsOf, vitestArgs, type Merge, type Shards,
} from '../../.github/scripts/shardLib.mjs';
import { SHARDS } from '../../.github/scripts/unitShards.mjs';
import { cavePartSites, caveSites } from '../harness/caveSites';
import { FILE_COST } from '../harness/fileCost';
import { findMetricCalls } from '../harness/metricCalls';

const ROOT = fileURLToPath(new URL('../../', import.meta.url));

const unitFiles = (...names: string[]): string[] => names.map((n) => `test/unit/${n}.test.ts`);
// SP7a Task 55a: terrainScatter, water, springs, aquifer and simEdits (the slowest of rest) join heavy-a; SP7b's new unit
// files join it too (its spec §14), Task 7's fileCost first, Task 9's revealSprings, Task 11's revealArrival, Task 12's
// revealTable, Task 13's refsReveal, Task 14's meshReveal, Task 16's revealManager, Task 26's riverMouth.
// SP7c Task 35c's second round: floatingRules leaves for liveness, densityFast joins from rest. Task 35e (spec §1;
// rulings R30, back to four shards): surfaceFuzz leaves for heavy-b; the new surfaceFuzzCaves (Task 35d) and cavesBiomes
// join, by the slowest CI readings scaled by Task 35e's local cuts. SP7d (its spec §7.1, lever C): terrainScatter and
// riverMouth leave for liveness; SP7d's new impactMap and select joined it, the shard with the least summed FILE_COST,
// and leave for liveness by Task 11's re-read of FILE_COST (the least summed over the other files there). SP8a Task 8a:
// its new climateColors joins, Task 16's tintTexture, Task 23's tileIcons and Task 20's meshCross. SP8b1 Task 25b
// (rulings R42): localFlow joins from heavy-b.
const HEAVY_A = unitFiles('fieldSlice', 'zeroAlloc', 'reviewSlices', 'tile', 'caveContinuity', 'caveTags', 'splineFixtures',
  'meshXray', 'water', 'springs', 'aquifer', 'simEdits', 'fileCost', 'revealSprings', 'revealArrival', 'revealTable',
  'refsReveal', 'meshReveal', 'revealManager', 'densityFast', 'surfaceFuzzCaves', 'cavesBiomes', 'climateColors', 'tintTexture',
  'tileIcons', 'meshCross', 'localFlow');
// SP7c (its spec §12.5; the plan's shard rule): its new unit files joined heavy-b, Task 2's u2Parts first (the CI lane),
// then Task 5's fluidFinite, Task 7's permanence, Task 10's simReader, Task 11's permanentFlow, Task 13's fluidStep,
// Task 16's drainMap, Task 19's fluidSim, Task 22's simWriter, Task 26's simRing (from Task 35c new files join heavy-a).
// SP7f Task 13's localFlow takes permanentFlow's place.
// Task 35e: surfaceFuzz joins from heavy-a; sliceJob and terrainHeap leave for liveness. SP7d Task 27e: workerPool and
// livenessSp7aWater leave for heavy-c. SP8b1's new unit files join: Task 8's generatedBlocks, Task 2b's goldens.sp8b1,
// Task 4's ores, Task 6's lavaLakes, Task 15's freeze, Task 16a's brokenIce. Task 25b (rulings R42), the job at 5:12 and
// 5:21 on an EPYC 7763: localFlow leaves for heavy-a and Task 25a's v11World for rest.
// Task cheap (rulings R49): cavesMetric at 0.65 of its cost leaves this shard the least summed FILE_COST, so impactMap and
// select join from rest. Task caves: its new terrainMemo and carverPathScan join, then loadRunWorker.
// SP8c1's new unit files join: the names after loadRunWorker, but soundPlaces and soundBank (heavy-c).
const HEAVY_B = unitFiles('cavesMetric', 'surfaceFuzz', 'treeMutator', 'terrainStage', 'carverPaths',
  'surfaceProbe', 'columnStage', 'modifyMode', 'u2Parts', 'fluidFinite', 'permanence', 'simReader',
  'fluidStep', 'drainMap', 'simWriter', 'simRing', 'generatedBlocks', 'goldens.sp8b1', 'contactRounds', 'ores',
  'lavaLakes', 'freeze', 'brokenIce', 'impactMap', 'select', 'terrainMemo', 'carverPathScan', 'loadRunWorker',
  'soundKeys', 'soundListen', 'soundKit', 'soundLock', 'soundEngine', 'soundBlocks', 'soundMeasure',
  'soundClient', 'soundStock', 'soundEdits', 'soundDirector', 'soundRun', 'soundFeet', 'soundLayers',
  'soundRules', 'soundBeds', 'worldSound', 'soundsPage', 'soundTurns');
// SP7c Task 4c (spec §1): relight leaves heavy-a for heavy-b by the measured cold runs (liveness had no room).
// SP7a Task 13: livenessSp7a (the aquifer leaves) joins the liveness files; Task 55a moves densityFast and carve to rest.
// SP7b Task 8's lever 8c (spec §2, rulings P4): livenessSp7a split by leaf group, all four files here by the measured times.
// SP7c Task 35c (spec §1, rulings R25): cavesMetric's caves-biomes describe split off into cavesBiomes; relight, fluidSim
// and cavesBiomes join liveness, by the measured per-file means; its second round (by the first round's two cold runs)
// moves livenessSp7aWater to heavy-b and floatingRules here. Task 35e (back to four shards; Task 35d's heavy-c and its
// moves folded back): cavesBiomes leaves for heavy-a and livenessBands for rest (its cave columns now pinned), sliceJob
// and terrainHeap join from heavy-b, simHandler from rest. SP7d (its spec §7.1, lever C): terrainScatter and riverMouth
// join from heavy-a, about 100 s; SP7d Task 11 (rulings R14): impactMap and select join from heavy-a, the least summed
// FILE_COST over the other files once trial D's cold runs re-read its unit entries. SP7d Task 27e: livenessCaveBiomes,
// relight, riverMouth, impactMap and select leave for heavy-c. SP7e Task 3: laptopParts; Task 48: current; Task 8:
// wake; Task 13: fluidReturn; Task 17: evaporation; Task 23: bucketSlot; Task 29: goldens.sp7e;
// Task 34: lavaClock; Task 36: lavaStep.
const LIVENESS = unitFiles('liveness', 'livenessSp6b', 'livenessSp7a', 'livenessSp7aIsland',
  'livenessSp7aLava', 'densityDefaults', 'floatingIslands', 'fluidSim', 'floatingRules', 'sliceJob',
  'terrainHeap', 'simHandler', 'terrainScatter', 'laptopParts', 'current', 'wake', 'fluidReturn',
  'evaporation', 'goldens.sp7e', 'bucketSlot', 'lavaClock', 'lavaStep');
// SP7d Task 27e (rulings R47): the fifth unit shard, in the job metrics-fast frees: two files of heavy-b, five of
// liveness (impactMap and select again in the shard with the least summed FILE_COST over the other files) and seven of
// rest. SP7f Task 7: its new cappedOffers joins, the shard with the least summed FILE_COST; Task 23f's simHarness too.
// SP7f §10 (Task 26a, lever 5): decorateStage, regionHarness and surfaceScatter join from rest, whose job projected
// about 5:12 on an EPYC 7763; impactMap and select leave for rest, by FILE_COST's re-read the least summed without them.
// SP8a Task 3: its new textureTiles joins; Task 5a: paintCore and painters; Task 5b: tilePaint; Task 7a: textureClient;
// Task 8a: gallery. SP8c1: soundPlaces and soundBank, its two long files, as heavy-b read 310 s; Task 24d: surfaceFuzzFloors,
// split off surfaceFuzz, as heavy-b read 297 s.
const HEAVY_C = unitFiles('livenessSp7aWater', 'workerPool', 'livenessCaveBiomes', 'relight', 'riverMouth',
  'goldens.sp7a', 'goldens.sp6b', 'goldens.sp3e', 'livenessBands', 'carve', 'caveTerms', 'refsSettle',
  'cappedOffers', 'simHarness', 'decorateStage', 'regionHarness', 'surfaceScatter', 'textureTiles',
  'paintCore', 'painters', 'tilePaint', 'textureClient', 'gallery', 'soundPlaces', 'soundBank',
  'surfaceFuzzFloors');

describe('shardArgs (SP4b spec §1.1)', () => {
  test('the unit table (SP6b Task 58, ruling U14; SP7d Task 27e, rulings R47): heavy-a, heavy-b, heavy-c and liveness are their files, rest excludes each of them', () => {
    expect(Object.keys(SHARDS)).toEqual(['heavy-a', 'heavy-b', 'heavy-c', 'liveness', 'rest']);
    expect(shardArgs(SHARDS, 'heavy-a')).toEqual(HEAVY_A);
    expect(shardArgs(SHARDS, 'heavy-b')).toEqual(HEAVY_B);
    expect(shardArgs(SHARDS, 'heavy-c')).toEqual(HEAVY_C);
    expect(shardArgs(SHARDS, 'liveness')).toEqual(LIVENESS);
    // The 21 heavy files of SP6b Task 31, SP7a Task 55a's five and SP7b's new files (Task 7's fileCost, Task 9's
    // revealSprings, Task 11's revealArrival, Task 12's revealTable, Task 13's refsReveal, Task 14's meshReveal, Task
    // 16's revealManager, Task 26's riverMouth) and SP7c's (Task 2's u2Parts, Task 5's fluidFinite, Task 7's
    // permanence, Task 10's simReader, Task 11's permanentFlow, Task 13's fluidStep, Task 16's drainMap, Task 19's
    // fluidSim, Task 22's simWriter, Task 26's simRing) are heavy-a's and heavy-b's (SP7c Task 4c moved relight from
    // heavy-a to heavy-b; Task 35c moved relight and fluidSim on to liveness, beside the new cavesBiomes, then
    // livenessSp7aWater to heavy-b, floatingRules to liveness and densityFast from rest to heavy-a; Task 35e, back to
    // four shards, places Task 35d's new surfaceFuzzCaves and cavesBiomes in heavy-a, sliceJob, terrainHeap and
    // simHandler (from rest) in liveness, and livenessBands in rest: 43 heavy files, 14 liveness files). SP7d's lever C
    // (its spec §7.1) moves terrainScatter and riverMouth from heavy-a to liveness (41 heavy files, 16 liveness files),
    // and its new impactMap and select joined heavy-a, the shard with the least summed FILE_COST (43 heavy files); Task
    // 11's re-read of FILE_COST moves both to liveness: 41 heavy files, 18 liveness files. SP7d Task 27e's heavy-c takes
    // two files of heavy-b, five of liveness and seven of rest: 39 files in heavy-a and heavy-b, 14 in heavy-c, 13 in
    // liveness. SP7f Task 7's cappedOffers and Task 23f's simHarness join heavy-c: 16 there;
    // Task 26a's lever 5 brings three of rest and gives impactMap and select back to it: 17.
    // SP7e Task 3's laptopParts, Task 48's current, Task 8's wake, Task 13's fluidReturn, Task 17's evaporation,
    // Task 23's bucketSlot, Task 29's goldens.sp7e, Task 34's lavaClock and Task 36's lavaStep join liveness: 22.
    // SP8a Task 3's textureTiles joins heavy-c: 18. Task 5a's paintCore and painters: 20. Task 5b's tilePaint: 21.
    // Task 7a's textureClient: 22. Task 8a's gallery: 23, and its climateColors joins heavy-a: 40 in heavy-a and heavy-b.
    // Task 16's tintTexture: 41. Task 23's tileIcons: 42. Task 20's meshCross: 43.
    // SP8b1 Task 8's generatedBlocks joins heavy-b: 44. Task 2b's goldens.sp8b1: 45. Task 10a: 46. Task 4: 47. Task 6: 48.
    // Task 15's freeze: 49. Task 16a's brokenIce: 50. Task 25a's v11World: 51; Task 25b moves it to rest: 50. Task cheap
    // brings impactMap and select from rest, by FILE_COST's new entries: 52. Task caves' terrainMemo and carverPathScan: 54.
    // loadRunWorker: 55. SP8c1 adds its new unit files, two of them to heavy-c: 25 there.
    // Its Task 24d's surfaceFuzzFloors: 26.
    // Its Task 24l's soundTurns joins heavy-b: 74 in heavy-a and heavy-b.
    expect([...HEAVY_A, ...HEAVY_B]).toHaveLength(74);
    expect(HEAVY_C).toHaveLength(26);
    expect(LIVENESS).toHaveLength(22);
    const named = [...HEAVY_A, ...HEAVY_B, ...HEAVY_C, ...LIVENESS];
    expect(new Set(named).size).toBe(122);
    const rest = shardArgs(SHARDS, 'rest');
    expect(rest).toHaveLength(2 * 122);
    expect(rest).toEqual(named.flatMap((f) => ['--exclude', f]));
    for (const f of named) expect(existsSync(`${ROOT}${f}`), `${f} does not exist`).toBe(true);
  });

  test('an unknown shard names the table\'s shards', () => {
    expect(() => shardArgs(SHARDS, 'nope')).toThrow('unknown shard nope; shards: heavy-a, heavy-b, heavy-c, liveness, rest');
  });

  test('the metrics-quick table by (file, env) (SP6b spec §13 L1-L4; SP7d Task 27e, rulings R47): terrain (T1-T5, S1-S3) by profile and column slice, waterfalls by slice, the caves by group and part, U2 by leaf range; the other files whole, in the shards with room', () => {
    const m = (n: string): string => `test/metrics/${n}.metric.ts`;
    const [T, S, C, W, F2] = [m('terrain'), m('surface'), m('caves'), m('waterfalls'), m('fluidSimF2')];
    const [APPLY, STREAM, LIGHT, PARAMS, SESSION, LAKES, SOUND, LISTEN] = [m('apply'), m('stream'), m('light'), m('params'), m('editSession'), m('lakeWindows'), m('sound'), m('listen')];
    expect(Object.keys(METRIC_SHARDS)).toEqual([
      'terrain-surface-default', 'terrain-surface-large-slice-0', 'terrain-surface-large-slice-1', 'waterfalls-light-slice-0',
      'waterfalls-caves-slice-1', 'caves', 'caves-presets-params', 'caves-biomes-edit', 'persist-render', 'region-params', 'rest',
    ]);
    const large = (slice: string): Record<string, string> => ({ METRICS_PROFILES: 'large_biomes', METRICS_SLICE: slice });
    expect(METRIC_SHARDS).toEqual({
      // SP8b1 (its spec §8): B5's lake windows, out of `caves-biomes-edit`, on the worker that persist leaves free.
      'terrain-surface-default': { files: [T, S, m('persist'), F2, LAKES], env: { METRICS_PROFILES: 'default' } },
      // SP7d Task 27d: terrain.metric.ts reads S1-S3, B4 and B2 on T1-T5's columns, so a large slice is one file; R7's
      // two files ride the two slices whole (they read no split variable), and U2's part 2/3 the first (SP7e Task 6).
      'terrain-surface-large-slice-0': { files: [T, STREAM, PARAMS], env: { ...large('0/2'), METRICS_U2_PART: '2/3' }, whole: [STREAM, PARAMS] },
      // SP8b1 (its spec §8): E5's session part, out of `caves-biomes-edit`, on this job's third worker.
      'terrain-surface-large-slice-1': { files: [T, APPLY, SESSION], env: large('1/2'), whole: [APPLY, SESSION] },
      // SP7a Task 55's lever (0): A5.waterfalls' sample in two halves, summed by the merge.
      'waterfalls-light-slice-0': { files: [W, LIGHT, SOUND, LISTEN], env: large('0/2'), whole: [LIGHT, SOUND, LISTEN] },
      // SP7d Task 11c (rulings R20): the caves' default group's part 1/2 rides a slice.
      'waterfalls-caves-slice-1': { files: [W, C], env: { ...large('1/2'), METRICS_CAVE_GROUPS: 'default', METRICS_CAVE_PART: '1/2' } },
      caves: { files: [C], env: { METRICS_CAVE_GROUPS: 'default', METRICS_CAVE_PART: '0/2' } },
      // SP7c spec §1 (lever 1), SP7e Task 6: U2's leaf range 1/3 (`METRICS_U2_PART`); 0/3, with U4, in `region-params`.
      // SP7e Task 44: its sim cases (lavaSim), over the budget in `persist-render`; DT1's lava case beside them (R52).
      'caves-presets-params': { files: [C, PARAMS, m('lavaSim'), m('dt1Lava')], env: { METRICS_CAVE_GROUPS: 'presets', METRICS_U2_PART: '1/3' } },
      // SP8b1 Task 19a: O1 and A6 (features) on the job's third worker.
      'caves-biomes-edit': { files: [C, m('edit'), m('features')], env: { METRICS_CAVE_GROUPS: 'biomes' } },
      // SP7f §10 (lever 2): E6 and E7 in a file of their own, so no worker is held by the whole of E1-E7. SP8b1 Task ci
      // (its spec §8): persist to `terrain-surface-default`, clipboard from there to `rest`, dt1Sim from `rest` here.
      'persist-render': [m('persistCopies'), m('render'), m('g1'), m('dt1Sim')],
      // SP8b1 Task ci: DT1's settle parts and `blocks`, and DT2, in files of their own.
      'region-params': { files: [m('region'), m('regionSettle'), m('dt2'), PARAMS], env: { METRICS_U2_PART: '0/3' } },
      rest: null,
    });
    // The merges (the `metrics-merge` job): the two sliced files with the slices' profile, reading the two slices; the
    // caves' default group reading its two parts (SP7d Task 11c).
    expect(METRIC_MERGES).toEqual([
      { files: [T, W], env: large('merge/2') },
      { files: [C], env: { METRICS_CAVE_GROUPS: 'default', METRICS_CAVE_PART: 'merge/2' } },
    ]);
    expect(sliceProblems(METRIC_SHARDS, METRIC_MERGES)).toEqual([]);
    // One vitest run: every merge's files, their envs together; a selection runs only its merges' files and envs.
    expect(mergeRun(METRIC_MERGES, 'all')).toEqual({
      files: [T, W, C], env: { ...large('merge/2'), METRICS_CAVE_GROUPS: 'default', METRICS_CAVE_PART: 'merge/2' },
    });
    expect(mergeRun(METRIC_MERGES, [C, 'test/metrics/fluidSim.metric.ts'])).toEqual({ files: [C], env: { METRICS_CAVE_GROUPS: 'default', METRICS_CAVE_PART: 'merge/2' } });
    expect(mergeRun(METRIC_MERGES, [W])).toEqual({ files: [W], env: large('merge/2') });
    expect(mergeRun(METRIC_MERGES, ['test/metrics/fluidSim.metric.ts'])).toEqual({ files: [], env: {} });
    for (const f of [S, F2, APPLY, STREAM, LIGHT, PARAMS, SESSION, LAKES, SOUND, LISTEN]) expect(mergeRun(METRIC_MERGES, [f]), f).toEqual({ files: [], env: {} });
    // An env shard selects its files and sets its env; a plain shard sets none.
    expect(shardArgs(METRIC_SHARDS, 'terrain-surface-default')).toEqual([T, S, m('persist'), F2, LAKES]);
    expect(shardEnv(METRIC_SHARDS, 'terrain-surface-default')).toEqual({ METRICS_PROFILES: 'default' });
    expect(shardArgs(METRIC_SHARDS, 'waterfalls-caves-slice-1')).toEqual([W, C]);
    expect(shardEnv(METRIC_SHARDS, 'persist-render')).toEqual({});
    expect(shardEnv(METRIC_SHARDS, 'rest')).toEqual({});
    // A slice shard's split files are its sliced file alone; a whole file writes no record.
    expect(splitFilesOf(METRIC_SHARDS['terrain-surface-large-slice-0']!)).toEqual([T]);
    expect(splitFilesOf(METRIC_SHARDS['terrain-surface-large-slice-1']!)).toEqual([T]);
    expect(splitFilesOf(METRIC_SHARDS['waterfalls-light-slice-0']!)).toEqual([W]);
    expect(splitFilesOf(METRIC_SHARDS['waterfalls-caves-slice-1']!)).toEqual([W, C]);
    // 11 shards: with the unit table's 5, metrics-fast's 3 and `check`, the 20 parallel test jobs (SP6b spec §13; the
    // Free plan's 20 concurrent jobs: SP7c Task 35d's 21st job waited for a slot, rulings R30; SP7d rulings R47 moves one
    // of the 20 from metrics-fast to the unit project); `metrics-merge` runs after the shards it reads and is not counted.
    expect(Object.keys(METRIC_SHARDS)).toHaveLength(11);
    expect(Object.keys(FAST_SHARDS)).toHaveLength(3);
    expect(Object.keys(SHARDS)).toHaveLength(5);
    expect(Object.keys(METRIC_SHARDS).length + Object.keys(SHARDS).length + Object.keys(FAST_SHARDS).length + 1).toBe(20);
    // The catch-all excludes each named file once, params.metric.ts among them (noise.metric.ts stays in `rest`).
    const rest = shardArgs(METRIC_SHARDS, 'rest');
    for (const f of [T, C, W, PARAMS, F2]) expect(rest.filter((a) => a === f), f).toHaveLength(1);
    expect(rest).not.toContain('test/metrics/noise.metric.ts');
    expect(rest).not.toContain('test/metrics/fluidSim.metric.ts');
    expect(rest).toHaveLength(2 * 25);
  });

  test('the caves\' default-group part beside another file is the split\'s smallest (SP7d Task 11d, rulings R24): `caves` alone holds the four costliest regions, the rider the two cheapest', () => {
    const C = 'test/metrics/caves.metric.ts';
    const parts = cavePartSites(caveSites('quick', 'default'));
    const holders = Object.keys(METRIC_SHARDS).flatMap((name) => {
      const raw = shardEnv(METRIC_SHARDS, name).METRICS_CAVE_PART;
      const m = raw === undefined ? null : /^(\d+)\/(\d+)$/.exec(raw);
      return m === null ? [] : [{ name, k: Number(m[1]), n: Number(m[2]), files: shardArgs(METRIC_SHARDS, name) }];
    });
    expect(holders.map((h) => [h.name, h.k, h.n, h.files])).toEqual([
      ['waterfalls-caves-slice-1', 1, 2, ['test/metrics/waterfalls.metric.ts', C]], ['caves', 0, 2, [C]],
    ]);
    expect(parts.map((p) => p.length)).toEqual([4, 2]);
    for (const h of holders) {
      const size = parts[h.k]!.length;
      expect(size, h.name).toBe(h.files.length > 1 ? Math.min(...parts.map((p) => p.length)) : Math.max(...parts.map((p) => p.length)));
    }
  });

  test('B5\'s lake windows run whole in terrain-surface-default (SP8b1 §8; in caves.metric.ts\'s biomes group from SP7a\'s rulings P53): their test sits in lakeWindows.metric.ts alone, in no group\'s block', () => {
    const title = 'B5 lakeAirAdjacent on T and B5.lakeSpill after settle over the lake windows';
    const LAKES = 'test/metrics/lakeWindows.metric.ts';
    const holders = readdirSync(`${ROOT}test/metrics`).filter((f) => f.endsWith('.metric.ts') && readFileSync(`${ROOT}test/metrics/${f}`, 'utf8').includes(title));
    expect(holders).toEqual(['lakeWindows.metric.ts']);
    const text = readFileSync(`${ROOT}${LAKES}`, 'utf8');
    expect(text.split(title)).toHaveLength(2);
    // At the top level and unconditional: no run of the file skips it.
    expect(text).toMatch(/^test\('B5 lakeAirAdjacent /m);
    for (const shards of [METRIC_SHARDS, FAST_SHARDS]) {
      expect(Object.keys(shards).filter((n) => shards[n] !== null && shardArgs(shards, n).includes(LAKES))).toHaveLength(1);
      expect(shardArgs(shards, 'rest').filter((a) => a === LAKES)).toHaveLength(1);
    }
    expect(shardArgs(METRIC_SHARDS, 'terrain-surface-default')).toContain(LAKES);
  });

  test('node .github/scripts/metricShards.mjs check passes (vitest list: every metrics-quick file in its shards exactly as the table says)', () => {
    const r = spawnSync(process.execPath, ['.github/scripts/metricShards.mjs', 'check'], { cwd: ROOT, encoding: 'utf8' });
    expect(r.status, `${r.stdout}${r.stderr}`).toBe(0);
    // SP7d Task 27e's table, with SP8b1 Task ci's moves.
    expect(r.stdout).toMatch(/^terrain-surface-default: test\/metrics\/fluidSimF2\.metric\.ts test\/metrics\/lakeWindows\.metric\.ts test\/metrics\/persist\.metric\.ts test\/metrics\/surface\.metric\.ts test\/metrics\/terrain\.metric\.ts$/m);
    expect(r.stdout).toMatch(/^terrain-surface-large-slice-0: test\/metrics\/params\.metric\.ts test\/metrics\/stream\.metric\.ts test\/metrics\/terrain\.metric\.ts$/m);
    expect(r.stdout).toMatch(/^terrain-surface-large-slice-1: test\/metrics\/apply\.metric\.ts test\/metrics\/editSession\.metric\.ts test\/metrics\/terrain\.metric\.ts$/m);
    expect(r.stdout).toMatch(/^waterfalls-light-slice-0: test\/metrics\/light\.metric\.ts test\/metrics\/listen\.metric\.ts test\/metrics\/sound\.metric\.ts test\/metrics\/waterfalls\.metric\.ts$/m);
    expect(r.stdout).toMatch(/^waterfalls-caves-slice-1: test\/metrics\/caves\.metric\.ts test\/metrics\/waterfalls\.metric\.ts$/m);
    expect(r.stdout).toMatch(/^caves: test\/metrics\/caves\.metric\.ts$/m);
    expect(r.stdout).toMatch(/^caves-presets-params: test\/metrics\/caves\.metric\.ts test\/metrics\/dt1Lava\.metric\.ts test\/metrics\/lavaSim\.metric\.ts test\/metrics\/params\.metric\.ts$/m);
    expect(r.stdout).toMatch(/^caves-biomes-edit: test\/metrics\/caves\.metric\.ts test\/metrics\/edit\.metric\.ts test\/metrics\/features\.metric\.ts$/m);
    expect(r.stdout).toMatch(/^persist-render: test\/metrics\/dt1Sim\.metric\.ts test\/metrics\/g1\.metric\.ts test\/metrics\/persistCopies\.metric\.ts test\/metrics\/render\.metric\.ts$/m);
    expect(r.stdout).toMatch(/^region-params: test\/metrics\/dt2\.metric\.ts test\/metrics\/params\.metric\.ts test\/metrics\/region\.metric\.ts test\/metrics\/regionSettle\.metric\.ts$/m);
    expect(r.stdout).not.toMatch(/^rest: .*params\.metric\.ts/m);
    expect(r.stdout).toMatch(/shards cover the \d+ metrics-quick files exactly once/);
    expect(r.stdout).toMatch(/^merge: test\/metrics\/terrain\.metric\.ts test\/metrics\/waterfalls\.metric\.ts \(METRICS_PROFILES=large_biomes METRICS_SLICE=merge\/2\), its slices sound$/m);
    expect(r.stdout).toMatch(/^merge: test\/metrics\/caves\.metric\.ts \(METRICS_CAVE_GROUPS=default METRICS_CAVE_PART=merge\/2\), its parts sound$/m);
  }, 120_000);

  test('the metrics-fast table (SP7d Task 27e, rulings R47; SP7c Task 41b, rulings R40): terrain-surface (terrain, surface), caves-clipboard-dt1 (caves, lakeWindows, clipboard, region, regionSettle, dt2, dt1Sim), rest excludes the nine and runs persist, edit and editSession', () => {
    expect(FAST_SHARDS).toEqual({
      'terrain-surface': ['test/metrics/terrain.metric.ts', 'test/metrics/surface.metric.ts'],
      'caves-clipboard-dt1': ['test/metrics/caves.metric.ts', 'test/metrics/lakeWindows.metric.ts', 'test/metrics/clipboard.metric.ts',
        'test/metrics/region.metric.ts', 'test/metrics/regionSettle.metric.ts', 'test/metrics/dt2.metric.ts', 'test/metrics/dt1Sim.metric.ts'],
      rest: null,
    });
    expect(shardArgs(FAST_SHARDS, 'rest')).toEqual([
      '--exclude', 'test/metrics/terrain.metric.ts', '--exclude', 'test/metrics/surface.metric.ts', '--exclude', 'test/metrics/caves.metric.ts',
      '--exclude', 'test/metrics/lakeWindows.metric.ts', '--exclude', 'test/metrics/clipboard.metric.ts', '--exclude', 'test/metrics/region.metric.ts',
      '--exclude', 'test/metrics/regionSettle.metric.ts', '--exclude', 'test/metrics/dt2.metric.ts', '--exclude', 'test/metrics/dt1Sim.metric.ts',
    ]);
    // persistCopies.metric.ts and persist.metric.ts (one region thread each; one file until SP7f §10) run in `rest`, first
    // by their cost, beside rest's single-threaded files.
    for (const f of ['persist', 'persistCopies']) expect(shardArgs(FAST_SHARDS, 'rest'), f).not.toContain(`test/metrics/${f}.metric.ts`);
    expect(existsSync(`${ROOT}test/metrics/caves.metric.ts`)).toBe(true);
    expect(existsSync(`${ROOT}test/metrics/persist.metric.ts`)).toBe(true);
    expect(existsSync(`${ROOT}test/metrics/persistCopies.metric.ts`)).toBe(true);
    expect(existsSync(`${ROOT}test/metrics/clipboard.metric.ts`)).toBe(true);
  });

  test('the metrics-fast table against the .metric.ts files on disk: one catch-all, each named file on disk and in one shard, rest gets the others (a listing simulated from the table, not vitest list)', () => {
    const onDisk = readdirSync(`${ROOT}test/metrics`).filter((f) => f.endsWith('.metric.ts')).map((f) => `test/metrics/${f}`).sort();
    const named = Object.values(FAST_SHARDS).filter((f) => f !== null).flat();
    const listed = Object.fromEntries(Object.entries(FAST_SHARDS).map(([name, files]) =>
      [name, files ?? onDisk.filter((f) => !named.includes(f))]));
    expect(coverageProblems({ project: 'metrics-fast', shards: FAST_SHARDS, all: onDisk, onDisk, listed })).toEqual([]);
    expect(listed.rest!.length).toBe(onDisk.length - 9);
    expect(listed.rest).toContain('test/metrics/persist.metric.ts');
    expect(listed.rest).toContain('test/metrics/persistCopies.metric.ts');
    expect(listed.rest).toContain('test/metrics/edit.metric.ts');
    expect(listed.rest).toContain('test/metrics/editSession.metric.ts');
  });
});

describe('SP7d Task 27e (rulings R47): every (file, part) that ran before still runs exactly once per tier', () => {
  const m = (n: string): string => `test/metrics/${n}.metric.ts`;
  const large = (slice: string): Record<string, string> => ({ METRICS_PROFILES: 'large_biomes', METRICS_SLICE: slice });
  const def = (part: string): Record<string, string> => ({ METRICS_CAVE_GROUPS: 'default', METRICS_CAVE_PART: part });
  /** The metrics-quick table and merges before Task 27e, verbatim (e9e2ba9f). */
  const BEFORE: Shards = {
    'terrain-surface-default': { files: [m('terrain'), m('apply'), m('surface')], env: { METRICS_PROFILES: 'default' } },
    'terrain-large-waterfalls-slice-0': { files: [m('terrain'), m('waterfalls')], env: large('0/2') },
    'terrain-large-waterfalls-slice-1': { files: [m('terrain'), m('waterfalls')], env: large('1/2') },
    'surface-large-slice-0': { files: [m('surface'), m('fluidSimF2')], env: large('0/2'), whole: [m('fluidSimF2')] },
    'surface-large-slice-1': { files: [m('surface'), m('caves')], env: { ...large('1/2'), ...def('1/2') } },
    render: { files: [m('render'), m('light'), m('g1'), m('stream'), m('params')], env: { METRICS_U2_PART: '1/2' } },
    caves: { files: [m('caves')], env: def('0/2') },
    'caves-presets-edit-clipboard': { files: [m('caves'), m('edit'), m('clipboard')], env: { METRICS_CAVE_GROUPS: 'presets' } },
    'caves-biomes-persist': { files: [m('caves'), m('persist')], env: { METRICS_CAVE_GROUPS: 'biomes' } },
    'region-params': { files: [m('region'), m('params')], env: { METRICS_U2_PART: '0/2' } },
    rest: null,
  };
  const BEFORE_MERGES: readonly Merge[] = [
    { files: [m('terrain'), m('surface'), m('waterfalls')], env: large('merge/2') }, { files: [m('caves')], env: def('merge/2') },
  ];
  /** The shards' variables each metric file reads; a file not named reads none, so any shard runs it whole. */
  const READS: Readonly<Record<string, readonly string[]>> = {
    [m('terrain')]: ['METRICS_PROFILES', 'METRICS_SLICE'],
    [m('surface')]: ['METRICS_PROFILES'],
    [m('waterfalls')]: ['METRICS_SLICE'],
    [m('caves')]: ['METRICS_CAVE_GROUPS', 'METRICS_CAVE_PART'],
    [m('params')]: ['METRICS_U2_PART'],
  };
  const onDisk = readdirSync(`${ROOT}test/metrics`).filter((f) => f.endsWith('.metric.ts')).map((f) => `test/metrics/${f}`).sort();

  /** What one run of `file` under `env` reads, as `file|VAR=value…` over the variables it reads; null when it runs no test. */
  const partOf = (file: string, env: Readonly<Record<string, string>>): string | null => {
    // surface.metric.ts holds the default profile's islandBranchOnGround alone (Task 27d): skipped in another profile's run.
    if (file === m('surface') && env.METRICS_PROFILES !== 'default') return null;
    return [file, ...(READS[file] ?? []).filter((v) => env[v] !== undefined).map((v) => `${v}=${env[v]}`)].join('|');
  };
  const partsOf = (shards: Shards, merges: readonly Merge[]): string[] => {
    const filesOf = (name: string): string[] => {
      const args = shardArgs(shards, name);
      return args[0] === '--exclude' ? onDisk.filter((f) => !args.includes(f)) : args;
    };
    const runs = [...Object.keys(shards).map((n) => ({ files: filesOf(n), env: shardEnv(shards, n) })), ...merges];
    return runs.flatMap((r) => r.files.map((f) => partOf(f, r.env))).filter((p) => p !== null).sort();
  };

  test('the variables each metric file reads are the ones the parts are counted by: a whole rider ignores its shard\'s profile, slice, group and part', () => {
    const vars = [...new Set([...Object.keys(METRIC_SHARDS).flatMap((n) => Object.keys(shardEnv(METRIC_SHARDS, n))), ...METRIC_MERGES.flatMap((g) => Object.keys(g.env))])].sort();
    expect(vars).toEqual(['METRICS_CAVE_GROUPS', 'METRICS_CAVE_PART', 'METRICS_PROFILES', 'METRICS_SLICE', 'METRICS_U2_PART']);
    for (const f of onDisk) {
      const text = readFileSync(`${ROOT}${f}`, 'utf8');
      expect(vars.filter((v) => text.includes(`process.env.${v}`)), f).toEqual([...(READS[f] ?? [])].sort());
    }
  });

  test('metrics-quick: the same parts as before, each once, the merges\' among them', () => {
    const after = partsOf(METRIC_SHARDS, METRIC_MERGES);
    expect(new Set(after).size, 'a part runs twice').toBe(after.length);
    // SP7e Task 6: U2 in three parts, the same leaves (u2Parts.test.ts).
    const u2 = (part: string): string => `${m('params')}|METRICS_U2_PART=${part}`;
    const before = partsOf(BEFORE, BEFORE_MERGES);
    expect(before.filter((p) => p.startsWith(m('params')))).toEqual([u2('0/2'), u2('1/2')]);
    const expected = [...before.filter((p) => !p.startsWith(m('params'))), u2('0/3'), u2('1/3'), u2('2/3')].sort();
    expect(after).toEqual(expected);
    for (const part of [
      `${m('terrain')}|METRICS_PROFILES=default`, `${m('terrain')}|METRICS_PROFILES=large_biomes|METRICS_SLICE=0/2`,
      `${m('terrain')}|METRICS_PROFILES=large_biomes|METRICS_SLICE=1/2`, `${m('surface')}|METRICS_PROFILES=default`,
      `${m('waterfalls')}|METRICS_SLICE=0/2`, `${m('waterfalls')}|METRICS_SLICE=1/2`, u2('0/3'), u2('1/3'), u2('2/3'),
      `${m('caves')}|METRICS_CAVE_GROUPS=presets`, `${m('caves')}|METRICS_CAVE_GROUPS=biomes`,
      `${m('caves')}|METRICS_CAVE_GROUPS=default|METRICS_CAVE_PART=0/2`, `${m('caves')}|METRICS_CAVE_GROUPS=default|METRICS_CAVE_PART=1/2`,
    ]) expect(after, part).toContain(part);
    // Every metric file runs; one that reads no shard variable, once.
    for (const f of onDisk.filter((x) => READS[x] === undefined)) expect(after.filter((p) => p.split('|')[0] === f), f).toEqual([f]);
    expect(new Set(after.map((p) => p.split('|')[0]))).toEqual(new Set(onDisk));
  });

  test('persist.metric.ts\'s split (SP7f §10): E1-E7 measure the parts they did, E1-E4 and E5\'s flush part in persist.metric.ts, E6 and E7 in persistCopies.metric.ts', () => {
    const calls = findMetricCalls(ROOT).filter((c) => [m('persist'), m('persistCopies')].includes(c.file));
    expect(calls.map((c) => [c.file, c.id, c.parts])).toEqual([
      [m('persist'), 'E1', ['roundTripFailures', 'canonicalFailures', 'rejectFailures']],
      [m('persist'), 'E2', ['roundTripMismatches', 'regionHashMismatches']],
      [m('persist'), 'E3', ['reloadHashMismatches', 'reloadStateMismatches']],
      [m('persist'), 'E4', ['abortedFlushInconsistent', 'crashedFlushInconsistent', 'lostAfterRetry']],
      [m('persist'), 'E5', ['flushStale', 'flushLightMismatches']],
      [m('persistCopies'), 'E6', ['olderGeneratorWrong', 'backupMissing', 'backupSpurious']],
      [m('persistCopies'), 'E7', ['crossWorldLeaks', 'deleteLeftovers', 'perWorldStateWrong', 'remapMismatches']],
    ]);
  });

  test('edit.metric.ts\'s split (SP8b1 §8): L3 and E5\'s session part measure the parts they did, each in its own file, and the record keeps its name', () => {
    const calls = findMetricCalls(ROOT).filter((c) => [m('edit'), m('editSession')].includes(c.file));
    expect(calls.map((c) => [c.file, c.id, c.parts, c.outName])).toEqual([
      [m('edit'), 'L3', ['mismatches'], 'L3'],
      [m('editSession'), 'E5', ['sessionStale', 'sessionLightMismatches'], 'E5.session'],
    ]);
  });

  test('metrics-fast and unit: every file on disk in exactly one shard, with no env', () => {
    const unit = readdirSync(`${ROOT}test/unit`).filter((f) => f.endsWith('.test.ts')).map((f) => `test/unit/${f}`).sort();
    for (const [shards, files] of [[FAST_SHARDS, onDisk], [SHARDS, unit]] as const) {
      const run = Object.keys(shards).flatMap((n) => {
        expect(shardEnv(shards, n), n).toEqual({});
        const args = shardArgs(shards, n);
        return args[0] === '--exclude' ? files.filter((f) => !args.includes(f)) : args;
      });
      expect(run.sort()).toEqual(files);
    }
  });
});


describe('coverageProblems (SP4b spec §1.1: every rule of check)', () => {
  const a = 'd/a.test.ts';
  const b = 'd/b.test.ts';
  const c = 'd/c.test.ts';
  const clean = {
    project: 'p',
    shards: { one: [a], rest: null },
    all: [a, b, c],
    onDisk: [a, b, c],
    listed: { one: [a], rest: [b, c] },
  };

  test('a clean table has no problems', () => {
    expect(coverageProblems(clean)).toEqual([]);
    // The listing's order does not matter.
    expect(coverageProblems({ ...clean, all: [c, a, b], listed: { one: [a], rest: [c, b] } })).toEqual([]);
  });

  test('two catch-alls', () => {
    const p = coverageProblems({ ...clean, shards: { one: null, rest: null }, listed: { one: [a], rest: [b, c] } });
    expect(p).toContain('there must be exactly one catch-all shard');
  });

  test('a named file outside the project', () => {
    const p = coverageProblems({ ...clean, shards: { one: [a, 'd/x.test.ts'], rest: null } });
    expect(p).toContain('named file d/x.test.ts is not in p');
  });

  test('a file in two shards', () => {
    expect(coverageProblems({ ...clean, listed: { one: [a], rest: [a, b, c] } })).toEqual(['d/a.test.ts is in shards one and rest']);
  });

  test('a dropped file', () => {
    expect(coverageProblems({ ...clean, listed: { one: [a], rest: [b] } })).toEqual(['no shard runs d/c.test.ts']);
  });

  test('a file outside the project', () => {
    expect(coverageProblems({ ...clean, listed: { one: [a], rest: [b, c, 'e/z.test.ts'] } }))
      .toEqual(['shards list files outside p: e/z.test.ts']);
  });

  test('an on-disk file the project does not list', () => {
    expect(coverageProblems({ ...clean, onDisk: [a, b, c, 'd/new.test.ts'] })).toEqual(['p does not list d/new.test.ts']);
  });

  test('a file in several shards whose envs partition it (a variable both set, with distinct values) is accepted (SP6b spec §13)', () => {
    const t = 'test/metrics/terrain.metric.ts';
    const ap = 'test/metrics/apply.metric.ts';
    const shards = {
      'terrain-default': { files: [t, ap], env: { METRICS_PROFILES: 'default' } },
      'terrain-large': { files: [t], env: { METRICS_PROFILES: 'large_biomes' } },
      rest: null,
    };
    const all = [t, ap, c];
    const listed = { 'terrain-default': [ap, t], 'terrain-large': [t], rest: [c] };
    expect(coverageProblems({ project: 'p', shards, all, onDisk: all, listed })).toEqual([]);
    // Two shards with one env value, or one with an env beside one without, run the file twice: refused.
    const same = { ...shards, 'terrain-large': { files: [t], env: { METRICS_PROFILES: 'default' } } };
    expect(coverageProblems({ project: 'p', shards: same, all, onDisk: all, listed }))
      .toEqual([`${t} is in shards terrain-default and terrain-large`]);
    const bare = { ...shards, 'terrain-large': [t] };
    expect(coverageProblems({ project: 'p', shards: bare, all, onDisk: all, listed }))
      .toEqual([`${t} is in shards terrain-default and terrain-large`]);
    // Envs over different variables do not partition the file either.
    const other = { ...shards, 'terrain-large': { files: [t], env: { METRICS_CAVE_GROUPS: 'presets' } } };
    expect(coverageProblems({ project: 'p', shards: other, all, onDisk: all, listed }))
      .toEqual([`${t} is in shards terrain-default and terrain-large`]);
    // Column slices (ruling U15): a variable more on one side still partitions when a shared one differs, and two slices
    // of one profile differ in METRICS_SLICE; two slices with one value do not.
    const sliced = {
      'terrain-default': shards['terrain-default'],
      'terrain-large-slice-0': { files: [t], env: { METRICS_PROFILES: 'large_biomes', METRICS_SLICE: '0/2' } },
      'terrain-large-slice-1': { files: [t], env: { METRICS_PROFILES: 'large_biomes', METRICS_SLICE: '1/2' } },
      rest: null,
    };
    const slicedListed = { 'terrain-default': [ap, t], 'terrain-large-slice-0': [t], 'terrain-large-slice-1': [t], rest: [c] };
    expect(coverageProblems({ project: 'p', shards: sliced, all, onDisk: all, listed: slicedListed })).toEqual([]);
    const twice = { ...sliced, 'terrain-large-slice-1': sliced['terrain-large-slice-0'] };
    expect(coverageProblems({ project: 'p', shards: twice, all, onDisk: all, listed: slicedListed }))
      .toEqual([`${t} is in shards terrain-large-slice-0 and terrain-large-slice-1`]);
    // An env shard still lists exactly its named files.
    expect(coverageProblems({ project: 'p', shards, all, onDisk: all, listed: { ...listed, 'terrain-large': [t, ap] } }))
      .toEqual([`shard terrain-large lists ${ap}, ${t}, not its named files ${t}`]);
  });

  test('a named shard listing other files than its own, and an empty shard', () => {
    expect(coverageProblems({ ...clean, listed: { one: [a, b], rest: [c] } }))
      .toEqual(['shard one lists d/a.test.ts, d/b.test.ts, not its named files d/a.test.ts']);
    expect(coverageProblems({ ...clean, shards: { one: [a, b, c], rest: null }, listed: { one: [a, b, c], rest: [] } }))
      .toEqual(['shard rest has no files']);
  });
});

describe('sliceProblems (SP6b spec §13 Stage 2 item 1; ruling U15: every rule of check on the column slices and their merge)', () => {
  const t = 'test/metrics/terrain.metric.ts';
  const u = 'test/metrics/surface.metric.ts';
  const env = (slice: string): Record<string, string> => ({ METRICS_PROFILES: 'large_biomes', METRICS_SLICE: slice });
  const shards = {
    'terrain-default': { files: [t, u], env: { METRICS_PROFILES: 'default' } },
    'terrain-large-slice-0': { files: [t], env: env('0/2') },
    'terrain-large-slice-1': { files: [t], env: env('1/2') },
    'surface-large-slice-0': { files: [u], env: env('0/2') },
    'surface-large-slice-1': { files: [u], env: env('1/2') },
    rest: null,
  };
  const merge = { files: [t, u], env: env('merge/2') };

  test('a sound table: slices 0 and 1 of each merged file, the merge\'s env the slices\' with merge/2; no slices and no merge', () => {
    expect(sliceProblems(shards, [merge])).toEqual([]);
    expect(sliceProblems({ one: ['d/a.test.ts'], rest: null }, [])).toEqual([]);
  });

  test('a missing or doubled slice, a slice the merge does not read, a slice of another count', () => {
    const { 'surface-large-slice-1': _gone, ...missing } = shards;
    void _gone;
    expect(sliceProblems(missing, [merge])).toEqual([`the merge's ${u} has slices [0], not 0 … 1`]);
    expect(sliceProblems({ ...shards, 'surface-large-slice-1': { files: [u], env: env('0/2') } }, [merge]))
      .toEqual([`the merge's ${u} has slices [0, 0], not 0 … 1`]);
    expect(sliceProblems(shards, [{ ...merge, files: [t] }]))
      .toEqual([`slice shard surface-large-slice-0's ${u} is not the merge's`, `slice shard surface-large-slice-1's ${u} is not the merge's`]);
    expect(sliceProblems({ ...shards, 'terrain-large-slice-1': { files: [t], env: env('1/3') } }, [merge]))
      .toEqual(['slice shard terrain-large-slice-1 is one of 3, the merge reads 2']);
  });

  test('envs: a slice\'s other variables are the merge\'s; the merge sets merge/n; a slice sets k/n', () => {
    expect(sliceProblems({ ...shards, 'terrain-large-slice-1': { files: [t], env: { METRICS_PROFILES: 'default', METRICS_SLICE: '1/2' } } }, [merge]))
      .toEqual(['slice shard terrain-large-slice-1\'s env differs from the merge\'s beyond METRICS_SLICE']);
    expect(sliceProblems(shards, [{ ...merge, env: env('2') }])).toEqual(['the merge\'s METRICS_SLICE \'2\' is not merge/n']);
    expect(sliceProblems({ ...shards, 'terrain-large-slice-1': { files: [t], env: env('2/2') } }, [merge]))
      .toEqual(['shard terrain-large-slice-1: METRICS_SLICE \'2/2\' is not a slice k/n', `the merge's ${t} has slices [0], not 0 … 1`]);
  });

  test('names: a slice shard holds -slice- (ci.yml hands its record to the merge job), no other shard does; slices need a merge', () => {
    const { 'terrain-large-slice-0': s0, ...others } = shards;
    expect(sliceProblems({ ...others, 'terrain-large-0': s0 }, [merge])).toEqual(['slice shard terrain-large-0: its name must hold \'-slice-\'']);
    expect(sliceProblems({ ...shards, 'odd-slice-0': ['d/a.test.ts'] }, [merge])).toEqual(['shard odd-slice-0 is named as a slice but sets no METRICS_SLICE']);
    expect(sliceProblems(shards, []))
      .toEqual(['slice shards terrain-large-slice-0, terrain-large-slice-1, surface-large-slice-0, surface-large-slice-1 but no merge']);
  });
});

describe('sliceProblems with region parts (SP7d Task 11c, rulings R20: the caves\' default group, `METRICS_CAVE_PART`)', () => {
  const u = 'test/metrics/surface.metric.ts';
  const c = 'test/metrics/caves.metric.ts';
  const large = (slice: string): Record<string, string> => ({ METRICS_PROFILES: 'large_biomes', METRICS_SLICE: slice });
  const def = (part: string): Record<string, string> => ({ METRICS_CAVE_GROUPS: 'default', METRICS_CAVE_PART: part });
  const shards = {
    'surface-large-slice-0': { files: [u], env: large('0/2') },
    'surface-large-slice-1': { files: [u, c], env: { ...large('1/2'), ...def('1/2') } },
    caves: { files: [c], env: def('0/2') },
    'caves-presets': { files: [c], env: { METRICS_CAVE_GROUPS: 'presets' } },
    rest: null,
  };
  const slices = { files: [u], env: large('merge/2') };
  const parts = { files: [c], env: def('merge/2') };

  test('a sound table: a part beside a slice in one shard, each merged by its own merge; a part shard needs no -slice- name', () => {
    expect(sliceProblems(shards, [slices, parts])).toEqual([]);
    expect(splitVarsOf(shards['surface-large-slice-1'])).toEqual(['METRICS_SLICE', 'METRICS_CAVE_PART']);
    expect(splitVarsOf(shards.caves)).toEqual(['METRICS_CAVE_PART']);
    expect(splitVarsOf(shards['caves-presets'])).toEqual([]);
    expect(splitVarsOf(null)).toEqual([]);
  });

  test('parts need their merge; each merged file has parts 0 … n − 1; a part shard sets k/n and agrees with its merge', () => {
    expect(sliceProblems(shards, [slices])).toEqual(['part shards surface-large-slice-1, caves but no merge']);
    const { caves: _gone, ...missing } = shards;
    void _gone;
    expect(sliceProblems(missing, [slices, parts])).toEqual([`the merge's ${c} has parts [1], not 0 … 1`]);
    expect(sliceProblems({ ...shards, caves: { files: [c], env: def('2/2') } }, [slices, parts]))
      .toEqual(['shard caves: METRICS_CAVE_PART \'2/2\' is not a part k/n', `the merge's ${c} has parts [1], not 0 … 1`]);
    expect(sliceProblems({ ...shards, caves: { files: [c], env: { METRICS_CAVE_GROUPS: 'presets', METRICS_CAVE_PART: '0/2' } } }, [slices, parts]))
      .toEqual(['part shard caves\'s env differs from the merge\'s beyond METRICS_CAVE_PART']);
    expect(sliceProblems({ ...shards, caves: { files: [c], env: def('0/3') } }, [slices, parts]))
      .toEqual(['part shard caves is one of 3, the merge reads 2']);
  });

  test('a merge sets exactly one split variable; no file in two merges; no variable set to two values', () => {
    expect(sliceProblems(shards, [slices, { files: [c], env: { ...def('merge/2'), METRICS_SLICE: 'merge/2' } }]))
      .toEqual([`the merge of ${c} sets METRICS_SLICE and METRICS_CAVE_PART of METRICS_SLICE, METRICS_CAVE_PART, not one`]);
    expect(sliceProblems(shards, [slices, { files: [c], env: { METRICS_CAVE_GROUPS: 'default' } }]))
      .toEqual([`the merge of ${c} sets none of METRICS_SLICE, METRICS_CAVE_PART, not one`]);
    expect(sliceProblems(shards, [slices, { ...parts, env: def('2') }])).toEqual(['the merge\'s METRICS_CAVE_PART \'2\' is not merge/n']);
    expect(sliceProblems(shards, [{ ...slices, files: [u, c] }, parts])).toEqual([
      `the merge's ${c} has slices [1], not 0 … 1`, `${c} is in two merges`,
    ]);
    expect(sliceProblems(
      { ...shards, 'surface-large-slice-1': { files: [u, c], env: { ...large('1/2'), ...def('1/2'), METRICS_PROFILES: 'default' } } },
      [slices, { ...parts, env: { ...def('merge/2'), METRICS_PROFILES: 'default' } }],
    )).toEqual([
      'slice shard surface-large-slice-1\'s env differs from the merge\'s beyond METRICS_SLICE',
      'part shard caves\'s env differs from the merge\'s beyond METRICS_CAVE_PART',
      'the merges set METRICS_PROFILES to \'large_biomes\' and \'default\'',
    ]);
  });
});

describe('whole files in a split shard (SP7d Task 21c, rulings R33: F2\'s file rides surface-large-slice-0)', () => {
  const u = 'test/metrics/surface.metric.ts';
  const f = 'test/metrics/fluidSimF2.metric.ts';
  const large = (slice: string): Record<string, string> => ({ METRICS_PROFILES: 'large_biomes', METRICS_SLICE: slice });
  const shards = {
    'surface-large-slice-0': { files: [u, f], env: large('0/2'), whole: [f] },
    'surface-large-slice-1': { files: [u], env: large('1/2') },
    rest: null,
  };
  const merge = { files: [u], env: large('merge/2') };

  test('a sound table: the whole file runs beside the slice and no merge reads it; the split files are the sliced ones', () => {
    expect(sliceProblems(shards, [merge])).toEqual([]);
    expect(splitFilesOf(shards['surface-large-slice-0'])).toEqual([u]);
    expect(splitFilesOf(shards['surface-large-slice-1'])).toEqual([u]);
    expect(splitFilesOf({ files: [u], env: { METRICS_PROFILES: 'default' } })).toEqual([]);
    expect(splitFilesOf(['d/a.test.ts'])).toEqual([]);
    expect(splitFilesOf(null)).toEqual([]);
    // Without `whole`, the file beside the slice is a slice the merge does not read.
    expect(sliceProblems({ ...shards, 'surface-large-slice-0': { files: [u, f], env: large('0/2') } }, [merge]))
      .toEqual([`slice shard surface-large-slice-0's ${f} is not the merge's`]);
  });

  test('a whole file is one of its shard\'s files and no merge\'s, on a shard that sets a split variable', () => {
    expect(sliceProblems({ ...shards, 'surface-large-slice-0': { files: [u], env: large('0/2'), whole: [f] } }, [merge]))
      .toEqual([`shard surface-large-slice-0's whole file ${f} is not one of its files`]);
    expect(sliceProblems(shards, [{ ...merge, files: [u, f] }]))
      .toEqual([`shard surface-large-slice-0's whole file ${f} is a merge's`, `the merge's ${f} has slices [], not 0 … 1`]);
    expect(sliceProblems({ ...shards, plain: { files: ['d/a.ts'], env: { METRICS_PROFILES: 'default' }, whole: ['d/a.ts'] } }, [merge]))
      .toEqual(['shard plain marks whole files but sets no split variable']);
  });

  test('runsSplit: a shard\'s run hands a record to metrics-merge only when it runs a split file', () => {
    expect(runsSplit(shards, 'surface-large-slice-0', 'all')).toBe(true);
    expect(runsSplit(shards, 'surface-large-slice-0', [f])).toBe(false);
    expect(runsSplit(shards, 'surface-large-slice-0', [u, f])).toBe(true);
    expect(runsSplit(shards, 'surface-large-slice-1', [u])).toBe(true);
    expect(runsSplit(shards, 'rest', 'all')).toBe(false);
    expect(runsSplit(shards, 'rest', ['test/metrics/noise.metric.ts'])).toBe(false);
  });
});

describe('the selection (SP7d §7.1, D22)', () => {
  const onDiskOf = (dir: string, suffix: string): string[] =>
    readdirSync(`${ROOT}${dir}`).filter((f) => f.endsWith(suffix)).map((f) => `${dir}/${f}`).sort();
  const onDisk = onDiskOf('test/unit', '.test.ts');
  const onDiskMetrics = onDiskOf('test/metrics', '.metric.ts');

  test('parseSelected', () => {
    expect(parseSelected(undefined)).toBe('all');
    expect(parseSelected('all')).toBe('all');
    expect(parseSelected('["test/unit/store.test.ts"]')).toEqual(['test/unit/store.test.ts']);
    expect(parseSelected('[]')).toEqual([]);
  });

  test('selectedShards keeps table order; the catch-all takes the on-disk files no shard names', () => {
    expect(selectedShards(SHARDS, 'all', onDisk)).toEqual(['heavy-a', 'heavy-b', 'heavy-c', 'liveness', 'rest']);
    expect(selectedShards(SHARDS, ['test/unit/permanence.test.ts'], onDisk)).toEqual(['heavy-b']);
    expect(selectedShards(SHARDS, ['test/unit/store.test.ts'], onDisk)).toEqual(['rest']);
    expect(selectedShards(SHARDS, ['test/unit/permanence.test.ts', 'test/unit/store.test.ts'], onDisk)).toEqual(['heavy-b', 'rest']);
    expect(selectedShards(SHARDS, [], onDisk)).toEqual([]);
  });

  test('a sim-only quick selection runs no terrain slice; its caves part 1/2 rides waterfalls-caves-slice-1 alone (SP7d Tasks 11c, 27e)', () => {
    const quick = ['test/metrics/caves.metric.ts', 'test/metrics/fluidSim.metric.ts'];
    const sim = selectedShards(METRIC_SHARDS, quick, onDiskMetrics);
    expect(sim).toEqual(['waterfalls-caves-slice-1', 'caves', 'caves-presets-params', 'caves-biomes-edit', 'rest']);
    for (const name of sim) expect(name.startsWith('terrain-'), name).toBe(false);
    expect(selectedArgs(METRIC_SHARDS, 'waterfalls-caves-slice-1', quick)).toEqual(['test/metrics/caves.metric.ts']);
    // SP7e Task 6: U2's third part rides a slice whole, so params alone hands no record to the merge.
    const params = ['test/metrics/params.metric.ts'];
    expect(selectedShards(METRIC_SHARDS, params, onDiskMetrics)).toEqual(['terrain-surface-large-slice-0', 'caves-presets-params', 'region-params']);
    expect(runsSplit(METRIC_SHARDS, 'terrain-surface-large-slice-0', params)).toBe(false);
    // SP7d Task 27e: F2's file runs in the default profile's shard, which sets no split variable.
    const f2 = ['test/metrics/fluidSimF2.metric.ts'];
    expect(selectedShards(METRIC_SHARDS, f2, onDiskMetrics)).toEqual(['terrain-surface-default']);
    expect(runsSplit(METRIC_SHARDS, 'terrain-surface-default', f2)).toBe(false);
    // A whole file alone in a slice shard (SP7d Task 21c) hands no record to the merge.
    const apply = ['test/metrics/apply.metric.ts'];
    expect(selectedShards(METRIC_SHARDS, apply, onDiskMetrics)).toEqual(['terrain-surface-large-slice-1']);
    expect(selectedArgs(METRIC_SHARDS, 'terrain-surface-large-slice-1', apply)).toEqual(apply);
    expect(runsSplit(METRIC_SHARDS, 'terrain-surface-large-slice-1', apply)).toBe(false);
    // So does E5's session part, and L3's file runs without it (SP8b1's split of edit.metric.ts).
    const session = ['test/metrics/editSession.metric.ts'];
    expect(selectedShards(METRIC_SHARDS, session, onDiskMetrics)).toEqual(['terrain-surface-large-slice-1']);
    expect(runsSplit(METRIC_SHARDS, 'terrain-surface-large-slice-1', session)).toBe(false);
    expect(selectedShards(METRIC_SHARDS, ['test/metrics/edit.metric.ts'], onDiskMetrics)).toEqual(['caves-biomes-edit']);
    // And B5's lake windows, in the default profile's shard (SP8b1).
    const lakes = ['test/metrics/lakeWindows.metric.ts'];
    expect(selectedShards(METRIC_SHARDS, lakes, onDiskMetrics)).toEqual(['terrain-surface-default']);
    expect(runsSplit(METRIC_SHARDS, 'terrain-surface-default', lakes)).toBe(false);
    // And the sounds' metrics, in the waterfalls' first slice (SP8c1).
    const sound = ['test/metrics/sound.metric.ts', 'test/metrics/listen.metric.ts'];
    expect(selectedShards(METRIC_SHARDS, sound, onDiskMetrics)).toEqual(['waterfalls-light-slice-0']);
    expect(runsSplit(METRIC_SHARDS, 'waterfalls-light-slice-0', sound)).toBe(false);
    expect(runsSplit(METRIC_SHARDS, 'waterfalls-caves-slice-1', quick)).toBe(true);
    const terrain = selectedShards(METRIC_SHARDS, ['test/metrics/terrain.metric.ts'], onDiskMetrics);
    expect(terrain).toEqual(['terrain-surface-default', 'terrain-surface-large-slice-0', 'terrain-surface-large-slice-1']);
  });

  test('matrixOf (SP7d Task 27e, rulings R47): `split` the shards that set a split variable, which metrics-merge waits for, `whole` the others; disjoint, together the selection\'s shards, and no whole-list shard hands over a record', () => {
    expect(matrixOf(METRIC_SHARDS, 'all', onDiskMetrics, 'split')).toEqual([
      'terrain-surface-large-slice-0', 'terrain-surface-large-slice-1', 'waterfalls-light-slice-0', 'waterfalls-caves-slice-1', 'caves',
    ]);
    expect(matrixOf(METRIC_SHARDS, 'all', onDiskMetrics, 'whole')).toEqual([
      'terrain-surface-default', 'caves-presets-params', 'caves-biomes-edit', 'persist-render', 'region-params', 'rest',
    ]);
    const selections: Array<'all' | string[]> = ['all', [], onDiskMetrics, ['test/metrics/caves.metric.ts', 'test/metrics/fluidSim.metric.ts'],
      ...onDiskMetrics.map((f) => [f])];
    for (const sel of selections) {
      const what = JSON.stringify(sel);
      const every = selectedShards(METRIC_SHARDS, sel, onDiskMetrics);
      const split = matrixOf(METRIC_SHARDS, sel, onDiskMetrics, 'split');
      const whole = matrixOf(METRIC_SHARDS, sel, onDiskMetrics, 'whole');
      expect(matrixOf(METRIC_SHARDS, sel, onDiskMetrics), what).toEqual(every);
      expect(split.filter((n) => whole.includes(n)), what).toEqual([]);
      expect([...split, ...whole].sort(), what).toEqual([...every].sort());
      for (const n of whole) expect(runsSplit(METRIC_SHARDS, n, sel), `${n}: ${what}`).toBe(false);
    }
    // The CLI, as ci.yml's `changes` job calls it.
    const { SELECTED_FILES: _unset, ...env } = process.env;
    void _unset;
    const cli = (args: string[], extra: Record<string, string> = {}): ReturnType<typeof spawnSync> =>
      spawnSync('node', ['.github/scripts/metricShards.mjs', 'matrix', ...args], { cwd: ROOT, env: { ...env, ...extra }, encoding: 'utf8' });
    const selected = { SELECTED_FILES: '["test/metrics/caves.metric.ts"]' };
    expect(cli(['split'], selected).stdout).toBe('["waterfalls-caves-slice-1","caves"]\n');
    expect(cli(['whole'], selected).stdout).toBe('["caves-presets-params","caves-biomes-edit"]\n');
    expect(cli(['whole'], { SELECTED_FILES: '["test/metrics/waterfalls.metric.ts"]' }).stdout).toBe('[]\n');
    expect(JSON.parse(String(cli([]).stdout))).toEqual(Object.keys(METRIC_SHARDS));
    expect(cli(['half']).status).toBe(2);
  });

  test('selectedArgs runs only the selected files', () => {
    expect(selectedArgs(SHARDS, 'heavy-b', ['test/unit/permanence.test.ts'])).toEqual(['test/unit/permanence.test.ts']);
    expect(selectedArgs(SHARDS, 'rest', ['test/unit/store.test.ts', 'test/unit/permanence.test.ts'])).toEqual(['test/unit/store.test.ts']);
    expect(selectedArgs(SHARDS, 'heavy-a', 'all')).toEqual(shardArgs(SHARDS, 'heavy-a'));
    expect(selectedArgs(FAST_SHARDS, 'rest', 'all')).toEqual(shardArgs(FAST_SHARDS, 'rest'));
  });

  test('matrix reads SELECTED_FILES', () => {
    const { SELECTED_FILES: _unset, ...env } = process.env;
    void _unset;
    const matrix = (extra: Record<string, string>): string =>
      spawnSync('node', ['.github/scripts/unitShards.mjs', 'matrix'], { cwd: ROOT, env: { ...env, ...extra }, encoding: 'utf8' }).stdout.trim();
    expect(matrix({ SELECTED_FILES: '["test/unit/permanence.test.ts"]' })).toBe('["heavy-b"]');
    expect(matrix({})).toBe('["heavy-a","heavy-b","heavy-c","liveness","rest"]');
  });

  // SP7d Task 27a (whole-branch review selector-ci-2): CI's `changes` job runs this self-test on the live repo's map, so
  // it runs here too, and a change to the shard tables, `.github/scripts/` or the map (a global trigger) selects it
  // locally. `changes.mjs` itself stays unplaceable (no row holds it: a change to it selects everything).
  test('node .github/scripts/changes.mjs --self-test passes (CI\'s first job)', () => {
    const r = spawnSync(process.execPath, ['.github/scripts/changes.mjs', '--self-test'], { cwd: ROOT, encoding: 'utf8' });
    expect(r.status, `${r.stdout}${r.stderr}`).toBe(0);
    expect(r.stdout).not.toMatch(/^FAIL/m);
  });

  test('ci.yml runs the selection (SP7d D22)', () => {
    const ci = readFileSync(`${ROOT}.github/workflows/ci.yml`, 'utf8');
    const lines = ci.split('\n');
    // on: workflow_dispatch with the input `full`, a boolean defaulting to true.
    const on = ci.slice(ci.indexOf('\non:\n'), ci.indexOf('\npermissions:'));
    expect(on).toMatch(/^ {2}workflow_dispatch:$/m);
    expect(on).toMatch(/^ {6}full: \{ type: boolean, default: true \}$/m);
    // The changes job sets up Node (24, for the type stripping that loads impactMap.ts) before running changes.mjs.
    const changes = ci.slice(ci.indexOf('\n  changes:\n'), ci.indexOf('\n  check:\n'));
    const setupNode = changes.indexOf('actions/setup-node@');
    expect(setupNode).toBeGreaterThan(0);
    expect(setupNode).toBeLessThan(changes.indexOf('node .github/scripts/changes.mjs'));
    // The empty-matrix guards, verbatim.
    for (const guard of [
      "if: needs.changes.outputs.unit_shards != '[]'",
      "if: needs.changes.outputs.docs_only != 'true' && needs.changes.outputs.fast_shards != '[]'",
      "if: needs.changes.outputs.docs_only != 'true' && needs.changes.outputs.split_shards != '[]'",
      "if: needs.changes.outputs.docs_only != 'true' && needs.changes.outputs.whole_shards != '[]'",
      "if: needs.changes.outputs.docs_only != 'true' && needs.changes.outputs.quick_merge == 'true'",
    ]) expect(lines.map((l) => l.trim()), guard).toContain(guard);
    // Every shard run step passes its selection.
    const runs = lines.flatMap((l, i) => (/node \.github\/scripts\/\w+\.mjs (run|merge) /.test(l) ? [i] : []));
    expect(runs).toHaveLength(5);
    for (const i of runs) {
      const step: string[] = [];
      for (let j = i + 1; j < lines.length && !/^\s*- /.test(lines[j]!) && !/^ {2}\S/.test(lines[j]!); j++) step.push(lines[j]!);
      expect(step.join('\n'), lines[i]).toMatch(/^\s+SELECTED_FILES: \$\{\{ needs\.changes\.outputs\.selected_(unit|fast|quick) \}\}$/m);
    }
    // ci-ok reads a job skipped for an empty matrix as the docs path's skipped metrics jobs.
    const ciOk = ci.slice(ci.indexOf('\n  ci-ok:\n'));
    expect(ciOk).toMatch(/\[ "\$\w+" = '\[\]' \] && want=skipped/);
  });

  /** ci.yml's text and the text of one of its jobs. */
  const CI = readFileSync(`${ROOT}.github/workflows/ci.yml`, 'utf8');
  const jobOf = (name: string): string => {
    const at = CI.indexOf(`\n  ${name}:\n`);
    expect(at, name).toBeGreaterThan(0);
    const next = CI.slice(at + 1).search(/\n(?: {2}#| {2}[a-z][\w-]*:\n)/);
    return next < 0 ? CI.slice(at + 1) : CI.slice(at + 1, at + 1 + next);
  };
  const linesOf = (job: string): string[] => job.split('\n').map((l) => l.trim());

  test('ci.yml hands the record of every shard that sets a split variable to metrics-merge, which waits for those shards alone (SP7d Tasks 11c, 21c, 27e)', () => {
    // SP7d Task 21c: the upload reads the run step's `split` output (`runsSplit`: the run ran a split file), so a whole
    // file run alone in a slice shard uploads nothing (it writes no record), whatever the shard's name.
    const quick = linesOf(jobOf('metrics-quick'));
    const run = quick.indexOf('- run: node .github/scripts/metricShards.mjs run "$SHARD" "$RUNNER_TEMP/vitest.json"');
    expect(run).toBeGreaterThan(0);
    expect(quick[run + 1]).toBe('id: shard');
    expect(quick).toContain("- if: ${{ steps.shard.outputs.split == 'true' }}");
    for (const name of Object.keys(METRIC_SHARDS)) {
      expect(runsSplit(METRIC_SHARDS, name, 'all'), `${name} uploads its record`).toBe(splitVarsOf(METRIC_SHARDS[name]!).length > 0);
    }
    // Task 27e: the two quick jobs run the two lists under one check name, and the merge needs the split list's job only.
    const changes = jobOf('changes');
    for (const [key, list] of [['metrics-quick', 'split'], ['metrics-quick-whole', 'whole']] as const) {
      const job = linesOf(jobOf(key));
      expect(job, key).toContain('name: metrics-quick (${{ matrix.shard }})');
      expect(job, key).toContain(`shard: \${{ fromJSON(needs.changes.outputs.${list}_shards) }}`);
      expect(changes).toContain(`${list}_shards: \${{ steps.${list}_shards.outputs.${list}_shards }}`);
      expect(changes).toContain(`echo "${list}_shards=$(node .github/scripts/metricShards.mjs matrix ${list})" >> "$GITHUB_OUTPUT"`);
    }
    expect(linesOf(jobOf('metrics-merge'))).toContain('needs: [changes, metrics-quick]');
    // The whole list's job has the split list's steps, less the record upload and the integration files, and the ids those
    // read.
    const steps = (key: string): string[] => {
      const job = jobOf(key);
      return job.slice(job.indexOf('    steps:\n')).split(/\n(?= {6}- )/).slice(1)
        .map((s) => s.split('\n').filter((l) => !/^\s*#/.test(l)).join('\n').trimEnd());
    };
    const upload = steps('metrics-quick').filter((s) => s.includes('actions/upload-artifact@'));
    expect(upload).toHaveLength(1);
    // Its three steps by shard name run two integration files of `check` and list their slowest tests (SP7f §10; below).
    const byShard = steps('metrics-quick').filter((s) => s.includes('matrix.shard == '));
    expect(byShard).toHaveLength(3);
    expect(steps('metrics-quick-whole')).toEqual(steps('metrics-quick').filter((s) => !upload.includes(s) && !byShard.includes(s))
      .map((s) => s.replace('\n        id: shard', '').replace('id: install\n        run: |', 'run: |')));
  });

  test('ci.yml caches the regions of exactly the shards whose files dump them (SP7d Task 27e)', () => {
    // The metric files that dump regions, each with the call that does it: `genRegion` with `cache: true`, or through a
    // harness that caches (caveSites.ts' measured regions; simScenarios.ts' store runs, cached by default). The others
    // generate without the region cache (terrain's T4 and light's regions with `cache: false`, edit's, clipboard's and
    // persist's with none) or in an in-process pool (apply, stream). edit's recorded reads do dump, through undoRun.ts
    // and pasteRun.ts, but no shard runs them (`READ_EDIT`). lavaSim (SP7e Task 20) is listed by its import of
    // simScenarios.ts: its array worlds dump nothing, and render, in its shard, does. dt1Lava (Task 45) too: it runs cold.
    const DUMPS = ['caves', 'region', 'render', 'dt1Sim', 'dt1Lava', 'fluidSim', 'fluidSimF2', 'lavaSim'].map((n) => `test/metrics/${n}.metric.ts`);
    for (const f of onDiskMetrics) {
      const text = readFileSync(`${ROOT}${f}`, 'utf8').replace(/^\s*(\*|\/\/).*$/gm, '');
      expect(/cache: true\b/.test(text) || text.includes("from '../harness/simScenarios'"), f).toBe(DUMPS.includes(f));
    }
    const condition = (key: string): string => /uses: actions\/cache@v\d+\n\s+if: (.+)\n/.exec(jobOf(key))![1]!;
    const dumping = (shards: Shards): string[] => Object.keys(shards).filter((n) => {
      const args = shardArgs(shards, n);
      return DUMPS.some((f) => (args[0] === '--exclude' ? !args.includes(f) : args.includes(f)));
    });
    for (const key of ['metrics-quick', 'metrics-quick-whole']) {
      expect(condition(key)).toBe("${{ !startsWith(matrix.shard, 'terrain-surface-large') && matrix.shard != 'waterfalls-light-slice-0' }}");
    }
    expect(dumping(METRIC_SHARDS)).toEqual(Object.keys(METRIC_SHARDS)
      .filter((n) => !n.startsWith('terrain-surface-large') && n !== 'waterfalls-light-slice-0'));
    expect(condition('metrics-fast')).toBe("${{ matrix.shard != 'terrain-surface' }}");
    expect(dumping(FAST_SHARDS)).toEqual(Object.keys(FAST_SHARDS).filter((n) => n !== 'terrain-surface'));
  });

  /** The steps of a ci.yml job, each its text from the `- ` on. */
  const stepsOf = (name: string): string[] => {
    const job = jobOf(name);
    return job.slice(job.indexOf('    steps:\n')).split(/\n(?= {6}- )/).slice(1);
  };
  /** The script of a step's `run: |` block. */
  const scriptOf = (step: string): string => /\n? {8}run: \|\n((?: {10}.*\n?|\n)+)/.exec(step)![1]!.replace(/^ {10}/gm, '');
  /** `check`'s step that runs the three shard checks and the build at once (SP7f §10, lever 4). */
  const TABLES_AND_BUILD = '      - name: shard tables and build\n';
  const STARTED: ReadonlyArray<readonly [string, string]> = [
    ...['unitShards', 'fastShards', 'metricShards'].map((t) => [t, `node .github/scripts/${t}.mjs check`] as const), ['build', 'npm run build'],
  ];

  test('the three table checks run once, in `check` after npm ci, on the docs-only and the full path; changes.mjs --self-test stays in `changes`; no setup-node caches npm (SP7d Task 27e, rulings R47)', () => {
    const steps = stepsOf('check');
    const install = steps.findIndex((s) => linesOf(s).includes('npm ci'));
    expect(install).toBeGreaterThan(0);
    const at = steps.findIndex((s) => s.startsWith(TABLES_AND_BUILD));
    expect(at).toBeGreaterThan(install);
    // No `if:`: both paths run it.
    expect(steps[at]).not.toMatch(/^ {8}if:/m);
    for (const [name, command] of STARTED) {
      expect(linesOf(steps[at]!), name).toContain(`start ${name} ${command}`);
      expect(CI.split(command), `${command}: once in ci.yml`).toHaveLength(2);
    }
    expect(linesOf(jobOf('changes'))).toContain('node .github/scripts/changes.mjs --self-test');
    expect(CI).not.toMatch(/^\s*cache: npm$/m);
    const setups = CI.split(/uses: actions\/setup-node@v\d+\n/).slice(1);
    expect(setups.length).toBeGreaterThanOrEqual(7);
    for (const s of setups) expect(s).toMatch(/^ {8}with:\n {10}node-version-file: \.nvmrc\n {10}package-manager-cache: false\n/);
  });

  test('`check` runs the shard checks and the build at once (SP7f §10, lever 4): each waited for, its log whole under its name, the step red when any is red, in every position', () => {
    const script = scriptOf(stepsOf('check').find((s) => s.startsWith(TABLES_AND_BUILD))!);
    const names = STARTED.map(([name]) => name);
    const tmp = mkdtempSync(join(tmpdir(), 'check-step-'));
    try {
      // `node` and `npm` as one stub: it waits for the other three to be started (so a sequential step fails), prints two
      // lines around that, and fails when `RED` names it. The first started ends last.
      const stub = `#!/bin/bash
case "$1" in run) name=build ;; *) name=$(basename "$1" .mjs) ;; esac
echo "$name: $*"
: > "$MEET/$name"
for ((i = 0; i < 100; i++)); do [ "$(ls "$MEET" | wc -l)" = 4 ] && break; sleep 0.05; done
[ "$(ls "$MEET" | wc -l)" = 4 ] || { echo "$name: alone"; exit 9; }
[ "$name" = unitShards ] && sleep 0.3
echo "$name: last line" >&2
case " $RED " in *" $name "*) exit 3 ;; esac
`;
      for (const f of ['node', 'npm']) writeFileSync(join(tmp, f), stub, { mode: 0o755 });
      const step = (red: readonly string[]): { status: number | null; out: string } => {
        const run = mkdtempSync(join(tmp, 'run-'));
        const meet = mkdtempSync(join(tmp, 'meet-'));
        // As the runner starts a step with no `shell:`.
        const r = spawnSync('bash', ['-e', '-c', script], { env: { PATH: `${tmp}:${process.env.PATH}`, RUNNER_TEMP: run, MEET: meet, RED: red.join(' ') }, encoding: 'utf8' });
        return { status: r.status, out: r.stdout };
      };
      for (const red of [[], ...names.map((n) => [n]), ['unitShards', 'build']]) {
        const { status, out } = step(red);
        expect(status, `red: ${red.join(' ')}\n${out}`).toBe(red.length > 0 ? 1 : 0);
        const logs = STARTED.map(([name, command]) =>
          `::group::${name}\n${name}: ${command.replace(/^\w+ /, '')}\n${name}: last line\n::endgroup::\n${red.includes(name) ? `::error::${name} failed (exit 3)\n` : ''}`);
        expect(out).toBe(logs.join(''));
      }
    } finally {
      rmSync(tmp, { recursive: true, force: true });
    }
  });

  /**
   * Whether a job or a step whose `if:` is `condition` runs (no `if:`: it does), read as GitHub does: the expressions used
   * here are JavaScript too, once their contexts and functions are given. `contains` takes a list only: on a string it
   * would look for a part of a name.
   */
  const holds = (condition: string | undefined, ctx: { outputs: Record<string, string>; shard?: string; steps?: Record<string, { outcome: string }>; cancelled?: boolean }): boolean => {
    if (condition === undefined) return true;
    const contains = (list: unknown, item: string): boolean => {
      expect(Array.isArray(list), condition).toBe(true);
      return (list as string[]).includes(item);
    };
    const read = new Function('needs', 'matrix', 'steps', 'cancelled', 'contains', 'fromJSON', `return ${condition.replace(/^\$\{\{ (.+) \}\}$/, '$1')};`);
    return read({ changes: { outputs: ctx.outputs } }, { shard: ctx.shard }, ctx.steps ?? {}, () => ctx.cancelled ?? false, contains, JSON.parse) as boolean;
  };

  test('`caveSavedWorld.test.ts` and `loadRun.test.ts` run exactly once on every push that runs integration: each in its quick shard when the matrix holds it, else in its unit shard when that matrix does, else in `check` (SP7f §10; SP7e §16.1, Task 67)', () => {
    /** Each integration file of `check` that a shard runs instead: its quick shard, and the unit shard it goes to without that. */
    const MOVED = [
      { file: 'test/integration/caveSavedWorld.test.ts', quick: 'caves', unit: 'heavy-a' },
      { file: 'test/integration/loadRun.test.ts', quick: 'waterfalls-caves-slice-1', unit: 'heavy-b' },
    ] as const;
    const integration = readdirSync(`${ROOT}test/integration`, { recursive: true, encoding: 'utf8' })
      .filter((f) => f.endsWith('.test.ts')).map((f) => `test/integration/${f}`).sort();
    const check = stepsOf('check').find((s) => s.startsWith('      - name: vitest arch and integration\n'))!;
    /** The two jobs that run a moved file, and the list each one's matrix is made of: the lists `check` reads. */
    const JOBS = [['metrics-quick', 'split_shards'], ['unit', 'unit_shards']] as const;
    for (const [name, list] of JOBS) {
      expect(linesOf(jobOf(name)), name).toContain(`shard: \${{ fromJSON(needs.changes.outputs.${list}) }}`);
      expect(linesOf(check)).toContain(`${list.toUpperCase()}: \${{ needs.changes.outputs.${list} }}`);
      // A red file makes its job red, and with it `ci-ok` (below).
      expect(jobOf(name)).not.toContain('continue-on-error');
      const steps = stepsOf(name);
      const install = steps.filter((s) => linesOf(s).includes('- id: install'));
      expect(install, name).toHaveLength(1);
      expect(linesOf(install[0]!)).toContain('npm ci');
      // After the shard's own files, and in metrics-quick after the record upload, which a red step before it would skip.
      const own = steps.findIndex((s) => /\.github\/scripts\/\w+\.mjs run "\$SHARD"/.test(s));
      const first = steps.findIndex((s) => s.includes('--project integration '));
      expect(own).toBeGreaterThan(0);
      expect(first).toBeGreaterThan(Math.max(own, steps.findIndex((s) => s.includes('actions/upload-artifact@'))));
    }
    for (const { file, quick, unit } of MOVED) {
      expect(integration).toContain(file);
      expect(Object.keys(METRIC_SHARDS)).toContain(quick);
      expect(Object.keys(SHARDS)).toContain(unit);
      for (const [name] of JOBS) expect(jobOf(name).split(`--project integration ${file} `), `${file}: one step of ${name} names it`).toHaveLength(2);
      expect(CI.split(`--project integration ${file} `), `${file}: and no other job's`).toHaveLength(3);
    }
    const tmp = mkdtempSync(join(tmpdir(), 'moved-step-'));
    try {
      writeFileSync(join(tmp, 'npx'), '#!/bin/bash\nprintf "%s\\n" "$@" > "$ARGS"\nexit "${RED:-0}"\n', { mode: 0o755 });
      const spawnStep = (script: string, env: Record<string, string>): ReturnType<typeof spawnSync> =>
        spawnSync('bash', ['-e', '-c', script], { cwd: ROOT, env: { PATH: `${tmp}:${process.env.PATH}`, RUNNER_TEMP: tmp, ARGS: join(tmp, 'args'), ...env }, encoding: 'utf8' });
      const memo = new Map<string, { arch: boolean; files: string[] }>();
      /** The integration files a step's vitest run takes, by its projects and its file filters (none: every file). */
      const ran = (script: string, env: Record<string, string>): { arch: boolean; files: string[] } => {
        const key = JSON.stringify([script, env]);
        const known = memo.get(key);
        if (known !== undefined) return known;
        const r = spawnStep(script, env);
        expect(r.status, String(r.stderr)).toBe(0);
        const argv = readFileSync(join(tmp, 'args'), 'utf8').trimEnd().split('\n');
        expect(argv.slice(0, 2)).toEqual(['vitest', 'run']);
        // `integration` sets its own `exclude`, so vitest ignores `--exclude` there: a file is left out by naming the others.
        expect(argv).not.toContain('--exclude');
        const projects = argv.filter((_, i) => argv[i - 1] === '--project');
        const filters = argv.slice(2).filter((a, i, l) => !a.startsWith('--') && l[i - 1] !== '--project');
        const taken = (f: string): boolean => filters.length === 0 || filters.some((x) => f.includes(x));
        if (projects.includes('integration') && projects.length > 1) expect(projects).toContain('integration-serial');
        const out = { arch: projects.includes('arch') && taken('test/arch/any.test.ts'), files: projects.includes('integration') ? integration.filter(taken) : [] };
        memo.set(key, out);
        return out;
      };
      const ifOf = (text: string, indent: string): string | undefined => new RegExp(`^${indent}if: (.+)$`, 'm').exec(text)?.[1];
      /** The integration files shard `shard` of job `name` runs, each step's `if:` read, in the state its steps before left. */
      const inShard = (name: string, shard: string, outputs: Record<string, string>, { install = 'success', cancelled = false } = {}): string[] => {
        const steps: Record<string, { outcome: string }> = { install: { outcome: install } };
        const files: string[] = [];
        for (const step of stepsOf(name).filter((s) => s.includes('integration.json'))) {
          const condition = ifOf(step, ' {6}(?:- | {2})');
          // Also after a red shard, as `check` would have run it: with no status function, GitHub adds `success()`.
          expect(condition).toContain('!cancelled()');
          const on = holds(condition, { outputs, shard, steps, cancelled });
          const id = /^ {8}id: (\w+)$/m.exec(step)?.[1];
          if (id !== undefined) steps[id] = { outcome: on ? 'success' : 'skipped' };
          if (step.includes('--project integration ')) {
            if (on) files.push(...ran(scriptOf(step), {}).files);
          } else if (install === 'success') expect(on, `${name} ${shard}: its slowest tests listed`).toBe(files.length > 0);
        }
        return files;
      };
      const outputsOf = (split: readonly string[], unit: readonly string[], docsOnly: boolean): Record<string, string> =>
        ({ docs_only: String(docsOnly), split_shards: JSON.stringify(split), unit_shards: JSON.stringify(unit) });
      /** Every integration file a push runs, with the job that does. */
      const runsOf = (split: readonly string[], unit: readonly string[], docsOnly: boolean): string[] => {
        const outputs = outputsOf(split, unit, docsOnly);
        const inCheck = ran(scriptOf(check), { DOCS_ONLY: outputs.docs_only!, SPLIT_SHARDS: outputs.split_shards!, UNIT_SHARDS: outputs.unit_shards! });
        expect(inCheck.arch).toBe(true);
        return [
          ...inCheck.files.map((f) => `${f} in check`),
          ...JOBS.flatMap(([name, list]) => (holds(ifOf(jobOf(name), ' {4}'), { outputs })
            ? (JSON.parse(outputs[list]!) as string[]).flatMap((shard) => inShard(name, shard, outputs).map((f) => `${f} in ${shard}`)) : [])),
        ].sort();
      };
      /** The rule: every file once, a moved one in the first of its three places the push has. */
      const ruleOf = (split: readonly string[], unit: readonly string[]): string[] => integration.map((f) => {
        const m = MOVED.find(({ file }) => file === f);
        const shard = m === undefined ? undefined : split.includes(m.quick) ? m.quick : unit.includes(m.unit) ? m.unit : undefined;
        return `${f} in ${shard ?? 'check'}`;
      }).sort();
      const splits: string[][] = [
        // Neither quick shard, each alone, both, and the shards whose names hold theirs.
        [], ['caves'], ['waterfalls-caves-slice-1'], ['caves', 'waterfalls-caves-slice-1'], ['caves-presets-params', 'waterfalls-light-slice-0'],
        // A full pass, and each metric file alone.
        ...(['all', ...onDiskMetrics.map((f) => [f])] as const).map((s) => matrixOf(METRIC_SHARDS, s as 'all' | string[], onDiskMetrics, 'split')),
      ];
      // Neither unit shard, each alone, both, the others, all.
      const units = [[], ['heavy-a'], ['heavy-b'], ['heavy-a', 'heavy-b'], ['heavy-c', 'liveness', 'rest'], Object.keys(SHARDS)];
      for (const split of splits) {
        for (const unit of units) {
          expect(runsOf(split, unit, false), `${split} | ${unit}`).toEqual(ruleOf(split, unit));
          // Docs-only: no integration file, though a docs change may select a unit file of a heavy shard.
          expect(runsOf(split, unit, true), `docs-only, ${split} | ${unit}`).toEqual([]);
        }
      }
      for (const { file, quick, unit } of MOVED) {
        for (const [name, shard, split] of [['metrics-quick', quick, [quick]], ['unit', unit, []]] as const) {
          const outputs = outputsOf(split, [unit], false);
          expect(inShard(name, shard, outputs)).toEqual([file]);
          // Not without the packages, where `npx` would fetch vitest, nor in a cancelled run.
          expect(inShard(name, shard, outputs, { install: 'failure' }), `${file} in ${shard}, npm ci failed`).toEqual([]);
          expect(inShard(name, shard, outputs, { cancelled: true }), `${file} in ${shard}, cancelled`).toEqual([]);
          const step = stepsOf(name).find((s) => s.includes(`--project integration ${file} `))!;
          expect(spawnStep(scriptOf(step), { RED: '1' }).status, `${file} red in ${shard}`).toBe(1);
        }
      }
    } finally {
      rmSync(tmp, { recursive: true, force: true });
    }
  });

  test('ci-ok names both quick jobs\' results and lists, and its script fails on each job failed, cancelled or wrongly skipped (SP7d Task 27e, rulings R47)', () => {
    const job = jobOf('ci-ok');
    expect(linesOf(job)).toContain('needs: [changes, check, unit, metrics-fast, metrics-quick, metrics-quick-whole, metrics-merge]');
    for (const line of [
      'QUICK: ${{ needs.metrics-quick.result }}', 'QUICK_WHOLE: ${{ needs.metrics-quick-whole.result }}',
      'SPLIT_SHARDS: ${{ needs.changes.outputs.split_shards }}', 'WHOLE_SHARDS: ${{ needs.changes.outputs.whole_shards }}',
    ]) expect(linesOf(job)).toContain(line);
    const script = /\n {6}- run: \|\n((?: {10}.*\n)+)/.exec(job)![1]!.replace(/^ {10}/gm, '');
    const ok = {
      DOCS_ONLY: 'false', FULL: 'true', UNIT_SHARDS: '["rest"]', FAST_SHARDS: '["rest"]', SPLIT_SHARDS: '["caves"]', WHOLE_SHARDS: '["rest"]',
      QUICK_MERGE: 'true', CHANGES: 'success', CHECK: 'success', UNIT: 'success', FAST: 'success', QUICK: 'success', QUICK_WHOLE: 'success', MERGE: 'success',
    };
    const status = (over: Partial<typeof ok>): number | null =>
      spawnSync('bash', ['-e', '-c', script], { env: { PATH: process.env.PATH ?? '', ...ok, ...over }, encoding: 'utf8' }).status;
    expect(status({})).toBe(0);
    for (const name of ['CHANGES', 'CHECK', 'UNIT', 'FAST', 'QUICK', 'QUICK_WHOLE', 'MERGE'] as const) {
      for (const result of ['failure', 'cancelled', 'skipped']) expect(status({ [name]: result }), `${name} ${result}`).toBe(1);
    }
    // Each quick job may be skipped by its own empty list or the docs-only path, and by nothing else.
    expect(status({ SPLIT_SHARDS: '[]', QUICK: 'skipped', QUICK_MERGE: 'false', MERGE: 'skipped' })).toBe(0);
    expect(status({ WHOLE_SHARDS: '[]', QUICK_WHOLE: 'skipped' })).toBe(0);
    expect(status({ SPLIT_SHARDS: '[]', QUICK_WHOLE: 'skipped', QUICK: 'skipped', QUICK_MERGE: 'false', MERGE: 'skipped' })).toBe(1);
    expect(status({ WHOLE_SHARDS: '[]', QUICK_WHOLE: 'skipped', QUICK: 'skipped' })).toBe(1);
    const docs = { DOCS_ONLY: 'true', FAST: 'skipped', QUICK: 'skipped', QUICK_WHOLE: 'skipped', MERGE: 'skipped' };
    expect(status(docs)).toBe(0);
    for (const name of ['FAST', 'QUICK', 'QUICK_WHOLE', 'MERGE'] as const) expect(status({ ...docs, [name]: 'failure' }), `docs-only, ${name} failure`).toBe(1);
  });
});

describe('SP7d\'s levers (its spec §7.1)', () => {
  // SP7d's new unit files, placed by Task 11 once trial D's cold runs re-read FILE_COST's unit entries (rulings R14):
  // in the shard with the least summed FILE_COST over the other files, both at once as unknown files are placed; with
  // Task 27e's fifth shard, that was heavy-c, and by SP7f's re-read (Task 26a) it is rest.
  const PLACED_BY_SP7D = unitFiles('impactMap', 'select');

  test('every unit file FILE_COST does not know sits in the shard with the least summed FILE_COST; SP7d\'s impactMap and select in the least over the other files (SP7d §7.1 lever C; Task 11\'s re-read)', () => {
    const onDisk = readdirSync(`${ROOT}test/unit`).filter((f) => f.endsWith('.test.ts')).map((f) => `test/unit/${f}`);
    for (const f of PLACED_BY_SP7D) expect(onDisk, f).toContain(f);
    const names = Object.keys(SHARDS);
    const shards = SHARDS as Readonly<Record<string, readonly string[] | null>>;
    const named = new Set(names.flatMap((n) => shards[n] ?? []));
    // A shard's files: its list, or for the catch-all the on-disk unit files no named shard lists.
    const filesOf = (n: string): readonly string[] => shards[n] ?? onDisk.filter((f) => !named.has(f));
    const shardOf = (f: string): string | undefined => names.find((n) => filesOf(n).includes(f));
    // The shard with the least Σ FILE_COST over the files it knows, `skip` left out; ties go to the first in table order.
    const least = (skip: readonly string[]): string => {
      const sums = names.map((n) => filesOf(n).filter((f) => !skip.includes(f)).reduce((t, f) => t + (FILE_COST[`unit:${f}`] ?? 0), 0));
      return names[sums.indexOf(Math.min(...sums))]!;
    };
    for (const f of PLACED_BY_SP7D) {
      expect(FILE_COST[`unit:${f}`], f).toBeGreaterThan(0);
      expect(shardOf(f), f).toBe(least(PLACED_BY_SP7D));
    }
    const unknown = onDisk.filter((f) => FILE_COST[`unit:${f}`] === undefined);
    for (const f of unknown) expect(shardOf(f), f).toBe(least([]));
  });

  test('trial D (SP7d §7.1): the unit shards run vitest with --maxWorkers=4; the metrics shards keep vitest\'s default', () => {
    expect(vitestArgs('unit', ['test/unit/a.test.ts'], '/tmp/r.json')).toEqual([
      'vitest', 'run', '--project', 'unit', 'test/unit/a.test.ts', '--maxWorkers=4', '--reporter=default', '--reporter=json', '--outputFile.json=/tmp/r.json',
    ]);
    expect(vitestArgs('metrics-quick', ['test/metrics/m.metric.ts'], '/tmp/r.json')).not.toContain('--maxWorkers=4');
  });

  /** `vitest list`'s files of `project`, sorted and repo-relative (as `shardLib.mjs`' `list` reads them). */
  const vitestList = (project: string): string[] => {
    const tmp = mkdtempSync(join(tmpdir(), `${project}-list-`));
    const out = join(tmp, 'list.json');
    try {
      const r = spawnSync('npx', ['vitest', 'list', '--project', project, '--filesOnly', `--json=${out}`], { cwd: ROOT, encoding: 'utf8' });
      expect(r.status, `${r.stdout}${r.stderr}`).toBe(0);
      return (JSON.parse(readFileSync(out, 'utf8')) as { file: string }[]).map((e) => relative(ROOT, e.file)).sort();
    } finally {
      rmSync(tmp, { recursive: true, force: true });
    }
  };
  /** The `*.test.ts` files of `dir`, sorted and repo-relative. */
  const onDiskTests = (dir: string): string[] =>
    readdirSync(`${ROOT}${dir}`).filter((f) => f.endsWith('.test.ts')).map((f) => `${dir}/${f}`).sort();

  // Trial B′ (SP7d Task 11b; controller's rulings R18): Task 11's trial B with every integration file that has its own
  // wall-clock bound under 1 s serial: abort.test.ts (a stop < 50 ms), fieldSlice.test.ts (a stop < 50 ms) and
  // fieldSliceCalibration.test.ts (a part's p50 ≤ 250 ms, trial B's flake in run 49725103842).
  const SERIAL = ['test/integration/abort.test.ts', 'test/integration/fieldSlice.test.ts', 'test/integration/fieldSliceCalibration.test.ts'];

  test('trial B′ (SP7d §7.1): integration runs its files in parallel; the files with their own wall-clock bounds run one at a time in integration-serial after it', () => {
    const serial = vitestList('integration-serial');
    const parallel = vitestList('integration');
    expect(serial).toEqual(SERIAL);
    for (const f of SERIAL) expect(parallel).not.toContain(f);
    expect([...parallel, ...serial].sort()).toEqual(onDiskTests('test/integration'));
    expect(readFileSync(`${ROOT}vitest.config.ts`, 'utf8').match(/fileParallelism: false/g)).toHaveLength(1);
    expect(JSON.parse(readFileSync(`${ROOT}package.json`, 'utf8')).scripts.test).toContain('--project integration --project integration-serial');
  });

  test('every ci.yml job prints nproc and lscpu\'s model in its first run step (SP7d §7.1 lever J)', () => {
    const NPROC = `echo "nproc=$(nproc) $(lscpu | sed -n 's/^Model name:[[:space:]]*//p')"`;
    const ci = readFileSync(`${ROOT}.github/workflows/ci.yml`, 'utf8');
    const jobs = ci.slice(ci.indexOf('\njobs:\n')).split(/\n {2}(?=[a-z][\w-]*:\n)/).slice(1);
    const nameOf = (job: string): string => job.slice(0, job.indexOf(':'));
    expect(jobs.map(nameOf)).toEqual(['changes', 'check', 'unit', 'metrics-fast', 'metrics-quick', 'metrics-quick-whole', 'metrics-merge', 'ci-ok']);
    for (const job of jobs) {
      const lines = job.split('\n');
      const i = lines.findIndex((l) => /^\s*(- )?run:/.test(l));
      expect(i, nameOf(job)).toBeGreaterThan(0);
      // The step's run block: its `run:` line and the lines indented deeper than its key.
      const key = lines[i]!.indexOf('run:');
      const block = [lines[i]!];
      for (let j = i + 1; j < lines.length && (lines[j]!.trim() === '' || lines[j]!.search(/\S/) > key); j++) block.push(lines[j]!);
      expect(block.map((l) => l.trim()), nameOf(job)).toContain(NPROC);
    }
  });
});
