/**
 * Where a block stands decides its look (SP8a spec §4.3): the variant and the quarter turn of its tile, the shift of a
 * crossed plant, and the slow variation of the ground's brightness. All of it repeats every `PLACEMENT_PERIOD` blocks,
 * as the origin the shader gets does. The shader's own copy is generated from `HASH_M1` and `HASH_M2`.
 */

/** Blocks after which every look repeats, on each axis. */
export const PLACEMENT_PERIOD = 1024;
const WRAP = PLACEMENT_PERIOD - 1;

export const HASH_M1 = 0x7feb352d;
export const HASH_M2 = 0x846ca68b;

/** Blocks a cell of the slow variation, and cells a period. */
const SLOW_CELL = 64;
const SLOW_CELLS = PLACEMENT_PERIOD / SLOW_CELL;
/** The slow variation's own height in the hash; `crossShift` takes 0. */
const SLOW_Y = 512;

/** A u32 of the block's coordinates, each taken & 1023. */
export function cellHash(x: number, y: number, z: number): number {
  let h = (x & WRAP) | (y & WRAP) << 10 | (z & WRAP) << 20;
  h ^= h >>> 16;
  h = Math.imul(h, HASH_M1);
  h ^= h >>> 15;
  h = Math.imul(h, HASH_M2);
  h ^= h >>> 16;
  return h >>> 0;
}

/** The variant, 0 … variants − 1, from the hash's low half. */
export function variantOf(h: number, variants: number): number {
  return ((h & 0xffff) * variants) >>> 16;
}

/** The quarter turns, 0 … 3, from the hash's top two bits. */
export function turnsOf(h: number): number {
  return h >>> 30;
}

/** Writes how far a crossed plant stands from its block's middle: [dx, dz], each −1/4 … 1/4. */
export function crossShift(x: number, z: number, out: Float64Array): void {
  const h = cellHash(x, 0, z);
  out[0] = ((h & 255) / 255 - 0.5) / 2;
  out[1] = (((h >>> 8) & 255) / 255 - 0.5) / 2;
}

/** A corner of the slow variation's lattice, −1 … 1. */
function slowCorner(i: number, j: number): number {
  return (cellHash(i % SLOW_CELLS, SLOW_Y, j % SLOW_CELLS) & 255) / 127.5 - 1;
}

/** The ground's slow variation at a block column, as a byte: 128 is none, 1 the darkest and 255 the lightest. */
export function slowVariation(x: number, z: number): number {
  const fx = (x & WRAP) / SLOW_CELL, fz = (z & WRAP) / SLOW_CELL;
  const i = Math.floor(fx), j = Math.floor(fz);
  const tx = fx - i, tz = fz - j;
  const u = tx * tx * (3 - 2 * tx), v = tz * tz * (3 - 2 * tz);
  const north = slowCorner(i, j) * (1 - u) + slowCorner(i + 1, j) * u;
  const south = slowCorner(i, j + 1) * (1 - u) + slowCorner(i + 1, j + 1) * u;
  return 128 + Math.round(127 * (north * (1 - v) + south * v));
}
