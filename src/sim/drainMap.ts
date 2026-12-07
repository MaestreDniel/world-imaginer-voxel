/**
 * The per-layer drain map (SP7c spec §3.4 step 3, "The map" and "Classes on the map"; Point 1 (a), D20), owned by the
 * sim worker: finite water passes single eighths toward an opening along it (Task 17), so a lake broken at its rim
 * drains down to the gap inside the gap column's 3 × 3.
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
 * - **Kept across ticks** (`beginTick(v, true)`, the engine's derivation cache, SP7c §3.3 "kept across ticks"): a grid
 *   (O, y) reads only the `drainCell` bits of the start values of O's own column at layers y and y − 1 (its openings at
 *   y and the room below them) and, when it holds an opening, of O's 3 × 3 at layer y (its search's paths), so it is
 *   kept with the tick whose start it reads and built again only once `invalidate` named a change it reads at or after
 *   that tick (a path the search neither reached nor reaches changes nothing), as the stepper's kept derivations are;
 *   a grid first kept after an `invalidate` in its tick is stale from the next tick on. A grid that met a column not
 *   Published, and an opening column not Published, are kept for their tick only (publication changes with no write).
 *   `drop` forgets the grids whose window holds a column gone, `dropAll` every grid (a terrain Apply). The answers are
 *   the ones a fresh build would give.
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
}

/**
 * The `DrainView` of a world whose start values `startValue` reads (§3.4 "Classes on the map"): `published` and the
 * generated values from `w`; water **permanent at a glance** when its start fluid byte has bit 7 clear and differs from
 * the generated one (sim-written permanent water), or equals it where `openWater` holds (untouched sea or river water;
 * none: nowhere). All other water is finite at a glance.
 */
export function drainView(
  w: Pick<SimAccess, 'published' | 'generated'>,
  startValue: (x: number, y: number, z: number) => number,
  openWater: ((x: number, y: number, z: number) => boolean) | null = null,
): DrainView {
  return {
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

/** The view before the first `beginTick`: nothing Published. */
const NO_VIEW: DrainView = { published: () => false, startValue: () => -1, permanentAtAGlance: () => false, cell: () => -1 };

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

  beginTick(v: DrainView, keep = false): void {
    this.view = v;
    this.grids.clear();
    this.used = 0;
    this.layersBuilt = 0;
    this.missing = 0;
    this.tick++;
    if (!keep) this.kept.clear();
    this.keep = keep;
  }

  invalidate(x: number, y: number, z: number, changed = -1, after = 0): void {
    this.invalTick = this.tick;
    if (this.kept.size === 0 || y < Y_MIN || y >= Y_END || changed === 0) return;
    const cx = x >> 4;
    const cz = z >> 4;
    const base = KEY(cx, cz) * HEIGHT + (y - Y_MIN);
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
    if (this.kept.size === 0) return;
    for (let ocz = cz - 1; ocz <= cz + 1; ocz++) {
      for (let ocx = cx - 1; ocx <= cx + 1; ocx++) {
        const base = KEY(ocx, ocz) * HEIGHT;
        for (let i = 0; i < HEIGHT; i++) this.kept.delete(base + i);
      }
    }
  }

  dropAll(): void {
    this.kept.clear();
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
    let e = this.kept.get(key);
    if (e !== undefined && (e.built === this.tick || (!e.once && e.built > e.dirty))) return e.data;
    if (e === undefined) {
      // A write earlier in this tick could not name it: it reads this tick's start, stale from the next tick on.
      e = { data: EMPTY, buf: null, built: -1, dirty: this.invalTick === this.tick ? this.tick : -1, once: false };
      this.kept.set(key, e);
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
    // The openings of the column, the window's cells 16 … 31 in x and z, in index order, by the cells' `drainCell`
    // bits: an opening's own test at y and room at a glance below it.
    const v = this.view;
    for (let lz = 0; lz < 16; lz++) {
      for (let lx = 0; lx < 16; lx++) {
        const c = v.cell(x0 + 16 + lx, y, z0 + 16 + lz);
        if (c < 0 || (c & CELL_OPEN) === 0 || y - 1 < Y_MIN) continue;
        const below = v.cell(x0 + 16 + lx, y - 1, z0 + 16 + lz);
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
        const nz = (n / WIN) | 0;
        const nx = x0 + n - nz * WIN;
        const nc = v.cell(nx, y, z0 + nz);
        if (nc < 0) {
          // A voxel of a column not Published could have been a path: the grid is not built (met).
          if (!v.published(nx >> 4, (z0 + nz) >> 4)) return MISSING;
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
