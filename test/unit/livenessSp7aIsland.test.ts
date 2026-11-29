/**
 * U2's liveness tests (`src/metrics/liveness.ts`) for SP7a's island springs' leaf (its spec §3.3, §3.5, §13.7, Task 20;
 * the plan's Spec correction 5), split from `livenessSp7a.test.ts` by leaf group in SP7b Task 8's lever 8c (its spec §2).
 * In the `liveness` shard of CI's unit jobs (`.github/scripts/unitShards.mjs`); the verdict (`ISLAND_SPRING_VERDICT`,
 * which the full-tier audit in `livenessSp7a.test.ts` reads too) and the helpers are in `fixtures/livenessSp7a.ts`.
 */
import { describe, expect, test } from 'vitest';
import { SCHEMA } from '../../src/core/params/schema';
import { checkRegistry, prefixCovers, STAGES } from '../../src/core/stage/registry';
import { CAVE_SLOTS, caveColumn, caveSlotLeaves, islandSpringWitness, leafLiveness, u2Leaves } from '../../src/metrics/liveness';
import { resolveProfile } from '../../src/core/params/profiles';
import { seedFromInput } from '../../src/core/seed';
import { createGenContext } from '../../src/gen/context';
import { CTX, ISLAND_SPRING_LEAVES, columns, leaf } from './fixtures/liveness';
import { ISLAND_SPRING_VERDICT, springsAccepted } from './fixtures/livenessSp7a';

describe('the island springs\' leaves in U2 (SP7a spec §3.3, §3.5, §13.7; Task 20, Spec correction 5)', () => {
  test('the island springs leaf, a U2 leaf of the T stage (Terrain scope, D21), in no cave slot\'s acceptance', () => {
    expect(SCHEMA.leaves.filter((l) => l.path.startsWith('springs.island.')).map((l) => l.path)).toEqual([...ISLAND_SPRING_LEAVES]);
    const covered = new Set(u2Leaves().map((l) => l.path));
    const slotted = new Set(CAVE_SLOTS.flatMap((slot) => caveSlotLeaves(slot).map((l) => l.path)));
    for (const p of ISLAND_SPRING_LEAVES) {
      expect([p, covered.has(p), leaf(p).meta.scope, leaf(p).meta.stage, slotted.has(p)]).toEqual([p, true, 'terrain', 'terrain', false]);
      expect(STAGES.find((s) => s.params.some((q) => prefixCovers(q, p)))?.id).toBe('terrain');
    }
    expect(checkRegistry(SCHEMA, STAGES)).toEqual([]);
  });

  test('springs.island.tries is decided on the island witness: a floating_islands column whose springs step accepts an island spring at the defaults, where a step changes the T column', () => {
    const all = [...columns(), ...CAVE_SLOTS.map((slot) => caveColumn(CTX, slot)!)];
    const fi = createGenContext(seedFromInput('42'), resolveProfile('floating_islands'));
    const lines: string[] = [];
    for (const p of ISLAND_SPRING_LEAVES) {
      const r = leafLiveness(CTX, p, all);
      lines.push(`${p}: ${r.live ? 'live' : 'DEAD'} via ${r.via}`);
      const w = islandSpringWitness(CTX, p, all);
      lines.push(`${p}: witness ${w.via} (draws ${w.draws}, examined ${w.examined}, checks ${w.checks})`);
      expect([p, r.live, r.via]).toEqual([p, true, ISLAND_SPRING_VERDICT[p]]);
      expect([p, w.via]).toEqual([p, ISLAND_SPRING_VERDICT[p]]);
      expect(w.checks, p).toBeLessThanOrEqual(64);
      expect(w.examined, p).toBeLessThanOrEqual(2048);
      expect(w.draws, p).toBeLessThanOrEqual(65536);
      // The witness column's springs step on the floating_islands base accepts an island spring (re-derived).
      const [cx, cz] = w.via!.slice('island witness column ('.length, -1).split(', ').map(Number) as [number, number];
      expect(springsAccepted(fi, cx, cz, 1), p).toBeGreaterThan(0);
      // On the default base (islands off) the same column holds no island spring.
      expect(springsAccepted(CTX, cx, cz, 1), p).toBe(0);
    }
    console.log(`the island springs' leaves:\n${lines.join('\n')}`);
    expect(() => islandSpringWitness(CTX, 'springs.water.tries')).toThrow('not an island springs leaf');
  }, 600_000);
});

