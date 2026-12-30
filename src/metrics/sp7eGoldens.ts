/**
 * SP7e golden digest (SP7e spec §11), chained into `allGoldenKeys`/`computeAnyGolden` (`sp2aGoldens.ts`) before SP8b1's,
 * so the unit tests, `?selftest=1` and `test/tools/goldensJsc.ts` all check it.
 * - `sp7e.registry`: SP3a §6.4's registry byte stream over obsidian, state 65, a fixed range as `sp6b.registry`'s
 *   (`sp6bGoldens.ts`), so states appended later never change it.
 * Follows the core determinism rules (in `DET_FILES`, arch-tested). The value is hex64.
 */
import { REGISTRY } from '../world/blocks/index';
import type { BlockRegistry as BlockRegistryT } from '../world/blocks/registry';
import { registryStatesDigest } from './sp3aGoldens';

const REG = REGISTRY;
const STATES_DIGEST = registryStatesDigest;

/** Obsidian: state 65 (SP7e spec §11). */
const SP7E_FIRST_STATE = 65;
const SP7E_STATES = 1;

/** `sp7e.registry`: SP3a §6.4's byte stream over state 65 of `reg`; a RangeError when it has fewer states. */
export function sp7eRegistryDigest(reg: BlockRegistryT = REG): string {
  return STATES_DIGEST(reg, SP7E_FIRST_STATE, SP7E_STATES);
}

export function sp7eGoldenKeys(): string[] {
  return ['sp7e.registry'];
}

export function computeSp7eGolden(key: string): string {
  if (key === 'sp7e.registry') return sp7eRegistryDigest();
  throw new Error(`unknown golden ${key}`);
}
