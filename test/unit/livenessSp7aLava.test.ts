/**
 * U2's liveness tests (`src/metrics/liveness.ts`) for SP7a's lava springs' leaves (its spec §3.4, §3.5, §13.7, Task 21;
 * the plan's Spec correction 5), split from `livenessSp7a.test.ts` by leaf group in SP7b Task 8's lever 8c (its spec §2).
 * In the `liveness` shard of CI's unit jobs (`.github/scripts/unitShards.mjs`, by the measured times); the verdicts
 * (`LAVA_SPRING_VERDICT`, which the full-tier audit in `livenessSp7a.test.ts` reads too) and the helpers are in
 * `fixtures/livenessSp7a.ts`.
 */
import { describe, expect, test } from 'vitest';
import { SCHEMA } from '../../src/core/params/schema';
import { checkRegistry, prefixCovers, STAGES } from '../../src/core/stage/registry';
import { CAVE_SLOTS, caveColumn, caveSlotLeaves, intendedClass, lavaSpringWitness, leafLiveness, u2Leaves } from '../../src/metrics/liveness';
import { CTX, ISLAND_SPRING_LEAVES, LAVA_SPRING_LEAVES, SPRING_LEAVES, U2_LEAVES, columns, leaf } from './fixtures/liveness';
import { LAVA_SPRING_VERDICT, springsAccepted } from './fixtures/livenessSp7a';

describe('the lava springs\' leaves in U2 (SP7a spec §3.4, §3.5, §13.7; Task 21, Spec correction 5)', () => {
  test('U2_LEAVES is 213: SP6b\'s 193, the 15 aquifer leaves, the 2 water, 1 island and 2 lava springs leaves, each lava leaf a U2 leaf of the T stage (Terrain scope, D21) meant for the cave class, in no cave slot\'s acceptance', () => {
    expect(SCHEMA.leaves.filter((l) => l.path.startsWith('springs.')).map((l) => l.path)).toEqual([...SPRING_LEAVES, ...ISLAND_SPRING_LEAVES, ...LAVA_SPRING_LEAVES]);
    const covered = new Set(u2Leaves().map((l) => l.path));
    expect([covered.size, U2_LEAVES]).toEqual([213, 213]);
    const slotted = new Set(CAVE_SLOTS.flatMap((slot) => caveSlotLeaves(slot).map((l) => l.path)));
    for (const p of LAVA_SPRING_LEAVES) {
      expect([p, covered.has(p), leaf(p).meta.scope, leaf(p).meta.stage, intendedClass(p), slotted.has(p)]).toEqual([p, true, 'terrain', 'terrain', 'cave', false]);
      expect(STAGES.find((s) => s.params.some((q) => prefixCovers(q, p)))?.id).toBe('terrain');
    }
    expect(checkRegistry(SCHEMA, STAGES)).toEqual([]);
  });

  test('each of the 2 is decided on the abyss witness: a column whose springs step accepts a lava spring at the defaults, where a step changes the T column', () => {
    const all = [...columns(), ...CAVE_SLOTS.map((slot) => caveColumn(CTX, slot)!)];
    const lines: string[] = [];
    for (const p of LAVA_SPRING_LEAVES) {
      const r = leafLiveness(CTX, p, all);
      lines.push(`${p}: ${r.live ? 'live' : 'DEAD'} via ${r.via}`);
      const w = lavaSpringWitness(CTX, p, all);
      lines.push(`${p}: witness ${w.via} (draws ${w.draws}, examined ${w.examined}, checks ${w.checks})`);
      expect([p, r.live, r.via]).toEqual([p, true, LAVA_SPRING_VERDICT[p]]);
      expect([p, w.via]).toEqual([p, LAVA_SPRING_VERDICT[p]]);
      expect(w.checks, p).toBeLessThanOrEqual(64);
      expect(w.examined, p).toBeLessThanOrEqual(1024);
      expect(w.draws, p).toBeLessThanOrEqual(32768);
      // The witness column's springs step accepts a lava spring at the defaults (re-derived).
      const [cx, cz] = w.via!.slice('abyss witness column ('.length, -1).split(', ').map(Number) as [number, number];
      expect(springsAccepted(CTX, cx, cz, 2), p).toBeGreaterThan(0);
    }
    console.log(`the lava springs' leaves:\n${lines.join('\n')}`);
    expect(() => lavaSpringWitness(CTX, 'springs.water.tries')).toThrow('not a lava springs leaf');
  }, 600_000);
});

