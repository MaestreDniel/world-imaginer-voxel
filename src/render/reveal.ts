/**
 * The reveal manager (SP7b spec §4.5, §5.1-§5.2, D22): backend-neutral, on the main thread, on its own clock. A payload
 * lists its animated quads (§4.1): each row's listed quads with a show key and a hide key, (offset << 12) | hop, the
 * offset naming the spring column (cx + dx, cz + dz) of the payload's 3 × 3. The manager keeps, per spring column, the
 * session state §5.1 names, keyed by its world column: unseen (T0 NaN), revealing (T0 and the largest arrival listed)
 * or done; spring columns linked by any payload's `revealLinks` are joined in a union-find (the smaller key the root, so
 * the result does not depend on event order) and share one T0 (§5.2). Nothing is saved; a spring column freed and
 * regenerated carries on from its state.
 *
 * - `staged(p)`, before any row of `p` uploads: each listed quad's six indices are copied into the manager's store and
 *   set to 0 in `p.index`, so every backend uploads it hidden (a 0 is rebased to the row's first vertex, §4.3); a
 *   payload object staged twice keeps the originals copied the first time (a `WeakMap`, so it is never re-read as all
 *   hidden). Every path into the staging hands the mesh job's own transfer (`payloadOfMeshResult`'s fresh views); the
 *   spike bench meshes its own fresh slices with every offset done, so it lists nothing.
 * - `shown(cx, cz)`: the column's newest staged record is drawn (a reveal or a swap); each listed quad is written in
 *   its state at "now" (visible iff its show key has come and its hide key has not; a key of an unseen set never
 *   comes), so only the visible ones are written, the hidden ones being hidden already.
 * - `fluidAt(x, y, z, byte)` (§7, D8): what the walk, the eye and aim touch. The store's byte, but no fluid at a voxel
 *   its column's drawn record lists in `revealVoxels` (K's not-done entries, sorted by index) whose spring column is
 *   unseen or whose hop has not come; a column listing none, or whose sets are all done, costs one `Map` lookup.
 * - `step(stepS, camX, camZ)`, once per drawn frame: the clock adds `stepS` (the frame step's clamped rendered step,
 *   `FrameState.stepS`; the plan's Spec correction 6); while live, §5.2's start test over the unseen sets a shown column
 *   references; a set is done once the clock passes T0 + its members' largest listed arrival + one step; then per drawn
 *   row, the columns nearest the camera's column first, a pointer walk over its show order and its hide order writes
 *   only the quads whose show or hide key came since the last frame, runs of consecutive quads as one `writeQuads` call,
 *   at most `writeCap` (512) quads a frame (§11's lever 30b, rulings R31): past it the walks stop where they are and
 *   carry on the next frame, each quad written whole (its six indices together), so a frame running late never shows a
 *   partial one; then at most one queued static remesh (after `openDisc`, every one, and
 *   the finishing writes uncapped).
 * - When a set is done, every shown column whose payload lists quads of a member is queued (deduplicated) for one
 *   remesh on the ordinary MESH lane (`remesh`), meshed with those offsets done (§4.5); a payload shown while a set it
 *   lists is already done (meshed before done) is written final and queued too. A `remesh` that returns false drops the
 *   column (rulings P28).
 * - Seen (§5.3-§5.5, D5, D7): `openDisc()` (an opened saved world, at the lift) sets done every spring column a payload
 *   staged so far references, and the next step finishes them all, its writes uncapped and every queued static remesh
 *   asked for, so the falls are whole within one frame however slow the frames are (SP8a; ruling R22's remedy);
 *   `setEdited(test)` makes each later staged payload of a column `test` accepts (one with
 *   DiffStore entries) set done every spring column it references; `markEdited(keys)` (an edit's dirty columns) sets
 *   done every linked set the current payloads of those columns and of their 3 × 3 neighbours reference. Each sets
 *   T0 −∞ beside done, so a set linked to it later has every hop come and is done at the next step (rulings P35). The
 *   shown columns listing a set so finished are queued for the static remesh, and their listed quads are written in
 *   their final state at most `writeCap` (512) quads per frame, nearest the camera's column first, the walks of a done
 *   set leaving to that sweep the quads it has yet to reach (a record swapped in or freed meanwhile drops its pending
 *   writes: its own reveal writes it at "now"). `clear()` (a terrain Apply, §5.1) drops the map, the sets, the columns
 *   and every row's state: the regenerated world reveals as a new one.
 *
 * The bench's counters (SP7b spec §13.4, LR), kept on events and read as they are: `remeshes`, the static remeshes the
 * coordinator accepted since the manager was made, and `storeBytes`, the bytes of the typed arrays the staged and drawn
 * records hold (the store each listed quad's originals are copied into), beside the step's `writesThisFrame`.
 *
 * The step allocates nothing (SP4b D25; `zeroAlloc.test.ts`): the walks run over typed arrays kept per record, the
 * clock is a `Float64Array` slot (a closure double would be boxed), hops cross calls as small integers, and the start
 * test reads the columns through a Smi key (rulings P40); maps and lists change only on events.
 */
import { REVEAL_ALWAYS, REVEAL_NEVER, REVEAL_TICKS_LAVA, REVEAL_TICKS_WATER, SIM_TPS } from '../core/constants';
import { revealEntryHop, revealEntryIndex, revealEntryOffset, revealPairBit } from '../core/revealEntry';
import { colKeyCx, colKeyCz, inSimDisc } from '../core/coords';
import { MESH_PASS_OPAQUE, ROW_INTS, type ColumnMeshPayload } from '../mesh/column';
import { FLUID_LAVA, NO_FLUID, fluidType } from '../world/blocks/fluid';
import { columnKey } from './regionGrid';

const ALWAYS = REVEAL_ALWAYS;
// Read inside the timed `reveal.frame` step (`hopOf`, `raise`): a module const, not an import getter (SP7b rulings R32 item (4)).
const TPS = SIM_TPS;
const NEVER = REVEAL_NEVER;
const ENTRY_OFFSET = revealEntryOffset;
const ENTRY_INDEX = revealEntryIndex;
const ENTRY_HOP = revealEntryHop;
const COLUMN_KEY = columnKey;
const NONE = NO_FLUID;
const LAVA = FLUID_LAVA;
const TYPE_OF = fluidType;
const IN_SIM_DISC = inSimDisc;

/** A hop no listed key reaches (keys hold 12 bits): a done set's, or an elapsed time past every key. */
const HOP_ALL = 1 << 30;
/** The 3 × 3's offsets. */
const OFFSETS = 9;
/** Ints per row group of a record: the payload row, its first listed quad, its count, its rate (ticks per hop). */
const GROUP_INTS = 4;
/** Ints per segment of a record: kind (0 show, 1 hide), group, offset, first, end (both in the group's order), pointer (from first). */
const SEG_INTS = 6;
const SHOW = 0;
const HIDE = 1;

/**
 * Writes quads `quads[from … from + n)` of payload row `row` of column (cx, cz)'s drawn record: each to its six
 * original indices (payload-relative, `originals[6i … 6i + 5]` for `quads[i]`) or, with `originals` null, to the hidden
 * state (six copies of the row's rebased first vertex, never a literal 0; SP7b spec §4.3-§4.4). False when the column
 * or the row is not drawn (nothing written).
 */
export interface RevealBackend {
  writeQuads(cx: number, cz: number, row: number, quads: Uint32Array, from: number, n: number, originals: Uint32Array | null): boolean;
}

export interface RevealManager {
  /** The reveal clock, s: the drawn frames' clamped steps summed (f64, unwrapped). */
  readonly clockS: number;
  /** One drawn frame (SP7b spec §4.5): `stepS` the frame's clamped step, s; camX, camZ the camera's world position, blocks. */
  step(stepS: number, camX: number, camZ: number): void;
  /** Before any row of `p` uploads: its listed quads zeroed in `p.index` (the originals kept), its sets made and linked. */
  staged(p: ColumnMeshPayload): void;
  /** Column (cx, cz)'s newest staged record is now drawn (a reveal or a swap): its listed quads written at "now". */
  shown(cx: number, cz: number): void;
  /** Column (cx, cz) left the staging: the manager drops it (its spring columns' states stay). */
  removed(cx: number, cz: number): void;
  /** The 9-bit mask of column (cx, cz)'s 3 × 3: bit (dx + 1) + 3·(dz + 1) set when spring column (cx + dx, cz + dz) is done. */
  revealDone(cx: number, cz: number): number;
  /** The loading screen lifted: reveals may start. */
  setLive(live: boolean): void;
  /** Quads written since the last `step` began (its own writes, read after it). */
  writesThisFrame: number;
  /** Columns waiting in the static remesh FIFO. */
  readonly remeshesQueued: number;
  /** Static remeshes the coordinator accepted (`remesh` returned true) since the manager was made (the bench's LR). */
  readonly remeshes: number;
  /** Bytes of the typed arrays the columns' staged and drawn records hold (the bench's LR: the manager's store). */
  readonly storeBytes: number;
  /**
   * Revealing sets plus queued static remeshes plus columns with finishing writes pending (rulings R19 item (b)), plus 1
   * while the walks stopped at their `writeCap` in the last step (lever 30b): 0 when idle (the smoke's hook, Task 18).
   */
  readonly active: number;
  /**
   * An opened saved world at the lift (SP7b spec §5.3): every spring column a payload staged so far references done, their
   * writes and static remeshes all in the next step.
   */
  openDisc(): void;
  /** Edited columns (§5.3): a payload staged from now on of a column `test` accepts sets every spring column it references done. */
  setEdited(test: (cx: number, cz: number) => boolean): void;
  /**
   * An edit (§5.5): every linked set referenced by the current payloads of the columns `keys` names (core/coords
   * `colKey`s, as the coordinator's `markEdited` takes them; rulings P36) and of their 3 × 3 neighbours done, their
   * listed quads written final at most `writeCap` a frame, nearest first.
   */
  markEdited(keys: ArrayLike<number>): void;
  /** A terrain Apply (§5.1): the map, the sets, the columns and every row's state dropped. */
  clear(): void;
  /**
   * The fluid the player touches at voxel (x, y, z) (SP7b spec §7, D8), `byte` being the store's: `byte`, unless the
   * voxel's column's drawn record lists it in its `revealVoxels` with its spring column unseen or its hop not come (at
   * `REVEAL_TICKS_WATER` or `REVEAL_TICKS_LAVA` ticks per hop, by the byte's type): then `NO_FLUID`.
   */
  fluidAt(x: number, y: number, z: number, byte: number): number;
}

/** A spring column's node in the union-find; a root carries its linked set's state. */
interface SpringSet {
  readonly key: number;
  readonly cx: number;
  readonly cz: number;
  parent: SpringSet;
  /** The set's start on the clock, s; NaN while unseen (a root's). */
  t0: number;
  done: boolean;
  /** Seconds from T0 to the set's last listed arrival plus one step, over its members (a root's). */
  endS: number;
  /** The set's spring columns (a root's). */
  members: SpringSet[];
  /** Its index in the revealing list, −1 when not there (a root's). */
  revealingAt: number;
  /** The candidate list's rebuild that took it. */
  stamp: number;
  /** The finishing pass (openDisc, setEdited, markEdited) that set it done (a root's). */
  mark: number;
}

/** A staged payload as the manager keeps it. */
interface RevealRecord {
  /** Per offset of the 3 × 3, the spring column's node, made for every offset the payload references. */
  readonly sets: Array<SpringSet | null>;
  /** Listed quads (the payload's `reveal` order: by row, each row by show key). */
  readonly n: number;
  readonly quad: Uint32Array;
  readonly show: Uint16Array;
  readonly hide: Uint16Array;
  /** Six original indices per listed quad, payload-relative. */
  readonly orig: Uint32Array;
  /** Each listed quad's state as last written: 1 visible, 0 hidden (as uploaded). */
  readonly vis: Uint8Array;
  /** Per row group, its positions by hide key (`revealOrder`). */
  readonly order: Uint16Array;
  readonly groups: Int32Array;
  readonly segs: Int32Array;
  /** The payload's `revealVoxels` (K's table entries of the not-done offsets, sorted by index): what `fluidAt` searches. */
  readonly voxels: Uint32Array;
  /** The offsets `voxels` names, bit per offset. */
  readonly voxelOffsets: number;
  /**
   * Whether every set `voxels` names is done (`fluidAt`'s short-circuit: no search; SP7b spec §7, rulings R23). It
   * stays true: a done set's arrivals stay come (a link keeps the earlier T0, and the clock only advances). Premise
   * (rulings R24 item (1)): the payload's `revealMax` (the largest hop among the listed quads' keys, per offset and
   * type) covers every hop `voxels` lists, so a set is done only after each arrival `voxels` holds; a voxel whose hop
   * passed every listed quad's of its offset would read as come from the set's done, before its time.
   */
  allDone: boolean;
  /** The `doneGen` at which `allDone` was last found false (re-checked only after a set is done). */
  checkedGen: number;
}

interface RevealColumn {
  readonly cx: number;
  readonly cz: number;
  pending: RevealRecord | null;
  drawn: RevealRecord | null;
  /** Its index in the shown list, −1 when not drawn. */
  shownAt: number;
  queued: boolean;
  /** The drawn record whose finishing writes are pending, or null; the sweep's next row group and quad. */
  finish: RevealRecord | null;
  finishG: number;
  finishK: number;
  /** Whether it sits in the finishing list (possibly stale, `finish` null). */
  inFinishing: boolean;
}

const EMPTY_U32 = new Uint32Array(0);
const EMPTY_U16 = new Uint16Array(0);
const EMPTY_I32 = new Int32Array(0);
/** A record that lists and references nothing (a payload without reveal arrays, or a column shown with none staged). */
const EMPTY_RECORD: RevealRecord = Object.freeze({
  sets: Object.freeze(Array<SpringSet | null>(OFFSETS).fill(null)) as Array<SpringSet | null>, n: 0, quad: EMPTY_U32, show: EMPTY_U16,
  hide: EMPTY_U16, orig: EMPTY_U32, vis: new Uint8Array(0), order: EMPTY_U16, groups: EMPTY_I32, segs: EMPTY_I32, voxels: EMPTY_U32,
  voxelOffsets: 0, allDone: true, checkedGen: 0,
});

/** A Smi key of a column for the per-frame lookups (rulings P40): each entry keeps cx and cz, which the lookup checks. */
const smiKey = (cx: number, cz: number): number => (cx & 0x7FFF) * 32768 + (cz & 0x7FFF);

/** The reveal's ticks per hop of a payload row: lava's rows are the opaque pass, water's the translucent one. */
const rateOf = (p: ColumnMeshPayload, row: number): number =>
  p.rows[row * ROW_INTS + 1] === MESH_PASS_OPAQUE ? REVEAL_TICKS_LAVA : REVEAL_TICKS_WATER;

export function createRevealManager(o: {
  readonly backend: RevealBackend;
  readonly remesh: (cx: number, cz: number) => boolean;
  readonly simDistance: () => number;
  readonly rd: () => number;
  /**
   * Quads per frame for the walks and, apart, for the finishing writes (SP7b spec §5.5, §11's lever 30b; 512 by default);
   * the step after `openDisc` finishes without it.
   */
  readonly writeCap?: number;
}): RevealManager {
  const backend = o.backend;
  const writeCap = o.writeCap ?? 512;
  const sets = new Map<number, SpringSet>();
  const cols = new Map<number, RevealColumn>();
  const zeroed = new WeakMap<ColumnMeshPayload, Uint32Array>();
  const shownList: RevealColumn[] = [];
  const revealing: SpringSet[] = [];
  const cands: SpringSet[] = [];
  const queue: RevealColumn[] = [];
  let queueHead = 0;
  let queuedN = 0;
  // The bench's counters (small integers: no boxing on the step's write).
  let remeshCount = 0;
  let storeBytes = 0;
  // The columns with finishing writes pending, nearest the camera's column first (sorted when a pass adds some).
  const finishing: RevealColumn[] = [];
  let finishHead = 0;
  let finishN = 0;
  // Set by `openDisc` for the next step alone: its finishing writes take no cap and it empties the remesh queue.
  let opening = false;
  let markGen = 0;
  // Bumped whenever a set is done: a record's `allDone` found false is re-checked only after it moves.
  let doneGen = 0;
  // The last pass in which `finishSet` set a set done (equal to `markGen` when the current pass finished one).
  let markedGen = 0;
  let edited: ((cx: number, cz: number) => boolean) | null = null;
  // [cx, cz] of the camera's column at the last step.
  const camCol = new Int32Array(2);
  // Whether the shown list may be out of nearest-first order (a column shown or dropped, or the camera's column moved).
  let orderDirty = false;
  // `writesThisFrame` when the walks began this step; whether they stopped at `writeCap` (quads left for the next step).
  let walkW0 = 0;
  let behind = false;
  let candDirty = false;
  let stamp = 0;
  let live = false;
  // [the clock, s] (a closure double would be boxed on every write).
  const clock = new Float64Array(1);
  // The run being gathered: consecutive quads of one record's row going to one state.
  let runCol: RevealColumn | null = null;
  let runRec: RevealRecord = EMPTY_RECORD;
  let runRow = 0;
  let runFrom = 0;
  let runN = 0;
  let runVis = 0;

  const find = (s: SpringSet): SpringSet => {
    while (s.parent !== s) {
      s.parent = s.parent.parent;
      s = s.parent;
    }
    return s;
  };

  /** The hop reached by root `r` for `rate` ticks per hop: −1 unseen, `HOP_ALL` done (a small integer, never a double). */
  const hopOf = (r: SpringSet, rate: number): number => {
    if (r.done) return HOP_ALL;
    const t0 = r.t0;
    if (t0 !== t0) return -1;
    const h = (clock[0]! - t0) * TPS / rate;
    return h >= HOP_ALL ? HOP_ALL : Math.floor(h);
  };

  /** Whether `key` has come for a quad of rate `rate` in record `rec` (a show key; `ALWAYS` always has). */
  const showCome = (rec: RevealRecord, key: number, rate: number): boolean =>
    key === ALWAYS || hopOf(find(rec.sets[key >>> 12]!), rate) >= (key & 0xfff);
  const hideCome = (rec: RevealRecord, key: number, rate: number): boolean =>
    key !== NEVER && hopOf(find(rec.sets[key >>> 12]!), rate) >= (key & 0xfff);
  /** Listed quad k of `rec` (in group g) at "now": 1 visible, 0 hidden. */
  const stateOf = (rec: RevealRecord, g: number, k: number): number => {
    const rate = rec.groups[g * GROUP_INTS + 3]!;
    return showCome(rec, rec.show[k]!, rate) && !hideCome(rec, rec.hide[k]!, rate) ? 1 : 0;
  };

  const flush = (): void => {
    if (runN === 0 || runCol === null) return;
    const rec = runRec;
    if (backend.writeQuads(runCol.cx, runCol.cz, runRow, rec.quad, runFrom, runN, runVis === 1 ? rec.orig : null)) {
      rec.vis.fill(runVis, runFrom, runFrom + runN);
      m.writesThisFrame += runN;
    }
    runN = 0;
    runCol = null;
  };

  /** Quad k of `col`'s drawn record (group g) written in its state at "now" if that differs from what it shows. */
  const touch = (col: RevealColumn, rec: RevealRecord, g: number, k: number): void => {
    const want = stateOf(rec, g, k);
    if (rec.vis[k] === want) return;
    const row = rec.groups[g * GROUP_INTS]!;
    if (runN > 0 && runRec === rec && runRow === row && runVis === want && k === runFrom + runN) {
      runN++;
      return;
    }
    flush();
    runCol = col;
    runRec = rec;
    runRow = row;
    runFrom = k;
    runN = 1;
    runVis = want;
  };

  /**
   * Quads left this frame of a `writeCap` budget begun at `w0`: `writeCap` less those written since (`writesThisFrame`
   * then; a run whose `writeQuads` returned false wrote none) and those of the run pending.
   */
  const budgetLeft = (w0: number): number => writeCap - (m.writesThisFrame - w0) - runN;
  /**
   * Whether the walks may touch one more quad this frame: at the cap the pending run is written first (a refused one
   * gives its quads back).
   */
  const walkRoom = (): boolean => {
    if (budgetLeft(walkW0) > 0) return true;
    flush();
    return budgetLeft(walkW0) > 0;
  };

  /**
   * Advances segment s of `rec` past every key its set has reached, touching each quad passed when `write`. While the
   * column's finishing writes are pending, a done set's quads the finishing sweep has yet to reach are left to it (it
   * writes them, capped); those it passed already (before the set was done: a set linked late to a finished one, or
   * done by its clock while the walks were behind) are the walk's, so none stays hidden (SP7b Task 36 D1). A writing
   * walk stops before a quad once the walks hold no more of this frame's `writeCap` (false; the pointer stays there).
   */
  const walk = (col: RevealColumn, rec: RevealRecord, s: number, write: boolean): boolean => {
    const segs = rec.segs;
    const at = s * SEG_INTS;
    const g = segs[at + 1]!;
    const start = rec.groups[g * GROUP_INTS + 1]!;
    const r = find(rec.sets[segs[at + 2]!]!);
    const h = hopOf(r, rec.groups[g * GROUP_INTS + 3]!);
    // The quads from this one on are the finishing sweep's (its cursor runs over the record's quads in order).
    const sweptTo = r.done && col.finish === rec ? col.finishK : rec.n;
    const end = segs[at + 4]!;
    let ptr = segs[at + 5]!;
    let room = true;
    if (segs[at] === SHOW) {
      while (ptr < end && (rec.show[start + ptr]! & 0xfff) <= h) {
        if (write && start + ptr < sweptTo) {
          if (!walkRoom()) {
            room = false;
            break;
          }
          touch(col, rec, g, start + ptr);
        }
        ptr++;
      }
    } else {
      while (ptr < end) {
        const k = start + rec.order[start + ptr]!;
        if ((rec.hide[k]! & 0xfff) > h) break;
        if (write && k < sweptTo) {
          if (!walkRoom()) {
            room = false;
            break;
          }
          touch(col, rec, g, k);
        }
        ptr++;
      }
    }
    segs[at + 5] = ptr;
    return room;
  };

  const make = (cx: number, cz: number): SpringSet => {
    const key = COLUMN_KEY(cx, cz);
    let s = sets.get(key);
    if (s === undefined) {
      const fresh: SpringSet = {
        key, cx, cz, parent: null as unknown as SpringSet, t0: Number.NaN, done: false, endS: 0, members: [],
        revealingAt: -1, stamp: 0, mark: 0,
      };
      fresh.parent = fresh;
      fresh.members.push(fresh);
      sets.set(key, fresh);
      s = fresh;
    }
    return s;
  };

  const addRevealing = (r: SpringSet): void => {
    if (r.revealingAt >= 0) return;
    r.revealingAt = revealing.length;
    revealing.push(r);
  };
  const dropRevealing = (r: SpringSet): void => {
    if (r.revealingAt < 0) return;
    const last = revealing.pop()!;
    if (last !== r) {
      revealing[r.revealingAt] = last;
      last.revealingAt = r.revealingAt;
    }
    r.revealingAt = -1;
  };

  /** Links two spring columns (§5.2): one T0 (the earlier of the started), done only if both were. */
  const union = (a: SpringSet, b: SpringSet): void => {
    const ra = find(a);
    const rb = find(b);
    if (ra === rb) return;
    const root = ra.key < rb.key ? ra : rb;
    const other = root === ra ? rb : ra;
    const ta = ra.t0;
    const tb = rb.t0;
    root.t0 = ta !== ta ? tb : tb !== tb ? ta : Math.min(ta, tb);
    root.done = ra.done && rb.done;
    root.endS = Math.max(ra.endS, rb.endS);
    for (const s of other.members) root.members.push(s);
    other.members = [];
    other.parent = root;
    dropRevealing(other);
    dropRevealing(root);
    if (root.t0 === root.t0 && !root.done) addRevealing(root);
    candDirty = true;
  };

  /** A listed arrival of spring column `s` (`hop` at `rate` ticks per hop): its set's end raised to it plus one step. */
  const raise = (s: SpringSet, hop: number, rate: number): void => {
    const end = (hop + 1) * rate / TPS;
    const r = find(s);
    if (end > r.endS) r.endS = end;
  };

  /** The record of payload `p`: its quads zeroed (or the first staging's originals), its sets made, raised and linked. */
  const recordOf = (p: ColumnMeshPayload): RevealRecord => {
    const reveal = p.reveal as Uint32Array | undefined;
    const voxels = p.revealVoxels as Uint32Array | undefined;
    const max = p.revealMax as Uint16Array | undefined;
    const links = p.revealLinks as Uint32Array | undefined;
    const n = reveal === undefined ? 0 : reveal.length >> 1;
    if (n === 0 && (voxels === undefined || voxels.length === 0)) return EMPTY_RECORD;
    const recSets = Array<SpringSet | null>(OFFSETS).fill(null);
    const setOf = (off: number): SpringSet => {
      if (off >= OFFSETS) throw new RangeError(`reveal: column (${p.cx}, ${p.cz}) names offset ${off}, outside the 3 × 3`);
      return recSets[off] ??= make(p.cx + (off % 3) - 1, p.cz + ((off / 3) | 0) - 1);
    };
    const quad = new Uint32Array(n);
    const show = new Uint16Array(n);
    const hide = new Uint16Array(n);
    let groupN = 0;
    for (let k = 0; k < n; k++) {
      const head = reveal![2 * k]!;
      const keys = reveal![2 * k + 1]!;
      quad[k] = head & 0xffff;
      show[k] = keys >>> 16;
      hide[k] = keys & 0xffff;
      if (k === 0 || head >>> 16 !== reveal![2 * k - 2]! >>> 16) groupN++;
    }
    // The originals: copied and zeroed on the first staging of this payload object, kept for any later one.
    let orig = zeroed.get(p);
    if (orig === undefined) {
      orig = new Uint32Array(6 * n);
      for (let k = 0; k < n; k++) {
        const at = p.rows[(reveal![2 * k]! >>> 16) * ROW_INTS + 4]! + 6 * quad[k]!;
        orig.set(p.index.subarray(at, at + 6), 6 * k);
        p.index.fill(0, at, at + 6);
      }
      zeroed.set(p, orig);
    }
    // Row groups, and per group its show and hide segments (one per offset, in each order).
    const groups = new Int32Array(GROUP_INTS * groupN);
    const segList: number[] = [];
    for (let g = 0, k = 0; k < n; g++) {
      const row = reveal![2 * k]! >>> 16;
      let e = k;
      while (e < n && reveal![2 * e]! >>> 16 === row) e++;
      const rate = rateOf(p, row);
      groups.set([row, k, e - k, rate], GROUP_INTS * g);
      for (let a = 0; a < e - k;) {
        const off = show[k + a]! >>> 12;
        let b = a + 1;
        while (b < e - k && show[k + b]! >>> 12 === off) b++;
        if (show[k + a] !== ALWAYS) segList.push(SHOW, g, off, a, b, a);
        a = b;
      }
      const order = p.revealOrder;
      for (let a = 0; a < e - k;) {
        const off = hide[k + order[k + a]!]! >>> 12;
        let b = a + 1;
        while (b < e - k && hide[k + order[k + b]!]! >>> 12 === off) b++;
        if (hide[k + order[k + a]!] !== NEVER) segList.push(HIDE, g, off, a, b, a);
        a = b;
      }
      for (let i = k; i < e; i++) {
        if (show[i] !== ALWAYS) raise(setOf(show[i]! >>> 12), show[i]! & 0xfff, rate);
        if (hide[i] !== NEVER) raise(setOf(hide[i]! >>> 12), hide[i]! & 0xfff, rate);
      }
      k = e;
    }
    let voxelOffsets = 0;
    if (voxels !== undefined) {
      for (let i = 0; i < voxels.length; i++) {
        setOf(ENTRY_OFFSET(voxels[i]!));
        voxelOffsets |= 1 << ENTRY_OFFSET(voxels[i]!);
      }
    }
    if (max !== undefined && max.length === 2 * OFFSETS) {
      for (let off = 0; off < OFFSETS; off++) {
        if (max[2 * off]! > 0) raise(setOf(off), max[2 * off]!, REVEAL_TICKS_WATER);
        if (max[2 * off + 1]! > 0) raise(setOf(off), max[2 * off + 1]!, REVEAL_TICKS_LAVA);
      }
    }
    if (links !== undefined && links.length === 2) {
      for (let i = 0; i < OFFSETS; i++) {
        for (let j = i + 1; j < OFFSETS; j++) {
          const bit = revealPairBit(i, j);
          if (((bit < 32 ? links[0]! >>> bit : links[1]! >>> (bit - 32)) & 1) !== 0) union(setOf(i), setOf(j));
        }
      }
    }
    return {
      sets: recSets, n, quad, show, hide, orig, vis: new Uint8Array(n), order: p.revealOrder ?? EMPTY_U16, groups,
      segs: Int32Array.from(segList), voxels: voxels ?? EMPTY_U32, voxelOffsets, allDone: voxelOffsets === 0, checkedGen: -1,
    };
  };

  /** The bytes of the typed arrays record `rec` holds (`storeBytes`' unit; 0 for the shared empty record). */
  const bytesOf = (rec: RevealRecord | null): number =>
    rec === null || rec === EMPTY_RECORD
      ? 0
      : rec.quad.byteLength + rec.show.byteLength + rec.hide.byteLength + rec.orig.byteLength + rec.vis.byteLength
        + rec.order.byteLength + rec.groups.byteLength + rec.segs.byteLength + rec.voxels.byteLength;

  const newColumn = (cx: number, cz: number): RevealColumn => ({
    cx, cz, pending: null, drawn: null, shownAt: -1, queued: false, finish: null, finishG: 0, finishK: 0, inFinishing: false,
  });

  const columnAt = (cx: number, cz: number): RevealColumn | undefined => {
    const c = cols.get(smiKey(cx, cz));
    return c !== undefined && c.cx === cx && c.cz === cz ? c : undefined;
  };

  const enqueue = (col: RevealColumn): void => {
    if (col.queued) return;
    col.queued = true;
    queue.push(col);
    queuedN++;
  };

  /** Whether record `rec` lists a quad of root `r`'s set. */
  const lists = (rec: RevealRecord, r: SpringSet): boolean => {
    for (let s = 0; s < rec.segs.length; s += SEG_INTS) if (find(rec.sets[rec.segs[s + 2]!]!) === r) return true;
    return false;
  };
  /** Whether every set record `rec`'s voxels name is done: `allDone` set if so, else `checkedGen` stamped. */
  const voxelsDone = (rec: RevealRecord): boolean => {
    for (let off = 0; off < OFFSETS; off++) {
      if (((rec.voxelOffsets >>> off) & 1) !== 0 && !find(rec.sets[off]!).done) {
        rec.checkedGen = doneGen;
        return false;
      }
    }
    rec.allDone = true;
    return true;
  };
  const listsDone = (rec: RevealRecord): boolean => {
    for (let s = 0; s < rec.segs.length; s += SEG_INTS) if (find(rec.sets[rec.segs[s + 2]!]!).done) return true;
    return false;
  };

  /**
   * Root `r` done now, without its walk (§5.3, §5.5): T0 −∞ beside done, so a later link keeps every hop come and the
   * merged set is done at the next step (rulings P35); marked for this pass. False when it was done already.
   */
  const finishSet = (r: SpringSet): boolean => {
    if (r.done) return false;
    r.done = true;
    doneGen++;
    r.t0 = Number.NEGATIVE_INFINITY;
    r.mark = markGen;
    markedGen = markGen;
    dropRevealing(r);
    candDirty = true;
    return true;
  };
  /** Every spring column record `rec` references, with its linked set, done (this pass). */
  const finishReferenced = (rec: RevealRecord | null): void => {
    if (rec === null) return;
    for (let off = 0; off < OFFSETS; off++) {
      const s = rec.sets[off];
      if (s !== null && s !== undefined) finishSet(find(s));
    }
  };
  /** Whether record `rec` lists a quad of a set this pass finished. */
  const listsMarked = (rec: RevealRecord): boolean => {
    for (let s = 0; s < rec.segs.length; s += SEG_INTS) if (find(rec.sets[rec.segs[s + 2]!]!).mark === markGen) return true;
    return false;
  };
  const camDist2 = (c: RevealColumn): number => (c.cx - camCol[0]!) * (c.cx - camCol[0]!) + (c.cz - camCol[1]!) * (c.cz - camCol[1]!);
  /**
   * The end of a pass: each shown column listing a set it finished queued for the static remesh and for its finishing
   * writes; nothing to scan when the pass finished none (every set it reached was done already).
   */
  const finishListing = (): void => {
    if (markedGen !== markGen) return;
    let added = false;
    for (let c = 0; c < shownList.length; c++) {
      const col = shownList[c]!;
      const rec = col.drawn!;
      if (rec.n === 0 || !listsMarked(rec)) continue;
      enqueue(col);
      if (col.finish === null) finishN++;
      col.finish = rec;
      col.finishG = 0;
      col.finishK = 0;
      if (!col.inFinishing) {
        col.inFinishing = true;
        finishing.push(col);
      }
      added = true;
    }
    if (!added) return;
    if (finishHead > 0) {
      finishing.splice(0, finishHead);
      finishHead = 0;
    }
    finishing.sort((a, b) => camDist2(a) - camDist2(b));
  };
  /** A column's pending finishing writes dropped (its record replaced or freed: its own reveal writes it at "now"). */
  const dropFinish = (col: RevealColumn): void => {
    if (col.finish === null) return;
    col.finish = null;
    finishN--;
  };
  /**
   * The finishing sweep: the pending columns' listed quads written at "now", at most `writeCap` this frame (a budget of
   * its own, beside the walks'; none while `opening`), nearest first.
   */
  const finishStep = (): void => {
    // The walks' last run first, so the sweep reads `vis` as written: no quad written or counted twice.
    flush();
    const w0 = m.writesThisFrame;
    while (finishHead < finishing.length) {
      const col = finishing[finishHead]!;
      const rec = col.finish;
      if (rec !== null && rec === col.drawn) {
        const gn = rec.groups.length / GROUP_INTS;
        let g = col.finishG;
        let k = col.finishK;
        let full = false;
        while (g < gn) {
          const end = rec.groups[g * GROUP_INTS + 1]! + rec.groups[g * GROUP_INTS + 2]!;
          while (k < end) {
            // At the cap the pending run is written first: a refused one gives its quads back.
            if (!opening && budgetLeft(w0) <= 0) {
              flush();
              if (budgetLeft(w0) <= 0) {
                full = true;
                break;
              }
            }
            if (stateOf(rec, g, k) !== rec.vis[k]) touch(col, rec, g, k);
            k++;
          }
          if (full) break;
          g++;
        }
        // Past the budget, the next frame's sweep carries on from here.
        if (full) {
          col.finishG = g;
          col.finishK = k;
          break;
        }
        dropFinish(col);
      } else {
        dropFinish(col);
      }
      col.inFinishing = false;
      finishHead++;
    }
    if (finishHead === finishing.length && finishHead > 0) {
      finishing.length = 0;
      finishHead = 0;
    }
  };

  const dropShown = (col: RevealColumn): void => {
    if (col.shownAt < 0) return;
    const last = shownList.pop()!;
    if (last !== col) {
      shownList[col.shownAt] = last;
      last.shownAt = col.shownAt;
      orderDirty = true;
    }
    col.shownAt = -1;
  };

  /**
   * The shown list put nearest the camera's column first (the walks' order, lever 30b): an insertion sort in place,
   * stable, allocating nothing, about linear on the nearly sorted list a moved camera or a shown or dropped column leaves.
   */
  const sortShown = (): void => {
    orderDirty = false;
    for (let i = 1; i < shownList.length; i++) {
      const col = shownList[i]!;
      const d = camDist2(col);
      let j = i - 1;
      while (j >= 0 && camDist2(shownList[j]!) > d) {
        const prev = shownList[j]!;
        shownList[j + 1] = prev;
        prev.shownAt = j + 1;
        j--;
      }
      shownList[j + 1] = col;
      col.shownAt = j + 1;
    }
  };

  /** The unseen roots a shown column references (§5.2's candidates), rebuilt after an event. */
  const rebuildCandidates = (): void => {
    candDirty = false;
    stamp++;
    cands.length = 0;
    for (let i = 0; i < shownList.length; i++) {
      const recSets = shownList[i]!.drawn!.sets;
      for (let off = 0; off < OFFSETS; off++) {
        const s = recSets[off];
        if (s === null || s === undefined) continue;
        const r = find(s);
        if (r.t0 === r.t0 || r.stamp === stamp) continue;
        r.stamp = stamp;
        cands.push(r);
      }
    }
  };

  /** Whether column (cx, cz) is drawn: shown, with or without rows. */
  const isShown = (cx: number, cz: number): boolean => {
    const c = cols.get(smiKey(cx, cz));
    return c !== undefined && c.cx === cx && c.cz === cz && c.drawn !== null;
  };

  /**
   * §5.2's test for root `r` from camera column (camCx, camCz): a member within the simulation disc of radius `sim`
   * (`inSimDisc`, the sim's own disc, SP7c §7), and every column of every member's 3 × 3 inside the MESH disc drawn. The
   * near test first: a set with no member in the simulation disc (most of those waiting, between it and the RD) costs no
   * lookup (SP7b Task 36 R2). The discs' bounds are ⌊(d + 0.5)²⌋, exact for integer squares and small integers across
   * the call.
   */
  const ready = (r: SpringSet, camCx: number, camCz: number, sim: number, rdR2: number): boolean => {
    let near = false;
    const members = r.members;
    for (let i = 0; i < members.length && !near; i++) near = IN_SIM_DISC(members[i]!.cx - camCx, members[i]!.cz - camCz, sim);
    if (!near) return false;
    for (let i = 0; i < members.length; i++) {
      const m = members[i]!;
      for (let k = 0; k < OFFSETS; k++) {
        const x = m.cx + (k % 3) - 1;
        const z = m.cz + ((k / 3) | 0) - 1;
        const ex = x - camCx;
        const ez = z - camCz;
        if (ex * ex + ez * ez <= rdR2 && !isShown(x, z)) return false;
      }
    }
    return true;
  };

  const m: RevealManager = {
    get clockS() { return clock[0]!; },
    writesThisFrame: 0,
    get remeshesQueued() { return queuedN; },
    get remeshes() { return remeshCount; },
    get storeBytes() { return storeBytes; },
    get active() { return revealing.length + queuedN + finishN + (behind ? 1 : 0); },

    step(stepS, camX, camZ) {
      clock[0] = clock[0]! + stepS;
      m.writesThisFrame = 0;
      const camCx = Math.floor(camX / 16);
      const camCz = Math.floor(camZ / 16);
      if (camCx !== camCol[0] || camCz !== camCol[1]) orderDirty = true;
      camCol[0] = camCx;
      camCol[1] = camCz;
      // §5.2's start test over the unseen sets a shown column references.
      if (live) {
        if (candDirty) rebuildCandidates();
        if (cands.length > 0) {
          const sim = o.simDistance();
          const rd = o.rd() + 0.5;
          const rdR2 = Math.floor(rd * rd);
          for (let i = 0; i < cands.length; i++) {
            const r = find(cands[i]!);
            if (r.t0 === r.t0 || r.done) continue;
            if (ready(r, camCx, camCz, sim, rdR2)) {
              r.t0 = clock[0]!;
              addRevealing(r);
            }
          }
        }
      }
      // Done: the clock passed T0 + the largest arrival listed + one step; the listing columns are queued.
      for (let i = revealing.length - 1; i >= 0; i--) {
        const r = revealing[i]!;
        if (clock[0]! <= r.t0 + r.endS) continue;
        r.done = true;
        doneGen++;
        dropRevealing(r);
        for (let c = 0; c < shownList.length; c++) {
          const col = shownList[c]!;
          if (col.drawn!.n > 0 && lists(col.drawn!, r)) enqueue(col);
        }
      }
      // The walks: the quads whose show or hide key came since the last frame, nearest columns first, at most `writeCap`.
      if (orderDirty) sortShown();
      walkW0 = m.writesThisFrame;
      behind = false;
      for (let c = 0; c < shownList.length && !behind; c++) {
        const col = shownList[c]!;
        const rec = col.drawn!;
        const segN = rec.segs.length / SEG_INTS;
        for (let s = 0; s < segN; s++) {
          if (!walk(col, rec, s, true)) {
            behind = true;
            break;
          }
        }
      }
      // The finishing writes of the sets a pass finished, capped but after `openDisc`.
      if (finishHead < finishing.length) finishStep();
      flush();
      // One static remesh per frame, on the ordinary MESH lane; after `openDisc`, every one queued.
      while (queueHead < queue.length) {
        const col = queue[queueHead++]!;
        if (!col.queued) continue;
        col.queued = false;
        queuedN--;
        if (o.remesh(col.cx, col.cz)) remeshCount++;
        if (!opening) break;
      }
      opening = false;
      if (queueHead === queue.length && queueHead > 0) {
        queue.length = 0;
        queueHead = 0;
      }
    },

    staged(p) {
      let col = columnAt(p.cx, p.cz);
      if (col === undefined) {
        col = newColumn(p.cx, p.cz);
        const old = cols.get(smiKey(p.cx, p.cz));
        if (old !== undefined) m.removed(old.cx, old.cz);
        cols.set(smiKey(p.cx, p.cz), col);
      }
      const rec = recordOf(p);
      storeBytes += bytesOf(rec) - bytesOf(col.pending);
      col.pending = rec;
      candDirty = true;
      // An edited column's payload (§5.3): every spring column it references done.
      if (edited !== null && rec !== EMPTY_RECORD && edited(p.cx, p.cz)) {
        markGen++;
        finishReferenced(rec);
        finishListing();
      }
    },

    shown(cx, cz) {
      let col = columnAt(cx, cz);
      if (col === undefined) {
        col = newColumn(cx, cz);
        const old = cols.get(smiKey(cx, cz));
        if (old !== undefined) m.removed(old.cx, old.cz);
        cols.set(smiKey(cx, cz), col);
      }
      if (col.pending !== null) {
        dropFinish(col);
        storeBytes -= bytesOf(col.drawn);
        col.drawn = col.pending;
        col.pending = null;
      } else if (col.drawn === null) {
        col.drawn = EMPTY_RECORD;
      } else {
        return;
      }
      if (col.shownAt < 0) {
        col.shownAt = shownList.length;
        shownList.push(col);
        orderDirty = true;
      }
      candDirty = true;
      const rec = col.drawn;
      if (rec.n === 0) return;
      // State at "now": the visible quads written (the others were uploaded hidden), then each walk set past "now".
      for (let g = 0; g < rec.groups.length / GROUP_INTS; g++) {
        const start = rec.groups[g * GROUP_INTS + 1]!;
        const end = start + rec.groups[g * GROUP_INTS + 2]!;
        for (let k = start; k < end; k++) touch(col, rec, g, k);
      }
      flush();
      for (let s = 0; s < rec.segs.length / SEG_INTS; s++) walk(col, rec, s, false);
      if (listsDone(rec)) enqueue(col);
    },

    removed(cx, cz) {
      const col = columnAt(cx, cz);
      if (col === undefined) return;
      dropShown(col);
      dropFinish(col);
      if (col.queued) {
        col.queued = false;
        queuedN--;
      }
      cols.delete(smiKey(cx, cz));
      storeBytes -= bytesOf(col.pending) + bytesOf(col.drawn);
      candDirty = true;
    },

    revealDone(cx, cz) {
      let mask = 0;
      for (let off = 0; off < OFFSETS; off++) {
        const s = sets.get(COLUMN_KEY(cx + (off % 3) - 1, cz + ((off / 3) | 0) - 1));
        if (s !== undefined && find(s).done) mask |= 1 << off;
      }
      return mask;
    },

    setLive(on) {
      live = on;
    },

    openDisc() {
      markGen++;
      for (const col of cols.values()) {
        finishReferenced(col.drawn);
        finishReferenced(col.pending);
      }
      finishListing();
      opening = true;
    },

    setEdited(test) {
      edited = test;
    },

    markEdited(keys) {
      markGen++;
      for (let i = 0; i < keys.length; i++) {
        const cx = colKeyCx(keys[i]!);
        const cz = colKeyCz(keys[i]!);
        for (let k = 0; k < OFFSETS; k++) {
          const col = columnAt(cx + (k % 3) - 1, cz + ((k / 3) | 0) - 1);
          if (col === undefined) continue;
          finishReferenced(col.drawn);
          finishReferenced(col.pending);
        }
      }
      finishListing();
    },

    fluidAt(x, y, z, byte) {
      if (byte === NONE) return byte;
      const cx = x >> 4;
      const cz = z >> 4;
      const c = cols.get(smiKey(cx, cz));
      if (c === undefined || c.cx !== cx || c.cz !== cz || c.drawn === null) return byte;
      const rec = c.drawn;
      // A column with no active reveal (every set its voxels name done, or none named) answers without a search.
      if (rec.allDone || (rec.checkedGen !== doneGen && voxelsDone(rec))) return byte;
      const v = rec.voxels;
      // The column voxel index (y + 64)·256 + z·16 + x, searched among the entries (none for a column listing none).
      const index = ((y + 64) << 8) | ((z & 15) << 4) | (x & 15);
      let lo = 0;
      let hi = v.length - 1;
      while (lo <= hi) {
        const mid = (lo + hi) >>> 1;
        const e = v[mid]!;
        const at = ENTRY_INDEX(e);
        if (at < index) {
          lo = mid + 1;
        } else if (at > index) {
          hi = mid - 1;
        } else {
          const rate = TYPE_OF(byte) === LAVA ? REVEAL_TICKS_LAVA : REVEAL_TICKS_WATER;
          return hopOf(find(rec.sets[ENTRY_OFFSET(e)]!), rate) >= ENTRY_HOP(e) ? byte : NONE;
        }
      }
      return byte;
    },

    clear() {
      sets.clear();
      cols.clear();
      storeBytes = 0;
      shownList.length = 0;
      revealing.length = 0;
      cands.length = 0;
      queue.length = 0;
      queueHead = 0;
      queuedN = 0;
      finishing.length = 0;
      finishHead = 0;
      finishN = 0;
      opening = false;
      candDirty = false;
      orderDirty = false;
      behind = false;
    },
  };
  return m;
}
