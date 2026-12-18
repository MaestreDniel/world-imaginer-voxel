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
 * R24) makes the split uneven, the rider's part the two cheapest regions of six (`CAVE_PART_SHARES`).
 */
import { spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, test } from 'vitest';
import { SHARDS as FAST_SHARDS } from '../../.github/scripts/fastShards.mjs';
import { MERGES as METRIC_MERGES, SHARDS as METRIC_SHARDS } from '../../.github/scripts/metricShards.mjs';
import {
  coverageProblems, mergeRun, parseSelected, runsSplit, selectedArgs, selectedShards, shardArgs, shardEnv, sliceProblems, splitFilesOf,
  splitVarsOf, vitestArgs,
} from '../../.github/scripts/shardLib.mjs';
import { SHARDS } from '../../.github/scripts/unitShards.mjs';
import { cavePartSites, caveSites } from '../harness/caveSites';
import { FILE_COST } from '../harness/fileCost';

const ROOT = fileURLToPath(new URL('../../', import.meta.url));

const unitFiles = (...names: string[]): string[] => names.map((n) => `test/unit/${n}.test.ts`);
// SP7a Task 55a: terrainScatter, water, springs, aquifer and simEdits (the slowest of rest) join heavy-a; SP7b's new unit
// files join it too (its spec §14), Task 7's fileCost first, Task 9's revealSprings, Task 11's revealArrival, Task 12's
// revealTable, Task 13's refsReveal, Task 14's meshReveal, Task 16's revealManager, Task 26's riverMouth.
// SP7c Task 35c's second round: floatingRules leaves for liveness, densityFast joins from rest. Task 35e (spec §1;
// rulings R30, back to four shards): surfaceFuzz leaves for heavy-b; the new surfaceFuzzCaves (Task 35d) and cavesBiomes
// join, by the slowest CI readings scaled by Task 35e's local cuts. SP7d (its spec §7.1, lever C): terrainScatter and
// riverMouth leave for liveness; SP7d's new impactMap and select joined it, the shard with the least summed FILE_COST,
// and leave for liveness by Task 11's re-read of FILE_COST (the least summed over the other files there).
const HEAVY_A = unitFiles('fieldSlice', 'zeroAlloc', 'reviewSlices', 'tile', 'caveContinuity', 'caveTags', 'splineFixtures',
  'meshXray', 'water', 'springs', 'aquifer', 'simEdits', 'fileCost', 'revealSprings', 'revealArrival', 'revealTable',
  'refsReveal', 'meshReveal', 'revealManager', 'densityFast', 'surfaceFuzzCaves', 'cavesBiomes');
// SP7c (its spec §12.5; the plan's shard rule): its new unit files joined heavy-b, Task 2's u2Parts first (the CI lane),
// then Task 5's fluidFinite, Task 7's permanence, Task 10's simReader, Task 11's permanentFlow, Task 13's fluidStep,
// Task 16's drainMap, Task 19's fluidSim, Task 22's simWriter, Task 26's simRing (from Task 35c new files join heavy-a).
// Task 35e: surfaceFuzz joins from heavy-a; sliceJob and terrainHeap leave for liveness.
const HEAVY_B = unitFiles('cavesMetric', 'surfaceFuzz', 'workerPool', 'treeMutator', 'terrainStage', 'carverPaths',
  'surfaceProbe', 'columnStage', 'modifyMode', 'u2Parts', 'fluidFinite', 'permanence', 'simReader', 'permanentFlow',
  'fluidStep', 'drainMap', 'simWriter', 'simRing', 'livenessSp7aWater');
// SP7c Task 4c (spec §1): relight leaves heavy-a for heavy-b by the measured cold runs (liveness had no room).
// SP7a Task 13: livenessSp7a (the aquifer leaves) joins the liveness files; Task 55a moves densityFast and carve to rest.
// SP7b Task 8's lever 8c (spec §2, rulings P4): livenessSp7a split by leaf group, all four files here by the measured times.
// SP7c Task 35c (spec §1, rulings R25): cavesMetric's caves-biomes describe split off into cavesBiomes; relight, fluidSim
// and cavesBiomes join liveness, by the measured per-file means; its second round (by the first round's two cold runs)
// moves livenessSp7aWater to heavy-b and floatingRules here. Task 35e (back to four shards; Task 35d's heavy-c and its
// moves folded back): cavesBiomes leaves for heavy-a and livenessBands for rest (its cave columns now pinned), sliceJob
// and terrainHeap join from heavy-b, simHandler from rest. SP7d (its spec §7.1, lever C): terrainScatter and riverMouth
// join from heavy-a, about 100 s; SP7d Task 11 (rulings R14): impactMap and select join from heavy-a, the least summed
// FILE_COST over the other files once trial D's cold runs re-read its unit entries.
const LIVENESS = unitFiles('liveness', 'livenessSp6b', 'livenessCaveBiomes', 'livenessSp7a', 'livenessSp7aIsland',
  'livenessSp7aLava', 'densityDefaults', 'floatingIslands', 'relight', 'fluidSim', 'floatingRules', 'sliceJob',
  'terrainHeap', 'simHandler', 'terrainScatter', 'riverMouth', 'impactMap', 'select');

describe('shardArgs (SP4b spec §1.1)', () => {
  test('the unit table (SP6b Task 58, ruling U14; SP7c Task 35e): heavy-a, heavy-b and liveness are their files, rest excludes each of them', () => {
    expect(Object.keys(SHARDS)).toEqual(['heavy-a', 'heavy-b', 'liveness', 'rest']);
    expect(shardArgs(SHARDS, 'heavy-a')).toEqual(HEAVY_A);
    expect(shardArgs(SHARDS, 'heavy-b')).toEqual(HEAVY_B);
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
    // 11's re-read of FILE_COST moves both to liveness: 41 heavy files, 18 liveness files.
    expect([...HEAVY_A, ...HEAVY_B]).toHaveLength(41);
    expect(LIVENESS).toHaveLength(18);
    const named = [...HEAVY_A, ...HEAVY_B, ...LIVENESS];
    expect(new Set(named).size).toBe(59);
    for (const f of unitFiles('carve', 'livenessBands')) expect(named).not.toContain(f);
    const rest = shardArgs(SHARDS, 'rest');
    expect(rest).toHaveLength(2 * 59);
    expect(rest).toEqual(named.flatMap((f) => ['--exclude', f]));
    for (const f of named) expect(existsSync(`${ROOT}${f}`), `${f} does not exist`).toBe(true);
  });

  test('an unknown shard names the table\'s shards', () => {
    expect(() => shardArgs(SHARDS, 'nope')).toThrow('unknown shard nope; shards: heavy-a, heavy-b, liveness, rest');
  });

  test('the metrics-quick table by (file, env) (SP6b spec §13 L1-L4): T1-T5 and S1-S3 by profile, the caves by group (caves-biomes after caves-presets, Task 27), apply with the default profile; Task 58\'s folds, the large profile\'s column slices (ruling U15) and region-params (SP7b spec §2 item 1); U2 by leaf range in region-params and render (SP7c spec §1)', () => {
    const T = 'test/metrics/terrain.metric.ts';
    const S = 'test/metrics/surface.metric.ts';
    const C = 'test/metrics/caves.metric.ts';
    const F2 = 'test/metrics/fluidSimF2.metric.ts';
    expect(Object.keys(METRIC_SHARDS)).toEqual([
      'terrain-surface-default', 'terrain-large-waterfalls-slice-0', 'terrain-large-waterfalls-slice-1', 'surface-large-slice-0',
      'surface-large-slice-1', 'render',
      'caves', 'caves-presets-edit-clipboard', 'caves-biomes-persist', 'region-params', 'rest',
    ]);
    const W = 'test/metrics/waterfalls.metric.ts';
    const large = (slice: string): Record<string, string> => ({ METRICS_PROFILES: 'large_biomes', METRICS_SLICE: slice });
    expect(METRIC_SHARDS).toEqual({
      'terrain-surface-default': { files: [T, 'test/metrics/apply.metric.ts', S], env: { METRICS_PROFILES: 'default' } },
      // SP7a Task 55's lever (0) (spec §14; rulings R27 item 2): A5.waterfalls' sample in two halves riding the large
      // profile's terrain slices, off `render`.
      'terrain-large-waterfalls-slice-0': { files: [T, W], env: large('0/2') },
      'terrain-large-waterfalls-slice-1': { files: [T, W], env: large('1/2') },
      // SP7d Task 21c (rulings R33): F2's file rides the first surface slice whole (it reads no split variable), off
      // quick `rest`, where it ran beside noise.metric.ts.
      'surface-large-slice-0': { files: [S, F2], env: large('0/2'), whole: [F2] },
      // SP7d Task 11c (rulings R20): the caves' default group's part 1/2 rides the second surface slice.
      'surface-large-slice-1': { files: [S, C], env: { ...large('1/2'), METRICS_CAVE_GROUPS: 'default', METRICS_CAVE_PART: '1/2' } },
      // SP7c spec §1 (lever 1): U2's leaf range 1/2 (`METRICS_U2_PART`) beside the renderer's files.
      render: {
        files: [
          'test/metrics/render.metric.ts', 'test/metrics/light.metric.ts', 'test/metrics/g1.metric.ts', 'test/metrics/stream.metric.ts',
          'test/metrics/params.metric.ts',
        ],
        env: { METRICS_U2_PART: '1/2' },
      },
      caves: { files: [C], env: { METRICS_CAVE_GROUPS: 'default', METRICS_CAVE_PART: '0/2' } },
      'caves-presets-edit-clipboard': {
        files: [C, 'test/metrics/edit.metric.ts', 'test/metrics/clipboard.metric.ts'], env: { METRICS_CAVE_GROUPS: 'presets' },
      },
      'caves-biomes-persist': { files: [C, 'test/metrics/persist.metric.ts'], env: { METRICS_CAVE_GROUPS: 'biomes' } },
      // SP7b spec §2 item 1 (D26): U2 (`params.metric.ts`) out of `rest`, beside region; SP7c spec §1: its leaf range 0/2
      // (U4 with it), the two env shards partitioning the file.
      'region-params': { files: ['test/metrics/region.metric.ts', 'test/metrics/params.metric.ts'], env: { METRICS_U2_PART: '0/2' } },
      rest: null,
    });
    // The merges (the `metrics-merge` job): the three sliced files with the slices' profile, reading the two slices; the
    // caves' default group reading its two parts (SP7d Task 11c).
    expect(METRIC_MERGES).toEqual([
      { files: [T, S, W], env: large('merge/2') },
      { files: [C], env: { METRICS_CAVE_GROUPS: 'default', METRICS_CAVE_PART: 'merge/2' } },
    ]);
    expect(sliceProblems(METRIC_SHARDS, METRIC_MERGES)).toEqual([]);
    // One vitest run: every merge's files, their envs together; a selection runs only its merges' files and envs.
    expect(mergeRun(METRIC_MERGES, 'all')).toEqual({
      files: [T, S, W, C], env: { ...large('merge/2'), METRICS_CAVE_GROUPS: 'default', METRICS_CAVE_PART: 'merge/2' },
    });
    expect(mergeRun(METRIC_MERGES, [C, 'test/metrics/fluidSim.metric.ts'])).toEqual({ files: [C], env: { METRICS_CAVE_GROUPS: 'default', METRICS_CAVE_PART: 'merge/2' } });
    expect(mergeRun(METRIC_MERGES, [W])).toEqual({ files: [W], env: large('merge/2') });
    expect(mergeRun(METRIC_MERGES, ['test/metrics/fluidSim.metric.ts'])).toEqual({ files: [], env: {} });
    expect(mergeRun(METRIC_MERGES, [F2])).toEqual({ files: [], env: {} });
    // An env shard selects its files and sets its env; a plain shard sets none.
    expect(shardArgs(METRIC_SHARDS, 'terrain-surface-default')).toEqual([T, 'test/metrics/apply.metric.ts', S]);
    expect(shardEnv(METRIC_SHARDS, 'terrain-surface-default')).toEqual({ METRICS_PROFILES: 'default' });
    expect(shardArgs(METRIC_SHARDS, 'surface-large-slice-1')).toEqual([S, C]);
    expect(shardEnv(METRIC_SHARDS, 'surface-large-slice-1')).toEqual({ ...large('1/2'), METRICS_CAVE_GROUPS: 'default', METRICS_CAVE_PART: '1/2' });
    expect(shardEnv(METRIC_SHARDS, 'caves')).toEqual({ METRICS_CAVE_GROUPS: 'default', METRICS_CAVE_PART: '0/2' });
    expect(shardArgs(METRIC_SHARDS, 'caves-presets-edit-clipboard')).toEqual([C, 'test/metrics/edit.metric.ts', 'test/metrics/clipboard.metric.ts']);
    expect(shardEnv(METRIC_SHARDS, 'caves-biomes-persist')).toEqual({ METRICS_CAVE_GROUPS: 'biomes' });
    expect(shardEnv(METRIC_SHARDS, 'render')).toEqual({ METRICS_U2_PART: '1/2' });
    expect(shardEnv(METRIC_SHARDS, 'region-params')).toEqual({ METRICS_U2_PART: '0/2' });
    expect(shardEnv(METRIC_SHARDS, 'rest')).toEqual({});
    // apply.metric.ts runs once, with the default profile (L1); edit, clipboard and persist once each.
    const shardsOf = (f: string): string[] => Object.entries(METRIC_SHARDS)
      .filter(([, s]) => s !== null && (Array.isArray(s) ? s : s.files).includes(f)).map(([n]) => n);
    expect(shardsOf('test/metrics/apply.metric.ts')).toEqual(['terrain-surface-default']);
    expect(shardsOf(T)).toEqual(['terrain-surface-default', 'terrain-large-waterfalls-slice-0', 'terrain-large-waterfalls-slice-1']);
    expect(shardsOf(W)).toEqual(['terrain-large-waterfalls-slice-0', 'terrain-large-waterfalls-slice-1']);
    expect(shardsOf(S)).toEqual(['terrain-surface-default', 'surface-large-slice-0', 'surface-large-slice-1']);
    expect(shardsOf(C)).toEqual(['surface-large-slice-1', 'caves', 'caves-presets-edit-clipboard', 'caves-biomes-persist']);
    for (const f of ['edit', 'clipboard', 'persist']) expect(shardsOf(`test/metrics/${f}.metric.ts`)).toHaveLength(1);
    expect(shardsOf('test/metrics/params.metric.ts')).toEqual(['render', 'region-params']);
    expect(shardsOf('test/metrics/region.metric.ts')).toEqual(['region-params']);
    expect(shardsOf(F2)).toEqual(['surface-large-slice-0']);
    expect(shardsOf('test/metrics/fluidSim.metric.ts')).toEqual([]);
    // The slice shard's split files are its sliced file alone; F2's file runs whole there.
    expect(splitFilesOf(METRIC_SHARDS['surface-large-slice-0']!)).toEqual([S]);
    // 11 shards: with the unit table's 4, metrics-fast's 4 and `check`, the 20 parallel test jobs (SP6b spec §13; the
    // Free plan's 20 concurrent jobs: SP7c Task 35d's 21st job waited for a slot, so Task 35e folds its fifth unit shard
    // back, the user's choice of 2026-12-08, rulings R30); `metrics-merge` runs after metrics-quick and is not counted.
    expect(Object.keys(METRIC_SHARDS)).toHaveLength(11);
    expect(Object.keys(FAST_SHARDS)).toHaveLength(4);
    expect(Object.keys(SHARDS)).toHaveLength(4);
    expect(Object.keys(METRIC_SHARDS).length + Object.keys(SHARDS).length + Object.keys(FAST_SHARDS).length + 1).toBe(20);
    // The catch-all excludes each named file once, params.metric.ts among them (noise.metric.ts stays in `rest`).
    const rest = shardArgs(METRIC_SHARDS, 'rest');
    expect(rest.filter((a) => a === T)).toHaveLength(1);
    expect(rest.filter((a) => a === C)).toHaveLength(1);
    expect(rest.filter((a) => a === 'test/metrics/params.metric.ts')).toHaveLength(1);
    expect(rest).not.toContain('test/metrics/noise.metric.ts');
    expect(rest.filter((a) => a === F2)).toHaveLength(1);
    expect(rest).not.toContain('test/metrics/fluidSim.metric.ts');
    expect(rest).toHaveLength(2 * 15);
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
      ['surface-large-slice-1', 1, 2, ['test/metrics/surface.metric.ts', C]], ['caves', 0, 2, [C]],
    ]);
    expect(parts.map((p) => p.length)).toEqual([4, 2]);
    for (const h of holders) {
      const size = parts[h.k]!.length;
      expect(size, h.name).toBe(h.files.length > 1 ? Math.min(...parts.map((p) => p.length)) : Math.max(...parts.map((p) => p.length)));
    }
  });

  test('B5\'s lake windows ride caves-biomes-persist (SP7a Task 55b, spec §14\'s lever (2); rulings P53): their test sits in caves.metric.ts\'s biomes-group block, not in region.metric.ts', () => {
    const title = 'B5 lakeAirAdjacent on T and B5.lakeSpill after settle over the lake windows';
    const region = readFileSync(`${ROOT}test/metrics/region.metric.ts`, 'utf8');
    const caves = readFileSync(`${ROOT}test/metrics/caves.metric.ts`, 'utf8');
    expect(region).not.toContain(title);
    expect(caves.split(title)).toHaveLength(2);
    const block = caves.lastIndexOf('\nif (BIOMES_GROUP) {\n', caves.indexOf(title));
    expect(block, 'the B5 test inside an if (BIOMES_GROUP) block').toBeGreaterThan(0);
    expect(caves.slice(block, caves.indexOf(title)).match(/^}/m), 'no top-level block closes between').toBeNull();
    // The biomes group's job runs caves.metric.ts with METRICS_CAVE_GROUPS=biomes, and region.metric.ts runs in region-params.
    expect(shardEnv(METRIC_SHARDS, 'caves-biomes-persist')).toEqual({ METRICS_CAVE_GROUPS: 'biomes' });
    expect(shardArgs(METRIC_SHARDS, 'caves-biomes-persist')).toContain('test/metrics/caves.metric.ts');
  });

  test('node .github/scripts/metricShards.mjs check passes (vitest list: every metrics-quick file in its shards exactly as the table says)', () => {
    const r = spawnSync(process.execPath, ['.github/scripts/metricShards.mjs', 'check'], { cwd: ROOT, encoding: 'utf8' });
    expect(r.status, `${r.stdout}${r.stderr}`).toBe(0);
    expect(r.stdout).toMatch(/^terrain-surface-default: test\/metrics\/apply\.metric\.ts test\/metrics\/surface\.metric\.ts test\/metrics\/terrain\.metric\.ts$/m);
    expect(r.stdout).toMatch(/^terrain-large-waterfalls-slice-1: test\/metrics\/terrain\.metric\.ts test\/metrics\/waterfalls\.metric\.ts$/m);
    // SP7c spec §1: `render` runs U2's leaf range 1/2 (`params.metric.ts`) beside its four files.
    expect(r.stdout).toMatch(/^render: test\/metrics\/g1\.metric\.ts test\/metrics\/light\.metric\.ts test\/metrics\/params\.metric\.ts test\/metrics\/render\.metric\.ts test\/metrics\/stream\.metric\.ts$/m);
    // SP7d Task 21c: F2's file beside the first surface slice, whole.
    expect(r.stdout).toMatch(/^surface-large-slice-0: test\/metrics\/fluidSimF2\.metric\.ts test\/metrics\/surface\.metric\.ts$/m);
    // SP7d Task 11c: the caves' default group's part 1/2 beside the second surface slice, part 0/2 in `caves`.
    expect(r.stdout).toMatch(/^surface-large-slice-1: test\/metrics\/caves\.metric\.ts test\/metrics\/surface\.metric\.ts$/m);
    expect(r.stdout).toMatch(/^caves: test\/metrics\/caves\.metric\.ts$/m);
    expect(r.stdout).toMatch(/^region-params: test\/metrics\/params\.metric\.ts test\/metrics\/region\.metric\.ts$/m);
    expect(r.stdout).not.toMatch(/^region:/m);
    expect(r.stdout).not.toMatch(/^rest: .*params\.metric\.ts/m);
    expect(r.stdout).toMatch(/^caves-presets-edit-clipboard: test\/metrics\/caves\.metric\.ts test\/metrics\/clipboard\.metric\.ts test\/metrics\/edit\.metric\.ts$/m);
    expect(r.stdout).toMatch(/^caves-biomes-persist: test\/metrics\/caves\.metric\.ts test\/metrics\/persist\.metric\.ts$/m);
    expect(r.stdout).toMatch(/shards cover the \d+ metrics-quick files exactly once/);
    expect(r.stdout).toMatch(/^merge: test\/metrics\/terrain\.metric\.ts test\/metrics\/surface\.metric\.ts test\/metrics\/waterfalls\.metric\.ts \(METRICS_PROFILES=large_biomes METRICS_SLICE=merge\/2\), its slices sound$/m);
    expect(r.stdout).toMatch(/^merge: test\/metrics\/caves\.metric\.ts \(METRICS_CAVE_GROUPS=default METRICS_CAVE_PART=merge\/2\), its parts sound$/m);
  }, 120_000);

  test('the metrics-fast table (SP7b spec §2 item 2, D26; Task 38\'s lever, rulings R42; SP7c Task 41b, rulings R40): terrain-edit (terrain, edit), caves-clipboard-dt1 (caves, clipboard, region, dt1Sim), surface alone, rest excludes the seven and runs persist', () => {
    expect(FAST_SHARDS).toEqual({
      'terrain-edit': ['test/metrics/terrain.metric.ts', 'test/metrics/edit.metric.ts'],
      'caves-clipboard-dt1': ['test/metrics/caves.metric.ts', 'test/metrics/clipboard.metric.ts', 'test/metrics/region.metric.ts', 'test/metrics/dt1Sim.metric.ts'],
      surface: ['test/metrics/surface.metric.ts'],
      rest: null,
    });
    expect(shardArgs(FAST_SHARDS, 'rest')).toEqual([
      '--exclude', 'test/metrics/terrain.metric.ts', '--exclude', 'test/metrics/edit.metric.ts', '--exclude', 'test/metrics/caves.metric.ts',
      '--exclude', 'test/metrics/clipboard.metric.ts', '--exclude', 'test/metrics/region.metric.ts', '--exclude', 'test/metrics/dt1Sim.metric.ts',
      '--exclude', 'test/metrics/surface.metric.ts',
    ]);
    // persist.metric.ts (one region thread) runs in `rest`, first by its cost, beside rest's single-threaded files.
    expect(shardArgs(FAST_SHARDS, 'rest')).not.toContain('test/metrics/persist.metric.ts');
    expect(existsSync(`${ROOT}test/metrics/caves.metric.ts`)).toBe(true);
    expect(existsSync(`${ROOT}test/metrics/persist.metric.ts`)).toBe(true);
    expect(existsSync(`${ROOT}test/metrics/clipboard.metric.ts`)).toBe(true);
  });

  test('the metrics-fast table against the .metric.ts files on disk: one catch-all, each named file on disk and in one shard, rest gets the others (a listing simulated from the table, not vitest list)', () => {
    const onDisk = readdirSync(`${ROOT}test/metrics`).filter((f) => f.endsWith('.metric.ts')).map((f) => `test/metrics/${f}`).sort();
    const named = Object.values(FAST_SHARDS).filter((f) => f !== null).flat();
    const listed = Object.fromEntries(Object.entries(FAST_SHARDS).map(([name, files]) =>
      [name, files ?? onDisk.filter((f) => !named.includes(f))]));
    expect(coverageProblems({ project: 'metrics-fast', shards: FAST_SHARDS, all: onDisk, onDisk, listed })).toEqual([]);
    expect(listed.rest!.length).toBe(onDisk.length - 7);
    expect(listed.rest).toContain('test/metrics/persist.metric.ts');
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
    expect(selectedShards(SHARDS, 'all', onDisk)).toEqual(['heavy-a', 'heavy-b', 'liveness', 'rest']);
    expect(selectedShards(SHARDS, ['test/unit/permanence.test.ts'], onDisk)).toEqual(['heavy-b']);
    expect(selectedShards(SHARDS, ['test/unit/store.test.ts'], onDisk)).toEqual(['rest']);
    expect(selectedShards(SHARDS, ['test/unit/permanence.test.ts', 'test/unit/store.test.ts'], onDisk)).toEqual(['heavy-b', 'rest']);
    expect(selectedShards(SHARDS, [], onDisk)).toEqual([]);
  });

  test('a sim-only quick selection runs no terrain slice; its caves part 1/2 rides surface-large-slice-1 alone (SP7d Task 11c)', () => {
    const quick = ['test/metrics/caves.metric.ts', 'test/metrics/fluidSim.metric.ts'];
    const sim = selectedShards(METRIC_SHARDS, quick, onDiskMetrics);
    expect(sim).toEqual(['surface-large-slice-1', 'caves', 'caves-presets-edit-clipboard', 'caves-biomes-persist', 'rest']);
    for (const name of sim) expect(name.startsWith('terrain-'), name).toBe(false);
    expect(selectedArgs(METRIC_SHARDS, 'surface-large-slice-1', quick)).toEqual(['test/metrics/caves.metric.ts']);
    expect(selectedShards(METRIC_SHARDS, ['test/metrics/params.metric.ts'], onDiskMetrics)).toEqual(['render', 'region-params']);
    // SP7d Task 21c: F2's file alone runs in the first surface slice, whole, so that run hands no record to the merge.
    const f2 = ['test/metrics/fluidSimF2.metric.ts'];
    expect(selectedShards(METRIC_SHARDS, f2, onDiskMetrics)).toEqual(['surface-large-slice-0']);
    expect(selectedArgs(METRIC_SHARDS, 'surface-large-slice-0', f2)).toEqual(f2);
    expect(runsSplit(METRIC_SHARDS, 'surface-large-slice-0', f2)).toBe(false);
    expect(runsSplit(METRIC_SHARDS, 'surface-large-slice-1', quick)).toBe(true);
    const terrain = selectedShards(METRIC_SHARDS, ['test/metrics/terrain.metric.ts'], onDiskMetrics);
    expect(terrain).toContain('terrain-large-waterfalls-slice-0');
    expect(terrain).toContain('terrain-large-waterfalls-slice-1');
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
    expect(matrix({})).toBe('["heavy-a","heavy-b","liveness","rest"]');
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
      "if: needs.changes.outputs.docs_only != 'true' && needs.changes.outputs.shards != '[]'",
      "if: needs.changes.outputs.docs_only != 'true' && needs.changes.outputs.quick_merge == 'true'",
    ]) expect(lines.map((l) => l.trim()), guard).toContain(guard);
    // Every shard run step passes its selection.
    const runs = lines.flatMap((l, i) => (/node \.github\/scripts\/\w+\.mjs (run|merge) /.test(l) ? [i] : []));
    expect(runs.length).toBeGreaterThanOrEqual(3);
    for (const i of runs) {
      const step: string[] = [];
      for (let j = i + 1; j < lines.length && !/^\s*- /.test(lines[j]!) && !/^ {2}\S/.test(lines[j]!); j++) step.push(lines[j]!);
      expect(step.join('\n'), lines[i]).toMatch(/^\s+SELECTED_FILES: \$\{\{ needs\.changes\.outputs\.selected_(unit|fast|quick) \}\}$/m);
    }
    // ci-ok reads a job skipped for an empty matrix as the docs path's skipped metrics jobs.
    const ciOk = ci.slice(ci.indexOf('\n  ci-ok:\n'));
    expect(ciOk).toMatch(/\[ "\$\w+" = '\[\]' \] && want=skipped/);
  });

  test('ci.yml hands the record of every shard that sets a split variable to metrics-merge, and caches the regions of every shard running caves.metric.ts (SP7d Task 11c)', () => {
    const lines = readFileSync(`${ROOT}.github/workflows/ci.yml`, 'utf8').split('\n').map((l) => l.trim());
    const quick = lines.slice(lines.indexOf('metrics-quick:'), lines.indexOf('metrics-merge:'));
    // The two `if:` lines, verbatim, and what they read for each shard name. SP7d Task 21c: the upload reads the run
    // step's `split` output (`runsSplit`: the run ran a split file), so a whole file run alone in a slice shard uploads
    // nothing (it writes no record), whatever the shard's name.
    const run = quick.indexOf('- run: node .github/scripts/metricShards.mjs run "$SHARD" "$RUNNER_TEMP/vitest.json"');
    expect(run).toBeGreaterThan(0);
    expect(quick[run + 1]).toBe('id: shard');
    expect(quick).toContain("- if: ${{ steps.shard.outputs.split == 'true' }}");
    const uploads = (name: string): boolean => runsSplit(METRIC_SHARDS, name, 'all');
    expect(runsSplit(METRIC_SHARDS, 'surface-large-slice-0', ['test/metrics/fluidSimF2.metric.ts'])).toBe(false);
    expect(quick).toContain(
      "if: ${{ (!startsWith(matrix.shard, 'terrain') && !startsWith(matrix.shard, 'surface') && matrix.shard != 'rest') || matrix.shard == 'surface-large-slice-1' }}",
    );
    const caches = (name: string): boolean => (!name.startsWith('terrain') && !name.startsWith('surface') && name !== 'rest') || name === 'surface-large-slice-1';
    for (const name of Object.keys(METRIC_SHARDS)) {
      expect(uploads(name), `${name} uploads its record`).toBe(splitVarsOf(METRIC_SHARDS[name]!).length > 0);
      const shard = METRIC_SHARDS[name]!;
      const files = shard === null ? [] : Array.isArray(shard) ? shard : shard.files;
      if (files.includes('test/metrics/caves.metric.ts')) expect(caches(name), `${name} caches its regions`).toBe(true);
    }
  });
});

describe('SP7d\'s levers (its spec §7.1)', () => {
  // SP7d's new unit files, placed by Task 11 once trial D's cold runs re-read FILE_COST's unit entries (rulings R14):
  // in the shard with the least summed FILE_COST over the other files, both at once as unknown files are placed.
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
    expect(jobs.map(nameOf)).toEqual(['changes', 'check', 'unit', 'metrics-fast', 'metrics-quick', 'metrics-merge', 'ci-ok']);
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
