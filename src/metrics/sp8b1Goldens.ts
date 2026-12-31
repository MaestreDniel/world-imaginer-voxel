/**
 * SP8b1 golden digests (SP8b1 spec §6), chained last into `allGoldenKeys`/`computeAnyGolden` (`sp2aGoldens.ts`), so the
 * unit tests, `?selftest=1` and `test/tools/goldensJsc.ts` all check it.
 * - `sp8b1.registry`: SP3a §6.4's registry byte stream over the 14 ores, states 71 to 84, a fixed range as
 *   `sp7e.registry`'s (`sp7eGoldens.ts`), so states appended later never change it.
 * - `sp8b1.region.D`: D's final blocks and fluid over the three windows of `SP8B1_D_WINDOWS`, world seed '42', default
 *   profile, every step of SP8b1 on: ice, rock where water met lava, and a lava lake, with ore veins across chunk borders
 *   (`goldens.sp8b1.test.ts` checks that they hold them). Each window's interior plus `SETTLE_RADIUS` rings is generated
 *   to T on a fresh `ArrayBuffer` store of its own, the interior decorated (`genRegionDInProcess`), and the digest is the
 *   FNV-1a 64 of the windows' `finalBlocksHash`es in order, each as two u32 little-endian, low word first. It can be
 *   computed, but it is not in `sp8b1GoldenKeys` until the switch-on (Task 23b) records it.
 * Follows the core determinism rules (in `DET_FILES`, arch-tested). Every value is hex64.
 */
import { SETTLE_RADIUS } from '../core/constants';
import { createFnv64, hex64 } from '../core/hash';
import { resolveProfile } from '../core/params/profiles';
import { seedFromInput } from '../core/seed';
import { createGenContext, GEN_OPTIONS_ON } from '../gen/context';
import { REGISTRY } from '../world/blocks/index';
import type { BlockRegistry as BlockRegistryT } from '../world/blocks/registry';
import { createStore } from '../world/store/store';
import { finalBlocksHash, genRegionDInProcess } from './region';
import { registryStatesDigest } from './sp3aGoldens';

const REG = REGISTRY;
const STATES_DIGEST = registryStatesDigest;
const CREATE_FNV = createFnv64;
const HEX64 = hex64;
const RESOLVE = resolveProfile;
const SEED = seedFromInput;
const CREATE_CTX = createGenContext;
const ALL_ON = GEN_OPTIONS_ON;
const CREATE_STORE = createStore;
const GEN_REGION_D = genRegionDInProcess;
const FINAL_BLOCKS_HASH = finalBlocksHash;
const R = SETTLE_RADIUS;

/** The ores: states 71 to 84, seven in stone, then seven in deepslate (SP8b1 spec §4.3). */
const SP8B1_FIRST_STATE = 71;
const SP8B1_STATES = 14;

/** `sp8b1.registry`: SP3a §6.4's byte stream over states 71 to 84 of `reg`; a RangeError when it has fewer states. */
export function sp8b1RegistryDigest(reg: BlockRegistryT = REG): string {
  return STATES_DIGEST(reg, SP8B1_FIRST_STATE, SP8B1_STATES);
}

/**
 * `sp8b1.region.D`'s windows, seed '42', default profile: the first chunk of each 2 × 2 interior. A frozen sea; contact
 * rock; and a lava lake in the window's first chunk, the nearest one to the origin (rings r, then cz, then cx: the 111th
 * chunk whose `lavaLakeDraw` is under the greatest of `LAVA_LAKE_CHANCE`, the first where T lays a lake, of 36 lava voxels).
 */
export const SP8B1_D_WINDOWS: ReadonlyArray<readonly [cx: number, cz: number]> = Object.freeze([
  [170, -185], [-191, -109], [-19, 0],
] as const);
/** The side of a window's interior, in chunks (`SETTLE_RADIUS` rings of T around it). */
const D_INTERIOR = 2;
const MiB = 1048576;

/** `sp8b1.region.D` (module comment). */
export function regionDBlocksDigest(): string {
  const ctx = CREATE_CTX(SEED('42'), RESOLVE('default'), ALL_ON);
  const fnv = CREATE_FNV();
  for (const [cx0, cz0] of SP8B1_D_WINDOWS) {
    const store = CREATE_STORE({ shared: false, maxBlockBytes: 32 * MiB, maxByteBytes: 16 * MiB });
    GEN_REGION_D(store, ctx, cx0 - R, cz0 - R, D_INTERIOR + 2 * R, D_INTERIOR + 2 * R);
    const [lo, hi] = FINAL_BLOCKS_HASH(store, cx0, cz0, D_INTERIOR, D_INTERIOR);
    fnv.updateU32LE(lo).updateU32LE(hi);
  }
  return HEX64(fnv.digest());
}

export function sp8b1GoldenKeys(): string[] {
  return ['sp8b1.registry'];
}

export function computeSp8b1Golden(key: string): string {
  if (key === 'sp8b1.registry') return sp8b1RegistryDigest();
  if (key === 'sp8b1.region.D') return regionDBlocksDigest();
  throw new Error(`unknown golden ${key}`);
}
