/**
 * The runtime fluid reader (SP7c spec §3.1, D18), owned by the sim worker: a `FluidRuleReader` over the current world
 * (the store's final sets), so `ruleOffers` and `nearestDropDirsFor` (`world/blocks/fluidRules.ts`) run unchanged, "its
 * single step is the SP7a spec §4.1's" (M:2013).
 * - **`passable`** reads the current block: false where the value is −1 (a column not Published, outside the store),
 *   else `isPassable(state, modes)`.
 * - **`protoFluid`** answers **the generated proto as it still stands** (`standingProto`): the proto byte where x is a
 *   proto fluid voxel whose current fluid byte, bit 7 masked, is still its generated fluid byte (Spec correction 7: a
 *   lake voxel refilled to 8/8 holds 144 with its entry removed, D16, and reads 16 after a reload, so both read as the
 *   lake's own source; a waterlogging block placed in the sea keeps its source standing). Every other voxel answers
 *   `NO_FLUID`: flows, falls, sources the settle or the sim formed, user water, proto water that drained or changed,
 *   lava flows, every voxel that is not passable (the settle's window reader's rule), and one that generation turned to
 *   rock where water met lava (SP8b1 spec §4.5), so digging that rock brings no source back. So an untouched world reads
 *   exactly as the settle read it, and no water the sim or a user makes is ever a source for the rules; standing proto
 *   lava answers its byte, which water's rules read as `block` (D11).
 * - **`nibble`** is 0: no rule reads it since the abyss stop was withdrawn (rulings R23).
 */
import { FLUID_FINITE, NO_FLUID } from '../world/blocks/fluid';
import { isPassable, type FluidRuleReader } from '../world/blocks/fluidRules';
import { FLUID_MODE } from '../world/blocks/index';

// Imported values are read through top-level aliases (hot module: vitest turns an import binding into a getter).
const PASSABLE = isPassable;
const MODES = FLUID_MODE;
const FINITE = FLUID_FINITE;
const DRY = NO_FLUID;

/** The world the sim reads, at world voxels. */
export interface SimAccess {
  /** Whether column (cx, cz) is Published (its final sets readable). */
  published(cx: number, cz: number): boolean;
  /** The current value, `state << 8 | fluid`; −1 when the column is not Published. */
  value(x: number, y: number, z: number): number;
  /** The retained proto's fluid byte; −1 without a proto. */
  protoFluid(x: number, y: number, z: number): number;
  /** The value as generated, `state << 8 | fluid`, ice read as the water it froze (`underIce`); −1 without a proto. */
  generated(x: number, y: number, z: number): number;
  /**
   * Optional (rulings R35: the drain map's grids read a column's layer at once): column (cx, cz)'s 256 voxels at layer
   * y, `generated`'s answers, into `out[at + lz·16 + lx]`.
   */
  generatedLayer?(cx: number, cz: number, y: number, out: Int32Array, at: number): void;
  /** Optional (rulings R35): whether column (cx, cz) holds its proto, as `protoFluid(16cx, −64, 16cz) ≥ 0` answers. */
  hasProto?(cx: number, cz: number): boolean;
  /**
   * Optional (SP7e spec §6.2: an edit batch looks at whole sections first): whether section sy (0 … 23, y −64 + 16·sy) of
   * column (cx, cz) holds no fluid at all as `value` reads it, a column not Published included. False only means that it
   * may hold some; absent: not known.
   */
  fluidFree?(cx: number, cz: number, sy: number): boolean;
}

/**
 * The world's values at the tick's start (§4.3); −1 as `SimAccess.value`. `layerAt`, when given, reads column (cx,
 * cz)'s 256 voxels at layer y at once, `valueAt`'s answers, into `out[at + lz·16 + lx]`.
 */
export interface StartView {
  valueAt(x: number, y: number, z: number): number;
  layerAt?(cx: number, cz: number, y: number, out: Int32Array, at: number): void;
}

/**
 * The proto byte of (x, y, z) when it still stands in value `v` (§3.1, Spec correction 7): the proto fluid byte p when
 * p > 0 and v's fluid byte with bit 7 masked equals the generated fluid byte; else `NO_FLUID` (v −1, no proto, a
 * voxel without proto fluid, or a fluid byte that changed). Under generated contact rock it never stands, dug or not
 * (SP8b1 spec §4.5): the dry byte of the dug voxel is the generated one.
 */
export function standingProto(a: SimAccess, v: number, x: number, y: number, z: number): number {
  if (v < 0) return DRY;
  const p = a.protoFluid(x, y, z);
  if (p <= 0) return DRY;
  const g = a.generated(x, y, z);
  if (g < 0 || !PASSABLE(g >>> 8, MODES)) return DRY;
  return ((v & 0xFF) & ~FINITE) === (g & 0xFF) ? p : DRY;
}

/** The runtime reader: a `FluidRuleReader` over `SimAccess`. */
class Reader implements FluidRuleReader {
  readonly a: SimAccess;
  readonly modes: ArrayLike<number>;

  constructor(a: SimAccess, modes: ArrayLike<number>) {
    this.a = a;
    this.modes = modes;
  }

  passable(x: number, y: number, z: number): boolean {
    const v = this.a.value(x, y, z);
    return v >= 0 && PASSABLE(v >> 8, this.modes);
  }

  protoFluid(x: number, y: number, z: number): number {
    const v = this.a.value(x, y, z);
    if (v < 0 || !PASSABLE(v >> 8, this.modes)) return DRY;
    return standingProto(this.a, v, x, y, z);
  }

  nibble(): number { return 0; }
}

/** A runtime reader over `a`, its blocks read through `modes`. */
export function createSimReader(a: SimAccess, modes: ArrayLike<number> = FLUID_MODE): FluidRuleReader {
  return new Reader(a, modes);
}
