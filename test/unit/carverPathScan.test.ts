/**
 * C7's path scan out of `caves.metric.ts` (SP8b1 spec §8): its slices on worker threads give the whole scan's counts, and
 * each count still turns on the path it is for. The paths themselves: `carverPaths.test.ts`.
 */
import { expect, test } from 'vitest';
import { seedFromInput } from '../../src/core/seed';
import { carverPath } from '../../src/gen/caves/carvers';
import { CARVER_DEFAULTS } from '../harness/carverParams';
import { endTaper, KINDS, mergePathScans, PATH_CASES, scanCarverPaths, type PathScan } from '../harness/carverPathScan';
import { scanCarverPathsThreaded } from '../harness/caveSites';

test('the slices on worker threads merge to the whole scan: every case and kind, each source once', async () => {
  const n = 250;
  const whole = mergePathScans([...PATH_CASES.keys()].flatMap((c) => KINDS.map((kind) => scanCarverPaths(c, kind, 0, n))));
  expect(await scanCarverPathsThreaded('carverPathScanWorker', n, 60)).toEqual(whole);
  expect(whole.reach.paths).toBe(9 * n);
  // Not vacuous: the defaults alone are read for the taper, rooms and branches among them.
  expect(whole.taper.rooms).toBeGreaterThan(0);
  expect(whole.taper.branched).toBeGreaterThan(0);
  expect(scanCarverPaths(1, 'worm', 0, 20).taper.ends).toBe(0);
});

test('a merge sums the counts, takes the deepest and keeps the first ten examples in the scan\'s order', () => {
  const part = (k: number): PathScan => ({
    reach: { overflow: 6, paths: 10, deepest: k, examples: Array.from({ length: 6 }, (_, i) => `r${k}.${i}`) },
    taper: { bad: 1, ends: 2, rooms: 3, branched: 4, examples: [`t${k}`] },
  });
  expect(mergePathScans([part(7), part(9), part(8)])).toEqual({
    reach: { overflow: 18, paths: 30, deepest: 9, examples: ['r7.0', 'r7.1', 'r7.2', 'r7.3', 'r7.4', 'r7.5', 'r9.0', 'r9.1', 'r9.2', 'r9.3'] },
    taper: { bad: 3, ends: 6, rooms: 9, branched: 12, examples: ['t7', 't9', 't8'] },
  });
});

test('a path end widened past the median is counted as not tapered', () => {
  const p = { ...CARVER_DEFAULTS, ravines: { ...CARVER_DEFAULTS.ravines, chance: 1 } };
  const path = carverPath(seedFromInput('42'), 'ravine', 3, 5, p)!;
  const count = (ell: Float64Array) => {
    const t = { bad: 0, ends: 0, rooms: 0, branched: 0, examples: [] as string[] };
    endTaper(t, { ...path, ell }, 'ravine', 3, 5);
    return t;
  };
  expect(count(path.ell)).toMatchObject({ bad: 0, ends: 4 });
  const ell = path.ell.slice();
  ell[6 * (path.count - 1) + 3] = 1_000;
  expect(count(ell)).toMatchObject({ bad: 1, ends: 4, examples: [`ravine (3, 5) end ${path.count - 1} col 3`] });
});
