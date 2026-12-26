/**
 * The permanence classifier (SP7c spec §2.3, D17, D29; Point 2 (b)), owned by the sim worker: an untouched generated
 * water or lava voxel is **permanent** (the sea, rivers, springs, big lakes, caves and lava pools and what they feed,
 * never running out) or **finite** (the volume of a small lake, closed flooded cave or lava pool, by SP7d's R-A′ below),
 * a pure function of the seed, the params and the voxel's position over generated data only, never the current world.
 * - **Rule 1** (a proto fluid voxel; every proto fluid voxel is a source): untagged lava (cave byte 0) is a
 *   spring's, permanent, and tagged lava takes its class from its column's connection search (SP7e spec §9.1). Of water:
 *   a spring by SP7b's `springOutlet` (Spec correction 2), read through a `SettleSource` over the proto views of the
 *   voxel's column's 3 × 3 (x0 = 16(cx − 1) … x1 = 16(cx + 2), likewise z), is permanent; untagged water (cave byte 0)
 *   is **open water** (permanent) unless the column sample's `lakeMask` at the nearest quart corner
 *   (`nearestCornerIndex`, the corner the aquifer filled it from) is 1, and is then **lake water**; tagged water (cave
 *   byte ≠ 0) and lake water (SP7d spec §9.2, D12) take their class from their column's connection search.
 * - **The connection search** (Point 2 (b); SP7d D12): at most once per column C per cache life, at the first
 *   `classOf` of a tagged or lake voxel of C, over C's window W (C's 3 × 3, 48 × 48 blocks, y −64 … 319; never read
 *   outside it): a BFS over 6-neighbours from each tagged or lake proto water voxel of C, through tagged and lake proto
 *   water inside W (one path: a lake on a flooded cave is one body, a cave joined to the sea through a lake is joined).
 *   The same search takes C's tagged proto lava, each component through standing fluid of its seed's type only (SP7e
 *   spec §9.1). A component of water **joins** when one of its voxels is a 6-neighbour, inside W, of open water (springs
 *   are not targets); one of lava never does. Open water is a target, never a path, lake water a path, never a target,
 *   and flowing (non-proto) fluid neither.
 *   By rule R-A′ (SP7d spec §9.1, D11; `bodyPermanent`) C's voxels of a component are permanent when it
 *   joins, reaches W's outer ring (a **bound hit**: a share made permanent by the bound, counted), holds more than
 *   `PERMANENT_BODY_VOXELS` voxels, or does not fit R-A′'s footprint (`footprintFitsAxis`, its x/z bounding box tracked
 *   from the popped voxels while it has not reached the ring); the rest of C's tagged fluid and lake water is finite.
 *   So a finite body holds at most 1,000 voxels and lies strictly inside the window of every column it occupies, each of
 *   whose searches sees it whole and gives it the same class. Only C's voxels take C's result: a neighbour's voxels
 *   take their own column's search, so a class never depends on the touch order. A missing proto or sample of the
 *   3 × 3 gives `CLASS_MISSING`, nothing marked.
 * - **Rule 2** (a voxel that is not proto fluid; D17; SP7f spec §7.2): a dry voxel is `CLASS_FINITE` (the sim never
 *   asks). A voxel of water or lava is a generated flow, permanent or finite by the **walk upstream** (`flowWalk.ts`, one
 *   walk a fluid: SP7e spec §9.1) over the generated values of the loaded columns, each proto source it reaches classified
 *   by its own column's rule 1 (a tagged or lake source by its column's own search, SP7d D12). The walk keeps the answer
 *   of every flow it meets, and the voxel asked is kept in its column's entry too.
 *   - **The fast path** (default on; `fastPath: false` is a test hook): C's reveal table (SP7b's phase 2, `REC_REVEAL`)
 *     present, not truncated, and listing every flow of one fluid in C → no walk for that fluid, those voxels permanent (a
 *     listed voxel was dry without the springs, so only a spring's fluid reaches it). C's flows are scanned for it once,
 *     at the first one asked. The table lists both fluids and each is judged alone: one listing only some of a fluid's
 *     flows decides nothing for it, and nothing against the other.
 *   - A column the walk needs that is not loaded → `CLASS_MISSING` for the voxel asked; C's other flows keep theirs.
 * - **The data reach**: `classOf` reads the protos of the voxel's column's 3 × 3, and rule 2 whatever columns its walk
 *   passes, and the 3 × 3 around a source it reaches. A tick popping a voxel of column P reads the classes of P's 3 × 3,
 *   so it waits for the protos of P's 9 × 9 (`tickReady`: 1, the settle's window `SETTLE_RADIUS`, and 1 for a source's
 *   3 × 3); the engine parks P's ticks until then. A walk can go farther (in 8 caves regions at SP7f's Task 12 its source
 *   lay up to 4 columns away, more than 2 for about 1 % of the flows), so a tick whose walk needs data that is not there
 *   parks too.
 * - **Open water at a glance** (`openWater`, §3.4 "Classes on the map"): rule 1's untagged permanent test alone over the
 *   voxel's column's own proto and sample, for the drain map, which reads the current world of P's 5 × 5 and cannot
 *   afford the exact classes (they would read the protos of an 11 × 11). A pure function of generated data, so each
 *   answer read with the proto present is kept in the column's entry (two more bitsets, `open`/`openKnown`, allocated at
 *   the first one kept) until `drop`/`dropAll` (rulings R26: the drain map asks it for every water voxel it reads).
 * - **The cache**: per column (`colKey`), two bitsets over its 98,304 voxels, index (y + 64)·256 + lz·16 + lx (`perm`,
 *   the class; `known`, classified), and the column's sample, built by `inp.sample` once per column life and kept until
 *   `drop`/`dropAll` (a column freed, a terrain Apply). `CLASS_MISSING` (missing data, as above, or a null sample) is
 *   never cached: the caller parks and asks again. Nothing is saved; a reload re-derives the same classes (D17).
 * - **Resumable work** (§2.3's first lever, the held tick; Task 40a): `prepare(cx, cz, budget)` advances a column's
 *   work, its search (a scan first decides whether it holds tagged fluid or lake water: none, nothing to search), then its
 *   rule 2 (the flows scan and the fast path, then each flow's walk in index order), each search a walk's source needs
 *   run in turn, spending visits until the budget ends, and keeps where it stopped: one search (its column, the BFS
 *   queue and visited bitset, the seed scan's index, the open component) and one rule 2 (its column and the next flow,
 *   the walk holding its own questions) in progress at a time; starting another column's drops it (it restarts when asked
 *   again, the engine's pre-pass asking in a fixed order so it does not). Each unit is charged its visits (a pop or a
 *   skipped section 1, a sample's build, a section scanned voxel by voxel, a walk's visit: the module's constants), at
 *   most the call's whole budget and once per position, so a call's first unit always runs and every call makes progress.
 *   `classOf` runs the same steps with no budget (finishing one in progress), so its classes and the prepared ones are
 *   the same. `ready` reads whether a column's search and rule 2 ended (or its last `prepare` met missing data that
 *   is still away).
 * - **Sections** (Task 40a): the window's fluid and cave reads, and rule 2's scans and walks, go through the views'
 *   sections (`sectionFluid`/`sectionCave`, a uniform section skipped whole), not the per-voxel chain.
 * - **Presence and the held views** (rulings R12, R15): `inp.hasProto` (the store's table lookup and alive bit, a
 *   required input, so no caller can leave it out) tests a proto's presence without building a view, and each
 *   column's proto view is held once fetched, so a window's nine views, `tickReady`'s 81 tests and `openWater`'s read
 *   cost map lookups. A view reads its column's record live, so a held view is read only after the presence test
 *   passes; `drop` releases the column's view, and with it every window holding the column, `dropAll` every view.
 * - **Columns left behind** (SP7e spec §9.7): the engine drops the notes of columns far from the simulated area, by
 *   `columns` (what holds some) and `searching` (the 9 × 9 of the work in progress). A `drop` starts that work again only
 *   where `searching` holds; a walk past its 9 × 9 asks again for what was dropped there.
 */
import { HEIGHT, MIN_Y, REVEAL_HEADER_WORDS, SETTLE_RADIUS } from '../core/constants';
import { colKey, colKeyCx, colKeyCz, SECTION_VOXELS, SECTIONS } from '../core/coords';
import { revealEntryIndex } from '../core/revealEntry';
import { buildColumnSample, nearestCornerIndex, newColumnSample, type ColumnSample } from '../gen/column/columnStage';
import type { GenContext } from '../gen/context';
import { springOutlet } from '../gen/fluids/reveal';
import type { SettleSource } from '../gen/fluids/settle';
import { FLUID_LAVA, FLUID_WATER, fluidType, hasFluid } from '../world/blocks/fluid';
import type { ColumnView } from '../world/store/api';
import { CLASS_FINITE, CLASS_MISSING, CLASS_PERMANENT, createFlowWalk, WALK_UNFINISHED, type FlowWorld } from './flowWalk';
import { PERMANENT_BODY_VOXELS } from './simLimits';

/** `classOf`'s answers: finite, permanent, and not classifiable now (never cached). */
export { CLASS_FINITE, CLASS_MISSING, CLASS_PERMANENT };

/**
 * The proto view's reads the classifier uses (`revealTable` for rule 2's fast path, Task 12; the section reads for the
 * scans and the search, Task 40a).
 */
export type ProtoColumn = Pick<ColumnView, 'block' | 'fluid' | 'cave' | 'revealTable' | 'sectionBlocks' | 'sectionFluid' | 'sectionCave'>;

/** The generated data the classifier reads, each null while the column's data is missing. */
export interface PermanenceInputs {
  /** The retained proto set of column (cx, cz) (`store.proto`). */
  proto(cx: number, cz: number): ProtoColumn | null;
  /**
   * Whether `proto(cx, cz)` would answer a view, building none (`store.hasProto`); the proto views are held per column
   * behind it (the module comment). Required (rulings R15): without it `tickReady` would build 81 views per check.
   */
  hasProto(cx: number, cz: number): boolean;
  /** The column's generated value (`store.generated`; rule 2, Task 12). */
  generated(cx: number, cz: number): ProtoColumn | null;
  /**
   * Whether the column is decorated (`store.hasFinal`, a table lookup, SP7f Task 23a): below Decorated `generated`
   * answers the proto's fluid, not D's, and rule 2 reads the column as missing (spec §7.2: the walk never guesses).
   * Required, so that no wiring leaves it out unseen (as `FluidSimOptions.lacked`, rulings R50): a world built whole
   * passes `() => true`.
   */
  decorated(cx: number, cz: number): boolean;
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
  /**
   * Connection searches run (totals over the instance's life, as the fields below). In prepare mode a search re-run
   * after a drop or a restart counts its searches, components and classified voxels again, so the recorded figures can
   * read high there; the classes do not change.
   */
  searches: number;
  /** Voxels the searches visited (popped), all searches together. */
  searchVisits: number;
  /** The most voxels one search visited. */
  searchVisitsMax: number;
  /** The searches' components (one per BFS started from a voxel of the searched column). */
  components: number;
  /**
   * Components that reached their window's outer ring unjoined (bound hits: a share made permanent by the bound, SP7d
   * spec §9.1). Each component is counted under its first reason of R-A′, in the order joined, bound, size, footprint.
   */
  componentsAtBound: number;
  /** Components neither joined nor at the bound made permanent by their size (more than `PERMANENT_BODY_VOXELS` voxels). */
  componentsBySize: number;
  /** Components neither joined, at the bound nor over the size made permanent by R-A′'s footprint. */
  componentsByFootprint: number;
  /** Rule 2's walks run to a class (none for a flow an earlier walk met, nor where the fast path served). */
  walks: number;
  /**
   * The most visits one walk made. It can read low: a `classOf` that comes while `prepare` is inside a walk of the other
   * fluid does not count the visits that walk had made so far. A recorded figure; no class depends on it.
   */
  walkVisitsMax: number;
  /** The farthest a walk went from its voxel's column, in columns (Chebyshev), the sources it asked included. */
  walkReach: number;
  /** Flows nothing generated gives their value (a window's edge, or for water a lava contact beside them). */
  orphans: number;
  /** Columns whose rule 2 the reveal table's fast path served, for one fluid or both. */
  fastPathColumns: number;
}

/** `createPermanence`'s options. */
export interface PermanenceOptions {
  /** Rule 2's reveal-table fast path (default true; false always walks: a test hook). */
  fastPath?: boolean;
  /**
   * Called right before each connection search (`'start'`, visits 0) and right after it (`'end'`, the voxels it
   * visited), so a caller can time the search (`sim/` reads no clock).
   */
  onSearch?(phase: 'start' | 'end', visits: number): void;
}

export interface Permanence {
  /** The class of world voxel (x, y, z), y in −64 … 319 (else `RangeError`): `CLASS_FINITE`, `CLASS_PERMANENT` or `CLASS_MISSING`. */
  classOf(x: number, y: number, z: number): number;
  /**
   * Whether world voxel (x, y, z) is open water by rule 1's untagged test alone (§3.4 "Classes on the map"): proto
   * water with cave byte 0 whose nearest quart corner (its column's sample) is not a lake's. It reads the column's own
   * proto and sample only: no spring test (untagged water under such a corner is permanent, a spring or not), no
   * connection search, no walk; false without the proto or the sample, or for y outside −64 … 319 (the safe
   * side: the drain map then reads the water as finite). An answer read with the proto present is kept in the column's
   * entry until `drop`/`dropAll` and answered without reading the proto again (a pure function of generated data: the
   * engine asks it only inside a ticking column's 5 × 5, whose protos `tickReady` holds).
   */
  openWater(x: number, y: number, z: number): boolean;
  /**
   * Whether every proto of the 9 × 9 centred on column (cx, cz) is present: a tick popping a voxel of the column reads
   * the classes of its 3 × 3 (the module comment, "The data reach"; SP7f spec §7.5); false parks the column's ticks.
   * Tests the protos' presence only (`inp.hasProto`, building no view; no sample, no entry). A column of it not yet
   * decorated does not park the tick: a walk that reads it parks its voxel (`inp.decorated`, Task 23a; spec §7.2),
   * which keeps §7.5's ticking columns as they were.
   */
  tickReady(cx: number, cz: number): boolean;
  /**
   * The held tick's resumable work (§2.3's first lever, Task 40a): advances column (cx, cz)'s connection search and
   * rule-2 walks, the searches their sources need included, spending at most `budget` visits
   * (`SIM_SEARCH_VISITS` per tick in the engine), and returns the visits spent. The work stops where the budget ends
   * and resumes there at the next call (the module comment, "Resumable work"); its classes are the instant ones.
   */
  prepare(cx: number, cz: number, budget: number): number;
  /**
   * Whether column (cx, cz)'s work is complete: its search and its walks ended (so every class of its voxels is
   * read from the cache or rule 1, with no search or walk), or its last `prepare` ended on missing data (nothing
   * marked; `classOf` answers `CLASS_MISSING` there as before, so a tick is never held for data that is not there) and
   * no column it lacked is there yet, with its proto and decorated: from then on it is to be prepared again.
   */
  ready(cx: number, cz: number): boolean;
  /**
   * A column (`colKey`) whose missing proto gave `classOf`'s last `CLASS_MISSING`: while it is away, `classOf` answers
   * that voxel the same. NaN when a sample was missing, or before any.
   */
  readonly lacked: number;
  /** The colKeys of the columns with notes (an entry, a held view, what one lacks, a walk's answers), ascending. */
  columns(): Float64Array;
  /**
   * Whether column (cx, cz) lies in the 9 × 9 of a search or walk in progress: the work belongs to a column within 4 of
   * it on both axes. A walk may leave the 9 × 9; what it reads past that and finds dropped it asks for again. False with
   * none in progress.
   */
  searching(cx: number, cz: number): boolean;
  /**
   * Forgets column (cx, cz)'s notes (its cache entry, its sample included, its held view, its walks' answers); the work
   * in progress starts again only where it may read the column (`searching`).
   */
  drop(cx: number, cz: number): void;
  /** Forgets every column's entry (a terrain Apply). */
  dropAll(): void;
  /** Drops every class and answers "unknown" until `open`: `classOf` CLASS_MISSING, `openWater` false, `ready` and `tickReady` false. */
  close(): void;
  open(): void;
  readonly stats: PermanenceStats;
}

/**
 * What rule R-A′ reads of one search component (SP7d spec §9.1, D11): its join and bound flags, its voxel count and its
 * x/z bounding box in world blocks.
 */
export interface BodyFacts {
  readonly joined: boolean;
  readonly atBound: boolean;
  readonly voxels: number;
  readonly minX: number;
  readonly maxX: number;
  readonly minZ: number;
  readonly maxZ: number;
}

/**
 * Rule R-A′'s footprint on one axis (SP7d spec §9.1, D11): with a = ⌊min/16⌋, a body spanning min … max fits when both
 * lie in column a, or max lies in column a + 1 with min ≥ 16a + 1 and max ≤ 16a + 30, so it lies strictly inside the
 * 3 × 3 window of every column it occupies.
 */
export function footprintFitsAxis(min: number, max: number): boolean {
  const lo = 16 * Math.floor(min / 16);
  return max <= lo + 15 || (min >= lo + 1 && max <= lo + 30);
}

/**
 * Rule R-A′ (SP7d spec §9.1, D11): a component is permanent when it is joined to open water, reaches its window's outer
 * ring, holds more than `PERMANENT_BODY_VOXELS` voxels, or does not fit the footprint on x or z. `type` is the body's
 * fluid: lava is never joined (SP7e spec §9.1), so `b.joined` is ignored for it.
 */
export function bodyPermanent(b: BodyFacts, type: number): boolean {
  return (b.joined && type !== LAVA) || b.atBound || b.voxels > BODY_VOXELS
    || !footprintFitsAxis(b.minX, b.maxX) || !footprintFitsAxis(b.minZ, b.maxZ);
}

// Imported values are read through top-level aliases (hot modules: vitest turns an import binding into a getter).
const Y_MIN = MIN_Y;
const Y_END = MIN_Y + HEIGHT;
const WATER = FLUID_WATER;
const LAVA = FLUID_LAVA;
const TYPE_OF = fluidType;
const HAS_FLUID = hasFluid;
const SPRING_OUTLET = springOutlet;
const CORNER = nearestCornerIndex;
const KEY = colKey;
const BODY_VOXELS = PERMANENT_BODY_VOXELS;
/** A column's voxels, and its bitsets' bytes (12,288). */
const COLUMN_VOXELS = HEIGHT * 256;
const BITSET_BYTES = COLUMN_VOXELS >> 3;
/** A column's sections, and a section's voxels (index ly·256 + lz·16 + lx: a column index's low 12 bits). */
const SECTION_COUNT = SECTIONS;
const SECTION = SECTION_VOXELS;
/** The window's side in blocks (a column's 3 × 3), its layer and its voxels (884,736). */
const WIN = 48;
const WIN_LAYER = WIN * WIN;
const WIN_VOXELS = HEIGHT * WIN_LAYER;
/**
 * `ruleOne`'s answers for tagged fluid or lake water (the connection search classifies it, SP7d D12) and for a voxel
 * without proto fluid.
 */
const TAGGED = 2;
const NOT_PROTO = 3;
const ENTRY_INDEX = revealEntryIndex;
/** The reveal table's header (SP7b spec §3.5): word 0 the count in bits 0-15 and the truncated flag in bit 16. */
const TABLE_HEADER = REVEAL_HEADER_WORDS;
const TABLE_COUNT = 0xFFFF;
const TABLE_TRUNCATED = 1 << 16;
/** `tickReady`'s and `searching`'s reach in columns: the 3 × 3 a tick reads, the walk's columns and a source's 3 × 3 (SP7f spec §7.5). */
const TICK_REACH = SETTLE_RADIUS + 2;
/** A work step's outcomes (the module comment, "Resumable work"): done; data missing (nothing marked); out of budget. */
const DONE = 0;
const MISSING = 1;
const OUT = 2;
/** `protoClass`'s answer when the budget ended first (its column's search resumable). */
const OUT_CLASS = -2;
/**
 * The visits each unit of work is charged (the module comment, "Resumable work"; calibrated so a visit costs about
 * what a search's pop does, Task 40a): a pop of the search 1; a column sample's build; a section scanned voxel by voxel
 * (one holding no fluid at a glance: 1); a whole-column scan at a glance; a walk's visit.
 */
const SAMPLE_VISITS = 8192;
const SECTION_VISITS = 256;
const COLUMN_SCAN_VISITS = 512;
const WALK_VISITS = 4;

/** Shared read-only sections holding one byte everywhere, by byte (a uniform section's reads); built at first use. */
const UNIFORM: Array<Uint8Array | null> = new Array<Uint8Array | null>(256).fill(null);

/** A section read's answer (`sectionFluid`/`sectionCave`: the slot, or the uniform byte) as an array. */
function sectionArray(a: Uint8Array | number): Uint8Array {
  if (typeof a !== 'number') return a;
  return UNIFORM[a] ?? (UNIFORM[a] = new Uint8Array(SECTION).fill(a));
}

/** Whether a section's fluid answer may hold fluid: a slot, or a uniform byte of water or lava. */
function mayHoldFluid(a: Uint8Array | number): boolean {
  return typeof a !== 'number' || HAS_FLUID(a);
}

/** The type of the flow in slot j of a section: the generated fluid `gs`'s where the proto's `ps` holds none; 0 for no flow. */
function flowIn(gs: Uint8Array | number, ps: Uint8Array | number, j: number): number {
  const b = typeof gs === 'number' ? gs : gs[j]!;
  return HAS_FLUID(b) && !HAS_FLUID(typeof ps === 'number' ? ps : ps[j]!) ? TYPE_OF(b) : 0;
}

/**
 * A column's cache entry: the classes (`perm`), which voxels hold one (`known`), the column's sample, and whether its
 * connection search has run.
 */
interface ColumnEntry {
  readonly perm: Uint8Array;
  readonly known: Uint8Array;
  readonly sample: ColumnSample;
  /**
   * Every tagged or lake voxel of the column is classified (its search ran, or it holds no tagged fluid or lake water:
   * `prepare`'s scan).
   */
  searched: boolean;
  /** `prepare`'s scan found tagged fluid or lake water in the column (its search is then due). */
  tagged: boolean;
  /** Rule 2 has scanned the column's flows: the fast path served a fluid's, or each of them takes its walk. */
  scanned: boolean;
  /** Rule 2 has classified every flow of the column. */
  walked: boolean;
  /** `openWater`'s kept answers (null until the first is kept): the answer, and answered. */
  open: Uint8Array | null;
  openKnown: Uint8Array | null;
}

/**
 * The proto views of a column's 3 × 3 as a `SettleSource` at world voxels (`springOutlet` reads nothing outside the
 * window); `views` in row order (z outer, x inner), loaded for one call and released after it. `fluid` and `cave` read
 * through the views' sections, fetched at their first read after a load (`clearSections` at each load and release: a
 * section is read only while its column is held), so the search's per-voxel reads are array reads (Task 40a).
 */
class WindowSource implements SettleSource {
  x0 = 0;
  z0 = 0;
  x1 = 0;
  z1 = 0;
  readonly views: Array<ProtoColumn | null> = [null, null, null, null, null, null, null, null, null];
  /** Window column k's fluid and cave sections, section sy at k · 24 + sy. */
  readonly fsec: Array<Uint8Array | null> = new Array<Uint8Array | null>(9 * SECTION_COUNT).fill(null);
  readonly csec: Array<Uint8Array | null> = new Array<Uint8Array | null>(9 * SECTION_COUNT).fill(null);
  view(x: number, z: number): ProtoColumn { return this.views[((z - this.z0) >> 4) * 3 + ((x - this.x0) >> 4)]!; }
  block(x: number, y: number, z: number): number { return this.view(x, z).block(x & 15, y, z & 15); }
  fluid(x: number, y: number, z: number): number {
    const yy = y - Y_MIN;
    const i = (((z - this.z0) >> 4) * 3 + ((x - this.x0) >> 4)) * SECTION_COUNT + (yy >> 4);
    const s = this.fsec[i] ?? (this.fsec[i] = sectionArray(this.views[(i / SECTION_COUNT) | 0]!.sectionFluid(yy >> 4)));
    return s[((yy & 15) << 8) | ((z & 15) << 4) | (x & 15)]!;
  }
  cave(x: number, y: number, z: number): number {
    const yy = y - Y_MIN;
    const i = (((z - this.z0) >> 4) * 3 + ((x - this.x0) >> 4)) * SECTION_COUNT + (yy >> 4);
    const s = this.csec[i] ?? (this.csec[i] = sectionArray(this.views[(i / SECTION_COUNT) | 0]!.sectionCave(yy >> 4)));
    return s[((yy & 15) << 8) | ((z & 15) << 4) | (x & 15)]!;
  }
  clearSections(): void {
    this.fsec.fill(null);
    this.csec.fill(null);
  }
}

/** A loaded column of `GeneratedColumns`: its views and their sections as read (a slot, or a uniform value). */
interface GeneratedColumn {
  readonly gen: ProtoColumn;
  readonly proto: ProtoColumn;
  readonly genFluid: Array<Uint8Array | number | undefined>;
  readonly protoFluid: Array<Uint8Array | number | undefined>;
  readonly blocks: Array<Uint16Array | number | undefined>;
}

/**
 * The generated world as rule 2 reads it, across columns with no window: the generated value and the proto fluid byte
 * at world voxels, −1 in a column that misses either view or is not decorated yet (its generated value would be its
 * proto's: Task 23a). Columns and sections are fetched at their first read and
 * held until `release`, within one call (a section is read only while its column is held).
 */
class GeneratedColumns {
  private readonly held = new Map<number, GeneratedColumn | null>();
  private lastCx = NaN;
  private lastCz = NaN;
  private last: GeneratedColumn | null = null;
  private readonly genOf: (cx: number, cz: number) => ProtoColumn | null;
  private readonly protoOf: (cx: number, cz: number) => ProtoColumn | null;
  /** Whether a column is decorated: below it, its generated value is the proto's, so the column is missing (Task 23a). */
  private readonly decorated: (cx: number, cz: number) => boolean;
  /** Told each read of a column that misses a view. */
  private readonly lack: (cx: number, cz: number) => void;
  constructor(
    genOf: (cx: number, cz: number) => ProtoColumn | null, protoOf: (cx: number, cz: number) => ProtoColumn | null,
    decorated: (cx: number, cz: number) => boolean, lack: (cx: number, cz: number) => void,
  ) {
    this.genOf = genOf;
    this.protoOf = protoOf;
    this.decorated = decorated;
    this.lack = lack;
  }
  /** Column (cx, cz), or null while one of its views is missing or it is not decorated yet. */
  column(cx: number, cz: number): GeneratedColumn | null {
    if (cx === this.lastCx && cz === this.lastCz) {
      if (this.last === null) this.lack(cx, cz);
      return this.last;
    }
    const key = KEY(cx, cz);
    let c = this.held.get(key);
    if (c === undefined) {
      const proto = this.protoOf(cx, cz);
      const gen = proto === null || !this.decorated(cx, cz) ? null : this.genOf(cx, cz);
      c = proto === null || gen === null ? null : { gen, proto, genFluid: [], protoFluid: [], blocks: [] };
      this.held.set(key, c);
    }
    this.lastCx = cx;
    this.lastCz = cz;
    if (c === null) this.lack(cx, cz);
    return this.last = c;
  }
  /** Column c's generated fluid section sy as read. */
  genSection(c: GeneratedColumn, sy: number): Uint8Array | number { return c.genFluid[sy] ??= c.gen.sectionFluid(sy); }
  /** Column c's proto fluid section sy as read. */
  protoSection(c: GeneratedColumn, sy: number): Uint8Array | number { return c.protoFluid[sy] ??= c.proto.sectionFluid(sy); }
  value(x: number, y: number, z: number): number {
    const c = this.column(x >> 4, z >> 4);
    if (c === null) return -1;
    const yy = y - Y_MIN;
    const sy = yy >> 4;
    const j = ((yy & 15) << 8) | ((z & 15) << 4) | (x & 15);
    const bs = c.blocks[sy] ??= c.gen.sectionBlocks(sy);
    const fs = this.genSection(c, sy);
    return ((typeof bs === 'number' ? bs : bs[j]!) << 8) | (typeof fs === 'number' ? fs : fs[j]!);
  }
  protoFluid(x: number, y: number, z: number): number {
    const c = this.column(x >> 4, z >> 4);
    if (c === null) return -1;
    const yy = y - Y_MIN;
    const s = this.protoSection(c, yy >> 4);
    return typeof s === 'number' ? s : s[((yy & 15) << 8) | ((z & 15) << 4) | (x & 15)]!;
  }
  release(): void {
    this.held.clear();
    this.lastCx = NaN;
    this.lastCz = NaN;
    this.last = null;
  }
}

/**
 * Rule 1 at world voxel (x, y, z) over the loaded window and the column's sample; `TAGGED` for tagged fluid and lake
 * water (untagged, not a spring, under a lake's corner: a path of the search, SP7d D12). Untagged lava is a spring's
 * (SP7e spec §9.1): nothing else places it, and `springOutlet` refuses one of two adjacent springs, so it is not asked.
 */
function ruleOne(win: WindowSource, s: ColumnSample, x: number, y: number, z: number): number {
  const f = win.fluid(x, y, z);
  if (!HAS_FLUID(f)) return NOT_PROTO; // rule 2
  if (TYPE_OF(f) === LAVA) return win.cave(x, y, z) !== 0 ? TAGGED : CLASS_PERMANENT;
  if (SPRING_OUTLET(win, x, y, z) >= 0) return CLASS_PERMANENT;
  if (win.cave(x, y, z) !== 0) return TAGGED;
  return s.f.lakeMask[CORNER(s, x, z)] === 1 ? TAGGED : CLASS_PERMANENT;
}

/** Whether a column's sample has a lake's corner (`lakeMask` 1 at any lattice point): it may hold lake water. */
function hasLakeCorner(s: ColumnSample): boolean {
  const m = s.f.lakeMask;
  for (let k = 0; k < m.length; k++) if (m[k] === 1) return true;
  return false;
}

export function createPermanence(inp: PermanenceInputs, o: PermanenceOptions = {}): Permanence {
  const cache = new Map<number, ColumnEntry>();
  /**
   * `openWater`'s last column and its entry (undefined: none), valid while `openMemo` holds: every change of `cache`
   * clears it (rulings R35: the drain map's grids ask it voxel by voxel, mostly within one column).
   */
  let openMemo = false;
  let openCx = 0;
  let openCz = 0;
  let openEntry: ColumnEntry | undefined;
  const stats: PermanenceStats = {
    columns: 0, samplesBuilt: 0, classified: 0, searches: 0, searchVisits: 0, searchVisitsMax: 0, components: 0,
    componentsAtBound: 0, componentsBySize: 0, componentsByFootprint: 0, walks: 0, walkVisitsMax: 0,
    walkReach: 0, orphans: 0, fastPathColumns: 0,
  };
  const win = new WindowSource();
  /** The column whose 3 × 3 `win` holds (`colKey`), NaN when released. */
  let winKey = NaN;
  const hasProto = inp.hasProto;
  const decorated = inp.decorated;
  /** The proto views held per column (`colKey`). */
  const held = new Map<number, ProtoColumn>();

  /**
   * Column (cx, cz)'s proto view when its proto is present, else null: the presence test (`inp.hasProto`) and the held
   * view (fetched once, then held).
   */
  const protoOf = (cx: number, cz: number): ProtoColumn | null => {
    if (!hasProto(cx, cz)) return null;
    const key = KEY(cx, cz);
    const got = held.get(key);
    if (got !== undefined) return got;
    const v = inp.proto(cx, cz);
    if (v !== null) held.set(key, v);
    return v;
  };

  const onSearch = o.onSearch;
  const fastPath = o.fastPath !== false;
  /** `Permanence.lacked`: the last column found missing (a walk ends at the visit that meets one). */
  let lacked = NaN;
  /** The generated world of the current call (rule 2), and the fast path's listed voxels (allocated at its first use). */
  const generated = new GeneratedColumns(inp.generated, protoOf, decorated, (cx, cz) => { lacked = KEY(cx, cz); });
  let listed: Uint8Array | null = null;
  /** The window's columns' samples during a search (row order, as `win.views`). */
  const winSamples: Array<ColumnSample | null> = [null, null, null, null, null, null, null, null, null];
  /** The search's scratch, allocated at the first search and kept: a visited bitset over W, and the BFS queue. */
  let visited: Uint32Array | null = null;
  let queue: Int32Array | null = null;

  // The budget of the current call (the module comment, "Resumable work"): `prepare`'s, none for `classOf`.
  let limit = Infinity;
  let spent = 0;
  /**
   * Charges `cost` visits, at most the call's whole budget, so a call's first unit always runs and every call makes
   * progress; false (nothing charged) when the rest of the budget cannot cover it.
   */
  const charge = (cost: number): boolean => {
    if (limit <= 0) return false;
    const c = cost < limit ? cost : limit;
    if (spent + c > limit) return false;
    spent += c;
    return true;
  };
  /**
   * The columns whose last `prepare` ended on missing data, each with the columns it lacked (`colKey`; several when its
   * flows' walks met different ones). `ready` answers true for them while all of those are away, so the engine does not
   * call `prepare` on them again (`classOf` answers `CLASS_MISSING` there); once one is there `ready` forgets them, so
   * what it brings is searched within the budget, not inside a tick by `classOf`. NaN stands for what no column names (a
   * sample, or a column that was there already): it never comes, so with it alone they stay ready until a drop forgets
   * them, or a `prepare` called directly.
   */
  const stuck = new Map<number, readonly number[]>();
  /** Whether column `key` (`colKey`) holds its proto and is decorated, so that nothing waits for it; false for NaN. */
  const arrived = (key: number): boolean =>
    key === key && hasProto(colKeyCx(key), colKeyCz(key)) && decorated(colKeyCx(key), colKeyCz(key));
  /** What `stuck` keeps of the data just found missing: `lacked`, or NaN when that column is there all the same. */
  const waitsFor = (): number => (arrived(lacked) ? NaN : lacked);

  /** Column (cx, cz)'s cache entry, created with its sample when it has none; null when the sample is missing. */
  const entryOf = (cx: number, cz: number): ColumnEntry | null => {
    const key = KEY(cx, cz);
    let e = cache.get(key);
    if (e !== undefined) return e;
    const s = inp.sample(cx, cz);
    if (s === null) {
      lacked = NaN;
      return null;
    }
    stats.samplesBuilt++;
    e = {
      perm: new Uint8Array(BITSET_BYTES), known: new Uint8Array(BITSET_BYTES), sample: s, searched: false, tagged: false, scanned: false,
      walked: false, open: null, openKnown: null,
    };
    cache.set(key, e);
    openMemo = false;
    stats.columns++;
    return e;
  };

  /** `entryOf` with a new entry's sample charged (`SAMPLE_VISITS`): the entry, null (missing) or undefined (out of budget). */
  const entryCharged = (cx: number, cz: number): ColumnEntry | null | undefined => {
    const e = cache.get(KEY(cx, cz));
    if (e !== undefined) return e;
    return charge(SAMPLE_VISITS) ? entryOf(cx, cz) : undefined;
  };

  /**
   * Whether world voxel (x, y, z), inside the loaded window, is open water: untagged proto water, not a spring, under a
   * corner (its own column's sample) that is not a lake's.
   */
  const openWater = (x: number, y: number, z: number): boolean => {
    const f = win.fluid(x, y, z);
    if (!HAS_FLUID(f) || TYPE_OF(f) !== WATER || win.cave(x, y, z) !== 0) return false;
    if (SPRING_OUTLET(win, x, y, z) >= 0) return false;
    const s = winSamples[((z - win.z0) >> 4) * 3 + ((x - win.x0) >> 4)]!;
    return s.f.lakeMask[CORNER(s, x, z)] !== 1;
  };

  /**
   * The fluid type world voxel (x, y, z), inside the loaded window, is a path of the search for (SP7d D12), 0 when it is
   * none: tagged proto fluid, or lake water (untagged proto water, not a spring, under a corner (its own column's
   * sample) that is a lake's).
   */
  const pathType = (x: number, y: number, z: number): number => {
    const f = win.fluid(x, y, z);
    if (!HAS_FLUID(f)) return 0;
    const t = TYPE_OF(f);
    if (win.cave(x, y, z) !== 0) return t;
    if (t !== WATER) return 0;
    const s = winSamples[((z - win.z0) >> 4) * 3 + ((x - win.x0) >> 4)]!;
    return s.f.lakeMask[CORNER(s, x, z)] === 1 && SPRING_OUTLET(win, x, y, z) < 0 ? t : 0;
  };

  /**
   * Whether column C, the loaded window's centre (its sample `s`), holds tagged proto fluid or lake water (its sections
   * at a glance, then voxel by voxel; a section with cave byte 0 is skipped whole when `s` has no lake's corner).
   */
  const holdsTagged = (s: ColumnSample): boolean => {
    const v = win.views[4]!;
    const lake = hasLakeCorner(s);
    const bx = win.x0 + 16;
    const bz = win.z0 + 16;
    for (let sy = 0; sy < SECTION_COUNT; sy++) {
      const f = v.sectionFluid(sy);
      if (!mayHoldFluid(f)) continue;
      const c = v.sectionCave(sy);
      if (c === 0 && !lake) continue;
      if (typeof f === 'number' && typeof c === 'number' && c !== 0) return true;
      const fa = sectionArray(f);
      const ca = sectionArray(c);
      for (let j = 0; j < SECTION; j++) {
        const b = fa[j]!;
        if (!HAS_FLUID(b)) continue;
        if (ca[j] !== 0) return true;
        if (!lake || TYPE_OF(b) !== WATER) continue;
        const x = bx + (j & 15);
        const z = bz + ((j >> 4) & 15);
        if (s.f.lakeMask[CORNER(s, x, z)] === 1 && SPRING_OUTLET(win, x, Y_MIN + 16 * sy + (j >> 8), z) < 0) return true;
      }
    }
    return false;
  };

  // The connection search in progress (one at a time, in the scratch above): its column and entry; the next column
  // index the seed scan reads; the queue's tail; the open component's fluid type (its seed's), first slot, next pop, join
  // and bound flags, and its x/z bounding box in world blocks (R-A′'s footprint, tracked while it has not reached the ring).
  let sKey = NaN;
  let sEntry: ColumnEntry | null = null;
  let sNext = 0;
  let sTail = 0;
  let sStart = 0;
  let sHead = 0;
  let sOpen = false;
  let sType = 0;
  let sJoined = false;
  let sAtBound = false;
  let sMinX = 0;
  let sMaxX = 0;
  let sMinZ = 0;
  let sMaxZ = 0;
  const dropSearch = (): void => {
    sKey = NaN;
    sEntry = null;
    sOpen = false;
  };

  /**
   * Column C = (cx, cz)'s connection search (its entry `e`, its window loaded in `win`): resumed where it stopped when
   * it is the one in progress, else started (dropping any other in progress, which restarts when asked again). With
   * `tagged` false a scan decides first whether C holds tagged fluid or lake water (none: searched, nothing to search, no
   * search counted). `DONE`, `MISSING` (a sample of the 3 × 3 missing: nothing marked, no search counted) or `OUT`.
   */
  const searchWork = (cx: number, cz: number, e: ColumnEntry, tagged: boolean): number => {
    const key = KEY(cx, cz);
    if (sKey !== key || sEntry !== e) {
      if (!tagged && !e.tagged) {
        if (!charge(COLUMN_SCAN_VISITS)) return OUT;
        if (!holdsTagged(e.sample)) {
          e.searched = true;
          return DONE;
        }
        e.tagged = true;
      }
      // The 3 × 3's samples (`openWater` reads them), before the search starts.
      for (let dz = -1; dz <= 1; dz++) {
        for (let dx = -1; dx <= 1; dx++) {
          const n = dx === 0 && dz === 0 ? e : entryCharged(cx + dx, cz + dz);
          if (n === undefined) return OUT;
          if (n === null) return MISSING;
        }
      }
      const fresh = visited === null;
      visited ??= new Uint32Array(WIN_VOXELS >> 5);
      queue ??= new Int32Array(WIN_VOXELS);
      if (!fresh) visited.fill(0);
      sKey = key;
      sEntry = e;
      sNext = 0;
      sTail = 0;
      sOpen = false;
      onSearch?.('start', 0);
    }
    let k = 0;
    for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) winSamples[k++] = cache.get(KEY(cx + dx, cz + dz))!.sample;
    try {
      return searchRun(e);
    } finally {
      winSamples.fill(null);
    }
  };

  /** The search in progress over the loaded window, run until it ends (`DONE`) or the budget does (`OUT`). */
  const searchRun = (e: ColumnEntry): number => {
    const seen = visited!;
    const q = queue!;
    const x0 = win.x0;
    const z0 = win.z0;
    const centre = win.views[4]!;
    const lakeC = hasLakeCorner(e.sample);
    for (;;) {
      if (sOpen) {
        // The open component's BFS, from its next pop.
        while (sHead < sTail) {
          if (!charge(1)) return OUT;
          const w = q[sHead++]!;
          const ly = (w / WIN_LAYER) | 0;
          const r = w - ly * WIN_LAYER;
          const wz = (r / WIN) | 0;
          const wx = r - wz * WIN;
          const x = x0 + wx;
          const z = z0 + wz;
          const py = ly + Y_MIN;
          if (wx === 0 || wx === WIN - 1 || wz === 0 || wz === WIN - 1) sAtBound = true;
          else if (!sAtBound) {
            if (x < sMinX) sMinX = x;
            else if (x > sMaxX) sMaxX = x;
            if (z < sMinZ) sMinZ = z;
            else if (z > sMaxZ) sMaxZ = z;
          }
          for (let d = 0; d < 6; d++) {
            let nx = x, ny = py, nz = z, nw = w;
            if (d === 0) { if (wx === WIN - 1) continue; nx++; nw++; }
            else if (d === 1) { if (wx === 0) continue; nx--; nw--; }
            else if (d === 2) { if (wz === WIN - 1) continue; nz++; nw += WIN; }
            else if (d === 3) { if (wz === 0) continue; nz--; nw -= WIN; }
            else if (d === 4) { if (ly === HEIGHT - 1) continue; ny++; nw += WIN_LAYER; }
            else { if (ly === 0) continue; ny--; nw -= WIN_LAYER; }
            if ((seen[nw >> 5]! & (1 << (nw & 31))) !== 0) continue;
            if (pathType(nx, ny, nz) === sType) {
              seen[nw >> 5]! |= 1 << (nw & 31);
              q[sTail++] = nw;
            } else if (!sJoined && sType === WATER && openWater(nx, ny, nz)) {
              sJoined = true;
            }
          }
        }
        // C's voxels of the component take its class (R-A′), counted under its first reason.
        const voxels = sTail - sStart;
        const permanent = bodyPermanent({
          joined: sJoined, atBound: sAtBound, voxels, minX: sMinX, maxX: sMaxX, minZ: sMinZ, maxZ: sMaxZ,
        }, sType);
        for (let h = sStart; h < sTail; h++) {
          const w = q[h]!;
          const ly = (w / WIN_LAYER) | 0;
          const r = w - ly * WIN_LAYER;
          const wz = ((r / WIN) | 0) - 16;
          const wx = r - (wz + 16) * WIN - 16;
          if (wx < 0 || wx > 15 || wz < 0 || wz > 15) continue;
          const ci = (ly << 8) | (wz << 4) | wx;
          e.known[ci >> 3]! |= 1 << (ci & 7);
          if (permanent) e.perm[ci >> 3]! |= 1 << (ci & 7);
          stats.classified++;
        }
        stats.components++;
        if (!sJoined) {
          if (sAtBound) stats.componentsAtBound++;
          else if (voxels > BODY_VOXELS) stats.componentsBySize++;
          else if (permanent) stats.componentsByFootprint++;
        }
        sOpen = false;
      }
      // The next seed: C's tagged and lake voxels in index order (C's columns are window columns 16 … 31), a section
      // holding no fluid, or with cave byte 0 in a column with no lake's corner, at a glance skipped whole.
      while (sNext < COLUMN_VOXELS) {
        const i = sNext;
        if ((i & (SECTION - 1)) === 0) {
          const sy = i >> 12;
          const skip = !mayHoldFluid(centre.sectionFluid(sy)) || (centre.sectionCave(sy) === 0 && !lakeC);
          if (!charge(skip ? 1 : SECTION_VISITS)) return OUT;
          if (skip) {
            sNext = i + SECTION;
            continue;
          }
        }
        sNext = i + 1;
        const lx = i & 15;
        const lz = (i >> 4) & 15;
        const sw = (i >> 8) * WIN_LAYER + (lz + 16) * WIN + lx + 16;
        if ((seen[sw >> 5]! & (1 << (sw & 31))) !== 0) continue;
        const type = pathType(x0 + 16 + lx, (i >> 8) + Y_MIN, z0 + 16 + lz);
        if (type === 0) continue;
        seen[sw >> 5]! |= 1 << (sw & 31);
        sStart = sTail;
        q[sTail++] = sw;
        sHead = sStart;
        sOpen = true;
        sType = type;
        sJoined = false;
        sAtBound = false;
        sMinX = sMaxX = x0 + 16 + lx;
        sMinZ = sMaxZ = z0 + 16 + lz;
        break;
      }
      if (!sOpen) break;
    }
    e.searched = true;
    stats.searches++;
    stats.searchVisits += sTail;
    if (sTail > stats.searchVisitsMax) stats.searchVisitsMax = sTail;
    onSearch?.('end', sTail);
    dropSearch();
    return DONE;
  };

  /** Loads column (cx, cz)'s 3 × 3 proto views into `win` (kept when it holds them); false (and nothing kept) when one is missing. */
  const loadWindow = (cx: number, cz: number): boolean => {
    const key = KEY(cx, cz);
    if (key === winKey) return true;
    win.clearSections();
    let k = 0;
    for (let dz = -1; dz <= 1; dz++) {
      for (let dx = -1; dx <= 1; dx++) {
        const v = protoOf(cx + dx, cz + dz);
        if (v === null) {
          lacked = KEY(cx + dx, cz + dz);
          releaseWindow();
          return false;
        }
        win.views[k++] = v;
      }
    }
    win.x0 = 16 * (cx - 1);
    win.z0 = 16 * (cz - 1);
    win.x1 = 16 * (cx + 2);
    win.z1 = 16 * (cz + 2);
    winKey = key;
    return true;
  };

  const releaseWindow = (): void => {
    win.views.fill(null);
    win.clearSections();
    winKey = NaN;
  };

  /**
   * The rule 1 class of proto fluid voxel (x, y, z) by its own column N's window, sample and search (cached in N's
   * entry); loads N's window into `win`. `CLASS_MISSING` when N's 3 × 3 proto or a needed sample is missing,
   * `OUT_CLASS` when the budget ends first (N's search resumable); throws for a voxel without proto fluid (a caller's
   * error: rule 2 classifies it).
   */
  const protoClass = (x: number, y: number, z: number): number => {
    const nx = x >> 4;
    const nz = z >> 4;
    const i = ((y - Y_MIN) << 8) | ((z & 15) << 4) | (x & 15);
    const byte = i >> 3;
    const bit = 1 << (i & 7);
    const cached = cache.get(KEY(nx, nz));
    if (cached !== undefined && (cached.known[byte]! & bit) !== 0) return (cached.perm[byte]! & bit) !== 0 ? CLASS_PERMANENT : CLASS_FINITE;
    if (!loadWindow(nx, nz)) return CLASS_MISSING;
    const n = cached ?? entryCharged(nx, nz);
    if (n === undefined) return OUT_CLASS;
    if (n === null) return CLASS_MISSING;
    const c = ruleOne(win, n.sample, x, y, z);
    if (c === TAGGED) {
      if (!n.searched) {
        const r = searchWork(nx, nz, n, true);
        if (r === OUT) return OUT_CLASS;
        if (r === MISSING) return CLASS_MISSING;
      }
      return (n.perm[byte]! & bit) !== 0 ? CLASS_PERMANENT : CLASS_FINITE;
    }
    if (c === NOT_PROTO) throw new Error(`permanence: (${x}, ${y}, ${z}) holds no proto fluid (rule 1 asked)`);
    n.known[byte]! |= bit;
    if (c === CLASS_PERMANENT) n.perm[byte]! |= bit;
    stats.classified++;
    return c;
  };

  // Rule 2 in progress (one at a time): its column and entry, the next column index to look for a flow at, whether the
  // section there is paid, what the flows whose walk met missing data lacked (`waitsFor`, each once); and the visits of
  // the walk in progress.
  let rKey = NaN;
  let rEntry: ColumnEntry | null = null;
  let rNext = 0;
  let rPaid = false;
  let rLacks: number[] = [];
  let walkVisits = 0;
  const dropRuleTwo = (): void => {
    rKey = NaN;
    rEntry = null;
    walkVisits = 0;
  };

  /** The visits of the walk's current call already charged (`payWalk`). */
  let walkPaid = 0;
  /** Charges the walk's visits made since the last charge, at most what the call's budget has left. */
  const payWalk = (): void => {
    const n = walk.visits - walkPaid;
    walkPaid = walk.visits;
    walkVisits += n;
    const left = limit - spent;
    spent += n * WALK_VISITS < left ? n * WALK_VISITS : left;
  };
  /** Whether a source's class ended the walk's current call with the budget spent (its search resumable). */
  let sourceOut = false;
  const flowWorld: FlowWorld = {
    generated: (x, y, z) => generated.value(x, y, z),
    protoFluid: (x, y, z) => generated.protoFluid(x, y, z),
    sourceClass: (x, y, z) => {
      payWalk();
      const before = spent;
      const c = protoClass(x, y, z);
      if (c === OUT_CLASS) {
        sourceOut = true;
        return WALK_UNFINISHED;
      }
      // Its sample or search spent some of the budget the walk was given: the walk starts again with the rest, the
      // class kept.
      return c !== CLASS_MISSING && limit !== Infinity && spent > before ? WALK_UNFINISHED : c;
    },
  };
  /** Each fluid's walk, and the one of the current call. */
  const waterWalk = createFlowWalk(flowWorld, WATER);
  const lavaWalk = createFlowWalk(flowWorld, LAVA);
  let walk = waterWalk;

  /**
   * The class of generated flow (x, y, z), of fluid `type`, by its walk, within the call's budget: the class,
   * `CLASS_MISSING`, or `OUT_CLASS` when the budget ends first (the walk goes on from there when the same flow is asked
   * next).
   */
  const flowClass = (x: number, y: number, z: number, type: number): number => {
    walk = type === LAVA ? lavaWalk : waterWalk;
    for (;;) {
      let room = limit === Infinity ? Infinity : Math.floor((limit - spent) / WALK_VISITS);
      if (room < 1) {
        if (spent > 0 || limit <= 0) return OUT_CLASS;
        room = 1; // a call's first unit runs (charged the whole budget)
      }
      walkPaid = 0;
      sourceOut = false;
      const c = walk.classOf(x, y, z, room);
      payWalk();
      stats.orphans += walk.orphans;
      if (sourceOut) return OUT_CLASS;
      if (c === WALK_UNFINISHED) continue;
      if (c !== CLASS_MISSING && walkVisits > 0) {
        stats.walks++;
        if (walkVisits > stats.walkVisitsMax) stats.walkVisitsMax = walkVisits;
        if (walk.reach > stats.walkReach) stats.walkReach = walk.reach;
      }
      walkVisits = 0;
      return c;
    }
  };

  /** Keeps a flow's class in its column's entry, at column index i. */
  const keepFlow = (e: ColumnEntry, i: number, c: number): void => {
    e.known[i >> 3]! |= 1 << (i & 7);
    if (c === CLASS_PERMANENT) e.perm[i >> 3]! |= 1 << (i & 7);
    stats.classified++;
  };

  /**
   * Rule 2 for column C = (cx, cz) (its entry `e`): classifies every flow of C, by the fast path or one walk each,
   * resumed where it stopped when C's is the one in progress, else started (dropping any other, which restarts when
   * asked again). `DONE`; `MISSING` when a walk needs a column that is not loaded (C's other flows classified); `OUT`.
   */
  const ruleTwoWork = (cx: number, cz: number, e: ColumnEntry): number => {
    const key = KEY(cx, cz);
    const r = ruleTwoScan(cx, cz, e);
    if (r !== DONE || e.walked) return r;
    if (rKey !== key || rEntry !== e) {
      rKey = key;
      rEntry = e;
      rNext = 0;
      rPaid = false;
      rLacks = [];
      walkVisits = 0;
    }
    const c = generated.column(cx, cz)!;
    while (rNext < COLUMN_VOXELS) {
      const i = rNext;
      const gs = generated.genSection(c, i >> 12);
      if (!rPaid) {
        const skip = !mayHoldFluid(gs);
        if (!charge(skip ? 1 : SECTION_VISITS)) return OUT;
        if (skip) {
          rNext = i + SECTION;
          continue;
        }
        rPaid = true;
      }
      const j = i & (SECTION - 1);
      const type = flowIn(gs, generated.protoSection(c, i >> 12), j);
      if (type !== 0 && (e.known[i >> 3]! & (1 << (i & 7))) === 0) {
        const k = flowClass(16 * cx + (i & 15), (i >> 8) + Y_MIN, 16 * cz + ((i >> 4) & 15), type);
        if (k === OUT_CLASS) return OUT;
        if (k === CLASS_MISSING) {
          const column = waitsFor();
          if (!rLacks.includes(column)) rLacks.push(column);
        } else keepFlow(e, i, k);
      }
      rNext = i + 1;
      if (j === SECTION - 1) rPaid = false;
    }
    dropRuleTwo();
    if (rLacks.length > 0) {
      stuck.set(key, rLacks);
      return MISSING;
    }
    e.walked = true;
    return DONE;
  };

  /**
   * Rule 2's scan of column C = (cx, cz), once per cache life: C's flows (fluid in the generated value, no proto fluid)
   * and, with the fast path, the reveal table's listed voxels. A fluid whose every flow the table lists (the fast path)
   * has them permanent; C is walked when that leaves no flow. `DONE`, `MISSING` (C's generated value) or `OUT`.
   */
  const ruleTwoScan = (cx: number, cz: number, e: ColumnEntry): number => {
    if (e.scanned) return generated.column(cx, cz) === null ? MISSING : DONE;
    const c = generated.column(cx, cz);
    if (c === null) return MISSING;
    if (!charge(COLUMN_SCAN_VISITS)) return OUT;
    const t = fastPath ? c.gen.revealTable() : null;
    const table = t !== null && (t[0]! & TABLE_TRUNCATED) === 0;
    if (table) {
      listed ??= new Uint8Array(BITSET_BYTES);
      listed.fill(0);
      const n = t[0]! & TABLE_COUNT;
      for (let j = 0; j < n; j++) {
        const i = ENTRY_INDEX(t[TABLE_HEADER + j]!);
        listed[i >> 3]! |= 1 << (i & 7);
      }
    }
    /** Whether C holds a flow of the fluid, and one the table does not list. */
    let water = false;
    let lava = false;
    let waterUnlisted = false;
    let lavaUnlisted = false;
    eachFlow(c, (i, type) => {
      const unlisted = !table || (listed![i >> 3]! & (1 << (i & 7))) === 0;
      if (type === LAVA) {
        lava = true;
        lavaUnlisted ||= unlisted;
      } else {
        water = true;
        waterUnlisted ||= unlisted;
      }
    });
    e.scanned = true;
    e.walked = !waterUnlisted && !lavaUnlisted;
    // The fast path: every flow of the fluid listed, so permanent.
    const waterServed = water && !waterUnlisted;
    const lavaServed = lava && !lavaUnlisted;
    if (!waterServed && !lavaServed) return DONE;
    eachFlow(c, (i, type) => { if (type === LAVA ? lavaServed : waterServed) keepFlow(e, i, CLASS_PERMANENT); });
    stats.fastPathColumns++;
    return DONE;
  };

  /** Calls `visit` with the column index and the fluid type of each of column c's flows. */
  const eachFlow = (c: GeneratedColumn, visit: (i: number, type: number) => void): void => {
    for (let sy = 0; sy < SECTION_COUNT; sy++) {
      const gs = generated.genSection(c, sy);
      if (!mayHoldFluid(gs)) continue;
      const ps = generated.protoSection(c, sy);
      for (let j = 0; j < SECTION; j++) {
        const type = flowIn(gs, ps, j);
        if (type !== 0) visit((sy << 12) | j, type);
      }
    }
  };

  /**
   * Column (cx, cz)'s work within the call's budget (`prepare`): its entry, its search, its rule 2, each resumed where it
   * stopped. `DONE`, `MISSING` or `OUT`.
   */
  const work = (cx: number, cz: number): number => {
    const e0 = cache.get(KEY(cx, cz));
    if (e0 !== undefined && e0.searched && e0.walked) return DONE;
    if (!loadWindow(cx, cz)) return MISSING;
    const e = e0 ?? entryCharged(cx, cz);
    if (e === undefined) return OUT;
    if (e === null) return MISSING;
    if (!e.searched) {
      const r = searchWork(cx, cz, e, false);
      if (r !== DONE) return r;
    }
    return e.walked ? DONE : ruleTwoWork(cx, cz, e);
  };

  /** Whether column `key` (`colKey`; NaN for none) lies within a walk's reach of column (cx, cz). */
  const near = (key: number, cx: number, cz: number): boolean =>
    key === key && Math.abs(colKeyCx(key) - cx) <= TICK_REACH && Math.abs(colKeyCz(key) - cz) <= TICK_REACH;
  const searching = (cx: number, cz: number): boolean => near(sKey, cx, cz) || near(rKey, cx, cz);

  /** `close` was called and no `open` since: the classes are of terrain that is going (a terrain Apply's pause). */
  let closed = false;

  const dropAll = (): void => {
    cache.clear();
    openMemo = false;
    stats.columns = 0;
    held.clear();
    releaseWindow();
    dropSearch();
    dropRuleTwo();
    waterWalk.clear();
    lavaWalk.clear();
    stuck.clear();
  };

  return {
    classOf(x, y, z) {
      if (closed) return CLASS_MISSING;
      if (y < Y_MIN || y >= Y_END) throw new RangeError(`classOf: y ${y} outside −64 … 319`);
      const cx = x >> 4;
      const cz = z >> 4;
      const i = ((y - Y_MIN) << 8) | ((z & 15) << 4) | (x & 15);
      const byte = i >> 3;
      const bit = 1 << (i & 7);
      const key = KEY(cx, cz);
      let e = cache.get(key);
      if (e !== undefined && (e.known[byte]! & bit) !== 0) return (e.perm[byte]! & bit) !== 0 ? CLASS_PERMANENT : CLASS_FINITE;
      // Unbounded: every step runs to its end (a resumable one in progress is finished).
      limit = Infinity;
      try {
        if (!loadWindow(cx, cz)) return CLASS_MISSING;
        if (e === undefined) {
          const n = entryOf(cx, cz);
          if (n === null) return CLASS_MISSING;
          e = n;
        }
        // Rule 1 for a proto fluid voxel (every tagged or lake voxel of C classified by C's one search).
        if (HAS_FLUID(win.fluid(x, y, z))) return protoClass(x, y, z);
        // Rule 2: dry is finite; fluid is a flow (the fast path's, or its walk's).
        const v = generated.value(x, y, z);
        if (v < 0) return CLASS_MISSING;
        if (!HAS_FLUID(v & 0xFF)) {
          e.known[byte]! |= bit;
          stats.classified++;
          return CLASS_FINITE;
        }
        if (ruleTwoScan(cx, cz, e) !== DONE) return CLASS_MISSING;
        if ((e.known[byte]! & bit) !== 0) return CLASS_PERMANENT; // the fast path's
        // Another flow's walk in progress starts again when asked (the other fluid's goes on, its visits so far uncounted).
        walkVisits = 0;
        const c = flowClass(x, y, z, TYPE_OF(v & 0xFF));
        if (c !== CLASS_MISSING) keepFlow(e, i, c);
        return c;
      } finally {
        releaseWindow();
        generated.release();
      }
    },
    prepare(cx, cz, budget) {
      if (closed) return 0;
      const key = KEY(cx, cz);
      stuck.delete(key);
      limit = budget;
      spent = 0;
      try {
        // Rule 2's walks name theirs themselves: a flow that lacked one may have been walked in an earlier call.
        if (work(cx, cz) === MISSING && !stuck.has(key)) stuck.set(key, [waitsFor()]);
        return spent;
      } finally {
        limit = Infinity;
        releaseWindow();
        generated.release();
      }
    },
    ready(cx, cz) {
      if (closed) return false;
      const key = KEY(cx, cz);
      const e = cache.get(key);
      if (e !== undefined && e.searched && e.walked) return true;
      const lacks = stuck.get(key);
      if (lacks === undefined) return false;
      if (!lacks.some(arrived)) return true;
      stuck.delete(key);
      return false;
    },
    get lacked() { return lacked; },
    openWater(x, y, z) {
      if (closed) return false;
      if (y < Y_MIN || y >= Y_END) return false;
      const cx = x >> 4;
      const cz = z >> 4;
      const lx = x & 15;
      const lz = z & 15;
      const i = ((y - Y_MIN) << 8) | (lz << 4) | lx;
      const byte = i >> 3;
      const bit = 1 << (i & 7);
      let had: ColumnEntry | undefined;
      if (openMemo && cx === openCx && cz === openCz) had = openEntry;
      else {
        had = cache.get(KEY(cx, cz));
        openMemo = true;
        openCx = cx;
        openCz = cz;
        openEntry = had;
      }
      if (had !== undefined && had.openKnown !== null && (had.openKnown[byte]! & bit) !== 0) return (had.open![byte]! & bit) !== 0;
      const v = protoOf(cx, cz);
      if (v === null) return false;
      const f = v.fluid(lx, y, lz);
      let e: ColumnEntry | null | undefined = had;
      let open = false;
      if (HAS_FLUID(f) && TYPE_OF(f) === WATER && v.cave(lx, y, lz) === 0) {
        e = entryOf(cx, cz);
        if (e === null) return false;
        open = e.sample.f.lakeMask[CORNER(e.sample, x, z)] !== 1;
      }
      // Kept in the column's entry when it has one (none is created for it): the proto was present.
      if (e !== undefined) {
        e.openKnown ??= new Uint8Array(BITSET_BYTES);
        e.open ??= new Uint8Array(BITSET_BYTES);
        e.openKnown[byte]! |= bit;
        if (open) e.open[byte]! |= bit;
      }
      return open;
    },
    tickReady(cx, cz) {
      if (closed) return false;
      for (let dz = -TICK_REACH; dz <= TICK_REACH; dz++) {
        for (let dx = -TICK_REACH; dx <= TICK_REACH; dx++) if (!hasProto(cx + dx, cz + dz)) return false;
      }
      return true;
    },
    columns() {
      const keys = new Set<number>(cache.keys());
      for (const from of [held.keys(), stuck.keys(), waterWalk.columnKeys(), lavaWalk.columnKeys()]) for (const key of from) keys.add(key);
      return Float64Array.from(keys).sort();
    },
    searching,
    drop(cx, cz) {
      const key = KEY(cx, cz);
      if (cache.delete(key)) stats.columns--;
      openMemo = false;
      // The column's held view, and with it every window holding the column (`win` is one at most), and the work in
      // progress where it may read the column (it restarts from scratch when asked again).
      held.delete(key);
      if (winKey === winKey && Math.abs(colKeyCx(winKey) - cx) <= 1 && Math.abs(colKeyCz(winKey) - cz) <= 1) releaseWindow();
      const restart = searching(cx, cz);
      if (restart) {
        dropSearch();
        dropRuleTwo();
      }
      waterWalk.drop(cx, cz, restart);
      lavaWalk.drop(cx, cz, restart);
      stuck.delete(key);
    },
    dropAll,
    close() {
      dropAll();
      lacked = NaN; // `open` ends it, no column's coming
      closed = true;
    },
    open() { closed = false; },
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
