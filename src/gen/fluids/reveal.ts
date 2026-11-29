/**
 * The natural reveal's gen side (SP7b spec §3.2-§3.5, D16-D19): which voxels a spring's flow adds and at which hop
 * the flow reaches each, computed in D from the proto only, so a revealed fall ends exactly in the generated state.
 * - **The springs** (§3.4, D18): found by their shape among D's proto source seeds (every spring is a seed, since its
 *   outlet is dry), with no change to T or its stage version: an `AIR` voxel with cave byte 0 holding exactly
 *   `WATER_SOURCE` or `LAVA_SOURCE` (no level, not falling), the voxels above and below not passable, exactly three
 *   horizontal sides not passable and the fourth (the outlet) passable with no proto fluid. These are the voxels T's
 *   `accepts` guarantees (`springs.ts`); aquifer lava is tagged, so untagged lava of that shape is always a spring.
 *   Two adjacent springs ("two-faced") fail the shape (their flow shows complete; `A5.adjacentSprings` counts them);
 *   an untagged notch of sky-open water of the same shape would be a false hit, measured by `F4.springFalseHits`.
 * - **Reads.** Every read is through `SettleSource` at world voxels inside its window (x0 ≤ x < x1, z0 ≤ z < z1,
 *   y −64 … 319); outside it a voxel is not passable and is never read, as the settle's reader (rulings R7).
 *   Passability is `isPassable` over `modes` (`FLUID_MODE`).
 * Follows the gen determinism rules; allocation-free.
 */
import { HEIGHT, MIN_Y } from '../../core/constants';
import { FLUID_LAVA, FLUID_WATER, NO_FLUID, packFluid } from '../../world/blocks/fluid';
import { isPassable } from '../../world/blocks/fluidRules';
import { AIR, FLUID_MODE } from '../../world/blocks/index';
import type { SettleSource } from './settle';

// Imported values are read through top-level aliases (hot modules: vitest turns an import binding into a getter).
const Y_MIN = MIN_Y;
const Y_SPAN = HEIGHT;
const Y_END = Y_MIN + Y_SPAN;
const AIR_STATE = AIR;
const MODES = FLUID_MODE;
const PASSABLE = isPassable;
const DRY_BYTE = NO_FLUID;
const WATER = FLUID_WATER;
const LAVA = FLUID_LAVA;
const pack = packFluid;
/** The two spring bytes: a still source of each type (level 0, not falling, settled). */
const WATER_SPRING = pack(WATER, 0, false, false);
const LAVA_SPRING = pack(LAVA, 0, false, false);
/** The horizontal sides in `FACES` order (N −z, E +x, S +z, W −x), as `springs.ts`' directions. */
const SIDE_DX = [0, 1, 0, -1] as const;
const SIDE_DZ = [-1, 0, 1, 0] as const;

/** Whether world voxel (x, y, z) is passable, false outside the window (never read there). */
function passableAt(src: SettleSource, modes: ArrayLike<number>, x: number, y: number, z: number): boolean {
  if (x < src.x0 || x >= src.x1 || z < src.z0 || z >= src.z1 || y < Y_MIN || y >= Y_END) return false;
  return PASSABLE(src.block(x, y, z), modes);
}

/**
 * The outlet's side 0-3 (`FACES` order N, E, S, W) when world voxel (x, y, z) is a spring by §3.4's shape, else −1:
 * block `AIR`, cave byte 0, proto fluid exactly `WATER_SOURCE` or `LAVA_SOURCE`, the voxels above and below not
 * passable, exactly three horizontal sides not passable and the fourth passable with no proto fluid. A voxel outside
 * `src`'s window is not a spring.
 */
export function springOutlet(src: SettleSource, x: number, y: number, z: number, modes: ArrayLike<number> = MODES): number {
  if (x < src.x0 || x >= src.x1 || z < src.z0 || z >= src.z1 || y < Y_MIN || y >= Y_END) return -1;
  if (src.block(x, y, z) !== AIR_STATE || src.cave(x, y, z) !== 0) return -1;
  const f = src.fluid(x, y, z);
  if (f !== WATER_SPRING && f !== LAVA_SPRING) return -1;
  if (passableAt(src, modes, x, y + 1, z) || passableAt(src, modes, x, y - 1, z)) return -1;
  let outlet = -1;
  for (let d = 0; d < 4; d++) {
    const ox = x + SIDE_DX[d]!;
    const oz = z + SIDE_DZ[d]!;
    if (!passableAt(src, modes, ox, y, oz)) continue;
    if (outlet >= 0 || src.fluid(ox, y, oz) !== DRY_BYTE) return -1;
    outlet = d;
  }
  return outlet;
}

/**
 * The seeds (settle-packed keys `((y + 64)·W + (z − z0))·W + (x − x0)`, W = x1 − x0, as `settleWindow`'s) that are
 * springs by `springOutlet`, ascending and each once, into `out`; returns their count. Allocation-free: `out` is sized
 * by the caller (a RangeError when it is too short).
 */
export function findSprings(src: SettleSource, seeds: Int32Array, nSeeds: number, out: Int32Array): number {
  const w = src.x1 - src.x0;
  let n = 0;
  for (let i = 0; i < nSeeds; i++) {
    const key = seeds[i]!;
    const x = src.x0 + (key % w);
    const z = src.z0 + (((key / w) | 0) % w);
    const y = Y_MIN + ((key / (w * w)) | 0);
    if (springOutlet(src, x, y, z) < 0) continue;
    // Insertion into the sorted prefix (springs are few: a window rarely holds more than a handful).
    let j = n;
    while (j > 0 && out[j - 1]! > key) j--;
    if (j > 0 && out[j - 1] === key) continue;
    if (n >= out.length) throw new RangeError(`findSprings: out holds ${out.length} springs, more were found`);
    for (let k = n; k > j; k--) out[k] = out[k - 1]!;
    out[j] = key;
    n++;
  }
  return n;
}
