/**
 * The cost-ordered sequencer (SP7b spec §2 item 3, D26): `costOrder`'s permutation, `FILE_COST` against the files on
 * disk, vitest's projects and the shard tables as Task 6 left them (U2 longest in both `rest` shards it was late in,
 * recon-obligations §2.3; on fast dropped since Task 8, the user's LOOSEN, rulings R15), and `CostSequencer` on fake
 * specifications sized as on disk (CI's cold order: unknown files larger first).
 */
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, test } from 'vitest';
import { BaseSequencer, type TestSpecification, type Vitest } from 'vitest/node';
import { SHARDS as FAST_SHARDS } from '../../.github/scripts/fastShards.mjs';
import { SHARDS as METRIC_SHARDS } from '../../.github/scripts/metricShards.mjs';
import config from '../../vitest.config';
import { CostSequencer, costOrder, FILE_COST } from '../harness/fileCost';
import { THRESHOLDS } from '../thresholds';

const ROOT = fileURLToPath(new URL('../../', import.meta.url));
const PARAMS = 'test/metrics/params.metric.ts';
const FLUID_SIM = 'test/metrics/fluidSim.metric.ts';
const metricFiles = readdirSync(join(ROOT, 'test/metrics')).filter((f) => f.endsWith('.metric.ts')).map((f) => `test/metrics/${f}`).sort();

/** The catch-all's files: those on disk that no named shard lists. */
const restOf = (shards: Record<string, string[] | { files: string[] } | null>): string[] => {
  const named = Object.values(shards).flatMap((s) => (s === null ? [] : Array.isArray(s) ? s : s.files));
  return metricFiles.filter((f) => !named.includes(f));
};

describe('costOrder', () => {
  test('known keys first, longest first; unknown keys after', () => {
    expect(costOrder(['a:x', 'a:y', 'a:z'], { 'a:y': 200, 'a:x': 10 })).toEqual([1, 0, 2]);
  });

  test('unknown keys keep their given order; equal costs go by key', () => {
    expect(costOrder(['u:3', 'k:a', 'u:1', 'u:2'], { 'k:a': 5 })).toEqual([1, 0, 2, 3]);
    expect(costOrder(['u:3', 'u:1', 'u:2'], {})).toEqual([0, 1, 2]);
    expect(costOrder(['p:b', 'p:c', 'p:a'], { 'p:a': 1, 'p:b': 1, 'p:c': 1 })).toEqual([2, 0, 1]);
    expect(costOrder([], { 'p:a': 1 })).toEqual([]);
  });
});

describe('FILE_COST (CI runs 46070335203 #1-#3 and 46082054948, each file\'s median)', () => {
  test('every key names a file on disk and a project of vitest.config.ts', () => {
    const projects = (config.test?.projects ?? []).flatMap((p) => (typeof p === 'object' && 'test' in p ? [p.test?.name] : []));
    expect(projects).toEqual(expect.arrayContaining(['unit', 'metrics-quick', 'metrics-fast']));
    const keys = Object.keys(FILE_COST);
    expect(keys.length).toBeGreaterThan(0);
    for (const k of keys) {
      const at = k.indexOf(':');
      expect(projects, k).toContain(k.slice(0, at));
      expect(existsSync(join(ROOT, k.slice(at + 1))), `${k}: no such file`).toBe(true);
      expect(FILE_COST[k], k).toBeGreaterThanOrEqual(0);
    }
  });

  test('fast\'s U2 dropped (SP7b Task 8, the user\'s LOOSEN, rulings R15): U2 gated on quick and full, params.metric.ts registers it skipped on fast, so fast rest\'s params costs U4 alone', () => {
    // On fast, U2 was the same computation as quick's (`u2()` takes no tier) and fast `rest`'s whole job (cold #3: 337 s).
    expect(THRESHOLDS.U2?.value?.tiers).toEqual(['quick', 'full']);
    expect(readFileSync(join(ROOT, PARAMS), 'utf8')).toMatch(/\nif \(TIER === 'fast'\) \{\n {2}test\.skip\('U2: /);
    const rest = restOf(FAST_SHARDS);
    expect(rest).toContain(PARAMS);
    expect(FILE_COST[`metrics-fast:${PARAMS}`]).toBeLessThan(1);
    expect(FILE_COST[`metrics-quick:${PARAMS}`]).toBeGreaterThan(100);
  });

  test('U2 on quick (in region-params since Task 6) exceeds every file of metrics-quick\'s rest but SP7d\'s re-posed F2 file', () => {
    const rest = restOf(METRIC_SHARDS);
    expect(rest).not.toContain(PARAMS);
    expect(rest).toContain('test/metrics/noise.metric.ts');
    const params = FILE_COST[`metrics-quick:${PARAMS}`]!;
    // SP7d Task 21 re-posed F2 on the heaviest flood: quick `fluidSim` (173.0 s) now outlasts U2 (172.2 s); both start first in their own shards.
    expect(rest).toContain(FLUID_SIM);
    expect(FILE_COST[`metrics-quick:${FLUID_SIM}`]!).toBeGreaterThan(params);
    for (const f of rest.filter((f) => f !== FLUID_SIM)) expect(FILE_COST[`metrics-quick:${f}`] ?? 0, f).toBeLessThan(params);
  });
});

describe('CostSequencer', () => {
  /** A context with no results cache and the files' sizes on disk: vitest's order in a cold CI job. */
  const ctx = {
    config: { root: ROOT },
    cache: {
      getFileTestResults: () => undefined,
      getFileStats: (key: string) => ({ size: statSync(join(ROOT, key.slice(key.indexOf(':') + 1))).size }),
    },
  } as unknown as Vitest;
  const spec = (project: string, file: string): TestSpecification => ({
    project: { name: project, config: { sequence: { groupOrder: 0 }, isolate: true } }, moduleId: join(ROOT, file),
  }) as unknown as TestSpecification;
  const names = (specs: TestSpecification[]): string[] => specs.map((s) => `${s.project.name}:${s.moduleId.slice(ROOT.length)}`);

  test('metrics-quick rest\'s files with U2 (its shard before Task 6): vitest alone starts U2 late; the sequencer starts it first, the unknown file last', async () => {
    // `fluidSim` (SP7d's F2, 173.0 s, longer than U2) left out: the case is SP7b's shard, before F2 existed.
    const files = [...[...restOf(METRIC_SHARDS).filter((f) => f !== FLUID_SIM), PARAMS].map((f) => spec('metrics-quick', f)), spec('metrics-full', 'test/metrics/noise.metric.ts')];
    const sorted = await new CostSequencer(ctx).sort(files);
    expect(names(sorted)[0]).toBe(`metrics-quick:${PARAMS}`);
    expect(names(sorted).at(-1)).toBe('metrics-full:test/metrics/noise.metric.ts');
    expect(sorted).toHaveLength(files.length);
    expect(new Set(sorted)).toEqual(new Set(files));
    expect(names(await new BaseSequencer(ctx).sort(files)).indexOf(`metrics-quick:${PARAMS}`)).toBeGreaterThan(0);
  });
});
