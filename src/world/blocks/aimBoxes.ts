/**
 * The box a block is aimed at by (SP8a spec §4.6), for the raycast (`player/raycast.ts`) and the outline
 * (`render/selection.ts`): a `SHAPE` box state's provisional box, or a crossed plant's, 6/8 wide and moved as the plant
 * is drawn (`crossShift`). Every other state is aimed at by its whole cell and has no box here.
 */
import { crossShift } from '../../core/placement';
import { REGISTRY } from './index';
import { SHAPE_BOX, SHAPE_CROSS } from './kinds';
import { boxOf } from './provisionalBoxes';
import { MAX_STATES } from './registry';

const REG = REGISTRY;
const SHAPE = REG.SHAPE;
const BOX = SHAPE_BOX;
const CROSS = SHAPE_CROSS;
const STATES = MAX_STATES;
const BOX_OF = boxOf;
const SHIFT = crossShift;

/** Each plant's height in eighths of a block. */
const HEIGHTS: Readonly<Record<string, number>> = { short_grass: 7, fern: 7, dandelion: 8, poppy: 8 };

/** Per state: a crossed plant's height in eighths, 0 for every other state. Never written after the build. */
export const CROSS_HEIGHT = new Uint8Array(STATES);

for (let s = 0; s < REG.stateCount; s++) {
  if (SHAPE[s] !== CROSS) continue;
  const height = HEIGHTS[REG.typeName(REG.STATE_TYPE[s]!)];
  if (height === undefined) throw new Error(`aimBoxes: ${REG.stateKey(s)} is SHAPE cross without a height`);
  CROSS_HEIGHT[s] = height;
}

/** `boxOf`'s output and `crossShift`'s. */
const eighths = new Uint8Array(6);
const shift = new Float64Array(2);

/**
 * Writes the box of `state` in the block column (x, z) into `out` (x0, y0, z0, x1, y1, z1 in eighths of a block, from
 * the voxel's corner) and returns true, or returns false and leaves `out` alone when the state has none. A plant's box
 * may reach 1/8 of a block out of its voxel. Allocates nothing.
 */
export function aimBox(state: number, x: number, z: number, out: Float64Array): boolean {
  const shape = SHAPE[state];
  // Cubes, the common case, leave here.
  if (shape !== CROSS && shape !== BOX) return false;
  if (shape === CROSS) {
    SHIFT(x, z, shift);
    const dx = 8 * shift[0]!;
    const dz = 8 * shift[1]!;
    out[0] = 1 + dx;
    out[1] = 0;
    out[2] = 1 + dz;
    out[3] = 7 + dx;
    out[4] = CROSS_HEIGHT[state]!;
    out[5] = 7 + dz;
    return true;
  }
  if (!BOX_OF(state, eighths)) return false;
  for (let i = 0; i < 6; i++) out[i] = eighths[i]!;
  return true;
}
