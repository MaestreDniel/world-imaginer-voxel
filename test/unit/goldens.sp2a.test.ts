import { describe, expect, test } from 'vitest';
import { allGoldenKeys, computeAnyGolden, computeSp2aGolden, sp2aGoldenKeys } from '../../src/metrics/sp2aGoldens';
import { expectGolden } from '../harness/goldens';

test('20 unique SP2a keys: 2 point profiles, 1 sample, 16 tiles, 1 spawn', () => {
  const keys = sp2aGoldenKeys();
  expect(keys.length).toBe(20);
  expect(new Set(keys).size).toBe(20);
  expect(keys.filter((k) => k.startsWith('sp2a.tile.')).length).toBe(16);
  expect(allGoldenKeys().length).toBe(70); // 27 SP1 + 20 SP2a + 3 SP3a (SP3a spec §6.4) + 2 SP3b (SP3b spec §9) + 2 SP3c (SP3c spec §7) + 5 SP3e (SP3e spec §6) + 3 SP6a (SP6a spec §12.3) + 3 SP6b (SP6b spec §14.3) + 3 SP7a (SP7a spec §15.3) + 1 SP7e (SP7e spec §11) + 1 SP8b1 (SP8b1 spec §6)
  expect(() => computeSp2aGolden('sp2a.tile.biome.32')).toThrow(/unknown golden/);
  expect(() => computeSp2aGolden('sp2a.spawn.x')).toThrow(/unknown golden/);
  expect(computeAnyGolden('sp1.params')).toMatch(/^[0-9a-f]{16}$/);
});

describe('SP2a goldens', () => {
  test.each(sp2aGoldenKeys())('%s', (key) => {
    expectGolden(key, computeSp2aGolden(key));
  }, 60_000);
});
