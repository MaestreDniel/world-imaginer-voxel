/**
 * What a current does to a body (SP7e spec §8): the push of the water voxels it touches, a vector at most one unit long
 * that the walk scales. A voxel that falls pushes straight down. One at level 0 (the sea, rivers, lakes) does not push.
 * Any other pushes down its levels: over the 4 sides, the difference in eighths (this voxel minus the side) along each
 * side holding water that does not fall, and this voxel's whole volume along a dry open side with water right below it
 * (the lip of a fall); the sum is made one unit long. Small water (bit 7 on this voxel) counts either only from
 * `SMALL_MIN_DIFF` on, so a pond at rest, whose voxels differ by 1 at most where they can share, almost never pushes.
 * The exception is small water that rests uneven (rulings R45): 2 eighths or more at a dry lip, or beside water that
 * differs by 2 or more.
 *
 * Lava counts as no water. A side in an unpublished column (−1 from `blockAt`) counts nothing.
 */
import type { VoxelReader } from './physics';
import { FLUID_WATER, fluidFalling, fluidFinite, fluidLevel, fluidType, hasFluid } from '../world/blocks/fluid';
import { isPassable } from '../world/blocks/fluidRules';

// Imported values are read through top-level aliases (hot modules: vitest turns an import binding into a getter).
const WATER = FLUID_WATER;
const isFalling = fluidFalling;
const isSmall = fluidFinite;
const levelOf = fluidLevel;
const typeOf = fluidType;
const holdsFluid = hasFluid;
const PASSABLE = isPassable;

/** The least difference in eighths, either way, that small water counts; at a lip, the least volume. */
const SMALL_MIN_DIFF = 2;
/** The horizontal sides: N −z, E +x, S +z, W −x. */
const SIDE_DX = [0, 1, 0, -1] as const;
const SIDE_DZ = [-1, 0, 1, 0] as const;

/**
 * What the side (sx, y, sz) of a water voxel of `volume` eighths counts, in eighths along that side: positive pushes
 * toward it, negative away from it. `small` is the voxel's bit 7.
 */
function sideEighths(r: VoxelReader, sx: number, y: number, sz: number, volume: number, small: boolean): number {
  const b = r.fluidAt(sx, y, sz);
  if (holdsFluid(b)) {
    if (typeOf(b) !== WATER || isFalling(b)) return 0;
    const diff = volume - (8 - levelOf(b));
    return small && diff < SMALL_MIN_DIFF && diff > -SMALL_MIN_DIFF ? 0 : diff;
  }
  // A lip is a difference too: a film of 1 eighth rests on full water beside a dry voxel (spec §8, "Small water").
  if (small && volume < SMALL_MIN_DIFF) return 0;
  const s = r.blockAt(sx, y, sz);
  return s >= 0 && PASSABLE(s) && typeOf(r.fluidAt(sx, y - 1, sz)) === WATER ? volume : 0;
}

/**
 * The mean push of the water over the voxels x0 … x1, y0 … y1, z0 … z1 (both ends included) into `out[0..2]`: at most
 * one unit long, 0 without water. Returns the number of water voxels. Allocates nothing.
 */
export function currentInto(r: VoxelReader, x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, out: Float64Array): number {
  out[0] = 0;
  out[1] = 0;
  out[2] = 0;
  let count = 0;
  for (let y = y0; y <= y1; y++) {
    for (let z = z0; z <= z1; z++) {
      for (let x = x0; x <= x1; x++) {
        const b = r.fluidAt(x, y, z);
        if (typeOf(b) !== WATER) continue;
        count++;
        if (isFalling(b)) {
          out[1]! -= 1;
          continue;
        }
        const level = levelOf(b);
        if (level === 0) continue;
        const small = isSmall(b);
        let dx = 0;
        let dz = 0;
        for (let i = 0; i < 4; i++) {
          const n = sideEighths(r, x + SIDE_DX[i]!, y, z + SIDE_DZ[i]!, 8 - level, small);
          dx += n * SIDE_DX[i]!;
          dz += n * SIDE_DZ[i]!;
        }
        if (dx === 0 && dz === 0) continue;
        const len = Math.sqrt(dx * dx + dz * dz);
        out[0]! += dx / len;
        out[2]! += dz / len;
      }
    }
  }
  if (count > 1) {
    out[0]! /= count;
    out[1]! /= count;
    out[2]! /= count;
  }
  return count;
}
