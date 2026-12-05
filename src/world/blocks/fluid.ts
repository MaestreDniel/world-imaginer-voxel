/**
 * The fluid byte (SP3a spec §2.1, frozen): bits 0-2 level (0 = source … 7), bit 3 falling, bits 4-5 type (0 none,
 * 1 water, 2 lava), bit 6 unsettled, bit 7 finite (SP7c spec §2.2, D16): set only on water the sim or a user edit writes
 * as finite; generation never sets it; every reader but the sim ignores it. A pure fluid voxel is `air` plus a fluid
 * byte; the fluid byte of a waterlogged block is its waterlogging.
 */

export const FLUID_NONE = 0;
export const FLUID_WATER = 1;
export const FLUID_LAVA = 2;
/** The byte of a voxel without fluid. */
export const NO_FLUID = 0;
/** A still water source: type water, level 0, not falling, settled. */
export const WATER_SOURCE = 16;
/** A still lava source: type lava, level 0, not falling, settled (SP5a's lava bucket). */
export const LAVA_SOURCE = 32;
/** Bit 7, the finite flag (SP7c spec §2.2, D16). */
export const FLUID_FINITE = 128;

/** Packs the fields; each is masked to its width (type 2 bits, level 3 bits). */
export const packFluid = (type: number, level: number, falling = false, unsettled = false, finite = false): number =>
  (level & 7) | (falling ? 8 : 0) | ((type & 3) << 4) | (unsettled ? 64 : 0) | (finite ? FLUID_FINITE : 0);
/** Level: 0 = source, 1 … 7 flowing. */
export const fluidLevel = (b: number): number => b & 7;
export const fluidFalling = (b: number): boolean => (b & 8) !== 0;
/** Type: 0 none, 1 water, 2 lava. */
export const fluidType = (b: number): number => (b >> 4) & 3;
export const fluidUnsettled = (b: number): boolean => (b & 64) !== 0;
/** True when the voxel holds a fluid (type ≠ 0). */
export const hasFluid = (b: number): boolean => (b & 48) !== 0;
/** True when bit 7, the finite flag, is set (SP7c spec §2.2). */
export const fluidFinite = (b: number): boolean => (b & FLUID_FINITE) !== 0;
/** True unless bit 7 is set on a byte whose type is not water: the validators' rule (SP7c spec §2.2, D37). */
export const fluidFlagOk = (b: number): boolean => (b & FLUID_FINITE) === 0 || fluidType(b) === FLUID_WATER;
/** The volume in eighths (SP7c spec §2.1, D15): 8 − level on a fluid byte, 0 without fluid. */
export const volumeOf = (b: number): number => (hasFluid(b) ? 8 - (b & 7) : 0);
/** `b` holding `n` eighths, n 1 … 8 (level 8 − n), its other bits kept; an empty voxel is written `NO_FLUID`. */
export const withVolume = (b: number, n: number): number => (b & ~7) | (8 - n);
