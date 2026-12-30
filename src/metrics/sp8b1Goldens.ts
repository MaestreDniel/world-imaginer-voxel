/**
 * SP8b1 golden digest (SP8b1 spec §6), chained last into `allGoldenKeys`/`computeAnyGolden` (`sp2aGoldens.ts`), so the
 * unit tests, `?selftest=1` and `test/tools/goldensJsc.ts` all check it.
 * - `sp8b1.registry`: SP3a §6.4's registry byte stream over the 14 ores, states 71 to 84, a fixed range as
 *   `sp7e.registry`'s (`sp7eGoldens.ts`), so states appended later never change it.
 * Follows the core determinism rules (in `DET_FILES`, arch-tested). The value is hex64.
 */
import { REGISTRY } from '../world/blocks/index';
import type { BlockRegistry as BlockRegistryT } from '../world/blocks/registry';
import { registryStatesDigest } from './sp3aGoldens';

const REG = REGISTRY;
const STATES_DIGEST = registryStatesDigest;

/** The ores: states 71 to 84, seven in stone, then seven in deepslate (SP8b1 spec §4.3). */
const SP8B1_FIRST_STATE = 71;
const SP8B1_STATES = 14;

/** `sp8b1.registry`: SP3a §6.4's byte stream over states 71 to 84 of `reg`; a RangeError when it has fewer states. */
export function sp8b1RegistryDigest(reg: BlockRegistryT = REG): string {
  return STATES_DIGEST(reg, SP8B1_FIRST_STATE, SP8B1_STATES);
}

export function sp8b1GoldenKeys(): string[] {
  return ['sp8b1.registry'];
}

export function computeSp8b1Golden(key: string): string {
  if (key === 'sp8b1.registry') return sp8b1RegistryDigest();
  throw new Error(`unknown golden ${key}`);
}
