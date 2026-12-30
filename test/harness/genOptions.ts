/**
 * The tests' side of the SP8b1 option (its spec §4.11; `GenOptions` in `src/gen/context.ts`): off, as CI runs, or all on
 * with `SP8B1=1`. `genOptionsSetup.ts` turns it on in every vitest project and `buildNodeTaskWorker` in every worker.
 * It imports types only: a setup file runs before every test file, and a `src` module it loaded would be loaded for
 * all of them, before their mocks. Task 23a deletes this file with the option.
 */
import type { GenOptions } from '../../src/gen/context';

export const SP8B1_ON: boolean = process.env.SP8B1 === '1';

/** The ambient options `SP8B1=1` sets, those of `GEN_OPTIONS_ON` (`regionHarness.test.ts` compares them), else null. */
export const SP8B1_AMBIENT: GenOptions | null = SP8B1_ON ? { ores: true, lavaLakes: true, contacts: true, ice: true } : null;

/** The expected value of a test whose world the option changes. */
export function pick<T>(off: T, on: T): T {
  return SP8B1_ON ? on : off;
}

/** The region cache header's features word: ores 1, lava lakes 2, contacts 4, ice 8. */
export function featuresOf(o: GenOptions): number {
  return (o.ores ? 1 : 0) | (o.lavaLakes ? 2 : 0) | (o.contacts ? 4 : 0) | (o.ice ? 8 : 0);
}

/** The goldens the option changes: `expectGolden` skips them under `SP8B1=1`. Task 23b records them again. */
export const SP8B1_GOLDENS: readonly string[] = [
  'sp3a.region.T.default', 'sp3a.region.T.large_biomes',
  'sp3e.region.T.amplified', 'sp3e.region.T.archipelago', 'sp3e.region.T.floating_islands',
  'sp6a.region.T.caves', 'sp6b.region.T.biomes', 'sp7a.region.D.water',
];
