/**
 * The permanence classifier (SP7c spec §2.3, D17, D29; Point 2 (b)), owned by the sim worker: an untouched generated
 * water voxel is **permanent** (the sea, rivers, springs and what they feed, never running out) or **finite** (a lake's
 * or a closed flooded cave's volume), a pure function of the seed, the params and the voxel's position over generated
 * data only, never the current world.
 * - **Rule 1** (a proto fluid voxel; every proto fluid voxel is a source): lava is finite (D11: lava is block in SP7c);
 *   a spring by SP7b's `springOutlet` (Spec correction 2), read through a `SettleSource` over the proto views of the
 *   voxel's column's 3 × 3 (x0 = 16(cx − 1) … x1 = 16(cx + 2), likewise z), is permanent; untagged water (cave byte 0)
 *   is permanent unless the column sample's `lakeMask` at the nearest quart corner (`nearestCornerIndex`, the corner
 *   the aquifer filled it from) is 1; tagged water is finite until the connection search (Task 8).
 * - **Rule 2** (a voxel that is not proto fluid): Task 12; here `CLASS_MISSING`.
 * - **The cache**: per column (`colKey`), two bitsets over its 98,304 voxels, index (y + 64)·256 + lz·16 + lx (`perm`,
 *   the class; `known`, classified), and the column's sample, built by `inp.sample` once per column life and kept until
 *   `drop`/`dropAll` (a column freed, a terrain Apply). `CLASS_MISSING` (a missing 3 × 3 proto or a null sample) is never
 *   cached: the caller parks and asks again. Nothing is saved; a reload re-derives the same classes (D17).
 */
import { HEIGHT, MIN_Y } from '../core/constants';
import { colKey } from '../core/coords';
import { buildColumnSample, nearestCornerIndex, newColumnSample, type ColumnSample } from '../gen/column/columnStage';
import type { GenContext } from '../gen/context';
import { springOutlet } from '../gen/fluids/reveal';
import type { SettleSource } from '../gen/fluids/settle';
import { FLUID_WATER, fluidType, hasFluid } from '../world/blocks/fluid';
import type { ColumnView } from '../world/store/api';

/** `classOf`'s answers: finite, permanent, and not classifiable now (never cached). */
export const CLASS_FINITE = 0, CLASS_PERMANENT = 1, CLASS_MISSING = -1;

/** The proto view's reads the classifier uses (`revealTable` for rule 2's fast path, Task 12). */
export type ProtoColumn = Pick<ColumnView, 'block' | 'fluid' | 'cave' | 'revealTable'>;

/** The generated data the classifier reads, each null while the column's data is missing. */
export interface PermanenceInputs {
  /** The retained proto set of column (cx, cz) (`store.proto`). */
  proto(cx: number, cz: number): ProtoColumn | null;
  /** The column's generated value (`store.generated`; rule 2, Task 12). */
  generated(cx: number, cz: number): ProtoColumn | null;
  /** The column's sample (`createSimSampler`); called at most once per column life. */
  sample(cx: number, cz: number): ColumnSample | null;
}

export interface PermanenceStats {
  /** Columns holding a cache entry now. */
  columns: number;
  /** Samples received from `inp.sample` (one per column entry created). */
  samplesBuilt: number;
  /** Voxels classified and cached. */
  classified: number;
}

export interface Permanence {
  /** The class of world voxel (x, y, z), y in −64 … 319 (else `RangeError`): `CLASS_FINITE`, `CLASS_PERMANENT` or `CLASS_MISSING`. */
  classOf(x: number, y: number, z: number): number;
  /** Forgets column (cx, cz)'s cache entry, its sample included; nothing when it holds none. */
  drop(cx: number, cz: number): void;
  /** Forgets every column's entry (a terrain Apply). */
  dropAll(): void;
  readonly stats: PermanenceStats;
}

// Imported values are read through top-level aliases (hot modules: vitest turns an import binding into a getter).
const Y_MIN = MIN_Y;
const Y_END = MIN_Y + HEIGHT;
const WATER = FLUID_WATER;
const TYPE_OF = fluidType;
const HAS_FLUID = hasFluid;
const SPRING_OUTLET = springOutlet;
const CORNER = nearestCornerIndex;
const KEY = colKey;
/** A column's voxels, and its bitsets' bytes (12,288). */
const COLUMN_VOXELS = HEIGHT * 256;
const BITSET_BYTES = COLUMN_VOXELS >> 3;

/** A column's cache entry: the classes (`perm`), which voxels hold one (`known`), and the column's sample. */
interface ColumnEntry {
  readonly perm: Uint8Array;
  readonly known: Uint8Array;
  readonly sample: ColumnSample;
}

/**
 * The proto views of a column's 3 × 3 as a `SettleSource` at world voxels (`springOutlet` reads nothing outside the
 * window); `views` in row order (z outer, x inner), loaded for one classification and released after it.
 */
class WindowSource implements SettleSource {
  x0 = 0;
  z0 = 0;
  x1 = 0;
  z1 = 0;
  readonly views: Array<ProtoColumn | null> = [null, null, null, null, null, null, null, null, null];
  view(x: number, z: number): ProtoColumn { return this.views[((z - this.z0) >> 4) * 3 + ((x - this.x0) >> 4)]!; }
  block(x: number, y: number, z: number): number { return this.view(x, z).block(x & 15, y, z & 15); }
  fluid(x: number, y: number, z: number): number { return this.view(x, z).fluid(x & 15, y, z & 15); }
  cave(x: number, y: number, z: number): number { return this.view(x, z).cave(x & 15, y, z & 15); }
}

/** Rule 1 at world voxel (x, y, z) over the loaded window and the column's sample. */
function ruleOne(win: WindowSource, s: ColumnSample, x: number, y: number, z: number): number {
  const f = win.fluid(x, y, z);
  if (!HAS_FLUID(f)) return CLASS_MISSING; // rule 2 (Task 12)
  if (TYPE_OF(f) !== WATER) return CLASS_FINITE; // lava is block (D11)
  if (SPRING_OUTLET(win, x, y, z) >= 0) return CLASS_PERMANENT;
  if (win.cave(x, y, z) !== 0) return CLASS_FINITE; // tagged: the connection search (Task 8)
  return s.f.lakeMask[CORNER(s, x, z)] === 1 ? CLASS_FINITE : CLASS_PERMANENT;
}

export function createPermanence(inp: PermanenceInputs): Permanence {
  const cache = new Map<number, ColumnEntry>();
  const stats: PermanenceStats = { columns: 0, samplesBuilt: 0, classified: 0 };
  const win = new WindowSource();

  /** Loads column (cx, cz)'s 3 × 3 proto views into `win`; false (and nothing kept) when one is missing. */
  const loadWindow = (cx: number, cz: number): boolean => {
    let k = 0;
    for (let dz = -1; dz <= 1; dz++) {
      for (let dx = -1; dx <= 1; dx++) {
        const v = inp.proto(cx + dx, cz + dz);
        if (v === null) {
          win.views.fill(null);
          return false;
        }
        win.views[k++] = v;
      }
    }
    win.x0 = 16 * (cx - 1);
    win.z0 = 16 * (cz - 1);
    win.x1 = 16 * (cx + 2);
    win.z1 = 16 * (cz + 2);
    return true;
  };

  return {
    classOf(x, y, z) {
      if (y < Y_MIN || y >= Y_END) throw new RangeError(`classOf: y ${y} outside −64 … 319`);
      const cx = x >> 4;
      const cz = z >> 4;
      const i = ((y - Y_MIN) << 8) | ((z & 15) << 4) | (x & 15);
      const byte = i >> 3;
      const bit = 1 << (i & 7);
      const key = KEY(cx, cz);
      let e = cache.get(key);
      if (e !== undefined && (e.known[byte]! & bit) !== 0) return (e.perm[byte]! & bit) !== 0 ? CLASS_PERMANENT : CLASS_FINITE;
      if (!loadWindow(cx, cz)) return CLASS_MISSING;
      try {
        if (e === undefined) {
          const s = inp.sample(cx, cz);
          if (s === null) return CLASS_MISSING;
          stats.samplesBuilt++;
          e = { perm: new Uint8Array(BITSET_BYTES), known: new Uint8Array(BITSET_BYTES), sample: s };
          cache.set(key, e);
          stats.columns++;
        }
        const c = ruleOne(win, e.sample, x, y, z);
        if (c === CLASS_MISSING) return c;
        e.known[byte]! |= bit;
        if (c === CLASS_PERMANENT) e.perm[byte]! |= bit;
        stats.classified++;
        return c;
      } finally {
        win.views.fill(null);
      }
    },
    drop(cx, cz) {
      if (cache.delete(KEY(cx, cz))) stats.columns--;
    },
    dropAll() {
      cache.clear();
      stats.columns = 0;
    },
    stats,
  };
}

/**
 * The sim's column sampler (D29): column (cx, cz)'s sample from the sim's own generator context, a fresh
 * `buildColumnSample` per call (the classifier keeps it for the column's life).
 */
export function createSimSampler(ctx: GenContext): (cx: number, cz: number) => ColumnSample {
  return (cx, cz) => buildColumnSample(ctx, cx, cz, newColumnSample());
}
