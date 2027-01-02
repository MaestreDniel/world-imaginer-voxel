/**
 * The cave gates of the fast-path fuzzes (SP6b spec §3.5), which `surfaceFuzz.test.ts` (its water-gated fuzz) and
 * `surfaceFuzzFloors.test.ts` (the run-top-gated one) both draw: moved verbatim out of the first when SP8c1 Task 24d
 * split it. `surfaceFuzzCaves.test.ts` keeps its own copy. Apart from `surfaceFuzz.ts`, which many more files import.
 */
import { CAVE_BIOME_NAMES, type CaveBiomeName } from '../../src/core/constants';
import { ruleLeaves, type Condition, type Rule } from '../../src/gen/surface/rules';

/**
 * A 'fastPath' tree with SP6b §3.5's cave gates (items 3-4): each depth-bounded branch, three times in four, under a
 * `caveBiome{floor}`, a `caveBiome{ceiling}` or both; each other branch, two times in three, under a `caveBiome{here}`
 * or its `not`; one time in two a here-gated `strata` branch (rule 4's shape, with a floor leaf before the strata one
 * time in two) at a random place, its strata on rule 4's noises (`cavePatch` or `strataOffset`, SP6b Task 22). Lists of
 * 1-4 distinct cave biomes in any order.
 */
export function withCaveGates(next: () => number, tree: Rule): Rule {
  const pick = <T,>(xs: readonly T[]): T => xs[next() % xs.length]!;
  const list = (): CaveBiomeName[] => {
    const pool = [...CAVE_BIOME_NAMES];
    const out: CaveBiomeName[] = [];
    for (let n = 1 + (next() % pool.length); n > 0; n--) out.push(pool.splice(next() % pool.length, 1)[0]!);
    return out;
  };
  const cb = (side: 'floor' | 'ceiling' | 'here'): Condition => ({ kind: 'caveBiome', side, biomes: list() });
  const IF = (c: Condition, then: Rule): Rule => ({ kind: 'condition', if: c, then });
  const strata = (): Rule => ({
    kind: 'strata',
    layers: Array.from({ length: 1 + (next() % 4) }, () => ({
      state: pick(['abyss_stone', 'abyss_shale', 'cracked_abyss_stone', 'abyss_stone_veined', 'stone', 'deepslate', 'clay']),
      weight: 1 + (next() % 50), maxLen: 1 + (next() % 8),
    })),
    minLen: 1 + (next() % 3), maxLen: 4 + (next() % 5), noise: pick(['surface.noises.cavePatch', 'surface.noises.strataOffset']), amp: next() % 13,
  });
  if (tree.kind !== 'sequence') return tree;
  const branches = tree.rules.map((b): Rule => {
    const depth = ruleLeaves(b).some((l) => l.conditions.some((c) => c.kind === 'stoneDepth'));
    if (depth) {
      switch (next() % 4) {
        case 1: return IF(cb('floor'), b);
        case 2: return IF(cb('ceiling'), b);
        case 3: return IF(cb('floor'), IF(cb('ceiling'), b));
        default: return b;
      }
    }
    switch (next() % 3) {
      case 1: return IF(cb('here'), b);
      case 2: return IF({ kind: 'not', if: cb('here') }, b);
      default: return b;
    }
  });
  if (next() % 2 === 0) {
    const leaf = next() % 2 === 0
      ? strata()
      : { kind: 'sequence', rules: [IF({ kind: 'stoneDepth', side: 'floor', offset: 1, addSurfaceDepth: false }, IF(cb('floor'), { kind: 'block', state: 'abyss_ash' })), strata()] } as Rule;
    branches.splice(next() % (branches.length + 1), 0, IF(cb('here'), leaf));
  }
  return { kind: 'sequence', rules: branches };
}
