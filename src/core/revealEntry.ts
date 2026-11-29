/**
 * The reveal table's entry (SP7b spec §3.5, D19), shared by gen (D's arrival BFS), the store, the mesher and the
 * manager: a u32 with the column voxel index (y + 64)·256 + z·16 + x in bits 0-16, the arrival hop in bits 17-26 and
 * the spring column's 3 × 3 offset (dx + 1) + 3·(dz + 1) in bits 27-30; bit 31 (`REVEAL_SPILL_BIT`, D31's spill mark)
 * is never read by the field readers, so a marked entry reads as an unmarked one. The header's link mask holds the
 * unordered pair (i < j) of offsets at bit `revealPairBit(i, j)`. Pure.
 */
import { REVEAL_HOP_BITS, REVEAL_HOP_SHIFT, REVEAL_INDEX_BITS, REVEAL_OFFSET_SHIFT } from './constants';

const INDEX_MASK = (1 << REVEAL_INDEX_BITS) - 1;
const HOP_MASK = (1 << REVEAL_HOP_BITS) - 1;
const OFFSET_MASK = 15;
/** The 3 × 3's offsets 0 … 8 and the column's voxels 0 … 98,303. */
const OFFSETS = 9;
const COLUMN_VOXELS = 98304;

/** The entry of column voxel `index` (0 … 98,303) at `hop` (0 … 1,023) from the spring column at `offset` (0 … 8). */
export function packRevealEntry(index: number, hop: number, offset: number): number {
  if (!(index >= 0 && index < COLUMN_VOXELS && hop >= 0 && hop <= HOP_MASK && offset >= 0 && offset < OFFSETS)) {
    throw new RangeError(`packRevealEntry: index ${index}, hop ${hop} or offset ${offset} out of range`);
  }
  return (index | (hop << REVEAL_HOP_SHIFT) | (offset << REVEAL_OFFSET_SHIFT)) >>> 0;
}

/** The entry's column voxel index: `e & 0x1FFFF`. */
export function revealEntryIndex(e: number): number { return e & INDEX_MASK; }
/** The entry's arrival hop: `(e >>> 17) & 0x3FF`. */
export function revealEntryHop(e: number): number { return (e >>> REVEAL_HOP_SHIFT) & HOP_MASK; }
/** The entry's spring column offset: `(e >>> 27) & 15`. */
export function revealEntryOffset(e: number): number { return (e >>> REVEAL_OFFSET_SHIFT) & OFFSET_MASK; }

/** The link mask's bit of the offset pair i < j (0 … 8): i·9 − i·(i + 1)/2 + (j − i − 1), 0 … 35. */
export function revealPairBit(i: number, j: number): number {
  if (!(i >= 0 && i < j && j < OFFSETS)) throw new RangeError(`revealPairBit: needs 0 ≤ i < j ≤ 8, got ${i}, ${j}`);
  return i * OFFSETS - ((i * (i + 1)) >> 1) + (j - i - 1);
}

/** The 3 × 3 offset of the column (cx + dx, cz + dz) seen from (cx, cz), dx and dz in −1 … 1: (dx + 1) + 3·(dz + 1). */
export function revealOffsetOf(dx: number, dz: number): number { return (dx + 1) + 3 * (dz + 1); }
