/**
 * The D stage (SP4a spec §3.1, D7; master §3.0, §3.12): the pull model of the decorate stage, its feature list empty,
 * and SP7a's gen-time settle at step 2 (the SP7a spec §4.2, D22, D23).
 * - It iterates the nine source columns of K's 3 × 3 (dz outer, dx inner) and, for each, master §3.12's steps in order,
 *   placing nothing (`fluid_springs` too: springs are proto sources, placed by T, D21); `stop()` is polled
 *   before every step and once more after the last (91 polls).
 * - Step 2, settle (§4.2), over the window of K's 5 × 5 protos (`SETTLE_RADIUS` columns each way, SP7f): the seeds are
 *   the in-column seeds of each window column's sections that its aux B `seedSections` names (rescanned with
 *   `isInColumnSeed`; every section when a column has no aux B), plus the cross-column seeds of the 40 boundaries between
 *   the window's columns (a fluid voxel beside a seed target across the boundary, `isSeedTarget`), section pairs whose
 *   fluid is uniform on both sides with nothing to tell apart skipped; every seed goes to `settleWindow` over a
 *   `SettleSource` reading the window's proto views' sections (no region copy), with K as the box. Each column's seeds and
 *   its two borders' are scanned once per worker and kept (the seed memo, SP7f spec §6.5); `stop()` is polled
 *   inside `settleWindow` once per 1,024 visits. The window's edge is never guessed (SP7f spec §6.3): `settleWindow`
 *   gets T's point functions for the voxels outside (`settleFarOf`) and reads them only where they could change K.
 *   K's changed voxels land in a per-section scratch over the proto fluid. A stop anywhere writes nothing. The springs
 *   among the seeds (`findSprings`, SP7b spec §3.4) go to the settle as its spring seeds, so it runs in two phases (the
 *   springs withheld, then added; the same bytes, SP7b D17) and reports K's spring flow; a window with no spring runs
 *   the one phase (the same fixed point).
 * - Step 2, the contacts (SP8b1 spec §4.8; with `ctx.options.contacts`): the settle runs in rounds that turn the voxels
 *   where water and lava touch to rock (`SettleContacts`), so no byte has bit 6. The pairs that touch in the protos are the
 *   caller's to find, since the settle never visits them: each column's are kept beside its seeds (`presetPairs`). K's
 *   rock goes into the final blocks with fluid 0 (`place`).
 * - The writes: `w.clearGeneratedFluid()` (a stopped earlier D's layers released), then for each section
 *   `w.shareFinal(sy, ZERO_LIGHT)` (the final blocks, fluid and cave share the proto slots; the all-zero light is
 *   uniform and stores no slot, SP4a spec §2.5), then for each section the settle changed `w.replaceFluid` (copy-on-
 *   write: blocks and cave stay shared) and `w.setGeneratedFluid` (the layer references the settled entry). A section
 *   where D placed a block gets `w.replaceBlocks`, `w.setGeneratedBlocks` and `w.setGeneratedFluid` instead. An
 *   unchanged section stays shared and carries no bit 6, since the proto carries none (§1.7); bit 6 in the settled
 *   bytes marks only the water/lava contacts (§4.1; SP7f spec §6.1).
 * - Step 2b, the reveal table (SP7b spec §3.3, §3.5, D19), after the settled writes and before the overlay, so it is
 *   the proto's alone: with a spring in the window and spring flow in K, `arrivalTable` gives each of K's spring-flow
 *   voxels its arrival hop, and its words (`packRevealWords`) go to `w.setRevealTable`; a column with no entry (and not
 *   truncated) holds no slot (`w.setRevealTable(null)`, rulings P13), which also releases a slot an earlier D left.
 * - SP5a (spec §2.5, D21), step 5 on the settled output: with a diff (the column's edit entries, `ColumnDiff`), each
 *   section holding entries is rebuilt from the settled section (the proto's where the settle changed nothing) plus the
 *   entries into this module's scratch and written with `w.replaceBlocks` (copy-on-write, so the proto and the layer
 *   keep their slots; no light written). Without a diff, or with an empty one, nothing more is written.
 *   `w.setDiffFlag()` marks the column for L's scan gate (D23) only when an entry writes a state that emits light (SP5b,
 *   lever 18f): generated terrain holds no emitter, so another overlay gives the scan nothing to find, and lava opens it
 *   by itself (`lightRegion`'s `anyLava`). A later D overlays the whole diff again, so a saved emitter is flagged again;
 *   the sim flags its own edits.
 * - Step 6, the final heightmaps of aux A (`finalHeightmaps.ts`, §3.2), over the final blocks and fluid: the proto's
 *   sections, the settled ones and the overlay's rebuilt ones (`nb.final` is null below Decorated), so WORLD_SURFACE
 *   and MOTION_BLOCKING count the waterfalls. No proto is freed.
 * - The tint of aux A (`writeTint`, SP8a spec §4.5): `tintTH` holds temperature and humidity per block column, the third
 *   byte 0, with a diff or without. It moves no block and is saved nowhere, so `decorate` keeps its stage version.
 * - The ice (SP8b1 spec §4.4; with `ctx.options.ice`), after the tint, whose temperatures it reads, and before the sections
 *   are written: the open water of K that T placed and that is cold enough turns to ice, `freeze`. It reads the settled
 *   fluids with the contact rock laid and never the diff, so a player's build changes no generated value.
 * `resetSeedMemo` (it empties the far memo too) and `seedMemoStatsInto` are the seed memo's test hooks.
 * `decorateStatsInto` is a test and bench hook (the last run's visits, seeds, changed sections, springs, reveal entries,
 * far reads, voxels no entry names, contact rounds and rocks, ice and the sources left open). Never commits: the caller
 * does (`fillColumnD`, `metrics/region.ts`). Follows the gen determinism rules.
 */
import { MIN_Y, REVEAL_ENTRIES_MAX, REVEAL_HEADER_WORDS, SETTLE_RADIUS } from '../../core/constants';
import { colKey, inWindow } from '../../core/coords';
import { deriveSeed, hash2 } from '../../core/hash';
import type { ColumnDiff as ColumnDiffT, ColumnView as ColumnViewT, ColumnWriter as ColumnWriterT, NeighborhoodReader as NeighborhoodReaderT } from '../../world/store/api';
import { FLUID_LAVA, FLUID_WATER, fluidType, NO_FLUID, WATER_SOURCE } from '../../world/blocks/fluid';
import { isPassable } from '../../world/blocks/fluidRules';
import { AIR, EMIT, FLUID_MODE, ICE, OBSIDIAN, STONE } from '../../world/blocks/index';
import { writeTint } from '../column/tintSampler';
import type { GenContext } from '../context';
import { freezes } from '../features/freeze';
import { arrivalTable, createRevealOut, createRevealScratch, findSprings, packRevealWords } from '../fluids/reveal';
import {
  createSettleContacts, createSettleScratch, isInColumnSeed, isSeedTarget, settleWindow, type SeedColumn, type SettleFar, type SettleFlowSink,
  type SettleSink, type SettleSource,
} from '../fluids/settle';
import { settleFarOf } from '../fluids/springs';
import { tEff } from '../surface/scan';
import { writeFinalHeightmaps } from './finalHeightmaps';

const COL_KEY = colKey;
const WRITE_HEIGHTMAPS = writeFinalHeightmaps;
const WRITE_TINT = writeTint;
const EMITS = EMIT;
const Y_MIN = MIN_Y;
const DRY = NO_FLUID;
const LAVA = FLUID_LAVA;
const WATER = FLUID_WATER;
const typeOf = fluidType;
const STOOD = OBSIDIAN;
const SUNK = STONE;
const AIR_ = AIR;
const ICE_ = ICE;
const STILL = WATER_SOURCE;
const DERIVE = deriveSeed;
const HASH2 = hash2;
const FREEZES = freezes;
const T_EFF = tEff;
/** 2^−32: a u32 hash times this lies in [0, 1). */
const INV_U32 = 1 / 4294967296;
const PASSABLE = isPassable;
const SEED = isInColumnSeed;
const TARGET = isSeedTarget;
const SETTLE = settleWindow;
const CREATE_SCRATCH = createSettleScratch;
const CREATE_CONTACTS = createSettleContacts;
const MODES = FLUID_MODE;
const FIND_SPRINGS = findSprings;
const ARRIVAL = arrivalTable;
const PACK_WORDS = packRevealWords;
const FAR_OF = settleFarOf;
const IN_WINDOW = inWindow;
const CREATE_REVEAL_OUT = createRevealOut;
const CREATE_REVEAL_SCRATCH = createRevealScratch;
const HEADER_WORDS = REVEAL_HEADER_WORDS;
const ENTRIES_MAX = REVEAL_ENTRIES_MAX;
/** The settle window (SP7f): its radius and side in columns, its width in voxels and K's index in it. */
const R = SETTLE_RADIUS;
const SIDE = 2 * R + 1;
const WIDTH = 16 * SIDE;
const CENTRE = R * SIDE + R;

/** Master §3.12's steps, in order; each places nothing until its features arrive (SP8b onwards). */
const STEPS: readonly string[] = [
  'raw_generation', 'lakes', 'local_modifications', 'underground_structures', 'surface_structures',
  'underground_ores', 'underground_decoration', 'fluid_springs', 'vegetal_decoration', 'top_layer_modification',
];

/** The final light D shares with: all zero, which `storeBytes` keeps as a uniform entry. */
const ZERO_LIGHT = new Uint8Array(4096);
/** Every section of a column, for a source column without aux B. */
const ALL_SECTIONS = 0xffffff;

/**
 * The centre column's 24 sections as the overlay and the heightmaps read them, set once per run: the proto's entry (a
 * section view or its uniform value), the settled scratch, or the overlay's rebuilt scratch.
 */
const SECTION_BLOCKS: Array<Uint16Array | number> = [];
const SECTION_FLUID: Array<Uint8Array | number> = [];

/** The overlay's rebuilt sections (SP5a), one scratch pair per section index, allocated on first use and reused. */
const REBUILT_BLOCKS: Uint16Array[] = [];
const REBUILT_FLUID: Uint8Array[] = [];
/** 1 for each section the current run's diff touches. */
const TOUCHED = new Uint8Array(24);
/** Whether the current run's diff writes a state that emits light (set by `rebuild`). */
let emitting = false;

/** The settle's changed sections of K: one scratch per section index (the proto's fluid plus the settled bytes). */
const SETTLED: Uint8Array[] = [];
/** 1 for each section of K the current run's settle changed. */
const CHANGED = new Uint8Array(24);
/** K's sections with a block D placed (`place`): one scratch per section index (the proto's blocks plus the placed ones). */
const PLACED: Uint16Array[] = [];
/** 1 for each section of K the current run placed a block in. */
const PLACED_IN = new Uint8Array(24);

/** The window's sections, at (dz + R)·SIDE + (dx + R) for column and then ·24 + sy, set once per run. */
const SRC_BLOCKS: Array<Uint16Array | number> = [];
const SRC_FLUID: Array<Uint8Array | number> = [];
const SRC_CAVE: Array<Uint8Array | number> = [];

/** The settle's scratch (one per worker), its seeds (packed window keys, grown by doubling) and the last run's stats. */
const SCRATCH = CREATE_SCRATCH();
let seeds = new Int32Array(4096);
let nSeeds = 0;
const BOX = new Int32Array(4);
const STATS = new Int32Array(11);
/** The settle's contact rock (SP8b1): the pairs of the protos and the rock found, by window key; empty between runs. */
const CONTACTS = CREATE_CONTACTS();

/**
 * Step 2b's state (SP7b): the window's springs (settle-packed, ascending; grown with the seeds), K's spring flow from the
 * two-phase settle (packed keys and final types, grown by doubling), the arrival's output and scratch, and the slot's
 * words.
 */
let springs = new Int32Array(4096);
let nSprings = 0;
let flowKeys = new Int32Array(1024);
let flowTypes = new Uint8Array(1024);
let nFlow = 0;
const REVEAL_OUT = CREATE_REVEAL_OUT();
const REVEAL_SCRATCH = CREATE_REVEAL_SCRATCH();
const REVEAL_WORDS = new Uint32Array(HEADER_WORDS + ENTRIES_MAX);

/** The window's world origin and K's, set once per run. */
let wx0 = 0;
let wz0 = 0;
let kx0 = 0;
let kz0 = 0;

/** The section entry `e` at voxel index `i` (a view or a uniform value). */
const at16 = (e: Uint16Array | number, i: number): number => (typeof e === 'number' ? e : e[i]!);
const at8 = (e: Uint8Array | number, i: number): number => (typeof e === 'number' ? e : e[i]!);

/**
 * The proto window over the views (SP7a spec §4.2), WIDTH voxels from x0 and from z0, read section by section; its blocks
 * with the settle's contact rock laid.
 */
const SOURCE: SettleSource & { x0: number; z0: number; x1: number; z1: number } = {
  x0: 0,
  z0: 0,
  x1: 0,
  z1: 0,
  block(x, y, z) {
    const u = x - wx0;
    const v = z - wz0;
    const yy = y - Y_MIN;
    if (CONTACTS.rocks.size > 0) {
      const rock = CONTACTS.rocks.get((yy * WIDTH + v) * WIDTH + u);
      if (rock !== undefined) return rock;
    }
    return at16(SRC_BLOCKS[((v >> 4) * SIDE + (u >> 4)) * 24 + (yy >> 4)]!, ((yy & 15) << 8) | ((v & 15) << 4) | (u & 15));
  },
  fluid(x, y, z) {
    const u = x - wx0;
    const v = z - wz0;
    const yy = y - Y_MIN;
    return at8(SRC_FLUID[((v >> 4) * SIDE + (u >> 4)) * 24 + (yy >> 4)]!, ((yy & 15) << 8) | ((v & 15) << 4) | (u & 15));
  },
  cave(x, y, z) {
    const u = x - wx0;
    const v = z - wz0;
    const yy = y - Y_MIN;
    return at8(SRC_CAVE[((v >> 4) * SIDE + (u >> 4)) * 24 + (yy >> 4)]!, ((yy & 15) << 8) | ((v & 15) << 4) | (u & 15));
  },
};

/** One source column of the window (`col` = (dz + R)·SIDE + dx + R) as §1.7's seed test reads it. */
const COLUMN: SeedColumn & { col: number } = {
  col: 0,
  passable(lx, y, lz) {
    const yy = y - Y_MIN;
    return PASSABLE(at16(SRC_BLOCKS[this.col * 24 + (yy >> 4)]!, ((yy & 15) << 8) | (lz << 4) | lx));
  },
  fluid(lx, y, lz) {
    const yy = y - Y_MIN;
    return at8(SRC_FLUID[this.col * 24 + (yy >> 4)]!, ((yy & 15) << 8) | (lz << 4) | lx);
  },
};
/** The other side of a boundary, as `COLUMN`. */
const ACROSS: SeedColumn & { col: number } = { col: 0, passable: COLUMN.passable, fluid: COLUMN.fluid };

/** Appends the seed at the window's world voxel (x, y, z), packed as `settleWindow` reads it (W = WIDTH). */
function addSeed(x: number, y: number, z: number): void {
  if (nSeeds === seeds.length) {
    const grown = new Int32Array(seeds.length * 2);
    grown.set(seeds);
    seeds = grown;
  }
  seeds[nSeeds++] = ((y - Y_MIN) * WIDTH + (z - wz0)) * WIDTH + (x - wx0);
}

/**
 * The seed memo (SP7f spec §6.5), one per worker: what the scans of a source column find, so the 25 windows that hold it
 * scan it once. A column's own list is good while its proto's stamp is (`protoStamp`), a border's while both columns' are,
 * so a column freed and made again, or another store's, is scanned anew. Each list keeps its scan's order, so the settle
 * gets the same seeds in the same order with and without the memo. The lists of touching pairs (SP8b1 spec §4.8) are kept
 * in the same way, made only by a run with the contacts on and not counted by the memo's stats.
 */
interface ColumnSeeds {
  /** The column's stamp: a different one drops all its lists. */
  readonly stamp: number;
  own: Int32Array | null;
  /** The seeds of the border with the +x and with the +z neighbour, and that neighbour's stamp. */
  east: Int32Array | null;
  eastStamp: number;
  south: Int32Array | null;
  southStamp: number;
  /** The pairs inside the column (`pairsIn`), and those of the same two borders (`pairsAcross`) with their own stamps. */
  pairs: Int32Array | null;
  eastPairs: Int32Array | null;
  eastPairsStamp: number;
  southPairs: Int32Array | null;
  southPairsStamp: number;
}
const SEED_MEMO = new Map<number, ColumnSeeds>();
/** The most columns the memo holds; the one it has held longest goes first. */
const MEMO_COLUMNS = 1024;
/** The last run's lists read from the memo, and scanned. */
let memoHits = 0;
let memoMisses = 0;
/**
 * The far memo, one per worker: what the point functions answer for the voxels outside the settle windows (`settleFarOf`) of
 * `farCtx`'s world, its proto fluid byte or −1 for rock, by world voxel. Each costs some 0.1 ms and the windows of
 * neighbours end on the same lines, so most are asked more than once. They depend on the world alone and never go stale.
 */
const FAR_MEMO = new Map<number, number>();
let farCtx: GenContext | null = null;
let farOf: SettleFar | null = null;
/** The most voxels the memo holds; the one it has held longest goes first. */
const MEMO_FAR = 16384;

/** `settleFarOf(ctx)` through the memo. */
function farOutside(ctx: GenContext): SettleFar {
  if (farOf !== null && farCtx === ctx) return farOf;
  FAR_MEMO.clear();
  const far = FAR_OF(ctx);
  const at = (x: number, y: number, z: number): number => {
    if (!IN_WINDOW(x, z)) return far.solid(x, y, z) ? -1 : far.fluid(x, y, z);
    const key = ((x + 0x80000) * 0x100000 + (z + 0x80000)) * 512 + (y - Y_MIN);
    let v = FAR_MEMO.get(key);
    if (v === undefined) {
      v = far.solid(x, y, z) ? -1 : far.fluid(x, y, z);
      if (FAR_MEMO.size >= MEMO_FAR) FAR_MEMO.delete(FAR_MEMO.keys().next().value!);
      FAR_MEMO.set(key, v);
    }
    return v;
  };
  farCtx = ctx;
  farOf = { solid: (x, y, z) => at(x, y, z) < 0, fluid: (x, y, z) => Math.max(0, at(x, y, z)) };
  return farOf;
}

/** The window's columns' stamps, set once per run. */
const STAMPS = new Float64Array(SIDE * SIDE);

/** The scans' output: seeds relative to their column, `(y + 64) << 10 | z << 5 | x` with x, z 0 … 16 (grown by doubling). */
let scanned = new Int32Array(4096);
let nScanned = 0;
const NO_SEEDS = new Int32Array(0);

/** Appends the scan's seed at (x, y, z), x and z from the column's corner. */
function found(x: number, y: number, z: number): void {
  if (nScanned === scanned.length) {
    const grown = new Int32Array(scanned.length * 2);
    grown.set(scanned);
    scanned = grown;
  }
  scanned[nScanned++] = ((y - Y_MIN) << 10) | (z << 5) | x;
}

/** A copy of what the scan found. */
const takeScan = (): Int32Array => (nScanned === 0 ? NO_SEEDS : scanned.slice(0, nScanned));

/** The memo's entry of source column `col`, a new one when it has none or another proto's. */
function seedsOf(col: number): ColumnSeeds {
  const key = COL_KEY((wx0 >> 4) + (col % SIDE), (wz0 >> 4) + ((col / SIDE) | 0));
  const stamp = STAMPS[col]!;
  let m = SEED_MEMO.get(key);
  if (m === undefined || m.stamp !== stamp) {
    SEED_MEMO.delete(key);
    if (SEED_MEMO.size >= MEMO_COLUMNS) SEED_MEMO.delete(SEED_MEMO.keys().next().value!);
    m = {
      stamp, own: null, east: null, eastStamp: -1, south: null, southStamp: -1,
      pairs: null, eastPairs: null, eastPairsStamp: -1, southPairs: null, southPairsStamp: -1,
    };
    SEED_MEMO.set(key, m);
  }
  return m;
}

/** Adds source column `col`'s `list` to the run's seeds. */
function addSeeds(col: number, list: Int32Array): void {
  const ox = wx0 + 16 * (col % SIDE);
  const oz = wz0 + 16 * ((col / SIDE) | 0);
  for (let i = 0; i < list.length; i++) {
    const s = list[i]!;
    addSeed(ox + (s & 31), Y_MIN + (s >> 10), oz + ((s >> 5) & 31));
  }
}

/** The in-column seeds of source column `col`, from the memo or the sections its aux B names (§1.7). */
function columnSeeds(nb: NeighborhoodReaderT, col: number): void {
  const m = seedsOf(col);
  if (m.own === null) {
    memoMisses++;
    const b = source(nb, (col % SIDE) - R, ((col / SIDE) | 0) - R).auxB();
    m.own = scanColumn(col, b === null ? ALL_SECTIONS : b.seedSections[0]!);
  } else memoHits++;
  addSeeds(col, m.own);
}

/** The in-column seeds of source column `col` in the sections `mask` names (§1.7). */
function scanColumn(col: number, mask: number): Int32Array {
  COLUMN.col = col;
  nScanned = 0;
  for (let sy = 0; sy < 24; sy++) {
    if (((mask >>> sy) & 1) === 0 || SRC_FLUID[col * 24 + sy] === DRY) continue;
    for (let i = 0; i < 4096; i++) {
      const lx = i & 15;
      const lz = (i >> 4) & 15;
      const y = Y_MIN + 16 * sy + (i >> 8);
      if (SEED(COLUMN, lx, y, lz)) found(lx, y, lz);
    }
  }
  return takeScan();
}

/** The cross-column seeds of the boundary between source columns `a` and `b` (`scanBoundary`), from the memo or the scan. */
function boundarySeeds(a: number, b: number, alongX: boolean): void {
  const m = seedsOf(a);
  const stamp = STAMPS[b]!;
  let list = alongX ? m.east : m.south;
  if (list === null || (alongX ? m.eastStamp : m.southStamp) !== stamp) {
    memoMisses++;
    list = scanBoundary(a, b, alongX);
    if (alongX) {
      m.east = list;
      m.eastStamp = stamp;
    } else {
      m.south = list;
      m.southStamp = stamp;
    }
  } else memoHits++;
  addSeeds(a, list);
}

/**
 * The cross-column seeds of the boundary between source columns `a` and `b` (`b` the +x neighbour of `a` when `alongX`,
 * else its +z neighbour), relative to `a`: a fluid voxel on one side beside a seed target on the other (§4.2). A section
 * pair whose fluid is uniform on both sides, both dry or both fluid, holds no seed and is skipped.
 */
function scanBoundary(a: number, b: number, alongX: boolean): Int32Array {
  nScanned = 0;
  for (let sy = 0; sy < 24; sy++) {
    const fa = SRC_FLUID[a * 24 + sy]!;
    const fb = SRC_FLUID[b * 24 + sy]!;
    if (typeof fa === 'number' && typeof fb === 'number' && (fa === DRY) === (fb === DRY)) continue;
    for (let ly = 0; ly < 16; ly++) {
      const y = Y_MIN + 16 * sy + ly;
      for (let t = 0; t < 16; t++) {
        // The voxel of `a` on the boundary and its neighbour in `b`.
        const alx = alongX ? 15 : t;
        const alz = alongX ? t : 15;
        const blx = alongX ? 0 : t;
        const blz = alongX ? t : 0;
        COLUMN.col = a;
        ACROSS.col = b;
        if (COLUMN.fluid(alx, y, alz) !== DRY && TARGET(ACROSS, blx, y, blz)) found(alx, y, alz);
        if (ACROSS.fluid(blx, y, blz) !== DRY && TARGET(COLUMN, alx, y, alz)) found(alongX ? 16 : t, y, alongX ? t : 16);
      }
    }
  }
  return takeScan();
}

/** The proto fluid's type at (lx, y, lz) of source column `col`, 0 above and below the world. */
function protoType(col: number, lx: number, y: number, lz: number): number {
  const yy = y - Y_MIN;
  return yy < 0 || yy >= 384 ? 0 : typeOf(at8(SRC_FLUID[col * 24 + (yy >> 4)]!, ((yy & 15) << 8) | (lz << 4) | lx));
}

/** Whether section `sy` of source column `col` holds proto lava. */
function hasLava(col: number, sy: number): boolean {
  const f = SRC_FLUID[col * 24 + sy]!;
  if (typeof f === 'number') return typeOf(f) === LAVA;
  for (let i = 0; i < 4096; i++) if (typeOf(f[i]!) === LAVA) return true;
  return false;
}

/** Added to the y of a listed lava voxel that has water right below it: a candidate for stone (`presetPairs`). */
const OVER_WATER = 512;

/**
 * The lava voxels of source column `col`'s proto that touch water inside the column: one with water above or beside it as
 * it is, and one with water right below with `OVER_WATER` added to its y (a voxel with both twice).
 */
function pairsIn(col: number): Int32Array {
  nScanned = 0;
  for (let sy = 0; sy < 24; sy++) {
    if (!hasLava(col, sy)) continue;
    for (let i = 0; i < 4096; i++) {
      const lx = i & 15;
      const lz = (i >> 4) & 15;
      const y = Y_MIN + 16 * sy + (i >> 8);
      if (protoType(col, lx, y, lz) !== LAVA) continue;
      if (protoType(col, lx, y + 1, lz) === WATER
        || (lx > 0 && protoType(col, lx - 1, y, lz) === WATER) || (lx < 15 && protoType(col, lx + 1, y, lz) === WATER)
        || (lz > 0 && protoType(col, lx, y, lz - 1) === WATER) || (lz < 15 && protoType(col, lx, y, lz + 1) === WATER)) found(lx, y, lz);
      if (protoType(col, lx, y - 1, lz) === WATER) found(lx, y + OVER_WATER, lz);
    }
  }
  return takeScan();
}

/** The proto lava voxels beside water across the boundary between source columns `a` and `b` (`scanBoundary`'s), relative to `a`. */
function pairsAcross(a: number, b: number, alongX: boolean): Int32Array {
  nScanned = 0;
  for (let sy = 0; sy < 24; sy++) {
    const fa = SRC_FLUID[a * 24 + sy]!;
    const fb = SRC_FLUID[b * 24 + sy]!;
    if (fa === DRY || fb === DRY || (typeof fa === 'number' && fa === fb)) continue;
    for (let ly = 0; ly < 16; ly++) {
      const y = Y_MIN + 16 * sy + ly;
      for (let t = 0; t < 16; t++) {
        const p = protoType(a, alongX ? 15 : t, y, alongX ? t : 15);
        const q = protoType(b, alongX ? 0 : t, y, alongX ? t : 0);
        if (p === LAVA && q === WATER) found(alongX ? 15 : t, y, alongX ? t : 15);
        else if (p === WATER && q === LAVA) found(alongX ? 16 : t, y, alongX ? t : 16);
      }
    }
  }
  return takeScan();
}

/** `pairsIn` of source column `col`, from the memo or the scan. */
function columnPairs(col: number): Int32Array {
  return (seedsOf(col).pairs ??= pairsIn(col));
}

/** `pairsAcross` of the boundary between source columns `a` and `b`, from the memo or the scan. */
function boundaryPairs(a: number, b: number, alongX: boolean): Int32Array {
  const m = seedsOf(a);
  const stamp = STAMPS[b]!;
  if (alongX) {
    if (m.eastPairs === null || m.eastPairsStamp !== stamp) {
      m.eastPairs = pairsAcross(a, b, true);
      m.eastPairsStamp = stamp;
    }
    return m.eastPairs;
  }
  if (m.southPairs === null || m.southPairsStamp !== stamp) {
    m.southPairs = pairsAcross(a, b, false);
    m.southPairsStamp = stamp;
  }
  return m.southPairs;
}

/** The window keys of the proto lava that turns (`presetPairs`' first pass). */
const TURNED = new Set<number>();

/**
 * Adds source column `col`'s `list` of pairs to the contacts' preset: with `below` false its lava beside or below water, to
 * obsidian (proto lava is a source), and with `below` true the water under its other lava, to stone.
 */
function addPairs(col: number, list: Int32Array, below: boolean): void {
  const ox = 16 * (col % SIDE);
  const oz = 16 * ((col / SIDE) | 0);
  for (let i = 0; i < list.length; i++) {
    const s = list[i]!;
    const yy = s >> 10;
    if ((yy >= OVER_WATER) !== below) continue;
    const lava = ((below ? yy - OVER_WATER : yy) * WIDTH + oz + ((s >> 5) & 31)) * WIDTH + ox + (s & 31);
    if (!below) {
      TURNED.add(lava);
      CONTACTS.preset.push(lava, STOOD);
    } else if (!TURNED.has(lava)) CONTACTS.preset.push(lava - WIDTH * WIDTH, SUNK);
  }
}

/**
 * The pairs of water and lava that touch in the window's protos as the contacts' preset (SP8b1 spec §4.8, step 1). Twice
 * over the columns: whether lava turns is known only once every border is read, and the water below it turns only if it
 * does not.
 */
function presetPairs(): void {
  TURNED.clear();
  for (let col = 0; col < SIDE * SIDE; col++) {
    addPairs(col, columnPairs(col), false);
    if (col % SIDE < SIDE - 1) addPairs(col, boundaryPairs(col, col + 1, true), false);
    if (col < SIDE * (SIDE - 1)) addPairs(col, boundaryPairs(col, col + SIDE, false), false);
  }
  for (let col = 0; col < SIDE * SIDE; col++) addPairs(col, columnPairs(col), true);
}

/** Puts block `state` with no fluid at K's voxel (lx, y, lz), in the scratches the writes and the later steps read. */
function place(lx: number, y: number, lz: number, state: number): void {
  const yy = y - Y_MIN;
  const sy = yy >> 4;
  const i = ((yy & 15) << 8) | (lz << 4) | lx;
  if (PLACED_IN[sy] === 0) {
    PLACED_IN[sy] = 1;
    const b = (PLACED[sy] ??= new Uint16Array(4096));
    const pb = SECTION_BLOCKS[sy]!;
    if (typeof pb === 'number') b.fill(pb);
    else b.set(pb);
    SECTION_BLOCKS[sy] = b;
    if (CHANGED[sy] === 0) {
      CHANGED[sy] = 1;
      const f = (SETTLED[sy] ??= new Uint8Array(4096));
      const pf = SECTION_FLUID[sy]!;
      if (typeof pf === 'number') f.fill(pf);
      else f.set(pf);
      SECTION_FLUID[sy] = f;
    }
  }
  PLACED[sy]![i] = state;
  SETTLED[sy]![i] = DRY;
}

/** Places K's contact rock, of all the window's. Records how many. */
function placeRocks(): void {
  let n = 0;
  for (const [key, state] of CONTACTS.rocks) {
    const lx = wx0 + (key % WIDTH) - kx0;
    const lz = wz0 + (((key / WIDTH) | 0) % WIDTH) - kz0;
    if (lx < 0 || lx >= 16 || lz < 0 || lz >= 16) continue;
    place(lx, Y_MIN + ((key / (WIDTH * WIDTH)) | 0), lz, state);
    n++;
  }
  STATS[8] = n;
}

/** Whether a voxel that fluid can enter is dry in the protos with the contact rock laid. */
const openAt = (x: number, y: number, z: number): boolean => PASSABLE(SOURCE.block(x, y, z)) && SOURCE.fluid(x, y, z) === DRY;

/** Whether the source at the world voxel (x, y, z) of K can feed a flow: an open voxel (`openAt`) lies below or beside it. */
function feeds(x: number, y: number, z: number): boolean {
  return (y > Y_MIN && openAt(x, y - 1, z)) || openAt(x - 1, y, z) || openAt(x + 1, y, z) || openAt(x, y, z - 1) || openAt(x, y, z + 1);
}

/** The temperature of K's block columns, at lz·16 + lx (`writeTint`'s). */
const COLUMN_T = new Float64Array(256);

/**
 * The ice (SP8b1 spec §4.4): in each of K's positions the highest voxel that is not dry air turns to ice if it is a water
 * source, T's own, is cold enough (`freezes`) and feeds no flow. Records how many, and how many cold ones feed.
 */
function freeze(ctx: GenContext): void {
  const { snowline, lapse, lapseBase } = ctx.params.surface;
  let coldest = Infinity;
  for (let p = 0; p < 256; p++) coldest = Math.min(coldest, COLUMN_T[p]!);
  let high = 23;
  while (high > 0 && SECTION_BLOCKS[high] === AIR_ && SECTION_FLUID[high] === DRY) high--;
  const top = Y_MIN + 16 * high + 15;
  // No voxel up to `top` is colder than this: a warm column ends here.
  if (T_EFF(coldest, top, lapse, lapseBase) >= snowline) return;
  const seed = DERIVE(ctx.seed, 'freeze');
  const patch = ctx.noise.get('surface.noises.patch')!;
  for (let p = 0; p < 256; p++) {
    const lx = p & 15;
    const lz = p >> 4;
    let y = top;
    while (y > Y_MIN && blockAt(lx, y, lz) === AIR_ && fluidAt(lx, y, lz) === DRY) y--;
    if (blockAt(lx, y, lz) !== AIR_ || fluidAt(lx, y, lz) !== STILL) continue;
    const x = kx0 + lx;
    const z = kz0 + lz;
    // A source that only the settle made is running water that met: it stays.
    if (SOURCE.fluid(x, y, z) !== STILL) continue;
    const te = T_EFF(COLUMN_T[p]!, y, lapse, lapseBase);
    if (te >= snowline) continue;
    // Below the edge band no wobble keeps it open, so only the band reads the noise and the hash.
    if (!FREEZES(te, snowline, Infinity, 1) && !FREEZES(te, snowline, patch.z2(x, z), HASH2(seed, x, z) * INV_U32)) continue;
    if (feeds(x, y, z)) {
      STATS[10]!++;
      continue;
    }
    place(lx, y, lz, ICE_);
    STATS[9]!++;
  }
}

/** Receives K's settled voxels (after convergence), each into its section's scratch over the proto's fluid. */
const SINK: SettleSink = {
  set(x, y, z, byte) {
    const yy = y - Y_MIN;
    const sy = yy >> 4;
    if (CHANGED[sy] === 0) {
      CHANGED[sy] = 1;
      const f = (SETTLED[sy] ??= new Uint8Array(4096));
      const pf = SRC_FLUID[CENTRE * 24 + sy]!;
      if (typeof pf === 'number') f.fill(pf);
      else f.set(pf);
    }
    SETTLED[sy]![((yy & 15) << 8) | ((z - kz0) << 4) | (x - kx0)] = byte;
  },
};

/** Receives K's spring flow (the two-phase settle's, SP7b spec §3.3), packed as the seeds are (W = WIDTH). */
const FLOW: SettleFlowSink = {
  flow(x, y, z, type) {
    if (nFlow === flowKeys.length) {
      const keys = new Int32Array(flowKeys.length * 2);
      keys.set(flowKeys);
      flowKeys = keys;
      const types = new Uint8Array(flowTypes.length * 2);
      types.set(flowTypes);
      flowTypes = types;
    }
    flowKeys[nFlow] = ((y - Y_MIN) * WIDTH + (z - wz0)) * WIDTH + (x - wx0);
    flowTypes[nFlow++] = type;
  },
};

/**
 * Rebuilds every section of `d` from K's settled sections (`SECTION_BLOCKS`, `SECTION_FLUID`) plus the entries into
 * the scratch, marking it in TOUCHED and setting `emitting` when an entry's state emits; entries in any order, a later
 * entry of the same voxel winning. Returns whether any section was rebuilt.
 */
function rebuild(d: ColumnDiffT): boolean {
  const { sy: dsy, idx: didx, value: dval } = d;
  TOUCHED.fill(0);
  emitting = false;
  for (let e = 0; e < dsy.length; e++) {
    const sy = dsy[e]!;
    if (TOUCHED[sy] === 0) {
      TOUCHED[sy] = 1;
      const b = (REBUILT_BLOCKS[sy] ??= new Uint16Array(4096));
      const f = (REBUILT_FLUID[sy] ??= new Uint8Array(4096));
      const pb = SECTION_BLOCKS[sy]!;
      const pf = SECTION_FLUID[sy]!;
      if (typeof pb === 'number') b.fill(pb);
      else b.set(pb);
      if (typeof pf === 'number') f.fill(pf);
      else f.set(pf);
    }
    const v = dval[e]!;
    REBUILT_BLOCKS[sy]![didx[e]!] = v >>> 8;
    REBUILT_FLUID[sy]![didx[e]!] = v & 255;
    if (EMITS[v >>> 8]! > 0) emitting = true;
  }
  return dsy.length > 0;
}

const blockAt = (lx: number, y: number, lz: number): number => {
  const yy = y + 64;
  const b = SECTION_BLOCKS[yy >> 4]!;
  return typeof b === 'number' ? b : b[((yy & 15) << 8) | (lz << 4) | lx]!;
};

const fluidAt = (lx: number, y: number, lz: number): number => {
  const yy = y + 64;
  const f = SECTION_FLUID[yy >> 4]!;
  return typeof f === 'number' ? f : f[((yy & 15) << 8) | (lz << 4) | lx]!;
};

/** The source column (cx + dx, cz + dz) at ≥ Proto; the coordinator runs D only once its whole 5 × 5 is there. */
function source(nb: NeighborhoodReaderT, dx: number, dz: number): ColumnViewT {
  const v = nb.proto(dx, dz);
  if (v === null) throw new Error(`decorateStage: source column (${nb.cx + dx}, ${nb.cz + dz}) is not at Proto`);
  return v;
}

/**
 * Step 2, the settle (SP7a spec §4.2): the window's sections, the seeds, the springs among them (SP7b spec §3.4), then
 * `settleWindow` with K as the box into SETTLED/CHANGED, two-phase with the springs (K's spring flow into FLOW), in rounds
 * with the contacts on (SP8b1 spec §4.8), whose rock stays in CONTACTS. False when `stop()` returned true (nothing written
 * anywhere). Records the stats.
 */
function settle(ctx: GenContext, nb: NeighborhoodReaderT, stop: () => boolean): boolean {
  wx0 = 16 * (nb.cx - R);
  wz0 = 16 * (nb.cz - R);
  kx0 = wx0 + 16 * R;
  kz0 = wz0 + 16 * R;
  SOURCE.x0 = wx0;
  SOURCE.z0 = wz0;
  SOURCE.x1 = wx0 + WIDTH;
  SOURCE.z1 = wz0 + WIDTH;
  nSeeds = 0;
  CHANGED.fill(0);
  // `findSprings` reads the protos through SOURCE: no rock may lie in it yet.
  CONTACTS.rocks.clear();
  CONTACTS.preset.length = 0;
  const contacts = ctx.options.contacts ? CONTACTS : null;
  for (let col = 0; col < SIDE * SIDE; col++) {
    // The stamp before the sections: if the column is made again between the two reads, its new sections are kept under
    // the old stamp, which no later read matches, and never old sections under the new stamp.
    STAMPS[col] = nb.protoStamp((col % SIDE) - R, ((col / SIDE) | 0) - R);
    const v = source(nb, (col % SIDE) - R, ((col / SIDE) | 0) - R);
    for (let sy = 0; sy < 24; sy++) {
      SRC_BLOCKS[col * 24 + sy] = v.sectionBlocks(sy);
      SRC_FLUID[col * 24 + sy] = v.sectionFluid(sy);
      SRC_CAVE[col * 24 + sy] = v.sectionCave(sy);
    }
  }
  memoHits = 0;
  memoMisses = 0;
  for (let col = 0; col < SIDE * SIDE; col++) columnSeeds(nb, col);
  for (let row = 0; row < SIDE; row++) {
    for (let k = 0; k < SIDE - 1; k++) {
      boundarySeeds(row * SIDE + k, row * SIDE + k + 1, true);
      boundarySeeds(k * SIDE + row, (k + 1) * SIDE + row, false);
    }
  }
  if (contacts !== null) presetPairs();
  BOX[0] = kx0;
  BOX[1] = kz0;
  BOX[2] = kx0 + 16;
  BOX[3] = kz0 + 16;
  if (springs.length < nSeeds) springs = new Int32Array(seeds.length);
  nSprings = FIND_SPRINGS(SOURCE, seeds, nSeeds, springs);
  nFlow = 0;
  const visits = SETTLE(SOURCE, seeds, nSeeds, BOX, SINK, SCRATCH, stop, MODES, nSprings > 0 ? springs : null, nSprings, FLOW, farOutside(ctx), contacts);
  if (visits < 0) return false;
  if (CONTACTS.rocks.size > 0) {
    // A spring that turned to rock is none.
    let n = 0;
    for (let i = 0; i < nSprings; i++) if (!CONTACTS.rocks.has(springs[i]!)) springs[n++] = springs[i]!;
    nSprings = n;
  }
  let changed = 0;
  for (let sy = 0; sy < 24; sy++) changed += CHANGED[sy]!;
  STATS[0] = visits;
  STATS[1] = nSeeds;
  STATS[2] = changed;
  STATS[5] = SCRATCH.farReads;
  STATS[7] = contacts === null ? 0 : contacts.rounds;
  return true;
}

/**
 * Step 2b (SP7b spec §3.3, §3.5, D19): K's reveal table from the last settle's springs and spring flow, through `w`;
 * no slot when it has no entry and is not truncated (rulings P13). Records the springs and the entries.
 */
function reveal(w: ColumnWriterT): void {
  REVEAL_OUT.count = 0;
  REVEAL_OUT.truncated = false;
  REVEAL_OUT.dropped = nFlow;
  if (nSprings > 0 && nFlow > 0) {
    ARRIVAL(SOURCE, springs, nSprings, BOX, flowKeys, flowTypes, nFlow, REVEAL_OUT, REVEAL_SCRATCH, MODES, SCRATCH.endedOn);
  }
  STATS[3] = nSprings;
  STATS[4] = REVEAL_OUT.count;
  STATS[6] = REVEAL_OUT.dropped;
  if (REVEAL_OUT.count === 0 && !REVEAL_OUT.truncated) {
    w.setRevealTable(null);
    return;
  }
  w.setRevealTable(REVEAL_WORDS.subarray(0, PACK_WORDS(REVEAL_OUT, REVEAL_WORDS)));
}

/**
 * Test and bench hook: the last completed run's [visits, seeds, changedSections, springs, revealEntries, farReads,
 * dropped, rounds, rocks, ice, open] into `out[0 … 10]` (the settle's pops, the seeds it was given, K's sections it
 * changed, contact rock and ice not counted, the springs found among the seeds, the entries of K's reveal table: 0 without
 * one or when truncated, the voxels it read outside its window: 0 unless they could change K, K's spring-flow voxels the table may not name, SP7f
 * spec §6.4, the settles run with the contacts on, 0 with them off, K's contact rocks, SP8b1 spec §4.8, its ice, and its
 * sources cold enough for ice that were left open since they feed a flow, §4.4); a shorter `out` takes the first values.
 */
export function decorateStatsInto(out: Int32Array): void {
  out[0] = STATS[0]!;
  out[1] = STATS[1]!;
  out[2] = STATS[2]!;
  out[3] = STATS[3]!;
  out[4] = STATS[4]!;
  out[5] = STATS[5]!;
  out[6] = STATS[6]!;
  out[7] = STATS[7]!;
  out[8] = STATS[8]!;
  out[9] = STATS[9]!;
  out[10] = STATS[10]!;
}

/** Test hook: empties the seed memo and the far memo. */
export function resetSeedMemo(): void {
  FAR_MEMO.clear();
  SEED_MEMO.clear();
}

/**
 * Test hook: the last run's [hits, misses] of the seed memo (65 lists a run: 25 columns, 40 borders) and the columns it
 * holds now, into `out[0 … 2]`; the lists of touching pairs are not counted; a shorter `out` takes its first values.
 */
export function seedMemoStatsInto(out: Int32Array): void {
  out[0] = memoHits;
  out[1] = memoMisses;
  out[2] = SEED_MEMO.size;
}

/**
 * Decorates column K = (nb.cx, nb.cz) through `w` (a writer of K reopened at Proto): the steps over the 3 × 3, the
 * settle over the 5 × 5, the shares, K's contact rock (SP8b1), the tint (`tintTH`: T and H of every block column, one byte
 * each, SP8a spec §4.5), its ice (SP8b1), the changed sections with their generated layers, the reveal table (SP7b), the
 * overlay of `diff` (SP5a; null, the default, overlays nothing) and the final heightmaps. False, with nothing written, as
 * soon as `stop()` returns true.
 */
export function decorateStage(ctx: GenContext, nb: NeighborhoodReaderT, w: ColumnWriterT, stop: () => boolean, diff: ColumnDiffT | null = null): boolean {
  for (let dz = -1; dz <= 1; dz++) {
    for (let dx = -1; dx <= 1; dx++) {
      source(nb, dx, dz);
      for (let i = 0; i < STEPS.length; i++) {
        if (stop()) return false;
        // Master §3.12: every feature of step STEPS[i] of the biomes present in this source column; none yet.
      }
    }
  }
  if (stop()) return false;
  try {
    if (!settle(ctx, nb, stop)) return false;
    const k = source(nb, 0, 0);
    w.clearGeneratedFluid();
    for (let sy = 0; sy < 24; sy++) {
      w.shareFinal(sy, ZERO_LIGHT);
      SECTION_BLOCKS[sy] = k.sectionBlocks(sy);
      SECTION_FLUID[sy] = k.sectionFluid(sy);
    }
    for (let sy = 0; sy < 24; sy++) if (CHANGED[sy] === 1) SECTION_FLUID[sy] = SETTLED[sy]!;
    PLACED_IN.fill(0);
    placeRocks();
    WRITE_TINT(ctx, nb.cx, nb.cz, w.aux().tintTH, ctx.options.ice ? COLUMN_T : null);
    STATS[9] = 0;
    STATS[10] = 0;
    if (ctx.options.ice) freeze(ctx);
    for (let sy = 0; sy < 24; sy++) {
      if (PLACED_IN[sy] === 1) {
        w.replaceBlocks(sy, PLACED[sy]!, SETTLED[sy]!);
        w.setGeneratedBlocks(sy);
        w.setGeneratedFluid(sy);
      } else if (CHANGED[sy] === 1) {
        w.replaceFluid(sy, SETTLED[sy]!);
        w.setGeneratedFluid(sy);
      }
    }
    reveal(w);
    if (diff !== null && rebuild(diff)) {
      for (let sy = 0; sy < 24; sy++) {
        if (TOUCHED[sy] === 0) continue;
        const b = REBUILT_BLOCKS[sy]!;
        const f = REBUILT_FLUID[sy]!;
        w.replaceBlocks(sy, b, f);
        SECTION_BLOCKS[sy] = b;
        SECTION_FLUID[sy] = f;
      }
      if (emitting) w.setDiffFlag();
    }
    WRITE_HEIGHTMAPS(blockAt, fluidAt, w.aux());
  } finally {
    // Holds no slot view past the run, and no rock.
    CONTACTS.rocks.clear();
    SECTION_BLOCKS.length = 0;
    SECTION_FLUID.length = 0;
    SRC_BLOCKS.length = 0;
    SRC_FLUID.length = 0;
    SRC_CAVE.length = 0;
  }
  return true;
}
