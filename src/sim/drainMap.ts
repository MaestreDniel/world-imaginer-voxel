/**
 * The per-layer drain map (SP7c spec §3.4 step 3, "The map" and "Classes on the map"; Point 1 (a), D20), owned by the
 * sim worker: finite water passes single eighths toward an opening along it (Task 17), so a finite body broken at its
 * edge (a small lake or a closed flooded cave, SP7d's R-A′; a big one is permanent and stays full) drains down to the
 * gap inside the gap column's 3 × 3.
 * - **The view** (`DrainView`, built by the stepper over the tick's start, §4.3): the start values, the columns'
 *   publication, and water **permanent at a glance**: a fluid byte with bit 7 clear that differs from the generated
 *   one (sim-written permanent water), or equals it where `Permanence.openWater` holds (untouched sea or river water,
 *   rule 1's untagged test alone). All other water is **finite at a glance**, sea-connected cave water and a spring's
 *   flow included: they can only misdirect an eighth beside them, never receive one, as the transfers use exact
 *   classes (§3.5). `drainView` builds it, for the stepper and the tests alike.
 * - **Openings** at layer y: voxels that are passable, dry or finite at a glance, with **room below at a glance**: the
 *   voxel below passable and dry, passable and finite at a glance below 8/8, or permanent at a glance. Room judged so
 *   is always real room (the stepper's, by exact classes), which the rest argument needs.
 * - **A grid** per (layer y, opening column O): a multi-source breadth-first search over the 4 horizontal neighbours
 *   from every opening of O at y (in index order, lz outer), through voxels at y holding finite water at a glance,
 *   inside O's 3 × 3 (48 × 48 cells, x and z from 16(O − 1) to 16(O + 2)); −1 where it does not reach. A column without
 *   an opening at y builds no grid.
 * - **The distance** of (x, y, z) over the 3 × 3 of column (cx, cz) (default (x, z)'s): the least of the grids of the
 *   opening columns of that 3 × 3 whose window holds (x, z); −1 when none reaches it. So a voxel of column P reads the
 *   world of P's 5 × 5, and a side of p compared over p's opening columns reads P's 5 × 5 too.
 * - **Its data** (§3.4 "Its data and cost"): a distance over column P's 3 × 3 reads the grids of P's 3 × 3, each over
 *   its own 3 × 3, so the world of P's 5 × 5, which `needs` names; the engine parks P's ticks until all of it is
 *   Published (§4.2, §7). A build whose search reads a voxel of a column not Published **met** it: that grid is not
 *   built (marked missing for the tick, as the unknown voxel could have been a path), and a distance read consulting
 *   it returns −1 and counts one in `missing`. An opening column not Published holds no opening the map can read, so
 *   it builds no grid (nothing read, nothing met). The engine parks first, so `missing` stays 0 there; it is read once
 *   per tick.
 * - **Per tick**: `beginTick` binds the view and forgets the grids; each grid is built at its first query and kept for
 *   the rest of the tick. The map reads the view alone, never which voxels a tick pops, so it is a function of the
 *   world at the tick's start (D20's controller's call), which the rest argument needs. Grids are pooled across ticks;
 *   no Map iteration order reaches a result.
 * - **Kept across ticks** (`beginTick(v, true)`, the engine's `keepDrain`, SP7c §3.3 "kept across ticks"): a grid
 *   (O, y) reads only the `drainCell` bits of the start values of O's own column at layers y and y − 1 (its openings at
 *   y and the room below them) and, when it holds an opening, of O's 3 × 3 at layer y (its search's paths), so it is
 *   kept with the tick whose start it reads and built again only once `invalidate` named a change it reads at or after
 *   that tick (a path the search neither reached nor reaches changes nothing);
 *   a grid first kept after an `invalidate` in its tick is stale from the next tick on. A grid that met a column not
 *   Published, and an opening column not Published, are kept for their tick only (publication changes with no write).
 *   `drop` forgets the grids whose window holds a column gone, `dropAll` every grid (a terrain Apply). The answers are
 *   the ones a fresh build would give.
 * - **The voxels' bits** (rulings R35): a build reads each voxel's `drainCell` bits once and keeps them per (column,
 *   layer) across ticks, with `keep` (one tick without), until a write `invalidate` names changes them: they are read
 *   again from the next tick on (a tick reads its start, which the write leaves), so a grid built again reads only
 *   the voxels written since. A voxel of a column not Published (−1) is never kept; `drop` forgets a column gone's
 *   bits, `dropAll` every voxel's. A view that reads layers (`readLayer`, the stepper's over a world staging its
 *   writes) gives a layer's start and generated values at once, each voxel's bits then `cellOf`'s; else `cell`'s. The
 *   kept grids' lookups go through a small direct-mapped cache, emptied whenever a grid leaves them.
 */
import { HEIGHT, MIN_Y } from '../core/constants';
import { colKey, colKeyInto } from '../core/coords';
import { FLUID_FINITE, FLUID_NONE, FLUID_WATER, fluidType, volumeOf } from '../world/blocks/fluid';
import { isPassable } from '../world/blocks/fluidRules';
import { FLUID_MODE } from '../world/blocks/index';
import type { SimAccess } from './simReader';

/** The tick's start as the drain map reads it (built by the stepper, Task 17). */
export interface DrainView {
  /** Whether column (cx, cz) is Published. */
  published(cx: number, cz: number): boolean;
  /**
   * The value at the tick's start, `state << 8 | fluid`; −1 when its column is not Published (a −1 in a Published
   * column, outside a test world's box, reads as block).
   */
  startValue(x: number, y: number, z: number): number;
  /**
   * Whether the voxel held water permanent at a glance at the tick's start: bit 7 clear and a fluid byte that differs
   * from the generated one, or equals it where `Permanence.openWater` holds; false for other water and non-water.
   */
  permanentAtAGlance(x: number, y: number, z: number): boolean;
  /**
   * The `drainCell` bits of the voxel's value at the tick's start (one read of it); −1 when it is −1 (its column not
   * Published, or a test world's block). The grids read a voxel through these alone.
   */
  cell(x: number, y: number, z: number): number;
  /**
   * Optional layer reads (rulings R35; `drainView`'s with a `startLayer`): column (cx, cz)'s 256 start values at layer
   * y (`startValue`'s answers) into `values[at + lz·16 + lx]` and their generated values (the world's `generated`) into
   * `generated` at the same index. `cellOf` turns one voxel's pair into `cell`'s answer, so the grids read a layer at
   * once and each voxel's bits as `cell` gives them.
   */
  readLayer?(cx: number, cz: number, y: number, values: Int32Array, generated: Int32Array, at: number): void;
  /** `cell`'s answer at (x, y, z) from its start value `sv` and generated value `g` (`readLayer`'s). */
  cellOf?(sv: number, g: number, x: number, y: number, z: number): number;
}

/**
 * The `DrainView` of a world whose start values `startValue` reads (§3.4 "Classes on the map"): `published` and the
 * generated values from `w`; water **permanent at a glance** when its start fluid byte has bit 7 clear and differs from
 * the generated one (sim-written permanent water), or equals it where `openWater` holds (untouched sea or river water;
 * none: nowhere). All other water is finite at a glance. With `startLayer` (a column layer's start values at once) and
 * `w.generatedLayer`, it also reads layers (`readLayer`, `cellOf`).
 */
export function drainView(
  w: Pick<SimAccess, 'published' | 'generated' | 'generatedLayer'>,
  startValue: (x: number, y: number, z: number) => number,
  openWater: ((x: number, y: number, z: number) => boolean) | null = null,
  startLayer: ((cx: number, cz: number, y: number, out: Int32Array, at: number) => void) | null = null,
): DrainView {
  const v: DrainView = {
    published: (cx, cz) => w.published(cx, cz),
    startValue,
    permanentAtAGlance: (x, y, z) => {
      const sv = startValue(x, y, z);
      if (sv < 0 || TYPE_OF(sv & 0xFF) !== WATER || (sv & FINITE) !== 0) return false;
      const g = w.generated(x, y, z);
      return g >= 0 && ((sv & 0xFF) !== (g & 0xFF) || (openWater !== null && openWater(x, y, z)));
    },
    cell: (x, y, z) => {
      const sv = startValue(x, y, z);
      if (sv < 0) return -1;
      // The generated value is read only where `permanentAtAGlance` reads it: water with bit 7 clear.
      const g = TYPE_OF(sv & 0xFF) === WATER && (sv & FINITE) === 0 ? w.generated(x, y, z) : -1;
      return drainCell(sv, g, openWater, x, y, z);
    },
  };
  // The layer reads (`startLayer` the start values' and the world's `generatedLayer`): `drainCell` reads the generated
  // value only for water with bit 7 clear, as `cell` passes it, so `cellOf` answers as `cell` does.
  const gl = w.generatedLayer;
  if (startLayer !== null && gl !== undefined) {
    v.readLayer = (cx, cz, y, values, generated, at) => {
      startLayer(cx, cz, y, values, at);
      gl.call(w, cx, cz, y, generated, at);
    };
    v.cellOf = (sv, g, x, y, z) => (sv < 0 ? -1 : drainCell(sv, g, openWater, x, y, z));
  }
  return v;
}

/**
 * What a voxel holding `v` (≥ 0; generated value `g`; `openWater` the drain view's) is to the grids (the module
 * comment): bit 0 a path of a search (water finite at a glance: water, and not permanent at a glance), bit 1 an
 * opening's own test (passable, dry or finite at a glance), bit 2 room at a glance (the room below an opening above
 * it). The grids read nothing else of a voxel, so a write that keeps all three bits changes no grid (rulings R26: the
 * engine invalidates only the writes that change it). `openWater` is asked only for water whose fluid byte, bit 7
 * clear, is the generated one, as `drainView`'s `permanentAtAGlance` asks it.
 */
export function drainCell(v: number, g: number, openWater: ((x: number, y: number, z: number) => boolean) | null, x: number, y: number, z: number): number {
  const t = TYPE_OF(v & 0xFF);
  const passable = PASSABLE(v >> 8, MODES);
  const permanent = t === WATER && (v & FINITE) === 0 && g >= 0 && ((v & 0xFF) !== (g & 0xFF) || (openWater !== null && openWater(x, y, z)));
  const path = t === WATER && !permanent;
  const open = passable && (t === NONE || path);
  const room = permanent || (passable && (t === NONE || (t === WATER && VOLUME_OF(v & 0xFF) < 8)));
  return (path ? 1 : 0) | (open ? 2 : 0) | (room ? 4 : 0);
}

export interface DrainMaps {
  /**
   * Binds the tick's start view and forgets every grid (and `layersBuilt`, `missing`); with `keep` (default false),
   * keeps the grids no `invalidate` reached since the tick they were built in (the module comment).
   */
  beginTick(v: DrainView, keep?: boolean): void;
  /**
   * A write at (x, y, z) (between ticks, or in a tick: it moves the next tick's start): the kept grids that read it
   * are built again at their next query after this tick. `changed` (default −1: unknown, every bit) names the
   * `drainCell` bits the write changed and `after` its bits after it: the room bit moves the grid at y + 1 of the
   * voxel's column, the opening bit its grid at y, the path bit the grids at y of the opening columns whose window
   * holds it where their search reaches it (a kept grid not exact now takes the write's tick whatever it changed).
   */
  invalidate(x: number, y: number, z: number, changed?: number, after?: number): void;
  /** Forgets the kept grids of the opening columns whose window holds column (cx, cz) (a column gone). */
  drop(cx: number, cz: number): void;
  /** Forgets every kept grid (a terrain Apply). */
  dropAll(): void;
  /**
   * The least, over the openings at layer y in the opening columns of (cx, cz)'s 3 × 3 (default (x, z)'s column), of
   * the breadth-first distance from the opening through voxels at y holding finite water at a glance, each opening's
   * search inside its own column's 3 × 3; 0 at an opening; −1 when none reaches (x, y, z), y lies outside the world, or
   * one of those grids met a column not Published (then counted in `missing`).
   */
  distance(x: number, y: number, z: number, cx?: number, cz?: number): number;
  /**
   * The colKeys of the 5 × 5 centred on column (cx, cz), whose world a distance over (cx, cz)'s 3 × 3 reads (§3.4
   * "Its data and cost"), into `out[0 … 24]`, dz outer, dx inner; returns 25. The engine parks the column's ticks
   * until every one is Published.
   */
  needs(cx: number, cz: number, out: Float64Array): number;
  /**
   * What the maps keep across ticks now (rulings R28 m4, R37: the sim worker's memory): the kept grids owning a buffer,
   * the voxel-bit rows and the per-tick grid pool, with their bytes. A read, for metrics; it allocates its result.
   */
  keptStats(): DrainKept;
  /** The grids built since `beginTick` (one per layer and opening column holding an opening at that layer). */
  readonly layersBuilt: number;
  /**
   * The distance reads since `beginTick` that met a column not Published: a grid they consult read one, so it was not
   * built, and the read returned −1. 0 in the engine, which parks a column until its `needs` are Published.
   */
  readonly missing: number;
}

// Imported values are read through top-level aliases (hot module: vitest turns an import binding into a getter).
const Y_MIN = MIN_Y;
const Y_END = MIN_Y + HEIGHT;
const WATER = FLUID_WATER;
const NONE = FLUID_NONE;
const TYPE_OF = fluidType;
const VOLUME_OF = volumeOf;
const PASSABLE = isPassable;
const MODES = FLUID_MODE;
const KEY = colKey;
const KEY_INTO = colKeyInto;
const FINITE = FLUID_FINITE;
/** `drainCell`'s bits: a path, an opening's own test, room at a glance. */
const CELL_PATH = 1;
const CELL_OPEN = 2;
const CELL_ROOM = 4;
/** A grid's side (an opening column's 3 × 3) and its cells. */
const WIN = 48;
const CELLS = WIN * WIN;
/** The grid of an opening column without an opening at the layer (or not Published): nothing reached. */
const EMPTY = new Int16Array(0);
/** The grid of a build that met a column not Published: not built, a read consulting it returns −1. */
const MISSING = new Int16Array(0);
/** A grid kept across ticks: its answer, the buffer it owns, the tick it was built in, the last tick a write reached it. */
interface KeptGrid {
  data: Int16Array;
  buf: Int16Array | null;
  built: number;
  dirty: number;
  /** Valid in its own tick only (`MISSING`, or `EMPTY` for an opening column not Published). */
  once: boolean;
}

/**
 * A column's layer as the grids read it (rulings R35): each voxel's `drainCell` bits (`ROW_UNREAD` not read yet; −1,
 * a voxel not Published, is never kept), and the tick whose start values its raw slot holds (`readLayer`'s, read for
 * the voxels not read yet).
 */
interface CellRow {
  readonly bits: Int8Array;
  rawTick: number;
  raw: number;
}
/** A `CellRow` voxel not read yet. */
const ROW_UNREAD = -2;
/** The writes named between two ticks' starts past which every kept row is forgotten instead (an edit batch's). */
const RESETS_MAX = 1 << 16;
/** The kept-grid lookup's cache size (a power of two): `grid`'s key → its kept grid, direct-mapped. */
const GRID_CACHE = 1024;

/** The view before the first `beginTick`: nothing Published. */
const NO_VIEW: DrainView = { published: () => false, startValue: () => -1, permanentAtAGlance: () => false, cell: () => -1 };

/** What the drain maps keep across ticks (`DrainMaps.keptStats`). */
export interface DrainKept {
  /** Kept grids owning a buffer (one per opening column and layer a search built), and their bytes. */
  readonly grids: number;
  readonly gridBytes: number;
  /** Kept voxel-bit rows (one per column and layer a grid read), and their bytes. */
  readonly rows: number;
  readonly rowBytes: number;
  /** The per-tick grid pool's bytes. */
  readonly poolBytes: number;
  /** `gridBytes + rowBytes + poolBytes`. */
  readonly bytes: number;
}

/** The maps behind `DrainMaps`. */
class Maps implements DrainMaps {
  view: DrainView = NO_VIEW;
  /** This tick's grids by (opening column, layer): `colKey · HEIGHT + (y + 64)`; `EMPTY` for a column without openings. */
  readonly grids = new Map<number, Int16Array>();
  /** Grids for reuse across ticks; `used` of them are this tick's. */
  readonly pool: Int16Array[] = [];
  used = 0;
  readonly queue = new Int32Array(CELLS);
  layersBuilt = 0;
  missing = 0;
  /** Whether grids are kept across ticks (`beginTick`'s `keep`); `beginTick` calls, the kept grids' stamp. */
  keep = false;
  tick = 0;
  /** The kept grids by (opening column, layer), `grids`' key. */
  readonly kept = new Map<number, KeptGrid>();
  /** `build`'s target in keep mode: the kept grid being built, null to take a pooled one. */
  target: KeptGrid | null = null;
  /** The tick of the last `invalidate`: a grid first kept later in that tick is stale from the next tick on. */
  invalTick = -1;
  /**
   * The voxels' `drainCell` bits the grids read (rulings R35), by (column, layer), `grids`' key: each voxel's read at
   * its first look and kept, with `keep`, until a write changes them (`invalidate` names the voxel; the bits are read
   * again from the next tick on: `resetRows` at `beginTick`), so a grid built again reads only the voxels written since.
   * Without `keep` they serve one tick. A voxel's bits read from its start value as `cell` reads them: through
   * `view.readLayer` (its layer's raw values, read once per tick into a raw slot, `rawUsed` of them this tick) and
   * `cellOf`, else `cell`.
   */
  readonly rows = new Map<number, CellRow>();
  /** The voxels written since the last tick's start, (row key, voxel), `resets` of them; past `RESETS_MAX`, every row. */
  resetKeys = new Float64Array(64);
  resetCells = new Int32Array(64);
  resets = 0;
  resetAll = false;
  rawValues = new Int32Array(16 * 256);
  rawGenerated = new Int32Array(16 * 256);
  rawUsed = 0;
  /** A build's window rows (column k = (dz + 1)·3 + dx + 1; 9 the layer below its opening column), valid while stamped. */
  buildNo = 0;
  readonly winRows: Array<CellRow | null> = [null, null, null, null, null, null, null, null, null, null];
  readonly winStamp = new Int32Array(10);
  /** The build's opening column and layer. */
  bcx = 0;
  bcz = 0;
  by = 0;
  /** `kept`'s lookups, direct-mapped by key (`GRID_CACHE` slots; −1 empty): emptied whenever an entry leaves `kept`. */
  readonly gridKeys = new Float64Array(GRID_CACHE).fill(-1);
  readonly gridVals: Array<KeptGrid | null> = new Array<KeptGrid | null>(GRID_CACHE).fill(null);

  beginTick(v: DrainView, keep = false): void {
    this.view = v;
    this.grids.clear();
    this.used = 0;
    this.layersBuilt = 0;
    this.missing = 0;
    this.tick++;
    this.resetRows();
    this.rawUsed = 0;
    if (!keep) {
      this.kept.clear();
      this.gridKeys.fill(-1);
      this.rows.clear();
    }
    this.keep = keep;
  }

  /** The kept voxel bits the writes named since the last tick's start are read again (`rows`). */
  resetRows(): void {
    if (this.resetAll) this.rows.clear();
    else {
      for (let i = 0; i < this.resets; i++) {
        const r = this.rows.get(this.resetKeys[i]!);
        if (r !== undefined) r.bits[this.resetCells[i]!] = ROW_UNREAD;
      }
    }
    this.resets = 0;
    this.resetAll = false;
  }

  invalidate(x: number, y: number, z: number, changed = -1, after = 0): void {
    this.invalTick = this.tick;
    if (y < Y_MIN || y >= Y_END || changed === 0) return;
    const cx = x >> 4;
    const cz = z >> 4;
    const base = KEY(cx, cz) * HEIGHT + (y - Y_MIN);
    // The voxel's kept bits are read again from the next tick on (this tick reads its start, which the write kept), a
    // row made later in this tick included.
    if (!this.resetAll) {
      if (this.resets === RESETS_MAX) this.resetAll = true;
      else {
        if (this.resets === this.resetKeys.length) {
          const k2 = new Float64Array(2 * this.resets); k2.set(this.resetKeys); this.resetKeys = k2;
          const c2 = new Int32Array(2 * this.resets); c2.set(this.resetCells); this.resetCells = c2;
        }
        this.resetKeys[this.resets] = base;
        this.resetCells[this.resets++] = ((z & 15) << 4) | (x & 15);
      }
    }
    if (this.kept.size === 0) return;
    // The voxel's own column W: the room below the opening above it (W's grid at y + 1), its own opening test (at y).
    if ((changed & CELL_ROOM) !== 0 && y + 1 < Y_END) this.mark(this.kept.get(base + 1));
    if ((changed & CELL_OPEN) !== 0) this.mark(this.kept.get(base));
    if ((changed & CELL_PATH) === 0) return;
    // A path at y of the search of each opening column O whose window holds it (W's included).
    for (let ocz = cz - 1; ocz <= cz + 1; ocz++) {
      for (let ocx = cx - 1; ocx <= cx + 1; ocx++) {
        const e = this.kept.get(KEY(ocx, ocz) * HEIGHT + (y - Y_MIN));
        if (e === undefined) continue;
        // A grid not kept as exact now (built again at its next query) takes the write's tick, so its build, if in
        // this tick, is stale from the next one.
        if (e.once || e.built <= e.dirty) {
          e.dirty = this.tick;
          continue;
        }
        // Exact: a grid without an opening reads no path; else the path matters only where the search reaches it.
        if (e.data === EMPTY) continue;
        if (changed < 0 || this.reaches(e.data, x - 16 * (ocx - 1), z - 16 * (ocz - 1), (after & CELL_PATH) !== 0)) e.dirty = this.tick;
      }
    }
  }

  /** Marks kept grid `e` (if any) stale from this tick on. */
  mark(e: KeptGrid | undefined): void {
    if (e !== undefined) e.dirty = this.tick;
  }

  /**
   * Whether grid `g` changes when cell (wx, wz) of its window becomes a path (`added`) or stops being one: a path lost
   * changes it only where the search reached the cell; a path gained only where it reaches a side of the cell (then
   * the cell is reached). Elsewhere the search's reach and distances are unchanged.
   */
  reaches(g: Int16Array, wx: number, wz: number, added: boolean): boolean {
    const c = wz * WIN + wx;
    if (!added) return g[c]! >= 0;
    return (wx > 0 && g[c - 1]! >= 0) || (wx < WIN - 1 && g[c + 1]! >= 0) || (wz > 0 && g[c - WIN]! >= 0) || (wz < WIN - 1 && g[c + WIN]! >= 0);
  }

  drop(cx: number, cz: number): void {
    if (this.rows.size > 0) {
      const base = KEY(cx, cz) * HEIGHT;
      for (let i = 0; i < HEIGHT; i++) this.rows.delete(base + i);
    }
    if (this.kept.size === 0) return;
    this.gridKeys.fill(-1);
    for (let ocz = cz - 1; ocz <= cz + 1; ocz++) {
      for (let ocx = cx - 1; ocx <= cx + 1; ocx++) {
        const base = KEY(ocx, ocz) * HEIGHT;
        for (let i = 0; i < HEIGHT; i++) this.kept.delete(base + i);
      }
    }
  }

  dropAll(): void {
    this.kept.clear();
    this.gridKeys.fill(-1);
    this.rows.clear();
    this.resets = 0;
    this.resetAll = false;
  }

  keptStats(): DrainKept {
    let grids = 0;
    let gridBytes = 0;
    for (const e of this.kept.values()) {
      if (e.buf === null) continue;
      grids++;
      gridBytes += e.buf.byteLength;
    }
    let rowBytes = 0;
    for (const r of this.rows.values()) rowBytes += r.bits.byteLength;
    let poolBytes = 0;
    for (const b of this.pool) poolBytes += b.byteLength;
    return { grids, gridBytes, rows: this.rows.size, rowBytes, poolBytes, bytes: gridBytes + rowBytes + poolBytes };
  }

  needs(cx: number, cz: number, out: Float64Array): number {
    let k = 0;
    for (let dz = -2; dz <= 2; dz++) for (let dx = -2; dx <= 2; dx++) KEY_INTO(out, k++, cx + dx, cz + dz);
    return k;
  }

  /** Opening column (ocx, ocz)'s grid at layer y, built at its first query in the tick (or kept, the module comment). */
  grid(ocx: number, ocz: number, y: number): Int16Array {
    const key = KEY(ocx, ocz) * HEIGHT + (y - Y_MIN);
    if (this.keep) return this.keptGrid(ocx, ocz, y, key);
    const got = this.grids.get(key);
    if (got !== undefined) return got;
    const g = this.build(ocx, ocz, y);
    this.grids.set(key, g);
    return g;
  }

  /** `grid` in keep mode: the kept grid when no write reached it since its tick, else built again into its buffer. */
  keptGrid(ocx: number, ocz: number, y: number, key: number): Int16Array {
    const h = (ocx & 15) | ((ocz & 15) << 4) | ((y & 3) << 8);
    let e: KeptGrid | null | undefined = this.gridKeys[h] === key ? this.gridVals[h] : this.kept.get(key);
    if (e !== undefined && e !== null) {
      this.gridKeys[h] = key;
      this.gridVals[h] = e;
      if (e.built === this.tick || (!e.once && e.built > e.dirty)) return e.data;
    } else {
      // A write earlier in this tick could not name it: it reads this tick's start, stale from the next tick on.
      e = { data: EMPTY, buf: null, built: -1, dirty: this.invalTick === this.tick ? this.tick : -1, once: false };
      this.kept.set(key, e);
      this.gridKeys[h] = key;
      this.gridVals[h] = e;
    }
    this.target = e;
    const g = this.build(ocx, ocz, y);
    this.target = null;
    e.data = g;
    e.built = this.tick;
    e.once = g === MISSING || (g === EMPTY && !this.view.published(ocx, ocz));
    return g;
  }

  /**
   * Builds opening column (ocx, ocz)'s grid at layer y: the multi-source search from its openings (the module comment);
   * `EMPTY` when the column is not Published or holds no opening at y, `MISSING` when the search read a voxel of a
   * column not Published (the pooled grid it began is handed back).
   */
  build(ocx: number, ocz: number, y: number): Int16Array {
    if (!this.view.published(ocx, ocz)) return EMPTY;
    const x0 = 16 * (ocx - 1);
    const z0 = 16 * (ocz - 1);
    const q = this.queue;
    let tail = 0;
    const v = this.view;
    this.beginBuild(ocx, ocz, y);
    // The openings of the column, the window's cells 16 … 31 in x and z, in index order, by the cells' `drainCell`
    // bits: an opening's own test at y and room at a glance below it.
    for (let lz = 0; lz < 16; lz++) {
      for (let lx = 0; lx < 16; lx++) {
        const c = this.cellAt((lz + 16) * WIN + lx + 16);
        if (c < 0 || (c & CELL_OPEN) === 0 || y - 1 < Y_MIN) continue;
        const below = this.cellBelow(lx, lz);
        if (below >= 0 && (below & CELL_ROOM) !== 0) q[tail++] = (lz + 16) * WIN + lx + 16;
      }
    }
    if (tail === 0) return EMPTY;
    const t = this.target;
    let g = t !== null ? t.buf : this.pool[this.used];
    if (g === undefined || g === null) {
      g = new Int16Array(CELLS);
      if (t !== null) t.buf = g;
      else this.pool.push(g);
    }
    g.fill(-1);
    for (let i = 0; i < tail; i++) g[q[i]!] = 0;
    for (let head = 0; head < tail; head++) {
      const c = q[head]!;
      const wz = (c / WIN) | 0;
      const wx = c - wz * WIN;
      const d = g[c]! + 1;
      for (let s = 0; s < 4; s++) {
        let n: number;
        if (s === 0) { if (wx === 0) continue; n = c - 1; }
        else if (s === 1) { if (wx === WIN - 1) continue; n = c + 1; }
        else if (s === 2) { if (wz === 0) continue; n = c - WIN; }
        else { if (wz === WIN - 1) continue; n = c + WIN; }
        if (g[n] !== -1) continue;
        const nc = this.cellAt(n);
        if (nc < 0) {
          // A voxel of a column not Published could have been a path: the grid is not built (met).
          const nz = (n / WIN) | 0;
          if (!v.published((x0 + n - nz * WIN) >> 4, (z0 + nz) >> 4)) return MISSING;
          continue;
        }
        // A path: water finite at a glance.
        if ((nc & CELL_PATH) === 0) continue;
        g[n] = d;
        q[tail++] = n;
      }
    }
    if (t === null) this.used++;
    this.layersBuilt++;
    return g;
  }

  /** Starts a build of opening column (ocx, ocz)'s grid at layer y: no window row looked up yet. */
  beginBuild(ocx: number, ocz: number, y: number): void {
    if (++this.buildNo === 0x40000000) {
      this.winStamp.fill(0);
      this.buildNo = 1;
    }
    this.bcx = ocx;
    this.bcz = ocz;
    this.by = y;
  }

  /** Column (cx, cz)'s row at layer y (`rows`), created unread. */
  rowFor(cx: number, cz: number, y: number): CellRow {
    const key = KEY(cx, cz) * HEIGHT + (y - Y_MIN);
    let r = this.rows.get(key);
    if (r === undefined) {
      r = { bits: new Int8Array(256).fill(ROW_UNREAD), rawTick: -1, raw: 0 };
      this.rows.set(key, r);
    }
    return r;
  }

  /**
   * `cell`'s answer at window cell c = wz · 48 + wx of the build's layer (`rows`). A kept bit answers with no
   * publication check: a window column that stopped being Published after its row was read would be served from its
   * bits, where a fresh build would read −1 and return `MISSING`. The engine never builds over one (it parks a column
   * until its `needs` are Published, and a column gone has its rows dropped, `drop`); a caller without that rule must
   * `drop` a column that leaves publication.
   */
  cellAt(c: number): number {
    const wz = (c / WIN) | 0;
    const wx = c - wz * WIN;
    const k = (wz >> 4) * 3 + (wx >> 4);
    const cx = this.bcx - 1 + (wx >> 4);
    const cz = this.bcz - 1 + (wz >> 4);
    let r = this.winRows[k]!;
    if (this.winStamp[k] !== this.buildNo) {
      r = this.winRows[k] = this.rowFor(cx, cz, this.by);
      this.winStamp[k] = this.buildNo;
    }
    const i = ((wz & 15) << 4) | (wx & 15);
    const b = r.bits[i]!;
    return b !== ROW_UNREAD ? b : this.readCell(r, cx, cz, this.by, i);
  }

  /** `cell`'s answer at (lx, lz) of the opening column's layer below the build's (`rows`). */
  cellBelow(lx: number, lz: number): number {
    let r = this.winRows[9]!;
    if (this.winStamp[9] !== this.buildNo) {
      r = this.winRows[9] = this.rowFor(this.bcx, this.bcz, this.by - 1);
      this.winStamp[9] = this.buildNo;
    }
    const i = (lz << 4) | lx;
    const b = r.bits[i]!;
    return b !== ROW_UNREAD ? b : this.readCell(r, this.bcx, this.bcz, this.by - 1, i);
  }

  /** Reads voxel i = lz · 16 + lx of row `r` (column (cx, cz), layer y) as `cell` does, and keeps it unless −1. */
  readCell(r: CellRow, cx: number, cz: number, y: number, i: number): number {
    const v = this.view;
    const x = 16 * cx + (i & 15);
    const z = 16 * cz + (i >> 4);
    let b: number;
    if (v.readLayer !== undefined) {
      if (r.rawTick !== this.tick) {
        if (256 * (this.rawUsed + 1) > this.rawValues.length) {
          const n = 2 * this.rawValues.length;
          const rv = new Int32Array(n); rv.set(this.rawValues); this.rawValues = rv;
          const rg = new Int32Array(n); rg.set(this.rawGenerated); this.rawGenerated = rg;
        }
        r.raw = this.rawUsed++;
        r.rawTick = this.tick;
        v.readLayer(cx, cz, y, this.rawValues, this.rawGenerated, 256 * r.raw);
      }
      const j = 256 * r.raw + i;
      b = v.cellOf!(this.rawValues[j]!, this.rawGenerated[j]!, x, y, z);
    } else b = v.cell(x, y, z);
    if (b >= 0) r.bits[i] = b;
    return b;
  }

  distance(x: number, y: number, z: number, cx: number = x >> 4, cz: number = z >> 4): number {
    if (y < Y_MIN || y >= Y_END) return -1;
    let best = -1;
    for (let ocz = cz - 1; ocz <= cz + 1; ocz++) {
      const wz = z - 16 * (ocz - 1);
      if (wz < 0 || wz >= WIN) continue;
      for (let ocx = cx - 1; ocx <= cx + 1; ocx++) {
        const wx = x - 16 * (ocx - 1);
        if (wx < 0 || wx >= WIN) continue;
        const g = this.grid(ocx, ocz, y);
        if (g === EMPTY) continue;
        if (g === MISSING) {
          this.missing++;
          return -1;
        }
        const d = g[wz * WIN + wx]!;
        if (d >= 0 && (best < 0 || d < best)) best = d;
      }
    }
    return best;
  }
}

/** Drain maps with no view bound yet (every distance −1 until `beginTick`). */
export function createDrainMaps(): DrainMaps {
  return new Maps();
}
