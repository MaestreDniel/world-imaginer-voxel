/**
 * The river-mouth prescan (SP7b spec §10, D15; `test/harness/riverMouth.ts`): over `samplePoint` on a 4-block lattice
 * within 2,048 blocks of spawn, the riverWet points with a 4-neighbour at `offset0` < 63 and no lake, clustered 64
 * apart, nearest to spawn first. At seed '42': archipelago's first mouth (64, 448), 453 blocks from spawn (the review
 * link's, `riverMouth` in `assets/sp7b/water.examples.json`); default's (−628, −932); none on large_biomes. The
 * tightened `riverMouth` predicate of `waterExamples` is pinned in `water.test.ts` beside SP7a's review poses (rulings P41).
 */
import { describe, expect, test } from 'vitest';
import { riverMouthPrescan } from '../harness/riverMouth';

describe('riverMouthPrescan (SP7b spec §10)', () => {
  test('seed 42 archipelago: the first mouth is (64, 448), 453 blocks from spawn (± one lattice step); the list is nearest first and 64 apart', () => {
    const mouths = riverMouthPrescan('42', 'archipelago');
    expect(mouths.length).toBeGreaterThan(1);
    const first = mouths[0]!;
    expect(Math.abs(first.x - 64)).toBeLessThanOrEqual(4);
    expect(Math.abs(first.z - 448)).toBeLessThanOrEqual(4);
    expect(Math.abs(first.d - 453)).toBeLessThanOrEqual(4);
    for (let i = 1; i < mouths.length; i++) {
      expect(mouths[i]!.d).toBeGreaterThanOrEqual(mouths[i - 1]!.d);
      for (let j = 0; j < i; j++) expect(Math.hypot(mouths[i]!.x - mouths[j]!.x, mouths[i]!.z - mouths[j]!.z)).toBeGreaterThanOrEqual(64);
    }
    for (const m of mouths) expect(m.d).toBeLessThanOrEqual(2048);
  });

  test('seed 42 default: the first mouth is (−628, −932), 1,124 blocks from spawn', () => {
    const first = riverMouthPrescan('42', 'default')[0]!;
    expect([first.x, first.z]).toEqual([-628, -932]);
    expect(Math.round(first.d)).toBe(1124);
  });

  test('seed 42 large_biomes: no mouth within 2,048 blocks', () => {
    expect(riverMouthPrescan('42', 'large_biomes')).toEqual([]);
  });
});
