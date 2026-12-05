/**
 * The permanence classifier (SP7c spec §2.3, D17, D29; Point 2 (b)), owned by the sim worker: an untouched generated
 * water voxel is **permanent** (the sea, rivers, springs and what they feed, never running out) or **finite** (a lake's
 * or a closed flooded cave's volume), a pure function of the seed, the params and the voxel's position over generated
 * data only, never the current world.
 * - **Rule 1** (a proto fluid voxel; every proto fluid voxel is a source): lava is finite (D11: lava is block in SP7c);
 *   a spring by SP7b's `springOutlet` (Spec correction 2), read through a `SettleSource` over the proto views of the
 *   voxel's column's 3 × 3 (x0 = 16(cx − 1) … x1 = 16(cx + 2), likewise z), is permanent; untagged water (cave byte 0)
 *   is permanent unless the column sample's `lakeMask` at the nearest quart corner (`nearestCornerIndex`, the corner
 *   the aquifer filled it from) is 1, and is then **open water**; tagged water (cave byte ≠ 0) takes its class from
 *   its column's connection search.
 * - **The connection search** (Point 2 (b)): at most once per column C per cache life, at the first `classOf` of a
 *   tagged voxel of C, over C's window W (C's 3 × 3, 48 × 48 blocks, y −64 … 319; never read outside it): a BFS over
 *   6-neighbours from each tagged proto water voxel of C, through tagged proto water inside W. A component **joins**
 *   when one of its voxels is a 6-neighbour, inside W, of open water (springs are not targets); open water is a target,
 *   never a path, and lakes, flowing (non-proto) water and lava are neither. C's voxels of a joined component are
 *   permanent, the rest of C's tagged water finite; a component reaching W's outer ring unjoined is a **bound hit**
 *   (finite, counted). Only C's voxels take C's result: a neighbour's voxels take their own column's search, so a class
 *   never depends on the touch order. A missing proto or sample of the 3 × 3 gives `CLASS_MISSING`, nothing marked.
 * - **Rule 2** (a voxel that is not proto fluid): Task 12; here `CLASS_MISSING`.
 * - **The data reach**: `classOf` reads the protos of the voxel's column's 3 × 3 (Task 12's rule 2 widens it to the
 *   5 × 5, which `classifyNeeds` names: rule 2 reads its neighbours' searches). A tick popping a voxel of column P reads
 *   the classes of P's 3 × 3, so it needs the protos of P's 7 × 7 (`tickReady`); the engine parks P's ticks until then.
 * - **The cache**: per column (`colKey`), two bitsets over its 98,304 voxels, index (y + 64)·256 + lz·16 + lx (`perm`,
 *   the class; `known`, classified), and the column's sample, built by `inp.sample` once per column life and kept until
 *   `drop`/`dropAll` (a column freed, a terrain Apply). `CLASS_MISSING` (a missing 3 × 3 proto or a null sample) is never
 *   cached: the caller parks and asks again. Nothing is saved; a reload re-derives the same classes (D17).
 */
import { HEIGHT, MIN_Y } from '../core/constants';
import { colKey, colKeyInto } from '../core/coords';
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
  /** Connection searches run (totals over the instance's life, as the fields below). */
  searches: number;
  /** Voxels the searches visited (popped), all searches together. */
  searchVisits: number;
  /** The most voxels one search visited. */
  searchVisitsMax: number;
  /** The searches' components (one per BFS started from a voxel of the searched column). */
  components: number;
  /** Components that reached their window's outer ring unjoined (bound hits, classified finite). */
  componentsAtBound: number;
}

/** `createPermanence`'s options. */
export interface PermanenceOptions {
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
   * The colKeys of the 5 × 5 centred on column (cx, cz), whose protos classifying the column reads (rule 2 reads its
   * neighbours' searches, §2.3), into `out[0 … 24]`, dz outer, dx inner; returns 25.
   */
  classifyNeeds(cx: number, cz: number, out: Float64Array): number;
  /**
   * Whether every proto of the 7 × 7 centred on column (cx, cz) is present: a tick popping a voxel of the column reads
   * the classes of its 3 × 3 (§2.3); false parks the column's ticks. Reads the protos only (no sample, no entry).
   */
  tickReady(cx: number, cz: number): boolean;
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
const KEY_INTO = colKeyInto;
/** A column's voxels, and its bitsets' bytes (12,288). */
const COLUMN_VOXELS = HEIGHT * 256;
const BITSET_BYTES = COLUMN_VOXELS >> 3;
/** The window's side in blocks (a column's 3 × 3), its layer and its voxels (884,736). */
const WIN = 48;
const WIN_LAYER = WIN * WIN;
const WIN_VOXELS = HEIGHT * WIN_LAYER;
/** `ruleOne`'s answer for tagged water: the connection search classifies it. */
const TAGGED = 2;

/**
 * A column's cache entry: the classes (`perm`), which voxels hold one (`known`), the column's sample, and whether its
 * connection search has run.
 */
interface ColumnEntry {
  readonly perm: Uint8Array;
  readonly known: Uint8Array;
  readonly sample: ColumnSample;
  searched: boolean;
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

/** Rule 1 at world voxel (x, y, z) over the loaded window and the column's sample; `TAGGED` for tagged water. */
function ruleOne(win: WindowSource, s: ColumnSample, x: number, y: number, z: number): number {
  const f = win.fluid(x, y, z);
  if (!HAS_FLUID(f)) return CLASS_MISSING; // rule 2 (Task 12)
  if (TYPE_OF(f) !== WATER) return CLASS_FINITE; // lava is block (D11)
  if (SPRING_OUTLET(win, x, y, z) >= 0) return CLASS_PERMANENT;
  if (win.cave(x, y, z) !== 0) return TAGGED;
  return s.f.lakeMask[CORNER(s, x, z)] === 1 ? CLASS_FINITE : CLASS_PERMANENT;
}

export function createPermanence(inp: PermanenceInputs, o: PermanenceOptions = {}): Permanence {
  const cache = new Map<number, ColumnEntry>();
  const stats: PermanenceStats = {
    columns: 0, samplesBuilt: 0, classified: 0, searches: 0, searchVisits: 0, searchVisitsMax: 0, components: 0,
    componentsAtBound: 0,
  };
  const win = new WindowSource();
  const onSearch = o.onSearch;
  /** The window's columns' samples during a search (row order, as `win.views`). */
  const winSamples: Array<ColumnSample | null> = [null, null, null, null, null, null, null, null, null];
  /** The search's scratch, allocated at the first search and kept: a visited bitset over W, and the BFS queue. */
  let visited: Uint32Array | null = null;
  let queue: Int32Array | null = null;

  /** Column (cx, cz)'s cache entry, created with its sample when it has none; null when the sample is missing. */
  const entryOf = (cx: number, cz: number): ColumnEntry | null => {
    const key = KEY(cx, cz);
    let e = cache.get(key);
    if (e !== undefined) return e;
    const s = inp.sample(cx, cz);
    if (s === null) return null;
    stats.samplesBuilt++;
    e = { perm: new Uint8Array(BITSET_BYTES), known: new Uint8Array(BITSET_BYTES), sample: s, searched: false };
    cache.set(key, e);
    stats.columns++;
    return e;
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

  /** Whether world voxel (x, y, z), inside the loaded window, is tagged proto water (a path of the search). */
  const taggedAt = (x: number, y: number, z: number): boolean => {
    const f = win.fluid(x, y, z);
    return HAS_FLUID(f) && TYPE_OF(f) === WATER && win.cave(x, y, z) !== 0;
  };

  /**
   * Column C = (cx, cz)'s connection search over the loaded window (its entry `e`); false (nothing marked, no search
   * counted) when a sample of the 3 × 3 is missing.
   */
  const search = (cx: number, cz: number, e: ColumnEntry): boolean => {
    let k = 0;
    for (let dz = -1; dz <= 1; dz++) {
      for (let dx = -1; dx <= 1; dx++) {
        const n = dx === 0 && dz === 0 ? e : entryOf(cx + dx, cz + dz);
        if (n === null) {
          winSamples.fill(null);
          return false;
        }
        winSamples[k++] = n.sample;
      }
    }
    const fresh = visited === null;
    visited ??= new Uint32Array(WIN_VOXELS >> 5);
    queue ??= new Int32Array(WIN_VOXELS);
    onSearch?.('start', 0);
    if (!fresh) visited.fill(0);
    const seen = visited;
    const q = queue;
    const x0 = win.x0;
    const z0 = win.z0;
    let tail = 0;
    // Seeds: C's tagged voxels in index order; C's columns are window columns 16 … 31.
    for (let i = 0; i < COLUMN_VOXELS; i++) {
      const lx = i & 15;
      const lz = (i >> 4) & 15;
      const y = (i >> 8) + Y_MIN;
      const sw = (i >> 8) * WIN_LAYER + (lz + 16) * WIN + lx + 16;
      if ((seen[sw >> 5]! & (1 << (sw & 31))) !== 0) continue;
      if (!taggedAt(x0 + 16 + lx, y, z0 + 16 + lz)) continue;
      seen[sw >> 5]! |= 1 << (sw & 31);
      const start = tail;
      q[tail++] = sw;
      let joined = false;
      let atBound = false;
      for (let head = start; head < tail; head++) {
        const w = q[head]!;
        const ly = (w / WIN_LAYER) | 0;
        const r = w - ly * WIN_LAYER;
        const wz = (r / WIN) | 0;
        const wx = r - wz * WIN;
        const x = x0 + wx;
        const z = z0 + wz;
        const py = ly + Y_MIN;
        if (wx === 0 || wx === WIN - 1 || wz === 0 || wz === WIN - 1) atBound = true;
        for (let d = 0; d < 6; d++) {
          let nx = x, ny = py, nz = z, nw = w;
          if (d === 0) { if (wx === WIN - 1) continue; nx++; nw++; }
          else if (d === 1) { if (wx === 0) continue; nx--; nw--; }
          else if (d === 2) { if (wz === WIN - 1) continue; nz++; nw += WIN; }
          else if (d === 3) { if (wz === 0) continue; nz--; nw -= WIN; }
          else if (d === 4) { if (ly === HEIGHT - 1) continue; ny++; nw += WIN_LAYER; }
          else { if (ly === 0) continue; ny--; nw -= WIN_LAYER; }
          if ((seen[nw >> 5]! & (1 << (nw & 31))) !== 0) continue;
          if (taggedAt(nx, ny, nz)) {
            seen[nw >> 5]! |= 1 << (nw & 31);
            q[tail++] = nw;
          } else if (!joined && openWater(nx, ny, nz)) {
            joined = true;
          }
        }
      }
      // C's voxels of the component take its class.
      for (let head = start; head < tail; head++) {
        const w = q[head]!;
        const ly = (w / WIN_LAYER) | 0;
        const r = w - ly * WIN_LAYER;
        const wz = ((r / WIN) | 0) - 16;
        const wx = r - (wz + 16) * WIN - 16;
        if (wx < 0 || wx > 15 || wz < 0 || wz > 15) continue;
        const ci = (ly << 8) | (wz << 4) | wx;
        e.known[ci >> 3]! |= 1 << (ci & 7);
        if (joined) e.perm[ci >> 3]! |= 1 << (ci & 7);
        stats.classified++;
      }
      stats.components++;
      if (!joined && atBound) stats.componentsAtBound++;
    }
    winSamples.fill(null);
    e.searched = true;
    stats.searches++;
    stats.searchVisits += tail;
    if (tail > stats.searchVisitsMax) stats.searchVisitsMax = tail;
    onSearch?.('end', tail);
    return true;
  };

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
          const n = entryOf(cx, cz);
          if (n === null) return CLASS_MISSING;
          e = n;
        }
        const c = ruleOne(win, e.sample, x, y, z);
        if (c === CLASS_MISSING) return c;
        if (c === TAGGED) {
          // Every tagged voxel of C is classified by C's one search.
          if (!e.searched && !search(cx, cz, e)) return CLASS_MISSING;
          return (e.perm[byte]! & bit) !== 0 ? CLASS_PERMANENT : CLASS_FINITE;
        }
        e.known[byte]! |= bit;
        if (c === CLASS_PERMANENT) e.perm[byte]! |= bit;
        stats.classified++;
        return c;
      } finally {
        win.views.fill(null);
      }
    },
    classifyNeeds(cx, cz, out) {
      let k = 0;
      for (let dz = -2; dz <= 2; dz++) for (let dx = -2; dx <= 2; dx++) KEY_INTO(out, k++, cx + dx, cz + dz);
      return k;
    },
    tickReady(cx, cz) {
      for (let dz = -3; dz <= 3; dz++) for (let dx = -3; dx <= 3; dx++) if (inp.proto(cx + dx, cz + dz) === null) return false;
      return true;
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
