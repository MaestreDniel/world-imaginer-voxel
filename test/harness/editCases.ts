import type { Edit } from '../../src/sim/edits';
import { NO_FLUID } from '../../src/world/blocks/fluid';
import { REGISTRY } from '../../src/world/blocks/index';
import type { VoxelStore } from '../../src/world/store/store';

/**
 * What `edit.metric.ts` (L3) and `editSession.metric.ts` (E5's session part) share (SP8b1 spec §8 split the file): a
 * voxel's value and its read, one edit, the wall torches and the ladders by facing, and the length of a problem list.
 */

/** The problems listed per part. */
export const PROBLEMS = 20;

export const now = (): number => performance.now();
export const val = (state: number, fluid = NO_FLUID): number => (state << 8) | fluid;
export const valueAt = (s: VoxelStore, x: number, y: number, z: number): number => val(s.blockAt(x, y, z), s.fluidAt(x, y, z));
export const set = (x: number, y: number, z: number, value: number, expectV: number): Edit => ({ x, y, z, op: 'set', value, expect: expectV });
const facings = (type: string): number[] => ['north', 'south', 'east', 'west'].map((f) => REGISTRY.parseStateKey(`${type}[facing=${f}]`));
export const WALL_TORCHES = facings('wall_torch');
export const LADDERS = facings('ladder');
