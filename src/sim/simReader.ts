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
 *   lava flows, and every voxel that is not passable (the settle's window reader's rule). So an untouched world reads
 *   exactly as the settle read it, and no water the sim or a user makes is ever a source for the rules; standing proto
 *   lava answers its byte, which water's rules read as `block` (D11).
 * - **`nibble`** is 0: no rule reads it since the abyss stop was withdrawn (rulings R23).
 * - **The tick's start** (§4.3): `bind(start)` makes every read answer the start-of-tick values (`StartView`), so the
 *   permanent derivation does not depend on the pop order; `bind(null)` reads the current values again. One reader is
 *   bound per tick and allocates nothing.
 */
import { FLUID_FINITE, NO_FLUID } from '../world/blocks/fluid';
import { isPassable, type FluidRuleReader } from '../world/blocks/fluidRules';
import { FLUID_MODE } from '../world/blocks/index';

// Imported values are read through top-level aliases (hot module: vitest turns an import binding into a getter).
const PASSABLE = isPassable;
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
  /** The value as generated, `state << 8 | fluid`; −1 without a proto. */
  generated(x: number, y: number, z: number): number;
  /**
   * The voxel's DiffStore entry, `NO_ENTRY` (`sim/diffStore.ts`) when none. The store-backed access answers the
   * committed DiffStore, as at the tick's start (a tick's entries are recorded at its commit); the harness's `SimWorld`
   * applies §2.2's rule to the current value, in-tick writes included. No sim code reads it inside a tick.
   */
  entry(x: number, y: number, z: number): number;
  /**
   * Optional (rulings R35: the drain map's grids read a column's layer at once): column (cx, cz)'s 256 voxels at layer
   * y, `generated`'s answers, into `out[at + lz·16 + lx]`.
   */
  generatedLayer?(cx: number, cz: number, y: number, out: Int32Array, at: number): void;
  /** Optional (rulings R35): whether column (cx, cz) holds its proto, as `protoFluid(16cx, −64, 16cz) ≥ 0` answers. */
  hasProto?(cx: number, cz: number): boolean;
  /** Optional (rulings R35): column (cx, cz)'s 256 voxels at layer y, `protoFluid`'s answers, into `out[at + lz·16 + lx]`. */
  protoFluidLayer?(cx: number, cz: number, y: number, out: Int32Array, at: number): void;
}

/**
 * The world's values at the tick's start (§4.3); −1 as `SimAccess.value`. `layerAt`, when given, reads column (cx,
 * cz)'s 256 voxels at layer y at once, `valueAt`'s answers, into `out[at + lz·16 + lx]`.
 */
export interface StartView {
  valueAt(x: number, y: number, z: number): number;
  layerAt?(cx: number, cz: number, y: number, out: Int32Array, at: number): void;
}

/** The runtime reader: a `FluidRuleReader` over `SimAccess`, bound per tick to the start view or to the current world. */
export interface SimReader extends FluidRuleReader {
  /** Reads `start` from now on; null reads the current world. */
  bind(start: StartView | null): void;
}

/**
 * The proto byte of (x, y, z) when it still stands in value `v` (§3.1, Spec correction 7): the proto fluid byte p when
 * p > 0 and v's fluid byte with bit 7 masked equals the generated fluid byte; else `NO_FLUID` (v −1, no proto, a
 * voxel without proto fluid, or a fluid byte that changed).
 */
export function standingProto(a: SimAccess, v: number, x: number, y: number, z: number): number {
  if (v < 0) return DRY;
  const p = a.protoFluid(x, y, z);
  if (p <= 0) return DRY;
  const g = a.generated(x, y, z);
  return g >= 0 && ((v & 0xFF) & ~FINITE) === (g & 0xFF) ? p : DRY;
}

/** The reader behind `SimReader`. */
class Reader implements SimReader {
  readonly a: SimAccess;
  readonly modes: ArrayLike<number>;
  start: StartView | null;

  constructor(a: SimAccess, start: StartView | null, modes: ArrayLike<number>) {
    this.a = a;
    this.start = start;
    this.modes = modes;
  }

  bind(start: StartView | null): void { this.start = start; }

  private valueOf(x: number, y: number, z: number): number {
    return this.start !== null ? this.start.valueAt(x, y, z) : this.a.value(x, y, z);
  }

  passable(x: number, y: number, z: number): boolean {
    const v = this.valueOf(x, y, z);
    return v >= 0 && PASSABLE(v >> 8, this.modes);
  }

  protoFluid(x: number, y: number, z: number): number {
    const v = this.valueOf(x, y, z);
    if (v < 0 || !PASSABLE(v >> 8, this.modes)) return DRY;
    return standingProto(this.a, v, x, y, z);
  }

  nibble(): number { return 0; }
}

/** A runtime reader over `a`, reading `start` (null: the current world) through `modes`. */
export function createSimReader(a: SimAccess, start: StartView | null = null, modes: ArrayLike<number> = FLUID_MODE): SimReader {
  return new Reader(a, start, modes);
}
