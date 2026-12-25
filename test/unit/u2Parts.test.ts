/**
 * U2 by balanced leaf range (SP7c spec §1, lever 1): `u2PartLeaves` splits `u2Leaves()` into parts balanced by the
 * measured per-leaf cost (`U2_LEAF_COST`), greedy longest-first, the island leaves one unit (the islands base is built
 * only in the part holding them); `parseU2Part` reads `METRICS_U2_PART`. The parts cover every leaf exactly once, as
 * `shards.test.ts` does for files, so the sample is not reduced.
 */
import { describe, expect, test } from 'vitest';
import { isIslandLeaf, parseU2Part, u2Leaves, u2PartLeaves } from '../../src/metrics/liveness';
import { U2_LEAF_COST } from '../../src/metrics/u2Costs';

const PATHS = u2Leaves().map((l) => l.path);
// The table holds every leaf (pinned below), so the sums read it directly and do not repeat `u2PartLeaves`' median
// rule for a missing key (SP7c Task 2's review, minor 2; rulings R14).
const costOf = (p: string): number => {
  const c = U2_LEAF_COST[p];
  if (c === undefined) throw new Error(`U2_LEAF_COST has no ${p}`);
  return c;
};
const sum = (paths: readonly string[]): number => paths.reduce((s, p) => s + costOf(p), 0);

describe('u2PartLeaves (SP7c spec §1, lever 1)', () => {
  const parts = u2PartLeaves(2);

  test('the two parts cover u2Leaves() exactly once', () => {
    expect(parts).toHaveLength(2);
    const all = parts.flat();
    expect(all).toHaveLength(PATHS.length);
    expect(new Set(all).size).toBe(PATHS.length);
    expect([...all].sort()).toEqual([...PATHS].sort());
    for (const part of parts) expect(part.length).toBeGreaterThan(0);
  });

  test('each part keeps u2Leaves() order', () => {
    for (const part of parts) expect(part).toEqual(PATHS.filter((p) => part.includes(p)));
  });

  test('the island leaves lie in one part', () => {
    const islands = PATHS.filter(isIslandLeaf);
    expect(islands.length).toBeGreaterThan(0);
    const holding = parts.filter((part) => part.some(isIslandLeaf));
    expect(holding).toHaveLength(1);
    for (const p of islands) expect(holding[0]).toContain(p);
  });

  test('the parts\' costs differ by at most the largest unit', () => {
    const islandUnit = sum(PATHS.filter(isIslandLeaf));
    const largest = Math.max(islandUnit, ...PATHS.filter((p) => !isIslandLeaf(p)).map(costOf));
    const [a, b] = parts.map(sum) as [number, number];
    console.log(`U2 parts: ${a.toFixed(1)} s and ${b.toFixed(1)} s (ratio ${(Math.max(a, b) / Math.min(a, b)).toFixed(3)}), largest unit ${largest.toFixed(1)} s`);
    expect(Math.abs(a - b)).toBeLessThanOrEqual(largest);
  });

  test('U2_LEAF_COST holds exactly the leaf paths of u2Leaves(), every value a finite positive number', () => {
    expect(Object.keys(U2_LEAF_COST).sort()).toEqual([...PATHS].sort());
    for (const [k, v] of Object.entries(U2_LEAF_COST)) expect(Number.isFinite(v) && v > 0, `${k}: ${v}`).toBe(true);
  });

  test('a leaf missing from a partial table costs the table\'s median', () => {
    // The shipped table holds every leaf (above); the fallback serves a partial table. The heavy leaf is left out and
    // the median made heavy by keys no leaf has, so the heavy leaf alone fills part 0 only if it costs the median.
    const nonIsland = PATHS.filter((p) => !isIslandLeaf(p));
    const heavy = nonIsland.at(-1)!;
    const big = PATHS.length * 10;
    const partial: Record<string, number> = Object.fromEntries(PATHS.filter((p) => p !== heavy).map((p) => [p, 1]));
    for (let i = 0; i < PATHS.length; i++) partial[`not-a-leaf-${i}`] = big;
    const split = u2PartLeaves(2, partial);
    expect(split[0]).toEqual([heavy]);
    expect(split[1]).toEqual(PATHS.filter((p) => p !== heavy));
  });

  test('u2PartLeaves(1) is one part with every leaf; the split is deterministic and longest-first', () => {
    expect(u2PartLeaves(1)).toEqual([PATHS]);
    expect(u2PartLeaves(2)).toEqual(parts);
    // The last non-island leaf: assigned in schema order, the leaves before it would already have split between the
    // parts, so it ends up alone in part 0 only if the units go longest-first.
    const nonIsland = PATHS.filter((p) => !isIslandLeaf(p));
    const heavy = nonIsland.at(-1)!;
    const ones = Object.fromEntries(PATHS.map((p) => [p, 1]));
    const split = u2PartLeaves(2, { ...ones, [heavy]: PATHS.length * 10 });
    expect(split[0]).toEqual([heavy]);
    expect(split[1]).toEqual(PATHS.filter((p) => p !== heavy));
    // Ties go by first path ascending, then to the lower k: two equal heavy leaves whose schema order is the reverse of
    // their path order land with the smaller path in part 0.
    const i = nonIsland.findIndex((p, j) => j > 0 && p < nonIsland[j - 1]!);
    expect(i).toBeGreaterThan(0);
    const [late, early] = [nonIsland[i]!, nonIsland[i - 1]!];
    const tie = u2PartLeaves(2, { ...ones, [early]: PATHS.length * 10, [late]: PATHS.length * 10 });
    expect(tie[0]).toContain(late);
    expect(tie[1]).toContain(early);
  });
  test('u2PartLeaves refuses more parts than units, so no part comes back empty (Task 2\'s review, minor 4; rulings R14)', () => {
    const units = PATHS.filter((p) => !isIslandLeaf(p)).length + (PATHS.some(isIslandLeaf) ? 1 : 0);
    const most = u2PartLeaves(units);
    expect(most).toHaveLength(units);
    for (const part of most) expect(part.length).toBeGreaterThan(0);
    expect(() => u2PartLeaves(units + 1)).toThrow(`u2PartLeaves: ${units + 1} parts for ${units} units`);
  });

  test('three parts: 0/2 as it is, and twenty leaves out of 1/2, from its cheapest to its costliest (SP7e spec §16.1)', () => {
    const [a, b] = u2PartLeaves(2) as [readonly string[], readonly string[]];
    const three = u2PartLeaves(3);
    const byCost = b.filter((p) => !isIslandLeaf(p)).sort((p, q) => U2_LEAF_COST[p]! - U2_LEAF_COST[q]! || (p < q ? -1 : 1));
    const moved = new Set(Array.from({ length: 20 }, (_, i) => byCost[Math.round((i * (byCost.length - 1)) / 19)]!));
    expect(moved.size).toBe(20);
    // The costliest leaf holds almost half of 1/2's cost: without it the move saves next to nothing (Task 6's review).
    expect(moved).toContain(byCost.at(-1)!);
    expect(sum(three[1]!)).toBeLessThan(0.5 * sum(b));
    expect(three).toEqual([a, b.filter((p) => !moved.has(p)), b.filter((p) => moved.has(p))]);
  });

  test('three parts need twenty leaves to move', () => {
    // Three heavy leaves: the first alone in part 0, the next two in part 1, every other leaf then in part 0.
    const [x, y, z, ...rest] = u2Leaves().map((l) => l.path).filter((p) => !isIslandLeaf(p));
    const cost: Record<string, number> = Object.fromEntries(u2Leaves().map((l) => [l.path, 0.0001]));
    Object.assign(cost, { [x!]: 100, [y!]: 60, [z!]: 60 });
    expect(rest.length).toBeGreaterThan(20);
    expect(() => u2PartLeaves(3, cost)).toThrow('u2PartLeaves: 3 parts need 20 leaves in part 1/2');
  });
});

describe('parseU2Part (SP7c spec §1: METRICS_U2_PART)', () => {
  test('parseU2Part', () => {
    expect(parseU2Part(undefined)).toBeNull();
    expect(parseU2Part('')).toBeNull();
    expect(parseU2Part('0/2')).toEqual({ k: 0, n: 2 });
    expect(parseU2Part('1/2')).toEqual({ k: 1, n: 2 });
    for (const raw of ['2/2', '0/1', 'a/b', '1']) expect(() => parseU2Part(raw)).toThrow(`METRICS_U2_PART '${raw}' is not k/n`);
  });
});
